import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Long unbroken subjects, multi-line Persian labels and large payments expose
// flex and table sizing issues that empty states and document width alone miss.
export function responsiveFixture() {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' }).format(new Date())
  const tomorrow = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10)
  const title = 'JavaScriptTypeScriptReactNativeObjectOrientedProgrammingAdvanced'
  const name = 'سیده نازنین زهرا موسوی‌نژاد'
  const level = 'آموزش توسعهٔ وب و برنامه‌نویسی پیشرفته با جاوا اسکریپت'
  const fee = 123456789012
  const student = {
    id: 'pupil',
    name,
    grade: 'یازدهم رشته کامپیوتر',
    phone: '09120000000',
    age: 15,
    subject: title,
    fee,
    slots: [],
    start: date,
    guardian: name,
    guardianPhone: '09121111111',
    archived: false,
    online: true,
    meeting: 'https://example.org/classroom',
    learning: {
      level,
      notes: '',
      strengths: '',
      focus: level,
      projects: title,
      topics: [{ id: 'one', title, state: 'current' }],
    },
  }
  const common = {
    studentId: student.id,
    time: '12:30',
    minutes: 90,
    fee,
    online: true,
    meeting: student.meeting,
  }
  const data = {
    students: [student],
    lessons: [
      { ...common, id: 'prior', date, status: 'held', topic: level, homework: title },
      { ...common, id: 'next', date: tomorrow, status: 'planned', topic: '', homework: '' },
    ],
    payments: [
      { id: 'pay', studentId: student.id, date, lessonId: 'prior', amount: 41152263004, note: title },
    ],
  }
  return { data, revision: randomUUID() }
}

const sizes = [
  [320, 568],
  [390, 844],
  [667, 375],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1920, 1080],
]
const compact = [sizes[0], sizes[2], sizes[4]]
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()

async function checkBrand(container, reverse = false) {
  const logo = container.locator('.brand img:visible')
  await logo.evaluate((image) => image.decode())
  assert.equal(await logo.getAttribute('src'), reverse ? '/p10-logo-reverse.svg' : '/p10-logo.svg')
  const box = await logo.boundingBox()
  assert.ok(box.width >= 96 && Math.abs(box.width / box.height - 2.89) < 0.02)
}

async function check(p, screen, viewports = sizes) {
  for (const [width, height] of viewports) {
    await p.setViewportSize({ width, height })
    const errors = await p.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const problems = []
      const root = document.querySelector('dialog[open]') ?? document.body
      const w = document.documentElement.clientWidth
      if (document.documentElement.scrollWidth > w + 1) problems.push('page overflow')
      if (root.scrollWidth > root.clientWidth + 1) problems.push('dialog overflow')
      if (document.querySelector('vite-error-overlay') || !root.innerText.trim())
        problems.push('page failed to render')
      const inspect =
        'button, .tabs, .row, .sp-row, .pair, .actions, .profile, .cal-tools, .p10-statement, .rep-table, .cm-toolbar, .sp-heading, .learn-head, .topic-edit'
      for (const node of root.querySelectorAll(inspect)) {
        const rect = node.getBoundingClientRect()
        if (!rect.width || !rect.height) continue
        if (rect.left < -1 || rect.right > w + 1 || node.scrollWidth > node.clientWidth + 2)
          problems.push(node.tagName + '.' + node.className)
      }
      for (const bar of root.querySelectorAll('aside nav,.sp-nav')) {
        for (const button of bar.querySelectorAll('button')) {
          const rect = button.getBoundingClientRect()
          if (rect.width < 43 || rect.height < 43 || rect.bottom > innerHeight + 1 || rect.top < -1)
            problems.push('navigation ' + button.textContent)
        }
      }
      return problems
    })
    assert.deepEqual(errors, [], screen + ' ' + width + '×' + height + ' ' + errors.join(', '))
  }
}

