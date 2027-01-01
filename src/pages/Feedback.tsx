// In-app feedback: anyone testing the app writes (or speaks) problems and ideas from any page;
// they are collected here and sent to the developer on WhatsApp (with screenshots where the phone can share files).
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type CSSProperties } from 'react';
import { db, uid, deviceId, getCurrentUser, type Feedback } from '../db';
import { useSettings } from '../settings';
import { useAuth } from '../auth';
import { Empty, Field, Icon, Modal } from '../components/ui';
import { MicButton } from '../components/Voice';
import { Help } from '../components/Help';
import { fmtDate, fmtTime, imageToDataURL } from '../util';
import { aiChat } from '../ai';
import { waNumber } from './Customers';
import { sendNote, lastSendError, deleteNote, replyNote } from '../feedbackRemote';
import { captureView } from '../screenshot';
import { createPortal } from 'react-dom';

/** Small picture that opens full screen when tapped (tap again or ✕ to close). */
function ZoomImg({ src, style }: { src: string; style: CSSProperties }) {
  const { L } = useSettings();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open]);
  return <>
    <img src={src} alt={L('صورة الملاحظة', 'Note picture')} title={L('اكبسي لتكبير الصورة', 'Tap to enlarge')} style={{ ...style, cursor: 'zoom-in' }} onClick={() => setOpen(true)} />
    {/* portal: the note window is a transformed bottom sheet, which would trap position:fixed inside it */}
    {open && createPortal(<div className="img-zoom" role="dialog" onClick={() => setOpen(false)}>
      <img src={src} alt="" />
      <button className="img-zoom-x" aria-label={L('سكّر', 'Close')}>✕</button>
    </div>, document.body)}
  </>;
}

export const kindLabel = (k: Feedback['kind'], L: (a: string, e: string) => string) => ({ problem: L('مشكلة', 'Problem'), idea: L('اقتراح', 'Idea'), question: L('مش واضح', 'Unclear'), note: L('ملاحظة', 'Note') })[k];
const pageName = (r: string, L: (a: string, e: string) => string) => ({ home: L('الرئيسية', 'Home'), pos: L('البيع', 'Sell'), cash: L('الصندوق', 'Cash'), items: L('الأدوية', 'Medicines'), customers: L('الزبائن', 'Customers'), rx: L('الوصفات', 'Prescriptions'), suppliers: L('الموردين', 'Suppliers'), reports: L('التقارير', 'Reports'), ai: L('المساعد', 'Assistant'), settings: L('الإعدادات', 'Settings'), feedback: L('الملاحظات', 'Feedback') } as Record<string, string>)[r] || r;

/** Floating button + note form, shown on every page. */
export function FeedbackFab({ route, onList }: { route: string; onList: () => void }) {
  const { L, s } = useSettings();
  const [open, setOpen] = useState(false);
  const newCount = useLiveQuery(() => db.feedback.where('status').equals('new').count(), []) || 0;
  if (!s.feedbackButton || route === 'feedback' || route === 'pos' || route === 'ai') return null; // there it covered buttons: it is in the menu of the name circle
  return (
    <>
      <button className={'fab' + (route === 'ai' ? ' lift' : '')} onClick={() => setOpen(true)} aria-label={L('اكتب ملاحظة عن هالصفحة', 'Write a note about this page')}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><path d="M12 7v4M12 14h.01" /></svg>
        {newCount > 0 && <span className="fab-badge num">{newCount}</span>}
      </button>
      {open && <NoteModal route={route} onClose={() => setOpen(false)} onList={() => { setOpen(false); onList(); }} />}
    </>
  );
}

