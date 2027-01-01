import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import handler from '../api/site.js'
import { sessionCookie } from '../server/auth.mjs'
import { studentCookie } from '../server/student.mjs'
import { defaultSite, publicSite, validSite } from '../server/site-model.mjs'
import { readData, saveData } from '../server/storage.mjs'

beforeEach((t) => {
  delete process.env.VERCEL
  process.env.NODE_ENV = 'test'
  process.env.ADMIN_SECRET = randomBytes(32).toString('hex')
  process.env.ADMIN_PASSWORD = randomBytes(16).toString('hex')
  const dir = mkdtempSync(join(tmpdir(), 'p10-website-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  process.env.P10_DATA_FILE = join(dir, 'records.json')
})
const teacher = (auth) => sessionCookie(false, auth).split(';')[0]
const article = {
  title: 'نمونه مقاله',
  slug: 'sample',
  category: 'وب',
  summary: 'معرفی HTML',
  date: '2026-01-01',
  image: '',
  body: '## بخش اول\n<h1>سلام</h1>',
  published: false,
  seoTitle: '',
  seoDescription: '',
}
async function request({ body, cookie, manage = false, headers = {} } = {}) {
  const req = {
    url: '/api/site' + (manage ? '?manage=1' : ''),
    method: body ? 'POST' : 'GET',
    headers: {
      host: 'academy.test',
      origin: 'https://academy.test',
      'content-type': 'application/json',
      cookie,
      ...headers,
    },
    body,
  }
  const result = { headers: new Headers() }
  await handler(req, {
    setHeader(name, value) {
      result.headers.set(name, value)
    },
    end(data) {
      result.status = this.statusCode
      result.body = JSON.parse(data)
    },
  })
  assert.match(result.headers.get('cache-control'), /no-store/)
  assert.equal(result.headers.get('cross-origin-resource-policy'), 'same-origin')
  return result
}

test('the default CMS has six upcoming courses and no invented reviews, teachers or articles', () => {
  const site = defaultSite()
  assert.ok(validSite(site))
  assert.deepEqual(publicSite(site), site)
  assert.equal(site.courses.length, 6)
  assert.equal(site.paths.length, 6)
  assert.ok(site.courses.every((c) => c.status === 'soon' && !c.teacher && !c.syllabus.length))
  for (const key of ['articles', 'teachers', 'projects', 'reviews']) assert.deepEqual(site[key], [])
  site.paths[0].steps[0][0] = 'changed'
  assert.notEqual(defaultSite().paths[0].steps[0][0], 'changed')
})
const badge = {
  title: 'نماد نمونه',
  image:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  url: 'https://example.test/verify/42',
}
test('legacy sites and edited footer settings round-trip through the public site API', async () => {
  const cookie = teacher()
  const site = defaultSite()
  const { footer } = site.brand
  delete site.brand.footer
  const old = await request({ cookie, body: { site, revision: 'new' } })
  assert.equal(old.status, 200)
  assert.deepEqual((await request()).body.site.brand, site.brand)

  footer.phone2 = '۰۲۱ ۱۲۳۴۵۶۷۸'
  footer.telegram = 'https://t.me/example'
  footer.perks[0].title = 'پشتیبانی'
  footer.badges.push({ ...badge })
  site.brand.footer = footer
  const saved = await request({ cookie, body: { site, revision: old.body.revision } })
  assert.equal(saved.status, 200)
  assert.deepEqual((await request()).body.site.brand.footer, footer)
  assert.equal(defaultSite().brand.footer.badges.length, 0)
})
test('footer rejects invalid and oversized data, untrusted link formats and incomplete badges', () => {
  for (const edit of [
    (f) => (f.hours = '<script>'),
    (f) => (f.address = 'a'.repeat(241)),
    (f) => (f.phone2 = 'tel:123456'),
    (f) => (f.instagram = 'javascript:alert(1)'),
    (f) => (f.whatsapp = 'https://name:pass@example.test/'),
    (f) => (f.telegram = 'http://example.test/'),
    (f) => f.perks.pop(),
    (f) => (f.perks[0].title = 'a'.repeat(49)),
    (f) => (f.extra = 'unknown'),
    (f) => (f.badges[0].url = 'javascript:alert(1)'),
    (f) => (f.badges[0].image = 'data:image/svg+xml;base64,aaaa'),
    (f) => (f.badges[0].image = ''),
    (f) => (f.badges[0].title = ''),
    (f) => (f.badges[0].url = ''),
    (f) => (f.badges = Array(6).fill(f.badges[0])),
  ]) {
    const site = defaultSite()
    site.brand.footer.badges = [{ ...badge }]
    edit(site.brand.footer)
    assert.equal(validSite(site), false, edit.toString())
  }
})
test('reject broken relationships, invalid media, unsafe external URLs and incomplete publication', () => {
  for (const mutate of [
    (s) => s.categories.push(s.categories[0]),
    (s) => (s.courses[0].slug = s.courses[1].slug),
    (s) => (s.courses[0].category = 'Unknown'),
    (s) => (s.courses[0].teacher = 'missing'),
    (s) => (s.courses[0].title = s.courses[1].title),
    (s) => (s.courses[0].status = 'ready'),
    (s) => (s.courses[0].image = 'data:image/svg+xml;base64,aaa'),
    (s) => (s.courses[0].slug = '../courses'),
    (s) => s.paths.reverse(),
    (s) => s.paths[0].courses.push('missing'),
    (s) => (s.paths[0].steps = []),
    (s) => s.articles.push({ ...article, published: true, body: '' }),
    (s) => s.articles.push({ ...article, date: '2026-02-30' }),
    (s) => (s.brand.social = 'javascript:alert(1)'),
    (s) => (s.brand.social = 'https://login:password@example.test/page'),
    (s) => (s.brand.logo = 'https://example.test/logo.webp'),
    (s) => (s.brand.banner = '<img>'),
    (s) => (s.brand.name = ''),
    (s) => (s.brand.extra = 'unknown'),
  ]) {
    const site = defaultSite()
    mutate(site)
    assert.equal(validSite(site), false, mutate.toString())
  }
})
test('only current teachers can manage drafts, publication strips private references and preserves revisions', async () => {
  const first = await request()
  assert.equal(first.status, 200)
  assert.equal(first.body.revision, 'new')
  const cookie = teacher()
  const { site } = first.body
  const draft = { title: 'نام خصوصی', summary: 'فقط برای مدرس', published: false }
  site.teachers.push({ ...draft, slug: 'teacher', image: '' })
  site.courses[1].teacher = 'teacher'
  site.courses[0].status = 'draft'
  site.paths[1].published = false
  site.reviews.push(draft)
  site.projects.push({ ...draft, image: '', url: 'https://example.test' })
  site.articles.push(article)
  const body = { site, revision: 'new' }
  const auth = { version: randomBytes(18).toString('base64url') }
  await saveData((await readData()).data, 'new', auth)
  for (const token of [
    undefined,
    cookie,
    studentCookie({ id: randomBytes(18).toString('base64url') }),
  ]) {
    assert.equal((await request({ cookie: token, manage: true })).status, 401)
    assert.equal((await request({ cookie: token, body })).status, 401)
  }
  const active = teacher(auth)
  const save = await request({ cookie: active, body })
  assert.equal(save.status, 200)
  assert.notEqual(save.body.revision, 'new')
  assert.equal((await request({ cookie: active, body })).status, 409)
  assert.deepEqual((await request({ manage: true, cookie: active })).body, save.body)
  const visible = (await request({ cookie: active })).body.site
  assert.equal(visible.courses.length, 5)
  assert.equal(visible.courses[0].teacher, '')
  assert.equal(visible.paths.length, 5)
  assert.deepEqual(visible.paths[0].courses, [])
  for (const key of ['articles', 'teachers', 'projects', 'reviews'])
    assert.deepEqual(visible[key], [])
  site.articles[0].published = true
  site.reviews[0].published = true
  assert.equal(
    (await request({ cookie: active, body: { site, revision: save.body.revision } })).status,
    200,
  )
  const after = (await request()).body.site
  assert.deepEqual(after.articles, site.articles)
  assert.deepEqual(after.reviews, site.reviews)
  assert.deepEqual((await readData()).data, { students: [], lessons: [], payments: [] })
})
test('CMS rejects invalid payloads, cross-origin submissions and corrupt storage without overwriting data', async () => {
  const cookie = teacher()
  const body = { site: defaultSite(), revision: 'new' }
  for (const [headers, status] of [
    [{ origin: 'https://elsewhere.test' }, 403],
    [{ 'content-type': 'text/plain' }, 415],
    [{ 'content-length': '3500001' }, 413],
  ]) {
    assert.equal((await request({ body, cookie, headers })).status, status)
  }
  assert.equal((await request({ body: { ...body, site: {} }, cookie })).status, 400)
  assert.equal(existsSync(process.env.P10_DATA_FILE), false)
  writeFileSync(process.env.P10_DATA_FILE + '.site.local', '{}')
  assert.equal((await request({ cookie, body })).status, 503)
  assert.equal((await request()).status, 503)
})
