import { DutyNights } from '../components/DutyNights';
import { readAmount, typeAmount } from '../prices';
import { convertError, convertMoney, previewConvert, type ConvertMark, type ConvertPreview } from '../convert';
import { DocLink } from '../components/DocLink';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, exportAll, importAll, wipeData, audit, type Role, type User } from '../db';
import { useNav } from '../App';
import { useAuth, createUser, setPin, roleLabel } from '../auth';
import { getConfig, saveConfig, testConnection, resetPull, syncNow, onSyncState, cloudUrl, type SyncConfig, type SyncState } from '../sync';
import { siteCapable, releaseSite, relinkSite, saveCopy } from '../site';
import { Modal , PageTabs, payLabel, AmountInput, useOnce } from '../components/ui';
import { morningCheck } from '../notify';
import { loadSample } from '../seed';
import { InstallButton } from '../components/InstallButton';
import { APK_URL, STORE_APK_URL, inNativeApp } from '../components/AppLinks';
import { btAvailable, choosePrinter, forgetPrinter, savedPrinter } from '../btPrint';
import { isInstalled } from '../install';
import { buildStoreCard, publishStore, storeUrl, type PublishState } from '../storePublish';
import { ensureOrderKey } from '../orders';
import { LookPicker, ZoomPick } from '../components/LookPicker';
import { LOOKS } from '../looks';
import { useSettings, THEME_COLORS, CURRENCY_PRESETS, DEFAULT_MODELS, type AIProvider, type AppSettings } from '../settings';
import { LANG_CHOICES } from '../i18n';
import { Field, Icon, Money } from '../components/ui';
import { Help } from '../components/Help';
import { today, isTouch, imageToDataURL } from '../util';
import { downloadText } from '../saveFile';
import { aiChat } from '../ai';
import { markBusy } from '../update';

type SetTab = 'look' | 'pharmacy' | 'store' | 'staff' | 'devices';

