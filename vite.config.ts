import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// every build gets its own version; the app checks version.json now and then and updates itself (src/update.ts)
const VERSION = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) || 'local') + '-' + Date.now().toString(36)
const versionFile: Plugin = { name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: VERSION }) }) } }

// base './' lets the build run from any folder or static host (GitHub Pages, Cloudflare Pages, a USB stick + local server)
export default defineConfig({
  base: './',
  plugins: [react(), versionFile],
  // short commit id of the deployed build (Cloudflare Workers Builds sets WORKERS_CI_COMMIT_SHA); sent with test notes
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(VERSION), 'import.meta.env.VITE_BUILD_ID': JSON.stringify((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) || 'local') },
  // two pages: the app (index.html) and the stand-alone customer page (store.html, small, no login)
  build: { rollupOptions: { input: { main: 'index.html', store: 'store.html', shop: 'shop.html' } } },
})
