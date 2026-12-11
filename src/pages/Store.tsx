import { useEffect, useMemo, useRef, useState } from 'react';
import { flyToCart } from '../fx';
import { startMesh } from '../meshBg';
import type { StoreInfo } from '../settings';
import { fingerprint, sealFor, type WebOrder } from '../orderCrypto';

/** Send an order straight to the pharmacy app (encrypted on this phone). Returns false if it could not (no key, offline, no server). */
async function sendOrder(pub: string, o: Omit<WebOrder, 'id' | 'at'>, image?: string): Promise<boolean> {
  try {
    if (!crypto.subtle) return false;
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const te = new TextEncoder();
    const body = { to: await fingerprint(pub), id, blob: await sealFor(pub, te.encode(JSON.stringify({ ...o, id, at: Date.now(), hasImage: !!image }))), image: image ? await sealFor(pub, te.encode(image)) : undefined };
    const r = await fetch('./api/orders', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'yamam-store' }, body: JSON.stringify(body) });
    return r.ok;
  } catch { return false; }
}
/** Shrink a photo before sending (max 1280px JPEG). */
function shrink(file: File): Promise<string> {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', 0.8)); }; img.onerror = rej; img.src = URL.createObjectURL(file); });
}

/** Name + phone, remembered on this phone for next time. */
function useContact() {
  const [c, setC] = useState<{ name: string; phone: string }>(() => { try { return JSON.parse(localStorage.getItem('storeContact') || '') || { name: '', phone: '' }; } catch { return { name: '', phone: '' }; } });
  const set = (x: Partial<typeof c>) => setC((o) => { const n = { ...o, ...x }; try { localStorage.setItem('storeContact', JSON.stringify(n)); } catch { /* private mode */ } setTimeout(() => dispatchEvent(new CustomEvent('storeContact', { detail: n })), 0); return n; });
  useEffect(() => { const f = (e: Event) => setC((e as CustomEvent).detail); addEventListener('storeContact', f); return () => removeEventListener('storeContact', f); }, []); // basket and prescription forms share it
  return [c, set] as const;
}
function ContactFields({ c, set, L }: { c: { name: string; phone: string }; set: (x: Partial<{ name: string; phone: string }>) => void; L: (a: string, e: string) => string }) {
  return <div className="row" style={{ gap: 8 }}>
    <input className="in" style={{ flex: 1, minWidth: 0 }} placeholder={L('اسمك', 'Your name')} value={c.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" />
    <input className="in" style={{ flex: 1, minWidth: 0 }} placeholder={L('رقم تلفونك', 'Your phone')} inputMode="tel" dir="ltr" value={c.phone} onChange={(e) => set({ phone: e.target.value })} autoComplete="tel" />
  </div>;
}
const phoneOk = (p: string) => p.replace(/[^\d]/g, '').length >= 7;

/** What the customer link carries. Everything travels inside the link, so the page works on any phone with no server and no login. */
export interface StoreProduct { id: string; name: string; generic?: string; form?: string; strength?: string; cat?: string; price?: number; rx?: boolean; inStock: boolean; pic?: string; ai?: boolean }
export interface StoreCard extends StoreInfo { name: string; address: string; phone: string; lang: string; cur?: { symbol: string; decimals: number; after: boolean }; products?: StoreProduct[]; updated?: string; theme?: string; orderKey?: string; }

const enc = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (t: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));

