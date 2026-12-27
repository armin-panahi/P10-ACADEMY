import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import handler from '../api/academy.js'

const server = createServer(handler)
const password = randomBytes(24).toString('hex')
const directory = mkdtempSync(join(tmpdir(), 'p10-students-'))
let origin
before(async () => {
  delete process.env.VERCEL
  process.env.NODE_ENV = 'test'
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  process.env.ADMIN_PASSWORD = password
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + server.address().port
})
after(() => {
  server.close()
  rmSync(directory, { recursive: true, force: true })
})

async function request(body, cookie = '', headers = {}) {
  const res = await fetch(origin + '/api/academy', {
    method: body ? 'POST' : 'GET',
    headers: { origin, 'Content-Type': 'application/json', cookie, ...headers },
    body: JSON.stringify(body),
  })
  assert.match(res.headers.get('cache-control'), /no-store/)
  const setCookie = res.headers.get('set-cookie')
  return { status: res.status, body: await res.json(), setCookie, cookie: setCookie?.split(';')[0] }
}

const ids = ['first', 'second']
const data = {
  students: ids.map((id) => ({
    id,
    name: 'Name-' + id,
    age: 14,
    birthday: '2012-01-01',
    grade: 'private-grade',
    phone: 'private-contact',
    guardian: 'private-guardian',
    guardianPhone: 'private-family-contact',
    fee: 250000,
    subject: 'Python',
    slots: [{ day: 2, time: '14:30', minutes: 60 }],
    start: '2026-01-01',
    archived: false,
    learning: {
      level: 'Starter',
      notes: 'private-teacher-notes',
      projects: 'private-project',
      strengths: 'private-strengths',
      focus: 'private-focus',
      topics: [{ id: 'topic-' + id, title: 'Functions', state: 'current' }],
    },
  })),
  lessons: ids.map((id) => ({
    id: 'lesson-' + id,
    studentId: id,
    date: '2026-01-06',
    time: '14:30',
    minutes: 60,
    status: 'held',
    fee: 250000,
    topic: 'Functions',
    homework: 'Exercise-' + id,
  })),
  payments: ids.map((id) => ({
    id: 'payment-' + id,
    studentId: id,
    lessonId: 'lesson-' + id,
    amount: 100000,
    date: '2026-01-06',
    note: 'private-receipt-note',
  })),
}

async function setup() {
  process.env.P10_DATA_FILE = join(directory, randomUUID() + '.json')
  const admin = await request({ action: 'login', password })
  assert.equal(admin.status, 200)
  const initial = await request({ action: 'save', revision: admin.body.revision, data }, admin.cookie)
  assert.equal(initial.status, 200)
  const revision = initial.body.revision
  async function access(operation, studentId = 'first', rev = revision, accessVersion) {
    if (operation !== 'status' && accessVersion === undefined) {
      const status = await access('status', studentId, rev)
      if (status.status !== 200) return status
      accessVersion = status.body.accessVersion
      assert.equal(typeof accessVersion, 'string')
    }
    return request(
      { action: 'studentAccess', operation, studentId, revision: rev, accessVersion },
      admin.cookie,
    )
  }
  const issue = async (id) => {
    const result = await access('issue', id)
    assert.equal(result.status, 200)
    assert.equal(result.body.enabled, true)
    assert.ok(result.body.code)
    return result.body.code
  }
  const save = (next, rev = revision) =>
    request({ action: 'save', revision: rev, data: next }, admin.cookie)
  return { cookie: admin.cookie, access, issue, save, revision }
}

const login = (code) => request({ action: 'studentLogin', code })
const session = (cookie) => request({ action: 'studentSession' }, cookie)

