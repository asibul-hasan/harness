import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

const daemonTarget = process.env.AIDLY_DAEMON_URL || 'http://127.0.0.1:4310'

export default defineConfig(({ mode }) => ({
  base: '/',
  build: {
    sourcemap: mode === 'development' ? 'inline' : false,
    minify: mode !== 'development',
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    host: process.env.HOST || '127.0.0.1',
    port: parseInt(process.env.PORT || '5173', 10),
    strictPort: false,
    proxy: {
      '/api': {
        target: daemonTarget,
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: process.env.HOST || '127.0.0.1',
    port: parseInt(process.env.PORT || '4173', 10),
  },
}))
