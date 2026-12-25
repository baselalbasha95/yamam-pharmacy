import { getConfig } from './sync';
// The customer page publishes itself: the app builds the page card (info, photos, catalogue with price and stock,
// the pharmacy's public order key) and sends it to the site's Worker, which keeps it as stores/<key fingerprint>.json.
// The page at /store (or store?p=<fingerprint>) reads it, so nobody downloads or uploads store.json any more.
// A secret token (db.shared 'orderKey'.token, synced) proves this pharmacy owns that page; the Worker keeps only its hash.
import { db, usableMap } from './db';
import { ensureOrderKey } from './orders';
import { fingerprint, toB64 } from './orderCrypto';
import type { AppSettings } from './settings';
import type { StoreCard } from './pages/Store';
import { addDays, fullName, today } from './util';

/** Everything the customer page shows. */
export async function buildStoreCard(d: AppSettings, orderKey?: string): Promise<StoreCard> {
  const c: StoreCard = { ...d.store, orderKey: orderKey || undefined, theme: d.store.theme, name: d.pharmacyName, address: d.address, phone: d.phone, lang: d.lang === 'ar' ? 'ar' : 'en', cur: { symbol: d.currency.symbol, decimals: d.currency.decimals, after: d.currency.symbolAfter }, updated: today() };
  c.duty = d.store.duty?.filter((n) => n.d >= addDays(today(), -1)); if (!c.duty?.length) delete c.duty; // yesterday's can still be running after midnight
  if (d.store.deliveryOn) c.delivery = { fee: d.store.deliveryFee || 0 };
  if (d.store.showProducts === false) return c;
  const [items, sm, offers] = await Promise.all([db.items.toArray(), usableMap(), db.offers.toArray()]);
  // this week's offers (idea 7): the active ones, with their medicines' names
  const day = today();
  c.offers = offers.filter((o) => o.active && (!o.from || o.from <= day) && (!o.to || o.to >= day)).slice(0, 12).map((o) => ({ name: o.name, type: o.type, pct: o.pct, buy: o.buy, free: o.free, to: o.to, ids: o.itemIds.slice(0, 30), cat: o.category, items: o.itemIds.map((id) => { const i = items.find((x) => x.id === id); return i && fullName(i); }).filter(Boolean).slice(0, 8) as string[] }));
  c.products = items.sort((a, b) => a.name.localeCompare(b.name, 'ar')).slice(0, 600).map((i) => {
    const photo = i.image && i.image.length < 60000 ? i.image : undefined;
    return { id: i.id, name: i.name, generic: i.generic, form: i.form, strength: i.strength, cat: i.category, price: d.store.showPrices === false ? undefined : i.price, rx: i.rx || undefined, inStock: (sm.get(i.id) || 0) > 0, pic: photo || i.icon, ai: !photo && !!i.icon ? true : undefined };
  });
  return c;
}

type Key = { pub: string; priv: JsonWebKey; token?: string };
async function ownerKey(): Promise<Key | null> {
  const pub = await ensureOrderKey(); if (!pub) return null;
  const k = (await db.shared.get('orderKey'))?.value as Key;
  if (!k.token) { k.token = toB64(crypto.getRandomValues(new Uint8Array(24))).replace(/[+/=]/g, ''); await db.shared.put({ key: 'orderKey', value: k }); }
  return k;
}

/** Short public link of this pharmacy's page, or '' before it is published / when there is no Worker. */
/** One customer link per site (Basel): /store always shows the site's pharmacy. (Pharmacy PC server: store.html reads store.json next to it.) */
export async function storeUrl(): Promise<string> {
  return new URL('store', location.href.split('#')[0]).href;
}

let online = true; let busy = false;
export type PublishState = { ok: boolean; at?: number; error?: string };
/** Send the page if it changed (or `force`). Shrinks the product pictures if the page is too big. */
export async function publishStore(d: AppSettings, force = false): Promise<PublishState> {
  if (!online || busy || !navigator.onLine || !crypto.subtle) return { ok: false, error: 'offline' };
  busy = true;
  try {
    const k = await ownerKey(); if (!k) return { ok: false, error: 'no key' };
    const card = await buildStoreCard(d, k.pub);
    let body = JSON.stringify(card);
    if (body.length > 2_500_000) { card.products = card.products?.map((p) => (p.pic && p.pic.length > 8000 ? { ...p, pic: undefined, ai: undefined } : p)); body = JSON.stringify(card); }
    if (body.length > 2_900_000) { card.products = card.products?.map((p) => ({ ...p, pic: undefined, ai: undefined })); body = JSON.stringify(card); }
    const sum = toB64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.replace(/"updated":"[^"]*"/, '')))));
    const last = (await db.settings.get('storePublished2'))?.value as { sum: string; at: number } | undefined;
    if (!force && last?.sum === sum) return { ok: true, at: last.at };
    const r = await fetch('./api/store', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-app': 'yamam', 'x-sync-key': (await getConfig()).key || '' }, body: JSON.stringify({ fp: await fingerprint(k.pub), pub: k.pub, token: k.token, card }) });
    if (r.status === 404 || r.status === 405) { online = false; return { ok: false, error: 'no server' }; }
    if (!r.ok) return { ok: false, error: (await r.json().catch(() => ({ error: String(r.status) })) as { error: string }).error };
    const at = Date.now();
    await db.settings.put({ key: 'storePublished2', value: { sum, at } });
    return { ok: true, at };
  } catch (e) { return { ok: false, error: (e as Error).message }; } finally { busy = false; }
}

/** Keep the page fresh: shortly after start, then every 10 minutes (only sends when something changed). */
export function startStorePublish(get: () => AppSettings) {
  const run = () => { void publishStore(get()); };
  setTimeout(run, 8000);
  setInterval(run, 10 * 60 * 1000);
}
