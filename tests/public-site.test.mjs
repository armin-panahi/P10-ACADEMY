import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

import { defaultSite, publicSite } from '../server/site-model.mjs'
import { sitemap, renderPage } from '../server/public-pages.mjs'
import { pathWorkshop } from '../server/path-workshop.mjs'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const home = read('index.html')

test('path workshops cover the published steps and adapt to a teacher replacing a lesson', () => {
  const site = publicSite(defaultSite())
  const projects = ['guess', 'calculator', 'profile', 'tic', 'portfolio', 'chart']
  for (const path of site.paths) {
    const { quiz, exercises, custom } = pathWorkshop(path)
    assert.equal(custom, false)
    assert.equal(quiz.length, 3)
    for (const [question, options, answer] of quiz) {
      assert.ok(question && options[answer])
      assert.equal(new Set(options).size, options.length)
    }
    assert.equal(exercises.length, path.steps.length)
    for (const [title, prompt, project] of exercises) {
      assert.ok(title && prompt)
      if (project) assert.ok(projects.includes(project))
    }
  }
  const path = site.paths[0]
  path.steps = [['شروع تازه', 'گام جایگزین']]
  const adjusted = pathWorkshop(path)
  assert.equal(adjusted.custom, true)
  assert.equal(adjusted.quiz.length, 1)
  assert.match(adjusted.quiz[0][0], /شروع تازه/)
  assert.equal(adjusted.exercises.length, 1)
  const { html } = renderPage('/paths/' + path.slug, site)
  assert.match(html, /خودارزیابی مسیر/)
  assert.doesNotMatch(html, /کارت خوشامد|project=guess/)
})

test('only the standalone connection checker permits its two pinned inline blocks', () => {
  const { routes } = JSON.parse(read('vercel.json'))
  const csp = 'Content-Security-Policy'
  function policyFor(path) {
    const rules = routes.filter((r) => r.headers?.[csp] && new RegExp('^' + r.src + '$').test(path))
    assert.equal(rules.length, 1)
    return rules[0].headers[csp]
  }
  const html = read('public/connect.html').replaceAll('\r\n', '\n')
  const policy = policyFor('/connect.html')
  assert.match(html, /name="robots" content="noindex,nofollow"/)
  assert.doesNotMatch(html, /<script[^>]+src=|<iframe|<form|<link|\blocalStorage\b|document\.cookie/)
  assert.match(policy, /default-src 'none'/)
  assert.match(policy, /connect-src https:\/\/p10academy\.ir https:\/\/p10-academy\.vercel\.app;/)
  for (const tag of ['script', 'style']) {
    const block = html.split('<' + tag + '>')[1].split('</' + tag + '>')[0]
    const digest = createHash('sha256').update(block).digest('base64')
    assert.ok(
      policy.includes(tag + "-src 'sha256-" + digest + "';"),
      'Update the ' + tag + ' CSP digest',
    )
  }
  for (const path of ['/', '/panel.html', '/api/requests', '/sw.js', '/assets/index.js']) {
    const servicePolicy = policyFor(path)
    assert.match(servicePolicy, /script-src 'self';/)
    assert.doesNotMatch(servicePolicy, /unsafe-inline|sha256-|p10-academy\.vercel\.app/)
  }
  const cors = routes.filter((r) => r.headers?.['Access-Control-Allow-Origin'])
  assert.equal(cors.length, 1)
  assert.equal(cors[0].src, '/')
  assert.deepEqual(cors[0].missing, [{ type: 'query', key: 'view' }])
  assert.deepEqual(cors[0].has, [{ type: 'query', key: 'p10-check', value: '[0-9]+' }])
  assert.equal(cors[0].headers['Access-Control-Allow-Credentials'], undefined)
})

test('canonical page, search metadata and the public sitemap agree on the public URLs', () => {
  const url = 'https://p10academy.ir/'
  assert.equal(home.match(/rel="canonical" href="([^"]+)"/)?.[1], url)
  assert.equal(home.match(/property="og:url" content="([^"]+)"/)?.[1], url)
  assert.match(read('public/robots.txt'), /^Sitemap: https:\/\/p10academy\.ir\/sitemap\.xml\s*$/m)
  const published = publicSite(defaultSite())
  const locations = [...sitemap(published).matchAll(/<loc>(.*?)<\/loc>/g)]
  assert.equal(locations[0][1], url)
  assert.equal(locations.length, 17)
  for (const [, entry] of locations.slice(1)) {
    const page = renderPage(new URL(entry).pathname, published)
    assert.equal(page.status, 200)
    assert.ok(page.html.includes('rel="canonical" href="' + entry + '"'))
  }

  const data = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])
  const site = data['@graph'].find((node) => node['@type'] === 'WebSite')
  const school = data['@graph'].find((node) => node['@type'] === 'EducationalOrganization')
  assert.equal(site.url, url)
  assert.equal(site.publisher['@id'], school['@id'])
  assert.equal(school.url, url)
})

test('each planned course is labeled as upcoming and has a matching request option', () => {
  const courses = [...home.matchAll(/data-course="([^"]+)"/g)].map((match) => match[1])
  const options = [...home.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1])
  assert.equal(new Set(courses).size, 6)
  assert.deepEqual(courses, options)
  assert.equal((home.match(/class="soon">به‌زودی</g) || []).length, courses.length)
  assert.doesNotMatch(home, /<(?:iframe|video)\b/i)
  assert.doesNotMatch(home, /(?:src|href)="https?:\/\/(?!p10academy\.ir\/)/i)
})

test('reading pages show only published content, escape code and return a genuine 404', () => {
  const site = defaultSite()
  const article = {
    title: 'الگوی رنگ',
    slug: 'color',
    category: 'وب',
    summary: 'آموزش رنگ',
    image: '',
    seoTitle: '',
    seoDescription: '',
    published: true,
    date: '2026-10-10',
    body: '## نمونه\n```html\n<script>document.body.remove()</script>\n```',
  }
  site.articles.push(article, { ...article, title: 'نمونهٔ پیش‌نویس', slug: 'draft', published: false })
  site.courses[0].status = 'draft'
  const visible = publicSite(site)
  const { html } = renderPage('/magazine/color', visible)
  assert.ok(html.includes('&lt;script&gt;document.body.remove()&lt;/script&gt;'))
  assert.ok(html.includes('href="#part-1"'))
  assert.ok(html.includes('BlogPosting'))
  assert.ok(!html.includes('نمونهٔ پیش‌نویس'))
  assert.ok(!sitemap(visible).includes('/courses/python'))
  for (const path of ['/courses/python', '/magazine/draft', '/paths/removed']) {
    const page = renderPage(path, visible)
    assert.equal(page.status, 404)
    assert.match(page.html, /content="noindex,follow"/)
  }
})
