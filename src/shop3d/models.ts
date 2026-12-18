// The WebGL shop (v0.24): materials, a geometry builder that MERGES everything per material (a few draw calls instead of
// thousands), instanced medicines, and the furniture models ported from Basel's carpenter "studio" renders
// (counter k1, wall shelves s1, middle stand s4). Units: metres; a piece is built around its own centre with its
// FRONT towards +z and its back at z = −d/2, then placed with Builder.push().
import * as THREE from 'three';
import { HYGIEIA } from './hygieia';
import type { Pack } from './packs';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type MatKey = 'oak' | 'oakWall' | 'white' | 'matte' | 'dark' | 'green' | 'greenDeep' | 'brass' | 'steel' | 'glass' | 'glassDark' | 'led' | 'ledG'
  | 'crossLit' | 'screen' | 'plaster' | 'stone' | 'marble' | 'tile' | 'pvc' | 'red' | 'ceramic' | 'asphalt' | 'pave' | 'shutter' | 'facade' | 'window' | 'spot' | 'leaf' | 'glow' | 'frost';
export type Mats = Record<MatKey, THREE.Material>;

const lcg = (seed: number) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function veins(g: CanvasRenderingContext2D, size: number, n: number, seed: number, rgb: [number, number, number], a: number) {
  const r = lcg(seed);
  for (let i = 0; i < n; i++) {
    g.strokeStyle = `rgba(${rgb[0] + r() * 40},${rgb[1] + r() * 35},${rgb[2] + r() * 30},${a * (0.4 + r())})`; g.lineWidth = 0.6 + r() * 3; g.beginPath();
    let x = r() * size, y = r() * size; g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.3) * size * 0.24; y += (r() - 0.5) * size * 0.19; g.lineTo(x, y); } g.stroke();
  }
}

