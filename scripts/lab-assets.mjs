import { copyFileSync, createReadStream, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The runtime is only fetched after opening the lab and pressing Run.
// Keep these assets outside Vite's generated bundles and the PWA precache.
const roots = new URL('../node_modules/', import.meta.url)
const files = new Map(
  [
    ['pyodide.js', 'pyodide/pyodide.js'],
    ['pyodide.asm.js', 'pyodide/pyodide.asm.js'],
    ['pyodide.asm.wasm', 'pyodide/pyodide.asm.wasm'],
    ['python_stdlib.zip', 'pyodide/python_stdlib.zip'],
    ['pyodide-lock.json', 'pyodide/pyodide-lock.json'],
    ['dom.js', 'linkedom/worker.js'],
    ['linkedom-license.txt', 'linkedom/LICENSE'],
  ].map(([name, path]) => [name, fileURLToPath(new URL(path, roots))]),
)

export function copyLabAssets(outDir) {
  const dir = join(outDir, 'lab', 'runtime')
  mkdirSync(dir, { recursive: true })
  for (const [name, path] of files) copyFileSync(path, join(dir, name))
}

export function serveLabAssets(req, res, next) {
  const { pathname } = new URL(req.url, 'http://localhost')
  const prefix = '/lab/runtime/'
  if (!pathname.startsWith(prefix) || !['GET', 'HEAD'].includes(req.method)) return next()
  const file = files.get(pathname.slice(prefix.length))
  if (!file) return next()
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/octet-stream')
  if (req.method === 'HEAD') return res.end()
  createReadStream(file).on('error', next).pipe(res)
}
