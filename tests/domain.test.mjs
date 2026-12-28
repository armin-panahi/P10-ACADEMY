import test from 'node:test'
import assert from 'node:assert/strict'
import { account, newLesson, removeStudent, replace, schedule, slotId } from '../src/domain.ts'
import { duplicateLessons, previewLessonMerge } from '../src/lesson-duplicates.ts'
import { addDays, amount, fa, range, weekStart } from '../src/dates.ts'

const start = '2026-12-26' // Saturday
const student = {
  id: 'one',
  name: 'نمونه',
  age: null,
  grade: '',
  phone: '',
  subject: 'Python',
  fee: 100,
  start,
  archived: false,
  slots: [{ day: 6, time: '16:00', minutes: 90 }],
}
const second = { ...student, id: 'two' }
const occurrence = (id, offset, status = 'held', fee = student.fee) => ({
  ...newLesson(student, addDays(start, offset), '16:00', 90, id),
  status,
  fee,
})
const payment = (id, amount, lessonId = null, date = start) => ({
  id,
  studentId: student.id,
  date,
  amount,
  lessonId,
  note: '',
})
const data = (lessons = [], payments = [], students = [student]) => ({ students, lessons, payments })
const day = (n) => addDays(start, n)

test('Tehran calendar week, Gregorian rollovers, Persian times and mixed digits', () => {
  assert.equal(weekStart('2027-01-01'), start)
  assert.equal(weekStart(start), start)
  assert.equal(day(7), '2027-01-02')
  assert.equal(addDays('2028-03-01', -1), '2028-02-29')
  assert.equal(range({ time: '09:45', minutes: 90 }), '۰۹:۴۵ تا ۱۱:۱۵')
  assert.equal(amount('۱٬۲۰٠،۰۰۰'), 1200000)
  assert.equal(amount(fa(125000)), 125000)
})

test('a recurring series begins on its start date, includes both bounds and sorts multiple slots', () => {
  const slots = [...student.slots, { day: 6, time: '09:00', minutes: 60 }]
  const state = data([], [], [{ ...student, slots }])
  const lessons = schedule(state, day(-7), day(7))
  assert.deepEqual(
    lessons.map((l) => [l.date, l.time, l.minutes]),
    [
      [start, '09:00', 60],
      [start, '16:00', 90],
      [day(7), '09:00', 60],
      [day(7), '16:00', 90],
    ],
  )
  assert.equal(new Set(lessons.map((l) => l.id)).size, 4)
  assert.deepEqual(schedule(state, start, start), lessons.slice(0, 2))
  assert.deepEqual(state.lessons, [])
})

test('moving an occurrence across weeks removes the original without changing future slots or payment links', () => {
  const [original, next] = schedule(data(), start, day(7))
  const moved = { ...original, date: day(9), time: '12:00' }
  const state = data([moved], [payment('p', 100, original.id)])
  assert.deepEqual(schedule(state, start, day(6)), [])
  assert.deepEqual(schedule(state, day(7), day(13)), [next, moved])
  assert.equal(account(state, student.id).prepaid, 100)
  const attended = { ...moved, status: 'held' }
  const updated = { ...state, lessons: replace(state.lessons, attended) }
  assert.deepEqual(schedule(updated, start, day(13)), [next, attended])
  assert.equal(account(updated, student.id).debt, 0)
  assert.equal(account(updated, student.id).prepaid, 0)
})

test('a saved manual lesson takes the weekly slot without hiding other students or later classes', () => {
  for (const status of ['planned', 'held', 'absent', 'cancelled']) {
    const manual = { ...occurrence('manual', 0, status), minutes: 60 }
    const state = data([manual], [], [student, second])
    assert.deepEqual(
      schedule(state, start, day(7)).map((l) => l.id),
      [manual.id, 'two/' + start + '/16:00', 'one/' + day(7) + '/16:00', 'two/' + day(7) + '/16:00'],
    )
  }
  const repeated = { ...student, slots: [...student.slots, ...student.slots] }
  assert.equal(schedule(data([], [], [repeated]), start, start).length, 1)
})

test('a move reserves the original weekly ID and the destination, including across date ranges', () => {
  const [original] = schedule(data(), start, start)
  const moved = { ...original, date: day(7) }
  const state = data([moved])
  assert.deepEqual(schedule(state, start, start), [])
  assert.deepEqual(schedule(state, day(7), day(7)), [moved])
  assert.equal(schedule(state, start, day(14)).length, 2)
})

test('reviewing a double charge never mutates the source, preserves work and all receipts, and ignores unrelated rows', () => {
  const [planned] = schedule(data(), start, start)
  const manual = { ...occurrence('manual', 0), homework: 'Practice', completed: true }
  const weekly = { ...planned, status: 'held', topic: 'Python' }
  const cancelled = occurrence('cancelled', 0, 'cancelled')
  const other = { ...manual, id: 'other', studentId: second.id }
  const next = { ...occurrence('next', 0), time: '18:00' }
  const payments = [payment('one', 60, manual.id), payment('two', 40, weekly.id), payment('three', 25)]
  const original = data([manual, cancelled, other, weekly, next], payments, [student, second])
  const snapshot = structuredClone(original)
  assert.deepEqual(duplicateLessons(original.lessons), [[manual, weekly]])
  const { merged, updated } = previewLessonMerge(original, slotId(manual))
  assert.deepEqual(original, snapshot)
  assert.deepEqual(merged, { ...weekly, homework: manual.homework, completed: true })
  assert.deepEqual(updated.lessons, [cancelled, other, merged, next])
  assert.deepEqual(updated.payments, [{ ...payments[0], lessonId: weekly.id }, ...payments.slice(1)])
  const result = account(updated, student.id)
  assert.equal(result.due(merged), 0)
  assert.equal(result.due(next), 75)
  assert.equal(result.total, 125)
  assert.equal(previewLessonMerge(updated, slotId(merged)).updated, undefined)
})