/** All materials of the scene. `green` = the app's brand colour (CSS --green), so every theme gets its own shop. */
export function makeMaterials(oakTex: THREE.Texture, green: THREE.Color, low: boolean): Mats {
  oakTex.colorSpace = THREE.SRGBColorSpace; oakTex.wrapS = oakTex.wrapT = THREE.MirroredRepeatWrapping; oakTex.anisotropy = low ? 2 : 8;
  const S = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  // cream marble floor: one texture = 2 × 2 tiles of 60 cm (UVs are in metres, repeat 1/1.2)
  const marble = canvasTex(1024, 1024, (g) => { g.fillStyle = '#e4dccf'; g.fillRect(0, 0, 1024, 1024); veins(g, 1024, 46, 7, [150, 135, 115], 0.11);
    g.strokeStyle = 'rgba(120,105,90,.5)'; g.lineWidth = 3; for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * 512, 0); g.lineTo(i * 512, 1024); g.moveTo(0, i * 512); g.lineTo(1024, i * 512); g.stroke(); } });
  marble.repeat.set(1 / 1.2, 1 / 1.2); marble.anisotropy = low ? 4 : 8;
  const stone = canvasTex(512, 512, (g) => { g.fillStyle = '#f7f5f0'; g.fillRect(0, 0, 512, 512); veins(g, 512, 14, 31, [130, 130, 130], 0.1); });
  const tile = canvasTex(256, 256, (g) => { g.fillStyle = '#dfe5e3'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(120,130,128,.7)'; g.lineWidth = 3; g.strokeRect(0, 0, 256, 256); }); tile.repeat.set(1 / 0.3, 1 / 0.3);
  const pvc = canvasTex(256, 64, (g) => { g.fillStyle = '#f4f4f1'; g.fillRect(0, 0, 256, 64); g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(0, 0, 3, 64); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(3, 0, 3, 64); }); pvc.repeat.set(1 / 0.25, 1);
  const pave = canvasTex(256, 256, (g) => { g.fillStyle = '#b9b4aa'; g.fillRect(0, 0, 256, 256); const r = lcg(3); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${90 + r() * 80},${90 + r() * 80},${85 + r() * 70},.12)`; g.fillRect(r() * 256, r() * 256, 3, 3); }
    g.strokeStyle = 'rgba(70,66,60,.55)'; g.lineWidth = 3; g.strokeRect(0, 0, 256, 256); g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke(); }); pave.repeat.set(1 / 0.8, 1 / 0.8);
  const shutter = canvasTex(64, 64, (g) => { const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#c9ccd0'); gr.addColorStop(0.5, '#eef0f2'); gr.addColorStop(1, '#8f9398'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }); shutter.repeat.set(1, 1 / 0.08);
  return {
    oak: S({ map: oakTex, roughness: 0.58 }),
    oakWall: S({ map: oakTex, color: 0xf3e9dc, roughness: 0.8 }),
    white: S({ color: 0xf6f4ee, roughness: 0.32 }),
    matte: S({ color: 0xf3f0e8, roughness: 0.7 }),
    dark: S({ color: 0x1d2622, roughness: 0.6 }),
    green: S({ color: green, roughness: 0.45 }),
    greenDeep: S({ color: green.clone().multiplyScalar(0.62), roughness: 0.5 }),
    brass: S({ color: 0xc9a25a, roughness: 0.28, metalness: 1 }),
    steel: S({ color: 0xb9bcc0, roughness: 0.3, metalness: 1 }),
    // plain transparency, not "transmission": transmission needs an extra full render pass, too heavy for phones
    frost: S({ color: 0xeef5f3, roughness: 0.6, transparent: true, opacity: 0.6, side: THREE.DoubleSide }), // the frosted glass of the injection room
    glass: S({ color: 0xdff1f2, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 2.2, side: THREE.DoubleSide }),
    glassDark: S({ color: 0x9fc4c6, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 2 }),
    led: S({ color: 0xfff1cf, emissive: 0xffe2a6, emissiveIntensity: 2.4 }),
    ledG: S({ color: 0xbff5dd, emissive: 0x3fe0a2, emissiveIntensity: 2.2 }),
    crossLit: S({ color: green.clone().lerp(new THREE.Color(0x2fe0a0), 0.35), emissive: green, emissiveIntensity: 0.9, roughness: 0.4 }),
    screen: S({ color: 0x0c1411, emissive: green, emissiveIntensity: 0.55, roughness: 0.2 }),
    plaster: S({ color: 0xefe9df, roughness: 0.95 }),
    stone: S({ map: stone, roughness: 0.18 }),
    marble: S({ map: marble, roughness: 0.22 }),
    tile: S({ map: tile, roughness: 0.35 }),
    pvc: S({ map: pvc, roughness: 0.5, side: THREE.BackSide }),
    red: S({ color: 0xc0392b, roughness: 0.45 }),
    ceramic: S({ color: 0xfbfbf8, roughness: 0.12 }),
    asphalt: S({ color: 0x4a4b4d, roughness: 0.95 }),
    pave: S({ map: pave, roughness: 0.9 }),
    shutter: S({ map: shutter, roughness: 0.4, metalness: 0.7 }),
    facade: S({ color: 0xe6dccb, roughness: 0.95 }),
    window: S({ color: 0x33434d, roughness: 0.08, metalness: 0.4, envMapIntensity: 2 }),
    spot: S({ color: 0xffffff, emissive: 0xfff0cf, emissiveIntensity: 3 }),
    leaf: S({ color: 0x4c9a4a, roughness: 0.8 }),
    // a soft pool of light (feathered rectangle, added on top of what is behind it): fakes the glow of hidden LED strips without a bloom pass
    glow: new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.55, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false), color: 0xffd7a0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  };
}

/** Wood UVs in real size (texture ≈ 0.7 m × 0.56 m, grain along v): vertical grain on upright faces, along the long side on tops. */
function oakUV(g: THREE.BoxGeometry, w: number, h: number, d: number, horiz: boolean, rnd: () => number) {
  const uv = g.attributes.uv as THREE.BufferAttribute; const ou = rnd(), ov = rnd();
  for (let i = 0; i < 24; i++) {
    const f = i >> 2; const su = f < 2 ? d : w, sv = f === 2 || f === 3 ? d : h; // +x −x | +y −y | +z −z
    const swap = f === 2 || f === 3 ? su > sv : horiz;
    const u = uv.getX(i) * su, v = uv.getY(i) * sv;
    if (swap) uv.setXY(i, v / 0.7 + ou, u / 0.56 + ov); else uv.setXY(i, u / 0.7 + ou, v / 0.56 + ov);
  }
}

interface Inst { m: THREE.Matrix4; c: number }
/** Where a medicine stands and which way it faces: the camera zooms to `p` from `p + n`. */
export interface MedInfo { p: THREE.Vector3; n: THREE.Vector3; size: THREE.Vector3; furn: string; item?: number /* index into the catalog: this box is that medicine */ }
/** One medicine of the pharmacy to stand on the shelves: its pack and the unit it is pinned to ('' = anywhere). */
export interface CatEntry { pack: Pack; pin: string }
/** Where a medicine ended up: unit, tier (1 = the lowest shelf), and the place of its first box (to fly the camera to). */
export interface Placed { furn: string; tier: number; y: number; p: THREE.Vector3; n: THREE.Vector3; size: THREE.Vector3 }
interface Row { m: THREE.Matrix4; furn: string; x0: number; x1: number; y: number; z: number; maxH: number; depth: number; seed: number }
/** units whose shelves hold the pharmacy's items (the counter's display cases keep illustrative boxes) */
const ITEM_UNITS = new Set(['A', 'B', 'C', 'P', 'D', 'F']);
export interface SignSpec { m: THREE.Matrix4; w: number; h: number; key: string; bg: 'green' | 'white' | 'plain'; size: number }

export const MED_COLS = [0xffffff, 0xf2f0ea, 0x0f6b4f, 0xe8573f, 0x3f8fe8, 0xf2b632, 0x8e6fd1, 0x9fd0bd, 0xf6c7d0, 0x234a8c];

export class Builder {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4(); private stack: THREE.Matrix4[] = [];
  private rnd = lcg(11);
  boxes: Inst[] = []; labels: Inst[] = []; bottles: Inst[] = []; caps: Inst[] = [];
  boxInfo: MedInfo[] = []; bottleInfo: MedInfo[] = [];
  signs: SignSpec[] = [];
  /** id of the furniture piece being built (stored with every medicine) */
  furn = '';

  push(x: number, y: number, z: number, ry = 0) { this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); }
  pop() { this.m.copy(this.stack.pop()!); }

  add(g: THREE.BufferGeometry, mat: MatKey, cast = true) {
    const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose();
    n.applyMatrix4(this.m); for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
    const key = mat + (cast ? '|c' : '|n'); let a = this.parts.get(key); if (!a) this.parts.set(key, a = []); a.push(n);
  }
  /** A box standing on y0, centred on x/z. r > 0 = rounded edges (only for big visible pieces: it costs triangles). */
  box(w: number, h: number, d: number, mat: MatKey, x = 0, y0 = 0, z = 0, r = 0, o: { horiz?: boolean; rx?: number; cast?: boolean } = {}) {
    let g: THREE.BufferGeometry;
    if (mat === 'oak' || mat === 'oakWall') { const b = new THREE.BoxGeometry(w, h, d); oakUV(b, w, h, d, !!o.horiz, this.rnd); g = b; }
    else g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d);
    if (o.rx) g.rotateX(o.rx);
    g.translate(x, y0 + h / 2, z); this.add(g, mat, o.cast !== false);
  }
  cyl(r: number, h: number, mat: MatKey, x: number, y0: number, z: number, seg = 16, o: { rx?: number; rz?: number; r2?: number } = {}) {
    const g = new THREE.CylinderGeometry(o.r2 ?? r, r, h, seg); if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz);
    g.translate(x, y0 + h / 2, z); this.add(g, mat);
  }
  /** The pharmacy cross, extruded; lies in the xy plane facing +z. */
  cross(size: number, depth: number, mat: MatKey, x: number, y: number, z: number, ry = 0) {
    const a = size / 6, b = size / 2, s = new THREE.Shape();
    s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, -a); s.lineTo(b, -a); s.lineTo(b, a); s.lineTo(a, a); s.lineTo(a, b); s.lineTo(-a, b); s.lineTo(-a, a); s.lineTo(-b, a); s.lineTo(-b, -a); s.lineTo(-a, -a); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); if (ry) g.rotateY(ry); g.translate(x, y, z); this.add(g, mat);
  }
  /** The bowl-and-snake pharmacy symbol, extruded; size = its height, centred on x / y, facing +z. */
  hygieia(size: number, depth: number, mat: MatKey, x: number, y: number, z: number) {
    const shapes = HYGIEIA.map((o) => new THREE.Shape(o.map(([a, c]) => new THREE.Vector2(a * size, c * size))));
    const g = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 1 }); g.translate(x, y, z); this.add(g, mat);
  }
  flutes(width: number, height: number, x: number, y0: number, z: number, mat: MatKey, r = 0.022) {
    const n = Math.floor(width / (2 * r)), off = (width - n * 2 * r) / 2 + r;
    for (let i = 0; i < n; i++) this.cyl(r, height, mat, x - width / 2 + off + i * 2 * r, y0, z, 8);
  }
  slats(width: number, height: number, x: number, y0: number, z: number, pitch = 0.045, sw = 0.028, sd = 0.022) {
    const n = Math.floor(width / pitch), off = (width - (n - 1) * pitch) / 2;
    for (let i = 0; i < n; i++) this.box(sw, height, sd, 'oak', x - width / 2 + off + i * pitch, y0, z + sd / 2);
  }
  /** A text panel (texture drawn later by the scene, so the language and the brand colour can change). */
  sign(key: string, w: number, h: number, x: number, y: number, z: number, bg: 'green' | 'white' | 'plain' = 'green', size = 0.62) {
    this.signs.push({ m: this.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)), w, h, key, bg, size });
  }

  /** With a catalog, the shelf rows of the item units are only noted here and filled by fillItems() once all furniture is built. */
  catalog: CatEntry[] | null = null; rows: Row[] = []; faces: { m: THREE.Matrix4; i: number }[] = []; placed: (Placed | undefined)[] = [];
  private inst(list: Inst[], sx: number, sy: number, sz: number, x: number, y: number, z: number, c: number) {
    list.push({ m: this.m.clone().multiply(new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z)), c });
  }
  private info(list: MedInfo[], x: number, y: number, z: number, w: number, h: number, d: number, item?: number) {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(this.m), n = new THREE.Vector3(0, 0, 1).transformDirection(this.m);
    const o: MedInfo = { p, n, size: new THREE.Vector3(w, h, d), furn: this.furn, item }; list.push(o); return o;
  }
  /** A row of medicine boxes and bottles standing on a shelf: from x0 to x1 at height y, front edge at z (all instanced). */
  meds(x0: number, x1: number, y: number, z: number, maxH = 0.2, depth = 0.1, seed = 1) {
    if (this.catalog?.length && ITEM_UNITS.has(this.furn)) { this.rows.push({ m: this.m.clone(), furn: this.furn, x0, x1, y, z, maxH, depth, seed }); return; }
    this.medsRandom(x0, x1, y, z, maxH, depth, seed);
  }
  private medsRandom(x0: number, x1: number, y: number, z: number, maxH: number, depth: number, seed: number) {
    const rnd = lcg(seed * 7919 + 17); let x = x0 + 0.01;
    while (x < x1 - 0.07) {
      const k = rnd();
      if (k < 0.12) { x += 0.03 + rnd() * 0.04; continue; }
      if (k < 0.34) { // bottles with caps
        const r = 0.018 + rnd() * 0.012, h = Math.min(maxH - 0.04, 0.08 + rnd() * 0.07), col = 2 + Math.floor(rnd() * 8), n = 1 + Math.floor(rnd() * 3);
        for (let i = 0; i < n && x + 2 * r < x1; i++) {
          const body = rnd() < 0.4 ? 0 : col, cz = z - r - 0.01;
          this.inst(this.bottles, r, h, r, x + r, y + h / 2, cz, body); this.info(this.bottleInfo, x + r, y + h / 2, cz, 2 * r, h + 0.018, 2 * r);
          this.inst(this.caps, r * 0.62, 0.018, r * 0.62, x + r, y + h + 0.009, cz, body === 0 ? col : 0);
          if (body !== 0) this.inst(this.labels, r * 1.3, h * 0.42, 1, x + r, y + h * 0.45, cz + r + 0.0012, 0);
          x += 2 * r + 0.004;
        }
        x += 0.01; continue;
      }
      const w = 0.035 + rnd() * 0.05, h = Math.min(maxH - 0.02, 0.07 + rnd() * 0.1), d = Math.min(depth, 0.05 + rnd() * 0.05), col = Math.floor(rnd() * MED_COLS.length), n = 1 + Math.floor(rnd() * 4);
      const stripe = 2 + Math.floor(rnd() * 6);
      for (let i = 0; i < n && x + w < x1; i++) {
        const cz = z - d / 2 - 0.008;
        this.inst(this.boxes, w, h, d, x + w / 2, y + h / 2, cz, col); this.info(this.boxInfo, x + w / 2, y + h / 2, cz, w, h, d);
        // the label stripe: white on coloured boxes, a coloured band (plus a thin second line) on white ones
        if (col > 1) this.inst(this.labels, w * 0.74, h * 0.3, 1, x + w / 2, y + h * 0.6, z - 0.0068, 0);
        else { this.inst(this.labels, w * 0.86, h * 0.2, 1, x + w / 2, y + h * 0.3, z - 0.0068, stripe); this.inst(this.labels, w * 0.5, h * 0.05, 1, x + w / 2, y + h * 0.7, z - 0.0068, stripe); }
        x += w + 0.003;
      }
      x += 0.006;
    }
  }

  /** Stands the pharmacy's own medicines on the noted shelf rows: every item gets one run of facings in one place.
   *  Pinned items go to their unit; the others fill the units in catalog order (the caller sorts by category, so a category
   *  stays together). The shelf length is shared out evenly, so 70 items fill the shop and 300 get one box each. What does
   *  not fit is left out (placed[i] stays undefined); rows left over keep illustrative boxes. The fridge only takes pinned items. */
  fillItems() {
    const cat = this.catalog; if (!cat?.length) return; const keepM = this.m, keepF = this.furn;
    const units: string[] = []; const len = new Map<string, number>();
    for (const r of this.rows) { if (!len.has(r.furn)) units.push(r.furn); len.set(r.furn, (len.get(r.furn) || 0) + Math.max(0, r.x1 - r.x0 - 0.02)); }
    const unit = (u: string) => (u === 'P' && !len.has('P') && len.has('D') ? 'D' : u);
    const queue = new Map<string, number[]>(units.map((u) => [u, []]));
    const free: number[] = [];
    cat.forEach((c, i) => { const u = unit(c.pin); if (u && queue.has(u)) queue.get(u)!.push(i); else free.push(i); });
    const open = units.filter((u) => u !== 'F'), total = open.reduce((a, u) => a + len.get(u)!, 0);
    const share = Math.max(0.07, (total / Math.max(1, cat.length - queue.get('F')!?.length || cat.length)) * 0.9);
    let fi = 0; for (const u of open) { const room = Math.max(0, Math.round(len.get(u)! / share) - queue.get(u)!.length); const q = queue.get(u)!; for (let k = 0; k < room && fi < free.length; k++) q.push(free[fi++]); }
    for (const u of open) while (fi < free.length && u === open[open.length - 1]) queue.get(u)!.push(free[fi++]); // whatever is left goes to the last unit (it may not fit)
    this.placed = cat.map(() => undefined);
    for (const u of units) {
      const rows = this.rows.filter((r) => r.furn === u), q = queue.get(u)!; let qi = 0;
      for (const r of rows) {
        this.m = r.m; this.furn = r.furn; let x = r.x0 + 0.01;
        if (!q.length || qi >= q.length) { this.medsRandom(r.x0, r.x1, r.y, r.z, r.maxH, r.depth, r.seed); continue; }
        while (qi < q.length) {
          const i = q[qi], p = cat[i].pack, w = p.w, h = Math.min(p.h, r.maxH - 0.01), d = Math.min(p.d, r.depth), gap = 0.004;
          const fits = Math.floor((r.x1 - 0.01 - x + gap) / (w + gap)); if (fits < 1) break;
          const n = Math.max(1, Math.min(fits, Math.floor((u === 'F' ? 0.3 : share) / (w + gap))));
          for (let k = 0; k < n; k++) {
            const cx = x + w / 2; let info: MedInfo;
            if (p.kind === 'bottle') {
              const rad = w / 2, cz = r.z - rad - 0.01;
              this.inst(this.bottles, rad, h, rad, cx, r.y + h / 2, cz, 1000 + p.body); info = this.info(this.bottleInfo, cx, r.y + h / 2, cz, w, h + 0.018, w, i);
              this.inst(this.caps, rad * 0.62, 0.018, rad * 0.62, cx, r.y + h + 0.009, cz, 1000 + p.accent);
              this.faces.push({ m: this.m.clone().multiply(new THREE.Matrix4().makeScale(w * 0.8, h * 0.62, 1).setPosition(cx, r.y + h * 0.42, cz + rad + 0.0015)), i });
            } else {
              const cz = r.z - d / 2 - 0.008;
              this.inst(this.boxes, w, h, d, cx, r.y + h / 2, cz, 1000 + p.body); info = this.info(this.boxInfo, cx, r.y + h / 2, cz, w, h, d, i);
              this.faces.push({ m: this.m.clone().multiply(new THREE.Matrix4().makeScale(w, h, 1).setPosition(cx, r.y + h / 2, r.z - 0.0065)), i });
            }
            if (!this.placed[i]) this.placed[i] = { furn: u === 'D' ? 'P' : u, tier: 0, y: r.y, p: info.p, n: info.n, size: info.size };
            x += w + gap;
          }
          x += 0.012; qi++;
        }
      }
    }
    // tiers: the distinct shelf heights of a unit, counted from the floor
    for (const u of new Set(this.placed.map((p) => p?.furn))) { if (!u) continue; const ys = [...new Set(this.rows.filter((r) => (r.furn === 'D' ? 'P' : r.furn) === u).map((r) => Math.round(r.y * 100)))].sort((a, b) => a - b); for (const p of this.placed) if (p && p.furn === u) p.tier = ys.indexOf(Math.round(p.y * 100)) + 1; }
    this.m = keepM; this.furn = keepF;
  }

  /** Merge everything collected so far into one mesh per material. */
  flush(parent: THREE.Object3D, mats: Mats, shadows = true) {
    for (const [key, list] of this.parts) {
      const [mat, cast] = key.split('|') as [MatKey, string]; const geo = mergeGeometries(list, false); list.forEach((g) => g.dispose()); if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mats[mat]); mesh.castShadow = shadows && cast === 'c' && mat !== 'glass' && mat !== 'glassDark'; mesh.receiveShadow = shadows && mat !== 'glass';
      if (mat === 'glass' || mat === 'glassDark') mesh.renderOrder = 5;
      if (mat === 'glow') { mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = 4; }
      parent.add(mesh);
    }
    this.parts.clear();
  }
  /** The four instanced meshes of the medicines: boxes, label stripes, bottles, caps. */
  medMeshes(parent: THREE.Object3D, green: THREE.Color, shadows: boolean, atlas?: { tex: THREE.Texture; cols: number; rows: number }) {
    const col = new THREE.Color();
    const make = (list: Inst[], geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean) => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); mesh.count = list.length;
      list.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.c >= 1000 ? col.setHex(it.c - 1000) : it.c === 2 ? col.copy(green) : col.setHex(MED_COLS[it.c])); });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = shadows && cast; mesh.receiveShadow = shadows; mesh.computeBoundingSphere(); parent.add(mesh); return mesh;
    };
    const body = new THREE.MeshStandardMaterial({ roughness: 0.5 });
    const boxes = make(this.boxes, new THREE.BoxGeometry(1, 1, 1), body, true);
    const labels = make(this.labels, new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false);
    const bottles = make(this.bottles, new THREE.CylinderGeometry(1, 1, 1, 14), new THREE.MeshStandardMaterial({ roughness: 0.25 }), true);
    const caps = make(this.caps, new THREE.CylinderGeometry(1, 1, 1, 10), body, false);
    // the pack fronts of the pharmacy's items: one instanced plane each, all reading their own cell of the atlas texture
    if (atlas && this.faces.length) {
      const geo = new THREE.PlaneGeometry(1, 1), off = new Float32Array(this.faces.length * 2);
      this.faces.forEach((f, k) => { off[k * 2] = (f.i % atlas.cols) / atlas.cols; off[k * 2 + 1] = 1 - (Math.floor(f.i / atlas.cols) + 1) / atlas.rows; });
      geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2));
      const mat = new THREE.MeshStandardMaterial({ map: atlas.tex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      mat.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute vec2 aOff;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = uv * vec2(${(1 / atlas.cols).toFixed(6)}, ${(1 / atlas.rows).toFixed(6)}) + aOff;`); };
      mat.customProgramCacheKey = () => 'packs' + atlas.cols + 'x' + atlas.rows;
      const mesh = new THREE.InstancedMesh(geo, mat, this.faces.length); this.faces.forEach((f, k) => mesh.setMatrixAt(k, f.m)); mesh.instanceMatrix.needsUpdate = true;
      mesh.receiveShadow = shadows; mesh.computeBoundingSphere(); parent.add(mesh);
    }
    return { boxes, labels, bottles, caps };
  }
}

