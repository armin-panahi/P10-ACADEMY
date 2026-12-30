import './personal.css'

type Item = { key: string; title: string }
type Learning = {
  study?: { day: number; count: number }
  courses: Item[]
  path?: Item & { done?: number; total?: number }
  attempts: { id: string; solved: boolean }[]
}
type Exercise = { id: string; title: string; mode: 'python' | 'web' }

const projects = new Map([
  ['project-guess', 'حدس عدد'],
  ['project-calculator', 'ماشین حساب'],
  ['project-profile', 'کارت پروفایل'],
  ['project-tic', 'دوز'],
  ['project-portfolio', 'صفحهٔ شخصی'],
  ['project-chart', 'نمودار داده‌ها'],
])
const fa = (n: number) => n.toLocaleString('fa-IR')
const tehran = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' })
const today = () => Date.parse(tehran.format(new Date())) / 86400_000
function make<T extends keyof HTMLElementTagNameMap>(tag: T, text = '', style = '') {
  const element = document.createElement(tag)
  element.textContent = text
  if (style) element.className = style
  return element
}

function icon(d: string) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', d)
  svg.append(path)
  return svg
}
const arrow = () => icon('M19 12H5m6-6-6 6 6 6')
function link(href: string, title: string) {
  const a = make('a')
  a.href = href
  a.append(make('span', title), arrow())
  return a
}
function exerciseButton(exercise: Pick<Exercise, 'title' | 'id'>) {
  if (projects.has(exercise.id)) {
    const slug = exercise.id.slice(8)
    const entry = link('/?project=' + slug + '#projects', exercise.title)
    entry.onclick = (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      window.dispatchEvent(new CustomEvent('p10-open-project', { detail: slug }))
    }
    return entry
  }
  const button = make('button')
  button.type = 'button'
  button.dataset.exercise = exercise.id
  button.append(make('span', exercise.title), arrow())
  button.onclick = () =>
    window.dispatchEvent(new CustomEvent('p10-open-exercise', { detail: exercise.id }))
  return button
}
function pathSummary(path: Learning['path']) {
  const section = make('div', '', 'my-path')
  if (!path) {
    section.append(make('small', 'مسیر یادگیری من'), link('#paths', 'انتخاب مسیر'))
    return section
  }
  const { key, title, done = 0, total } = path
  const label = total ? (done === total ? 'مسیر تکمیل‌شده' : 'ادامهٔ مسیر') : 'مسیر ذخیره‌شده'
  const target = link('/paths/' + key.slice(5), title)
  section.append(make('small', label), target)
  if (total) {
    const meter = make('progress')
    meter.max = total
    meter.value = done
    meter.setAttribute('aria-label', 'پیشرفت مسیر')
    section.append(
      meter,
      make(
        'small',
        fa(done) + ' از ' + fa(total) + ' گام · ' + fa(Math.round((done * 100) / total)) + '٪',
      ),
    )
  }
  return section
}
function recommendations(data: Learning, exercises: Exercise[], day: number) {
  const { attempts, path } = data
  const section = make('div', '', 'my-practice')
  const latest = attempts.find((x) => projects.has(x.id) || exercises.some((e) => e.id === x.id))
  if (latest) {
    const label = projects.get(latest.id) || exercises.find((e) => e.id === latest.id)!.title
    section.append(
      make('small', projects.has(latest.id) ? 'آخرین پروژه' : 'ادامهٔ تمرین'),
      exerciseButton({ id: latest.id, title: label }),
    )
  }
  // Prefer an unsolved exercise in the learner's current topic. Don't offer
  // the same action twice on the dashboard, even after every exercise is solved.
  const mode =
    path?.key === 'path:web' || path?.key === 'path:frontend'
      ? 'web'
      : path?.key === 'path:python' || path?.key === 'path:ai'
        ? 'python'
        : undefined
  const choices = exercises.filter((x) => x.id !== latest?.id)
  const unsolved = choices.filter((x) => !attempts.some((a) => a.id === x.id && a.solved))
  const related = unsolved.filter((x) => x.mode === mode)
  const pool = related.length ? related : unsolved.length ? unsolved : choices
  const next = pool.length ? pool[day % pool.length] : undefined
  if (next) {
    section.append(
      make('small', 'پیشنهاد امروز · ' + (next.mode === 'python' ? 'پایتون' : 'وب')),
      exerciseButton(next),
    )
  } else section.append(link('#playground', 'تمرین کدنویسی'))
  return section
}
function bookmarks(courses: Item[]) {
  const section = make('div', '', 'my-courses')
  section.append(make('small', 'دوره‌های ذخیره‌شده'))
  if (!courses.length) section.append(link('#courses', 'مشاهدهٔ دوره‌ها'))
  for (const item of courses.slice(0, 2)) {
    section.append(link('/courses/' + item.key.slice(7), item.title))
  }
  if (courses.length > 2) {
    const more = make('button')
    more.type = 'button'
    more.dataset.member = 'courses'
    more.append(make('span', 'همهٔ دوره‌های من (' + fa(courses.length) + ')'), arrow())
    section.append(more)
  }
  return section
}
function render(root: HTMLElement, data: Learning, exercises: Exercise[], day: number) {
  const head = make('div', '', 'learning-title')
  const heading = make('h2', 'یادگیری من')
  const { study } = data
  const active = study && day >= study.day && day - study.day <= 1
  head.append(heading)
  if (active) {
    const run = make(
      'span',
      fa(study.count) + ' روز پیوسته' + (day === study.day ? '' : ' تا دیروز'),
      'my-streak',
    )
    run.prepend(
      icon('M12 2c1 6-6 7-4 12-2 0-3-2-3-3-4 8 4 12 7 11 6 0 10-6 6-12 0 2-1 3-2 3 1-4-1-8-4-11Z'),
    )
    run.title = 'روزهای متوالی تمرین یا تکمیل گام به وقت تهران'
    head.append(run)
  }
  const rows = make('div', '', 'learning-row')
  rows.append(pathSummary(data.path), recommendations(data, exercises, day), bookmarks(data.courses))
  root.replaceChildren(head, rows)
  root.hidden = false
}
export function bindPersonal() {
  const root = document.getElementById('personal')
  if (!root) return
  let generation = 0
  let day = 0
  window.addEventListener('p10-learning', async (event) => {
    const current = ++generation
    const data = (event as CustomEvent<Learning | null>).detail
    if (!data) {
      root.hidden = true
      root.replaceChildren()
      return
    }
    // Keep the anonymous landing page independent of the lab and account API.
    const { exercises } = await import('./lab/missions').catch(() => ({ exercises: [] }))
    if (current !== generation) return
    day = today()
    render(root, data, exercises, day)
  })
  const refresh = () => window.dispatchEvent(new Event('p10-learning-ready'))
  refresh()
  window.setInterval(() => {
    if (!root.hidden && !document.hidden && day !== today()) refresh()
  }, 60_000)
}
