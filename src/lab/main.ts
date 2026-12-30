import hljs from 'highlight.js/lib/core'
import python from 'highlight.js/lib/languages/python'
import javascript from 'highlight.js/lib/languages/javascript'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import { execute, type Program } from './execute'
import { exercises } from './missions'
import './lab.css'

for (const [name, grammar] of Object.entries({ python, javascript, xml, css })) {
  hljs.registerLanguage(name, grammar)
}

const fa = (n: number) => n.toLocaleString('fa-IR')
const files = ['markup', 'styles', 'code'] as const
type File = (typeof files)[number]

export function mountLab(container: HTMLElement) {
  if (container.querySelector('#lab-run')) return
  container.innerHTML = `
    <div class="lab-tools">
      <div class="lab-langs" role="group" aria-label="زبان تمرین">
        <button id="lab-python" lang="en">Python</button><button id="lab-web">توسعهٔ وب</button>
      </div>
      <label>تمرین <select id="lab-mission"></select></label>
      <span id="lab-score"></span>
    </div>
    <p id="lab-goal"></p>
    <div class="lab-grid">
      <div class="lab-code">
        <div class="lab-files" dir="ltr" role="group" aria-label="فایل برنامه">
          <button data-file="markup">HTML</button><button data-file="styles">CSS</button><button data-file="code"></button>
        </div>
        <div class="lab-sheet" dir="ltr">
          <pre aria-hidden="true"></pre>
          <textarea id="lab-source" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" aria-describedby="lab-goal" maxlength="6000" wrap="off"></textarea>
        </div>
        <div class="lab-controls">
          <button class="btn yellow" id="lab-run">اجرا و بررسی</button>
          <button id="lab-reset">کد اولیه</button>
        </div>
      </div>
      <div class="lab-view">
        <strong>خروجی</strong>
        <div class="lab-frame"></div>
        <pre id="lab-output" dir="ltr" tabindex="0"></pre>
        <p id="lab-feedback" role="status"></p>
        <button id="lab-next" hidden>تمرین بعدی ←</button>
        <details><summary>راهنمای تمرین</summary><p id="lab-hint"></p></details>
      </div>
    </div>
    <p class="lab-note"></p>
    <p class="lab-note">اجرا با Ctrl + Enter. کد روی همین دستگاه اجرا می‌شه. با ورود به حساب، نتیجهٔ تمرین در پروفایلت هم ثبت می‌شه.</p>`
  const el = <T extends HTMLElement = HTMLElement>(s: string) => container.querySelector<T>(s)!
  const select = el<HTMLSelectElement>('#lab-mission')
  const editor = el<HTMLTextAreaElement>('#lab-source')
  const syntax = el('.lab-sheet pre')
  const output = el('#lab-output')
  const feedback = el('#lab-feedback')
  const preview = el('.lab-frame')
  const run = el<HTMLButtonElement>('#lab-run')
  const next = el('#lab-next')
  const drafts = new Map<string, Program>()
  const solved = new Set<string>()
  let language = 'python'
  let current = exercises[0]!
  let draft: Program
  let activeFile: File
  let executing: AbortController | undefined

  function score() {
    const badge = solved.size >= 3 ? 'کاوشگر' : solved.size ? 'اولین تمرین' : ''
    el('#lab-score').textContent =
      fa(solved.size * 10) + ' امتیاز در این صفحه' + (badge ? ' · نشان «' + badge + '»' : '')
  }

  function syncScroll() {
    syntax.scrollTo(editor.scrollLeft, editor.scrollTop)
  }

  function update() {
    draft[activeFile] = editor.value
    syntax.innerHTML = hljs.highlight(editor.value + '\n', { language }).value
    syncScroll()
  }

  function showFile(file: File) {
    activeFile = file
    const py = current.mode === 'python'
    for (const key of files) {
      const btn = el('[data-file="' + key + '"]')
      btn.hidden = py && key !== 'code'
      btn.setAttribute('aria-pressed', String(key === file))
      if (key === 'code') btn.textContent = py ? 'main.py' : 'JavaScript'
    }
    language = py ? 'python' : { code: 'javascript', styles: 'css', markup: 'xml' }[file]
    editor.setAttribute('aria-label', 'کد ' + el('[data-file="' + file + '"]').textContent)
    editor.value = draft[file]
    editor.scrollTo(0, 0)
    update()
  }

  function mission(id: string) {
    executing?.abort()
    current = exercises.find((x) => x.id === id)!
    const { mode, styles, markup, code } = current
    const py = mode === 'python'
    draft = drafts.get(id) ?? { mode, styles, markup, code }
    drafts.set(id, draft)
    el('#lab-python').setAttribute('aria-pressed', String(py))
    el('#lab-web').setAttribute('aria-pressed', String(!py))
    select.replaceChildren(
      ...exercises.filter((x) => x.mode === mode).map((x) => new Option(x.title, x.id)),
    )
    select.value = id
    el('#lab-goal').textContent = current.task
    el('#lab-hint').textContent = current.hint
    el<HTMLDetailsElement>('details').open = false
    el('.lab-note').textContent = py
      ? 'اولین اجرای پایتون حدود ۱۲ مگابایت دانلود داره. از کتابخانه‌های داخلی استفاده کن و خروجی رو با print چاپ کن.'
      : 'کد جاوااسکریپت روی یک سند آزمایشی اجرا می‌شه. پیش‌نمایش فقط نتیجهٔ نهایی رو نشون می‌ده. رویدادها، لینک‌ها و منابع خارجی غیرفعالن.'
    preview.replaceChildren()
    output.textContent = ''
    feedback.textContent = 'دکمهٔ «اجرا و بررسی» رو بزن تا نتیجه رو ببینی.'
    feedback.removeAttribute('data-state')
    next.hidden = true
    showFile(current.file)
  }

  async function start() {
    if (executing) {
      executing.abort()
      return
    }
    const controller = new AbortController()
    executing = controller
    const snapshot = { ...draft }
    editor.readOnly = true
    run.textContent = 'توقف'
    next.hidden = true
    output.textContent = ''
    feedback.removeAttribute('data-state')
    feedback.textContent = 'در حال آماده‌کردن محیط اجرا…'
    const timeout = window.setTimeout(() => {
      feedback.dataset.state = 'error'
      feedback.textContent =
        'آماده‌سازی محیط بیش از حد طول کشید. اتصال اینترنت رو بررسی کن و دوباره تلاش کن.'
      controller.abort()
    }, 90000)
    try {
      const result = await execute(preview, snapshot, controller.signal, () => {
        feedback.textContent = 'در حال اجرای برنامه…'
      })
      if (controller.signal.aborted) return
      output.textContent = [result.output, result.error].filter(Boolean).join('\n')
      if (result.error) {
        feedback.dataset.state = 'error'
        feedback.textContent = 'کد خطا داشت. پیام بالا رو بخون و دوباره امتحان کن.'
        return
      }
      const { id, title } = current
      const passed = current.passes(result, snapshot)
      if (passed) {
        const first = !solved.has(id)
        solved.add(id)
        score()
        feedback.dataset.state = 'success'
        feedback.textContent = first
          ? 'درست بود! ۱۰ امتیاز گرفتی.'
          : 'درسته! امتیاز این تمرین قبلاً ثبت شده.'
        next.hidden = false
      } else {
        feedback.textContent = 'کد اجرا شد. برای حل تمرین، خروجی رو با خواستهٔ سؤال مقایسه کن.'
      }
      window.dispatchEvent(
        new CustomEvent('p10-practice', { detail: { id, title, points: passed ? 10 : 0 } }),
      )
    } catch (error) {
      if (!controller.signal.aborted) {
        feedback.dataset.state = 'error'
        feedback.textContent =
          error instanceof TypeError
            ? 'آماده‌سازی برنامه انجام نشد. اتصال اینترنت رو بررسی کن.'
            : String((error as Error).message)
      }
    } finally {
      clearTimeout(timeout)
      executing = undefined
      run.textContent = 'اجرا و بررسی'
      editor.readOnly = false
    }
  }

  run.onclick = () => {
    if (executing) feedback.textContent = 'اجرا متوقف شد.'
    void start()
  }
  editor.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      run.click()
    }
  })
  editor.oninput = update
  editor.onscroll = syncScroll
  for (const file of files) el('[data-file="' + file + '"]').onclick = () => showFile(file)
  el('#lab-python').onclick = () => mission('py-sum')
  el('#lab-web').onclick = () => mission('web-title')
  select.onchange = () => mission(select.value)
  next.onclick = () => mission(exercises[(exercises.indexOf(current) + 1) % exercises.length]!.id)
  el('#lab-reset').onclick = () => {
    if (files.some((file) => draft[file] !== current[file]) && !confirm('تغییرات همین تمرین پاک بشه؟'))
      return
    drafts.delete(current.id)
    mission(current.id)
  }
  score()
  mission(current.id)
  return (id: string) => {
    if (!exercises.some((exercise) => exercise.id === id)) return
    if (current.id !== id) mission(id)
    editor.focus({ preventScroll: true })
  }
}
