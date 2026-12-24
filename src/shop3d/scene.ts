// The WebGL shop scene (three.js, v0.24). Loaded ONLY through a dynamic import from components/Shop3D.tsx, so three.js
// never lands in the app or customer-page bundles. World: metres, X = plan x, Z = −plan y (the street is at +Z, the
// shop goes back into −Z), Y up. The building shell is drawn with INWARD-facing walls and ceiling: seen from outside or
// from above they are culled, so the orbit view is a doll's house, while a camera inside sees a closed room.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildAtlas, packOf, pinOf, type ShopItem } from './packs';
import { Builder, makeMaterials, counter, counterLegModel, shelf, type CounterStyle, type ShelfStyle, gondola, cornerUnit, NOOKS, injChair, injCabinet, type NookStyle, fridge, bench, toilet, sink, type Mats, type MatKey, type MedInfo, type SignSpec } from './models';
import { buildSign, signGlow, SIGN_SHAPES, type SignMark, type SignShape } from './signs';
import { FURNITURE, HALL, BACK, CEIL, MEZZ, setLayout, counterFace, counterLeg, counterLegRight, doorSide, pieceFace, injection, type Item, type LayoutName, type InjName } from './layout';

export type ViewName = '3d' | 'top' | 'front';
export interface Picked { kind: 'furn' | 'med'; id: string; /** the pharmacy's item standing there, and its tier (1 = lowest) */ item?: string; tier?: number }
export interface TourState { playing: boolean; paused: boolean }
export interface LabelPos { id: string; x: number; y: number; show: boolean }
export interface SceneOpts {
  host: HTMLElement; canvas: HTMLCanvasElement; showcase: boolean; person?: string;
  /** texts drawn on the signs: name (shop front), A / B / C (shelf headers), poison */
  texts: Record<string, string>; green: string; reduced: boolean; sway: boolean; style?: ShopStyle;
  /** the pharmacy's medicines to stand on the shelves (in the order to place them); none = illustrative boxes */
  items?: ShopItem[];
  onPick?: (p: Picked | null) => void; onTour?: (s: TourState) => void; onProgress?: (p: number) => void; onStage?: (i: number) => void;
  onLabels?: (l: LabelPos[]) => void; onView?: (v: ViewName | '') => void; onReady?: () => void; onLost?: () => void;
}

/** What the page lets the user change (the numbers of the counters and shelves are those of the carpenter's pictures). */
export interface ShopStyle { counter: CounterStyle; shelf: ShelfStyle; layout: LayoutName; wood: string; wall: string; accent: string; light: string; sign: SignShape; signColor: string; signMark: SignMark; /** the display piece left of the back-room door ('std' = like the other shelves) */ nook: NookStyle; /** the injection room's place */ inj: InjName }
export const DEFAULT_STYLE: ShopStyle = { counter: 'k1', shelf: 's1', layout: 'window', wood: 'light', wall: 'wood', accent: 'theme', light: 'day', sign: 'flex', signColor: 'accent', signMark: 'bowl', nook: 'std', inj: 'none' };
/** wood tone = [furniture tint, wall tint], multiplied with the oak sample */
const WOODS: Record<string, [number, number]> = {
  light: [0xffffff, 0xf3e9dc], beige: [0xf3e6d2, 0xf1e6d6], honey: [0xf2c98f, 0xeccf9f], cherry: [0xc98566, 0xd9a388], walnut: [0x9c6c49, 0xb48d69], wenge: [0x5c463c, 0x7a6558], grey: [0xc4c2be, 0xd6d4cf], black: [0x4a4744, 0x6a6764],
};
/** wall finish: 'wood' = clad in the wood tone above; otherwise plain paint in this colour */
const WALLS: Record<string, number> = { white: 0xf6f4ef, cream: 0xefe3cf, grey: 0xcfd2d4, sage: 0xc9d8c9, sky: 0xcfe0ea, rose: 0xecd5d0, sand: 0xdcc8a8, charcoal: 0x55595c };
/** accent colour instead of the app theme's brand colour ('theme') */
const ACCENTS: Record<string, number> = { green: 0x0f6b4f, teal: 0x4f9db0, navy: 0x1f3a6e, sky: 0x2f7fd0, burgundy: 0x7a1f2b, plum: 0x6a3d7a, gold: 0xb8892f, orange: 0xd9772b, charcoal: 0x2e3436 };
type Light = { env: number; exp: number; key: number; keyCol: number; fill: number; lamp: number; lampCol: number; spot: number; led: number; glow: number; sign: number; amb?: number };
const LIGHTS: Record<string, Light> = {
  day: { env: 0.42, exp: 0.92, key: 2.3, keyCol: 0xfff0d8, fill: 0.4, lamp: 0, lampCol: 0xffdcae, spot: 16, led: 2.4, glow: 0.9, sign: 1 },
  // 'cove': warm white everywhere with every hidden strip and downlight turned up (the lit white look of the reference picture)
  cove: { env: 0.34, exp: 0.94, key: 1.0, keyCol: 0xffe9cc, fill: 0.3, lamp: 6, lampCol: 0xffe2bc, spot: 30, led: 6, glow: 2.4, sign: 1, amb: 1.5 },
  bright: { env: 0.62, exp: 1.02, key: 2.6, keyCol: 0xffffff, fill: 0.7, lamp: 4, lampCol: 0xffffff, spot: 10, led: 2.2, glow: 0.9, sign: 1 },
  cool: { env: 0.4, exp: 0.95, key: 1.8, keyCol: 0xdfeaff, fill: 0.6, lamp: 6, lampCol: 0xdce9ff, spot: 8, led: 3, glow: 1.2, sign: 1.3 },
  showroom: { env: 0.2, exp: 1.0, key: 0.7, keyCol: 0xfff0d8, fill: 0.1, lamp: 3, lampCol: 0xffe2b8, spot: 46, led: 4, glow: 1.8, sign: 1.8 },
  warm: { env: 0.26, exp: 0.98, key: 1.0, keyCol: 0xffd3a0, fill: 0.15, lamp: 9, lampCol: 0xffdcae, spot: 26, led: 3.4, glow: 1.5, sign: 1.6 },
  sunset: { env: 0.22, exp: 1.0, key: 2.0, keyCol: 0xff9a55, fill: 0.2, lamp: 4, lampCol: 0xffc48a, spot: 18, led: 3.4, glow: 1.6, sign: 1.8 },
  night: { env: 0.05, exp: 0.95, key: 0.06, keyCol: 0x9fb4ff, fill: 0.03, lamp: 2.2, lampCol: 0xffdcae, spot: 10, led: 6, glow: 3, sign: 3.2 },
  neon: { env: 0.04, exp: 1.0, key: 0.04, keyCol: 0x9fb4ff, fill: 0.02, lamp: 1.0, lampCol: 0xbfe6ff, spot: 4, led: 8, glow: 5, sign: 5 },
};
const H = CEIL / 100, MZ = MEZZ / 100, GLASS_H = 2.6, DOOR_H = Math.min(2.05, MZ - 0.1); // the back-room door fits under the mezzanine
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const smooth = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ---------- the building ----------
/** A wall quad from plan point a to c (cm), facing the side where `inside` is; `off` moves it towards the inside. UVs in wood size. */
function wall(b: Builder, a: [number, number], c: [number, number], y0: number, y1: number, mat: MatKey, inside: [number, number], off = 0) {
  let ax = a[0] / 100, az = -a[1] / 100, cx = c[0] / 100, cz = -c[1] / 100; const len = Math.hypot(cx - ax, cz - az);
  let nx = -(cz - az) / len, nz = (cx - ax) / len;
  if ((inside[0] / 100 - (ax + cx) / 2) * nx + (-inside[1] / 100 - (az + cz) / 2) * nz < 0) { [ax, cx] = [cx, ax]; [az, cz] = [cz, az]; nx = -nx; nz = -nz; }
  ax += nx * off; cx += nx * off; az += nz * off; cz += nz * off;
  const g = new THREE.BufferGeometry(), u1 = len / 1.1, v0 = y0 / 0.88, v1 = y1 / 0.88;
  g.setAttribute('position', new THREE.Float32BufferAttribute([ax, y0, az, cx, y0, cz, cx, y1, cz, ax, y0, az, cx, y1, cz, ax, y1, az], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, v0, u1, v0, u1, v1, 0, v0, u1, v1, 0, v1], 2));
  b.add(g, mat, false);
  return { ax, az, cx, cz, nx, nz, len };
}
/** An oak-clad wall: the cladding, a dark skirting, panel joints every 90 cm and a brass line at the height of the glass. */
function clad(b: Builder, a: [number, number], c: [number, number], y1: number, inside: [number, number]) {
  const w = wall(b, a, c, 0, y1, 'oakWall', inside);
  wall(b, a, c, 0, 0.09, 'dark', inside, 0.004);
  if (y1 > GLASS_H) wall(b, a, c, GLASS_H - 0.012, GLASS_H, 'brass', inside, 0.003);
  const ux = (w.cx - w.ax) / w.len, uz = (w.cz - w.az) / w.len;
  for (let s = 0.9; s < w.len - 0.2; s += 0.9) { // joints: thin dark strips just in front of the cladding
    const x = w.ax + ux * s + w.nx * 0.002, z = w.az + uz * s + w.nz * 0.002, g = new THREE.PlaneGeometry(0.006, y1 - 0.09);
    g.rotateY(Math.atan2(w.nx, w.nz)); g.translate(x, 0.09 + (y1 - 0.09) / 2, z); b.add(g, 'dark', false);
  }
}
function polyShape(pts: [number, number][]) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x / 100, y / 100) : s.moveTo(x / 100, y / 100))); s.closePath(); return s; }
/** A horizontal polygon (plan cm) at height y, facing up, UVs in metres. */
function slab(b: Builder, pts: [number, number][], y: number, mat: MatKey, thick = 0) {
  const g: THREE.BufferGeometry = thick ? new THREE.ExtrudeGeometry(polyShape(pts), { depth: thick, bevelEnabled: false }) : new THREE.ShapeGeometry(polyShape(pts));
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0); b.add(g, mat, false);
}
function ground(b: Builder, x0: number, x1: number, z0: number, z1: number, y: number, mat: MatKey) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([x0, z1, x1, z1, x1, z0, x0, z1, x1, z0, x0, z0], 2));
  b.add(g, mat, false);
}

