// The pharmacy's own medicines on the 3D shelves (v0.33). No three.js here: the app's pages import the types and the
// shelf names from this file. A "pack" is a DRAWN box or bottle for an item: its name, strength and form on a design of
// our own (not a copy of any real packaging). An item with a photo shows the photo on its pack instead.
export interface ShopItem { id: string; name: string; nameEn?: string; form?: string; strength?: string; category?: string; image?: string; shelf?: string; stock?: number; stockText?: string; price?: number }
export interface Pack { kind: 'box' | 'bottle'; w: number; h: number; d: number; body: number; accent: number }

/** The shelf units an item can be pinned to (the furniture ids of layout.ts), with their names. */
export const SHELF_PLACES: [string, string, string][] = [['A', 'رفوف أ', 'Shelves A'], ['B', 'رفوف ب', 'Shelves B'], ['C', 'رفوف ج', 'Shelves C'], ['P', 'رفوف الزاوية', 'Corner shelves'], ['F', 'البراد', 'Fridge']];
/** Which unit an item's "shelf" text pins it to ('' = let the app place it). Accepts the ids and the Arabic letters. */
export function pinOf(shelf?: string): string {
  const s = (shelf || '').trim(); if (!s) return '';
  if (/^[ABCPF]$/i.test(s)) return s.toUpperCase();
  if (/براد|fridge/i.test(s)) return 'F'; if (/زاوي|corner/i.test(s)) return 'P';
  const m = /(?:^|\s)(أ|ا|ب|ج)(?:\s|$|\d)/.exec(s); return m ? (m[1] === 'ب' ? 'B' : m[1] === 'ج' ? 'C' : 'A') : '';
}
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const ACCENTS = [0x0f6b4f, 0x1f6fd1, 0xd0364c, 0xe08a1e, 0x6d4bd8, 0x0e7c7b, 0xb23a8a, 0x2f7d32, 0xc2452d, 0x1e3a6e];
const BODIES = [0xffffff, 0xfbfaf6, 0xf4f8fb, 0xfff8ef];
const LIQUID = /شراب|معلق|نقط|قطر|بخاخ|محلول|شامبو|غسول|لوشن|زيت|سيروم|syrup|drops|spray|solution|shampoo|lotion|serum|oil/i;
/** Size, kind and colours of an item's pack: the same item always gets the same pack. Colour follows the category. */
export function packOf(it: ShopItem): Pack {
  const h0 = hash(it.id || it.name), r = (n: number) => ((h0 >>> n) & 255) / 255;
  const accent = ACCENTS[hash(it.category || it.form || it.name) % ACCENTS.length], body = BODIES[h0 % BODIES.length];
  if (LIQUID.test((it.form || '') + ' ' + (it.category || ''))) { const w = 0.05 + r(3) * 0.016; return { kind: 'bottle', w, h: 0.115 + r(9) * 0.045, d: w, body: 0xffffff, accent }; }
  const hgt = 0.085 + r(5) * 0.07, w = hgt * (0.6 + r(11) * 0.36);
  return { kind: 'box', w, h: hgt, d: 0.045 + r(17) * 0.04, body, accent };
}

export const CELL_W = 128, CELL_H = 160;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
function fit(g: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight = 800, min = 9) {
  let s = size; do { g.font = `${weight} ${s}px Cairo, "Segoe UI", Tahoma, sans-serif`; s -= 1; } while (s > min && g.measureText(text).width > maxW);
}
/** Draws one pack front into the cell at x, y. */
export function drawPack(g: CanvasRenderingContext2D, x: number, y: number, it: ShopItem, p: Pack, img?: CanvasImageSource) {
  const W = CELL_W, H = CELL_H, ac = hex(p.accent);
  g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip(); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = hex(p.body); g.fillRect(x, y, W, H);
  const top = Math.round(H * (img ? 0.5 : 0.3));
  if (img) { try { g.drawImage(img, x, y, W, top); } catch { /* a broken picture: the drawn band stays */ } }
  else {
    g.fillStyle = ac; g.fillRect(x, y, W, top);
    g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.ellipse(x + W * 0.82, y + top * 0.2, W * 0.42, top * 0.7, 0, 0, 7); g.fill();
    const en = (it.nameEn || '').trim(); if (en) { g.fillStyle = '#fff'; fit(g, en, W - 14, 19, 800); g.direction = 'ltr'; g.fillText(en, x + W / 2, y + top / 2 + 1); }
  }
  g.direction = 'rtl'; g.fillStyle = '#17302a'; fit(g, it.name, W - 12, 24, 800); g.fillText(it.name, x + W / 2, y + top + (H - top) * 0.27);
  const sub = (it.strength || it.form || '').trim(); if (sub) { g.fillStyle = '#5b716a'; fit(g, sub, W - 14, 14, 600, 8); g.fillText(sub, x + W / 2, y + top + (H - top) * 0.55); }
  // the form mark at the foot: a row of tablets, or a drop for liquids
  const fy = y + H - 17; g.fillStyle = ac;
  if (p.kind === 'bottle') { g.beginPath(); g.moveTo(x + W / 2, fy - 10); g.bezierCurveTo(x + W / 2 + 11, fy + 2, x + W / 2 + 6, fy + 10, x + W / 2, fy + 10); g.bezierCurveTo(x + W / 2 - 6, fy + 10, x + W / 2 - 11, fy + 2, x + W / 2, fy - 10); g.fill(); }
  else for (let i = -1; i <= 1; i++) { g.beginPath(); g.arc(x + W / 2 + i * 16, fy, 5.5, 0, 7); g.fill(); }
  g.fillRect(x, y + H - 5, W, 5);
  g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, W - 2, H - 2);
  g.restore();
}
/** One canvas holding every item's pack front, in a grid (cols × rows of CELL_W × CELL_H). Photos are drawn in as they load. */
export function buildAtlas(items: ShopItem[], packs: Pack[], onPhoto: () => void): { canvas: HTMLCanvasElement; cols: number; rows: number } {
  const n = Math.max(1, items.length), cols = Math.max(1, Math.ceil(Math.sqrt(n * (CELL_H / CELL_W)))), rows = Math.ceil(n / cols);
  const canvas = document.createElement('canvas'); canvas.width = cols * CELL_W; canvas.height = rows * CELL_H; const g = canvas.getContext('2d')!;
  items.forEach((it, i) => {
    const x = (i % cols) * CELL_W, y = Math.floor(i / cols) * CELL_H; drawPack(g, x, y, it, packs[i]);
    if (it.image) { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { drawPack(g, x, y, it, packs[i], im); onPhoto(); }; im.src = it.image; }
  });
  return { canvas, cols, rows };
}
