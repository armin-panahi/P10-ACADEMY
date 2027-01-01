import { colors, parseProgram } from './commands'

export function bindPlayground() {
  const root = document.querySelector<HTMLElement>('#playground')!
  const code = root.querySelector('textarea')!
  const source = code.defaultValue
  const gutter = root.querySelector<HTMLElement>('#gutter')!
  const highlight = root.querySelector('pre')!
  const stage = root.querySelector<HTMLElement>('.stage')!
  const sprite = stage.querySelector<HTMLElement>('.sprite')!
  const buddy = sprite.querySelector<HTMLButtonElement>('.buddy')!
  const speech = stage.querySelector<HTMLElement>('#speech')!
  const feedback = root.querySelector<HTMLElement>('#feedback')!
  const problem = root.querySelector<HTMLElement>('#problem')!
  const run = root.querySelector<HTMLButtonElement>('#run')!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let execution = 0

  function paint() {
    problem.hidden = true
    code.removeAttribute('aria-invalid')
    code.removeAttribute('aria-errormessage')
    const rows = code.value.split('\n')
    gutter.textContent = rows.map((_, i) => i + 1).join('\n')
    // Only literal text nodes, including when the student pastes markup.
    const text = document.createDocumentFragment()
    for (const token of code.value.split(
      /(\b(?:say|jump|color|move)\b|".*?"|'.*?'|[+-]?[\d۰-۹٠-٩]+)/gi,
    )) {
      const part = document.createElement('span')
      if (/^[a-z]/i.test(token)) part.className = 'keyword'
      if (/^["'+\d۰-۹٠-٩-]/.test(token)) part.className = 'literal'
      part.textContent = token
      text.append(part)
    }
    text.append('\u200b') // Retain the last blank line when scrolling a long program.
    highlight.replaceChildren(text)
    syncScroll()
  }
  function syncScroll() {
    gutter.scrollTop = highlight.scrollTop = code.scrollTop
    highlight.scrollLeft = code.scrollLeft
  }
  function resetStage() {
    execution++
    stage.removeAttribute('aria-busy')
    sprite.style.removeProperty('transform')
    buddy.style.removeProperty('filter')
    buddy.getAnimations().forEach((a) => a.cancel())
    speech.hidden = false
    speech.textContent = 'سلام!'
    feedback.textContent = ''
  }
  function error(text: string) {
    execution++
    stage.removeAttribute('aria-busy')
    feedback.textContent = ''
    problem.textContent = text
    problem.hidden = false
    code.setAttribute('aria-invalid', 'true')
    code.setAttribute('aria-errormessage', 'problem')
  }
  async function play() {
    const program = parseProgram(code.value)
    if ('error' in program) {
      error('خط ' + program.line.toLocaleString('fa-IR') + ' — ' + program.error)
      return
    }
    paint()
    resetStage()
    const current = execution
    stage.setAttribute('aria-busy', 'true')
    feedback.textContent = 'در حال اجرای دستورها…'
    speech.hidden = true
    let color: keyof typeof colors = 'yellow'
    let offset = 0
    let jumps = 0
    for (const command of program.commands) {
      let delay = 360
      switch (command.op) {
        case 'say':
          speech.textContent = command.text
          speech.hidden = false
          delay = 600
          break
        case 'move':
          offset = command.x
          sprite.style.transform = 'translateX(' + offset + 'px)'
          break
        case 'color':
          color = command.color
          buddy.style.filter = 'hue-rotate(' + colors[color][1] + 'deg)'
          break
        case 'jump':
          jumps++
          if (!reduce.matches)
            buddy.animate(
              [
                { transform: 'translateY(0)', easing: 'cubic-bezier(.15,.55,.4,1)' },
                { transform: 'translateY(-21%)', easing: 'cubic-bezier(.5,0,.8,.55)' },
                { transform: 'translateY(0)' },
              ],
              { duration: 480 },
            )
          delay = 510
          break
      }
      if (!reduce.matches) await new Promise((resolve) => setTimeout(resolve, delay))
      if (execution !== current) return
    }
    stage.removeAttribute('aria-busy')
    const status = [
      'اجرا شد' + ' — ' + 'رنگ ' + colors[color][0],
      speech.hidden ? '' : speech.textContent,
      offset
        ? Math.abs(offset).toLocaleString('fa-IR') + (offset > 0 ? ' پیکسل به راست' : ' پیکسل به چپ')
        : 'وسط صفحه',
      jumps ? jumps.toLocaleString('fa-IR') + ' پرش' : '',
    ]
    feedback.textContent = status.filter(Boolean).join('، ')
  }
  code.oninput = paint
  code.onscroll = syncScroll
  code.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void play()
    }
  }
  run.onclick = play
  root.querySelector<HTMLButtonElement>('#restore')!.onclick = () => {
    code.value = source
    code.scrollTop = code.scrollLeft = 0
    resetStage()
    paint()
    feedback.textContent = 'کد و خروجی به حالت اول برگشتن.'
  }
  root.querySelectorAll<HTMLButtonElement>('.commands button').forEach((button) => {
    button.onclick = () => {
      const text = code.value.trimEnd()
      const next = (text ? text + '\n' : '') + button.textContent!.trim()
      if (next.length > code.maxLength || next.split('\n').length > 12) {
        error('جای خالی برای دستور دیگه‌ای نیست. یک خط رو پاک کن و دوباره امتحان کن.')
        problem.scrollIntoView({ block: 'nearest' })
        return
      }
      code.value = next
      code.focus()
      code.setSelectionRange(next.length, next.length)
      code.scrollTop = code.scrollHeight
      paint()
    }
  })
  paint()
}
