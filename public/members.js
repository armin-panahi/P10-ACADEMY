// The only browser storage for registered users is a session hint.
// Phone, profile and account history stay out of local/offline storage.
const hint = 'p10-member-present'
const guestKey = 'p10-path-checks'
const fa = (n) => Number(n).toLocaleString('fa-IR')
const latin = (s) => s.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 15))
const normalizePhone = (value) =>
  latin(value)
    .replace(/[ ()-]/g, '')
    .replace(/^(?:(?:\+|00)?98)?(?=9\d{9}$)/, '0')
const labels = new WeakMap()
const pendingSteps = new Map()
let member = null
let guest = {}
let dialog, content, status, heading, toast, noticeTimer
let queue = Promise.resolve()
let pendingSave = ''
let tab = 'courses'
let loading
let generation = 0

function storage(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key)
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
function readLocal() {
  try {
    const value = JSON.parse(storage(guestKey) || '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) guest = value
  } catch {
    guest = {}
  }
}
readLocal()
function node(tag, text = '', cls = '') {
  const element = document.createElement(tag)
  if (text) element.textContent = text
  if (cls) element.className = cls
  return element
}
function button(text, run, cls = '') {
  const b = node('button', text, cls)
  b.type = 'button'
  b.onclick = run
  return b
}
function notice(message) {
  if (dialog?.open) {
    status.textContent = message
    status.scrollIntoView({ block: 'nearest' })
    return
  }
  if (!toast) {
    toast = node('p', '', 'member-toast')
    toast.setAttribute('role', 'status')
    document.body.append(toast)
  }
  toast.textContent = message
  toast.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (toast.hidden = true), 4500)
}
function updateLabels() {
  const join = document.querySelector('[data-login] .join-label')
  if (join) join.hidden = !!member
  for (const label of document.querySelectorAll('[data-member-label]')) {
    if (!labels.has(label)) labels.set(label, label.textContent)
    const value = member ? 'حساب من' : labels.get(label)
    if (label.textContent !== value) label.textContent = value
  }
  for (const button of document.querySelectorAll('[data-save]')) {
    const yes = member?.saved.some((x) => x.key === button.dataset.save) || false
    button.setAttribute('aria-pressed', String(yes))
    const label = button.querySelector('[data-save-label]')
    if (label) {
      if (!labels.has(label)) labels.set(label, label.textContent)
      const value = yes ? 'ذخیره شد' : labels.get(label) || 'ذخیره'
      if (label.textContent !== value) label.textContent = value
    }
  }
  for (const box of document.querySelectorAll('input[data-progress]')) {
    const key = box.dataset.progress
    const steps = member ? member.paths.find((x) => x.key === key)?.steps : guest[key]
    const id = member ? Number(box.dataset.step) : guestStep(box)
    box.checked = pendingSteps.get(box)?.done ?? (Array.isArray(steps) && steps.includes(id))
  }
  window.dispatchEvent(new CustomEvent('p10-progress-change'))
}
const stepTitle = (box) => box.labels?.[0]?.querySelector('b')?.textContent
function guestStep(box) {
  const title = stepTitle(box)
  if (!title) return Number(box.dataset.step)
  let ordinal = 0
  for (const item of document.querySelectorAll('input[data-progress]')) {
    if (item === box) break
    if (item.dataset.progress === box.dataset.progress && stepTitle(item) === title) ordinal++
  }
  return JSON.stringify([title, ordinal])
}
// Send a narrow, transient view to the homepage. Never send a phone number,
// profile or full activity log to the UI event bus or persistent storage.
function showLearning() {
  if (!document.querySelector('#personal')) return
  const welcome = document.querySelector('#welcome')
  if (welcome) {
    const first = member?.name.trim().split(/\s+/)[0]
    welcome.textContent = member ? (first ? 'سلام ' + first + '، خوش برگشتی!' : 'سلام، خوش برگشتی!') : ''
    welcome.hidden = !member
  }
  let detail = null
  if (member) {
    const latest = member.paths[0]
    const path = latest || member.saved.find((x) => x.key.startsWith('path:'))
    detail = {
      study: member.study && { ...member.study },
      path: path && {
        key: path.key,
        title: path.title,
        total: latest?.total,
        done: latest?.steps.length,
      },
      courses: member.saved
        .filter((x) => x.key.startsWith('course:'))
        .map(({ key, title }) => ({ key, title })),
      attempts: member.history.map(({ id, points }) => ({ id, solved: points > 0 })),
    }
  }
  window.dispatchEvent(new CustomEvent('p10-learning', { detail }))
}
window.addEventListener('p10-learning-ready', showLearning)
function identity(user, signedIn = false) {
  member = user
  if (!user) storage(hint, null)
  else if (signedIn || !storage(hint)) storage(hint, crypto.randomUUID())
  updateLabels()
  showLearning()
}
function clearView() {
  generation++
  loading = undefined
  member = null
  pendingSave = ''
  pendingSteps.clear()
  dialog?.close()
  content?.replaceChildren()
  if (toast) toast.hidden = true
  updateLabels()
  showLearning()
}
const errors = {
  wrong_code: 'کد پذیرفته نشد. درستی شماره و کد ۶ رقمی و مهلت ورود رو بررسی کن.',
  invalid_data: 'اطلاعات رو بررسی کن. اگر صفحه تغییر کرده، دوباره بازش کن.',
  rate_limit: 'تعداد درخواست‌ها زیاده. کمی بعد دوباره امتحان کن.',
  delivery_failed: 'ارسال کد تأیید نشد. دوباره تلاش کن.',
  unauthorized: 'زمان ورودت تموم شده. دوباره وارد شو.',
}
async function request(data) {
  if (!navigator.onLine) throw new Error('برای استفاده از حساب به اینترنت وصل شو.')
  const started = generation
  let response, value
  try {
    response = await fetch('/api/member', {
      method: data ? 'POST' : 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      headers: data ? { 'Content-Type': 'application/json' } : {},
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(18000),
    })
    value = await response.json()
  } catch {
    throw new Error('ارتباط با آکادمی برقرار نشد. دوباره تلاش کن.')
  }
  if (started !== generation) throw new Error('وضعیت ورود تغییر کرده. دوباره تلاش کن.')
  if (response.status === 401) {
    identity(null)
    dialog?.close()
  }
  if (!response.ok)
    throw new Error(errors[value.error] || 'درخواست انجام نشد. کمی بعد دوباره امتحان کن.')
  return value
}
async function load() {
  const before = member?.phone
  const data = await request()
  identity(data.member)
  if (dialog?.open && before && before !== member?.phone) dialog.close()
}
function restore() {
  if (!storage(hint) || !navigator.onLine || loading) return
  const started = generation
  loading = load()
    .catch(() => {})
    .finally(() => {
      if (started === generation) loading = undefined
    })
}
function action(work) {
  const started = generation
  queue = queue.then(() => started === generation && run(work, started))
  return queue
}
async function run(work, started) {
  if (dialog?.open) {
    status.textContent = 'در حال انجام…'
    dialog.setAttribute('aria-busy', 'true')
  }
  try {
    if (loading) await loading
    if (started !== generation) return
    if (status) status.textContent = ''
    await work()
  } catch (e) {
    if (started === generation) notice(e.message || 'درخواست انجام نشد.')
  } finally {
    dialog?.removeAttribute('aria-busy')
  }
}
async function change(data) {
  const response = await request(data)
  identity(response.member, data.action === 'verify')
}
function shell(title) {
  if (!dialog) {
    dialog = node('dialog', '', 'public-member')
    dialog.dir = 'rtl'
    dialog.setAttribute('aria-labelledby', 'member-heading')
    dialog.addEventListener(
      'submit',
      (e) => {
        if (!dialog.hasAttribute('aria-busy')) return
        e.preventDefault()
        e.stopPropagation()
      },
      true,
    )
    const close = button('×', () => dialog.close(), 'm-close')
    close.setAttribute('aria-label', 'بستن حساب')
    heading = node('h2')
    heading.id = 'member-heading'
    heading.tabIndex = -1
    const top = node('div', '', 'm-title')
    top.append(heading, close)
    content = node('div', '', 'm-content')
    status = node('p', '', 'm-status')
    status.setAttribute('role', 'status')
    dialog.append(top, content, status)
    document.body.append(dialog)
    dialog.onclose = () => {
      if (dialog.open) return
      content.replaceChildren()
      pendingSave = ''
      status.textContent = ''
    }
  }
  if (toast) toast.hidden = true
  heading.textContent = title
  content.replaceChildren()
  status.textContent = ''
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  heading.focus({ preventScroll: true })
}
function field(name, type, label, autocomplete, max) {
  const wrapper = node('label', label)
  const input = node('input')
  input.type = type
  input.name = name
  input.autocomplete = autocomplete
  input.dir = type === 'tel' ? 'ltr' : 'rtl'
  input.maxLength = max
  input.required = true
  wrapper.append(input)
  content.append(wrapper)
  return wrapper
}
function submitButton(text) {
  const b = node('button', text, 'm-primary')
  b.type = 'submit'
  return b
}
let manual = false
function signin(phone = '', delivery = '') {
  shell('ورود و عضویت در آکادمی')
  const form = node('form')
  const tel = field('phone', 'tel', 'شمارهٔ همراه', 'tel', 32)
  const value = tel.querySelector('input')
  value.placeholder = '0912 345 6789'
  value.value = phone
  if (!delivery) {
    content.append(
      node('p', 'برای ذخیرهٔ دوره‌ها، مسیرها و تمرین‌ها وارد شو. با اولین ورود حسابت ساخته می‌شه.'),
      node(
        'p',
        manual
          ? 'فعلاً ارسال پیامک نداریم. مدرس بعد از بررسی درخواست با همین شماره تماس می‌گیره و کد رو بهت می‌ده.'
          : 'کد ورود به شمارهٔ همراهت پیامک می‌شه.',
        'm-note',
      ),
    )
    form.append(
      tel,
      node(
        'p',
        'اگر زیر ۱۸ سالی، با کمک والدین و با شمارهٔ اون‌ها ادامه بده. ورود به پنل خصوصی دانش‌آموز جداست.',
        'm-note',
      ),
      submitButton('درخواست کد ورود'),
    )
    form.onsubmit = (e) => {
      e.preventDefault()
      const number = normalizePhone(value.value)
      if (!/^09\d{9}$/.test(number)) return notice('شمارهٔ همراه رو با ۰۹ و یازده رقم وارد کن.')
      action(async () => {
        const result = await request({ action: 'start', phone: number })
        if (dialog.open) signin(number, result.delivery)
      })
    }
    const resume = button(
      'قبلاً کد گرفتم',
      () => {
        const phone = normalizePhone(value.value)
        if (!/^09\d{9}$/.test(phone)) return notice('اول شمارهٔ همراه رو با ۰۹ وارد کن.')
        signin(phone, 'resume')
      },
      'm-link',
    )
    form.append(resume)
  } else {
    value.readOnly = true
    const verify = field('code', 'tel', 'کد یک‌بارمصرف', 'one-time-code', 6)
    const code = verify.querySelector('input')
    code.inputMode = 'numeric'
    form.append(
      tel,
      node(
        'p',
        delivery === 'teacher'
          ? 'درخواست به مدرس رسید. فعلاً پیامک خودکار نداریم. مدرس بعد از بررسی شماره، کد رو مستقیماً بهت می‌ده. کد از زمان صدور ۵ دقیقه اعتبار داره. بعداً هم می‌تونی از «قبلاً کد گرفتم» وارد بشی.'
          : delivery === 'sms'
            ? 'کد پیامکی رو تا ۵ دقیقه پس از صدور وارد کن.'
            : 'کدی که برای همین شماره گرفتی رو وارد کن.',
        'm-note',
      ),
      verify,
      submitButton('تأیید کد و ورود'),
      button('تغییر شماره یا دریافت دوباره', () => signin(phone), 'm-link'),
    )
    form.onsubmit = (e) => {
      e.preventDefault()
      const digits = latin(code.value.trim())
      if (!/^\d{6}$/.test(digits)) return notice('کد ورود باید ۶ رقم باشه.')
      action(async () => {
        await change({ action: 'verify', phone, code: digits })
        if (!dialog.open) return
        const save = pendingSave
        pendingSave = ''
        tab = member.name ? 'courses' : 'profile'
        profile()
        if (save) {
          await change({ action: 'save', key: save, saved: true })
          tab = 'favorites'
          profile()
          notice('در علاقه‌مندی‌هات ذخیره شد.')
        }
      })
    }
  }
  content.append(form)
  const terms = node('a', 'حریم خصوصی')
  terms.href = '/privacy'
  content.append(terms)
}
function itemLink(item) {
  const [type, slug] = item.key.split(':')
  const a = node('a', item.title)
  a.href =
    '/' +
    { path: 'paths', course: 'courses', article: 'magazine' }[type] +
    '/' +
    encodeURIComponent(slug)
  return a
}
function listItems(panel) {
  const favorites = member.saved.filter((x) => tab === 'favorites' || x.key.startsWith('course:'))
  if (tab === 'courses')
    panel.append(
      node('p', 'دوره‌هایی که ذخیره کردی اینجا هستن. این فهرست به معنی ثبت‌نام قطعی نیست.', 'm-note'),
    )
  if (!favorites.length)
    panel.append(
      node(
        'p',
        tab === 'courses'
          ? 'هنوز دوره‌ای ذخیره نکردی.'
          : 'از صفحهٔ دوره، مقاله یا مسیر، گزینهٔ ذخیره رو انتخاب کن.',
      ),
    )
  for (const item of favorites) {
    const row = node('div', '', 'm-row')
    row.append(
      itemLink(item),
      button(
        'حذف از فهرست',
        () =>
          action(async () => {
            await change({ action: 'save', key: item.key, saved: false })
            profile()
          }),
        'm-link',
      ),
    )
    panel.append(row)
  }
}
function pathList(panel) {
  const paths = member.paths.slice()
  for (const saved of member.saved)
    if (saved.key.startsWith('path:') && !paths.some((p) => p.key === saved.key)) paths.push(saved)
  if (!paths.length) panel.append(node('p', 'از صفحهٔ مسیر یک مرحله رو علامت بزن یا مسیر رو ذخیره کن.'))
  for (const path of paths) {
    const row = node('div', '', 'm-row')
    row.append(itemLink(path))
    if (path.steps) row.append(node('span', fa(path.steps.length) + ' از ' + fa(path.total) + ' مرحله'))
    panel.append(row)
  }
}
function practices(panel) {
  const history = member.history
  const best = new Map()
  for (const x of history) if (x.points > 0) best.set(x.id, Math.max(best.get(x.id) || 0, x.points))
  const score = [...best.values()].reduce((a, b) => a + b, 0)
  const badges = []
  if (best.size) badges.push('اولین تمرین')
  if (best.size >= 3) badges.push('کاوشگر')
  if (member.paths.some((p) => p.steps.length === p.total)) badges.push('پایان یک مسیر')
  panel.append(node('strong', fa(score) + ' امتیاز از ' + fa(best.size) + ' تمرین موفق'))
  if (badges.length) panel.append(node('p', 'نشان‌ها · ' + badges.join('، '), 'm-note'))
  panel.append(
    node('p', 'تا ۱۰۰ اجرای اخیر ثبت می‌شه و بهترین امتیاز هر تمرین در این فهرست به حساب می‌آد.'),
  )
  const format = new Intl.DateTimeFormat('fa-IR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Tehran',
  })
  for (const x of history) {
    const row = node('div', '', 'm-row')
    row.append(
      node('strong', x.title),
      node('span', fa(x.points) + ' امتیاز · ' + format.format(x.time)),
    )
    panel.append(row)
  }
}
function settings(panel) {
  const form = node('form')
  const label = field('name', 'text', 'نام نمایشی', 'nickname', 80)
  const input = label.querySelector('input')
  input.value = member.name
  input.minLength = 2
  form.append(
    node('p', 'شمارهٔ همراه تأییدشده'),
    node('bdi', member.phone),
    label,
    submitButton('ذخیرهٔ نام'),
  )
  form.onsubmit = (e) => {
    e.preventDefault()
    const name = input.value.trim()
    action(async () => {
      await change({ action: 'profile', name })
      profile()
      notice('نام نمایشی ثبت شد.')
    })
  }
  panel.append(form)
}
function profile() {
  if (!dialog?.open || !member) return
  shell('حساب من')
  if (member.name) content.append(node('strong', member.name))
  const tabs = node('div', '', 'm-tabs')
  for (const [id, title] of [
    ['courses', 'دوره‌های من'],
    ['favorites', 'علاقه‌مندی‌ها'],
    ['paths', 'مسیرها'],
    ['practice', 'تمرین و نشان‌ها'],
    ['profile', 'مشخصات'],
  ]) {
    const b = button(title, () => {
      tab = id
      profile()
    })
    b.setAttribute('aria-pressed', String(tab === id))
    tabs.append(b)
  }
  const panel = node('div', '', 'm-panel')
  ;({
    courses: listItems,
    favorites: listItems,
    paths: pathList,
    practice: practices,
    profile: settings,
  })[tab](panel)
  content.append(
    tabs,
    panel,
    button(
      'خروج از حساب',
      () =>
        action(async () => {
          await request({ action: 'logout' })
          identity(null)
          dialog.close()
          notice('از حساب خارج شدی.')
        }),
      'm-link',
    ),
  )
}
async function openMember(initialTab) {
  shell('حساب آکادمی')
  status.textContent = 'در حال بررسی…'
  try {
    if (loading) await loading
    const old = member
    const response = await request()
    manual = response.delivery === 'teacher'
    identity(response.member)
    if (!dialog.open) return
    if (member) {
      if (!old && pendingSave) {
        const key = pendingSave
        pendingSave = ''
        await change({ action: 'save', key, saved: true })
        tab = 'favorites'
      } else tab = initialTab || (member.name ? 'courses' : 'profile')
      profile()
    } else signin()
  } catch (e) {
    notice(e.message)
    content.append(button('تلاش دوباره', () => openMember(initialTab), 'm-primary'))
  }
}
document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element)) return
  const opener = e.target.closest('[data-member]')
  const save = e.target.closest('[data-save]')
  if (!opener && !save) return
  e.preventDefault()
  if (opener) {
    opener.closest('dialog[open]')?.close()
    pendingSave = ''
    const initialTab = opener.dataset.member === 'courses' ? 'courses' : undefined
    void action(() => openMember(initialTab))
    return
  }
  const key = save.dataset.save
  action(async () => {
    if (!member) {
      pendingSave = key
      return openMember()
    }
    const saved = !member.saved.some((item) => item.key === key)
    await change({ action: 'save', key, saved })
    notice(saved ? 'در علاقه‌مندی‌هات ذخیره شد.' : 'از علاقه‌مندی‌ها حذف شد.')
  })
})
document.addEventListener('change', (e) => {
  const box = e.target
  if (!(box instanceof HTMLInputElement) || !box.matches('[data-progress]')) return
  const key = box.dataset.progress
  const step = Number(box.dataset.step)
  const done = box.checked
  const operation = { done }
  pendingSteps.set(box, operation)
  const owner = member?.phone
  updateLabels()
  action(async () => {
    try {
      if (owner && owner !== member?.phone) return
      if (member) await change({ action: 'progress', key, step, stepTitle: stepTitle(box), done })
      else {
        const id = guestStep(box)
        const steps = Array.isArray(guest[key]) ? guest[key].filter((i) => i !== id) : []
        if (done) steps.push(id)
        if (steps.length) guest[key] = steps
        else delete guest[key]
        if (!storage(guestKey, JSON.stringify(guest)))
          notice('این مرورگر اجازهٔ ذخیره روی دستگاه رو نداد.')
        else notice('پیشرفت مهمان فقط در همین مرورگر ذخیره شد.')
      }
    } finally {
      if (pendingSteps.get(box) === operation) pendingSteps.delete(box)
      updateLabels()
    }
  })
})
window.addEventListener('p10-practice', async (e) => {
  if (loading) await loading
  if (!member || !e.detail) return
  const { id, title, points } = e.detail
  const owner = member.phone
  action(async () => {
    if (owner !== member?.phone) return
    await change({ action: 'practice', id, title, points })
    notice('تمرین در حسابت ثبت شد.')
  })
})
window.addEventListener('storage', (e) => {
  if (e.key === hint || e.key === null) {
    clearView()
    if (e.newValue) restore()
  }
  if (e.key === guestKey || e.key === null) {
    readLocal()
    updateLabels()
  }
})
window.addEventListener('online', restore)
window.addEventListener('offline', clearView)
window.addEventListener('pagehide', clearView)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !dialog?.open && document.querySelector('#personal')) void action(restore)
})
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return
  readLocal()
  updateLabels()
  restore()
})
window.addEventListener('p10-content-ready', updateLabels)
updateLabels()
restore()
