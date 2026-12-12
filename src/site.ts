// One pharmacy per site, synced through the cloud with no setup:
// - the first device that has an owner "claims" the site and gets the sync key (stored in its sync config);
// - any other device signs in with a user name + PIN, checked by the cloud (worker/syncdb.ts login, with lockout),
//   and receives the same key, then downloads everything.
import { db } from './db';
import { cloudUrl, getConfig, saveConfig, syncNow } from './sync';

export type SiteUser = { id: string; name: string; role: string };
export const siteCapable = () => (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) && location.port !== '8090' && typeof crypto !== 'undefined' && !!crypto.subtle;

/** The site's pharmacy, or null when there is no cloud here (pharmacy PC server, offline). */
export async function getSite(timeoutMs = 5000): Promise<{ claimed: boolean; users: SiteUser[] } | null> {
  if (!siteCapable()) return null;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch('./api/site', { cache: 'no-store', signal: ctl.signal }); clearTimeout(t);
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

async function useKey(key: string) {
  if (!((await db.settings.get('devicePrefix'))?.value)) await db.settings.put({ key: 'devicePrefix', value: 'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random() * 23)] });
  await saveConfig({ enabled: true, url: cloudUrl(), key, intervalSec: 20 });
}

/** On every start of a device that has users: make sure it syncs with the site's pharmacy. */
export async function autoCloud() {
  const c = await getConfig();
  if (!siteCapable()) return;
  const onCloud = !!c.url && c.url === cloudUrl() && c.key.length >= 16;
  if (c.url && !onCloud) return;                             // PocketBase on the pharmacy PC
  if (!(await db.users.count())) return;                     // the sign-in screen handles new devices
  const site = await getSite(); if (!site) return;
  if (onCloud) {                                             // already syncing: claim the site with the same key if it is free
    if (!site.claimed) await fetch('./api/site/claim', { method: 'POST', headers: { 'x-sync-key': c.key } });
    return;
  }
  if (!site.claimed) {
    const r = await fetch('./api/site/claim', { method: 'POST' });
    if (r.ok) { await useKey(((await r.json()) as { key: string }).key); await db.settings.delete('cloudOther'); syncNow(); return; }
  }
  await db.settings.put({ key: 'cloudOther', value: true }); // this device has its own data, the site belongs to another pharmacy
}

/** Sign a device in to the site's pharmacy. Returns '' on success or an error code. */
/** `wipe`: replace this device's own data first (a device that already had a pharmacy of its own). */
export async function siteLogin(userId: string, pin: string, wipe?: () => Promise<void>): Promise<{ ok: boolean; error?: string; wait?: number }> {
  const r = await fetch('./api/site/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId, pin }) });
  const j = await r.json().catch(() => ({})) as { key?: string; error?: string; wait?: number };
  if (!j.key) return { ok: false, error: j.error || String(r.status), wait: j.wait };
  if (wipe) await wipe(); // before the key is saved, so nothing of this device's old data is pushed
  await db.settings.bulkPut([{ key: 'sampleLoaded', value: true }, { key: 'joining', value: true }]);
  await db.settings.delete('cloudOther');
  await useKey(j.key); syncNow();
  return { ok: true };
}

/** Owner only: give the site back (e.g. it was claimed by the wrong device). This device stops syncing. */
export async function releaseSite() {
  const c = await getConfig();
  await fetch('./api/site/release', { method: 'POST', headers: { 'x-sync-key': c.key } });
  await saveConfig({ ...c, enabled: false, url: '', key: '' });
}
