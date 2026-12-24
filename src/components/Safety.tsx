// The instant check on the invoice (same ingredient twice, recorded allergy) and the in-stock substitutes (v0.37).
// All local: see src/ingredients.ts. It warns, the pharmacist decides; it never blocks a sale.
import type { Customer, Item } from '../db';
import { fmtDate, today } from '../util';
import { useSettings } from '../settings';
import { checkInvoice, ingredientName, ingredientsOf, needsIngredient, substitutesFor, type Safety, type SafetyHit } from '../ingredients';
import { Empty, Modal, Money, Qty } from './ui';
import { ItemPic } from './ItemPic';
import { Help } from './Help';

const label = (i: Item) => [i.name, i.strength].filter(Boolean).join(' ');

/** `customer`: is a customer chosen; `allergies`: what is written for them (always shown as written). */
export function SafetyBox({ safety, customer, allergies, care, onFill }: { safety: Safety; customer: boolean; allergies?: string; care?: Pick<Customer, 'care' | 'careUntil'>; onFill?: () => void }) {
  const { L, s } = useSettings();
  const ing = (h: SafetyHit) => ingredientName(h.ingredient, s.lang === 'ar');
  const text = (h: SafetyHit) => {
    const names = h.items.map(label).join(L(' و ', ' and '));
    if (h.kind === 'duplicate') return h.level === 'high'
      ? <><b>{L('نفس المادة مرتين: ', 'Same ingredient twice: ')}{ing(h)}</b><div>{names}. {L('انتبهي للجرعة الزايدة.', 'Mind the total dose.')}</div></>
      : <><b>{L('مكرّر: ', 'Repeated: ')}{ing(h)}</b><div>{names}. {L('تأكدي إنو المجموع مناسب.', 'Check the total is suitable.')}</div></>;
    return h.level === 'high'
      ? <><b>{L('تحسس مسجّل للزبون!', 'Recorded allergy!')}</b><div>{names}: {ing(h)}{h.family && <> ({L(...h.family)})</>}.</div></>
      : <><b>{L('ممكن تحسس، تأكدي', 'Possible allergy, please check')}</b><div>{names}: {ing(h)}{h.family && <> ({L(...h.family)})</>}. {L('قريب من الدوا المسجّل بتحسس الزبون.', 'It is related to what the customer is recorded as allergic to.')}</div></>;
  };
  return (
    <div className="col" style={{ gap: 6 }} data-tour="pos-safety" role={safety.hits.length ? 'alert' : undefined}>
      <div className="spread small muted"><span>{L('فحص فوري (بلا نت)', 'Instant check (offline)')}</span><Help id="pos.safety" /></div>
      {care?.care && <div className="alert small a" data-safety="care" data-tour="pos-care"><b>{care.care === 'pregnant' ? L('الزبونة حامل', 'The customer is pregnant') : L('الزبونة عم ترضّع', 'The customer is breastfeeding')}</b>
        <div>{care.careUntil && care.careUntil < today() ? <>{L('هالملاحظة كانت لحد ', 'This note was until ')}<span className="num">{fmtDate(new Date(care.careUntil + 'T00:00:00').getTime())}</span>. {L('اسأليها وعدّلي بطاقتها.', 'Ask her and update her card.')}</> : L('تأكدي من كل دوا بالنشرة قبل ما تعطيه. التطبيق بيذكّر بس، ما بيفحص الأدوية للحمل أو الرضاعة.', 'Check every medicine in its leaflet before giving it. The app only reminds; it does not check medicines for pregnancy or breastfeeding.')}</div></div>}
      {safety.hits.map((h, k) => <div key={k} className={'alert small ' + (h.level === 'high' ? 'r' : 'a')} data-safety={h.kind + ':' + h.level}>{text(h)}</div>)}
      {safety.allergy === 'unread' && <div className="alert small a" data-safety="unread">{L('تحسس الزبون فيه كلام ما فهمو الفحص كلو، اقريه لحالك: ', 'This check did not understand all of the customer\'s allergy note, read it yourself: ')}<b>{allergies}</b></div>}
      {safety.unknown.length > 0
        ? <div className="small muted" data-safety="unknown">{L('ما انفحص منيح (المادة الفعالة مش مكتوبة أو مش معروفة للفحص): ', 'Not fully checked (the active ingredient is missing or not known to this check): ')}{safety.unknown.slice(0, 4).map((i) => i.name).join('، ')}{safety.unknown.length > 4 && '…'} {onFill && safety.unknown.some(needsIngredient) && <button className="btn sm ghost" onClick={onFill}>{L('كمّليهن', 'Fill in')}</button>}</div>
        : !safety.hits.some((h) => h.kind === 'duplicate') && <div className="small muted" data-safety="nodup">{L('ما في مادة فعالة مكرّرة. التداخلات بين الأدوية ما بتنفحص هون.', 'No repeated active ingredient. Interactions between medicines are not checked here.')}</div>}
      {safety.allergy === 'none' && <div className="small muted" data-safety="noallergy">{!customer ? L('التحسس ما انفحص: ما في زبون مختار.', 'Allergies not checked: no customer chosen.') : allergies ? L('مكتوب للزبون: ', 'Written for the customer: ') + allergies : L('ما في شي مكتوب بخانة التحسس لهالزبون: اسأليه.', 'Nothing is written about allergies for this customer: ask them.')}</div>}
    </div>
  );
}