let kept: { user: string; changed: Partial<AppSettings> } | null = null;
export default function Settings() {
  const { param } = useNav(); const [tab, setTab] = useState<SetTab>(() => { const p = param || location.hash.split('/')[1] || ''; return ['pharmacy', 'store', 'staff', 'devices'].includes(p) ? (p as SetTab) : 'look'; });
  const { L, s, save } = useSettings();
  const { can, user } = useAuth();
  const [d, setD] = useState<AppSettings>(() => (kept?.user === user.id ? { ...s, ...kept.changed } : s)), was = useRef(s);
  // changed elsewhere while this page is open (the look in the name menu, another device): shown here too, except what was edited here
  useEffect(() => { const b = was.current; was.current = s; setD((o) => { const n = { ...o } as Record<string, unknown>; let moved = false; for (const k of Object.keys(s) as (keyof AppSettings)[]) if (JSON.stringify(s[k]) !== JSON.stringify(b[k]) && JSON.stringify(o[k]) === JSON.stringify(b[k])) { n[k] = s[k]; moved = true; } return moved ? (n as unknown as AppSettings) : o; }); }, [s]);
  const [msg, setMsg] = useState(''); const [test, setTest] = useState('');
  const set = (p: Partial<AppSettings>) => setD({ ...d, ...p });
  const [cutting, setCutting] = useState(false);
  const [orderKey, setOrderKey] = useState(''); const [pageUrl, setPageUrl] = useState(''); const [pub, setPub] = useState<PublishState | null>(null);
  useEffect(() => { void ensureOrderKey().then(async (k) => { setOrderKey(k); setPageUrl(await storeUrl()); }); }, []);
  const fullCard = () => buildStoreCard(d, orderKey);
  const publishNow = async () => { setPub({ ok: false, error: '…' }); const r = await publishStore(d, true); setPub(r); setPageUrl(await storeUrl()); };
  const setAI = (p: Partial<AppSettings['ai']>) => setD({ ...d, ai: { ...d.ai, ...p } });

  // what was changed, by name only (no values: a key or a photo must not land in the log)
  const NAMES: Record<string, [string, string]> = { pharmacyName: ['اسم الصيدلية', 'pharmacy name'], address: ['العنوان', 'address'], phone: ['الهاتف', 'phone'], currency: ['العملة', 'currency'], lang: ['اللغة', 'language'], theme: ['لون التطبيق', 'app colour'], scheme: ['فاتح/غامق', 'light/dark'], look: ['شكل التطبيق', 'app look'], effects: ['المؤثرات', 'effects'], expiryWarnDays: ['تنبيه الصلاحية', 'expiry warning'], receiptFooter: ['تذييل الفاتورة', 'receipt footer'], ai: ['الذكاء الاصطناعي', 'AI'], refillMsg: ['رسالة التذكير', 'refill message'], refillDaysBefore: ['أيام التذكير', 'refill days'], loyalty: ['نقاط الولاء', 'loyalty points'], feedbackPhone: ['رقم الملاحظات', 'notes number'], feedbackButton: ['زر الملاحظات', 'notes button'], store: ['صفحة الزبائن', 'customer page'], walletQR: ['QR المحافظ', 'wallet QR'], autoLockMin: ['القفل التلقائي', 'auto lock'], morning: ['إشعار الصبح', 'morning notice'] };
  const changedKeys = (Object.keys(d) as (keyof AppSettings)[]).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(s[k]));
  const dirty = changedKeys.length > 0;
  kept = dirty ? { user: user.id, changed: Object.fromEntries(changedKeys.map((k) => [k, d[k]])) } : null; // left without saving: still here, with its bar, when she comes back
  async function doSave() { const what = changedKeys.map((k) => { const n = NAMES[k as string]; return n ? L(n[0], n[1]) : String(k); }); await save(d); void publishStore(d).then(setPub); audit('settings', what.length ? what.join(L('، ', ', ')) : L('حفظ بلا تغيير', 'Saved, nothing changed')); setMsg(L('انحفظت الإعدادات', 'Settings saved')); setTimeout(() => setMsg(''), 2500); }
  async function testAI() {
    setTest('…');
    try { const r = await aiChat(d.ai, 'Reply with one short sentence.', [{ role: 'user', text: d.lang === 'ar' ? 'قل مرحباً للصيدلي' : 'Say hello to the pharmacist' }]); setTest('✓ ' + r); }
    catch (e) { setTest('⚠ ' + (e as Error).message); }
  }
  async function backup() {
    const done = await downloadText(`pharmacy-backup-${today()}.json`, JSON.stringify(await exportAll()), 'application/json');
    if (done && inNativeApp()) alert(L('انحفظت النسخة بالمكان اللي اخترتيه.', 'The backup was saved where you chose.')); // a browser shows its own download
  }
  async function restore(f: File) {
    if (!confirm(L('الاستعادة بترجّع كل شي متل ما كان بهالنسخة، على كل الأجهزة، واللي انعمل بعدها بينشال. منحفظلك نسخة من البيانات الحالية كملف قبل. متأكدة؟', 'Restoring puts everything back as it was in this backup, on every device; what was done after it is removed. A copy of the current data is saved as a file first. Continue?'))) return;
    try { const json = JSON.parse(await f.text());
      if (!(await saveCopy('before-restore'))) { alert(L('ما انعملت الاستعادة لأنو ما انحفظت نسخة من البيانات الحالية. ما تغيّر شي.', 'Not restored, because no copy of the current data was saved. Nothing was changed.')); return; }
      await importAll(json); }
    catch (e) { alert(L('ما انعملت الاستعادة، والبيانات ضلّت متل ما هي. الملف مش نسخة احتياطية كاملة من التطبيق.', 'Not restored, your data is unchanged. This file is not a complete backup from the app.') + '\n' + (e as Error).message); return; }
    await audit('restore', f.name); location.reload();
  }
  async function wipeSample() {
    if (!confirm(L('رح تنمسح كل البيانات (أصناف، مبيعات، زبائن…) وتبلّش من الصفر. المستخدمين والإعدادات بيضلوا. إذا المزامنة شغّالة، المسح بيوصل للأجهزة التانية كمان. متأكد؟', 'This deletes all data (items, sales, customers…) and starts fresh. Users and settings stay. If sync is on, the deletion reaches the other devices too. Continue?'))) return;
    await wipeData(); await audit('wipe', ''); await db.settings.delete('sample'); location.hash = 'home'; location.reload();
  }
  const help: Record<AIProvider, string> = {
    gemini: L('مجاني لحد معيّن. خود مفتاح من aistudio.google.com. متاح بسوريا حسب آخر الأخبار.', 'Free tier available. Get a key at aistudio.google.com.'),
    openai: L('مفتاح من platform.openai.com. انتبه: ممكن ما يكون مدعوم بسوريا. بتقدري تحطي عنوان أي خدمة متوافقة مع OpenAI.', 'Key from platform.openai.com, or any OpenAI-compatible endpoint (set Base URL).'),
    anthropic: L('مفتاح Claude من console.anthropic.com. انتبه: الخدمة ممكن ما تكون مدعومة بسوريا.', 'Claude key from console.anthropic.com. May not be available in every country.'),
    ollama: L('ذكاء اصطناعي محلي ومجاني على كمبيوتر الصيدلية بدون إنترنت. الخطوات بصفحة «كمبيوتر الصيدلية» (المزيد)، وهنيك بيتشغّل بكبسة. النموذج gemma4:e4b (أو jais3:7b، عربيتو أحلى بس أبطأ)، وبدو كمبيوتر 16 غيغا ذاكرة', 'Free local AI on the pharmacy PC, works offline. The steps are on the "The pharmacy PC" page (More), which also turns it on. The model is gemma4:e4b (or jais3:7b: nicer Arabic, slower); the PC needs 16 GB of memory'),
    none: L('الذكاء الاصطناعي متوقف.', 'AI is turned off.'),
  };

  return (
    <>
      <div className="head"><h1>{L('الإعدادات', 'Settings')}<Help id="settings" /></h1>{can('settings') && <button className="btn pri" onClick={doSave}>{L('حفظ', 'Save')}</button>}</div>
      {can('settings') && dirty && createPortal(<div className="save-float" data-tour="settings-save"><span>{L('في تعديلات ما انحفظت', 'Unsaved changes')} (<span className="num">{changedKeys.length}</span>)</span><button className="btn sm" onClick={() => setD(s)}>{L('تراجعي', 'Undo')}</button><button className="btn sm pri" onClick={doSave}>{L('حفظ', 'Save')}</button></div>, document.body)}
      {msg && <div className="alert g">{msg}</div>}
      <PageTabs tour="settings-tabs" value={tab} onPick={setTab} tabs={[['look', L('المظهر', 'Look')], ...(can('settings') ? [['pharmacy', L('الصيدلية', 'Pharmacy')], ['store', L('صفحة الزبائن', 'Customer page')]] as [SetTab, string][] : []), ['staff', can('settings') ? L('الموظفين', 'Staff') : L('رمزي', 'My PIN')], ['devices', L('الأجهزة', 'Devices')]]} />
      {tab === 'look' && <section className="card col" data-tour="settings-look"><h2>{L('الألوان والمظهر', 'Colours & look')}</h2>
        <div data-tour="settings-looks"><LookPicker onPicked={(look) => setD((o) => ({ ...o, look }))} /></div>
        <span className="small muted">{L(...LOOKS.find((l) => l.k === s.look)!.hint)}. {L('الشكل بيتغيّر فوراً وعلى هالجهاز بس.', 'The look changes at once, on this device only.')}</span>
        <ZoomPick onPicked={(zoom) => setD((o) => ({ ...o, zoom }))} />
        {can('settings') && <>
        {s.look !== 'classic' ? <span className="small muted">{L('هالشكل إلو ألوانو. لتختاري لون أو فاتح/غامق ارجعي لـ «الأساسي».', 'This look has its own colours. To choose a colour or light/dark, go back to Classic.')}</span> : <>
        <Swatches label={L('لون التطبيق', 'App colour')} value={d.theme} onPick={(k) => { set({ theme: k }); document.documentElement.dataset.theme = k; }} />
        <div className="form">
          <Field label={L('فاتح أو غامق (هالجهاز)', 'Light or dark (this device)')}><select className="in" value={d.scheme} onChange={(e) => { const v = e.target.value as 'auto' | 'light' | 'dark'; set({ scheme: v }); document.documentElement.dataset.scheme = v; }}><option value="auto">{L('حسب التلفون', 'Follow the device')}</option><option value="light">{L('فاتح', 'Light')}</option><option value="dark">{L('غامق', 'Dark')}</option></select></Field>
        </div></>}
        <span className="small muted">{L('اللون والفاتح والغامق لهالجهاز بس، وكل جهاز بيختار لحالو. لون صفحة الزبائن بتبويب «صفحة الزبائن».', 'Colour and light/dark are for this device only; each device picks its own. The customer page has its own colour, in the Customer page tab.')}</span>
        </>}
      </section>}
      {tab === 'pharmacy' && can('settings') && <>
      <section className="card col"><h2>{L('الصيدلية', 'Pharmacy')}</h2>
        <div className="form">
          <Field label={L('اسم الصيدلية', 'Pharmacy name')}><input className="in" value={d.pharmacyName} onChange={(e) => set({ pharmacyName: e.target.value })} /></Field>
          <Field label={L('العنوان', 'Address')}><input className="in" value={d.address} onChange={(e) => set({ address: e.target.value })} /></Field>
          <Field label={L('الهاتف', 'Phone')}><input className="in" dir="ltr" value={d.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label={L('سطر آخر الفاتورة', 'Receipt footer')}><input className="in" value={d.receiptFooter} onChange={(e) => set({ receiptFooter: e.target.value })} /></Field>
          <Field label={L('نبّهني قبل انتهاء الصلاحية بـ (يوم)', 'Warn before expiry (days)')}><AmountInput int placeholder="0" value={d.expiryWarnDays} onValue={(n) => set({ expiryWarnDays: n })} /></Field>
          <Field label={L('ذكّر قبل ما يخلص الدواء بـ (يوم)', 'Refill reminder: days before it runs out')}><AmountInput int placeholder="0" value={d.refillDaysBefore} onValue={(n) => set({ refillDaysBefore: n })} /></Field>
          <Field label={L('رسالة تذكير الدواء (واتساب)', 'Refill reminder message (WhatsApp)')} wide><textarea className="in" value={d.refillMsg} onChange={(e) => set({ refillMsg: e.target.value })} /><span className="small muted">{L('{name} اسم الزبون · {med} الدواء · {pharmacy} اسم الصيدلية · {date} تاريخ ما بيخلص', '{name} customer · {med} medicine · {pharmacy} pharmacy · {date} run-out date')}</span></Field>
          <Field label={L('قفل تلقائي بعد (دقيقة، 0 = أبداً)', 'Auto-lock after (min, 0 = never)')}><AmountInput int placeholder="0" value={d.autoLockMin} onValue={(n) => set({ autoLockMin: n })} /></Field>
          <Field label={L('المؤثرات (زجاج وحركة) على هالجهاز', 'Effects (glass & motion) on this device')}><select className="in" value={d.effects} onChange={(e) => set({ effects: e.target.value as 'auto' | 'on' | 'off' })}><option value="auto">{L('تلقائي (بتنطفي عالأجهزة الضعيفة)', 'Automatic (off on weak devices)')}</option><option value="on">{L('شغّالة', 'On')}</option><option value="off">{L('مطفية (أسرع)', 'Off (fastest)')}</option></select></Field>
        </div></section>
      <section className="card col" data-tour="settings-lang"><h2>{L('اللغة والعملة', 'Language & currency')}<Help id="settings.lang" /></h2>
        <div className="form">
          <Field label={L('اللغة', 'Language')}><select className="in" value={d.lang} onChange={(e) => set({ lang: e.target.value })}>{LANG_CHOICES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></Field>
          <Field label={L('العملة', 'Currency')}><select className="in" value={CURRENCY_PRESETS.some((c) => c.code === d.currency.code) ? d.currency.code : 'custom'} onChange={(e) => { const p = CURRENCY_PRESETS.find((c) => c.code === e.target.value); set({ currency: p || { ...d.currency, code: 'XXX' } }); }}>
            {CURRENCY_PRESETS.map((c) => <option key={c.code} value={c.code}>{c.code} ({c.symbol})</option>)}<option value="custom">{L('عملة أخرى', 'Other')}</option></select></Field>
          <Field label={L('رمز العملة', 'Symbol')}><input className="in" value={d.currency.symbol} onChange={(e) => set({ currency: { ...d.currency, symbol: e.target.value } })} /></Field>
          <Field label={L('خانات بعد الفاصلة', 'Decimals')}><select className="in" value={d.currency.decimals} onChange={(e) => set({ currency: { ...d.currency, decimals: Number(e.target.value) } })}>{[0, 1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select></Field>
          <label className="check"><input type="checkbox" checked={d.currency.symbolAfter} onChange={(e) => set({ currency: { ...d.currency, symbolAfter: e.target.checked } })} />{L('الرمز بعد الرقم', 'Symbol after the number')}</label>
        </div>
        <div className="small muted">{L('تغيير العملة بيغيّر طريقة العرض بس. إذا بدك تحوّلي الأرقام نفسها (مثلاً حذف صفرين من الليرة = ضرب بـ 0.01) استعملي هاد:', 'Changing currency only changes display. To convert the stored amounts themselves (e.g. ×0.01 after removing two zeros), use this:')}</div>
        <ConvertBox dirty={dirty} decimals={s.currency.decimals} onDone={async () => { const v = ((await db.shared.get('app'))?.value || {}) as Partial<AppSettings>; const n = { ...d, loyalty: v.loyalty || d.loyalty, store: { ...d.store, ...v.store } }; setD(n); void publishStore(n).then(setPub); }} />
      </section>
      <section className="card col" data-tour="wallet-qr"><h2>{L('الدفع بالمحفظة (QR)', 'Wallet payments (QR)')}<Help id="settings.qr" /></h2>
        <div className="small muted">{L('صوّري أو نزّلي صورة رمز QR تبع محفظة الصيدلية من تطبيق المحفظة. لما تختاري هالمحفظة بالبيع، بيطلع الرمز عالشاشة والزبون بيمسحو ويدفع.', 'Add a picture of the pharmacy wallet\'s QR code from the wallet app. When you choose that wallet at the till, the code shows on screen for the customer to scan.')}</div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          {(['shamcash', 'syriatel', 'mtn'] as const).map((w) => (
            <div key={w} className="col" style={{ gap: 6, alignItems: 'center' }}>
              <b className="small">{payLabel(w, L)}</b>
              {d.walletQR?.[w] ? <img src={d.walletQR[w]} alt="" style={{ width: 110, height: 110, objectFit: 'contain', background: '#fff', borderRadius: 10, border: '1px solid var(--line)' }} /> : <div className="muted small" style={{ width: 110, height: 110, display: 'grid', placeItems: 'center', border: '1px dashed var(--line)', borderRadius: 10 }}>QR</div>}
              <div className="row" style={{ gap: 4 }}>
                <label className="btn sm"><Icon n="camera" />{d.walletQR?.[w] ? L('غيّر', 'Change') : L('حط', 'Add')}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ walletQR: { ...d.walletQR, [w]: await imageToDataURL(f, 720, 0.92) } }); e.target.value = ''; }} /></label>
                {d.walletQR?.[w] && <button className="btn sm ghost" onClick={() => { const n = { ...d.walletQR }; delete n[w]; set({ walletQR: n }); }}>{L('شيل', 'Remove')}</button>}
              </div>
            </div>))}
        </div>
      </section>
      <section className="card col"><h2>{L('نقاط الولاء', 'Loyalty points')}</h2>
        <div className="small muted">{L('الزبون المسجّل بالفاتورة بيكسب نقاط على المبلغ المدفوع، وبيصرفها خصم بفاتورة جاية.', 'Customers on the invoice earn points on what they pay and spend them as a discount later.')}</div>
        <div className="form">
          <label className="check"><input type="checkbox" checked={d.loyalty.enabled} onChange={(e) => set({ loyalty: { ...d.loyalty, enabled: e.target.checked } })} />{L('شغّل نقاط الولاء', 'Enable loyalty points')}</label>
          <Field label={L('نقطة وحدة عن كل (مبلغ مدفوع)', '1 point for every (amount paid)')}><AmountInput blank={1} placeholder="0" value={d.loyalty.earnPer} onValue={(n) => set({ loyalty: { ...d.loyalty, earnPer: n || 1 } })} /></Field>
          <Field label={L('قيمة النقطة', 'Value of 1 point')}><AmountInput placeholder="0" value={d.loyalty.pointValue} onValue={(n) => set({ loyalty: { ...d.loyalty, pointValue: n } })} /></Field>
          <Field label={L('أقل عدد نقاط للصرف', 'Minimum points to redeem')}><AmountInput int placeholder="0" value={d.loyalty.minRedeem} onValue={(n) => set({ loyalty: { ...d.loyalty, minRedeem: n } })} /></Field>
        </div>
        <div className="small muted">{L('مثال: نقطة عن كل ١٠٠، وقيمة النقطة ١ = يعني الزبون بيرجعلو ١٪ من مشترياته.', 'Example: 1 point per 100 and a point worth 1 = customers get 1% back.')}</div>
      </section>
      <section className="card col"><h2>{L('ملاحظات التجربة', 'Test notes')}</h2>
        <div className="form">
          <label className="check"><input type="checkbox" checked={d.feedbackButton} onChange={(e) => set({ feedbackButton: e.target.checked })} />{L('أظهر زر الملاحظات بكل الصفحات', 'Show the notes button on every page')}</label>
          <Field label={L('رقم واتساب اللي بتوصلو الملاحظات', 'WhatsApp number that receives notes')}><input className="in" dir="ltr" inputMode="tel" placeholder="+49…" value={d.feedbackPhone} onChange={(e) => set({ feedbackPhone: e.target.value })} /></Field>
        </div>
      </section>
      </>}
      {tab === 'store' && can('settings') && <section className="card col" data-tour="settings-store"><h2>{L('صفحة الزبائن', 'Customer page')}<Help id="settings.store" /></h2>
        <p className="small muted" style={{ margin: 0 }}>{L('صفحة حلوة للمرضى فيها اسم الصيدلية وعنوانها وتلفونها وأوقات الدوام والخدمات، مع أزرار اتصل وواتساب والموقع. بتفتح على أي تلفون بدون تسجيل دخول. الرابط ثابت: لما تحفظي أي تغيير، الصفحة بتتحدّث لحالها وما في داعي تبعتيه من جديد.', 'A page for patients with your name, address, phone, hours and services, plus Call / WhatsApp / Directions. It opens on any phone without login. The link stays the same: when you save a change the page updates by itself, so there is no need to send it again.')}</p>
        <div className="col" style={{ gap: 6 }} data-tour="settings-store-colour"><b className="small">{L('لون صفحة الزبائن', 'Customer page colour')}</b>
          <Swatches label={L('لون صفحة الزبائن', 'Customer page colour')} value={d.store.theme || 'green'} onPick={(k) => set({ store: { ...d.store, theme: k } })} /></div>
        <div className="form">
          <Field label={L('عنّا (كم سطر)', 'About (a few lines)')} wide><textarea className="in" value={d.store.about} onChange={(e) => set({ store: { ...d.store, about: e.target.value } })} /></Field>
          <Field label={L('بتفتح الساعة', 'Opens at')}><input className="in" type="time" value={d.store.opens} onChange={(e) => set({ store: { ...d.store, opens: e.target.value } })} /></Field>
          <Field label={L('بتسكّر الساعة', 'Closes at')}><input className="in" type="time" value={d.store.closes} onChange={(e) => set({ store: { ...d.store, closes: e.target.value } })} /><span className="small muted">{L('نفس ساعة الفتح = 24 ساعة', 'Same as opening = 24 hours')}</span></Field>
          <Field label={L('يوم العطلة', 'Day off')}><select className="in" value={d.store.closedDay} onChange={(e) => set({ store: { ...d.store, closedDay: Number(e.target.value) } })}><option value={-1}>{L('ما في عطلة', 'None')}</option>{[L('الأحد', 'Sunday'), L('الاثنين', 'Monday'), L('الثلاثاء', 'Tuesday'), L('الأربعاء', 'Wednesday'), L('الخميس', 'Thursday'), L('الجمعة', 'Friday'), L('السبت', 'Saturday')].map((x, i) => <option key={i} value={i}>{x}</option>)}</select></Field>
          <Field label={L('ملاحظة عن الدوام', 'Hours note')}><input className="in" placeholder={L('مثلاً: مناوبة ليلية كل خميس', 'e.g. night duty every Thursday')} value={d.store.hoursNote} onChange={(e) => set({ store: { ...d.store, hoursNote: e.target.value } })} /></Field>
          <DutyNights list={d.store.duty || []} closedDay={d.store.closedDay} opens={d.store.opens} onChange={(duty) => set({ store: { ...d.store, duty } })} />
          <Field label={L('رقم واتساب (إذا غير التلفون)', 'WhatsApp number (if not the phone)')}><input className="in" dir="ltr" inputMode="tel" value={d.store.whatsapp} onChange={(e) => set({ store: { ...d.store, whatsapp: e.target.value } })} /></Field>
          <Field label={L('رابط الموقع على الخريطة', 'Map link')} wide><input className="in" dir="ltr" placeholder="https://maps.app.goo.gl/…" value={d.store.mapUrl} onChange={(e) => set({ store: { ...d.store, mapUrl: e.target.value } })} /><span className="small muted">{L('من خرائط Google: شارك › انسخ الرابط. الخريطة بصفحة الزبائن بتطلع عند هالنقطة بالزبط. إذا فاضي، منفتّش عالعنوان.', 'From Google Maps: Share › Copy link. The map on the customer page shows exactly this point. If empty, the address is searched.')}</span></Field>
          <Field label={L('توصيل للبيت', 'Home delivery')} wide><div className="row" style={{ gap: 16 }} data-tour="settings-delivery">
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={!!d.store.deliveryOn} onChange={(e) => set({ store: { ...d.store, deliveryOn: e.target.checked } })} />{L('الزبون بيقدر يطلب توصيل من صفحة الزبائن', 'Customers can ask for delivery on the customer page')}</label>
            {d.store.deliveryOn && <label className="row" style={{ gap: 6 }}>{L('أجرة التوصيل', 'Delivery fee')}<AmountInput style={{ width: 120 }} placeholder="0" value={d.store.deliveryFee ?? 0} onValue={(n) => set({ store: { ...d.store, deliveryFee: n } })} /><span className="small muted">{L('0 = ببلاش', '0 = free')}</span></label>}
          </div></Field>
          <Field label={L('الخدمات (كل خدمة بسطر)', 'Services (one per line)')} wide><textarea className="in" rows={4} value={d.store.services} onChange={(e) => set({ store: { ...d.store, services: e.target.value } })} /></Field>
          <Field label={L('الأدوية بالصفحة', 'Medicines on the page')} wide><div className="row" style={{ gap: 16 }}>
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={d.store.showProducts !== false} onChange={(e) => set({ store: { ...d.store, showProducts: e.target.checked } })} />{L('اعرض الأدوية (بحث وسلة وطلب على واتساب)', 'Show medicines (search, basket, WhatsApp order)')}</label>
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={d.store.showPrices !== false} onChange={(e) => set({ store: { ...d.store, showPrices: e.target.checked } })} />{L('اعرض الأسعار', 'Show prices')}</label>
          </div><span className="small muted">{L('الصفحة بتاخد الأدوية والأسعار والتوفّر وقت ما تنزّل ملف الصفحة. نزّلو من جديد كل فترة مشان يضل محدّث.', 'The page takes medicines, prices and availability when you download the page file. Download it again now and then to keep it current.')}</span></Field>
          <Field label={L('صورة الصيدلية من برّا', 'Photo of the pharmacy (outside)')} wide><div className="row" style={{ gap: 10 }}>
            {d.store.shopPhoto && <img src={d.store.shopPhoto} alt="" style={{ width: 120, height: 72, objectFit: 'cover', borderRadius: 10 }} />}
            <label className="btn sm"><Icon n="camera" />{d.store.shopPhoto ? L('غيّر الصورة', 'Change photo') : L('حط صورة', 'Add photo')}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ store: { ...d.store, shopPhoto: await imageToDataURL(f, 1400, 0.76) } }); }} /></label>
            {d.store.shopPhoto && <button type="button" className="btn sm ghost" onClick={() => set({ store: { ...d.store, shopPhoto: undefined } })}>{L('شيل', 'Remove')}</button>}
          </div><span className="small muted">{L('صورة عرضية للواجهة. لحد ما تجهز، الصفحة بتطلع بالتصميم الأخضر.', 'A landscape photo of the front. Until then the page uses the green design.')}</span></Field>
          <Field label={L('صورة الصيدلانية', 'Pharmacist photo')} wide><div className="row" style={{ gap: 10 }} data-tour="owner-photo">
            {d.store.ownerPhoto && <img src={d.store.ownerPhoto} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: '50%' }} />}
            {d.store.ownerCut && <img src={d.store.ownerCut} alt={L('بلا خلفية', 'Background removed')} title={L('هيك بتطلع بصفحة الزبائن', 'This is how it shows on the customer page')} style={{ height: 72, background: 'var(--green)', borderRadius: 12, padding: '4px 6px 0' }} />}
            <label className="btn sm"><Icon n="camera" />{d.store.ownerPhoto ? L('غيّر', 'Change') : L('حط صورة', 'Add photo')}<input type="file" accept="image/*" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const photo = await imageToDataURL(f, 480, 0.8);
              setD((o) => ({ ...o, store: { ...o.store, ownerPhoto: photo, ownerCut: undefined } }));
              // Basel: a new photo gets the same treatment as the default one (background removed, cut like it) by itself
              setCutting(true);
              try {
                const big = await imageToDataURL(f, 2000, 0.92);
                const cut = await markBusy(import('../cutout').then((m) => m.cutPerson(big)));
                setD((o) => (o.store.ownerPhoto === photo ? { ...o, store: { ...o.store, ownerCut: cut || '' } } : o));
                if (!cut) alert(L('ما قدرنا نشيل الخلفية من هالصورة، فرح تطلع بإطار. جرّبي صورة إنتي فيها واضحة وواقفة.', 'Could not remove the background; the photo will show in a frame. Try a clear photo of you standing.'));
              } catch { setD((o) => (o.store.ownerPhoto === photo ? { ...o, store: { ...o.store, ownerCut: '' } } : o)); }
              setCutting(false);
            }} /></label>
            {d.store.ownerPhoto && <button type="button" className="btn sm ghost" onClick={() => set({ store: { ...d.store, ownerPhoto: undefined, ownerCut: undefined } })}>{L('شيل', 'Remove')}</button>}
            {cutting && <span className="small muted"><span className="spin" /> {L('عم نشيل الخلفية…', 'Removing the background…')}</span>}
          </div><span className="small muted">{L('الخلفية بتنشال لحالها، والصورة بتطلع بصفحة الزبائن واقفة قدّام رفوف الصيدلية. صورة إنتي واقفة فيها (من الراس للركب) بتطلع أحلى شي. لا تنسي تكبسي حفظ.', 'The background is removed by itself and you appear standing in front of the pharmacy shelves on the customer page. A standing photo (head to knees) looks best. Remember to save.')}</span></Field>
          <Field label={L('اسم الصيدلانية', 'Pharmacist name')}><input className="in" value={d.store.ownerName || ''} onChange={(e) => set({ store: { ...d.store, ownerName: e.target.value } })} /></Field>
          <Field label={L('الصفة', 'Title')}><input className="in" value={d.store.ownerTitle || ''} onChange={(e) => set({ store: { ...d.store, ownerTitle: e.target.value } })} /></Field>
          <Field label={L('كلمة قصيرة منها (اختياري)', 'A short line from her (optional)')} wide><input className="in" value={d.store.ownerNote || ''} onChange={(e) => set({ store: { ...d.store, ownerNote: e.target.value } })} /></Field>
        </div>
        <div className="row">
          <button className="btn pri" onClick={async () => { const w = window.open('', '_blank'); try { localStorage.setItem('storePreview', JSON.stringify(await fullCard())); } catch { /* full */ } if (w) { w.location.href = new URL('store.html#preview', location.href.split('#')[0]).href; return; } window.open(new URL('store.html#preview', location.href.split('#')[0]).href, '_blank'); }}>{L('افتح الصفحة', 'Open the page')}</button>
          <button className="btn" disabled={!pageUrl} onClick={async () => { try { if (navigator.share) await navigator.share({ title: d.pharmacyName, url: pageUrl }); else { await navigator.clipboard.writeText(pageUrl); alert(L('انتسخ الرابط', 'Link copied')); } } catch { /* cancelled */ } }}><Icon n="send" />{L('شارك الرابط', 'Share the link')}</button>
          <button className="btn ghost" disabled={!pageUrl} onClick={async () => { try { await navigator.clipboard.writeText(pageUrl); alert(L('انتسخ الرابط', 'Link copied')); } catch { prompt(L('انسخ الرابط:', 'Copy the link:'), pageUrl); } }}>{L('انسخ', 'Copy')}</button>
          <button className="btn ghost" onClick={publishNow}>{L('حدّث الصفحة هلق', 'Update the page now')}</button>
        </div>
        <div className="alert small" style={{ lineHeight: 1.9 }} data-tour="settings-store-link">
          <b>{L('رابط صفحتك:', 'Your page link:')}</b> {pageUrl ? <span dir="ltr" className="num" style={{ wordBreak: 'break-all' }}>{pageUrl}</span> : <span className="muted">{L('بيجهز بعد أول نشر', 'ready after the first publish')}</span>}<br />
          {pub?.error === '…' ? L('عم ننشر…', 'Publishing…') : pub?.ok ? <span style={{ color: 'var(--green)' }}>{L('الصفحة محدّثة ✓', 'Page is up to date ✓')}</span> : pub?.error ? <span style={{ color: 'var(--red)' }}>{pub.error === 'no server' ? L('هالنسخة ما فيها نشر تلقائي (سيرفر الصيدلية): نزّل الملف وحطّو جنب الصفحة.', 'No auto-publish here (pharmacy server): download the file and put it next to the page.') : L('ما زبط النشر هلق، رح نرجع نجرّب لحالنا.', 'Publishing failed, it will retry by itself.')}</span> : null}<br />
          {L('التطبيق بينشر الصفحة لحالو: الأسعار والتوفّر والصور والمعلومات بتتحدّث كل ما يتغيّر شي (كل ١٠ دقايق وبعد كل حفظ)، والطلبات اللي بيبعتها الزبائن بتوصل للوصفات. ما في شي تنزّلو أو ترفعو.', 'The app publishes the page itself: prices, stock, photos and info update whenever something changes (every 10 minutes and after each save), and customer orders reach Prescriptions. Nothing to download or upload.')}
          <br /><button className="linkbtn small" onClick={async () => downloadText('store.json', JSON.stringify(await fullCard()), 'application/json')}>{L('لسيرفر الصيدلية بس: نزّل store.json', 'Pharmacy server only: download store.json')}</button>
        </div>
      </section>}
      {tab === 'staff' && <><OwnPin user={user} />{can('settings') && <Users />}</>}
      {tab === 'devices' && <>
      {/* Basel: AI keys and the computer/server (sync) settings are for the admin only, not the pharmacy's owner */}
      {can('system') && <section className="card col" data-tour="settings-ai"><h2>{L('الذكاء الاصطناعي', 'AI')}<Help id="settings.ai" /></h2>
        <div className="form">
          <Field label={L('المزوّد', 'Provider')}><select className="in" value={d.ai.provider} onChange={(e) => { const p = e.target.value as AIProvider; setAI({ provider: p, model: DEFAULT_MODELS[p], baseUrl: p === 'ollama' ? 'http://localhost:11434' : '' }); }}>
            <option value="gemini">Google Gemini</option><option value="ollama">{L('Ollama (محلي بدون إنترنت)', 'Ollama (local, offline)')}</option><option value="openai">OpenAI / {L('متوافق', 'compatible')}</option><option value="anthropic">Anthropic Claude</option><option value="none">{L('إيقاف', 'Off')}</option></select></Field>
          {d.ai.provider !== 'none' && <>
            {d.ai.provider !== 'ollama' && <Field label={L('المفتاح (API key)', 'API key')}><input className="in" dir="ltr" type="password" autoComplete="off" value={d.ai.apiKey} onChange={(e) => setAI({ apiKey: e.target.value })} /></Field>}
            <Field label={L('النموذج', 'Model')}><input className="in" dir="ltr" list="ai-models" value={d.ai.model} onChange={(e) => setAI({ model: e.target.value })} />
              <datalist id="ai-models">{({ gemini: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash'], openai: ['gpt-4.1-mini'], anthropic: ['claude-sonnet-5-5', 'claude-haiku-5-5'], ollama: ['gemma4:e4b', 'jais3:7b'], none: [] } as Record<string, string[]>)[d.ai.provider].map((m) => <option key={m} value={m} />)}</datalist>
              {d.ai.provider === 'gemini' && <span className="small muted">{L('الأسرع والأرخص: gemini-3.5-flash-lite. لقراءة وصفات بخط صعب جرّب gemini-3.5-flash.', 'Fastest and cheapest: gemini-3.5-flash-lite. For hard-to-read prescriptions try gemini-3.5-flash.')}</span>}</Field>
            <Field label={L('العنوان (اختياري)', 'Base URL (optional)')}><input className="in" dir="ltr" placeholder={d.ai.provider === 'ollama' ? 'http://192.168.1.10:11434' : ''} value={d.ai.baseUrl} onChange={(e) => setAI({ baseUrl: e.target.value })} /></Field>
          </>}
        </div>
        <div className="small muted">{help[d.ai.provider]}</div>
        <div className="small muted">{L('المفتاح بينحفظ على هالجهاز بس، والطلبات بتروح مباشرة من الجهاز للمزوّد. ما في سيرفر وسيط.', 'The key stays on this device; requests go straight from the device to the provider. No middle server.')}</div>
        <div className="row"><button className="btn" onClick={testAI}><Icon n="spark" />{L('جرّب الاتصال', 'Test connection')}</button><span className="small" style={{ whiteSpace: 'pre-wrap' }}>{test === '…' ? <span className="spin" /> : test}</span></div>
        <div className="small muted">{L('اضغط حفظ بعد ما تجرب.', 'Press Save after testing.')}</div>
      </section>}
      {can('system') && <SyncSection />}
      <NotifySection />
      <section className="card col"><h2>{L('تثبيت التطبيق', 'Install the app')}<Help id="settings.install" /></h2>
        {isInstalled() ? <div className="alert g small">{L('التطبيق مثبّت على هالجهاز.', 'The app is installed on this device.')}</div> : <InstallButton />}
        {btAvailable() && <BtPrinter />}
        {!inNativeApp() && <div className="col small" style={{ gap: 6 }} data-tour="settings-apk"><b>{L('تطبيقات الأندرويد', 'Android apps')}</b>
          <span className="row" style={{ gap: 8 }}><a className="btn sm" href={APK_URL}><Icon n="download" />{L('تطبيق الصيدلية (للموظفين)', 'Pharmacy app (staff)')}</a><a className="btn sm" href={STORE_APK_URL}><Icon n="download" />{L('تطبيق الزبائن', 'Customers app')}</a></span>
          <span className="muted">{L('التطبيقين بيفتحوا الموقع نفسو، فالتحديثات بتوصل لحالها. بعد التنزيل افتحي الملف واسمحي بالتثبيت.', 'Both apps open the site itself, so updates arrive by themselves. After downloading, open the file and allow installing.')}</span></div>}
      </section>
      {can('settings') && <>
      <section className="card col" data-tour="settings-backup"><h2>{L('النسخ الاحتياطي', 'Backup')}<Help id="settings.backup" /></h2>
        <div className="small muted">{L('كل البيانات محفوظة على هالجهاز. خود نسخة كل يوم وحطها على فلاشة أو ابعتها لحالك، وبتقدري تفتحيها على جهاز تاني.', 'All data lives on this device. Take a backup daily and keep it on a USB stick or send it to yourself; you can open it on another device.')}</div>
        <div className="row"><button className="btn pri" onClick={backup}><Icon n="download" />{L('نزّل نسخة احتياطية', 'Download backup')}</button>
          <label className="btn"><Icon n="upload" />{L('استعادة من نسخة', 'Restore backup')}<input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} /></label></div>
      </section>
      <DocsSection />
      <section className="card col"><h2>{L('البداية من الصفر', 'Start fresh')}</h2>
        <div className="small muted">{L('امسح البيانات التجريبية (أو كل البيانات) قبل ما تبلّش شغل حقيقي.', 'Delete the sample data (or all data) before real use.')}</div>
        <div className="row">
          <button className="btn danger" onClick={wipeSample}><Icon n="trash" />{L('امسح كل البيانات', 'Delete all data')}</button>
          <button className="btn" onClick={async () => {
            if ((await db.items.count()) > 0) { setMsg(L('في أصناف مسجّلة. البيانات التجريبية بتنعبّى بس إذا ما في ولا صنف، فامسح البيانات أول.', 'Items already exist. Sample data only loads into an empty pharmacy; delete all data first.')); return; }
            await loadSample(); setMsg(L('انعبّت البيانات التجريبية', 'Sample data loaded')); location.hash = 'home';
          }}>{L('عبّي بيانات تجريبية', 'Load sample data')}</button>
        </div>
      </section>
      </>}
      </>}
    </>
  );
}

