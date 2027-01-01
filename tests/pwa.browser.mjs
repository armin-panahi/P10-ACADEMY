import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { responsiveFixture, verifyResponsive } from './responsive.mjs'
import { registerHome } from './home.browser.mjs'
import { registerMembers } from './member.browser.mjs'
import { registerPlans } from './plan-workflow.mjs'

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
const saveDialog = async (page, label) => {
  const dialog = page.locator('dialog')
  await click(dialog, label)
  await dialog.waitFor({ state: 'hidden' })
}
const heldLessonDraft = async (page, topic) => {
  await click(page, 'جلسه جدید')
  const dialog = page.locator('dialog')
  await click(dialog, 'برگزار شد')
  // A class starting at midnight can be marked held regardless of the runner's local time.
  await dialog.locator('input[type=time]').fill('00:00')
  await dialog.getByLabel('مبحث تدریس‌شده').fill(topic)
}

test(
  'teacher publishes a private video and a mobile student resumes and completes the lesson',
  { timeout: 90000 },
  async (t) => {
    const { p, base, browser } = await preview(t, '4295')
    const student = 'نیکا نمونه'
    await saveStudent(await studentDraft(p, student))
    await p.getByText(student, { exact: true }).click()
    await click(p, 'پنل دانش‌آموز')
    await click(p, 'فعال‌سازی پنل')
    const code = await p.locator('dialog .student-access code').innerText()
    await click(p, 'بستن')
    await click(p, 'دوره‌ها')
    await click(p, 'دوره جدید')
    await p.locator('#cm-title').fill('کارگاه پایتون')
    await p.getByLabel('توضیحات دوره').fill('اولین برنامه را با هم می‌نویسیم.')
    await click(p, 'افزودن درس')
    await p.locator('#cm-lesson-title').fill('متغیرها')
    // Record an original, silent sample in Chrome. No hosted media, binary fixture or codec tool.
    const bytes = await p.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const draw = canvas.getContext('2d')
      const stream = canvas.captureStream(12)
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const recorded = new Promise((resolve) => {
        recorder.ondataavailable = (e) => resolve(e.data)
      })
      recorder.start()
      for (let i = 0; i < 32; i++) {
        draw.fillStyle = '#19264e'
        draw.fillRect(0, 0, 320, 180)
        draw.font = 'bold 22px monospace'
        draw.fillStyle = '#ffcb48'
        draw.fillText('count = ' + i, 85, 96)
        await new Promise((resolve) => setTimeout(resolve, 90))
      }
      recorder.stop()
      const blob = await recorded
      stream.getTracks().forEach((t) => t.stop())
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    })
    const file = { name: 'recording.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) }
    await p.locator('dialog input[type=file]').setInputFiles(file)
    await click(p, 'پیش‌نمایش ویدئو')
    await p.waitForFunction(() => document.querySelector('dialog video')?.readyState >= 1)
    await p.setViewportSize({ width: 360, height: 800 })
    await verifyLayout(p)
    assert.equal(await p.locator('dialog').evaluate((el) => el.scrollWidth > el.clientWidth + 1), false)
    await p.locator('.cm-enrollment summary').click()
    await p.locator('.cm-people input').check()
    await p.getByLabel('انتشار دوره').check()
    await saveDialog(p, 'ذخیره دوره')
    await p.locator('.cm-item').getByText('کارگاه پایتون').waitFor()
    await verifyLayout(p)
    const client = await browser.newContext({ viewport: { width: 375, height: 812 } })
    client.setDefaultTimeout(15000)
    const page = await client.newPage()
    await page.goto(base + '/?view=student')
    await page.locator('input[name=studentCode]').fill(code)
    await click(page, 'ورود')
    await click(page, 'دوره‌ها')
    await click(page, 'شروع دوره')
    await verifyLayout(page)
    const player = page.locator('.sc-viewer video')
    await player.evaluate((v) => v.play())
    await page.waitForFunction(() => document.querySelector('video')?.currentTime >= 1)
    const persisted = () =>
      page.waitForResponse(
        (r) =>
          r.url() === base + '/api/academy' &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON().operation === 'progress',
      )
    const paused = persisted()
    await player.evaluate((v) => v.pause())
    assert.equal((await paused).status(), 200)
    await page.reload()
    await click(page, 'دوره‌ها')
    await click(page, 'ادامه یادگیری')
    await page.waitForFunction(() => document.querySelector('video')?.currentTime >= 1)
    await page.setViewportSize({ width: 667, height: 375 })
    await page.waitForFunction(() => {
      const box = document.querySelector('.sc-viewer video').getBoundingClientRect()
      return (
        box.top >= -1 && box.bottom <= document.querySelector('.sp-nav').getBoundingClientRect().top + 1
      )
    })
    await page.setViewportSize({ width: 320, height: 680 })
    await verifyLayout(page)
    const completed = persisted()
    await click(page, 'تکمیل درس')
    assert.equal((await completed).status(), 200)
    await click(page, 'همه دوره‌ها')
    await button(page, 'مرور دوره').waitFor()
    await page.setViewportSize({ width: 768, height: 1024 })
    await verifyLayout(page)
    await p.setViewportSize({ width: 1366, height: 900 })
    await click(p, 'به‌روزرسانی دوره‌ها')
    await click(p, 'پیشرفت')
    await p.getByText('۱ از ۱ درس', { exact: true }).waitFor()
    await click(p, 'بستن')
    await click(p, 'ویرایش دوره')
    await click(p, 'حذف دوره')
    await saveDialog(p, 'تأیید حذف')
    await click(page, 'تازه‌سازی اطلاعات')
    await page.getByText('هنوز دوره‌ای نداری').waitFor()
    await client.close()
  },
)

test(
  'responsive teacher and student workflows keep data and controls within reach',
  { timeout: 120000 },
  async (t) => {
    await verifyResponsive(await preview(t, '4297', responsiveFixture()))
  },
)

