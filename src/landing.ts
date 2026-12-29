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
function showMenu(open: boolean) {
  links.classList.toggle('open', open)
  menu.setAttribute('aria-expanded', String(open))
}
menu.onclick = () => showMenu(!links.classList.contains('open'))
document.addEventListener('click', (e) => {
  if (!menu.contains(e.target as Node)) showMenu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && links.classList.contains('open')) {
    showMenu(false)
    menu.focus()
  }
})
document.addEventListener('focusin', (e) => {
  if (!(e.target as HTMLElement).closest('.bar')) showMenu(false)
})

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
search.oninput = render
pick('#reset').onclick = () => {
  group = ''
  search.value = ''
  render()
  search.focus()
}
render()

const login = pick<HTMLDialogElement>('#login')
const signup = pick<HTMLDialogElement>('#signup')
const form = pick<HTMLFormElement>('#signup form')
const success = pick('.success')
const course = pick<HTMLSelectElement>('select[name=course]')
const alert = pick('#signup [role=alert]')
const send = pick<HTMLButtonElement>('button[type=submit]')
let posting = false

for (const dialog of [login, signup]) {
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
const updateNotice = () => {
  pick('.notice').hidden = course.selectedIndex === 0
}
course.onchange = updateNotice
success.querySelector('button')!.onclick = () => signup.close()
document.querySelectorAll<HTMLButtonElement>('[data-signup]').forEach((button) => {
  button.onclick = () => {
    form.hidden = false
    success.hidden = alert.hidden = true
    if (button.dataset.course) course.value = button.dataset.course
    else course.selectedIndex = 0
    updateNotice()
    signup.showModal()
  }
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
