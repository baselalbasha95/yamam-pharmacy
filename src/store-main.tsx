// Stand-alone customer page (store.html): a separate small bundle, no login, no database.
// It reads store.json from the same folder (exported from Settings › Customer page), or falls back to a #store=… link.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import Store, { readStoreLink, type StoreCard } from './pages/Store';
import { applyFx, startTilt, startRipple } from './fx';

applyFx('auto'); startTilt(); startRipple();
const root = createRoot(document.getElementById('root')!);
(async () => {
  let card: StoreCard | null = readStoreLink();
  if (!card && location.hash === '#preview') { try { card = JSON.parse(localStorage.getItem('storePreview') || 'null'); } catch { /* none */ } } // preview from Settings, photos included
  if (!card) {
    try { const r = await fetch('./store.json', { cache: 'no-store' }); if (r.ok) card = await r.json(); } catch { /* offline */ }
  }
  root.render(<StrictMode>{card ? <Store card={card} /> : <div className="store"><div className="store-card">الصفحة لسا ما انجهّزت. / This page is not set up yet.</div></div>}</StrictMode>);
})();