async function preview(t, port, seed, fixedTime) {
  const base = 'http://127.0.0.1:' + port
  const data = join(tmpdir(), 'p10-browser-' + randomUUID() + '.json')
  if (seed) writeFileSync(data, JSON.stringify(seed), { flag: 'wx' })
  const server = spawn(process.execPath, ['scripts/preview.mjs', '--port', port], {
    env: {
      ...process.env,
      P10_PREVIEW_DATA_FILE: data,
      P10_SMS_URL: '',
      P10_SMS_TOKEN: '',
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
    rmSync(data + '.videos', { recursive: true, force: true })
    rmSync(data + '.vault', { recursive: true, force: true })
    for (const section of ['requests', 'traffic', 'members', 'site'])
      rmSync(data + '.' + section + '.local', { force: true })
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
  if (fixedTime) await p.clock.setFixedTime(new Date(fixedTime))
  await p.goto(base + '/?view=students')
  await p.locator('#password').waitFor()
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await verifyLayout(p)
  await login(p)
  assert.equal(await p.locator('h1').innerText(), 'دانش‌آموزان')
  return { base, browser, ctx, p, serverData }
}

test('public home and private shortcuts keep their own pages online and offline', async (t) => {
  const { base, ctx, p } = await preview(t, '4331')
  for (const path of ['/', '/?view=teacher', '/?view=student', '/panel.html', '/api/requests']) {
    const response = await fetch(base + path)
    assert.equal(response.headers.get('x-robots-tag'), path === '/' ? null : 'noindex, nofollow')
    if (!path.startsWith('/api/')) {
      assert.equal(response.status, 200)
      assert.equal((await response.text()).includes('noindex,nofollow'), path !== '/')
    }
  }
  await click(p, 'داشبورد')
  await p.waitForURL(base + '/?view=teacher')
  await ctx.setOffline(true)
  await p.goto(base + '/')
  assert.equal(await p.locator('body#top').count(), 1)
  await p.getByRole('link', { name: 'بررسی اتصال', exact: true }).click()
  await p.locator('#main-result[data-state="failed"]').waitFor()
  await p.locator('#backup-result[data-state="failed"]').waitFor()
  assert.equal(await p.locator('#go').isVisible(), false)
  for (const view of ['teacher', 'student', 'calendar']) {
    await p.goto(base + '/?view=' + view)
    assert.equal(await p.locator('meta[name=robots]').getAttribute('content'), 'noindex,nofollow')
    assert.equal(await p.locator('body#top').count(), 0)
  }
})

// Monday, 7 Dey, after the 19:00–20:00 class in Tehran.
const lessonTime = '2026-12-28T17:01:00Z'
const weeklyStudent = {
  id: 'a',
  name: 'دانش‌آموز نمونه',
  age: null,
  grade: '',
  phone: '',
  subject: 'Python',
  archived: false,
  start: '2026-12-21',
  fee: 700000,
  slots: [1, 4].map((day) => ({ day, time: '19:00', minutes: 60 })),
}
const weeklyId = 'a/2026-12-28/19:00'
const weeklySeed = (lessons = [], payments = []) => ({
  revision: randomUUID(),
  data: { students: [weeklyStudent], lessons, payments },
})
const mondayRows = (p) => p.locator('.workspace .row').filter({ hasText: 'دوشنبه ۷ دی ۱۴۰۵' })
const heldMonday = {
  id: weeklyId,
  studentId: 'a',
  date: '2026-12-28',
  time: '19:00',
  minutes: 60,
  fee: 700000,
  status: 'held',
  topic: 'توابع',
  homework: '',
}
registerHome(test, preview)
registerMembers(test, preview)
registerPlans({ test, assert, preview, click, saveDialog, weeklySeed, weeklyStudent, weeklyId })
const receipt = (lessonId) => ({
  id: randomUUID(),
  lessonId,
  studentId: 'a',
  amount: 700000,
  date: heldMonday.date,
  note: 'رسید نمونه',
})

async function verifyPaidClass(p, data) {
  assert.equal(data.lessons.length, 1)
  assert.equal(data.lessons[0].id, weeklyId)
  assert.equal(data.lessons[0].status, 'held')
  assert.equal(data.payments.length, 1)
  assert.equal(data.payments[0].lessonId, weeklyId)
  assert.equal(data.payments[0].amount, 700000)
  await mondayRows(p).getByText('تسویه شده').waitFor()
  assert.equal(await mondayRows(p).count(), 1)
  assert.deepEqual(await p.locator('.profile .stats b').allTextContents(), [
    '۱',
    '۷۰۰٬۰۰۰ تومان',
    '۰ تومان',
    '۰ تومان',
  ])
}

for (const manual of [true, false]) {
  test(
    `a weekly slot has one charge and one payment via ${manual ? 'new lesson' : 'the scheduled row'}`,
    { timeout: 60000 },
    async (t) => {
      const { p, serverData } = await preview(t, manual ? '4298' : '4299', weeklySeed(), lessonTime)
      await p.getByText(weeklyStudent.name, { exact: true }).click()
      if (manual) await click(p, 'جلسه جدید')
      else await mondayRows(p).click()
      const dialog = p.locator('dialog')
      await click(dialog, 'برگزار شد')
      if (manual) {
        await saveDialog(p, 'ذخیره جلسه')
        assert.equal(await mondayRows(p).count(), 1)
        assert.equal(serverData().lessons[0].id, weeklyId)
        await click(p, 'جلسه جدید')
        await click(dialog, 'ویرایش جلسه موجود')
      }
      await dialog.getByRole('checkbox', { name: /ثبت پرداخت/ }).check()
      await saveDialog(p, 'ذخیره جلسه')
      await verifyPaidClass(p, serverData())
    },
  )
}

test(
  'repairing a duplicate weekly slot requires confirmation and keeps the receipt and topic after reload',
  { timeout: 60000 },
  async (t) => {
    const manual = { ...heldMonday, id: randomUUID(), topic: '' }
    const payment = receipt(manual.id)
    const seed = weeklySeed([heldMonday, manual], [payment])
    const { p, serverData } = await preview(t, '4300', seed, lessonTime)
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await p.setViewportSize({ width: 390, height: 844 })
    await click(p, 'ثبت پرداخت')
    const dialog = p.locator('dialog')
    assert.equal(await dialog.getByLabel(/مبلغ پرداختی/).inputValue(), '')
    await click(dialog, 'بستن')
    await click(p, 'بررسی جلسه تکراری')
    await dialog.getByText('بدهی از ۷۰۰٬۰۰۰ تومان به ۰ تومان').waitFor()
    await verifyLayout(p)
    await click(dialog, 'انصراف')
    assert.deepEqual(serverData(), seed.data)
    await click(p, 'بررسی جلسه تکراری')
    await saveDialog(p, 'تأیید ادغام')
    const saved = serverData()
    await verifyPaidClass(p, saved)
    assert.equal(saved.lessons[0].topic, heldMonday.topic)
    assert.deepEqual(saved.payments, [{ ...payment, lessonId: weeklyId }])
    assert.equal(await button(p.locator('.toast'), 'بازگردانی').count(), 0)
    await p.reload()
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await verifyPaidClass(p, serverData())
    assert.equal(await button(p, 'بررسی جلسه تکراری').count(), 0)
  },
)

test(
  'dashboard registration keeps the actual receipt date, partial payment, homework and original slot together',
  { timeout: 60000 },
  async (t) => {
    const { p, serverData } = await preview(t, '4303', weeklySeed(), '2026-12-30T17:01:00Z')
    await p.setViewportSize({ width: 390, height: 844 })
    await click(p, 'داشبورد')
    const pending = p.locator('.row').filter({ hasText: 'ثبت نتیجه' }).filter({ hasText: 'دوشنبه' })
    await pending.click()
    const dialog = p.locator('dialog')
    await dialog.getByLabel('مبحث تدریس‌شده').fill('متغیرها')
    await dialog.getByLabel('تکلیف', { exact: true }).fill('تمرین اول')
    await dialog.getByRole('checkbox', { name: /ثبت پرداخت/ }).check()
    await dialog.locator('summary').click()
    const value = dialog.getByLabel(/مبلغ پرداختی/)
    await value.fill('800000')
    await click(dialog, 'ذخیره جلسه')
    await dialog.getByRole('alert').waitFor()
    assert.deepEqual(serverData().lessons, [])
    await value.fill('200000')
    const day = dialog.getByLabel('روز تاریخ دریافت')
    await day.selectOption({ label: '۱۰' })
    await click(dialog, 'ذخیره جلسه')
    await dialog.getByText('تاریخ دریافت نمی‌تواند در آینده باشد.').waitFor()
    assert.deepEqual(serverData().payments, [])
    await day.selectOption({ label: '۸' })
    await saveDialog(p, 'ذخیره جلسه')
    assert.equal(await pending.count(), 0)
    const { lessons, payments } = serverData()
    assert.equal(lessons.length, 1)
    assert.equal(lessons[0].id, weeklyId)
    assert.equal(lessons[0].topic, 'متغیرها')
    assert.equal(lessons[0].homework, 'تمرین اول')
    assert.deepEqual(
      payments.map((r) => [r.lessonId, r.date, r.amount]),
      [[weeklyId, '2026-12-29', 200000]],
    )
    await click(p.locator('aside nav'), 'دانش‌آموزان')
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await p.getByLabel('نمایش جلسات').selectOption('unpaid')
    assert.equal(await p.locator('.lesson-history .row').count(), 1)
    await mondayRows(p).getByText('۵۰۰٬۰۰۰ تومان مانده').waitFor()
  },
)

test(
  'a past weekly class can be recorded unpaid and settled in two later payments from its row',
  { timeout: 60000 },
  async (t) => {
    const { p, serverData } = await preview(t, '4301', weeklySeed(), '2026-12-30T17:01:00Z')
    await p.setViewportSize({ width: 390, height: 844 })
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await mondayRows(p).click()
    const dialog = p.locator('dialog')
    assert.equal(await button(dialog, 'برگزار شد').getAttribute('aria-pressed'), 'true')
    await verifyLayout(p)
    await saveDialog(p, 'ذخیره جلسه')
    const { lessons, payments } = serverData()
    assert.equal(lessons.length, 1)
    assert.equal(lessons[0].id, weeklyId)
    assert.equal(lessons[0].status, 'held')
    assert.deepEqual(payments, [])
    const amount = dialog.getByLabel(/مبلغ پرداختی/)
    for (const due of ['۷۰۰٬۰۰۰', '۵۰۰٬۰۰۰']) {
      assert.equal(await p.locator('.profile .stats b').nth(2).innerText(), due + ' تومان')
      await click(p, 'پرداخت این جلسه')
      assert.equal(await amount.inputValue(), due)
      if (due === '۷۰۰٬۰۰۰') await amount.fill('200000')
      await verifyLayout(p)
      await saveDialog(p, 'ثبت پرداخت')
    }
    await p.reload()
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await mondayRows(p).getByText('تسویه شده').waitFor()
    assert.equal(await p.locator('.profile .stats b').nth(2).innerText(), '۰ تومان')
    assert.equal(await button(p, 'پرداخت این جلسه').count(), 0)
    const saved = serverData()
    assert.deepEqual(saved.lessons, lessons)
    assert.deepEqual(
      saved.payments.map((r) => [r.lessonId, r.date, r.amount]),
      [
        [weeklyId, '2026-12-30', 200000],
        [weeklyId, '2026-12-30', 500000],
      ],
    )
  },
)

test(
  'deleting a paid weekly class requires confirmation, preserves credit and supports undo',
  { timeout: 60000 },
  async (t) => {
    const payment = receipt(weeklyId)
    const seed = weeklySeed([heldMonday], [payment])
    const { p, serverData } = await preview(t, '4302', seed, lessonTime)
    const openProfile = () => p.getByText(weeklyStudent.name, { exact: true }).click()
    const remove = async (label) => {
      await mondayRows(p).click()
      await click(p.locator('dialog'), 'حذف جلسه')
      await verifyLayout(p)
      await saveDialog(p, label)
    }
    await openProfile()
    await remove('انصراف')
    assert.deepEqual(serverData(), seed.data)
    await remove('تأیید حذف جلسه')
    await click(p.locator('.toast'), 'بازگردانی')
    await mondayRows(p).waitFor()
    assert.deepEqual(serverData(), seed.data)
    await p.setViewportSize({ width: 390, height: 844 })
    await remove('تأیید حذف جلسه')
    await p.reload()
    await openProfile()
    await p.getByText('پنجشنبه ۱۰ دی ۱۴۰۵', { exact: true }).waitFor()
    assert.equal(await mondayRows(p).count(), 0)
    assert.deepEqual(serverData().lessons, [])
    assert.deepEqual(serverData().payments, [{ ...payment, lessonId: null }])
    assert.deepEqual(await p.locator('.profile .stats b').allTextContents(), [
      '۰',
      '۷۰۰٬۰۰۰ تومان',
      '۰ تومان',
      '۷۰۰٬۰۰۰ تومان',
    ])
  },
)

const heldTuesday = {
  ...heldMonday,
  id: 'tuesday',
  date: '2026-12-29',
  time: '16:30',
  topic: 'حلقه‌ها',
}

test(
  'mobile receipt keeps its ID when reassigned and confirmed deletion can be undone after editing',
  { timeout: 60000 },
  async (t) => {
    const seed = weeklySeed([heldMonday, heldTuesday])
    const { p, serverData } = await preview(t, '4304', seed, '2026-12-30T17:01:00Z')
    await p.setViewportSize({ width: 360, height: 800 })
    const openPayments = async () => {
      await p.getByText(weeklyStudent.name, { exact: true }).click()
      await click(p, 'پرداخت‌ها')
    }
    await openPayments()
    const dialog = p.locator('dialog')
    const target = dialog.getByLabel(/بابت/)
    const amount = dialog.getByLabel(/مبلغ پرداختی/)
    const day = dialog.getByLabel('روز تاریخ دریافت')
    const note = dialog.locator('[name=note]')
    const focus = p.getByLabel('پرداخت‌های یک جلسه')
    await focus.selectOption(weeklyId)
    await click(p, 'پرداخت این جلسه')
    assert.match(await dialog.innerText(), /توابع/)
    await click(dialog, 'بستن')
    await focus.selectOption('')
    await click(p.locator('.profile'), 'ثبت پرداخت')
    await target.selectOption(weeklyId)
    await amount.fill('200000')
    await day.selectOption({ label: '۸' })
    await note.fill('واریز اول')
    await saveDialog(p, 'ثبت پرداخت')
    const [payment] = serverData().payments
    assert.ok(payment.id)
    assert.deepEqual(serverData().payments, [
      {
        id: payment.id,
        studentId: weeklyStudent.id,
        lessonId: weeklyId,
        date: heldTuesday.date,
        amount: 200000,
        note: 'واریز اول',
      },
    ])
    const entry = p.locator('.receipt-entry')
    const original = await entry.innerText()
    assert.match(original, /۷ دی/)
    assert.match(original, /۱۹:۰۰/)
    assert.match(original, /توابع/)
    await verifyLayout(p)
    await entry.getByText('واریز اول', { exact: true }).click()
    assert.equal(await target.inputValue(), weeklyId)
    await target.selectOption(heldTuesday.id)
    await amount.fill('350000')
    await day.selectOption({ label: '۹' })
    await note.fill('رسید اصلاح‌شده')
    await saveDialog(p, 'ذخیره تغییرات')
    const updated = {
      ...payment,
      lessonId: heldTuesday.id,
      amount: 350000,
      date: '2026-12-30',
      note: 'رسید اصلاح‌شده',
    }
    assert.deepEqual(serverData(), { ...seed.data, payments: [updated] })
    const edited = await entry.innerText()
    assert.match(edited, /۸ دی/)
    assert.match(edited, /۱۶:۳۰/)
    assert.match(edited, /حلقه‌ها/)
    assert.doesNotMatch(edited, /توابع/)
    await focus.selectOption(heldTuesday.id)
    await click(p, 'پرداخت این جلسه')
    assert.equal(await amount.inputValue(), '۳۵۰٬۰۰۰')
    await click(dialog, 'بستن')
    const remove = entry.getByRole('button', { name: /حذف پرداخت/ })
    await remove.click()
    await dialog.getByText('از ۱٬۰۵۰٬۰۰۰ تومان به ۱٬۴۰۰٬۰۰۰ تومان').waitFor()
    await dialog.getByText(heldTuesday.topic, { exact: true }).waitFor()
    await verifyLayout(p)
    await saveDialog(p, 'انصراف')
    assert.deepEqual(serverData().payments, [updated])
    await remove.click()
    await saveDialog(p, 'تأیید حذف پرداخت')
    assert.deepEqual(serverData(), seed.data)
    assert.match(await p.locator('.receipt-balance').innerText(), /۷۰۰٬۰۰۰/)
    assert.equal(await entry.count(), 0)
    assert.equal(await p.locator('.profile .stats b').nth(2).innerText(), '۱٬۴۰۰٬۰۰۰ تومان')
    await click(p.locator('.toast'), 'بازگردانی')
    await entry.getByText(updated.note, { exact: true }).waitFor()
    await p.reload()
    await openPayments()
    assert.match(await entry.innerText(), /حلقه‌ها/)
    assert.deepEqual(serverData(), { ...seed.data, payments: [updated] })
    assert.equal(await p.locator('.profile .stats b').nth(2).innerText(), '۱٬۰۵۰٬۰۰۰ تومان')
  },
)

test(
  'finance filters separate prepayments from a receipt covering two classes with credit left over',
  { timeout: 60000 },
  async (t) => {
    const planned = {
      ...heldMonday,
      id: 'a/2026-12-31/19:00',
      date: '2026-12-31',
      status: 'planned',
      topic: '',
    }
    const shared = { ...receipt(null), amount: 1700000, date: '2026-12-30', note: 'واریز مشترک' }
    const prepaid = { ...receipt(planned.id), note: 'پیش‌پرداخت پنجشنبه' }
    const seed = weeklySeed([heldMonday, heldTuesday, planned], [shared, prepaid])
    const { p, serverData } = await preview(t, '4305', seed, '2026-12-30T17:01:00Z')
    await click(p.locator('aside nav'), 'امور مالی')
    await click(p, 'پرداخت‌ها')
    const filter = p.getByLabel('نمایش پرداخت‌ها')
    const rows = p.locator('.receipt-entry')
    assert.equal(await rows.count(), 2)
    await filter.selectOption('multiple')
    const breakdown = await rows.innerText()
    assert.match(breakdown, /توابع/)
    assert.match(breakdown, /حلقه‌ها/)
    assert.match(breakdown, /۳۰۰٬۰۰۰ تومان/)
    await filter.selectOption('credit')
    assert.match(await rows.innerText(), /واریز مشترک/)
    await filter.selectOption('prepaid')
    assert.match(await rows.innerText(), /۱۰ دی/)
    assert.match(await rows.innerText(), /پیش‌پرداخت پنجشنبه/)
    await filter.selectOption('all')
    await p.getByLabel('جست‌وجوی پرداخت‌ها').fill('۱٬۷۰۰٬۰۰۰')
    assert.match(await rows.innerText(), /واریز مشترک/)
    await click(p.locator('aside nav'), 'دانش‌آموزان')
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await click(p, 'پرداخت‌ها')
    const lesson = p.getByLabel('پرداخت‌های یک جلسه')
    await lesson.selectOption(heldTuesday.id)
    assert.match(await rows.innerText(), /واریز مشترک/)
    await lesson.selectOption(planned.id)
    assert.match(await rows.innerText(), /پیش‌پرداخت پنجشنبه/)
    await verifyLayout(p)
    assert.deepEqual(serverData(), seed.data)
  },
)

test(
  'weekly prepayment rejects extra amounts and a stale deletion cannot erase the updated receipt',
  { timeout: 60000 },
  async (t) => {
    const seed = weeklySeed([heldMonday])
    const { p, serverData, ctx, base } = await preview(t, '4306', seed, '2026-12-30T17:01:00Z')
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await click(p, 'پرداخت‌ها')
    await click(p, 'ثبت پرداخت')
    const dialog = p.locator('dialog')
    const target = dialog.getByLabel(/بابت/)
    assert.equal(await target.inputValue(), weeklyId)
    const next = 'a/2026-12-31/19:00'
    await target.selectOption(next)
    const price = dialog.getByLabel(/مبلغ پرداختی/)
    await price.fill('800000')
    await click(dialog, 'ثبت پرداخت')
    await dialog.getByRole('alert').waitFor()
    assert.deepEqual(serverData(), seed.data)
    await price.fill('350000')
    assert.match(await dialog.locator('.receipt-preview').innerText(), /پیش‌پرداخت پنجشنبه/)
    await saveDialog(p, 'ثبت پرداخت')
    const saved = serverData()
    assert.equal(saved.lessons.length, 2)
    assert.equal(saved.lessons[1].id, next)
    assert.equal(saved.lessons[1].status, 'planned')
    assert.equal(saved.payments[0].lessonId, next)
    const other = await ctx.newPage()
    await other.goto(base + '/?view=finance')
    await click(other, 'پرداخت‌ها')
    await other.locator('.receipt-remove').click()
    await p.locator('.receipt-edit').click()
    assert.equal(await target.inputValue(), next)
    await price.fill('400000')
    await saveDialog(p, 'ذخیره تغییرات')
    await click(other.locator('dialog'), 'تأیید حذف پرداخت')
    await other.locator('dialog [role=alert]').first().waitFor()
    assert.deepEqual(serverData(), { ...saved, payments: [{ ...saved.payments[0], amount: 400000 }] })
  },
)

test(
  'past appointments retain prices and weekly times, selective restore and trash preserve receipts',
  { timeout: 90000 },
  async (t) => {
    const seed = weeklySeed()
    const { p, serverData } = await preview(t, '4310', seed, '2026-12-30T17:01:00Z')
    const dialog = p.locator('dialog')
    await p.setViewportSize({ width: 390, height: 844 })
    const form = await studentDraft(p, weeklyStudent.name, weeklyStudent.name)
    await form.locator('[name=fee]').fill('900000')
    await form.locator('[name=time0]').fill('18:00')
    await saveStudent(form)
    const updated = serverData().students[0]
    assert.equal(updated.start, weeklyStudent.start)
    assert.equal(updated.schedules.length, 2)
    await click(p.locator('aside nav'), 'داشبورد')
    await p.getByRole('button', { name: /همهٔ نوبت‌ها و فیلترها/ }).click()
    await p.getByLabel('دانش‌آموز برای ثبت نتیجه').selectOption('a')
    const old = p.locator('.row').filter({ hasText: 'ثبت نتیجه' }).filter({ hasText: 'دوشنبه' })
    assert.equal(await old.count(), 2)
    await old.first().click()
    assert.match(await dialog.innerText(), /۱۹:۰۰/)
    assert.match(await dialog.innerText(), /۷۰۰٬۰۰۰/)
    await dialog.getByRole('checkbox', { name: /ثبت پرداخت/ }).check()
    await saveDialog(p, 'ذخیره جلسه')
    const saved = serverData()
    assert.equal(saved.lessons[0].fee, 700000)
    await click(p.locator('aside nav'), 'دانش‌آموزان')
    await p.getByText(weeklyStudent.name, { exact: true }).click()
    await p.locator('.lesson-remove').click()
    await saveDialog(p, 'تأیید حذف جلسه')
    assert.equal(serverData().payments[0].lessonId, null)
    const vault = async () => {
      await click(p, 'تنظیمات')
      await dialog.getByText('سوابق و بازیابی', { exact: true }).click()
    }
    await vault()
    await click(dialog, 'تغییرات')
    await dialog.locator('summary').filter({ hasText: 'حذف جلسه' }).first().click()
    assert.match(await dialog.locator('details[open]').innerText(), /۷۰۰٬۰۰۰/)
    await click(dialog, 'سطل زباله')
    await dialog.locator('summary').first().click()
    await click(dialog, 'بازگرداندن جلسه')
    await verifyLayout(p)
    await saveDialog(p, 'تأیید بازیابی')
    assert.deepEqual(serverData().lessons, saved.lessons)
    assert.deepEqual(serverData().payments, saved.payments)
    await vault()
    await dialog.locator('.row').last().click()
    await dialog.getByLabel('پروندهٔ دانش‌آموز').selectOption('a')
    await dialog.getByLabel('بخش قابل بازیابی').selectOption('profile')
    await click(dialog, 'بررسی بازیابی')
    await saveDialog(p, 'تأیید بازیابی')
    const restored = serverData()
    assert.equal(restored.students[0].fee, 700000)
    assert.deepEqual(restored.payments, saved.payments)
    assert.deepEqual(restored.lessons, saved.lessons)
  },
)

test(
  'daily overview opens tasks and income; search finds receipts and lesson work',
  { timeout: 60000 },
  async (t) => {
    const paid = { ...receipt(weeklyId), note: 'تمرین پرداخت', reference: '1235467', method: 'card' }
    const { p, serverData } = await preview(
      t,
      '4311',
      weeklySeed([{ ...heldMonday, homework: 'تمرین کسرها' }], [paid]),
      lessonTime,
    )
    await p.setViewportSize({ width: 390, height: 844 })
    await click(p.locator('aside nav'), 'داشبورد')
    const daily = p.locator('.daily')
    assert.match(await daily.innerText(), /۷۰۰٬۰۰۰/)
    await daily.getByRole('button', { name: /تکالیف باز/ }).click()
    await daily.getByText('تمرین کسرها').waitFor()
    await click(daily, 'انجام شد')
    await daily.getByText(/تکلیف بازی نمانده/).waitFor()
    assert.equal(serverData().lessons[0].completed, true)
    await daily.getByRole('button', { name: /خالص دریافتی/ }).click()
    await daily.getByText(paid.note).waitFor()
    await click(p, 'جست‌وجوی سریع')
    await p.locator('[data-search]').fill('۱۲۳۵۴۶۷')
    await p.locator('dialog .row').first().click()
    await p.locator('dialog [name=note]').waitFor()
    await verifyLayout(p)
  },
)

test(
  'receipt PDF, tracking data and a dated partial refund stay consistent through reload and undo',
  { timeout: 75000 },
  async (t) => {
    const { p, serverData } = await preview(t, '4312', weeklySeed([heldMonday]), '2026-12-30T17:01:00Z')
    await p.setViewportSize({ width: 390, height: 844 })
    const open = async () => {
      await p.getByText(weeklyStudent.name, { exact: true }).click()
      await click(p, 'پرداخت‌ها')
    }
    const dialog = p.locator('dialog')
    await open()
    await click(p, 'ثبت پرداخت')
    await dialog.locator('summary').click()
    await dialog.locator('[name=method]').selectOption('transfer')
    await dialog.locator('[name=reference]').fill('۹۸۷۶')
    await dialog.locator('[name=note]').fill('یادداشت خصوصی')
    await dialog.getByLabel('روز تاریخ دریافت').selectOption({ label: '۸' })
    await saveDialog(p, 'ثبت پرداخت')
    const [original] = serverData().payments
    assert.equal(original.reference, '9876')
    assert.equal(original.method, 'transfer')
    const proof = async () => {
      await p.locator('.receipt-actions [title="مشاهده رسید"]').first().click()
      await verifyLayout(p)
      const result = await dialog.innerText()
      assert.doesNotMatch(result, /یادداشت خصوصی/)
      assert.match(result, /P10-/)
      const download = p.waitForEvent('download')
      await click(dialog, 'دانلود PDF')
      const file = await download
      const path = await file.path()
      assert.match(readFileSync(path).subarray(0, 8).toString(), /^%PDF-/)
      await click(dialog, 'بستن')
    }
    await proof()
    await p.locator('.receipt-edit').first().click()
    await click(dialog, 'ثبت بازپرداخت')
    await dialog.getByLabel(/مبلغ بازپرداخت/).fill('750000')
    await click(dialog, 'تأیید ثبت بازپرداخت')
    await dialog.getByRole('alert').waitFor()
    assert.equal(serverData().payments.length, 1)
    await dialog.getByLabel(/مبلغ بازپرداخت/).fill('250000')
    await saveDialog(p, 'تأیید ثبت بازپرداخت')
    const saved = serverData()
    assert.deepEqual(saved.payments[0], original)
    assert.equal(saved.payments[1].refundOf, original.id)
    assert.equal(saved.payments[1].amount, 250000)
    await p.reload()
    await open()
    assert.match(await p.locator('.profile .stats b').nth(1).innerText(), /۴۵۰٬۰۰۰/)
    assert.match(await p.locator('.profile .stats b').nth(2).innerText(), /۲۵۰٬۰۰۰/)
    await p.getByLabel('نمایش پرداخت‌ها').selectOption('refund')
    await proof()
    await p.locator('.receipt-remove').click()
    await saveDialog(p, 'تأیید حذف بازپرداخت')
    assert.deepEqual(serverData().payments, [original])
    await click(p.locator('.toast'), 'بازگردانی')
    await p.locator('.receipt-entry').first().waitFor()
    assert.deepEqual(serverData(), saved)
  },
)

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
  'editing a student, lesson and linked payment preserves IDs and rejects conflicting payment edits',
  { timeout: 60000 },
  async (t) => {
    const { base, ctx, p, serverData } = await preview(t, '4288')
    await saveStudent(await studentDraft(p, 'آراد نمونه'))
    const student = serverData().students[0]
    await saveStudent(await studentDraft(p, 'آراد ویرایش', student.name))
    assert.deepEqual(serverData().students, [{ ...student, name: 'آراد ویرایش' }])

    await heldLessonDraft(p, 'متغیرها')
    await saveDialog(p, 'ذخیره جلسه')
    const lesson = serverData().lessons[0]
    assert.equal(lesson.studentId, student.id)
    assert.equal(lesson.status, 'held')
    await p.getByText('متغیرها', { exact: true }).click()
    await p.locator('dialog textarea').fill('تمرین اول')
    await saveDialog(p, 'ذخیره جلسه')
    const lessons = [{ ...lesson, homework: 'تمرین اول', completed: false }]
    assert.deepEqual(serverData().lessons, lessons)

    await click(p, 'ثبت پرداخت')
    await p.locator('dialog').getByLabel(/بابت/).selectOption(lesson.id)
    await p
      .locator('dialog')
      .getByLabel(/مبلغ پرداختی/)
      .fill('200000')
    await p.locator('dialog [name=note]').fill('قسط اول')
    await saveDialog(p, 'ثبت پرداخت')
    const payment = serverData().payments[0]
    assert.equal(payment.amount, 200000)
    assert.equal(payment.lessonId, lesson.id)
    assert.equal(payment.studentId, student.id)

    const other = await ctx.newPage()
    await other.goto(base + '/?view=students')
    await other.getByText('آراد ویرایش', { exact: true }).click()
    for (const page of [p, other]) {
      await click(page, 'پرداخت‌ها')
      await page.getByText('قسط اول', { exact: true }).click()
    }
    await p
      .locator('dialog')
      .getByLabel(/مبلغ پرداختی/)
      .fill('300000')
    await other
      .locator('dialog')
      .getByLabel(/مبلغ پرداختی/)
      .fill('400000')
    await saveDialog(p, 'ذخیره تغییرات')
    const saved = serverData()
    assert.deepEqual(saved.payments, [{ ...payment, amount: 300000 }])
    assert.deepEqual(saved.lessons, lessons)
    await click(other.locator('dialog'), 'ذخیره تغییرات')
    await other.locator('dialog [role=alert]').first().waitFor()
    assert.deepEqual(serverData(), saved)
  },
)

for (const lessonFirst of [true, false]) {
  test(
    `an independent stale ${lessonFirst ? 'payment' : 'lesson'} saves once and undo preserves the other student`,
    { timeout: 60000 },
    async (t) => {
      const { base, ctx, p, serverData } = await preview(t, lessonFirst ? '4289' : '4290')
      await saveStudent(await studentDraft(p, 'آراد نمونه'))
      await saveStudent(await studentDraft(p, 'مینا نمونه'))
      const { students } = serverData()
      const other = await ctx.newPage()
      await other.goto(base + '/?view=students')
      await p.getByText(students[0].name, { exact: true }).click()
      await heldLessonDraft(p, 'حلقه‌ها')
      await other.getByText(students[1].name, { exact: true }).click()
      await click(other, 'ثبت پرداخت')
      await other.locator('dialog [name=note]').fill('پیش‌پرداخت')

      const lesson = () => saveDialog(p, 'ذخیره جلسه')
      const payment = () => saveDialog(other, 'ثبت پرداخت')
      const [first, second] = lessonFirst ? [lesson, payment] : [payment, lesson]
      await first()
      const before = serverData()
      await second()
      const both = serverData()
      assert.deepEqual(both.students, students)
      assert.equal(both.lessons.length, 1)
      assert.equal(both.lessons[0].studentId, students[0].id)
      assert.equal(both.payments.length, 1)
      assert.equal(both.payments[0].studentId, students[1].id)
      assert.equal(both.payments[0].amount, 500000)
      const last = lessonFirst ? other : p
      await click(last.locator('.toast'), 'بازگردانی')
      await last.getByText('تغییر برگردانده شد').waitFor()
      assert.deepEqual(serverData(), before)
    },
  )
}

test(
  'resubmission keeps the same IDs and a lost response after a successful charge is verified once',
  { timeout: 60000 },
  async (t) => {
    const { p, serverData } = await preview(t, '4291')
    await saveStudent(await studentDraft(p, 'آراد نمونه'))
    await p.getByText('آراد نمونه', { exact: true }).click()
    const posts = []
    await p.route('**/api/academy', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      posts.push(route.request().postDataJSON().data)
      // First submission fails before any write. The next one reaches the
      // server but the client receives a gateway error instead of its receipt.
      if (posts.length % 2) return route.fulfill({ status: 400, json: { error: 'invalid_data' } })
      const result = await route.fetch()
      assert.equal(result.status(), 200)
      await route.fulfill({ status: 504 })
    })
    const submit = async (label) => {
      await click(p.locator('dialog'), label)
      await p.locator('dialog [role=alert]').first().waitFor()
      await saveDialog(p, label)
      assert.deepEqual(posts.at(-1), posts.at(-2))
      assert.deepEqual(serverData(), posts.at(-1))
    }
    await heldLessonDraft(p, 'تمرین')
    await p
      .locator('dialog')
      .getByRole('checkbox', { name: /ثبت پرداخت/ })
      .check()
    await submit('ذخیره جلسه')
    assert.equal(serverData().lessons.length, 1)
    assert.equal(serverData().payments.length, 1)
    assert.equal(serverData().payments[0].lessonId, serverData().lessons[0].id)
    await click(p, 'ثبت پرداخت')
    await p.locator('dialog [name=note]').fill('اعتبار جدید')
    await submit('ثبت پرداخت')
    const paid = serverData().payments
    assert.equal(posts.length, 4)
    assert.equal(paid.length, 2)
    assert.notEqual(paid[0].id, paid[1].id)
  },
)

test(
  'a profile edit made in a stale form preserves a newly recorded payment',
  { timeout: 60000 },
  async (t) => {
    const { base, ctx, p, serverData } = await preview(t, '4292')
    await saveStudent(await studentDraft(p, 'آراد نمونه'))
    const other = await ctx.newPage()
    await other.goto(base + '/?view=students')
    const form = await studentDraft(other, 'آراد ویرایش', 'آراد نمونه')
    await p.getByText('آراد نمونه', { exact: true }).click()
    await click(p, 'ثبت پرداخت')
    await saveDialog(p, 'ثبت پرداخت')
    const before = serverData()
    await saveStudent(form)
    assert.deepEqual(serverData(), {
      ...before,
      students: [{ ...before.students[0], name: 'آراد ویرایش' }],
    })
    await click(other.locator('.toast'), 'بازگردانی')
    await other.getByText('تغییر برگردانده شد').waitFor()
    assert.deepEqual(serverData(), before)
  },
)

test(
  'failed calendar cancellation keeps the dialog open and a retry updates the original lesson',
  { timeout: 60000 },
  async (t) => {
    const { p, serverData } = await preview(t, '4293')
    await saveStudent(await studentDraft(p, 'آراد نمونه'))
    await p.getByText('آراد نمونه', { exact: true }).click()
    await click(p, 'جلسه جدید')
    await saveDialog(p, 'ذخیره جلسه')
    const original = serverData()
    await click(p, 'تقویم کلاس‌ها')
    await click(p, 'روز')
    await click(p, 'گزینه‌های تقویم')
    await click(p, 'لغو گروهی برای تعطیلات')
    const dialog = p.locator('dialog')
    const cancel = dialog.getByRole('button', { name: /تأیید لغو/ })
    await p.route('**/api/academy', (route) => route.fulfill({ status: 400 }), { times: 1 })
    await cancel.click()
    await dialog.locator('[role=alert]').first().waitFor()
    assert.deepEqual(serverData(), original)
    await cancel.click()
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(serverData().lessons, [{ ...original.lessons[0], status: 'cancelled' }])
  },
)

test(
  'student portal isolates a mobile session, leaves no API cache and honors access revocation',
  { timeout: 90000 },
  async (t) => {
    const { base, browser, p } = await preview(t, '4294')
    const student = 'آراد نمونه'
    const other = 'مینا نمونه'
    await saveStudent(await studentDraft(p, student))
    await saveStudent(await studentDraft(p, other))
    await p.getByText(student, { exact: true }).click()
    await heldLessonDraft(p, 'توابع')
    await p.locator('dialog textarea').fill('تمرین توابع')
    await saveDialog(p, 'ذخیره جلسه')
    await click(p, 'پنل دانش‌آموز')
    await click(p, 'فعال‌سازی پنل')
    const code = await p.locator('dialog .student-access code').innerText()
    assert.ok(code.length > 0)
    await click(p, 'بستن')

    const device = await browser.newContext({ viewport: { width: 390, height: 844 } })
    device.setDefaultTimeout(15000)
    const page = await device.newPage()
    let adminReads = 0
    device.on('request', (request) => {
      if (request.method() === 'GET' && new URL(request.url()).pathname === '/api/academy') adminReads++
    })
    const input = page.locator('input[name=studentCode]')
    const shell = page.locator('.sp-shell')
    const enter = async () => {
      await input.waitFor()
      // Avoid logging the private code in a Playwright fill failure.
      await input.fill(code).catch(() => assert.fail('Unable to enter the student code'))
      const response = page.waitForResponse(
        (r) =>
          r.url() === base + '/api/academy' &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON().action === 'studentLogin',
      )
      await click(page, 'ورود')
      const result = await response
      assert.equal(result.status(), 200)
      const payload = await result.json()
      assert.equal(payload.data.students.length, 1)
      assert.equal(payload.data.students[0].name, student)
      assert.equal(JSON.stringify(payload).includes(other), false)
      await shell.filter({ hasText: student }).waitFor()
      assert.equal(page.url().includes(code), false)
      await verifyLayout(page)
    }
    await page.goto(base + '/?view=student')
    await input.waitFor()
    assert.equal(await page.locator('link[rel=manifest]').getAttribute('href'), '/student.webmanifest')
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    await verifyLayout(page)
    await enter()
    for (const tab of ['کلاس‌ها', 'تکالیف', 'پیشرفت', 'مالی']) {
      await click(page, tab)
      if (tab === 'تکالیف') {
        await page.getByText('تمرین توابع', { exact: true }).click()
        await page.locator('dialog').getByText('تمرین توابع', { exact: true }).waitFor()
        await click(page, 'بستن')
      }
      if (tab === 'مالی') await page.getByText('مانده بدهی', { exact: true }).waitFor()
      assert.equal((await shell.innerText()).includes(other), false)
      await verifyLayout(page)
    }
    await click(page, 'خروج')
    await input.waitFor()
    await enter()
    await device.setOffline(true)
    await shell.waitFor({ state: 'hidden' })
    assert.equal((await page.locator('body').innerText()).includes(student), false)
    await device.setOffline(false)
    await shell.filter({ hasText: student }).waitFor()
    const persisted = await page.evaluate(async () => ({
      local: JSON.stringify(localStorage),
      session: JSON.stringify(sessionStorage),
      databases: (await indexedDB.databases()).map((db) => db.name),
    }))
    assert.equal(persisted.databases.includes('p10-academy-offline'), false)
    for (const storage of [persisted.local, persisted.session]) {
      assert.equal(storage.includes(student) || storage.includes(code), false)
    }
    await click(p, 'پنل دانش‌آموز')
    await click(p, 'لغو دسترسی')
    await click(p, 'تأیید لغو دسترسی')
    await p.locator('dialog').getByText('غیرفعال', { exact: true }).waitFor()
    await page.reload()
    await input.waitFor()
    assert.equal((await page.locator('body').innerText()).includes(student), false)
    assert.equal(adminReads, 0)
    const cachedApi = await page.evaluate(async () => {
      for (const key of await caches.keys()) {
        const entries = await (await caches.open(key)).keys()
        if (entries.some((request) => new URL(request.url).pathname.startsWith('/api/'))) return true
      }
      return false
    })
    assert.equal(cachedApi, false)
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

test(
  'reconnecting an encrypted offline draft merges independent records and compares conflicting changes',
  { timeout: 100000 },
  async (t) => {
    const seed = weeklySeed()
    const first = { ...weeklyStudent, name: 'نمونه یک', slots: [] }
    const second = { ...first, name: 'نمونه دو', id: 'b' }
    seed.data.students = [first, second]
    const { p, ctx, browser, base, serverData } = await preview(t, '4321', seed)
    const remote = await browser.newContext()
    remote.setDefaultTimeout(15000)
    const other = await remote.newPage()
    await other.goto(base + '/?view=students')
    await login(other)
    await click(p, 'تنظیمات')
    await p.getByRole('button', { name: /دسترسی آفلاین/ }).click()
    await p.locator('[name=localPassword]').fill(key)
    await p.locator('[name=repeat]').fill(key)
    await click(p, 'فعال‌سازی دسترسی آفلاین')
    await p.getByText('نسخهٔ رمزدار روی این دستگاه فعال است.').waitFor()
    await click(p, 'بستن')
    await ctx.setOffline(true)
    await p.locator('.pwa-note').waitFor()
    await p.getByText(first.name, { exact: true }).click()
    await heldLessonDraft(p, 'آزمون همگام‌سازی')
    await saveDialog(p, 'ذخیره جلسه')
    await click(p, 'پرداخت این جلسه')
    await saveDialog(p, 'ثبت پرداخت')
    await p.getByText(/فقط روی این دستگاه/).waitFor()
    await p.reload()
    await p.locator('[name=unlock]').fill(key)
    await click(p, 'باز کردن قفل')
    await p.getByText(/فقط روی این دستگاه/).waitFor()
    await saveStudent(await studentDraft(other, 'ویرایش از دستگاه دوم', second.name))
    assert.equal(serverData().payments.length, 0)
    await ctx.setOffline(false)
    await p.locator('.pwa-note').waitFor({ state: 'hidden', timeout: 22000 })
    await p.getByText('ویرایش از دستگاه دوم', { exact: true }).waitFor()
    const saved = serverData()
    assert.equal(saved.lessons.length, 1)
    assert.equal(saved.lessons[0].topic, 'آزمون همگام‌سازی')
    assert.equal(saved.payments.length, 1)
    assert.equal(saved.payments[0].lessonId, saved.lessons[0].id)
    assert.equal(saved.students.find((s) => s.id === second.id).name, 'ویرایش از دستگاه دوم')

    await other.reload()
    await ctx.setOffline(true)
    await p.locator('.pwa-note').waitFor()
    await saveStudent(await studentDraft(p, 'ویرایش این دستگاه', first.name))
    await saveStudent(await studentDraft(other, 'ویرایش سرور', first.name))
    await p.setViewportSize({ width: 320, height: 640 })
    await ctx.setOffline(false)
    await click(p, 'بررسی')
    const comparison = p.locator('dialog .offline-compare')
    await comparison.locator('summary').click()
    assert.match(await comparison.innerText(), /ویرایش این دستگاه/)
    assert.match(await comparison.innerText(), /ویرایش سرور/)
    await verifyLayout(p)
    assert.deepEqual(serverData().payments, saved.payments)
    assert.equal(serverData().students.find((s) => s.id === first.id).name, 'ویرایش سرور')
    await remote.close()
  },
)

test(
  'public theme, mobile navigation, lesson preview and consultation work across screen sizes',
  { timeout: 60000 },
  async (t) => {
    const { p, base, browser } = await preview(t, '4333')
    const visitor = await browser.newContext({ colorScheme: 'light', reducedMotion: 'reduce' })
    visitor.setDefaultTimeout(12000)
    const page = await visitor.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(base + '/')
    await page.evaluate(() => document.fonts.ready)
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 844 })
      await verifyLayout(page)
    }

    const theme = page.locator('#theme')
    for (const mode of ['dark', 'light']) {
      await theme.click()
      await page.reload()
      assert.equal(await page.locator('html').getAttribute('data-theme'), mode)
      assert.equal(await theme.getAttribute('aria-pressed'), String(mode === 'dark'))
    }

    const menu = page.locator('.menu')
    const browse = page.locator('#browse')
    await menu.press('Enter')
    assert.ok(await browse.evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('nav a[href="#paths"]').evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Escape')
    assert.equal(await menu.getAttribute('aria-expanded'), 'false')
    await menu.click()
    await browse.click()
    await page.keyboard.press('Escape')
    assert.equal(await browse.getAttribute('aria-expanded'), 'false')
    assert.equal(await menu.getAttribute('aria-expanded'), 'true')
    await browse.click()
    await page.locator('[data-filter="پایتون"]').click()
    await page.waitForURL(base + '/#courses')
    assert.equal(await menu.getAttribute('aria-expanded'), 'false')
    const catalog = page.locator('#courses')
    const cards = catalog.locator('article:visible')
    assert.deepEqual(await cards.evaluateAll((els) => els.map((el) => el.dataset.category)), ['پایتون'])
    await click(catalog, 'همهٔ دوره‌ها')
    assert.equal(await cards.count(), 6)

    const form = page.locator('#signup')
    const subject = form.locator('[name=course]')
    await page.locator('.hero [data-private]').click()
    assert.equal(await subject.inputValue(), 'کلاس خصوصی برنامه‌نویسی')
    await page.keyboard.press('Escape')
    await form.waitFor({ state: 'hidden' })

    const lessons = page.locator('#private')
    const previews = new Set()
    for (const name of ['تکلیف', 'پیشرفت', 'جلسه']) {
      const tab = lessons.getByRole('tab', { name, exact: true })
      await tab.click()
      assert.equal(await tab.getAttribute('aria-selected'), 'true')
      previews.add(await lessons.getByRole('tabpanel').innerText())
      await verifyLayout(page)
    }
    assert.equal(previews.size, 3)

    await lessons.locator('[data-consult]').click()
    const consultation = 'مشاورهٔ کلاس خصوصی'
    assert.equal(await subject.inputValue(), consultation)
    const name = 'نمونه مشاوره'
    await form.locator('[name=name]').fill(name)
    await form.locator('[name=phone]').fill('۰۹۱۲۰۰۰۰۰۰۲')
    await form.locator('button[type=submit]').click()
    await form.locator('.success').waitFor()
    await click(p, 'تنظیمات')
    await click(p, 'درخواست‌های عضویت')
    const row = p.locator('.enrollment-requests').getByRole('article').filter({ hasText: name })
    await row.getByText(consultation, { exact: true }).waitFor()
    assert.equal(await row.getByRole('link').getAttribute('href'), 'tel:09120000002')
    assert.deepEqual(errors, [])
    await visitor.close()
  },
)

test(
  'public catalog filters and sends a course request only the teacher can review and remove',
  { timeout: 60000 },
  async (t) => {
    const { p, base, browser } = await preview(t, '4330')
    const visitor = await browser.newContext({ viewport: { width: 375, height: 812 } })
    visitor.setDefaultTimeout(12000)
    const page = await visitor.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const home = await page.goto(base + '/')
    assert.equal(home.status(), 200)
    assert.doesNotMatch(home.headers()['x-robots-tag'] ?? '', /noindex/i)
    assert.equal(
      await page.locator('link[rel=canonical]').getAttribute('href'),
      'https://p10academy.ir/',
    )
    assert.match(await page.locator('h1').innerText(), /برنامه‌نویسی/)
    await verifyLayout(page)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await visitor.setOffline(true)
    await page.reload()
    await page.locator('#courses').waitFor()
    assert.equal(await page.locator('[data-category]').count(), 6)
    await visitor.setOffline(false)
    await page.waitForFunction(() => navigator.onLine)

    const cards = page.locator('#courses article:visible')
    const count = await cards.count()
    assert.ok(count >= 6)
    await click(page.locator('#courses'), 'فرانت‌اند')
    await page.locator('article[data-category="پایتون"]').waitFor({ state: 'hidden' })
    assert.deepEqual(
      await cards.evaluateAll((items) => [...new Set(items.map((item) => item.dataset.category))]),
      ['فرانت‌اند'],
    )
    const search = page.locator('#search')
    await search.fill('python')
    await page.locator('#reset').waitFor()
    assert.equal(await cards.count(), 0)
    await page.locator('#reset').click()
    assert.equal(await cards.count(), count)
    await search.fill('React')
    await page.locator('article[data-category="پایتون"]').waitFor({ state: 'hidden' })
    const choice = cards.locator('button[data-course]')
    await choice.waitFor()
    const course = await choice.getAttribute('data-course')
    assert.match(course, /React/i)
    await choice.click()
    const form = page.locator('#signup')
    await form.locator('.notice').waitFor()
    assert.equal(await form.locator('[name=course]').inputValue(), course)
    const name = 'نگار نمونه'
    await form.locator('[name=name]').fill(name)
    await form.locator('[name=phone]').fill('۰۹۱۲۰۰۰۰۰۰۱')
    await click(form, 'ثبت درخواست')
    await form.getByText('درخواستت ثبت شد').waitFor()
    await click(form, 'بازگشت به سایت')
    assert.equal((await visitor.request.get(base + '/api/requests')).status(), 401)

    await click(p, 'تنظیمات')
    await click(p, 'درخواست‌های عضویت')
    const list = p.locator('.enrollment-requests')
    const row = list.getByRole('article').filter({ hasText: name })
    await row.getByText(course, { exact: true }).waitFor()
    assert.equal(await row.getByRole('link').getAttribute('href'), 'tel:09120000001')
    await click(row, 'حذف درخواست ' + name)
    await click(row, 'تأیید حذف')
    await list.getByText('هنوز درخواستی برای بررسی ندارید.').waitFor()
    const refreshed = p.waitForResponse(
      (r) => r.url() === base + '/api/requests' && r.request().method() === 'GET',
    )
    await click(list, 'تازه‌سازی')
    assert.deepEqual(await (await refreshed).json(), { requests: [] })
    await list.getByText('هنوز درخواستی برای بررسی ندارید.').waitFor()

    for (const [view, field] of [
      ['teacher', '#password'],
      ['student', 'input[name=studentCode]'],
    ]) {
      await page.locator('[data-login]').click()
      await page.locator('#login a[href="/?view=' + view + '"]').click()
      await page.locator(field).waitFor()
      assert.equal(page.url(), base + '/?view=' + view)
      assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/i)
      await page.goto(base + '/')
      await page.locator('#courses').waitFor()
    }
    assert.deepEqual(errors, [])
    await visitor.close()
  },
)

