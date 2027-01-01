import { sayTo } from '../talk';
import { comingNights, openNow } from '../duty';
import { DoveMark, DOVE_PATH } from '../components/DoveMark';
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flyToCart } from '../fx';
import Shop3D from '../components/Shop3D';
import type { StoreInfo } from '../settings';
import { canPrompt, isInstalled, isIOS, onInstallChange, promptInstall } from '../install';
import { STORE_APK_URL, inNativeApp } from '../components/AppLinks';
import { fullName } from '../util';
import { fingerprint, newSecret, openReply, sealFor, type WebOrder } from '../orderCrypto';

/** Send an order straight to the pharmacy app (encrypted on this phone). Returns false if it could not (no key, offline, no server). */
async function sendOrder(pub: string, o: Omit<WebOrder, 'id' | 'at'>, image?: string): Promise<boolean> {
  try {
    if (!crypto.subtle) return false;
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const te = new TextEncoder(); const rk = newSecret(); // lets this phone (only) read the pharmacy's answer
    const body = { to: await fingerprint(pub), id, blob: await sealFor(pub, te.encode(JSON.stringify({ ...o, id, at: Date.now(), hasImage: !!image, rk }))), image: image ? await sealFor(pub, te.encode(image)) : undefined };
    const r = await fetch('./api/orders', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'yamam-store' }, body: JSON.stringify(body) });
    if (r.ok) saveMine({ id, rk, at: Date.now(), kind: o.kind, what: o.kind === 'rx' ? '' : o.lines.map((l) => l.qty + '× ' + l.name).join('، ') });
    return r.ok;
  } catch { return false; }
}
// "My orders": the customer's own orders, kept on this phone only (no sign-in). The pharmacy sets the state in the app.
type Mine = { id: string; rk?: string; at: number; kind: string; what: string; state?: string; told?: boolean; reason?: string; rcv?: string };
const readMine = (): Mine[] => { try { return JSON.parse(localStorage.getItem('myOrders') || '[]'); } catch { return []; } };
function writeMine(m: Mine[]) { try { localStorage.setItem('myOrders', JSON.stringify(m.slice(0, 20))); } catch { /* private mode */ } dispatchEvent(new Event('myOrders')); }
function saveMine(o: Mine) { writeMine([o, ...readMine()]); try { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); } catch { /* */ } }
function MyOrders({ L, name }: { L: (a: string, e: string) => string; name: string }) {
  const [m, setM] = useState<Mine[]>(readMine);
  useEffect(() => { const f = () => setM(readMine()); addEventListener('myOrders', f); return () => removeEventListener('myOrders', f); }, []);
  useEffect(() => {
    const poll = async () => {
      const cur = readMine().filter((o) => Date.now() - o.at < 14 * 864e5 && o.state !== 'done' && o.state !== 'unavailable');
      if (!cur.length) return;
      try {
        const r = await fetch('./api/orders/state?ids=' + cur.map((o) => o.id).join(','), { cache: 'no-store' }); if (!r.ok) return;
        const { states, reasons = {} } = await r.json() as { states: Record<string, string>; reasons?: Record<string, string> };
        const all = readMine(); let changed = false;
        for (const o of all) {
          const rb = reasons[o.id];
          if (rb && rb !== o.rcv && o.rk) {
            try { o.reason = await openReply(o.rk, rb); o.rcv = rb; changed = true; if (Notification.permission === 'granted') new Notification(name, { body: o.reason.slice(0, 140), icon: './icon-192.png' }); } catch { /* not ours */ }
          }
          const s = states[o.id]; if (!s || s === o.state) continue;
          o.state = s; changed = true;
          if (s === 'ready' && !o.told) { o.told = true; try { if (Notification.permission === 'granted') new Notification(name, { body: L('طلبك جاهز، فيك تجي تاخدو', 'Your order is ready to pick up'), icon: './icon-192.png' }); } catch { /* */ } }
        }
        if (changed) writeMine(all);
      } catch { /* offline */ }
    };
    void poll(); const t = setInterval(poll, 60000);
    // near-live: the Worker's counter moves when the pharmacy answers; watch it every 8 s while there is an order waiting
    let seen = -1;
    const t2 = setInterval(async () => {
      if (document.hidden || !readMine().some((o) => Date.now() - o.at < 14 * 864e5 && o.state !== 'done' && o.state !== 'unavailable')) return;
      try { const r = await fetch('./api/orders/ver', { cache: 'no-store' }); if (!r.ok) return; const { v } = await r.json() as { v: number }; if (seen >= 0 && v !== seen) { void poll(); setTimeout(poll, 6000); } seen = v; } catch { /* offline */ }
    }, 8000);
    const vis = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); clearInterval(t2); document.removeEventListener('visibilitychange', vis); };
  }, [L, name]);
  const shown = m.filter((o) => Date.now() - o.at < 14 * 864e5);
  const waiting = shown.filter((o) => !o.state || o.state === 'sent' || o.state === 'received').length, ready = shown.filter((o) => o.state === 'ready').length;
  // opens and closes (Basel); it starts open while an order is still waiting or ready, and remembers what the customer chose
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem('myOrdersOpen'); if (v) return v === '1'; } catch { /* */ } return true; });
  if (!shown.length) return null;
  const lab: Record<string, [string, string, string]> = {
    sent: ['انبعت', 'Sent', ''], received: ['وصل للصيدلية', 'Received', ''], ready: ['جاهز، تعا خدو', 'Ready to pick up', 'ok'],
    done: ['انستلم ✓', 'Collected ✓', 'ok'], unavailable: ['ما انقبل', 'Not accepted', 'bad'],
  };
  return (
    <section className={'store-card my-orders' + (open ? ' open' : '')} data-tour="store-myorders">
      <button className="my-orders-head" aria-expanded={open} onClick={() => { const v = !open; setOpen(v); try { localStorage.setItem('myOrdersOpen', v ? '1' : '0'); } catch { /* */ } }}>
        <h2>{L('طلباتي', 'My orders')} <span className="pill small num">{shown.length}</span></h2>
        {!open && waiting > 0 && <span className="pill small a">{L('ناطرين الرد: ', 'Waiting: ')}<span className="num">{waiting}</span></span>}
        {!open && ready > 0 && <span className="pill small g">{L('جاهز: ', 'Ready: ')}<span className="num">{ready}</span></span>}
        <svg className="my-orders-arrow" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && shown.map((o) => { const s = lab[o.state || 'sent'] || lab.sent; return (
        <div key={o.id} className="spread" style={{ gap: 8, alignItems: 'flex-start' }}>
          <div className="col" style={{ gap: 2, minWidth: 0 }}><b className="small">{o.kind === 'rx' ? L('وصفة', 'Prescription') : o.what}</b><span className="small muted num">{new Date(o.at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
            {o.reason && <span className="small" style={{ whiteSpace: 'pre-wrap' }} data-tour="store-reason">💬 {o.reason}</span>}</div>
          <span className={'pill small ' + (s[2] === 'ok' ? 'g' : s[2] === 'bad' ? 'r' : '')} style={{ whiteSpace: 'nowrap' }}>{L(s[0], s[1])}</span>
        </div>); })}
    </section>
  );
}

