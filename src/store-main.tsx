// Stand-alone customer page (store.html): a separate small bundle, no login, no database.
// It reads store.json from the same folder (exported from Settings › Customer page), or falls back to a #store=… link.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import Store, { readStoreLink, type StoreCard } from './pages/Store';
import { applyFx, startTilt, startRipple } from './fx';

applyFx('auto'); startTilt(); startRipple();
import('./install');
// the customer page updates by itself too (same as the app): checks version.json, reloads when nobody is typing or ordering
import('./update').then((u) => u.startAutoUpdate({ bar: true })); // catches the browser's install offer early (the button shows it)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) navigator.serviceWorker.register('./sw.js').catch(() => { /* not allowed here */ });
const root = createRoot(document.getElementById('root')!);
(async () => {
  let card: StoreCard | null = readStoreLink();
  if (!card && location.hash === '#preview') { try { card = JSON.parse(localStorage.getItem('storePreview') || 'null'); } catch { /* none */ } } // preview from Settings, photos included
  if (!card) { // published by the pharmacy app itself (storePublish.ts): ?p=<fingerprint>, or the latest one
    const p = new URLSearchParams(location.search).get('p');
    try { const r = await fetch('./api/store' + (p ? '?p=' + encodeURIComponent(p) : '')); if (r.ok) card = await r.json(); } catch { /* offline */ }
  }
  if (!card) { // pharmacy PC server (no Worker): store.json uploaded next to the page
    try { const r = await fetch('./store.json', { cache: 'no-store' }); if (r.ok) card = await r.json(); } catch { /* offline */ }
  }
  root.render(<StrictMode>{card ? <Store card={card} /> : <div className="store"><div className="store-card">الصفحة لسا ما انجهّزت. / This page is not set up yet.</div></div>}</StrictMode>);
})();
