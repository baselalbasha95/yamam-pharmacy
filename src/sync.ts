// Sync between devices through a PocketBase server running on the pharmacy PC (or anywhere).
// - Hooks stamp every local write with updatedAt + _dirty=1, and record deletions as tombstones.
// - pull() first: fetches rows changed on the server since the last pull; then push(): sends dirty rows and tombstones.
// - Conflicts are settled per field: `_base` keeps what each edited field held before, so an edit made offline changes only
//   the fields it touched. The same field edited on two devices: the later edit wins. Rows without `_base`: later row wins.
//   Stock and balances can't conflict because they are rebuilt from insert-only `moves` / `ledger` rows (see db.ts).
import { db, SYNC_TABLES, deviceId, hooks, recomputeCaches, type SyncTable } from './db';

export interface SyncConfig { enabled: boolean; url: string; key: string; intervalSec: number }
export interface SyncState { status: 'off' | 'idle' | 'syncing' | 'error' | 'offline'; lastOk?: number; error?: string; pending?: number }

const R = '__r'; // marker on writes that come from the server (or cache rebuilds): don't stamp, don't mark dirty
const remoteDeletes = new Set<string>();

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

// ---------- change tracking ----------
export function installHooks() {
  for (const t of SYNC_TABLES) {
    const table = db.table(t);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    table.hook('creating', (_pk: unknown, obj: any) => {
      if (obj[R]) { delete obj[R]; return; }
      obj.updatedAt = Date.now(); obj._dirty = 1;
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    table.hook('updating', (mods: any, _pk: unknown, old: any) => {
      if (mods[R]) return { [R]: undefined };
      const changed = [...new Set(Object.keys(mods).filter((k) => !k.startsWith('_') && k !== 'updatedAt' && (k.includes('.') || !same(mods[k], old[k]))).map((k) => k.split('.')[0]))];
      if (!changed.length) return { updatedAt: old.updatedAt, _dirty: old._dirty, _base: old._base }; // saved without a change: not an edit
      const base = old._dirty === 1 && !old._base ? undefined : { ...old._base }; // a new row still waiting to be sent has no older version
      if (base) for (const k of changed) if (!(k in base)) base[k] = old[k];
      // never older than the version it was made from, even on a device whose clock is behind
      return { updatedAt: Math.max(Date.now(), (Number(old.updatedAt) || 0) + 1), _dirty: 1, _base: base };
    });
    table.hook('deleting', function (pk) {
      const k = `${t}:${pk}`;
      if (hooks.noTombstones) return; // restoring a backup writes its own
      if (remoteDeletes.has(k)) { remoteDeletes.delete(k); return; }
      const at = Date.now();
      this.onsuccess = () => { setTimeout(() => db.tombstones.put({ id: k, table: t, key: String(pk), at }), 0); };
    });
  }
}

// ---------- config & state ----------
export async function getConfig(): Promise<SyncConfig> {
  const v = (await db.settings.get('sync'))?.value as Partial<SyncConfig> | undefined;
  return { enabled: false, url: '', key: '', intervalSec: 20, ...v };
}
export async function saveConfig(c: SyncConfig) {
  const old = await getConfig();
  if (c.enabled && c.url && c.key && (c.url !== old.url || c.key !== old.key)) await resendAll();
  await db.settings.put({ key: 'sync', value: c }); restart();
}
/** Another database than before: it may be empty, so read it from the start and send it every row of this device. */
async function resendAll() {
  await resetPull();
  for (const t of SYNC_TABLES) await db.table(t).filter((r) => r._dirty !== 1).modify((r) => { r._dirty = 1; delete r._base; r[R] = 1; });
}

// ---------- cloud sync (worker/syncdb.ts on the same site) ----------
/** Address of the cloud database: the site this app is served from (Cloudflare Worker). */
export const cloudUrl = () => location.origin + location.pathname.replace(/[^/]*$/, '').replace(/\/$/, '');
export const newSyncKey = () => { const a = crypto.getRandomValues(new Uint8Array(18)); return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, (c) => ({ '+': 'x', '/': 'y', '=': '' })[c] as string); };
/** Link that connects another device to this pharmacy's data: <site>/#join=… (holds the address and the sync key). */
export function joinLink(c: SyncConfig, name: string) {
  const s = btoa(unescape(encodeURIComponent(JSON.stringify({ u: c.url, k: c.key, n: name })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return cloudUrl() + '/#join=' + s;
}
export function readJoinLink(): { u: string; k: string; n?: string } | null {
  const m = /^#join=([\w-]+)$/.exec(location.hash); if (!m) return null;
  try { const j = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); return j?.u && j?.k ? j : null; } catch { return null; }
}

let state: SyncState = { status: 'off' };
const listeners = new Set<(s: SyncState) => void>();
export const onSyncState = (f: (s: SyncState) => void) => { listeners.add(f); f(state); return () => { listeners.delete(f); }; };
const setState = (p: Partial<SyncState>) => { state = { ...state, ...p }; listeners.forEach((f) => f(state)); };

// ---------- server calls ----------
async function pbId(table: string, key: string) {
  // deterministic 15-char id [a-f0-9] from table+key (PocketBase ids are 15 chars a-z0-9)
  const s = `${table}:${key}`;
  if (globalThis.crypto?.subtle) {
    const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 15);
  }
  // plain-http LAN fallback: two 32-bit FNV-1a hashes
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ s.charCodeAt(i), 2246822519); }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 15);
}

