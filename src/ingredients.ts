// Offline medicine safety (v0.37): what is really in each medicine, duplicates and allergies on the invoice, and in-stock substitutes.
// No AI and no internet. RULE: anything this file does not fully understand must be reported as "not (fully) checked" or "check the box",
// never passed over in silence. It is a warning for the pharmacist, not proof that a sale is safe.
import type { Item } from './db';

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** Lower case, no accents, one spelling per Arabic letter, Latin digits. */
export const plain = (s?: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ',').replace(/[^\S\n]+/g, ' ').trim();

// ---------- the dictionary ----------
type Fam = 'penicillin' | 'cephalosporin' | 'sulfa' | 'nsaid' | 'macrolide' | 'quinolone' | 'tetracycline' | 'opioid' | 'vitamin';
/** One key per ingredient, its family (for allergies), and the spellings we may meet (small spelling differences are handled by `loose`). */
const DRUGS: [string, Fam | '', string][] = [
  ['paracetamol', '', 'acetaminophen|panadol|cetamol|بنادول|بانادول|سيتامول|باراسيتامول|بارسيتامول|اسيتامينوفين'],
  ['ibuprofen', 'nsaid', 'brufen|advil|ايبوبروفين|ايبوبرفين|ابوبروفين|ايبوبروفن|بروفين|بروفن'], ['diclofenac', 'nsaid', 'voltaren|ديكلوفيناك|ديكلوفناك|فولتارين'], ['naproxen', 'nsaid', 'نابروكسين'],
  ['aspirin', 'nsaid', 'acetylsalicylic acid|asa|اسبرين|اسبيرين|حمض اسيتيل ساليسيليك|استيل ساليسيليك'], ['ketoprofen', 'nsaid', 'كيتوبروفين'], ['ketorolac', 'nsaid', 'كيتورولاك'],
  ['meloxicam', 'nsaid', 'ميلوكسيكام'], ['piroxicam', 'nsaid', 'بيروكسيكام'], ['indomethacin', 'nsaid', 'indometacin|اندوميتاسين|اندوميثاسين'], ['mefenamic acid', 'nsaid', 'mefenamic|حمض الميفيناميك|ميفيناميك'],
  ['celecoxib', 'nsaid', 'سيليكوكسيب'], ['etoricoxib', 'nsaid', 'ايتوريكوكسيب'], ['lornoxicam', 'nsaid', 'لورنوكسيكام'], ['nimesulide', 'nsaid', 'نيميسوليد'], ['aceclofenac', 'nsaid', 'اسيكلوفيناك'],
  ['amoxicillin', 'penicillin', 'amoxycillin|amoxicilline|اموكسيسيلين|اموكسيسللين|اموكسيسيللين'], ['ampicillin', 'penicillin', 'امبيسيلين|امبيسللين'], ['penicillin', 'penicillin', 'benzylpenicillin|phenoxymethylpenicillin|penicillin v|penicillin g|pcn|penicillins|بنسلينات|بنسلين|بنسيلين|بينسيلين|بنسللين'],
  ['benzathine penicillin', 'penicillin', 'benzathine benzylpenicillin|penicillin g benzathine|benzylpenicillin benzathine|بنزاتين بنسلين|بنسلين بنزاتين'], ['cloxacillin', 'penicillin', 'كلوكساسيلين'], ['flucloxacillin', 'penicillin', 'فلوكلوكساسيلين'], ['piperacillin', 'penicillin', 'بيبراسيلين'], ['clavulanic acid', '', 'clavulanate|acide clavulanique|clavulanate potassium|potassium clavulanate|كلافولانيك|حمض الكلافولانيك|حمض كلافولانيك|كلافولانات'],
  ['cefixime', 'cephalosporin', 'سيفيكسيم'], ['cefuroxime', 'cephalosporin', 'cefuroxime axetil|سيفوروكسيم'], ['cephalexin', 'cephalosporin', 'cefalexin|سيفالكسين|سيفاليكسين'], ['cefadroxil', 'cephalosporin', 'سيفادروكسيل'], ['ceftriaxone', 'cephalosporin', 'سيفترياكسون'],
  ['cefdinir', 'cephalosporin', 'سيفدينير'], ['cefotaxime', 'cephalosporin', 'سيفوتاكسيم'], ['cefaclor', 'cephalosporin', 'سيفاكلور'], ['cefpodoxime', 'cephalosporin', 'سيفبودوكسيم'], ['cefprozil', 'cephalosporin', 'سيفبروزيل'],
  ['azithromycin', 'macrolide', 'ازيثرومايسين|ازيترومايسين|ازيتروميسين'], ['clarithromycin', 'macrolide', 'كلاريثرومايسين|كلاريتروميسين'], ['erythromycin', 'macrolide', 'اريثرومايسين|اريتروميسين'],
  ['ciprofloxacin', 'quinolone', 'سيبروفلوكساسين'], ['levofloxacin', 'quinolone', 'ليفوفلوكساسين'], ['moxifloxacin', 'quinolone', 'موكسيفلوكساسين'], ['ofloxacin', 'quinolone', 'اوفلوكساسين'], ['norfloxacin', 'quinolone', 'نورفلوكساسين'],
  ['doxycycline', 'tetracycline', 'دوكسيسيكلين|دوكسيسايكلين'], ['tetracycline', 'tetracycline', 'تتراسيكلين|تيتراسيكلين|تتراسايكلين'], ['minocycline', 'tetracycline', 'مينوسيكلين'],
  ['sulfamethoxazole', 'sulfa', 'sulphamethoxazole|سلفاميثوكسازول|سلفاميتوكسازول'], ['co-trimoxazole', 'sulfa', 'cotrimoxazole|bactrim|باكتريم|كوتريموكسازول'], ['co-amoxiclav', 'penicillin', 'augmentin|اوغمنتين|اوجمنتين|اغمنتين|اوكمنتين'], ['sulfadiazine', 'sulfa', 'silver sulfadiazine|سلفاديازين|سلفاديازين الفضه'], ['sulfasalazine', 'sulfa', 'سلفاسالازين'], ['trimethoprim', '', 'تريميثوبريم'],
  ['codeine', 'opioid', 'كودئين|كودايين|كودين'], ['tramadol', 'opioid', 'ترامادول'], ['morphine', 'opioid', 'مورفين'], ['metronidazole', '', 'ميترونيدازول|مترونيدازول'],
  ['omeprazole', '', 'اوميبرازول'], ['esomeprazole', '', 'ايسوميبرازول|ايزوميبرازول'], ['pantoprazole', '', 'بانتوبرازول'], ['lansoprazole', '', 'لانسوبرازول'], ['famotidine', '', 'فاموتيدين'], ['domperidone', '', 'دومبيريدون'], ['metoclopramide', '', 'ميتوكلوبراميد'],
  ['loratadine', '', 'لوراتادين'], ['desloratadine', '', 'ديسلوراتادين'], ['cetirizine', '', 'سيتيريزين|سيتريزين'], ['chlorpheniramine', '', 'chlorphenamine|كلورفينيرامين'], ['pseudoephedrine', '', 'سودوايفيدرين|بسودوايفيدرين'], ['caffeine', '', 'كافيين'],
  ['metformin', '', 'ميتفورمين|متفورمين'], ['glimepiride', '', 'غليميبيريد|جليميبيريد'], ['gliclazide', '', 'غليكلازيد|جليكلازيد'], ['amlodipine', '', 'املوديبين'], ['bisoprolol', '', 'بيسوبرولول'], ['atenolol', '', 'اتينولول'], ['losartan', '', 'لوسارتان'], ['valsartan', '', 'فالسارتان'],
  ['atorvastatin', '', 'اتورفاستاتين'], ['rosuvastatin', '', 'روزوفاستاتين'], ['simvastatin', '', 'سيمفاستاتين'], ['clopidogrel', '', 'كلوبيدوغريل|كلوبيدوجريل'], ['warfarin', '', 'وارفارين'], ['furosemide', '', 'فوروسيميد|فوروسيمايد'], ['hydrochlorothiazide', '', 'هيدروكلوروتيازيد|هيدروكلوروثيازيد'],
  ['salbutamol', '', 'albuterol|سالبوتامول'], ['prednisolone', '', 'بريدنيزولون|بريدنيسولون'], ['dexamethasone', '', 'ديكساميثازون|ديكساميتازون'], ['levothyroxine', '', 'thyroxine|ليفوثيروكسين|ليفوتيروكسين'], ['minoxidil', '', 'مينوكسيديل'], ['permethrin', '', 'بيرميثرين|بيرمترين'],
  // vitamins, minerals and supplements: often in two products at once on purpose, so a repeat is only a note
  ['vitamin c', 'vitamin', 'ascorbic acid|vit c|فيتامين سي|فيتامين ج|فيت سي'], ['vitamin d3', 'vitamin', 'cholecalciferol|colecalciferol|vitamin d|vit d3|vit d|فيتامين د3|فيتامين د|فيتامين دال|د3'], ['vitamin b12', 'vitamin', 'cyanocobalamin|methylcobalamin|b12|vit b12|b 12|vitamin b 12|ب12|فيتامين ب12'],
  ['vitamin e', 'vitamin', 'tocopherol|vit e|فيتامين اي|فيتامين ه'], ['vitamin b complex', 'vitamin', 'b complex|b-complex|ب كومبلكس|فيتامين ب كومبلكس|ب مركب'], ['multivitamins', 'vitamin', 'multivitamin|فيتامينات متعدده|مجموعه فيتامينات'], ['folic acid', 'vitamin', 'folate|فوليك|فوليك اسيد|حمض الفوليك'],
  ['iron', 'vitamin', 'ferrous sulfate|ferrous fumarate|ferrous gluconate|ferrous|حديد'], ['zinc', 'vitamin', 'zinc sulfate|zinc gluconate|زنك'], ['calcium', 'vitamin', 'calcium carbonate|calcium citrate|كالسيوم'], ['magnesium', 'vitamin', 'magnesium oxide|magnesium citrate|مغنزيوم|مغنيزيوم|ماغنسيوم'],
  ['omega 3', 'vitamin', 'omega-3|fish oil|اوميغا 3|حب اوميغا 3|زيت السمك'], ['arginine', 'vitamin', 'l-arginine|ارجنين|الارجنين'], ['carnitine', 'vitamin', 'l-carnitine|كارنيتين'],
];
const FAMILIES: Record<Fam, { name: [string, string]; words: string }> = {
  penicillin: { name: ['عيلة البنسلين', 'the penicillin family'], words: '' },
  cephalosporin: { name: ['عيلة السيفالوسبورين', 'the cephalosporin family'], words: 'cephalosporin|cephalosporins|cefalosporin|سيفالوسبورين|سيفالوسبورينات' },
  sulfa: { name: ['عيلة السلفا', 'the sulfa family'], words: 'sulfa|sulpha|sulfas|sulfonamide|sulfonamides|sulfamide|سلفا|سلفات|سلفاميد|سلفوناميد|سلفوناميدات' },
  nsaid: { name: ['مضادات الالتهاب (متل البروفين والأسبرين)', 'anti-inflammatories (like ibuprofen and aspirin)'], words: 'nsaid|nsaids|anti inflammatory|anti-inflammatory|مضادات الالتهاب|مضاد التهاب|مضادات التهاب' },
  macrolide: { name: ['عيلة الماكروليد', 'the macrolide family'], words: 'macrolide|macrolides|ماكروليد|ماكروليدات' },
  quinolone: { name: ['عيلة الكينولون', 'the quinolone family'], words: 'quinolone|quinolones|fluoroquinolone|fluoroquinolones|كينولون|كينولونات' },
  tetracycline: { name: ['عيلة التتراسيكلين', 'the tetracycline family'], words: 'tetracyclines' },
  opioid: { name: ['عيلة الأفيونات', 'the opioid family'], words: 'opioid|opioids|opiate|opiates|افيونات|مورفينات' },
  vitamin: { name: ['الفيتامينات', 'vitamins'], words: '' },
};
/** Families told by the ending or the beginning of the name, for drugs that are not in the list. */
const STEMS: [RegExp, Fam][] = [
  [/cillins?$|(سيلين|سلين|سللين)$/, 'penicillin'], [/^(cef|ceph)|^سيف/, 'cephalosporin'], [/floxacin$|فلوكساسين$/, 'quinolone'], [/cyclines?$|(سيكلين|سايكلين)$/, 'tetracycline'],
  [/(oxicam|profen|fenac|coxib)$|(وكسيكام|بروفين|فيناك|فناك|كوكسيب)$/, 'nsaid'], [/(thromycin|^spiramycin|^josamycin)$|(ثرومايسين|ترومايسين|تروميسين|^سبيرامايسين|^سبيراميسين)$/, 'macrolide'],
  [/^sul(f|ph)a(?!te)|^سلفا(?!ت)/, 'sulfa'], [/(codone|morphone|orphine|codeine)$|^(fentanyl|methadone|tapentadol|pethidine|meperidine)$/, 'opioid'],
];
/** A name for a fixed pair, so both ways of writing it are the same medicine. */
const PAIRS: Record<string, string[]> = { 'co-trimoxazole': ['sulfamethoxazole', 'trimethoprim'], 'co-amoxiclav': ['amoxicillin', 'clavulanic acid'] };
/** Spelling differences that never change the drug: doubled letters, ph/f, th/t, y/i, a silent final e; in Arabic the ي and ث/ت. */
const loose = (w: string) => w.replace(/ph/g, 'f').replace(/th/g, 't').replace(/y/g, 'i').replace(/ث/g, 'ت').replace(/ي/g, '').replace(/(.)\1+/g, '$1').replace(/([a-z]{4})e$/, '$1');
const KEY = new Map<string, string>(), LOOSE = new Map<string, string>(), FAM = new Map<string, Fam>(), AR = new Map<string, string>(), FAMWORD = new Map<string, Fam>();
for (const [k, fam, alt] of DRUGS) {
  const names = [k, ...alt.split('|')];
  for (const n of names) { const p = plain(n); KEY.set(p, k); if (p.length >= 5) { const l = loose(p); LOOSE.set(l, LOOSE.has(l) && LOOSE.get(l) !== k ? '' : k); } } // two drugs that look alike: no loose match for either
  if (fam) FAM.set(k, fam); AR.set(k, names.slice(1).reverse().find((n) => /[ء-ي]/.test(n)) || k);
}
/** The name to show where the last spelling in the list is not the usual one. */
for (const [k, n] of [['paracetamol', 'باراسيتامول'], ['ibuprofen', 'ايبوبروفين'], ['diclofenac', 'ديكلوفيناك'], ['aspirin', 'اسبرين'], ['amoxicillin', 'اموكسيسيلين'], ['ampicillin', 'امبيسيلين'], ['penicillin', 'بنسلين'], ['clavulanic acid', 'حمض الكلافولانيك'], ['sulfadiazine', 'سلفاديازين'], ['vitamin c', 'فيتامين سي'], ['vitamin d3', 'فيتامين د3'], ['vitamin e', 'فيتامين هـ'], ['vitamin b complex', 'فيتامين ب مركب'], ['multivitamins', 'فيتامينات متعددة'], ['omega 3', 'اوميغا 3'], ['arginine', 'ارجنين']]) AR.set(k, n);
for (const [f, d] of Object.entries(FAMILIES) as [Fam, { words: string }][]) for (const w of d.words.split('|')) if (w) FAMWORD.set(plain(w), f);
const famOf = (k: string): Fam | undefined => FAM.get(k) || (DRUGS.some((d) => d[0] === k) ? undefined : STEMS.find(([re]) => re.test(k))?.[1]);

