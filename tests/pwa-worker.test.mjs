import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { randomUUID } from 'node:crypto'
import { writeWorker } from '../scripts/pwa.mjs'
import { sessionCookie, sessionVersion } from '../server/auth.mjs'

const origin = 'https://academy.example'
const emitted = ['assets/Panel-abc.js', 'assets/index-xyz.css', 'assets/font-abc.woff2']

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'p10-sw-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(new URL('../public/', import.meta.url), dir, { recursive: true })
  mkdirSync(join(dir, 'assets'))
  for (const file of ['index.html', 'panel.html', ...emitted]) writeFileSync(join(dir, file), 'static')
  return (html = 'v1') => {
    writeFileSync(join(dir, 'index.html'), html)
    writeWorker(dir, [
      ...emitted,
      'assets/buddy3d-optional.js',
      'api/academy.js',
      'assets/index.js.map',
      'private.json',
    ])
    return readFileSync(join(dir, 'sw.js'), 'utf8')
  }
}

function run(source, { existing = false, add = async () => {} } = {}) {
  const events = {}
  const calls = []
  const delays = []
  const tabs = []
  const entries = new Map()
  const caches = {
    async has() {
      return existing
    },
    async open(name) {
      return {
        async add(req) {
          await add(req)
          entries.set(new URL(req.url).pathname, { req, name })
        },
      }
    },
    async match(key, { cacheName }) {
      const saved = entries.get(key)
      return saved?.name === cacheName ? saved.req.url : undefined
    },
    async keys() {
      return ['unrelated', 'p10-academy-shell-outdated', entries.get('/').name]
    },
    async delete(name) {
      calls.push('delete ' + name)
      for (const [path, entry] of entries) if (entry.name === name) entries.delete(path)
    },
  }
  const self = {
    location: { origin },
    addEventListener: (type, cb) => (events[type] = cb),
    skipWaiting: async () => calls.push('skip'),
    clients: {
      claim: async () => calls.push('claim'),
      matchAll: async () => tabs,
      openWindow: async (url) => calls.push('open ' + url),
    },
  }
  const setTimeout = (resolve, ms) => {
    delays.push(ms)
    queueMicrotask(resolve)
  }
  runInNewContext(source, { self, Request, URL, caches, setTimeout, fetch: async () => 'network' })
  function fire(type, input = {}) {
    let response
    const record = (promise) => (response = promise)
    events[type]({ ...input, waitUntil: record, respondWith: record })
    return response
  }
  return { entries, calls, delays, tabs, fire }
}

test('only revisioned static files are precached, including lazy chunks and fonts', async (t) => {
  const build = fixture(t)
  const source = build()
  assert.equal(build(), source)
  const { entries, fire } = run(source)
  await fire('install')
  assert.equal(entries.has('/assets/buddy3d-optional.js'), false)
  for (const file of [
    ...emitted,
    'panel.html',
    'mascot.webp',
    'courses.webp',
    'buddy.webp',
    'learn-hero.webp',
    'learn-covers.webp',
    'paths.webp',
    'appearance.js',
    'navigation.js',
    'footer.js',
    'nav-icons.svg',
    'manifest.webmanifest',
    'student.webmanifest',
    'icon-maskable-512.png',
    'p10-logo.svg',
    'p10-logo-reverse.svg',
    'p10-mark.svg',
    'favicon.ico',
  ]) {
    assert.ok(entries.has('/' + file), file)
  }
  for (const [path, { req }] of entries) {
    assert.doesNotMatch(path, /api|\.map|private/)
    assert.equal(req.credentials, 'omit')
    assert.equal(req.redirect, 'error')
    assert.match(req.integrity, /^sha256-/)
  }
  const newer = run(build('v2'))
  await newer.fire('install')
  assert.notEqual(newer.entries.get('/').name, entries.get('/').name)
})

test('install retries only the interrupted public file with unchanged integrity and bounded concurrency', async (t) => {
  const attempts = []
  let active = 0
  let peak = 0
  let failures = 2
  const { fire, entries, delays, calls } = run(fixture(t)(), {
    async add(req) {
      attempts.push(req)
      active++
      peak = Math.max(peak, active)
      await Promise.resolve()
      active--
      if (req.url === origin + '/mascot.webp' && failures-- > 0) {
        throw new TypeError('interrupted')
      }
    },
  })
  await fire('install')
  assert.equal(peak, 4)
  assert.deepEqual(delays, [500, 1500])
  assert.deepEqual(calls, [])
  assert.equal(attempts.length, entries.size + 2)
  const retried = attempts.filter((req) => req.url === origin + '/mascot.webp')
  assert.equal(retried.length, 3)
  for (const req of retried) {
    assert.equal(req.method, 'GET')
    assert.equal(req.credentials, 'omit')
    assert.equal(req.redirect, 'error')
    assert.match(req.integrity, /^sha256-/)
    assert.equal(req.integrity, entries.get('/mascot.webp').req.integrity)
  }
  assert.ok(entries.has('/panel.html'))
})

