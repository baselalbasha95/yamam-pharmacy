// Online orders from the customer page land in Prescriptions › "To dispense", marked "طلب أونلاين".
// The pharmacy's key pair lives in db.shared 'orderKey' (synced, so every device of the pharmacy can read orders).
// The app asks the site's Worker for new encrypted orders every 2 minutes, decrypts them here and saves them as prescriptions
// with id 'web-<order id>' (the same id on every device, so sync never duplicates them).
import { db, type Prescription } from './db';
import { fingerprint, newKeyPair, open, type WebOrder } from './orderCrypto';

type Key = { pub: string; priv: JsonWebKey; token?: string };
export type WebState = 'received' | 'ready' | 'done' | 'unavailable';
const canCrypt = () => typeof crypto !== 'undefined' && !!crypto.subtle; // missing on plain http

/** The pharmacy's public key (made once, then shared through sync). Empty when this device cannot do the crypto. */
export async function ensureOrderKey(): Promise<string> {
  if (!canCrypt()) return '';
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  if (k?.pub) return k.pub;
  const n = await newKeyPair();
  await db.shared.put({ key: 'orderKey', value: n });
  return n.pub;
}

let online = true; // false when the site has no Worker (pharmacy PC server)
let running = false;

/** Fetch and save new orders. Returns how many arrived. */
export async function syncOrders(): Promise<number> {
  if (running || !online || !navigator.onLine || !canCrypt()) return 0;
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  if (!k?.pub) return 0;
  running = true;
  try {
    const fp = await fingerprint(k.pub);
    const since = ((await db.settings.get('ordersSince'))?.value as string) || '';
    const r = await fetch(`./api/orders?to=${fp}${since ? '&since=' + encodeURIComponent(since) : ''}`, { cache: 'no-store' });
    if (r.status === 404 || r.status === 405) { online = false; return 0; }
    if (!r.ok) return 0;
    const { items } = await r.json() as { items: { id: string; file: string; at: string; blob: string }[] };
    let added = 0; let newest = since;
    for (const it of items) {
      if (it.at > newest) newest = it.at;
      const id = 'web-' + it.id;
      if (await db.prescriptions.get(id)) continue;
      let o: WebOrder;
      try { o = JSON.parse(new TextDecoder().decode(await open(k.priv, it.blob))); } catch { continue; } // not for us / damaged
      let image: string | undefined;
      if (it.file) {
        try { const f = await (await fetch(`./api/orders/file?path=${encodeURIComponent(it.file)}`, { cache: 'no-store' })).json() as { blob?: string }; if (f.blob) image = new TextDecoder().decode(await open(k.priv, f.blob)); } catch { /* photo missing */ }
      }
      const items0 = await db.items.toArray();
      const p: Prescription = {
        id, at: o.at || Date.parse(it.at), patient: o.name, phone: o.phone, source: 'online', image, status: 'open',
        notes: o.note || undefined, lines: o.lines.map((l) => ({ name: l.name, qty: l.qty, itemId: l.id && items0.some((x) => x.id === l.id) ? l.id : undefined })),
      };
      await db.prescriptions.put({ ...p, webState: 'received' }); added++;
    }
    if (newest && newest !== since) await db.settings.put({ key: 'ordersSince', value: newest });
    // tell customers how their orders are doing: dispensed → done; anything not sent yet → send
    const web = (await db.prescriptions.toArray()).filter((p) => p.source === 'online');
    for (const p of web) {
      if (p.status === 'dispensed' && p.webState !== 'done' && p.webState !== 'unavailable') await db.prescriptions.update(p.id, { webState: 'done' });
    }
    for (const p of (await db.prescriptions.toArray()).filter((p) => p.source === 'online' && p.webState && p.webState !== p.webStateSent)) await pushState(k, fp, p.id, p.webState!);
    if (added) void notifyOrders(added);
    return added;
  } catch { return 0; } finally { running = false; }
}

async function pushState(k: Key, fp: string, pid: string, state: WebState) {
  if (!k.token) return; // the token comes with the first store publish
  try {
    const r = await fetch('./api/orders/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fp, token: k.token, id: pid.replace(/^web-/, ''), state }) });
    if (r.ok || r.status === 404) await db.prescriptions.update(pid, { webStateSent: state });
  } catch { /* retried next round */ }
}
/** The pharmacy changes an online order's state (the customer sees it on the customer page). */
export async function setWebState(pid: string, state: WebState) {
  await db.prescriptions.update(pid, { webState: state });
  const k = (await db.shared.get('orderKey'))?.value as Key | undefined;
  if (k?.pub && canCrypt()) await pushState(k, await fingerprint(k.pub), pid, state);
}

async function notifyOrders(n: number) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const ar = ((await db.settings.get('lang'))?.value ?? 'ar') === 'ar';
  const title = ar ? 'طلب جديد من زبون 🛍️' : 'New customer order 🛍️';
  const body = ar ? (n > 1 ? 'وصلوا طلبات جديدة من صفحة الصيدلية. شوفيهن بالوصفات.' : 'وصل طلب من صفحة الصيدلية. شوفيه بالوصفات.') : 'New order(s) from the customer page. See Prescriptions.';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: './icon-192.png', tag: 'web-order' });
    else new Notification(title, { body, icon: './icon-192.png' });
  } catch { /* not allowed */ }
}

export function startOrderSync() {
  const run = () => { void syncOrders(); };
  setTimeout(run, 3000);
  setInterval(run, 2 * 60 * 1000);
  addEventListener('online', run);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}
