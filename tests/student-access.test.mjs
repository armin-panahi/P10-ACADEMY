import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import handler from '../api/academy.js'
import video from '../api/video.js'
import { removeLesson, schedule } from '../src/domain.ts'

const server = createServer((req, res) =>
  req.url.startsWith('/api/video?') ? video(req, res) : handler(req, res),
)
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

test('deleted weekly starts stay off the student calendar and invalid skip keys are rejected', async () => {
  const { issue, save, cookie } = await setup()
  const code = await issue()
  const date = '2099-12-01'
  const [planned] = schedule(data, date, date)
  const recorded = { ...data, lessons: [...data.lessons, planned] }
  const result = await save(recorded)
  assert.equal(result.status, 200)
  const removed = removeLesson(recorded, planned.id)
  const key = date + '/14:30'
  for (const invalid of [
    key,
    [key, key],
    ['2099-02-29/15:00'],
    ['2099-12-01/24:00'],
    ['second/' + key],
  ]) {
    const bad = structuredClone(removed)
    bad.students[0].skippedSlots = invalid
    assert.equal((await save(bad, result.body.revision)).status, 400)
  }
  const saved = await save(removed, result.body.revision)
  assert.equal(saved.status, 200)
  assert.deepEqual((await request(undefined, cookie)).body.data, removed)
  const student = await login(code)
  checkScope(student, 'first')
  assert.deepEqual(schedule(student.body.data, date, date), [])
  assert.equal(schedule(student.body.data, '2099-12-08', '2099-12-08').length, 1)
  assert.deepEqual(removed.students[0].skippedSlots, [key])
  assert.equal(removed.students[1].skippedSlots, undefined)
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

async function courseFixture() {
  const { cookie, issue, save, revision, access } = await setup()
  const file = Buffer.from('synthetic-video-for-range-tests')
  const manage = (operation, fields = {}, teacher = cookie) =>
    request({ action: 'courses', operation, ...fields }, teacher)
  const student = (who, operation = 'list', fields = {}) =>
    request({ action: 'studentCourses', operation, studentId: who.id, ...fields }, who.cookie)
  const upload = (media, teacher = cookie) =>
    fetch(origin + '/api/video?media=' + encodeURIComponent(media), {
      method: 'POST',
      headers: { cookie: teacher, origin, 'Content-Type': 'video/mp4' },
      body: file,
    })
  const media = randomUUID() + '.mp4'
  const view = (token, role = 'student', range = 'bytes=2-6', id = media) =>
    fetch(origin + '/api/video?' + new URLSearchParams({ media: id, role }), {
      headers: { cookie: token, range },
    })
  const lesson = { id: randomUUID(), title: 'Video', description: 'Practice', media, duration: 200 }
  const draft = {
    id: randomUUID(),
    title: 'Private',
    description: 'intro',
    version: '',
    published: false,
    lessons: [lesson],
    studentIds: ['first'],
  }
  assert.equal((await upload(media)).status, 200)
  const initial = await manage('save', { course: draft })
  assert.equal(initial.status, 200)
  const first = { id: 'first', ...(await login(await issue())) }
  const second = { id: 'second', ...(await login(await issue('second'))) }
  const course = { ...initial.body.courses[0], published: true }
  const progress = { lessonId: lesson.id, media, completed: false, position: 23 }
  const publish = async () => {
    const result = await manage('save', { course })
    assert.equal(result.status, 200)
    return result.body.courses[0]
  }
  return {
    cookie,
    save,
    revision,
    access,
    file,
    manage,
    student,
    upload,
    view,
    lesson,
    draft,
    first,
    second,
    course,
    progress,
    publish,
  }
}

test('private courses enforce publishing, enrollment and revocation on every video read', async () => {
  const {
    manage,
    student,
    upload,
    view,
    lesson,
    cookie,
    first,
    second,
    file,
    progress,
    publish,
    access,
  } = await courseFixture()
  assert.equal((await view('')).status, 401)
  assert.equal((await view(first.cookie, 'admin')).status, 401)
  assert.equal((await manage('list', {}, first.cookie)).status, 401)
  assert.equal((await upload(randomUUID() + '.mp4', first.cookie)).status, 401)
  assert.equal((await upload('../v1.json')).status, 400)
  assert.equal((await upload(lesson.media)).status, 409)
  assert.deepEqual((await student(first)).body, [])
  assert.equal((await view(first.cookie)).status, 404)
  assert.equal((await view(cookie, 'admin')).status, 206)
  await publish()
  assert.deepEqual((await student(second)).body, [])
  assert.equal((await student(second, 'progress', progress)).status, 404)
  assert.equal((await student(second, 'list', { studentId: 'first' })).status, 401)
  assert.equal((await view(second.cookie)).status, 404)
  assert.equal((await view(second.cookie + '; ' + cookie)).status, 404)
  const allowed = await view(first.cookie)
  assert.equal(allowed.status, 206)
  assert.match(allowed.headers.get('cache-control'), /no-store/)
  assert.equal(allowed.headers.get('content-range'), 'bytes 2-6/' + file.length)
  assert.equal(await allowed.text(), file.subarray(2, 7).toString())
  assert.equal((await view(first.cookie, 'student', 'bytes=9999-')).status, 416)
  const catalog = await student(first)
  assert.deepEqual(Object.keys(catalog.body[0]).sort(), ['description', 'id', 'lessons', 'title'])
  assert.equal(catalog.body[0].lessons[0].media, lesson.media)
  assert.equal((await access('revoke')).status, 200)
  assert.equal((await view(first.cookie)).status, 404)
  assert.equal((await student(first)).status, 401)
  assert.equal((await manage('list')).body.courses.length, 1)
})

test('course progress survives record edits and reordering, resets on replacement and cannot overwrite a stale edit', async () => {
  const { save, manage, student, upload, view, first, second, course, progress, publish, cookie } =
    await courseFixture()
  const published = await publish()
  assert.equal((await student(first, 'progress', { ...progress, position: -1 })).status, 400)
  assert.equal((await student(first, 'progress', progress)).status, 200)
  assert.equal((await student(first)).body[0].lessons[0].position, 23)
  assert.equal((await manage('save', { course })).status, 409)
  assert.equal((await manage('delete', { course })).status, 409)
  const next = structuredClone(data)
  next.students[1].name = 'Changed'
  const stored = await save(next)
  assert.equal(stored.status, 200)
  assert.deepEqual(stored.body.data, next)
  assert.ok(!JSON.stringify(stored.body).includes(progress.media))
  const extra = { ...published.lessons[0], media: randomUUID() + '.mp4', id: randomUUID() }
  assert.equal((await upload(extra.media)).status, 200)
  const updated = await manage('save', {
    course: { ...published, studentIds: ids, lessons: [extra, ...published.lessons] },
  })
  assert.equal(updated.status, 200)
  assert.equal((await student(first)).body[0].lessons[1].position, 23)
  assert.equal((await student(second)).body[0].lessons[1].position, 0)
  const replacement = { ...extra, id: progress.lessonId, media: randomUUID() + '.mp4' }
  assert.equal((await upload(replacement.media)).status, 200)
  const result = await manage('save', { course: { ...updated.body.courses[0], lessons: [replacement] } })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.progress, [])
  assert.equal((await student(first, 'progress', progress)).status, 404)
  assert.equal((await view(cookie, 'admin')).status, 404)
  assert.equal((await manage('delete', { course: result.body.courses[0] })).status, 200)
  assert.deepEqual((await student(first)).body, [])
  assert.deepEqual(readdirSync(process.env.P10_DATA_FILE + '.videos'), [])
})

test('library rejects invalid assignments, duplicate lessons and unreserved files, and discards only pending uploads', async () => {
  const { manage, course, lesson, cookie, upload, view } = await courseFixture()
  for (const patch of [
    { studentIds: ['unknown'] },
    { studentIds: ['first', 'first'] },
    { title: ' ' },
    { lessons: [] },
    { lessons: [lesson, lesson] },
    { lessons: [{ ...lesson, media: randomUUID() + '.mp4' }] },
    { notes: 'unexpected' },
  ])
    assert.equal((await manage('save', { course: { ...course, ...patch } })).status, 400)
  const unused = randomUUID() + '.mp4'
  assert.equal((await upload(unused)).status, 200)
  assert.equal((await manage('discard', { media: unused })).status, 200)
  assert.equal((await manage('discard', { media: lesson.media })).status, 200)
  assert.equal((await view(cookie, 'admin')).status, 206)
  assert.deepEqual(readdirSync(process.env.P10_DATA_FILE + '.videos'), [lesson.media])
})

for (const mode of ['archive', 'delete', 'restore']) {
  test('course library survives ' + mode + ' without leaving active access', async () => {
    const { first, student, progress, publish, view, cookie, save, revision } = await courseFixture()
    await publish()
    assert.equal((await student(first, 'progress', progress)).status, 200)
    const next = structuredClone(data)
    if (mode === 'archive') next.students[0].archived = true
    if (mode === 'delete') for (const rows of Object.values(next)) rows.shift()
    const result =
      mode === 'restore'
        ? await request({ action: 'restore', currentPassword: password, data, revision }, cookie)
        : await save(next)
    assert.equal(result.status, 200)
    assert.equal((await view(first.cookie)).status, 404)
    const library = JSON.parse(readFileSync(process.env.P10_DATA_FILE)).portal.library
    assert.deepEqual(library.courses[0].studentIds, [])
    assert.equal(library.progress.length, mode === 'delete' ? 0 : 1)
    assert.equal(library.courses[0].lessons[0].media, progress.media)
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
