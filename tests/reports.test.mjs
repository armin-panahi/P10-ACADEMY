import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monthAt, overview, receipts, paymentsCSV } from '../src/reports-helpers.ts'
import { newLesson } from '../src/domain.ts'

const current = {
  id: 's',
  name: 'آرمان',
  subject: 'Python',
  archived: false,
  slots: [],
  start: '2025-01-01',
  fee: 300,
}
const old = { ...current, id: 'old', name: 'بایگانی', archived: true }
const now = '2026-03-22'
const payment = (id, date, amount, studentId = 's') => ({
  id,
  date,
  amount,
  studentId,
  note: '',
  lessonId: null,
})
const data = {
  students: [current, old],
  payments: [
    payment('a', '2026-03-20', 100),
    payment('b', '2026-03-21', 80, 'old'),
    payment('c', now, 120),
    payment('d', '2026-03-30', 1000),
  ],
  lessons: [],
}

test('Jalali month boundaries stay in local calendar across both kinds of Esfand', () => {
  assert.equal(monthAt('2025-03-21', -1).start, '2025-02-19')
  assert.equal(monthAt('2025-03-21', -1).end, '2025-03-20')
  assert.equal(monthAt('2026-03-21', -1).start, '2026-02-20')
  assert.equal(monthAt('2026-03-20', 1).end, '2026-04-20')
  assert.equal(monthAt('2026-03-20', 1).year, 1405)
})

test('received totals include archived students, exclude future dates and reset on Nowruz and Saturday', () => {
  const { day, week, month, year } = overview(data, now)
  assert.deepEqual({ day, week, month, year }, { day: 120, week: 200, month: 200, year: 200 })
  const report = receipts(data, now, 0)
  assert.equal(report.total, 200)
  assert.equal(report.change, 100)
  assert.deepEqual(
    report.rows.map((r) => r.payment.id),
    ['c', 'b'],
  )
  assert.equal(report.months.length, 6)
  assert.equal(receipts(data, now, -1).total, 100)
  assert.equal(receipts(data, now, -2).change, 0)
})

test('forecast counts weekly sessions and one-offs, skipping archived, cancelled and absent classes', () => {
  const planned = { ...current, slots: [{ day: 6, time: '16:00', minutes: 90 }] }
  const result = overview(
    {
      students: [planned, { ...old, slots: planned.slots }],
      payments: [],
      lessons: [
        { ...newLesson(planned, '2026-04-25', '16:00', 90, 's/2026-04-25/16:00'), status: 'cancelled' },
        { ...newLesson(planned, '2026-05-02', '16:00', 90, 's/2026-05-02/16:00'), status: 'absent' },
        { ...newLesson(planned, '2026-04-21'), fee: 125 },
        { ...newLesson(planned, '2026-03-14'), status: 'held' },
        { ...newLesson(old, '2026-03-07'), status: 'held', fee: 160 },
      ],
    },
    now,
  )
  // Ordibehesht contains four Saturdays, of which two remain on the schedule.
  assert.equal(result.count, 3)
  assert.equal(result.plans, 725)
  assert.equal(result.debt, 300)
  assert.equal(result.archivedDebt, 160)
})

test('CSV is UTF-8 BOM, keeps Persian labels, numbers and protects formula-like names and notes', () => {
  const csv = paymentsCSV([
    {
      student: { ...current, name: '\u200f  =1+1' },
      payment: { ...payment('p', now, 300), note: '\t+1,"2"\r\n-3' },
    },
  ])
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.equal(csv.split('\r\n').length, 2)
  assert.ok(csv.includes('دانش‌آموز'))
  assert.ok(csv.includes(`"'\u200f  =1+1"`))
  assert.ok(csv.includes(`"300","' +1,""2""  -3"`))
})