export function storeLink(card: StoreCard) {
  const { shopPhoto: _a, ownerPhoto: _b, products: _c, ...small } = card; void _c; // photos are too big for a link; the stand-alone page (store.json) carries them
  void _a; void _b;
  return `${location.origin}${location.pathname}#store=${enc(small)}`;
}
export function readStoreLink(hash = location.hash): StoreCard | null {
  const m = hash.match(/^#store=(.+)$/);
  if (!m) return null;
  try { return dec(m[1]); } catch { return null; }
}

const DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const mins = (t: string) => { const [h, m] = (t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const ico = {
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  pin: 'M12 22s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
  chat: 'M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z',
  share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
};
const I = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;


/** Illustrated 3D shop front (CSS 3D, no images) with the pharmacy name on the sign. Shown until a real photo is added. */
function ShopFront({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || document.documentElement.dataset.motion !== 'on') return;
    let raf = 0; let tx = 0; let ty = 0;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5); ty = ((e.clientY - r.top) / r.height - 0.5);
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; el.style.setProperty('--py', `${(tx * 16).toFixed(2)}deg`); el.style.setProperty('--px', `${(-ty * 6).toFixed(2)}deg`); el.classList.add('held'); });
    };
    const leave = () => { el.classList.remove('held'); el.style.removeProperty('--py'); el.style.removeProperty('--px'); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, []);
  return (
    <div className="shop3d" ref={ref} aria-label={name} role="img">
      <div className="shop-sun" />
      <div className="shop-ground" />
      <div className="shop-bld">
        <div className="shop-wall">
          <div className="shop-sign"><span className="shop-cross" aria-hidden="true" /><b>{name}</b><span className="shop-cross" aria-hidden="true" /></div>
          <div className="shop-awning" />
          <div className="shop-front">
            <div className="shop-win"><i /><i /><i /></div>
            <div className="shop-door"><span /></div>
            <div className="shop-win"><i /><i /><i /></div>
          </div>
          <div className="shop-step" />
        </div>
        <div className="shop-side r" /><div className="shop-side l" />
        <div className="shop-top" />
      </div>
      <span className="shop-tag">{'صورة توضيحية'}</span>
    </div>
  );
}

/** Illustrated pharmacist (woman in hijab, white coat). Shown until a real photo is added. */
function PharmacistArt() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <defs><linearGradient id="bgp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d9f3e8" /><stop offset="1" stopColor="#a8dcc5" /></linearGradient></defs>
      <rect width="120" height="120" fill="url(#bgp)" />
      <path d="M14 120c2-26 20-38 46-38s44 12 46 38z" fill="#fff" />
      <path d="M60 84l-10 36h20z" fill="#0f6b4f" />
      <path d="M46 86l14 18 14-18" fill="none" stroke="#d7e3dd" strokeWidth="2" />
      <path d="M36 92c-4 10-2 18 4 22" fill="none" stroke="#4a5a62" strokeWidth="2.5" strokeLinecap="round" /><circle cx="41" cy="114" r="3.2" fill="#4a5a62" />
      <path d="M60 18c-20 0-32 15-32 33 0 14 6 26 14 33 5 4 11 6 18 6s13-2 18-6c8-7 14-19 14-33 0-18-12-33-32-33z" fill="#b5657a" />
      <path d="M60 30c-12 0-20 9-20 21 0 13 9 24 20 24s20-11 20-24c0-12-8-21-20-21z" fill="#f0c9a8" />
      <path d="M40 46c4-10 11-15 20-15s16 5 20 15c-6-5-13-7-20-7s-14 2-20 7z" fill="#a0566a" />
      <path d="M51 53q3-3 6 0M63 53q3-3 6 0" fill="none" stroke="#5b3a2e" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M54 63q6 5 12 0" fill="none" stroke="#b0566a" strokeWidth="2" strokeLinecap="round" />
      <circle cx="48" cy="60" r="3" fill="#f2a6a0" opacity=".5" /><circle cx="72" cy="60" r="3" fill="#f2a6a0" opacity=".5" />
      <rect x="66" y="96" width="14" height="9" rx="2" fill="#e3f2eb" stroke="#0f6b4f" strokeWidth="1" /><path d="M73 98v5M70.5 100.5h5" stroke="#0f6b4f" strokeWidth="1.4" />
    </svg>
  );
}


