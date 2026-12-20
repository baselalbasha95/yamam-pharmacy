// Optional sample data (ticked on the first-owner screen) so the app can be tried. Settings › "Delete all data" wipes it.
import { db, uid, type Item, type Batch, type Sale, type Move } from './db';
import { addDays, today } from './util';

// Sample items from the Royvit Pharma price list (a real supplier list): 74 products with barcodes and both prices.
// [name (Arabic), Latin name, description, form, pack, category, public price, pharmacist price (cost), barcode]
type Row = [string, string, string, string, string, string, number, number, string];
const SAMPLE: Row[] = [["جوينتاروي", "JOINTA ROY", "لتعزيز صحة المفاصل ومرونتها", "مضغوطات", "60 مضغوطة", "مضغوطات", 1300, 1040, "8683143887466"], ["روي د3 & ك2", "ROY D3&K2", "دعم صحة القلب والعظام", "مضغوطات", "30 مضغوطة", "مضغوطات", 900, 720, "8683143887312"], ["روي فلكس", "ROYFLEX TAB", "دعم للعظام والمفاصل", "مضغوطات", "30 مضغوطة", "مضغوطات", 500, 430, "8683143887107"], ["جينكوروي", "GINKOROY", "يدعم صحة الدماغ", "مضغوطات", "15 مضغوطة", "مضغوطات", 600, 480, "8683143887497"], ["ملتي روي", "MULTIROY", "المجموعة الكاملة للجسم", "مضغوطات", "30 مضغوطة", "مضغوطات", 500, 430, "8683143887534"], ["روي مان", "ROYMAN", "مقوي خصوبة للرجال", "مضغوطات", "30 مضغوطة", "مضغوطات", 1100, 880, "8683143887213"], ["روي ومان", "ROYWOMAN", "مقوي خصوبة للنساء", "مضغوطات", "30 مضغوطة", "مضغوطات", 1200, 960, "8683143887220"], ["فوليروي", "FOLIROY", "فوليك أسيد 5 ملغ", "مضغوطات", "50 مضغوطة", "مضغوطات", 300, 250, "8683143887121"], ["بريغناروي", "PREGNAROY", "الأمومة", "مضغوطات", "30 مضغوطة", "مضغوطات", 500, 430, "8683143887138"], ["روي بيون", "ROYBION", "ب كومبلكس", "مضغوطات", "30 مضغوطة", "مضغوطات", 350, 280, "8683143887206"], ["روي بيون", "ROYBION", "ب كومبلكس", "مضغوطات", "50 مضغوطة", "مضغوطات", 450, 360, "8683143887091"], ["فيروي زد ان", "FEROY ZN", "حديد، زنك، فوليك، ب12، فيت سي", "مضغوطات", "30 مضغوطة", "مضغوطات", 450, 360, "8683143887299"], ["أوبتي روي", "OPTIROY", "العناية بالنظر", "مضغوطات", "30 مضغوطة", "مضغوطات", 800, 650, "8683143887626"], ["ديابو روي", "DIABOROY", "العناية بالسكري", "مضغوطات", "30 مضغوطة", "مضغوطات", 600, 480, "8683143887640"], ["بريفكتاروي", "PERFECTAROY", "للعناية بالشعر والأظافر وبشرة صحية", "مضغوطات", "60 مضغوطة", "مضغوطات", 1500, 1200, "8683143887701"], ["بريفكتاروي", "PERFECTAROY", "للعناية بالشعر والأظافر وبشرة صحية", "مضغوطات", "30 مضغوطة", "مضغوطات", 800, 650, "8683143887305"], ["سيناروي", "SENAROY", "ملين طبيعي", "مضغوطات", "20 مضغوطة", "مضغوطات", 450, 360, "8683143887503"], ["ميلاروي", "MELAROY", "منوم بدون إدمان", "مضغوطات", "30 مضغوطة", "مضغوطات", 450, 360, "8683143887770"], ["روي ارجين", "ROYARGIN CAPSULE", "الأرجنين 1000 ملغ", "كبسولات", "30 كبسولة", "كبسولات", 750, 600, "8683143887411"], ["بروستاروي", "PROSTAROY", "يدعم صحة البروستات", "كبسولات", "30 كبسولة", "كبسولات", 1250, 1000, "8683143887732"], ["كارديوروي", "CARDIOROY", "دعم صحة القلب", "كبسولات", "30 كبسولة", "كبسولات", 1230, 1000, "8683143887879"], ["رويفت", "ROYFIT", "كبسول التنحيف", "كبسولات", "60 كبسولة", "كبسولات", 2500, 2000, "8683143887169"], ["هوستاروي", "HUSTAROY", "مضاد للسعال بالزعتر البري", "شراب", "100 مل", "شرابات", 450, 360, "8683143887572"], ["رويشيكوم", "ROYCHICUM", "مهدئ للسعال بزهرة الربيع", "شراب", "100 مل", "شرابات", 500, 400, "8683143887589"], ["روميغا 3", "ROMEGA 3", "زيت السمك ودعم النشاط والذاكرة", "شراب", "150 مل", "شرابات", 700, 550, "8683143887596"], ["روي سبان", "ROYSPAN", "أوراق اللبلاب وزعتر البري", "شراب", "100 مل", "شرابات", 450, 400, "8683143887336"], ["روي توس", "ROYTUS", "تركيبة مطورة حال للبلغم ومضاد للتشنج", "شراب", "100 مل", "شرابات", 550, 440, "8683143887343"], ["بولدو روي", "BOLDOROY", "يحسن عمل الجهاز الهضمي", "شراب", "100 مل", "شرابات", 600, 475, "8683143887350"], ["روي ارجين", "ROYARGIN SYRUP", "أرجنين مع مجموعة فيتامينات", "شراب", "100 مل", "شرابات", 550, 440, "8683143887404"], ["بوناروي", "BONAROY", "شراب مقوي للعظام", "شراب", "100 مل", "شرابات", 350, 300, "8683143887442"], ["ملتي روي", "MULTROY", "شراب فيتامينات للأطفال", "شراب", "100 مل", "شرابات", 500, 400, "8683143887428"], ["فيروي شراب", "FEROY", "حديد، زنك، فوليك، ب12، فيت سي", "شراب", "200 مل", "شرابات", 650, 520, "8683143887473"], ["روزينك", "ROZINC", "شراب الزنك للأطفال", "شراب", "100 مل", "شرابات", 450, 360, "8683143887510"], ["كارني روي", "CARNIROY", "كارنيتين 1000 ملغ", "شراب", "150 مل", "شرابات", 700, 550, "8683143887718"], ["روسمارت", "ROSMART", "داعم للذكاء عند الأطفال", "شراب", "100 مل", "شرابات", 950, 750, "8683143887855"], ["بوناروي", "BONAROY", "شراب مقوي للعظام", "شراب", "200 مل", "شرابات", 550, 450, "8684898729063"], ["روي ارجين بلس", "ROYARGIN PLUS", "أرجنين مع مجموعة فيتامينات", "شراب", "200 مل", "شرابات", 750, 620, "8683143887688"], ["زينكوروي", "ZINCOROY", "للمغص والنفخة", "نقط", "30 مل", "نقط", 400, 320, "8683143887367"], ["د3 روي", "D3 ROY", "فيتامين د3", "نقط", "20 مل", "نقط", 300, 250, "8683143887374"], ["ميلاروي نقط", "MELAROY", "نقط منوم للأطفال", "نقط", "30 مل", "نقط", 500, 400, "8683143887558"], ["روميتيكون", "ROMETIKON", "طارد للغازات والمغص", "نقط", "30 مل", "نقط", 400, 320, "8683143887787"], ["محلي روسويت", "ROSWEET", "بديل السكر الآمن لجميع المرضى، 1000 نقطة", "نقط", "25 مل", "نقط", 400, 335, "8683143887923"], ["روكسيديل 5%", "ROXDIL", "لعلاج تساقط الشعر", "بخاخ", "45 مل", "بخاخات", 500, 400, "8683143887008"], ["روكسيديل ب12", "ROXDIL B12", "مقوي للشعر", "بخاخ", "45 مل", "بخاخات", 750, 600, "8683143887329"], ["روي سكاب", "ROYSCAP", "بخاخ الجرب والقمل", "بخاخ", "50 مل", "بخاخات", 400, 320, "8683143887282"], ["بانتي روي 10%", "PANTIROY", "مرهم جلدي رغوي", "بخاخ", "50 مل", "بخاخات", 450, 360, "8683143887022"], ["رويفيكس بخاخ", "ROYFIX SPRAY", "مسكن ألم", "بخاخ", "75 مل", "بخاخات", 600, 500, "8683143887015"], ["ديكلوروي", "DICLOROY", "مسكن ألم فوري", "بخاخ", "75 مل", "بخاخات", 700, 550, "8683143887398"], ["رومثرين 5%", "ROYMESRIN 5%", "بخاخ الجرب والقمل", "بخاخ", "50 مل", "بخاخات", 500, 400, "8683143887794"], ["رومثرين 2.5%", "ROYMESRIN 2.5%", "بخاخ الجرب والقمل للأطفال", "بخاخ", "50 مل", "بخاخات", 450, 360, "8683143887800"], ["كاليروي", "KALIROY", "للرمل والحصيات", "فوار", "15 قرص فوار", "فوارات", 600, 475, "8683143887145"], ["فوار سي + كالسيوم", "VITAMIN C + CALCIUM", "فيتامين سي 1000 ملغ + كالسيوم 500 ملغ", "فوار", "18 قرص فوار", "فوارات", 450, 360, "8683143887183"], ["فوار سي + زنك + د3", "VITAMIN C + ZINC + D3", "فيتامين سي 1000 ملغ + زنك 10 ملغ + د3 25 مكغ", "فوار", "18 قرص فوار", "فوارات", 450, 360, "8683143887152"], ["ملتي روي فوار", "MULTIROY EFF", "فيتامينات متعددة", "فوار", "20 قرص فوار", "فوارات", 500, 400, "8683143887930"], ["كاستروي", "CASTROY", "زيت الخروع، ملين", "سوفت جل", "20 كبسولة جيلاتين", "سوفت جلاتين", 450, 360, "8683143887459"], ["روميغا 3 كبسول", "ROMEGA 3 SOFTGEL", "حب أوميغا 3", "سوفت جل", "30 كبسولة جيلاتين", "سوفت جلاتين", 1100, 900, "8683143887480"], ["روي إي 450", "ROY E 450", "فيتامين إي 450 ملغ", "سوفت جل", "20 كبسولة جيلاتين", "سوفت جلاتين", 850, 680, "8683143887862"], ["ريناروي K", "RENAROY-K", "علاج للحصيات", "ظروف", "10 ظروف", "ظروف", 750, 600, "8683143887824"], ["موكو روي 1200 ملغ", "MOCU-ROY", "مذيب وحال للبلغم", "ظروف", "10 ظروف", "ظروف", 600, 500, "8683143887831"], ["انترافلور 250 ملغ", "ENTRAFLOR", "بروبيوتيك البكتريا النافعة، حماية الجهاز الهضمي", "ظروف", "10 ظروف", "ظروف", 550, 440, "8683143887961"], ["نيفروكران", "NEFROCRAN", "دعم صحة المسالك البولية وتعزيز المناعة", "ظروف", "6 ظروف", "ظروف", 1000, 800, "8684898729001"], ["روليس", "ROLIS", "للقضاء على القمل وبيضها", "شامبو", "150 مل", "شامبو وغسول", 350, 285, "8683143887848"], ["روكسيديل ب12 شامبو", "ROXIDIL B12 SHAMPOO", "لعلاج تساقط الشعر وتغذية بصيلات الشعر", "شامبو", "300 مل", "شامبو وغسول", 750, 600, "8683143887817"], ["سيلفاركس", "SILVAREX", "لعلاج القشرة المعندة والصدفية", "شامبو", "250 مل", "شامبو وغسول", 750, 600, ""], ["سيلفالاكت", "SILVALACT", "غسول نسائي مدعم بلاكتات الفضة", "غسول", "250 مل", "شامبو وغسول", 500, 400, "8683143887985"], ["دكتور بان", "DR PAN", "يقوي الشعر مدعم بالكيراتين والفيتامينات", "شامبو", "300 مل", "شامبو وغسول", 700, 560, ""], ["سيلفا سيروم تفتيح", "SILVA WHITENING SERUM", "سيروم لتفتيح البشرة المضاعف (توحيد لون البشرة)", "سيروم", "50 مل", "سيرومات البشرة", 1050, 850, "8684898729049"], ["سيلفا سيروم سي وكولاجين", "SILVA C & COLLAGEN SERUM", "لبشرة أكثر نضارة", "سيروم", "50 مل", "سيرومات البشرة", 1050, 850, "8684898729032"], ["سيلفا سيروم بيلينغ", "SILVA PEELING SERUM", "للتقشير اللطيف، بتركيبة جديدة", "سيروم", "50 مل", "سيرومات البشرة", 1050, 850, "8684898729025"], ["سيلفا سيروم أوميغا", "SILVA HY SERUM", "مغذي للبشرة المتعبة ومضاد تجاعيد", "سيروم", "50 مل", "سيرومات البشرة", 1050, 850, "8684898729056"], ["سيلفا سيروم أكني", "SILVA ACNE SERUM", "لحب الشباب والندب والبقع الداكنة", "سيروم", "50 مل", "سيرومات البشرة", 1050, 850, "8684898729018"], ["دكتور وايت بلس", "DR WHITE PLUS", "تبييض وتفتيح البشرة وإزالة الكلف والنمش والبقع العمرية", "كريم", "30 مل", "كريمات", 900, 750, "8683143887763"], ["دكتور صن وايت", "DR SUN WHITE", "يحمي البشرة من حروق الشمس والتصبغات الجلدية", "كريم", "50 مل", "كريمات", 900, 750, "8683143887756"], ["سيلفا صن بيج", "SILVA SUN BEIGE", "يحمي البشرة من حروق الشمس والتصبغات الجلدية", "كريم", "50 مل", "كريمات", 900, 750, ""]];

