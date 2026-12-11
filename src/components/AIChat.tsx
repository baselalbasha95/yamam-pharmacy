import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { db, uid, addShortage, type ChatAction, type ChatMsg } from '../db';
import { queueCart } from '../cartQueue';
import { useNav } from '../App';
import { norm } from '../util';
import { useSettings, type AppSettings as Settings } from '../settings';
import { Icon } from './ui';
import { aiChat, pharmacySnapshot, SAFETY_NOTE_AR, type AIMsg } from '../ai';
import { imageToDataURL } from '../util';
import { useAuth } from '../auth';
import { MicButton } from './Voice';
import { listen, speak, voiceSupported, canSpeak, hasVoiceFor, type Listening } from '../voice';

export type Mode = 'data' | 'clinical';
type LFn = (ar: string, en: string) => string;

function systemFor(mode: Mode, s: Settings) {
  return mode === 'data'
    ? `You are the AI assistant built into the management app of the pharmacy "${s.pharmacyName}". Answer in ${s.lang === 'ar' ? 'Arabic (Syrian-friendly, clear)' : 'the language with code ' + s.lang}. Currency: ${s.currency.code} (${s.currency.symbol}). You receive a JSON snapshot of the pharmacy's live data with each question; answer ONLY from it, do the arithmetic carefully, and say so when the data doesn't contain the answer. The snapshot includes: items (with barcode and addedOn date), itemsAddedLast7Days (barcode "NONE" means it has no barcode), drugReference (uploaded price lists, which are a reference and not stock), and recentActivity (the audit log: imports, price changes, sales actions). When the user says they added medicines from a price list or file, check itemsAddedLast7Days, drugReference.latest and recentActivity. Keep answers short, use bullet lists for lists. The snapshot also has shortagesAndOrders (the open order / shortages list).`
    : `You are a clinical assistant for a licensed pharmacist in Syria. Answer in ${s.lang === 'ar' ? 'Arabic' : 'the language with code ' + s.lang}, using international non-proprietary names next to trade names. Cover: drug interactions, doses by age/weight per the label, contraindications, pregnancy/breastfeeding, alternatives by active ingredient, and counselling points. When unsure, say so. Point out when a case needs a doctor. End clinical answers with: "${SAFETY_NOTE_AR}"`;
}


const ACTIONS_RULE = `
ACTIONS: You cannot change the pharmacy's data yourself, and you must NEVER say you saved, recorded, ordered or changed anything.
The app can do these actions after the user taps a confirm button:
- add_shortage: put an item on the order / shortages list ("دفتر النواقص"), fields: name (as in the data), qty (number), optional customerName, phone.
- add_to_cart: when the user wants to SELL something ("بيع حبتين بنادول", "حطلي علبة أوغمنتين بالفاتورة"), put it on the till's invoice. Fields: name (exactly as in items), qty (packs; "حبة/علبة" = 1 pack, "حبتين" = 2). This one runs straight away (the user still completes the sale on the till), so reply like "حطيت 2 بنادول بالفاتورة" and do not ask for confirmation. If the item is not in items, say so and suggest similar names instead of adding it.
When the user clearly asks for such an action, write your short reply saying it is READY TO CONFIRM (e.g. "جهزتلك الطلب، اكبس تأكيد تحت"), then on the very last line put exactly:
<<ACTIONS [{"type":"add_shortage","name":"...","qty":100}]>>  or  <<ACTIONS [{"type":"add_to_cart","name":"...","qty":2}]>>
Use several objects for several items. If the user asks for something else to be changed (prices, sales, stock), explain which page does it; do not pretend.
The open list is in shortagesAndOrders; use it when asked what was ordered.`;

/** Pull the <<ACTIONS [...]>> line out of a reply. */
export function splitActions(text: string): { text: string; actions?: ChatAction[] } {
  const m = text.match(/<<\s*ACTIONS\s*(\[[\s\S]*?\])\s*>>/);
  if (!m) return { text };
  try {
    const raw = JSON.parse(m[1]) as Partial<ChatAction>[];
    const actions = raw.filter((a) => a && (a.type === 'add_shortage' || a.type === 'add_to_cart') && a.name).map((a) => ({ type: a.type!, name: String(a.name), qty: Math.max(1, Number(a.qty) || 1), customerName: a.customerName, phone: a.phone, status: 'pending' as const }));
    return { text: text.replace(m[0], '').trim(), actions: actions.length ? actions : undefined };
  } catch { return { text: text.replace(m[0], '').trim() }; }
}

