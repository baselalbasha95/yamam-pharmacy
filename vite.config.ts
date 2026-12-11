import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' lets the build run from any folder or static host (GitHub Pages, Cloudflare Pages, a USB stick + local server)
export default defineConfig({
  base: './',
  plugins: [react()],
  // short commit id of the deployed build (Cloudflare Workers Builds sets WORKERS_CI_COMMIT_SHA); sent with test notes
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) || 'local') },
  // two pages: the app (index.html) and the stand-alone customer page (store.html, small, no login)
  build: { rollupOptions: { input: { main: 'index.html', store: 'store.html' } } },
})