// ---------- furniture ----------
function plinth(b: Builder, w: number, d: number, h = 0.08) { b.box(w - 0.08, h, d - 0.08, 'dark'); b.box(w - 0.1, 0.008, 0.008, 'led', 0, h - 0.012, d / 2 - 0.036); }
function laptop(b: Builder, x: number, y: number, z: number) {
  b.push(x, y, z, Math.PI);
  b.box(0.34, 0.016, 0.24, 'steel', 0, 0, 0, 0.005); b.box(0.34, 0.22, 0.012, 'dark', 0, 0.012, -0.125, 0, { rx: -0.22 });
  const sc = new THREE.PlaneGeometry(0.31, 0.19); sc.rotateX(-0.22); sc.translate(0, 0.125, -0.117); b.add(sc, 'screen', false);
  b.pop();
}
/** What stands on every counter: the sales laptop and the cash drawer (drawer towards the pharmacist). */
function onTop(b: Builder, y: number, lx = -0.43, tx = 0.49) { laptop(b, lx, y, -0.05); b.box(0.42, 0.11, 0.36, 'dark', tx, y, -0.06, 0.006); b.box(0.36, 0.05, 0.006, 'steel', tx, y + 0.025, -0.243); }
export type CounterStyle = 'k1' | 'k2' | 'k3' | 'k4' | 'k5' | 'k6' | 'k7' | 'k8' | 'k9' | 'k10' | 'k11' | 'k12' | 'k13' | 'k14';
export type ShelfStyle = 's1' | 's2' | 's3' | 's5' | 's6' | 's8' | 's9' | 's10' | 's11';
/** The nine counters proposed to the carpenter (same numbers as the pictures sent to Basel). L long, d deep, front towards +z. */
export const COUNTERS: Record<CounterStyle, (b: Builder, L: number, d: number) => void> = {
  k1: (b, L, d) => { // oak slats, thick white stone top, the lit pharmacy symbol
    plinth(b, L, d); b.box(L, 0.8, d, 'oak', 0, 0.08, 0);
    const sw = (L - 0.66) / 2 - 0.01, sx = 0.34 + sw / 2; b.slats(sw, 0.8, -sx, 0.08, d / 2); b.slats(sw, 0.8, sx, 0.08, d / 2);
    b.box(0.66, 0.8, 0.024, 'white', 0, 0.08, d / 2 + 0.012); b.hygieia(0.5, 0.025, 'crossLit', 0, 0.48, d / 2 + 0.026);
    b.box(L + 0.08, 0.07, d + 0.08, 'stone', 0, 0.88, 0, 0.008); onTop(b, 0.95);
  },
  k2: (b, L, d) => { // glass showcase + oak cashier block, thin top
    const cw = 0.7, gw = L - cw, gx = -L / 2 + gw / 2, cx = L / 2 - cw / 2; plinth(b, L, d);
    b.box(cw, 0.8, d, 'oak', cx, 0.08, 0); b.cross(0.24, 0.02, 'white', cx, 0.52, d / 2 + 0.002);
    b.box(gw, 0.03, d, 'white', gx, 0.08, 0); b.box(gw, 0.8, 0.02, 'matte', gx, 0.08, -d / 2 + 0.01); b.box(0.02, 0.8, d, 'oak', -L / 2 + 0.01, 0.08, 0);
    b.box(gw - 0.04, 0.008, d - 0.08, 'glassDark', gx, 0.47, 0); b.box(gw - 0.04, 0.006, 0.006, 'led', gx, 0.86, d / 2 - 0.04);
    b.meds(-L / 2 + 0.04, gx + gw / 2 - 0.04, 0.11, d / 2 - 0.06, 0.3, 0.12, 3); b.meds(-L / 2 + 0.04, gx + gw / 2 - 0.04, 0.478, d / 2 - 0.06, 0.3, 0.12, 9);
    b.box(gw - 0.02, 0.77, 0.008, 'glass', gx, 0.11, d / 2 - 0.004); b.box(gw, 0.01, d + 0.02, 'glass', gx, 0.88, 0); b.box(gw, 0.03, 0.03, 'steel', gx, 0.865, d / 2 - 0.015);
    b.box(cw + 0.04, 0.03, d + 0.06, 'stone', cx, 0.88, 0, 0.006); laptop(b, cx - 0.05, 0.91, -0.05);
  },
  k3: (b, L, d) => { // two levels: high customer ledge on a white fluted front, hidden work surface behind
    plinth(b, L, d); b.box(L, 0.7, d - 0.2, 'white', 0, 0.08, -0.1); b.box(L, 1.02, 0.2, 'white', 0, 0.08, d / 2 - 0.1);
    b.flutes(L - 0.02, 1.02, 0, 0.08, d / 2, 'matte'); b.box(L, 0.012, 0.03, 'brass', 0, 0.2, d / 2 + 0.015);
    b.box(L + 0.06, 0.05, 0.3, 'oak', 0, 1.1, d / 2 - 0.13, 0, { horiz: true });
    b.cyl(0.16, 0.03, 'green', -L / 2 + 0.38, 0.66 - 0.015, d / 2 + 0.03, 32, { rx: Math.PI / 2 }); b.hygieia(0.24, 0.012, 'white', -L / 2 + 0.38, 0.66, d / 2 + 0.046);
    onTop(b, 0.78, 0.3, -0.35);
  },
  k4: (b, L, d) => { // oak with horizontal lines, glass display at one end, white top (the L return is left out: no room beside the stand)
    const gw = 0.6, ox = gw / 2; plinth(b, L, d);
    b.box(L - gw, 0.8, d, 'oak', ox, 0.08, 0, 0, { horiz: true }); b.box(L - gw - 0.02, 0.006, 0.004, 'dark', ox, 0.34, d / 2 + 0.002); b.box(L - gw - 0.02, 0.006, 0.004, 'dark', ox, 0.61, d / 2 + 0.002);
    b.box(0.5, 0.5, 0.02, 'white', ox, 0.22, d / 2 + 0.01, 0.05); b.cross(0.3, 0.02, 'green', ox, 0.47, d / 2 + 0.02);
    const gx = -L / 2 + gw / 2; b.box(gw, 0.03, d, 'white', gx, 0.08, 0); b.box(gw, 0.8, 0.02, 'matte', gx, 0.08, -d / 2 + 0.01); b.box(gw - 0.02, 0.008, d - 0.08, 'glassDark', gx, 0.47, 0);
    b.meds(-L / 2 + 0.02, -L / 2 + gw - 0.02, 0.11, d / 2 - 0.06, 0.3, 0.12, 5); b.meds(-L / 2 + 0.02, -L / 2 + gw - 0.02, 0.478, d / 2 - 0.06, 0.3, 0.12, 12);
    b.box(gw, 0.77, 0.008, 'glass', gx, 0.11, d / 2 - 0.004); b.box(0.008, 0.77, d, 'glass', -L / 2, 0.11, 0);
    b.box(L + 0.08, 0.05, d + 0.07, 'stone', 0, 0.88, 0, 0.008); onTop(b, 0.93);
  },
  k5: (b, L, d) => { // rounded ends, white body, oak top, a green light line
    const s = L - d; b.box(s + d - 0.1, 0.08, d - 0.08, 'dark'); b.box(s, 0.78, d, 'white', 0, 0.08, 0);
    for (const x of [-s / 2, s / 2]) { b.cyl(d / 2, 0.78, 'white', x, 0.08, 0, 28); b.cyl(d / 2 + 0.003, 0.014, 'ledG', x, 0.6, 0, 28); b.cyl(d / 2 + 0.04, 0.05, 'oak', x, 0.86, 0, 28); }
    b.box(s, 0.014, d + 0.006, 'ledG', 0, 0.6, 0); b.box(s, 0.05, d + 0.08, 'oak', 0, 0.86, 0, 0, { horiz: true });
    b.hygieia(0.4, 0.02, 'green', 0, 0.32, d / 2 + 0.002); onTop(b, 0.91, -0.35, 0.4);
  },
  k6: (b, L, d) => { // classic apothecary: deep green panels, brass lines and symbols, thick oak top
    b.box(L, 0.1, d, 'greenDeep'); b.box(L - 0.04, 0.76, d - 0.04, 'greenDeep', 0, 0.1, 0);
    const n = 4, pw = (L - 0.04) / n; for (let i = 0; i < n; i++) { const x = -L / 2 + 0.02 + (i + 0.5) * pw; b.box(pw - 0.07, 0.6, 0.014, 'green', x, 0.18, d / 2 - 0.016); b.box(pw - 0.15, 0.52, 0.01, 'greenDeep', x, 0.22, d / 2 - 0.006); }
    b.box(L, 0.012, 0.012, 'brass', 0, 0.12, d / 2 - 0.006); b.box(L, 0.012, 0.012, 'brass', 0, 0.82, d / 2 - 0.006);
    b.hygieia(0.4, 0.014, 'brass', -pw / 2, 0.48, d / 2); b.hygieia(0.4, 0.014, 'brass', pw / 2, 0.48, d / 2);
    b.box(L + 0.1, 0.06, d + 0.1, 'oak', 0, 0.86, 0, 0, { horiz: true }); onTop(b, 0.92);
  },
  k7: (b, L, d) => { // white stone running down both ends, oak body with three lit display boxes
    plinth(b, L - 0.1, d); b.box(L - 0.12, 0.8, d - 0.04, 'oak', 0, 0.08, -0.02);
    b.box(0.06, 0.93, d, 'stone', -L / 2 + 0.03, 0, 0, 0.006); b.box(0.06, 0.93, d, 'stone', L / 2 - 0.03, 0, 0, 0.006); b.box(L, 0.06, d, 'stone', 0, 0.88, 0, 0.006);
    const step = (L - 0.2) / 3; for (let i = 0; i < 3; i++) {
      const x = -step + i * step, z0 = d / 2 - 0.02, w = Math.min(0.5, step - 0.08);
      b.box(w, 0.36, 0.01, 'matte', x, 0.42, z0 + 0.005); b.box(w, 0.018, 0.13, 'stone', x, 0.42, z0 + 0.065); b.box(w, 0.018, 0.13, 'stone', x, 0.762, z0 + 0.065);
      b.box(0.018, 0.36, 0.13, 'stone', x - w / 2 + 0.009, 0.42, z0 + 0.065); b.box(0.018, 0.36, 0.13, 'stone', x + w / 2 - 0.009, 0.42, z0 + 0.065); b.box(w - 0.06, 0.006, 0.006, 'led', x, 0.752, z0 + 0.1);
      b.meds(x - w / 2 + 0.03, x + w / 2 - 0.02, 0.438, z0 + 0.125, 0.28, 0.08, 20 + i);
    }
    b.box(0.5, 0.012, 0.004, 'brass', 0, 0.3, d / 2 - 0.016); b.cross(0.16, 0.012, 'green', 0, 0.22, d / 2 - 0.018); onTop(b, 0.94);
  },
  k8: (b, L, d) => { // modern: a white block and a taller oak block, glass screen in front of the cashier
    const ow = 0.86, ww = L - ow - 0.04, wx = -L / 2 + ww / 2, ox = L / 2 - ow / 2; plinth(b, L, d, 0.1);
    b.box(ww, 0.8, d - 0.04, 'white', wx, 0.1, 0, 0.01); b.box(ow, 0.9, d, 'oak', ox, 0.1, 0); b.box(ww, 0.03, d, 'stone', wx, 0.9, 0, 0.006);
    b.hygieia(0.5, 0.02, 'white', ox, 0.56, d / 2); b.box(ww - 0.02, 0.008, 0.008, 'ledG', wx, 0.89, d / 2 + 0.002);
    b.box(ww - 0.2, 0.5, 0.01, 'glass', wx, 0.95, d / 2 - 0.06); b.box(0.04, 0.03, 0.06, 'steel', wx - ww / 2 + 0.15, 0.93, d / 2 - 0.06); b.box(0.04, 0.03, 0.06, 'steel', wx + ww / 2 - 0.15, 0.93, d / 2 - 0.06);
    laptop(b, wx, 0.93, -0.08); b.box(0.42, 0.11, 0.36, 'dark', ox, 1.0, -0.06, 0.006);
  },
  k9: (b, L, d) => { // lit front panels in an oak frame, slim dark top
    plinth(b, L, d); b.box(L, 0.8, d, 'oak', 0, 0.08, 0); b.box(L - 0.24, 0.56, 0.02, 'led', 0, 0.2, d / 2 + 0.004);
    const n = 4, pw = (L - 0.24) / n; for (let i = 1; i < n; i++) b.box(0.02, 0.56, 0.026, 'oak', -L / 2 + 0.12 + i * pw, 0.2, d / 2 + 0.006);
    b.hygieia(0.44, 0.02, 'green', 0, 0.48, d / 2 + 0.016); b.box(L + 0.06, 0.04, d + 0.06, 'dark', 0, 0.88, 0, 0.006); onTop(b, 0.92);
  },
  k10: (b, L, d) => { // after the picture Basel sent: glossy white, a big brand-colour panel with the name, two black-framed display niches, an oak plinth, pendant lamps
    b.box(L, 0.1, d - 0.02, 'oak', 0, 0, 0, 0, { horiz: true }); b.box(L, 0.84, d, 'white', 0, 0.1, 0, 0.006); b.box(L + 0.04, 0.04, d + 0.05, 'stone', 0, 0.94, 0, 0.006);
    const pw = Math.min(1.0, L - 0.9), nx = pw / 2 + (L / 2 - pw / 2) / 2;
    b.box(pw, 0.62, 0.025, 'green', 0, 0.24, d / 2 + 0.0125); b.sign('name', pw - 0.04, 0.2, 0, 0.47, d / 2 + 0.0265, 'green', 0.5);
    for (const x of [-nx, nx]) { // the display boxes are mounted on the front (the body is solid)
      const w = 0.3, z = d / 2 + 0.06; b.box(w, 0.5, 0.008, 'matte', x, 0.3, d / 2 + 0.004);
      b.box(w, 0.014, 0.12, 'dark', x, 0.3, z); b.box(w, 0.014, 0.12, 'dark', x, 0.786, z); b.box(w, 0.01, 0.12, 'dark', x, 0.545, z); b.box(0.014, 0.5, 0.12, 'dark', x - w / 2, 0.3, z); b.box(0.014, 0.5, 0.12, 'dark', x + w / 2, 0.3, z);
      b.meds(x - w / 2 + 0.02, x + w / 2 - 0.02, 0.314, d / 2 + 0.118, 0.2, 0.08, x < 0 ? 31 : 33); b.meds(x - w / 2 + 0.02, x + w / 2 - 0.02, 0.555, d / 2 + 0.118, 0.2, 0.08, x < 0 ? 37 : 39);
    }
    for (const x of [-0.6, -0.2, 0.2, 0.6]) { b.cyl(0.004, 1.15, 'dark', x * L / 2, 1.85, 0.1, 5); b.cyl(0.055, 0.05, 'brass', x * L / 2, 1.8, 0.1, 14, { r2: 0.03 }); b.cyl(0.05, 0.03, 'led', x * L / 2, 1.772, 0.1, 14, { r2: 0.055 }); }
    onTop(b, 0.98);
  },
  k11: (b, L, d) => { // the family's wish (2026-12-15, after the picture Basel sent back): like 8 but white on BOTH sides, the taller oak block with the symbol in the middle
    // 2026-12-17 (design note #21): the customer's edge is raised (122 cm) with a ledge running inwards over the work surface, so the till screen behind it is hidden
    const ow = 0.72, sw = (L - ow) / 2, sx = ow / 2 + sw / 2, z0 = d / 2, H = 1.22, lip = 0.34; plinth(b, L, d, 0.1);
    b.box(ow, H - 0.1, 0.24, 'oak', 0, 0.1, z0 - 0.1); b.hygieia(0.5, 0.02, 'white', 0, 0.6, z0 + 0.02);           // the oak front with the symbol, up to the edge
    b.box(ow, 0.865, d - 0.22, 'white', 0, 0.1, -0.11); b.box(ow, 0.035, d - 0.2, 'stone', 0, 0.965, -0.1, 0.006);   // her work surface behind it
    for (const x of [-sx, sx]) {
      b.box(sw, 0.86, d - 0.04, 'white', x, 0.1, 0, 0.01); b.box(sw + 0.02, 0.035, d + 0.02, 'stone', x, 0.965, 0, 0.006); b.box(sw - 0.03, 0.008, 0.008, 'ledG', x, 0.952, z0 - 0.016);
      b.box(sw, H - 1.0, 0.05, 'white', x, 1.0, z0 - 0.035);                                                        // the raised front
    }
    // 2026-12-17 (note #22): no glass screens on top any more
    b.box(L + 0.02, 0.035, lip, 'stone', 0, H, z0 + 0.02 - lip / 2, 0.006); b.box(L - 0.06, 0.008, 0.008, 'led', 0, H - 0.01, z0 + 0.03 - lip); // the ledge, a light line under its inner edge
    // the till on her work surface, under the ledge: a screen on a foot facing the pharmacist, the receipt printer beside it
    b.box(0.16, 0.012, 0.14, 'dark', 0, 1.0, -0.14); b.box(0.03, 0.06, 0.03, 'dark', 0, 1.01, -0.13); b.box(0.3, 0.16, 0.02, 'dark', 0, 1.03, -0.15, 0.004, { rx: 0.2 });
    b.box(0.13, 0.09, 0.16, 'dark', -0.24, 1.0, -0.14, 0.006); b.box(0.42, 0.11, 0.36, 'dark', sx, 1.0, -0.12, 0.006);
  },
  // 12 and 13 (pictures the family sent, 2026-12-15): the oak block with the symbol in the middle, a lit glass showcase on each side,
  // a raised white screen along the front that hides the work surface; 12 = 110 cm with a low screen, 13 = 125 cm with a tall one
  k12: (b, L, d) => vitrineCounter(b, L, d, 1.1, 0.2),
  k13: (b, L, d) => vitrineCounter(b, L, d, 1.25, 0.35),
  // 14 (reference picture Basel sent 2026-12-16): long white body with the pharmacy name, an oak block with the LIT symbol at the customer's
  // right, a glass top floating on steel studs with a light line under it, a glass screen, light under the plinth, a flower pot at the far end
  k14: (b, L, d) => {
    const ow = Math.min(0.78, L * 0.34), lw = L - ow, xw = -ow / 2, xo = L / 2 - ow / 2, z0 = d / 2;
    b.box(L - 0.1, 0.09, d - 0.1, 'dark'); b.box(L - 0.12, 0.012, 0.012, 'led', 0, 0.006, z0 - 0.045); b.box(0.012, 0.012, d - 0.12, 'led', L / 2 - 0.045, 0.006, 0);
    b.box(lw, 0.83, d, 'white', xw, 0.09, 0, 0.008); b.sign('name', Math.min(lw - 0.24, 1.5), 0.3, xw, 0.4, z0 + 0.003, 'plain', 0.7);
    b.box(ow, 0.87, d + 0.03, 'oak', xo, 0.09, 0); b.hygieia(0.52, 0.014, 'led', xo, 0.53, z0 + 0.015);
    b.box(lw - 0.02, 0.01, 0.01, 'led', xw, 0.905, z0 + 0.004);                                   // the light line under the top
    b.box(L + 0.03, 0.014, d + 0.07, 'glassDark', 0, 0.975, 0.01);                                 // glass top on studs
    for (const x of [-L / 2 + 0.1, xw + lw / 2 - 0.1, L / 2 - 0.1]) for (const z of [-z0 + 0.1, z0 - 0.08]) b.cyl(0.014, 0.055, 'steel', x, 0.92, z, 8);
    const gw = Math.min(0.95, lw - 0.5); b.box(gw, 0.36, 0.01, 'glass', xw + 0.1, 1.0, z0 - 0.1); for (const k of [-1, 1]) b.box(0.04, 0.035, 0.05, 'steel', xw + 0.1 + k * (gw / 2 - 0.12), 0.989, z0 - 0.1);
    laptop(b, xw + 0.1, 0.99, -0.06); plant(b, -L / 2 + 0.17, 0.989, 0.02, 0.9);
    const G = { cast: false }; b.box(L + 0.5, 0.002, 0.7, 'glow', 0, 0.003, z0 + 0.22, 0, G);                 // light on the floor from under the plinth
    b.box(0.74, 0.74, 0.002, 'glow', xo, 0.16, z0 + 0.017, 0, G); b.box(lw - 0.06, 0.2, 0.002, 'glow', xw, 0.74, z0 + 0.006, 0, G); // halo behind the symbol, wash under the top
  },
};
/** A small plant in a white pot (k = size); with hang > 0 a few strands trail down the front. */
function plant(b: Builder, x: number, y: number, z: number, k = 1, hang = 0) {
  b.cyl(0.055 * k, 0.1 * k, 'ceramic', x, y, z, 12, { r2: 0.04 * k });
  const rnd = lcg(Math.round((x + 9) * 977 + (y + 3) * 131));
  for (let i = 0; i < 11; i++) { // a round bush of leaf blobs
    const a = rnd() * 6.283, r = rnd() * 0.1 * k, rr = (0.05 + rnd() * 0.045) * k, g = new THREE.SphereGeometry(rr, 7, 5); g.scale(1, 0.78, 1);
    g.translate(x + Math.cos(a) * r, y + (0.13 + rnd() * 0.12) * k, z + Math.sin(a) * r); b.add(g, 'leaf');
  }
  for (let i = 0; i < hang; i++) { const dx = (rnd() - 0.5) * 0.2 * k, len = (0.18 + rnd() * 0.3) * k; b.box(0.022 * k, len, 0.01, 'leaf', x + dx, y - len + 0.06, z + 0.09 * k + rnd() * 0.03); const g = new THREE.SphereGeometry(0.035 * k, 6, 4); g.translate(x + dx, y - len + 0.06, z + 0.095 * k); b.add(g, 'leaf'); }
}
function vitrineCounter(b: Builder, L: number, d: number, H: number, screen: number) {
  const ow = 0.72, sw = (L - ow) / 2, sx = ow / 2 + sw / 2, top = H - screen; plinth(b, L, d, 0.1);
  b.box(ow, H - 0.1, d + 0.04, 'oak', 0, 0.1, 0); b.hygieia(0.5, 0.02, 'white', 0, 0.56, d / 2 + 0.02);
  for (const x of [-sx, sx]) {
    const out = x < 0 ? -1 : 1, z0 = d / 2;
    b.box(sw, top - 0.1, d - 0.36, 'white', x, 0.1, -0.18);                                     // the solid part behind the showcase (drawers on her side)
    b.box(sw, 0.05, 0.36, 'white', x, 0.1, z0 - 0.18); b.box(0.03, top - 0.1, 0.36, 'white', x + out * (sw / 2 - 0.015), 0.1, z0 - 0.18);
    const rows = 3, rh = (top - 0.19) / rows;
    for (let i = 0; i < rows; i++) { const y = 0.15 + i * rh; if (i) b.box(sw - 0.05, 0.008, 0.3, 'glassDark', x, y - 0.008, z0 - 0.19); b.meds(x - sw / 2 + 0.05, x + sw / 2 - 0.05, y, z0 - 0.05, rh - 0.03, 0.12, (x < 0 ? 51 : 57) + i); }
    b.box(sw - 0.03, top - 0.16, 0.008, 'glass', x, 0.15, z0 - 0.006); b.box(sw - 0.06, 0.006, 0.006, 'led', x, top - 0.02, z0 - 0.05);
    b.box(sw + 0.02, 0.03, d + 0.02, 'stone', x, top - 0.03, 0, 0.004); b.box(sw - 0.02, 0.008, 0.008, 'ledG', x, top - 0.04, z0 + 0.012);
    b.box(sw + 0.02, screen, 0.2, 'white', x, top, z0 - 0.09, 0.006);                             // the raised screen in front of the work surface
  }
  b.box(0.16, 0.012, 0.14, 'dark', 0, H, -0.05); b.box(0.03, 0.14, 0.03, 'dark', 0, H + 0.01, -0.04); b.box(0.3, 0.2, 0.02, 'dark', 0, H + 0.1, -0.06, 0.004, { rx: 0.2 });
  b.box(0.42, 0.11, 0.36, 'dark', sx, top, -0.12, 0.006);
}
/** [body, top] materials of each counter: its return leg (when the layout has one) is built from them. */
const LEG_MATS: Record<CounterStyle, [MatKey, MatKey]> = { k1: ['oak', 'stone'], k2: ['oak', 'stone'], k3: ['white', 'oak'], k4: ['oak', 'stone'], k5: ['white', 'oak'], k6: ['greenDeep', 'oak'], k7: ['oak', 'stone'], k8: ['white', 'stone'], k9: ['oak', 'dark'], k10: ['white', 'stone'], k11: ['white', 'stone'], k12: ['white', 'stone'], k13: ['white', 'stone'], k14: ['white', 'stone'] };
/** The return leg at one end of the counter, running back from it (towards the pharmacist's side), with a rounded outer corner. */
export function counterLegModel(b: Builder, L: number, d: number, len: number, style: CounterStyle, right = false) {
  const [body, top] = LEG_MATS[style] || LEG_MATS.k1, w = 0.6, x = (right ? -1 : 1) * (-L / 2 + w / 2), z = -d / 2 - len / 2;
  b.box(w - 0.08, 0.1, len, 'dark', x, 0, z); b.box(w, 0.8, len - w / 2, body, x, 0.1, z + w / 4); b.cyl(w / 2, 0.8, body, x, 0.1, -d / 2 - len + w / 2, 24);
  b.box(w + 0.04, 0.05, len - w / 2, top, x, 0.9, z + w / 4, 0, { horiz: true }); b.cyl(w / 2 + 0.02, 0.05, top, x, 0.9, -d / 2 - len + w / 2, 24);
}
export function counter(b: Builder, L: number, d: number, style: CounterStyle = 'k1') { (COUNTERS[style] || COUNTERS.k1)(b, L, d); }
/** Wall unit s1: drawers below, open lit shelves above, a green header sign. `bays` of about 60 cm. */
function shelfS1(b: Builder, w: number, h: number, d: number, signKey: string, seed: number) {
  const bays = Math.max(1, Math.round((w - 0.06) / 0.58)), bw = (w - 0.06) / bays, x0 = -w / 2 + 0.03;
  b.box(0.03, h, d, 'oak', -w / 2 + 0.015, 0, 0); b.box(0.03, h, d, 'oak', w / 2 - 0.015, 0, 0); b.box(w, 0.03, d, 'oak', 0, h - 0.03, 0);
  b.box(w, 0.08, d - 0.03, 'dark', 0, 0, -0.01); b.box(w - 0.04, h - 0.1, 0.012, 'matte', 0, 0.08, -d / 2 + 0.008);
  b.box(w - 0.06, 0.16, 0.02, 'green', 0, h - 0.19, d / 2 - 0.012); b.sign(signKey, w - 0.06, 0.16, 0, h - 0.11, d / 2 - 0.0015);
  for (let c = 0; c < bays; c++) for (let r = 0; r < 2; r++) { const x = x0 + (c + 0.5) * bw; b.box(bw - 0.02, 0.37, 0.02, 'white', x, 0.09 + r * 0.385, d / 2 - 0.012, 0.004); b.box(0.16, 0.014, 0.014, 'brass', x, 0.27 + r * 0.385, d / 2 + 0.006); }
  b.box(w - 0.06, 0.03, d, 'oak', 0, 0.86, 0, 0, { horiz: true });
  const rows = Math.max(2, Math.floor((h - 0.89 - 0.2) / 0.275));
  for (let i = 0; i < rows; i++) {
    const y = 0.89 + i * 0.275; if (i) b.box(w - 0.06, 0.022, d - 0.04, 'white', 0, y - 0.022, -0.01); b.box(w - 0.1, 0.006, 0.006, 'led', 0, y + 0.24, d / 2 - 0.06);
    for (let c = 0; c < bays; c++) b.meds(x0 + c * bw + 0.012, x0 + (c + 1) * bw - 0.012, y, d / 2 - 0.05, 0.24, Math.min(0.12, d - 0.14), seed + i * 7 + c);
  }
  for (let c = 1; c < bays; c++) b.box(0.02, rows * 0.275, d - 0.04, 'oak', x0 + c * bw, 0.89, -0.01);
}
function carcass(b: Builder, w: number, h: number, d: number, mat: MatKey) { b.box(0.03, h, d, mat, -w / 2 + 0.015, 0, 0); b.box(0.03, h, d, mat, w / 2 - 0.015, 0, 0); b.box(w, 0.03, d, mat, 0, h - 0.03, 0); b.box(w, 0.08, d - 0.03, 'dark', 0, 0, -0.01); b.box(w - 0.04, h - 0.1, 0.012, 'matte', 0, 0.08, -d / 2 + 0.008); }
const bayOf = (w: number, size = 0.58) => { const n = Math.max(1, Math.round((w - 0.06) / size)); return { n, bw: (w - 0.06) / n, x0: -w / 2 + 0.03 }; };
/** s2: arches with glass shelves on an oak slat back, white cupboards below. */
function shelfS2(b: Builder, w: number, h: number, d: number, _k: string, seed: number) {
  b.box(w, 0.08, d - 0.03, 'dark'); b.box(w, h - 0.08, 0.03, 'oak', 0, 0.08, -d / 2 + 0.015); b.slats(w, h - 0.9, 0, 0.9, -d / 2 + 0.03, 0.05, 0.03, 0.02);
  const cb = bayOf(w, 0.45); for (let c = 0; c < cb.n; c++) { const x = cb.x0 + (c + 0.5) * cb.bw; b.box(cb.bw - 0.01, 0.8, d, 'white', x, 0.08, 0, 0.006); b.box(0.012, 0.16, 0.014, 'brass', x + (c % 2 ? -1 : 1) * (cb.bw / 2 - 0.05), 0.5, d / 2 + 0.006); }
  b.box(w, 0.03, d + 0.02, 'oak', 0, 0.88, 0.01, 0, { horiz: true });
  const a = bayOf(w, 0.9), hw = a.bw / 2 - 0.06, hh = Math.max(0.3, h - 0.93 - hw - 0.12);
  for (let c = 0; c < a.n; c++) {
    const cx = a.x0 + (c + 0.5) * a.bw, sh = new THREE.Shape(); sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(hw, hh); sh.absarc(0, hh, hw, 0, Math.PI, false); sh.lineTo(-hw, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false, curveSegments: 10 }); g.translate(cx, 0.93, -d / 2 + 0.045); b.add(g, 'matte', false);
    const ring = new THREE.TorusGeometry(hw, 0.012, 6, 24, Math.PI); ring.translate(cx, 0.93 + hh, -d / 2 + 0.1); b.add(ring, 'brass', false);
    const rows = Math.max(2, Math.floor((hh + hw * 0.5) / 0.3));
    for (let i = 0; i < rows; i++) { const y = 0.93 + i * 0.3; if (i) { b.box(2 * hw - 0.04, 0.008, 0.2, 'glassDark', cx, y - 0.008, -d / 2 + 0.2); b.box(2 * hw - 0.08, 0.005, 0.005, 'led', cx, y - 0.014, -d / 2 + 0.11); } b.meds(cx - hw + 0.04, cx + hw - 0.03, y, -d / 2 + 0.29, 0.26, 0.1, seed + i * 5 + c); }
  }
}
/** s3: pharmacy pull-out drawers, two open shelves above. */
function shelfS3(b: Builder, w: number, h: number, d: number, _k: string, seed: number) {
  carcass(b, w, h, d, 'white'); const c = bayOf(w, 0.29), rows = 6, rh = 0.243;
  for (let i = 0; i < c.n; i++) for (let r = 0; r < rows; r++) { const x = c.x0 + (i + 0.5) * c.bw, y = 0.09 + r * rh; b.box(c.bw - 0.012, rh - 0.011, 0.02, 'oak', x, y, d / 2 - 0.012, 0, { horiz: true }); b.box(0.12, 0.05, 0.004, 'white', x, y + 0.14, d / 2); b.box(0.09, 0.012, 0.014, 'dark', x, y + 0.06, d / 2 + 0.006); }
  const top = 0.09 + rows * rh; b.box(w - 0.06, 0.03, d, 'oak', 0, top, 0, 0, { horiz: true });
  const n = Math.max(1, Math.floor((h - top - 0.1) / 0.3)); for (let i = 0; i < n; i++) { const y = top + 0.03 + i * 0.3; if (i) b.box(w - 0.06, 0.022, d - 0.04, 'white', 0, y - 0.022, -0.01); b.meds(-w / 2 + 0.04, w / 2 - 0.04, y, d / 2 - 0.06, 0.27, 0.14, seed + i); }
  b.box(w - 0.1, 0.006, 0.006, 'led', 0, h - 0.05, d / 2 - 0.06);
}
/** s5: bright white wall unit, header sign, green price rails, a light under every shelf. */
function shelfS5(b: Builder, w: number, h: number, d: number, signKey: string, seed: number) {
  carcass(b, w, h, d, 'white'); const c = bayOf(w, 0.6);
  b.box(w - 0.06, 0.2, 0.02, 'white', 0, h - 0.24, d / 2 - 0.012); b.sign(signKey, w - 0.06, 0.16, 0, h - 0.13, d / 2 - 0.0015); b.box(w - 0.06, 0.008, 0.01, 'ledG', 0, h - 0.255, d / 2 - 0.006);
  for (let i = 1; i < c.n; i++) b.box(0.02, h - 0.38, d - 0.03, 'white', c.x0 + i * c.bw, 0.08, 0);
  const rows = Math.max(3, Math.floor((h - 0.38) / 0.305));
  for (let i = 0; i < rows; i++) { const y = 0.1 + i * 0.305; b.box(w - 0.06, 0.02, d - 0.04, 'white', 0, y - 0.02, -0.01); b.box(w - 0.06, 0.035, 0.008, i % 2 ? 'matte' : 'green', 0, y - 0.03, d / 2 - 0.024); b.box(w - 0.1, 0.005, 0.005, 'led', 0, y + 0.27, d / 2 - 0.07); for (let k = 0; k < c.n; k++) b.meds(c.x0 + k * c.bw + 0.012, c.x0 + (k + 1) * c.bw - 0.012, y, d / 2 - 0.05, 0.26, 0.12, seed + i * 3 + k); }
}
/** s6: classic apothecary wall: deep green, panelled cupboards, oak shelves, a brass rail. */
function shelfS6(b: Builder, w: number, h: number, d: number, _k: string, seed: number) {
  carcass(b, w, h, d, 'greenDeep'); b.box(w + 0.06, 0.1, d + 0.05, 'greenDeep', 0, h - 0.02, 0.01, 0.02);
  const c = bayOf(w, 0.44); for (let i = 0; i < c.n; i++) { const x = c.x0 + (i + 0.5) * c.bw; b.box(c.bw - 0.02, 0.74, 0.02, 'green', x, 0.1, d / 2 - 0.012); b.box(c.bw - 0.12, 0.62, 0.01, 'greenDeep', x, 0.16, d / 2 - 0.002); b.cyl(0.014, 0.02, 'brass', x + (i % 2 ? -1 : 1) * (c.bw / 2 - 0.06), 0.5, d / 2 + 0.01, 10, { rx: Math.PI / 2 }); }
  b.box(w - 0.04, 0.035, d + 0.02, 'oak', 0, 0.86, 0.01, 0, { horiz: true });
  const rows = Math.max(2, Math.floor((h - 0.9 - 0.15) / 0.3)); for (let i = 0; i < rows; i++) { const y = 0.9 + i * 0.3; if (i) b.box(w - 0.06, 0.022, d - 0.05, 'oak', 0, y - 0.022, -0.01, 0, { horiz: true }); b.meds(-w / 2 + 0.04, w / 2 - 0.04, y, d / 2 - 0.06, 0.26, 0.12, seed + i); }
  const m = bayOf(w, 0.9); for (let i = 1; i < m.n; i++) b.box(0.02, rows * 0.3, d - 0.05, 'greenDeep', m.x0 + i * m.bw, 0.9, -0.01);
  b.cyl(0.012, w, 'brass', 0, h - 0.27, d / 2 + 0.06, 10, { rz: Math.PI / 2 });
}
/** s8: oak slat wall with white shelves on brass brackets (the cheapest to build). */
function shelfS8(b: Builder, w: number, h: number, d: number, signKey: string, seed: number) {
  b.box(w, h, 0.03, 'oak', 0, 0, -d / 2 + 0.015); b.slats(w, h - 0.1, 0, 0.1, -d / 2 + 0.03, 0.06, 0.036, 0.018); b.box(w, 0.1, d, 'dark');
  const rows = Math.max(3, Math.floor((h - 0.5) / 0.31)), m = bayOf(w, 0.7);
  for (let i = 0; i < rows; i++) { const y = 0.3 + i * 0.31; b.box(w - 0.1, 0.03, d - 0.06, 'white', 0, y - 0.03, 0.02, 0.006); for (let k = 0; k <= m.n; k++) b.box(0.02, 0.05, d - 0.1, 'brass', Math.max(-w / 2 + 0.1, Math.min(w / 2 - 0.1, m.x0 + k * m.bw)), y - 0.08, 0); b.meds(-w / 2 + 0.07, w / 2 - 0.07, y, d / 2 - 0.03, 0.26, 0.11, seed + i); }
  b.box(Math.min(w - 0.2, 1.2), 0.14, 0.02, 'green', 0, h - 0.17, -d / 2 + 0.06); b.sign(signKey, Math.min(w - 0.2, 1.2), 0.14, 0, h - 0.1, -d / 2 + 0.0715);
}
/** s9 (after the picture Basel sent): glossy white wall, thin black-framed glass shelves with a light above, closed white cupboards above and below, a brand-colour band. */
function shelfS9(b: Builder, w: number, h: number, d: number, _k: string, seed: number) {
  b.box(w, 0.08, d - 0.03, 'oak', 0, 0, 0, 0, { horiz: true }); b.box(w, h - 0.08, 0.02, 'white', 0, 0.08, -d / 2 + 0.01);
  b.box(w, 0.72, d, 'white', 0, 0.08, 0, 0.005); const c = bayOf(w, 0.6); for (let i = 1; i < c.n; i++) b.box(0.004, 0.7, 0.004, 'dark', c.x0 + i * c.bw, 0.09, d / 2 + 0.001);
  b.box(w, 0.05, d + 0.01, 'green', 0, 0.8, 0.005);
  const top = h - 0.55, rows = Math.max(2, Math.floor((top - 0.9) / 0.27));
  b.box(w, 0.5, d - 0.04, 'white', 0, top + 0.05, -0.02, 0.005); for (let i = 0; i < 2; i++) b.box(w * 0.3, 0.006, 0.006, 'dark', (i ? 0.2 : -0.2) * w, top + 0.3 - i * 0.14, d / 2 - 0.039);
  b.box(w - 0.04, 0.008, 0.008, 'led', 0, top + 0.03, d / 2 - 0.08);
  for (let i = 0; i < rows; i++) { const y = 0.86 + i * ((top - 0.86) / rows); b.box(w - 0.02, 0.012, d - 0.1, 'dark', 0, y - 0.012, -0.03); if (i) b.box(w - 0.02, 0.004, d - 0.11, 'glassDark', 0, y, -0.03); b.meds(-w / 2 + 0.04, w / 2 - 0.04, y + 0.002, d / 2 - 0.09, Math.min(0.24, (top - 0.86) / rows - 0.03), 0.11, seed + i * 3); }
  for (let i = 0; i <= c.n; i++) b.box(0.012, top - 0.85, 0.012, 'dark', Math.max(-w / 2 + 0.006, Math.min(w / 2 - 0.006, c.x0 + i * c.bw)), 0.85, d / 2 - 0.086);
}
/** s10 (reference picture Basel sent 2026-12-16): all white, every shelf lit from below, oak pilasters at the ends, a white light box
 *  with downlights along the top, a light line at the floor and a trailing plant on top. */
