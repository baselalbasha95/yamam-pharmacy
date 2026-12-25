// The 3D medicine packs of the extra looks: one drawing per form of medicine, in six colours (public/looks, made by
// scripts/look-pics). Not pictures of real packs: the medicine's own name is written on the blank label. A photo always wins.
import type { Item } from './db';
import LABELS from './lookPacks.json';

export const PACK_COLORS = ['red', 'blue', 'teal', 'violet', 'orange', 'pink'] as const;
// first match wins; checked on the form, then the category, then the pack text and the name
const FORMS: [string, RegExp][] = [
  ['inhaler', /inhaler|منشقه|بخاخ (?:ربو|فموي|صدر)/i],
  ['fizz', /فوار|efferv/i],
  ['gel', /سوفت ?جل|جيلاتين|softgel|soft gel/i],
  ['caps', /كبسول|caps/i],
  ['tabs', /مضغوط|حبوب|حبات|اقراص|قرص|تحاميل|لبوس|tab|pill|lozenge|suppos/i],
  ['sachet', /ظرف|ظروف|اكياس|بودره|مسحوق|sachet|powder/i],
  ['shot', /حقن|ابر|امبول|فيال|لقاح|inject|ampoul|vial|vaccine/i],
  ['wash', /شامبو|غسول|صابون|لوشن|shampoo|wash|lotion|soap/i],
  ['drops', /نقط|قطر|سيروم|drop|serum/i],
  ['spray', /بخاخ|رذاذ|spray|foam/i],
  ['cream', /كريم|مرهم|جل|معجون|cream|ointment|gel|paste/i],
  ['syrup', /شراب|معلق|syrup|susp|elixir/i],
  ['liquid', /محلول|مطهر|كحول|زيت|مل(?:\s|$)|solution|alcohol|oil|\bml\b/i],
];
const plain = (t: string) => t.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

export type PackItem = Pick<Item, 'name'> & Partial<Pick<Item, 'form' | 'category' | 'strength'>>;
export function lookPack(i: PackItem): { form: string; color: (typeof PACK_COLORS)[number]; src: string } {
  const form = [i.form, i.category, `${i.strength || ''} ${i.name}`].map((t) => t && FORMS.find(([, re]) => re.test(plain(t)))?.[0]).find(Boolean) || 'box';
  const h = hash(i.name), color = PACK_COLORS[((h ^ (h >>> 13)) >>> 0) % 6];
  return { form, color, src: `./looks/${form}-${color}.webp` };
}

/** The name on the pack's label, for a 280 × 280 drawing: up to two lines, sized to fit, lying on the pack's face. */
export function lookLabel(form: string, name: string): { lines: string[]; size: number; w: number; h: number; matrix: string } | null {
  const a = (LABELS as Record<string, number[]>)[form]; if (!a) return null;
  const [x0, y0, x1, y1, x2, y2] = a.map((v) => v * 280), w = Math.hypot(x1 - x0, y1 - y0), h = Math.hypot(x2 - x0, y2 - y0);
  const words = name.replace(/\(.*?\)/g, ' ').trim().split(/\s+/).slice(0, 3), long = (l: string) => l.length * 0.66;
  const fit = (lines: string[]) => ({ lines, size: Math.min((h * 0.86) / (lines.length * 1.12), (w * 0.94) / Math.max(...lines.map(long)), 40) });
  const all = [fit([words.join(' ')])]; for (let k = 1; k < words.length; k++) all.push(fit([words.slice(0, k).join(' '), words.slice(k).join(' ')]));
  const best = all.sort((p, q) => q.size - p.size)[0];
  return { ...best, w, h, matrix: `matrix(${(x1 - x0) / w} ${(y1 - y0) / w} ${(x2 - x0) / h} ${(y2 - y0) / h} ${x0} ${y0})` };
}