export function NoteModal({ route, onClose, onList }: { route: string; onClose: () => void; onList: () => void }) {
  const { L } = useSettings();
  const [text, setText] = useState(''); const [image, setImage] = useState<string>(); const [saved, setSaved] = useState(false);
  const [sent, setSent] = useState<'' | 'sending' | 'ok' | 'later'>('');
  const [micReset, setMicReset] = useState(0);
  const [shooting, setShooting] = useState(route !== 'feedback');
  // take a picture of the page she is on, exactly where she scrolled, as soon as the window opens
  useEffect(() => { if (route === 'feedback') return; let on = true; captureView().then((img) => { if (on && img) setImage((cur) => cur ?? img); }).finally(() => on && setShooting(false)); return () => { on = false; }; }, [route]);
  async function save() {
    if (!text.trim() && !image) return;
    try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission(); } catch { /* not supported */ }
    const f: Feedback = { id: uid(), at: Date.now(), userId: getCurrentUser(), device: deviceId(), route, kind: 'note', text: text.trim(), image, status: 'new' };
    setMicReset((n) => n + 1); // stop the microphone so it does not write the sent text back
    await db.feedback.add(f);
    setSaved(true); setText(''); setImage(undefined); setSent('sending');
    const u = await db.users.get(f.userId || '');
    setSent((await sendNote(f, { name: u?.name, role: u?.role })) ? 'ok' : 'later');
  }
  return (
    <Modal title={L('ملاحظة عن صفحة', 'Note about page') + ': ' + pageName(route, L)} onClose={onClose} footer={<><button className="btn ghost" onClick={onList}>{L('كل الملاحظات', 'All notes')}</button><button className="btn pri" onClick={save} disabled={!text.trim() && !image}>{L('احفظ الملاحظة', 'Save note')}</button></>}>
      {saved && <div className="alert g">{sent === 'sending' ? L('عم تنبعت للمطوّر…', 'Sending to the developer…') : sent === 'ok' ? L('وصلت للمطوّر ✓. إذا كانت تعديل صغير بينعمل لحالو، وبيطلعلك "انعمل" بصفحة الملاحظات. فيك تكتبي وحدة تانية.', 'Delivered ✓. Small fixes are applied automatically and you will see "done" on the notes page. Write another one if you like.') : (navigator.onLine ? L('انحفظت عندك، بس ما قدرنا نوصلها للمطوّر هلق. رح نرجع نجرّب لحالنا كل شوي، وما رح تضيع. فيك تكتبي وحدة تانية.', 'Saved here, but it could not reach the developer right now. It will retry by itself and will not be lost.') : L('انحفظت، ورح تنبعت لحالها أول ما يرجع النت. فيك تكتبي وحدة تانية.', 'Saved; it will be sent when you are back online.'))}{sent === 'later' && lastSendError && <div className="small muted" dir="ltr" style={{ marginTop: 4, wordBreak: 'break-all' }}>{lastSendError}</div>}</div>}
      <Field label={L('شو صار، أو شو بدك نغيّر أو نضيف؟ احكي متل ما بدك، والذكاء الاصطناعي بيفهم إذا مشكلة أو اقتراح.', 'What happened, or what should we change or add? Write it any way; the AI works out if it is a problem or an idea.')}>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <textarea className="in" rows={4} value={text} onChange={(e) => { setText(e.target.value); setSaved(false); }} />
          <MicButton current={text} reset={micReset} onText={(t) => { setText(t); setSaved(false); }} />
        </div>
      </Field>
      <div className="row">
        <label className="btn sm"><Icon n="camera" />{image ? L('غيّر الصورة', 'Change picture') : L('أرفق صورة شاشة', 'Attach a screenshot')}<input type="file" accept="image/*" hidden onChange={async (e) => e.target.files?.[0] && setImage(await imageToDataURL(e.target.files[0], 1200, 0.8))} /></label>
        {shooting && !image && <span className="small muted"><span className="spin" /> {L('عم ناخد صورة للشاشة…', 'Taking a screenshot…')}</span>}
        {image && <><ZoomImg src={image} style={{ height: 96, borderRadius: 8, border: '1px solid var(--line)' }} /><button className="btn sm ghost" onClick={() => setImage(undefined)}>{L('شيل الصورة', 'Remove')}</button></>}
      </div>
      <div className="small muted">{L('التطبيق بياخد صورة للصفحة اللي كنتي فيها لحالو. إذا بدك صورة غيرها، غيّريها من هون.', 'To take a phone screenshot press power and volume-down together, then attach it here.')}</div>
    </Modal>
  );
}