const nrm = (x: string) => (x || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
type Line = { p: StoreProduct; qty: number };

/** Catalogue: sticky glass search, category chips, product cards, sliding cart and prescription sheet. Orders go to the pharmacy on WhatsApp (no server). */
function Shop({ card, L, wa, search, cartOpen, setCartOpen, rxOpen, setRxOpen, lines, setLines }: {
  card: StoreCard; L: (a: string, e: string) => string; wa: string; search: string; setSearch: (s: string) => void;
  cartOpen: boolean; setCartOpen: (b: boolean) => void; rxOpen: boolean; setRxOpen: (b: boolean) => void; lines: Line[]; setLines: (f: (l: Line[]) => Line[]) => void;
}) {
  const products = card.products || [];
  const [cat, setCat] = useState('');
  const cats = useMemo(() => Array.from(new Set(products.map((p) => p.cat).filter(Boolean))).slice(0, 12) as string[], [products]);
  const q = nrm(search.trim());
  const list = products.filter((p) => (!cat || p.cat === cat) && (!q || nrm([p.name, p.generic, p.cat].join(' ')).includes(q))).slice(0, 60);
  const money = (v: number) => { const c = card.cur || { symbol: 'ل.س', decimals: 0, after: true }; const n = v.toLocaleString('en-US', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals }); return c.after ? <span className="money"><bdi dir="ltr" className="num">{n}</bdi>{' '}<bdi>{c.symbol}</bdi></span> : <span className="money"><bdi>{c.symbol}</bdi><bdi dir="ltr" className="num">{n}</bdi></span>; };
  const add = (p: StoreProduct, el: Element) => { flyToCart(el); setLines((ls) => { const i = ls.findIndex((l) => l.p.id === p.id); if (i >= 0) { const n = [...ls]; n[i] = { ...n[i], qty: n[i].qty + 1 }; return n; } return [...ls, { p, qty: 1 }]; }); };
  const total = lines.reduce((a, l) => a + (l.p.price || 0) * l.qty, 0);
  const order = () => {
    const msg = [L('مرحبا، بدي اطلب من الصيدلية:', 'Hello, I would like to order:'), ...lines.map((l) => `• ${l.p.name}${l.p.strength ? ' ' + l.p.strength : ''} × ${l.qty}`), card.showPrices !== false && total ? `${L('المجموع التقريبي', 'Approx. total')}: ${total.toLocaleString('en-US')} ${card.cur?.symbol || ''}` : '', lines.some((l) => l.p.rx) ? L('(في أدوية بدها وصفة، رح ابعت صورتها)', '(some items need a prescription; I will send it)') : ''].filter(Boolean).join('\n');
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, '_blank');
  };
  // straight to the pharmacy app (Prescriptions › to dispense), when the page carries the pharmacy's key
  const [who, setWho] = useContact(); const [note, setNote] = useState(''); const [state, setState] = useState<'' | 'sending' | 'ok' | 'fail'>('');
  const sendDirect = async () => {
    if (!card.orderKey || !who.name.trim() || !phoneOk(who.phone)) { setState('fail'); return; }
    setState('sending');
    const ok = await sendOrder(card.orderKey, { kind: 'basket', name: who.name.trim(), phone: who.phone.trim(), note: note.trim() || undefined, total: total || undefined, lines: lines.map((l) => ({ id: l.p.id, name: [l.p.name, l.p.strength].filter(Boolean).join(' '), qty: l.qty })) });
    setState(ok ? 'ok' : 'fail');
    if (ok) { setLines(() => []); setNote(''); }
  };
  return (
    <>
      {products.length > 0 && (
        <section className="shop">
          <div className="shop-head"><h2>{L('أدويتنا ومنتجاتنا', 'Our medicines & products')}</h2>{card.updated && <span className="small muted">{L('آخر تحديث', 'Updated')} <span className="num">{card.updated}</span></span>}</div>
          {cats.length > 1 && <div className="chips shop-cats"><button className={'chip' + (!cat ? ' on' : '')} onClick={() => setCat('')}>{L('الكل', 'All')}</button>{cats.map((c) => <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>)}</div>}
          <div className="shop-grid">
            {list.map((p) => (
              <article key={p.id} className={'shop-card tilt' + (p.inStock ? '' : ' out')}>
                <div className="shop-pic">{p.pic ? <img src={p.pic} alt="" loading="lazy" /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="8" width="18" height="10" rx="5" /><path d="M12 8v10" /></svg>}{p.ai && <span className="ai-mark">AI</span>}{p.rx && <span className="shop-rx">{L('بوصفة', 'Rx')}</span>}</div>
                <b className="shop-name">{p.name}</b>
                <span className="small muted shop-sub">{[p.generic, p.strength].filter(Boolean).join(' · ') || p.form}</span>
                <div className="spread shop-foot">
                  {card.showPrices !== false && p.price ? <b>{money(p.price)}</b> : <span className={'small ' + (p.inStock ? 'ok' : 'muted')}>{p.inStock ? L('متوفر', 'In stock') : L('غير متوفر', 'Out of stock')}</span>}
                  <button className="shop-add" disabled={!p.inStock} onClick={(e) => add(p, e.currentTarget.closest('.shop-card')!)} aria-label={L('أضف للسلة', 'Add to basket')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button>
                </div>
              </article>
            ))}
            {!list.length && <div className="muted" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 24 }}>{L('ما لقينا شي. اسألنا على واتساب، ممكن نأمنلك ياه.', 'Nothing found. Ask us on WhatsApp, we may get it for you.')}</div>}
          </div>
        </section>
      )}

      <div className={'sheet-bg' + (cartOpen || rxOpen ? ' on' : '')} onClick={() => { setCartOpen(false); setRxOpen(false); }} />
      <aside className={'sheet cart-sheet' + (cartOpen ? ' on' : '')} aria-hidden={!cartOpen} aria-label={L('السلة', 'Basket')}>
        <div className="spread"><h2>{L('سلّتك', 'Your basket')}</h2><button className="sheet-x" onClick={() => setCartOpen(false)} aria-label={L('سكّر', 'Close')}>×</button></div>
        {state === 'ok' && <div className="order-ok"><b>{L('وصل طلبك للصيدلية ✓', 'Your order reached the pharmacy ✓')}</b><span className="small">{L('رح نتواصل معك على رقمك لنأكد الطلب والسعر.', 'We will contact you on your number to confirm it.')}</span></div>}
        {!lines.length ? (state !== 'ok' && <div className="muted" style={{ padding: '24px 0', textAlign: 'center' }}>{L('السلة فاضية', 'Your basket is empty')}</div>) : (
          <div className="col" style={{ gap: 10 }}>
            {lines.map((l) => (
              <div key={l.p.id} className="sheet-line">
                <div className="col" style={{ gap: 0, flex: 1 }}><b>{l.p.name}</b>{card.showPrices !== false && l.p.price ? <span className="small muted">{money(l.p.price * l.qty)}</span> : null}</div>
                <div className="qty"><button onClick={() => setLines((ls) => ls.flatMap((x) => x.p.id !== l.p.id ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []))}>−</button><span className="num">{l.qty}</span><button onClick={() => setLines((ls) => ls.map((x) => x.p.id === l.p.id ? { ...x, qty: x.qty + 1 } : x))}>+</button></div>
              </div>
            ))}
            {card.showPrices !== false && total > 0 && <div className="spread" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}><span>{L('المجموع التقريبي', 'Approx. total')}</span><b className="tick" key={total}>{money(total)}</b></div>}
            {lines.some((l) => l.p.rx) && <div className="small" style={{ color: 'var(--amber)' }}>{L('بعض الأدوية بدها وصفة. ابعتلنا صورتها.', 'Some items need a prescription. Please send it.')} <button className="linkbtn" onClick={() => { setCartOpen(false); setRxOpen(true); }}>{L('ارفع الوصفة', 'Upload prescription')}</button></div>}
            {card.orderKey && <>
              <ContactFields c={who} set={setWho} L={L} />
              <input className="in" placeholder={L('ملاحظة (اختياري): توصيل، عنوان، وقت…', 'Note (optional): delivery, address, time…')} value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn pri" style={{ minHeight: 52 }} disabled={state === 'sending'} onClick={sendDirect}>{state === 'sending' ? L('عم نبعت…', 'Sending…') : L('ابعت الطلب للصيدلية', 'Send order to the pharmacy')}</button>
              {state === 'fail' && <div className="small" style={{ color: 'var(--red)' }}>{!who.name.trim() || !phoneOk(who.phone) ? L('اكتب اسمك ورقم تلفونك لنقدر نتواصل معك.', 'Write your name and phone so we can reach you.') : L('ما قدرنا نبعت هلق. جرّب واتساب.', 'Could not send now. Try WhatsApp.')}</div>}
            </>}
            {wa ? <button className={card.orderKey ? 'btn' : 'btn pri'} style={{ minHeight: card.orderKey ? 44 : 52 }} onClick={order}>{L('اطلب على واتساب', 'Order on WhatsApp')}</button> : !card.orderKey && <div className="small muted">{L('اتصل فينا لتطلب.', 'Call us to order.')}</div>}
            <span className="small muted" style={{ textAlign: 'center' }}>{L('الصيدلية بتأكدلك الطلب والسعر النهائي.', 'The pharmacy confirms your order and final price.')}</span>
          </div>
        )}
      </aside>
      <RxSheet open={rxOpen} onClose={() => setRxOpen(false)} L={L} wa={wa} name={card.name} orderKey={card.orderKey} />
    </>
  );
}

