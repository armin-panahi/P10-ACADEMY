import hljs from 'highlight.js/lib/core'
import python from 'highlight.js/lib/languages/python'
import javascript from 'highlight.js/lib/languages/javascript'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import { execute, type Program } from '../lab/execute'
import type { Project } from './main'
import { samples } from './samples'
import '../lab/lab.css'
import './studio.css'

for (const [name, grammar] of Object.entries({ python, javascript, xml, css }))
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, grammar)

const drafts = new Map<Project['slug'], Program>()
const fa = (n: number) => n.toLocaleString('fa-IR')
const digits = (s: string) =>
  s
    .trim()
    .replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) & 15))
    .replace('٫', '.')
function numeric(raw: string) {
  const text = digits(raw)
  if (!/^-?(?:\d{1,8}(?:\.\d{1,6})?|\.\d{1,6})$/.test(text))
    throw new Error('عدد رو با حداکثر ۸ رقم صحیح و ۶ رقم اعشار وارد کن.')
  return Number(text)
}

const dialogs = {
  guess:
    '<label>حدست چنده؟<input aria-label="حدس عدد" name="guess" maxlength="3" inputmode="numeric" dir="ltr" value="۵۰"></label><p class="pr-history"></p>',
  calculator: `<div class="pr-calc" dir="ltr">
  <input name="a" aria-label="عدد اول" maxlength="16" inputmode="decimal" value="۱۵">
  <select name="op" aria-label="عملگر"><option>+</option><option>-</option><option value="*">×</option><option value="/">÷</option></select>
  <input name="b" aria-label="عدد دوم" maxlength="16" inputmode="decimal" value="۳">
 </div>`,
  tic: `<p class="pr-turn" aria-live="polite"></p><div class="pr-board" role="group" aria-label="صفحهٔ دوز" dir="ltr">${Array.from({ length: 9 }, (_, i) => '<button type="button" data-square="' + i + '"></button>').join('')}</div>`,
  chart:
    '<label>عددها با فاصله یا ویرگول<input name="chart" inputmode="text" dir="ltr" maxlength="80" value="۳۵، ۷۵، ۱۰، ۹۰، ۵۵"></label><div class="pr-chart"></div>',
  portfolio: '',
  profile: '',
}

// Keep all edited source inside the existing isolated runner. Only plain text or bounded
// numbers from the worker may be reflected in these controls.
function drawChart(root: HTMLElement, output: string) {
  let values: unknown
  try {
    values = JSON.parse(output.trim().split('\n').at(-1)!)
  } catch {
    values = null
  }
  if (
    !Array.isArray(values) ||
    values.length < 2 ||
    values.length > 7 ||
    !values.every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
  )
    throw new Error('برای نمایش نمودار، در آخرین خط یک فهرست از ۲ تا ۷ عدد بین ۰ تا ۱۰۰ چاپ کن.')
  const bars = values.map((value, i) => {
    const label = document.createElement('label')
    const bar = document.createElement('progress')
    bar.max = 100
    bar.value = value
    bar.setAttribute('aria-label', 'ستون ' + fa(i + 1))
    label.append(fa(value), bar)
    return label
  })
  root.replaceChildren(...bars)
}

