import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { autoCloud } from './site';
import { SettingsProvider } from './settings';
import Dexie from 'dexie';
import { db } from './db';
import { installHooks, startSync, readJoinLink, saveConfig, getConfig } from './sync';
import { getSite } from './site';
import { DEMO, demoResetIfNeeded } from './demo';
import { loadSample, applySampleIcons } from './seed';
import { askAppPermissions } from './components/AppLinks';
import { AuthGate } from './auth';
import './install'; // start listening for the browser's install offer as early as possible
import { applyZoom, watchZoom } from './zoom';
import { watchViewport } from './viewport';
import { applyFx, startTilt, startRipple, startReveal, watchTopbar } from './fx';
watchZoom(); applyZoom('auto'); // until settings load
watchViewport();
applyFx('auto'); // until settings load
startTilt(); startRipple(); startReveal(); watchTopbar();

// Ask the browser to keep the local database even when storage is low.
navigator.storage?.persist?.().catch(() => {});

if ('serviceWorker' in navigator && location.protocol !== 'file:' && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

import Store, { readStoreLink } from './pages/Store';

// customer page: everything is inside the link, so it opens without login, data or server
const storeCard = readStoreLink();
if (storeCard) {
  createRoot(document.getElementById('root')!).render(<StrictMode><Store card={storeCard} /></StrictMode>);
} else (async () => {
  // demo builds: wipe the device once per reset id, then load sample data on a fresh device
  await demoResetIfNeeded(async () => { db.close(); await Dexie.delete('pharmacy'); await db.open(); });
  installHooks();
  // opened from "connect another device" link: take this pharmacy's data from the cloud instead of starting fresh
  // (the pharmacy PC opens such a link on every start: already connected = nothing to do)
  const join = readJoinLink(), now = join && await getConfig();
  if (join && now && now.enabled && now.key === join.k && now.url === join.u) history.replaceState(null, '', location.pathname + location.search);
  else if (join) {
    const hasData = (await db.items.count()) > 0 || (await db.users.count()) > 0;
    const ok = !hasData || confirm('هالجهاز فيه بيانات. بدك تمسحها وتاخد بيانات الصيدلية من السحابة؟\nThis device has data. Replace it with the pharmacy data from the cloud?');
    if (ok) {
      if (hasData) { db.close(); await Dexie.delete('pharmacy'); await db.open(); }
      await db.settings.bulkPut([{ key: 'sampleLoaded', value: true }, { key: 'joining', value: true }, { key: 'devicePrefix', value: [0, 0].map(() => 'BCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random() * 22)]).join('') }]); // two letters: hardly ever the same as another device's
      await saveConfig({ enabled: true, url: join.u, key: join.k, intervalSec: 20 });
    }
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (DEMO && (await db.items.count()) === 0 && !(await db.settings.get('sampleLoaded')) && !(await getSite(3000))?.claimed) { await loadSample(); await db.settings.put({ key: 'sampleLoaded', value: true }); }
  // one pharmacy per site: a separate (test) device is cleared before its lock screen shows (never waits long offline)
  await Promise.race([autoCloud().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
  setTimeout(() => { void askAppPermissions(); }, 2500); // Android app, first open
  for (const t of [20000, 90000, 300000]) setTimeout(() => { applySampleIcons().catch(() => {}); }, t); // after syncs have brought the items
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider><AuthGate><App /></AuthGate></SettingsProvider>
  </StrictMode>,
  );
  startSync();
})();
