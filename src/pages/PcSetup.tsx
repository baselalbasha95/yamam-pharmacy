// "كمبيوتر الصيدلية" (#pc, admin only): how to run everything from the pharmacy PC without internet, step by step, for anybody.
// The words are in ../pcGuide.ts. Opened from the PC itself it also shows the connect code (QR) and finds the local AI.
import { useEffect, useState } from 'react';
import { useSettings } from '../settings';
import { Icon } from '../components/ui';
import { Help } from '../components/Help';
import { saveFile } from '../saveFile';
import { getConfig, onSyncState, type SyncState } from '../sync';
import { aiChat, ollamaBase } from '../ai';
import { guideFile, PC_GUIDE, type T } from '../pcGuide';
import { onPc, pcInfo, pcLink } from '../pc';
import { qrPath } from '../qr';

/** Latin names inside an Arabic sentence keep their own direction; long addresses can be copied. */
function Txt({ t }: { t: T }) {
  const { L } = useSettings();
  return <>{L(...t).split(/((?:\d-)?[A-Za-z][\w.:\\/#-]*(?: [A-Za-z][\w.:\\/#-]*)*)/g).map((x, i) => (i % 2 ? <bdi key={i} className={x.startsWith('chrome://') ? 'pc-code' : undefined}>{x}</bdi> : x))}</>;
}

export default function PcSetup() {
  const { L, s } = useSettings();
  const [done, setDone] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('pcSteps') || '[]'); } catch { return []; } });
  const tick = (id: string) => setDone((d) => { const n = d.includes(id) ? d.filter((x) => x !== id) : [...d, id]; try { localStorage.setItem('pcSteps', JSON.stringify(n)); } catch { /* private mode */ } return n; });
  const here = onPc();
  // opens on what is next: at the pharmacy PC that is connecting the devices, elsewhere the first part not finished
  const todo = PC_GUIDE.filter((p) => p.steps && p.id !== 'back');
  const [open, setOpen] = useState(() => (here ? 'devices' : (done.length ? todo.find((p) => p.steps!.some((x) => !done.includes(x.id)))?.id : '') || 'idea'));
  const file = () => new Blob([guideFile(s.lang === 'ar')], { type: 'text/html' });
  const print = () => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.srcdoc = guideFile(s.lang === 'ar');
    f.onload = () => { f.contentWindow?.print(); setTimeout(() => f.remove(), 60000); }; document.body.append(f);
  };
  return (<>
    <div className="head"><h1>{L('كمبيوتر الصيدلية', 'The pharmacy PC')}<Help id="pc" /></h1>
      <div className="row" style={{ gap: 8 }} data-tour="pc-file">
        <button className="btn pri" onClick={() => void saveFile(L('تعليمات-كمبيوتر-الصيدلية.html', 'pharmacy-pc-instructions.html'), file())}><Icon n="download" />{L('نزّل التعليمات كملف', 'Save the instructions as a file')}</button>
        <button className="btn" onClick={print}><Icon n="print" />{L('اطبعها', 'Print')}</button>
      </div></div>
    <p className="muted" style={{ marginTop: 0 }}>{L('كيف تشغّل الصيدلية كلها من كمبيوترها، بلا نت. امشي بالترتيب، وعلّم ✓ على كل خطوة بتخلص. هالصفحة بيشوفها الأدمن بس.', 'How to run the whole pharmacy from its own PC, without internet. Go in order and tick ✓ each step. Only the admin sees this page.')}</p>
    {here ? <PcStatus /> : <div className="alert small">{L('هلق انت على الموقع. لما تفتح هالصفحة من كمبيوتر الصيدلية بيطلعلك هون رمز ربط الأجهزة.', 'You are on the website now. Opened from the pharmacy PC, this page also shows the code that connects the devices.')}</div>}
    <div className="col pc-parts" data-tour="pc-parts">
      {PC_GUIDE.map((p) => {
        const n = p.steps?.filter((x) => done.includes(x.id)).length || 0, all = p.steps?.length || 0;
        return <section key={p.id} className="card pc-part">
          <button className="pc-head" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? '' : p.id)}>
            <Icon n={p.icon} /><b><Txt t={p.t} /></b>{all > 0 && <span className={'pill' + (n === all ? ' g' : '')}><span className="num">{n}/{all}</span></span>}<Icon n="down" /></button>
          {open === p.id && <div className="col" style={{ gap: 12 }}>
            <p className="muted" style={{ margin: 0 }}><Txt t={p.b} /></p>
            {p.id === 'devices' && here && <PcCode />}
            {p.steps && <ol className="gs pc-steps">{p.steps.map((x) => <li key={x.id} className={done.includes(x.id) ? 'done' : ''}>
              <label className="pc-tick"><input type="checkbox" checked={done.includes(x.id)} onChange={() => tick(x.id)} /><b><Txt t={x.t} /></b></label>
              <ul>{x.do.map((d) => <li key={d[1]}><Txt t={d} /></li>)}</ul>
              {x.links?.map(([name, url]) => <a key={url} className="btn sm" href={url} target="_blank" rel="noreferrer"><Icon n="download" />{L(...name)}</a>)}
              {x.id === 'aiuse' && here && <PcAI />}
              {x.see && <div className="alert g small"><b>{L('لازم تشوف: ', 'You should see: ')}</b><Txt t={x.see} /></div>}
              {x.bad && <div className="alert small"><b>{L('إذا ما زبط: ', 'If it did not work: ')}</b><Txt t={x.bad} /></div>}
            </li>)}</ol>}
            {p.list && <dl className="pc-list">{p.list.map(([a, b]) => <div key={a[1]}><dt><Txt t={a} /></dt><dd><Txt t={b} /></dd></div>)}</dl>}
          </div>}
        </section>;
      })}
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
