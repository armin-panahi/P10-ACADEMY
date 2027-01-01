// Desktop disclosures share the published directory with search and mobile navigation.
function element(tag, text = '', className = '') {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '0 0 24 24')
  const use = document.createElementNS(ns, 'use')
  use.setAttribute('href', '/nav-icons.svg#' + name)
  svg.append(use)
  return svg
}
function link(label, url) {
  const a = element('a', label)
  a.href = url
  return a
}
function catalogLink(label, group, home) {
  const query = group ? '?category=' + encodeURIComponent(group) : ''
  const a = link(label, home ? '/' + query + '#courses' : '#courses')
  a.dataset.catalogFilter = group
  return a
}
function badge(name, color) {
  const box = element('span', '', 'nav-badge ' + color)
  box.append(icon(name))
  return box
}
function section(panel, symbol, title, items) {
  const column = element('div', '', 'menu-column')
  const heading = element('strong')
  heading.append(icon(symbol), title)
  column.append(heading, ...items)
  panel.append(column)
}
function courseMenu(panel, groups, courses, paths, home) {
  const toPage = ({ title, url }) => link(title, url)
  const web = courses.filter((c) => c.category === 'فرانت‌اند').map(toPage)
  const data = courses
    .filter((c) => ['پایتون', 'هوش مصنوعی', 'داده'].includes(c.category) || c.url === '/courses/sql')
    .map(toPage)
  const design = paths.find((p) => p.url === '/paths/web')
  const ai = paths.find((p) => p.url === '/paths/ai')
  if (design) web.push(link('مسیر ' + design.title, design.url))
  if (ai) data.push(link('مسیر ' + ai.title, ai.url))
  const all = catalogLink('برنامه‌نویسی', '', home)
  all.title = 'همهٔ دوره‌ها'
  section(
    panel,
    'CodeXml',
    all,
    groups.map((group) => catalogLink(group, group, home)),
  )
  section(
    panel,
    'Palette',
    web.length ? 'طراحی وب و فرانت‌اند' : 'دوره‌های آموزشی',
    web.length ? web : courses.slice(0, 4).map(toPage),
  )
  section(panel, 'Brain', data.length ? 'هوش مصنوعی و داده' : 'یادگیری عملی', [
    ...data,
    link('کدنویسی آنلاین', home + '#playground'),
  ])
  const promo = link('', home + '#projects')
  promo.className = 'nav-promo'
  promo.append(
    badge('Rocket', 'launch'),
    element('strong', 'پروژه‌های تعاملی'),
    element('span', 'با پایتون و جاوااسکریپت، اولین بازی یا وب‌سایت خودت رو بساز.'),
    badge('ArrowLeft', 'go'),
  )
  panel.append(promo)
}

const topicIcons = [
  ['LaptopMinimal', 'iris'],
  ['FileCode', 'rose'],
  ['Server', 'gold'],
  ['GitBranch', 'jade'],
  ['LayoutGrid', 'sky'],
]
function suggestion(course) {
  const a = link('', course.url)
  const copy = element('span')
  copy.append(
    element('span', course.title),
    element('small', course.status === 'open' ? 'ثبت‌نام' : 'به‌زودی'),
  )
  const cover = course.image
    ? element('img')
    : course.art === 'ai'
      ? badge('Brain', 'jade')
      : element('span', '', 'art ' + course.art)
  if (course.image) {
    cover.alt = ''
    cover.src = course.image
    cover.loading = 'lazy'
  }
  a.append(cover, copy)
  return a
}
function popularMenu(panel, groups, courses, home) {
  const topics = element('div', '', 'nav-topics')
  const content = element('div', '', 'topic-results')
  const featured = element('div', '', 'topic-featured')
  const ordered = [...groups].sort((a, b) => Number(b === 'فرانت‌اند') - Number(a === 'فرانت‌اند'))
  const fa = new Intl.NumberFormat('fa-IR')
  for (const [index, group] of [...ordered, ''].entries()) {
    const items = group ? courses.filter((c) => c.category === group) : courses
    const title = group === 'فرانت‌اند' ? 'طراحی وب و فرانت‌اند' : group || 'همهٔ دوره‌ها'
    const button = element('button')
    button.dataset.topic = group
    button.setAttribute('aria-pressed', 'false')
    button.append(
      badge(...topicIcons[index % topicIcons.length]),
      element('span', title),
      element('small', fa.format(items.length)),
    )
    topics.append(button)
    function select() {
      topics.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false')
      button.setAttribute('aria-pressed', 'true')
      const chips = element('div')
      chips.append(...items.map((c) => link(c.title, c.url)))
      const all = catalogLink(
        (items.length > 1 ? 'همهٔ ' + fa.format(items.length) + ' دوره' : 'مشاهدهٔ دوره') +
          (group ? 'ٔ ' + title : ''),
        group,
        home,
      )
      all.append(icon('ArrowLeft'))
      content.replaceChildren(element('strong', group ? 'آموزش‌های ' + title : title), chips, all)
      featured.replaceChildren(
        element('strong', 'دوره‌های پیشنهادی'),
        ...items.slice(0, 3).map(suggestion),
      )
    }
    button.onclick = select
    if (!index) select()
  }
  panel.append(topics, content, featured)
}

