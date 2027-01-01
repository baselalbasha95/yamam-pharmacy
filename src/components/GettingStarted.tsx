// "كيف تبلّشي": the first steps for a new pharmacy, in order, ticked by themselves from the data. Shown on Home to the owner
// until every step is done or she hides it; also opens from the guide page.
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { useSettings } from '../settings';
import { useNav, type Route } from '../App';
import { noAIKey } from './AIChat';
import { Help } from './Help';

type Step = { id: string; done: boolean; t: [string, string]; b: [string, string]; go: [Route, string?]; btn: [string, string] };

export function GettingStarted({ onClose }: { force?: boolean; onClose?: () => void }) {
  const { L, s } = useSettings();
  const { go } = useNav();
  const st = useLiveQuery(async () => {
    const [sample, hidden, users, items, sups, purchases, shifts, sales] = await Promise.all([
      db.settings.get('sample'), db.settings.get('gsHidden'), db.users.count(), db.items.count(), db.suppliers.count(), db.purchases.count(), db.shifts.count(), db.sales.count()]);
    return { sample: !!sample?.value, hidden: !!hidden?.value, users, items, sups, purchases, shifts, sales };
  }, []);
  if (!st) return null;
  const real = !st.sample;
  const steps: Step[] = [
    ...(st.sample ? [{ id: 'sample', done: false, t: ['امسحي البيانات التجريبية', 'Delete the sample data'], b: ['الأدوية والفواتير الموجودة هلق للتجربة بس. لما تكوني جاهزة للشغل الحقيقي، امسحيها من الإعدادات › الأجهزة (آخر الصفحة).', 'The medicines and invoices here are just for trying. When ready for real work, delete them in Settings › Devices (bottom of the page).'], go: ['settings', 'devices'], btn: ['الإعدادات', 'Settings'] } as Step] : []),
    { id: 'info', done: !!(s.address || s.phone), t: ['اسم الصيدلية ورقمها وعنوانها', 'Pharmacy name, phone, address'], b: ['بيطلعوا عالفاتورة وبصفحة الزبائن.', 'They appear on receipts and the customer page.'], go: ['settings', 'pharmacy'], btn: ['الإعدادات', 'Settings'] },
    { id: 'ai', done: !noAIKey(s), t: ['شغّلي الذكاء الاصطناعي', 'Turn on AI'], b: ['مشان قراءة الوصفات والفواتير والمساعد. بدو مفتاح مجاني من Gemini.', 'For reading prescriptions and invoices and the assistant. Needs a free Gemini key.'], go: ['settings', 'devices'], btn: ['الإعدادات', 'Settings'] },
    { id: 'items', done: real && st.items > 0, t: ['ضيفي أدويتك', 'Add your medicines'], b: ['أسرع شي: "استيراد" من ملف Excel أو نشرة أسعار أو حتى صورة. أو ضيفيهن واحد واحد.', 'Fastest: "Import" from an Excel file, a price list or even a photo. Or add them one by one.'], go: ['items'], btn: ['الأصناف', 'Items'] },
    { id: 'sups', done: real && st.sups > 0, t: ['ضيفي المستودعات (الموردين)', 'Add your suppliers'], b: ['مشان تعرفي قديش عليكي لكل مستودع.', 'To track what you owe each one.'], go: ['suppliers'], btn: ['الموردين', 'Suppliers'] },
    { id: 'buy', done: real && st.purchases > 0, t: ['سجّلي أول بضاعة وصلت', 'Record your first delivery'], b: ['صوّري فاتورة المستودع والذكاء الاصطناعي بيعبّي الأدوية والكميات وتواريخ الانتهاء.', 'Photograph the supplier invoice and the AI fills medicines, quantities and expiry dates.'], go: ['suppliers', 'new-purchase'], btn: ['استلام بضاعة', 'Receive stock'] },
    { id: 'staff', done: st.users > 1, t: ['ضيفي الموظفين (إذا في)', 'Add staff (if any)'], b: ['كل واحد باسمو ورمزو، وصيدلي أو كاشير. بيقدروا يفتحوا التطبيق من تلفوناتهن.', 'Each with a name and PIN, pharmacist or cashier. They can open the app on their phones.'], go: ['settings', 'staff'], btn: ['الإعدادات', 'Settings'] },
    { id: 'cash', done: real && st.shifts > 0, t: ['افتحي الصندوق', 'Open the cash drawer'], b: ['اكتبي قديش في مصاري بالدرج أول النهار، وبآخر النهار التطبيق بيقلك إذا في فرق.', 'Enter the cash at the start of the day; at the end the app tells you about any difference.'], go: ['cash'], btn: ['الصندوق', 'Cash'] },
    { id: 'sell', done: real && st.sales > 0, t: ['أول بيعة', 'First sale'], b: ['من "بيع": امسحي الباركود أو اكتبي الاسم، وكبسي "إتمام البيع".', 'In "Sell": scan or type the name, then "Complete sale".'], go: ['pos'], btn: ['بيع', 'Sell'] },
    { id: 'store', done: false, t: ['شاركي صفحة الزبائن', 'Share the customer page'], b: ['الزبون بيشوف أدويتك ويطلب ويبعت وصفة. الرابط بالإعدادات › صفحة الزبائن، حطيه عالواتساب والفيسبوك.', 'Customers see your medicines, order and send prescriptions. The link is in Settings › Customer page.'], go: ['settings', 'store'], btn: ['الإعدادات', 'Settings'] },
  ];
  const left = steps.filter((x) => !x.done);
  const next = left[0];
  return (
    <div className="card col" data-tour="getting-started" style={{ gap: 10 }}>
      <div className="spread"><h2 style={{ margin: 0 }}>{L('كيف تبلّشي', 'How to get started')}</h2><span className="small muted"><span className="num">{steps.length - left.length}/{steps.length}</span></span></div>
      <ol className="gs">
        {steps.map((x) => (
          <li key={x.id} className={x.done ? 'done' : x === next ? 'next' : ''}>
            <span className="gs-dot" aria-hidden="true">{x.done ? '✓' : ''}</span>
            <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
              <b>{L(...x.t)}</b>
              {!x.done && <span className="small muted">{L(...x.b)}</span>}
            </div>
            {!x.done && <button className={'btn sm' + (x === next ? ' pri' : '')} onClick={() => { onClose?.(); go(x.go[0], x.go[1]); }}>{L(...x.btn)}</button>}
          </li>))}
      </ol>
    </div>
  );
}

/** Its own page ("كيف تبلّشي" in the menu), for when the pharmacy is ready to start for real. */
export function StartPage() {
  const { L } = useSettings();
  return (<>
    <div className="head"><h1>{L('كيف تبلّشي', 'Getting started')}<Help id="start" /></h1></div>
    <p className="muted" style={{ marginTop: 0 }}>{L('لما تكوني جاهزة تشتغلي بالصيدلية بجد، امشي على هالخطوات بالترتيب. كل خطوة بتتعلّم ✓ لحالها لما تخلصيها.', 'When you are ready to work for real, follow these steps in order. Each ticks itself when done.')}</p>
    <GettingStarted force />
  </>);
}