const set = (s: string) => new Set(s.split('|').map(plain));
const MINERAL = set('sodium|potassium|calcium|magnesium|zinc|صوديوم|بوتاسيوم|كالسيوم|مغنزيوم|مغنيزيوم|ماغنسيوم|زنك');
const SALT = set('hydrochloride|hcl|dihydrochloride|chlorhydrate|sodium|potassium|calcium|magnesium|sulfate|sulphate|maleate|besylate|besilate|mesylate|tartrate|succinate|fumarate|gluconate|citrate|phosphate|acetate|oxide|carbonate|trihydrate|dihydrate|monohydrate|anhydrous|diethylamine|epolamine|bromide|hydrobromide|nitrate|axetil|proxetil|صوديوم|بوتاسيوم|كالسيوم|مغنيزيوم|هيدروكلوريد|هيدروكلورايد|سلفات|كبريتات|فومارات|غلوكونات|سيترات|سترات');
/** Words around an ingredient that say nothing about what is in it. */
const NOISE = set('tablet|tablets|tab|tabs|capsule|capsules|cap|caps|comprime|comprimes|gelule|gelules|syrup|sirop|suspension|susp|solution|sol|injection|inj|ampoule|ampoules|amp|vial|cream|creme|ointment|gel|drops|spray|powder|sachet|sachets|effervescent|film|coated|fc|oral|usp|bp|ep|ph.eur|eq|equivalent|to|as|of|the|acid|salt|base|de|sr|xr|er|cr|mr|la|xl|lp|retard|forte|plus|extra|micronized|micronised|مضغوطات|مضغوطه|مضغوط|اقراص|قرص|حبوب|حب|حبه|كبسول|كبسولات|كبسوله|شراب|معلق|نقط|قطره|امبول|امبولات|كريم|مرهم|جل|بخاخ|بودره|ظرف|ظروف|فوار|فوارات|للاطفال|للكبار|اطفال|كبار|ماده|فعاله|و|مع|and|with|et|avec|mg|ml|mcg|g|iu|ملغ|مل|مديد|مديده|التحرر');
const PLACEHOLDER = set('unknown|n/a|na|none|no|-|غير معروف|لا يوجد|لا يعرف|مش معروف|بدون');
const DESCRIBES = /(^|\s)[وب]?(دعم|داعم|يدعم|لدعم|لتعزيز|تعزيز|يحسن|يحمي|حمايه|واقي|مقوي|يقوي|علاج|لعلاج|للعنايه|العنايه|مغذي|ملين|منوم|مسكن|خافض|مهدي|مهدئ|مضاد|طارد|مذيب|حال|مرطب|غسول|سيروم|محلي|بديل|مكمل|تركيبه|المجموعه|الامومه|تفتيح|تبييض|للتقشير|لبشره|للمغص|للرمل|للقضاء|لحب|للجسم|صحه|supports?|relie(f|ves)|treatment|helps?|supplement|moisturi[sz]er|sunscreen|cosmetic|various|care)(\s|$)/;