/** List page: review notes, have the AI tidy them, send them on WhatsApp. */
export default function FeedbackPage() {
  const { L, s } = useSettings();
  const all = useLiveQuery(() => db.feedback.orderBy('at').reverse().toArray(), []) || [];
  const users = useLiveQuery(() => db.users.toArray(), []) || [];
  const [pick, setShow] = useState<'new' | 'sent'>('new');
  const [st, setSt] = useState<'' | 'open' | 'working' | 'review' | 'done'>('');
  const [phone, setPhone] = useState(s.feedbackPhone);
  const [summary, setSummary] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const [add, setAdd] = useState(false); const [report, setReport] = useState(false);
  const stateOf = (f: Feedback) => (f.remoteState === 'done' || f.remoteState === 'review' || f.remoteState === 'working' ? f.remoteState : 'open');
  const sentAll = all.filter((f) => f.status === 'sent');
  const newCount = all.filter((f) => f.status === 'new').length;
  // notes send themselves, so "new" is almost always empty: show the tabs only when something is waiting
  const show = newCount ? pick : 'sent';
  const list = all.filter((f) => f.status === show && (show !== 'sent' || !st || stateOf(f) === st));
  const who = (id?: string) => users.find((u) => u.id === id)?.name || '';

  const asText = (fs: Feedback[]) => `${L('ملاحظات على تطبيق', 'Notes on the app of')} ${s.pharmacyName}\n\n` + fs.map((f, i) => `${i + 1}. [${kindLabel(f.kind, L)} · ${pageName(f.route, L)}] ${f.text || L('(صورة)', '(picture)')}${f.image ? ` ${L('📷 صورة', '📷 picture')}` : ''}\n   ${who(f.userId)} ${fmtDate(f.at)} ${fmtTime(f.at)}`).join('\n\n');

  async function tidy() {
    setBusy(true); setSummary('');
    try {
      setSummary(await aiChat(s.ai, `You help a pharmacist send feedback about a pharmacy management app to its developer. Rewrite the notes as a clear, numbered list grouped by page. For each: what is wrong or wanted, in one or two plain sentences. Keep every point; merge duplicates; do not invent anything. Language: ${s.lang === 'ar' ? 'Arabic (Syrian dialect is fine)' : s.lang}. Plain text for WhatsApp.`, [{ role: 'user', text: asText(list) }]));
    } catch (e) { setMsg('⚠ ' + (e as Error).message); }
    setBusy(false);
  }

  async function send() {
    const text = summary || asText(list);
    const imgs = list.filter((f) => f.image);
    // Android Chrome can share text + pictures straight into WhatsApp
    if (imgs.length && navigator.canShare) {
      const files = await Promise.all(imgs.map(async (f, i) => new File([await (await fetch(f.image!)).blob()], `note-${i + 1}.jpg`, { type: 'image/jpeg' })));
      if (navigator.canShare({ files, text })) {
        try { await navigator.share({ files, text, title: L('ملاحظات التطبيق', 'App notes') }); await markSent(); return; } catch { /* cancelled: fall back to the link */ }
      }
    }
    if (!phone) { setMsg(L('اكتب رقم الواتساب اللي بدك تبعتلو.', 'Enter the WhatsApp number to send to.')); return; }
    window.open(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`, '_blank');
    if (imgs.length) setMsg(L('الصور ما بتنبعت بالرابط. ابعتيهن بإيدك من المعرض بعد الرسالة.', 'Pictures cannot go through the link; send them from the gallery after the message.'));
    await markSent();
  }
  async function markSent() { await db.transaction('rw', db.feedback, async () => { for (const f of list) await db.feedback.update(f.id, { status: 'sent' }); }); setSummary(''); }

  return (
    <>
      <div className="head"><h1>{L('ملاحظات التجربة', 'Test notes')}<Help id="feedback" /></h1><button className="btn pri" onClick={() => setAdd(true)}><Icon n="plus" />{L('ملاحظة', 'Note')}</button></div>
      {newCount > 0 && <div className="tabs"><button className={'tab' + (show === 'new' ? ' on' : '')} onClick={() => setShow('new')}>{L('ما انبعتت لسا', 'Not sent yet')} (<span className="num">{newCount}</span>)</button><button className={'tab' + (show === 'sent' ? ' on' : '')} onClick={() => setShow('sent')}>{L('انبعتت', 'Sent')} (<span className="num">{sentAll.length}</span>)</button></div>}
      {show === 'sent' && sentAll.length > 0 && <div className="row"><button className="btn sm" data-tour="fb-report" onClick={() => setReport(true)}><Icon n="file" />{L('تقرير الملاحظات', 'Notes report')}</button></div>}
      {show === 'sent' && sentAll.length > 0 && <div className="chips" data-tour="fb-states">{([['', L('الكل', 'All')], ['open', L('وصلت', 'Delivered')], ['working', L('عم ينشغل عليها', 'In progress')], ['review', L('عند باسل', 'With Basel')], ['done', L('انعملت ✓', 'Done ✓')]] as const).map(([k, t]) => <button key={k} className={'chip' + (st === k ? ' on' : '')} onClick={() => setSt(k)}>{t} <span className="num">{k ? sentAll.filter((f) => stateOf(f) === k).length : sentAll.length}</span></button>)}</div>}
      <div className="card col">
        {list.map((f) => (
          <div key={f.id} className="cart-line">
            <div className="col" style={{ gap: 4 }}>
              <div className="row" style={{ gap: 6 }}>{f.kind !== 'note' && <span className={'pill ' + (f.kind === 'problem' ? 'r' : f.kind === 'idea' ? 'g' : 'a')}>{kindLabel(f.kind, L)}</span>}<span className="pill">{pageName(f.route, L)}</span><span className="small muted">{who(f.userId)} · <span className="num">{fmtDate(f.at)} {fmtTime(f.at)}</span></span></div>
              {f.issue && <div className="row" style={{ gap: 6 }}><span className={'pill ' + (f.remoteState === 'done' ? 'g' : f.remoteState === 'review' || f.remoteState === 'ask' ? 'a' : '')}>{f.remoteState === 'ask' ? L('بدنا توضيح منك ↓', 'We need a clarification ↓') : f.remoteState === 'done' ? L('انعمل ✓ حدّثي الصفحة', 'Done ✓ refresh the page') : f.remoteState === 'review' ? L('عند باسل للمراجعة', 'With Basel for review') : f.remoteState === 'working' ? L('عم ينشغل عليها', 'Being worked on') : L('وصلت للمطوّر', 'Delivered')}</span></div>}
              {f.text && <div style={{ whiteSpace: 'pre-wrap' }}>{f.text}</div>}
              {f.image && <ZoomImg src={f.image} style={{ maxHeight: 160, maxWidth: '100%', borderRadius: 8, alignSelf: 'flex-start' }} />}
              <NoteThread f={f} />
            </div>
            <button className="btn sm ghost danger" onClick={() => { if (!f.issue || confirm(L('حذف الملاحظة؟ إذا كانت وصلت للمطوّر، بتتسكّر عندو كمان.', 'Delete the note? If it reached the developer, it is closed there too.'))) void deleteNote(f); }}>{L('حذف', 'Delete')}</button>
          </div>))}
        {!list.length && <Empty>{show === 'new' ? L('ما في ملاحظات جديدة. اكبسي الزر الأخضر الصغير بأي صفحة لتكتبي ملاحظة.', 'No new notes. Tap the small green button on any page to write one.') : L('ما انبعت شي لسا', 'Nothing sent yet')}</Empty>}
      </div>
      {show === 'new' && list.length > 0 && <div className="card col">
        <h2>{L('ابعتي الملاحظات', 'Send the notes')}</h2>
        <div className="row"><button className="btn" onClick={tidy} disabled={busy}>{busy ? <span className="spin" /> : <Icon n="spark" />}{L('رتّبهن بالذكاء الاصطناعي', 'Tidy with AI')}</button></div>
        {summary && <textarea className="in" rows={8} value={summary} onChange={(e) => setSummary(e.target.value)} aria-label={L('الملخص', 'Summary')} />}
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label={L('رقم واتساب المطوّر', "Developer's WhatsApp")}><input className="in" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+49…" style={{ width: 200 }} /></Field>
          <button className="btn pri" onClick={send}><Icon n="whatsapp" />{L('ابعت على واتساب', 'Send on WhatsApp')}</button>
        </div>
        {msg && <div className="small">{msg}</div>}
      </div>}
      {add && <NoteModal route="feedback" onClose={() => setAdd(false)} onList={() => setAdd(false)} />}
      {report && <NotesReport notes={sentAll} who={who} stateOf={stateOf} onClose={() => setReport(false)} />}
    </>
  );
}

/** The thread under a sent note, like comments under a post: the developer's replies, my answers, and a box to answer. */
function NoteThread({ f }: { f: Feedback }) {
  const { L } = useSettings(); const { user } = useAuth();
  const [t, setT] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const msgs = [...(f.replies || (f.reply ? [{ at: 0, text: f.reply }] : [])).map((x) => ({ ...x, dev: true })), ...(f.myReplies || []).map((x) => ({ ...x, dev: false }))].sort((a, b) => a.at - b.at);
  if (!f.issue) return null;
  async function send() {
    if (!t.trim() || busy) return; setBusy(true); setErr('');
    if (await replyNote(f, t, { name: user?.name })) setT(''); else setErr(L('ما انبعت الرد. جرّبي مرة تانية.', 'The reply was not sent. Try again.') + (lastSendError ? ` (${lastSendError.slice(0, 60)})` : ''));
    setBusy(false);
  }
  return <div className="col" style={{ gap: 6 }} data-tour="fb-thread">
    {msgs.map((x, i) => <div key={i} className={'sn-msg' + (x.dev ? ' dev' : '')}><b>{x.dev ? L('الرد', 'Reply') : L('إنتي', 'You')}</b>{x.at > 0 && <span className="num small muted"> {fmtDate(x.at)} {fmtTime(x.at)}</span>}<div style={{ whiteSpace: 'pre-wrap' }}>{x.text}</div></div>)}
    <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
      <textarea className="in" rows={1} value={t} maxLength={4000} placeholder={f.remoteState === 'ask' ? L('اكتبي التوضيح هون…', 'Write the clarification here…') : L('ردّي أو زيدي شي عالملاحظة…', 'Reply or add something to this note…')} onChange={(e) => setT(e.target.value)} />
      <button className="btn sm" disabled={!t.trim() || busy} onClick={() => void send()}>{busy ? <span className="spin" /> : L('ابعتي', 'Send')}</button>
    </div>
    {err && <div className="small" style={{ color: 'var(--red, #c0392b)' }}>{err}</div>}
  </div>;
}

/** Report of the sent notes: what was done (with the reply that says where to find it), what is with Basel, what is waiting. */
function NotesReport({ notes, who, stateOf, onClose }: { notes: Feedback[]; who: (id?: string) => string; stateOf: (f: Feedback) => 'open' | 'working' | 'review' | 'done'; onClose: () => void }) {
  const { L, s } = useSettings();
  const [copied, setCopied] = useState(false);
  const groups = ([['done', L('انعملت ✓', 'Done ✓')], ['review', L('عند باسل للمراجعة', 'With Basel for review')], ['working', L('عم ينشغل عليها', 'In progress')], ['open', L('وصلت وناطرة', 'Delivered, waiting')]] as const)
    .map(([k, t]) => ({ k, t, list: notes.filter((f) => stateOf(f) === k) })).filter((g) => g.list.length);
  const short = (t: string) => (t.length > 140 ? t.slice(0, 140) + '…' : t);
  const text = `${L('تقرير ملاحظات التجربة', 'Test notes report')} · ${s.pharmacyName}\n` + groups.map((g) => `\n${g.t} (${g.list.length})\n` + g.list.map((f) => `• #${f.issue ?? ''} ${short(f.text || L('(صورة)', '(picture)'))} (${who(f.userId) || ''} ${fmtDate(f.at)})${f.reply ? `\n  ↳ ${f.reply.replace(/\n+/g, ' ')}` : ''}`).join('\n')).join('\n');
  async function copy() { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* not allowed */ } }
  return (
    <Modal title={L('تقرير الملاحظات', 'Notes report')} onClose={onClose} footer={<>
      <button className="btn" onClick={copy}>{copied ? L('انتسخ ✓', 'Copied ✓') : L('انسخ', 'Copy')}</button>
      <a className="btn" href={`https://wa.me/${waNumber(s.feedbackPhone)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon n="whatsapp" />{L('واتساب', 'WhatsApp')}</a>
      <button className="btn pri" onClick={onClose}>{L('تم', 'Done')}</button></>}>
      <div className="small muted">{L('كل ملاحظة انبعتت وشو صار فيها. الرد تحت كل وحدة انعملت بيقول وين تلاقي التعديل بالتطبيق.', 'Every sent note and what happened to it. The reply under each done note says where to find the change in the app.')}</div>
      {groups.map((g) => <div key={g.k} className="col" style={{ gap: 6 }}>
        <h3>{g.t} (<span className="num">{g.list.length}</span>)</h3>
        {g.list.map((f) => <div key={f.id} className="card col" style={{ gap: 4 }}>
          <div className="row small muted" style={{ gap: 6 }}><span className="pill">{pageName(f.route, L)}</span>{f.issue && <span className="num">#{f.issue}</span>}<span>{who(f.userId)}</span><span className="num">{fmtDate(f.at)}</span></div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{short(f.text || L('(صورة)', '(picture)'))}</div>
          {f.reply && <div className="small" style={{ color: 'var(--green)', whiteSpace: 'pre-wrap' }}>{f.reply}</div>}
        </div>)}
      </div>)}
      {!groups.length && <Empty>{L('ما انبعت شي لسا', 'Nothing sent yet')}</Empty>}
    </Modal>
  );
}