// A short first-visit tour of the customer page (no app, no sign-in: remembered in localStorage). The "?" button replays it.
type TStep = { sel: string; center?: boolean; t: [string, string]; b: [string, string] };
const STORE_TOUR: TStep[] = [
  { sel: 'body', center: true, t: ['أهلاً فيك 👋', 'Welcome 👋'], b: ['من هون فيك تشوف الأدوية الموجودة عنا وأسعارها، وتطلب، وتبعتلنا وصفتك، بدون ما تنزل تطبيق.', 'Here you can see our medicines and prices, order and send us your prescription, with no app to install.'] },
  { sel: '[data-tour="store-duty"]', t: ['مناوبين الليلة', 'On duty tonight'], b: ['الصيدلية فاتحة الليلة بعد الدوام العادي لحد هالساعة.', 'The pharmacy stays open tonight past its normal hours, until this time.'] },
  { sel: '[data-tour="store-nights"]', t: ['ليالي المناوبة', 'Duty nights'], b: ['الليالي الجاية اللي منضل فيها فاتحين لوقت متأخر.', 'The coming nights when we stay open late.'] },
  { sel: '[data-tour="store-install"]', t: ['ثبّت التطبيق', 'Install the app'], b: ['كبسة وحدة بتحط أيقونة الصيدلية على شاشة تلفونك، وبتفتح متل التطبيق.', 'One tap puts the pharmacy icon on your phone; it opens like an app.'] },
  { sel: '[data-tour="store-apk"]', t: ['تطبيق الأندرويد', 'Android app'], b: ['نزّل تطبيق الصيدلية عالأندرويد: بتطلب وبتتابع طلباتك وبتوصلك إشعارات.', 'Download the pharmacy app for Android: order and follow your orders.'] },
  { sel: '[data-tour="store-dove"]', t: ['شعارنا', 'Our logo'], b: ['يمامة وبقلبها إشارة الصيدلية.', 'A dove with the pharmacy cross in its heart.'] },
  { sel: '[data-tour="store-offers"]', t: ['عروض الأسبوع', 'Offers of the week'], b: ['الأدوية اللي عليها خصم هلق. كبسة عالعرض بتفرجيك أدويتو.', 'Medicines on discount now. Tap an offer to see its medicines.'] },
  { sel: '.store-search', t: ['دوّر على دوا', 'Search'], b: ['اكتب اسم الدوا أو المادة الفعالة، وبيطلعلك إذا متوفر وسعرو.', 'Type a medicine or active ingredient to see if it is in stock and its price.'] },
  { sel: '[data-tour="store-ask"]', t: ['اسأل الصيدلية', 'Ask the pharmacy'], b: ['اكتب سؤالك متل ما بتحكي: "عندكن أوغمنتين؟" أو "شي بديل عن بانادول؟"، وبيجاوبك إذا موجود وسعرو والبدائل، وفيك تضيفو للسلة.', 'Ask in your own words, e.g. "Do you have Augmentin?". You get availability, price and alternatives, and can add to the basket.'] },
  { sel: '.shop-add', t: ['ضيف للسلة', 'Add to basket'], b: ['كبسة على + بتحط الدوا بالسلة.', 'Tap + to put it in the basket.'] },
  { sel: '[data-tour="store-more"]', t: ['باقي الأدوية', 'The rest of the medicines'], b: ['القائمة بتبلّش بأول 60 دوا. من هالزر بيطلعوا اللي بعدهن، والبحث فوق بيدوّر بكل الأدوية من أول مرة.', 'The list starts with the first 60 medicines. This button shows the next ones; the search box always looks through all of them.'] },
  { sel: '#cart', t: ['السلة والطلب', 'Basket and order'], b: ['من السلة بتكتب اسمك ورقمك (أول مرة بس، بعدين بيتذكرهم تلفونك) وبتبعت الطلب للصيدلية مباشرة.', 'From the basket, enter your name and number (only the first time, your phone remembers them) and send the order straight to the pharmacy.'] },
  { sel: '.store-bar-btn[aria-label*="وصفة"], .store-bar-btn[aria-label*="prescription"]', t: ['ابعت وصفة', 'Send a prescription'], b: ['صوّر الوصفة وابعتها، والصيدلية بتجهّزلك الأدوية.', 'Photograph the prescription and send it; the pharmacy prepares it.'] },
  { sel: '[data-tour="store-rx-warn"]', t: ['أدوية بوصفة', 'Prescription-only'], b: ['إذا بالسلة دوا ما بينصرف إلا بوصفة، ابعت صورة الوصفة كمان، وإلا ممكن ما ينقبل.', 'Send the prescription photo for prescription-only items.'] },
  { sel: '[data-tour="store-myorders"]', t: ['طلباتي', 'My orders'], b: ['هون بتشوف شو صار بطلبك: وصل، جاهز، أو مش متوفر. ولما يجهز بيجيك إشعار إذا سمحتلنا.', 'See what happened to your order: received, ready or not available. You get a notification when it is ready if you allow it.'] },
  { sel: '[data-tour="store-reason"]', t: ['رد الصيدلية', 'The pharmacy\'s answer'], b: ['إذا في دوا ما انعطى، هون بتلاقي السبب من الصيدلية (بس إنت بتشوفو).', 'If something was refused, the reason shows here (only you can read it).'] },
  { sel: '[data-tour="store-map"]', t: ['وين الصيدلية', 'Where we are'], b: ['الخريطة بتفرجيك مكان الصيدلية بالزبط، وزر "الموقع" بيفتحو بخرائط Google لتوصل.', 'The map shows exactly where the pharmacy is; "Directions" opens it in Google Maps.'] },
  { sel: '[data-tour="store-help"]', t: ['شرح الصفحة', 'Help'], b: ['زر "؟" بيعيدلك هالشرح أي وقت.', 'The "?" button replays this guide any time.'] },
  { sel: '.store-actions', t: ['تواصل معنا', 'Contact us'], b: ['من هون بتتصل أو بتحكي واتساب أو بتشوف الموقع عالخريطة (إذا الصيدلية حاطتهن)، وبتشارك الصفحة مع غيرك.', 'Call, WhatsApp or directions (if the pharmacy added them), and share this page.'] },
  { sel: '[data-tour="store-delivery"]', t: ['توصيل للبيت', 'Home delivery'], b: ['بالسلة: علّم «وصّلولي» واكتب العنوان، والأجرة بتنزاد عالمجموع.', 'In the basket: tick delivery and write the address; the fee is added.'] },
];
function StoreTour({ L, onDone }: { L: (a: string, e: string) => string; onDone: () => void }) {
  const steps = useMemo(() => STORE_TOUR.filter((x) => { const el = document.querySelector(x.sel) as HTMLElement | null; return !!el && el.getClientRects().length > 0; }), []);
  const [i, setI] = useState(0); const [r, setR] = useState<DOMRect | null>(null);
  const st = steps[i];
  useEffect(() => {
    if (!st) { onDone(); return; }
    const el = document.querySelector(st.sel) as HTMLElement;
    if (st.center) { scrollTo({ top: 0 }); setR(new DOMRect(0, 0, innerWidth, innerHeight)); return; }
    const far = Math.abs(el.getBoundingClientRect().top - innerHeight / 2) > innerHeight * 1.5; // a long smooth scroll left the card behind
    el.scrollIntoView({ block: 'center', behavior: far ? 'instant' as ScrollBehavior : 'smooth' });
    const t = setTimeout(() => setR(el.getBoundingClientRect()), 350);
    const f = () => setR(el.getBoundingClientRect()); addEventListener('resize', f); addEventListener('scroll', f, true);
    return () => { clearTimeout(t); removeEventListener('resize', f); removeEventListener('scroll', f, true); };
  }, [st, onDone]);
  if (!st || !r) return null;
  const big = r.height > innerHeight * 0.5;
  const below = !big && r.bottom + 220 < innerHeight;
  // portal to <body>: the page wrapper has a transform, which made position:fixed relative to it, so on wide screens
  // the highlight and the card landed beside the real button (Basel's tablet)
  return createPortal(
    <div className="tour" role="dialog" aria-label={L(...st.t)}>
      <div className="tour-hole" style={big ? { inset: 'auto', width: 0, height: 0 } : { top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12 }} />
      <div className="tour-card card col" style={{ gap: 8, insetInline: 12, maxWidth: 420, marginInline: 'auto', ...(big ? { top: '30%' } : below ? { top: r.bottom + 14 } : { bottom: innerHeight - r.top + 14 }) }}>
        <b>{L(...st.t)}</b><span className="small" style={{ lineHeight: 1.8 }}>{L(...st.b)}</span>
        <div className="spread"><button className="btn ghost sm" onClick={onDone}>{L('تخطّى', 'Skip')}</button><span className="small muted num">{i + 1}/{steps.length}</span>
          <button className="btn pri sm" onClick={() => (i + 1 < steps.length ? setI(i + 1) : onDone())}>{i + 1 < steps.length ? L('التالي', 'Next') : L('تمام', 'Done')}</button></div>
      </div>
    </div>,
    document.body,
  );
}

