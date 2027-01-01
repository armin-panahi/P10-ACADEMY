import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  BookmarkCheck,
  ChevronDown,
  CodeXml,
  GraduationCap,
  Headset,
  Laptop,
  MessagesSquare,
  NotebookPen,
  PanelsTopLeft,
  Quote,
  UserRound,
  UserRoundCheck,
  createElement,
  type IconNode,
} from 'lucide'
import './home-bottom.css'

function el<T extends keyof HTMLElementTagNameMap>(tag: T, className = '', label = '') {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (label) node.textContent = label
  return node
}

function icon(shape: IconNode) {
  return createElement(shape, { 'aria-hidden': 'true', 'stroke-width': 1.7 })
}

function link(href: string, label: string, className = '') {
  const anchor = el('a', className, label)
  anchor.href = href
  return anchor
}

function label(shape: IconNode, text: string) {
  const small = el('span', 'end-label', text)
  small.prepend(icon(shape))
  return small
}

function heading(target: HTMLElement, title: string, accent: string, rest: string) {
  target.replaceChildren(title, el('span', 'end-accent', accent), rest)
}

function buildFaq(faq: HTMLElement) {
  const side = el('div', 'faq-side')
  const title = faq.querySelector('h2')!
  side.append(label(MessagesSquare, title.textContent || 'سؤالات متداول'), title)
  heading(title, 'پاسخ ', 'سؤال‌های رایج', ' شما')
  side.append(el('p', '', 'جواب سؤالت رو پیدا نکردی؟ برای انتخاب مسیر و هماهنگی کلاس با مدرس صحبت کن.'))
  const support = el('div', 'faq-support')
  const actions = el('div', 'end-actions')
  const consult = el('button', 'end-action', 'درخواست مشاوره')
  consult.type = 'button'
  consult.dataset.signup = ''
  consult.dataset.consult = ''
  actions.append(consult, link('/contact', 'تماس با ما', 'end-action subtle'))
  support.append(icon(Headset), el('strong', '', 'راهنمایی پیش از ثبت‌نام'), actions)
  side.append(support)
  const questions = el('div', 'faq-questions')
  const details = faq.querySelectorAll('details')
  for (const detail of details) {
    detail.querySelector('summary')!.append(icon(ChevronDown))
    questions.append(detail)
  }
  if (details[0]) details[0].open = true
  faq.append(side, questions)
}

function buildInvitation(about: HTMLElement) {
  const pair = el('div', 'end-pair')
  about.before(pair)
  const account = el('section')
  const heading = el('h2', '', 'یادگیری رو از همون‌جا ادامه بده')
  const action = el('button', 'end-action')
  action.type = 'button'
  action.dataset.member = ''
  const name = el('span', '', 'ورود و ثبت‌نام')
  name.dataset.memberLabel = ''
  action.append(icon(UserRound), name)
  const actions = el('div', 'end-actions')
  actions.append(action, link('/?view=student', 'پنل دانش‌آموز', 'end-action subtle'))
  account.append(
    icon(BookmarkCheck),
    heading,
    el('p', '', 'دوره‌های مورد علاقه‌ات رو ذخیره کن و تمرین‌ها و پیشرفتت رو توی حسابت ببین.'),
    actions,
  )
  about.prepend(icon(GraduationCap))
  const request = about.querySelector('button')!
  request.className = 'end-action'
  const classActions = el('div', 'end-actions')
  classActions.append(request, link('/about', 'بیشتر دربارهٔ ما', 'end-action subtle'))
  about.append(classActions)
  pair.append(account, about)
}

