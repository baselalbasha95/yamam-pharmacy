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
      CREATE INDEX IF NOT EXISTS idx_updated ON records(updated, id);`);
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
    const data = b.data === undefined || b.data === null ? null : JSON.stringify(b.data);
    if (req.method === 'PATCH' && id) {
      const has = this.sql.exec('SELECT id FROM records WHERE id = ?', id).toArray().length > 0;
      if (!has) return json({ message: 'Not found' }, 404);
      const t = this.now();
      this.sql.exec('UPDATE records SET data = ?, updatedAt = ?, deleted = ?, device = ?, updated = ? WHERE id = ?', data, Number(b.updatedAt) || 0, b.deleted ? 1 : 0, String(b.device || ''), t, id);
      return json(out(this.sql.exec('SELECT * FROM records WHERE id = ?', id).toArray()[0] as unknown as Row));
    }
    if (req.method === 'POST' && !id) {
      if (!b.id || !/^[\w-]{1,40}$/.test(b.id) || !b.table || b.key === undefined) return json({ message: 'Bad record' }, 400);
      const t = this.now();
      this.sql.exec(`INSERT INTO records (id, tbl, key, data, updatedAt, deleted, device, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET data = excluded.data, updatedAt = excluded.updatedAt, deleted = excluded.deleted, device = excluded.device, updated = excluded.updated`,
        b.id, String(b.table).slice(0, 40), String(b.key).slice(0, 100), data, Number(b.updatedAt) || 0, b.deleted ? 1 : 0, String(b.device || '').slice(0, 60), t, t);
      return json(out(this.sql.exec('SELECT * FROM records WHERE id = ?', b.id).toArray()[0] as unknown as Row));
    }
    return json({ message: 'Method not allowed' }, 405);
  }

  /** Everything, for the daily backup. */
  async dump(): Promise<string> { return JSON.stringify((this.sql.exec('SELECT * FROM records').toArray() as unknown as Row[]).map(out)); }
}
