import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { writeWorker } from './scripts/pwa.mjs'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'p10-offline-shell',
      apply: 'build',
      writeBundle({ dir }, bundle) {
        if (!dir) throw new Error('P10 requires a build output directory')
        writeWorker(dir, Object.keys(bundle))
      },
    },
    {
      name: 'p10-local-api',
      async configureServer(server) {
        const env = loadEnv(mode, process.cwd(), ['ADMIN_', 'P10_'])
        for (const [key, value] of Object.entries(env)) process.env[key] ??= value
        const { default: api } = await import('./api/academy.js')
        const { default: video } = await import('./api/video.js')
        server.middlewares.use('/api/academy', api)
        server.middlewares.use('/api/video', video)
      },
    },
  ],
  server: { port: 5173, strictPort: true },
}))
