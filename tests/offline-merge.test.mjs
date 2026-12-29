import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeOffline, mergeSave } from '../src/merge-save.ts'
import { pendingResolution } from '../src/reconcile.ts'
import { account, newLesson } from '../src/domain.ts'

const a = {
  id: 'a',
  name: 'نمونه یک',
  subject: 'JS',
  age: null,
  grade: '',
  phone: '',
  fee: 100,
  archived: false,
  slots: [],
  start: '2026-01-01',
}
const b = { ...a, id: 'b', name: 'نمونه دو' }
const date = '2026-05-01'
const slot = { day: 5, time: '14:00', minutes: 60 }
const held = { ...newLesson(a, date, '14:00', 60, 'l1'), status: 'held' }
const payment = { id: 'p1', studentId: a.id, date, amount: 40, lessonId: held.id, note: '' }
const second = { ...payment, id: 'p2', amount: 60 }
const base = { students: [a, b], lessons: [], payments: [] }
const local = { ...base, lessons: [held], payments: [payment, second] }
const snapshot = (data, revision, syncBase) => ({ data, revision, twoFactor: false, syncBase })
const pending = (data, original = base) => snapshot(data, 'before', original)
const fresh = (data) => snapshot(data, 'after')

test('several pending changes merge with an independent student once, preserving other records', () => {
  const updated = { ...a, grade: 'جدید' }
  const draft = { ...local, students: [b, updated] }
  const other = { ...b, phone: '123' }
  const another = { ...payment, id: 'p3', studentId: b.id, lessonId: null }
  const remote = { ...base, students: [other, a], payments: [another] }
  const merged = pendingResolution(pending(draft), fresh(remote))
  assert.deepEqual(merged, {
    students: [other, updated],
    lessons: [held],
    payments: [another, payment, second],
  })
  assert.equal(account(merged, a.id).debt, 0)
  assert.equal(account(merged, b.id).credit, 40)
  assert.equal(pendingResolution(pending(draft), fresh(merged)), 'applied')
  assert.deepEqual(remote.payments, [another])
  assert.deepEqual(mergeOffline(base, draft, { ...remote, students: [other] }), 'conflict')
})

test('offline payment can coexist with independent homework but never a competing settlement', () => {
  const unpaid = { ...base, lessons: [held] }
  const homework = { ...held, homework: 'Practice' }
  const withHomework = { ...unpaid, lessons: [homework] }
  const merged = mergeOffline(unpaid, local, withHomework)
  assert.deepEqual(merged, { ...local, lessons: [homework] })
  assert.deepEqual(mergeOffline(unpaid, withHomework, local), merged)
  const rates = [
    { date: a.start, fee: 100 },
    { date, fee: 100, mode: 'hour' },
  ]
  const schedules = [{ date, slots: [slot] }]
  for (const other of [
    { ...unpaid, payments: [{ ...payment, id: 'another-id' }] },
    { ...unpaid, lessons: [{ ...held, status: 'cancelled' }] },
    { ...unpaid, lessons: [{ ...held, minutes: 30 }] },
    { ...unpaid, lessons: [{ ...held, plan: { date, mode: 'monthly', fee: 100 } }] },
    { ...unpaid, students: [{ ...a, rates }, b] },
    { ...unpaid, students: [{ ...a, schedules }, b] },
    { ...unpaid, students: [{ ...a, archived: true }, b] },
  ]) {
    assert.equal(mergeOffline(unpaid, local, other), 'conflict')
    assert.equal(mergeSave(unpaid, { ...unpaid, payments: [payment] }, other), 'conflict')
  }
})

test('legacy pending data and strict operations never replace a different revision', () => {
  const old = snapshot(local, 'before')
  assert.equal(pendingResolution(old, fresh(base)), 'conflict')
  assert.equal(pendingResolution(old, fresh(local)), 'applied')
  assert.equal(pendingResolution(old, snapshot(base, 'before')), local)
  const remote = { ...local, students: [a, { ...b, grade: '03' }] }
  for (const draft of [
    { ...local, lessons: [] },
    { ...local, payments: [payment] },
    { ...local, students: [b] },
    { ...local, students: [{ ...a, archived: true }, b] },
    { ...local, payments: [{ ...payment, studentId: b.id }, second] },
  ])
    assert.equal(mergeOffline(local, draft, remote), 'conflict')
})

test('new lesson overlaps, overlapping weekly programs and same-record edits need review', () => {
  const busy = { ...base, lessons: [newLesson(b, date, '14:20', 30, 'l2')] }
  const available = { ...base, lessons: [newLesson(b, date, '15:00', 30, 'l3')] }
  const shifted = { ...base, students: [{ ...a, slots: [slot] }, b] }
  const weekly = { ...base, students: [a, { ...b, slots: [slot] }] }
  for (const draft of [local, shifted]) {
    assert.equal(mergeOffline(base, draft, busy), 'conflict')
    assert.equal(mergeOffline(base, draft, weekly), 'conflict')
    assert.deepEqual(mergeOffline(base, draft, available).lessons, [
      ...available.lessons,
      ...draft.lessons,
    ])
  }
  assert.equal(
    mergeOffline(base, shifted, { ...base, students: [{ ...a, name: 'ویرایش' }, b] }),
    'conflict',
  )
})

test('a new student and their first lesson may synchronize together without stale ownership changes', () => {
  const initial = { ...base, students: [b] }
  const other = { ...b, name: 'به‌روز' }
  const merged = mergeOffline(initial, local, { ...initial, students: [other] })
  assert.deepEqual(merged, { ...local, students: [other, a] })
  const disputed = { ...base, students: [b, { ...a, name: 'پروندهٔ متفاوت' }] }
  assert.equal(mergeOffline(initial, local, disputed), 'conflict')
})
