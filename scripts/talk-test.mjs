// The app's Arabic said to a man and to a woman (src/talk.ts):  node scripts/talk-test.mjs
// Also reads every text of the app: a word that looks feminine and that talk.ts does not know fails here (add its stem, or the word to scripts/talk-same.txt when it is the same for a man).
import { readFileSync, readdirSync } from 'node:fs';
import { sayTo } from '../src/talk.ts';
let bad = 0; const is = (g, a, b) => { const r = sayTo(g, a); if (r !== b) { bad++; console.log(`FAIL (${g}) ${a}\n   got    ${r}\n   wanted ${b}`); } };
is('m', 'اكبسي «طبّقي»، وإذا غلطتي: «رجّعيها»', 'اكبس «طبّق»، وإذا غلطت: «رجّعها»');
is('m', 'حطّيه بالفاتورة، وبتشوفيه بتبويب «الطلبات»', 'حطّه بالفاتورة، وبتشوفه بتبويب «الطلبات»');
is('m', 'وانتي عم تكتبي، فيكي تختاري. متأكدة؟', 'وانت عم تكتب، فيك تختار. متأكد؟');
is('m', 'قلب وضغط وسكري، فيتامين وردي، الليالي الجاية', 'قلب وضغط وسكري، فيتامين وردي، الليالي الجاية');
is('m', 'سكّري النافذة وردّي عليهم وعدّي العلب', 'سكّر النافذة وردّ عليهم وعدّ العلب');
is('m', 'خلّي، عبّي، احكي، بتمشي، بتلاقيها، بتنتهي', 'خلّي، عبّي، احكي، بتمشي، بتلاقيها، بتنتهي');
is('m', 'اعمليلها عرض، رجّعيلو، ابعتيلو', 'اعمل لها عرض، رجّعلو، ابعتلو');
is('m', 'لا تنسي، استنّي دقيقة، خدي', 'لا تنسى، استنى دقيقة، خود');
is('m', 'بيجيكي إشعار وبيفرجيكي الفرق', 'بيجيك إشعار وبيفرجيك الفرق');
is('f', 'اكتب الاسم، اختار مورد، ابدأ جرد', 'اكتبي الاسم، اختاري مورد، ابدئي جرد');
is('f', 'مين غيّر سعر، ومين سجّل، والذكاء الاصطناعي ما كمّل', 'مين غيّر سعر، ومين سجّل، والذكاء الاصطناعي ما كمّل');
is('f', 'غيّر الصورة، سجل النشاط، صور الأدوية، جرب وقمل', 'غيّري الصورة، سجل النشاط، صور الأدوية، جرب وقمل');
is('f', 'اكبسي وشوفي', 'اكبسي وشوفي'); is(undefined, 'اكبسي', 'اكبسي');
const same = new Set(readFileSync(new URL('./talk-same.txt', import.meta.url), 'utf8').split(/\s+/)), walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(d + '/' + e.name) : /\.tsx?$/.test(e.name) ? [d + '/' + e.name] : []);
const src = new URL('../src', import.meta.url).pathname, odd = new Map();
for (const f of walk(src)) { if (/sampleIcons|seed\.ts|ingredients|talk\.ts/.test(f)) continue;
  for (const [w] of readFileSync(f, 'utf8').matchAll(/[ء-ْٱ]+/g)) { const k = w.replace(/[ً-ْ]/g, ''); if (/ي(ه|ها|هن|هم|لو|لها|لهن|لي)?$/.test(k) && k.length > 3 && !/^(و|ف|ل|ب)?(ال|لل)/.test(k) && !same.has(k) && sayTo('m', w) === w) odd.set(k, f.slice(src.length + 1)); } }
if (odd.size) { bad++; console.log(`${odd.size} words talk.ts does not know:\n` + [...odd].map(([w, f]) => w + ' ' + (process.argv[2] ? f : '')).join(process.argv[2] ? '\n' : '')); }
console.log(bad ? 'FAILED' : 'ALL GOOD'); process.exit(bad ? 1 : 0);