test(
  'connection checker tests only public homes and retries without sending credentials',
  { timeout: 60000 },
  async (t) => {
    const { browser, base } = await preview(t, '4332')
    const visitor = await browser.newContext({
      viewport: { width: 320, height: 640 },
      serviceWorkers: 'block',
    })
    visitor.setDefaultTimeout(10000)
    const main = 'https://p10academy.ir/'
    const backup = 'https://p10-academy.vercel.app/'
    const home = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
    const wrong =
      '<html><link rel="canonical" href="https://p10academy.ir/"><body>Network login required</body></html>'
    const replies = new Map()
    const probes = []
    const unexpected = []
    await visitor.addCookies(
      [main, backup].map((url) => ({
        url,
        name: 'test',
        value: 'unused',
        sameSite: 'None',
        secure: true,
      })),
    )
    await visitor.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === base && !url.pathname.startsWith('/api/')) return route.continue()
      const target = url.origin + '/'
      const headers = await request.allHeaders()
      if (
        !replies.has(target) ||
        url.pathname !== '/' ||
        !/^\?p10-check=\d+$/.test(url.search) ||
        request.method() !== 'GET' ||
        headers.cookie ||
        headers.authorization ||
        headers.referer
      ) {
        unexpected.push(request.url())
        return route.abort()
      }
      probes.push(target)
      const body = replies.get(target)
      if (!body) return route.abort('connectionfailed')
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body,
      })
    })
    const page = await visitor.newPage()
    const unsafe = 'https://untrusted.invalid/'
    const query = new URLSearchParams({ url: unsafe, target: unsafe, next: unsafe, view: 'teacher' })
    const checker = base + '/connect.html?' + query
    const go = page.locator('#go')
    for (const [primary, alternate, destination] of [
      [home, home, main],
      [null, home, backup],
      [wrong, null, null],
      [home, wrong, main],
    ]) {
      replies.set(main, primary)
      replies.set(backup, alternate)
      if (page.url() === 'about:blank') await page.goto(checker)
      else await page.locator('#retry').click()
      for (const [id, body] of [
        ['main', primary],
        ['backup', alternate],
      ]) {
        const state = body === home ? 'ok' : 'failed'
        await page.locator('#' + id + '-result[data-state=' + state + ']').waitFor()
      }
      if (destination) {
        await go.waitFor()
        assert.equal(await go.getAttribute('href'), destination)
      } else {
        await go.waitFor({ state: 'hidden' })
        assert.equal(await go.getAttribute('href'), null)
      }
      assert.equal(page.url(), checker)
      assert.equal(await page.locator('input, form, a[href*="untrusted.invalid"]').count(), 0)
      assert.deepEqual(unexpected, [])
      assert.deepEqual(probes.splice(0).sort(), [main, backup].sort())
      await verifyLayout(page)
    }
    await visitor.close()
  },
)

