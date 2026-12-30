import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyLabAssets, serveLabAssets } from './scripts/lab-assets.mjs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { routePages, writeWorker } from './scripts/pwa.mjs'

export default defineConfig(({ mode }) => ({
  appType: 'mpa',
  build: { rolldownOptions: { input: ['index.html', 'panel.html'] } },
  plugins: [
    react(),
    {
      name: 'p10-offline-shell',
      apply: 'build',
      writeBundle({ dir }, bundle) {
        if (!dir) throw new Error('P10 requires a build output directory')
        const theme = Object.keys(bundle).find((file) => /^assets\/index-.*\.css$/.test(file))
        if (!theme) throw new Error('Landing stylesheet is missing')
        copyFileSync(join(dir, theme), join(dir, 'reader-theme.css'))
        writeWorker(dir, Object.keys(bundle))
        copyLabAssets(dir)
      },
    },
    {
      name: 'p10-local-api',
      async configureServer(server) {
        const env = loadEnv(mode, process.cwd(), ['ADMIN_', 'P10_'])
        for (const [key, value] of Object.entries(env)) process.env[key] ??= value
        const { default: api } = await import('./api/academy.js')
        const { default: video } = await import('./api/video.js')
        const { default: requests } = await import('./api/requests.js')
        const { publicApi } = await import('./scripts/public-api.mjs')
        server.middlewares.use(serveLabAssets)
        server.middlewares.use(routePages)
        publicApi(server.middlewares, true)
        server.middlewares.use('/api/academy', api)
        server.middlewares.use('/api/video', video)
        server.middlewares.use('/api/requests', requests)
      },
    },
  ],
  server: { port: 5173, strictPort: true },
}))
