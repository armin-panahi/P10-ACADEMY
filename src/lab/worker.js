// Loaded as text by Vite, only executed by the disposable sandbox worker.
self.onmessage = async ({ data: { mode, code, markup, runtime } }) => {
  const send = self.postMessage.bind(self)
  let output = ''
  const log = (...values) => {
    const text = values
      .map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v)))
      .join(' ')
    if (output.length + text.length > 12000) throw new Error('خروجی خیلی طولانی شد.')
    output += text + '\n'
  }
  try {
    if (mode === 'python') {
      // Pyodide expects absolute URLs. Serve its resources from the buffers
      // supplied by the parent, with no fetch fallback or external packages.
      const indexURL = 'https://runtime.invalid/'
      self.fetch = async (url) => {
        const name = String(url).slice(indexURL.length)
        if (!String(url).startsWith(indexURL) || !Object.hasOwn(runtime, name)) {
          throw new Error('فقط کتابخانه‌های داخلی پایتون در دسترس‌اند.')
        }
        const type = name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'
        return new Response(runtime[name], { headers: { 'Content-Type': type } })
      }
      const py = await self.loadPyodide({
        indexURL,
        packageBaseUrl: indexURL,
        stdout: log,
        stderr: log,
      })
      send({ ready: true })
      py.runPython(code)
      send({ output })
    } else {
      const url = URL.createObjectURL(new Blob([runtime['dom.js']], { type: 'text/javascript' }))
      const { parseHTML } = await import(url)
      URL.revokeObjectURL(url)
      const { window, document } = parseHTML(
        '<!doctype html><html><head></head><body></body></html>',
      )
      document.body.innerHTML = markup
      const console = { log, warn: log, info: log, error: log }
      send({ ready: true })
      const execute = new Function('window', 'document', 'console', '"use strict";\n' + code)
      execute(window, document, console)
      send({ output, html: document.body.innerHTML })
    }
  } catch (error) {
    send({ output, error: String(error).slice(-3000) })
  }
}
