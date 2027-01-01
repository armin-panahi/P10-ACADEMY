// Shared by the static home page and the server-rendered catalog and magazine.
import { desktopNavigation } from './navigation.js'
import { academyFooter } from './footer.js'

const pick = (selector) => document.querySelector(selector)
const menu = pick('.menu')
const links = pick('#links')
const mobile = matchMedia('(max-width: 1030px)')
const desktop = desktopNavigation(links, mobile)
const footer = academyFooter(pick('.wide-footer'))
const browse = pick('#browse')
const categories = pick('#categories')
function showCategories(open) {
  categories.hidden = !open
  browse.setAttribute('aria-expanded', String(open))
}
function showMenu(open) {
  links.classList.toggle('open', open)
  menu.setAttribute('aria-expanded', String(open))
  if (!open) {
    showCategories(false)
    desktop.close()
  }
}
menu.onclick = (event) => {
  const open = !links.classList.contains('open')
  showMenu(open)
  // Keyboard activation should enter the navigation, skipping the adjacent logo.
  if (open && event.detail === 0) browse.focus()
}
browse.onclick = () => showCategories(categories.hidden)
function dismissMenus(e) {
  if (!(e.target instanceof Element)) return
  if (!e.target.closest('.nav-drop')) desktop.close()
  if (!e.target.closest('.course-menu')) showCategories(false)
  if (!e.target.closest('nav,.menu') || (e.type === 'click' && e.target.closest('a'))) showMenu(false)
}
document.addEventListener('click', dismissMenus)
document.addEventListener('focusin', dismissMenus)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  desktop.close(true)
  if (!categories.hidden) {
    showCategories(false)
    browse.focus()
  } else if (links.classList.contains('open')) {
    showMenu(false)
    menu.focus()
  }
})
function arrangeNavigation() {
  showMenu(false)
  const dock = pick('.dock')
  if (!dock) return
  const findButton = pick('#find')
  const entry = pick('[data-login]')
  if (mobile.matches) {
    dock.prepend(menu, findButton)
    dock.append(entry)
  } else {
    pick('.bar').prepend(menu)
    const actions = pick('.bar .actions')
    actions.prepend(entry)
    actions.append(findButton)
  }
}
mobile.addEventListener('change', arrangeNavigation)
arrangeNavigation()

const theme = pick('#theme')
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  theme.setAttribute('aria-pressed', String(dark))
  theme.title = dark ? 'روشن کردن صفحه' : 'تاریک کردن صفحه'
  pick('meta[name=theme-color]').content = dark ? '#192826' : '#ffffff'
}
applyTheme(document.documentElement.dataset.theme === 'dark')
theme.onclick = () => {
  applyTheme(document.documentElement.dataset.theme !== 'dark')
  try {
    localStorage.setItem('p10-public-theme', document.documentElement.dataset.theme)
  } catch {
    // Switching also works when the browser disallows persistent storage.
  }
}

const mast = pick('.mast')
function shrink() {
  mast.classList.toggle('scrolled', scrollY > 45)
}
window.addEventListener('scroll', shrink, { passive: true })
shrink()

const login = pick('#login'),
  finder = pick('#finder'),
  input = finder.querySelector('input')