function shelfS10(b: Builder, w: number, h: number, d: number, _k: string, seed: number) {
  const pw = 0.1, iw = w - 2 * pw, top = h - 0.3;
  b.box(w, h, 0.02, 'white', 0, 0, -d / 2 + 0.01); b.box(iw, 0.1, d - 0.05, 'white', 0, 0, -0.01); b.box(iw - 0.04, 0.012, 0.012, 'led', 0, 0.006, d / 2 - 0.04);
  for (const k of [-1, 1]) b.box(pw, h, d + 0.03, 'oak', k * (w / 2 - pw / 2), 0, 0.015);
  b.box(iw, 0.3, d + 0.05, 'white', 0, top, 0.025, 0.006);
  const ns = Math.max(2, Math.round(iw / 0.42)); for (let i = 0; i < ns; i++) b.cyl(0.036, 0.008, 'spot', -iw / 2 + (i + 0.5) * (iw / ns), top - 0.008, d / 2 - 0.05, 12);
  const m = bayOf(iw + 0.06, 0.95); for (let i = 1; i < m.n; i++) b.box(0.025, top - 0.1, d - 0.04, 'white', -iw / 2 + i * (iw / m.n), 0.1, 0);
  const rows = Math.max(3, Math.floor((top - 0.2) / 0.31)), rh = (top - 0.14) / rows;
  for (let i = 0; i < rows; i++) {
    const y = 0.14 + i * rh; if (i) { b.box(iw, 0.03, d - 0.05, 'white', 0, y - 0.03, 0, 0.004); b.box(iw - 0.03, 0.008, 0.008, 'led', 0, y - 0.038, d / 2 - 0.045); }
    for (let j = 0; j < m.n; j++) b.meds(-iw / 2 + j * (iw / m.n) + 0.04, -iw / 2 + (j + 1) * (iw / m.n) - 0.04, y, d / 2 - 0.05, Math.min(0.24, rh - 0.06), 0.11, seed + i * 5 + j);
  }
  plant(b, (seed % 2 ? -1 : 1) * (w / 2 - 0.22), h, 0.02, 1.25, 6);
  const G = { cast: false }; b.box(w + 0.2, 0.002, 0.8, 'glow', 0, 0.003, d / 2 + 0.25, 0, G);              // floor wash in front
  for (let i = 1; i < rows; i++) b.box(iw, rh * 0.8, 0.002, 'glow', 0, 0.14 + i * rh - 0.03 - rh * 0.8, -d / 2 + 0.022, 0, G); // each shelf lights the back panel under it
  b.box(iw, 0.5, 0.002, 'glow', 0, top - 0.5, -d / 2 + 0.023, 0, G);
}
/** s11 (the pharmacist's own wish, note #17): white above, closed light-wood cupboards below. White open shelves with a light under
 *  each one on a white back, a white head band with the section's name; the lower 85 cm are oak doors with slim handles on a dark plinth. */