/** Run (or cancel) the actions attached to one assistant message. */
export async function resolveActions(msg: ChatMsg, ok: boolean) {
  if (!msg.actions) return;
  const next = [...msg.actions];
  for (let i = 0; i < next.length; i++) {
    if (next[i].status !== 'pending') continue;
    if (ok) await addShortage(next[i]);
    next[i] = { ...next[i], status: ok ? 'done' : 'cancelled' };
  }
  await db.chats.update(msg.id, { actions: next });
}

/** Confirm card under an assistant message. */
export function ActionCard({ msg, onOpen }: { msg: ChatMsg; onOpen?: () => void }) {
  const { L } = useSettings();
  const { go } = useNav();
  if (!msg.actions?.length) return null;
  const cartLines = msg.actions.filter((a) => a.type === 'add_to_cart');
  if (cartLines.length) return (
    <div className="card col action-card" style={{ alignSelf: 'flex-start', maxWidth: '94%', gap: 6, padding: 10 }}>
      <b className="small">{L('الفاتورة', 'Invoice')}</b>
      {cartLines.map((a, i) => <div key={i} className="spread small"><span>{a.name}</span><span>× <span className="num">{a.qty}</span> {a.status === 'done' ? '✓' : L('مش موجود بالأصناف', 'not in your items')}</span></div>)}
      {cartLines.some((a) => a.status === 'done') && <button className="btn sm pri" onClick={() => go('pos')}>{L('روح عالفاتورة', 'Go to the invoice')}</button>}
    </div>
  );
  const pending = msg.actions.some((a) => a.status === 'pending');
  return (
    <div className="card col action-card" style={{ alignSelf: 'flex-start', maxWidth: '94%', gap: 6, padding: 10 }}>
      <b className="small">{L('بدو تأكيد: إضافة لدفتر النواقص', 'Needs confirmation: add to the shortages list')}</b>
      {msg.actions.map((a, i) => <div key={i} className="spread small"><span>{a.name}{a.customerName ? ` · ${a.customerName}` : ''}</span><span>× <span className="num">{a.qty}</span> {a.status === 'done' ? '✓' : a.status === 'cancelled' ? '✗' : ''}</span></div>)}
      {pending ? <div className="row" style={{ gap: 6 }}><button className="btn sm pri" onClick={() => resolveActions(msg, true)}>{L('تأكيد', 'Confirm')}</button><button className="btn sm ghost" onClick={() => resolveActions(msg, false)}>{L('إلغاء', 'Cancel')}</button></div>
        : msg.actions.some((a) => a.status === 'done') ? <div className="row small" style={{ gap: 6 }}><span>{L('انضاف لدفتر النواقص (الزبائن › النواقص).', 'Added to the shortages list (Customers › Shortages).')}</span>{onOpen && <button className="btn sm ghost" onClick={onOpen}>{L('افتحو', 'Open')}</button>}</div>
        : <span className="small muted">{L('انلغى', 'Cancelled')}</span>}
    </div>
  );
}