/** "ثبّت تطبيق الصيدلية": the customer page installs as its own small app on the customer's phone (store.webmanifest). */
function InstallStore({ L, name }: { L: (a: string, e: string) => string; name: string }) {
  const [, tick] = useState(0);
  const [hidden, setHidden] = useState(false); // Basel: × only hides it for this visit; it comes back each time the page opens
  const [ios, setIos] = useState(false);
  useEffect(() => onInstallChange(() => tick((x) => x + 1)), []);
  const android = /Android/i.test(navigator.userAgent);
  if (inNativeApp() || hidden || ((isInstalled() || (!canPrompt() && !isIOS())) && !android)) return null;
  const hide = () => setHidden(true);
  return (
    <section className="store-card col store-install store-install-float" role="dialog" data-tour="store-install" style={{ gap: 8 }}>
      <div className="spread" style={{ gap: 8 }}>
        <div className="col" style={{ gap: 2 }}><b>{L('ثبّت تطبيق', 'Install the app of')} {name}</b><span className="small muted">{L('بيصير عندك أيقونة عالشاشة: بتطلب وبتتابع طلباتك بكبسة.', 'Get an icon on your screen: order and follow your orders in one tap.')}</span></div>
        <button className="sheet-x" onClick={hide} aria-label={L('سكّر', 'Close')}>×</button>
      </div>
      {android && <a className="btn pri" data-tour="store-apk" href={STORE_APK_URL}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>{L('نزّل تطبيق الأندرويد', 'Download the Android app')}</a>}
      {android && <span className="small muted">{L('بعد التنزيل افتح الملف، وإذا طلب «السماح بالتثبيت من هالمصدر» اسمحلو.', 'After downloading, open the file; if asked to allow installing from this source, allow it.')}</span>}
      {android && (isInstalled() || !canPrompt()) ? null : canPrompt() ? <button className={android ? 'btn' : 'btn pri'} onClick={async () => { if (await promptInstall()) hide(); }}>{android ? L('أو ثبّت نسخة خفيفة من المتصفح', 'Or install a light version from the browser') : L('ثبّت التطبيق', 'Install')}</button>
        : <><button className="btn pri" onClick={() => setIos(!ios)}>{L('ثبّت التطبيق', 'Install')}</button>
          {ios && <span className="small" style={{ lineHeight: 1.9 }}>{L('بالآيفون: اكبس زر المشاركة', 'On iPhone: tap Share')} <b>⎋</b> {L('تحت، بعدين "إضافة إلى الشاشة الرئيسية".', 'then "Add to Home Screen".')}</span>}</>}
    </section>
  );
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
export interface StoreCard extends StoreInfo { name: string; address: string; phone: string; lang: string; cur?: { symbol: string; decimals: number; after: boolean }; products?: StoreProduct[]; updated?: string; orderKey?: string; offers?: StoreOffer[]; delivery?: { fee: number }; }
export interface StoreOffer { name: string; type: 'bxgy' | 'pct'; pct?: number; buy?: number; free?: number; to?: string; ids: string[]; cat?: string; items: string[] }

const enc = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (t: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));

export function storeLink(card: StoreCard) {
  const { shopPhoto: _a, ownerPhoto: _b, products: _c, ...small } = card; void _c; // photos are too big for a link; the stand-alone page (store.json) carries them
  void _a; void _b;
  return `${location.origin}${location.pathname}#store=${enc(small)}`;
}
/** The basket link sent with a refill reminder (idea 5). */
export const reorderLink = (base: string, lines: { i?: string; n: string; q: number }[]) => `${base}#reorder=${enc(lines)}`;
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
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
  chat: 'M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z',
  share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
};
const I = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;