function checkScope(result, id) {
  assert.equal(result.status, 200)
  const { students, lessons, payments } = result.body.data
  assert.deepEqual(
    students.map((s) => s.id),
    [id],
  )
  assert.equal(students[0].name, 'Name-' + id)
  assert.equal(students[0].subject, 'Python')
  assert.deepEqual(Object.keys(students[0].learning).sort(), ['level', 'topics'])
  assert.equal(students[0].learning.topics[0].title, 'Functions')
  for (const field of ['phone', 'age', 'guardian', 'guardianPhone', 'grade', 'birthday', 'archived'])
    assert.ok(!(field in students[0]))
  assert.deepEqual(
    lessons.map((l) => l.studentId),
    [id],
  )
  assert.equal(lessons[0].homework, 'Exercise-' + id)
  assert.deepEqual(
    payments.map((p) => p.studentId),
    [id],
  )
  assert.equal(payments[0].amount, 100000)
  assert.equal(payments[0].lessonId, lessons[0].id)
  assert.ok(!('note' in payments[0]))
  const encoded = JSON.stringify(result.body)
  assert.doesNotMatch(
    encoded,
    /private-|2012-01-01|"(?:auth|password|twoFactor|revision|grants|access|code)":/,
  )
  assert.ok(!encoded.includes(id === 'first' ? 'second' : 'first'))
}

test('admin-only issuance keeps the code out of storage, snapshots and status responses', async () => {
  const { cookie, access, issue, revision } = await setup()
  const grant = { action: 'studentAccess', operation: 'issue', studentId: 'first', revision }
  assert.equal((await request(grant)).status, 401)
  assert.equal((await request(grant, cookie, { origin: 'https://other.invalid' })).status, 403)
  const before = await access('status')
  assert.equal(before.body.enabled, false)
  assert.equal((await access('status', 'missing')).status, 404)
  assert.equal((await access('issue', 'first', 'stale', before.body.accessVersion)).status, 409)
  const code = await issue()
  const status = await access('status')
  assert.equal(status.status, 200)
  assert.equal(status.body.enabled, true)
  assert.notEqual(status.body.accessVersion, before.body.accessVersion)
  assert.equal((await access('revoke', 'first', revision, before.body.accessVersion)).status, 409)
  assert.equal((await access('issue', 'first', revision, before.body.accessVersion)).status, 409)
  assert.ok(!('code' in status.body))
  const current = await request(undefined, cookie)
  assert.deepEqual(current.body, { data, revision, twoFactor: false })
  const stored = readFileSync(process.env.P10_DATA_FILE, 'utf8')
  assert.ok(!stored.includes(code) && !stored.includes(code.replace(/[-\s]/g, '')))
})

test('student sessions are scoped to one student, read-only and separate from the admin cookie', async () => {
  const { cookie, issue, revision } = await setup()
  assert.equal((await session(cookie)).status, 401)
  assert.equal((await login('INVALID-CODE')).status, 401)
  const first = await login(await issue('first'))
  const second = await login(await issue('second'))
  checkScope(first, 'first')
  checkScope(second, 'second')
  assert.match(first.setCookie, /HttpOnly/i)
  assert.match(first.setCookie, /SameSite=Strict/i)
  assert.notEqual(first.cookie.split('=')[0], cookie.split('=')[0])
  checkScope(await session(first.cookie), 'first')
  checkScope(await session(second.cookie), 'second')
  const crossOrigin = await request({ action: 'studentSession' }, first.cookie, {
    origin: 'https://other.invalid',
  })
  assert.equal(crossOrigin.status, 403)
  const both = cookie + '; ' + first.cookie
  checkScope(await session(both), 'first')
  assert.deepEqual((await request(undefined, both)).body.data, data)
  assert.equal((await request(undefined, first.cookie)).status, 401)
  const save = { action: 'save', revision, data: { students: [], lessons: [], payments: [] } }
  assert.equal((await request(save, first.cookie)).status, 401)
  const grant = { action: 'studentAccess', operation: 'issue', studentId: 'second', revision }
  assert.equal((await request(grant, first.cookie)).status, 401)
  const logout = await request({ action: 'studentLogout' }, both)
  assert.equal(logout.status, 200)
  assert.match(logout.setCookie, /Max-Age=0/)
  assert.equal(logout.cookie.split('=')[0], first.cookie.split('=')[0])
  assert.equal((await session(logout.cookie)).status, 401)
  assert.deepEqual((await request(undefined, cookie)).body.data, data)
})

