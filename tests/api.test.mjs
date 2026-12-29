import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'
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

test('a second active lesson at the same start cannot add a class or payment', async (t) => {
  const file = process.env.P10_DATA_FILE
  process.env.P10_DATA_FILE = join(directory, 'lesson-guard.json')
  t.after(() => {
    process.env.P10_DATA_FILE = file
  })
  const { cookie, body } = await request(login)
  const save = (revision, data) => request({ action: 'save', revision, data }, cookie)
  const [held] = data.lessons
  const original = { ...data, payments: [{ ...data.payments[0], lessonId: held.id }] }
  const saved = await save(body.revision, original)
  assert.equal(saved.status, 200)
  const duplicate = { ...held, id: 's1/2026-01-06/13:00', minutes: 60 }
  for (const status of ['planned', 'held']) {
    const result = await save(saved.body.revision, {
      ...original,
      lessons: [{ ...duplicate, status }, held],
      payments: [...original.payments, { ...original.payments[0], id: 'p2', lessonId: duplicate.id }],
    })
    assert.equal(result.status, 422)
    assert.equal(result.body.error, 'duplicate_lesson')
    assert.deepEqual((await request(undefined, cookie)).body, saved.body)
  }
  const allowed = await save(saved.body.revision, {
    ...original,
    students: [...original.students, { ...original.students[0], id: 's2' }],
    lessons: [
      held,
      { ...duplicate, status: 'cancelled' },
      { ...held, id: 'absent', status: 'absent' },
      { ...held, id: 'later', time: '15:00' },
      { ...held, id: 'other', studentId: 's2' },
    ],
  })
  assert.equal(allowed.status, 200)
})

test('historical double bookings remain readable, editable and repairable', async (t) => {
  const file = process.env.P10_DATA_FILE
  process.env.P10_DATA_FILE = join(directory, 'historical.json')
  t.after(() => {
    process.env.P10_DATA_FILE = file
  })
  const [held] = data.lessons
  const planned = { ...held, id: 'old', status: 'planned' }
  const legacy = { ...data, lessons: [held, planned, { ...held, id: 'duplicate' }] }
  const initial = await saveData(legacy, 'new')
  const { cookie, body } = await request(login)
  assert.deepEqual(body.data, legacy)
  const save = (revision, lessons) =>
    request({ action: 'save', revision, data: { ...legacy, lessons } }, cookie)
  const edited = await save(initial.revision, [{ ...held, topic: 'HTML' }, ...legacy.lessons.slice(1)])
  assert.equal(edited.status, 200)
  const charge = await save(edited.body.revision, [
    held,
    { ...planned, status: 'held' },
    legacy.lessons[2],
  ])
  assert.equal(charge.status, 422)
  assert.equal((await save(edited.body.revision, [held])).status, 200)
})

test('secret rotation invalidates existing sessions and missing configuration fails closed', async () => {
  const { cookie } = await request(login)
  delete process.env.ADMIN_SECRET
  assert.equal((await request(undefined, cookie)).status, 503)
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  assert.equal((await request(undefined, cookie)).status, 401)
})

