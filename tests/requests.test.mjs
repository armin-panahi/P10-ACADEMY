import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import handler from '../api/requests.js'
import { sessionCookie } from '../server/auth.mjs'
import { studentCookie } from '../server/student.mjs'
import { readData, saveData } from '../server/storage.mjs'

const form = { name: 'سارا  نیک‌نژاد', phone: '+۹۸ (۹۱۲) ۰۰۰-٠٠٠١', course: 'C++', website: '' }
const admin = (auth) => sessionCookie(false, auth).split(';')[0]
const file = () => process.env.P10_DATA_FILE + '.requests.local'
let address

beforeEach((t) => {
  delete process.env.VERCEL
  process.env.NODE_ENV = 'test'
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  process.env.ADMIN_PASSWORD = randomBytes(16).toString('hex')
  const dir = mkdtempSync(join(tmpdir(), 'p10-membership-'))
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
    ...(body === undefined
      ? {}
      : { origin: 'https://academy.test', 'content-type': 'application/json' }),
    ...headers,
    cookie,
  }
  const result = { headers: new Headers() }
  await handler(req, {
    setHeader: (name, value) => result.headers.set(name, value),
    end(value) {
      result.body = JSON.parse(value)
      result.status = this.statusCode
    },
  })
  assert.match(result.headers.get('cache-control'), /private, no-store/)
  assert.equal(result.headers.get('cross-origin-resource-policy'), 'same-origin')
  return result
}

test('public form normalizes local phone formats, deduplicates and never exposes the inbox', async () => {
  assert.equal((await request()).status, 401)
  const fake = await request({ ...form, website: 'bot.example' })
  assert.deepEqual(fake.body, { ok: true })
  assert.equal(existsSync(file()), false)
  for (const body of [
    JSON.stringify(form),
    { ...form, phone: '09120000001', course: ' c++ ' },
    { ...form, phone: '00989120000001' },
  ]) {
    const result = await request(body)
    assert.equal(result.status, 200)
    assert.deepEqual(result.body, fake.body)
    assert.equal(result.headers.has('set-cookie'), false)
  }
  assert.equal(existsSync(process.env.P10_DATA_FILE), false)
  assert.deepEqual((await readData()).data, { students: [], lessons: [], payments: [] })
  const list = await request(undefined, admin())
  const [row] = list.body.requests
  assert.deepEqual(list.body, {
    requests: [
      {
        id: row.id,
        name: 'سارا نیک‌نژاد',
        phone: '09120000001',
        course: 'C++',
        createdAt: new Date(row.createdAt).toISOString(),
      },
    ],
  })
})