export async function verifyResponsive({ p, base, browser }) {
  const nav = (name) => click(p.locator('aside nav'), name)
  const dialog = p.locator('dialog[open]')
  const close = () => click(dialog, 'بستن')
  await nav('داشبورد')
  await check(p, 'dashboard')
  await checkBrand(p.locator('aside'))
  await nav('دانش‌آموزان')
  await check(p, 'students', compact)
  await p.locator('.workspace .row').first().click()
  await check(p, 'profile')
  for (const name of ['ویرایش', 'جلسه جدید', 'ثبت پرداخت', 'صورت‌حساب']) {
    await click(p, name)
    await dialog.waitFor()
    await check(p, name, compact)
    if (name === 'صورت‌حساب') {
      await p.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
      await checkBrand(dialog, true)
      await p.emulateMedia({ media: 'print' })
      await checkBrand(p.locator('.p10-statement-print'))
      await p.emulateMedia({ media: 'screen' })
      await p.evaluate(() => (document.documentElement.dataset.theme = 'light'))
    }
    await dialog.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    const reachable = await dialog
      .locator('header .icon')
      .first()
      .evaluate((button) => {
        const r = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      })
    assert.ok(reachable, name + ' close button should remain reachable after scrolling')
    await close()
  }
  await click(p, 'پرداخت‌ها')
  await check(p, 'profile receipts')
  await p.locator('.receipt-edit').first().click()
  await check(p, 'edit receipt', compact)
  await click(dialog, 'حذف پرداخت')
  await check(p, 'delete receipt', compact)
  await click(dialog, 'انصراف')
  await click(p, 'آموزش')
  await check(p, 'learning')
  await click(p, 'ویرایش مسیر')
  await check(p, 'learning editor', compact)
  await close()
  await click(p, 'پنل دانش‌آموز')
  await click(p, 'فعال‌سازی پنل')
  const code = await dialog.locator('.student-access code').innerText()
  await check(p, 'student access', compact)
  await close()
  await nav('تقویم کلاس‌ها')
  for (const mode of ['روز', 'هفته', 'ماه']) {
    await click(p, mode)
    await check(p, mode, compact)
  }
  await nav('امور مالی')
  await check(p, 'debt', compact)
  await click(p, 'پرداخت‌ها')
  await check(p, 'finance receipts', compact)
  await click(p, 'گزارش‌ها')
  await check(p, 'reports')
  await nav('دوره‌ها')
  await click(p, 'دوره جدید')
  await click(p, 'افزودن درس')
  await check(p, 'course editor', compact)
  await p.setViewportSize({ width: 568, height: 320 })
  await close()
  const discard = dialog.getByRole('button', { name: 'خروج بدون ذخیره' })
  await discard.waitFor()
  await p.waitForFunction(() => {
    const box = document.querySelector('.cm-footer .destructive')?.getBoundingClientRect()
    return box && box.top >= 0 && box.bottom <= innerHeight
  })
  await discard.click()
  await click(p, 'تنظیمات')
  await check(p, 'settings', compact)
  await close()
  await nav('بایگانی')
  await check(p, 'archive', compact)
  const device = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    const page = await device.newPage()
    page.setDefaultTimeout(12000)
    await page.goto(base + '/?view=student')
    const input = page.locator('input[name=studentCode]')
    await input.waitFor()
    await checkBrand(page.locator('.login'))
    await check(page, 'student login', compact)
    await input.fill(code)
    await click(page, 'ورود')
    await page.locator('.sp-shell').waitFor()
    await checkBrand(page.locator('.sp-logo'))
    await click(page, 'حالت تاریک')
    await checkBrand(page.locator('.sp-logo'), true)
    for (const tab of ['خانه', 'کلاس‌ها', 'تکالیف', 'پیشرفت', 'مالی', 'دوره‌ها']) {
      await page.locator('.sp-nav').getByRole('button', { name: tab, exact: true }).tap()
      if (tab === 'دوره‌ها') await page.getByText('هنوز دوره‌ای نداری').waitFor()
      if (tab === 'مالی') await page.locator('.sp-receipt summary').first().tap()
      await check(page, 'portal ' + tab)
    }
  } finally {
    await device.close()
  }
}
