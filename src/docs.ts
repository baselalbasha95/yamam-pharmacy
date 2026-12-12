// Original files kept with what was made from them (Basel: "if we find a wrong price or quantity later, we go back to the original file").
// - saveDoc(file, kind): a small `docs` record (synced: name, type, size) + the file itself on this device (`docfiles`, not synced)
//   + an encrypted copy in the cloud (PUT /api/files), so any device can open it later WITHOUT syncing files around.
// - openDoc(id): this device's copy, else the cloud copy (fetched only now, then kept here).
// Up to 10 MB a file. Encrypted with a key derived from the sync key, which only the pharmacy's devices have.
import { db, uid, getCurrentUser, type Doc } from './db';
import { getConfig, cloudUrl } from './sync';
import { markBusy } from './update';

export const MAX_DOC = 10 * 1024 * 1024;
const C = () => crypto.subtle;
const b64 = (a: Uint8Array) => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };

async function cloud(): Promise<{ key: string } | null> {
  const c = await getConfig();
  if (!c.url || c.url !== cloudUrl() || c.key.length < 16 || typeof crypto === 'undefined' || !crypto.subtle) return null;
  return { key: c.key };
}
async function aes(syncKey: string) { return C().importKey('raw', await C().digest('SHA-256', new TextEncoder().encode('files:' + syncKey)), 'AES-GCM', false, ['encrypt', 'decrypt']); }

export async function saveDoc(file: File | Blob, kind: Doc['kind'], name?: string): Promise<string | undefined> {
  if (!file || file.size > MAX_DOC) return undefined;
  const id = uid();
  const fname = name || (file as File).name || 'file';
  await db.docfiles.put({ id, data: file });
  await db.docs.put({ id, at: Date.now(), name: fname, type: file.type || 'application/octet-stream', size: file.size, kind, userId: getCurrentUser() });
  void markBusy(upload(id, file)); // in the background (an update waits for it); the record says "remote" once it is up
  return id;
}

async function upload(id: string, file: Blob) {
  const c = await cloud(); if (!c || !navigator.onLine) return;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await C().encrypt({ name: 'AES-GCM', iv }, await aes(c.key), await file.arrayBuffer()));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    const r = await fetch('./api/files?id=' + encodeURIComponent(id), { method: 'PUT', headers: { 'x-sync-key': c.key, 'content-type': 'text/plain' }, body: b64(all) });
    if (r.ok) await db.docs.update(id, { remote: true });
  } catch { /* retried by retryUploads */ }
}
/** Files saved while offline go up later. */
export async function retryUploads() {
  for (const d of await db.docs.filter((x) => !x.remote).toArray()) { const f = await db.docfiles.get(d.id); if (f) await upload(d.id, f.data); }
}

/** The file as a Blob: from this device, or fetched from the cloud now (and kept here). null if it is nowhere reachable. */
export async function openDoc(id: string): Promise<{ doc: Doc; blob: Blob } | null> {
  const doc = await db.docs.get(id); if (!doc) return null;
  const local = await db.docfiles.get(id);
  if (local) return { doc, blob: local.data };
  const c = await cloud(); if (!c || !doc.remote) return null;
  const r = await fetch('./api/files?id=' + encodeURIComponent(id), { headers: { 'x-sync-key': c.key }, cache: 'no-store' });
  if (!r.ok) return null;
  const raw = new Uint8Array(await r.arrayBuffer()); // GitHub stores the bytes the base64 upload stood for
  const plain = await C().decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await aes(c.key), raw.slice(12));
  const blob = new Blob([plain], { type: doc.type });
  await db.docfiles.put({ id, data: blob });
  return { doc, blob };
}
