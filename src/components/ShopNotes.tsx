// Notes about the 3D shop design, from the app page (#shop) and from the public page (/shop, no login):
// text + several pictures and videos + the look she has chosen + a picture of the current view.
// Each file is encrypted in the browser (AES-GCM, random key) and streamed by the Worker to the feedback-assets branch;
// the keys travel inside the note, which the Worker encrypts (the repository is public). No Dexie, no settings: tiny for /shop.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Lf = (ar: string, en: string) => string;
type Att = { id: string; kind: 'image' | 'video'; blob: Blob; url: string; name: string; auto?: boolean };
/** A sent note with its thread: `replies` = the developer's side (from the server), `mine` = my own answers (kept on this device). */
type Msg = { at: number; text: string };
type Mine = { id: string; n: number; at: number; text: string; files: number; state?: 'open' | 'working' | 'review' | 'done' | 'ask'; reply?: string; replies?: Msg[]; mine?: Msg[]; read?: number; seen?: boolean };

const MAX_IMG = 8, MAX_VID = 2, MAX_VIDEO_MB = 25;
const BUILD = (import.meta.env.VITE_BUILD_ID as string) || '';
const KEY = 'shopNotes';
const load = (): Mine[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') as Mine[]; } catch { return []; } };
const save = (l: Mine[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, 40))); } catch { /* private mode */ } };
const rid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const b64 = (blob: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

// Dictation with the browser's own speech recognition (Chrome, Edge, Safari). No AI key here, so where the browser has none the button is hidden.
type Rec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] & { length: number } }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const SR = typeof window === 'undefined' ? undefined : ((window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition);

/** Phone photos are huge: bring them down to 1600 px before sending. */
function shrink(file: Blob, max = 1600, q = 0.82): Promise<Blob> {
  return new Promise((res) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob((b) => res(b && (b.size < file.size || k < 1) ? b : file), 'image/jpeg', q);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(file); }; img.src = url;
  });
}
async function seal(blob: Blob) {
  const raw = crypto.getRandomValues(new Uint8Array(32)); const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await blob.arrayBuffer());
  return { body: await b64(new Blob([iv, ct])), key: btoa(String.fromCharCode(...raw)) };
}

/** When the reviewer reads the notes (Syria time). Keep in step with the scheduled task and with help.ts. */
export function ReviewTimes({ L }: { L: Lf }) {
  return <>{L('الملاحظات بتنقرا ', 'Notes are read ')}<span className="num">4</span>{L(' مرات باليوم، حوالي الساعة ', ' times a day, at about ')}
    <span className="num">9</span>{L(' الصبح، ', ' am, ')}<span className="num">1</span>{L(' الضهر، ', ' pm, ')}<span className="num">5</span>{L(' العصر، و', ' pm and ')}<span className="num">10</span>{L(' بالليل (بتوقيت سوريا).', ' pm (Syria time).')}</>;
}

