// The shop layout from Basel's AutoCAD plan (صيدولة.pdf), in plan centimetres: x across the front (0 = left as you enter),
// y = depth from the street (0 = the glass front). Shared by the WebGL scene (shop3d/scene.ts) and the CSS fallback
// (components/Shop3DCss.tsx). No three.js here, so it stays in the small bundles.
// Plan: hall 530 wide × 480 deep; front (y=0): big front 0–300 with the door (105–195), a pillar (300–360), small front 360–530;
// the right wall steps in 60 at y=360; the back wall is 230 solid, a 70 door, then solid to 470; behind it a slanted back room (WC)
// with a mezzanine over it. Furniture, ceiling height (300) and the mezzanine height (220) are SUGGESTIONS, easy to move here.
export type Kind = 'shelf' | 'counter' | 'gondola' | 'poison' | 'seat' | 'fridge' | 'wc' | 'laptop' | 'till' | 'tank';
export type Face = 'f' | 'b' | 'l' | 'r';
export type Item = { id: string; kind: Kind; x: number; y: number; w: number; d: number; h: number; z?: number; open?: Face[] /* sides that show medicines */; ar: string; en: string };
export const HALL: [number, number][] = [[0, 0], [530, 0], [530, 360], [470, 360], [470, 480], [0, 480]];
export const BACK: [number, number][] = [[240, 480], [470, 480], [470, 715], [360, 690]];
export const CEIL = 300, MEZZ = 220;
// x, y = plan coordinates of the corner nearest the origin (front-left), w along x, d along y (depth)
export const FURNITURE: Item[] = [
  // v0.24: shelves A stop at y=300 (they ran through the counter's left end before)
  { id: 'A', kind: 'shelf', x: 8, y: 20, w: 40, d: 280, h: 220, open: ['r'], ar: 'رفوف أ', en: 'Shelves A' },
  { id: 'B', kind: 'shelf', x: 48, y: 440, w: 180, d: 34, h: 220, open: ['f'], ar: 'رفوف ب', en: 'Shelves B' },
  { id: 'C', kind: 'shelf', x: 486, y: 40, w: 40, d: 230, h: 220, open: ['l'], ar: 'رفوف ج', en: 'Shelves C' },
  // Basel (2026-12-15): the stand goes beside the counter, in line with it, 70 cm away (her way out and the way to the WC)
  { id: 'G', kind: 'gondola', x: 300, y: 323, w: 146, d: 50, h: 141, open: ['f', 'b'], ar: 'ستاند العروض', en: 'Offers stand' },
  // the counter faces the big front (with the door), where the ladder stood in Basel's video: back-left, shelves B behind it
  { id: 'K', kind: 'counter', x: 34, y: 318, w: 196, d: 60, h: 95, ar: 'طاولة البيع', en: 'Counter' },
  { id: 'P', kind: 'poison', x: 318, y: 440, w: 132, d: 34, h: 200, ar: 'خزانة السموم', en: 'Poisons store' },
  // v0.24: the fridge stands against the step of the right wall (it was outside the wall, behind the step, before)
  { id: 'F', kind: 'fridge', x: 474, y: 302, w: 52, d: 56, h: 180, open: ['f'], ar: 'براد', en: 'Fridge' },
  { id: 'S', kind: 'seat', x: 376, y: 26, w: 100, d: 40, h: 45, ar: 'مقعد انتظار', en: 'Waiting bench' },
  { id: 'W', kind: 'wc', x: 400, y: 600, w: 60, d: 70, h: 45, ar: 'حمّام', en: 'WC' },
];
// on the counter (z = its height): the laptop with the app and the cash drawer
export const ON_COUNTER: Item[] = [
  { id: 'L', kind: 'laptop', x: 70, y: 342, w: 38, d: 26, h: 2, z: 95, ar: 'لابتوب البيع', en: 'Sales laptop' },
  { id: 'T', kind: 'till', x: 160, y: 334, w: 42, d: 36, h: 12, z: 95, ar: 'درج المصاري', en: 'Cash drawer' },
];
