// Small AI-made icons for items with no photo (or a photo that fails to load).
// The text model draws a simple SVG; we clean it (no scripts, links or external images) and store it as a data URL.
import { db, type Item } from './db';
import { aiChat } from './ai';
import type { AppSettings } from './settings';

const PROMPT = `You draw tiny flat product icons for a pharmacy app. Return ONLY one <svg> element, nothing else.
Rules: viewBox="0 0 64 64", no text, no letters, no brand logos, no <image>, no scripts, no links, at most 12 shapes, flat colours, soft rounded shapes, transparent background.
Draw the PACKAGE TYPE that fits the dosage form: tablets/capsules = blister or pills, syrup/suspension = bottle with liquid, drops = dropper bottle, cream/ointment/gel = tube, injection/ampoule = vial or syringe, spray/inhaler = spray or inhaler, sachet/powder = sachet, device = simple device shape, baby/care product = bottle or jar.
Pick 2-3 colours that suit the medicine (e.g. calm blue for cold/flu, red-pink for pain, green for vitamins/herbal, purple for allergy).`;

export function cleanSvg(raw: string): string | null {
  const m = raw.match(/<svg[\s\S]*<\/svg>/i);
  if (!m) return null;
  const doc = new DOMParser().parseFromString(m[0], 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null;
  svg.querySelectorAll('script,foreignObject,image,iframe,a,style,animate,set,animateTransform,animateMotion').forEach((n) => n.remove());
  const all = [svg, ...Array.from(svg.querySelectorAll('*'))];
  for (const el of all) for (const a of Array.from(el.attributes)) {
    const n = a.name.toLowerCase(); const v = a.value.trim().toLowerCase();
    if (n.startsWith('on') || ((n === 'href' || n === 'xlink:href') && !v.startsWith('#')) || v.includes('javascript:') || /url\((?!\s*#)/.test(v)) el.removeAttribute(a.name);
  }
  if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', '64'); svg.setAttribute('height', '64');
  const out = new XMLSerializer().serializeToString(svg);
  if (out.length > 12000) return null;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(out);
}

export async function makeIcon(it: Item, ai: AppSettings['ai']): Promise<string> {
  const desc = [it.name, it.nameEn, it.generic && `active ingredient: ${it.generic}`, it.form && `form: ${it.form}`, it.strength, it.category && `category: ${it.category}`].filter(Boolean).join(' | ');
  const raw = await aiChat(ai, PROMPT, [{ role: 'user', text: `Product: ${desc}` }]);
  const url = cleanSvg(raw);
  if (!url) throw new Error('The AI did not return a usable icon');
  return url;
}

// one at a time in the background, so the free AI plan is not flooded
let queue: string[] = []; let running = false;
export const iconQueue = { left: 0, listeners: new Set<() => void>() };
const tell = () => { iconQueue.left = queue.length + (running ? 1 : 0); iconQueue.listeners.forEach((f) => f()); };
export function queueIcons(ids: string[], ai: AppSettings['ai']) {
  if (ai.provider === 'none' || (ai.provider !== 'ollama' && !ai.apiKey)) return;
  queue.push(...ids.filter((id) => !queue.includes(id))); tell();
  if (!running) void run(ai);
}
async function run(ai: AppSettings['ai']) {
  running = true;
  let fails = 0;
  while (queue.length && fails < 3) {
    const id = queue.shift()!; tell();
    const it = await db.items.get(id);
    if (!it || it.icon) continue;
    try { await db.items.update(id, { icon: await makeIcon(it, ai) }); fails = 0; } catch { fails++; }
    await new Promise((r) => setTimeout(r, 4500)); // stay under the free plan limit (~15 a minute)
  }
  queue = []; running = false; tell();
}