test('changing passwords and revoking sessions keep data private across saves and restores', async (t) => {
  const file = process.env.P10_DATA_FILE
  process.env.P10_DATA_FILE = join(directory, 'changed.json')
  t.after(() => {
    process.env.P10_DATA_FILE = file
  })
  const initial = await request(login)
  const second = await request(login)
  const newPassword = randomBytes(24).toString('hex')
  const change = {
    action: 'password',
    currentPassword: login.password,
    newPassword,
    revision: initial.body.revision,
  }
  assert.equal((await request(change)).status, 401)
  const bad = await request({ ...change, currentPassword: 'wrong' }, initial.cookie)
  assert.equal(bad.status, 403)
  assert.equal(bad.body.error, 'wrong_password')
  assert.equal((await request({ ...change, newPassword: 'short' }, initial.cookie)).status, 400)
  assert.equal((await request({ ...change, newPassword: login.password }, initial.cookie)).status, 400)
  const changed = await request(change, initial.cookie)
  assert.equal(changed.status, 200)
  assert.equal(changed.body.twoFactor, false)
  assert.deepEqual(Object.keys(changed.body).sort(), ['data', 'revision', 'twoFactor'])
  assert.equal((await request(undefined, second.cookie)).status, 401)
  assert.equal((await request(undefined, initial.cookie)).status, 401)
  assert.equal((await request(login)).status, 401)
  const saved = await request(
    { action: 'save', revision: changed.body.revision, data, auth: {} },
    changed.cookie,
  )
  assert.equal(saved.status, 200)
  const revoke = { action: 'revoke', currentPassword: newPassword, revision: saved.body.revision }
  assert.equal(
    (await request({ ...revoke, revision: changed.body.revision }, changed.cookie)).status,
    409,
  )
  const revoked = await request(revoke, changed.cookie)
  assert.equal(revoked.status, 200)
  assert.deepEqual(revoked.body.data, data)
  assert.equal((await request(undefined, changed.cookie)).status, 401)
  const restore = {
    action: 'restore',
    data: empty,
    revision: revoked.body.revision,
    currentPassword: newPassword,
  }
  assert.equal(
    (await request({ ...restore, currentPassword: login.password }, revoked.cookie)).status,
    403,
  )
  assert.equal((await request({ ...restore, data: { ...empty, auth: {} } }, revoked.cookie)).status, 400)
  const restored = await request(restore, revoked.cookie)
  assert.equal(restored.status, 200)
  assert.deepEqual(restored.body.data, empty)
  assert.equal((await request(login)).status, 401)
  const final = await request({ ...login, password: newPassword })
  assert.deepEqual(final.body, restored.body)
  const stored = readFileSync(process.env.P10_DATA_FILE, 'utf8')
  assert.ok(!stored.includes(newPassword) && !stored.includes(login.password))
})

test('two-factor enrollment requires proof, blocks replay, survives password rotation and disables on proof', async (t) => {
  const file = process.env.P10_DATA_FILE
  process.env.P10_DATA_FILE = join(directory, 'twofactor.json')
  t.after(() => {
    process.env.P10_DATA_FILE = file
  })
  let timestamp = Date.now()
  t.mock.method(Date, 'now', () => timestamp)
  const initial = await request(login)
  const secret = new Secret({ size: 20 }).base32
  const totp = new TOTP({ secret })
  const activate = {
    action: 'enable2fa',
    secret,
    code: totp.generate({ timestamp }),
    revision: initial.body.revision,
    currentPassword: login.password,
  }
  assert.equal((await request({ ...activate, code: '1' }, initial.cookie)).status, 403)
  const enabled = await request(activate, initial.cookie)
  assert.equal(enabled.status, 200)
  assert.equal(enabled.body.twoFactor, true)
  assert.equal((await request(undefined, initial.cookie)).status, 401)
  assert.equal((await request(login)).status, 428)
  assert.equal((await request({ ...login, code: activate.code })).status, 403)
  assert.equal((await request({ ...login, code: 'invalid' })).body.error, 'wrong_code')
  assert.ok(!readFileSync(process.env.P10_DATA_FILE, 'utf8').includes(secret))
  timestamp += 30000
  const challenge = { ...login, code: totp.generate({ timestamp }) }
  const successes = await Promise.all([request(challenge), request(challenge)])
  assert.equal(successes.filter((r) => r.status === 200).length, 1)
  const entered = successes.find((r) => r.status === 200)
  assert.equal(entered.body.revision, enabled.body.revision)
  const saved = await request({ action: 'save', revision: enabled.body.revision, data }, enabled.cookie)
  assert.equal(saved.status, 200)
  assert.notEqual(saved.body.revision, enabled.body.revision)
  assert.equal((await request(challenge)).status, 403)
  const newPassword = randomBytes(24).toString('hex')
  const changed = await request(
    {
      action: 'password',
      newPassword,
      currentPassword: login.password,
      revision: saved.body.revision,
    },
    entered.cookie,
  )
  assert.equal(changed.body.twoFactor, true)
  timestamp += 30000
  const normal = { action: 'login', password: newPassword }
  const again = await request({ ...normal, code: totp.generate({ timestamp }) })
  assert.equal(again.status, 200)
  const disable = { action: 'disable2fa', currentPassword: newPassword, revision: again.body.revision }
  assert.equal((await request(disable, again.cookie)).status, 403)
  timestamp += 30000
  const disabled = await request({ ...disable, code: totp.generate({ timestamp }) }, again.cookie)
  assert.equal(disabled.status, 200)
  assert.equal(disabled.body.twoFactor, false)
  assert.equal((await request(undefined, again.cookie)).status, 401)
  assert.equal((await request(normal)).status, 200)
})

