import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import handler from '../api/academy.js'
import { sessionCookie } from '../server/auth.mjs'
import { updateVault, vaultPage } from '../server/vault.mjs'

const start = Date.parse('2026-03-01T10:00:00Z')
const day = 86_400_000
const student = {
  id: 's1',
  name: 'نمونه آزمایشی',
  subject: 'Python',
  age: null,
  grade: '',
  phone: '',
  fee: 100,
  start: '2026-02-01',
  archived: false,
  slots: [],
}
const lesson = {
  id: 'l1',
  studentId: student.id,
  date: student.start,
  time: '10:00',
  minutes: 90,
  fee: 100,
  topic: 'تابع',
  homework: '',
  status: 'held',
}
const payment = {
  id: 'p1',
  studentId: student.id,
  date: student.start,
  amount: 40,
  lessonId: lesson.id,
  note: 'اول',
}
const other = { ...payment, id: 'p2', amount: 60, note: 'دوم' }
const empty = { students: [], lessons: [], payments: [] }
const data = { students: [student], lessons: [lesson], payments: [payment, other] }
const base = { backups: [], history: [], trash: [] }
const page = (vault, section, now, offset) =>
  vaultPage(
    vault,
    { section, offset },
    (status, body) => {
      assert.equal(status, 200)
      return body
    },
    now,
  )

test('lesson trash captures original links, before/after, FIFO position, undo and exact 30-day expiry', () => {
  const next = { ...data, lessons: [], payments: [{ ...other, lessonId: null }] }
  const vault = updateVault(base, data, next, false, start)
  const [removed, receipt] = vault.trash
  assert.equal(removed.kind, 'lesson')
  assert.deepEqual(removed.before, lesson)
  assert.deepEqual(removed.links, [payment, other])
  assert.equal(receipt.kind, 'payment')
  assert.equal(receipt.beforeNextId, other.id)
  const edited = vault.history.find((e) => e.action === 'edit')
  assert.deepEqual(edited.before, other)
  assert.deepEqual(edited.after, next.payments[0])
  assert.equal(page(vault, 'trash', start + 30 * day - 1).total, 2)
  assert.equal(page(vault, 'trash', start + 30 * day).total, 0)
  assert.equal(page(vault, 'history', start + 30 * day).total, 0)
  const undo = updateVault(vault, next, data, false, start + 1)
  assert.equal(undo.trash.length, 0)
  assert.equal(undo.history.length, 6)
  assert.deepEqual(undo.backups[0].data, data)
  assert.equal(vault.trash.length, 2)
})

test('version retention protects daily points and pre-change data even after a long inactive period', () => {
  let state = data
  let vault = base
  let now = start
  for (let i = 0; i < 50; i++) {
    now = start + Math.min(i, 35) * day + i
    const next = { ...state, lessons: [{ ...lesson, topic: 'lesson-' + i }] }
    vault = updateVault(vault, state, next, false, now)
    state = next
  }
  const list = page(vault, 'backups', now)
  assert.equal(list.items.length, 20)
  assert.equal(list.next, 20)
  assert.equal(list.total, 39)
  assert.equal(page(vault, 'backups', now, list.next).next, null)
  assert.deepEqual(vault.backups[0].data, state)
  const recent = updateVault(vault, state, data, false, now + 31 * day)
  assert.equal(recent.backups.length, 2)
  assert.deepEqual(recent.backups[1].data, state)
  assert.equal(recent.history.length, 1)
})

test('permanent student deletion redacts earlier copies while a full restore preserves its rollback point', () => {
  const second = { ...student, id: 's2', name: 'دوم' }
  const initial = { ...data, students: [student, second] }
  const withoutPayment = { ...initial, payments: [] }
  const vault = updateVault(base, initial, withoutPayment, false, start)
  const next = { ...empty, students: [second] }
  const erased = updateVault(vault, withoutPayment, next, false, start + 100)
  assert.ok(!JSON.stringify(erased).includes(student.name))
  assert.ok(erased.backups.every((point) => point.data.students[0].id === second.id))
  assert.equal(erased.trash.length, 0)
  assert.equal(erased.history.length, 0)
  const restored = updateVault(vault, withoutPayment, next, true, start + 100)
  assert.deepEqual(restored.backups[1].data, withoutPayment)
})

async function localServer(t) {
  const folder = mkdtempSync(join(tmpdir(), 'p10-recovery-'))
  const file = join(folder, 'data.json')
  delete process.env.VERCEL
  process.env.NODE_ENV = 'test'
  process.env.P10_DATA_FILE = file
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  process.env.ADMIN_PASSWORD = randomBytes(18).toString('hex')
  const server = createServer(handler)
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => {
    server.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const admin = sessionCookie().split(';')[0]
  async function send(body, cookie = admin) {
    const result = await fetch(origin, {
      method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.match(result.headers.get('cache-control'), /no-store/)
    return {
      status: result.status,
      body: await result.json(),
      cookie: result.headers.get('set-cookie')?.split(';')[0],
    }
  }
  const first = await send({ action: 'save', revision: 'new', data })
  assert.equal(first.status, 200)
  return { file, send, revision: first.body.revision }
}

test('only admin can list recovery points and retrieve a validated snapshot at the current revision', async (t) => {
  const { file, send, revision } = await localServer(t)
  const list = { action: 'vault', revision, section: 'backups' }
  const grant = await send({
    action: 'studentAccess',
    studentId: student.id,
    operation: 'issue',
    revision,
    accessVersion: 'disabled',
  })
  const session = await send({ action: 'studentLogin', code: grant.body.code }, '')
  assert.equal(session.status, 200)
  assert.equal((await send(list, '')).status, 401)
  assert.equal((await send(list, session.cookie)).status, 401)
  assert.equal((await send({ ...list, revision: 'new' })).status, 409)
  assert.equal((await send({ ...list, section: 'credentials' })).status, 400)
  assert.equal((await send({ ...list, offset: -1 })).status, 400)
  assert.equal((await send({ ...list, section: 'snapshot', id: '../../data.json' })).status, 400)
  const result = await send(list)
  assert.equal(result.status, 200)
  assert.equal(result.body.total, 1)
  const { id, at } = result.body.items[0]
  assert.deepEqual(result.body.items, [{ id, at, students: 1, lessons: 1, payments: 2 }])
  const snapshot = await send({ ...list, section: 'snapshot', id })
  assert.deepEqual(snapshot.body, { id, at, data })
  const saved = await send({ action: 'save', revision, data: { ...data, payments: [] } })
  assert.equal(saved.status, 200)
  const refs = readdirSync(file + '.vault')
  assert.equal(refs.length, 1)
  const raw = gunzipSync(readFileSync(join(file + '.vault', refs[0]))).toString()
  assert.doesNotMatch(raw, /"(?:portal|auth|grants|digest|password|accessVersion|library)":/)
  assert.ok(!raw.includes(grant.body.code))
  const current = await send({ ...list, section: 'trash', revision: saved.body.revision })
  assert.equal(current.body.total, 2)
})

test('competing saves keep a single committed generation, exactly matching the winner', async (t) => {
  const { file, send, revision } = await localServer(t)
  const commit = (p) => send({ action: 'save', revision, data: { ...data, payments: [p] } })
  const attempts = await Promise.all([commit(other), commit(payment)])
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409])
  const winner = attempts.find((r) => r.status === 200).body
  assert.equal(readdirSync(file + '.vault').length, 1)
  const trash = await send({ action: 'vault', section: 'trash', revision: winner.revision })
  assert.equal(trash.body.total, 1)
  assert.notEqual(trash.body.items[0].before.id, winner.data.payments[0].id)
})
