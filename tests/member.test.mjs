import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import handler from '../api/member.js'
import { sessionCookie, sessionVersion } from '../server/auth.mjs'
import { studentCookie } from '../server/student.mjs'
import { readData, saveData } from '../server/storage.mjs'
import { readSite, saveSite } from '../server/site-store.mjs'

const phone = '09120000001'
const teacher = () => sessionCookie().split(';')[0]
const file = () => process.env.P10_DATA_FILE + '.members.local'
let address
beforeEach((t) => {
  for (const key of ['VERCEL', 'P10_SMS_URL', 'P10_SMS_TOKEN', 'P10_LOCAL_PREVIEW'])
    delete process.env[key]
  process.env.NODE_ENV = 'test'
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  process.env.ADMIN_PASSWORD = randomBytes(16).toString('hex')
  const dir = mkdtempSync(join(tmpdir(), 'p10-members-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  process.env.P10_DATA_FILE = join(dir, 'records.json')
  address = randomUUID()
})
async function request(body, cookie, headers = {}, method = body === undefined ? 'GET' : 'POST') {
  const req = typeof body === 'string' ? Readable.from([Buffer.from(body)]) : { body }
  req.method = method
  req.socket = { remoteAddress: address }
  req.headers = {
    host: 'academy.test',
    origin: 'https://academy.test',
    'content-type': 'application/json',
    ...headers,
    cookie,
  }
  const result = { headers: new Headers() }
  await handler(req, {
    setHeader: (name, value) => result.headers.set(name, value),
    end(value) {
      result.body = JSON.parse(value)
      result.status = this.statusCode
      result.cookie = result.headers.get('set-cookie')?.split(';')[0]
    },
  })
  assert.match(result.headers.get('cache-control'), /private, no-store/)
  assert.equal(result.headers.get('cross-origin-resource-policy'), 'same-origin')
  return result
}
const manage = async () => (await request({ action: 'manage' }, teacher())).body
async function ticket(number = phone) {
  const result = await request({ action: 'start', phone: number })
  assert.deepEqual(result.body, { delivery: 'teacher' })
  const row = (await manage()).requests.find((r) => r.phone === number)
  assert.ok(row)
  return { action: 'issue', id: row.id, confirm: true }
}
async function login(number = phone) {
  const issue = await ticket(number)
  const { code } = (await request(issue, teacher())).body
  const response = await request({ action: 'verify', phone: number, code })
  assert.equal(response.status, 200)
  return response.cookie
}

test('manual membership verifies once, separates sessions and never exposes the code to applicants', async () => {
  assert.deepEqual((await request()).body, { member: null, delivery: 'teacher' })
  assert.deepEqual(
    (await request(JSON.stringify({ action: 'start', phone: '+۹۸ (۹۱۲) ۰۰۰-٠٠٠١' }))).body,
    { delivery: 'teacher' },
  )
  const issue = await ticket()
  assert.equal((await manage()).requests.length, 1)
  const student = studentCookie({ id: randomBytes(18).toString('base64url') })
  for (const cookie of [undefined, student]) {
    for (const body of [
      { action: 'manage' },
      issue,
      { action: 'dismiss', id: issue.id },
      { action: 'link', studentId: 'abc' },
    ])
      assert.equal((await request(body, cookie)).status, 401)
  }
  assert.equal((await request({ ...issue, confirm: false }, teacher())).status, 400)
  const { code, expires } = (await request(issue, teacher())).body
  assert.match(code, /^\d{6}$/)
  assert.ok(expires > Date.now())
  assert.equal((await request(issue, teacher())).status, 409)
  assert.equal((await manage()).requests.length, 0)
  const stored = JSON.parse(readFileSync(file(), 'utf8')).data.challenges[0]
  assert.ok(stored.hash)
  assert.equal(stored.code, undefined)
  assert.equal((await request({ action: 'verify', phone: '09120000002', code })).status, 403)
  const verification = { action: 'verify', phone, code }
  const responses = await Promise.all([request(verification), request(verification)])
  const success = responses.find((r) => r.status === 200)
  assert.equal(responses.filter((r) => r.status === 403).length, 1)
  assert.match(success.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  assert.equal(sessionVersion({ headers: { cookie: success.cookie } }), null)
  assert.ok(!readFileSync(file(), 'utf8').includes(success.cookie.split('=')[1]))
  assert.deepEqual(success.body, { member: { phone, name: '', saved: [], paths: [], history: [] } })
  assert.equal((await request({ action: 'manage' }, success.cookie)).status, 401)
  assert.deepEqual((await request(undefined, teacher())).body, { member: null, delivery: 'teacher' })
  assert.equal((await request({ action: 'logout' }, success.cookie)).status, 200)
  assert.deepEqual((await request(undefined, success.cookie)).body, {
    member: null,
    delivery: 'teacher',
  })
  assert.equal(existsSync(process.env.P10_DATA_FILE), false)
})
test('expiry, dismissal and the wrong-code cap terminate a challenge', async () => {
  const issue = await ticket()
  assert.equal((await request({ ...issue, action: 'dismiss' }, teacher())).status, 200)
  assert.equal((await request(issue, teacher())).status, 409)
  const { code } = (await request(await ticket(), teacher())).body
  for (let i = 0; i < 5; i++)
    assert.equal((await request({ action: 'verify', phone, code: '000000' })).status, 403)
  assert.equal((await request({ action: 'verify', phone, code })).status, 403)
  const second = (await request(await ticket(), teacher())).body
  const data = JSON.parse(readFileSync(file(), 'utf8'))
  data.data.challenges[0].expires = Date.now() - 1
  writeFileSync(file(), JSON.stringify(data))
  assert.equal((await request({ action: 'verify', phone, code: second.code })).status, 403)
  assert.equal((await manage()).users.length, 0)
  await login()
  assert.equal((await request({ action: 'start', phone })).status, 429)
})
test('member links require explicit teacher confirmation, reject archived or duplicate links, never grant portal data', async () => {
  const cookie = await login()
  const other = await login('09120000002')
  const old = teacher()
  const students = ['first', 'second', 'archived'].map((id) => ({
    id,
    name: 'Private ' + id,
    age: 16,
    grade: '1',
    phone,
    fee: 1000,
    subject: 'Python',
    slots: [{ day: 1, time: '14:00', minutes: 60 }],
    start: '2026-01-01',
    archived: id === 'archived',
  }))
  const auth = { version: randomBytes(18).toString('base64url') }
  await saveData({ students, lessons: [], payments: [] }, 'new', auth)
  const admin = sessionCookie(false, auth).split(';')[0]
  const query = async () => (await request({ action: 'manage' }, admin)).body.users
  const [a, b] = await query()
  assert.equal(a.studentId, null)
  const link = { action: 'link', id: a.id, studentId: 'first', confirm: true }
  for (const id of [cookie, other, old]) assert.equal((await request(link, id)).status, 401)
  assert.equal((await request({ ...link, confirm: false }, admin)).status, 400)
  assert.equal((await request({ ...link, studentId: 'archived' }, admin)).status, 400)
  assert.equal((await request(link, admin)).status, 200)
  assert.equal((await query())[0].studentId, 'first')
  assert.equal((await request({ ...link, studentId: 'second' }, admin)).status, 409)
  assert.equal((await request({ ...link, id: b.id }, admin)).status, 409)
  assert.deepEqual((await request(undefined, cookie)).body, {
    member: { phone, name: '', saved: [], paths: [], history: [] },
  })
  assert.ok(!readFileSync(file(), 'utf8').includes('first'))
  assert.equal((await request({ ...link, studentId: null }, admin)).status, 200)
  assert.equal((await query())[0].studentId, null)
  assert.deepEqual((await readData()).data.students, students)
})
test('bookmarks and progress resolve published content, stay isolated and survive concurrent writes', async () => {
  const cookie = await login()
  const other = await login('09120000002')
  const send = (body) => request(body, cookie)
  const me = async () => (await request(undefined, cookie)).body.member
  assert.equal((await send({ action: 'profile', name: '<img>' })).status, 400)
  assert.equal((await send({ action: 'profile', name: 'سام', phone: '09120000002' })).status, 400)
  assert.equal((await send({ action: 'profile', name: 'سارا نیک‌نژاد' })).status, 200)
  const save = { action: 'save', key: 'course:python', saved: true }
  const progress = { action: 'progress', key: 'path:python', step: 0, done: true }
  const practice = { action: 'practice', id: 'py1', title: 'سلام پایتون', points: 30 }
  for (const body of [
    { ...save, key: 'path:unknown' },
    { ...save, title: 'fake' },
    { ...progress, step: 4 },
    { ...progress, step: -1 },
    { ...progress, key: save.key },
    { ...practice, points: 5000 },
  ])
    assert.equal((await send(body)).status, 400)
  const responses = await Promise.all(
    [save, save, progress, { ...progress, step: 2 }, practice].map(send),
  )
  assert.ok(responses.every((r) => r.status === 200))
  const user = await me()
  assert.equal(user.name, 'سارا نیک‌نژاد')
  assert.equal(user.saved.length, 1)
  assert.deepEqual(user.paths[0].steps, [0, 2])
  assert.equal(user.paths[0].total, 4)
  assert.equal(user.history[0].points, 30)
  assert.deepEqual((await request(undefined, other)).body.member.saved, [])
  assert.equal((await send({ ...progress, done: false })).status, 200)
  assert.deepEqual((await me()).paths[0].steps, [2])
  const { site, revision } = await readSite()
  const previous = site.paths[0].steps[2][0]
  site.paths[0].steps.reverse()
  const reordered = await saveSite(site, revision)
  assert.deepEqual((await me()).paths[0].steps, [1])
  assert.equal((await send({ ...progress, step: 2, stepTitle: previous })).status, 400)
  site.courses[0].status = 'draft'
  site.paths[0].published = false
  await saveSite(site, reordered.revision)
  assert.deepEqual((await me()).saved, [])
  assert.deepEqual((await me()).paths, [])
  assert.equal((await send(save)).status, 400)
  assert.equal((await send(progress)).status, 400)
  assert.equal((await send({ ...save, saved: false })).status, 200)
  assert.equal(existsSync(process.env.P10_DATA_FILE), false)
})
test('invalid requests and non-local origins are rejected before creating a member store', async () => {
  const start = { action: 'start', phone }
  for (const [body, headers, expected] of [
    [start, { origin: undefined }, 403],
    [start, { origin: 'https://other.test' }, 403],
    [start, { 'content-type': 'text/plain' }, 415],
    ['x'.repeat(4097), {}, 413],
    [{ ...start, phone: '123' }, {}, 400],
    [{ ...start, confirm: true }, {}, 400],
    ['bad', {}, 400],
  ])
    assert.equal((await request(body, '', headers)).status, expected)
  assert.equal((await request(start, '', {}, 'PUT')).status, 405)
  assert.equal(existsSync(file()), false)
})
test('an explicitly configured SMS gateway gets the one-time code only over HTTPS, failed sends can be retried', async (t) => {
  process.env.P10_SMS_URL = 'http://example.test'
  process.env.P10_SMS_TOKEN = 'fixture'
  let code
  const gateway = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.protocol, 'https:')
    assert.equal(init.headers.Authorization, 'Bearer fixture')
    assert.equal(init.redirect, 'error')
    code = JSON.parse(init.body).code
    return new Response(null, { status: 200 })
  })
  const start = { action: 'start', phone }
  assert.equal((await request(start)).status, 503)
  assert.equal(gateway.mock.callCount(), 0)
  process.env.P10_SMS_URL = 'https://example.test'
  assert.deepEqual((await request(start)).body, { delivery: 'sms' })
  assert.deepEqual((await request(start)).body, { delivery: 'sms' })
  assert.equal(gateway.mock.callCount(), 1)
  assert.equal((await request({ action: 'verify', phone, code })).status, 200)
})

test('consecutive practice and completed steps count once per Tehran day and reset after a gap', async (t) => {
  const real = Date.now
  let now = Date.parse('2026-12-28T20:29:50Z')
  Date.now = () => now
  t.after(() => {
    Date.now = real
  })
  const cookie = await login()
  const practice = async () =>
    (await request({ action: 'practice', id: 'py-loop', title: 'تمرین', points: 0 }, cookie)).body.member
      .study
  assert.equal((await practice()).count, 1)
  assert.equal((await practice()).count, 1)
  now += 20000
  const check = { action: 'progress', key: 'path:python', step: 0, done: true }
  assert.equal((await request(check, cookie)).body.member.study.count, 2)
  now += 86400_000
  assert.equal((await request(check, cookie)).body.member.study.count, 2)
  assert.equal((await practice()).count, 3)
  now += 2 * 86400_000
  assert.equal((await practice()).count, 1)
})
