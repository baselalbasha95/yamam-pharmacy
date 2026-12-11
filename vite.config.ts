import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' lets the build run from any folder or static host (GitHub Pages, Cloudflare Pages, a USB stick + local server)
export default defineConfig({
  base: './',
  plugins: [react()],
  // two pages: the app (index.html) and the stand-alone customer page (store.html, small, no login)
  build: { rollupOptions: { input: { main: 'index.html', store: 'store.html' } } },
})
