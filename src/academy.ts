import {
  createElement,
  type IconNode,
  Search,
  LayoutGrid,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Play,
  Flame,
  Heart,
  X,
  Headset,
  Layers,
  Presentation,
  Award,
  ShieldCheck,
  Route,
  CirclePlay,
  CircleHelp,
  Phone,
  CodeXml,
  Monitor,
  Component,
  Database,
  GitBranch,
  Cpu,
  Server,
  Network,
  Bot,
  BookOpen,
  Palette,
  Braces,
  Gamepad2,
  Calculator,
  ChartColumn,
  Terminal,
  Globe,
  AppWindow,
  Laptop,
  Puzzle,
  MonitorPlay,
  FolderCode,
  Hexagon,
  SquareCode,
  ListChecks,
  Bell,
  UserRound,
  PanelsTopLeft,
  Waypoints,
  Sparkles,
  Binary,
  ClipboardCheck,
  SquareFunction,
  Check,
} from 'lucide'
import { defaultSite } from '../server/site-model.mjs'
import type { Course, Path } from './site-types'

const pick = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const fa = (n: number) => n.toLocaleString('fa-IR')
const icons: Record<string, IconNode> = {
  search: Search,
  grid: LayoutGrid,
  arrow: ArrowLeft,
  right: ArrowRight,
  up: ArrowUp,
  play: Play,
  flame: Flame,
  close: X,
  headset: Headset,
  layers: Layers,
  teacher: Presentation,
  award: Award,
  shield: ShieldCheck,
  route: Route,
  video: CirclePlay,
  question: CircleHelp,
  phone: Phone,
  spark: Sparkles,
  chart: ChartColumn,
  terminal: Terminal,
  user: UserRound,
}
function icon(shape: IconNode) {
  const svg = createElement(shape)
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('stroke-width', '1.65')
  return svg
}
function node<T extends keyof HTMLElementTagNameMap>(tag: T, text = '', name = '') {
  const el = document.createElement(tag)
  if (name) el.className = name
  if (text) el.textContent = text
  return el
}
function jump(href: string, text = '', style = '') {
  const a = node('a', text, style)
  a.href = href
  return a
}
function project(slug: string) {
  const a = jump('/?project=' + slug + '#projects')
  a.onclick = (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    window.dispatchEvent(new CustomEvent('p10-open-project', { detail: slug }))
  }
  return a
}
function navControls() {
  const up = pick('.up-float')
  const scroll = () => {
    up.hidden = scrollY < innerHeight
  }
  scroll()
  window.addEventListener('scroll', scroll, { passive: true })
  const help = pick<HTMLDialogElement>('#help-pop')
  pick('.help-float').onclick = () => help.showModal()
  for (const link of help.querySelectorAll('a,button'))
    link.addEventListener('click', () => help.close())
}
function tour() {
  const dialog = pick<HTMLDialogElement>('#learn-tour')
  const slides = Array.from(dialog.querySelectorAll('article'))
  const keys = dialog.querySelectorAll('button')
  const toggle = pick('.tour-toggle')
  let current = 0,
    timer = 0
  function pause() {
    window.clearTimeout(timer)
    timer = 0
    toggle.textContent = 'پخش'
  }
  function go(index: number, auto = false) {
    pause()
    current = index
    slides.forEach((s, i) => (s.hidden = i !== index))
    keys[1]!.disabled = index === 0
    keys[2]!.disabled = index === slides.length - 1
    pick('.tour-controls span').textContent = fa(index + 1) + ' از ' + fa(slides.length)
    if (auto && index < slides.length - 1) {
      toggle.textContent = 'توقف'
      timer = window.setTimeout(() => go(index + 1, true), 7000)
    } else if (index === slides.length - 1) toggle.textContent = 'از ابتدا'
  }
  pick('#tour-open').onclick = () => {
    go(0, !matchMedia('(prefers-reduced-motion:reduce)').matches)
    dialog.showModal()
  }
  keys[0]!.onclick = () => dialog.close()
  keys[1]!.onclick = () => go(current - 1)
  keys[2]!.onclick = () => go(current + 1)
  toggle.onclick = () => (timer ? pause() : go(current === slides.length - 1 ? 0 : current, true))
  dialog.onclose = pause
  for (const a of dialog.querySelectorAll('a')) {
    a.onclick = () => dialog.close()
    a.onfocus = pause
  }
  for (const d of [dialog, pick<HTMLDialogElement>('#help-pop')]) {
    d.onclick = (e) => {
      if (e.target !== d) return
      const r = d.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        d.close()
    }
  }
}
type Skill = [string, IconNode, string]
const cells: Skill[][] = [
  [
    ['وب‌سایت', Globe, '+portfolio'],
    ['مرورگر', AppWindow, 'web'],
    ['شرط و حلقه', Binary, 'python'],
    ['کدنویسی', CodeXml, '#playground'],
    ['طراحی وب', Palette, 'web'],
    ['رابط کاربری', Layers, 'frontend'],
    ['فرانت‌اند', Monitor, 'frontend'],
    ['داده‌کاوی', ChartColumn, 'ai'],
    ['هوش مصنوعی', Cpu, 'ai'],
  ],
  [
    ['شبکه', Network, 'backend'],
    ['سرور', Server, 'backend'],
    ['نمودار', ChartColumn, '+chart'],
    ['پایگاه داده', Database, 'backend'],
    ['پایتون', Binary, 'python'],
    ['جاوااسکریپت', Braces, 'frontend'],
    ['الگوریتم', Waypoints, '#playground'],
    ['یادگیری ماشین', Bot, 'ai'],
    ['ری‌اکت', Component, 'frontend'],
    ['گیت', GitBranch, 'tools'],
  ],
  [
    ['ترمینال', Terminal, 'tools'],
    ['توابع', SquareFunction, 'backend'],
    ['پروفایل', UserRound, '+profile'],
    ['ماشین‌حساب', Calculator, '+calculator'],
    ['بازی‌سازی', Gamepad2, '+guess'],
    ['حل مسئله', Puzzle, '+tic'],
    ['مدیریت پروژه', FolderCode, 'tools'],
    ['تمرین آنلاین', Laptop, '#playground'],
    ['مجله', BookOpen, '/magazine'],
  ],
]
function hive(paths: Path[]) {
  const available = new Set(paths.map((p) => p.slug))
  // Each smaller screen keeps a centered, staggered subset of topics.
  pick('#skills').replaceChildren(
    ...cells.map((row, i) => {
      const line = node('div', '', 'comb')
      for (const [j, [label, shape, target]] of row.entries()) {
        const link = target.startsWith('+')
          ? project(target.slice(1))
          : jump(
              target.startsWith('#') || target.startsWith('/')
                ? target
                : available.has(target)
                  ? '/paths/' + target
                  : '#projects',
            )
        const offset = Math.abs(j - (row.length - 1) / 2)
        if (offset > 2.5) link.classList.add('wide-cell')
        else if (offset > 1.5) link.classList.add('medium-cell')
        const hex = icon(Hexagon)
        hex.classList.add('shell')
        const main = i === 1 && j === 4
        if (main) link.classList.add('hot-cell')
        link.append(hex, main ? node('b', 'Py') : icon(shape), node('span', label))
        line.append(link)
      }
      return line
    }),
  )
}
const art: Record<string, [string, string]> = {
  python: ['پایتون', 'Python'],
  html: ['طراحی وب', 'HTML & CSS'],
  js: ['جاوااسکریپت', 'JavaScript'],
  react: ['ری‌اکت', 'React'],
  db: ['پایگاه داده', 'SQL'],
  git: ['کنترل نسخه', 'Git'],
}
function caption(picture: HTMLElement, key: string, type: string) {
  if (!art[key]) return
  const [name, lang] = art[key]
  const copy = node('span', '', 'art-caption')
  copy.append(node('small', type), node('b', name), node('span', lang))
  picture.append(copy)
}
function featured() {
  for (const [slug, key, title, summaryText] of [
    ['guess', 'python', 'بازی حدس عدد', 'با هر حدس به عدد مخفی نزدیک‌تر شو.'],
    ['calculator', 'js', 'ماشین‌حساب', 'دو عدد وارد کن و نتیجهٔ محاسبه رو ببین.'],
    ['portfolio', 'html', 'وب‌سایت شخصی', 'صفحهٔ نمونه‌کارت رو با رنگ دلخواهت بساز.'],
  ] as const) {
    const item = project(slug)
    const image = node('div', '', 'art ' + key)
    caption(image, key, 'پروژهٔ عملی')
    const summary = node('span', 'ویرایش و اجرا', 'spot-open')
    summary.prepend(icon(SquareCode))
    summary.append(icon(ArrowLeft))
    item.append(image, node('h3', title), node('p', summaryText), summary)
    pick('.spot-cards').append(item)
  }
}
const routeIcons: Record<string, IconNode> = {
  python: CodeXml,
  web: Palette,
  frontend: PanelsTopLeft,
  backend: Server,
  ai: Cpu,
  tools: GitBranch,
}
function decoratePaths(paths: Path[]) {
  hive(paths)
  const topics = pick('.topics')
  topics.replaceChildren()
  pick('#categories-grid').hidden = !paths.length
  for (const btn of document.querySelectorAll<HTMLElement>('.path-grid [data-track]')) {
    const p = paths.find((item) => item.slug === btn.dataset.code)
    if (!p) continue
    const shape = routeIcons[p.slug] || BookOpen
    const tile = jump('/paths/' + p.slug)
    tile.append(icon(shape), node('b', p.title), node('small', fa(p.steps.length) + ' گام آموزشی'))
    topics.append(tile)
    const card = node('div', '', 'map-card')
    btn.replaceWith(card)
    const mark = node('span', '', 'map-mark')
    mark.append(icon(shape))
    const steps = node('ol')
    p.steps.slice(0, 4).forEach(([title], i) => {
      const step = node('li', title)
      step.prepend(node('span', fa(i + 1)))
      steps.append(step)
    })
    const arrow = node('span', '', 'map-more')
    arrow.append(icon(ArrowLeft))
    const count = fa(p.steps.length) + ' گام آموزشی'
    btn.replaceChildren(document.createTextNode(p.title))
    card.append(mark, btn, node('small', count), node('p', p.summary), steps, arrow)
  }
}
export function decorateCatalog(paths: Path[], courses: Course[]) {
  decoratePaths(paths)
  for (const card of document.querySelectorAll<HTMLElement>('.catalog-grid article')) {
    const course = courses.find((c) => c.slug === card.dataset.code)
    if (!course) continue
    const picture = card.querySelector<HTMLElement>('.art')
    if (picture) caption(picture, course.art, 'دورهٔ آموزشی')
    const save = node('button', '', 'save-course')
    save.dataset.save = 'course:' + course.slug
    save.setAttribute('aria-label', 'ذخیرهٔ ' + course.title)
    save.setAttribute('aria-pressed', 'false')
    save.append(icon(Heart))
    const info = card.querySelector('.course-info')!
    const category = node('small', course.category, 'course-category')
    const details = card.querySelector<HTMLAnchorElement>('.detail')!
    const signup = card.querySelector<HTMLButtonElement>('[data-course]')!
    const open = course.status === 'open'
    signup.replaceChildren(icon(open ? ClipboardCheck : Bell), open ? 'درخواست ثبت‌نام' : 'خبرم کن')
    signup.setAttribute(
      'aria-label',
      (open ? 'درخواست ثبت‌نام ' : 'درخواست اطلاع از انتشار ') + course.title,
    )
    const heading = card.querySelector('h3')!
    const title = jump(details.getAttribute('href')!, course.title)
    heading.replaceChildren(title)
    const footer = node('div', '', 'card-actions')
    footer.append(details, signup)
    card.append(save, footer)
    card.insertBefore(category, info)
  }
  const stats: [number, string, IconNode][] = [
    [paths.length, 'مسیر یادگیری', Route],
    [paths.reduce((sum, p) => sum + p.steps.length, 0), 'گام آموزشی', ListChecks],
    [document.querySelectorAll('[data-project]').length, 'پروژهٔ تعاملی', SquareCode],
    [courses.length, 'دوره در فهرست', MonitorPlay],
  ]
  pick('.numbers').replaceChildren(
    ...stats.map(([count, title, symbol]) => {
      const block = node('div')
      block.append(icon(symbol), node('b', fa(count)), node('small', title))
      return block
    }),
  )
  window.dispatchEvent(new Event('p10-content-ready'))
}
export function bindAcademy() {
  document
    .querySelectorAll<HTMLElement>('[data-symbol]:empty')
    .forEach((el) => el.append(icon(icons[el.dataset.symbol!]!)))
  document.querySelectorAll('#ways li').forEach((el) => el.prepend(icon(Check)))
  navControls()
  tour()
  featured()
  const site = defaultSite()
  decorateCatalog(site.paths, site.courses)
}
