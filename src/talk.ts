// The app speaks to whoever is signed in: «اكتبي» to a woman, «اكتب» to a man (v0.45, asked by Basel).
// The Arabic in the code is written to a woman (Yamam); `talk()` turns it into the masculine for a man, word by word,
// and L() in settings.tsx passes every text through it. A person who has not chosen yet (User.gender) sees the text as written.
// RULE: a new verb said to the user: write it in the feminine. If `node scripts/talk-test.mjs` names it, add its stem below.
export type Gender = 'f' | 'm';

/** Verb stems whose feminine is the stem + ي (+ an object: ه، ها، هن…), without shadda. Present: with its ت. Past: with its ت. */
const STEMS = new Set((
  // do!
  'اكبس اكتب اختار افتح جرب صور اتأكد تأكد شوف راجع اسحب ضيف رتب بلش امسح احفظ انتبه طبق اطبع حدث حط رجع اعمل كبر ابعت صغر شغل شيل ارفع ارفق صلح اطلب استعمل زامن امسك أكد اكد نزل كمل وقف دور اتصل اربط علق قول ارفض جهز اسأل أتلف زيد اضرب عدل ارسم وسع خلص اجرد ارجع ابدل بلغ حدد روح ادخل احتفظ قرب اصرف فوت شارك قارن اسمح قصقص مرق مرر طلع اترك ذكر خبر بيع جيب كبس لف سجل غير كون اشتغل اقترح انقل احذف اختر ثبت بدل عد رد سكر فك قص حول جمع علم '
  // you do (after ت)
  + 'تشوف تكبس تكتب تختار تبلش تتأكد تأكد تعمل تلف تخلص تراجع تكمل تغير تضيف تحفظ تسكر تبعت تبيع ترجع تفتح تبدل تطبع تعرف توقف تستلم تحط تجاوب ترد تزيد تشتغل تقول تصرف تكبر تشيل تروح ترفق توافق تدفع تربح تتنقل تطلع تسجل تطلب تكون تسأل تقبل تدخل تنزل ترفع تصغر تستعمل تمسح تمرق ترفض تفوت تضل تعدل تحذف تنقل تثبت تمسك توصل تجهز تاخد تفكر تشارك تتصور تصور تترك تذكر تعلم تتلف تتصل تنسخ ترتب تقسم تعيد تقرب تجرب تربط تحول تضرب تصلح تسحب تعد تدور تقارن تحدد تصرف تخبر تقدر تتنبه '
  // you did
  + 'عملت كتبت حطيت غيرت اخترت رفضت اشتريت غلطت سحبت رفعت كنت بعت بعتت كملت ربحت عدلت نسيت طلبت دفعت لقيت رحت رجعت قلت شفت حذفت وقفت سمحت صرفت حفظت صرت فتحت علقت عديت وصلت عطيت خليت ضفت تأكدت سكرت ضيفت'
).split(' '));
/** Also ordinary words (سكري: diabetes, وردي: pink…): only when the verb's shadda is written. */
const MARKED = new Set(['سكر', 'رد', 'عد', 'حول', 'جمع', 'علم', 'قص', 'فك', 'ثبت', 'بدل', 'صور']);
const OBJECTS = ['لهن', 'لها', 'لو', 'لي', 'هن', 'هم', 'ها', 'ه', ''];
/** Said about the person: فيكي، عليكي… */
const YOURS = new Set('فيكي عليكي ووراكي عطاكي فرجيكي يفرجيكي بيفرجيكي بتفرجيكي بيجيكي يجيكي ليجيكي سألناكي إجاكي عجبوكي بيخليكي بتخليكي يخليكي بيعطيكي بتعطيكي يعطيكي معاكي وراكي ليفرجيكي نفرجيكي'.split(' '));
const ODD: Record<string, string> = { 'انتي': 'انت', 'إنتي': 'إنت', 'أنتي': 'أنت', 'مختارتيه': 'مختاره', 'متأكدة': 'متأكد', 'تنسي': 'تنسى', 'انسي': 'انسى', 'استني': 'استنى', 'خدي': 'خود', 'اقريه': 'اقراه', 'تقري': 'تقرا', 'واقفة وراها': 'واقف وراها' };

