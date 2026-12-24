// The offline medicine safety rules and the group price arithmetic (no browser):  node scripts/ingredients-test.mjs   (Node 24)
// When a wrong warning, a missed one or a wrong substitute is found in real use, add the case here first.
import { checkInvoice, contentsOf, dosesOf, substitutesFor, wayOf } from '../src/ingredients.ts';
import { matchMedicine } from '../src/match.ts';
import { newPrice, firstPrice, roundMoney, readAmount, typeAmount } from '../src/prices.ts';
let bad = 0, n = 0;
const eq = (name, a, b) => { n++; const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('✗', name, x, '≠', y); } };
const read = (generic, keys, sure = true) => { const c = contentsOf({ generic }); eq('read ' + generic, [c.keys, c.sure], [keys.split('+').filter(Boolean).sort(), sure]); };
const I = (generic, o = {}) => ({ id: 'x', name: 'صنف', generic, price: 1, form: 'tablet', ...o });

// --- what is in it
for (const g of ['Paracetamol', 'Acetaminophen', 'باراسيتامول 500 ملغ', 'Paracétamol', 'Paracetamol 500mg tablets', 'بنادول']) read(g, 'paracetamol');
for (const g of ['Paracetamol 500mg caffeine 65mg', 'Paracetamol-Caffeine', 'Paracetamol/Caffeine', 'باراسيتامول وكافيين', 'Paracetamol 500 mg + Caffeine 65 mg', 'paracetamol\ncaffeine']) read(g, 'paracetamol+caffeine');
read('Paracetamol plus codeine', 'paracetamol+codeine');
for (const g of ['Amoxicillin 875mg + Clavulanic acid 125mg', 'amoxicillin trihydrate/clavulanate potassium', 'اموكسيسيلين وحمض الكلافولانيك', 'Amoxicilline, acide clavulanique', 'co-amoxiclav']) read(g, 'amoxicillin+clavulanic acid');
for (const g of ['Amoxicillin capsules', 'Amoxicillin Sodium Salt', 'Amoxicillin as trihydrate', 'Amoxycillin (as trihydrate)', 'أموكسيسللين']) read(g, 'amoxicillin');
read('ديكلوفيناك الصوديوم', 'diclofenac'); read('Metformin XR', 'metformin'); read('Atorvastatin calcium', 'atorvastatin'); read('Atorvastatin (as calcium)', 'atorvastatin'); read('Vitamin D3 + Calcium', 'vitamin d3+calcium'); read('شراب الزنك للأطفال', 'zinc');
read('co-trimoxazole', 'sulfamethoxazole+trimethoprim'); read('حديد، زنك، فوليك، ب12، فيت سي', 'iron+zinc+folic acid+vitamin b12+vitamin c');
read('Glucosamine (لتعزيز صحة المفاصل ومرونتها)', 'glucosamine', false);
// not understood: said so, never passed as checked
for (const g of ['', 'لتعزيز صحة المفاصل ومرونتها', 'خافض حرارة', 'واقي شمس', 'مكمل غذائي', 'unknown', 'غير معروف', 'مقوي للشعر']) read(g, '', false);
read('Rivaroxaban', 'rivaroxaban', false); read('باراسيتامول + مضاد احتقان', 'paracetamol', false); read('Rivaroxaban + Aspirin', 'rivaroxaban+aspirin', false); read('Cefazolin', 'cefazolin');

