import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import handler from '../api/academy.js'
import { sessionCookie } from '../server/auth.mjs'
import { readData, saveData } from '../server/storage.mjs'

const server = createServer(handler)
const directory = mkdtempSync(join(tmpdir(), 'p10-test-'))
const login = { action: 'login', password: randomBytes(24).toString('hex') }
const empty = { students: [], lessons: [], payments: [] }
const data = {
  students: [
    {
      id: 's1',
      name: 'نمونه',
      age: 12,
      grade: 'ششم',
      phone: '',
      subject: 'Python',
      fee: 250000,
      start: '2026-01-01',
      archived: false,
      slots: [{ day: 2, time: '13:00', minutes: 90 }],
    },
  ],
  lessons: [
    {
      id: 'l1',
      studentId: 's1',
      date: '2026-01-06',
      time: '13:00',
      minutes: 90,
      status: 'held',
      fee: 250000,
      topic: 'حلقه',
      homework: '',
    },
  ],
  payments: [
    {
      id: 'p1',
      studentId: 's1',
      date: '2026-01-09',
      amount: 250000,
      lessonId: 'future',
      note: '',
    },
  ],
}

let origin
before(async () => {
  delete process.env.VERCEL
  process.env.NODE_ENV = 'test'
  process.env.P10_DATA_FILE = join(directory, 'data.json')
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  process.env.ADMIN_PASSWORD = login.password
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + server.address().port
})

after(() => {
  server.close()
  rmSync(directory, { recursive: true, force: true })
})

async function request(body, cookie = '', headers = {}) {
  const res = await fetch(origin + '/api', {
    method: body ? 'POST' : 'GET',
    headers: { origin, 'Content-Type': 'application/json', cookie, ...headers },
    body: JSON.stringify(body),
  })
  assert.match(res.headers.get('cache-control'), /no-store/)
  return {
    status: res.status,
    body: await res.json(),
    headers: res.headers,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
  }
}

test('requires authentication, rejects cross-origin requests, forged cookies and non-JSON writes', async () => {
  assert.equal((await request()).status, 401)
  assert.equal((await request({ action: 'save', data })).status, 401)
  assert.equal((await request({ ...login, password: 'bad' })).status, 401)
  assert.equal((await request(login, '', { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await request(login, '', { 'Content-Type': 'text/plain' })).status, 415)
  const { status, cookie, headers } = await request(login)
  assert.equal(status, 200)
  assert.match(headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  const forged = cookie.slice(0, -1) + (cookie.endsWith('j') ? 'u' : 'j')
  assert.equal((await request(undefined, forged)).status, 401)
  assert.equal((await request(undefined, cookie)).status, 200)
  const logout = await request({ action: 'logout' }, cookie)
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal((await request(undefined, logout.cookie)).status, 401)
})

test('accepts one simultaneous save per revision and persists the new snapshot', async () => {
  const { cookie, body } = await request(login)
  assert.deepEqual(body.data, empty)
  const save = () => request({ action: 'save', data, revision: body.revision }, cookie)
  const attempts = await Promise.all([save(), save()])
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409])
  const fresh = await request(login)
  assert.notEqual(fresh.body.revision, body.revision)
  assert.deepEqual(fresh.body.data, data)
  const clear = await request({ action: 'save', data: empty, revision: fresh.body.revision }, cookie)
  assert.equal(clear.status, 200)
  assert.deepEqual((await request(undefined, cookie)).body.data, empty)
})

test('rejects invalid snapshots atomically', async () => {
  const { cookie, body } = await request(login)
  const malformed = [
    { students: [] },
    { ...data, students: [] },
    { ...data, payments: data.payments.concat(data.payments) },
    { ...data, payments: [{ ...data.payments[0], amount: -1 }] },
    { ...data, lessons: [{ ...data.lessons[0], date: '2026-02-29' }] },
    { ...data, lessons: [{ ...data.lessons[0], status: 'unknown' }] },
  ]
  for (const bad of malformed) {
    assert.equal(
      (await request({ action: 'save', data: bad, revision: body.revision }, cookie)).status,
      400,
    )
  }
  assert.equal((await request({ action: 'save', data, revision: '*' }, cookie)).status, 400)
  assert.deepEqual((await request(undefined, cookie)).body, body)
})

test('secret rotation invalidates existing sessions and missing configuration fails closed', async () => {
  const { cookie } = await request(login)
  delete process.env.ADMIN_SECRET
  assert.equal((await request(undefined, cookie)).status, 503)
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  assert.equal((await request(undefined, cookie)).status, 401)
})

test('throttles repeated failed attempts', async () => {
  for (let i = 0; i < 8; i++) {
    assert.equal((await request({ ...login, password: 'bad' })).status, 401)
  }
  const result = await request(login)
  assert.equal(result.status, 429)
  assert.ok(Number(result.headers.get('retry-after')) > 0)
})

test('production uses private uncached Blob reads and conditional writes via SDK', async (t) => {
  process.env.VERCEL = '1'
  delete process.env.BLOB_STORE_ID
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mockstore_for_test'
  t.after(() => {
    delete process.env.VERCEL
  })
  assert.match(sessionCookie(), /^__Host-p10=.*; Secure$/)
  let writeHeaders
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (init.method === 'GET') {
      assert.match(String(url), /private\.blob\.vercel-storage\.com\/academy\/v1\.json\?cache=0/)
      return Response.json(data, { headers: { etag: '"123"' } })
    }
    writeHeaders = new Headers(init.headers)
    if (writeHeaders.get('x-if-match') === '"stale"') {
      return Response.json({ error: { code: 'precondition_failed' } }, { status: 412 })
    }
    return Response.json({ etag: '"456"', pathname: 'academy/v1.json' })
  })
  const current = await readData()
  assert.deepEqual(current, { data, revision: '"123"' })
  assert.deepEqual(await saveData(empty, current.revision), { data: empty, revision: '"456"' })
  assert.equal(writeHeaders.get('x-if-match'), '"123"')
  assert.equal(writeHeaders.get('x-vercel-blob-access'), 'private')
  assert.equal(await saveData(data, '"stale"'), null)
  await saveData(data, 'new')
  assert.notEqual(writeHeaders.get('x-allow-overwrite'), '1')
})