test('a failed install drains its writes and removes only its own new revision', async (t) => {
  const attempts = []
  const { fire, entries, delays, calls } = run(fixture(t)(), {
    async add(req) {
      attempts.push(req.url)
      if (req.url === attempts[0]) throw new TypeError('integrity check failed')
      await new Promise((resolve) => setImmediate(resolve))
    },
  })
  await assert.rejects(fire('install'), /integrity check failed/)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(attempts.filter((url) => url === attempts[0]).length, 3)
  assert.equal(new Set(attempts).size, 4)
  assert.deepEqual(delays, [500, 1500])
  assert.equal(entries.size, 0)
  assert.equal(calls.length, 1)
  assert.match(calls[0], /^delete p10-academy-shell-[a-f0-9]{24}$/)
})

test('quota errors are final and a pre-existing cache is never deleted on install failure', async (t) => {
  const { fire, calls, delays } = run(fixture(t)(), {
    existing: true,
    async add() {
      throw new DOMException('storage full', 'QuotaExceededError')
    },
  })
  await assert.rejects(fire('install'), /storage full/)
  assert.deepEqual(delays, [])
  assert.deepEqual(calls, [])
})

test('offline shortcuts use the shell; API, writes and unknown URLs always bypass it', async (t) => {
  const { fire } = run(fixture(t)())
  await fire('install')
  function request(url, options = {}) {
    return fire('fetch', {
      request: {
        url: new URL(url, origin).href,
        method: 'GET',
        headers: new Headers(),
        ...options,
      },
    })
  }
  for (const url of ['/', '/index.html', '/?utm_source=link']) {
    assert.equal(await request(url, { mode: 'navigate' }), origin + '/')
  }
  for (const url of [
    '/?view=teacher',
    '/panel.html',
    '/index.html?view=student',
    '/?view=archive',
    '/?view=courses',
    '/?view=calendar',
    '/?view=students',
    '/?view=finance',
    '/?view=student',
  ]) {
    assert.equal(await request(url, { mode: 'navigate' }), origin + '/panel.html')
  }
  for (const file of emitted) assert.equal(await request(file), origin + '/' + file)
  for (const url of [
    '/api/academy',
    '/api/academy?reset',
    '/api/requests',
    '/api/video?view=student',
    '/missing',
    'https://other.example/',
  ]) {
    assert.equal(request(url, { mode: 'navigate' }), undefined)
  }
  assert.equal(request('/', { method: 'POST' }), undefined)
  assert.equal(request('/assets/Panel-abc.js?custom'), undefined)
  assert.equal(
    request('/assets/Panel-abc.js', { headers: new Headers({ range: 'bytes=0-5' }) }),
    undefined,
  )
})

test('updates wait for consent, clear only obsolete P10 shell caches and claim clients', async (t) => {
  const { fire, calls } = run(fixture(t)())
  await fire('install')
  await fire('message', { data: { type: 'UNKNOWN' } })
  assert.deepEqual(calls, [])
  await fire('message', { data: { type: 'SKIP_WAITING' } })
  await fire('activate')
  assert.deepEqual(calls, ['skip', 'delete p10-academy-shell-outdated', 'claim'])
})

test('reminders open the calendar or focus the existing app without navigating away', async (t) => {
  const { fire, tabs, calls } = run(fixture(t)())
  const notification = { close: () => calls.push('close') }
  tabs.push({
    url: origin + '/',
    focus: () => assert.fail('teacher reminders must not hijack the public home page'),
  })
  tabs.push({
    url: origin + '/?view=student',
    focus: () => assert.fail('teacher reminders must never focus a student portal'),
  })
  await fire('notificationclick', { notification })
  tabs.push({
    url: origin + '/?view=students',
    focus: async () => calls.push('focus'),
    postMessage: (data) => calls.push(data.type),
  })
  await fire('notificationclick', { notification })
  assert.deepEqual(calls, ['close', 'open /?view=calendar', 'close', 'focus', 'OPEN_CALENDAR'])
})

test('local preview accounts use separate cookies and session scope from development', () => {
  delete process.env.VERCEL
  process.env.NODE_ENV = 'development'
  process.env.ADMIN_SECRET = randomUUID()
  process.env.ADMIN_PASSWORD = randomUUID()
  process.env.P10_LOCAL_PREVIEW = '1'
  const cookie = sessionCookie().split(';')[0]
  assert.match(cookie, /^p10-preview=/)
  assert.equal(sessionVersion({ headers: { cookie } }), 'initial')
  delete process.env.P10_LOCAL_PREVIEW
  assert.equal(sessionVersion({ headers: { cookie } }), null)
  assert.equal(sessionVersion({ headers: { cookie: cookie.replace('p10-preview=', 'p10=') } }), null)
})
