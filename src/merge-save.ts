import { conflicts } from './calendar-helpers.ts'
import { hasNewLessonCollision } from '../server/validate.mjs'
import { order, schedule } from './domain.ts'
import type { Data, Lesson, Student } from './model.ts'

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
const unsafe = Symbol('multiple changes or removal')

// IDs, not array positions, identify edits. A lesson and its payment may be
// written together. Deletes, batch actions and restores require the original revision.
function change<T extends { id: string }>(base: T[], draft: T[]) {
  if (base === draft) return
  const old = new Map(base.map((r) => [r.id, r]))
  let changed: T | undefined
  for (const row of draft) {
    if (!same(old.get(row.id), row)) {
      if (changed) return unsafe
      changed = row
    }
    old.delete(row.id)
  }
  return old.size ? unsafe : changed
}

function put<T extends { id: string }>(rows: T[], row: T | undefined) {
  if (!row) return rows
  return rows.some((r) => r.id === row.id)
    ? rows.map((r) => (r.id === row.id ? row : r))
    : [...rows, row]
}

function terms(s: Student) {
  return [s.fee, s.start, s.slots, s.skippedSlots ?? [], !!s.online, s.meeting ?? '']
}

function timeSlot(l: Lesson) {
  return [l.studentId, l.date, l.time, l.minutes]
}

function ledger(data: Data, id: string) {
  // Homework, lesson topics and receipt notes do not affect allocation.
  return [
    data.lessons
      .filter((l) => l.studentId === id)
      .sort(order)
      .map((l) => [l.id, l.date, l.time, l.status, l.fee]),
    data.payments.filter((p) => p.studentId === id).map((p) => [p.id, p.lessonId, p.date, p.amount]),
  ]
}

// Compare the original, submitted and latest records. This runs only on a
// stale write or an ambiguous acknowledgement, never on the normal save path.
export function mergeSave(base: Data, draft: Data, latest: Data): Data | 'applied' | 'conflict' {
  if (same(draft, latest)) return 'applied'
  const student = change(base.students, draft.students)
  const lesson = change(base.lessons, draft.lessons)
  const payment = change(base.payments, draft.payments)
  if (student === unsafe || lesson === unsafe || payment === unsafe) return 'conflict'
  if (student) {
    if (lesson || payment || student.archived) return 'conflict'
    const old = base.students.find((s) => s.id === student.id)
    const current = latest.students.find((s) => s.id === student.id)
    if (same(current, student)) return 'applied'
    if (!same(old, current) || old?.archived) return 'conflict'
    if (old && !same(terms(old), terms(student)) && !same(ledger(base, old.id), ledger(latest, old.id)))
      return 'conflict'
    return { ...latest, students: put(latest.students, student) }
  }

  const id = lesson?.studentId ?? payment?.studentId
  if (!id || (lesson && payment && payment.lessonId !== lesson.id)) return 'conflict'
  const owner = base.students.find((s) => s.id === id)
  const current = latest.students.find((s) => s.id === id)
  if (!owner || !current || owner.archived || current.archived) return 'conflict'
  const originalLesson = lesson && base.lessons.find((l) => l.id === lesson.id)
  const originalPayment = payment && base.payments.find((p) => p.id === payment.id)
  if (
    (originalLesson && originalLesson.studentId !== id) ||
    (originalPayment && originalPayment.studentId !== id) ||
    (payment && payment.studentId !== id)
  )
    return 'conflict'
  const savedLesson = lesson && latest.lessons.find((l) => l.id === lesson.id)
  const savedPayment = payment && latest.payments.find((p) => p.id === payment.id)
  if (same(savedLesson, lesson) && same(savedPayment, payment)) return 'applied'
  if (!same(originalLesson, savedLesson) || !same(originalPayment, savedPayment)) return 'conflict'
  // Fee, credit and payment allocation depend on the whole account. A second
  // settlement with another ID must not be appended to an already paid account.
  const originalAccount = ledger(base, id)
  if (
    !same(originalAccount, ledger(draft, id)) &&
    (!same(terms(owner), terms(current)) || !same(originalAccount, ledger(latest, id)))
  )
    return 'conflict'
  if (lesson) {
    const overlaps = (data: Data) => conflicts(lesson, schedule(data, lesson.date, lesson.date))
    const seen = new Map(overlaps(base).map((l) => [l.id, timeSlot(l)]))
    if (overlaps(latest).some((l) => !same(seen.get(l.id), timeSlot(l)))) return 'conflict'
  }
  const lessons = put(latest.lessons, lesson)
  if (hasNewLessonCollision(latest.lessons, lessons)) return 'conflict'
  return {
    ...latest,
    lessons,
    payments: put(latest.payments, payment),
  }
}