async function api(c: SyncConfig, path: string, init: RequestInit = {}) {
  const res = await fetch(c.url.replace(/\/$/, '') + path, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', 'X-Sync-Key': c.key, ...(init.headers || {}) } });
  return res;
}

/** False when the server already had a newer version and kept it (the next pull brings it). */
async function upsert(c: SyncConfig, table: string, key: string, data: unknown, updatedAt: number, deleted: boolean): Promise<boolean> {
  const id = await pbId(table, key);
  const body = { data, updatedAt, deleted, device: deviceId() };
  let res = await api(c, `/api/collections/records/records/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  if (res.status === 404) res = await api(c, '/api/collections/records/records', { method: 'POST', body: JSON.stringify({ id, table, key, ...body }) });
  if (!res.ok) throw new Error(`Server ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const kept = await res.json().catch(() => null) as { updatedAt?: number } | null;
  return !(kept && Number(kept.updatedAt) > updatedAt);
}

async function pool<T>(xs: T[], n: number, f: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (i < xs.length) await f(xs[i++]); }));
}

// ---------- push / pull ----------
async function push(c: SyncConfig) {
  for (const t of SYNC_TABLES) {
    const table = db.table(t);
    const pk = table.schema.primKey.keyPath as string;
    const rows = await table.where('_dirty').equals(1).toArray();
    await pool(rows, 4, async (row: Record<string, unknown>) => {
      const { _dirty, _base, ...data } = row; void _dirty; void _base;
      if (!(await upsert(c, t, String(row[pk]), data, Number(row.updatedAt) || Date.now(), false))) return; // stays waiting: merged after the next pull
      // mark clean only if nobody changed it meanwhile
      await db.transaction('rw', table, async () => {
        const cur = await table.get(row[pk] as string);
        if (cur && cur.updatedAt === row.updatedAt) await table.update(row[pk] as string, { _dirty: 0, _base: undefined, [R]: 1 });
      });
    });
  }
  const tombs = await db.tombstones.toArray();
  await pool(tombs, 4, async (tb) => {
    // the row was added again after it was deleted: sending the deletion now would remove it everywhere
    const again = await db.table(tb.table).get(tb.key) as { updatedAt?: number } | undefined;
    if (!(again && Number(again.updatedAt) >= tb.at)) await upsert(c, tb.table, tb.key, null, tb.at, true);
    await db.tombstones.delete(tb.id);
  });
}

/** Put this device's unsent edits on top of the newer server version. Null when nothing of ours is left to send. */
function merge(local: Record<string, unknown>, r: PBRec) {
  const theirs = r.data || {}, base = local._base as Record<string, unknown>, ours: Record<string, unknown> = {}, newBase: Record<string, unknown> = {};
  for (const k of Object.keys(base)) {
    if (same(local[k], theirs[k])) continue;
    if (!same(theirs[k], base[k]) && Number(local.updatedAt) <= r.updatedAt) continue; // both edited it: the later one wins
    ours[k] = local[k]; newBase[k] = theirs[k];
  }
  if (!Object.keys(ours).length) return null;
  return { ...theirs, ...ours, updatedAt: Math.max(Number(local.updatedAt) || 0, r.updatedAt + 1), _dirty: 1, _base: newBase, [R]: 1 };
}

interface PBRec { id: string; table: string; key: string; data: Record<string, unknown> | null; updatedAt: number; deleted: boolean; updated: string }