export function SubstitutesModal({ item, items, usable, swap, allergies, onPick, onClose }: { item: Item; items: Item[]; usable: Map<string, number>; swap: boolean; allergies?: string; onPick: (i: Item) => void; onClose: () => void }) {
  const { L, s } = useSettings();
  const list = substitutesFor(item, items, usable);
  return (
    <Modal title={L('بديل عن ', 'Instead of ') + label(item)} onClose={onClose} footer={<button className="btn" onClick={onClose}>{L('إغلاق', 'Close')}</button>}>
      <div className="small muted" data-tour="subs-list">{L('موجودين عندك بنفس المادة الفعالة: ', 'In stock with the same active ingredient: ')}<b>{ingredientsOf(item).map((k) => ingredientName(k, s.lang === 'ar')).join(' + ')}</b><Help id="pos.subs" /></div>
      {list.map(({ item: x, stock, check }) => { const al = checkInvoice([x], allergies).hits.some((h) => h.kind === 'allergy'); return (
        <div key={x.id} className="cart-line" data-sub={x.id} style={{ gridTemplateColumns: 'auto 1fr auto', alignItems: 'center' }}>
          <ItemPic item={x} size={36} />
          <div className="col" style={{ gap: 2 }}><b>{label(x)}</b><span className="small muted">{[x.form, x.company].filter(Boolean).join(' · ')}</span>
            <span className="row small" style={{ gap: 6 }}><Money v={x.price} /><span className="pill g">{L('متوفر', 'Stock')} <Qty v={stock} i={x} /></span></span>
            {check.length > 0 && <span className="pill a" data-check={check.join(',')} style={{ alignSelf: 'flex-start', whiteSpace: 'normal' }}>{L('قارني على العلبتين: ', 'Compare on both boxes: ')}{check.map((k) => ({ strength: L('التركيز', 'strength'), form: L('الشكل وطريقة الاستعمال', 'form and route'), salt: L('الملح (sodium، potassium…)', 'the salt'), ingredient: L('المواد الفعالة', 'active ingredients') })[k]).join(L('، ', ', '))}</span>}
            {al && <span className="pill r" style={{ alignSelf: 'flex-start' }}>{L('تحسس مسجّل للزبون', 'Customer has an allergy')}</span>}</div>
          <button className="btn sm pri" onClick={() => onPick(x)}>{swap ? L('بدّلي فيه', 'Swap') : L('أضف للفاتورة', 'Add')}</button>
        </div>); })}
      {!list.length && <Empty>{L('ما في بديل بالمخزون بنفس المادة والتركيز.', 'Nothing in stock with the same ingredient and strength.')}</Empty>}
      <div className="small muted">{L('القرار إلك: راجعي الوصفة والمريض قبل التبديل.', 'You decide: check the prescription and the patient before substituting.')}</div>
    </Modal>
  );
}