test('a planned advance and a manual held class merge without charging again or losing credit', () => {
  const [weekly] = schedule(data(), start, start)
  const attended = occurrence('extra', 0)
  const original = data(
    [weekly, attended],
    [payment('advance', 100, weekly.id), payment('cash', 100, attended.id)],
  )
  const { updated } = previewLessonMerge(original, weekly.id)
  const result = account(updated, student.id)
  assert.equal(result.held.length, 1)
  assert.equal(result.total, 200)
  assert.equal(result.credit, 100)
  assert.equal(result.debt, 0)
  assert.equal(result.prepaid, 0)
  assert.deepEqual(schedule(updated, start, start), result.held)
})

test('ambiguous duplicates require manual review instead of discarding different details or moved IDs', () => {
  const [planned, future] = schedule(data(), start, day(7))
  const row = { ...planned, topic: 'A', homework: 'One' }
  for (const patch of [
    { topic: 'B' },
    { homework: 'Two' },
    { minutes: 60 },
    { fee: 0 },
    { online: true },
    { id: future.id },
  ]) {
    const previous = data([row, { ...row, id: 'manual', ...patch }])
    const proposal = previewLessonMerge(previous, row.id)
    assert.ok(proposal.error)
    assert.equal(proposal.updated, undefined)
  }
})

test('only held classes affect counts and debt, using each recorded fee even after a rate change', () => {
  const state = data(
    [
      occurrence('later', 4, 'held', 120),
      occurrence('first', 0),
      occurrence('planned', 1, 'planned'),
      occurrence('absent', 2, 'absent'),
      occurrence('cancelled', 3, 'cancelled'),
      occurrence('free', 5, 'held', 0),
    ],
    [],
    [{ ...student, fee: 500 }],
  )
  const ledger = account(state, student.id)
  assert.deepEqual(
    ledger.held.map((l) => l.id),
    ['first', 'later', 'free'],
  )
  assert.equal(ledger.debt, 220)
  assert.equal(ledger.total, 0)
})

test('specific payments reserve their lesson first, general payments settle oldest debts, including partial balances', () => {
  const first = occurrence('first', 0)
  const next = occurrence('next', 7)
  const last = occurrence('last', 14)
  const ledger = account(
    data([last, next, first], [payment('specific', 90, 'next', day(9)), payment('general', 125)]),
    student.id,
  )
  assert.deepEqual(ledger.allocated.get('specific'), [{ lesson: next, amount: 90 }])
  assert.deepEqual(ledger.allocated.get('general'), [
    { lesson: first, amount: 100 },
    { lesson: next, amount: 10 },
    { lesson: last, amount: 15 },
  ])
  assert.equal(ledger.due(last), 85)
  assert.equal(ledger.total, 215)
  assert.equal(ledger.debt, 85)
  assert.equal(ledger.credit, 0)
})

test('advance payments attached to a planned class stay separate from unrelated debt', () => {
  const ledger = account(
    data(
      [occurrence('earlier', -7), occurrence('future', 7, 'planned')],
      [payment('prepaid', 100, 'future')],
    ),
    student.id,
  )
  assert.equal(ledger.prepaid, 100)
  assert.equal(ledger.debt, 100)
  assert.equal(ledger.credit, 0)
})

for (const status of ['cancelled', 'absent']) {
  test(status + ' prepayment carries to the next attended class and preserves surplus', () => {
    const state = data(
      [occurrence('old', -7), occurrence('missed', 0, status), occurrence('alsoMissed', 7, 'absent')],
      [payment('advance', 100, 'missed', day(-1))],
    )
    const before = account(state, student.id)
    assert.equal(before.credit, 100)
    assert.equal(before.prepaid, 0)
    assert.equal(before.debt, 100)
    const next = occurrence('next', 14, 'held', 60)
    const after = account({ ...state, lessons: [...state.lessons, next] }, student.id)
    assert.equal(after.credit, 40)
    assert.equal(after.debt, 100)
    assert.deepEqual(after.allocated.get('advance'), [{ lesson: next, amount: 60 }])
  })
}

test('archiving hides recurring and recorded classes but preserves accounts, deletion removes only the target', () => {
  const [first, other] = schedule(data([], [], [student, second]), start, start)
  const past = { ...first, status: 'held' }
  const p = payment('p', 40, first.id)
  const q = { ...payment('q', 100, other.id), studentId: second.id }
  const archived = data([past, other], [p, q], [{ ...student, archived: true }, second])
  assert.deepEqual(
    schedule(archived, start, day(7)).map((l) => l.studentId),
    [second.id, second.id],
  )
  const ledger = account(archived, student.id)
  assert.deepEqual(ledger.held, [past])
  assert.equal(ledger.total, 40)
  assert.equal(ledger.debt, 60)
  assert.deepEqual(removeStudent(archived, student.id), data([other], [q], [second]))
  assert.equal(archived.students.length, 2)
})
