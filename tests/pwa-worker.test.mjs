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
    writeWorker(dir, [...emitted, 'api/academy.js', 'assets/index.js.map', 'private.json'])
    return readFileSync(join(dir, 'sw.js'), 'utf8')
  }
}

function run(source) {
  const events = {}
  const calls = []
  const tabs = []
  const entries = new Map()
  const caches = {
    async open(name) {
      return {
        async addAll(requests) {
          for (const req of requests) entries.set(new URL(req.url).pathname, { req, name })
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
  runInNewContext(source, { self, Request, URL, caches, fetch: async () => 'network' })
  function fire(type, input = {}) {
    let response
    const record = (promise) => (response = promise)
    events[type]({ ...input, waitUntil: record, respondWith: record })
    return response
  }
  return { entries, calls, tabs, fire }
}

test('only revisioned static files are precached, including lazy chunks and fonts', async (t) => {
  const build = fixture(t)
  const source = build()
  assert.equal(build(), source)
  const { entries, fire } = run(source)
  await fire('install')
  for (const file of [
    ...emitted,
    'panel.html',
    'mascot.webp',
    'courses.webp',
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
