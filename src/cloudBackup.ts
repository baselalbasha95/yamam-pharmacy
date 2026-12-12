// Daily online backup: the whole database (exportAll) is gzipped and ENCRYPTED here with the pharmacy's backup key, then
// stored by the Worker on GitHub (backups/<fp>/<date>.bin, last 14 days). The key never leaves the pharmacy's devices
// (db.shared 'backupKey', synced); the owner keeps a copy as a "recovery code" to restore on a new device if all are lost.
import { db, exportAll, importAll } from './db';
import { today } from './util';

type BK = { k: string; saved?: number; lastDay?: string };
const C = () => crypto.subtle;
const b64 = (a: Uint8Array) => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const ok = () => typeof crypto !== 'undefined' && !!crypto.subtle && typeof CompressionStream !== 'undefined';

async function ids(k: string) {
  const raw = unb64(k);
  return { raw, fp: hex(await C().digest('SHA-256', raw)).slice(0, 12), token: hex(await C().digest('SHA-256', new Uint8Array([...raw, ...new TextEncoder().encode('write')]))) };
}
async function stream(data: Uint8Array, t: CompressionStream | DecompressionStream) { return new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(t)).arrayBuffer()); }

/** The backup key, made once (shared by all devices through sync). */
export async function backupKey(): Promise<BK | null> {
  if (!ok()) return null;
  const v = (await db.shared.get('backupKey'))?.value as BK | undefined;
  if (v?.k) return v;
  const n: BK = { k: b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };
  await db.shared.put({ key: 'backupKey', value: n });
  return n;
}
export async function markCodeSaved() { const v = await backupKey(); if (v) await db.shared.put({ key: 'backupKey', value: { ...v, saved: Date.now() } }); }

let online = true; let busy = false;
export type BackupResult = { ok: boolean; day?: string; error?: string; size?: number };
/** Back up now (or only if today's backup is missing, unless `force`). */
export async function backupNow(force = false): Promise<BackupResult> {
  if (!online || busy || !navigator.onLine) return { ok: false, error: 'offline' };
  const v = await backupKey(); if (!v) return { ok: false, error: 'no crypto' };
  const day = today();
  if (!force && v.lastDay === day) return { ok: true, day };
  if (!(await db.items.count()) && !(await db.sales.count())) return { ok: false, error: 'empty' };
  busy = true;
  try {
    const { raw, fp, token } = await ids(v.k);
    const zipped = await stream(new TextEncoder().encode(JSON.stringify(await exportAll())), new CompressionStream('gzip'));
    const key = await C().importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await C().encrypt({ name: 'AES-GCM', iv }, key, zipped));
    const file = new Uint8Array(12 + ct.length); file.set(iv); file.set(ct, 12);
    const r = await fetch(`./api/backup?fp=${fp}&d=${day}`, { method: 'PUT', headers: { 'content-type': 'text/plain', 'x-backup-token': token }, body: b64(file) });
    if (r.status === 404 || r.status === 405) { online = false; return { ok: false, error: 'no server' }; }
    if (!r.ok) return { ok: false, error: `${r.status} ${(await r.text()).slice(0, 120)}` };
    await db.shared.put({ key: 'backupKey', value: { ...(await backupKey())!, lastDay: day } });
    return { ok: true, day, size: file.length };
  } catch (e) { return { ok: false, error: (e as Error).message }; } finally { busy = false; }
}

/** Dates that exist online for a recovery code. */
export async function listBackups(code: string): Promise<{ d: string; size: number }[]> {
  const { fp } = await ids(code.trim());
  const r = await fetch(`./api/backup?fp=${fp}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return ((await r.json()) as { dates: { d: string; size: number }[] }).dates;
}

/** Replace this device's data with the online backup of that day. */
export async function restoreBackup(code: string, day: string) {
  const c = code.trim();
  const { raw, fp } = await ids(c);
  const r = await fetch(`./api/backup/file?fp=${fp}&d=${day}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  const file = new Uint8Array(await r.arrayBuffer());
  const key = await C().importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  let plain: Uint8Array;
  try { plain = new Uint8Array(await C().decrypt({ name: 'AES-GCM', iv: file.slice(0, 12) }, key, file.slice(12))); } catch { throw new Error('wrong code'); }
  await importAll(JSON.parse(new TextDecoder().decode(await stream(plain, new DecompressionStream('gzip')))));
  await db.shared.put({ key: 'backupKey', value: { k: c, saved: Date.now(), lastDay: day } }); // keep backing up to the same place
}

/** Once a day, a little after the app opens (and every 6 hours while it stays open). */
export function startCloudBackup() {
  if (!ok()) return;
  const run = () => { void backupNow(); };
  setTimeout(run, 25000);
  setInterval(run, 6 * 3600 * 1000);
}
