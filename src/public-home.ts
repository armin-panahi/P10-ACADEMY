import type { Site } from './site-types'
function node<T extends keyof HTMLElementTagNameMap>(tag: T, text = '', className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}
const element = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
function link(url: string, title: string, className = '') {
  const a = node('a', title, className)
  a.href = url
  return a
}
function image(src: string) {
  const img = node('img', '', 'custom-art')
  img.alt = ''
  img.src = src
  img.loading = 'lazy'
  return img
}
const arts = ['python', 'html', 'react', 'db', 'ai', 'git']
/** Only the server's published view can reach this module. Keep CMS text out of HTML parsing. */
export function populateHome(site: Site) {
  const { brand, paths, courses, articles, categories } = site
  const meta = (attr: string, value: string) => {
    if (value) element<HTMLMetaElement>('meta[' + attr + ']').content = value
  }
  document.title = brand.seoTitle || brand.name
  meta('name="description"', brand.seoDescription || brand.description)
  meta('property="og:description"', brand.seoDescription || brand.description)
  meta('property="og:title"', document.title)
  meta('property="og:site_name"', brand.name)
  const schema = element<HTMLScriptElement>('script[type="application/ld+json"]')
  const data = JSON.parse(schema.textContent!)
  for (const part of data['@graph']) part.name = brand.name
  schema.textContent = JSON.stringify(data)
  document.querySelectorAll<HTMLImageElement>('.brand img, footer .columns img').forEach((el) => {
    if (brand.logo) el.src = brand.logo
    el.alt = brand.name
  })
  if (brand.name !== 'پی‌تن آکادمی') element('.hero-brand').textContent = brand.name
  if (brand.heading !== 'برنامه‌نویسی یاد بگیر، آینده‌تو بساز') {
    const heading = element('#heading')
    heading.classList.add('edited')
    heading.textContent = brand.heading
  }
  element('.hero p').textContent = brand.description
  if (brand.hero) {
    const hero = element<HTMLImageElement>('.learn-illustration')
    hero.src = brand.hero
    hero.alt = brand.name
    hero.classList.add('custom-hero')
  }
  if (brand.banner) element('#content').prepend(node('div', brand.banner, 'announcement'))
  element('#about h2').textContent = 'دربارهٔ ' + brand.name
  element('#about p').textContent = brand.about
  element('#about p:nth-of-type(2)').textContent = courses.some((c) => c.status === 'soon')
    ? 'برای شروع کلاس خصوصی یا اطلاع از انتشار دوره، درخواستت رو ثبت کن.'
    : 'برای هماهنگی کلاس خصوصی، درخواستت رو ثبت کن.'
  element('#paths').hidden = !paths.length
  element('#courses .catalog-head .search').hidden = !courses.length
  element('#courses .filters').hidden = !courses.length
  element('#reset').hidden = !courses.length
  if (!courses.length) element('.empty p').textContent = 'دوره‌ها در حال آماده‌سازی‌اند.'
  element('.path-grid').replaceChildren(
    ...paths.map(({ title, slug, art }, i) => {
      const button = node('button', title)
      button.dataset.code = slug
      button.dataset.track = String(i)
      button.setAttribute('aria-haspopup', 'dialog')
      button.setAttribute('aria-label', 'مسیر ' + title)
      button.prepend(node('span', '', 'path-icon art-' + arts.indexOf(art === 'js' ? 'react' : art)))
      return button
    }),
  )
  const filters = element('.filters')
  filters.replaceChildren(
    filters.children[0]!,
    ...categories.map((name) => {
      const button = node('button', name)
      button.dataset.group = name
      return button
    }),
  )
  const select = element<HTMLSelectElement>('#signup [name=course]')
  const before = select.value
  const terms = new Map(
    Array.from(document.querySelectorAll<HTMLElement>('[data-category]'), (e) => [
      e.dataset.code,
      e.dataset.terms,
    ]),
  )
  for (const option of Array.from(select.options).slice(2))
    if (!option.hasAttribute('data-path-option')) option.remove()
  element('.catalog-grid').replaceChildren(
    ...courses.map((c) => {
      const option = new Option(c.title + (c.status === 'soon' ? ' · به‌زودی' : ''), c.title)
      if (c.status === 'open') option.dataset.open = 'true'
      select.add(option)
      const card = node('article')
      card.dataset.code = c.slug
      card.dataset.category = c.category
      card.dataset.terms = (terms.get(c.slug) || '') + ' ' + c.slug + ' ' + c.summary
      const info = node('div', '', 'course-info'),
        heading = node('h3')
      const request = node('button', c.title)
      request.dataset.signup = ''
      request.dataset.course = c.title
      request.setAttribute(
        'aria-label',
        (c.status === 'soon' ? 'درخواست اطلاع از انتشار ' : 'درخواست ثبت‌نام ') + c.title,
      )
      heading.append(request)
      info.append(
        heading,
        node(
          'span',
          c.status === 'soon' ? 'به‌زودی' : 'ثبت‌نام',
          c.status === 'soon' ? 'soon' : 'soon open',
        ),
      )
      card.append(
        c.image
          ? image(c.image)
          : c.art === 'ai'
            ? node('div', '', 'course-ai')
            : node('div', '', 'art ' + c.art),
        info,
        link('/courses/' + c.slug, 'معرفی دوره', 'detail'),
      )
      return card
    }),
  )
  if (Array.from(select.options).some((o) => o.value === before)) select.value = before
  if (!element<HTMLFormElement>('#signup form').hidden) select.dispatchEvent(new Event('change'))
  const news = element('#latest')
  news.hidden = !articles.length
  news.querySelector('.news')!.replaceChildren(
    ...articles
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 4)
      .map((post) => {
        const a = link('/magazine/' + post.slug, '')
        if (post.image) a.append(image(post.image))
        a.append(node('small', post.category), node('h3', post.title), node('p', post.summary))
        return a
      }),
  )
  const people = element('#people')
  people.hidden = !(site.projects.length || site.reviews.length || site.teachers.length)
  for (const [title, items] of [
    ['مدرس‌ها', site.teachers],
    ['پروژه‌های دانش‌آموزان', site.projects],
    ['نظر دانش‌آموزان و والدین', site.reviews],
  ] as const) {
    if (!items.length) continue
    const grid = node('div', '', 'news')
    for (const item of items.slice(0, 3)) {
      const card = node('div')
      if ('image' in item && typeof item.image === 'string' && item.image) card.append(image(item.image))
      card.append(node('h3', item.title), node('p', item.summary))
      if ('url' in item && typeof item.url === 'string' && item.url)
        card.append(link(item.url, 'مشاهدهٔ پروژه', 'text-btn'))
      grid.append(card)
    }
    people.append(node('h2', title), grid)
  }
  window.dispatchEvent(
    new CustomEvent('p10-directory', {
      detail: {
        brand,
        groups: categories,
        paths: paths.map((p) => [p.title, '/paths/' + p.slug, p.skills.join(' '), '', p.art]),
        courses: courses.map((c) => [
          c.title,
          '/courses/' + c.slug,
          c.summary,
          c.category,
          c.art,
          c.status,
          c.image,
        ]),
        articles: articles.map((a) => [a.title, '/magazine/' + a.slug, a.category + ' ' + a.summary]),
      },
    }),
  )
}
