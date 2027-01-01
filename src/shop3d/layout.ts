// The shop layout from Basel's AutoCAD plan (صيدولة.pdf), in plan centimetres: x across the front (0 = left as you enter),
// y = depth from the street (0 = the glass front). Shared by the WebGL scene (shop3d/scene.ts) and the CSS fallback
// (components/Shop3DCss.tsx). No three.js here, so it stays in the small bundles.
// Plan: hall 530 wide × 480 deep; front (y=0): big front 0–300 with the door (105–195), a pillar (300–360), small front 360–530;
// the right wall steps in 60 at y=360; the back wall is 230 solid, a 70 door, then solid to 470; behind it a slanted back room (WC)
// with a mezzanine over it. Furniture is a SUGGESTION, easy to move here; the ceiling (320) and the mezzanine floor (200) are measured.
export type Kind = 'shelf' | 'counter' | 'gondola' | 'poison' | 'seat' | 'fridge' | 'wc' | 'laptop' | 'till' | 'tank' | 'room';
export type Face = 'f' | 'b' | 'l' | 'r';
export type Item = { id: string; kind: Kind; x: number; y: number; w: number; d: number; h: number; z?: number; open?: Face[] /* sides that show medicines */; cap?: 'l' | 'r' /* the corner unit's outer end, with the fluted pilaster (as the customer sees the piece) */; ar: string; en: string };
export const HALL: [number, number][] = [[0, 0], [530, 0], [530, 360], [470, 360], [470, 480], [0, 480]];
export const BACK: [number, number][] = [[240, 480], [470, 480], [470, 715], [360, 690]];
// Measured by Abeer, the architect (2026-12-16): ceiling 320; the mezzanine floor is 200 above the ground and the mezzanine itself is 120 high.
export const CEIL = 320, MEZZ = 200;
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
  // 2026-12-16 (design notes #14, #15, Abeer, the architect designing the shop; Basel agreed): the right back corner is SHELVES, not a
  // cabinet, as in her model: a run on the back wall from the WC door to the corner (P) and a short run on the stepped right wall (D),
  // each ending in rounded open tiers. The model has no locked poisons cabinet any more: where it goes is still to be decided.
  { id: 'P', kind: 'shelf', x: 322, y: 440, w: 148, d: 34, h: 195 /* under the mezzanine edge (200) */, open: ['f'], cap: 'l', ar: 'رفوف الزاوية', en: 'Corner shelves' },
  // 2026-12-17 (note #23): both are built as ONE corner unit after the pharmacist's picture (cornerUnit in models.ts), the same height
  { id: 'D', kind: 'shelf', x: 436, y: 372, w: 34, d: 68, h: 195, open: ['l'], cap: 'r', ar: 'رفوف الزاوية (جنب)', en: 'Corner shelves (side)' },
  // v0.24: the fridge stands against the step of the right wall (it was outside the wall, behind the step, before)
  // 2026-12-17 (design note #20): its glass door faces the hall (it faced the end of shelves C before), back against the right wall
  { id: 'F', kind: 'fridge', x: 474, y: 302, w: 52, d: 56, h: 180, open: ['l'], ar: 'براد', en: 'Fridge' },
  // 2026-12-19 (Basel, after a picture from the designer): a small narrow display cabinet between shelves B and the back-room door.
  // An option of the look (six proposals, NOOKS in models.ts): shown only when one is chosen, and shelves B then end before it.
  { id: 'N', kind: 'shelf', x: 172, y: 444, w: 56, d: 30, h: 220, open: ['f'], ar: 'خزانة العرض جنب الباب', en: 'Display cabinet by the door' },
  { id: 'S', kind: 'seat', x: 376, y: 26, w: 100, d: 40, h: 45, ar: 'مقعد انتظار', en: 'Waiting bench' },
  { id: 'W', kind: 'wc', x: 400, y: 600, w: 60, d: 70, h: 45, ar: 'حمّام', en: 'WC' },
];
// on the counter (z = its height): the laptop with the app and the cash drawer
export const ON_COUNTER: Item[] = [
  { id: 'L', kind: 'laptop', x: 70, y: 342, w: 38, d: 26, h: 2, z: 95, ar: 'لابتوب البيع', en: 'Sales laptop' },
  { id: 'T', kind: 'till', x: 160, y: 334, w: 42, d: 36, h: 12, z: 95, ar: 'درج المصاري', en: 'Cash drawer' },
];

/** Where the counter stands.
 *  'back'   = back-left, facing the big front (v0.23.3); the door is in the big front.
 *  'front'  = 1.5 m inside the door of the big front and facing it; the way into the shop is on its right.
 *  'window' = 150 cm behind the big glass front (the place from the designer's render), entrance in the SMALL front. Since note #13
 *             it faces the glass: customers in front, the pharmacist and the shelves behind it (see SPOTS.window). */