// --- allergies and duplicates
const chk = (gen, al) => { const r = checkInvoice([].concat(gen).map((g, i) => I(g, { id: 'abc'[i] })), al); return [r.hits.map((h) => `${h.kind}:${h.level}:${h.items.map((i) => i.id).join('&')}`).join(' '), r.unknown.length, r.allergy]; };
for (const al of ['بنسلين', 'تحسس من البنسلين', 'بينيسيلين', 'بنيسيلين', 'penicilline', 'Pénicilline', 'penicilin', 'PCN', 'اوجمنتين', 'augmentin', 'ampicillin', 'أسبرين وبينيسيلين']) for (const g of ['Amoxicillin capsules', 'اموكسيسيلين وحمض الكلافولانيك', 'Dicloxacillin']) eq(`${al} → ${g}`, chk(g, al), ['allergy:high:a', 0, 'read']);
for (const [al, g] of [['cephalosporin', 'Cefazolin'], ['مضادات الالتهاب', 'Tenoxicam'], ['nsaid', 'Dexketoprofen'], ['quinolone', 'Gemifloxacin'], ['macrolides', 'Spiramycin'], ['تتراسيكلين', 'Lymecycline'], ['سلفا', 'co-trimoxazole'], ['السلفات', 'Sulfadiazine']]) eq(`${al} → ${g}`, chk(g, al), ['allergy:high:a', 0, 'read']);
eq('related → please check', chk('Flurbiprofen', 'بروفين'), ['allergy:check:a', 0, 'read']); eq('penicillin → cephalosporin', chk('Cefixime', 'penicillin'), ['allergy:check:a', 0, 'read']);
eq('one word known, one not', chk('Loratadine', 'aspirin, zzzdrug'), ['', 0, 'unread']); eq('dust', chk('Loratadine', 'غبار الطلع'), ['', 0, 'unread']);
eq('negated: still shown, to be read', chk('Amoxicillin', 'لا يتحسس من البنسلين'), ['allergy:high:a', 0, 'unread']);
for (const al of [undefined, '', 'لا يوجد', 'none', 'ما في']) eq('nothing written: ' + al, chk('Amoxicillin', al), ['', 0, 'none']);
eq('unknown name in both', chk('Rivaroxaban', 'rivaroxaban'), ['allergy:high:a', 1, 'unread']); eq('unrelated', chk('Loratadine', 'بنسلين'), ['', 0, 'read']); eq('sulfur is not sulfa', chk('Sulfur', 'sulfa')[0], '');
for (const b of ['Paracétamol', 'باراسيتامول وكافيين', 'Paracetamol 500mg caffeine 65mg']) eq('duplicate ' + b, chk(['Paracetamol', b]), ['duplicate:high:a&b', 0, 'none']);
eq('vitamin twice is a note', chk(['حديد، زنك، فوليك', 'فيتامين سي 1000 ملغ + زنك 10 ملغ']), ['duplicate:check:a&b', 0, 'none']);
eq('not checked is reported', chk(['Amoxicillin', 'خافض حرارة']), ['', 1, 'none']);

// --- strengths and routes
const d = (strength) => dosesOf({ strength, name: 'x' });
eq('1 g', d('1 g'), d('1000mg')); eq('order kept', d('875/125 mg'), ['875mg', '125mg']); eq('per ml', d('250mg/5ml'), ['250mg/5ml']); eq('pack', d('30 مضغوطة'), []); eq('volume', d('100 مل'), []);
for (const [a, b] of [['50 000 IU', '50000iu'], ['200 000 IU', '200000iu'], ['1.000.000 iu', '1000000iu'], ['1,000,000 iu', '1000000iu'], ['1,000 mg', '1000mg'], ['0.125 mg', '0.125mg'], ['0,125 mg', '0.125mg'], ['2,5 mg', '2.5mg'], ['٥٠٠ ملغ', '500mg'], ['500 مجم', '500mg'], ['25 مكغ', '0.025mg'], ['500', '500?']]) eq('dose ' + a, d(a), [b]);
for (const [f, w] of [['قطرة عينية', 'eye'], ['قطرة اذنية', 'ear'], ['nasal drops', 'nose'], ['أقراص مهبلية', 'vaginal'], ['أقراص', 'oral'], ['clear gel', 'skin'], ['soft gel', 'oral'], ['كبسولة جيلاتين', 'oral'], ['IM ampoule', 'inj-im'], ['قطرة', 'drops?'], ['تحاميل', 'rectal'], ['مرهم', 'skin']]) eq('way ' + f, wayOf({ form: f }), w);

