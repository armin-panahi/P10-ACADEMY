import { bindPlayground } from './playground'
import { bindRoadmap } from './roadmap'

// An installed copy from before the public site launched may still start at /.
const query = new URLSearchParams(location.search)
if (query.has('view')) {
  // Static hosts without the production rewrite must still open old student links.
  location.replace('/panel.html' + location.search + location.hash)
} else if (
  !location.hash &&
  (matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone)
) {
  location.replace('/?view=teacher')
} else if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Warm the same integrity-checked shell as the panels, after the public page loads.
  // Never queue contact details offline. Respect the browser's data saver preference.
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (!connection?.saveData) {
    const prepare = () => {
      if (navigator.onLine)
        void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
    }
    window.addEventListener('load', prepare, { once: true })
    window.addEventListener('online', prepare)
  }
}

const pick = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const menu = pick<HTMLButtonElement>('.menu')
const links = pick('nav')
const browse = pick<HTMLButtonElement>('#browse')
const categories = pick('#categories')
function showCategories(open: boolean) {
  categories.hidden = !open
  browse.setAttribute('aria-expanded', String(open))
}
function showMenu(open: boolean) {
  links.classList.toggle('open', open)
  menu.setAttribute('aria-expanded', String(open))
  if (!open) showCategories(false)
}
menu.onclick = (event) => {
  const open = !links.classList.contains('open')
  showMenu(open)
  // Keyboard activation should enter the navigation, skipping the adjacent logo.
  if (open && event.detail === 0) browse.focus()
}
browse.onclick = () => showCategories(categories.hidden)
function dismissMenus(e: Event) {
  if (!(e.target instanceof Element)) return
  if (!e.target.closest('.course-menu')) showCategories(false)
  if (!e.target.closest('nav,.menu') || (e.type === 'click' && e.target.closest('a'))) showMenu(false)
}
document.addEventListener('click', dismissMenus)
document.addEventListener('focusin', dismissMenus)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  if (!categories.hidden) {
    showCategories(false)
    browse.focus()
  } else if (links.classList.contains('open')) {
    showMenu(false)
    menu.focus()
  }
})
matchMedia('(max-width: 1030px)').addEventListener('change', () => showMenu(false))

const theme = pick('#theme')
function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  theme.setAttribute('aria-pressed', String(dark))
  theme.title = dark ? 'روشن کردن صفحه' : 'تاریک کردن صفحه'
  pick<HTMLMetaElement>('meta[name=theme-color]').content = dark ? '#10182b' : '#ffffff'
}
applyTheme(document.documentElement.dataset.theme === 'dark')
theme.onclick = () => {
  applyTheme(document.documentElement.dataset.theme !== 'dark')
  try {
    localStorage.setItem('p10-public-theme', document.documentElement.dataset.theme!)
  } catch {
    // Switching also works when the browser disallows persistent storage.
  }
}

const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[آأإ]/g, 'ا')
    .replace(/[^\p{L}\p{N}]+/gu, '')
const search = pick<HTMLInputElement>('#search')
const options = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-group]'))
const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-category]'))
const counts = new Intl.NumberFormat('fa-IR')
let group = ''
function render() {
  const keyword = normalize(search.value)
  let shown = 0
  for (const card of cards) {
    const { category, terms } = card.dataset
    const text = normalize([card.querySelector('h3')!.textContent, category, terms].join(' '))
    card.hidden = Boolean(group && category !== group) || !text.includes(keyword)
    if (!card.hidden) shown++
  }
  pick('.empty').hidden = shown !== 0
  pick('#hits').textContent = counts.format(shown) + ' دوره'
  for (const item of options) item.setAttribute('aria-pressed', String(item.dataset.group === group))
}
options.forEach((item) => {
  item.onclick = () => {
    group = item.dataset.group!
    render()
  }
})
for (const link of categories.querySelectorAll<HTMLAnchorElement>('[data-filter]')) {
  link.onclick = () => {
    search.value = ''
    group = link.dataset.filter || ''
    render()
  }
}
search.oninput = render
pick('#reset').onclick = () => {
  group = ''
  search.value = ''
  render()
  search.focus()
}
render()

// The demo intentionally uses static examples and never opens a student session.
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('#private [role=tab]'))
tabs.forEach((tab, index) => {
  tab.onclick = () => {
    for (const other of tabs) {
      const active = tab === other
      other.setAttribute('aria-selected', String(active))
      other.tabIndex = active ? 0 : -1
      document.getElementById(other.getAttribute('aria-controls')!)!.hidden = !active
    }
  }
  tab.onkeydown = (event) => {
    const next = { ArrowRight: index - 1, ArrowLeft: index + 1, Home: 0, End: tabs.length - 1 }[
      event.key
    ]
    if (next === undefined) return
    event.preventDefault()
    const target = tabs[(next + tabs.length) % tabs.length]!
    target.focus()
    target.click()
  }
})