function buildWalls(b: Builder) {
  const IN: [number, number] = [250, 200], RM: [number, number] = [390, 600];
  clad(b, [0, 0], [0, 480], H, IN); clad(b, [0, 480], [230, 480], H, IN);
  clad(b, [300, 480], [470, 480], MZ, IN); wall(b, [230, 480], [300, 480], DOOR_H, MZ, 'oakWall', IN);
  clad(b, [530, 0], [530, 360], H, IN); clad(b, [530, 360], [470, 360], H, IN); clad(b, [470, 360], [470, 480], H, IN);
  wall(b, [0, 0], [530, 0], GLASS_H, H, 'oakWall', IN);
  // the door to the back room (Abeer's model, note #15): an oak leaf in the 70 cm opening, with a frame and a brass handle
  b.box(0.7, DOOR_H, 0.045, 'oak', 2.65, 0, -4.8); b.box(0.05, DOOR_H + 0.04, 0.07, 'dark', 2.275, 0, -4.8); b.box(0.05, DOOR_H + 0.04, 0.07, 'dark', 3.025, 0, -4.8); b.box(0.8, 0.05, 0.07, 'dark', 2.65, DOOR_H, -4.8); b.box(0.022, 0.16, 0.05, 'brass', 2.38, 0.98, -4.76);
  // the back room (WC): plain plaster, tiled to the mezzanine
  for (const [p, q] of [[[240, 480], [360, 690]], [[360, 690], [470, 715]], [[470, 715], [470, 480]]] as [[number, number], [number, number]][]) wall(b, p, q, 0, H, 'plaster', RM);
  wall(b, [300, 480], [470, 480], 0, MZ, 'plaster', RM); wall(b, [240, 480], [300, 480], DOOR_H, MZ, 'plaster', RM);
  // ceilings (PVC panels, seen from below only) and the spotlights
  for (const poly of [HALL, BACK]) { const g = new THREE.ShapeGeometry(polyShape(poly)); g.rotateX(-Math.PI / 2); g.translate(0, H, 0); b.add(g, 'pvc', false); }
  for (const x of [1.0, 2.65, 4.3]) for (const z of [-0.9, -2.4, -3.9]) { const g = new THREE.CircleGeometry(0.07, 16); g.rotateX(Math.PI / 2); g.translate(x, H - 0.004, z); b.add(g, 'spot', false); }
}
function buildFloor(b: Builder) {
  slab(b, HALL, 0, 'marble'); slab(b, BACK, 0, 'tile');
  // the mezzanine over the back room, open to the hall: slab, oak edge beam, brass rail, the red water tank
  const MS = MZ - 0.1; // the mezzanine FLOOR (top of the 10 cm slab) is at the measured height
  slab(b, BACK, MS, 'plaster', 0.1); b.box(2.4, 0.14, 0.05, 'oak', 3.5, MS - 0.02, -4.8, 0, { horiz: true });
  b.cyl(0.016, 2.34, 'brass', 3.53, MS + 0.96 - 1.17, -4.82, 10, { rz: Math.PI / 2 }); for (const x of [2.42, 3.0, 3.58, 4.16, 4.66]) b.cyl(0.012, 0.86, 'steel', x, MS + 0.1, -4.82, 8);
  b.cyl(0.31, 0.58, 'red', 4.16, MS + 0.1, -5.91, 24); b.cyl(0.09, 0.05, 'dark', 4.16, MS + 0.68, -5.91, 12);
  // WC fixtures
  b.push(4.25, 0, -6.6, 0); toilet(b); b.pop(); b.push(3.6, 0, -4.86, Math.PI); sink(b); b.pop();
}
function buildFront(b: Builder, door: 'big' | 'small' = 'big') {
  const pane = (x0: number, x1: number, y0: number, y1: number) => b.box(x1 - x0, y1 - y0, 0.012, 'glass', (x0 + x1) / 2, y0, 0);
  const dx = door === 'big' ? 1.5 : 4.45; // the door's centre: 90 cm wide, 2.2 m high, a fixed pane above it
  if (door === 'big') { pane(0.05, 1.05, 0.06, 2.55); pane(1.95, 2.975, 0.06, 2.55); pane(3.625, 5.25, 0.06, 2.55); }
  else { pane(0.05, 1.5, 0.06, 2.55); pane(1.5, 2.975, 0.06, 2.55); pane(3.625, 4.0, 0.06, 2.55); pane(4.9, 5.25, 0.06, 2.55); }
  pane(dx - 0.45, dx + 0.45, 2.25, 2.55);
  for (const x of [0.025, 2.975, 3.625, 5.275, dx - 0.475, dx + 0.475, door === 'big' ? 4.45 : 1.5]) b.box(0.05, GLASS_H, 0.06, 'dark', x, 0, 0);
  for (const [x0, x1] of (door === 'big' ? [[0, 1.05], [1.95, 3.0], [3.6, 5.3]] : [[0, 3.0], [3.6, 4.0], [4.9, 5.3]])) { b.box(x1 - x0, 0.06, 0.06, 'dark', (x0 + x1) / 2, 0, 0); }
  b.box(3.0, 0.05, 0.06, 'dark', 1.5, 2.55, 0); b.box(1.7, 0.05, 0.06, 'dark', 4.45, 2.55, 0); b.box(0.9, 0.05, 0.06, 'dark', dx, 2.2, 0);
  b.box(0.9, 0.012, 0.1, 'steel', dx, 0, 0);
  b.box(0.6, H, 0.36, 'stone', 3.3, 0, -0.14, 0.012); b.cross(0.4, 0.05, 'crossLit', 3.3, 2.0, 0.04);
  // the two roller-shutter boxes with their guide rails, and the sign band above them
  b.box(3.0, 0.4, 0.3, 'shutter', 1.5, GLASS_H, 0.18); b.box(1.7, 0.4, 0.3, 'shutter', 4.45, GLASS_H, 0.18);
  for (const x of [0.03, 2.97, 3.63, 5.27]) b.box(0.06, GLASS_H, 0.05, 'steel', x, 0, 0.06);
  // the street sign itself is built apart (signs.ts): its shape and colour are options
}
/** The street: only shown while the camera stands outside at eye level (the tour's first shot, the "front" view). */
function buildContext(b: Builder) {
  ground(b, -9, 14.3, 0.02, 3.0, -0.02, 'pave'); b.box(23.3, 0.12, 0.16, 'plaster', 2.65, -0.14, 3.08); ground(b, -14, 19, 3.1, 30, -0.14, 'asphalt');
  ground(b, -14, 19, -0.3, 0.02, -0.02, 'pave');
  b.box(8.98, 8, 0.3, 'facade', -4.51, 0, -0.15); b.box(8.98, 8, 0.3, 'facade', 9.81, 0, -0.15); b.box(5.34, 8 - H - 0.6, 0.3, 'facade', 2.65, H + 0.6, -0.15);
  b.box(0.3, H + 0.6, 0.4, 'stone', -0.17, 0, 0.02, 0.01); b.box(0.3, H + 0.6, 0.4, 'stone', 5.47, 0, 0.02, 0.01);
  for (const x of [-5.6, -2.6, 0.9, 2.65, 4.4, 7.9, 10.9]) { b.box(1.0, 1.35, 0.06, 'window', x, 4.7, 0.0); b.box(1.16, 0.06, 0.14, 'stone', x, 4.62, 0.03); }
  // the other side of the street (seen from inside through the glass)
  b.box(44, 9, 0.3, 'facade', 2.65, -0.14, 16); for (let x = -15; x <= 20; x += 3.5) { b.box(1.2, 1.5, 0.06, 'window', x, 4.4, 15.83); b.box(2.4, 2.6, 0.05, x % 7 ? 'shutter' : 'window', x, -0.1, 15.83); }
  b.box(3.0, 2.7, 0.05, 'shutter', -2.4, 0, 0.03); b.box(3.0, 0.5, 0.1, 'dark', -2.4, 2.75, 0.05); b.box(3.0, 2.7, 0.05, 'shutter', 7.7, 0, 0.03); b.box(3.0, 0.5, 0.1, 'dark', 7.7, 2.75, 0.05);
}
function buildDoorLeaf(b: Builder, dir: 1 | -1) { // the leaf runs from its hinge (x = 0) towards dir·x
  const w = 0.45, h = 2.2;
  b.box(0.04, h, 0.04, 'dark', dir * 0.02, 0, 0); b.box(0.04, h, 0.04, 'dark', dir * (w - 0.02), 0, 0); b.box(w, 0.08, 0.04, 'dark', dir * w / 2, 0, 0); b.box(w, 0.04, 0.04, 'dark', dir * w / 2, h - 0.04, 0);
  b.box(w - 0.08, h - 0.12, 0.01, 'glass', dir * w / 2, 0.08, 0);
  for (const z of [0.045, -0.045]) b.box(0.022, 0.5, 0.022, 'brass', dir * (w - 0.06), 0.85, z);
}
function buildFurniture(b: Builder, it: Item, st: ShopStyle = DEFAULT_STYLE) {
  const f = pieceFace(it.id), along = f[0] !== 0; // a piece that faces ±x runs along the plan's y
  const w = (along ? it.d : it.w) / 100, d = (along ? it.w : it.d) / 100, h = it.h / 100;
  b.furn = it.id; b.push((it.x + it.w / 2) / 100, 0, -(it.y + it.d / 2) / 100, Math.atan2(f[0], f[1]));
  if (it.kind === 'room') { b.pop(); b.furn = ''; return; } // the injection room is built apart (buildInjection)
  if (it.id === 'N') (NOOKS[st.nook as 'n1'] || NOOKS.n1)(b, w, h, d, 78 * 13);
  else if (it.kind === 'shelf') { if (it.cap) cornerUnit(b, w, h, d, it.id, it.id.charCodeAt(0) * 13, it.cap === 'r' ? 1 : -1); else shelf(b, w, h, d, it.id, it.id.charCodeAt(0) * 13, st.shelf); } // the corner pieces are one corner unit in every look (note #23)
  else if (it.kind === 'counter') { counter(b, w, d, st.counter); if (counterLeg()) counterLegModel(b, w, d, counterLeg() / 100, st.counter, counterLegRight()); }
  else if (it.kind === 'gondola') gondola(b, w, h - 0.06, d, 50);
  else if (it.kind === 'fridge') fridge(b, w, h, d, 90);
  else if (it.kind === 'seat') bench(b, w, d);
  b.pop(); b.furn = '';
}