/** Multiply every stored amount by one number (src/convert.ts): shows what will change, then does it once for all devices. */
function Swatches({ label, value, onPick }: { label: string; value: AppSettings['theme']; onPick: (k: AppSettings['theme']) => void }) {
  const { L } = useSettings();
  return <div className="theme-swatches" role="radiogroup" aria-label={label}>
    {THEME_COLORS.map(([k, n, c]) => <button key={k} type="button" role="radio" aria-checked={value === k} className={'theme-sw' + (value === k ? ' on' : '')} onClick={() => onPick(k)}><i style={{ background: c }} />{L(n[0], n[1])}</button>)}
  </div>;
}

function ConvertBox({ dirty, decimals, onDone }: { dirty: boolean; decimals: number; onDone: () => Promise<void> }) {
  const { L } = useSettings();
  const [factor, setFactor] = useState(''); const [view, setView] = useState<ConvertPreview | null>(null);
  const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false); const [busy, once] = useOnce();
  const last = useLiveQuery(async () => (await db.shared.get('convert'))?.value as ConvertMark | undefined, []);
  const f = readAmount(factor), dec = Math.max(2, decimals);
  const open = () => once(async () => {
    setMsg(''); setOk(false);
    if (!(f > 0) || f === 1) return setMsg(L('اكتبي الرقم اللي بدك تضربي فيه، مثلاً 0.01', 'Enter the number to multiply by, e.g. 0.01'));
    if (dirty) return setMsg(L('في تعديلات ما انحفظت بالإعدادات. احفظيها أو تراجعي عنها أول.', 'There are unsaved settings. Save or undo them first.'));
    setView(await previewConvert(f, dec));
  });
  const run = () => once(async () => {
    setMsg('');
    try { await markBusy(convertMoney(f, dec, view!.lastAt)); await onDone(); setView(null); setFactor(''); setOk(true); }
    catch (e) { setMsg(L(...convertError((e as Error).message))); }
  });
  const from = (x: [number, number]) => <span className="row" style={{ gap: 6, flexWrap: 'nowrap', justifyContent: 'flex-end' }}><Money v={x[0]} /><span aria-hidden="true">{L('←', '→')}</span><b><Money v={x[1]} /></b></span>;
  return (
    <div className="col" data-tour="settings-convert" style={{ gap: 8 }}>
      <div className="row" style={{ alignItems: 'flex-end' }}><Field label={L('اضربي كل المبالغ بـ', 'Multiply all amounts by')}><input className="in" dir="ltr" inputMode="decimal" placeholder="0.01" value={factor} onChange={(e) => setFactor(typeAmount(e.target.value, factor))} style={{ width: 140 }} /></Field><button className="btn" disabled={busy} onClick={open}>{L('شوفي شو رح يتغيّر', 'Show what will change')}</button></div>
      {last?.done && <span className="small muted">{L('آخر تحويل: ', 'Last conversion: ')}<span className="num">× {last.factor}</span> · <span className="num">{new Date(last.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span></span>}
      {!view && msg && <div className="alert small">{msg}</div>}
      {ok && <div className="alert g small">{L('تم التحويل، ورح يوصل لكل الأجهزة. نزلت نسخة من البيانات القديمة كملف: احتفظي فيها.', 'Converted, and it will reach every device. A copy of the data from before was saved as a file: keep it.')}</div>}
      {view && <Modal title={L('تحويل كل المبالغ', 'Convert all amounts')} onClose={() => !busy && setView(null)} footer={<><button className="btn" disabled={busy} onClick={() => setView(null)}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" data-tour="convert-go" disabled={busy} onClick={run}>{busy ? <span className="spin" /> : <>{L('حوّلي الكل', 'Convert everything')} <span className="num">× {f}</span></>}</button></>}>
        {last?.done && <div className="alert r small">{L('انعمل تحويل قبل هاد: ', 'A conversion was already done: ')}<span className="num">× {last.factor}</span> · <span className="num">{new Date(last.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span>. {L('إذا كملتي، المبالغ بتنضرب مرة تانية.', 'If you continue, the amounts are multiplied once more.')}</div>}
        <table className="tbl"><tbody>
          {view.sample && <tr><td>{L('مثال: ', 'Example: ')}{view.sample.name}</td><td>{from(view.sample.price)}</td></tr>}
          <tr><td>{L('ديون الزبائن', 'Customer debts')}</td><td>{from(view.customers)}</td></tr>
          <tr><td>{L('اللي علينا للموردين', 'Owed to suppliers')}</td><td>{from(view.suppliers)}</td></tr>
          <tr><td>{L('اللي على شركات التأمين', 'Owed by insurers')}</td><td>{from(view.insurers)}</td></tr>
          <tr><td>{L('كل المبيعات المسجّلة', 'All recorded sales')}</td><td>{from(view.sales)}</td></tr>
        </tbody></table>
        <div className="small">{L('رح يتغيّر:', 'What changes:')} <span className="num">{view.items}</span> {L('دوا (سعرو وسعرو الرسمي)', 'medicines (price and official price)')}، <span className="num">{view.batches}</span> {L('دفعة (الكلفة)', 'batches (cost)')}، <span className="num">{view.refs}</span> {L('سطر بدليل الأدوية', 'drug reference rows')}، <span className="num">{view.records}</span> {L('فاتورة ودفعة ومصروف ووردية وتبديل، وأجرة التوصيل وقيمة نقاط الولاء.', 'invoices, payments, expenses, shifts and exchanges, plus the delivery fee and the value of loyalty points.')}</div>
        {view.tiny > 0 && <div className="alert small"><span className="num">{view.tiny}</span> {L('دوا سعرو بيصير أقل من أصغر مبلغ، فمنخليه أصغر مبلغ. راجعي أسعارهن بعدها.', 'medicines would cost less than the smallest amount and get that amount. Check their prices afterwards.')}</div>}
        {decimals === 0 && f < 1 && <div className="alert small">{L('العملة هلق بلا كسور. إذا صار في كسور بالأسعار، خلّي «خانات بعد الفاصلة» 2 من فوق.', 'The currency shows no decimals now. If prices get fractions, set "Decimals" to 2 above.')}</div>}
        <div className="alert small">{L('قبل ما تكبسي: خلّي كل الأجهزة مفتوحة وعليها نت ومزامنة، وما حدا يبيع لحد ما يخلص. فاتورة بتنعمل على جهاز بلا نت بتضل بالمبلغ القديم.', 'Before you start: keep every device open, online and synced, and nobody sells until it is done. An invoice made on an offline device keeps the old amounts.')}</div>
        {msg && <div className="alert r small">{msg}</div>}
      </Modal>}
    </div>
  );
}

function OwnPin({ user }: { user: User }) {
  const { L } = useSettings();
  const [p1, setP1] = useState(''); const [p2, setP2] = useState(''); const [msg, setMsg] = useState('');
  async function go() {
    if (!/^\d{4,8}$/.test(p1)) return setMsg(L('الرمز لازم يكون من ٤ لـ ٨ أرقام', 'PIN must be 4–8 digits'));
    if (p1 !== p2) return setMsg(L('الرمزين مش متطابقين', 'PINs do not match'));
    await setPin(user, p1); setP1(''); setP2(''); setMsg(L('تغيّر الرمز', 'PIN changed'));
  }
  return (
    <section className="card col"><h2>{L('حسابي', 'My account')}: {user.name}</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Field label={L('رمز جديد', 'New PIN')}><input className="in" type="password" inputMode="numeric" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} style={{ width: 150 }} /></Field>
        <Field label={L('أعد الرمز', 'Repeat')}><input className="in" type="password" inputMode="numeric" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} style={{ width: 150 }} /></Field>
        <button className="btn" onClick={go}>{L('غيّر الرمز', 'Change PIN')}</button>
      </div>
      {msg && <div className="small">{msg}</div>}
    </section>
  );
}

function Users() {
  const { L } = useSettings();
  const { user: me } = useAuth();
  const users = useLiveQuery(() => db.users.orderBy('name').toArray(), []) || [];
  const [edit, setEdit] = useState<User | 'new' | null>(null);
  // invoices and sales per employee, this month (idea 9): returned invoices do not count
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const stats = useLiveQuery(async () => { const m = new Map<string, { n: number; total: number }>(); await db.sales.where('at').aboveOrEqual(month.getTime()).each((x) => { if (x.returned || !x.userId) return; const r = m.get(x.userId) || { n: 0, total: 0 }; r.n++; r.total += x.total; m.set(x.userId, r); }); return m; }, [month.getTime()]);
  return (
    <section className="card col" data-tour="settings-users">
      <div className="spread"><h2>{L('الموظفين والصلاحيات', 'Staff & permissions')}<Help id="settings.users" /></h2><button className="btn sm" onClick={() => setEdit('new')}><Icon n="plus" />{L('موظف', 'Staff')}</button></div>
      <span className="small muted">{L('جنب كل موظف: عدد فواتيرو ومجموع مبيعو من أول هالشهر (بلا المرتجع).', 'Beside each employee: invoices and sales since the start of this month (returns not counted).')}</span>
      <table className="tbl"><tbody>{users.map((u) => (
        <tr key={u.id} className="click" onClick={() => setEdit(u)}><td><b>{u.name}</b>{u.id === me.id && <span className="small muted"> ({L('أنت', 'you')})</span>}</td><td>{roleLabel(u.role, L)}</td><td data-tour="staff-stats" className="small">{stats?.get(u.id) ? <><span className="num">{stats.get(u.id)!.n}</span> {L('فاتورة', 'invoices')} · <Money v={stats.get(u.id)!.total} /></> : <span className="muted">{L('ما باع هالشهر', 'No sales this month')}</span>}</td><td>{!u.active && <span className="pill r">{L('موقوف', 'Disabled')}</span>}</td></tr>))}</tbody></table>
      <div className="small muted" style={{ lineHeight: 1.8 }}>
        <div><b>{L('المالك', 'Owner')}:</b> {L('كل شي.', 'Everything.')}</div>
        <div><b>{L('أدمن', 'Admin')}:</b> {L('كل شي متل المالك، وكمان إعدادات الذكاء الاصطناعي والمزامنة والسيرفر (للمطوّر).', 'Everything like the owner, plus AI, sync and server settings (for the developer).')}</div>
        <div><b>{L('صيدلي', 'Pharmacist')}:</b> {L('بيع، خصم، مرتجعات، تعديل الأصناف، الموردين، التقارير بدون أرباح، المساعد الذكي كامل.', 'Sell, discounts, returns, edit items, suppliers, reports without profit, full AI assistant.')}</div>
        <div><b>{L('كاشير', 'Cashier')}:</b> {L('بيع بدون خصم، الزبائن والدفعات، الوصفات، مساعد الصيدلي. ما بيشوف الأرباح ولا التقارير ولا الموردين.', 'Sell without discounts, customers and payments, prescriptions, pharmacist helper. No profit, reports or suppliers.')}</div>
      </div>
      {edit && <UserModal u={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function UserModal({ u, onClose }: { u: User | null; onClose: () => void }) {
  const { L } = useSettings();
  const { user: me } = useAuth();
  const [name, setName] = useState(u?.name || ''); const [role, setRole] = useState<Role>(u?.role || 'cashier');
  const [pin, setPinV] = useState(''); const [active, setActive] = useState(u?.active ?? true); const [gender, setGender] = useState<'' | 'f' | 'm'>(u?.gender || ''); const [err, setErr] = useState('');
  const owners = useLiveQuery(() => db.users.filter((x) => x.role === 'owner' && x.active).count(), []) || 0;
  async function save() {
    if (!name.trim()) return setErr(L('اكتب الاسم', 'Enter a name'));
    if ((!u || pin) && !/^\d{4,8}$/.test(pin)) return setErr(L('الرمز لازم يكون من ٤ لـ ٨ أرقام', 'PIN must be 4–8 digits'));
    if (u && u.role === 'owner' && (role !== 'owner' || !active) && owners <= 1) return setErr(L('لازم يضل مالك واحد عالأقل', 'At least one owner must remain'));
    if (!u) { const id = (await createUser(name.trim(), role, pin)).id; if (gender) await db.users.update(id, { gender }); }
    else { await db.users.update(u.id, { name: name.trim(), role, active, gender: gender || undefined }); if (pin) await setPin(u, pin); }
    audit('user', `${name.trim()} · ${role}${u && !active ? ' · disabled' : ''}${pin ? ' · PIN' : ''}`);
    onClose();
  }
  return (
    <Modal title={u ? u.name : L('موظف جديد', 'New staff member')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{L('إلغاء', 'Cancel')}</button><button className="btn pri" onClick={save}>{L('حفظ', 'Save')}</button></>}>
      <div className="form">
        <Field label={L('الاسم', 'Name')}><input className="in" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!isTouch} /></Field>
        <Field label={L('الدور', 'Role')}><select className="in" value={role} onChange={(e) => setRole(e.target.value as Role)}>{(['owner', 'admin', 'pharmacist', 'cashier'] as Role[]).map((r) => <option key={r} value={r}>{roleLabel(r, L)}</option>)}</select></Field>
        <Field label={L('كلام التطبيق مع هالموظف', 'The app speaks to them as')}><select className="in" data-tour="staff-talk" value={gender} onChange={(e) => setGender(e.target.value as '' | 'f' | 'm')}><option value="">{L('بيختار أول ما يفوت', 'They choose when they sign in')}</option><option value="m">{L('مذكّر', 'Masculine')}</option><option value="f">{L('مؤنّث', 'Feminine')}</option></select></Field>
        <Field label={u ? L('رمز جديد (اتركه فاضي إذا ما بدك تغيّره)', 'New PIN (leave empty to keep)') : L('رمز الدخول', 'PIN')}><input className="in" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPinV(e.target.value)} /></Field>
        {u && u.id !== me.id && <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />{L('الحساب فعّال', 'Account active')}</label>}
      </div>
      {err && <div className="alert r">{err}</div>}
    </Modal>
  );
}

function SyncSection() {
  const { L } = useSettings();
  const unlinked = useLiveQuery(async () => !!(await db.settings.get('unlinked'))?.value, []);
  const [c, setC] = useState<SyncConfig | null>(null);
  const [st, setSt] = useState<SyncState>({ status: 'off' });
  const [msg, setMsg] = useState(''); const [prefix, setPrefix] = useState('');
  useEffect(() => { getConfig().then(setC); db.settings.get('devicePrefix').then((r) => setPrefix((r?.value as string) || '')); return onSyncState(setSt); }, []);
  if (!c) return null;
  const set = (p: Partial<SyncConfig>) => setC({ ...c, ...p });
  async function test() { setMsg('…'); try { await testConnection(c!); setMsg('✓ ' + L('الاتصال شغّال والمفتاح صحيح', 'Connected and the key works')); } catch (e) { setMsg('⚠ ' + (e as Error).message); } }
  async function saveIt() { await db.settings.put({ key: 'devicePrefix', value: prefix.trim().toUpperCase().slice(0, 4) }); await saveConfig(c!); setMsg(L('انحفظ', 'Saved')); }
  const isCloud = !unlinked && !!c.url && c.url === cloudUrl() && c.key.length >= 16;
  const canCloud = siteCapable();
  return (
    <section className="card col"><h2>{L('المزامنة بين الأجهزة', 'Sync between devices')}<Help id="settings.sync" /></h2>
      {canCloud && <div className="alert col g" style={{ gap: 8 }} data-tour="sync-cloud">
        <b>{isCloud ? L('المزامنة السحابية شغّالة لحالها ✓', 'Cloud sync is on by itself ✓') : L('المزامنة السحابية', 'Cloud sync')}</b>
        <span className="small">{isCloud ? L('كل جهاز بيفتح الموقع وبيدخل باسمو ورمزو بيشوف نفس البيانات. كل جهاز بيضل يشتغل بدون نت، وبيزامن لما يرجع.', 'Every device that opens the site and signs in sees the same data, and keeps working offline.') : unlinked ? L('هالجهاز مفكوك عن السحابة: بياناتو عليه لحالو وما بتوصل لباقي الأجهزة.', 'This device is unlinked: its data stays on it and does not reach the other devices.') : L('بتشتغل لحالها أول ما يكون في نت.', 'Starts by itself when online.')}</span>
        <div className="row" style={{ gap: 8 }}>
          {unlinked && <button className="btn" onClick={async () => { await relinkSite(); location.reload(); }}>{L('اربطي هالجهاز بالسحابة من جديد', 'Link this device to the cloud again')}</button>}
          {isCloud && <button className="btn" onClick={() => syncNow()}>{L('زامن هلق', 'Sync now')}</button>}
          {isCloud && <button className="btn ghost sm" onClick={async () => { if (confirm(L('هالجهاز بيوقف مزامنة وبيضل بياناتو عليه لحالو، والموقع بيصير لأول جهاز تاني فيه بيانات بينفتح عليه. استعمليها بس إذا الجهاز الغلط صار هو الصيدلية. بترجعي تربطيه من نفس المكان. متأكدة؟', 'This device stops syncing and keeps its own data; the site goes to the next device with data that opens it. Only for when the wrong device became the pharmacy. You can link it again from the same place. Continue?'))) { await releaseSite(); location.reload(); } }}>{L('فكّي هالجهاز عن السحابة', 'Unlink this device from the cloud')}</button>}
        </div>
      </div>}
      <details open={!canCloud || (!!c.url && !isCloud)}><summary className="small">{L('أو سيرفر على كمبيوتر الصيدلية (PocketBase)', 'Or a server on the pharmacy PC (PocketBase)')}</summary>
      <div className="small muted" style={{ lineHeight: 1.8 }}>{L('شغّل برنامج المزامنة (PocketBase) على كمبيوتر الصيدلية، وحط عنوانه ومفتاحه هون على كل جهاز. الأجهزة بتتبادل البيانات كل شوي، وكل جهاز بيضل يشتغل لحالو إذا انقطع الاتصال، وبيزامن لما يرجع.', 'Run the sync server (PocketBase) on the pharmacy PC and enter its address and key here on every device. Devices exchange data every few seconds; each keeps working on its own when the connection drops and catches up later.')}</div>
      <div className="form">
        <Field label={L('عنوان السيرفر', 'Server address')}><input className="in" dir="ltr" placeholder="http://192.168.1.10:8090" value={c.url} onChange={(e) => set({ url: e.target.value.trim() })} />{location.port === '8090' && !c.url && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => set({ url: location.origin })}>{L('استعمل هالسيرفر', 'Use this server')}</button>}</Field>
        <Field label={L('مفتاح المزامنة', 'Sync key')}><input className="in" dir="ltr" type="password" autoComplete="off" value={c.key} onChange={(e) => set({ key: e.target.value })} /></Field>
        <Field label={L('كل كم ثانية', 'Every (seconds)')}><AmountInput int blank={20} placeholder="0" value={c.intervalSec} onValue={(n) => set({ intervalSec: n })} /></Field>
        <Field label={L('رمز هالجهاز بالفواتير', 'Invoice prefix for this device')}><input className="in" dir="ltr" placeholder="A" value={prefix} onChange={(e) => setPrefix(e.target.value)} /></Field>
        <label className="check"><input type="checkbox" checked={c.enabled} onChange={(e) => set({ enabled: e.target.checked })} />{L('المزامنة شغّالة', 'Sync on')}</label>
      </div>
      <div className="row">
        <button className="btn" onClick={test}>{L('جرّب الاتصال', 'Test connection')}</button>
        <button className="btn pri" onClick={saveIt}>{L('احفظ وشغّل', 'Save & start')}</button>
        <button className="btn" onClick={() => syncNow()} disabled={!c.enabled}>{L('زامن هلق', 'Sync now')}</button>
        <button className="btn ghost sm" onClick={async () => { await resetPull(); syncNow(); }}>{L('نزّل كل شي من جديد', 'Re-download everything')}</button>
      </div>
      </details>
      {msg && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{msg === '…' ? <span className="spin" /> : msg}</div>}
      {st.status !== 'off' && <div className={'alert small ' + (st.status === 'error' ? 'r' : 'g')}>
        {st.status === 'error' ? st.error : st.status === 'syncing' ? L('عم يزامن…', 'Syncing…') : st.lastOk ? L('آخر مزامنة', 'Last sync') + ' ' + new Date(st.lastOk).toLocaleTimeString() : ''}
        {!!st.pending && <> · {L('تغييرات بانتظار الإرسال', 'Changes waiting')}: <span className="num">{st.pending}</span></>}
      </div>}
      <div className="small muted">{L('رمز الجهاز بيتحط قبل رقم الفاتورة (مثلاً A-15 و B-15) مشان ما يصير رقمين متشابهين من جهازين.', 'The device prefix goes before invoice numbers (e.g. A-15, B-15) so two devices never produce the same number.')}</div>
    </section>
  );
}

function NotifySection() {
  const { L, s } = useSettings();
  const on = useLiveQuery(async () => (await db.settings.get('dailyNotify'))?.value === true, []);
  const [msg, setMsg] = useState('');
  const supported = typeof Notification !== 'undefined' && isSecureContext;
  async function toggle(v: boolean) {
    if (v && supported && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { setMsg(L('ما سمحت بالإشعارات. فعّلها من إعدادات المتصفح.', 'Notifications were not allowed. Enable them in the browser settings.')); return; }
    }
    await db.settings.put({ key: 'dailyNotify', value: v });
  }
  return (
    <section className="card col"><h2>{L('إشعار الصبح', 'Morning notification')}</h2>
      <div className="small muted">{L('كل يوم الساعة ٨ الصبح أو أول ما تفتح التطبيق بعدها: شو انتهى، وشو ناقص، ومين لازم تذكّره، وشو وصل من الطلبات.', 'Every day at 8am, or the first time you open the app after that: what expired, what is low, who needs a refill reminder, which requests arrived.')}</div>
      {!supported && <div className="alert small">{L('الإشعارات بدها https أو تطبيق مثبّت. على عنوان http بالشبكة المحلية ما بتشتغل.', 'Notifications need https or an installed app; they do not work on a plain http LAN address.')}</div>}
      <div className="row">
        <label className="check"><input type="checkbox" checked={!!on} disabled={!supported} onChange={(e) => toggle(e.target.checked)} />{L('شغّل إشعار الصبح على هالجهاز', 'Morning notification on this device')}</label>
        <button className="btn sm" onClick={async () => setMsg((await morningCheck(s, L, true)) || '')}>{L('جرّب هلق', 'Try now')}</button>
      </div>
      {msg && <div className="small">{msg}</div>}
    </section>
  );
}

/** Every original file (invoice photos/PDFs, import sheets, price lists), newest first, to check later what was entered from it. */
function DocsSection() {
  const { L } = useSettings();
  const docs = useLiveQuery(() => db.docs.orderBy('at').reverse().limit(200).toArray(), []) || [];
  const [n, setN] = useState(8);
  const kind = (k: string) => ({ purchase: L('فاتورة مستودع', 'Supplier invoice'), import: L('استيراد أدوية', 'Item import'), prices: L('نشرة أسعار', 'Price list'), other: L('ملف', 'File') } as Record<string, string>)[k] || k;
  return (
    <section className="card col" data-tour="settings-docs"><h2>{L('الملفات الأصلية', 'Original files')}<Help id="docs" /></h2>
      {docs.length ? docs.slice(0, n).map((d) => <div key={d.id} className="spread small" style={{ gap: 8 }}>
        <span>{kind(d.kind)} · <span className="num">{new Date(d.at).toLocaleDateString('en-GB')}</span> {!d.remote && <span className="pill a">{L('على جهاز واحد لسا', 'on one device so far')}</span>}</span>
        <DocLink id={d.id} label={d.name.slice(0, 40)} />
      </div>) : <div className="small muted">{L('لسا ما في ملفات. كل فاتورة مستودع أو ملف أدوية أو نشرة أسعار بترفعيها بتنحفظ هون لحالها.', 'No files yet. Every supplier invoice, item file or price list you upload is kept here.')}</div>}
      {docs.length > n && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setN(n + 20)}>{L('أكتر', 'More')}</button>}
    </section>
  );
}

/** The Bluetooth receipt printer of this device (idea 2; only inside the Android app). */
function BtPrinter() {
  const { L } = useSettings();
  const [p, setP] = useState(savedPrinter()); const [w, setW] = useState<384 | 576>(p?.width || 384); const [err, setErr] = useState('');
  return (
    <div className="col small" style={{ gap: 6 }} data-tour="settings-btprinter"><b>{L('طابعة البلوتوث', 'Bluetooth printer')}</b>
      <span>{p ? <>{L('الطابعة: ', 'Printer: ')}<b>{p.name}</b></> : L('ما في طابعة مختارة على هالجهاز.', 'No printer chosen on this device.')}</span>
      <div className="row" style={{ gap: 8 }}>
        <select className="in" style={{ width: 'auto' }} value={w} onChange={(e) => setW(Number(e.target.value) as 384 | 576)}><option value={384}>{L('ورق 58 مم', '58 mm paper')}</option><option value={576}>{L('ورق 80 مم', '80 mm paper')}</option></select>
        <button className="btn sm" onClick={async () => { setErr(''); try { setP(await choosePrinter(w)); } catch (e) { setErr((e as Error).message); } }}>{p ? L('غيّري الطابعة', 'Change printer') : L('اختاري الطابعة', 'Choose printer')}</button>
        {p && <button className="btn sm ghost" onClick={() => { forgetPrinter(); setP(null); }}>{L('انسي الطابعة', 'Forget printer')}</button>}
      </div>
      {err && <span className="pill r">{err}</span>}
      <span className="muted">{L('شغّلي الطابعة وقرّبيها. بعدها بالفاتورة بيطلع زر «بلوتوث». بتشتغل مع طابعات BLE (أغلب الطابعات الصغيرة الحديثة).', 'Turn the printer on and bring it near. Then the invoice shows a "Bluetooth" button. Works with BLE printers (most recent small printers).')}</span>
    </div>
  );
}
