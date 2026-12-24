// The customer display (idea 13): the sell page sends the invoice being prepared to the cloud (POST /api/site/cart, kept in
// the Worker's memory only), and a second screen at #display shows it to the customer. Cloud sync only (needs the site key).
import { cloudUrl, getConfig } from './sync';
import { siteCapable } from './site';
import { deviceId } from './db';
import type { PartOf } from './parts';

export interface LiveCart { lines: { name: string; qty: number; price: number; part?: PartOf }[]; discount: number; fee?: number; total: number; due: number; method: string; customer?: string; at: number }

async function key() { if (!siteCapable() || !navigator.onLine) return ''; const c = await getConfig(); return c.enabled && c.url === cloudUrl() && c.key.length >= 16 ? c.key : ''; }
let timer = 0; let lastSent = '';
/** Called by the sell page whenever the invoice changes (null = emptied or sold). Sends at most every 0.6 s. */
export function pushCart(cart: LiveCart | null) {
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    const k = await key(); if (!k) return;
    const body = JSON.stringify({ dev: deviceId(), cart }); if (body === lastSent) return; lastSent = body;
    try { await fetch('./api/site/cart', { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-sync-key': k }, body }); } catch { lastSent = ''; }
  }, 600);
}
/** The display asks for the latest invoice. */
export async function readCart(): Promise<{ cart: LiveCart | null; ok: boolean }> {
  const k = await key(); if (!k) return { cart: null, ok: false };
  try {
    const r = await fetch('./api/site/cart', { cache: 'no-store', headers: { 'x-sync-key': k } }); if (!r.ok) return { cart: null, ok: false };
    const j = await r.json() as { cart: { data: string; ago: number } | null };
    return { ok: true, cart: j.cart?.data ? JSON.parse(j.cart.data) as LiveCart : null };
  } catch { return { cart: null, ok: false }; }
}
