// "كمبيوتر الصيدلية" (#pc, admin only): how to run everything from the pharmacy PC without internet, step by step, for anybody.
// The words are in ../pcGuide.ts. Opened from the PC itself it also shows the connect code (QR) and finds the local AI.
import { useEffect, useState } from 'react';
import { useSettings, type AppSettings } from '../settings';
import { db } from '../db';
import { Icon } from '../components/ui';
import { Help } from '../components/Help';
import { saveFile } from '../saveFile';
import { getConfig, onSyncState, otherDevices, syncNow, type SyncState } from '../sync';
import { aiChat, ollamaBase } from '../ai';
import { AI_MODEL, guideFile, PC_GUIDE, PC_STEPS, type PcStep, type T } from '../pcGuide';
import { onPc, pcInfo, pcLink } from '../pc';
import { qrPath } from '../qr';

/** Latin names inside an Arabic sentence keep their own direction; long addresses can be copied. */
function Txt({ t }: { t: T }) {
  const { L } = useSettings();
  return <>{L(...t).split(/((?:\d-)?[A-Za-z][\w.:\\/#-]*(?: [A-Za-z][\w.:\\/#-]*)*(?<!\.))/g).map((x, i) => (i % 2 ? <bdi key={i} className={x.startsWith('chrome://') ? 'pc-code' : undefined}>{x}</bdi> : x))}</>;
}

type Res = { ok: boolean; say: T };
const yes = (ar: string, en: string): Res => ({ ok: true, say: [ar, en] }), no = (ar: string, en: string): Res => ({ ok: false, say: [ar, en] });
const OLD_PACKAGE = no('هالكمبيوتر عليه برنامج قديم. نزّل yamam-pc.zip الجديد وفكّو فوق القديم.', 'This PC has an older package. Download the new yamam-pc.zip and unpack it over the old one.');
const online = () => fetch('https://www.gstatic.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(4000) }).then(() => true, () => false);
const serverUp = () => fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
const localModels = async (): Promise<string[] | null> => { try { return ((await fetch(ollamaBase() + '/api/tags', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then((r) => r.json())).models || []).map((m: { name: string }) => m.name); } catch { return null; } };
const phones = async (): Promise<Res> => { const n = await otherDevices(); return n ? yes(`وصل شغل من ${n} ${n === 1 ? 'جهاز' : 'أجهزة'} غير هاد.`, `Work arrived from ${n} other device${n === 1 ? '' : 's'}.`) : no('ما وصل شي من أي جهاز تاني لسا. ادخل من التلفون، غيّر شي صغير، واستنى نص دقيقة.', 'Nothing arrived from another device yet. Sign in on the phone, change something small and wait half a minute.'); };
/** What the app can find out by itself, on the pharmacy PC only. `slow`: only when asked for. */
const TESTS: Record<string, { slow?: true; run: (s: AppSettings) => Promise<Res> }> = {
  router: { run: async () => ((await pcInfo())?.ips.length ? yes('الكمبيوتر موصول بالراوتر.', 'The PC is connected to the router.') : no('الكمبيوتر مش موصول بالراوتر. وصّلو، سكّر النافذة السودا، وافتح 2-START من جديد.', 'The PC is not connected to the router. Connect it, close the black window and open 2-START again.')) },
  unzip: { run: async () => ((await serverUp()) ? yes('البرنامج بمكانو وشغّال.', 'The program is in place and running.') : no('السيرفر مش شغّال. افتح 2-START.', 'The server is not running. Open 2-START.')) },
  setup: { run: async () => { const i = await pcInfo(); return !i || i.setup === undefined ? OLD_PACKAGE : i.setup ? yes('الإعداد انعمل، والأجهزة مسموحلها تدخل.', 'Set up, and other devices are allowed in.') : no('1-SETUP لسا ما انعمل. افتحو واكبس نعم، وبعدين سكّر النافذة السودا وافتح 2-START.', '1-SETUP was not done yet. Open it and press Yes, then close the black window and open 2-START.'); } },
  start: { run: async () => ((await serverUp()) ? yes('السيرفر شغّال.', 'The server is running.') : no('السيرفر مش شغّال. افتح 2-START.', 'The server is not running. Open 2-START.')) },
  printer: { run: async () => { const i = await pcInfo(); return !i || i.printer === undefined ? OLD_PACKAGE : i.printer ? yes('في طابعة معرّفة. تأكد بعينك إنو الورقة طلعت مزبوطة.', 'A printer is installed. See for yourself that the paper comes out right.') : no('ما في طابعة معرّفة على الكمبيوتر.', 'No printer is installed on this PC.'); } },
  restore: { run: async () => { const [i, u, c, conf] = await Promise.all([db.items.count(), db.users.count(), db.customers.count(), getConfig()]); return !conf.enabled ? no('هالجهاز مش مربوط بالسيرفر.', 'This device is not connected to the server.') : i && u ? yes(`البيانات موجودة: ${i} دوا، ${c} زبون، ${u} موظف. قارنهن مع القديم.`, `The data is here: ${i} medicines, ${c} customers, ${u} staff. Compare with the old one.`) : no('لسا ما في أدوية. رجّع البيانات من ملف النسخة.', 'There are no medicines yet. Restore the data from the backup file.'); } },
  qr: { run: phones }, try: { run: phones },
  ram: { run: async () => { const r = (await pcInfo())?.ram; return !r ? OLD_PACKAGE : r >= 15 ? yes(`الذاكرة ${r} غيغا، بتكفي.`, `${r} GB of memory, enough.`) : no(`الذاكرة ${r} غيغا بس. لا تركّب الذكاء الاصطناعي، وكل شي تاني بيشتغل.`, `Only ${r} GB of memory. Leave the AI out; everything else works.`); } },
  aiset: { run: async () => ((await localModels()) ? yes('Ollama شغّال.', 'Ollama is running.') : no('ما لقينا Ollama. ركّبو، وبعدين افتح 3-AI مرة.', 'Ollama was not found. Install it, then open 3-AI once.')) },
  aipull: { run: async () => { const m = await localModels(); return m?.some((x) => x.startsWith(AI_MODEL)) ? yes('النموذج موجود على الكمبيوتر.', 'The model is on this PC.') : m ? no('Ollama شغّال بس النموذج مش موجود. افتح 3-AI.', 'Ollama is running but the model is missing. Open 3-AI.') : no('ما لقينا Ollama.', 'Ollama was not found.'); } },
  aiuse: { slow: true, run: async (s) => { if (s.ai.provider !== 'ollama') return no('لسا مش مختار بالتطبيق. اكبس «دوّر على الذكاء المحلي» وبعدين «استعمل هالنموذج».', 'Not chosen in the app yet. Press "Find the local AI", then "Use this model".'); const a = (await aiChat(s.ai, 'Answer in one short sentence.', [{ role: 'user', text: 'قول مرحبا بالعربي' }])).trim(); return a ? yes('سألناه وجاوب: ' + a.slice(0, 80), 'We asked and it answered: ' + a.slice(0, 80)) : no('ما رد.', 'No answer.'); } },
  usb: { run: async () => { const i = await pcInfo(); return !i || i.usb === undefined ? OLD_PACKAGE : i.usb ? yes(`آخر نسخة عالفلاشة: ${i.usb}`, `Last copy on the stick: ${i.usb}`) : no('لسا ما في نسخة عالفلاشة. افتح 4-COPY-TO-USB.', 'No copy on the stick yet. Open 4-COPY-TO-USB.'); } },
  offline: { slow: true, run: async () => {
    if (!(await serverUp())) return no('السيرفر مش شغّال. افتح 2-START.', 'The server is not running. Open 2-START.');
    if (await online()) return no('النت لسا موصول. اسحب سلك النت من الراوتر، وافحص من جديد.', 'The internet is still connected. Pull its cable out of the router and check again.');
    await syncNow(); return (await otherDevices(Date.now() - 15 * 60_000)) ? yes('ما في نت، والسيرفر شغّال، ووصل شغل من جهاز تاني قبل شوي.', 'No internet, the server works, and work from another device just arrived.') : no('ما في نت والسيرفر شغّال، بس ما وصل شي من تلفون بآخر ربع ساعة. بيع صنف من التلفون واستنى نص دقيقة.', 'No internet and the server works, but nothing arrived from a phone in the last 15 minutes. Sell something on the phone and wait half a minute.');
  } },
};
const load = <V,>(k: string, or: V): V => { try { return JSON.parse(localStorage.getItem(k) || '') as V; } catch { return or; } };
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export default function PcSetup() {
  const { L, s } = useSettings();
  const here = onPc();
  const [done, setDone] = useState<string[]>(() => load('pcSteps', []));   // ticked by hand
  const [res, setRes] = useState<Record<string, Res>>(() => (here ? load('pcTests', {}) : {}));   // found out by the app
  const [busy, setBusy] = useState(''); const [open, setOpen] = useState<string[]>([]);
  const tick = (id: string, on?: boolean) => setDone((d) => { const n = (on ?? !d.includes(id)) ? [...new Set([...d, id])] : d.filter((x) => x !== id); keep('pcSteps', n); return n; });
  const canTest = (x: PcStep) => here && !!x.test;
  async function test(ids: string[], show = false) {
    const out: Record<string, Res> = {};
    for (const id of ids) { setBusy(id); try { out[id] = await TESTS[id].run(s); } catch (e) { out[id] = no('الفحص ما كمل: ' + (e as Error).message, 'The check could not finish: ' + (e as Error).message); } }
    setBusy(''); setRes((r) => { const n = { ...r, ...out }; keep('pcTests', n); return n; });
    if (show) setOpen((o) => [...new Set([...o, ...ids])]);
  }
  useEffect(() => { if (here) void test(Object.keys(TESTS).filter((k) => !TESTS[k].slow)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = (x: PcStep) => (canTest(x) ? !!res[x.id]?.ok : done.includes(x.id));
  // before travelling: the first part. At the pharmacy PC: everything after it.
  const mine = PC_GUIDE.filter((p) => p.steps && p.id !== 'back' && (p.id === 'before') !== here).flatMap((p) => p.steps!), must = mine.filter((x) => !x.opt);
  const next = mine.find((x) => !ok(x) && !x.opt) || mine.find((x) => !ok(x)), finished = must.every(ok), pct = Math.floor((must.filter(ok).length / must.length) * 100);
  const file = () => new Blob([guideFile(s.lang === 'ar')], { type: 'text/html' });
  const print = () => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.srcdoc = guideFile(s.lang === 'ar');
    f.onload = () => { f.contentDocument?.querySelectorAll('details').forEach((d) => { d.open = true; }); f.contentWindow?.print(); setTimeout(() => f.remove(), 60000); }; document.body.append(f);
  };
  const flip = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const step = (x: PcStep) => {
    const n = PC_STEPS.indexOf(x) + 1, r = canTest(x) ? res[x.id] : undefined, isOpen = open.includes(x.id), good = ok(x);
    return <li key={x.id} data-step={x.id} className={good ? 'done' : ''}>
      <div className="pc-row">
        <button className="pc-tick" role="checkbox" aria-checked={good} disabled={!!busy} aria-label={canTest(x) ? L('افحص هالخطوة', 'Check this step') : L('علّم إنها خلصت', 'Mark as done')} onClick={() => (canTest(x) ? void test([x.id], true) : tick(x.id))}>{busy === x.id ? <span className="spin" /> : good ? <Icon n="check" /> : n ? <span className="num">{n}</span> : null}</button>
        <button className="pc-title" aria-expanded={isOpen} onClick={() => flip(x.id)}><b><Txt t={x.t} /></b>
          <span className={'small ' + (good ? 'ok-t' : 'muted')}>{good ? (canTest(x) ? L('انفحصت، تمام ✓', 'Checked, fine ✓') : L('علّمتها بإيدك ✓', 'Ticked by you ✓')) : x === next ? L('هاي هلق', 'This one now') : x.opt ? L('اختيارية', 'Optional') : ''}</span><Icon n="down" /></button>
      </div>
      {isOpen && <div className="col pc-more">
        <ul>{x.do.map((d) => <li key={d[1]}><Txt t={d} /></li>)}</ul>
        {x.links?.map(([name, url]) => <a key={url} className="btn sm" href={url} target="_blank" rel="noreferrer"><Icon n="download" />{L(...name)}</a>)}
        {x.see && <div className="alert g small"><b>{L('لازم تشوف: ', 'You should see: ')}</b><Txt t={x.see} /></div>}
        {r && <div className={'alert small ' + (r.ok ? 'g' : 'r')} role="status"><b>{L('نتيجة الفحص: ', 'The check says: ')}</b><Txt t={r.say} /></div>}
        {x.bad && !good && <div className="alert small"><b>{L('إذا ما زبط: ', 'If it did not work: ')}</b><Txt t={x.bad} /></div>}
        {canTest(x) ? <button className="btn pri sm" disabled={!!busy} onClick={() => void test([x.id])}>{busy === x.id && <span className="spin" />}{L('افحص هالخطوة', 'Check this step')}</button>
          : <button className="btn sm" onClick={() => tick(x.id)}>{good ? L('رجّعها مش خالصة', 'Not done after all') : L('خلصت ✓', 'Done ✓')}</button>}
        {x.test && !here && <span className="small muted">{L('بتنفحص لحالها لما تفتح هالصفحة على كمبيوتر الصيدلية.', 'It is checked by itself when this page is opened on the pharmacy PC.')}</span>}
      </div>}
    </li>;
  };
  return (<>
    <div className="head"><h1>{L('كمبيوتر الصيدلية', 'The pharmacy PC')}<Help id="pc" /></h1>
      <div className="row" style={{ gap: 8 }} data-tour="pc-file">
        <button className="btn" onClick={() => void saveFile(L('تعليمات-كمبيوتر-الصيدلية.html', 'pharmacy-pc-instructions.html'), file())}><Icon n="download" />{L('نزّل التعليمات كملف', 'Save the instructions as a file')}</button>
        <button className="btn" onClick={print}><Icon n="print" />{L('اطبعها', 'Print')}</button>
      </div></div>
    {here && <PcStatus />}
    <section className={'card pc-now' + (finished ? ' ok' : '')} data-tour="pc-now">
      <div className="pc-bar"><b>{here ? L('تجهيز كمبيوتر الصيدلية', 'Setting up the pharmacy PC') : L('قبل السفر', 'Before you travel')}</b><span className="num">{pct}%</span></div>
      <div className="pc-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ inlineSize: pct + '%' }} /></div>
      <div className="spread" style={{ gap: 10 }}>
        <span>{finished ? (here ? L('كل الخطوات الضرورية خلصت، والصيدلية شغّالة من هالكمبيوتر.', 'Every required step is done, and the pharmacy runs from this PC.') : L('الفلاشة جاهزة. كمّل من الخطوة اللي بعدها على كمبيوتر الصيدلية.', 'The stick is ready. Go on with the following step on the pharmacy PC.')) : next && <>{L('الخطوة الجاية: ', 'Next step: ')}<b><Txt t={next.t} /></b></>}</span>
        <div className="row" style={{ gap: 8 }}>
          {here && <button className="btn" disabled={!!busy} onClick={() => void test(Object.keys(TESTS).filter((k) => k !== 'aiuse' || s.ai.provider === 'ollama'))}>{busy && <span className="spin" />}{L('افحص كل شي', 'Check everything')}</button>}
          {!finished && next && <button className="btn pri" onClick={() => { setOpen((o) => [...new Set([...o, next.id])]); setTimeout(() => document.querySelector(`[data-step="${next.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60); }}>{L('افتحها', 'Open it')}</button>}
        </div></div>
    </section>
    <div className="col pc-parts" data-tour="pc-parts">
      {PC_GUIDE.map((p) => { const plain = !p.steps || p.id === 'back' || (here && p.id === 'before'), shown = !plain || open.includes('part-' + p.id); return <section key={p.id} className="card pc-part">
        {plain ? <button className="pc-head" aria-expanded={shown} onClick={() => flip('part-' + p.id)}><Icon n={p.icon} /><b><Txt t={p.t} /></b><Icon n="down" /></button>
          : <div className="pc-head"><Icon n={p.icon} /><b><Txt t={p.t} /></b><span className={'pill' + (p.steps!.every(ok) ? ' g' : '')}><span className="num">{p.steps!.filter(ok).length}/{p.steps!.length}</span></span></div>}
        {shown && <div className="col" style={{ gap: 12 }}>
          <p className="muted" style={{ margin: 0 }}><Txt t={p.b} /></p>
          {p.id === 'devices' && here && <PcCode />}
          {p.steps && <ol className="gs pc-steps">{p.steps.map(step)}</ol>}
          {p.id === 'ai' && here && <PcAI />}
          {p.list && <div className="pc-list">{p.list.map(([a, b]) => <details key={a[1]}><summary><b><Txt t={a} /></b><Icon n="down" /></summary><p><Txt t={b} /></p></details>)}</div>}
        </div>}
      </section>; })}
    </div>
  </>);
}

/** On the pharmacy PC: is this device really connected to the server. */
function PcStatus() {
  const { L } = useSettings();
  const [st, setSt] = useState<SyncState>({ status: 'off' }); useEffect(() => onSyncState(setSt), []);
  const bad = st.status === 'error' || st.status === 'off' || st.status === 'offline';
  return <div className={'alert small ' + (bad ? 'r' : 'g')} data-tour="pc-status">{bad ? L('هالجهاز مش مربوط بالسيرفر هلق. شوف إذا النافذة السودا مفتوحة على الكمبيوتر.', 'This device is not connected to the server now. Is the black window open on the PC?') : L('هالجهاز مربوط بكمبيوتر الصيدلية ✓', 'This device is connected to the pharmacy PC ✓')}
    {!!st.pending && <> · {L('ناطر ينبعت:', 'waiting to be sent:')} <span className="num">{st.pending}</span></>}</div>;
}

/** The code a phone's camera reads: opens the app from the PC, already connected. Hidden until asked for: it holds the key. */
function PcCode() {
  const { L } = useSettings();
  const [ips, setIps] = useState<string[] | null>(null); const [ip, setIp] = useState(''); const [key, setKey] = useState(''); const [show, setShow] = useState(false); const [typed, setTyped] = useState(false);
  useEffect(() => { void (async () => {
    const own = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? [] : [location.hostname];
    const all = [...new Set([...own, ...((await pcInfo())?.ips || [])])]; setIps(all); setIp(all[0] || '');
    const c = await getConfig(); setKey(c.enabled && new URL(c.url || location.origin).port === '8090' ? c.key : '');
  })(); }, []);
  if (!ips) return null;
  if (!ip) return <div className="alert r small">{L('الكمبيوتر مش موصول بالراوتر، فما في عنوان للتلفونات. وصّلو، سكّر النافذة السودا، وافتح 2-START من جديد.', 'The PC is not connected to a router, so phones have no address to use. Connect it, close the black window and open 2-START again.')}</div>;
  if (!key) return <div className="alert r small">{L('هالجهاز لسا مش مربوط بالسيرفر. افتح 2-START على الكمبيوتر.', 'This device is not connected to the server yet. Open 2-START on the PC.')}</div>;
  const address = `http://${ip}:8090`, qr = qrPath(pcLink(address, key));
  return <div className="pc-qr" data-tour="pc-code">
    {!show ? <button className="btn pri" onClick={() => setShow(true)}><Icon n="phone" />{L('فرجيني رمز الربط', 'Show the connect code')}</button> : <>
      <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" role="img" aria-label={L('رمز الربط', 'Connect code')}><rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.d} fill="#000" /></svg>
      <div className="col" style={{ gap: 8, minWidth: 0 }}>
        <b>{L('وجّه كاميرا التلفون على الرمز', 'Point the phone\'s camera at the code')}</b>
        {ips.length > 1 && <label className="field"><span>{L('ما فتح؟ جرّب عنوان تاني', 'It does not open? Try another address')}</span><select className="in" dir="ltr" value={ip} onChange={(e) => setIp(e.target.value)}>{ips.map((x) => <option key={x}>{x}</option>)}</select></label>}
        <span className="small">{L('أو اكتب العنوان بـ Chrome:', 'Or type the address in Chrome:')} <bdi className="pc-code">{address}</bdi></span>
        {typed ? <span className="small">{L('ومفتاح الربط:', 'And the connect key:')} <bdi className="pc-code">{key}</bdi></span> : <button className="linkbtn small" style={{ alignSelf: 'flex-start' }} onClick={() => setTyped(true)}>{L('فرجيني مفتاح الربط للكتابة باليد', 'Show the connect key, to type it')}</button>}
        <span className="small muted">{L('الرمز بيفتح كل بيانات الصيدلية: لا تصوّرو ولا تبعتو.', 'This code opens all the pharmacy\'s data: do not photograph or send it.')}</span>
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setShow(false); setTyped(false); }}>{L('خبّيه', 'Hide it')}</button>
      </div></>}
  </div>;
}

/** Finds Ollama on the pharmacy PC and sets one of its models as the AI of every device. */
function PcAI() {
  const { L, s, save } = useSettings();
  const [models, setModels] = useState<string[]>(); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function find() {
    setBusy(true); setMsg('');
    try {
      const j = await fetch(ollamaBase() + '/api/tags', { cache: 'no-store' }).then((r) => r.json()) as { models?: { name: string }[] };
      const names = (j.models || []).map((m) => m.name); setModels(names);
      if (!names.length) setMsg(L('Ollama شغّال بس ما فيه نموذج. افتح 3-AI ليتنزّل.', 'Ollama is running but has no model. Open 3-AI to download one.'));
    } catch { setModels(undefined); setMsg(L('ما لقينا Ollama. تأكد إنو شغّال على الكمبيوتر (أيقونة جنب الساعة)، وإنك فتحت 3-AI مرة.', 'Ollama was not found. Check that it runs on the PC (icon beside the clock) and that 3-AI was opened once.')); }
    setBusy(false);
  }
  async function use(model: string) {
    setBusy(true); setMsg(L('عم نجرّبو… أول مرة بتاخد وقت.', 'Trying it… the first time takes a while.'));
    const ai = { ...s.ai, provider: 'ollama' as const, model, baseUrl: '' };
    try { const a = await aiChat(ai, 'Answer in one short sentence.', [{ role: 'user', text: L('قول مرحبا بالعربي', 'Say hello') }]); await save({ ai }); setMsg('✓ ' + L('شغّال، وصار لكل الأجهزة. جوابو:', 'It works, and is now used by every device. It said:') + ' ' + a.slice(0, 160)); }
    catch (e) { setMsg(L('ما رد، فما غيّرنا شي:', 'No answer, so nothing was changed:') + ' ' + (e as Error).message); }
    setBusy(false);
  }
  return <div className="col" data-tour="pc-ai" style={{ gap: 8 }}>
    <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void find()}>{busy ? <span className="spin" /> : <Icon n="spark" />}{L('دوّر على الذكاء المحلي', 'Find the local AI')}</button>
    {models?.map((m) => <div key={m} className="spread" style={{ gap: 8 }}><bdi className="pc-code">{m}</bdi>{s.ai.provider === 'ollama' && s.ai.model === m ? <span className="pill g">{L('مستعمل هلق', 'In use')}</span> : <button className="btn sm" disabled={busy} onClick={() => void use(m)}>{L('استعمل هالنموذج', 'Use this model')}</button>}</div>)}
    {msg && <div className="small" role="status">{msg}</div>}
  </div>;
}