const nrm = (x: string) => (x || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
type Line = { p: StoreProduct; qty: number };

/** "اسأل الصيدلية": a customer asks in their own words ("عندكن أوغمنتين؟"). The Worker's AI answers from the catalog when it is set up
 *  (GEMINI_KEY secret); otherwise, or offline, the page answers itself: what matches, price, stock, and in-stock alternatives with the same active ingredient. */
function AskBox({ card, L, money, onAdd }: { card: StoreCard; L: (a: string, e: string) => string; money: (v: number) => ReactNode; onAdd: (p: StoreProduct, el: Element) => void }) {
  const [q, setQ] = useState(''); const [busy, setBusy] = useState(false);
  const [ans, setAns] = useState<{ text: string; items: StoreProduct[] } | null>(null);
  const products = card.products || [];
  const local = (question: string) => {
    const words = nrm(question).split(/[\s،,؟?.!]+/).filter((w) => w.length >= 3 && !['عندكن', 'عندكم', 'موجود', 'متوفر', 'بدي', 'سعر', 'قديش', 'have', 'price', 'available'].includes(w));
    const hit = products.filter((p) => words.some((w) => nrm([p.name, p.generic, p.strength].join(' ')).includes(w)));
    const gens = new Set(hit.map((p) => nrm(p.generic || '')).filter(Boolean));
    const alt = products.filter((p) => p.inStock && !hit.includes(p) && gens.has(nrm(p.generic || '')));
    const all = [...hit, ...alt].slice(0, 8);
    if (!all.length) return { text: L('ما لقيت هالدوا بالقائمة. ابعتلنا واتساب أو ارفع الوصفة ومنشوفلك ياه.', 'I could not find it in our list. Message us on WhatsApp or send the prescription and we will check.'), items: [] };
    const inStock = hit.filter((p) => p.inStock);
    return { text: inStock.length ? L('موجود عنا:', 'We have:') : hit.length ? L('هالدوا خالص هلق. في بدائل بنفس المادة الفعالة:', 'Out of stock now. Alternatives with the same active ingredient:') : L('هدول الأقرب:', 'Closest matches:'), items: all };
  };
  async function ask() {
    const question = q.trim(); if (!question) return;
    setBusy(true); setAns(null);
    try {
      const catalog = products.map((p) => [p.name + (p.strength ? ' ' + p.strength : ''), p.generic || '', card.showPrices !== false && p.price ? p.price : '', p.inStock ? 'in' : 'out', p.rx ? 'rx' : ''].join(' | ')).join('\n');
      const r = await fetch('./api/store/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: question, catalog, pharmacy: card.name, lang: card.lang }) });
      if (!r.ok) throw new Error('local');
      const { text } = await r.json() as { text: string };
      const m = text.match(/<<\s*ITEMS\s*(\[[\s\S]*?\])\s*>>/); let names: string[] = [];
      try { names = m ? JSON.parse(m[1]) : []; } catch { /* */ }
      const items = names.map((n) => products.find((p) => nrm(p.name + (p.strength ? ' ' + p.strength : '')) === nrm(n) || nrm(p.name) === nrm(n))).filter(Boolean) as StoreProduct[];
      setAns({ text: text.replace(m?.[0] || '', '').trim(), items: items.length ? items : local(question).items });
    } catch { setAns(local(question)); }
    setBusy(false);
  }
  return (
    <div className="store-card col store-ask" data-tour="store-ask" style={{ gap: 8 }}>
      <b>{L('اسأل الصيدلية', 'Ask the pharmacy')}</b>
      <div className="row" style={{ gap: 6 }}>
        <input className="in" style={{ flex: 1 }} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} placeholder={L('مثلاً: عندكن أوغمنتين؟ أو شي بديل عن بانادول؟', 'e.g. Do you have Augmentin? An alternative to Panadol?')} aria-label={L('سؤالك', 'Your question')} />
        <button className="btn pri" onClick={ask} disabled={busy || !q.trim()}>{busy ? <span className="spin" /> : L('اسأل', 'Ask')}</button>
      </div>
      {ans && <div className="col" style={{ gap: 6 }}>
        <span className="small" style={{ lineHeight: 1.8 }}>{ans.text}</span>
        {ans.items.map((p) => <div key={p.id} className="spread small" style={{ gap: 8 }}>
          <span>{p.name}{p.strength ? ' ' + p.strength : ''} {p.rx && <span className="shop-rx" style={{ position: 'static' }}>{L('بوصفة', 'Rx')}</span>}</span>
          <span className="row" style={{ gap: 6 }}>{card.showPrices !== false && p.price ? money(p.price) : null}{p.inStock ? <button className="btn sm" onClick={(e) => onAdd(p, e.currentTarget)}>{L('ضيف للسلة', 'Add')}</button> : <span className="muted">{L('خالص', 'Out')}</span>}</span>
        </div>)}
        <span className="small muted">{L('للجرعات والنصائح الطبية اسأل الصيدلانية.', 'For doses and medical advice, ask the pharmacist.')}</span>
      </div>}
    </div>
  );
}

const PAGE = 60; // medicines shown before "show more"
function Shop({ card, L, wa, search, cartOpen, setCartOpen, rxOpen, setRxOpen, lines, setLines }: {
  card: StoreCard; L: (a: string, e: string) => string; wa: string; search: string; setSearch: (s: string) => void;
  cartOpen: boolean; setCartOpen: (b: boolean) => void; rxOpen: boolean; setRxOpen: (b: boolean) => void; lines: Line[]; setLines: (f: (l: Line[]) => Line[]) => void;
}) {
  const products = card.products || [];
  const [cat, setCat] = useState(''); const [offer, setOffer] = useState(-1);
  const cats = useMemo(() => Array.from(new Set(products.map((p) => p.cat).filter(Boolean))).slice(0, 12) as string[], [products]);
  const q = nrm(search.trim());
  const of = offer >= 0 ? card.offers?.[offer] : undefined;
  const all = products.filter((p) => (!cat || p.cat === cat) && (!of || of.ids.includes(p.id) || (!!of.cat && p.cat === of.cat)) && (!q || nrm([p.name, p.strength, p.generic, p.cat].join(' ')).includes(q)));
  // 60 at a time (light on old phones); each filter or search starts with its own first 60
  const view = cat + '|' + offer + '|' + search; const [more, setMore] = useState({ view, n: PAGE });
  const list = all.slice(0, more.view === view ? more.n : PAGE), rest = all.length - list.length;
  const money = (v: number) => { const c = card.cur || { symbol: 'ل.س', decimals: 0, after: true }; const n = v.toLocaleString('en-US', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals }); return c.after ? <span className="money"><bdi dir="ltr" className="num">{n}</bdi>{' '}<bdi>{c.symbol}</bdi></span> : <span className="money"><bdi>{c.symbol}</bdi><bdi dir="ltr" className="num">{n}</bdi></span>; };
  const add = (p: StoreProduct, el: Element) => { flyToCart(el); setLines((ls) => { const i = ls.findIndex((l) => l.p.id === p.id); if (i >= 0) { const n = [...ls]; n[i] = { ...n[i], qty: n[i].qty + 1 }; return n; } return [...ls, { p, qty: 1 }]; }); };
  const total = lines.reduce((a, l) => a + (l.p.price || 0) * l.qty, 0);
  const order = () => {
    const msg = [L('مرحبا، بدي اطلب من الصيدلية:', 'Hello, I would like to order:'), ...lines.map((l) => `• ${l.p.name}${l.p.strength ? ' ' + l.p.strength : ''} × ${l.qty}`), card.showPrices !== false && total ? `${L('المجموع التقريبي', 'Approx. total')}: ${total.toLocaleString('en-US')} ${card.cur?.symbol || ''}` : '', lines.some((l) => l.p.rx) ? L('(في أدوية بدها وصفة، رح ابعت صورتها)', '(some items need a prescription; I will send it)') : ''].filter(Boolean).join('\n');
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, '_blank');
  };
  // straight to the pharmacy app (Prescriptions › to dispense), when the page carries the pharmacy's key
  const [who, setWho] = useContact(); const [note, setNote] = useState(''); const [state, setState] = useState<'' | 'sending' | 'ok' | 'fail'>('');
  // home delivery (idea 8): asked here, the address goes inside the encrypted order
  const [deliv, setDeliv] = useState(false); const [addr, setAddr] = useState(() => { try { return localStorage.getItem('storeAddr') || ''; } catch { return ''; } }); const [when, setWhen] = useState('');
  const fee = card.delivery && deliv ? card.delivery.fee : 0;
  const sendDirect = async () => {
    if (!card.orderKey || !who.name.trim() || !phoneOk(who.phone) || (deliv && !addr.trim())) { setState('fail'); return; }
    setState('sending'); if (deliv) try { localStorage.setItem('storeAddr', addr.trim()); } catch { /* */ }
    const ok = await sendOrder(card.orderKey, { kind: 'basket', name: who.name.trim(), phone: who.phone.trim(), note: note.trim() || undefined, total: total || undefined, delivery: deliv && card.delivery ? { address: addr.trim(), time: when.trim() || undefined } : undefined, lines: lines.map((l) => ({ id: l.p.id, name: [l.p.name, l.p.strength].filter(Boolean).join(' '), qty: l.qty })) });
    setState(ok ? 'ok' : 'fail');
    if (ok) { setLines(() => []); setNote(''); }
  };
  return (
    <>
      {products.length > 0 && (
        <section className="shop">
          <div className="shop-head"><h2>{L('أدويتنا ومنتجاتنا', 'Our medicines & products')}</h2>{card.updated && <span className="small muted">{L('آخر تحديث', 'Updated')} <span className="num">{card.updated}</span></span>}</div>
          <AskBox card={card} L={L} money={money} onAdd={add} />
          {(card.offers?.length || 0) > 0 && <div className="store-offers" data-tour="store-offers">
            <h3>{L('عروض الأسبوع', "This week's offers")}</h3>
            <div className="store-offers-row">{card.offers!.map((o, k) => (
              <button key={k} className="store-offer" onClick={() => { setOffer(offer === k ? -1 : k); document.querySelector('.shop-grid')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }} aria-pressed={offer === k}>
                <span className="so-badge">{o.type === 'pct' ? <><span className="num">{o.pct}%</span> {L('خصم', 'off')}</> : <>{L('اشتري', 'Buy')} <span className="num">{o.buy}</span> {L('وخود', 'get')} <span className="num">{o.free}</span> {L('ببلاش', 'free')}</>}</span>
                <b>{o.name}</b><span className="small muted">{o.items.length ? o.items.join('، ') : o.cat ? L('كل ', 'All ') + o.cat : ''}</span>
                {o.to && <span className="small muted">{L('لحد', 'Until')} <span className="num">{o.to}</span></span>}
              </button>))}</div>
          </div>}
          {cats.length > 1 && <div className="chips shop-cats"><button className={'chip' + (!cat ? ' on' : '')} onClick={() => setCat('')}>{L('الكل', 'All')}</button>{cats.map((c) => <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>)}</div>}
          {all.length > 6 && <div className="shop-hint small muted"><span className="num">{all.length}</span> {L('صنف', 'items')}{rest > 0 && <> · {L('ظاهر منهن', 'showing')} <span className="num">{list.length}</span></>} · {L('مرّر جوّا القائمة لتشوف الباقي', 'scroll inside the list to see more')}</div>}
          <div className="shop-grid" ref={(el) => { if (el && el.dataset.k !== view) { el.dataset.k = view; el.scrollTop = 0; } }}>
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
            {rest > 0 && <button className="btn shop-more" data-tour="store-more" onClick={() => setMore({ view, n: list.length + PAGE })}><span>{L('عرض المزيد، باقي', 'Show more,')} <span className="num">{rest}</span>{L('', ' left')}</span></button>}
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
                <div className="col" style={{ gap: 0, flex: 1 }}><b>{fullName(l.p)}</b>{card.showPrices !== false && l.p.price ? <span className="small muted">{money(l.p.price * l.qty)}</span> : null}</div>
                <div className="qty"><button onClick={() => setLines((ls) => ls.flatMap((x) => x.p.id !== l.p.id ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []))}>−</button><span className="num">{l.qty}</span><button onClick={() => setLines((ls) => ls.map((x) => x.p.id === l.p.id ? { ...x, qty: x.qty + 1 } : x))}>+</button></div>
              </div>
            ))}
            {card.showPrices !== false && total > 0 && <div className="spread" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}><span>{L('المجموع التقريبي', 'Approx. total')}</span><b className="tick" key={total}>{money(total)}</b></div>}
            {lines.some((l) => l.p.rx) && <div className="small" style={{ color: 'var(--amber)' }}>{L('بعض الأدوية بدها وصفة. ابعتلنا صورتها.', 'Some items need a prescription. Please send it.')} <button className="linkbtn" onClick={() => { setCartOpen(false); setRxOpen(true); }}>{L('ارفع الوصفة', 'Upload prescription')}</button></div>}
            {card.orderKey && <>
              <ContactFields c={who} set={setWho} L={L} />
              {lines.some((l) => l.p.rx) && <div className="alert a small col" style={{ gap: 6 }} data-tour="store-rx-warn">
                <span>{L('بالسلة أدوية ما بتنصرف إلا بوصفة طبية: ', 'Your basket has prescription-only medicines: ')}<b>{lines.filter((l) => l.p.rx).map((l) => l.p.name).join('، ')}</b>. {L('ابعت صورة الوصفة كمان، وإلا ممكن ما ينقبل الطلب.', 'Please send the prescription photo too, or the order may not be accepted.')}</span>
                <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setCartOpen(false); setRxOpen(true); }}>{L('ارفع الوصفة', 'Upload prescription')}</button>
              </div>}
              {card.delivery && <div className="col store-deliv" data-tour="store-delivery" style={{ gap: 6 }}>
                <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={deliv} onChange={(e) => setDeliv(e.target.checked)} /><b>{L('بدي توصيل للبيت', 'Deliver to my home')}</b><span className="small muted">{card.delivery.fee ? <>{L('أجرة التوصيل', 'Delivery fee')} {money(card.delivery.fee)}</> : L('التوصيل ببلاش', 'Free delivery')}</span></label>
                {deliv && <><input className="in" placeholder={L('العنوان بالتفصيل (الحي، الشارع، البناية، علامة مميزة)', 'Full address (area, street, building, landmark)')} value={addr} onChange={(e) => setAddr(e.target.value)} />
                  <input className="in" placeholder={L('أنسب وقت (اختياري)', 'Best time (optional)')} value={when} onChange={(e) => setWhen(e.target.value)} /></>}
              </div>}
              {fee > 0 && card.showPrices !== false && total > 0 && <div className="spread small"><span>{L('مع التوصيل', 'With delivery')}</span><b>{money(total + fee)}</b></div>}
              <input className="in" placeholder={L('ملاحظة (اختياري): وقت، تحسس، عمر…', 'Note (optional): time, allergies, age…')} value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn pri" style={{ minHeight: 52 }} disabled={state === 'sending'} onClick={sendDirect}>{state === 'sending' ? L('عم نبعت…', 'Sending…') : L('ابعت الطلب للصيدلية', 'Send order to the pharmacy')}</button>
              {state === 'fail' && <div className="small" style={{ color: 'var(--red)' }}>{deliv && !addr.trim() ? L('اكتب عنوانك للتوصيل.', 'Write your address for the delivery.') : !who.name.trim() || !phoneOk(who.phone) ? L('اكتب اسمك ورقم تلفونك لنقدر نتواصل معك.', 'Write your name and phone so we can reach you.') : L('ما قدرنا نبعت هلق. جرّب واتساب.', 'Could not send now. Try WhatsApp.')}</div>}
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


