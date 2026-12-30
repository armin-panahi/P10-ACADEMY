import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { loadEnv, preview } from 'vite'
import { routePages } from './pwa.mjs'

// Both modes run on loopback. Only an explicit --local uses the everyday data file.
if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
  throw new Error('Local P10 preview cannot run in production')
}
const { values } = parseArgs({
  options: {
    port: { type: 'string' },
    local: { type: 'boolean', default: false },
    outDir: { type: 'string', default: 'dist' },
  },
})
const port = Number(values.port ?? (values.local ? 4174 : 4173))
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid preview port')
if (!existsSync(join(values.outDir, 'sw.js'))) throw new Error('Run npm run build before preview')

process.env.NODE_ENV = 'development'
const env = loadEnv('development', process.cwd(), ['ADMIN_', 'P10_'])
for (const [key, value] of Object.entries(env)) process.env[key] ??= value
if (!values.local) {
  process.env.P10_LOCAL_PREVIEW = '1'
  process.env.P10_DATA_FILE =
    process.env.P10_PREVIEW_DATA_FILE || join(homedir(), '.p10-academy', 'preview.json')
} else {
  delete process.env.P10_LOCAL_PREVIEW
}
const { publicApi } = await import('./public-api.mjs')
const { default: api } = await import('../api/academy.js')
const { default: video } = await import('../api/video.js')
const { default: requests } = await import('../api/requests.js')
const { routes } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const common = routes.find((rule) => rule.src === '/(.*)').headers
const policies = routes.filter(({ headers }) => headers?.['Content-Security-Policy'])
const probe = routes.find(({ headers }) => headers?.['Access-Control-Allow-Origin'])

const server = await preview({
  mode: 'development',
  build: { outDir: values.outDir },
  preview: {
    host: '127.0.0.1',
    cors: false,
    port,
    strictPort: true,
    headers: common,
  },
  plugins: [
    {
      name: 'p10-preview-api',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const { pathname, searchParams } = new URL(req.url, 'http://localhost')
          const rule = policies.find(({ src }) => new RegExp('^' + src + '$').test(pathname))
          for (const [key, value] of Object.entries(rule.headers)) res.setHeader(key, value)
          if (
            pathname === '/' &&
            !searchParams.has('view') &&
            /^\d+$/.test(searchParams.get('p10-check'))
          ) {
            for (const [key, value] of Object.entries(probe.headers)) res.setHeader(key, value)
          }
          next()
        })
        server.middlewares.use(routePages)
        publicApi(server.middlewares)
        server.middlewares.use('/api/academy', api)
        server.middlewares.use('/api/video', video)
        server.middlewares.use('/api/requests', requests)
      },
    },
  ],
})
server.printUrls()