test(
  'anonymous learners explore six paths, get a local recommendation and run bounded practice commands',
  { timeout: 60000 },
  async (t) => {
    const { browser, base } = await preview(t, '4334')
    const visitor = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    })
    visitor.setDefaultTimeout(12000)
    const page = await visitor.newPage()
    const errors = []
    const requests = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    visitor.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/requests') requests.push(request.method())
    })
    await page.goto(base + '/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await visitor.setOffline(true)
    await page.reload()
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    const tracks = page.locator('[data-track]')
    assert.equal(await tracks.count(), 6)
    const roadmap = page.locator('#roadmap')
    const result = roadmap.locator('#result')
    for (const track of await tracks.all()) {
      const title = await track.innerText()
      await track.click()
      await result.waitFor()
      assert.equal(await result.locator('#result-title').innerText(), title)
      assert.equal(await result.locator('li').count(), 4)
      await verifyLayout(page)
      await roadmap.locator('.close').click()
      await roadmap.waitFor({ state: 'hidden' })
    }

    await page.locator('#guide').click()
    const quiz = roadmap.locator('#choices')
    await quiz.locator('input').nth(3).check()
    await quiz.locator('button[type=submit]').click()
    await quiz.locator('.back').click()
    assert.ok(await quiz.locator('input').nth(3).isChecked())
    for (const choice of [3, 1, 0, 0]) {
      await quiz.locator('input').nth(choice).check()
      await quiz.locator('button[type=submit]').click()
    }
    await result.waitFor()
    assert.equal(await result.locator('#result-title').innerText(), 'طراحی سایت')
    await result.locator('#apply-path').click()
    const signup = page.locator('#signup')
    await signup.waitFor()
    assert.equal(
      await signup.locator('[name=course]').inputValue(),
      'کلاس خصوصی برنامه‌نویسی · طراحی سایت',
    )
    await signup.locator('.close').click()
    await signup.waitFor({ state: 'hidden' })

    const lab = page.locator('#playground')
    const code = lab.locator('#code')
    const original = await code.inputValue()
    const run = lab.locator('#run')
    const speech = lab.locator('#speech')
    await code.fill('say("پیشرفت")\nmove(-30)\ncolor("red")\njump()')
    await run.click()
    await speech.filter({ hasText: /^پیشرفت$/ }).waitFor()
    await lab.locator('#feedback').filter({ hasText: 'قرمز' }).waitFor()
    assert.match(await lab.locator('#feedback').innerText(), /۳۰ پیکسل به چپ، ۱ پرش/)
    assert.equal(await lab.locator('#problem').isVisible(), false)
    await code.fill('say("پیام جدید")\nmove(90)')
    await run.click()
    await lab.locator('#problem').waitFor()
    assert.match(await lab.locator('#problem').innerText(), /خط ۲/)
    assert.equal(await speech.innerText(), 'پیشرفت')
    await lab.locator('#restore').click()
    assert.equal(await code.inputValue(), original)
    await lab.locator('.commands summary').click()
    await lab.locator('.commands button').last().click()
    assert.equal(await code.inputValue(), original + '\njump()')
    await code.press('Control+Enter')
    await lab.locator('#feedback').filter({ hasText: 'آبی' }).waitFor()
    assert.ok(await page.locator('.sprite img').evaluate((img) => img.naturalWidth > 0))
    assert.equal(await lab.locator('#problem').isVisible(), false)
    await verifyLayout(page)
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    await visitor.close()
  },
)

