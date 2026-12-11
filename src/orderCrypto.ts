// End-to-end encryption for customer orders (customer page → pharmacy app).
// The pharmacy app owns an ECDH P-256 key pair. Its PUBLIC key travels in the customer page (store.json / share link);
// the customer's phone encrypts the order with it, the Worker only stores ciphertext (the GitHub repo is public),
// and only the pharmacy app, which holds the PRIVATE key, can read it. WebCrypto only; needs https or localhost.
const C = crypto.subtle;
const P256 = { name: 'ECDH', namedCurve: 'P-256' } as const;

export const toB64 = (a: Uint8Array) => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
export const fromB64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const url = (s: string) => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Short id of a public key: which pharmacy an order is for (first 12 hex of its SHA-256). */
export async function fingerprint(pubB64: string) {
  const h = new Uint8Array(await C.digest('SHA-256', fromB64(pubB64)));
  return [...h.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function newKeyPair(): Promise<{ pub: string; priv: JsonWebKey }> {
  const k = await C.generateKey(P256, true, ['deriveBits']);
  return { pub: url(toB64(new Uint8Array(await C.exportKey('raw', k.publicKey)))), priv: await C.exportKey('jwk', k.privateKey) };
}

async function aesFrom(bits: ArrayBuffer) { return C.importKey('raw', await C.digest('SHA-256', bits), 'AES-GCM', false, ['encrypt', 'decrypt']); }

/** Encrypt for the pharmacy: ephemeral public key (65) + iv (12) + ciphertext, base64. */
export async function sealFor(pubB64: string, data: Uint8Array<ArrayBuffer>) {
  const pub = await C.importKey('raw', fromB64(pubB64), P256, false, []);
  const eph = await C.generateKey(P256, true, ['deriveBits']);
  const key = await aesFrom(await C.deriveBits({ name: 'ECDH', public: pub }, eph.privateKey, 256));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv }, key, data));
  const ephRaw = new Uint8Array(await C.exportKey('raw', eph.publicKey));
  const out = new Uint8Array(ephRaw.length + 12 + ct.length); out.set(ephRaw); out.set(iv, ephRaw.length); out.set(ct, ephRaw.length + 12);
  return toB64(out);
}

export async function open(priv: JsonWebKey, blob: string) {
  const a = fromB64(blob);
  const pk = await C.importKey('jwk', priv, P256, false, ['deriveBits']);
  const eph = await C.importKey('raw', a.slice(0, 65), P256, false, []);
  const key = await aesFrom(await C.deriveBits({ name: 'ECDH', public: eph }, pk, 256));
  return new Uint8Array(await C.decrypt({ name: 'AES-GCM', iv: a.slice(65, 77) }, key, a.slice(77)));
}

/** What a customer sends. */
export interface WebOrder { id: string; at: number; name: string; phone: string; note?: string; lines: { id?: string; name: string; qty: number }[]; total?: number; kind: 'basket' | 'rx'; hasImage?: boolean }