export async function loadSample() {
  if ((await db.items.count()) > 0) return;
  const { SAMPLE_ICONS, iconUrl } = await import('./sampleIcons');
  const items: Item[] = [], batches: Batch[] = [], moves: Move[] = [];
  const t = today();
  SAMPLE.forEach(([name, nameEn, generic, form, strength, category, price, cost, barcode], i) => {
    const id = uid();
    items.push({ id, name, nameEn, generic, form, strength, category, company: 'Royvit Pharma', price, officialPrice: price, minStock: 10, rx: false, barcode: barcode || undefined, icon: SAMPLE_ICONS[barcode || nameEn + '|' + strength] ? iconUrl(SAMPLE_ICONS[barcode || nameEn + '|' + strength]) : undefined, createdAt: Date.now() });
    const qty = i % 9 === 0 ? 4 : 20 + ((i * 13) % 60);
    const exp = i % 7 === 0 ? addDays(t, 40 + i) : addDays(t, 200 + i * 23);
    const add = (q: number, expiry: string, no: string) => { const b: Batch = { id: uid(), itemId: id, qty: q, expiry, cost, createdAt: Date.now(), batchNo: no }; batches.push(b); moves.push({ id: uid(), at: Date.now(), batchId: b.id, itemId: id, delta: q, ref: 'sample' }); };
    add(qty, exp, 'S' + (100 + i));
    if (i % 5 === 0) add(3, addDays(t, -10), 'OLD' + i);
  });
  // 30 days of sample sales
  const sales: Sale[] = [];
  let no = 1;
  for (let d = 30; d >= 1; d--) {
    const n = 4 + ((d * 7) % 9);
    for (let k = 0; k < n; k++) {
      const a = items[(d * 3 + k * 5) % items.length], b = items[(d + k * 11) % items.length];
      const lines = [a, b].filter((x, j) => j === 0 || x.id !== a.id).slice(0, 1 + (k % 2)).map((it) => ({ itemId: it.id, name: it.name, qty: 1 + (k % 3), price: it.price, cost: SAMPLE[items.indexOf(it)][7] }));
      const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
      const at = new Date(addDays(t, -d) + 'T09:00:00').getTime() + k * 37 * 60000;
      sales.push({ id: uid(), no: 'S-' + no++, at, lines, discount: 0, total, paid: total, method: (['cash', 'cash', 'shamcash', 'cash', 'syriatel'] as const)[k % 5] });
    }
  }
  const c1 = uid(), s1 = uid();
  await db.transaction('rw', [db.items, db.batches, db.moves, db.sales, db.customers, db.suppliers, db.ledger, db.settings], async () => {
    await db.items.bulkAdd(items);
    await db.batches.bulkAdd(batches);
    await db.moves.bulkAdd(moves);
    await db.ledger.bulkAdd([{ id: uid(), at: Date.now(), partyId: c1, party: 'customer', delta: 1250, ref: 'sample' }, { id: uid(), at: Date.now(), partyId: s1, party: 'supplier', delta: 15000, ref: 'sample' }]);
    await db.sales.bulkAdd(sales);
    await db.customers.bulkAdd([
      { id: c1, name: 'أبو محمد', phone: '0933000000', chronic: 'سكري + مفاصل', allergies: 'بنسلين', balance: 1250, createdAt: Date.now(), refills: [
        { itemId: items.find((i) => i.name === 'ديابو روي')!.id, name: 'ديابو روي', everyDays: 30, last: addDays(t, -28) },
        { itemId: items.find((i) => i.name === 'جوينتاروي')!.id, name: 'جوينتاروي', everyDays: 60, last: addDays(t, -10) },
      ] },
      { id: uid(), name: 'أم أحمد', phone: '0944000000', balance: 0, createdAt: Date.now(), refills: [{ itemId: items.find((i) => i.name === 'د3 روي')!.id, name: 'د3 روي', everyDays: 45, last: addDays(t, -50) }] },
    ]);
    await db.suppliers.bulkAdd([
      { id: s1, name: 'رويفت فارما (Royvit Pharma)', phone: '011000000', rep: 'سامر', balance: 15000, createdAt: Date.now() },
      { id: uid(), name: 'مستودع النور', phone: '011111111', balance: 0, createdAt: Date.now() },
    ]);
    await db.settings.put({ key: 'sample', value: true });
  });
}

/** Sample medicines get our drawn icons: any of them with no picture and no icon, every time (cheap and safe to repeat,
 *  so items that arrive later by sync are covered too); and once per device, also over icons the AI drew earlier.
 *  Returns how many it filled. */
export async function applySampleIcons(): Promise<number> {
  let replaceAI = false;
  try { replaceAI = !localStorage.getItem('sampleIcons1'); } catch { /* */ }
  const items = await db.items.filter((i) => i.company === 'Royvit Pharma' && !i.image && (!i.icon || (replaceAI && !i.icon.includes('data-yp')))).toArray();
  let n = 0;
  if (items.length) {
    const { SAMPLE_ICONS, iconUrl } = await import('./sampleIcons');
    for (const it of items) {
      const svg = SAMPLE_ICONS[it.barcode || (it.nameEn || '') + '|' + (it.strength || '')];
      if (svg) { await db.items.update(it.id, { icon: iconUrl(svg) }); n++; }
    }
  }
  if (replaceAI && (await db.items.count()) > 0) try { localStorage.setItem('sampleIcons1', '1'); } catch { /* */ }
  return n;
}
