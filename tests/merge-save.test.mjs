import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeSave } from '../src/merge-save.ts'
import { account, newLesson, removeLesson, schedule } from '../src/domain.ts'

const a = {
  id: 'a',
  name: 'Test A',
  subject: 'JS',
  age: null,
  grade: '',
  phone: '',
  fee: 200,
  archived: false,
  slots: [],
  start: '2026-01-01',
}
const b = { ...a, id: 'b', name: 'Test B' }
const base = { students: [a, b], lessons: [], payments: [] }
const date = '2026-05-01'
const held = { ...newLesson(a, date, '14:00', 60, 'l1'), status: 'held' }
const payment = { id: 'p1', studentId: a.id, date, amount: 200, lessonId: held.id, note: '' }
const paid = { ...base, lessons: [held], payments: [payment] }
const other = { ...b, phone: '123' }
const latest = { ...base, students: [other, a] }

test('a lesson and its payment merge atomically, including after a lost response', () => {
  const merged = mergeSave(base, paid, latest)
  assert.deepEqual(merged, { ...paid, students: latest.students })
  assert.equal(account(merged, a.id).debt, 0)
  assert.equal(account(merged, a.id).credit, 0)
  assert.equal(mergeSave(base, paid, merged), 'applied')
  assert.equal(mergeSave(base, paid, { ...latest, lessons: [held] }), 'conflict')
  assert.equal(mergeSave(base, paid, { ...latest, payments: [payment] }), 'conflict')
})

test('prepayment saves one virtual lesson and does not replace a concurrent reschedule', () => {
  const recurring = { ...a, slots: [{ day: 5, time: '15:00', minutes: 60 }] }
  const from = { ...base, students: [recurring, b] }
  const [planned] = schedule(from, date, date)
  const draft = { ...from, lessons: [planned], payments: [{ ...payment, lessonId: planned.id }] }
  const fresh = { ...from, students: [recurring, other] }
  const next = mergeSave(from, draft, fresh)
  assert.equal(account(next, a.id).prepaid, 200)
  assert.equal(schedule(next, date, date).length, 1)
  assert.equal(
    mergeSave(from, draft, { ...fresh, lessons: [{ ...planned, time: '17:00' }] }),
    'conflict',
  )
})

test('different edits to the same student, lesson or payment cannot overwrite the server', () => {
  for (const [key, field] of [
    ['students', 'name'],
    ['lessons', 'topic'],
    ['payments', 'note'],
  ]) {
    const edit = (v) => ({ ...paid, [key]: [{ ...paid[key][0], [field]: v }, ...paid[key].slice(1)] })
    assert.equal(mergeSave(paid, edit('local'), edit('remote')), 'conflict')
    assert.deepEqual(
      mergeSave(paid, edit('local'), { ...paid, students: [a, other] })[key][0],
      edit('local')[key][0],
    )
  }
})

test('a second settlement, changed terms and a missing or archived owner require review', () => {
  const unpaid = { ...paid, payments: [] }
  for (const changed of [
    { ...paid, payments: [{ ...payment, id: 'p2' }] },
    { ...unpaid, lessons: [{ ...held, status: 'cancelled' }] },
    { ...unpaid, students: [{ ...a, fee: 250 }, b] },
    { ...unpaid, students: [{ ...a, archived: true }, b] },
    { ...base, students: [b] },
  ])
    assert.equal(mergeSave(unpaid, paid, changed), 'conflict')
})

test('new time collisions require review and unrelated time slots are preserved', () => {
  const draft = { ...base, lessons: [held] }
  const fresh = (time) => ({ ...base, lessons: [newLesson(b, date, time, 60, 'l2')] })
  assert.equal(mergeSave(base, draft, fresh('14:30')), 'conflict')
  const after = fresh('15:00')
  assert.deepEqual(mergeSave(base, draft, after).lessons, [...after.lessons, held])
})

test('an unrelated rebase cannot append a duplicate lesson even when the time was already busy', () => {
  const planned = { ...held, id: 'scheduled', status: 'planned' }
  const initial = { ...base, lessons: [planned] }
  const fresh = { ...latest, lessons: [planned] }
  const duplicate = { ...paid, lessons: [planned, held] }
  assert.equal(mergeSave(initial, duplicate, fresh), 'conflict')
  const correct = {
    ...paid,
    lessons: [{ ...held, id: planned.id }],
    payments: [{ ...payment, lessonId: planned.id }],
  }
  assert.deepEqual(mergeSave(initial, correct, fresh), { ...correct, students: latest.students })
})

test('linked payments preserve new homework, but never silently pay a cancelled session', () => {
  const original = { ...base, lessons: [held] }
  const homework = { ...original, lessons: [{ ...held, homework: 'Practice' }] }
  assert.deepEqual(mergeSave(original, paid, homework), { ...homework, payments: [payment] })
  assert.deepEqual(mergeSave(original, homework, paid), { ...homework, payments: [payment] })
  const cancelled = { ...original, lessons: [{ ...held, status: 'cancelled' }] }
  assert.equal(mergeSave(original, paid, cancelled), 'conflict')
})

test('a stale batch cancel, deletion or archive cannot be retried automatically', () => {
  const second = newLesson(b, date, '15:00', 60, 'l2')
  const both = { ...paid, lessons: [held, second] }
  const remote = { ...both, students: [a, other] }
  const cancelled = both.lessons.map((row) => ({ ...row, status: 'cancelled' }))
  assert.equal(mergeSave(both, { ...both, lessons: cancelled }, remote), 'conflict')
  assert.equal(mergeSave(both, { ...both, payments: [] }, remote), 'conflict')
  assert.equal(mergeSave(both, { ...both, students: [{ ...a, archived: true }, b] }, remote), 'conflict')
})

test('a stale weekly booking cannot resurrect a deleted occurrence or lose a newer payment', () => {
  const recurring = { ...a, slots: [{ day: 5, time: '14:00', minutes: 60 }] }
  const initial = { ...base, students: [recurring, b] }
  const [planned] = schedule(initial, date, date)
  const saved = { ...initial, lessons: [planned] }
  const deleted = removeLesson(saved, planned.id)
  const settled = { ...saved, payments: [{ ...payment, lessonId: planned.id }] }
  assert.equal(mergeSave(initial, settled, deleted), 'conflict')
  assert.equal(mergeSave(saved, deleted, settled), 'conflict')
  assert.equal(mergeSave(saved, deleted, deleted), 'applied')
})
