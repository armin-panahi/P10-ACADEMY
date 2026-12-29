import type { Data, Student, Lesson, Payment } from './model.ts'
import { hasNewLessonCollision, validData, validSlotKey } from '../server/validate.mjs'

type Change = {
  id: string
  at: string
  studentId: string
  action: 'create' | 'edit' | 'delete'
  expiresAt?: string
  links?: Payment[]
  beforeNextId?: string
}
export type Entry = Change &
  (
    | { kind: 'student'; before: Student | null; after: Student | null }
    | { kind: 'lesson'; before: Lesson | null; after: Lesson | null }
    | { kind: 'payment'; before: Payment | null; after: Payment | null }
  )
export type Backup = { id: string; at: string; students: number; lessons: number; payments: number }
export type Scope = 'profile' | 'activity' | 'student'

function checked(data: Data, next: Data) {
  if (!validData(next))
    throw new Error('اطلاعات قابل بازیابی نیست. ارتباط جلسه‌ها و پرداخت‌ها را بررسی کنید.')
  if (hasNewLessonCollision(data.lessons, next.lessons))
    throw new Error('این دانش‌آموز در همین ساعت یک جلسه دارد. ابتدا جلسهٔ فعلی را بررسی کنید.')
  return next
}

export function restoreStudent(data: Data, snapshot: Data, id: string, scope: Scope): Data {
  const prior = snapshot.students.find((s) => s.id === id)
  const current = data.students.find((s) => s.id === id)
  if (!prior || !current) throw new Error('پروندهٔ جاری یا نسخهٔ قبلی پیدا نشد.')
  // Archive state and portal access are never toggled by restoring a single record.
  const student = {
    ...(scope === 'activity' ? current : prior),
    skippedSlots: scope === 'profile' ? current.skippedSlots : prior.skippedSlots,
    archived: current.archived,
  }
  return checked(data, {
    students: data.students.map((s) => (s.id === id ? student : s)),
    lessons:
      scope === 'profile'
        ? data.lessons
        : [
            ...data.lessons.filter((l) => l.studentId !== id),
            ...snapshot.lessons.filter((l) => l.studentId === id),
          ],
    payments:
      scope === 'profile'
        ? data.payments
        : [
            ...data.payments.filter((p) => p.studentId !== id),
            ...snapshot.payments.filter((p) => p.studentId === id),
          ],
  })
}

export function recoverItem(data: Data, entry: Entry, now = Date.now()): Data {
  const owner = data.students.find((s) => s.id === entry.studentId)
  if (!owner || owner.archived) throw new Error('ابتدا پروندهٔ دانش‌آموز را از بایگانی برگردانید.')
  if (
    !entry.before ||
    entry.action !== 'delete' ||
    entry.kind === 'student' ||
    entry.before.studentId !== owner.id ||
    (entry.expiresAt && Date.parse(entry.expiresAt) <= now)
  )
    throw new Error('این مورد قابل بازگردانی نیست.')
  if (entry.kind === 'payment') {
    const p = entry.before
    if (data.payments.some((row) => row.id === p.id))
      throw new Error('این رسید قبلاً بازگردانده شده است.')
    if (p.lessonId && !data.lessons.some((l) => l.id === p.lessonId && l.studentId === owner.id))
      throw new Error('ابتدا جلسهٔ مرتبط را بازگردانید.')
    const payments = [...data.payments]
    const index = payments.findIndex((row) => row.id === entry.beforeNextId)
    payments.splice(index < 0 ? payments.length : index, 0, p)
    return checked(data, { ...data, payments })
  }
  const lesson = entry.before
  if (data.lessons.some((l) => l.id === lesson.id)) throw new Error('این جلسه قبلاً بازگردانده شده است.')
  const original = lesson.id.slice(owner.id.length + 1)
  const keys = new Set([lesson.date + '/' + lesson.time])
  if (lesson.id.startsWith(owner.id + '/') && validSlotKey(original)) keys.add(original)
  const links = new Map(
    entry.links
      ?.filter((p) => p.studentId === owner.id && p.lessonId === lesson.id)
      .map((p) => [p.id, p]),
  )
  const skippedSlots = owner.skippedSlots?.filter((key) => !keys.has(key))
  const students = data.students.map((s) =>
    s === owner && owner.skippedSlots ? { ...s, skippedSlots } : s,
  )
  const payments = data.payments.map((p) => {
    const original = links.get(p.id)
    if (
      !original ||
      p.studentId !== owner.id ||
      p.lessonId ||
      p.amount !== original.amount ||
      p.date !== original.date ||
      p.refundOf !== original.refundOf
    )
      return p
    return { ...p, lessonId: lesson.id }
  })
  return checked(data, { students, lessons: [...data.lessons, lesson], payments })
}