export type LayoutName = 'back' | 'front' | 'window';
type Box = Partial<Pick<Item, 'x' | 'y' | 'w' | 'd'>>;
type Spot = { face: [number, number]; door: 'big' | 'small'; leg: number; legRight?: boolean; hide?: string[] /* pieces this layout does without */; put: Record<string, Box>; faces?: Record<string, [number, number]> };
/** the pieces a layout may move, as they stand in the 'back' layout */
const BASE: Record<string, Box> = {
  A: { x: 8, y: 20, w: 40, d: 280 }, C: { x: 486, y: 40, w: 40, d: 230 }, G: { x: 290, y: 323, w: 136, d: 50 }, K: { x: 34, y: 318, w: 196, d: 60 },
  P: { x: 322, y: 440, w: 148, d: 34 }, S: { x: 376, y: 26, w: 100, d: 40 }, L: { x: 70, y: 342 }, T: { x: 160, y: 334 },
};
const SPOTS: Record<LayoutName, Spot> = {
  back: { face: [0, 1], door: 'big', leg: 0, hide: ['G', 'S'], put: {} }, // the offers stand is hidden in every layout (Basel, 2026-12-16): hidden, not moved
  front: { face: [0, 1], door: 'big', leg: 0, hide: ['G', 'S'], put: { K: { x: 56, y: 150, w: 240 }, L: { x: 92, y: 174 }, T: { x: 196, y: 166 }, A: { y: 215, d: 225 } } }, // wider counter, and the left-wall shelves start behind it (design note #12)
  // Measured off the designer's two renders against the 300 cm big front and the 480 cm depth: the counter runs about 220 cm from the
  // left shelves to 30 cm before the pillar, 150 cm behind the glass, 60 deep; at the pillar end a return leg comes about 80 cm
  // towards the glass with a rounded corner (about 70 cm stay free between it and the glass: her way out).
  // The rest follows the same renders (Basel, 2026-12-15: "fit the stand, shelves and bench to the new counter place"):
  //  shelves A on the left wall only on the customers' side of the counter (y 215–440); shelves C start 70 cm in, clear of the door
  //  leaf of the small front; the offers stand turns lengthwise in the middle of the hall (a 100 cm aisle to shelves C, the counter's
  //  customer side stays free); the poisons cabinet moves 16 cm towards the WC door to make room for the waiting bench, which stands
  //  against the stepped right wall at the back, out of the way of the entrance.
  // 2026-12-16 (design note #13, Basel): the pharmacist must NOT stand at the glass. The counter keeps its place 150 cm behind the big
  // front but now FACES it: customers come in through the small front and stand between the glass and the counter, she stands on the
  // inner side with all the shelves behind her. The return leg is at the pillar end and runs INTO the shop (60 cm stay free at the
  // left wall, and the whole right end is open: her way out). The offers stand moves away to the right so it does not close her in,
  // and the waiting bench comes to the customers' side under the big window.
  window: {
    // 2026-12-16 (design note #16 from Yamam, confirmed by Basel): the way in IS the big front (its door), the small front is display
    // only. So nothing may stand inside the big front: the waiting bench moves under the small window.
    // The offers stand in the middle is gone in this layout (Yamam's note #16, Basel agreed): the hall stays open.
    // 2026-12-17 (note #22): the counter runs on to the left wall (the 60 cm gap there is closed); her way out is round the return leg.
    face: [0, 1], door: 'big', leg: 80, legRight: true, hide: ['G', 'S'] /* and no waiting bench at the small front (Basel, 2026-12-16) */, faces: { G: [-1, 0], S: [0, -1] },
    put: { K: { x: 1, y: 150, w: 279 }, L: { x: 37, y: 174 }, T: { x: 127, y: 166 }, A: { y: 215, d: 225 }, C: { y: 70, d: 200 }, G: { x: 376, y: 200, w: 46, d: 146 }, S: { x: 392, y: 14, w: 110, d: 40 } },
  },
};
let current: LayoutName = 'window';
/** The injection room (Basel, 2026-12-19: an option like the counter place): none, or one of the three places proposed to him.
 *  r1 = the right back corner beside the back-room door (takes the corner shelves' place), r2 = the left back corner behind the
 *  counter (shortens shelves A and B; not possible while the counter stands at the back), r3 = inside the back room, before the WC. */