// ---------- reading text ----------
const UNITS = 'mg|mcg|µg|μg|ug|miu|iu|gm|g|kg|ml|%|ملغرام|ملجرام|ملغم|ملجم|ملغ|مجم|مج|مغ|مكغم|مكغ|مكجم|ميكروغرام|ميكروجرام|غرام|جرام|غم|جم|غ|مليون وحده|وحدات دوليه|وحده دوليه|وحدات|وحده|نقطه|مل';
/** 50 000 → 50000, 1,000 → 1000, 1.000.000 → 1000000; 0.125, 0,125 and 2,5 stay decimals. */
const numbers = (t: string) => t.replace(/(?<![\w.,])([1-9]\d{0,2})((?:[ ,]\d{3})+|(?:\.\d{3}){2,}|\.000)(?![\d])/g, (_, a: string, b: string) => a + b.replace(/[ ,.]/g, '')).replace(/(\d),(\d)/g, '$1.$2');
const DOSES = new RegExp(`\\d+(?:\\.\\d+)?(?:\\s*[+/]\\s*\\d+(?:\\.\\d+)?)*\\s*(?:${UNITS})(?=$|[^a-zء-ي])(?:\\s*/\\s*\\d*(?:\\.\\d+)?\\s*(?:ml|مل)(?=$|[^a-zء-ي]))?`, 'g');