/** Prescription upload: pick or take a photo, then send it to the pharmacy (share sheet with the photo, or WhatsApp). */
function RxSheet({ open, onClose, L, wa, name, orderKey }: { open: boolean; onClose: () => void; L: (a: string, e: string) => string; wa: string; name: string; orderKey?: string }) {
  const [who, setWho] = useContact(); const [state, setState] = useState<'' | 'sending' | 'ok' | 'fail'>('');
  const [file, setFile] = useState<File | null>(null); const [url, setUrl] = useState(''); const [note, setNote] = useState(''); const [hint, setHint] = useState('');
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const pick = (f?: File) => { if (!f) return; setFile(f); setUrl(URL.createObjectURL(f)); setHint(''); };
  const text = `${L('مرحبا، هي وصفتي', 'Hello, here is my prescription')}${note ? '\n' + note : ''}`;
  const send = async () => {
    if (!file) return;
    if (orderKey) {
      if (!who.name.trim() || !phoneOk(who.phone)) { setState('fail'); return; }
      setState('sending');
      let img = ''; try { img = await shrink(file); } catch { /* not an image */ }
      const ok = !!img && await sendOrder(orderKey, { kind: 'rx', name: who.name.trim(), phone: who.phone.trim(), note: note.trim() || undefined, lines: [] }, img);
      setState(ok ? 'ok' : 'fail');
      if (ok) { setFile(null); setUrl(''); setNote(''); return; }
      setState('fail');
    }
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    const data = { files: [file], text, title: name } as ShareData;
    try { if (nav.canShare?.(data)) { await navigator.share(data); onClose(); return; } } catch { return; }
    if (wa) { window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text + '\n' + L('(رح ارفق الصورة هلق)', '(attaching the photo now)'))}`, '_blank'); setHint(L('انفتح واتساب: ارفق صورة الوصفة من زر المرفقات.', 'WhatsApp opened: attach the photo with the attachment button.')); }
  };
  return (
    <aside className={'sheet rx-sheet' + (open ? ' on' : '')} aria-hidden={!open} aria-label={L('ارفع وصفة', 'Upload prescription')}>
      <div className="spread"><h2>{L('ارفع وصفتك', 'Upload your prescription')}</h2><button className="sheet-x" onClick={onClose} aria-label={L('سكّر', 'Close')}>×</button></div>
      <label className={'rx-drop' + (url ? ' has' : '')}>
        {url ? <img src={url} alt="" /> : <><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3v13H4z" /><circle cx="12" cy="13" r="4" /></svg><b>{L('صوّر الوصفة أو اختار صورة', 'Take a photo or choose one')}</b><span className="small muted">{L('الصورة بتروح للصيدلية بس', 'The photo goes only to the pharmacy')}</span></>}
        <input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      <div className="row" style={{ gap: 8 }}>
        <label className="btn" style={{ flex: 1 }}>{L('صوّر بالكاميرا', 'Use the camera')}<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} /></label>
        <label className="btn" style={{ flex: 1 }}>{L('من الصور', 'From gallery')}<input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} /></label>
      </div>
      {state === 'ok' && <div className="order-ok"><b>{L('وصلت وصفتك للصيدلية ✓', 'Your prescription reached the pharmacy ✓')}</b><span className="small">{L('رح نتواصل معك على رقمك لما نجهّزها.', 'We will contact you when it is ready.')}</span></div>}
      {orderKey && <ContactFields c={who} set={setWho} L={L} />}
      <input className="in" placeholder={L('ملاحظة (اختياري): العمر، تحسس، توصيل…', 'Note (optional): age, allergies, delivery…')} value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn pri" style={{ minHeight: 52 }} disabled={!file || state === 'sending'} onClick={send}>{state === 'sending' ? L('عم نبعت…', 'Sending…') : L('ابعت للصيدلية', 'Send to the pharmacy')}</button>
      {state === 'fail' && <div className="small" style={{ color: 'var(--red)' }}>{!who.name.trim() || !phoneOk(who.phone) ? L('اكتب اسمك ورقم تلفونك لنقدر نتواصل معك.', 'Write your name and phone so we can reach you.') : L('ما قدرنا نبعت هلق. جرّب مرة تانية أو واتساب.', 'Could not send now. Try again or WhatsApp.')}</div>}
      {hint && <div className="small" style={{ color: 'var(--green)' }}>{hint}</div>}
    </aside>
  );
}


/** Dark hero: flowing wireframe mesh behind a slowly turning 3D cross made of cubes, huge headline, scroll-linked motion. */
function Hero3D({ card, open, L, onShop, onRx }: { card: StoreCard; open: boolean; L: (a: string, e: string) => string; onShop: () => void; onRx: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null); const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const motion = document.documentElement.dataset.motion === 'on';
    const HUES: Record<string, [number, number]> = { green: [158, 265], rose: [330, 270], blue: [205, 265], violet: [262, 315], amber: [35, 350] };
    const stop = cv.current ? startMesh(cv.current, { still: !motion, hue: HUES[card.theme || 'green'] || HUES.green }) : () => {};
    let raf = 0;
    const onScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const el = box.current; if (!el) return; const p = Math.min(1, Math.max(0, scrollY / Math.max(1, el.offsetHeight))); el.style.setProperty('--p', p.toFixed(3)); }); };
    const onMove = (e: PointerEvent) => { const el = box.current; if (!el || !motion) return; el.style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3)); el.style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3)); };
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('pointermove', onMove, { passive: true });
    return () => { stop(); removeEventListener('scroll', onScroll); removeEventListener('pointermove', onMove); };
  }, []);
  const cubes: [number, number, number][] = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const lit = (c: number, f: number) => (c * 7 + f * 3) % 5 === 0 || (c === 3 && f === 0) || (c === 1 && f === 2);
  return (
    <section className="hero3d" ref={box}>
      <canvas className="hero-mesh" ref={cv} aria-hidden="true" />
      <div className="hero-stage" aria-hidden="true">
        <div className="cross3d">
          {cubes.map(([x, y, z], ci) => (
            <div key={ci} className="cube" style={{ transform: `translate3d(calc(${x} * var(--s)), calc(${y} * var(--s)), calc(${z} * var(--s)))` }}>
              {[0, 1, 2, 3, 4, 5].map((f) => <i key={f} className={'f f' + f + (lit(ci, f) ? ' lit' : '')} />)}
            </div>
          ))}
        </div>
      </div>
      <div className="hero-copy">
        <span className="hero-eyebrow"><span className={'dot' + (open ? '' : ' off')} />{card.name} · {open ? L('مفتوحة هلق', 'Open now') : L('مسكّرة هلق', 'Closed now')}</span>
        <h1 className="hero-title"><span>{L('صحّتك', 'Your health,')}</span><span>{L('أقرب.', 'closer.')}</span></h1>
        <p className="hero-sub">{L('أدويتك، استشارتك، ووصفتك. كلها بكبسة، ومن صيدلية بتعرفك.', 'Your medicines, advice and prescriptions, one tap away, from a pharmacy that knows you.')}</p>
        <div className="hero-cta">
          <button className="hero-btn pri" onClick={onShop}>{L('اطلب دواك', 'Order medicines')}</button>
          <button className="hero-btn" onClick={onRx}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4" /></svg>{L('ارفع وصفة', 'Upload prescription')}</button>
        </div>
      </div>
      <div className="hero-scroll" aria-hidden="true"><i /></div>
    </section>
  );
}

/** Public page for patients: name, open now, call / WhatsApp / directions, hours, services. */
export default function Store({ card }: { card: StoreCard }) {
  const ar = card.lang !== 'en';
  const L = (a: string, e: string) => (ar ? a : e);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { document.documentElement.dataset.theme = card.theme || 'green'; }, [card.theme]);
  useEffect(() => { document.documentElement.dir = ar ? 'rtl' : 'ltr'; document.documentElement.lang = ar ? 'ar' : 'en'; document.title = card.name; }, [ar, card.name]);

  const open = useMemo(() => {
    if (now.getDay() === card.closedDay) return false;
    const m = now.getHours() * 60 + now.getMinutes(); const a = mins(card.opens); const b = mins(card.closes);
    if (a === b) return true; // 24h
    return a < b ? m >= a && m < b : m >= a || m < b; // past midnight
  }, [now, card]);
  const tel = (card.phone || '').replace(/[^\d+]/g, '');
  const wa = (card.whatsapp || card.phone || '').replace(/[^\d]/g, '');
  const map = card.mapUrl || (card.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(card.name + ' ' + card.address)}` : '');
  const services = (card.services || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const is24 = mins(card.opens) === mins(card.closes);
  const [search, setSearch] = useState(''); const [cartOpen, setCartOpen] = useState(false); const [rxOpen, setRxOpen] = useState(false);
  const [lines, setLinesRaw] = useState<Line[]>(() => { try { return JSON.parse(sessionStorage.getItem('storeCart') || '[]'); } catch { return []; } });
  const setLines = (f: (l: Line[]) => Line[]) => setLinesRaw((l) => { const n = f(l); try { sessionStorage.setItem('storeCart', JSON.stringify(n)); } catch { /* private mode */ } return n; });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const hasShop = card.showProducts !== false && (card.products?.length || 0) > 0;
  const share = async () => {
    const data = { title: card.name, text: card.name, url: location.href };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(location.href); alert(L('انتسخ الرابط', 'Link copied')); } } catch { /* cancelled */ }
  };

  return (
    <div className="store dark">
      <div className="store-bar">
        <span className="store-bar-logo"><svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="#0f6b4f" /><rect x="16" y="8" width="8" height="24" rx="2" fill="#fff" /><rect x="8" y="16" width="24" height="8" rx="2" fill="#fff" /></svg></span>
        {hasShop ? <input className="store-search" type="search" placeholder={L('دوّر على دوا…', 'Search medicines…')} value={search} onChange={(e) => { setSearch(e.target.value); if (e.target.value) document.querySelector('.shop')?.scrollIntoView({ block: 'start' }); }} aria-label={L('بحث', 'Search')} /> : <b className="store-bar-name">{card.name}</b>}
        <button className="store-bar-btn" onClick={() => setRxOpen(true)} aria-label={L('ارفع وصفة', 'Upload prescription')} title={L('ارفع وصفة', 'Upload prescription')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4" /></svg></button>
        {hasShop && <button className="store-bar-btn cartbar-store" id="cart" onClick={() => setCartOpen(true)} aria-label={L('السلة', 'Basket')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6" /><circle cx="10" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></svg>{count > 0 && <span className="store-badge num" key={count}>{count}</span>}</button>}
      </div>
      <Hero3D card={card} open={open} L={L} onShop={() => { const el = document.querySelector('.shop') || document.querySelector('.store-actions'); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} onRx={() => setRxOpen(true)} />
      <header className={'store-hero' + (card.shopPhoto ? ' photo' : '')} style={card.shopPhoto ? { backgroundImage: `linear-gradient(180deg, rgba(8,40,30,.15) 0%, rgba(8,40,30,.35) 45%, rgba(8,40,30,.85) 100%), url("${card.shopPhoto}")` } : undefined}>
        {!card.shopPhoto && <ShopFront name={card.name} />}
        <h1 className={card.shopPhoto ? '' : 'sr-only'}>{card.name}</h1>
        {card.address && <div style={{ opacity: 0.9, marginTop: 4 }}>{card.address}</div>}
        <div className={'store-open' + (open ? '' : ' closed')}><i />{open ? L('مفتوحة هلق', 'Open now') : L('مسكّرة هلق', 'Closed now')}</div>
      </header>

      {(card.ownerName || card.ownerPhoto) && (
        <section className="store-owner lift">
          <span className="store-avatar">{card.ownerPhoto ? <img src={card.ownerPhoto} alt={card.ownerName || ''} /> : <PharmacistArt />}</span>
          <div className="col" style={{ gap: 2 }}>
            <b style={{ fontSize: 18 }}>{card.ownerName}</b>
            {card.ownerTitle && <span className="small" style={{ color: 'var(--green)', fontWeight: 700 }}>{card.ownerTitle}</span>}
            {card.ownerNote && <span className="small muted" style={{ lineHeight: 1.7 }}>{card.ownerNote}</span>}
          </div>
        </section>
      )}

      <nav className="store-actions" aria-label={L('تواصل', 'Contact')}>
        {tel && <a className="store-act" href={`tel:${tel}`}><I d={ico.phone} />{L('اتصل', 'Call')}</a>}
        {wa && <a className="store-act wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(L('مرحبا، عندي سؤال عن دوا', 'Hello, I have a question about a medicine'))}`} target="_blank" rel="noreferrer"><I d={ico.chat} />{L('واتساب', 'WhatsApp')}</a>}
        {map && <a className="store-act" href={map} target="_blank" rel="noreferrer"><I d={ico.pin} />{L('الموقع', 'Directions')}</a>}
        <button className="store-act" onClick={share} style={{ font: 'inherit', cursor: 'pointer' }}><I d={ico.share} />{L('شارك', 'Share')}</button>
      </nav>

      {hasShop && <Shop card={card} L={L} wa={wa} search={search} setSearch={setSearch} cartOpen={cartOpen} setCartOpen={setCartOpen} rxOpen={rxOpen} setRxOpen={setRxOpen} lines={lines} setLines={setLines} />}
      {!hasShop && <><div className={'sheet-bg' + (rxOpen ? ' on' : '')} onClick={() => setRxOpen(false)} /><RxSheet open={rxOpen} onClose={() => setRxOpen(false)} L={L} wa={wa} name={card.name} /></>}
      {card.about && <section className="store-card"><h2><I d={ico.heart} />{L('عنّا', 'About us')}</h2><p style={{ margin: 0, lineHeight: 1.9 }}>{card.about}</p></section>}

      <section className="store-card">
        <h2><I d={ico.clock} />{L('أوقات الدوام', 'Opening hours')}</h2>
        <div className="spread"><span>{is24 ? L('مفتوحة 24 ساعة', 'Open 24 hours') : L('كل يوم', 'Every day')}</span>{!is24 && <b><span className="num">{card.opens}</span> – <span className="num">{card.closes}</span></b>}</div>
        {card.closedDay >= 0 && <div className="spread"><span>{(ar ? DAYS_AR : DAYS_EN)[card.closedDay]}</span><b>{L('عطلة', 'Closed')}</b></div>}
        {card.hoursNote && <div className="small muted">{card.hoursNote}</div>}
      </section>

      {services.length > 0 && <section className="store-card"><h2><I d={ico.heart} />{L('خدماتنا', 'Our services')}</h2><div className="store-services">{services.map((x) => <span key={x}>{x}</span>)}</div></section>}

      {card.address && <section className="store-card"><h2><I d={ico.pin} />{L('العنوان', 'Address')}</h2><div>{card.address}</div>{map && <a className="btn" href={map} target="_blank" rel="noreferrer" style={{ alignSelf: 'flex-start' }}>{L('افتح بالخريطة', 'Open in maps')}</a>}</section>}

      <div className="store-foot">{L('للحالات الطارئة اتصل بالإسعاف أو راجع أقرب مستشفى.', 'In an emergency call an ambulance or go to the nearest hospital.')}</div>
    </div>
  );
}
