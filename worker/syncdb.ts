// Cloud sync database: one SQLite Durable Object per pharmacy (chosen by its sync key), speaking the small part of the
// PocketBase records API that src/sync.ts uses. So devices sync through Cloudflare with no pharmacy PC running,
// and the app code stays the same (the PocketBase server on a PC keeps working too).
//   GET   /api/collections/records/records?filter=updated >= '…'&sort=updated,id&perPage=500
//   PATCH /api/collections/records/records/<id>     (404 when missing)
//   POST  /api/collections/records/records          ({ id, table, key, data, updatedAt, deleted, device })
import { DurableObject } from 'cloudflare:workers';

type Row = { id: string; tbl: string; key: string; data: string | null; updatedAt: number; deleted: number; device: string; created: string; updated: string };
const stamp = (ms: number) => new Date(ms).toISOString().replace('T', ' '); // PocketBase style: 2026-12-12 03:20:42.960Z
const out = (r: Row) => ({ id: r.id, table: r.tbl, key: r.key, data: r.data ? JSON.parse(r.data) : null, updatedAt: r.updatedAt, deleted: !!r.deleted, device: r.device, created: r.created, updated: r.updated });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export class SyncDB extends DurableObject {
  private sql: SqlStorage;
  private last = 0; // keep `updated` from going backwards if the clock does
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, tbl TEXT NOT NULL, key TEXT NOT NULL, data TEXT, updatedAt INTEGER, deleted INTEGER DEFAULT 0, device TEXT, created TEXT, updated TEXT);
      CREATE INDEX IF NOT EXISTS idx_updated ON records(updated, id);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);`);
  }
  /** A device that was offline must not replace a newer version with its older one: keep ours and stamp it, so that device pulls it. */
  private newer(id: string, updatedAt: number) {
    const r = this.sql.exec('SELECT * FROM records WHERE id = ?', id).toArray()[0] as unknown as Row | undefined;
    if (!r || !(r.updatedAt > updatedAt)) return null;
    this.sql.exec('UPDATE records SET updated = ? WHERE id = ?', this.now(), id);
    return this.sql.exec('SELECT * FROM records WHERE id = ?', id).toArray()[0] as unknown as Row;
  }
  private now() { const t = Math.max(Date.now(), this.last); this.last = t; return stamp(t); }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const m = /^\/api\/collections\/records\/records(?:\/([\w-]{1,40}))?$/.exec(url.pathname);
    if (!m) return json({ message: 'Not found' }, 404);
    const id = m[1];
    if (req.method === 'GET' && !id) {
      const f = /updated\s*>=\s*'([^']+)'/.exec(url.searchParams.get('filter') || '');
      const per = Math.min(500, Math.max(1, Number(url.searchParams.get('perPage')) || 30));
      const rows = (f
        ? this.sql.exec('SELECT * FROM records WHERE updated >= ? ORDER BY updated, id LIMIT ?', f[1], per)
        : this.sql.exec('SELECT * FROM records ORDER BY updated, id LIMIT ?', per)).toArray() as unknown as Row[];
      return json({ page: 1, perPage: per, items: rows.map(out) });
    }
    if (req.method === 'GET' && id) {
      const r = this.sql.exec('SELECT * FROM records WHERE id = ?', id).toArray()[0] as unknown as Row | undefined;
      return r ? json(out(r)) : json({ message: 'Not found' }, 404);
    }
    const text = await req.text();
    if (text.length > 1_900_000) return json({ message: 'Record too big' }, 413);
    const b = JSON.parse(text || '{}') as { id?: string; table?: string; key?: string; data?: unknown; updatedAt?: number; deleted?: boolean; device?: string };
    const at = Math.min(Number(b.updatedAt) || 0, Date.now() + 5 * 60_000); // a clock set ahead must not win forever
    const data = b.data === undefined || b.data === null ? null : JSON.stringify(b.data);
    if (req.method === 'PATCH' && id) {
      const has = this.sql.exec('SELECT id FROM records WHERE id = ?', id).toArray().length > 0;
      if (!has) return json({ message: 'Not found' }, 404);
      const kept = this.newer(id, at); if (kept) return json(out(kept));
      const t = this.now();
      this.sql.exec('UPDATE records SET data = ?, updatedAt = ?, deleted = ?, device = ?, updated = ? WHERE id = ?', data, at, b.deleted ? 1 : 0, String(b.device || ''), t, id);
      return json(out(this.sql.exec('SELECT * FROM records WHERE id = ?', id).toArray()[0] as unknown as Row));
    }
    if (req.method === 'POST' && !id) {
      if (!b.id || !/^[\w-]{1,40}$/.test(b.id) || !b.table || b.key === undefined) return json({ message: 'Bad record' }, 400);
      const kept = this.newer(b.id, at); if (kept) return json(out(kept));
      const t = this.now();
      this.sql.exec(`INSERT INTO records (id, tbl, key, data, updatedAt, deleted, device, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET data = excluded.data, updatedAt = excluded.updatedAt, deleted = excluded.deleted, device = excluded.device, updated = excluded.updated`,
        b.id, String(b.table).slice(0, 40), String(b.key).slice(0, 100), data, at, b.deleted ? 1 : 0, String(b.device || '').slice(0, 60), t, t);
      return json(out(this.sql.exec('SELECT * FROM records WHERE id = ?', b.id).toArray()[0] as unknown as Row));
    }
    return json({ message: 'Method not allowed' }, 405);
  }

  // ---------- the site's pharmacy (used on the instance named "site") ----------
  private meta(k: string) { return (this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0] as { v: string } | undefined)?.v; }
  private setMeta(k: string, v: string | null) { if (v === null) this.sql.exec('DELETE FROM meta WHERE k = ?', k); else this.sql.exec('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v); }
  private dataDb(key: string) { return (async () => { const env = this.env as unknown as { SYNC: DurableObjectNamespace<SyncDB> }; const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map((x) => x.toString(16).padStart(2, '0')).join(''); return env.SYNC.get(env.SYNC.idFromName('k:' + h)); })(); }
  /** Is there a pharmacy on this site yet, and who can sign in (names only). */
  async siteInfo(): Promise<{ claimed: boolean; users: { id: string; name: string; role: string }[] }> {
    const key = this.meta('siteKey'); if (!key) return { claimed: false, users: [] };
    return { claimed: true, users: await (await this.dataDb(key)).activeUsers() };
  }
  /** The first owner device makes the site's pharmacy: gets the sync key once. */
  /** `own`: a device already on cloud sync (v0.14 key) keeps its key, so nothing has to move. */
  async claim(own?: string): Promise<string | null> {
    if (this.meta('siteKey')) return null;
    const a = crypto.getRandomValues(new Uint8Array(24));
    const key = own && own.length >= 16 ? own : btoa(String.fromCharCode(...a)).replace(/[+/=]/g, (c) => ({ '+': 'x', '/': 'y', '=': '' })[c] as string);
    this.setMeta('siteKey', key); return key;
  }
  /** Is this the site's sync key? (files and other per-pharmacy storage) */
  /** The look of the 3D shop that somebody saved for everybody (JSON text), or '' */
  async shopStyle() { return this.meta('shopStyle') || ''; }
  async setShopStyle(v: string) { this.setMeta('shopStyle', v); }
  /** The last dollar rate from the internet (JSON text), shared by every device: worker/rate.ts */
  async rateGet() { return this.meta('usdRate') || ''; }
  async rateSet(v: string) { this.setMeta('usdRate', v); }
  // Who is using the app right now (the owner at home sees who is at the pharmacy). Kept in memory only: each open
  // device says hello once a minute, so nothing is stored and the list empties by itself when everyone leaves.
  private pres = new Map<string, { name: string; role: string; page: string; at: number }>();
  async presence(key: string, me: { id: string; name: string; role: string; page: string; away?: boolean } | null) {
    const k = this.meta('siteKey'); if (!k || k !== key) return null;
    const now = Date.now();
    if (me && me.id) { if (me.away) { const o = this.pres.get(me.id); if (o) o.at = Math.min(o.at, now - 200_000); } else this.pres.set(me.id, { name: me.name, role: me.role, page: me.page, at: now }); }
    for (const [id, v] of this.pres) if (now - v.at > 12 * 3600_000) this.pres.delete(id);
    if (this.pres.size > 60) this.pres.clear();
    return [...this.pres].map(([id, v]) => ({ id, ...v, ago: now - v.at })).sort((x, y) => x.ago - y.ago);
  }
  /** The customer display (idea 13): the invoice being prepared on a sell device, kept in memory only for a few minutes.
   *  `put` = what the sell page shows now (null = invoice done/emptied); with no `put` it just returns the latest one. */
  private cart: { dev: string; at: number; data: string } | null = null;
  async liveCart(key: string, put?: { dev: string; data: string | null }) {
    const k = this.meta('siteKey'); if (!k || k !== key) return { ok: false };
    const now = Date.now();
    if (put) { if (put.data) this.cart = { dev: put.dev, at: now, data: put.data }; else if (!this.cart || this.cart.dev === put.dev) this.cart = { dev: put.dev, at: now, data: '' }; }
    if (this.cart && now - this.cart.at > 15 * 60_000) this.cart = null;
    return { ok: true, cart: this.cart ? { dev: this.cart.dev, ago: now - this.cart.at, data: this.cart.data } : null };
  }
  /** A counter that moves whenever a customer order arrives or its state changes. Open pages poll it (cheap: no GitHub)
   *  every few seconds and fetch the real data only when it moved, so the home page and "my orders" update by themselves. */
  async ordersVer(bump?: boolean) {
    let v = Number(this.meta('ordVer') || 0);
    if (bump) { v = Math.max(v + 1, Date.now()); this.setMeta('ordVer', String(v)); }
    return v;
  }
  async isKey(key: string) { const k = this.meta('siteKey'); return !!k && k === key; }
  /** A small budget for things an open page may do (notes and their files): at most `max` in `ms`. */
  async allow(name: string, max: number, ms: number) { const now = Date.now();
    for (const r of this.sql.exec("SELECT k, v FROM meta WHERE k LIKE 'rate:%:%'").toArray() as { k: string; v: string }[]) if (now - Math.max(...JSON.parse(r.v) as number[]) >= ms) this.setMeta(r.k, null); // visitors of an hour ago
    const t = (JSON.parse(this.meta('rate:' + name) || '[]') as number[]).filter((x) => now - x < ms); if (t.length >= max) return false; this.setMeta('rate:' + name, JSON.stringify([...t, now])); return true; }
  async release(key: string) { if (this.meta('siteKey') === key) { this.setMeta('siteKey', null); return true; } return false; }
  /** A new device signs in with a user and PIN; the sync key is given only if the PIN is right. 5 wrong tries lock that user
   *  for 15 minutes, 30 wrong tries in an hour or 60 in a day lock everyone (the site is public, PINs are short). Only new
   *  devices are affected: a signed-in device never comes here. A try is counted before the PIN is checked. */
  async login(userId: string, pin: string): Promise<{ key?: string; error?: string; wait?: number }> {
    const key = this.meta('siteKey'); if (!key) return { error: 'none' };
    const now = Date.now(), DAY = 24 * 3600_000, mk = 'fails:' + userId.slice(0, 60);
    const read = (k: string, ms: number) => (JSON.parse(this.meta(k) || '[]') as number[]).filter((t) => now - t < ms);
    const day = read('fails', DAY), hour = day.filter((t) => now - t < 3600_000), mine = read(mk, 900_000);
    const left = (from: number, ms: number) => ({ error: 'locked', wait: Math.max(1, Math.ceil((from + ms - now) / 60000)) });
    if (day.length >= 60) return left(day[day.length - 60], DAY);
    if (hour.length >= 30) return left(hour[hour.length - 30], 3600_000);
    if (mine.length >= 5) return left(mine[mine.length - 5], 900_000);
    this.setMeta('fails', JSON.stringify([...day, now])); this.setMeta(mk, JSON.stringify([...mine, now]));
    if (!/^\d{4,8}$/.test(pin) || !(await (await this.dataDb(key)).pinOk(userId, pin))) return { error: 'wrong' };
    // right: take this try back out (the list may have grown meanwhile)
    const all = JSON.parse(this.meta('fails') || '[]') as number[], i = all.indexOf(now); if (i >= 0) all.splice(i, 1);
    this.setMeta('fails', JSON.stringify(all)); this.setMeta(mk, null);
    return { key };
  }

  // ---------- on a pharmacy's data instance ----------
  async activeUsers() {
    return (this.sql.exec("SELECT data FROM records WHERE tbl = 'users' AND deleted = 0").toArray() as { data: string }[])
      .map((r) => JSON.parse(r.data) as { id: string; name: string; role: string; active?: boolean }).filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name, role: u.role }));
  }
  async pinOk(userId: string, pin: string) {
    const r = this.sql.exec("SELECT data FROM records WHERE tbl = 'users' AND key = ? AND deleted = 0", userId).toArray()[0] as { data: string } | undefined;
    if (!r) return false;
    const u = JSON.parse(r.data) as { salt: string; pinHash: string; active?: boolean };
    if (u.active === false) return false;
    // same as hashPin() in src/auth.tsx: 2000 rounds of SHA-256 over hex strings
    let h = u.salt + ':' + pin; const enc = new TextEncoder();
    for (let i = 0; i < 2000; i++) h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(h + u.salt)))].map((x) => x.toString(16).padStart(2, '0')).join('');
    return h === u.pinHash;
  }
}