/** The word, then without an attached و / ال / ب / ل. */
const bare = (w: string) => { const out = [w]; const m = /^(و?(?:بال|لل|ال|ب|ل)?)([ء-ي].*)$/.exec(w); if (m && m[1] && m[2].length > 1) out.push(m[2]); if (/^و[ء-ي]/.test(w)) out.push(w.slice(1)); return out; };
const lookup = (t: string) => { for (const x of bare(t)) { const k = KEY.get(x) || (x.length >= 5 ? LOOSE.get(loose(x)) : ''); if (k) return k; } return ''; };
interface Scan { keys: string[]; fams: Fam[]; left: string[] }
/** Every known name in a piece of text (longest first, up to 4 words) and the words that were not understood. */
function scan(text: string): Scan {
  const words = text.split(/[\s.:*'"،,؛;]+/).filter(Boolean).flatMap((w) => (w.includes('-') && !lookup(w) && !FAMWORD.has(w) ? w.split('-').filter(Boolean) : [w]));
  const keys: string[] = [], fams: Fam[] = [], left: string[] = []; let prev = '';
  for (let i = 0; i < words.length;) {
    let hit = 0;
    for (let n = Math.min(4, words.length - i); n > 0 && !hit; n--) {
      const t = words.slice(i, i + n).join(' '), k = lookup(t), f = k ? undefined : bare(t).map((x) => FAMWORD.get(x)).find(Boolean);
      // "atorvastatin calcium", "fenoprofen calcium": the mineral after a drug is its salt, not a second ingredient
      if (k && n === 1 && prev && bare(t).some((x) => MINERAL.has(x)) && FAM.get(prev) !== 'vitamin') { hit = 1; prev = ''; } else if (k) { keys.push(...(PAIRS[k] || [k])); prev = k; hit = n; } else if (f) { fams.push(f); prev = ''; hit = n; }
    }
    if (hit) { i += hit; continue; }
    const w = words[i++]; if (/^[\d.+/%()-]*$/.test(w) || bare(w).some((x) => NOISE.has(x) || SALT.has(x))) continue;
    left.push(w); prev = w;
  }
  return { keys, fams, left };
}

export interface Contents { /** ingredient keys, sorted */ keys: string[]; /** in the order they are written */ order: string[]; /** everything written was understood and every ingredient is one we know */ sure: boolean }
const memo = new Map<string, Contents>();
export function contentsOf(item: Pick<Item, 'generic'>): Contents {
  const t = item.generic || ''; let v = memo.get(t); if (!v) { if (memo.size > 5000) memo.clear(); memo.set(t, v = read(t)); } return v;
}
function read(text: string): Contents {
  const g = plain(text); if (!g || PLACEHOLDER.has(g)) return { keys: [], order: [], sure: false };
  const whole = lookup(g); if (whole) { const o = PAIRS[whole] || [whole]; return { keys: [...o].sort(), order: o, sure: true }; }
  // brackets hold another name, the salt ("as trihydrate") or the old description: they may add an ingredient, but words in them we do not know do not matter
  const inside: string[] = [];
  const out = numbers(g).replace(DOSES, ' ').replace(/[([]([^)\]]*)[)\]]/g, (_, x: string) => { if (!/^\s*(as|eq)\s/.test(x)) inside.push(x); return ' '; }).replace(/\sas\s+[a-z]+/g, (m) => (SALT.has(m.trim().slice(3).trim()) ? ' ' : m));
  const order: string[] = []; let sure = true;
  for (const part of out.split(/\s*[+/&,،؛;\n]\s*|\s+[-–]\s+|\s+(?:and|with|plus|et|avec|مع|و)\s+/)) {
    const { keys, fams, left } = scan(part); order.push(...keys);
    if (keys.length) { if (left.length || fams.length) sure = false; continue; }
    const name = left.join(' '); if (!name && !fams.length) continue;
    sure = false; // a description, or a name that is not in our list
    if (name.length < 3 || fams.length || DESCRIBES.test(plain(part)) || PLACEHOLDER.has(name) || left.length > (/[ء-ي]/.test(name) ? 1 : 2)) continue;
    order.push(name); if (famOf(name)) sure = true;
  }
  for (const x of inside) order.push(...scan(x).keys);
  const o = [...new Set(order)];
  // `sure` set by one part must not hide an unsure one before it
  return { keys: [...o].sort(), order: o, sure: sure && o.length > 0 && o.every((k) => AR.has(k) || !!famOf(k)) && !unsurePart(out) };
}
/** Is there a part (outside brackets) that is neither known, nor told by its stem? */
function unsurePart(out: string) {
  return out.split(/\s*[+/&,،؛;\n]\s*|\s+[-–]\s+|\s+(?:and|with|plus|et|avec|مع|و)\s+/).some((p) => { const { keys, fams, left } = scan(p); return fams.length > 0 || (left.length > 0 && (keys.length > 0 || !famOf(left.join(' ')))); });
}
export const ingredientsOf = (item: Pick<Item, 'generic'>) => contentsOf(item).keys;
export const hasIngredient = (item: Pick<Item, 'generic'>) => ingredientsOf(item).length > 0;
/** A medicine whose ingredient still has to be written (things marked "not a medicine" are left out). */
export const needsIngredient = (item: Pick<Item, 'generic' | 'notDrug'>) => !item.notDrug && !hasIngredient(item);
export const ingredientName = (k: string, ar: boolean) => (ar ? AR.get(k) || k : k);

