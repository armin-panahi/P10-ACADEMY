import assert from 'node:assert/strict'

export function registerHome(test, preview) {
  test(
    'academy homepage connects responsive navigation, discovery, projects, saving and consultation',
    { timeout: 60000 },
    async (t) => {
      const { base, browser } = await preview(t, '4355')
      const page = await browser.newPage({ reducedMotion: 'reduce' })
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(base)
      await page.locator('.learn-illustration').evaluate((img) => img.decode())
      for (const [width, count] of [
        [1440, 28],
        [768, 16],
        [393, 10],
        [320, 10],
        [1280, 28],
        [390, 10],
      ]) {
        await page.setViewportSize({ width, height: 852 })
        await page.locator(width > 1030 ? '.mast #find' : '.dock #find').waitFor()
        assert.equal(await page.locator('#skills a:visible').count(), count)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      }
      await page.locator('#learn-search input').fill('پایتون')
      await page.locator('#learn-search button').click()
      await page.locator('#finder a[href="/courses/python"]').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('#tour-open').click()
      const tour = page.locator('#learn-tour')
      await tour.locator('[aria-label="بعدی"]').click()
      await tour.locator('a[href="#playground"]').click()
      await page.waitForURL(base + '/#playground')
      await page.locator('.dock-home').click()
      await page.locator('.spot-cards a').first().click()
      await page.locator('#project-dialog .close').click()
      await page.locator('.save-course').first().click()
      await page.locator('dialog.public-member [name=phone]').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('.help-float').click()
      await page.locator('#help-pop [data-consult]').click()
      assert.equal(await page.locator('#signup [name=course]').inputValue(), 'مشاورهٔ کلاس خصوصی')
      await page.keyboard.press('Escape')
      await page.locator('#ways [data-private]').click()
      assert.equal(await page.locator('#signup [name=course]').inputValue(), 'کلاس خصوصی برنامه‌نویسی')
      await page.goto(base + '/courses/python')
      await page.locator('.dock .menu').click()
      await page.locator('#browse').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('.dock #find').click()
      await page.locator('#finder input').fill('پایتون')
      await page.keyboard.press('Escape')
      await page.locator('.dock-home').click()
      await page.waitForURL(base + '/')
      assert.deepEqual(errors, [])
    },
  )

  test(
    'public hero, comparison, placement, weekly estimates and progress on a phone',
    { timeout: 60000 },
    async (t) => {
      const { base, browser } = await preview(t, '4352')
      const page = await browser.newPage({
        reducedMotion: 'reduce',
        viewport: { width: 360, height: 780 },
      })
      page.setDefaultTimeout(10000)
      await page.goto(base)
      assert.equal(await page.locator('#personal').isVisible(), false)
      await page.locator('.buddy').click()
      assert.match(await page.locator('.buddy-note').innerText(), /سلام/)
      assert.equal(await page.locator('.buddy canvas').count(), 0)
      await page.locator('#begin').click()
      await page.waitForURL(base + '/#paths')
      await page.locator('#compare-paths').click()
      const range = page.locator('#comparison select')
      await range.nth(0).selectOption('web')
      assert.notEqual(await range.nth(0).inputValue(), await range.nth(1).inputValue())
      await range.nth(1).selectOption('python')
      await page.locator('#comparison a[href="/paths/python"]').click()
      await page.waitForURL(base + '/paths/python')
      await page.locator('#placement summary').click()
      const groups = page.locator('#check-work fieldset')
      for (const [i, j] of [1, 0, 0].entries()) await groups.nth(i).locator('input').nth(j).check()
      await page.locator('#check-work button').click()
      await page.locator('#check-work a[href="#step-3"]').waitFor()
      assert.equal(await page.locator('#steps-complete').evaluate((el) => el.value), 0)
      await page.locator('#weekly-hours').press('Home')
      assert.match(await page.locator('#remaining-time').innerText(), /۱۶ هفته/)
      await page.locator('[data-step="0"]').check()
      assert.match(await page.locator('#remaining-time').innerText(), /۱۲ هفته/)
      await page.reload()
      assert.equal(await page.locator('#weekly-hours').inputValue(), '1')
      assert.equal(await page.locator('#next-step').getAttribute('href'), '#step-2')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      await page.locator('a[href*="compare=python"]').click()
      await page.locator('#comparison').waitFor()
      assert.equal(await range.first().inputValue(), 'python')
    },
  )

  test(
    'all six project studios accept edits or inputs and use the isolated runtime',
    { timeout: 120000 },
    async (t) => {
      const { base, browser } = await preview(t, '4353')
      const page = await browser.newPage({
        reducedMotion: 'reduce',
        viewport: { width: 390, height: 844 },
      })
      page.setDefaultTimeout(18000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(base + '/?project=calculator#projects')
      const dialog = page.locator('#project-dialog')
      const run = dialog.locator('#project-run')
      const source = dialog.locator('#project-source')
      const result = dialog.locator('#project-result')
      const close = async () => {
        assert.equal(await dialog.evaluate((el) => el.scrollWidth > el.clientWidth), false)
        await dialog.locator('.close').click()
        await dialog.waitFor({ state: 'detached' })
      }
      const open = async (key) => {
        await page.locator('[data-project="' + key + '"]').click()
        await dialog.waitFor()
      }
      await run.click()
      await page.waitForFunction(() => document.querySelector('#project-result').textContent === '18')
      await source.fill('console.log(a * b)')
      await run.click()
      await page.waitForFunction(() => document.querySelector('#project-result').textContent === '45')
      await close()
      await open('tic')
      for (const i of [0, 3, 1, 4, 2]) {
        const square = dialog.locator('[data-square="' + i + '"]')
        await square.click()
        await dialog.locator('[data-square="' + i + '"]:not([data-symbol=""])').waitFor()
      }
      assert.match(await dialog.locator('.pr-turn').innerText(), /برنده/)
      await dialog.locator('.pr-restart').click()
      assert.equal(await dialog.locator('[data-square]:enabled').count(), 9)
      await close()
      for (const id of ['profile', 'portfolio']) {
        await open(id)
        await dialog.getByText('پیش‌نمایش آماده‌ست.').waitFor()
        await source.fill('<h2>آزمایش</h2>')
        await run.click()
        await dialog.frameLocator('iframe').getByText('آزمایش').waitFor()
        await close()
      }
      await open('chart')
      await dialog.locator('[name=chart]').fill('۳، ۱، ۲')
      await run.click()
      await dialog.locator('.pr-chart progress').first().waitFor({ timeout: 30000 })
      assert.deepEqual(
        await dialog.locator('.pr-chart progress').evaluateAll((els) => els.map((e) => e.value)),
        [1, 2, 3],
      )
      await close()
      await open('guess')
      await run.click()
      await result.waitFor()
      assert.match(await result.innerText(), /تعداد حدس/)
      await close()
      assert.deepEqual(errors, [])
    },
  )
}