// --- substitutes: null = not offered, '' = everything written agrees, otherwise what to compare
const sub = (a, b) => { const r = substitutesFor(I(a[0], { id: 'a', strength: a[1], form: a[2] || 'tablet' }), [I(b[0], { id: 'b', strength: b[1], form: b[2] || 'tablet' })], new Map([['b', 5]])); return r.length ? r[0].check.join(',') : null; };
eq('same', sub(['Paracetamol', '500mg'], ['Acetaminophen', '0.5 g', 'أقراص']), ''); eq('other strength', sub(['Paracetamol', '500mg'], ['Paracetamol', '1000mg']), null); eq('bare numbers differ', sub(['Paracetamol', '500'], ['Paracetamol', '1000']), null); eq('bare = mg', sub(['Paracetamol', '500'], ['Paracetamol', '500mg']), 'strength');
eq('strength missing', sub(['Paracetamol', '500mg'], ['Paracetamol', '20 tablets']), 'strength'); eq('extra ingredient', sub(['Paracetamol', '500mg'], ['Paracetamol + Caffeine', '500mg']), null); eq('undescribed part', sub(['باراسيتامول + مضاد احتقان', '500mg'], ['Paracetamol', '500mg']), 'ingredient');
eq('5/10 is not 10/5', sub(['Perindopril + Amlodipine', '5/10 mg'], ['Perindopril + Amlodipine', '10/5 mg']), null); eq('same combo', sub(['Amoxicillin + Clavulanic acid', '875/125 mg'], ['amoxicillin/clavulanate', '875/125 mg']), ''); eq('combo in another order', sub(['Amoxicillin + Clavulanic acid', '875/125 mg'], ['clavulanic acid + amoxicillin', '125/875 mg']), 'strength');
eq('depot penicillin', sub(['Benzathine benzylpenicillin', '1200000 IU', 'vial'], ['Benzylpenicillin sodium', '1200000 IU', 'vial']), null);
for (const [a, b] of [[['Diclofenac sodium', '75mg SR'], ['Diclofenac sodium', '75mg']], [['Metformin', '500mg', 'XR tablet'], ['Metformin', '500mg']], [['Nifedipine', '30mg', 'مضغوطات مديدة التحرر'], ['Nifedipine', '30mg', 'مضغوطات']], [['Ofloxacin', '0.3%', 'قطرة عينية'], ['Ofloxacin', '0.3%', 'قطرة اذنية']], [['Clotrimazole', '100mg', 'أقراص مهبلية'], ['Clotrimazole', '100mg', 'أقراص']], [['Ceftriaxone', '1g', 'IM ampoule'], ['Ceftriaxone', '1g', 'IV ampoule']], [['Vitamin D3', '50 000 IU'], ['Vitamin D3', '200 000 IU']], [['Ofloxacin', '0.3%', 'eye drops'], ['Ofloxacin', '0.3%', '']]]) eq('never: ' + a.join(' ') + ' / ' + b.join(' '), sub(a, b), null);
eq('other salt', sub(['Diclofenac sodium', '50mg'], ['Diclofenac potassium', '50mg']), 'salt'); eq('iron salts', sub(['Ferrous sulfate', '200mg'], ['Ferrous gluconate', '200mg']), 'salt');

// --- prices
const R = (kind, value, round = 0, cap = true) => ({ kind, value, round, cap });
eq('+10%', newPrice(1000, undefined, R('pct', 10, 50)), 1100); eq('cap', newPrice(1000, 1050, R('pct', 10, 50)), 1050); eq('already above official stays', newPrice(1200, 1050, R('pct', 10, 50)), 1200); eq('lower', newPrice(1200, 1050, R('pct', -10, 50)), 1100);
eq('cheap item', newPrice(30, undefined, R('pct', 10, 50)), 33); eq('never zero', newPrice(20, undefined, R('add', -20, 50)), null); eq('add', newPrice(2.5, undefined, R('add', 0.25)), 2.75);
for (const [p, v, r] of [[510, 2, 50], [1010, 1, 50], [5100, 1, 500], [1040, -1, 50], [1080, -1, 100]]) { const x = newPrice(p, undefined, R('pct', v, r)); eq(`rounding keeps the direction ${p} ${v}% → ${x}`, Math.sign(x - p), Math.sign(v)); }
eq('1,000', readAmount('1,000'), 1000); eq('2,5', readAmount('2,5'), 2.5); eq('-٥', readAmount('-٥'), -5); eq('empty', Number.isNaN(readAmount('')), true);
eq('٥٠٠', readAmount('٥٠٠'), 500); eq('1,234,5', readAmount('1,234,5'), 12345); eq('٥٬٠٠٠', readAmount('٥٬٠٠٠'), 5000);
eq('typing ٥٠٠', typeAmount('٥٠٠', ''), '500'); eq('typing letters', typeAmount('500 ل.س', '500'), '500.'); eq('second dot refused', typeAmount('1.2.', '1.2'), '1.2'); eq('typing minus', typeAmount('-', ''), '-'); eq('1,234,', typeAmount('1,234,', '1,234'), '1,234,');

// --- which medicine is meant
const M = [{ id: 'p5', name: 'بنادول', nameEn: 'Panadol', strength: '500mg', generic: 'Paracetamol' }, { id: 'p10', name: 'بنادول', nameEn: 'Panadol', strength: '1000mg', generic: 'Paracetamol' }, { id: 'px', name: 'بنادول اكسترا', nameEn: 'Panadol Extra', strength: '500mg', generic: 'Paracetamol + Caffeine' },
  { id: 'a', name: 'اوغمنتين', nameEn: 'Augmentin', strength: '625 mg', barcode: '6221' }, { id: 's250', name: 'سيلفاركس', nameEn: 'Silfarex', strength: '250 مل' }, { id: 's100', name: 'سيلفاركس', nameEn: 'Silfarex', strength: '100 مل' }, { id: 'z', name: 'زيرتيك', strength: '30 مضغوطة', generic: 'Cetirizine' }];