const roadmap = new Map([
  ['/paths/frontend', ['LaptopMinimal', 'iris', 'جاوااسکریپت، ری‌اکت و تایپ‌اسکریپت']],
  ['/paths/backend', ['Server', 'rose', 'ساخت سرور، API و پایگاه داده']],
  ['/paths/ai', ['Brain', 'gold', 'پایتون، تحلیل داده و یادگیری ماشین']],
  ['/paths/web', ['PenTool', 'jade', 'طراحی صفحات وب با HTML و CSS']],
  ['/paths/python', ['FileCode', 'sky', 'حل مسئله و ساخت بازی با پایتون']],
  ['/paths/tools', ['GitBranch', 'violet', 'گیت، گیت‌هاب و خط فرمان']],
])
function pathMenu(panel, paths, onHome) {
  function entry(title, url, symbol, color, subtitle) {
    const a = link('', url)
    const copy = element('span')
    copy.append(element('strong', title), element('small', subtitle))
    a.append(badge(symbol, color), copy)
    panel.append(a)
    return a
  }
  const rank = [...roadmap.keys()]
  const order = (p) => (roadmap.has(p.url) ? rank.indexOf(p.url) : roadmap.size)
  for (const p of [...paths].sort((a, b) => order(a) - order(b))) {
    const [symbol, color, hint] = roadmap.get(p.url) || ['Layers', 'iris', 'مشاهدهٔ گام‌های مسیر']
    entry('مسیر ' + p.title, p.url, symbol, color, p.skills || hint)
  }
  function tool(title, url, symbol, color, subtitle, id) {
    const a = entry(title, url, symbol, color, subtitle)
    if (onHome)
      a.onclick = (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        document.getElementById(id).click()
      }
  }
  tool(
    'راهنمای انتخاب مسیر',
    '/?guide=1#paths',
    'Compass',
    'iris',
    'مسیر مناسب خودت رو پیدا کن',
    'guide',
  )
  if (paths.length > 1)
    tool(
      'مقایسهٔ مسیرها',
      '/?compare#paths',
      'Columns2',
      'rose',
      'مهارت‌ها و پیش‌نیازها در یک نگاه',
      'compare-paths',
    )
}
function moreMenu(panel, home) {
  for (const [name, title, url] of [
    ['Users', 'دربارهٔ ما', '/about'],
    ['Headset', 'تماس با ما', '/contact'],
    ['CircleHelp', 'سؤالات متداول', home + '#faq'],
    ['FileText', 'قوانین و مقررات', '/terms'],
    ['BookOpen', 'مجلهٔ آموزشی', '/magazine'],
    ['GraduationCap', 'کلاس خصوصی', home + '#private'],
  ]) {
    const a = link(title, url)
    a.prepend(icon(name))
    panel.append(a)
  }
}

export function desktopNavigation(nav, mobile) {
  const items = []
  let active
  function close(restoreFocus = false) {
    if (!active) return
    if (restoreFocus) active.button.focus()
    active.button.setAttribute('aria-expanded', 'false')
    active.panel.hidden = true
    active = undefined
  }
  function disclosure(name, label) {
    const wrap = element('div', '', 'nav-drop')
    const button = element('button', label)
    button.dataset.menu = name
    button.append(icon('ChevronDown'))
    const panel = element('div', '', 'nav-panel')
    panel.id = 'menu-' + name
    panel.hidden = true
    button.setAttribute('aria-controls', panel.id)
    button.setAttribute('aria-expanded', 'false')
    const open = () => {
      close()
      active = { wrap, button, panel }
      button.setAttribute('aria-expanded', 'true')
      panel.hidden = false
      panel.scrollTop = 0
    }
    button.onclick = () => (panel.hidden ? open() : close())
    button.onkeydown = (e) => {
      if (e.key !== 'ArrowDown') return
      e.preventDefault()
      if (panel.hidden) open()
      panel.querySelector('a,button')?.focus()
    }
    wrap.append(button, panel)
    items.push(wrap)
    return panel
  }
  const categories = disclosure('courses', 'دوره‌ها')
  const popular = disclosure('popular', 'آموزش‌های محبوب')
  const paths = disclosure('paths', 'مسیر یادگیری')
  const more = disclosure('more', 'بیشتر')
  function mount() {
    if (mobile.matches) {
      close()
      for (const item of items) item.remove()
    } else nav.append(...items)
    nav.classList.toggle('has-desktop-menu', !mobile.matches)
  }
  mobile.addEventListener('change', mount)
  mount()
  nav.addEventListener('focusin', (e) => {
    if (active && !active.wrap.contains(e.target)) close()
  })
  function render(data, onHome) {
    const home = onHome ? '' : '/'
    const courses = data.courses.map(([title, url, , category, art, status, image]) => ({
      title,
      url,
      category,
      art,
      status,
      image,
    }))
    const tracks = data.paths.map(([title, url, skills]) => ({ title, url, skills }))
    const groups = data.groups.filter((name) => courses.some((c) => c.category === name))
    for (const panel of [categories, popular, paths, more]) panel.replaceChildren()
    categories.parentElement.hidden = popular.parentElement.hidden = !courses.length
    paths.parentElement.hidden = !tracks.length
    if (courses.length) {
      courseMenu(categories, groups, courses, tracks, home)
      popularMenu(popular, groups, courses, home)
    }
    if (tracks.length) pathMenu(paths, tracks, onHome)
    moreMenu(more, home)
    if (active?.wrap.hidden) close()
  }
  return { render, close }
}
