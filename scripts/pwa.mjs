import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Explicit public assets plus Vite-emitted bundles only. No directory crawl:
// user exports, source maps and build leftovers must never enter the shell.
const publicFiles = [
  'index.html',
  'connect.html',
  'panel.html',
  'manifest.webmanifest',
  'student.webmanifest',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'p10-mark.svg',
  'p10-logo.svg',
  'p10-logo-reverse.svg',
  'favicon.ico',
  'classroom.webp',
  'learn-hero.webp',
  'learn-covers.webp',
  'mascot.webp',
  'buddy.webp',
  'paths.webp',
  'appearance.js',
  'traffic.js',
  'explore.js',
  'navigation.js',
  'footer.js',
  'nav-icons.svg',
  'explore.css',
  'members.js',
  'members.css',
  'courses.webp',
]

// Match the production view rewrite before Vite resolves the public index.
export function routePages(req, res, next) {
  const url = new URL(req.url, 'http://localhost')
  if ((url.pathname === '/' || url.pathname === '/index.html') && url.searchParams.has('view')) {
    url.pathname = '/panel.html'
    req.url = url.pathname + url.search
  }
  if (url.pathname === '/panel.html' || url.pathname.startsWith('/api/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  }
  next()
}

export function writeWorker(directory, emittedFiles) {
  const bundles = emittedFiles.filter(
    (file) =>
      !file.startsWith('assets/buddy3d-') && /^assets\/[\w.-]+\.(js|css|woff2|webp|svg|png)$/.test(file),
  )
  const entries = [...publicFiles, ...bundles].sort().map((file) => {
    const bytes = readFileSync(join(directory, file))
    const digest = createHash('sha256').update(bytes).digest('base64')
    return [file === 'index.html' ? '/' : '/' + file, 'sha256-' + digest]
  })
  const template = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
  const source = template.replace('__SHELL_FILES__', JSON.stringify(Object.fromEntries(entries)))
  const revision = createHash('sha256').update(source).digest('hex').slice(0, 24)
  writeFileSync(join(directory, 'sw.js'), source.replace('__REVISION__', revision))
}