/** Save the question, ask the AI with recent history (plus live data in data mode), save and return the answer. Shared by the page, the floating chat and the call. */
export async function askAI(mode: Mode, q: string, s: Settings, L: LFn, opts: { image?: string; voice?: boolean } = {}) {
  await db.chats.add({ id: uid(), at: Date.now(), thread: mode, role: 'user', text: q || L('(صورة)', '(image)') });
  const prev = await db.chats.where('thread').equals(mode).sortBy('at');
  const history: AIMsg[] = prev.slice(-12).map((m) => ({ role: m.role, text: m.text }));
  const last = history[history.length - 1];
  if (mode === 'data') last.text = `${last.text}\n\n[PHARMACY DATA ${new Date().toISOString()}]\n${JSON.stringify(await pharmacySnapshot())}`;
  if (opts.image) last.image = opts.image;
  const sys = systemFor(mode, s) + (mode === 'data' ? ACTIONS_RULE : '') + (opts.voice ? `\nThis is a live VOICE CALL: reply in 1 to 3 short spoken sentences, like a colleague talking, ${s.lang === 'ar' ? 'in Syrian Arabic dialect' : ''}. No lists, no markdown, no symbols. Say numbers plainly. Ask a short question if you need more details.` : '');
  const raw = await aiChat(s.ai, sys, history);
  const { text: out, actions } = splitActions(raw);
  if (actions?.some((a) => a.type === 'add_to_cart')) {
    const items = await db.items.toArray();
    const find = (n: string) => { const k = norm(n); return items.find((i) => norm(i.name) === k || i.barcode === n.trim()) || items.find((i) => norm(i.name + ' ' + (i.strength || '')) === k) || items.find((i) => norm(i.name).includes(k) || k.includes(norm(i.name))); };
    const add: { itemId: string; qty: number }[] = [];
    for (const a of actions) if (a.type === 'add_to_cart') { const it = find(a.name); if (it) { a.itemId = it.id; a.name = it.name; a.status = 'done'; add.push({ itemId: it.id, qty: a.qty || 1 }); } else a.status = 'notfound'; }
    if (add.length) queueCart(add);
  }
  const msg: ChatMsg = { id: uid(), at: Date.now(), thread: mode, role: 'assistant', text: out, actions };
  await db.chats.add(msg);
  return msg;
}

export const noAIKey = (s: Settings) => s.ai.provider === 'none' || (s.ai.provider !== 'ollama' && !s.ai.apiKey);

const PhoneIcon = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>;