test('throttles repeated failed attempts', async () => {
  for (let i = 0; i < 8; i++) {
    assert.equal((await request({ ...login, password: 'bad' })).status, 401)
  }
  const result = await request(login)
  assert.equal(result.status, 429)
  assert.ok(Number(result.headers.get('retry-after')) > 0)
})

function mockProductionBlob(t) {
  process.env.VERCEL = '1'
  delete process.env.BLOB_STORE_ID
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_mockstore_for_test'
  t.after(() => {
    delete process.env.VERCEL
    delete process.env.BLOB_READ_WRITE_TOKEN
  })
  const localFetch = globalThis.fetch
  const blob = { stored: data, etag: '"123"', metadataEtag: '"123"', heads: 0, writes: [] }
  blob.recovery = new Map()
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === origin + '/api') return localFetch(url, init)
    const target = new URL(url)
    const path = target.searchParams.get('pathname') ?? target.pathname.slice(1)
    if (path.startsWith('academy/recovery/')) {
      assert.match(path, /^academy\/recovery\/[a-f0-9-]{36}\.json\.gz$/)
      const headers = new Headers(init.headers)
      if (init.method === 'PUT') {
        assert.equal(headers.get('x-vercel-blob-access'), 'private')
        assert.notEqual(headers.get('x-allow-overwrite'), '1')
        assert.equal(blob.recovery.has(path), false)
        const content = Buffer.from(await new Response(init.body).arrayBuffer())
        blob.recovery.set(path, content)
        return Response.json({ etag: '"backup"', pathname: path })
      }
      assert.equal(init.method, 'GET')
      assert.equal(target.searchParams.get('cache'), '0')
      assert.equal(target.hostname, 'mockstore.private.blob.vercel-storage.com')
      assert.equal(headers.get('accept-encoding'), 'identity')
      if (!blob.recovery.has(path)) return new Response(null, { status: 404 })
      return new Response(blob.recovery.get(path), { headers: { etag: '"backup"' } })
    }
    if (target.pathname.endsWith('/delete')) {
      for (const id of JSON.parse(init.body).urls) {
        assert.match(id, /^academy\/recovery\//)
        blob.recovery.delete(id)
      }
      return Response.json({})
    }
    if (init.method === 'GET') {
      // The SDK implements head(pathname) as a metadata GET with a url parameter.
      const pathname = new URL(url).searchParams.get('url')
      if (pathname !== null) {
        assert.equal(pathname, 'academy/v1.json')
        blob.heads++
        return Response.json({ etag: blob.metadataEtag, pathname })
      }
      assert.match(String(url), /private\.blob\.vercel-storage\.com\/academy\/v1\.json\?cache=0/)
      assert.equal(new Headers(init.headers).get('accept-encoding'), 'identity')
      return Response.json(blob.stored, { headers: { etag: blob.etag } })
    }
    assert.equal(init.method, 'PUT')
    const writeHeaders = new Headers(init.headers)
    blob.writes.push(writeHeaders)
    const payload = await new Response(init.body).json()
    if (blob.rejectWrite || writeHeaders.get('x-if-match') !== blob.metadataEtag) {
      return Response.json({ error: { code: 'precondition_failed' } }, { status: 412 })
    }
    blob.stored = payload
    blob.metadataEtag = '"write-' + blob.writes.length + '"'
    blob.etag = (blob.etag.startsWith('W/') ? 'W/' : '') + blob.metadataEtag
    return Response.json({ etag: blob.metadataEtag, pathname: 'academy/v1.json' })
  })
  return blob
}

test('a rejected Blob commit drops only the staged recovery generation and preserves the previous snapshot', async (t) => {
  const blob = mockProductionBlob(t)
  const cookie = sessionCookie().split(';')[0]
  const send = (body) => request(body, cookie, { origin: origin.replace('http:', 'https:') })
  const changed = { ...data, payments: [] }
  const saved = await send({ action: 'save', revision: blob.metadataEtag, data: changed })
  assert.equal(saved.status, 200)
  const revision = saved.body.revision
  const ref = blob.stored.vault
  assert.equal(blob.recovery.size, 1)
  blob.rejectWrite = true
  const conflict = await send({ action: 'save', revision, data })
  assert.equal(conflict.status, 409)
  assert.equal(blob.recovery.size, 1)
  assert.equal(blob.stored.vault, ref)
  const list = await send({ action: 'vault', revision, section: 'backups' })
  assert.equal(list.status, 200)
  assert.equal(list.body.total, 2)
  assert.equal(list.body.items[0].payments, 0)
  const id = list.body.items[1].id
  const snapshot = await send({ action: 'vault', revision, section: 'snapshot', id })
  assert.deepEqual(snapshot.body.data, data)
  const trash = await send({ action: 'vault', revision, section: 'trash' })
  assert.equal(trash.body.total, 1)
  assert.deepEqual(trash.body.items[0].before, data.payments[0])
})

