import type { Path } from './site-types'
import { paths, questions, recommend } from './learning'

/** One shared dialog for exploring a path or choosing one by answering four local questions. */
export function bindRoadmap(onRequest: (title: string) => void, available: () => Path[] | undefined) {
  const dialog = document.querySelector<HTMLDialogElement>('#roadmap')!
  const wizard = dialog.querySelector<HTMLElement>('#wizard')!
  const form = dialog.querySelector<HTMLFormElement>('#choices')!
  const result = dialog.querySelector<HTMLElement>('#result')!
  const legend = form.querySelector('legend')!
  const answers: number[] = []
  let step = 0

  function display(element: HTMLElement, focus: HTMLElement) {
    wizard.hidden = element !== wizard
    result.hidden = element !== result
    dialog.setAttribute('aria-labelledby', wizard.hidden ? 'result-title' : 'road-title')
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    focus.focus({ preventScroll: true })
  }

  const codes = ['python', 'web', 'frontend', 'backend', 'ai', 'tools']
  function showPath(code: string, reason?: string) {
    const catalog = available()
    const match = catalog?.find((x) => x.slug === code)
    if (catalog && !match) {
      if (!catalog.length) return
      code = catalog[0]!.slug
      reason = 'مسیر پیشنهادی فعلاً در دسترس نیست. این مسیر هم برای بررسی در دسترسه.'
    }
    const selected = match || catalog?.[0]
    const path = selected || paths[codes.indexOf(code)]!
    const index = selected
      ? ['python', 'html', 'react', 'db', 'ai', 'git'].indexOf(
          selected.art === 'js' ? 'react' : selected.art,
        )
      : codes.indexOf(code)
    const open = result.querySelector<HTMLAnchorElement>('.full-path')!
    open.href = '/paths/' + code
    open.dataset.trackCode = code
    window.dispatchEvent(new CustomEvent('p10-view-path', { detail: code }))
    const title = result.querySelector('h2')!
    result.querySelector('.path-icon')!.className = 'path-icon art-' + index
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
    showPath(codes[index]!, reason)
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