/** The chat itself: mode tabs, messages, input. Used full size on the AI page and compact in the floating panel. */
export function ChatPanel({ compact, onSettings, onShortages, onSell, onCallStart }: { compact?: boolean; onSettings: () => void; onShortages?: () => void; onSell?: () => void; onCallStart?: () => void }) {
  const { L, s } = useSettings();
  const { go } = useNav();
  const { can } = useAuth();
  const call = useCall();
  const [mode, setMode] = useState<Mode>(() => (can('ai.data') ? 'data' : 'clinical'));
  const [text, setText] = useState(''); const [img, setImg] = useState<string>();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const msgs = useLiveQuery(() => db.chats.where('thread').equals(mode).sortBy('at'), [mode]) || [];
  useEffect(() => { if (compact) setTimeout(() => end.current?.scrollIntoView(), 30); }, [compact, msgs.length]);

  const starters = mode === 'data'
    ? [L('شو أكتر 5 أصناف ربحاً هالشهر؟', 'Top 5 most profitable items this month?'), L('مين الزبائن اللي عليهم أكبر ديون؟', 'Which customers owe the most?'), L('شو الأدوية اللي لازم بيعها قبل ما تنتهي؟', 'What should I sell before it expires?'), L('قارن مبيعات هالأسبوع بالأسبوع الماضي', 'Compare this week with last week')]
    : [L('هل في تداخل بين الوارفارين والأسبرين؟', 'Is there an interaction between warfarin and aspirin?'), L('جرعة الباراسيتامول لطفل وزنه 15 كغ', 'Paracetamol dose for a 15 kg child'), L('بديل للأوغمنتين لمريض عنده تحسس بنسلين', 'Alternative to Augmentin for a penicillin-allergic patient'), L('شو الأدوية الآمنة للحامل للزكام؟', 'Which cold remedies are safe in pregnancy?')];

  async function send(q = text) {
    if (!q.trim() && !img) return;
    setErr(''); setText(''); setBusy(true); setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    try { const m = await askAI(mode, q, s, L, { image: img }); setImg(undefined); if (m.actions?.some((a) => a.type === 'add_to_cart' && a.status === 'done')) { onSell?.(); if (location.hash !== '#pos') go('pos'); } } catch (e) { setErr((e as Error).message); }
    setBusy(false); setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }
  const noKey = noAIKey(s);
  const title = mode === 'data' ? L('اسأل عن الصيدلية', 'Ask about my pharmacy') : L('مساعد الصيدلي', 'Pharmacist helper');

  return (
    <div className={'col' + (compact ? ' aipanel-body' : '')} style={{ gap: 10 }}>
      <div className="row" style={{ gap: 6 }}>
        <div className="tabs">{can('ai.data') && <button className={'tab' + (mode === 'data' ? ' on' : '')} onClick={() => setMode('data')}>{L('اسأل عن الصيدلية', 'Ask about my pharmacy')}</button>}<button className={'tab' + (mode === 'clinical' ? ' on' : '')} onClick={() => setMode('clinical')}>{L('مساعد الصيدلي', 'Pharmacist helper')}</button></div>
        {msgs.length > 0 && <button className="btn sm ghost" onClick={() => db.chats.where('thread').equals(mode).delete()}>{L('محادثة جديدة', 'New chat')}</button>}
        {voiceSupported(s.ai) && !noKey && <button className={'btn pri' + (compact ? ' sm' : '')} data-tour={compact ? undefined : 'ai-call'} disabled={!!call.active} onClick={() => { call.start(mode, title); onCallStart?.(); }}><PhoneIcon />{L('مكالمة صوتية', 'Voice call')}</button>}
      </div>
      {noKey && <div className="alert">{L('لازم تحط مفتاح الذكاء الاصطناعي بالإعدادات أول مرة.', 'Add your AI key in Settings first.')} <button className="btn sm" onClick={onSettings}>{L('الإعدادات', 'Settings')}</button></div>}
      <div className={'chat' + (compact ? ' aipanel-msgs' : '')}>
        {!msgs.length && <div className="card col"><b>{mode === 'data' ? L('اسألني أي شي عن مبيعاتك ومخزونك وديونك', 'Ask me anything about your sales, stock and debts') : L('اسألني عن التداخلات والجرعات والبدائل', 'Ask about interactions, doses and alternatives')}</b><div className="chips">{starters.map((q) => <button key={q} className="chip" onClick={() => send(q)}>{q}</button>)}</div></div>}
        {msgs.map((m) => <Fragment key={m.id}><div className={'bubble ' + (m.role === 'user' ? 'u' : 'a')}>{m.text}</div><ActionCard msg={m} onOpen={onShortages} /></Fragment>)}
        {busy && <div className="bubble a"><span className="spin" /></div>}
        {err && <div className="alert r">{err}</div>}
        <div ref={end} />
      </div>
      <div className={compact ? 'col' : 'card col'} style={compact ? { gap: 6 } : { position: 'sticky', bottom: 0 }}>
        {img && <div className="row"><img src={img} alt="" style={{ height: 60, borderRadius: 8 }} /><button className="btn sm ghost" onClick={() => setImg(undefined)}>{L('شيل الصورة', 'Remove image')}</button></div>}
        <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
          <label className="btn" aria-label={L('أرفق صورة', 'Attach image')}><Icon n="camera" /><input type="file" accept="image/*" hidden onChange={async (e) => e.target.files?.[0] && setImg(await imageToDataURL(e.target.files[0]))} /></label>
          <MicButton current={text} onText={setText} />
          <textarea className="in" rows={1} style={{ minHeight: 44 }} placeholder={L('اكتب سؤالك…', 'Type your question…')} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label={L('السؤال', 'Question')} />
          <button className="btn pri" onClick={() => send()} disabled={busy} aria-label={L('إرسال', 'Send')}><Icon n="send" /></button>
        </div>
      </div>
    </div>
  );
}

