import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url))
const manifest = JSON.parse(read('public/manifest.webmanifest'))
const html = read('panel.html').toString()

test('student installs open an independent portal without teacher shortcuts', () => {
  const student = JSON.parse(read('public/student.webmanifest'))
  assert.equal(student.start_url, '/?view=student')
  assert.notEqual(student.id, manifest.id)
  assert.equal(student.dir, 'rtl')
  assert.equal(student.shortcuts, undefined)
  for (const icon of student.icons) checkPng(icon)
})

function checkPng({ src, sizes, type }) {
  assert.match(src, /^\/[\w/-]+\.png$/)
  assert.equal(type, 'image/png')
  const image = read('public' + src)
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(image.readUInt32BE(16) + 'x' + image.readUInt32BE(20), sizes, src)
  return image
}

test('PWA manifest preserves the app identity and uses scoped Persian shortcuts', () => {
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/)
  assert.equal(manifest.id, '/')
  assert.equal(manifest.start_url, '/?view=teacher')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.lang, 'fa')
  assert.equal(manifest.dir, 'rtl')
  assert.deepEqual(manifest.shortcuts.map((shortcut) => shortcut.url).sort(), [
    '/?view=calendar',
    '/?view=finance',
    '/?view=students',
  ])
})

test('public routes are indexable, while the existing login links enter the private app', () => {
  const home = read('index.html').toString()
  assert.doesNotMatch(home, /noindex/i)
  assert.match(home, /href="\/\?view=student"/)
  assert.match(home, /href="\/\?view=teacher"/)
  assert.match(html, /name="robots" content="noindex,nofollow"/)
  const { routes } = JSON.parse(read('vercel.json'))
  for (const [path, panel, hidden] of [
    ['/', false, false],
    ['/?utm_source=test', false, false],
    ['/?view=teacher', true, true],
    ['/index.html?view=student', true, true],
    ['/panel.html', true, true],
    ['/api/academy?view=students', false, true],
    ['/api/requests', false, true],
    ['/api/video', false, true],
    ['/assets/index.js?view=public', false, false],
    ['/sitemap.xml', false, false],
    ['/courses/python', false, false],
    ['/paths/ai', false, false],
    ['/magazine', false, false],
    ['/api/member', false, true],
  ]) {
    const url = new URL(path, 'https://academy.example')
    const matched = routes.filter(
      ({ src, has }) =>
        new RegExp('^' + src + '$').test(url.pathname) &&
        (!has || has.every(({ type, key }) => type === 'query' && url.searchParams.has(key))),
    )
    const terminal = matched.find((route) => !route.continue)
    const headers = Object.assign({}, ...matched.map((route) => route.headers))
    assert.equal(
      terminal?.dest ?? url.pathname,
      panel
        ? '/panel.html'
        : /^\/(sitemap|courses|paths|magazine)/.test(path)
          ? '/api/pages?path=$1'
          : url.pathname,
      path,
    )
    assert.equal(headers['X-Robots-Tag'], hidden ? 'noindex, nofollow' : undefined, path)
    assert.equal(headers['X-Frame-Options'], 'DENY', path)
  }
})

test('install icons exist at advertised sizes and masked and iOS icons have opaque RGB backgrounds', () => {
  for (const size of ['192x192', '512x512']) {
    checkPng(manifest.icons.find((icon) => icon.purpose === 'any' && icon.sizes === size))
  }
  const masked = manifest.icons.find((icon) => icon.purpose === 'maskable')
  assert.equal(masked.sizes, '512x512')
  assert.equal(checkPng(masked)[25], 2) // PNG IHDR color type 2 = RGB.
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon.png"/)
  assert.equal(checkPng({ src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' })[25], 2)
})

test('installation previews use the approved synthetic mobile and desktop screenshots', () => {
  for (const [factor, file] of [
    ['wide', 'dashboard'],
    ['narrow', 'mobile'],
  ]) {
    const preview = manifest.screenshots.find((shot) => shot.form_factor === factor)
    assert.ok(preview.label)
    assert.deepEqual(checkPng(preview), read('docs/images/' + file + '.png'))
  }
})

test('browser icons provide scalable artwork and valid multi-size PNG fallbacks', () => {
  assert.match(html, /sizes="any" href="\/p10-mark.svg"/)
  assert.match(html, /href="\/favicon.ico"/)
  for (const file of ['p10-mark', 'p10-logo', 'p10-logo-reverse']) {
    const svg = read('public/' + file + '.svg').toString()
    assert.match(svg, /<path /)
    assert.doesNotMatch(svg, /<(text|image|script)\b/)
  }
  const ico = read('public/favicon.ico')
  assert.equal(ico.readUInt16LE(2), 1)
  assert.equal(ico.readUInt16LE(4), 4)
  for (const [i, size] of [16, 24, 32, 48].entries()) {
    const entry = 6 + 16 * i
    const offset = ico.readUInt32LE(entry + 12)
    assert.equal(ico[entry], size)
    assert.equal(ico[entry + 1], size)
    assert.equal(ico.readUInt32BE(offset + 16), size)
    assert.equal(ico.readUInt32BE(offset + 20), size)
  }
})
