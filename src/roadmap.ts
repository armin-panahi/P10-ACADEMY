import type { Path } from './site-types'
import { questions, recommend } from './learning'
import { defaultSite, quizSlugs } from '../server/site-model.mjs'
import './roadmap.css'

const fa = (n: number) => n.toLocaleString('fa-IR')
const artIndex = (path: Path) =>
  ['python', 'html', 'react', 'db', 'ai', 'git'].indexOf(path.art === 'js' ? 'react' : path.art)
function node<T extends keyof HTMLElementTagNameMap>(tag: T, text = '', cls = '') {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (text) el.textContent = text
  return el
}

/** One shared dialog for exploring a path or choosing one by answering four local questions. */
export function bindRoadmap(onRequest: (title: string) => void, available: () => Path[] | undefined) {
  const dialog = document.querySelector<HTMLDialogElement>('#roadmap')!
  const wizard = dialog.querySelector<HTMLElement>('#wizard')!
  const form = dialog.querySelector<HTMLFormElement>('#choices')!
  const result = dialog.querySelector<HTMLElement>('#result')!
  const comparison = node('section')
  comparison.id = 'comparison'
  comparison.hidden = true
  dialog.append(comparison)
  const compare = document.querySelector<HTMLButtonElement>('#compare-paths')!
  const compareFromPath = node('button', 'مقایسه با مسیر دیگه', 'compare-again')
  result.querySelector('.full-path')!.after(compareFromPath)
  const initial = defaultSite().paths
  const catalog = () => available() ?? initial
  const legend = form.querySelector('legend')!
  const answers: number[] = []
  let step = 0

  function display(element: HTMLElement, focus: HTMLElement) {
    wizard.hidden = element !== wizard
    result.hidden = element !== result
    comparison.hidden = element !== comparison
    dialog.setAttribute(
      'aria-labelledby',
      !comparison.hidden ? 'compare-title' : wizard.hidden ? 'result-title' : 'road-title',
    )
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    focus.focus({ preventScroll: true })
  }

  function comparePaths(first?: string, second?: string) {
    const choices = catalog()
    if (choices.length < 2) return
    const one = choices.find((p) => p.slug === first) || choices[0]!
    const two = choices.find((p) => p.slug === second && p !== one) || choices.find((p) => p !== one)!
    const title = node('h2', 'مقایسهٔ مسیرها')
    title.id = 'compare-title'
    title.tabIndex = -1
    const options = node('div', '', 'path-pair')
    const rows = node('div', '', 'path-facts')
    rows.setAttribute('aria-live', 'polite')
    const selectors = [one, two].map((current, i) => {
      const label = node('label')
      const art = node('span', '', 'path-icon')
      art.setAttribute('aria-hidden', 'true')
      const select = node('select')
      select.setAttribute('aria-label', i === 0 ? 'مسیر اول' : 'مسیر دوم')
      for (const p of choices) select.add(new Option(p.title, p.slug))
      select.value = current.slug
      label.append(art, select)
      options.append(label)
      return { select, art }
    })
    function paint() {
      const pair = selectors.map(({ select, art }) => {
        const path = choices[select.selectedIndex]!
        art.className = 'path-icon art-' + artIndex(path)
        return path
      })
      rows.replaceChildren()
      function row(label: string, render: (path: Path) => string) {
        const fact = node('div', '', 'path-fact')
        fact.append(node('h3', label), ...pair.map((p) => node('p', render(p))))
        rows.append(fact)
      }
      row('هدف', (p) => p.summary)
      row('پیش‌نیاز', (p) => p.prerequisites || 'پیش‌نیازی اعلام نشده')
      row('مهارت‌ها', (p) => p.skills.join('، ') || p.steps.map(([name]) => name).join('، '))
      row('اولین گام', (p) => p.steps[0]![0])
      row('پروژهٔ پیشنهادی یا گام آخر', (p) => p.projects[0] || p.steps.at(-1)![0])
      row(
        'حجم تمرین با فرض ۴ ساعت برای هر گام',
        (p) => fa(p.steps.length) + ' گام، حدود ' + fa(p.steps.length * 4) + ' ساعت',
      )
      const links = node('div', '', 'path-pair')
      for (const path of pair) {
        const link = node('a', 'نقشهٔ مسیر', 'btn yellow')
        link.href = '/paths/' + path.slug
        link.setAttribute('aria-label', 'نقشهٔ مسیر ' + path.title)
        links.append(link)
      }
      rows.append(links)
    }
    let selected = [one.slug, two.slug]
    selectors.forEach(({ select }, i) => {
      select.onchange = () => {
        const other = selectors[1 - i]!.select
        // Choosing the opposite path swaps both columns, never compares a path with itself.
        if (select.value === other.value) other.value = selected[i]!
        selected = selectors.map((x) => x.select.value)
        paint()
      }
    })
    paint()
    comparison.replaceChildren(title, options, rows)
    display(comparison, title)
  }
  compare.onclick = () => comparePaths(new URLSearchParams(location.search).get('compare') || undefined)
  window.addEventListener('p10-directory', () => {
    compare.hidden = catalog().length < 2
    compareFromPath.hidden = compare.hidden
    if (dialog.open && !comparison.hidden) {
      if (compare.hidden) dialog.close()
      else comparePaths(...Array.from(comparison.querySelectorAll('select'), (select) => select.value))
    }
  })
  function showPath(code: string, reason?: string) {
    const list = catalog()
    if (!list.length) return
    const path = list.find((x) => x.slug === code) || list[0]!
    if (path.slug !== code) {
      code = path.slug
      reason = 'مسیر پیشنهادی فعلاً در دسترس نیست. این مسیر هم برای بررسی در دسترسه.'
    }
    compareFromPath.onclick = () => comparePaths(code)
    const open = result.querySelector<HTMLAnchorElement>('.full-path')!
    open.href = '/paths/' + code
    open.dataset.trackCode = code
    window.dispatchEvent(new CustomEvent('p10-view-path', { detail: code }))
    const title = result.querySelector('h2')!
    result.querySelector('.path-icon')!.className = 'path-icon art-' + artIndex(path)
    title.textContent = path.title
    result.querySelector('p')!.textContent = reason || path.summary
    result.querySelector('ol')!.replaceChildren(
      ...path.steps.map(([name, description], i) => {
        const li = document.createElement('li')
        const number = document.createElement('span')
        number.textContent = (i + 1).toLocaleString('fa-IR')
        number.setAttribute('aria-hidden', 'true')
        const heading = document.createElement('h3')
        heading.textContent = name!
        const text = document.createElement('p')
        text.textContent = description!
        li.append(number, heading, text)
        return li
      }),
    )
    result.querySelector<HTMLButtonElement>('#restart')!.textContent = reason
      ? 'آزمون دوباره'
      : 'راهنمای انتخاب مسیر'
    result.querySelector<HTMLButtonElement>('#apply-path')!.onclick = () => {
      dialog.close()
      onRequest(path.title)
    }
    display(result, title)
  }
  function showQuestion(index: number) {
    step = index
    const question = questions[index]!
    wizard
      .querySelectorAll('.quiz-meter span')
      .forEach((el, i) => el.classList.toggle('filled', i <= index))
    wizard.querySelector('b')!.textContent =
      (index + 1).toLocaleString('fa-IR') + ' از ' + questions.length.toLocaleString('fa-IR')
    legend.textContent = question.title
    legend.setAttribute(
      'aria-label',
      'سؤال ' + wizard.querySelector('b')!.textContent + '، ' + question.title,
    )
    form.querySelector('fieldset div')!.replaceChildren(
      ...question.options.map((text, i) => {
        const label = document.createElement('label')
        const radio = document.createElement('input')
        radio.type = 'radio'
        radio.name = 'answer'
        radio.value = String(i)
        radio.checked = answers[index] === i
        radio.required = true
        label.append(radio, text)
        return label
      }),
    )
    form.querySelector('.btn span')!.textContent =
      index === questions.length - 1 ? 'دیدن مسیر پیشنهادی' : 'ادامه'
    form.querySelector<HTMLButtonElement>('.back')!.hidden = index === 0
    display(wizard, legend)
  }
  function start() {
    answers.length = 0
    showQuestion(0)
  }
  function remember() {
    const chosen = form.querySelector<HTMLInputElement>('input:checked')
    if (chosen) answers[step] = Number(chosen.value)
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    remember()
    if (step < questions.length - 1) return showQuestion(step + 1)
    const { index, reason } = recommend(answers)
    showPath(quizSlugs[index]!, reason)
  }
  form.querySelector<HTMLButtonElement>('.back')!.onclick = () => {
    remember()
    showQuestion(step - 1)
  }
  dialog.onclose = () => {
    answers.length = 0
    form.querySelector('fieldset div')!.replaceChildren()
  }
  result.querySelector<HTMLButtonElement>('#restart')!.onclick = start
  document.querySelector<HTMLButtonElement>('#guide')!.onclick = start
  document.querySelector('.path-grid')!.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-track]')
    if (button?.dataset.code) showPath(button.dataset.code)
  })
}