test('teacher publishes a draft to the magazine, search and sitemap', { timeout: 60000 }, async (t) => {
  const { p, browser, base } = await preview(t, '4348')
  await click(p, 'تنظیمات')
  await click(p, 'مدیریت وب‌سایت')
  const manager = p.locator('.site-manager')
  await click(manager, 'مقاله‌ها')
  await click(manager, 'افزودن')
  const title = 'تمرین انتخاب رنگ'
  await manager.getByLabel('عنوان مقاله').fill(title)
  await manager.getByLabel('نشانی کوتاه').fill('color')
  await manager.getByLabel('دستهٔ مقاله').fill('پایتون')
  await manager.getByLabel('خلاصهٔ مقاله').fill('آموزش سادهٔ رنگ‌ها')
  await manager.getByLabel('متن مقاله').fill('## مثال\n```html\n<h2>عنوان</h2>\n```')
  await click(manager, 'ذخیره تغییرات')
  await manager.locator('.site-saved').waitFor()
  const link = base + '/magazine/color'
  assert.equal((await fetch(link)).status, 404)
  const xml = () => fetch(base + '/sitemap.xml').then((r) => r.text())
  assert.ok(!(await xml()).includes('magazine/color'))
  await manager.locator('.site-entry').filter({ hasText: title }).click()
  await manager.getByLabel('انتشار در سایت').check()
  await click(manager, 'ذخیره تغییرات')
  await manager.locator('.site-saved').waitFor()
  assert.ok((await xml()).includes('magazine/color'))
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
  page.setDefaultTimeout(10000)
  await page.goto(base)
  await page.locator('#latest a[href="/magazine/color"]').waitFor()
  await page.keyboard.press('Control+k')
  await page.locator('#finder input').fill(title)
  await page.keyboard.press('Enter')
  await page.waitForURL(link)
  assert.equal(await page.locator('pre code').innerText(), '<h2>عنوان</h2>')
  assert.equal(await page.locator('.prose h2').count(), 1)
  await page.locator('aside a[href="#part-1"]').click()
  await verifyLayout(page)
  await page.goto(base + '/magazine')
  await page.locator('.reader-search input').fill('ناشناخته')
  assert.equal(await page.locator('[data-post]:visible').count(), 0)
  await page.locator('.reader-search input').fill('رنگ')
  assert.equal(await page.locator('[data-post]:visible').count(), 1)
  await page.goto(base + '/courses/python')
  await page.locator('.topic-ctas .yellow').click()
  await page.locator('#signup[open]').waitFor()
  assert.equal(await page.locator('#signup select').inputValue(), 'برنامه‌نویسی پایتون')
  await page.close()
})