/** Hero: one light scene in the pharmacy's colours. The 3D pharmacy cross floats on the right; on the left the shop front
 *  (sign, two roll-up shutters, window shelves) with the pharmacist standing in the doorway. Tilts with the mouse, eases on scroll. */
// The page's front: a deep panel with the pharmacist standing in front of the pharmacy shelves (Basel: "like the examples":
// MediHeal / AC Pharmacy on Dribbble). Her photo is cut out once (public/owner-cut.webp, made with rembg); a photo set in
// Settings is shown in an arch instead. The shelves behind her are drawn (no photo of the inside yet), or the shop photo, blurred.
const ownerCut = (card: StoreCard) => card.ownerCut || (card.ownerPhoto && card.ownerPhoto !== './owner.jpg' ? '' : './owner-cut.webp');
function HeroPro({ card, open, L, onShop, onRx, closes, duty, inStock, feature }: { card: StoreCard; open: boolean; duty?: string; L: (a: string, e: string) => string; onShop: () => void; onRx: () => void; closes: string; inStock: number; feature?: StoreProduct }) {
  const box = useRef<HTMLElement>(null);
  // her photo without background: made in Settings when she picks a photo (ownerCut), or the default one; '' = could not cut
  const cut = ownerCut(card);
  useEffect(() => {
    if (document.documentElement.dataset.motion !== 'on') return;
    const onMove = (e: PointerEvent) => { const el = box.current; if (!el) return; el.style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3)); el.style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3)); };
    addEventListener('pointermove', onMove, { passive: true });
    return () => removeEventListener('pointermove', onMove);
  }, []);
  return (
    <section className="hp" ref={box}>
      <div className="hp-copy">
        <span className="hp-chip"><span className={'dot' + (open ? '' : ' off')} />{open ? L('مفتوحة هلق', 'Open now') : L('مسكّرة هلق', 'Closed now')}{open && closes ? <> · {L('لحد', 'until')} <span className="num">{closes}</span></> : null}</span>
        {duty && <span className="hp-chip" data-tour="store-duty"><I d={ico.moon} /><b>{L('مناوبين الليلة', 'On duty tonight')}</b> {L('لحد', 'until')} <span className="num">{duty}</span></span>}
        <h1 className="hp-title">{L('صحتك', 'Your health')}<br />{L('بإيدين أمينة', 'in safe hands')}</h1>
        <p className="hp-sub">{L(`${card.name}: اطلب أدويتك، ابعت وصفتك، واسأل الصيدلانية. منجهّزلك كل شي لتستلمو بدون انتظار.`, `${card.name}: order your medicines, send your prescription and ask the pharmacist. We prepare everything so you can pick it up without waiting.`)}</p>
        <div className="hp-cta">
          <button className="hp-btn pri" onClick={onShop}>{L('اطلب دواك', 'Order medicines')}</button>
          <button className="hp-btn" onClick={onRx}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4" /></svg>{L('ارفع وصفة', 'Upload prescription')}</button>
        </div>
        {inStock > 0 && <div className="hp-proof"><b className="num">+{inStock}</b><span>{L('دوا ومنتج متوفّر هلق', 'medicines and products in stock now')}</span></div>}
      </div>
      <div className="hp-visual" role="img" aria-label={(card.ownerName || card.name) + ' · ' + card.name}>
        {/* Basel: the real shop in 3D (from the AutoCAD plan) behind her, bigger, plus the 3D cross */}
        <div className="hp-orb" aria-hidden="true" />
        {card.shopPhoto ? <div className="hp-shopphoto" style={{ backgroundImage: `url("${card.shopPhoto}")` }} /> : <Shop3D L={L} showcase name={card.name} />}
        <div className="hp-scene" aria-hidden="true">
          <div className="cross-spot">
            <div className="cross3d dove3d" data-tour="store-dove">
              {/* Basel (2026-12-19): the pharmacy's dove with its cross, extruded (12 layers of the same shape) instead of the cube cross */}
              {Array.from({ length: 12 }, (_, k) => (
                <svg key={k} viewBox="0 0 100 100" className={'dv' + (k === 11 ? ' front' : k === 0 ? ' back' : '')} style={{ transform: `translateZ(calc(${(k - 5.5) * 0.018} * var(--s) * 3))` }}>
                  <path d={DOVE_PATH} /><path className="dv-x" d="M48.5 56H55.5V62.5H62V69.5H55.5V76H48.5V69.5H42V62.5H48.5Z" /><circle className="dv-x" cx="24" cy="45" r="2.6" />
                </svg>
              ))}
            </div>
          </div>
        </div>
        {cut ? <img className="hp-person" src={cut} alt="" /> : <img className="hp-arch" src={card.ownerPhoto} alt="" />}
        {card.ownerName && <div className="hp-tag"><b>{card.ownerName}</b>{card.ownerTitle && <span>{card.ownerTitle}</span>}</div>}
        {feature && (
          <button className="hp-feature" onClick={onShop}>
            <span className="hp-feature-pic">{feature.pic ? <img src={feature.pic} alt="" /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="8" width="18" height="10" rx="5" /><path d="M12 8v10" /></svg>}</span>
            <span className="col" style={{ gap: 2, minWidth: 0 }}><span className="hp-feature-ok"><i />{L('متوفّر', 'In stock')}</span><b>{feature.name}</b></span>
            <span className="hp-feature-go" aria-hidden="true">↗</span>
          </button>
        )}
      </div>
      <div className="hp-mark" aria-hidden="true">{L('صيدلية', 'PHARMACY')}</div>
    </section>
  );
}

