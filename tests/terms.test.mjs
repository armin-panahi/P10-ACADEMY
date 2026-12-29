import test from 'node:test'
import assert from 'node:assert/strict'
import { feeOn, planOn, rateOn, slotsOn, withRate, withSchedule } from '../src/terms.ts'
import { newLesson, schedule } from '../src/domain.ts'

const start = '2026-12-07'
const monday = { day: 1, time: '19:00', minutes: 60 }
const thursday = { day: 4, time: '15:30', minutes: 90 }
const s = {
  id: 's',
  name: 'نمونه',
  age: null,
  grade: '',
  phone: '',
  subject: 'Python',
  start,
  fee: 100,
  archived: false,
  slots: [monday],
}
const ledger = (student, lessons = []) => ({ students: [student], lessons, payments: [] })

test('historical rates resolve by class date, including old same-day edits and future increases', () => {
  const legacy = {
    ...s,
    fee: 250,
    rates: [
      { date: start, fee: 100 },
      { date: '2026-12-15', fee: 200 },
      { date: '2026-12-14', fee: 150 },
      { date: '2026-12-15', fee: 250 },
    ],
  }
  const raised = withRate(legacy, { date: '2027-01-01', fee: 300 })
  assert.equal(feeOn(raised, '2026-12-01'), 100)
  assert.equal(feeOn(raised, '2026-12-14'), 150)
  assert.equal(newLesson(raised, '2026-12-15').fee, 250)
  assert.equal(newLesson(raised, '2026-12-31').fee, 250)
  assert.equal(newLesson(raised, '2027-01-01').fee, 300)
  assert.equal(legacy.rates.length, 4)
  assert.equal(withRate(raised, { date: '2026-12-24', fee: 250 }), raised)
  const corrected = withRate(raised, { date: '2026-12-15', fee: 225 })
  assert.equal(rateOn(corrected, '2026-12-15').fee, 225)
  assert.equal(corrected.fee, 300)
  assert.equal(corrected.rates.filter((r) => r.date === '2026-12-15').length, 1)
})

test('weekly schedules use exact effective dates, including a pause and a later restart', () => {
  const changed = withSchedule(s, '2026-12-14', [thursday])
  const resumed = withSchedule(changed, '2027-01-04', [monday])
  const paused = withSchedule(resumed, '2026-12-24', [])
  assert.equal(paused.start, start)
  assert.deepEqual(slotsOn(paused, '2026-12-01'), [])
  assert.deepEqual(slotsOn(paused, '2026-12-13'), [monday])
  assert.deepEqual(slotsOn(paused, '2026-12-14'), [thursday])
  assert.deepEqual(slotsOn(paused, '2026-12-24'), [])
  assert.deepEqual(paused.slots, [monday])
  assert.equal(withSchedule(paused, '2026-12-15', [thursday]), paused)
  const state = ledger(withRate(paused, { date: '2026-12-17', fee: 200 }))
  assert.deepEqual(
    schedule(state, '2026-12-01', '2027-01-08').map((l) => [l.date, l.time, l.fee]),
    [
      [start, '19:00', 100],
      ['2026-12-17', '15:30', 200],
      ['2027-01-04', '19:00', 200],
    ],
  )
})

test('moving an old occurrence, skipping another and reserving future tuition survive schedule changes', () => {
  const changed = withSchedule(s, '2026-12-22', [thursday])
  const student = withRate(
    { ...changed, skippedSlots: ['2026-12-14/19:00'] },
    { date: '2026-12-08', fee: 500 },
  )
  const [first, , paid] = schedule(ledger(s), start, '2026-12-21')
  const moved = { ...first, status: 'held', date: '2026-12-10', time: '10:00' }
  const state = ledger(student, [moved, paid])
  state.payments.push({
    id: 'p',
    studentId: s.id,
    date: start,
    lessonId: paid.id,
    amount: 100,
    note: '',
  })
  const rows = schedule(state, start, '2026-12-24')
  assert.equal(rows.length, 3)
  assert.equal(rows[0], moved)
  assert.equal(rows[1], paid)
  assert.equal(rows[1].fee, 100)
  assert.equal(rows[1].id, state.payments[0].lessonId)
  assert.equal(rows[2].fee, 500)
})

test('hourly discounts prorate by minutes and round only the final amount', () => {
  const student = withRate(s, { date: '2026-12-14', mode: 'hour', fee: 100001, discount: 15 })
  assert.equal(feeOn(student, start, 90), 100)
  assert.equal(feeOn(student, '2026-12-14', 90), 127501)
  assert.equal(newLesson(student, '2026-12-20', '09:00', 45).fee, 63751)
  assert.equal(planOn(student, '2026-12-20'), undefined)
  const [first, next] = schedule(ledger(student), start, '2026-12-14')
  assert.equal(first.fee, 100)
  assert.equal(next.fee, 85001)
  const free = withRate(student, { date: '2026-12-21', fee: 12345, discount: 100 })
  assert.equal(feeOn(free, '2026-12-21'), 0)
})

test('package and monthly terms keep their effective date and discounted charge on the lesson', () => {
  for (const size of [4, 8, 12]) {
    const plan = { date: start, mode: 'package', size, fee: 4000000, discount: 20 }
    const monthly = { date: '2027-01-01', mode: 'monthly', fee: 2000000 }
    const withPackage = withRate(s, plan)
    const student = withRate(withPackage, monthly)
    assert.equal(student.rates.length, 2)
    assert.equal(withRate(student, { ...plan, date: '2026-12-15' }), student)
    const held = newLesson(student, '2026-12-30')
    assert.deepEqual(held.plan, plan)
    assert.equal(held.fee, 3200000)
    const future = newLesson(student, '2027-01-01')
    assert.deepEqual(future.plan, monthly)
    assert.equal(future.fee, 2000000)
  }
})
