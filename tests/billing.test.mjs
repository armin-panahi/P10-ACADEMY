import test from 'node:test'
import assert from 'node:assert/strict'
import { account, newLesson, removeLesson, schedule } from '../src/domain.ts'
import { validData } from '../server/validate.mjs'
import { recoverItem, restoreStudent } from '../src/recovery.ts'
import { overview, receipts } from '../src/reports-helpers.ts'
import { receiptDetails } from '../src/payments.ts'
import { receiptNumber } from '../src/receipt-number.ts'
import { addDays } from '../src/dates.ts'
const start = '2026-03-19'
const monthly = { date: start, fee: 2000000, mode: 'monthly', discount: 10 }
const pupil = {
  id: 'a',
  name: 'نمونه',
  grade: '',
  subject: 'JS',
  phone: '',
  age: null,
  fee: monthly.fee,
  slots: [],
  archived: false,
  start,
  rates: [monthly],
}
const lesson = (day, s = pupil, status = 'held') => ({
  ...newLesson(s, addDays(start, day), '14:00', 60, 'l' + day),
  status,
})
const pay = (amount, id = 'p', lessonId = null) => ({
  id,
  amount,
  studentId: 'a',
  date: start,
  lessonId,
  note: '',
})
const refund = (amount, id = 'r') => ({
  ...pay(amount, id),
  date: addDays(start, 3),
  refundOf: 'p',
  method: 'card',
  reference: 'تست',
})
const data = (lessons = [], payments = [], s = pupil) => ({ students: [s], lessons, payments })
test('a Persian month is billed once, reassigned on backfill, and released when there is no attendance', () => {
  const first = lesson(0),
    last = lesson(1),
    next = lesson(2)
  const state = data([last, first, next], [pay(1800000, 'p', last.id)])
  assert.ok(validData(state))
  const a = account(state, 'a')
  assert.equal(a.bill.charge(first), 1800000)
  assert.equal(a.bill.charge(last), 0)
  assert.equal(a.bill.charge(next), 1800000)
  assert.equal(a.debt, 1800000)
  assert.equal(a.paid.get(first.id), 1800000)
  assert.equal(account(removeLesson(state, first.id), 'a').debt, a.debt)
  const canceled = account(
    data([lesson(0, pupil, 'cancelled'), lesson(1, pupil, 'absent')], [pay(1000, 'p', 'l0')]),
    'a',
  )
  assert.equal(canceled.credit, 1000)
  assert.equal(canceled.debt, 0)
})
for (const size of [4, 8, 12])
  test('only held classes consume seats and the next ' + size + '-class bundle starts once', () => {
    const s = { ...pupil, rates: [{ ...monthly, mode: 'package', size }] }
    const held = Array.from({ length: size }, (_, i) => lesson(i, s))
    const extra = lesson(size + 2, s)
    const state = data(
      [...held, lesson(size, s, 'cancelled'), lesson(size + 1, s, 'absent')],
      [pay(1800000)],
      s,
    )
    const a = account(state, 'a')
    assert.equal(a.debt, 0)
    assert.equal(a.bill.currentPackage(s, extra.date).left, 0)
    const renewed = { ...state, lessons: [...state.lessons, extra] }
    const b = account(renewed, 'a')
    assert.equal(b.debt, 1800000)
    assert.equal(b.bill.currentPackage(s, extra.date).left, size - 1)
    const corrected = account(removeLesson(renewed, held[0].id), 'a')
    assert.equal(corrected.debt, 0)
    assert.equal(corrected.bill.currentPackage(s, extra.date).left, 0)
    assert.equal(corrected.held.length, size)
    assert.ok(validData(renewed))
    assert.ok(!validData(data([{ ...held[0], plan: { ...monthly, mode: 'package', size: 3 } }])))
  })
test('refunds change allocation, daily cash and credit without replacing the original receipt', () => {
  const p = pay(2000000, 'p', 'l0'),
    r = refund(500000)
  const state = data([lesson(0)], [p, r])
  assert.ok(validData(state))
  const a = account(state, 'a')
  assert.equal(a.debt, 300000)
  assert.equal(a.total, 1500000)
  assert.equal(a.net(p), 1500000)
  assert.equal(receiptDetails(a, p).parts[0].amount, 1500000)
  assert.equal(overview(state, r.date).day, -500000)
  assert.equal(receipts(state, r.date, 0).total, -500000)
  assert.equal(receiptDetails(a, r).credit, 0)
  assert.notEqual(receiptNumber(p.id), receiptNumber(r.id))
  assert.equal(receiptNumber(p.id), receiptNumber({ ...p, amount: 123 }.id))
  for (const invalid of [
    { ...r, amount: 2000001 },
    { ...r, date: addDays(start, -1) },
    { ...r, refundOf: 'missing' },
    { ...r, lessonId: 'l0' },
    { ...r, method: 'invalid' },
  ])
    assert.equal(validData(data([], [p, invalid])), false)
  assert.equal(validData(data([], [p, r, refund(1500001, 'r2')])), false)
  assert.equal(validData(data([], [p, r, { ...refund(1, 'r2'), refundOf: 'r' }])), false)
})
test('trash and profile recovery cannot overwrite reassigned payments, deleted students or occupied slots', () => {
  const s = { ...pupil, slots: [{ day: 4, time: '14:00', minutes: 60 }] }
  const old = { ...schedule(data([], [], s), start, start)[0], status: 'held' }
  const p = pay(300000, 'p', old.id)
  const seed = data([old], [p], s)
  const removed = removeLesson(seed, old.id)
  const item = { kind: 'lesson', action: 'delete', before: old, studentId: 'a', links: [p] }
  const recovered = recoverItem(removed, item)
  assert.deepEqual(recovered.payments, [p])
  assert.equal(schedule(recovered, start, start).length, 1)
  assert.throws(() => recoverItem(recovered, item))
  assert.throws(() => recoverItem({ ...removed, lessons: [lesson(0)] }, item))
  assert.throws(() => recoverItem(removed, { ...item, expiresAt: '2020-01-01' }))
  const changed = { ...removed, payments: [pay(400000)] }
  assert.equal(recoverItem(changed, item).payments[0].lessonId, null)
  const profile = restoreStudent(changed, seed, 'a', 'profile')
  assert.deepEqual(profile.payments, changed.payments)
  assert.deepEqual(profile.lessons, [])
  assert.throws(() => restoreStudent({ ...changed, students: [] }, seed, 'a', 'student'))
})