async function pull(c: SyncConfig) {
  let since = ((await db.settings.get('syncSince'))?.value as string) || '2000-01-01 00:00:00.000Z';
  let changed = 0;
  // ">=" plus the ids already seen at exactly `since`, so rows sharing a millisecond are never skipped
  let seen = new Set<string>(((await db.settings.get('syncSeen'))?.value as string[]) || []);
  for (;;) {
    const q = new URLSearchParams({ filter: `updated >= '${since}'`, sort: 'updated,id', perPage: '500', skipTotal: '1' });
    const res = await api(c, `/api/collections/records/records?${q}`);
    if (!res.ok) throw new Error(`Server ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const all = ((await res.json()).items || []) as PBRec[];
    const items = all.filter((r) => !(r.updated === since && seen.has(r.id)));
    for (const r of items) {
      if (!(SYNC_TABLES as readonly string[]).includes(r.table)) continue;
      const table = db.table(r.table as SyncTable);
      if (r.deleted && r.table === 'prescriptions' && r.key.startsWith('web-')) await db.settings.put({ key: 'gone:' + r.key, value: r.updatedAt }); // a deleted online order is not taken from the site again (orders.ts)
      await db.transaction('rw', table, db.tombstones, async () => {
        const local = await table.get(r.key) as Record<string, unknown> | undefined;
        if (!local && !r.deleted) { // deleted here, not sent yet: ours stands unless they edited it later
          const tb = await db.tombstones.get(`${r.table}:${r.key}`);
          if (tb && tb.at >= r.updatedAt) return;
          if (tb) await db.tombstones.delete(tb.id);
        }
        if (local && local._dirty === 1 && local._base && !r.deleted) {
          await table.put(merge(local, r) || { ...(r.data || {}), updatedAt: r.updatedAt, _dirty: 0, [R]: 1 });
          changed++; return;
        }
        if (local && local._dirty === 1 && Number(local.updatedAt) > r.updatedAt) return; // our newer edit wins; it will be pushed
        if (r.deleted) { if (local) { remoteDeletes.add(`${r.table}:${r.key}`); await table.delete(r.key); changed++; } return; }
        if (local && Number(local.updatedAt) === r.updatedAt && local._dirty !== 1) return; // already have it
        await table.put({ ...(r.data || {}), updatedAt: r.updatedAt, _dirty: 0, [R]: 1 });
        changed++;
      });
    }
    if (all.length) {
      const last = all[all.length - 1].updated;
      if (last !== since) { since = last; seen = new Set(); }
      all.filter((r) => r.updated === since).forEach((r) => seen.add(r.id));
      await db.settings.bulkPut([{ key: 'syncSince', value: since }, { key: 'syncSeen', value: [...seen] }]);
    }
    if (all.length < 500 || !items.length) break;
  }
  if (changed) await recomputeCaches();
  return changed;
}

let running = false;
export async function syncNow(): Promise<void> {
  const c = await getConfig();
  if (!c.enabled || !c.url) { setState({ status: 'off' }); return; }
  if (running) return;
  if (!navigator.onLine && !/^(http:\/\/)?(localhost|127\.|192\.168\.|10\.|172\.)/.test(c.url)) { setState({ status: 'offline' }); return; }
  running = true; setState({ status: 'syncing', error: undefined });
  try {
    await pull(c); // first, so our waiting edits land on the newest version of each row
    await push(c);
    setState({ status: 'idle', lastOk: Date.now(), pending: await pendingCount() });
  } catch (e) {
    setState({ status: 'error', error: (e as Error).message, pending: await pendingCount() });
  } finally { running = false; }
}

export async function pendingCount() {
  let n = await db.tombstones.count();
  for (const t of SYNC_TABLES) n += await db.table(t).where('_dirty').equals(1).count();
  return n;
}

export async function testConnection(c: SyncConfig) {
  const res = await api(c, '/api/collections/records/records?perPage=1&skipTotal=1');
  if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 160)}`);
  // a wrong key gives an empty list on read, so also try a write
  await upsert(c, '_ping', deviceId(), { at: Date.now() }, Date.now(), false);
  return true;
}

/** Which other devices sent something to this server since then (0 = ever), for the check on the pharmacy PC page. */
export async function otherDevices(since = 0): Promise<number> {
  const at = new Date(since).toISOString().replace('T', ' '), q = new URLSearchParams({ perPage: '500', skipTotal: '1', sort: '-updated', filter: `device!="${deviceId()}" && updated>="${at}"` });
  const res = await api(await getConfig(), `/api/collections/records/records?${q}`); if (!res.ok) throw new Error(String(res.status));
  return new Set(((await res.json()).items as { device: string }[]).map((r) => r.device).filter(Boolean)).size;
}

/** Forget the pull position so everything is downloaded again (e.g. a new device). */
export async function resetPull() { await db.settings.bulkDelete(['syncSince', 'syncSeen']); }

let timer: ReturnType<typeof setInterval> | undefined;
export async function restart() {
  if (timer) clearInterval(timer);
  const c = await getConfig();
  if (!c.enabled) { setState({ status: 'off' }); return; }
  setState({ status: 'idle', pending: await pendingCount() });
  syncNow();
  timer = setInterval(syncNow, Math.max(5, c.intervalSec) * 1000);
}

export function startSync() {
  restart();
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}