/** Public page for patients: name, open now, call / WhatsApp / directions, hours, services. */
// "lat,lng" out of a full Google Maps link (short links are resolved by the Worker: /api/maplink).
function llOf(u: string): string {
  let s = u; try { s = decodeURIComponent(u); } catch { /* keep raw */ }
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|ll|center|destination)=(?:loc:)?(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/\/(?:place|search)\/(-?\d+\.\d+),\+?(-?\d+\.\d+)/) || s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  return m ? m[1] + ',' + m[2] : '';
}
function cachedLL(u: string): string { try { const c = JSON.parse(localStorage.getItem('mapLL') || 'null'); return c && c.u === u ? String(c.ll) : ''; } catch { return ''; } }

const DELIVERY = /توصيل|deliver/i;
/** The services to list. Home delivery is there only while the pharmacy offers it, whatever the saved text says. */
function servicesOf(text: string, delivery: boolean, label: string): string[] {
  const all = text.split('\n').map((x) => x.trim()).filter(Boolean);
  if (delivery) return all.some((x) => DELIVERY.test(x)) ? all : [...all, label];
  return all.map((x) => (DELIVERY.test(x) ? x.split(/\s*[،,؛;+·]\s*|\s*(?<!\d)\/(?!\d)\s*|\s+و(?=(?:ال)?توصيل)/).filter((p) => /[a-zء-ي]/i.test(p) && !DELIVERY.test(p)).join('، ') : x)).filter(Boolean);
}