/** Small round button on every page that opens the chat in a side panel / bottom sheet. */
export function AIFab({ route, onSettings, onShortages }: { route: string; onSettings: () => void; onShortages: () => void }) {
  const { L } = useSettings();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (route !== 'pos') setOpen(false); }, [route]);
  if (route === 'ai') return null;
  return (
    <>
      <button className={'fab ai-fab' + (route === 'pos' ? ' low' : '')} onClick={() => setOpen((o) => !o)} aria-label={L('المساعد الذكي', 'AI assistant')} aria-expanded={open}><Icon n="spark" /></button>
      {open && (
        <div className="aipanel" role="dialog" aria-label={L('المساعد الذكي', 'AI assistant')}>
          <div className="spread"><b>{L('المساعد الذكي', 'AI assistant')}</b><button className="btn sm ghost" onClick={() => setOpen(false)} aria-label={L('سكّر', 'Close')}><Icon n="x" /></button></div>
          <ChatPanel compact onSettings={() => { setOpen(false); onSettings(); }} onShortages={() => { setOpen(false); onShortages(); }} onSell={() => setOpen(false)} onCallStart={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}

/* ---------- Voice call: runs app-wide, shown as a small bar at the top ---------- */

type CallInfo = { mode: Mode; title: string };
const CallCtx = createContext<{ active: CallInfo | null; start: (mode: Mode, title: string) => void }>({ active: null, start: () => {} });
export const useCall = () => useContext(CallCtx);

export function CallProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<CallInfo | null>(null);
  return (
    <CallCtx.Provider value={{ active, start: (mode, title) => setActive({ mode, title }) }}>
      {children}
      {active && <CallBar info={active} onClose={() => setActive(null)} />}
    </CallCtx.Provider>
  );
}

type CallState = 'listening' | 'thinking' | 'speaking' | 'paused' | 'error';

/** Hands-free call (listen → ask → speak → listen) as a floating bar at the top; tap it to see what was said. */
function CallBar({ info, onClose }: { info: CallInfo; onClose: () => void }) {
  const { L, s } = useSettings();
  const { go } = useNav();
  const [st, setSt] = useState<CallState>('listening');
  const [heard, setHeard] = useState(''); const [reply, setReply] = useState(''); const [err, setErr] = useState('');
  const [open, setOpen] = useState(false); const [lastId, setLastId] = useState(''); const [textH, setTextH] = useState(Math.round(innerHeight * 0.3));
  const lastMsg = useLiveQuery(() => (lastId ? db.chats.get(lastId) : undefined), [lastId]);
  const alive = useRef(true); const paused = useRef(false);
  const lis = useRef<Listening | null>(null); const talk = useRef<{ cancel: () => void } | null>(null);
  const voiceOk = canSpeak() && hasVoiceFor(s.lang);

  async function loop() {
    let quiet = 0;
    while (alive.current) {
      if (paused.current) { setSt('paused'); return; }
      setSt('listening'); setHeard('');
      const l = listen({ lang: s.lang, ai: s.ai, onInterim: setHeard });
      lis.current = l;
      let q = '';
      try { q = await l.done; } catch (e) { setErr((e as Error).message); setSt('error'); return; }
      if (!alive.current || paused.current) { if (paused.current) setSt('paused'); return; }
      if (!q) { if (++quiet >= 3) { paused.current = true; setSt('paused'); return; } continue; }
      quiet = 0; setHeard(q); setSt('thinking'); setReply('');
      let a = '';
      try { const m = await askAI(info.mode, q, s, L, { voice: true }); a = m.text; setLastId(m.id); if (m.actions?.some((x) => x.type === 'add_to_cart' && x.status === 'done')) { if (location.hash !== '#pos') go('pos'); } else if (m.actions) setOpen(true); } catch (e) { setErr((e as Error).message); setSt('error'); return; }
      if (!alive.current) return;
      setReply(a); setSt('speaking');
      if (!voiceOk) setOpen(true);
      const t = speak(a, s.lang); talk.current = t;
      await t.done; talk.current = null;
    }
  }
  useEffect(() => { alive.current = true; loop(); return () => { alive.current = false; lis.current?.stop(); talk.current?.cancel(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hangUp = () => { alive.current = false; lis.current?.stop(); talk.current?.cancel(); onClose(); };
  const togglePause = () => { paused.current = !paused.current; if (paused.current) { lis.current?.stop(); talk.current?.cancel(); setSt('paused'); } else { setErr(''); loop(); } };
  const tapOrb = () => {
    if (st === 'speaking') { talk.current?.cancel(); return; }   // interrupt the answer
    if (st === 'listening') { lis.current?.stop(); return; }     // done talking
    if (st === 'paused' || st === 'error') { paused.current = false; setErr(''); loop(); }
  };
  // drag the little handle down to open the text (and make it taller), up to fold it back into a small bar
  const drag = (e: { clientY: number }) => {
    const y0 = e.clientY; const h0 = open ? textH : 0; let moved = false;
    const mv = (ev: PointerEvent) => { const dy = ev.clientY - y0; if (Math.abs(dy) > 6) moved = true; if (!moved) return; const h = Math.max(0, Math.min(innerHeight * 0.75, h0 + dy)); setOpen(h > 40); if (h > 40) setTextH(h); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved) setOpen((o) => !o); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const label = { listening: L('عم يسمعك… احكي', 'Listening… speak'), thinking: L('عم يفكّر…', 'Thinking…'), speaking: L('عم يحكي', 'Speaking'), paused: L('موقّفة', 'Paused'), error: L('صار خطأ', 'Error') }[st];
  return (
    <div className="callbar" role="region" aria-label={L('مكالمة صوتية', 'Voice call')}>
      <div className="callbar-row">
        <button className={'call-dot ' + st} onClick={tapOrb} aria-label={st === 'speaking' ? L('قاطعه', 'Interrupt') : label}><span /></button>
        <button className="callbar-info" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <b>{label}</b><span className="small">{info.title}</span>
        </button>
        <button className="callbar-btn" onClick={togglePause} aria-label={st === 'paused' ? L('كمّل', 'Resume') : L('إيقاف مؤقت', 'Pause')} title={st === 'paused' ? L('كمّل', 'Resume') : L('إيقاف مؤقت', 'Pause')}>
          {st === 'paused'
            ? <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
            : <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1" /><rect x="14" y="4.5" width="4" height="15" rx="1" /></svg>}
        </button>
        <button className="callbar-btn end" onClick={hangUp} aria-label={L('إنهاء المكالمة', 'Hang up')} title={L('إنهاء المكالمة', 'Hang up')}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 9c-3.3 0-6.3.9-8.7 2.6-.6.4-.8 1.2-.5 1.9l1 2c.3.6 1 .9 1.7.7l2.6-.8c.6-.2 1-.8 1-1.4v-1.6c1-.3 1.9-.4 2.9-.4s2 .1 2.9.4V14c0 .6.4 1.2 1 1.4l2.6.8c.7.2 1.4-.1 1.7-.7l1-2c.3-.7.1-1.5-.5-1.9C18.3 9.9 15.3 9 12 9z" /></svg>
        </button>
      </div>
      {open && (
        <div className="callbar-text" style={{ height: textH }}>
          {heard && <div className="call-you">{heard}</div>}
          {reply && <div className="call-ai">{reply}</div>}
          {lastMsg?.actions && <div style={{ color: 'var(--ink)' }}><ActionCard msg={lastMsg} /></div>}
          {!heard && !reply && <div className="small" style={{ opacity: 0.8 }}>{L('احكي سؤالك، وبس تخلص بيجاوبك بالصوت. فيك تتنقل بين الصفحات والمكالمة شغالة.', 'Say your question; it answers aloud. You can move between pages during the call.')}</div>}
          {err && <div className="alert r small">{err}</div>}
          {!voiceOk && <div className="small" style={{ opacity: 0.8 }}>{L('ما في صوت عربي على هالجهاز، فالرد بيطلع مكتوب هون. فيك تنزّل صوت عربي من إعدادات التلفون (تحويل النص إلى كلام).', 'No voice for this language on this device, so replies show here as text.')}</div>}
        </div>
      )}
      <button className="callbar-grip" onPointerDown={drag} aria-expanded={open} aria-label={open ? L('صغّر', 'Fold up') : L('اسحب لتحت لتشوف الحكي', 'Pull down to see the text')} title={open ? L('اسحب لفوق لتصغّر', 'Drag up to fold') : L('اسحب لتحت لتشوف الحكي', 'Drag down to see the text')}><i /></button>
    </div>
  );
}
