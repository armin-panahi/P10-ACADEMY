import { conflicts, startMinutes } from './calendar-helpers.ts'
import { hasNewLessonCollision, validData } from '../server/validate.mjs'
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
  return [
    s.fee,
    s.rates,
    s.start,
    s.slots,
    s.schedules,
    s.skippedSlots ?? [],
    !!s.online,
    s.meeting ?? '',
  ]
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
      .map((l) => [l.id, l.date, l.time, l.minutes, l.status, l.fee, l.plan]),
    data.payments.filter((p) => p.studentId === id).map(({ note: _note, ...fields }) => fields),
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
  if (lesson && newOverlap(lesson, base, latest)) return 'conflict'
  const lessons = put(latest.lessons, lesson)
  if (hasNewLessonCollision(latest.lessons, lessons)) return 'conflict'
  return {
    ...latest,
    lessons,
    payments: put(latest.payments, payment),
  }
}

function newOverlap(lesson: Lesson, base: Data, latest: Data) {
  const overlaps = (data: Data) => conflicts(lesson, schedule(data, lesson.date, lesson.date))
  const seen = new Map(overlaps(base).map((l) => [l.id, timeSlot(l)]))
  return overlaps(latest).some((l) => !same(seen.get(l.id), timeSlot(l)))
}

// Several offline saves may be pending together. Keep the order of the
// server's existing rows, including receipts received on the same day.
function mergeRows<T extends { id: string; studentId?: string }>(
  base: T[],
  local: T[],
  remote: T[],
  touched: Set<string>,
) {
  const old = new Map(base.map((row) => [row.id, row]))
  const latest = new Map(remote.map((row) => [row.id, row]))
  const edits: T[] = []
  for (const row of local) {
    const prior = old.get(row.id)
    old.delete(row.id)
    const saved = latest.get(row.id)
    if (same(row, prior) || same(row, saved)) continue
    if (!same(prior, saved) || (prior && prior.studentId !== row.studentId)) return
    touched.add(row.studentId ?? row.id)
    edits.push(row)
    latest.set(row.id, row)
  }
  // Removal and bulk replacement must never be inferred from absent data.
  if (old.size) return
  return { rows: [...latest.values()], edits }
}

function weeklyTerms(s?: Student) {
  return s && !s.archived ? [s.slots, s.schedules, s.start] : []
}

function recurringOverlap(first: Student, second: Student) {
  const slots = (s: Student) => [...s.slots, ...(s.schedules ?? []).flatMap((p) => p.slots)]
  const other = slots(second)
  return slots(first).some((a) =>
    other.some(
      (b) =>
        a.day === b.day &&
        startMinutes(a.time) < startMinutes(b.time) + b.minutes &&
        startMinutes(b.time) < startMinutes(a.time) + a.minutes,
    ),
  )
}

// This three-way merge requires a trusted base from the encrypted pending
// snapshot. Two independently recorded payments may have different IDs but
// refer to the same transfer. Never combine divergent changes to one account.
export function mergeOffline(base: Data, local: Data, remote: Data): Data | 'applied' | 'conflict' {
  if (same(local, remote)) return 'applied'
  const touched = new Set<string>()
  const students = mergeRows(base.students, local.students, remote.students, touched)
  const lessons = mergeRows(base.lessons, local.lessons, remote.lessons, touched)
  const payments = mergeRows(base.payments, local.payments, remote.payments, touched)
  if (!students || !lessons || !payments) return 'conflict'
  if (!touched.size) return 'applied'
  const original = new Map(base.students.map((s) => [s.id, s]))
  for (const id of touched) {
    const before = original.get(id)
    const current = remote.students.find((s) => s.id === id)
    const draft = local.students.find((s) => s.id === id)
    if (!draft || draft.archived || before?.archived || current?.archived) return 'conflict'
    if (!before && !current) continue
    if (!before || !current) return 'conflict'
    const originalAccount = ledger(base, id)
    const localCharge = !same(terms(before), terms(draft)) || !same(originalAccount, ledger(local, id))
    if (
      localCharge &&
      (!same(terms(before), terms(current)) || !same(originalAccount, ledger(remote, id)))
    )
      return 'conflict'
  }
  if (lessons.edits.some((l) => newOverlap(l, base, remote))) return 'conflict'
  const weekly = students.edits.filter((s) => !same(weeklyTerms(original.get(s.id)), weeklyTerms(s)))
  if (weekly.length) {
    const others = remote.students.filter(
      (s) => !s.archived && !same(weeklyTerms(original.get(s.id)), weeklyTerms(s)),
    )
    if (weekly.some((s) => others.some((other) => recurringOverlap(s, other)))) return 'conflict'
    const prior = new Map(base.lessons.map((l) => [l.id, l]))
    if (remote.lessons.some((l) => !same(prior.get(l.id), l) && newOverlap(l, base, local)))
      return 'conflict'
  }
  const result = { ...remote, students: students.rows, lessons: lessons.rows, payments: payments.rows }
  if (!validData(result) || hasNewLessonCollision(remote.lessons, result.lessons)) return 'conflict'
  return result
}