// ---------- the invoice check ----------
export interface SafetyHit { kind: 'duplicate' | 'allergy'; level: 'high' | 'check'; ingredient: string; items: Item[]; family?: [string, string] }
export interface Safety {
  hits: SafetyHit[];
  /** not checked, or only partly: no ingredient written, or words / a name this check does not know */ unknown: Item[];
  /** none: nothing written for the customer (or "no allergies"); read: every word understood; unread: some words were not, read it yourself */ allergy: 'none' | 'read' | 'unread';
}
const NONE = /^(لا|لا يوجد|لا يوجد تحسس|لا شي|لا شيء|ولا شي|ما في|مافي|ما في شي|ما في تحسس|ما عندو|ما عنده|ما عندها|ما عندو تحسس|بدون|بلا|سليم|none|no|nil|nkda|nka|n\/a|no known allergies|no allergies|no allergy|-+|0)$/;
const TALK = set('تحسس|حساسيه|حساسية|يتحسس|بيتحسس|تتحسس|بتتحسس|متحسس|متحسسه|عندو|عنده|عندها|من|علي|او|دوا|دواء|ادويه|مشتقات|مشتقاتو|مشتقاته|مشتقاتها|عيله|عائله|زمره|شديد|شديده|قوي|قويه|خفيف|خفيفه|كل|جميع|انواع|allergy|allergies|allergic|to|from|drug|drugs|all|severe|mild|family|group|or|and');
/** An allergy to one of these means the whole family is out; for the others it means "please check". */
const WHOLE = new Set<Fam>(['penicillin', 'sulfa', 'quinolone', 'tetracycline']);
export function readAllergies(text?: string) {
  const t = plain(text).replace(/\s+/g, ' ').replace(/[.!؟?]+$/, '').trim(), none = !t || NONE.test(t);
  const drugs = new Set<string>(), fams = new Set<Fam>(), near = new Set<Fam>(); let left: string[] = [];
  if (!none) {
    const r = scan(t.replace(/[()[\]+/&]/g, ' ')); r.keys.forEach((k) => drugs.add(k)); r.fams.forEach((f) => fams.add(f));
    left = r.left.filter((w) => { const f = bare(w).map(famOf).find(Boolean); if (f) { drugs.add(w); near.add(f); if (WHOLE.has(f)) fams.add(f); } return !f && !bare(w).some((x) => TALK.has(x)); });
    for (const d of drugs) { const f = famOf(d); if (f && f !== 'vitamin') { near.add(f); if (WHOLE.has(f)) fams.add(f); } }
  }
  return { text: none ? '' : t, drugs, fams, near, left };
}
const says = (hay: string, w: string) => new RegExp(`(^|[^a-z0-9ء-ي])و?(ال|بال|لل|ب|ل)?${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^a-z0-9ء-ي])`).test(hay);

