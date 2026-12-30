import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { serveLabAssets } from '../scripts/lab-assets.mjs'

const { routes } = JSON.parse(readFileSync('vercel.json', 'utf8'))
const csp = 'Content-Security-Policy'
const policy = (pathname) =>
  routes.find((route) => route.headers?.[csp] && new RegExp('^' + route.src + '$').test(pathname))
    .headers

test('lab runner policy matches boot script and leaves the homepage policy strict', () => {
  const runner = readFileSync('public/lab/runner.html', 'utf8').replaceAll('\r', '')
  const source = runner.match(/<script>([\s\S]+?)<\/script>/)[1]
  const digest = createHash('sha256').update(source).digest('base64')
  const headers = policy('/lab/runner.html')
  assert.ok(runner.includes("'sha256-" + digest + "'"))
  assert.ok(headers[csp].includes("'sha256-" + digest + "'"))
  assert.match(headers[csp], /connect-src 'none'/)
  assert.match(headers[csp], /sandbox allow-scripts(?:;|$)/)
  assert.match(headers[csp], /frame-ancestors 'self'/)
  assert.equal(headers['X-Frame-Options'], 'SAMEORIGIN')
  assert.doesNotMatch(policy('/')[csp], /unsafe-eval|unsafe-inline/)
  assert.equal(policy('/')['X-Frame-Options'], 'DENY')
})

test(
  'lazy Python and web lab runs, grades once per exercise, isolates output and stops loops',
  { timeout: 90000 },
  async (t) => {
    let browser
    try {
      browser = await chromium.launch({ channel: 'chrome' })
    } catch (err) {
      if (/not found|doesn't exist/i.test(err.message)) return t.skip('Chrome not installed')
      throw err
    }
    t.after(() => browser.close())
    const server = await createServer({
      configFile: false,
      logLevel: 'error',
      cacheDir: 'node_modules/.vite-lab-tests',
      server: { host: '127.0.0.1', port: 0, hmr: false },
      optimizeDeps: { entries: ['src/lab/main.ts'] },
      plugins: [
        {
          name: 'lab-test',
          configureServer(vite) {
            vite.middlewares.use(serveLabAssets)
            vite.middlewares.use((req, res, next) => {
              if (req.url === '/lab/runner.html') {
                for (const [key, value] of Object.entries(policy(req.url)))
                  res.setHeader(key, value)
              }
              if (req.url !== '/fixture') return next()
              res.setHeader('Content-Type', 'text/html; charset=utf-8')
              res.end(
                '<!doctype html><html lang="fa" dir="rtl"><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/src/landing.css" rel="stylesheet"><body><div class="lab wrap"><div id="advanced-lab"></div></div></body></html>',
              )
            })
          },
        },
      ],
    })
    t.after(() => server.close())
    await server.listen()
    const page = await browser.newPage({ viewport: { width: 320, height: 650 } })
    const assets = []
    page.on('request', (req) => {
      if (req.url().includes('/lab/runtime/')) assets.push(req.url())
    })
    await page.goto(server.resolvedUrls.local[0] + 'fixture')
    await page.evaluate(async () => {
      window.historyEvents = []
      addEventListener('p10-practice', (event) => historyEvents.push(event.detail))
      const { mountLab } = await import('/src/lab/main.ts')
      mountLab(document.getElementById('advanced-lab'))
    })
    assert.equal(assets.length, 0)
    const run = async (code) => {
      if (code) await page.fill('#lab-source', code)
      await page.click('#lab-run')
      await page.waitForFunction(() =>
        document.querySelector('#lab-run').textContent.includes('بررسی'),
      )
      return (await page.textContent('#lab-output')).trim()
    }
    assert.equal(await run(), '5')
    assert.equal(await run('print(sum(range(5)))'), '10')
    assert.equal(await run('print(10)'), '10')
    assert.match(await page.textContent('#lab-score'), /^۱۰ /)
    assert.equal(assets.filter((url) => url.endsWith('.wasm')).length, 1)
    assert.match(await run('print(3/0)'), /ZeroDivisionError/)
    await page.click('#lab-web')
    await run('<h1>پی‌تن</h1>')
    const frame = page.frameLocator('.lab-frame iframe')
    assert.equal(await frame.locator('h1').innerText(), 'پی‌تن')
    await page.selectOption('#lab-mission', 'web-style')
    await run('h1 { color: green }')
    assert.equal(
      await frame.locator('h1').evaluate((el) => getComputedStyle(el).color),
      'rgb(0, 128, 0)',
    )
    await page.selectOption('#lab-mission', 'web-js')
    assert.equal(
      await run(
        'document.querySelector("h1").textContent = "سلام دنیا"; console.log(document.querySelector("h1").textContent)',
      ),
      'سلام دنیا',
    )
    assert.match(await page.textContent('#lab-score'), /۴۰ امتیاز.*کاوشگر/)
    assert.deepEqual(
      await page.evaluate(() => historyEvents.map((e) => e.points)),
      [0, 10, 10, 10, 10, 10],
    )
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    await run('while(true){}')
    assert.match(await page.textContent('#lab-feedback'), /زمان اجرا/)
    assert.equal(await run('console.log("ok")'), 'ok')
  },
)