test('production uses private uncached Blob reads and conditional writes via SDK', async (t) => {
  const blob = mockProductionBlob(t)
  assert.match(sessionCookie(), /^__Host-p10=.*; Secure$/)
  const current = await readData()
  assert.deepEqual(current, { data, revision: '"123"' })
  assert.equal(blob.heads, 0)
  const saved = await saveData(empty, current.revision)
  assert.deepEqual(saved, { data: empty, revision: blob.metadataEtag })
  assert.notEqual(saved.revision, current.revision)
  assert.equal(blob.writes[0].get('x-if-match'), '"123"')
  assert.equal(blob.writes[0].get('x-vercel-blob-access'), 'private')
  assert.equal(await saveData(data, '"stale"'), null)
  assert.equal(await saveData(data, 'new'), null)
  assert.notEqual(blob.writes.at(-1).get('x-allow-overwrite'), '1')
  const auth = { version: randomBytes(18).toString('base64url') }
  blob.stored = { format: 2, auth, data }
  assert.deepEqual(await readData(), { auth, data, revision: saved.revision })
  const updated = await saveData(empty, saved.revision, auth)
  assert.deepEqual(updated, { auth, data: empty, revision: blob.metadataEtag })
  blob.stored = { format: 2, data, auth: {} }
  await assert.rejects(readData, /Invalid credentials/)
})

test('a weak Blob ETag requires matching strong metadata for the same snapshot', async (t) => {
  const blob = mockProductionBlob(t)
  blob.etag = 'W/"123"'
  assert.deepEqual(await readData(), { data, revision: '"123"' })
  assert.equal(blob.heads, 1)
  blob.metadataEtag = '"456"'
  await assert.rejects(readData, /Blob revision changed during read/)
  assert.equal(blob.writes.length, 0)
})

test('an older client can add a student with a matching weak ETag but cannot save stale data', async (t) => {
  const blob = mockProductionBlob(t)
  blob.stored = empty
  const cookie = sessionCookie().split(';')[0]
  const updated = { ...empty, students: data.students }
  const save = (revision) =>
    request({ action: 'save', revision, data: updated }, cookie, {
      origin: origin.replace('http:', 'https:'),
    })
  const saved = await save('W/"123"')
  assert.equal(saved.status, 200)
  assert.deepEqual(saved.body, { data: updated, revision: blob.metadataEtag, twoFactor: false })
  assert.equal(blob.writes[0].get('x-if-match'), '"123"')
  const stale = await save('W/"122"')
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error, 'conflict')
  assert.equal(blob.writes.length, 1)
})

