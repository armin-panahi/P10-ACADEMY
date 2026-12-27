import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const pass = randomUUID()
const key = randomUUID()
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = async (p, name) => button(p, name).click()
const login = async (p) => {
  await p.locator('#password').fill(pass)
  await click(p, 'ورود')
  await p.locator('.workspace').waitFor()
}
const verifyLayout = async (p) =>
  assert.equal(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth > innerWidth ||
        !!document.querySelector('vite-error-overlay'),
    ),
    false,
  )
const studentDraft = async (p, name, previousName) => {
  if (previousName) {
    await p.getByText(previousName, { exact: true }).click()
    await click(p, 'ویرایش')
  } else {
    await click(p, 'افزودن دانش‌آموز')
  }
  const form = p.locator('.student-form')
  await form.locator('[name=name]').fill(name)
  if (!previousName) {
    await form.locator('[name=subject]').fill('JavaScript')
    await form.locator('[name=fee]').fill('500000')
  }
  return form
}
const saveStudent = async (form) => {
  await form.locator('button[type=submit]').click()
  await form.waitFor({ state: 'hidden' })
}

async function preview(t, port) {
  const base = 'http://127.0.0.1:' + port
  const data = join(tmpdir(), 'p10-browser-' + randomUUID() + '.json')
  const server = spawn(process.execPath, ['scripts/preview.mjs', '--port', port], {
    env: {
      ...process.env,
      P10_PREVIEW_DATA_FILE: data,
      ADMIN_PASSWORD: pass,
      ADMIN_SECRET: randomUUID(),
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(async () => {
    if (server.exitCode === null && !server.signalCode) {
      const done = once(server, 'exit')
      server.kill()
      await done
    }
    try {
      unlinkSync(data)
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
  })
  await new Promise((ok, fail) => {
    server.stdout.on('data', (d) => {
      if (String(d).includes(port)) ok()
    })
    server.on('exit', () => fail(new Error('Preview did not start')))
    server.on('error', fail)
  })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  t.after(() => browser.close())
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  ctx.setDefaultTimeout(15000)
  const p = await ctx.newPage()
  const errors = []
  ctx.on('weberror', (e) => errors.push(e.error().message))
  t.after(() => assert.deepEqual(errors, []))
  const serverData = () => JSON.parse(readFileSync(data)).data
  await p.goto(base + '/?view=students')
  await p.locator('#password').waitFor()
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await verifyLayout(p)
  await login(p)
  assert.equal(await p.locator('h1').innerText(), 'دانش‌آموزان')
  return { base, browser, ctx, p, serverData }
}

test(
  'two open student forms preserve both creates and undo removes only the second',
  { timeout: 60000 },
  async (t) => {
    const { base, ctx, p, serverData } = await preview(t, '4286')
    const other = await ctx.newPage()
    await other.goto(base + '/?view=students')
    const first = await studentDraft(p, 'آراد نمونه')
    const second = await studentDraft(other, 'مینا نمونه')
    await saveStudent(first)
    const before = serverData()
    await saveStudent(second)
    const both = serverData().students
    assert.deepEqual(both.map((student) => student.name).sort(), ['آراد نمونه', 'مینا نمونه'])
    assert.equal(new Set(both.map((student) => student.id)).size, 2)
    await other.getByText('آراد نمونه', { exact: true }).waitFor()
    await click(other.locator('.toast'), 'بازگردانی')
    await other.getByText('تغییر برگردانده شد').waitFor()
    assert.deepEqual(serverData(), before)
  },
)

test(
  'stale edits to one student keep the newer server value and the unsaved form',
  { timeout: 60000 },
  async (t) => {
    const { base, ctx, p, serverData } = await preview(t, '4287')
    await saveStudent(await studentDraft(p, 'آراد نمونه'))
    const other = await ctx.newPage()
    await other.goto(base + '/?view=students')
    const first = await studentDraft(p, 'تغییر سرور', 'آراد نمونه')
    const second = await studentDraft(other, 'تغییر محلی', 'آراد نمونه')
    await saveStudent(first)
    const saved = serverData()
    await second.locator('button[type=submit]').click()
    await other.locator('dialog [role=alert]').first().waitFor()
    assert.equal(await second.locator('[name=name]').inputValue(), 'تغییر محلی')
    assert.deepEqual(serverData(), saved)
  },
)

test(
  'installed shell survives network loss, keeps edits private and prevents stale overwrites',
  { timeout: 100000 },
  async (t) => {
    const { base, browser, ctx, p, serverData } = await preview(t, '4277')
    await saveStudent(await studentDraft(p, 'آراد نمونه'))
    await click(p, 'تنظیمات')
    await p.getByRole('button', { name: /دسترسی آفلاین/ }).click()
    await p.locator('[name=localPassword]').fill(key)
    await p.locator('[name=repeat]').fill(key)
    await click(p, 'فعال‌سازی دسترسی آفلاین')
    await p.getByText('نسخهٔ رمزدار روی این دستگاه فعال است.').waitFor()
    await click(p, 'بستن')
    await ctx.setOffline(true)
    await p.locator('.pwa-note').waitFor()
    await p.setViewportSize({ width: 390, height: 844 })
    await p.reload()
    await p.locator('[name=unlock]').waitFor()
    await verifyLayout(p)
    await p.locator('[name=unlock]').fill('wrongpwa123456')
    await click(p, 'باز کردن قفل')
    await p.locator('[role=alert]').waitFor()
    await p.locator('[name=unlock]').fill(key)
    await click(p, 'باز کردن قفل')
    await p.getByText('آراد نمونه').first().waitFor()
    await click(p, 'امور مالی')
    await click(p, 'ثبت پرداخت')
    await p.locator('dialog').getByText('آراد نمونه').click()
    await p.locator('dialog [name=note]').fill('تراکنش آزمایشی')
    await click(p.locator('dialog'), 'ثبت پرداخت')
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await p.getByText(/فقط روی این دستگاه/).waitFor()
    assert.equal(serverData().payments.length, 0)
    await verifyLayout(p)
    await p.reload()
    await p.locator('[name=unlock]').waitFor()

    await p.locator('[name=unlock]').fill(key)
    await click(p, 'باز کردن قفل')
    await p.locator('.workspace').waitFor()

    const privateCache = await p.evaluate(async () => {
      const groups = await Promise.all(
        (await caches.keys()).map(async (name) => await (await caches.open(name)).keys()),
      )
      return (
        groups.flat().some((request) => request.url.includes('/api/')) ||
        JSON.stringify(localStorage).includes('آراد')
      )
    })
    assert.equal(privateCache, false)
    await ctx.setOffline(false)
    await p.locator('.pwa-note').waitFor({ state: 'hidden', timeout: 22000 })
    assert.equal(serverData().payments.length, 1)
    assert.equal(serverData().payments[0].amount, 500000)
    await ctx.setOffline(true)
    await click(p, 'دانش‌آموزان')
    await saveStudent(await studentDraft(p, 'تغییر محلی', 'آراد نمونه'))
    const ctx2 = await browser.newContext({ viewport: { width: 360, height: 800 } })
    ctx2.setDefaultTimeout(15000)
    const q = await ctx2.newPage()
    await q.goto(base + '/?view=calendar')
    await login(q)
    assert.equal(await q.locator('h1').innerText(), 'تقویم کلاس‌ها')
    await click(q, 'دانش‌آموزان')
    await saveStudent(await studentDraft(q, 'تغییر سرور', 'آراد نمونه'))
    const serverEdit = serverData()
    await ctx.setOffline(false)
    await click(p, 'بررسی')
    await p.getByText(/پیش از همگام/).waitFor()

    await verifyLayout(p)

    p.on('dialog', (d) => d.accept())
    await p.getByRole('button', { name: /کنار گذاشتن تغییرات/ }).click()
    await p.locator('[name=unlock]').fill(key)
    await click(p, 'باز کردن قفل')
    await p.getByText('تغییر سرور').waitFor()
    assert.equal(serverEdit.students.length, 1)
    assert.equal(serverEdit.students[0].name, 'تغییر سرور')
    assert.deepEqual(serverData(), serverEdit)
    await click(p, 'تنظیمات')
    await p.getByRole('button', { name: /دسترسی آفلاین/ }).click()
    await click(p, 'قفل برنامه')
    await p.locator('#password').fill(pass)
    await click(p, 'ورود')
    await p.locator('[name=unlock]').fill(key)
    await click(p, 'باز کردن قفل')
    await p.getByText('تغییر سرور').waitFor()
    await click(p, 'خروج از حساب')
    await p.locator('#password').waitFor()
    await ctx.setOffline(true)
    await p.reload()
    await p.getByText('اتصال به سرور برقرار نیست').waitFor()
    assert.equal(await p.locator('[name=unlock]').count(), 0)
  },
)