// ---------- the injection room (an option: none, or one of three places) ----------
/** A light partition from plan point a to c (cm); `out` is a plan point on its outer side. White panels to 1.25 m, frosted glass above.
 *  door = [from, to] in cm along the wall from a: an oak sliding leaf standing half open on the outer face, with the room's name on it. */
function partition(b: Builder, a: [number, number], c: [number, number], out: [number, number], ph: number, door?: [number, number], signKey?: string) {
  const ax = a[0] / 100, az = -a[1] / 100, cx = c[0] / 100, cz = -c[1] / 100, len = Math.hypot(cx - ax, cz - az), mx = (ax + cx) / 2, mz = (az + cz) / 2;
  let nx = -(cz - az) / len, nz = (cx - ax) / len; if ((out[0] / 100 - mx) * nx + (-out[1] / 100 - mz) * nz < 0) { nx = -nx; nz = -nz; }
  const ry = Math.atan2(nx, nz), la = (ax - mx) * Math.cos(ry) - (az - mz) * Math.sin(ry), dir = la < 0 ? 1 : -1, lx = (s: number) => la + dir * s / 100;
  const seg = (x0: number, x1: number) => { const w = x1 - x0, x = (x0 + x1) / 2; if (w < 0.02) return; b.box(w, 1.25, 0.06, 'white', x, 0, 0); b.box(w, 0.02, 0.07, 'oak', x, 1.25, 0, 0, { horiz: true }); b.box(w, ph - 1.32, 0.012, 'frost', x, 1.27, 0); b.box(w, 0.05, 0.06, 'white', x, ph - 0.05, 0); };
  b.push(mx, 0, mz, ry);
  if (door) {
    const d0 = Math.min(lx(door[0]), lx(door[1])), d1 = Math.max(lx(door[0]), lx(door[1])), dw = d1 - d0, q = len / 2 - d1 > d0 + len / 2 ? 1 : -1, lc = (d0 + d1) / 2 + q * dw * 0.6, top = Math.min(2.0, ph - 0.06);
    seg(-len / 2, d0); seg(d1, len / 2); b.box(dw, ph - top, 0.06, 'white', (d0 + d1) / 2, top, 0); for (const x of [d0, d1]) b.box(0.04, ph, 0.07, 'white', x, 0, 0);
    b.box(dw + 0.06, top - 0.02, 0.035, 'oak', lc, 0.01, 0.055); b.box(0.02, 0.3, 0.02, 'steel', lc - q * (dw / 2 - 0.05), 0.9, 0.083); b.box(dw * 2.2, 0.035, 0.03, 'steel', (d0 + d1) / 2 + q * dw * 0.55, top, 0.06);
    if (signKey) { b.sign(signKey, Math.min(0.56, dw - 0.06), 0.12, lc, 1.5, 0.0745, 'plain', 0.6); b.cross(0.13, 0.008, 'green', lc, 1.72, 0.073); }
  } else seg(-len / 2, len / 2);
  b.pop();
}
function buildInjection(b: Builder, kind: InjName) {
  const put = (x: number, y: number, face: [number, number], fn: (b: Builder) => void) => { b.push(x / 100, 0, -y / 100, Math.atan2(face[0], face[1])); fn(b); b.pop(); };
  if (kind === 'r1') { // the right back corner, beside the back-room door: 150 × 118 cm, door on its hall side
    partition(b, [320, 362], [470, 362], [400, 300], 2.1); partition(b, [320, 362], [320, 480], [250, 420], 2.1, [20, 92], 'INJ');
    put(444, 400, [-1, 0], injChair); put(360, 466, [0, 1], injCabinet);
  } else if (kind === 'r2') { // the left back corner, behind the counter
    partition(b, [0, 342], [150, 342], [75, 300], 2.1); partition(b, [150, 342], [150, 480], [220, 410], 2.1, [24, 96], 'INJ');
    put(30, 400, [1, 0], injChair); put(100, 466, [0, 1], injCabinet);
  } else if (kind === 'r3') { // inside the back room, before the WC: a partition with the WC door, and the room's name on the back-room door
    partition(b, [304, 590], [466, 590], [380, 540], MZ - 0.1, [78, 148], 'WC');
    put(440, 545, [-1, 0], injChair); put(425, 494, [0, -1], injCabinet);
    b.sign('INJ', 0.5, 0.12, 2.65, 1.5, -4.774, 'plain', 0.6); b.cross(0.13, 0.008, 'green', 2.65, 1.72, -4.776);
  }
}

// ---------- the tour ----------
const STILL = 2.4; // seconds each still picture stays when the device has animations turned off
const FRONT_AIM = 2.05; // the height the camera looks at from the street: the pavement below, the whole sign above
interface Key { p: THREE.Vector3; t: THREE.Vector3; stop?: boolean; hold?: number; dur?: number; stage: number }

