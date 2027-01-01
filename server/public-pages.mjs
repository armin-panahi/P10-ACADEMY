import { pathWorkshop } from './path-workshop.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const domain = 'https://p10academy.ir'
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const json = (value) => JSON.stringify(value).replaceAll('<', '\\u003c')
const fa = (n) => n.toLocaleString('fa-IR')
const icon = (d) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + d + '"/></svg>'
const arrow = icon('M20 12H4m7-7-7 7 7 7')
const artOrder = ['python', 'html', 'react', 'db', 'ai', 'git']
const lines = (s) => escape(s).replaceAll('\n', '<br>')
const paragraph = (text) => (text ? '<p>' + lines(text) + '</p>' : '')
const heading = (title, body) =>
  body ? '<section class="chapter"><h2>' + title + '</h2>' + body + '</section>' : ''
const chips = (items) =>
  items.length
    ? '<div class="chips">' + items.map((t) => '<span>' + escape(t) + '</span>').join('') + '</div>'
    : ''
const list = (items) =>
  items.length ? '<ul>' + items.map((x) => '<li>' + escape(x) + '</li>').join('') + '</ul>' : ''
const button = (href, text) =>
  '<a class="btn yellow" href="' + escape(href) + '">' + escape(text) + arrow + '</a>'

function shell(brand) {
  // Reuse the public navigation, including its accessible mobile menu. No private templates.
  const source = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
  const fragment = (tag, start) =>
    source.match(new RegExp('<' + tag + start + '[\\s\\S]*?</' + tag + '>'))[0]
  const shared = (html) =>
    html
      .replaceAll('href="#', 'href="/#')
      .replaceAll('href="/#top"', 'href="/"')

      .replace(/src="\/p10-(?:logo(?:-reverse)?|mark)\.svg"/g, (match) =>
        brand.logo ? 'src="' + escape(brand.logo) + '"' : match,
      )
      .replaceAll('alt="پی‌تن آکادمی', () => 'alt="' + escape(brand.name))
      .replace(
        /<b class="hero-brand">[^<]*<\/b>/,
        () => '<b class="hero-brand">' + escape(brand.name) + '</b>',
      )
  return {
    header: shared(
      fragment('header', ' class="mast"') +
        fragment('div', ' class="dock"') +
        fragment('dialog', ' id="finder"') +
        fragment('dialog', ' id="login"'),
    ),
    footer: shared(fragment('footer', ' class="hub-foot"'))
      .replace('class="foot-top" href="/"', 'class="foot-top" href="#top"')
      .replace(
        /<p>[^<]*<\/p>\s*<address>[\s\S]*?<\/address>/,
        () => '<p>' + escape(brand.about) + '</p><address></address>',
      ),
  }
}
const directory = (site) => ({
  brand: {
    name: site.brand.name,
    phone: site.brand.phone,
    email: site.brand.email,
    social: site.brand.social,
    footer: site.brand.footer,
  },
  groups: site.categories,
  courses: site.courses.map((c) => [
    c.title,
    '/courses/' + c.slug,
    c.summary,
    c.category,
    c.art,
    c.status,
    c.image,
  ]),
  paths: site.paths.map((p) => [p.title, '/paths/' + p.slug, p.skills.join(' '), '', p.art]),
  articles: site.articles.map((a) => [a.title, '/magazine/' + a.slug, a.category + ' ' + a.summary]),
})
const crumbs = (section, label, title) =>
  '<div class="crumbs"><a href="/">آکادمی</a>' +
  (section ? '<a href="' + section + '">' + label + '</a>' : '') +
  '<span>' +
  escape(title) +
  '</span></div>'
const save = (kind, item, label) =>
  '<button class="btn outline" data-save="' +
  kind +
  ':' +
  item.slug +
  '" data-title="' +
  escape(item.title) +
  '">' +
  icon('M6 3h12v18l-6-4-6 4z') +
  '<span data-save-label>' +
  label +
  '</span></button>'