for (const d of [login, finder]) {
  d.querySelector('.close').onclick = () => d.close()
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-member]')) d.close()
    if (e.target !== d) return
    const r = d.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close()
  })
}
pick('[data-login]').onclick = (e) => {
  if (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return
  e.preventDefault()
  login.showModal()
}
const onHome = !!pick('#courses')
const groupNames = ['دوره', 'مسیر', 'مقاله', 'آکادمی', 'پروژه']
const directory = pick('#directory')
let entries = []
function tag(name, value = '', type = '') {
  const e = document.createElement(name)
  e.textContent = value
  if (type) e.className = type
  return e
}
const normalize = (s) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[^\p{L}\p{N}]+/gu, '')
function list() {
  const words = input.value.split(/\s+/).map(normalize).filter(Boolean)
  const hits = entries.filter((item) => words.every((w) => item.key.includes(w)))
  const n = hits.length
  finder.querySelector('p').textContent = words.length
    ? n
      ? n.toLocaleString('fa-IR') + ' نتیجه'
      : 'موردی پیدا نشد. یک عبارت کوتاه‌تر امتحان کن.'
    : 'دسترسی سریع'
  finder.querySelector('.matches').replaceChildren(
    ...hits.slice(0, 40).map(({ title, url, group }) => {
      const a = tag('a', title)
      a.href = url
      a.append(tag('small', groupNames[group]))
      a.onclick = (e) => {
        finder.close()
        if (onHome && group === 4 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
          e.preventDefault()
          window.dispatchEvent(
            new CustomEvent('p10-open-project', { detail: new URL(a.href).searchParams.get('project') }),
          )
        }
      }
      return a
    }),
  )
}
function find(query = '') {
  if (document.querySelector('dialog[open]')) return
  showMenu(false)
  input.value = query
  list()
  finder.showModal()
  input.focus()
}
pick('#find').onclick = () => find()
const learnSearch = pick('#learn-search')
if (learnSearch) {
  learnSearch.onsubmit = (e) => {
    e.preventDefault()
    find(learnSearch.querySelector('input').value.trim())
  }
  for (const button of document.querySelectorAll('[data-query]')) {
    button.onclick = () => find(button.dataset.query)
  }
}
input.oninput = list
document.addEventListener('keydown', (e) => {
  if (
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === 'k' &&
    !document.querySelector('dialog[open]')
  ) {
    e.preventDefault()
    find()
  }
})
finder.onkeydown = (e) => {
  // A search field otherwise consumes the first Escape to erase the query.
  if (e.key === 'Escape' && !e.isComposing) {
    e.preventDefault()
    finder.close()
    return
  }
  const results = Array.from(finder.querySelectorAll('.matches a'))
  const pos = results.indexOf(document.activeElement)
  if (e.key === 'Enter' && document.activeElement === input) results[0]?.click()
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (e.key === 'ArrowUp' && pos <= 0) input.focus()
    else results[Math.min(results.length - 1, pos + (e.key === 'ArrowDown' ? 1 : -1))]?.focus()
  }
}
const artOrder = ['python', 'html', 'react', 'db', 'ai', 'git']
function populate(data) {
  const { courses, paths, articles, groups } = data
  desktop.render(data, onHome)
  footer(data.brand)
  const quick = [
    ['کلاس خصوصی', '/#private'],
    ['کدنویسی آنلاین', '/#playground'],
    ['پروژه‌های تعاملی', '/#projects'],
    ['مجلهٔ آموزشی', '/magazine'],
    ['دربارهٔ ما', '/about'],
    ['تماس با ما', '/contact'],
    ['سؤالات متداول', '/#faq'],
  ]
  const projects = [
    ['بازی حدس عدد', '/?project=guess#projects', 'پایتون python'],
    ['ماشین حساب', '/?project=calculator#projects', 'جاوااسکریپت javascript'],
    ['کارت پروفایل', '/?project=profile#projects', 'html css'],
    ['دوز دونفره', '/?project=tic#projects', 'جاوااسکریپت javascript'],
    ['وب‌سایت شخصی', '/?project=portfolio#projects', 'html css'],
    ['نمودار داده‌ها', '/?project=chart#projects', 'پایتون python'],
  ]
  entries = [courses, paths, articles, quick, projects].flatMap((set, group) =>
    set.map(([title, url, terms = '']) => ({
      title,
      url,
      group,
      key: normalize(title + ' ' + url + ' ' + terms + ' ' + groupNames[group]),
    })),
  )
  const column = (title) => {
    const el = tag('div')
    el.append(tag('strong', title))
    return el
  }
  const cats = column('دسته‌بندی دوره‌ها'),
    tracks = column('مسیرهای یادگیری')
  function entry(column, title, url, art) {
    const el = tag('a', title)
    const idx = artOrder.indexOf(art === 'js' ? 'react' : art)
    if (idx >= 0) el.prepend(tag('span', '', 'path-icon art-' + idx))
    el.href = url
    column.append(el)
    return el
  }
  for (const name of ['', ...groups]) {
    const art = courses.find((c) => c[3] === name)?.[4]
    const a = entry(
      cats,
      name || 'همهٔ دوره‌ها',
      onHome ? '#courses' : name ? '/?category=' + encodeURIComponent(name) + '#courses' : '/#courses',
      art,
    )
    a.dataset.filter = name
  }
  for (const [title, url, , , art] of paths) entry(tracks, title, url, art)
  const promo = tag('div', '', 'pick-path')
  const illustration = tag('img')
  illustration.src = '/buddy.webp'
  illustration.alt = ''
  promo.append(
    illustration,
    tag('b', 'نمی‌دونی از کجا شروع کنی؟'),
    tag('p', 'با چند سؤال کوتاه، مسیر مناسب خودت رو پیدا کن.'),
  )
  const guide = tag(onHome ? 'button' : 'a', 'کدوم مسیر مناسب منه؟', 'btn navy')
  if (onHome)
    guide.onclick = () => {
      showMenu(false)
      pick('#guide').click()
    }
  else guide.href = '/?guide=1#paths'
  promo.append(guide)
  categories.replaceChildren(cats, tracks, promo)
  tracks.hidden = !paths.length
  promo.hidden = !paths.length
  for (const a of document.querySelectorAll('a[href="#paths"],a[href="/#paths"]'))
    a.hidden = !paths.length
  const begin = pick('#begin')
  if (begin) {
    begin.hidden = false
    begin.href = paths.length ? '#paths' : '#projects'
  }
  if (finder.open) list()
}
if (directory) populate(JSON.parse(directory.textContent))
else {
  const groups = Array.from(document.querySelectorAll('[data-group]'))
    .map((e) => e.dataset.group)
    .filter(Boolean)
  const paths = Array.from(document.querySelectorAll('[data-track]')).map((el, i) => [
    el.textContent.trim(),
    '/paths/' + el.dataset.code,
    '',
    '',
    artOrder[i],
  ])
  const courses = Array.from(document.querySelectorAll('[data-category]')).map((el) => [
    el.querySelector('h3').textContent.trim(),
    '/courses/' + el.dataset.code,
    el.dataset.terms,
    el.dataset.category,
    el.querySelector('.art')?.classList[1],
  ])
  populate({ groups, paths, courses, articles: [] })
  window.addEventListener('p10-directory', (e) => populate(e.detail))
}
const motion = matchMedia('(prefers-reduced-motion: reduce)')
if (!motion.matches && 'IntersectionObserver' in window) {
  const watch = new IntersectionObserver(
    (items) =>
      items.forEach((item) => {
        if (item.isIntersecting) {
          item.target.animate(
            [
              { opacity: 0.6, transform: 'translateY(12px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 380, easing: 'ease-out' },
          )
          watch.unobserve(item.target)
        }
      }),
    { rootMargin: '0px 0px -15px 0px' },
  )
  document
    .querySelectorAll('.lesson,.lab,.catalog,.intro,.reading-grid')
    .forEach((el) => watch.observe(el))
}