function shelfS11(b: Builder, w: number, h: number, d: number, signKey: string, seed: number) {
  const c = bayOf(w, 0.6), low = 0.86;
  b.box(w, 0.08, d - 0.03, 'dark', 0, 0, -0.01); b.box(w, low - 0.08, d - 0.02, 'oak', 0, 0.08, -0.01);                       // plinth and the cupboard body
  for (let i = 0; i < c.n; i++) for (const k of [-1, 1]) { const x = c.x0 + (i + 0.5) * c.bw + k * c.bw / 4; b.box(c.bw / 2 - 0.012, low - 0.11, 0.02, 'oak', x, 0.095, d / 2 - 0.012, 0.004); b.box(0.012, 0.16, 0.014, 'steel', x - k * (c.bw / 4 - 0.035), 0.56, d / 2 + 0.004); }
  b.box(w, 0.03, d + 0.01, 'white', 0, low, 0.005, 0.004);                                                                  // a white worktop line between the two halves
  b.box(0.03, h - low, d, 'white', -w / 2 + 0.015, low, 0); b.box(0.03, h - low, d, 'white', w / 2 - 0.015, low, 0); b.box(w, 0.03, d, 'white', 0, h - 0.03, 0);
  b.box(w - 0.04, h - low - 0.03, 0.012, 'white', 0, low + 0.03, -d / 2 + 0.008);
  b.box(w - 0.06, 0.2, 0.02, 'white', 0, h - 0.24, d / 2 - 0.012); b.sign(signKey, w - 0.06, 0.16, 0, h - 0.13, d / 2 - 0.0015, 'plain');
  for (let i = 1; i < c.n; i++) b.box(0.02, h - low - 0.27, d - 0.04, 'white', c.x0 + i * c.bw, low + 0.03, -0.01);
  const rows = Math.max(2, Math.floor((h - low - 0.3) / 0.3)), rh = (h - low - 0.3) / rows;
  for (let i = 0; i < rows; i++) {
    const y = low + 0.03 + i * rh; if (i) b.box(w - 0.06, 0.022, d - 0.04, 'white', 0, y - 0.022, -0.01); b.box(w - 0.1, 0.006, 0.006, 'led', 0, y + rh - 0.035, d / 2 - 0.06);
    for (let k = 0; k < c.n; k++) b.meds(c.x0 + k * c.bw + 0.012, c.x0 + (k + 1) * c.bw - 0.012, y, d / 2 - 0.05, Math.min(0.25, rh - 0.05), 0.12, seed + i * 5 + k);
  }
}
export const SHELVES: Record<ShelfStyle, (b: Builder, w: number, h: number, d: number, signKey: string, seed: number) => void> = { s1: shelfS1, s2: shelfS2, s3: shelfS3, s5: shelfS5, s6: shelfS6, s8: shelfS8, s9: shelfS9, s10: shelfS10, s11: shelfS11 };
/** A wall unit in one of the styles proposed to the carpenter (numbers as on the pictures; default s1: drawers below, open lit shelves above). */
/** A rounded end for a run of shelves (after the architect's model): open round tiers on a steel post, standing just past the end
 *  of the unit (x = the unit's end, towards dir). White, like the open shelves; the top tier carries a small plant. */
