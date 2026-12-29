import type { Data, Lesson, Payment, Student } from './model.ts'
import { account, order, schedule } from './domain.ts'
import { addDays } from './dates.ts'
import { duplicateLessons } from './lesson-duplicates.ts'

export type Ledger = ReturnType<typeof account>
export const methods = {
  cash: 'نقدی',
  card: 'کارت',
  transfer: 'انتقال بانکی',
  online: 'آنلاین',
  other: 'سایر',
}

// The requested lesson and where the money actually went can differ, e.g.
// after cancellation, tuition changes or an earlier automatic payment.
export function receiptDetails(ledger: Ledger, payment: Payment) {
  const parts = ledger.allocated.get(payment.id) ?? []
  const credit = ledger.net(payment) - parts.reduce((sum, part) => sum + part.amount, 0)
  const original =
    payment.lessonId && !parts.some((part) => part.lesson.id === payment.lessonId)
      ? payment.lessonId
      : null
  const source = original ? ledger.byId.get(original) : undefined
  return {
    payment,
    parts,
    credit,
    source,
    missing: !!original && !source,
    refunded: ledger.refunded.get(payment.id) ?? 0,
  }
}

export function removePayment(data: Data, payment: Payment): Data {
  return {
    ...data,
    payments: data.payments.filter((p) => p.id !== payment.id || p.studentId !== payment.studentId),
  }
}

// Preserve the order of same-day receipts. Materialize a weekly occurrence
// only when the teacher explicitly selects it for a prepayment.
export function applyPayment(data: Data, payment: Payment, selected?: Lesson): Data {
  const createLesson =
    selected &&
    selected.id === payment.lessonId &&
    selected.studentId === payment.studentId &&
    !data.lessons.some((l) => l.id === selected.id)
  return {
    ...data,
    lessons: createLesson ? [...data.lessons, selected] : data.lessons,
    payments: data.payments.some((p) => p.id === payment.id)
      ? data.payments.map((p) => (p.id === payment.id ? payment : p))
      : [...data.payments, payment],
  }
}

export function paymentChoices(data: Data, student: Student, date: string, editing?: Payment) {
  const current = account(data, student.id)
  // An automatic payment can move to another debt when an existing
  // receipt is explicitly assigned. Other explicit reservations cannot.
  const reserved = new Map<string, number>()
  if (editing) {
    for (const p of current.payments) {
      const target = p.lessonId && current.byId.get(p.lessonId)
      if (p.id !== editing.id && target) {
        const key = current.bill.owner(target).id
        reserved.set(key, (reserved.get(key) ?? 0) + current.net(p))
      }
    }
  }
  const available = (l: Lesson) =>
    editing ? Math.max(0, current.bill.charge(l) - (reserved.get(l.id) ?? 0)) : current.due(l)
  const needsReview = duplicateLessons(current.lessons).length > 0
  const upcoming = schedule(
    { students: [student], lessons: current.lessons, payments: [] },
    date,
    addDays(date, 55),
  )
  const options = new Map<string, Lesson>()
  for (const l of [...current.lessons, ...upcoming]) {
    if (l.id === editing?.lessonId) continue
    if ((l.status === 'planned' || l.status === 'held') && available(l)) options.set(l.id, l)
  }
  // Keep the original target selectable even when it has since been
  // cancelled or another receipt would cover it in the absence of this one.
  const original = editing?.lessonId ? current.byId.get(editing.lessonId) : undefined
  if (original) options.set(original.id, original)
  const rows = [...options.values()].sort(order)
  const held = rows.filter((l) => l.status === 'held').reverse()
  const planned = rows.filter((l) => l.status === 'planned')
  const inactive = rows.filter((l) => l.status === 'cancelled' || l.status === 'absent')
  const suggested = !needsReview && held.length === 1 ? held[0] : undefined
  return { current, available, options, needsReview, held, planned, inactive, suggested }
}
