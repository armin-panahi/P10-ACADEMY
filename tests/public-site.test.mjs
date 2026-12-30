import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const home = read('index.html')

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
    assert.ok(policy.includes(tag + "-src 'sha256-" + digest + "';"), 'Update the ' + tag + ' CSP digest')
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

test('canonical page, search metadata and the public sitemap agree on the sole public URL', () => {
  const url = 'https://p10academy.ir/'
  assert.equal(home.match(/rel="canonical" href="([^"]+)"/)?.[1], url)
  assert.equal(home.match(/property="og:url" content="([^"]+)"/)?.[1], url)
  assert.match(read('public/robots.txt'), /^Sitemap: https:\/\/p10academy\.ir\/sitemap\.xml\s*$/m)
  const locations = [...read('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)]
  assert.deepEqual(locations.map((match) => match[1]), [url])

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