export function checkInvoice(items: Item[], allergies?: string): Safety {
  const hits: SafetyHit[] = [], unknown: Item[] = [], by = new Map<string, Item[]>(), al = readAllergies(allergies);
  const beta = (f?: Fam) => f === 'penicillin' || f === 'cephalosporin';
  for (const it of items) {
    const { keys, sure } = contentsOf(it); if (!sure && !it.notDrug) unknown.push(it);
    for (const k of keys) by.set(k, [...(by.get(k) || []), it]);
    if (!al.text) continue;
    let best: SafetyHit | null = null;
    const put = (h: SafetyHit) => { if (!best || (best.level === 'check' && h.level === 'high')) best = h; };
    for (const n of [it.name, it.nameEn]) { const p = plain(n); if (p.length > 2 && says(al.text, p)) put({ kind: 'allergy', level: 'high', ingredient: it.name, items: [it] }); }
    for (const k of keys) {
      const f = famOf(k), family = f && FAMILIES[f].name;
      if (al.drugs.has(k) || (k.length > 3 && says(al.text, k))) put({ kind: 'allergy', level: 'high', ingredient: k, items: [it] });
      else if (f && al.fams.has(f)) put({ kind: 'allergy', level: 'high', ingredient: k, items: [it], family });
      else if (f && (al.near.has(f) || (beta(f) && [...al.fams, ...al.near].some(beta)))) put({ kind: 'allergy', level: 'check', ingredient: k, items: [it], family });
    }
    if (best) hits.push(best);
  }
  // the same medicines sharing several ingredients is one warning, not one per ingredient
  const seen = new Set<string>(), vit = (k: string) => (famOf(k) === 'vitamin' ? 1 : 0);
  for (const [k, its] of [...by].sort((a, b) => vit(a[0]) - vit(b[0]))) {
    if (its.length < 2) continue;
    const id = its.map((i) => i.id).sort().join('|'); if (seen.has(id)) continue; seen.add(id);
    hits.push({ kind: 'duplicate', level: vit(k) ? 'check' : 'high', ingredient: k, items: its });
  }
  hits.sort((a, b) => (a.level === b.level ? 0 : a.level === 'high' ? -1 : 1) || (a.kind === b.kind ? 0 : a.kind === 'allergy' ? -1 : 1));
  const no = /(^|\s)(لا|ما|مو|مش|ليس|بدون|no|not)(\s|$)/.test(al.text); // "not allergic to…": a person has to read it
  return { hits, unknown, allergy: !al.text ? 'none' : al.left.length || no ? 'unread' : 'read' };
}

