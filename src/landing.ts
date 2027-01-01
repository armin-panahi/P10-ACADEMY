import { bindHero } from './hero'
import { bindPersonal } from './personal'
import { bindProjects } from './projects/main'
import { populateHome } from './public-home'
import type { Site } from './site-types'
import { bindPlayground } from './playground'
import { bindRoadmap } from './roadmap'
import { bindAcademy, decorateCatalog } from './academy'
import { bindHomeBottom } from './home-bottom'
import './academy.css'
import './navigation.css'
import './footer.css'

// An installed copy from before the public site launched may still start at /.
const query = new URLSearchParams(location.search)
if (query.has('view')) {
  // Static hosts without the production rewrite must still open old student links.
  location.replace('/panel.html' + location.search + location.hash)
} else if (
  !location.hash &&
  !['apply', 'project', 'compare', 'guide'].some((key) => query.has(key)) &&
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
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[آأإ]/g, 'ا')
    .replace(/[^\p{L}\p{N}]+/gu, '')
const search = pick<HTMLInputElement>('#search')
const counts = new Intl.NumberFormat('fa-IR')
let group = ''
function render() {
  const keyword = normalize(search.value)
  let shown = 0
  for (const card of document.querySelectorAll<HTMLElement>('#courses [data-category]')) {
    const { category, terms } = card.dataset
    const text = normalize([card.querySelector('h3')!.textContent, category, terms].join(' '))
    card.hidden = Boolean(group && category !== group) || !text.includes(keyword)
    if (!card.hidden) shown++
  }
  pick('.empty').hidden = shown !== 0
  pick('#hits').textContent = counts.format(shown) + ' دوره'
  for (const item of document.querySelectorAll<HTMLButtonElement>('#courses [data-group]'))
    item.setAttribute('aria-pressed', String(item.dataset.group === group))
}
pick('#courses .filters').onclick = (e) => {
  const button = (e.target as Element).closest<HTMLButtonElement>('[data-group]')
  if (button) {
    group = button.dataset.group!
    render()
  }
}
pick('#links').addEventListener('click', (e) => {
  const link = (e.target as Element).closest<HTMLElement>('[data-filter], [data-catalog-filter]')
  if (link) {
    search.value = ''
    group = link.dataset.filter ?? link.dataset.catalogFilter ?? ''
    render()
  }
})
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

const signup = pick<HTMLDialogElement>('#signup')
const form = pick<HTMLFormElement>('#signup form')
const success = pick('#signup .success')
const course = pick<HTMLSelectElement>('#signup select[name=course]')
const alert = pick('#signup [role=alert]')
const send = pick<HTMLButtonElement>('#signup button[type=submit]')
let posting = false

for (const dialog of document.querySelectorAll<HTMLDialogElement>('#signup,#roadmap')) {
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
const privateClass = course.options[0]!.value
const consultation = course.options[1]!.value
const updateNotice = () => {
  const request =
    course.selectedIndex === 0 || !!course.selectedOptions[0]?.hasAttribute('data-path-option')
  const active = !!course.selectedOptions[0]?.hasAttribute('data-open')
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
  if (active) {
    pick('#signup-title').textContent = 'درخواست ثبت‌نام دوره'
    pick('#signup .explain').textContent =
      'مدرس برای هماهنگی ثبت‌نام و دسترسی به دوره باهات تماس می‌گیره.'
  }
  pick('#signup .notice').hidden = request || consult || active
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
document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-signup]')
  if (button) openRequest(button.hasAttribute('data-consult') ? consultation : button.dataset.course)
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
      course.value === consultation ||
      course.value.startsWith(privateClass) ||
      course.selectedOptions[0]?.hasAttribute('data-open')
        ? 'مدرس از طریق شماره‌ای که دادی باهات هماهنگ می‌کنه. هنوز کلاسی رزرو نشده.'
        : 'علاقه‌ات به این دوره ثبت شد. پرداخت یا رزروی انجام نشده.'
    const detail =
      course.value === consultation
        ? 'consult'
        : course.value.startsWith(privateClass)
          ? 'class'
          : 'course'
    window.dispatchEvent(new CustomEvent('p10-request', { detail }))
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
let published: Site | undefined
bindRoadmap(
  (path) => openRequest(privateClass, path),
  () => published?.paths,
)
async function loadWebsite() {
  try {
    if (navigator.onLine) {
      const reply = await fetch('/api/site?home=1', {
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(8500),
      })
      if (reply.ok) {
        const { site, revision } = await reply.json()
        if (revision !== 'new') {
          published = site
          populateHome(site)
          decorateCatalog(site.paths, site.courses)
          if (!site.categories.includes(group)) group = ''
          render()
        }
      }
    }
  } catch {
    // The built-in catalog also works with a slow or unavailable network.
  }
  if (query.has('category')) {
    const category = query.get('category')!
    if (
      Array.from(document.querySelectorAll<HTMLElement>('[data-group]')).some(
        (x) => x.dataset.group === category,
      )
    ) {
      group = category
      render()
    }
  }
  if (document.querySelector('dialog[open]')) return
  if (query.has('compare') && !pick('#paths').hidden && !pick('#compare-paths').hidden)
    return pick('#compare-paths').click()
  if (query.has('guide') && !pick('#paths').hidden) pick('#guide').click()
  const key = query.get('apply')
  if (!key) return
  if (key === 'consult') return openRequest(consultation)
  const [kind, slug] = key.split(':')
  if (kind === 'course') {
    const card = Array.from(document.querySelectorAll<HTMLElement>('[data-category]')).find(
      (el) => el.dataset.code === slug,
    )
    const title = card?.querySelector<HTMLElement>('[data-course]')?.dataset.course
    if (title) return openRequest(title)
  }
  if (kind === 'path') {
    const button = Array.from(document.querySelectorAll<HTMLElement>('[data-track]')).find(
      (el) => el.dataset.code === slug,
    )
    if (button) return openRequest(privateClass, button.textContent!.trim())
  }
}
bindHero()
bindPersonal()
bindProjects()
bindAcademy()
bindHomeBottom()
void loadWebsite()
bindPlayground()

const toggleLab = pick<HTMLButtonElement>('#open-lab')
const lab = pick('#advanced-lab')
const status = pick('#lab-status')
const initialLabel = toggleLab.textContent
let resumeExercise: ((id: string) => void) | undefined
let selectedExercise: string | undefined
async function showLab(id?: string) {
  selectedExercise = id
  if (toggleLab.disabled) return
  if (!resumeExercise) {
    toggleLab.disabled = true
    status.textContent = 'در حال بارگذاری محیط تمرین…'
    try {
      const { mountLab } = await import('./lab/main')
      resumeExercise = mountLab(lab)
      status.textContent = ''
    } catch {
      status.textContent = 'محیط تمرین باز نشد. اتصال اینترنت رو بررسی کن و دوباره تلاش کن.'
      return
    } finally {
      toggleLab.disabled = false
    }
  }
  lab.hidden = selectedExercise ? false : !lab.hidden
  toggleLab.setAttribute('aria-expanded', String(!lab.hidden))
  toggleLab.textContent = lab.hidden ? initialLabel : 'بستن محیط تمرین'
  if (!lab.hidden) {
    if (selectedExercise) resumeExercise?.(selectedExercise)
    toggleLab.scrollIntoView({ block: 'start' })
  }
}
toggleLab.onclick = () => void showLab()
window.addEventListener('p10-open-exercise', (event) => {
  const id = (event as CustomEvent).detail
  if (typeof id === 'string') void showLab(id)
})
