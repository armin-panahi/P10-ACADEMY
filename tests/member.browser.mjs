import assert from 'node:assert/strict'

export function registerMembers(test, preview) {
  const click = (scope, name) => scope.getByRole('button', { name, exact: true }).click()
  test(
    'public member signs in with a teacher-issued code, saves and resumes on a phone',
    { timeout: 60000 },
    async (t) => {
      const { browser, base, p } = await preview(t, '4347')
      const ctx = await browser.newContext({ viewport: { width: 320, height: 700 } })
      ctx.setDefaultTimeout(12000)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const member = page.locator('dialog.public-member')
      await page.goto(base + '/paths/python')
      await page.locator('[data-save="path:python"]').click()
      await member.locator('[name="phone"]').fill('۰۹۱۲۰۰۰۰۰۰۱')
      await click(member, 'درخواست کد ورود')
      await member.locator('[name="code"]').waitFor()
      assert.match(await member.innerText(), /پیامک خودکار نداریم/)
      assert.ok(await member.evaluate((el) => el.scrollWidth <= el.clientWidth))
      await click(p, 'تنظیمات')
      await click(p, 'حساب‌های عمومی')
      await click(p, 'ساخت کد')
      await click(p, 'تأیید و ساخت کد')
      const code = await p.locator('.member-otp code').innerText()
      assert.match(code, /^\d{6}$/)
      await member.locator('[name="code"]').fill(code)
      await click(member, 'تأیید کد و ورود')
      await member.locator('a[href="/paths/python"]').waitFor()
      await click(member, 'مشخصات')
      await member.locator('input').fill('عضو آزمایشی')
      await click(member, 'ذخیرهٔ نام')
      await member.getByText('نام نمایشی ثبت شد.').waitFor()
      await click(member, 'بستن حساب')
      const checked = page.locator('input[data-progress]:checked')
      const step = page.locator('input[data-progress]')
      await step.nth(0).check()
      await step.nth(1).check()
      await page.evaluate(() =>
        window.dispatchEvent(
          new CustomEvent('p10-practice', {
            detail: { id: 'py1', title: 'تمرین نمونه', points: 10 },
          }),
        ),
      )
      await page.getByText('تمرین در حسابت ثبت شد.').waitFor()
      await page.reload()
      await checked.nth(1).waitFor()
      assert.equal(await checked.count(), 2)
      assert.equal(await page.locator('#steps-complete').evaluate((el) => el.value), 2)
      assert.equal(await page.locator('[data-save]').getAttribute('aria-pressed'), 'true')
      await page.locator('footer [data-member]').click()
      await member.getByText('عضو آزمایشی').waitFor()
      await click(member, 'تمرین و نشان‌ها')
      await member.getByText('تمرین نمونه').waitFor()
      assert.ok(await member.evaluate((el) => el.scrollWidth <= el.clientWidth))
      const local = await page.evaluate(() => JSON.stringify(localStorage))
      assert.doesNotMatch(local, /09120000001|عضو آزمایشی|تمرین نمونه/)
      await click(member, 'خروج از حساب')
      await member.waitFor({ state: 'hidden' })
      assert.equal(await checked.count(), 0)
      assert.deepEqual(errors, [])
      await ctx.close()
    },
  )
}