test('ordinary saves preserve access while code rotation and revocation invalidate old sessions', async () => {
  const { access, issue, save } = await setup()
  const code = await issue()
  const first = await login(code)
  const second = await login(await issue('second'))
  const edited = structuredClone(data)
  edited.lessons[0].homework = 'A new exercise'
  const saved = await save(edited)
  assert.equal(saved.status, 200)
  const revision = saved.body.revision
  assert.equal((await session(first.cookie)).body.data.lessons[0].homework, 'A new exercise')
  const rotated = await access('issue', 'first', revision)
  assert.equal(rotated.status, 200)
  assert.notEqual(rotated.body.code, code)
  assert.equal((await login(code)).status, 401)
  assert.equal((await session(first.cookie)).status, 401)
  const fresh = await login(rotated.body.code)
  assert.equal(fresh.status, 200)
  const revoked = await access('revoke', 'first', revision, rotated.body.accessVersion)
  assert.equal(revoked.status, 200)
  assert.equal(revoked.body.enabled, false)
  assert.equal((await session(fresh.cookie)).status, 401)
  assert.equal((await login(rotated.body.code)).status, 401)
  checkScope(await session(second.cookie), 'second')
})

test('only upcoming online lessons share meeting URLs, and unheld classes hide draft assignments', async () => {
  const { issue, save } = await setup()
  const code = await issue()
  const updated = structuredClone(data)
  const sample = updated.lessons[0]
  updated.lessons[0] = { ...sample, online: true, meeting: 'https://private-held.invalid' }
  const next = {
    ...sample,
    date: '2099-12-01',
    online: true,
    topic: 'private-topic',
    homework: 'private-draft',
  }
  updated.lessons.push(
    { ...next, id: 'future', status: 'planned', meeting: 'https://meeting.invalid' },
    { ...next, id: 'cancelled', status: 'cancelled', meeting: 'https://private-cancelled.invalid' },
    {
      ...next,
      id: 'past',
      date: '2000-01-01',
      status: 'planned',
      meeting: 'https://private-past.invalid',
    },
  )
  assert.equal((await save(updated)).status, 200)
  const result = await login(code)
  assert.equal(result.status, 200)
  assert.doesNotMatch(JSON.stringify(result.body), /private-/)
  const urls = result.body.data.lessons.map((l) => l.meeting).filter(Boolean)
  assert.deepEqual(urls, ['https://meeting.invalid'])
})

test('a formatted student code accepts localized digits, and the session expires', async (t) => {
  const { issue } = await setup()
  const code = await issue()
  const local = code
    .toLowerCase()
    .replaceAll('-', ' ')
    .replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[+digit])
  const student = await login(local)
  checkScope(student, 'first')
  const seconds = Number(/Max-Age=(\d+)/i.exec(student.setCookie)[1])
  assert.ok(seconds > 0)
  const expired = Date.now() + seconds * 1000 + 1
  t.mock.method(Date, 'now', () => expired)
  assert.equal((await session(student.cookie)).status, 401)
})

for (const mode of ['archive', 'delete', 'restore']) {
  test(mode + ' invalidates access even if the student ID returns', async () => {
    const { cookie, issue, save, revision, access } = await setup()
    const code = await issue()
    const first = await login(code)
    assert.equal(first.status, 200)
    const next = structuredClone(data)
    if (mode === 'archive') next.students[0].archived = true
    if (mode === 'delete') {
      next.students.shift()
      next.lessons.shift()
      next.payments.shift()
    }
    const result =
      mode === 'restore'
        ? await request({ action: 'restore', currentPassword: password, data, revision }, cookie)
        : await save(next)
    assert.equal(result.status, 200)
    assert.equal((await session(first.cookie)).status, 401)
    if (mode !== 'restore') {
      assert.equal((await access('status', 'first', result.body.revision)).status, 404)
      assert.equal((await save(data, result.body.revision)).status, 200)
    }
    assert.equal((await session(first.cookie)).status, 401)
    assert.equal((await login(code)).status, 401)
  })
}

test('student login throttling does not block the administrator', async () => {
  const { issue } = await setup()
  const code = await issue()
  assert.equal((await login(code)).status, 200)
  for (let i = 0; i < 8; i++) assert.equal((await login('INVALID-CODE')).status, 401)
  assert.equal((await login(code)).status, 429)
  assert.equal((await request({ action: 'login', password })).status, 200)
})