export class ShopScene {
  private o: SceneOpts;
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(50, 1, 0.08, 80);
  private controls: OrbitControls; private mats!: Mats; private env: THREE.Texture | null = null;
  private gWalls = new THREE.Group(); private gFurn = new THREE.Group(); private gContext = new THREE.Group(); private gBase = new THREE.Group();
  private doors: THREE.Group[] = []; private person: THREE.Mesh | null = null; private hl!: THREE.LineSegments;
  private medBoxes!: THREE.InstancedMesh; private medBottles!: THREE.InstancedMesh; private proxies: THREE.Mesh[] = [];
  private fb = new Builder(); private signs: { spec: SignSpec; mesh: THREE.Mesh; canvas: HTMLCanvasElement; furn: boolean }[] = [];
  private style: ShopStyle = { ...DEFAULT_STYLE }; private theme = new THREE.Color(0x0f6b4f); private gFront = new THREE.Group(); private gSign: THREE.Group | null = null; private frontDoor: 'big' | 'small' = 'big'; private wallMap: THREE.Texture | null = null; private key: THREE.DirectionalLight | null = null; private fill: THREE.DirectionalLight | null = null; private lamp: THREE.PointLight | null = null; private amb: THREE.HemisphereLight | null = null; private spots: THREE.SpotLight[] = [];
  private low: boolean; private shadows: boolean;
  private raf = 0; private last = 0; private dirty = true; private alive = true; private onScreen = true; private ready = false;
  private look = V(2.65, 1, -2.6);
  private tween: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; t: number; dur: number; done?: () => void } | null = null;
  private tour: { keys: Key[]; cp: THREE.CatmullRomCurve3; ct: THREE.CatmullRomCurve3; times: number[]; total: number; stops: number[]; T: number; playing: boolean; paused: boolean; stage: number } | null = null;
  private saved: { p: THREE.Vector3; t: THREE.Vector3 } | null = null; private door = 0; private labelsOn = false; private swayT = 0;
  private ro: ResizeObserver; private io: IntersectionObserver; private down: { x: number; y: number; t: number } | null = null;
  private ray = new THREE.Raycaster(); private green = new THREE.Color();
  private cleanup: (() => void)[] = [];

  constructor(o: SceneOpts) {
    this.o = o; this.items = (o.items || []).slice(0, 600); if (o.style) this.style = { ...DEFAULT_STYLE, ...o.style }; setLayout(this.style.layout, this.style.inj, this.style.nook !== 'std');
    const nav = navigator as Navigator & { deviceMemory?: number };
    const phone = matchMedia('(pointer:coarse)').matches || innerWidth < 700;
    this.low = phone || (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;
    this.shadows = !((nav.hardwareConcurrency || 8) <= 2 || (nav.deviceMemory || 8) <= 2);
    // throws when WebGL is not available: components/Shop3D.tsx then shows the CSS model instead
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, o.showcase ? 1.5 : this.low ? 1.75 : 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = this.shadows; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap; this.renderer.shadowMap.autoUpdate = false;
    this.setGreenColor(o.green);
    this.controls = new OrbitControls(this.cam, o.canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 0.3, maxDistance: 22, maxPolarAngle: Math.PI / 2 - 0.03, zoomSpeed: 0.9, rotateSpeed: 0.7, enabled: !o.showcase });
    this.controls.addEventListener('change', this.invalidate);
    this.controls.addEventListener('start', () => { this.o.onView?.(''); });
    const lost = (e: Event) => { e.preventDefault(); this.o.onLost?.(); };
    o.canvas.addEventListener('webglcontextlost', lost); this.cleanup.push(() => o.canvas.removeEventListener('webglcontextlost', lost));
    if (!o.showcase) {
      const pd = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY, t: performance.now() }; if (this.tour?.playing) this.stop(false); };
      const pu = (e: PointerEvent) => { const d = this.down; this.down = null; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7 && performance.now() - d.t < 600) this.click(e); };
      o.canvas.addEventListener('pointerdown', pd); o.canvas.addEventListener('pointerup', pu);
      this.cleanup.push(() => { o.canvas.removeEventListener('pointerdown', pd); o.canvas.removeEventListener('pointerup', pu); });
    }
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host);
    this.io = new IntersectionObserver((es) => { this.onScreen = es[es.length - 1].isIntersecting; if (this.onScreen) this.invalidate(); }); this.io.observe(o.host);
    const vis = () => { if (!document.hidden) this.invalidate(); }; document.addEventListener('visibilitychange', vis); this.cleanup.push(() => document.removeEventListener('visibilitychange', vis));
    void this.build();
  }

  private setGreenColor(css: string) { try { this.theme.setStyle((css || '').trim() || '#0f6b4f'); } catch { this.theme.set(0x0f6b4f); } if (!this.theme.r && !this.theme.g && !this.theme.b) this.theme.set(0x0f6b4f); const a = ACCENTS[this.style.accent]; if (a === undefined) this.green.copy(this.theme); else this.green.setHex(a); }

  private async build() {
    const oak = await new THREE.TextureLoader().loadAsync('./tex/oak.jpg').catch(() => new THREE.Texture());
    try { await Promise.race([document.fonts.load('800 64px Cairo'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* the sign falls back to a system font */ }
    if (!this.alive) return;
    const mats = this.mats = makeMaterials(oak, this.green, this.low), scene = this.scene, sh = this.shadows;
    const pm = new THREE.PMREMGenerator(this.renderer); const room = new RoomEnvironment(); this.env = pm.fromScene(room, 0.03).texture; pm.dispose();
    room.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    scene.environment = this.env; scene.environmentIntensity = 0.42;

    let b = new Builder(); buildFloor(b); b.flush(scene, mats, sh);
    b = new Builder(); buildWalls(b); b.flush(this.gWalls, mats, sh); scene.add(this.gWalls);
    scene.add(this.gFront); this.buildFrontNow();
    for (const dir of [1, -1] as const) { const g = new THREE.Group(); b = new Builder(); buildDoorLeaf(b, dir); b.flush(g, mats, false); scene.add(g); this.doors.push(g); }
    this.placeDoor();
    b = new Builder(); buildContext(b); b.flush(this.gContext, mats, false); scene.add(this.gContext);
    { // orbit view: a soft shadow under the shop instead of the street
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; const gr = g.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, 'rgba(20,30,25,.42)'); gr.addColorStop(1, 'rgba(20,30,25,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 14), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(2.65, -0.03, -3.2); this.gBase.add(m); scene.add(this.gBase);
    }
    this.buildFurn(); scene.add(this.gFurn);
    this.drawSigns();
    this.hl = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x19d38c })); this.hl.visible = false; scene.add(this.hl);
    if (!this.o.showcase && this.o.person) this.setPerson(this.o.person);

    // light: the room environment, a warm key with soft shadows (walls and ceiling cast none), a cool fill, warm ceiling spots
    const key = new THREE.DirectionalLight(0xfff0d8, 2.3); key.position.set(-1.6, 7.5, 5.2); key.target.position.set(2.6, 0, -2.8); key.castShadow = sh;
    key.shadow.mapSize.set(this.low ? 1024 : 2048, this.low ? 1024 : 2048); key.shadow.radius = 4; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -5.5, right: 5.5, top: 6, bottom: -6, near: 1, far: 22 }); key.shadow.camera.updateProjectionMatrix(); scene.add(key, key.target); this.key = key;
    const fill = new THREE.DirectionalLight(0xdfeaff, 0.4); fill.position.set(7, 3, -1); scene.add(fill); this.fill = fill;
    this.amb = new THREE.HemisphereLight(0xfff3e0, 0xe9dcc8, 0); scene.add(this.amb); // soft light from all round (the 'cove' mood): fronts that face away from the street stay white
    const lamp = this.lamp = new THREE.PointLight(0xffdcae, 0, 12, 1.4); lamp.position.set(2.5, H - 0.25, -2.3); scene.add(lamp); // the evening / night presets: one cheap warm lamp (phones have no spots)
    if (!this.low) for (const [x, z, tx, tz] of [[1.3, -2.7, 1.3, -3.6], [1.3, -1.5, 0.3, -1.6], [4.2, -1.6, 5.0, -1.6]]) { const sp = new THREE.SpotLight(0xffe6bd, 16, 7, 0.62, 0.9, 1.6); sp.position.set(x, H - 0.05, z); sp.target.position.set(tx, 0.6, tz); scene.add(sp, sp.target); this.spots.push(sp); }
    this.applyLook();

    this.resize(); const v = this.viewPose('3d'); this.setPose(v.p, v.t); this.syncControls();
    this.ready = true; this.renderer.shadowMap.needsUpdate = true; this.invalidate(); this.o.onReady?.();
  }

  /** The glass front (re-built when the layout moves the door to the other part of the front). */
  private buildFrontNow() {
    const shared = new Set<THREE.Material>(Object.values(this.mats));
    for (const c of [...this.gFront.children]) { this.gFront.remove(c); const m = c as THREE.Mesh; m.geometry?.dispose(); for (const mat of (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.MeshStandardMaterial[]) if (!shared.has(mat)) { mat.map?.dispose(); mat.dispose(); } }
    this.signs = this.signs.filter((x) => x.furn); this.frontDoor = doorSide();
    const b = new Builder(); buildFront(b, this.frontDoor); b.flush(this.gFront, this.mats, false); for (const sp of b.signs) this.addSign(sp, this.gFront, false);
    this.gSign = new THREE.Group(); this.gFront.add(this.gSign); this.drawSign();
  }
  /** The street sign: shape and colour from the look options ('accent' = the shop's accent colour). */
  private drawSign() {
    if (!this.gSign || !this.mats) return; const st = this.style, c = ACCENTS[st.signColor];
    buildSign(this.gSign, { shape: SIGN_SHAPES.includes(st.sign) ? st.sign : 'flex', lines: { other: this.o.texts.signOther, tag: this.o.texts.signTag, by: this.o.texts.signBy }, mark: st.signMark || 'dove', blade: [3.3, H - 0.42], color: c === undefined ? this.green.clone() : new THREE.Color(c), name: this.o.texts.name || '', W: 5.3, y: H, cx: 2.65, z: 0.19, oak: (this.mats.oak as THREE.MeshStandardMaterial).map, glow: (LIGHTS[st.light] || LIGHTS.day).sign });
  }
  private placeDoor() { const dx = doorSide() === 'big' ? 1.5 : 4.45; if (this.doors[0]) this.doors[0].position.x = dx - 0.45; if (this.doors[1]) this.doors[1].position.x = dx + 0.45; }
  private addSign(spec: SignSpec, g: THREE.Object3D, furn: boolean) {
    const canvas = document.createElement('canvas'); const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const big = spec.key === 'name';
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h), new THREE.MeshStandardMaterial({ map: tex, roughness: spec.bg === 'plain' ? 0.32 : 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: big ? 0.35 : 0.12 }));
    mesh.applyMatrix4(spec.m); g.add(mesh); this.signs.push({ spec, mesh, canvas, furn });
  }
  /** Furniture + medicines (one merged mesh per material, four instanced meshes), the invisible pick boxes and the shelf signs. */
  private buildFurn() {
    const fb = this.fb = new Builder(), sh = this.shadows, items = this.items;
    let atlas: { tex: THREE.Texture; cols: number; rows: number } | undefined;
    if (items.length) {
      const packs = items.map(packOf); fb.catalog = items.map((it, i) => ({ pack: packs[i], pin: pinOf(it.shelf) }));
      const a = buildAtlas(items, packs, () => { tex.needsUpdate = true; this.invalidate(); });
      const tex = new THREE.CanvasTexture(a.canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; atlas = { tex, cols: a.cols, rows: a.rows };
    }
    for (const it of FURNITURE) buildFurniture(fb, it, this.style); if (injection() !== 'none') buildInjection(fb, injection()); fb.fillItems(); fb.flush(this.gFurn, this.mats, sh);
    const med = fb.medMeshes(this.gFurn, this.green, sh, atlas); this.medBoxes = med.boxes; this.medBottles = med.bottles;
    const pmat = new THREE.MeshBasicMaterial({ visible: false }); this.proxies = [];
    for (const it of FURNITURE) { const m = new THREE.Mesh(new THREE.BoxGeometry(it.w / 100, it.h / 100, it.d / 100), pmat); m.position.set((it.x + it.w / 2) / 100, it.h / 200, -(it.y + it.d / 2) / 100); m.userData.id = it.id; this.gFurn.add(m); this.proxies.push(m); }
    for (const sp of fb.signs) this.addSign(sp, this.gFurn, true);
  }
  private items: ShopItem[] = [];
  /** The pharmacy's medicines changed (or arrived): stand them on the shelves again. */
  setItems(items: ShopItem[]) { this.items = items.slice(0, 600); if (this.ready) { this.rebuildFurn(); if (this.wantItem) this.focusItem(this.wantItem); } }
  private wantItem = '';
  /** Where an item stands: unit and tier, or null when it is not on the shelves (no room, or the model is not built yet). */
  placeOf(id: string): { furn: string; tier: number } | null { const i = this.items.findIndex((x) => x.id === id), p = i < 0 ? undefined : this.fb?.placed[i]; return p ? { furn: p.furn, tier: p.tier } : null; }
  /** Fly to an item's place on the shelves (asked from the item list). Remembered until the items are on the shelves. */
  focusItem(id: string): boolean {
    this.wantItem = id; if (!this.ready) return false; const i = this.items.findIndex((x) => x.id === id), p = i < 0 ? undefined : this.fb?.placed[i]; if (!p) return false;
    this.wantItem = ''; this.gFurn.visible = true; this.focusMed({ p: p.p, n: p.n, size: p.size, furn: p.furn, item: i }); return true;
  }
  /** Another counter or shelf design: throw the furniture away and build it again (the pharmacist's panel stays). */
  private rebuildFurn() {
    this.clearPick(); const shared = new Set<THREE.Material>(Object.values(this.mats));
    for (const c of [...this.gFurn.children]) {
      if (c === this.person) continue;
      this.gFurn.remove(c); const m = c as THREE.Mesh; m.geometry?.dispose();
      for (const mat of (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.MeshStandardMaterial[]) if (!shared.has(mat)) { mat.map?.dispose(); mat.dispose(); }
    }
    this.signs = this.signs.filter((x) => !x.furn); this.buildFurn(); this.drawSigns(); this.renderer.shadowMap.needsUpdate = true; this.invalidate();
  }
  /** The look chosen in the page: counter and shelf design, wood tone, lighting. */
  setStyle(st0: ShopStyle) {
    const st = { ...DEFAULT_STYLE, ...st0 }, old = this.style; this.style = st; // a look saved before an option existed has no value for it
    if (!this.ready) { setLayout(st.layout, st.inj, st.nook !== 'std'); return; } // still loading: build() reads this.style and the layout when it starts
    if (old.counter !== st.counter || old.shelf !== st.shelf || old.layout !== st.layout || old.nook !== st.nook || old.inj !== st.inj) { if (this.tour?.playing) this.stop(false); setLayout(st.layout, st.inj, st.nook !== 'std'); if (this.frontDoor !== doorSide()) { this.setDoor(0); this.buildFrontNow(); this.placeDoor(); } this.rebuildFurn(); this.placePerson(); }
    if (old.sign !== st.sign || old.signColor !== st.signColor || old.signMark !== st.signMark || (st.signColor === 'accent' && old.accent !== st.accent)) this.drawSign();
    this.applyLook(); this.invalidate();
  }
  private applyLook() {
    const m = this.mats as Record<MatKey, THREE.MeshStandardMaterial>, w = WOODS[this.style.wood] || WOODS.light, l = LIGHTS[this.style.light] || LIGHTS.day;
    m.oak.color.setHex(w[0]);
    const paint = WALLS[this.style.wall]; if (!this.wallMap) this.wallMap = m.oakWall.map;
    const map = paint === undefined ? this.wallMap : null; if (m.oakWall.map !== map) { m.oakWall.map = map; m.oakWall.needsUpdate = true; }
    m.oakWall.color.setHex(paint === undefined ? w[1] : paint);
    if (this.lamp) this.lamp.color.setHex(l.lampCol);
    const acc = ACCENTS[this.style.accent], old = this.green.getHex(); if (acc === undefined) this.green.copy(this.theme); else this.green.setHex(acc); if (old !== this.green.getHex()) this.recolor();
    this.scene.environmentIntensity = l.env; this.renderer.toneMappingExposure = l.exp;
    if (this.key) { this.key.intensity = l.key; this.key.color.setHex(l.keyCol); } if (this.fill) this.fill.intensity = l.fill; if (this.lamp) this.lamp.intensity = l.lamp;
    for (const sp of this.spots) sp.intensity = l.spot;
    if (this.amb) this.amb.intensity = l.amb || 0; (this.mats.glow as THREE.MeshBasicMaterial).opacity = Math.max(0.1, Math.min(0.62, (l.led - 1.5) / 7));
    m.led.emissiveIntensity = l.led; m.ledG.emissiveIntensity = l.led * 0.9; m.crossLit.emissiveIntensity = l.glow; m.screen.emissiveIntensity = 0.55 + l.glow * 0.3; m.spot.emissiveIntensity = l.led;
    if (this.gSign) signGlow(this.gSign, l.sign);
    for (const sg of this.signs) (sg.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = (sg.spec.bg === 'plain' ? 0 : sg.spec.key === 'name' ? 0.35 : 0.12) * l.sign;
  }

  // ---------- signs, theme, person ----------
  private drawSigns() {
    const green = '#' + this.green.getHexString();
    for (const s of this.signs) {
      const c = s.canvas, big = s.spec.key === 'name'; c.width = big ? 2048 : 1024; c.height = Math.max(32, Math.round(c.width * s.spec.h / s.spec.w)); const g = c.getContext('2d')!;
      const text = this.o.texts[s.spec.key] || '', white = s.spec.bg === 'white';
      const plain = s.spec.bg === 'plain'; // letters in the brand colour straight on the white body, softly lit, no crosses
      g.shadowBlur = 0; g.fillStyle = plain ? '#f6f4ee' : white ? '#ffffff' : green; g.fillRect(0, 0, c.width, c.height); g.fillStyle = plain ? green : white ? '#b42318' : '#ffffff';
      if (plain) { g.shadowColor = '#ffd9a0'; g.shadowBlur = c.height * 0.09; }
      let px = c.height * s.spec.size; const font = (p: number) => `800 ${p}px Cairo, "Noto Sans Arabic", "Segoe UI", sans-serif`;
      g.font = font(px); const maxW = c.width * (plain ? 0.94 : big ? 0.7 : 0.92); const tw = g.measureText(text).width; if (tw > maxW) { px *= maxW / tw; g.font = font(px); }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = /[؀-ۿ]/.test(text) ? 'rtl' : 'ltr'; g.fillText(text, c.width / 2, c.height * 0.54);
      g.shadowBlur = 0; if (big && !plain) for (const x of [c.width * 0.07, c.width * 0.93]) { const r = c.height * 0.3, a = r / 3; g.fillRect(x - a, c.height / 2 - r, 2 * a, 2 * r); g.fillRect(x - r, c.height / 2 - a, 2 * r, 2 * a); }
      ((s.mesh.material as THREE.MeshStandardMaterial).map as THREE.CanvasTexture).needsUpdate = true;
    }
  }
  setTexts(t: Record<string, string>) { this.o.texts = t; if (this.ready) { this.drawSigns(); this.drawSign(); this.invalidate(); } }
  /** The brand colour changed (theme): recolour the green parts, the green medicine boxes and the signs. */
  setGreen(css: string) {
    const old = this.green.getHex(); this.setGreenColor(css); if (!this.ready || old === this.green.getHex()) return;
    this.recolor();
  }
  private recolor() {
    const m = this.mats as Record<MatKey, THREE.MeshStandardMaterial>;
    m.green.color.copy(this.green); m.greenDeep.color.copy(this.green).multiplyScalar(0.62); m.crossLit.color.copy(this.green).lerp(new THREE.Color(0x2fe0a0), 0.35); m.crossLit.emissive.copy(this.green); m.screen.emissive.copy(this.green);
    const set = (mesh: THREE.InstancedMesh, list: { c: number }[]) => { list.forEach((it, i) => { if (it.c === 2) mesh.setColorAt(i, this.green); }); if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
    set(this.medBoxes, this.fb.boxes); set(this.medBottles, this.fb.bottles);
    this.drawSigns(); this.drawSign(); this.invalidate();
  }
  /** She stands behind the counter, wherever the layout puts it. */
  private placePerson() {
    const k = FURNITURE.find((f) => f.id === 'K'), m = this.person; if (!k || !m) return;
    const h = (m.geometry as THREE.PlaneGeometry).parameters.height; const behind = counterFace()[1] > 0 ? k.y + k.d + 28 : k.y - 30; m.position.set((k.x + k.w / 2 + 10) / 100, 1.66 - h / 2, -behind / 100);
  }
  /** How much of her shows: she is a flat picture for people in front of the counter, so she fades out when the camera goes round behind it or looks straight down. */
  private personShown() {
    const k = FURNITURE.find((f) => f.id === 'K'), c = this.cam.position, m = this.person; if (!k || !m) return 0;
    const dir = counterFace()[1] > 0 ? 1 : -1, back = -(dir > 0 ? k.y + k.d : k.y) / 100, steep = Math.atan2(c.y - m.position.y, Math.hypot(c.x - m.position.x, c.z - m.position.z));
    return smooth((dir * (c.z - back)) / 0.5) * (1 - smooth((steep - 1.0) / 0.25));
  }
  /** The pharmacist: her cut-out photo (head to thighs) as a panel behind the counter that always turns to the camera. */
  setPerson(url: string) {
    new THREE.TextureLoader().load(url, (tex) => {
      if (!this.alive) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace; const img = tex.image as { width: number; height: number }; const h = 1.12, w = Math.min(0.9, h * img.width / Math.max(1, img.height));
      if (this.person) { this.gFurn.remove(this.person); this.person.geometry.dispose(); const om = this.person.material as THREE.MeshBasicMaterial; om.map?.dispose(); om.alphaMap?.dispose(); om.dispose(); this.person.children.forEach((x) => { const sm = x as THREE.Mesh; sm.geometry.dispose(); (sm.material as THREE.MeshBasicMaterial).map?.dispose(); (sm.material as THREE.Material).dispose(); }); }
      // her photo ends at the thighs: its lowest 25 cm fade out instead of ending in a straight cut, and a soft shadow lies on the floor under her
      const fc = document.createElement('canvas'); fc.width = 4; fc.height = 128; const fg = fc.getContext('2d')!, gr = fg.createLinearGradient(0, 128, 0, 128 * (1 - 0.25 / h)); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff'); fg.fillStyle = gr; fg.fillRect(0, 0, 4, 128);
      const m = this.person = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, alphaMap: new THREE.CanvasTexture(fc), transparent: true, alphaTest: 0.02, depthWrite: false, color: 0xe9e6e0, side: THREE.DoubleSide }));
      const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg = sc.getContext('2d')!, sr = sg.createRadialGradient(32, 32, 4, 32, 32, 32); sr.addColorStop(0, 'rgba(20,24,22,.5)'); sr.addColorStop(1, 'rgba(20,24,22,0)'); sg.fillStyle = sr; sg.fillRect(0, 0, 64, 64);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = h / 2 - 1.65; m.add(sh);
      m.renderOrder = 2; this.gFurn.add(m); this.placePerson(); this.invalidate();
    }, undefined, () => { /* no photo: the counter stays empty */ });
  }

  // ---------- camera ----------
  private aspect() { return this.cam.aspect || 1; }
  private streetDist() { const t = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)); return Math.max(3.4 / (t * this.aspect()), 2.75 / t); } // the whole front with the sign (up to 4.5 m) fits, on wide and on narrow screens
  private viewPose(v: ViewName) {
    const k = Math.max(1, 1.3 / this.aspect()); // the sign is not cut on a narrow or square picture
    if (v === 'top') return { p: V(2.65, 10.6 * Math.max(1, 0.68 / this.aspect()), -3.34), t: V(2.65, 0, -3.35) };
    if (v === 'front') return { p: V(2.65, 1.65, this.streetDist()), t: V(2.65, FRONT_AIM, 0) };
    if (this.o.showcase) return { p: V(-2.6, 5.4, 6.6).sub(V(2.65, 1.2, -2.4)).multiplyScalar(Math.max(1, 1.25 / this.aspect())).add(V(2.65, 1.2, -2.4)), t: V(2.65, 1.2, -2.4) };
    const t = V(2.65, 1.0, -2.9), d = V(-0.42, 0.8, 0.62).normalize().multiplyScalar(8.9 * k);
    return { p: t.clone().add(d), t };
  }
  private setPose(p: THREE.Vector3, t: THREE.Vector3) { this.cam.position.copy(p); this.look.copy(t); this.cam.lookAt(t); }
  private syncControls() { this.controls.target.copy(this.look); this.controls.update(); }
  private fly(p: THREE.Vector3, t: THREE.Vector3, dur = 0.9, done?: () => void) {
    this.controls.enabled = false;
    if (this.o.reduced) { this.setPose(p, t); this.endFly(done); return; }
    this.tween = { p0: this.cam.position.clone(), t0: this.look.clone(), p1: p, t1: t, t: 0, dur, done }; this.invalidate();
  }
  private endFly(done?: () => void) { this.tween = null; this.syncControls(); this.controls.enabled = !this.o.showcase && !this.tour?.playing; this.invalidate(); done?.(); }
  setView(v: ViewName) { if (!this.ready) return; this.stop(false); this.clearPick(); const q = this.viewPose(v); this.fly(q.p, q.t, 1.0); this.o.onView?.(v); }
  zoomBy(f: number) {
    if (!this.ready || this.tour?.playing) return; const t = this.look, d = this.cam.position.clone().sub(t); const len = THREE.MathUtils.clamp(d.length() / f, this.controls.minDistance, this.controls.maxDistance);
    this.fly(t.clone().add(d.setLength(len)), t.clone(), 0.3);
  }
  setFurnished(on: boolean) { this.gFurn.visible = on; if (!on) this.clearPick(); this.renderer.shadowMap.needsUpdate = true; this.invalidate(); }
  setWalls(on: boolean) { this.gWalls.visible = on; this.invalidate(); }
  setLabels(on: boolean) { this.labelsOn = on; this.invalidate(); }

  // ---------- picking ----------
  private click(e: PointerEvent) {
    if (!this.ready || !this.gFurn.visible || this.tween) return;
    const r = this.o.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.cam);
    const meds = this.ray.intersectObjects([this.medBoxes, this.medBottles], false)[0], furn = this.ray.intersectObjects(this.proxies, false)[0];
    if (meds && meds.instanceId !== undefined && (!furn || meds.distance < furn.distance + 0.7)) { this.focusMed((meds.object === this.medBoxes ? this.fb.boxInfo : this.fb.bottleInfo)[meds.instanceId]); return; }
    if (furn) this.focusFurn(String(furn.object.userData.id)); else if (this.saved) this.back();
  }
  private remember() { if (!this.saved) this.saved = { p: this.cam.position.clone(), t: this.look.clone() }; }
  private focusMed(m: MedInfo) {
    this.remember(); this.hl.position.copy(m.p); this.hl.scale.copy(m.size).multiplyScalar(1.12); this.hl.rotation.y = Math.atan2(m.n.x, m.n.z); this.hl.visible = true;
    this.fly(m.p.clone().addScaledVector(m.n, 0.56).add(V(0, 0.07, 0)), m.p.clone(), 1.0); const it = m.item === undefined ? undefined : this.items[m.item]; this.o.onPick?.({ kind: 'med', id: m.furn === 'D' ? 'P' : m.furn, item: it?.id, tier: m.item === undefined ? undefined : this.fb.placed[m.item]?.tier }); this.o.onView?.('');
  }
  private focusFurn(id: string) {
    const it = FURNITURE.find((f) => f.id === id); if (!it) return; this.remember(); this.hl.visible = false;
    const f = pieceFace(id), c = V((it.x + it.w / 2) / 100, Math.min(1.25, it.h / 200 + 0.2), -(it.y + it.d / 2) / 100);
    const size = Math.max((f[0] ? it.d : it.w) / 100, it.h / 100), room = id === 'C' ? 2.6 : id === 'S' ? 1.9 : id === 'G' ? 2.3 : 3.0;
    const dist = Math.min(room, size * 0.95 + 0.9) * Math.max(1, Math.min(1.5, 0.9 / this.aspect()));
    this.fly(c.clone().add(V(f[0] * dist, id === 'W' ? 2.2 : 0.55, f[1] * dist)), c, 1.0); this.o.onPick?.({ kind: 'furn', id }); this.o.onView?.('');
  }
  private clearPick() { if (this.saved || this.hl?.visible) { this.saved = null; if (this.hl) this.hl.visible = false; this.o.onPick?.(null); } }
  /** Leave the zoomed medicine / piece and go back to where the camera was. */
  back() { const s = this.saved; if (!s) return; this.saved = null; this.hl.visible = false; this.o.onPick?.(null); this.fly(s.p, s.t, 0.9); }

  // ---------- the cinematic tour ----------
  private makeTour() {
    const o = this.viewPose('3d'), D = this.streetDist();
    const front = this.style.layout === 'front';
    const keys: Key[] = this.style.layout === 'window' ? [
      { p: V(2.65, 1.7, D), t: V(2.65, FRONT_AIM, 0), stop: true, hold: 1.4, stage: 0 },
      { p: V(1.5, 1.6, 2.3), t: V(1.5, 1.45, -2.0), dur: 3.4, stage: 1 },                               // to the door in the big front (it opens)
      { p: V(1.52, 1.54, -0.5), t: V(1.7, 1.32, -2.5), stop: true, hold: 2.4, dur: 2.8, stage: 2 },     // just inside: the pharmacist behind the counter
      { p: V(3.3, 1.52, -1.9), t: V(0.3, 1.3, -3.2), dur: 3.0, stage: 3 },                              // round the counter's end: shelves A behind her
      { p: V(3.15, 1.55, -3.0), t: V(0.4, 1.25, -3.3), dur: 2.8, stage: 3 },
      { p: V(3.3, 1.5, -1.4), t: V(5.0, 1.3, -1.7), dur: 2.8, stage: 4 },                               // shelves C
      { p: V(2.9, 1.55, -3.3), t: V(4.3, 1.2, -4.6), dur: 2.8, stage: injection() === 'r1' ? 8 : 7 },   // the rounded corner shelves and the oak door
      { p: V(3.0, 1.6, -3.2), t: V(1.4, 1.25, -4.4), dur: 2.6, stage: 5 },                              // shelves B at the back
      { p: o.p, t: o.t, stop: true, dur: 4.2, stage: 6 },
    ] : front ? [
      { p: V(2.65, 1.7, D), t: V(2.65, FRONT_AIM, 0), stop: true, hold: 1.4, stage: 0 },
      { p: V(1.5, 1.6, 2.3), t: V(1.5, 1.45, -2.0), dur: 3.4, stage: 1 },
      { p: V(1.52, 1.56, -0.45), t: V(1.6, 1.36, -2.5), stop: true, hold: 2.4, dur: 2.8, stage: 2 },   // just inside the door: the pharmacist behind the counter
      { p: V(2.9, 1.52, -1.2), t: V(0.3, 1.3, -1.0), dur: 2.8, stage: 3 },                              // round the counter's end: shelves A behind her
      { p: V(3.0, 1.55, -2.7), t: V(0.5, 1.25, -2.2), dur: 3.2, stage: 3 },
      { p: V(4.0, 1.5, -1.6), t: V(5.0, 1.3, -1.6), dur: 2.8, stage: 4 },                               // shelves C
      { p: V(2.6, 1.6, -2.9), t: V(1.4, 1.25, -4.4), dur: 2.8, stage: 5 },                              // shelves B at the back
      { p: o.p, t: o.t, stop: true, dur: 4.2, stage: 6 },
    ] : [
      { p: V(2.65, 1.7, D), t: V(2.65, FRONT_AIM, 0), stop: true, hold: 1.4, stage: 0 },          // the street, the whole front
      { p: V(1.5, 1.6, 2.3), t: V(1.5, 1.45, -2.0), dur: 3.4, stage: 1 },                      // walking to the door (it opens)
      { p: V(1.5, 1.58, -0.55), t: V(1.45, 1.38, -3.6), dur: 2.6, stage: 1 },                  // through the door
      { p: V(1.45, 1.52, -1.7), t: V(1.42, 1.34, -4.0), stop: true, hold: 2.2, dur: 2.4, stage: 2 }, // the pharmacist behind the counter
      { p: V(2.35, 1.5, -2.45), t: V(0.3, 1.3, -1.9), dur: 2.6, stage: 3 },                    // turn to shelves A …
      { p: V(2.35, 1.5, -0.95), t: V(0.3, 1.3, -0.5), dur: 3.6, stage: 3 },                    // … and along them towards the front
      { p: V(2.95, 1.6, -0.7), t: V(5.0, 1.3, -1.6), dur: 2.4, stage: 4 },                     // across to shelves C
      { p: V(4.55, 1.5, -0.78), t: V(4.8, 1.35, -2.6), dur: 2.6, stage: 4 },                   // into the aisle between the stand and shelves C
      { p: V(4.3, 1.55, -2.3), t: V(3.7, 0.9, -3.5), dur: 3.6, stage: 4 },                  // … down the aisle to the fridge
      { p: V(2.65, 1.6, -2.75), t: V(1.4, 1.25, -4.3), dur: 2.6, stage: 5 },                     // round the stand: shelves B, the counter from the side
      { p: o.p, t: o.t, stop: true, dur: 4.2, stage: 6 },                                      // up and out: the whole shop
    ];
    const times = [0]; let T = 0; // key i is reached at times[2i], left at times[2i+1] (after its hold)
    keys.forEach((k, i) => { if (i) { T += k.dur || 2.5; } times[2 * i] = T; T += k.hold || 0; times[2 * i + 1] = T; });
    // the view is interpolated as ANGLES (yaw, pitch), not as a look-at point: a point sweeping across the room passes
    // under the camera and makes it stare at the floor for a moment
    let prev = 0; const angles = keys.map((k, i) => { const d = k.t.clone().sub(k.p).normalize(); let yaw = Math.atan2(d.x, d.z); if (i) { while (yaw - prev > Math.PI) yaw -= 2 * Math.PI; while (yaw - prev < -Math.PI) yaw += 2 * Math.PI; } prev = yaw; return V(yaw, Math.asin(d.y), 0); });
    const stops = keys.map((_, i) => i).filter((i) => !i || keys[i].stage !== keys[i - 1].stage); // without motion: one still picture for each stage
    if (this.o.reduced) T = stops.length * STILL;
    return { keys, stops, cp: new THREE.CatmullRomCurve3(keys.map((k) => k.p), false, 'catmullrom', 0.32), ct: new THREE.CatmullRomCurve3(angles, false, 'catmullrom', 0.32), times, total: T, T: 0, playing: false, paused: false, stage: -1 };
  }
  /** Tour position u (key index, fractional) at time T; a Hermite time-warp gives zero speed at "stop" keys and a steady pace through the others. */
  private tourU(T: number) {
    const { keys, times } = this.tour!; const n = keys.length;
    for (let i = 0; i < n; i++) {
      if (T <= times[2 * i + 1]) return i; // holding at key i
      if (i < n - 1 && T < times[2 * i + 2]) { const x = (T - times[2 * i + 1]) / (times[2 * i + 2] - times[2 * i + 1]), s0 = keys[i].stop ? 0 : 1, s1 = keys[i + 1].stop ? 0 : 1;
        return i + (x * x * x - 2 * x * x + x) * s0 + (-2 * x * x * x + 3 * x * x) + (x * x * x - x * x) * s1; }
    }
    return n - 1;
  }
  private applyTour() {
    const tr = this.tour!, n = tr.keys.length; let u: number;
    if (this.o.reduced) { // no motion: jump from stop to stop
      u = tr.stops[Math.min(tr.stops.length - 1, Math.floor(tr.T / STILL))];
      this.setPose(tr.keys[u].p, tr.keys[u].t);
    } else { u = this.tourU(tr.T); const x = Math.min(1, Math.max(0, u / (n - 1))); const p = tr.cp.getPoint(x), a = tr.ct.getPoint(x), cp = Math.cos(a.y); this.setPose(p, p.clone().add(V(Math.sin(a.x) * cp, Math.sin(a.y), Math.cos(a.x) * cp).multiplyScalar(2.5))); }
    this.setDoor(this.o.reduced ? (u >= 1 && u < n - 1 ? 1 : 0) : smooth((u - 0.3) / 0.6) * (1 - smooth((u - (n - 2)) / 0.8)));
    const st = tr.keys[Math.min(n - 1, Math.round(u))].stage; if (st !== tr.stage) { tr.stage = st; this.o.onStage?.(st); }
    this.o.onProgress?.(Math.min(1, tr.T / tr.total));
  }
  private setDoor(a: number) { if (a === this.door) return; this.door = a; const ang = a * 1.75; this.doors[0].rotation.y = ang; this.doors[1].rotation.y = -ang; }
  play() {
    if (!this.ready) return;
    if (this.tour?.playing) { this.tour.paused = false; this.o.onTour?.({ playing: true, paused: false }); this.invalidate(); return; }
    this.clearPick(); this.tween = null; if (!this.gFurn.visible) this.setFurnished(true); this.gWalls.visible = true;
    this.tour = this.makeTour(); this.tour.playing = true; this.controls.enabled = false; this.o.onView?.(''); this.o.onTour?.({ playing: true, paused: false }); this.invalidate();
  }
  /** Jump to a point of the tour (0…1) and hold there, paused (used by the screenshot tests). */
  seek(f: number) { if (!this.tour?.playing) this.play(); const tr = this.tour; if (!tr) return; tr.paused = true; tr.T = f * tr.total * 0.9999; this.o.onTour?.({ playing: true, paused: true }); this.invalidate(); }
  pause() { if (this.tour?.playing) { this.tour.paused = true; this.o.onTour?.({ playing: true, paused: true }); } }
  /** Stop the tour. `home` = fly back to the overview; otherwise stay where the camera is (the user grabbed the model). */
  stop(home = true) {
    const tr = this.tour; if (!tr?.playing) return; tr.playing = false; this.o.onTour?.({ playing: false, paused: false }); this.o.onProgress?.(0); this.o.onStage?.(-1);
    this.controls.target.copy(this.cam.position).add(this.cam.getWorldDirection(V(0, 0, 0)).multiplyScalar(2.2)); this.look.copy(this.controls.target);
    if (home) { const q = this.viewPose('3d'); this.fly(q.p, q.t, 1.2); this.o.onView?.('3d'); } else { this.controls.update(); this.controls.enabled = true; }
    this.closeDoor = true; this.invalidate();
  }
  private closeDoor = false;

  // ---------- loop ----------
  private resize() {
    const w = Math.max(1, this.o.canvas.clientWidth), h = Math.max(1, this.o.canvas.clientHeight); // the hero's canvas is wider than its host
    this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (this.ready && this.o.showcase) { const v = this.viewPose('3d'); this.setPose(v.p, v.t); }
    this.invalidate();
  }
  /** A picture of the view as it is now (for a note about the design). The canvas is see-through, so it is laid on the page colour. */
  snapshot(max = 1280): string | undefined {
    if (!this.ready) return undefined;
    try {
      this.renderer.render(this.scene, this.cam);
      const src = this.renderer.domElement; const k = Math.min(1, max / Math.max(src.width, src.height));
      const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
      const g = c.getContext('2d')!; g.fillStyle = getComputedStyle(document.body).backgroundColor || '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82);
    } catch { return undefined; }
  }
  private invalidate = () => { this.dirty = true; if (!this.raf && this.alive) this.raf = requestAnimationFrame(this.loop); };
  private loop = (now: number) => {
    this.raf = 0; if (!this.alive || !this.ready) return;
    const dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 0.016); this.last = now;
    if (document.hidden || !this.onScreen) { this.last = 0; return; } // asleep: invalidate() wakes it when it is visible again
    let active = false; const tr = this.tour;
    if (tr?.playing) {
      if (!tr.paused) { tr.T += dt; active = true; }
      this.applyTour();
      if (tr.T >= tr.total) { tr.playing = false; this.setDoor(0); this.syncControls(); this.controls.enabled = true; this.o.onTour?.({ playing: false, paused: false }); this.o.onProgress?.(0); this.o.onStage?.(-1); this.o.onView?.('3d'); }
    } else if (this.tween) {
      const tw = this.tween; tw.t = Math.min(1, tw.t + dt / tw.dur); const e = ease(tw.t);
      this.setPose(tw.p0.clone().lerp(tw.p1, e), tw.t0.clone().lerp(tw.t1, e)); active = true; if (tw.t >= 1) this.endFly(tw.done);
    } else if (this.controls.enabled) { if (this.controls.update()) active = true; this.look.copy(this.controls.target); }
    if (this.closeDoor) { this.setDoor(Math.max(0, this.door - dt * 1.4)); if (this.door <= 0) this.closeDoor = false; else active = true; if (tr?.playing) this.closeDoor = false; }
    if (this.o.showcase && this.o.sway) { // the customer page hero: a slow sway, forever
      this.swayT += dt; const v = this.viewPose('3d'), a = Math.sin(this.swayT * 0.32) * 0.2, d = v.p.sub(v.t);
      this.setPose(V(d.x * Math.cos(a) + d.z * Math.sin(a), d.y, -d.x * Math.sin(a) + d.z * Math.cos(a)).add(v.t), v.t); active = true;
    }
    if (active || this.dirty) {
      this.dirty = false; const c = this.cam.position, street = c.y < 3.3 && (c.z > 0.15 || (c.x > 0 && c.x < 5.3 && c.z > -4.8)); // on the street, or inside looking out
      this.gContext.visible = street; this.gBase.visible = !street;
      if (this.person) {
        this.person.rotation.y = Math.atan2(c.x - this.person.position.x, c.z - this.person.position.z);
        const a = this.personShown(); for (const x of [this.person, ...this.person.children] as THREE.Mesh[]) (x.material as THREE.MeshBasicMaterial).opacity = a;
      }
      this.renderer.render(this.scene, this.cam);
      if (this.labelsOn && this.o.onLabels) this.o.onLabels(this.labelPos());
    }
    if (active || this.dirty) this.raf = requestAnimationFrame(this.loop); else this.last = 0;
  };
  private labelPos(): LabelPos[] {
    const w = this.o.host.clientWidth, h = this.o.host.clientHeight, v = V(0, 0, 0);
    return FURNITURE.map((it) => { v.set((it.x + it.w / 2) / 100, it.h / 100 + 0.12, -(it.y + it.d / 2) / 100).project(this.cam); return { id: it.id, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, show: this.gFurn.visible && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 }; });
  }

  dispose() {
    this.alive = false; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); this.cleanup.forEach((f) => f()); this.controls.dispose();
    this.scene.traverse((x) => {
      const m = x as THREE.Mesh; m.geometry?.dispose();
      for (const mat of (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.MeshStandardMaterial[]) { mat.map?.dispose(); mat.dispose(); }
    });
    if (this.mats) for (const m of Object.values(this.mats) as THREE.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose(); }
    this.env?.dispose(); this.renderer.dispose();
  }
}