export default function ShopNotes({ L, who, src, siteKey }: { L: Lf; who?: { name?: string; role?: string }; src: 'app' | 'public'; siteKey?: () => Promise<string> }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<Mine[]>(load);
  const fresh = mine.filter((m) => (m.replies?.length || 0) > (m.read || 0) || (m.state === 'done' && !m.seen)).length;

  // how the sent notes are doing (the same public status endpoint the app uses)
  useEffect(() => {
    let on = true;
    const check = async () => {
      const list = load(); const wait = list.filter((m) => m.n && (m.state !== 'done' || Date.now() - m.at < 30 * 864e5)).slice(0, 30);
      if (!wait.length || !navigator.onLine) return;
      try {
        const r = await fetch(`./api/feedback/status?n=${wait.map((m) => m.n).join(',')}`, { cache: 'no-store' }); if (!r.ok) return;
        const { items } = await r.json() as { items: { n: number; state: Mine['state'] | 'missing'; reply?: string; replies?: Msg[] }[] };
        let ch = false;
        for (const it of items) { const m = list.find((x) => x.n === it.n); if (m && it.state !== 'missing' && (m.state !== it.state || (m.reply || '') !== (it.reply || '') || (m.replies?.length || 0) !== (it.replies?.length || 0))) { m.state = it.state; m.reply = it.reply || undefined; m.replies = it.replies || (it.reply ? [{ at: Date.now(), text: it.reply }] : []); ch = true; } }
        if (ch && on) { save(list); setMine(list); }
      } catch { /* offline */ }
    };
    void check(); const t = setInterval(check, 5 * 60 * 1000);
    const vis = () => { if (!document.hidden) void check(); }; document.addEventListener('visibilitychange', vis);
    return () => { on = false; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);

  const asks = mine.filter((m) => m.state === 'ask').length; const [hideAsk, setHideAsk] = useState(false);
  return <>
    {asks > 0 && !open && !hideAsk && createPortal(<div className="sn-ask" role="status" data-tour="shop3d-ask">
      <span>{asks > 1 ? L('في أسئلة عن ملاحظاتك ناطرة جوابك حتى نكمّل التعديل.', 'There are questions about your notes waiting for your answer.') : L('في سؤال عن ملاحظتك ناطر جوابك حتى نكمّل التعديل.', 'A question about your note is waiting for your answer.')}</span>
      <button className="btn sm pri" onClick={() => setOpen(true)}>{L('شوفي وردّي', 'See and answer')}</button><button className="btn ghost sm" onClick={() => setHideAsk(true)} aria-label={L('إغلاق', 'Close')}>✕</button></div>, document.body)}
    <button className="btn" data-tour="shop3d-note" onClick={() => setOpen(true)}>
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><path d="M12 7v4M12 14h.01" /></svg>
      {L('ملاحظة أو تعديل', 'Note or change')}{fresh > 0 && <span className="pill g num">{fresh}</span>}{asks > 0 && <span className="pill a">{L('سؤال', 'Question')}</span>}
    </button>
    {open && <NoteWindow L={L} who={who} src={src} siteKey={siteKey} mine={mine} setMine={(l) => { save(l); setMine(l); }} onClose={() => setOpen(false)} />}
  </>;
}

function NoteWindow({ L, who, src, siteKey, mine, setMine, onClose }: { L: Lf; who?: { name?: string; role?: string }; src: 'app' | 'public'; siteKey?: () => Promise<string>; mine: Mine[]; setMine: (l: Mine[]) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [name, setName] = useState(() => who?.name || (() => { try { return localStorage.getItem('shopNoteName') || ''; } catch { return ''; } })());
  const [atts, setAtts] = useState<Att[]>([]);
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false);
  const [zoom, setZoom] = useState<Att | null>(null);
  const attsRef = useRef<Att[]>([]); attsRef.current = atts;
  // microphone: she talks, the words land in the text box; it keeps listening through pauses until she taps again
  const [mic, setMic] = useState(false); const [interim, setInterim] = useState('');
  const rec = useRef<Rec | null>(null); const micOn = useRef(false); const textRef = useRef(''); textRef.current = text;
  const stopMic = () => { micOn.current = false; setMic(false); setInterim(''); try { rec.current?.stop(); } catch { /* not started */ } rec.current = null; };
  function startMic() {
    if (!SR) return; setMsg('');
    // One long session: `continuous` keeps the microphone open through pauses, so it does not stop and start (and beep) after
    // every sentence. Whatever was in the box before stays; this session's words are rebuilt from all its results each time,
    // which also drops the repeats some Android browsers send (each new final repeating the one before it).
    const run = () => {
      const r = new SR(); rec.current = r; r.lang = L('ar-SY', 'en-US'); r.continuous = true; r.interimResults = true;
      const base = textRef.current.trim();
      r.onresult = (e) => { const fin: string[] = []; let tmp = '';
        for (let i = 0; i < e.results.length; i++) { const t = e.results[i][0].transcript.trim(); if (!t) continue; if (!e.results[i].isFinal) { tmp += ' ' + t; continue; } if (fin.length && t.startsWith(fin[fin.length - 1])) fin[fin.length - 1] = t; else fin.push(t); }
        const said = fin.join(' '); if (said) { setText((base ? base + ' ' : '') + said); setOk(false); } setInterim(tmp.trim()); };
      r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setMsg(L('المايك مش مسموح لهالصفحة. اسمحي فيه من إعدادات المتصفح، أو اكتبي.', 'The microphone is not allowed for this page. Allow it in the browser settings, or type.')); stopMic(); } else if (e.error === 'network') { setMsg(L('تحويل الصوت لكتابة بدو نت. جرّبي مرة تانية أو اكتبي.', 'Speech to text needs a connection. Try again or type.')); stopMic(); } };
      r.onend = () => { setInterim(''); if (micOn.current) { try { run(); } catch { stopMic(); } } };
      r.start();
    };
    micOn.current = true; setMic(true); try { run(); } catch { stopMic(); }
  }
  const style = (() => { try { return (localStorage.getItem('shop3dStyle2') || '').slice(0, 600); } catch { return ''; } })();

  // the view she is looking at right now goes along by itself (she can take it off)
  useEffect(() => {
    const shot = (window as unknown as { __shopShot?: () => string | undefined }).__shopShot?.();
    if (shot) void fetch(shot).then((r) => r.blob()).then((blob) => setAtts((a) => [{ id: rid(), kind: 'image', blob, url: URL.createObjectURL(blob), name: 'view.jpg', auto: true }, ...a]));
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k);
    // seen: the "done" badge on the button goes away once the window was opened
    if (mine.some((m) => (m.state === 'done' && !m.seen) || (m.replies?.length || 0) > (m.read || 0))) setMine(mine.map((m) => ({ ...m, seen: m.state === 'done' ? true : m.seen, read: m.replies?.length || 0 })));
    return () => { removeEventListener('keydown', k); micOn.current = false; try { rec.current?.stop(); } catch { /* not started */ } attsRef.current.forEach((a) => URL.revokeObjectURL(a.url)); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function add(files: FileList | null) {
    if (!files) return; setMsg(''); setOk(false);
    const next = [...attsRef.current]; const skipped: string[] = [];
    for (const f of Array.from(files)) {
      const video = f.type.startsWith('video/');
      if (!video && !f.type.startsWith('image/')) continue;
      if (video) {
        if (f.size > MAX_VIDEO_MB * 1024 * 1024) { skipped.push(L('الفيديو أكبر من الحد المكتوب جنب الزر. قصّيه أو صوّري واحد أقصر.', 'The video is over the limit written beside the button. Trim it or record a shorter one.')); continue; }
        if (next.filter((a) => a.kind === 'video').length >= MAX_VID) { skipped.push(L('فيديوين بالملاحظة الوحدة بالأكتر.', 'Two videos per note at most.')); continue; }
        next.push({ id: rid(), kind: 'video', blob: f, url: URL.createObjectURL(f), name: f.name });
      } else {
        if (next.filter((a) => a.kind === 'image').length >= MAX_IMG) { skipped.push(L('وصلتي لأكتر عدد صور بالملاحظة الوحدة.', 'That is the most pictures one note can take.')); continue; }
        const blob = await shrink(f); next.push({ id: rid(), kind: 'image', blob, url: URL.createObjectURL(blob), name: f.name });
      }
    }
    setAtts(next); if (skipped.length) setMsg([...new Set(skipped)].join(' '));
  }
  const drop = (a: Att) => { URL.revokeObjectURL(a.url); setAtts((l) => l.filter((x) => x.id !== a.id)); };

  async function send() {
    if (busy || (!text.trim() && !atts.some((a) => !a.auto))) return;
    if (src === 'public' && !name.trim()) { setMsg(L('اكتبي اسمك أول، الملاحظة ما بتنبعت بلا اسم.', 'Write your name first; a note is not sent without a name.')); return; }
    stopMic();
    if (!navigator.onLine) { setMsg(L('ما في نت هلق. جرّبي بعد شوي، واللي كتبتيه بيضل هون.', 'You are offline. Try again in a moment; what you wrote stays here.')); return; }
    setMsg(''); setOk(false);
    const badName = L('هالاسم مش من الأسماء المسموح إلها تبعت ملاحظات. اكتبي اسمك الأول متل ما هو (عربي أو إنكليزي).', 'This name is not one of those allowed to send notes. Write your first name as it is (Arabic or English).');
    const sk = (await siteKey?.().catch(() => '')) || ''; const auth: Record<string, string> = sk ? { 'x-sync-key': sk } : {};
    const id = rid(); const media: { i: number; type: string; key: string; name: string }[] = [];
    try {
      setBusy(L('لحظة…', 'One moment…'));
      const chk = await fetch('./api/feedback/name', { method: 'POST', headers: { 'content-type': 'application/json', ...auth }, cache: 'no-store', body: JSON.stringify({ name: name.trim() }) });
      if (chk.status === 403) throw new Error(badName);
      for (let i = 0; i < atts.length; i++) {
        setBusy(L('عم تنرفع الملفات… ', 'Uploading files… ') + `${i + 1}/${atts.length}`);
        const a = atts[i]; const { body, key } = await seal(a.blob);
        const r = await fetch(`./api/feedback/media?note=${id}&i=${i}&who=${encodeURIComponent(name.trim())}`, { method: 'PUT', headers: { 'content-type': 'text/plain', 'x-app': 'yamam', ...auth }, cache: 'no-store', body });
        if (!r.ok) throw new Error(r.status === 403 ? badName : r.status === 429 ? L('في ملاحظات كتير هالساعة. جرّبي بعد شوي.', 'Too many notes this hour. Try again later.') : r.status === 404 || r.status === 405 || r.status === 503 ? L('إرسال الملاحظات مش شغّال على هالنسخة.', 'Sending notes is not available on this copy.') : L('ما انرفع الملف', 'The file was not uploaded') + ` (${r.status})`);
        media.push({ i, type: a.blob.type || (a.kind === 'video' ? 'video/mp4' : 'image/jpeg'), key, name: a.name });
      }
      setBusy(L('عم تنبعت الملاحظة…', 'Sending the note…'));
      const r = await fetch('./api/feedback', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'yamam', ...auth }, cache: 'no-store',
        body: JSON.stringify({ id, page: 'shop', kind: 'note', text: text.trim(), user: name.trim() || undefined, role: who?.role, build: BUILD, src, style, media }) });
      if (!r.ok) throw new Error(r.status === 403 ? badName : r.status === 429 ? L('في ملاحظات كتير هالساعة. جرّبي بعد شوي.', 'Too many notes this hour. Try again later.') : r.status === 404 || r.status === 405 || r.status === 503 ? L('إرسال الملاحظات مش شغّال على هالنسخة.', 'Sending notes is not available on this copy.') : L('ما انبعتت', 'Not sent') + ` (${r.status})`);
      const { issue } = await r.json() as { issue: number };
      try { if (src === 'public') localStorage.setItem('shopNoteName', name.trim()); } catch { /* private mode */ }
      setMine([{ id, n: issue, at: Date.now(), text: text.trim().slice(0, 200), files: atts.length, state: 'open' }, ...load()]);
      atts.forEach((a) => URL.revokeObjectURL(a.url)); setAtts([]); setText(''); setOk(true);
    } catch (e) { setMsg('⚠ ' + ((e as Error).message || L('ما انبعتت. جرّبي مرة تانية.', 'Not sent. Try again.'))); }
    setBusy('');
  }

  // answering under one of my notes, like a comment under a post
  const [ans, setAns] = useState<Record<string, string>>({}); const [ansBusy, setAnsBusy] = useState('');
  async function answer(m: Mine) {
    const t = (ans[m.id] || '').trim(); if (!t || ansBusy) return;
    if (src === 'public' && !name.trim()) { setMsg(L('اكتبي اسمك فوق أول.', 'Write your name above first.')); return; }
    setAnsBusy(m.id); setMsg('');
    try {
      const sk = (await siteKey?.().catch(() => '')) || '';
      const r = await fetch('./api/feedback/reply', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'yamam', ...(sk ? { 'x-sync-key': sk } : {}) }, cache: 'no-store', body: JSON.stringify({ n: m.n, id: m.id, text: t, user: name.trim() || undefined }) });
      if (!r.ok) throw new Error(r.status === 403 ? L('ما انقبل الرد: الاسم مش من الأسماء المسموحة، أو الملاحظة مش من هالجهاز.', 'The reply was not accepted: the name is not allowed, or the note is not from this device.') : r.status === 429 ? L('في ملاحظات كتير هالساعة. جرّبي بعد شوي.', 'Too many notes this hour. Try again later.') : L('ما انبعت الرد', 'The reply was not sent') + ` (${r.status})`);
      setMine(load().map((x) => (x.id === m.id ? { ...x, mine: [...(x.mine || []), { at: Date.now(), text: t }], state: 'open' as const, read: x.replies?.length || 0 } : x)));
      setAns((a) => ({ ...a, [m.id]: '' }));
    } catch (e) { setMsg('⚠ ' + ((e as Error).message || L('ما انبعت الرد.', 'The reply was not sent.'))); }
    setAnsBusy('');
  }
  const thread = (m: Mine) => [...(m.replies || (m.reply ? [{ at: 0, text: m.reply }] : [])).map((x) => ({ ...x, dev: true })), ...(m.mine || []).map((x) => ({ ...x, dev: false }))].sort((a, b) => a.at - b.at);
  const stateText = (m: Mine) => (m.state === 'ask' ? L('بدنا توضيح منك ↓', 'We need a clarification ↓') : m.state === 'done' ? L('انعمل ✓ حدّثي الصفحة', 'Done ✓ refresh the page') : m.state === 'review' ? L('عند باسل للمراجعة', 'With Basel for review') : m.state === 'working' ? L('عم ينشغل عليها', 'Being worked on') : L('وصلت، ناطرة دورها', 'Delivered, waiting its turn'));
  const day = (t: number) => { const d = new Date(t); return `${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const can = (!!text.trim() || atts.some((a) => !a.auto)) && (src !== 'public' || !!name.trim());

  return createPortal(
    <div className="modal-bg" data-busy="1" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal shop-note" role="dialog" aria-modal="true" aria-label={L('ملاحظة أو تعديل عالتصميم', 'Note or change to the design')}>
        <div className="spread"><h2>{L('ملاحظة أو تعديل عالتصميم', 'Note or change to the design')}</h2><button className="btn ghost sm" onClick={onClose} disabled={!!busy} aria-label={L('إغلاق', 'Close')}>✕</button></div>
        <div className="alert small">{L('اكتبي شو بدك نغيّر بالمحل: مكان قطعة، شكل، لون، قياس… وارفقي صور أو فيديو إذا بدك. ', 'Write what to change in the shop: where a piece stands, a shape, a colour, a size… and attach pictures or a video if you like. ')}<ReviewTimes L={L} />{L(' التعديل البسيط بالشكل بينعمل وقتها وبيبين عالصفحة بعد كم دقيقة، والأكبر بيروح لباسل أول.', ' A simple change to the look is made then and shows on the page a few minutes later; bigger ones go to Basel first.')}</div>
        {ok && <div className="alert g">{L('وصلت ✓. حالتها والرد بيطلعوا تحت بـ «ملاحظاتي». فيكي تكتبي وحدة تانية.', 'Delivered ✓. Its state and the reply show below under "My notes". You can write another one.')}</div>}
        {src === 'public' && <label className="col" style={{ gap: 4 }}><span className="small muted">{L('اسمك (إجباري)', 'Your name (required)')}</span><input className="in" required value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>}
        <label className="col" style={{ gap: 4 }}><span className="small muted">{L('شو بدك نغيّر أو نضيف؟', 'What should we change or add?')}</span>
          <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <textarea className="in" rows={4} value={text} maxLength={5000} onChange={(e) => { setText(e.target.value); setOk(false); }} />
            {SR && <button type="button" className={'btn sn-mic' + (mic ? ' on' : '')} onClick={(e) => { e.preventDefault(); if (mic) stopMic(); else startMic(); }} aria-pressed={mic} aria-label={mic ? L('وقّفي التسجيل', 'Stop listening') : L('احكي بدل ما تكتبي', 'Speak instead of typing')}>
              <svg viewBox="0 0 24 24" width="1.2em" height="1.2em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>}
          </div></label>
        {SR && <div className="small muted">{mic ? <><span className="sn-dot" /> {L('عم نسمعك… المايك بيضل شغّال لحد ما تكبسيه مرة تانية أو تبعتي. ', 'Listening… the microphone stays on until you tap it again or send. ')}<span>{interim}</span></> : L('اكبسي المايك واحكي بدل الكتابة: الكلام بينكتب لحالو، وفيكي تصلّحيه قبل ما تبعتي. وبعد الإرسال الذكاء الاصطناعي بيرتّب الحكي لنقاط واضحة للمراجع (وكلامك الأصلي بيضل محفوظ).', 'Tap the microphone and speak instead of typing: your words are written for you, and you can fix them before sending. After sending, the AI tidies the words into clear points for the reviewer (your own words are kept too).')}</div>}
        <div className="row">
          <label className="btn sm">{L('+ صور أو فيديو', '+ Pictures or video')}<input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} /></label>
          <span className="small muted">{L('لحد ', 'Up to ')}<span className="num">{MAX_IMG}</span>{L(' صور وفيديوين، والفيديو لحد ', ' pictures and two videos; a video up to ')}<span className="num">{MAX_VIDEO_MB}</span>{L(' ميغا.', ' MB.')}</span>
        </div>
        {atts.length > 0 && <div className="sn-atts">{atts.map((a) => <div key={a.id} className="sn-att">
          {a.kind === 'video' ? <video src={a.url} muted playsInline preload="metadata" onClick={() => setZoom(a)} /> : <img src={a.url} alt="" onClick={() => setZoom(a)} />}
          {a.kind === 'video' && <i aria-hidden="true">▶</i>}
          {a.auto && <span>{L('المنظر هلق', 'Current view')}</span>}
          <button onClick={() => drop(a)} disabled={!!busy} aria-label={L('شيلي الملف', 'Remove the file')}>✕</button>
        </div>)}</div>}
        {style && <div className="small muted">{L('الشكل اللي مختارتيه هلق (الطاولة، الرفوف، الألوان، الإضاءة) بينبعت مع الملاحظة لحالو. عدّلي عكيفك من زر «غيّري شكل المحل» فوق المجسّم قبل ما تبعتي.', 'The look you have chosen (counter, shelves, colours, lighting) goes along with the note. Change it as you like with "Change the look" above the model before sending.')}</div>}
        {msg && <div className="small" style={{ color: 'var(--red, #c0392b)' }}>{msg}</div>}
        {mine.length > 0 && <div className="col" style={{ gap: 6 }}>
          <h3>{L('ملاحظاتي', 'My notes')}</h3>
          {mine.map((m) => <div key={m.id} className="card col" style={{ gap: 4 }}>
            <div className="row small muted" style={{ gap: 6 }}><span className={'pill ' + (m.state === 'done' ? 'g' : m.state === 'review' || m.state === 'ask' ? 'a' : '')}>{stateText(m)}</span><span className="num">{day(m.at)}</span>{m.files > 0 && <span><span className="num">{m.files}</span> {L('ملف', 'files')}</span>}</div>
            {m.text && <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>}
            {thread(m).map((x, i) => <div key={i} className={'sn-msg' + (x.dev ? ' dev' : '')}><b>{x.dev ? L('الرد', 'Reply') : L('إنتي', 'You')}</b>{x.at > 0 && <span className="num small muted"> {day(x.at)}</span>}<div style={{ whiteSpace: 'pre-wrap' }}>{x.text}</div></div>)}
            {m.n > 0 && <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
              <textarea className="in" rows={1} placeholder={m.state === 'ask' ? L('اكتبي التوضيح هون…', 'Write the clarification here…') : L('ردّي أو زيدي شي عالملاحظة…', 'Reply or add something to this note…')} value={ans[m.id] || ''} maxLength={4000} onChange={(e) => setAns((a) => ({ ...a, [m.id]: e.target.value }))} />
              <button className="btn sm" disabled={!(ans[m.id] || '').trim() || !!ansBusy} onClick={() => void answer(m)}>{ansBusy === m.id ? <span className="spin" /> : L('ابعتي', 'Send')}</button>
            </div>}
          </div>)}
        </div>}
        <div className="row modal-foot" style={{ justifyContent: 'flex-end' }}>
          {busy && <span className="small muted"><span className="spin" /> {busy}</span>}
          <button className="btn pri" onClick={send} disabled={!can || !!busy}>{L('ابعتي الملاحظة', 'Send the note')}</button>
        </div>
      </div>
      {zoom && <div className="img-zoom" role="dialog" onClick={() => setZoom(null)}>
        {zoom.kind === 'video' ? <video src={zoom.url} controls autoPlay playsInline onClick={(e) => e.stopPropagation()} style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 10 }} /> : <img src={zoom.url} alt="" />}
        <button className="img-zoom-x" aria-label={L('سكّر', 'Close')}>✕</button>
      </div>}
    </div>, document.body);
}