// ---------- substitutes ----------
const unit = (u: string): [number, string] => (/^(mcg|µg|μg|ug|مكغم|مكغ|مكجم|ميكرو.*)$/.test(u) ? [0.001, 'mg'] : /^(g|gm|غرام|جرام|غم|جم|غ)$/.test(u) ? [1000, 'mg'] : /^(miu|مليون وحده)$/.test(u) ? [1e6, 'iu'] : /^(iu|وحد.*)$/.test(u) ? [1, 'iu'] : u === '%' ? [1, '%'] : /^(kg|ml|مل|نقطه)$/.test(u) ? [0, ''] : [1, 'mg']);
/** The strengths in the order they are written ("500mg", "125mg","875mg"), with "/5ml" when given; a number alone is kept as "500?". Empty: only a pack size ("30 tablets", "100 ml") or nothing. */
export function dosesOf(item: Pick<Item, 'strength' | 'generic' | 'name' | 'nameEn'>): string[] {
  for (const src of [item.strength, item.generic, item.name, item.nameEn]) {
    const t = numbers(plain(src)), out: string[] = [];
    for (const m of t.matchAll(DOSES)) {
      const x = /^([\d.+/\s]*\d)\s*([^\d\s/]+(?: [^\d\s/]+)?)(?:\s*\/\s*([\d.]*)\s*(?:ml|مل))?$/.exec(m[0]); if (!x) continue;
      const [k, u] = unit(x[2]); if (!k) continue;
      for (const n of x[1].split(/[+/]/)) { const v = +(Number(n) * k).toPrecision(8); if (v > 0) out.push(v + u + (x[3] !== undefined ? `/${Number(x[3]) || 1}ml` : '')); }
    }
    if (out.length) return out;
    if (src === item.strength && /^\d+(\.\d+)?(\s*[+/]\s*\d+(\.\d+)?)*$/.test(t)) return t.split(/[+/]/).map((n) => Number(n) + '?');
  }
  return [];
}
const all = (i: Pick<Item, 'name' | 'nameEn' | 'strength' | 'form' | 'generic'>) => plain([i.name, i.nameEn, i.strength, i.form, i.generic].filter(Boolean).join(' \n '));
/** Slow-release products are never swapped with ordinary ones. */
const slow = (i: Item) => /(^|[^a-z])(sr|xr|er|cr|mr|la|xl|lp|od|retard|depot|slow|sustained|extended|prolonged|modified|controlled)(?=$|[^a-z])|مديد|ممتد|بطي[ءئ]|طويل المفعول|ريتارد/.test(all(i));
const saltsOf = (i: Item) => [...new Set(plain(i.generic).split(/[^a-zء-ي]+/).filter((w) => SALT.has(w)))].sort().join('+');
/** How it is taken: a cream never replaces a tablet, nor ear drops eye drops. '' when it is not written. */
export function wayOf(item: Pick<Item, 'form'> & Partial<Pick<Item, 'name' | 'nameEn'>>): string {
  const f = plain(item.form).replace(/soft\s*gel\w*|سوفت\s*جل|جيلاتين\S*/g, ' كبسول '), t = f + ' \n ' + plain([item.name, item.nameEn].filter(Boolean).join(' '));
  const W = (re: string) => new RegExp(`(^|[^a-zء-ي])(${re})(?=$|[^a-zء-ي])`), has = (re: string) => W(re).test(t), form = (re: string) => W(re).test(f);
  const special = [has('eyes?|ophthalmic|ophth|ocular|(لل|ال)?عين|عينيه?|عينيه') && 'eye', has('ears?|otic|(لل|ال)?اذن|اذنيه?|للاذن') && 'ear', has('nasal|nose|(لل|ال)?انف|انفيه?') && 'nose', has('vaginal|ovules?|مهبليه?|مهبل|بيوض') && 'vaginal',
    has('supp|suppository|suppositories|rectal|enema|تحميله|تحاميل|لبوس|شرجيه?|حقنه شرجيه') && 'rectal', has('inhaler|inhalation|inhaled|nebuli[sz]er|evohaler|turbuhaler|استنشاق|للاستنشاق|ارذاذ') && 'inhaled', has('patch|patches|لصقه|لصقات') && 'patch', has('جل فموي|غسول فم|غرغره|mouthwash|gargle|oral gel') && 'mouth'].filter(Boolean);
  if (special.length) return special.join('+');
  if (form('inj|injection|injectable|amp|amps|ampoules?|vials?|syringe|حقن|حقنه|للحقن|امبول|امبولات|امبوله|ابر|ابره|فيال|فيالات')) return 'inj' + (has('im|عضلي|عضليه') ? '-im' : '') + (has('iv|وريدي|وريديه') ? '-iv' : '') + (has('sc|تحت الجلد') ? '-sc' : '');
  if (form('tab|tabs|tablets?|caps?|capsules?|syr|syrup|susp|suspension|sachets?|eff|effervescent|oral|lozenges?|مضغوطات?|مضغوطه|حبوب|حبه|حب|قرص|اقراص|كبسول|كبسولات|كبسوله|شراب|فوار|فوارات|ظرف|ظروف|معلق|اكياس|نقط فمويه|فموي')) return 'oral';
  if (form('cream|creme|oint|ointment|gel|lotion|shampoo|serum|foam|كريم|مرهم|جل|شامبو|سيروم|لوشن|غسول|رغوه')) return 'skin';
  if (form('spray|بخاخ')) return 'spray?'; if (form('drops?|نقط|قطره|قطرات')) return 'drops?'; // of what kind is not written
  return '';
}
export interface Substitute { item: Item; stock: number; /** what to compare on the two boxes before swapping; empty = everything written agrees */ check: ('strength' | 'form' | 'salt' | 'ingredient')[] }
/** In-stock medicines with the same ingredients, the same way of taking and no different strength. Best match first. */
export function substitutesFor(item: Item, items: Item[], usable: Map<string, number>): Substitute[] {
  const a = contentsOf(item), ing = a.keys.join('+'); if (!ing) return [];
  const da = dosesOf(item), wa = wayOf(item), out: Substitute[] = [], slowA = slow(item), sorted = (x: string[]) => [...x].sort().join('+');
  for (const x of items) {
    const st = usable.get(x.id) || 0; if (x.id === item.id || st <= 0) continue;
    const b = contentsOf(x); if (b.keys.join('+') !== ing || slow(x) !== slowA) continue;
    const check = new Set<Substitute['check'][number]>(), db = dosesOf(x), wb = wayOf(x);
    if (!a.sure || !b.sure) check.add('ingredient');
    if (saltsOf(item) !== saltsOf(x)) check.add('salt');
    // strengths: any written difference rules it out; "500" beside "500mg" and anything missing has to be looked at
    if (!da.length || !db.length) check.add('strength');
    else {
      const open = [...da, ...db].some((d) => d.endsWith('?')), n = (d: string[]) => (open ? d.map((v) => String(parseFloat(v))) : d);
      if (sorted(n(da)) !== sorted(n(db))) continue;
      if (open) check.add('strength');
      if (a.keys.length > 1 && new Set(da).size > 1) { if (a.order.join('+') !== b.order.join('+')) check.add('strength'); else if (n(da).join('+') !== n(db).join('+')) continue; } // 5/10 is not 10/5
      if (a.keys.length > 1 && da.length !== a.keys.length) check.add('strength');
    }
    if (!wa || !wb) { if (/^(eye|ear|nose|vaginal|rectal|inj|inhaled)/.test(wa + wb)) continue; check.add('form'); }
    else if (wa !== wb) { if (!(wa.startsWith('inj') && wb.startsWith('inj') && (wa === 'inj' || wb === 'inj'))) continue; check.add('form'); }
    else if (wa.endsWith('?') || wa === 'inj') check.add('form');
    out.push({ item: x, stock: st, check: [...check] });
  }
  const same = (x: Item) => (plain(x.form) === plain(item.form) ? 0 : 1);
  return out.sort((p, q) => p.check.length - q.check.length || same(p.item) - same(q.item) || p.item.price - q.item.price).slice(0, 8);
}
