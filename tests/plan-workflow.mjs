export function registerPlans({
  test,
  assert,
  preview,
  click,
  saveDialog,
  weeklySeed,
  weeklyStudent,
  weeklyId,
}) {
  // Thursday, 10 Dey, after both weekly classes have ended in Tehran.
  const fixedTime = '2026-12-31T17:10:00Z'
  const thursdayId = 'a/2026-12-31/19:00'
  const openProfile = (p) => p.getByText(weeklyStudent.name, { exact: true }).click()
  const monday = (p) => p.locator('.lesson-history .row').filter({ hasText: 'دوشنبه ۷ دی ۱۴۰۵' })
  const thursday = (p) => p.locator('.lesson-history .row').filter({ hasText: 'پنجشنبه ۱۰ دی ۱۴۰۵' })
  const debt = (p) => p.locator('.profile .stats b').nth(2).innerText()

  test(
    'mobile package charges once and cancellation restores a seat without creating or deleting payment',
    { timeout: 60000 },
    async (t) => {
      const rate = { date: weeklyStudent.start, mode: 'package', size: 4, fee: 2000000, discount: 10 }
      const seed = weeklySeed()
      // The weekly seed is shared with other tests. Never change its student object in place.
      seed.data.students = [{ ...weeklyStudent, fee: rate.fee, rates: [rate] }]
      const { p, serverData } = await preview(t, '4324', seed, fixedTime)
      await p.setViewportSize({ width: 390, height: 844 })
      await openProfile(p)
      const dialog = p.locator('dialog')
      const pay = dialog.getByRole('checkbox', { name: /ثبت پرداخت/ })
      await monday(p).click()
      await pay.check()
      await saveDialog(p, 'ذخیره جلسه')
      const first = serverData()
      assert.equal(first.payments.length, 1)
      assert.equal(first.payments[0].amount, 1800000)
      assert.equal(first.payments[0].lessonId, weeklyId)
      assert.deepEqual(first.lessons[0].plan, rate)

      await thursday(p).click()
      await dialog.waitFor()
      assert.equal(await pay.count(), 0)
      await saveDialog(p, 'ذخیره جلسه')
      const both = serverData()
      assert.deepEqual(
        both.lessons.map((l) => [l.id, l.status, l.plan]),
        [
          [weeklyId, 'held', rate],
          [thursdayId, 'held', rate],
        ],
      )
      assert.deepEqual(both.payments, first.payments)
      assert.equal(await debt(p), '۰ تومان')
      await p
        .getByText(/۲ جلسه باقی‌مانده/)
        .first()
        .waitFor()

      await p.reload()
      await openProfile(p)
      await p
        .getByText(/۲ جلسه باقی‌مانده/)
        .first()
        .waitFor()
      await thursday(p).click()
      await click(dialog, 'لغو شد')
      await saveDialog(p, 'ذخیره جلسه')
      await p
        .getByText(/۳ جلسه باقی‌مانده/)
        .first()
        .waitFor()
      assert.equal(serverData().lessons.find((l) => l.id === thursdayId).status, 'cancelled')
      assert.equal(await debt(p), '۰ تومان')
      assert.deepEqual(serverData().payments, first.payments)
    },
  )

  test(
    'effective hourly rate in the mobile form preserves earlier tuition and reprices by actual minutes',
    { timeout: 60000 },
    async (t) => {
      const { p, serverData } = await preview(t, '4325', weeklySeed(), fixedTime)
      await p.setViewportSize({ width: 360, height: 800 })
      await openProfile(p)
      const dialog = p.locator('dialog')
      await click(p.locator('.profile'), 'ویرایش')
      await dialog.locator('[name=billingMode]').selectOption('hour')
      await dialog.locator('[name=fee]').fill('۳۵۰۰۰۰')
      await dialog.locator('[name=discount]').fill('۱۰')
      await dialog.getByLabel('روز تاریخ اجرای شهریه').selectOption({ label: '۸' })
      await saveDialog(p, 'ذخیره تغییرات')
      assert.deepEqual(serverData().students[0].rates, [
        { date: weeklyStudent.start, fee: weeklyStudent.fee },
        { date: '2026-12-29', fee: 350000, mode: 'hour', discount: 10 },
      ])
      await p.reload()
      await openProfile(p)
      await monday(p).click()
      await saveDialog(p, 'ذخیره جلسه')
      assert.equal(serverData().lessons[0].fee, 700000)
      await thursday(p).click()
      await click(dialog, 'تغییر جزئیات')
      const fee = dialog.getByLabel(/هزینه جلسه/)
      assert.equal(await fee.inputValue(), '۳۱۵٬۰۰۰')
      await dialog.getByLabel('مدت (دقیقه)').fill('۹۰')
      assert.equal(await fee.inputValue(), '۴۷۲٬۵۰۰')
      await saveDialog(p, 'ذخیره جلسه')
      const saved = serverData()
      assert.deepEqual(
        saved.lessons.map((l) => [l.id, l.fee, l.minutes]),
        [
          [weeklyId, 700000, 60],
          [thursdayId, 472500, 90],
        ],
      )
      assert.deepEqual(saved.payments, [])
      assert.equal(await debt(p), '۱٬۱۷۲٬۵۰۰ تومان')
    },
  )
}
