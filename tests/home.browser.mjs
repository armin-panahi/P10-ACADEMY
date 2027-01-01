import assert from 'node:assert/strict'

export function registerHome(test, preview) {
  test(
    'desktop academy menus switch panels, filter popular courses and work on course pages',
    { timeout: 60000 },
    async (t) => {
      const { base, browser } = await preview(t, '4356')
      const page = await browser.newPage({
        colorScheme: 'dark',
        reducedMotion: 'reduce',
        viewport: { width: 1440, height: 900 },
      })
      page.setDefaultTimeout(10000)
      await page.goto(base)
      await page.locator('html[data-theme="dark"]').waitFor()
      const trigger = (key) => page.locator(`#links button[data-menu="${key}"]`)
      const open = async (key) => {
        const button = trigger(key)
        const panel = page.locator('#menu-' + key)
        assert.equal(await button.getAttribute('aria-controls'), 'menu-' + key)
        await button.click()
        await panel.waitFor()
        assert.equal(await button.getAttribute('aria-expanded'), 'true')
        assert.equal(await page.locator('#links [data-menu][aria-expanded="true"]').count(), 1)
        const bar = await page.locator('.mast .bar').boundingBox()
        const box = await panel.boundingBox()
        assert.ok(key === 'more' ? box.width < bar.width / 2 : Math.abs(box.width - bar.width) <= 2)
        return panel
      }

      const courses = await open('courses')
      await page.waitForFunction(() =>
        [...document.querySelectorAll('#menu-courses use')].every((icon) => icon.getBBox().width > 0),
      )
      await courses.locator('[data-catalog-filter="پایتون"]').click()
      await page.waitForURL(base + '/#courses')
      await courses.waitFor({ state: 'hidden' })
      assert.equal(await page.locator('#courses [data-category]:visible').count(), 1)
      await page.locator('#courses [data-code="python"]').waitFor()
      await open('courses')
      const popular = await open('popular')
      assert.equal(await courses.isVisible(), false)
      await popular.locator('a[href="/courses/html-css"]:visible').first().waitFor()
      const python = popular.locator('[data-topic]').filter({ hasText: 'پایتون' })
      await python.click()
      assert.equal(await python.getAttribute('aria-pressed'), 'true')
      assert.equal(await popular.locator('[data-topic][aria-pressed="true"]').count(), 1)
      await popular.locator('a[href="/courses/python"]:visible').first().click()
      await page.waitForURL(base + '/courses/python')

      const paths = await open('paths')
      assert.equal(await paths.locator('a[href^="/paths/"]:visible').count(), 6)
      await page.keyboard.press('Escape')
      await paths.waitFor({ state: 'hidden' })
      assert.equal(await trigger('paths').getAttribute('aria-expanded'), 'false')
      assert.ok(await trigger('paths').evaluate((el) => document.activeElement === el))
      const more = await open('more')
      await more.locator('a[href="/about"]').waitFor()
      await more.locator('a[href="/contact"]').waitFor()
      await trigger('more').click()
      await more.waitFor({ state: 'hidden' })
      await open('courses')
      await page.mouse.click(5, 550)
      await courses.waitFor({ state: 'hidden' })
      assert.equal(await trigger('courses').getAttribute('aria-expanded'), 'false')
      await trigger('more').press('ArrowDown')
      assert.ok(await more.locator('a[href="/about"]').evaluate((el) => document.activeElement === el))
      await page.setViewportSize({ width: 1030, height: 790 })
      await page.locator('.dock .menu').click()
      await page.locator('#browse').waitFor()
      assert.equal(await page.locator('#links [data-menu]').count(), 0)
      await page.setViewportSize({ width: 1031, height: 790 })
      await trigger('more').waitFor()
      assert.equal(await more.isVisible(), false)
      await open('popular')
      await popular.locator('.topic-results > a').click()
      await page.waitForURL(
        (url) => url.hash === '#courses' && url.searchParams.get('category') === 'فرانت‌اند',
      )
      await page.locator('#courses [data-group="فرانت‌اند"][aria-pressed="true"]').waitFor()
      assert.equal(await page.locator('#courses [data-category]:visible').count(), 3)
    },
  )

  test(
    'desktop academy footer spans the page wrap and returns to the top of the current route',
    { timeout: 60000 },
    async (t) => {
      const { base, browser } = await preview(t, '4357')
      const page = await browser.newPage({ reducedMotion: 'reduce' })
      page.setDefaultTimeout(10000)
      const footer = page.locator('.wide-footer')
      const mobile = page.locator('.hub-foot .columns')
      const card = footer.locator('.foot-card')
      for (const [route, colorScheme] of [
        ['/', 'light'],
        ['/courses/python', 'dark'],
      ]) {
        await page.emulateMedia({ colorScheme })
        await page.goto(base + route)
        await page.locator(`html[data-theme="${colorScheme}"]`).waitFor()
        for (const width of [1440, 1031]) {
          await page.setViewportSize({ width, height: 820 })
          await card.waitFor()
          assert.equal(await mobile.isVisible(), false)
          const wrap = await page.locator('.mast .wrap').boundingBox()
          assert.ok(Math.abs((await card.boundingBox()).width - wrap.width) <= 2)
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          const columns = await card
            .locator('.foot-grid')
            .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' '))
          assert.equal(columns.length, 4)
        }
        assert.equal(await card.locator('.foot-features > a:visible').count(), 4)
        assert.equal(await card.locator('.foot-guide a:visible').count(), 5)
        await card.locator('a[href="tel:01341561422"]').waitFor()
        await card.locator('a[href="mailto:p10academy@gmail.com"]').waitFor()
        const trust = card.locator('.foot-trust')
        await trust.locator('a[href="https://enamad.ir/DomainListForMIMT"]').waitFor()
        await trust.getByRole('button', { name: 'مورد بعدی' }).click()
        await trust.locator('a[href="/privacy"]').waitFor()
        await page.keyboard.press('ArrowRight')
        await trust.locator('a[href="https://enamad.ir/DomainListForMIMT"]').waitFor()
        for (const href of ['/about', '/contact', '#faq', '/terms'])
          await card.locator(`.foot-shortcuts a[href$="${href}"]`).waitFor()
        assert.equal(await card.locator('.foot-trust').count(), 1)
        assert.equal(await footer.locator('.foot-strip .foot-social').count(), 1)
        await footer.locator('.foot-strip .foot-credit').waitFor()
        assert.equal(await card.locator('.foot-strip').count(), 0)
        const top = footer.locator('.foot-top[href="#top"]')
        await top.scrollIntoViewIfNeeded()
        assert.ok(await page.evaluate(() => scrollY > 0))
        await top.click()
        await page.waitForURL(base + route + '#top')
        await page.waitForFunction(() => scrollY === 0)
        await page.setViewportSize({ width: 390, height: 844 })
        await mobile.waitFor()
        assert.equal(await footer.isVisible(), false)
      }
    },
  )

  test(
    'teacher manages footer contact, social links and verified badge images on public pages',
    { timeout: 60000 },
    async (t) => {
      const { p, browser, base } = await preview(t, '4358')
      const click = (name) => p.getByRole('button', { name, exact: true }).click()
      await click('تنظیمات')
      await click('مدیریت وب‌سایت')
      await click('پاورقی سایت')
      const form = p.locator('.site-manager')
      await form.getByLabel('نشانی آکادمی').fill('نشانی آزمایشی')
      await form.getByLabel('شمارهٔ تماس دوم').fill('۰۲۱۱۲۳۴۵۶۷۸')
      await form.locator('summary').filter({ hasText: 'شبکه‌های اجتماعی' }).click()
      await form.getByLabel('لینک اینستاگرام').fill('https://example.test/social')
      await form.locator('summary').filter({ hasText: 'نمادهای اعتماد' }).click()
      await click('افزودن نماد')
      await form.getByLabel('نام نماد ۱').fill('نشان آزمایشی')
      await form.getByLabel('لینک استعلام نماد ۱').fill('https://example.test/badge')
      await form.locator('input[type="file"]').setInputFiles('public/icon-192.png')
      await form.locator('.site-image img').waitFor()
      await click('ذخیره تغییرات')
      await form.locator('.site-saved').waitFor()
      const page = await browser.newPage()
      page.setDefaultTimeout(10000)
      for (const path of ['/', '/courses/python']) {
        await page.goto(base + path)
        const footer = page.locator('.wide-footer')
        await footer.scrollIntoViewIfNeeded()
        await footer.getByText('نشانی آزمایشی').waitFor()
        await footer.locator('a[href="tel:02112345678"]').waitFor()
        await footer.locator('.foot-social a[href="https://example.test/social"]').waitFor()
        await footer.locator('a[href="https://example.test/badge"] img').evaluate((img) => img.decode())
        assert.equal(await footer.locator('.trust-controls').isVisible(), false)
      }
    },
  )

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
