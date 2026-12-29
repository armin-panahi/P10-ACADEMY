import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const home = read('index.html')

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
