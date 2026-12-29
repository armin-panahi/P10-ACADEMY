import type { Data, Student, Lesson, Payment } from './model.ts'
import { addDays } from './dates.ts'
import { validSlotKey } from '../server/validate.mjs'
import { feeOn, planOn, slotsOn } from './terms.ts'
import { billing } from './billing.ts'

export const order = (a: Lesson, b: Lesson) => (a.date + a.time).localeCompare(b.date + b.time)
export const replace = <T extends { id: string }>(rows: T[], row: T) => [
  ...rows.filter((r) => r.id !== row.id),
  row,
]
export function newLesson(
  s: Student,
  date: string,
  time = '16:00',
  minutes = 90,
  id = crypto.randomUUID() as string,
): Lesson {
  const plan = planOn(s, date)
  return {
    id,
    studentId: s.id,
    date,
    time,
    minutes,
    fee: feeOn(s, date, minutes),
    ...(plan ? { plan } : {}),
    topic: '',
    homework: '',
    ...(s.online ? { online: true, meeting: s.meeting ?? '' } : {}),
    status: 'planned',
  }
}

export const slotId = (l: Pick<Lesson, 'studentId' | 'date' | 'time'>) =>
  [l.studentId, l.date, l.time].join('/')

export function schedule(data: Data, from: string, to: string) {
  const active = data.students.filter((s) => !s.archived)
  const ids = new Set(active.map((s) => s.id))
  // Keep the original occurrence suppressed after a move. A manual entry
  // may have a UUID instead, so reserve the actual time as well.
  const overridden = new Set(data.lessons.map((l) => l.id))
  for (const student of active) {
    for (const key of student.skippedSlots ?? []) overridden.add(student.id + '/' + key)
  }
  const rows = data.lessons.filter((l) => ids.has(l.studentId) && l.date >= from && l.date <= to)
  for (const row of rows) overridden.add(slotId(row))
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const day = new Date(d).getUTCDay()
    for (const s of active) {
      for (const slot of slotsOn(s, d)) {
        if (slot.day !== day) continue
        const id = slotId({ studentId: s.id, date: d, time: slot.time })
        if (overridden.has(id)) continue
        overridden.add(id)
        rows.push(newLesson(s, d, slot.time, slot.minutes, id))
      }
    }
  }
  return rows.sort(order)
}

export function removeLesson(data: Data, id: string): Data {
  const lesson = data.lessons.find((l) => l.id === id)
  if (!lesson) return data
  const students = data.students.map((s) => {
    if (s.id !== lesson.studentId) return s
    // Keep only the weekly exceptions, never the removed lesson's private
    // content. A moved occurrence can cover both an original and a new slot.
    const skipped = new Set(s.skippedSlots)
    if (id.startsWith(s.id + '/')) {
      const original = id.slice(s.id.length + 1)
      if (validSlotKey(original)) skipped.add(original)
    }
    const day = new Date(lesson.date).getUTCDay()
    if (slotsOn(s, lesson.date).some((v) => v.day === day && v.time === lesson.time))
      skipped.add(lesson.date + '/' + lesson.time)
    return skipped.size === (s.skippedSlots?.length ?? 0) ? s : { ...s, skippedSlots: [...skipped] }
  })
  return {
    students,
    lessons: data.lessons.filter((l) => l.id !== id),
    // Receipts are independent of their target. Release them to normal
    // oldest-debt / credit allocation without manufacturing or losing money.
    payments: data.payments.map((p) =>
      p.studentId === lesson.studentId && p.lessonId === id ? { ...p, lessonId: null } : p,
    ),
  }
}

export function removeStudent(data: Data, id: string): Data {
  return {
    students: data.students.filter((s) => s.id !== id),
    lessons: data.lessons.filter((l) => l.studentId !== id),
    payments: data.payments.filter((p) => p.studentId !== id),
  }
}

export function account(data: Data, id: string) {
  const lessons = data.lessons.filter((l) => l.studentId === id).sort(order)
  const held = lessons.filter((l) => l.status === 'held')
  const payments = data.payments
    .filter((p) => p.studentId === id)
    .sort((a, b) => a.date.localeCompare(b.date))
  const paid = new Map<string, number>()
  const refunded = new Map<string, number>()
  for (const p of payments) {
    if (p.refundOf) refunded.set(p.refundOf, (refunded.get(p.refundOf) ?? 0) + p.amount)
  }
  const net = (p: Payment) => (p.refundOf ? 0 : p.amount - (refunded.get(p.id) ?? 0))
  const allocated = new Map<string, { lesson: Lesson; amount: number }[]>()
  const byId = new Map(lessons.map((l) => [l.id, l]))
  const bill = billing(lessons)
  const due = (l: Lesson) => Math.max(0, bill.charge(l) - (paid.get(l.id) ?? 0))
  function allocate(p: Payment, l: Lesson, value: number) {
    const used = Math.min(value, due(l))
    if (used > 0) {
      paid.set(l.id, (paid.get(l.id) ?? 0) + used)
      allocated.get(p.id)!.push({ lesson: l, amount: used })
    }
    return value - used
  }
  // Reserve explicit payments first. A cancelled class releases its payment for the next attended class.
  const balances = payments.map((p) => {
    allocated.set(p.id, [])
    const target = p.lessonId ? byId.get(p.lessonId) : undefined
    if (target && (target.status === 'held' || target.status === 'planned'))
      return { p, left: allocate(p, bill.owner(target), net(p)), after: undefined }
    return { p, left: net(p), after: target }
  })
  let credit = 0
  for (const entry of balances) {
    let left = entry.left
    for (const l of held) {
      if (!left) break
      if (!entry.after || order(l, entry.after) > 0) left = allocate(entry.p, l, left)
    }
    credit += left
  }
  const debt = held.reduce((n, l) => n + due(l), 0)
  const total = payments.reduce((n, p) => n + net(p), 0)
  const prepaid = lessons.reduce((n, l) => n + (l.status === 'planned' ? (paid.get(l.id) ?? 0) : 0), 0)
  return {
    held,
    payments,
    lessons,
    byId,
    allocated,
    paid,
    due,
    debt,
    total,
    credit,
    prepaid,
    refunded,
    net,
    bill,
  }
}
export const statusLabel = {
  held: 'برگزار شد',
  absent: 'غیبت',
  cancelled: 'لغو شد',
  planned: 'برنامه‌ریزی‌شده',
}