function buildFooter(footer: HTMLElement) {
  footer.classList.add('end-footer')
  const columns = footer.querySelector<HTMLElement>('.columns')!
  const brand = columns.querySelector('img')!
  if (brand.getAttribute('src') === '/p10-logo-reverse.svg') {
    const light = brand.cloneNode() as HTMLImageElement
    light.className = 'light-logo'
    light.src = '/p10-logo.svg'
    brand.className = 'dark-logo'
    brand.before(light)
  }
  const panel = el('div', 'wrap end-panel')
  const top = link('#top', 'بازگشت به بالا', 'end-top')
  top.prepend(icon(ArrowUp))
  const perks = el('div', 'end-perks')
  for (const [symbol, title, text, url] of [
    [Headset, 'کلاس خصوصی', 'با راهنمایی مدرس', '#private'],
    [CodeXml, 'کدنویسی آنلاین', 'بدون نصب نرم‌افزار', '#playground'],
    [Laptop, 'پروژه‌های تعاملی', 'ویرایش و اجرای کد', '#projects'],
    [NotebookPen, 'پنل دانش‌آموز', 'پیگیری جلسه‌ها و تکالیف', '/?view=student'],
  ] as const) {
    const item = link(url, '')
    item.append(icon(symbol), el('strong', '', title), el('span', '', text))
    perks.append(item)
  }
  columns.classList.remove('wrap')
  columns.before(panel)
  panel.append(top, perks, columns)
  const policies = footer.querySelector('.policies')!
  const credit = el('span', '', 'پی‌تن آکادمی')
  policies.prepend(credit)
  return () => {
    credit.textContent =
      document.querySelector('#about h2')!.textContent?.replace(/^دربارهٔ\s+/, '') || ''
  }
}

const sections: Record<string, [IconNode, string, string, string, string]> = {
  مدرس‌ها: [GraduationCap, 'teachers', 'با ', 'مدرس‌های آکادمی', ' آشنا شو'],
  'پروژه‌های دانش‌آموزان': [PanelsTopLeft, 'work', 'پروژه‌های ', 'دانش‌آموزان', ''],
  'نظر دانش‌آموزان و والدین': [MessagesSquare, 'voices', 'از ', 'تجربه‌شون', ' می‌گن'],
}

function decoratePublished(people: HTMLElement, latest: HTMLElement) {
  for (const title of people.querySelectorAll('h2')) {
    const source = title.textContent!
    const grid = title.nextElementSibling
    const section = sections[source]
    if (!grid || !section || grid.hasAttribute('data-section')) continue
    const [shape, kind, first, accent, last] = section
    grid.setAttribute('data-section', kind)
    title.before(label(shape, source))
    heading(title, first, accent, last)
    for (const card of grid.children) {
      if (kind === 'voices') card.prepend(icon(Quote))
      if (kind === 'teachers' && !card.querySelector('img')) card.prepend(icon(UserRoundCheck))
    }
  }
  for (const article of latest.querySelectorAll('.news > a')) {
    if (article.querySelector('.story-link')) continue
    const copy = el('div', 'story-copy')
    copy.append(...article.querySelectorAll('small, h3, p'))
    const arrow = el('span', 'story-link')
    arrow.append(icon(ArrowLeft))
    article.append(copy, arrow)
  }
}

export function bindHomeBottom() {
  const people = document.getElementById('people')!
  const latest = document.getElementById('latest')!
  latest.before(people)
  const title = latest.querySelector('h2')!
  const headline = el('div')
  title.before(headline)
  headline.append(label(BookOpen, 'مجلهٔ آموزشی'), title)
  heading(title, 'آخرین ', 'مقاله‌های', ' آموزشی')
  latest.querySelector('.path-head a')!.append(icon(ArrowLeft))
  buildFaq(document.getElementById('faq')!)
  const about = document.getElementById('about')!
  about.parentElement!.append(about)
  buildInvitation(about)
  const syncBrand = buildFooter(document.querySelector('.hub-foot')!)
  const refresh = () => {
    decoratePublished(people, latest)
    syncBrand()
  }
  refresh()
  window.addEventListener('p10-content-ready', refresh)
  window.addEventListener('p10-directory', refresh)
}