export default function Store({ card }: { card: StoreCard }) {
  const ar = card.lang !== 'en';
  const L = (a: string, e: string) => (ar ? sayTo('m', a) : e); // anyone may open this page: the general form
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { document.documentElement.dataset.theme = card.theme || 'green'; }, [card.theme]);
  useEffect(() => { document.documentElement.dir = ar ? 'rtl' : 'ltr'; document.documentElement.lang = ar ? 'ar' : 'en'; document.title = card.name; }, [ar, card.name]);

  const state = useMemo(() => openNow(card, now), [now, card]), nights = useMemo(() => comingNights(card, now).slice(0, 6), [now, card]);
  const night = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(ar ? 'ar-SY' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'numeric' });
  const tel = (card.phone || '').replace(/[^\d+]/g, '');
  const wa = (card.whatsapp || card.phone || '').replace(/[^\d]/g, '');
  const map = card.mapUrl || (card.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(card.name + ' ' + card.address)}` : '');
  // The embedded map must show the point the pharmacy saved. A name search can land on another pharmacy with a similar name.
  const [mapLL, setMapLL] = useState(() => llOf(card.mapUrl || '') || (card.mapUrl ? cachedLL(card.mapUrl) : ''));
  const [mapWait, setMapWait] = useState(() => !!card.mapUrl && !mapLL);
  useEffect(() => {
    const u = card.mapUrl || ''; const now = llOf(u) || (u ? cachedLL(u) : '');
    setMapLL(now); if (!u || now) { setMapWait(false); return; }
    let off = false; setMapWait(true);
    fetch('./api/maplink?u=' + encodeURIComponent(u)).then((r) => r.json()).then((j: { ll?: string }) => {
      if (off) return; if (j.ll) { setMapLL(j.ll); try { localStorage.setItem('mapLL', JSON.stringify({ u, ll: j.ll })); } catch { /* private mode */ } }
    }).catch(() => { /* no Worker (pharmacy server): fall back to the address */ }).finally(() => { if (!off) setMapWait(false); });
    return () => { off = true; };
  }, [card.mapUrl]);
  const mapQ = mapLL || card.address || card.name;
  const services = servicesOf(card.services || '', !!card.delivery, L('توصيل للبيت', 'Home delivery'));
  const is24 = mins(card.opens) === mins(card.closes);
  const [search, setSearch] = useState(''); const [cartOpen, setCartOpen] = useState(false); const [rxOpen, setRxOpen] = useState(false);
  const [lines, setLinesRaw] = useState<Line[]>(() => { try { return JSON.parse(sessionStorage.getItem('storeCart') || '[]'); } catch { return []; } });
  const setLines = (f: (l: Line[]) => Line[]) => setLinesRaw((l) => { const n = f(l); try { sessionStorage.setItem('storeCart', JSON.stringify(n)); } catch { /* private mode */ } return n; });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  // "prepare it for me" (idea 5): the refill reminder links here with #reorder=…; the medicines go into the basket and it opens
  useEffect(() => {
    const m = location.hash.match(/#reorder=([^&]+)/); if (!m || !card.products?.length) return;
    try {
      const want = dec(m[1]) as { i?: string; n?: string; q?: number }[]; const ps = card.products;
      const got = want.map((w) => ({ p: ps.find((p) => p.id === w.i) || ps.find((p) => nrm(p.name) === nrm(w.n || '')), qty: Math.max(1, Math.min(20, Number(w.q) || 1)) })).filter((x): x is Line => !!x.p);
      if (got.length) { setLines((ls) => [...ls.filter((l) => !got.some((g) => g.p.id === l.p.id)), ...got]); setCartOpen(true); }
      history.replaceState(null, '', location.pathname + location.search);
    } catch { /* a broken link: ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.products?.length]);
  const [tour, setTour] = useState(false);
  useEffect(() => { let seen = false; try { seen = !!localStorage.getItem('storeTour'); } catch { /* */ } if (!seen && !location.hash.includes('preview')) { const t = setTimeout(() => setTour(true), 1500); return () => clearTimeout(t); } }, []);
  const endTour = useCallback(() => { setTour(false); try { localStorage.setItem('storeTour', '1'); } catch { /* */ } }, []);
  const hasShop = card.showProducts !== false && (card.products?.length || 0) > 0;
  const inStock = hasShop ? (card.products || []).filter((p) => p.inStock).length : 0;
  const feature = hasShop ? ((card.products || []).find((p) => p.inStock && p.pic && !p.ai) || (card.products || []).find((p) => p.inStock && p.pic) || (card.products || []).find((p) => p.inStock)) : undefined;
  const share = async () => {
    const data = { title: card.name, text: card.name, url: location.href };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(location.href); alert(L('انتسخ الرابط', 'Link copied')); } } catch { /* cancelled */ }
  };

  return (
    <div className="store" data-busy={cartOpen || rxOpen ? 1 : 0}>
      <div className="store-bar">
        <span className="store-bar-logo"><DoveMark size={40} /></span>
        {hasShop ? <input className="store-search" type="search" placeholder={L('دوّر على دوا…', 'Search medicines…')} value={search} onChange={(e) => { setSearch(e.target.value); if (e.target.value) document.querySelector('.shop')?.scrollIntoView({ block: 'start' }); }} aria-label={L('بحث', 'Search')} /> : <b className="store-bar-name">{card.name}</b>}
        <button className="store-bar-btn" onClick={() => setTour(true)} aria-label={L('كيف بستعمل الصفحة', 'How to use this page')} title={L('شرح', 'Help')} data-tour="store-help"><b style={{ fontSize: 18 }}>?</b></button>
        <button className="store-bar-btn" onClick={() => setRxOpen(true)} aria-label={L('ارفع وصفة', 'Upload prescription')} title={L('ارفع وصفة', 'Upload prescription')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4" /></svg></button>
        {hasShop && <button className="store-bar-btn cartbar-store" id="cart" onClick={() => setCartOpen(true)} aria-label={L('السلة', 'Basket')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6" /><circle cx="10" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></svg>{count > 0 && <span className="store-badge num" key={count}>{count}</span>}</button>}
      </div>
      <HeroPro card={card} open={state.open} L={L} closes={state.until} duty={nights.find((n) => n.tonight)?.until} inStock={inStock} feature={feature} onShop={() => { const el = document.querySelector('.shop') || document.querySelector('.store-actions'); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} onRx={() => setRxOpen(true)} />
      <section className="si-strip" aria-label={L('معلومات', 'Info')}>
        {tel && <a className="si-item" href={`tel:${tel}`}><span className="si-ico"><I d={ico.phone} /></span><span className="col" style={{ gap: 0 }}><span className="si-k">{L('اتصل فينا', 'Call us')}</span><b className="num">{card.phone}</b></span></a>}
        <div className="si-item"><span className="si-ico"><I d={ico.clock} /></span><span className="col" style={{ gap: 0 }}><span className="si-k">{is24 ? L('كل يوم', 'Every day') : card.closedDay >= 0 ? L('كل الأيام إلا ' + DAYS_AR[card.closedDay], 'Every day except ' + DAYS_EN[card.closedDay]) : L('كل يوم', 'Every day')}</span><b>{is24 ? L('٢٤ ساعة', '24 hours') : <><span className="num">{card.opens}</span> – <span className="num">{card.closes}</span></>}</b></span></div>
        {card.address && <a className="si-item" href={map || undefined} target="_blank" rel="noreferrer"><span className="si-ico"><I d={ico.pin} /></span><span className="col" style={{ gap: 0 }}><span className="si-k">{L('العنوان', 'Address')}</span><b>{card.address}</b></span></a>}
      </section>
      <InstallStore L={L} name={card.name} />
      <MyOrders L={L} name={card.name} />

      {hasShop && <Shop card={card} L={L} wa={wa} search={search} setSearch={setSearch} cartOpen={cartOpen} setCartOpen={setCartOpen} rxOpen={rxOpen} setRxOpen={setRxOpen} lines={lines} setLines={setLines} />}
      {!hasShop && <><div className={'sheet-bg' + (rxOpen ? ' on' : '')} onClick={() => setRxOpen(false)} /><RxSheet open={rxOpen} onClose={() => setRxOpen(false)} L={L} wa={wa} name={card.name} /></>}
      {tour && <StoreTour L={L} onDone={endTour} />}

      {(card.about || card.ownerNote) && (
        <section className="sa">
          <div className={'sa-pic' + (!card.shopPhoto && ownerCut(card) ? ' cut' : '')}>{card.shopPhoto ? <img src={card.shopPhoto} alt="" /> : ownerCut(card) ? <img src={ownerCut(card)} alt="" /> : <img src={card.ownerPhoto || './owner.jpg'} alt="" />}</div>
          <div className="sa-card">
            <span className="sa-k">{L('عنّا', 'About us')}</span>
            <h2>{card.name}</h2>
            {card.about && <p>{card.about}</p>}
            {card.ownerNote && <p className="sa-note">“{card.ownerNote}”{card.ownerName && <b> · {card.ownerName}</b>}</p>}
          </div>
        </section>
      )}

      {services.length > 0 && (
        <section className="ss">
          <h2>{L('خدماتنا', 'Our services')}</h2>
          <div className="ss-grid">{services.map((x, i) => <div key={x} className="ss-item"><span className="ss-ico"><I d={[ico.heart, ico.chat, ico.clock, ico.pin][i % 4]} /></span>{x}</div>)}</div>
        </section>
      )}

      <section className={'sc' + (card.address || card.mapUrl ? '' : ' one')}>
        <div className="sc-card">
          <span className="sa-k">{L('تواصل معنا', 'Contact us')}</span>
          {tel && <div className="sc-row"><span className="si-ico"><I d={ico.phone} /></span><span className="col" style={{ gap: 0 }}><span className="si-k">{L('رقم الهاتف', 'Phone')}</span><b className="num">{card.phone}</b></span></div>}
          <div className="sc-row"><span className="si-ico"><I d={ico.clock} /></span><span className="col" style={{ gap: 0 }}><span className="si-k">{L('أوقات الدوام', 'Opening hours')}</span><b>{is24 ? L('مفتوحة ٢٤ ساعة', 'Open 24 hours') : <><span className="num">{card.opens}</span> – <span className="num">{card.closes}</span></>}</b>{card.closedDay >= 0 && <span className="small muted">{(ar ? DAYS_AR : DAYS_EN)[card.closedDay]}: {L('عطلة', 'closed')}</span>}{card.hoursNote && <span className="small muted">{card.hoursNote}</span>}{nights.length > 0 && <span className="small" data-tour="store-nights"><b>{L('ليالي المناوبة', 'Duty nights')}:</b> {nights.map((n, i) => <span key={n.d}>{i > 0 && L('، ', ', ')}{n.tonight ? L('الليلة', 'tonight') : night(n.d)} {L('لحد', 'until')} <span className="num">{n.until}</span></span>)}</span>}</span></div>
          {card.address && <div className="sc-row"><span className="si-ico"><I d={ico.pin} /></span><span className="col" style={{ gap: 0 }}><span className="si-k">{L('موقعنا', 'Our location')}</span><b>{card.address}</b></span></div>}
          <nav className="store-actions" aria-label={L('تواصل', 'Contact')}>
            {tel && <a className="store-act" href={`tel:${tel}`}><I d={ico.phone} />{L('اتصل', 'Call')}</a>}
            {wa && <a className="store-act wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(L('مرحبا، عندي سؤال عن دوا', 'Hello, I have a question about a medicine'))}`} target="_blank" rel="noreferrer"><I d={ico.chat} />{L('واتساب', 'WhatsApp')}</a>}
            {map && <a className="store-act" href={map} target="_blank" rel="noreferrer"><I d={ico.pin} />{L('الموقع', 'Directions')}</a>}
            <button className="store-act" onClick={share} style={{ font: 'inherit', cursor: 'pointer' }}><I d={ico.share} />{L('شارك', 'Share')}</button>
          </nav>
        </div>
        {(card.address || card.mapUrl) && !mapWait && <iframe className="sc-map" data-tour="store-map" title={L('الخريطة', 'Map')} loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://maps.google.com/maps?q=${encodeURIComponent(mapQ)}&z=${mapLL ? 16 : 14}&output=embed`} />}
      </section>

      <footer className="sf"><b>{card.name}</b><span>{L('للحالات الطارئة اتصل بالإسعاف أو راجع أقرب مستشفى.', 'In an emergency call an ambulance or go to the nearest hospital.')}</span><span className="num">© {new Date().getFullYear()}</span></footer>
    </div>
  );
}