const login = pick<HTMLDialogElement>('#login')
const signup = pick<HTMLDialogElement>('#signup')
const form = pick<HTMLFormElement>('#signup form')
const success = pick('#signup .success')
const course = pick<HTMLSelectElement>('#signup select[name=course]')
const alert = pick('#signup [role=alert]')
const send = pick<HTMLButtonElement>('#signup button[type=submit]')
let posting = false

for (const dialog of document.querySelectorAll('dialog')) {
  const close = () => {
    if (!posting) dialog.close()
  }
  dialog.querySelector<HTMLButtonElement>('.close')!.onclick = close
  dialog.oncancel = (e) => {
    if (posting) e.preventDefault()
  }
  dialog.onclick = (e) => {
    if (e.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      close()
  }
}
pick('[data-login]').onclick = (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  login.showModal()
}
const privateClass = course.options[0]!.value
const consultation = course.options[1]!.value
const updateNotice = () => {
  const request = course.value.startsWith(privateClass)
  const consult = course.value === consultation
  pick('#signup-title').textContent = request
    ? 'درخواست کلاس خصوصی'
    : consult
      ? 'درخواست مشاوره'
      : 'اطلاع از انتشار دوره'
  pick('#signup .explain').textContent = request
    ? 'مدرس برای هماهنگی سطح، زمان و شهریه باهات تماس می‌گیره. ورود به پنل با کد اختصاصی مدرس انجام می‌شه.'
    : consult
      ? 'شماره‌ات رو بگذار تا مدرس برای انتخاب مسیر و هماهنگی کلاس باهات تماس بگیره.'
      : 'برای پیگیری خبر انتشار، نام و شمارهٔ تماس رو وارد کن.'
  pick('#signup .notice').hidden = request || consult
}
course.onchange = updateNotice
success.querySelector('button')!.onclick = () => signup.close()
function openRequest(topic = privateClass, path?: string) {
  form.hidden = false
  success.hidden = alert.hidden = true
  course.querySelector('[data-path-option]')?.remove()
  if (path) {
    topic = privateClass + ' · ' + path
    const option = new Option(topic)
    option.dataset.pathOption = ''
    course.add(option, 2)
  }
  course.value = topic
  updateNotice()
  signup.showModal()
  signup.scrollTop = 0
}
document.querySelectorAll<HTMLButtonElement>('[data-signup]').forEach((button) => {
  button.onclick = () =>
    openRequest(button.hasAttribute('data-consult') ? consultation : button.dataset.course)
})
function warn(message: string) {
  alert.textContent = message
  alert.hidden = false
  alert.scrollIntoView({ block: 'nearest' })
}
form.onsubmit = async (e) => {
  e.preventDefault()
  if (posting) return
  alert.hidden = true
  const body = Object.fromEntries(new FormData(form)) as Record<string, string>
  if (!/\p{L}.*\p{L}/u.test(body.name!)) return warn('نام و نام خانوادگی را کامل بنویس.')
  const phone = body
    .phone!.replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) & 15))
    .replace(/[ ()-]/g, '')
  if (!/^(?:0|(?:\+|00)?98)?9\d{9}$/.test(phone))
    return warn('شمارهٔ همراه را با ۰۹ و یازده رقم وارد کن.')
  if (!navigator.onLine) return warn('برای ثبت درخواست، اول به اینترنت وصل شو.')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  const label = send.firstChild!
  const original = label.textContent
  posting = true
  form.setAttribute('aria-busy', 'true')
  label.textContent = 'در حال ارسال…'
  const controls = Array.from(
    signup.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(
      'input,button,select',
    ),
  )
  controls.forEach((c) => (c.disabled = true))
  try {
    const res = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (res.status === 429) return warn('درخواست‌های زیادی ثبت شده. چند دقیقهٔ دیگر دوباره امتحان کن.')
    if (res.status === 400) return warn('نام و شمارهٔ همراه را بررسی کن و دوباره بفرست.')
    if (!res.ok || (await res.json()).ok !== true) throw new Error('registration')
    pick('#signup .success p').textContent =
      course.value === consultation || course.value.startsWith(privateClass)
        ? 'مدرس از طریق شماره‌ای که دادی باهات هماهنگ می‌کنه. هنوز کلاسی رزرو نشده.'
        : 'علاقه‌ات به این دوره ثبت شد. پرداخت یا رزروی انجام نشده.'
    form.reset()
    form.hidden = true
    success.hidden = false
    success.focus()
  } catch {
    warn('ثبت درخواست تأیید نشد. اتصال اینترنت را بررسی کن و دوباره بفرست.')
  } finally {
    clearTimeout(timeout)
    posting = false
    form.removeAttribute('aria-busy')
    label.textContent = original
    controls.forEach((c) => (c.disabled = false))
  }
}
bindRoadmap((path) => openRequest(privateClass, path))
bindPlayground()