const mm = (t, o) => { const r = matchMedicine(M, t, o); return r.item ? r.item.id : r.options.length ? '?' + r.options.map((x) => x.id).join(',') : ''; };
eq('strength decides', mm('Panadol 1000mg'), 'p10'); eq('1 g', mm('بنادول 1 g'), 'p10'); eq('bare number', mm('بنادول 500'), 'p5'); eq('strength apart', mm('Panadol', { strength: '1000' }), 'p10');
eq('two strengths, none written', mm('Panadol'), '?p5,p10'); eq('a strength I do not have', mm('Panadol 250mg'), '?p5,p10'); eq('only one, other strength', mm('Augmentin 1g'), '?a'); eq('only one, no strength', mm('augmentin'), 'a');
eq('longer name', mm('Panadol Extra 500mg'), 'px'); eq('barcode', mm('anything', { barcode: '6221' }), 'a'); eq('pack size', mm('سيلفاركس 100 مل'), 's100'); eq('full name', mm('زيرتيك 30 مضغوطة'), 'z'); eq('other pack number', mm('زيرتيك 10'), '?z');
eq('ingredient only is offered', mm('Zyrtec', { generic: 'Cetirizine' }), '?z'); eq('unknown', mm('Nothing'), ''); eq('part of a word is not a match', mm('زير'), '');
// another word can be another product, and the strength can stand in the name (second reading of v0.38)
const one = (list, t, o) => { const r = matchMedicine(list.map((x, i) => ({ id: String(i), ...x })), t, o); return r.item ? r.item.id : r.options.length ? '?' + r.options.map((x) => x.id).join(',') : ''; };
const pan = [{ name: 'بنادول', nameEn: 'Panadol', strength: '500 ملغ', form: 'مضغوطات' }];
for (const t of ['بنادول اكسترا', 'Panadol Night', 'Panadol Extra 500', 'Panadol 500 plus', 'بنادول شراب']) eq('maybe another product: ' + t, one(pan, t), '?0');
for (const t of ['بنادول', 'علبتين بنادول', 'Panadol 500 mg 30 tab', 'بنادول Panadol 500', 'panadol 500mg', 'بنادول حبوب', '2 بنادول لو سمحتي', '٢ بنادول ٥٠٠']) eq('the same product: ' + t, one(pan, t), '0');
eq('only the longer name is stocked', one([{ name: 'Panadol Extra' }], 'Panadol'), '?0'); eq('longer only by a pack', one([{ name: 'Panadol 30 tab' }], 'Panadol'), '0');
const con = [{ name: 'Concor 5' }, { name: 'Concor 10' }];
eq('strength in the name', one(con, 'Concor 5mg'), '0'); eq('… apart', one(con, 'Concor', { strength: '10 mg' }), '1'); eq('… not written', one(con, 'Concor'), '?0,1');
eq('… another one', one([con[0]], 'Concor', { strength: '10 mg' }), '?0'); eq('… another one in the text', one([con[0]], 'Concor 10'), '?0'); eq('… arabic', one([{ name: 'كونكور 5 ملغ' }], 'كونكور', { strength: '10 mg' }), '?0'); eq('… bare', one([{ name: 'بنادول 500' }], 'بنادول', { strength: '1000' }), '?0');
eq('… beside a pack', one([{ name: 'Concor 5', strength: '30 tab' }], 'Concor 5 mg'), '0'); eq('a number in a word is not a strength', one([{ name: 'Vitamin B12', strength: '1000 mcg' }], 'Vitamin B12 1000 mcg'), '0');
const syr = { name: 'Suprax', strength: '100mg/5ml' }, cap = { name: 'Suprax', strength: '100 mg' };
eq('per ml', one([syr], 'Suprax 100mg/ml'), '?0'); eq('same per ml', one([syr], 'Suprax 20mg/ml'), '0'); eq('liquid is not solid', one([cap], 'Suprax 100mg/5ml'), '?0'); eq('… and back', one([syr], 'Suprax', { strength: '100 mg' }), '?0'); eq('both stocked', one([cap, syr], 'Suprax 100mg/5ml'), '1'); eq('both, solid', one([cap, syr], 'Suprax 100 mg'), '0');
eq('unit matters', one([{ name: 'Zed', strength: '5%' }], 'Zed 5 mg'), '?0');
// --- small amounts
eq('cents', roundMoney(3 * 1.1, 2), 3.3); eq('half a cent up', roundMoney(1.005, 2), 1.01); eq('three decimals', roundMoney(0.1255, 3), 0.126); eq('whole', roundMoney(5000, 0), 5000);
eq('first price', [0.35, 0.5, 1.1, 0.004, 0, 8000].map(firstPrice), [0.44, 0.63, 1.38, 0.01, 0, 10000]);
console.log(bad ? `${bad} of ${n} FAILED` : `all ${n} good`); process.exit(bad ? 1 : 0);
