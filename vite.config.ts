import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'p10-local-api',
      async configureServer(server) {
        const env = loadEnv(mode, process.cwd(), ['ADMIN_', 'P10_'])
        for (const [key, value] of Object.entries(env)) process.env[key] ??= value
        const { default: api } = await import('./api/academy.js')
        server.middlewares.use('/api/academy', api)
      },
    },
  ],
  server: { port: 5173, strictPort: true },
}))