export function openProject(project: Project) {
  const { slug, title, language } = project
  const sample = samples[slug]
  const design = !!sample.markup
  const py = language === 'Python'
  const initial: Program = {
    mode: py ? 'python' : 'web',
    code: sample.code,
    markup: sample.markup || '',
    styles: sample.styles || '',
  }
  let draft = drafts.get(slug) ?? { ...initial }
  const dialog = document.createElement('dialog')
  const restoreFocus = document.querySelector<HTMLButtonElement>('[data-project="' + slug + '"]')
  dialog.id = 'project-dialog'
  dialog.setAttribute('aria-labelledby', 'pr-title')
  dialog.innerHTML = `
   <div class="pr-head">
     <h2 id="pr-title">${title}</h2>
     <button class="close" aria-label="بستن پروژه"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M6 18 18 6"/></svg></button>
   </div>
   <p>${sample.hint}</p>
   <div class="pr-workspace">
    <div class="pr-preview">
     <form>
       <fieldset>${dialogs[slug]}</fieldset>
       <div class="pr-frame" ${design ? '' : 'hidden'}></div>
       <pre id="project-result" dir="auto" aria-live="polite"></pre>
       <p class="pr-status" role="status"></p>
       <div class="pr-actions">
        <button class="btn yellow" id="project-run" type="submit">${slug === 'guess' ? 'ثبت حدس' : 'اجرای پروژه'}</button>
        ${slug === 'guess' || slug === 'tic' ? '<button type="button" class="pr-restart">بازی تازه</button>' : ''}
       </div>
     </form>
     <p class="pr-note">${py ? 'اجرای اول پایتون حدود ۱۲ مگابایت دانلود داره.' : design ? 'پیش‌نمایش، متن و ظاهر صفحه رو نشون می‌ده. لینک‌ها و منابع خارجی غیرفعالن.' : 'برنامه در یک محیط جدا روی همین دستگاه اجرا می‌شه.'}</p>
    </div>
    <div class="lab-code">
     <div class="lab-files" dir="ltr" role="group" aria-label="فایل پروژه">
       ${design ? '<button data-pr-file="markup">HTML</button><button data-pr-file="styles">CSS</button>' : '<span lang="en">' + language + '</span>'}
     </div>
     <div class="lab-sheet" dir="ltr">
       <pre aria-hidden="true"></pre>
       <textarea id="project-source" maxlength="6000" wrap="off" dir="ltr" spellcheck="false" autocorrect="off" autocapitalize="off" autocomplete="off"></textarea>
     </div>
     <div class="lab-controls">
       <button class="pr-reset">بازگردانی کد اولیه</button>
       <span dir="ltr">Ctrl + Enter</span>
     </div>
    </div>
   </div>`
  const pick = <T extends HTMLElement = HTMLElement>(s: string) => dialog.querySelector<T>(s)!
  const form = pick<HTMLFormElement>('form')
  const source = pick<HTMLTextAreaElement>('#project-source')
  const output = pick('#project-result')
  const status = pick('.pr-status')
  const run = pick<HTMLButtonElement>('#project-run')
  const label = run.textContent
  const restart = dialog.querySelector<HTMLButtonElement>('.pr-restart')
  const controls = pick<HTMLFieldSetElement>('fieldset')
  const frame = pick('.pr-frame')
  const highlight = pick('.lab-sheet pre')
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[data-pr-file]')]
  const squares = [...dialog.querySelectorAll<HTMLButtonElement>('[data-square]')]
  const field = (name: string) => pick<HTMLInputElement>('[name="' + name + '"]')
  let board = Array<string>(9).fill('')
  let winner = ''
  let target = 1 + Math.floor(Math.random() * 100)
  const guesses: number[] = []
  let task: AbortController | undefined
  let active: 'markup' | 'styles' | 'code' = design ? 'markup' : 'code'

  function message(text: string, error = false) {
    status.textContent = text
    status.classList.toggle('pr-error', error)
  }
  function syncScroll() {
    highlight.scrollTo(source.scrollLeft, source.scrollTop)
  }
  function highlightSource() {
    const syntax =
      active === 'code' ? (py ? 'python' : 'javascript') : active === 'styles' ? 'css' : 'xml'
    highlight.innerHTML = hljs.highlight(source.value + '\n', { language: syntax }).value
    syncScroll()
  }
  function showFile(file: typeof active) {
    active = file
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.prFile === file))
    source.setAttribute(
      'aria-label',
      'کد ' + (file === 'code' ? language : file === 'styles' ? 'CSS' : 'HTML'),
    )
    source.value = draft[file]
    source.scrollTo(0, 0)
    highlightSource()
  }
  source.oninput = () => {
    draft[active] = source.value
    drafts.set(slug, draft)
    highlightSource()
    message('برای دیدن تغییرات، کد رو اجرا کن.')
  }
  source.onscroll = syncScroll
  source.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      if (!task && !run.disabled) form.requestSubmit()
    }
  }
  tabs.forEach(
    (tab) => (tab.onclick = () => showFile(tab.dataset.prFile === 'styles' ? 'styles' : 'markup')),
  )

  const player = () => (board.filter(Boolean).length % 2 ? 'O' : 'X')
  function game() {
    if (slug === 'guess') {
      pick('.pr-history').textContent = guesses.length ? 'حدس‌ها · ' + guesses.map(fa).join('، ') : ''
      run.disabled = guesses.at(-1) === target
      return
    }
    if (slug !== 'tic') return
    pick('.pr-turn').textContent = winner
      ? winner === 'draw'
        ? 'مساوی شد!'
        : 'برنده · ' + winner
      : 'نوبت بازیکن ' + player()
    squares.forEach((square, i) => {
      const symbol = board[i]!
      square.textContent = symbol
      square.disabled = !!symbol || !!winner
      square.dataset.symbol = symbol
      square.setAttribute('aria-label', 'خانهٔ ' + fa(i + 1) + '، ' + (symbol || 'خالی'))
    })
  }
  function resetGame() {
    target = 1 + Math.floor(Math.random() * 100)
    guesses.length = 0
    if (slug === 'guess') field('guess').value = '۵۰'
    board = Array<string>(9).fill('')
    winner = ''
    game()
    output.textContent = ''
    message('')
  }
  if (restart) restart.onclick = resetGame
  squares.forEach((b, i) => (b.onclick = () => void play(i)))

  function setup(nextBoard: string[]) {
    if (slug === 'guess') {
      const guess = numeric(field('guess').value)
      if (!Number.isInteger(guess) || guess < 1 || guess > 100)
        throw new Error('یک عدد صحیح از ۱ تا ۱۰۰ وارد کن.')
      return 'guess, secret, tries = ' + [guess, target, guesses.length + 1].join(', ')
    }
    if (slug === 'chart') {
      const values = field('chart')
        .value.trim()
        .split(/[\s,،]+/)
        .map(numeric)
      if (values.length < 2 || values.length > 7 || values.some((v) => v < 0 || v > 100))
        throw new Error('بین ۲ تا ۷ عدد از ۰ تا ۱۰۰ وارد کن.')
      return 'values = ' + JSON.stringify(values)
    }
    if (slug === 'tic') return 'const board = ' + JSON.stringify(nextBoard)
    if (slug === 'calculator') {
      const a = numeric(field('a').value),
        b = numeric(field('b').value)
      const op = field('op').value
      if (!['+', '-', '*', '/'].includes(op)) throw new Error('یک عملگر انتخاب کن.')
      return 'const a = ' + a + ', b = ' + b + ', op = ' + JSON.stringify(op)
    }
    return ''
  }

  async function play(move = -1, auto = false) {
    if (task) return
    const nextBoard = [...board]
    if (move !== -1) nextBoard[move] = player()
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 90000)
    try {
      const prefix = setup(nextBoard)
      task = controller
      controls.disabled = true
      if (restart) restart.disabled = true
      pick<HTMLButtonElement>('.pr-reset').disabled = true
      source.readOnly = true
      run.textContent = 'توقف'
      message('در حال آماده‌سازی…')
      output.textContent = ''
      if (slug === 'chart') pick('.pr-chart').replaceChildren()
      const result = await execute(
        frame,
        { ...draft, code: prefix ? prefix + '\n' + draft.code : draft.code },
        controller.signal,
        () => message('در حال اجرا…'),
      )
      if (controller.signal.aborted || !dialog.open) return
      const text = result.output?.trim() || ''
      if (result.error) {
        output.textContent = result.error
        message('کد اجرا نشد. خطا رو بررسی کن.', true)
        return
      }
      if (slug === 'tic') {
        if (['X', 'O', 'draw', ''].includes(text)) {
          board = nextBoard
          winner = text
          game()
        } else {
          output.textContent = text
          throw new Error('خروجی آخر باید X یا O یا draw یا رشتهٔ خالی باشه.')
        }
      } else if (slug === 'chart') {
        try {
          drawChart(pick('.pr-chart'), text)
        } catch (error) {
          output.textContent = text
          throw error
        }
      } else if (!design) {
        output.textContent = text
        if (slug === 'guess') {
          guesses.push(numeric(field('guess').value))
          game()
        }
      }
      message(
        slug === 'tic'
          ? ''
          : !text && !design
            ? 'برنامه چیزی چاپ نکرد.'
            : design
              ? 'پیش‌نمایش آماده‌ست.'
              : '',
      )
      if (!auto)
        window.dispatchEvent(
          new CustomEvent('p10-practice', { detail: { id: 'project-' + slug, title, points: 0 } }),
        )
    } catch (e) {
      if (controller.signal.aborted) message('اجرا متوقف شد.')
      else
        message(
          e instanceof TypeError
            ? 'دریافت ابزار اجرا انجام نشد. اتصال اینترنت رو بررسی کن.'
            : (e as Error).message,
          true,
        )
    } finally {
      clearTimeout(timer)
      task = undefined
      run.textContent = label
      source.readOnly = false
      controls.disabled = false
      pick<HTMLButtonElement>('.pr-reset').disabled = false
      if (restart) restart.disabled = false
      if (dialog.open && move >= 0 && !winner)
        squares.find((b) => !b.disabled)?.focus({ preventScroll: true })
      if (dialog.open && slug === 'guess' && !run.disabled) {
        field('guess').select()
      }
    }
  }
  pick<HTMLButtonElement>('.pr-reset').onclick = () => {
    if (
      (['code', 'styles', 'markup'] as const).some((key) => draft[key] !== initial[key]) &&
      !confirm('کد ویرایش‌شدهٔ همین پروژه پاک بشه؟')
    )
      return
    draft = { ...initial }
    drafts.delete(slug)
    resetGame()
    form.reset()
    showFile(active)
    if (slug === 'chart') pick('.pr-chart').replaceChildren()
    if (design) void play(-1, true)
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    if (task) task.abort()
    else void play()
  }
  pick('.close').onclick = () => dialog.close()
  dialog.onclose = () => {
    task?.abort()
    dialog.remove()
    if (document.activeElement === document.body) restoreFocus?.focus({ preventScroll: true })
  }
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return
    const bounds = dialog.getBoundingClientRect()
    if (
      e.clientX < bounds.left ||
      e.clientX > bounds.right ||
      e.clientY < bounds.top ||
      e.clientY > bounds.bottom
    )
      dialog.close()
  })
  document.body.append(dialog)
  dialog.showModal()
  showFile(active)
  game()
  if (design) void play(-1, true)
}