for (const withAuth of [false, true]) {
  test(`student grants round-trip in private Blob storage ${withAuth ? 'with' : 'without'} admin credentials`, async (t) => {
    const blob = mockProductionBlob(t)
    const auth = withAuth
      ? {
          version: randomBytes(18).toString('base64url'),
          password: randomBytes(18).toString('base64url') + '.' + randomBytes(32).toString('base64url'),
          viewRevision: '"before-otp"',
        }
      : undefined
    if (auth) blob.stored = { format: 2, auth, data }
    const admin = sessionCookie(false, auth).split(';')[0]
    const send = (body, cookie = admin) =>
      request(body, cookie, { origin: origin.replace('http:', 'https:') })
    const original = (await send()).body
    const revision = auth?.viewRevision ?? blob.metadataEtag
    assert.deepEqual(original, { data, revision, twoFactor: false })
    const access = { action: 'studentAccess', studentId: 's1', revision }
    const status = await send({ ...access, operation: 'status' })
    const issued = await send({
      ...access,
      operation: 'issue',
      accessVersion: status.body.accessVersion,
    })
    assert.equal(issued.status, 200)
    assert.equal(blob.stored.format, 3)
    assert.equal(blob.writes[0].get('x-if-match'), '"123"')
    assert.equal(blob.writes[0].get('x-vercel-blob-access'), 'private')
    const stored = await readData()
    assert.deepEqual(stored.auth, auth)
    assert.equal(stored.portal.revision, revision)
    assert.equal(stored.portal.grants.length, 1)
    assert.equal(stored.portal.grants[0].studentId, 's1')
    const { code, accessVersion } = issued.body
    assert.ok(!JSON.stringify(blob.stored).includes(code.replaceAll('-', '')))
    assert.ok(!JSON.stringify(blob.stored).includes(code))
    assert.deepEqual((await send()).body, original)

    const student = await send({ action: 'studentLogin', code }, '')
    assert.equal(student.status, 200)
    assert.match(student.headers.get('set-cookie'), /^__Host-p10-student=.*; Secure$/)
    const updated = { ...data, lessons: [{ ...data.lessons[0], homework: 'New exercise' }] }
    const saved = await send({ action: 'save', revision, data: updated })
    assert.equal(saved.status, 200)
    assert.equal(blob.writes[1].get('x-if-match'), stored.revision)
    assert.deepEqual(saved.body, { data: updated, revision: blob.metadataEtag, twoFactor: false })
    assert.deepEqual(blob.stored.portal.grants, stored.portal.grants)
    const session = () => send({ action: 'studentSession' }, student.cookie)
    const current = await session()
    assert.equal(current.body.data.lessons[0].homework, 'New exercise')
    for (const result of [student, current]) {
      assert.doesNotMatch(
        JSON.stringify(result.body),
        /"(?:portal|auth|grants|digest|password|code|accessVersion)":/,
      )
    }

    const revoked = await send({
      ...access,
      revision: saved.body.revision,
      operation: 'revoke',
      accessVersion,
    })
    assert.equal(revoked.status, 200)
    assert.equal(revoked.body.enabled, false)
    assert.deepEqual((await readData()).portal.grants, [])
    assert.equal((await session()).status, 401)
    assert.equal((await send({ action: 'studentLogin', code }, '')).status, 401)
    assert.deepEqual((await send()).body, saved.body)
    // Drop the empty portal while preserving the separately stored backup.
    const final = await send({ action: 'save', revision: saved.body.revision, data })
    assert.equal(final.status, 200)
    assert.deepEqual(blob.stored, {
      format: 4,
      vault: blob.stored.vault,
      data,
      ...(auth && { auth: { version: auth.version, password: auth.password } }),
    })
    assert.equal(blob.recovery.size, 1)
    assert.ok(blob.recovery.has('academy/recovery/' + blob.stored.vault + '.json.gz'))
  })
}

for (const weak of [false, true]) {
  test(`student edits, lessons and payments round-trip with ${weak ? 'weak' : 'strong'} Blob reads`, async (t) => {
    const blob = mockProductionBlob(t)
    const auth = { version: randomBytes(18).toString('base64url') }
    const cookie = sessionCookie(false, auth).split(';')[0]
    const save = (revision, next) =>
      request({ action: 'save', revision, data: next }, cookie, {
        origin: origin.replace('http:', 'https:'),
      })
    const initial = { ...empty, students: data.students }
    blob.stored = { format: 2, auth, data: initial }
    if (weak) blob.etag = 'W/' + blob.metadataEtag

    const edited = { ...initial, students: [{ ...initial.students[0], subject: 'JavaScript' }] }
    const planned = { ...edited, lessons: [{ ...data.lessons[0], status: 'planned' }] }
    const held = { ...planned, lessons: data.lessons }
    const paid = { ...held, payments: [{ ...data.payments[0], lessonId: held.lessons[0].id }] }
    const corrected = { ...paid, payments: [{ ...paid.payments[0], amount: 200000 }] }

    let current = (await request(undefined, cookie)).body
    assert.deepEqual(current.data, initial)
    for (const next of [edited, planned, held, paid, corrected]) {
      const previous = current.revision
      const revision = weak && blob.writes.length % 2 === 0 ? 'W/' + previous : previous
      const saved = await save(revision, next)
      assert.equal(saved.status, 200)
      assert.equal(blob.writes.at(-1).get('x-if-match'), previous)
      assert.notEqual(saved.body.revision, previous)
      assert.deepEqual(blob.stored, { format: 4, vault: blob.stored.vault, auth, data: next })
      assert.equal(blob.recovery.size, 1)

      // An older tab cannot undo the change by posting its original snapshot.
      const writes = blob.writes.length
      assert.equal((await save(revision, current.data)).status, 409)
      assert.equal(blob.writes.length, writes)
      current = (await request(undefined, cookie)).body
      assert.deepEqual(current, saved.body)
      assert.deepEqual(current.data, next)
    }
    assert.equal(blob.writes.length, 5)
    assert.equal(blob.heads > 0, weak)
  })
}