/** Said to a man in the code: what the feminine is, for the texts written before this rule. */
const TO_HER = new Set('أضف ابعت احفظ اختار اربط ارفع استعمل اطبع اطلب اعمل افتح اكبس اكتب امسح انسخ راجع تأكد زامن حط شارك شيل ضيف شوف ادخل ابدأ'.split(' '));
const TO_HER_MARKED = new Set('جرب دور صور سجل غير نزل حدث رجع وقف شغل طبق ثبت بدل عدل فعل كمل سكر'.split(' ')); // only with its shadda, and not after "who/did not": «مين غيّر» is a story, not an order
const STORY = /(?:^|[^ء-ْ])(?:و?مين|ما|و?إذا|حدا|بدي|يلي|اللي|الجهاز|التطبيق|الذكاء الاصطناعي)\s$/;

const MARKS = /[ً-ْ]/g, WORD = /[ء-ْٱ]+/g;
/** The word without its feminine ي, its shaddas kept. */
function cut(word: string, from: number, gap = '') { // `from`: place of the ي in the word without marks
  let n = -1, i = 0; for (; i < word.length; i++) { if (!/[ً-ْ]/.test(word[i])) n++; if (n === from) break; }
  let j = i + 1; while (j < word.length && /[ً-ْ]/.test(word[j])) j++;
  return word.slice(0, i) + gap + word.slice(j);
}
function toHim(word: string): string {
  const w = word.replace(MARKS, '');
  for (const pre of ['', w[0]]) { const r = w.slice(pre.length); if (pre && !'وفلب'.includes(pre)) continue; if (ODD[r]) return pre + ODD[r]; if (YOURS.has(r)) return cut(word, w.length - 1); }
  for (const o of OBJECTS) {
    if (!w.endsWith('ي' + o)) continue;
    const stem = w.slice(0, w.length - o.length - 1), marked = word.includes('ّ');
    for (const s of [stem, stem.replace(/^[وف]/, ''), stem.replace(/^[بل]/, ''), stem.replace(/^[وف]?[بل]/, '')])
      if (STEMS.has(s) && (!MARKED.has(s) || marked)) return cut(word, stem.length, o[0] === 'ل' && s.endsWith('ل') ? ' ' : '');
  }
  return word;
}
function toHer(word: string, before: string): string {
  const w = word.replace(MARKS, ''), s = TO_HER.has(w) || TO_HER_MARKED.has(w) ? w : w.replace(/^[وف]/, '');
  if (!(TO_HER.has(s) || (TO_HER_MARKED.has(s) && word.includes('ّ'))) || STORY.test(before)) return word;
  return s === 'ابدأ' ? word.slice(0, -1) + 'ئي' : s === 'أضف' ? word.slice(0, -1) + 'يفي' : word + 'ي';
}

const kept = () => { try { const g = localStorage.getItem('talk'); return g === 'm' || g === 'f' ? g : undefined; } catch { return undefined; } }; // the lock screen after a reload speaks as before
let now: Gender | undefined = kept(); const seen = new Map<string, string>(), ears = new Set<() => void>();
/** For a given person (the tests, and pages with no one signed in). */
export const sayTo = (g: Gender | undefined, ar: string) => !g ? ar : ar.replace(WORD, (w, at: number) => (g === 'm' ? toHim(w) : toHer(w, ar.slice(Math.max(0, at - 24), at))));
/** Every Arabic text on its way to the screen. */
export function talk(ar: string): string {
  if (!now) return ar;
  let t = seen.get(ar); if (t === undefined) { t = sayTo(now, ar); if (seen.size > 6000) seen.clear(); seen.set(ar, t); }
  return t;
}
export const talkingTo = () => now;
export function setTalk(g: Gender | undefined) { if (g === now) return; now = g; seen.clear(); try { if (g) localStorage.setItem('talk', g); else localStorage.removeItem('talk'); } catch { /* private mode */ } ears.forEach((f) => f()); }
export const onTalk = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
