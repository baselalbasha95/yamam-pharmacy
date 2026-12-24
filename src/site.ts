// One pharmacy per site, synced through the cloud with no setup:
// - the first device that has an owner "claims" the site and gets the sync key (stored in its sync config);
// - any other device signs in with a user name + PIN, checked by the cloud (worker/syncdb.ts login, with lockout),
//   and receives the same key, then downloads everything.
import Dexie from 'dexie';
import { db, exportAll } from './db';
import { today } from './util';
import { downloadText } from './saveFile';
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
  if ((await db.settings.get('unlinked'))?.value) return;    // taken off the cloud on purpose: stays alone until linked again
  const onCloud = !!c.url && c.url === cloudUrl() && c.key.length >= 16;
  if (c.url && !onCloud) return;                             // PocketBase on the pharmacy PC
  if (!(await db.users.count())) return;                     // the sign-in screen handles new devices
  const site = await getSite(); if (!site) return;
  if (onCloud) {                                             // already syncing: claim the site with the same key if it is free
    if (!site.claimed) { await fetch('./api/site/claim', { method: 'POST', headers: { 'x-sync-key': c.key } }); return; }
    const r = await fetch('./api/site/mine', { method: 'POST', headers: { 'x-sync-key': c.key } }).then((x) => x.json()).catch(() => null) as { mine?: boolean } | null;
    if (!r || r.mine !== false) return;                      // ours (or could not tell: change nothing)
  } else if (!site.claimed) {
    const r = await fetch('./api/site/claim', { method: 'POST' });
    if (r.ok) { await useKey(((await r.json()) as { key: string }).key); syncNow(); return; }
    return;
  }
  // Basel: one pharmacy per site. A device with its own separate data (an old test) is cleared, and then signs in
  // with an account the owner made (the cloud sign-in screen). Its data never reaches the site's pharmacy.
  // But work somebody did here is never thrown away without asking, and a copy is saved first.
  const work = await db.sales.filter((x) => !!x.userId).count() + await db.purchases.count() + await db.payments.filter((x) => !!x.userId).count();
  if (work && !confirm(`هالجهاز عليه بيانات لحالها (${work} فاتورة ودفعة) مش تبع صيدلية هالموقع.\nموافق: منحفظلك نسخة منها كملف، وبعدين بتنمسح وبتفوتي بحسابك.\nإلغاء: الجهاز بيضل لحالو بلا مزامنة.\n\nThis device has its own data (${work} invoices and payments), not part of this site's pharmacy.\nOK: a copy is saved as a file, then it is cleared and you sign in.\nCancel: it stays on its own, not synced.`)) {
    await db.settings.put({ key: 'unlinked', value: { key: '' } }); return;
  }
  if (work) { if (!(await saveCopy('before-clear'))) return; await new Promise((r) => setTimeout(r, 1500)); } // no copy, no clearing: asked again at the next start
  await wipeThisDevice(); location.reload();
}

/** Save everything on this device as a backup file. false: there is no copy, so do not go on with what needed one. */
export async function saveCopy(tag: string) { return downloadText(`pharmacy-${tag}-${today()}.json`, JSON.stringify(await exportAll()), 'application/json'); }

/** Clear this device's pharmacy data and settings (keeps only the device code and language). */
export async function wipeThisDevice() {
  const keep = (await db.settings.bulkGet(['devicePrefix', 'lang'])).filter(Boolean) as { key: string; value: unknown }[];
  db.close(); await Dexie.delete('pharmacy'); await db.open();
  await db.settings.bulkPut(keep);
}

/** Sign a device in to the site's pharmacy. Returns '' on success or an error code. */
/** `wipe`: replace this device's own data first (a device that already had a pharmacy of its own). */
export async function siteLogin(userId: string, pin: string, wipe?: () => Promise<void>): Promise<{ ok: boolean; error?: string; wait?: number }> {
  const r = await fetch('./api/site/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId, pin }) });
  const j = await r.json().catch(() => ({})) as { key?: string; error?: string; wait?: number };
  if (!j.key) return { ok: false, error: j.error || String(r.status), wait: j.wait };
  if (wipe) await wipe(); // before the key is saved, so nothing of this device's old data is pushed
  await db.settings.bulkPut([{ key: 'sampleLoaded', value: true }, { key: 'joining', value: true }]);
  await useKey(j.key); syncNow();
  return { ok: true };
}

/** Owner only: give the site back (e.g. it was claimed by the wrong device). This device stops syncing. */
export async function releaseSite() {
  const c = await getConfig();
  await fetch('./api/site/release', { method: 'POST', headers: { 'x-sync-key': c.key } });
  await db.settings.put({ key: 'unlinked', value: { key: c.key } }); // or the next start would claim the site again
  await saveConfig({ ...c, enabled: false, url: '', key: '' });
}
/** Back to the cloud after releaseSite(), with the key it had. The next start claims the free site, or checks whose it is. */
export async function relinkSite() {
  const key = ((await db.settings.get('unlinked'))?.value as { key?: string } | undefined)?.key || '';
  await db.settings.delete('unlinked');
  if (key.length >= 16) await saveConfig({ enabled: true, url: cloudUrl(), key, intervalSec: 20 });
}