test('only an unrevoked teacher can list or remove, and deletion is idempotent', async () => {
  await request(form)
  await request({ ...form, course: 'پایتون' })
  const old = admin()
  const { requests } = (await request(undefined, old)).body
  assert.deepEqual(
    requests.map((r) => r.course),
    ['پایتون', 'C++'],
  )
  const remove = { action: 'remove', id: requests[0].id }
  const auth = { version: randomBytes(18).toString('base64url') }
  await saveData((await readData()).data, 'new', auth)
  const initial = readFileSync(process.env.P10_DATA_FILE, 'utf8')
  const student = studentCookie({ id: randomBytes(18).toString('base64url') })
  for (const cookie of [undefined, old, student]) {
    assert.equal((await request(undefined, cookie)).status, 401)
    assert.equal((await request(remove, cookie)).status, 401)
  }
  const current = admin(auth)
  assert.equal((await request(remove, current, { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await request(undefined, current, { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await request({ ...remove, id: '../academy/v1.json' }, current)).status, 400)
  assert.deepEqual((await request(undefined, current)).body.requests, requests)
  for (let i = 0; i < 2; i++) assert.deepEqual((await request(remove, current)).body, { ok: true })
  assert.deepEqual((await request(undefined, current)).body.requests, [requests[1]])
  assert.equal(readFileSync(process.env.P10_DATA_FILE, 'utf8'), initial)
})

test('rejects cross-origin, oversized and malformed input before writing', async () => {
  assert.equal((await request(form, undefined, {}, 'PUT')).status, 405)
  assert.equal((await request(form, undefined, { origin: undefined })).status, 403)
  assert.equal((await request(form, undefined, { origin: 'https://bad.invalid' })).status, 403)
  assert.equal((await request(form, undefined, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await request({ ...form, name: 'س'.repeat(2080) })).status, 413)
  assert.equal((await request(' '.repeat(4097))).status, 413)
  assert.equal((await request('{broken')).status, 400)
  for (const body of [
    [],
    { action: 'login' },
    { ...form, phone: '02112345678' },
    { ...form, name: ' \u200c ' },
    { ...form, name: 'علی\u202eتست' },
    { ...form, name: 'سارا' + '\u0344'.repeat(60) },
    { ...form, course: '<b>JS</b>' },
    { ...form, course: 'a'.repeat(101) },
    { ...form, secret: true },
    { ...form, website: false },
  ]) {
    assert.equal((await request(body)).status, 400)
  }
  assert.equal(existsSync(file()), false)
})

test('eight submissions per window, including retries, are separate from admin access', async () => {
  for (let n = 0; n < 8; n++) assert.equal((await request(form)).status, 200)
  const limited = await request(form)
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) > 0)
  assert.equal((await request(undefined, admin())).status, 200)
})

test('expired requests are purged after 60 days and do not block resubmission', async (t) => {
  const start = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: start })
  await request(form)
  t.mock.timers.tick(60 * 86400000 - 1)
  assert.equal((await request(undefined, admin())).body.requests.length, 1)
  t.mock.timers.tick(1)
  assert.deepEqual((await request(undefined, admin())).body, { requests: [] })
  assert.equal(readFileSync(file(), 'utf8').includes('09120000001'), false)
  await request(form)
  assert.equal((await request(undefined, admin())).body.requests.length, 1)
})

test('full and damaged inboxes fail closed without losing records', async () => {
  await request(form)
  const state = JSON.parse(readFileSync(file(), 'utf8'))
  const requests = Array.from({ length: 500 }, () => ({ ...state.requests[0], id: randomUUID() }))
  for (const prior of [
    { ...state, requests },
    { ...state, requests: [{ ...requests[0], secret: true }] },
    null,
  ]) {
    writeFileSync(file(), JSON.stringify(prior))
    const result = await request({ ...form, course: 'Python' })
    assert.equal(result.status, 503)
    assert.deepEqual(result.body, { error: 'unavailable' })
    assert.equal(readFileSync(file(), 'utf8'), JSON.stringify(prior))
  }
})

test('private Blob creates conditionally, retries stale writes and never alters student data', async (t) => {
  process.env.VERCEL = '1'
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mockstore_for_test'
  delete process.env.BLOB_STORE_ID
  const path = 'membership/requests-v1.json'
  const writes = []
  const reads = []
  let rows
  let conflict = true
  let headCalls = 0
  let etag = '"first"'
  // Keep the real SDK's serialization, but send every request to an in-memory store.
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const target = new URL(url)
    const headers = new Headers(init.headers)
    if (init.method === 'PUT') {
      const incoming = await new Response(init.body).json()
      writes.push({
        path: target.searchParams.get('pathname'),
        access: headers.get('x-vercel-blob-access'),
        match: headers.get('x-if-match'),
        overwrite: headers.get('x-allow-overwrite'),
        ttl: headers.get('x-ttl-days'),
      })
      if (rows && conflict) {
        conflict = false
        rows.unshift({ ...rows[0], id: randomUUID(), course: 'Java' })
        etag = '"racing"'
        return Response.json({ error: { code: 'precondition_failed' } }, { status: 412 })
      }
      if (rows) etag = '"updated"'
      rows = incoming
      return Response.json({ pathname: path, etag })
    }
    if (target.searchParams.get('url') === path) {
      if (++headCalls === 1) {
        rows.unshift({ ...rows[0], id: randomUUID(), course: 'SQL' })
        etag = '"compressed"'
      }
      return Response.json({ pathname: path, etag })
    }
    if (target.pathname === '/academy/v1.json')
      return Response.json({ students: [], lessons: [], payments: [] }, { headers: { etag: '"main"' } })
    reads.push(target.href)
    assert.equal(headers.get('accept-encoding'), 'identity')
    if (!rows) return new Response(null, { status: 404 })
    return Response.json(rows, { headers: { etag: headCalls < 2 ? 'W/' + etag : etag } })
  })
  assert.equal((await request(form, undefined, { origin: 'http://academy.test' })).status, 403)
  assert.equal((await request(form)).status, 200)
  assert.equal(reads.length, 1)
  assert.equal((await request({ ...form, course: 'Python' })).status, 200)
  assert.equal(headCalls, 2)
  const cookie = admin()
  const listed = (await request(undefined, cookie)).body.requests
  assert.deepEqual(
    listed.map((r) => r.course),
    ['Python', 'Java', 'SQL', 'C++'],
  )
  assert.equal((await request({ action: 'remove', id: listed[0].id }, cookie)).status, 200)
  assert.deepEqual(
    rows.map((r) => r.course),
    ['Java', 'SQL', 'C++'],
  )
  assert.deepEqual(
    [...new Set(reads)],
    ['https://mockstore.private.blob.vercel-storage.com/' + path + '?cache=0'],
  )
  assert.deepEqual(
    writes.map((r) => r.match),
    [null, '"compressed"', '"racing"', '"updated"'],
  )
  for (const write of writes) {
    assert.equal(write.path, path)
    assert.equal(write.access, 'private')
    assert.equal(write.overwrite, write.match ? '1' : '0')
    assert.equal(write.ttl, '60')
  }
})
