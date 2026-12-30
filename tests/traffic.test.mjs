import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { runInNewContext } from 'node:vm'
import traffic from '../api/traffic.js'
import { recentDays } from '../server/traffic.mjs'
import { sessionCookie } from '../server/auth.mjs'
import { studentCookie } from '../server/student.mjs'
import { readData, saveData } from '../server/storage.mjs'
import { defaultSite } from '../server/site-model.mjs'
import { saveSite } from '../server/site-store.mjs'

const file = () => process.env.P10_DATA_FILE + '.traffic.local'
let address
beforeEach((t) => {
  process.env.NODE_ENV = 'test'
  delete process.env.VERCEL
  process.env.ADMIN_PASSWORD = randomUUID()
  process.env.ADMIN_SECRET = randomUUID()
  const directory = mkdtempSync(join(tmpdir(), 'p10-traffic-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  process.env.P10_DATA_FILE = join(directory, 'records.json')
  address = randomUUID()
})

async function request(body, headers = {}, method = body === undefined ? 'GET' : 'POST') {
  const req = typeof body === 'string' ? Readable.from([Buffer.from(body)]) : { body }
  req.method = method
  req.socket = { remoteAddress: address }
  req.headers = {
    host: 'academy.test',
    ...(method === 'POST'
      ? { origin: 'https://academy.test', 'content-type': 'application/json' }
      : {}),
    ...headers,
  }
  const result = { headers: new Headers() }
  await traffic(req, {
    setHeader: (name, value) => result.headers.set(name, value),
    end(value) {
      result.status = this.statusCode
      if (value) result.body = JSON.parse(value)
    },
  })
  assert.match(result.headers.get('cache-control'), /private, no-store/)
  assert.ok(!result.headers.has('set-cookie'))
  return result
}

test('traffic contains day totals only and only the current teacher can read them', async () => {
  const stale = sessionCookie()
  const student = studentCookie({ id: randomBytes(18).toString('base64url') })
  const auth = { version: randomBytes(18).toString('base64url') }
  await saveData((await readData()).data, 'new', auth)
  const old = readFileSync(process.env.P10_DATA_FILE, 'utf8')
  for (const cookie of [undefined, stale, student])
    assert.equal((await request(undefined, { cookie })).status, 401)
  const site = defaultSite()
  site.courses[0].status = 'draft'
  await saveSite(site, 'new')
  const responses = await Promise.all([
    request(['home', 'preview:python', 'course:python', 'article:secret', 'path:09120000000']),
    request('["home","course:html-css","path:ai","practice","request:class"]'),
  ])
  assert.ok(responses.every((r) => r.status === 204 && !r.body))
  const report = await request(undefined, { cookie: sessionCookie(false, auth) })
  assert.equal(report.status, 200)
  const { today, days, labels } = report.body
  assert.deepEqual(days, {
    [today]: {
      home: 2,
      'preview:python': 1,
      'course:html-css': 1,
      'path:ai': 1,
      practice: 1,
      'request:class': 1,
    },
  })
  assert.equal(labels['path:ai'], site.paths[4].title)
  assert.equal(labels['course:python'], undefined)
  assert.deepEqual(JSON.parse(readFileSync(file(), 'utf8')), days)
  assert.equal(readFileSync(process.env.P10_DATA_FILE, 'utf8'), old)
})

test('rejects malformed events, limits writes and skips opted out visitors', async () => {
  assert.equal((await request([], {}, 'DELETE')).status, 405)
  assert.equal((await request(['home'], { origin: 'https://other.test' })).status, 403)
  assert.equal((await request(['home'], { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await request(' '.repeat(769))).status, 413)
  for (const body of [
    null,
    '{',
    {},
    '[]',
    ['practice:code'],
    ['home?name=sara'],
    ['__proto__'],
    Array(9).fill('home'),
  ])
    assert.equal((await request(body)).status, 400)
  for (const headers of [{ dnt: '1' }, { 'sec-gpc': '1' }])
    assert.equal((await request(['home'], headers)).status, 204)
  assert.ok(!existsSync(file()))
  for (let i = 0; i < 46; i++) await request([])
  const limited = await request(['home'])
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) > 0)
  assert.ok(!existsSync(file()))
})

test('last 30 Tehran days include today and corrupted counters cannot be overwritten', async () => {
  assert.deepEqual(
    recentDays(
      {
        '2026-12-01': { home: 4 },
        '2026-12-02': { home: 1 },
        '2026-12-31': { home: 5 },
      },
      '2026-12-31',
    ),
    { '2026-12-02': { home: 1 }, '2026-12-31': { home: 5 } },
  )
  const bad = '{"invalid":{"home":-1}}'
  writeFileSync(file(), bad)
  assert.equal((await request(['practice'])).status, 503)
  assert.equal(readFileSync(file(), 'utf8'), bad)
})

test('browser sends only bounded same-origin counters without credentials or URL details', () => {
  const source = readFileSync(new URL('../public/traffic.js', import.meta.url), 'utf8')
  const events = {},
    requests = []
  const addEventListener = (key, listener) => {
    events[key] = listener
  }
  function visit(navigator) {
    runInNewContext(source, {
      document: { addEventListener, querySelector: () => true },
      window: { addEventListener },
      location: { pathname: '/paths/python', search: '?phone=09120000000' },
      navigator: { onLine: true, ...navigator },
      fetch: async (url, options) => requests.push({ url, ...options }),
      URLSearchParams,
      setTimeout: () => 1,
      clearTimeout: () => {},
    })
  }
  visit({ doNotTrack: '1' })
  visit({ globalPrivacyControl: true })
  assert.deepEqual(events, {})
  visit({})
  events['p10-view-path']({ detail: 'web' })
  events['p10-practice']({ detail: { title: 'private', id: 'secret' } })
  events['p10-request']({ detail: 'consult' })
  events.pagehide()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, '/api/traffic')
  assert.equal(requests[0].credentials, 'omit')
  assert.equal(requests[0].referrerPolicy, 'origin')
  assert.deepEqual(JSON.parse(requests[0].body), [
    'path:python',
    'preview:web',
    'practice',
    'request:consult',
  ])
})

test('private Blob batches concurrent events and retries a competing counter update', async (t) => {
  process.env.VERCEL = '1'
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mockstore_for_test'
  delete process.env.BLOB_STORE_ID
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' }).format(Date.now())
  let data = { [today]: { home: 8 } }
  let etag = '"first"'
  const puts = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (init.method === 'PUT') {
      const headers = new Headers(init.headers)
      puts.push({ match: headers.get('x-if-match'), ttl: headers.get('x-ttl-days') })
      if (puts.length === 1) {
        data[today].home++
        etag = '"competing"'
        return Response.json({ error: { code: 'precondition_failed' } }, { status: 412 })
      }
      data = await new Response(init.body).json()
      return Response.json({ etag: '"done"', pathname: 'website/traffic-v1.json' })
    }
    const target = new URL(url)
    assert.equal(target.hostname, 'mockstore.private.blob.vercel-storage.com')
    assert.equal(target.pathname, '/website/traffic-v1.json')
    return Response.json(data, { headers: { etag } })
  })
  const responses = await Promise.all([request(['home']), request(['practice', 'home'])])
  assert.deepEqual(puts, [
    { match: '"first"', ttl: '30' },
    { match: '"competing"', ttl: '30' },
  ])
  assert.ok(responses.every((r) => r.status === 204))
  assert.deepEqual(data, { [today]: { home: 11, practice: 1 } })
})