export function shelfCap(b: Builder, w: number, h: number, d: number, dir: 1 | -1) {
  const r = d / 2, x = dir * (w / 2 + r * 0.55), top = Math.min(h - 0.5, 1.75);
  b.cyl(r, 0.1, 'white', x, 0, 0, 28); b.cyl(0.02, top, 'steel', x, 0.1, 0, 10);
  for (let y = 0.48; y <= top + 0.01; y += 0.42) b.cyl(r, 0.03, 'white', x, y, 0, 28);
  b.box(r * 1.1, top + 0.1, 0.02, 'white', x - dir * r * 0.45, 0, -d / 2 + 0.01); // a back panel joining it to the unit
  plant(b, x, top + 0.03, 0, 0.8);
}
/** The corner unit of the right back corner (note #23, after a picture the pharmacist sent): white closed cupboards on an oak plinth,
 *  an oak ledge over them, open white shelves lit warm from under each shelf against a glowing white back, a white head box with
 *  downlights and the section's name, and a tall fluted white pilaster at the unit's outer end (end = 1: +x, -1: -x). */
export function cornerUnit(b: Builder, w: number, h: number, d: number, signKey: string, seed: number, end: 1 | -1) {
  const pw = 0.2, low = 0.84, hb = 0.26, top = h - hb, iw = w - pw, ix = -end * pw / 2, G = { cast: false };
  b.box(iw, 0.08, d - 0.03, 'oak', ix, 0, -0.015, 0, { horiz: true });                                                   // oak plinth
  b.box(iw, low - 0.08, d - 0.02, 'white', ix, 0.08, -0.01);                                                             // the cupboards
  const nd = Math.max(1, Math.round(iw / 0.45)); for (let i = 1; i < nd; i++) b.box(0.006, low - 0.1, 0.004, 'matte', ix - iw / 2 + i * iw / nd, 0.09, d / 2 - 0.008);
  b.box(iw + 0.01, 0.035, d + 0.01, 'oak', ix, low, 0.005, 0, { horiz: true });                                             // the oak ledge
  b.box(iw, top - low, 0.012, 'white', ix, low + 0.035, -d / 2 + 0.006);                                                   // back
  b.box(iw, hb, d + 0.04, 'white', ix, top, 0.02, 0.006); b.box(iw, 0.006, 0.006, 'led', ix, h - 0.006, d / 2 + 0.035);  // head box, a light line on its top edge
  const ns = Math.max(2, Math.round(iw / 0.4)); for (let i = 0; i < ns; i++) b.cyl(0.03, 0.008, 'spot', ix - iw / 2 + (i + 0.5) * iw / ns, top - 0.008, d / 2 - 0.08, 12);
  const rows = 4, rh = (top - low - 0.27) / rows;
  for (let i = 0; i < rows; i++) {
    const y = low + 0.035 + i * rh; if (i) b.box(iw, 0.025, d - 0.03, 'white', ix, y - 0.025, -0.01, 0.004);
    b.box(iw - 0.02, 0.006, 0.006, 'led', ix, y + rh - 0.035, d / 2 - 0.05); b.box(iw, rh * 0.75, 0.002, 'glow', ix, y + 0.02, -d / 2 + 0.014, 0, G);
    b.meds(ix - iw / 2 + 0.03, ix + iw / 2 - 0.03, y, d / 2 - 0.05, Math.min(0.24, rh - 0.05), 0.11, seed + i * 5);
  }
  b.sign(signKey, iw - 0.1, 0.14, ix, top - 0.12, -d / 2 + 0.015, 'plain', 0.55);                                        // the section's name at the top of the back
  b.box(iw, 0.24, 0.002, 'glow', ix, top - 0.24, -d / 2 + 0.014, 0, G); b.box(w + 0.1, 0.002, 0.6, 'glow', 0, 0.003, d / 2 + 0.2, 0, G);
  const px = end * (w / 2 - pw / 2); b.box(pw, h, d + 0.04, 'white', px, 0, 0.02); b.flutes(pw - 0.01, h, px, 0, d / 2 + 0.035, 'white', 0.014); // the fluted pilaster
}
// ---------- the small display cabinet between the back-wall shelves and the back-room door ----------
// Six proposals for the designer (2026-12-19), after a picture Basel sent: a NARROW tall column beside the main shelves, which stay as
// they are, in the same two tones as the rest: oak and white. About 56 cm wide, 30 deep, as high as the shelves; products are illustrative.
export type NookStyle = 'std' | 'n7' | 'n1' | 'n2' | 'n3' | 'n4' | 'n5' | 'n6';
/** One open box: a frame, a lit back in another tone, products on its floor. */
function nookCell(b: Builder, w: number, d: number, y: number, hh: number, frame: MatKey, lining: MatKey, seed: number, x = 0, products = true) {
  const t = 0.02, G = { cast: false };
  b.box(w, t, d, frame, x, y, 0, 0, { horiz: true }); b.box(w, t, d, frame, x, y + hh - t, 0, 0, { horiz: true });
  for (const q of [-1, 1]) { b.box(t, hh - 2 * t, d, frame, x + q * (w / 2 - t / 2), y + t, 0); if (lining !== frame) b.box(0.004, hh - 2 * t, d - 0.012, lining, x + q * (w / 2 - t - 0.002), y + t, -0.004); }
  b.box(w - 2 * t, hh - 2 * t, 0.008, lining, x, y + t, -d / 2 + 0.006);
  b.box(w - 2 * t - 0.02, 0.006, 0.006, 'led', x, y + hh - t - 0.006, d / 2 - 0.03); b.box(w - 2 * t, (hh - 2 * t) * 0.8, 0.002, 'glow', x, y + t + (hh - 2 * t) * 0.2, -d / 2 + 0.012, 0, G);
  if (products) b.meds(x - w / 2 + t + 0.02, x + w / 2 - t - 0.02, y + t, d / 2 - 0.04, Math.min(0.22, hh - 2 * t - 0.05), 0.1, seed);
}
const floorGlow = (b: Builder, w: number, d: number) => b.box(w + 0.1, 0.002, 0.5, 'glow', 0, 0.003, d / 2 + 0.18, 0, { cast: false });
/** n1 (the picture's idea): white boxes stacked to the top, lined in turn with oak and with white, a closed white box at the foot and an empty one at the head. */
function nookStack(b: Builder, w: number, h: number, d: number, seed: number) {
  const n = 6, hh = (h - 0.08) / n; b.box(w - 0.02, 0.08, d - 0.03, 'oak', 0, 0, -0.015, 0, { horiz: true });
  b.box(w, hh, d, 'white', 0, 0.08, 0); b.box(0.014, 0.12, 0.014, 'steel', w / 2 - 0.07, 0.08 + hh / 2, d / 2 + 0.006);
  for (let i = 1; i < n; i++) nookCell(b, w, d, 0.08 + i * hh, hh, 'white', i % 2 ? 'oak' : 'white', seed + i * 3, 0, i < n - 1);
  floorGlow(b, w, d);
}
/** n2: an oak frame from floor to top, white shelves and a white lit back inside, a white cupboard below. */
function nookFrame(b: Builder, w: number, h: number, d: number, seed: number) {
  const low = 0.72, t = 0.035, rows = 4, rh = (h - low - t - 0.03) / rows, G = { cast: false };
  for (const q of [-1, 1]) b.box(t, h, d, 'oak', q * (w / 2 - t / 2), 0, 0); b.box(w - 2 * t, t, d, 'oak', 0, h - t, 0, 0, { horiz: true });
  b.box(w - 2 * t, 0.08, d - 0.04, 'dark', 0, 0, -0.02); b.box(w - 2 * t, low - 0.08, d - 0.01, 'white', 0, 0.08, -0.005); b.box(0.014, 0.14, 0.014, 'steel', w / 2 - t - 0.06, 0.48, d / 2 - 0.003);
  b.box(w - 2 * t, 0.03, d, 'oak', 0, low, 0, 0, { horiz: true }); b.box(w - 2 * t, h - low - t, 0.008, 'white', 0, low, -d / 2 + 0.006);
  for (let i = 0; i < rows; i++) { const y = low + 0.03 + i * rh; if (i) { b.box(w - 2 * t, 0.022, d - 0.03, 'white', 0, y - 0.022, -0.01); b.box(w - 2 * t - 0.04, 0.006, 0.006, 'led', 0, y - 0.028, d / 2 - 0.05); }
    b.box(w - 2 * t, rh * 0.75, 0.002, 'glow', 0, y + 0.02, -d / 2 + 0.012, 0, G); b.meds(-w / 2 + t + 0.02, w / 2 - t - 0.02, y, d / 2 - 0.05, Math.min(0.22, rh - 0.06), 0.1, seed + i * 3); }
  floorGlow(b, w, d);
}
/** n3: a white column with one tall arched niche lined with oak, white shelves in it, a white cupboard under an oak ledge. */
function nookArch(b: Builder, w: number, h: number, d: number, seed: number) {
  const low = 0.76, y0 = low + 0.035, hw = w / 2 - 0.06, yt = h - 0.1 - hw, sill = y0 + 0.03, G = { cast: false };
  b.box(w - 0.02, 0.08, d - 0.03, 'oak', 0, 0, -0.015, 0, { horiz: true }); b.box(w, low - 0.08, d - 0.01, 'white', 0, 0.08, -0.005); b.box(0.014, 0.14, 0.014, 'steel', w / 2 - 0.07, 0.5, d / 2 - 0.003);
  b.box(w + 0.01, 0.035, d + 0.01, 'oak', 0, low, 0.005, 0, { horiz: true });
  const s = new THREE.Shape(); s.moveTo(-w / 2, y0); s.lineTo(w / 2, y0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  const p = new THREE.Path(); p.moveTo(-hw, sill); p.lineTo(hw, sill); p.lineTo(hw, yt); p.absarc(0, yt, hw, 0, Math.PI, false); p.lineTo(-hw, sill); s.holes.push(p);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 20 }); g.translate(0, 0, d / 2 - 0.03); b.add(g, 'white');
  for (const q of [-1, 1]) b.box(0.025, h - y0, d - 0.03, 'white', q * (w / 2 - 0.0125), y0, -0.015); b.box(w, 0.025, d - 0.03, 'white', 0, h - 0.025, -0.015);
  b.box(w - 0.05, h - y0, 0.008, 'oak', 0, y0, -d / 2 + 0.006); for (const q of [-1, 1]) b.box(0.004, h - y0 - 0.03, d - 0.05, 'oak', q * (w / 2 - 0.028), y0, -0.02);
  b.box(w - 0.05, 0.03, d - 0.04, 'white', 0, y0, -0.015); b.box(2 * hw, (yt - sill), 0.002, 'glow', 0, sill + hw * 0.5, -d / 2 + 0.014, 0, G);
  const rows = 4, rh = (yt + hw * 0.5 - sill) / rows;
  for (let r = 0; r < rows; r++) { const y = sill + r * rh, mh = Math.min(0.2, rh - 0.06), up = y + mh - yt, half = (up > 0 ? Math.sqrt(Math.max(0.01, hw * hw - up * up)) : hw) - 0.025;
    if (r) { b.box(w - 0.06, 0.02, d - 0.07, 'white', 0, y - 0.02, -0.02); b.box(2 * hw - 0.05, 0.006, 0.006, 'led', 0, y - 0.026, d / 2 - 0.08); }
    b.meds(-half, half, y, d / 2 - 0.06, mh, 0.1, seed + r * 3); }
  floorGlow(b, w, d);
}
/** n4: boxes stacked out of line, one a little to the left and the next to the right, oak and white in turn. */
function nookZigzag(b: Builder, w: number, h: number, d: number, seed: number) {
  const n = 6, hh = (h - 0.08) / n, bw = w - 0.09; b.box(bw, 0.08, d - 0.04, 'dark', 0, 0, -0.02);
  for (let i = 0; i < n; i++) { const oak = i % 2 === 0; nookCell(b, bw, d - (oak ? 0 : 0.03), 0.08 + i * hh, hh, oak ? 'oak' : 'white', oak ? 'white' : 'oak', seed + i * 3, (oak ? -1 : 1) * 0.04); }
  floorGlow(b, w, d);
}
/** n5: an oak slat panel on the wall with half-round white shelves, a half-round white cupboard at the foot and a lit half-round head. */
function nookRound(b: Builder, w: number, h: number, d: number, seed: number) {
  const r = Math.min(w / 2 - 0.01, d - 0.03), zb = -d / 2 + 0.03, low = 0.72, G = { cast: false };
  b.box(w, h, 0.02, 'white', 0, 0, -d / 2 + 0.01); b.slats(w - 0.02, h - low, 0, low, -d / 2 + 0.02);
  const half = (rr: number, hh: number, y: number, mat: MatKey) => { const g = new THREE.CylinderGeometry(rr, rr, hh, 28, 1, false, -Math.PI / 2, Math.PI); g.translate(0, y + hh / 2, zb); b.add(g, mat); };
  half(r - 0.02, 0.08, 0, 'oak'); half(r, low - 0.08, 0.08, 'white'); half(r + 0.01, 0.03, low, 'oak'); half(r, 0.12, h - 0.12, 'white'); b.cyl(0.03, 0.008, 'spot', 0, h - 0.128, zb + r * 0.5, 12);
  const rows = 4, rh = (h - 0.12 - low - 0.03) / rows;
  for (let i = 0; i < rows; i++) { const y = low + 0.03 + i * rh; if (i) { half(r, 0.025, y - 0.025, 'white'); b.box(r, 0.006, 0.006, 'led', 0, y - 0.031, zb + r * 0.7); }
    b.box(1.6 * r, rh * 0.7, 0.002, 'glow', 0, y + 0.02, zb + 0.026, 0, G); b.meds(-r * 0.62, r * 0.62, y, zb + r * 0.72, Math.min(0.22, rh - 0.06), 0.1, seed + i * 3); }
  floorGlow(b, w, d);
}
/** n6: a white column with four round windows, each a lit oak niche with a ring of light. */
function nookPorts(b: Builder, w: number, h: number, d: number, seed: number) {
  const n = 4, r = w / 2 - 0.07, y0 = 0.08, sp = (h - y0 - 0.1) / n, G = { cast: false };
  b.box(w - 0.02, 0.08, d - 0.03, 'oak', 0, 0, -0.015, 0, { horiz: true });
  const s = new THREE.Shape(); s.moveTo(-w / 2, y0); s.lineTo(w / 2, y0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  for (let i = 0; i < n; i++) { const p = new THREE.Path(); p.absarc(0, y0 + 0.05 + sp * (i + 0.5), r, 0, Math.PI * 2, true); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 28 }); g.translate(0, 0, d / 2 - 0.03); b.add(g, 'white');
  for (const q of [-1, 1]) b.box(0.025, h - y0, d - 0.03, 'white', q * (w / 2 - 0.0125), y0, -0.015); b.box(w, 0.025, d - 0.03, 'white', 0, h - 0.025, -0.015);
  b.box(w - 0.05, h - y0, 0.008, 'oak', 0, y0, -d / 2 + 0.006);
  for (let i = 0; i < n; i++) { const cy = y0 + 0.05 + sp * (i + 0.5), fy = cy - r * 0.62, hw = Math.sqrt(r * r - (r * 0.62) ** 2);
    b.box(w - 0.05, 0.02, d - 0.05, 'oak', 0, fy - 0.02, -0.02, 0, { horiz: true }); b.box(1.7 * r, 1.7 * r, 0.002, 'glow', 0, cy - 0.85 * r, -d / 2 + 0.014, 0, G);
    const ring = new THREE.TorusGeometry(r + 0.012, 0.006, 6, 48); ring.translate(0, cy, d / 2 + 0.002); b.add(ring, 'led', false);
    b.meds(-hw + 0.03, hw - 0.03, fy, d / 2 - 0.06, Math.min(0.2, r * 1.2), 0.1, seed + i * 3); }
  floorGlow(b, w, d);
}
/** n7: as on the picture Basel sent (2026-12-19): seven white-framed boxes from floor to top; an empty open white box at the foot and a
 *  taller one at the head, between them whole oak boxes and whole white boxes in turn, a light at the top of each. */
