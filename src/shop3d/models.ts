// The WebGL shop (v0.24): materials, a geometry builder that MERGES everything per material (a few draw calls instead of
// thousands), instanced medicines, and the furniture models ported from Basel's carpenter "studio" renders
// (counter k1, wall shelves s1, middle stand s4). Units: metres; a piece is built around its own centre with its
// FRONT towards +z and its back at z = −d/2, then placed with Builder.push().
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type MatKey = 'oak' | 'oakWall' | 'white' | 'matte' | 'dark' | 'green' | 'greenDeep' | 'brass' | 'steel' | 'glass' | 'glassDark' | 'led' | 'ledG'
  | 'crossLit' | 'screen' | 'plaster' | 'stone' | 'marble' | 'tile' | 'pvc' | 'red' | 'ceramic' | 'asphalt' | 'pave' | 'shutter' | 'facade' | 'window' | 'spot';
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
export interface MedInfo { p: THREE.Vector3; n: THREE.Vector3; size: THREE.Vector3; furn: string }
export interface SignSpec { m: THREE.Matrix4; w: number; h: number; key: string; bg: 'green' | 'white'; size: number }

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
  slats(width: number, height: number, x: number, y0: number, z: number, pitch = 0.045, sw = 0.028, sd = 0.022) {
    const n = Math.floor(width / pitch), off = (width - (n - 1) * pitch) / 2;
    for (let i = 0; i < n; i++) this.box(sw, height, sd, 'oak', x - width / 2 + off + i * pitch, y0, z + sd / 2);
  }
  /** A text panel (texture drawn later by the scene, so the language and the brand colour can change). */
  sign(key: string, w: number, h: number, x: number, y: number, z: number, bg: 'green' | 'white' = 'green', size = 0.62) {
    this.signs.push({ m: this.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)), w, h, key, bg, size });
  }

  private inst(list: Inst[], sx: number, sy: number, sz: number, x: number, y: number, z: number, c: number) {
    list.push({ m: this.m.clone().multiply(new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z)), c });
  }
  private info(list: MedInfo[], x: number, y: number, z: number, w: number, h: number, d: number) {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(this.m), n = new THREE.Vector3(0, 0, 1).transformDirection(this.m);
    list.push({ p, n, size: new THREE.Vector3(w, h, d), furn: this.furn });
  }
  /** A row of medicine boxes and bottles standing on a shelf: from x0 to x1 at height y, front edge at z (all instanced). */
  meds(x0: number, x1: number, y: number, z: number, maxH = 0.2, depth = 0.1, seed = 1) {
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

  /** Merge everything collected so far into one mesh per material. */
  flush(parent: THREE.Object3D, mats: Mats, shadows = true) {
    for (const [key, list] of this.parts) {
      const [mat, cast] = key.split('|') as [MatKey, string]; const geo = mergeGeometries(list, false); list.forEach((g) => g.dispose()); if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mats[mat]); mesh.castShadow = shadows && cast === 'c' && mat !== 'glass' && mat !== 'glassDark'; mesh.receiveShadow = shadows && mat !== 'glass';
      if (mat === 'glass' || mat === 'glassDark') mesh.renderOrder = 5;
      parent.add(mesh);
    }
    this.parts.clear();
  }
  /** The four instanced meshes of the medicines: boxes, label stripes, bottles, caps. */
  medMeshes(parent: THREE.Object3D, green: THREE.Color, shadows: boolean) {
    const col = new THREE.Color();
    const make = (list: Inst[], geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean) => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); mesh.count = list.length;
      list.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.c === 2 ? col.copy(green) : col.setHex(MED_COLS[it.c])); });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = shadows && cast; mesh.receiveShadow = shadows; mesh.computeBoundingSphere(); parent.add(mesh); return mesh;
    };
    const body = new THREE.MeshStandardMaterial({ roughness: 0.5 });
    const boxes = make(this.boxes, new THREE.BoxGeometry(1, 1, 1), body, true);
    const labels = make(this.labels, new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false);
    const bottles = make(this.bottles, new THREE.CylinderGeometry(1, 1, 1, 14), new THREE.MeshStandardMaterial({ roughness: 0.25 }), true);
    const caps = make(this.caps, new THREE.CylinderGeometry(1, 1, 1, 10), body, false);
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
/** Counter k1: oak slats, thick white stone top, lit green cross; the laptop and the cash drawer on it (95 cm high). */
export function counter(b: Builder, L: number, d: number) {
  plinth(b, L, d);
  b.box(L, 0.8, d, 'oak', 0, 0.08, 0);
  const sw = (L - 0.66) / 2 - 0.01, sx = 0.34 + sw / 2;
  b.slats(sw, 0.8, -sx, 0.08, d / 2); b.slats(sw, 0.8, sx, 0.08, d / 2);
  b.box(0.66, 0.8, 0.024, 'white', 0, 0.08, d / 2 + 0.012); b.box(0.4, 0.4, 0.006, 'led', 0, 0.28, d / 2 + 0.02, 0.19);
  b.cross(0.3, 0.03, 'crossLit', 0, 0.48, d / 2 + 0.028);
  b.box(L + 0.08, 0.07, d + 0.08, 'stone', 0, 0.88, 0, 0.008);
  laptop(b, -0.43, 0.95, -0.05);
  b.box(0.42, 0.11, 0.36, 'dark', 0.49, 0.95, -0.06, 0.006); b.box(0.36, 0.05, 0.006, 'steel', 0.49, 0.975, -0.243); // the till, its drawer towards the pharmacist
}
/** Wall unit s1: drawers below, open lit shelves above, a green header sign. `bays` of about 60 cm. */
export function shelf(b: Builder, w: number, h: number, d: number, signKey: string, seed: number) {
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