test(
  'practice assets load on demand and both Python and web challenges run in isolation',
  { timeout: 80000 },
  async (t) => {
    const { ctx, base } = await preview(t, '4349')
    const page = await ctx.newPage()
    const assets = []
    page.on('request', (req) => {
      if (req.url().includes('/lab/runtime/')) assets.push(req.url())
    })
    await page.goto(base)
    await page.locator('#open-lab').click()
    await page.locator('#lab-source').fill('print(2 + 8)')
    assert.equal(assets.length, 0)
    await page.locator('#lab-run').click()
    await page.locator('#lab-feedback[data-state="success"]').waitFor({ timeout: 30000 })
    assert.equal((await page.locator('#lab-output').innerText()).trim(), '10')
    assert.ok(assets.some((url) => url.endsWith('.wasm')))
    await page.locator('#lab-web').click()
    await page.locator('#lab-source').fill('<h1>پی‌تن</h1>')
    await page.locator('#lab-run').click()
    await page.locator('#lab-feedback[data-state="success"]').waitFor()
    assert.equal(await page.frameLocator('.lab-frame iframe').locator('h1').innerText(), 'پی‌تن')
    assert.equal(await page.locator('.lab-frame iframe').getAttribute('sandbox'), 'allow-scripts')
    await page.setViewportSize({ width: 320, height: 680 })
    await verifyLayout(page)
  },
)
