// The looks of the app (v0.41). 'classic' is the base look with its colours and light/dark; the other three are complete
// looks of their own. Chosen on each device for itself, never synced; the customer page and the public shop page have no looks.
// Each extra look is a style file with its own fonts and pictures, downloaded only on a device that picked it.
export type Look = 'classic' | 'color' | 'shop' | 'night';
export const LOOKS: { k: Look; name: [string, string]; hint: [string, string] }[] = [
  { k: 'classic', name: ['الأساسي', 'Classic'], hint: ['الشكل الحالي، مع ١١ لون وفاتح أو غامق', 'The current look, with 11 colours, light or dark'] },
  { k: 'color', name: ['ألوان جريئة', 'Bold colours'], hint: ['لون لكل قسم وأدوية كبيرة', 'A colour for every section, big medicines'] },
  { k: 'shop', name: ['المحل الحي', 'Living shop'], hint: ['صورة المحل بالرئيسية والأدوية عالرفوف', 'The shop on the home page, medicines on shelves'] },
  { k: 'night', name: ['العمق والضو', 'Depth and light'], hint: ['غامق ومريح للعين بالليل', 'Dark, easy on the eyes at night'] },
];
const CSS: Record<Exclude<Look, 'classic'>, () => Promise<unknown>> = { color: () => import('./looks/color.css'), shop: () => import('./looks/shop.css'), night: () => import('./looks/night.css') };

/** What a device has saved, or the base look when it is missing or unknown. */
export const knownLook = (v: unknown): Look => (LOOKS.some((l) => l.k === v) ? (v as Look) : 'classic');

/** Downloads a look's files. False when they cannot be had now (offline the first time): then the base look stays. */
export async function loadLook(look: Look): Promise<boolean> {
  if (look === 'classic') return true;
  try { await import('./looks/base.css'); await CSS[look](); return true; } catch { return false; }
}

/** Puts a look on the page. The extra looks have their own colours, so they set light/dark and the accent aside. */
export function applyLook(look: Look, theme: string, scheme: string) {
  const h = document.documentElement, own = look !== 'classic';
  h.classList.toggle('lk', own);
  h.dataset.look = look;
  h.dataset.theme = own ? 'look' : theme;
  h.dataset.scheme = own ? (look === 'night' ? 'dark' : 'light') : scheme;
}
