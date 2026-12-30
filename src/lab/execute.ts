import worker from './worker.js?raw'

export type Program = { mode: 'web' | 'python'; code: string; styles: string; markup: string }
type Result = { output: string; html: string; error: string }
const python = [
  'pyodide.js',
  'pyodide.asm.js',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
]
const cached = new Map<string, ArrayBuffer>()

async function asset(name: string, signal: AbortSignal) {
  if (!cached.has(name)) {
    const response = await fetch('/lab/runtime/' + name, { credentials: 'omit', signal })
    if (!response.ok) throw new Error('دریافت ابزار اجرا انجام نشد. اتصال اینترنت رو بررسی کن.')
    const buffer = await response.arrayBuffer()
    if (!signal.aborted) cached.set(name, buffer)
  }
  return cached.get(name)
}

// A fresh frame prevents any code, storage or worker from carrying over.
export async function execute(
  host: HTMLElement,
  program: Program,
  signal: AbortSignal,
  ready: () => void,
) {
  host.replaceChildren()
  const files = program.mode === 'python' ? python : ['dom.js']
  const runtime = Object.fromEntries(
    await Promise.all(files.map(async (name) => [name, await asset(name, signal)])),
  )
  signal.throwIfAborted()
  let workerSource = worker
  if (program.mode === 'python') {
    const decode = new TextDecoder()
    workerSource =
      decode.decode(runtime['pyodide.asm.js']) +
      '\n' +
      decode.decode(runtime['pyodide.js']) +
      '\n' +
      worker
    delete runtime['pyodide.asm.js']
    delete runtime['pyodide.js']
  }
  return new Promise<Result>((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.sandbox.add('allow-scripts')
    frame.title = 'پیش‌نمایش وب'
    frame.hidden = program.mode === 'python'
    frame.referrerPolicy = 'no-referrer'
    const { port1, port2 } = new MessageChannel()
    let timer: number
    const close = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      port1.close()
    }
    const abort = () => {
      close()
      frame.remove()
      reject(
        new Error(signal.aborted ? 'اجرا متوقف شد.' : 'زمان اجرا تموم شد. حلقه‌ها رو بررسی کن.'),
      )
    }
    signal.addEventListener('abort', abort, { once: true })
    timer = window.setTimeout(abort, 20000)
    let running = false
    port1.onmessage = ({ data }) => {
      if (data.ready) {
        if (!running) {
          running = true
          clearTimeout(timer)
          timer = window.setTimeout(abort, 3500)
          ready()
        }
        return
      }
      close()
      if (frame.hidden || data.error) frame.remove()
      resolve(data)
    }
    frame.addEventListener(
      'load',
      () => {
        frame.contentWindow?.postMessage({ workerSource, payload: { ...program, runtime } }, '*', [
          port2,
        ])
      },
      { once: true },
    )
    frame.src = '/lab/runner.html'
    host.append(frame)
  })
}