function hero(item, kind) {
  const path = kind === 'path'
  const sl = escape(item.slug)
  const planned = item.status === 'soon'
  const cta = path ? 'درخواست کلاس خصوصی' : planned ? 'خبرم کن' : 'درخواست ثبت‌نام'
  const image = item.image
    ? '<img src="' + escape(item.image) + '" alt="" />'
    : path || item.art === 'ai'
      ? '<div class="path-icon art-' +
        artOrder.indexOf(item.art === 'js' ? 'react' : item.art) +
        '"></div>'
      : '<div class="art ' + item.art + '"></div>'
  return (
    '<section class="topic"><div>' +
    (!path
      ? '<small>' +
        escape(item.category) +
        ' · ' +
        (planned ? 'به‌زودی' : 'ثبت‌نام با هماهنگی مدرس') +
        '</small>'
      : '') +
    '<h1>' +
    escape(item.title) +
    '</h1>' +
    paragraph(item.summary) +
    '<div class="topic-ctas">' +
    button('/?apply=' + kind + ':' + sl, cta) +
    save(kind, item, path ? 'ذخیرهٔ مسیر' : 'ذخیرهٔ دوره') +
    '</div></div><div class="topic-art">' +
    image +
    '</div></section>'
  )
}
function related(items, base) {
  return items
    .map(
      (x) => '<a class="other" href="/' + base + '/' + x.slug + '">' + escape(x.title) + arrow + '</a>',
    )
    .join('')
}
function showCourse(item, site) {
  const teacher = site.teachers.find((t) => t.slug === item.teacher)
  const paths = site.paths.filter((p) => p.courses.includes(item.slug))
  const planned = item.status === 'soon'
  const status = planned
    ? 'این دوره هنوز منتشر نشده. درخواست اطلاع‌رسانی هزینه‌ای نداره و رزرو کلاس محسوب نمی‌شه.'
    : 'برای هماهنگی ثبت‌نام درخواست بده. دسترسی به محتوای دوره بعد از تأیید مدرس فعال می‌شه.'
  const group = item.syllabus.length
    ? '<details class="contents"><summary>سرفصل‌ها (' +
      fa(item.syllabus.length) +
      ')</summary><ol>' +
      item.syllabus.map((x) => '<li>' + lines(x) + '</li>').join('') +
      '</ol></details>'
    : ''
  return (
    crumbs('/#courses', 'دوره‌ها', item.title) +
    hero(item, 'course') +
    '<div class="reading-grid"><div>' +
    heading(planned ? 'اطلاع از انتشار' : 'نحوهٔ ثبت‌نام', paragraph(status)) +
    group +
    heading(
      'مدرس دوره',
      teacher
        ? (teacher.image ? '<img class="portrait" src="' + escape(teacher.image) + '" alt="">' : '') +
            '<h3>' +
            escape(teacher.title) +
            '</h3>' +
            paragraph(teacher.summary)
        : '',
    ) +
    '</div><aside>' +
    heading('سطح دوره', paragraph(item.level)) +
    heading('پیش‌نیازها', paragraph(item.prerequisites)) +
    heading('مسیرهای مرتبط', related(paths, 'paths')) +
    heading('تمرین عملی', '<a class="other" href="/#playground">محیط تمرین کدنویسی' + arrow + '</a>') +
    '</aside></div>'
  )
}
function showPath(item, site) {
  const { exercises, quiz, custom } = pathWorkshop(item)
  const lessons = item.steps
    .map(([title, text], i) => {
      const [label, task, slug] = exercises[i]
      const practice = slug
        ? '<a class="other" href="/?project=' +
          slug +
          '#projects">باز کردن پروژهٔ تعاملی' +
          arrow +
          '</a>'
        : ''
      return (
        '<li id="step-' +
        (i + 1) +
        '" tabindex="-1">' +
        '<label><span class="step-index" aria-hidden="true">' +
        fa(i + 1) +
        '</span><span><b>' +
        escape(title) +
        '</b><span>' +
        escape(text) +
        '</span></span><input type="checkbox" data-progress="path:' +
        item.slug +
        '" data-step="' +
        i +
        '" data-total="' +
        item.steps.length +
        '" data-title="' +
        escape(item.title) +
        '" aria-label="تکمیل ' +
        escape(title) +
        '"></label>' +
        '<details><summary>تمرین · ' +
        escape(label) +
        '</summary>' +
        paragraph(task) +
        practice +
        '</details></li>'
      )
    })
    .join('')
  const meter =
    '<progress id="steps-complete" max="' +
    item.steps.length +
    '" value="0" aria-label="پیشرفت مسیر"></progress>' +
    '<p id="step-summary" role="status"></p><a class="other" id="next-step" href="#step-1">ادامهٔ مسیر' +
    arrow +
    '</a>' +
    '<small>پیشرفت مهمان فقط توی همین مرورگر می‌مونه.</small>'
  const planner =
    '<label for="weekly-hours">زمان تمرین در هفته</label><output id="weekly-label" for="weekly-hours"></output>' +
    '<input id="weekly-hours" type="range" min="1" max="14" value="4" aria-describedby="eta-note">' +
    '<p id="remaining-time" role="status"></p><small id="eta-note">برای این تخمین، هر گام باقی‌مونده رو ۴ ساعت تمرین حساب کردیم.</small>'
  const check =
    '<details id="placement"><summary>' +
    (custom ? 'خودارزیابی مسیر' : 'تعیین سطح اولیه') +
    ' · ' +
    fa(quiz.length) +
    ' سؤال</summary>' +
    '<small>پاسخ‌ها فقط توی این صفحه بررسی می‌شن و پیشرفتت رو تغییر نمی‌دن.</small>' +
    '<script id="check-data" type="application/json">' +
    json({ quiz, custom }) +
    '</script><div id="check-work"></div></details>'
  const comparison =
    site.paths.length > 1
      ? '<a class="other" href="/?compare=' +
        item.slug +
        '#paths">مقایسه با مسیرهای دیگه' +
        arrow +
        '</a>'
      : ''
  return (
    crumbs('/#paths', 'مسیرهای یادگیری', item.title) +
    hero(item, 'path') +
    '<div class="reading-grid"><div>' +
    heading('نقشهٔ راه', check + '<ol class="timeline">' + lessons + '</ol>') +
    heading('پروژه‌های پیشنهادی', list(item.projects)) +
    heading(
      'دوره‌های مرتبط',
      related(
        site.courses.filter((c) => item.courses.includes(c.slug)),
        'courses',
      ),
    ) +
    '</div><aside>' +
    heading('پیشرفت مسیر', meter) +
    '<section class="chapter" id="planner"><h2>برنامهٔ تمرین</h2>' +
    planner +
    '</section>' +
    heading('مهارت‌ها', chips(item.skills)) +
    heading('پیش‌نیازها', paragraph(item.prerequisites)) +
    comparison +
    '<a class="other" href="/#playground">شروع تمرین' +
    arrow +
    '</a></aside></div>'
  )
}
const dateLabel = (date) =>
  new Intl.DateTimeFormat('fa-IR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))
function magazine(posts) {
  if (!posts.length)
    return (
      crumbs('', '', 'مجلهٔ آموزشی') +
      '<section class="topic"><div><h1>مجلهٔ آموزشی</h1>' +
      paragraph(
        'اولین مقاله هنوز منتشر نشده. تا اون موقع می‌تونی با یک تمرین کوتاه، اولین کدت رو توی مرورگر خودت اجرا کنی.',
      ) +
      '<div class="topic-ctas">' +
      button('/#playground', 'شروع تمرین') +
      '</div></div><div class="topic-art"><img width="360" height="270" src="/buddy.webp" alt=""></div></section>'
    )
  const categories = [...new Set(posts.map((p) => p.category))]
  return (
    crumbs('', '', 'مجلهٔ آموزشی') +
    '<h1>مجلهٔ آموزشی</h1>' +
    '<div class="reader-search"><input type="search" aria-label="جست‌وجوی مجله" placeholder="جست‌وجو در مقاله‌ها…" maxlength="80"><select aria-label="دسته‌بندی مجله"><option value="">همهٔ دسته‌ها</option>' +
    categories.map((c) => '<option>' + escape(c) + '</option>').join('') +
    '</select></div>' +
    '<div class="news">' +
    posts
      .map(
        (a) =>
          '<a data-post="' +
          escape(a.category) +
          '" href="/magazine/' +
          a.slug +
          '">' +
          (a.image ? '<img loading="lazy" src="' + escape(a.image) + '" alt="">' : '') +
          '<small>' +
          escape(a.category) +
          ' · ' +
          dateLabel(a.date) +
          '</small><h2>' +
          escape(a.title) +
          '</h2>' +
          paragraph(a.summary) +
          '</a>',
      )
      .join('') +
    '</div><p role="status" id="matches-posts"></p>'
  )
}
export function articleBody(body) {
  const toc = [],
    output = []
  let code = null
  const flush = () => {
    output.push('<pre dir="ltr"><code>' + escape(code.join('\n')) + '</code></pre>')
    code = null
  }
  for (const row of body.split(/\r?\n/)) {
    if (row.trim().startsWith('```')) {
      if (code) flush()
      else code = []
      continue
    }
    if (code) {
      code.push(row)
      continue
    }
    if (row.startsWith('## ')) {
      const title = escape(row.slice(3).trim()),
        id = 'part-' + (toc.length + 1)
      toc.push('<a class="other" href="#' + id + '">' + title + '</a>')
      output.push('<h2 id="' + id + '">' + title + '</h2>')
    } else if (row.trim()) output.push(paragraph(row))
  }
  if (code) flush()
  return { body: output.join(''), toc: toc.join('') }
}
function showArticle(item, posts) {
  const { body, toc } = articleBody(item.body)
  const relatedPosts = posts
    .filter((p) => p !== item)
    .sort((a, b) => Number(b.category === item.category) - Number(a.category === item.category))
    .slice(0, 3)
  return (
    crumbs('/magazine', 'مجله', item.title) +
    '<div class="reading-grid"><div class="prose"><small>' +
    escape(item.category) +
    ' · ' +
    dateLabel(item.date) +
    '</small><h1>' +
    escape(item.title) +
    '</h1>' +
    paragraph(item.summary) +
    (item.image ? '<img src="' + escape(item.image) + '" alt="">' : '') +
    body +
    '</div><aside>' +
    save('article', item, 'ذخیرهٔ مقاله') +
    heading('فهرست مطالب', toc) +
    heading('مقاله‌های مرتبط', related(relatedPosts, 'magazine')) +
    '</aside></div>'
  )
}
const pages = {
  about: 'دربارهٔ آکادمی',
  contact: 'تماس با ما',
  privacy: 'حریم خصوصی',
  terms: 'شرایط استفاده',
  magazine: 'مجلهٔ آموزشی',
}
function aboutPage(name, site) {
  const b = site.brand
  const copy = {
    about: b.about,
    contact:
      b.contact ||
      'برای هماهنگی کلاس یا پرسش دربارهٔ مسیر یادگیری، درخواست مشاوره ثبت کن. مدرس از طریق شمارهٔ تماسی که وارد می‌کنی باهات هماهنگ می‌کنه.',
    privacy:
      b.privacy ||
      'برای پیگیری درخواست کلاس یا اطلاع از انتشار دوره، نام، موضوع و شمارهٔ تماس تا ۶۰ روز در صندوق درخواست‌ها نگهداری می‌شوند. اگر کمتر از ۱۸ سال داری، همراه والدین و با شمارهٔ آن‌ها درخواست بده.\nپاسخ‌های انتخاب مسیر و متن کدهای تمرینی روی دستگاه شما پردازش می‌شوند. آمار کلی بازدید و تمرین بدون ارسال کد تمرین ثبت می‌شود. در صورت استفاده از حساب کاربری، شمارهٔ همراه، مشخصات، موارد ذخیره‌شده و پیشرفت برای نمایش در دستگاه‌های دیگر نگهداری می‌شوند. برای پیگیری اطلاعات حساب با مدرس تماس بگیرید.',
    terms:
      b.terms ||
      'ثبت درخواست به معنی خرید یا رزرو قطعی نیست. زمان، شیوهٔ برگزاری و شهریهٔ کلاس با مدرس هماهنگ می‌شود. دوره‌هایی که نشان «به‌زودی» دارند هنوز منتشر نشده‌اند.\nکد ورود شخصی است و نباید در اختیار دیگران قرار بگیرد. در محیط تمرین از اطلاعات واقعی یا محرمانه استفاده نکنید.',
  }
  let html =
    crumbs('', '', pages[name]) +
    '<div class="prose info-page"><h1>' +
    pages[name] +
    '</h1>' +
    paragraph(copy[name])
  if (name === 'about') {
    for (const [title, records] of [
      ['مدرس‌ها', site.teachers],
      ['پروژه‌های دانش‌آموزان', site.projects],
      ['دیدگاه‌ها', site.reviews],
    ]) {
      html += heading(
        title,
        records
          .map(
            (r) =>
              '<div class="person">' +
              (r.image ? '<img loading="lazy" src="' + escape(r.image) + '" alt="">' : '') +
              '<h3>' +
              escape(r.title) +
              '</h3>' +
              paragraph(r.summary) +
              (r.url
                ? '<a class="other" rel="noopener noreferrer" href="' +
                  escape(r.url) +
                  '">مشاهدهٔ پروژه' +
                  arrow +
                  '</a>'
                : '') +
              '</div>',
          )
          .join(''),
      )
    }
  }
  if (name === 'contact') {
    if (b.phone)
      html +=
        '<a class="other" href="tel:' + escape(b.phone) + '"><bdi>' + escape(b.phone) + '</bdi></a>'
    if (b.email)
      html += '<a class="other" href="mailto:' + escape(b.email) + '">' + escape(b.email) + '</a>'
    if (b.social)
      html +=
        '<a class="other" href="' +
        escape(b.social) +
        '" rel="noopener noreferrer">صفحهٔ آکادمی در شبکهٔ اجتماعی' +
        arrow +
        '</a>'
  }
  return html + button('/?apply=consult', 'درخواست مشاوره') + '</div>'
}

export function sitemap(site) {
  const entries = [
    '/',
    ...Object.keys(pages)
      .filter((p) => p !== 'magazine' || site.articles.length)
      .map((p) => '/' + p),
    ...site.courses.map((x) => '/courses/' + x.slug),
    ...site.paths.map((x) => '/paths/' + x.slug),
    ...site.articles.map((x) => '/magazine/' + x.slug),
  ]
  return (
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    entries.map((path) => '<url><loc>' + domain + path + '</loc></url>').join('') +
    '</urlset>'
  )
}
export function renderPage(path, site, dev = false) {
  const [, kind, slug] = path.split('/')
  const posts = [...site.articles].sort((a, b) => b.date.localeCompare(a.date))
  const choices =
    kind === 'courses' ? site.courses : kind === 'paths' ? site.paths : kind === 'magazine' ? posts : []
  const item = slug && choices.find((x) => x.slug === slug)
  const found = !!item || (!slug && Object.hasOwn(pages, kind))
  const title = found ? item?.title || pages[kind] : 'صفحه پیدا نشد'
  const b = site.brand
  const body = !found
    ? '<section class="info-page"><h1>صفحه پیدا نشد</h1>' +
      button('/', 'بازگشت به آکادمی') +
      '</section>'
    : item
      ? kind === 'courses'
        ? showCourse(item, site)
        : kind === 'paths'
          ? showPath(item, site)
          : showArticle(item, posts)
      : kind === 'magazine'
        ? magazine(posts)
        : aboutPage(kind, site)
  const { header, footer } = shell(b)
  const canonical = domain + path
  const pageTitle = item?.seoTitle || title + ' | ' + b.name
  const description =
    item?.seoDescription ||
    item?.summary ||
    (item ? title + ' در ' + b.name : b[kind] || title + ' در ' + b.name).slice(0, 175)
  const index = found && !(kind === 'magazine' && !posts.length)
  const schema = {
    '@context': 'https://schema.org',
    '@type': kind === 'magazine' && item ? 'BlogPosting' : 'WebPage',
    name: title,
    url: canonical,
    inLanguage: 'fa-IR',
    description,
    ...(kind === 'magazine' && item
      ? {
          headline: title,
          datePublished: item.date,
          publisher: { '@type': 'EducationalOrganization', name: b.name },
        }
      : {}),
  }
  const meta =
    '<title>' +
    escape(pageTitle) +
    '</title><meta name="description" content="' +
    escape(description) +
    '">' +
    (index
      ? '<link rel="canonical" href="' + escape(canonical) + '">'
      : '<meta name="robots" content="noindex,follow">') +
    '<meta property="og:url" content="' +
    escape(canonical) +
    '"><meta property="og:title" content="' +
    escape(pageTitle) +
    '"><meta property="og:description" content="' +
    escape(description) +
    '"><meta property="og:image" content="' +
    domain +
    '/mascot.webp">'
  return {
    status: found ? 200 : 404,
    html:
      '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#ffffff">' +
      meta +
      '<script src="/appearance.js"></script><link rel="icon" href="/p10-mark.svg">' +
      (dev
        ? '<link rel="stylesheet" href="/src/landing.css"><link rel="stylesheet" href="/src/academy.css"><link rel="stylesheet" href="/src/navigation.css"><link rel="stylesheet" href="/src/footer.css">'
        : '<link rel="stylesheet" href="/reader-theme.css">') +
      '<link rel="stylesheet" href="/explore.css"><link rel="stylesheet" href="/reader.css"><link rel="stylesheet" href="/members.css"><script type="application/ld+json">' +
      json(schema) +
      '</script></head><body id="top"><a class="skip" href="#main">پرش به محتوای اصلی</a>' +
      header +
      '<main class="wrap reader" id="main">' +
      body +
      '</main>' +
      footer +
      '<script id="directory" type="application/json">' +
      json(directory(site)) +
      '</script><script type="module" src="/explore.js"></script><script type="module" src="/members.js"></script><script type="module" src="/reader.js"></script><script type="module" src="/traffic.js"></script></body></html>',
  }
}