function nookPicture(b: Builder, w: number, h: number, d: number, seed: number) {
  const lin: MatKey[] = ['white', 'oak', 'white', 'oak', 'white', 'oak', 'white'], u = (h - 0.06) / 7.3; let y = 0.06; // Basel: strictly one white box, one oak box
  b.box(w - 0.02, 0.06, d - 0.03, 'oak', 0, 0, -0.015, 0, { horiz: true });
  lin.forEach((l, i) => { const hh = i === 6 ? u * 1.3 : u; nookCell(b, w, d, y, hh, l, l, seed + i * 3, 0, i > 0 && i < 6); y += hh; });
  floorGlow(b, w, d);
}
export const NOOKS: Record<Exclude<NookStyle, 'std'>, (b: Builder, w: number, h: number, d: number, seed: number) => void> = { n7: nookPicture, n1: nookStack, n2: nookFrame, n3: nookArch, n4: nookZigzag, n5: nookRound, n6: nookPorts };

// ---------- the injection room's furniture (the partitions are built in scene.ts) ----------
/** A patient chair with arm rests (front towards +z). */
export function injChair(b: Builder) {
  for (const x of [-0.2, 0.2]) for (const z of [-0.18, 0.18]) b.cyl(0.013, 0.42, 'steel', x, 0, z, 8);
  b.box(0.46, 0.07, 0.44, 'white', 0, 0.42, 0, 0.02); b.box(0.46, 0.46, 0.06, 'white', 0, 0.49, -0.2, 0.02);
  for (const x of [-0.235, 0.235]) { b.box(0.03, 0.2, 0.03, 'steel', x, 0.49, 0.12); b.box(0.05, 0.025, 0.36, 'oak', x, 0.69, 0); }
}
/** A small supplies cabinet with an oak top, a tray and the red sharps box (front towards +z). */
export function injCabinet(b: Builder) {
  b.box(0.4, 0.06, 0.2, 'dark', 0, 0, -0.01); b.box(0.4, 0.78, 0.22, 'white', 0, 0.06, 0); b.box(0.006, 0.7, 0.004, 'matte', 0, 0.1, 0.11); for (const x of [-0.03, 0.03]) b.box(0.012, 0.12, 0.014, 'steel', x, 0.5, 0.115);
  b.box(0.42, 0.025, 0.24, 'oak', 0, 0.84, 0, 0, { horiz: true }); b.box(0.2, 0.02, 0.13, 'steel', -0.08, 0.865, 0); b.box(0.1, 0.14, 0.1, 'red', 0.13, 0.865, -0.02, 0.012); b.cyl(0.025, 0.1, 'white', -0.12, 0.885, 0.0, 10);
}
export function shelf(b: Builder, w: number, h: number, d: number, signKey: string, seed: number, style: ShelfStyle = 's1') { (SHELVES[style] || shelfS1)(b, w, h, d, signKey, seed); }
/** Low two-sided middle stand s4 (medicines on both long sides). */
export function gondola(b: Builder, w: number, h: number, d: number, seed: number) {
  b.box(0.04, h, d, 'oak', -w / 2 + 0.02, 0.06, 0); b.box(0.04, h, d, 'oak', w / 2 - 0.02, 0.06, 0); b.box(w - 0.08, h - 0.06, 0.02, 'matte', 0, 0.06, 0); b.box(w, 0.04, d, 'oak', 0, h + 0.02, 0, 0, { horiz: true });
  for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) for (const z of [-d / 2 + 0.07, d / 2 - 0.07]) b.cyl(0.03, 0.06, 'dark', x, 0, z, 12);
  b.box(w - 0.08, 0.1, d, 'white', 0, 0.06, 0);
  for (let side = 0; side < 2; side++) {
    b.push(0, 0, 0, side ? Math.PI : 0);
    for (let i = 0; i < 4; i++) { const y = 0.16 + i * 0.3; if (i && !side) b.box(w - 0.08, 0.02, d - 0.02, 'white', 0, y - 0.02, 0); b.box(w - 0.08, 0.03, 0.008, 'green', 0, y - 0.025, d / 2 - 0.004); b.meds(-w / 2 + 0.05, w / 2 - 0.05, y, d / 2 - 0.02, 0.26, d / 2 - 0.06, seed + side * 20 + i); }
    b.pop();
  }
  b.cross(0.22, 0.012, 'white', w / 2 + 0.001, 0.85, 0, Math.PI / 2); b.cross(0.22, 0.012, 'white', -w / 2 - 0.001, 0.85, 0, -Math.PI / 2);
}
/** The locked poisons cabinet: white body, two deep-green doors, brass handles and lock, a header sign. */
export function poisonCabinet(b: Builder, w: number, h: number, d: number) {
  b.box(w, 0.08, d - 0.03, 'dark', 0, 0, -0.01); b.box(w, h - 0.08, d - 0.02, 'white', 0, 0.08, -0.01);
  const dw = (w - 0.05) / 2;
  for (const s of [-1, 1]) { b.box(dw, h - 0.34, 0.02, 'greenDeep', s * (dw / 2 + 0.008), 0.1, d / 2 - 0.012, 0.004); b.box(0.014, 0.3, 0.02, 'brass', s * 0.06, 1.0, d / 2 + 0.008); }
  b.cyl(0.018, 0.012, 'brass', 0.06, 0.9, d / 2 + 0.004, 12, { rx: Math.PI / 2 });
  b.box(w - 0.04, 0.16, 0.02, 'white', 0, h - 0.2, d / 2 - 0.012); b.sign('poison', w - 0.04, 0.16, 0, h - 0.12, d / 2 - 0.0015, 'white', 0.6);
}
/** The medicines fridge: white body, glass door with lit shelves, steel handle. */
export function fridge(b: Builder, w: number, h: number, d: number, seed: number) {
  b.box(w, 0.1, d - 0.04, 'dark', 0, 0, 0); b.box(0.03, h - 0.1, d, 'white', -w / 2 + 0.015, 0.1, 0); b.box(0.03, h - 0.1, d, 'white', w / 2 - 0.015, 0.1, 0);
  b.box(w, 0.03, d, 'white', 0, h - 0.03, 0); b.box(w, 0.03, d, 'white', 0, 0.1, 0); b.box(w - 0.06, h - 0.16, 0.02, 'matte', 0, 0.13, -d / 2 + 0.01);
  b.box(w, 0.2, 0.02, 'white', 0, h - 0.23, d / 2 - 0.01); b.box(0.2, 0.008, 0.004, 'ledG', 0, h - 0.13, d / 2 + 0.001);
  for (let i = 0; i < 4; i++) { const y = 0.16 + i * 0.34; b.box(w - 0.06, 0.012, d - 0.1, 'steel', 0, y - 0.012, -0.02); b.meds(-w / 2 + 0.04, w / 2 - 0.04, y, d / 2 - 0.08, 0.26, 0.12, seed + i); }
  b.box(w - 0.06, 0.006, 0.006, 'led', 0, h - 0.26, d / 2 - 0.06);
  b.box(w - 0.06, h - 0.36, 0.008, 'glassDark', 0, 0.13, d / 2 - 0.004); b.box(0.02, 0.5, 0.03, 'steel', w / 2 - 0.07, 0.7, d / 2 + 0.02);
}
/** Waiting bench: oak seat and back on steel legs, facing +z. */
export function bench(b: Builder, w: number, d: number) {
  for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) { b.box(0.03, 0.4, 0.03, 'steel', x, 0, d / 2 - 0.05); b.box(0.03, 0.82, 0.03, 'steel', x, 0, -d / 2 + 0.03); }
  b.box(w, 0.05, d, 'oak', 0, 0.4, 0, 0, { horiz: true }); b.box(w, 0.26, 0.03, 'oak', 0, 0.56, -d / 2 + 0.03, 0, { horiz: true });
}
/** WC: a toilet (facing +z) … */
export function toilet(b: Builder) {
  b.box(0.36, 0.38, 0.18, 'ceramic', 0, 0.38, -0.24, 0.03); b.cyl(0.13, 0.4, 'ceramic', 0, 0, 0.02, 18, { r2: 0.2 }); b.cyl(0.205, 0.03, 'white', 0, 0.4, 0.02, 20);
}
/** … and a small wall sink (back at z = 0, bowl towards +z). */
export function sink(b: Builder) {
  b.box(0.46, 0.14, 0.36, 'ceramic', 0, 0.74, 0.18, 0.04); b.cyl(0.035, 0.74, 'ceramic', 0, 0, 0.16, 12); b.cyl(0.012, 0.12, 'steel', 0, 0.88, 0.05, 8); b.box(0.4, 0.5, 0.01, 'glassDark', 0, 1.15, 0.006);
}