export type InjName = 'none' | 'r1' | 'r2' | 'r3';
const ROOMS: Record<Exclude<InjName, 'none'>, Pick<Item, 'x' | 'y' | 'w' | 'd' | 'h'>> = { r1: { x: 320, y: 362, w: 150, d: 118, h: 210 }, r2: { x: 0, y: 342, w: 150, d: 138, h: 210 }, r3: { x: 304, y: 486, w: 162, d: 104, h: 190 } };
let room: InjName = 'none';
/** the injection room the model shows now ('none' also when the chosen place does not fit the counter place) */
export const injection = (): InjName => room;
const ALL: Item[] = [...FURNITURE]; // every piece; FURNITURE holds the ones the current layout shows
// The offers stand and the waiting bench are hidden everywhere (Basel, 2026-12-16), also in the CSS model, which never calls setLayout.
FURNITURE.splice(0, FURNITURE.length, ...ALL.filter((f) => f.id !== 'G' && f.id !== 'S' && f.id !== 'N'));
/** Moves the furniture of the shared layout to where this layout wants it; the scene then rebuilds the furniture. */
export function setLayout(name: LayoutName, inj: InjName = 'none', nook = false) {
  current = SPOTS[name] ? name : 'back'; const sp = SPOTS[current];
  room = ROOMS[inj as 'r1'] && !(inj === 'r2' && current === 'back') ? inj : 'none';
  const gone = [...(sp.hide || []), ...(room === 'r1' ? ['P', 'D'] : []), ...(nook ? (room === 'r2' ? ['B'] : []) : ['N'])]; // beside injection room 2 only the small cabinet is left of the door
  FURNITURE.length = 0; FURNITURE.push(...ALL.filter((f) => !gone.includes(f.id)));
  for (const id of Object.keys(BASE)) { const it = ALL.find((f) => f.id === id) || ON_COUNTER.find((f) => f.id === id); if (it) Object.assign(it, BASE[id], sp.put[id] || {}); }
  const A = ALL.find((f) => f.id === 'A')!, B = ALL.find((f) => f.id === 'B')!; Object.assign(B, { x: 48, w: nook ? 122 : 180 });
  if (room === 'r2') { A.d = Math.min(A.d, 340 - A.y); Object.assign(B, { x: 154, w: 74 }); }
  if (room !== 'none') FURNITURE.push({ id: 'J', kind: 'room', ...ROOMS[room], ar: 'غرفة الإبر', en: 'Injection room' });
}
/** Which way a piece faces ([x, z] of its front) when the current layout turns it; undefined = its usual way. */
export const layoutFace = (id: string): [number, number] | undefined => (id === 'K' ? SPOTS[current].face : SPOTS[current].faces?.[id]);
/** The usual way each piece faces ([x, z] of its front). */
const FACE: Record<string, [number, number]> = { A: [1, 0], B: [0, 1], C: [-1, 0], G: [0, 1], K: [0, 1], P: [0, 1], N: [0, 1], D: [-1, 0], F: [-1, 0] /* glass door towards the hall (design note #20) */, S: [0, -1], W: [0, 1] };
/** Which way a piece faces now, in the current layout. */
export const pieceFace = (id: string): [number, number] => layoutFace(id) || FACE[id] || [0, 1];
/** Height (cm) of each counter design as models.ts builds it (its highest edge, without the laptop, glass or lamps on it). */
export const COUNTER_H: Record<string, number> = { k1: 95, k2: 91, k3: 115, k4: 93, k5: 91, k6: 92, k7: 94, k8: 100, k9: 92, k10: 98, k11: 122, k12: 110, k13: 125, k14: 99 };
/** A piece's size as someone standing in front of it reads it: [width along its front, depth, height] in cm (the plan box is turned for pieces on the side walls). */
export const pieceSize = (it: Item, counterStyle = 'k1'): [number, number, number] => { const side = pieceFace(it.id)[0] !== 0; return [side ? it.d : it.w, side ? it.w : it.d, it.id === 'K' ? COUNTER_H[counterStyle] || it.h : it.h]; };
/** Which way the counter faces ([x, z] of its front) and which front has the door, in the current layout. */
export const counterFace = (): [number, number] => SPOTS[current].face;
/** Length (cm) of the counter's return leg towards the glass, 0 = a straight counter. */
export const counterLeg = (): number => SPOTS[current].leg;
/** The leg is at the counter's right end as the customer sees it (default: the left end). */
export const counterLegRight = (): boolean => !!SPOTS[current].legRight;
export const doorSide = (): 'big' | 'small' => SPOTS[current].door;
/** Height of the model on the page: it and its buttons fit on the first screen. In the app on a phone the top bar, the page's buttons and the tab bar take more room. */
export const stageHeight = (inApp: boolean) => `clamp(230px, calc(var(--vh,100dvh) - ${inApp && innerWidth <= 860 ? 440 : 330}px), 640px)`;
// Basel confirmed (2026-12-15): people enter through the SMALL front, the big one is a display window, the counter stands behind it.
setLayout('window');
