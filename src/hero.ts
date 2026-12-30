type Buddy = ReturnType<typeof import('./buddy3d').buddy3D>

export function bindHero() {
  const button = document.querySelector<HTMLButtonElement>('.buddy')!
  const note = button.querySelector<HTMLElement>('.buddy-note')!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  let model: Buddy | undefined
  let loading: Promise<void> | undefined
  let visible = true
  let unavailable = false
  let timer = 0,
    hover = 0,
    greeting = 0,
    x = 0,
    y = 0
  const reset = () => {
    clearTimeout(hover)
    x = y = 0
    model?.look(0, 0)
  }
  function stop() {
    reset()
    model?.dispose()
    model = undefined
    button.classList.remove('live')
  }
  function start() {
    if (unavailable || reduce.matches || button.disabled || model) return
    loading ??= import('./buddy3d')
      .then(({ buddy3D }) => {
        if (!visible || !button.isConnected || button.disabled || reduce.matches || document.hidden)
          return
        const canvas = document.createElement('canvas')
        const gl = canvas.getContext('webgl2', { antialias: true, alpha: true })
        if (!gl) {
          unavailable = true
          return
        }
        canvas.setAttribute('aria-hidden', 'true')
        model = buddy3D(canvas, gl, button)
        canvas.addEventListener(
          'webglcontextlost',
          () => {
            unavailable = true
            stop()
          },
          { once: true },
        )
        button.append(canvas)
        button.classList.add('live')
        model.look(x, y)
      })
      .catch(() => {
        unavailable = true
        stop()
      })
      .finally(() => {
        loading = undefined
      })
    return loading
  }
  button.addEventListener('pointerenter', (e) => {
    clearTimeout(hover)
    if (e.pointerType === 'mouse' && !saver) hover = window.setTimeout(() => void start(), 180)
  })
  button.addEventListener('pointermove', (event) => {
    const r = button.getBoundingClientRect()
    x = Math.max(-1, Math.min(1, (2 * (event.clientX - r.left)) / r.width - 1))
    y = Math.max(-1, Math.min(1, (2 * (event.clientY - r.top)) / r.height - 1))
    model?.look(x, y)
  })
  button.addEventListener('pointerleave', reset)
  button.addEventListener('pointercancel', reset)
  const greetings = ['سلام، من پی‌تنم!', 'با هم کد بزنیم؟', 'بریم یه بازی بسازیم!']
  button.onclick = async () => {
    note.textContent = greetings[greeting++ % greetings.length]!
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      note.textContent = ''
    }, 2900)
    await start()
    if (note.textContent) model?.cheer()
  }
  reduce.addEventListener('change', stop)
  new MutationObserver(() => {
    if (button.disabled) stop()
  }).observe(button, { attributes: true, attributeFilter: ['disabled'] })
  window.addEventListener('pagehide', stop)
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      visible = !!entries[0]?.isIntersecting
      if (!visible) stop()
    })
    observer.observe(button)
  }
}
