// The shop's street sign (الآرمة) as a small brand study: six sign builds × three emblems × any colour.
// Built apart from the merged facade so it swaps at once. Each sign is: a panel (box + a painted face), RAISED letters and emblem
// (the same cut-out picture stacked in a few layers, so they read as 3 cm channel letters), a soft halo behind them that the
// lighting mood drives, and a projecting LED cross on the pillar (the "blade" every pharmacy street front has).
import * as THREE from 'three';
import { HYGIEIA } from './hygieia';

export type SignShape = 'flex' | 'flex2' | 'flex3' | 'flex4' | 'flex5' | 'flex6' | 'halo' | 'slats' | 'gloss' | 'split' | 'disc' | 'brass';
export const SIGN_SHAPES: SignShape[] = ['flex', 'flex2', 'flex3', 'flex4', 'flex5', 'flex6', 'halo', 'slats', 'gloss', 'split', 'disc', 'brass'];
export type SignMark = 'dove' | 'bowl' | 'cross';

export interface SignOpts { shape: SignShape; mark: SignMark; color: THREE.Color; name: string; W: number /* width (m) */; y: number /* bottom (m) */; cx: number; z: number /* the wall face */; oak: THREE.Texture | null; glow: number /* 0…2, the lighting mood */; lines?: { other?: string; tag?: string; by?: string } /* the printed light box's extra lines */; blade?: [number, number] /* x, y of the projecting cross */ }

const WHITE = '#fbfaf5', INK = '#1c2226', BRASS = '#c9a25a', PAD = 0.3 /* canvas room above and below for the disc and the halo */, DEPTH = 0.1;
const font = (p: number, w = 800) => `${w} ${p}px Cairo, "Noto Sans Arabic", "Segoe UI", sans-serif`;

/** The pharmacy's own emblem: a dove (يمام) with a raised wing, a medicine cross cut out of its body. Drawn in a 100 × 100 box. */
function dovePath(g: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  const k = s / 100, X = (x: number) => cx + (x - 50) * k, Y = (y: number) => cy + (y - 50) * k;
  const p = new Path2D();
  // body: beak → head → back → tail → belly
  p.moveTo(X(8), Y(47)); p.bezierCurveTo(X(15), Y(38), X(24), Y(33), X(34), Y(35)); p.bezierCurveTo(X(46), Y(37), X(54), Y(50), X(70), Y(54));
  p.bezierCurveTo(X(80), Y(56), X(90), Y(53), X(97), Y(46)); p.bezierCurveTo(X(94), Y(62), X(84), Y(74), X(68), Y(80));
  p.bezierCurveTo(X(50), Y(87), X(30), Y(80), X(22), Y(64)); p.bezierCurveTo(X(19), Y(57), X(16), Y(51), X(8), Y(47)); p.closePath();
  // wing: a leaf rising from the back
  p.moveTo(X(40), Y(41)); p.bezierCurveTo(X(40), Y(22), X(54), Y(8), X(78), Y(5)); p.bezierCurveTo(X(80), Y(22), X(74), Y(38), X(60), Y(48)); p.bezierCurveTo(X(53), Y(46), X(46), Y(44), X(40), Y(41)); p.closePath();
  g.fill(p);
  // the cross and the eye, cut out of the body
  g.save(); g.globalCompositeOperation = 'destination-out'; const a = 17 * k, t = 6.2 * k, ox = X(52), oy = Y(66);
  g.fillRect(ox - a / 2, oy - t / 2, a, t); g.fillRect(ox - t / 2, oy - a / 2, t, a); g.beginPath(); g.arc(X(24), Y(45), 2.4 * k, 0, 6.3); g.fill(); g.restore();
}
function drawMark(g: CanvasRenderingContext2D, mark: SignMark, cx: number, cy: number, s: number, col: string) {
  g.fillStyle = col;
  if (mark === 'dove') return dovePath(g, cx, cy, s);
  if (mark === 'cross') { const a = s * 0.82, t = a * 0.34; g.beginPath(); g.roundRect(cx - a / 2, cy - t / 2, a, t, t * 0.16); g.roundRect(cx - t / 2, cy - a / 2, t, a, t * 0.16); g.fill(); return; }
  g.beginPath(); for (const poly of HYGIEIA) { poly.forEach(([u, v], i) => { const x = cx + u * s, y = cy - v * s; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); } g.fill('evenodd');
}

const dispose = (g: THREE.Group) => { const seen = new Set<THREE.Texture>(); for (const c of [...g.children]) { g.remove(c); const m = c as THREE.Mesh; m.geometry?.dispose(); for (const mat of ([] as THREE.Material[]).concat(m.material || []) as THREE.MeshStandardMaterial[]) { for (const t of [mat.map, mat.emissiveMap]) if (t && mat.userData.own && !seen.has(t)) { seen.add(t); t.dispose(); } mat.dispose(); } } };

/** Build (or rebuild) the sign into `g`. Everything it made before is thrown away. */
export function buildSign(g: THREE.Group, o: SignOpts) {
  dispose(g);
  const { shape, W } = o, col = '#' + o.color.getHexString(), BAND = shape.startsWith('flex') ? 1.16 : 0.74, H = BAND + 2 * PAD;
  const px = 2048 / W, cw = 2048, ch = Math.round(H * px);
  const X = (m: number) => cw / 2 + m * px, Y = (m: number) => ch - (m + PAD) * px; // metres (x from the centre, y from the band's bottom) → pixels
  const canvas = () => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(o.cx + x, o.y + y, o.z + z); g.add(m); return m; };
  const dim = o.color.clone().multiplyScalar(0.7).getHex();

  if (shape.startsWith('flex')) { flexSign(o, col, BAND, canvas(), X, Y, px, add); blade(g, o, col); return; }
  // ---- what each build is made of ----
  const look = {
    halo: { panel: INK, edge: 0x14181b, text: WHITE, mark: col, sub: 'rgba(255,255,255,.62)', glowCol: '#ffe2b0', lit: 1.0 },
    slats: { panel: '', edge: 0x8a6a45, text: WHITE, mark: WHITE, sub: 'rgba(255,255,255,.85)', glowCol: '#ffe9c4', lit: 1.0 },
    gloss: { panel: WHITE, edge: 0xe4e1d8, text: col, mark: col, sub: '#7d8588', glowCol: col, lit: 0.45 },
    split: { panel: col, edge: dim, text: WHITE, mark: col, sub: 'rgba(255,255,255,.78)', glowCol: '#ffffff', lit: 0.8 },
    disc: { panel: col, edge: dim, text: WHITE, mark: col, sub: 'rgba(255,255,255,.78)', glowCol: '#ffffff', lit: 0.8 },
    brass: { panel: '#23292c', edge: 0x15191b, text: BRASS, mark: BRASS, sub: 'rgba(201,162,90,.85)', glowCol: '#ffd590', lit: 1.6 },
  }[shape as 'halo' | 'slats' | 'gloss' | 'split' | 'disc' | 'brass'];
  const discR = 0.56, markX = W / 2 - 0.62, blockW = 1.24; // the emblem sits at the right end (where Arabic starts)

  // ---- the panel: a box and its painted face ----
  const face = canvas(), f = face.getContext('2d')!;
  if (shape === 'slats') { // vertical oak slats with dark gaps
    const img = o.oak?.image as CanvasImageSource | undefined;
    if (img) { for (let x = 0; x < cw; x += 512) f.drawImage(img, x, Y(BAND), 512, BAND * px); f.fillStyle = 'rgba(120,84,48,.28)'; f.fillRect(0, Y(BAND), cw, BAND * px); } else { f.fillStyle = '#b08a5e'; f.fillRect(0, Y(BAND), cw, BAND * px); }
    const sw = 0.07 * px; for (let x = 0; x < cw; x += sw) { f.fillStyle = 'rgba(30,18,8,.55)'; f.fillRect(x, Y(BAND), sw * 0.2, BAND * px); f.fillStyle = 'rgba(255,240,215,.10)'; f.fillRect(x + sw * 0.2, Y(BAND), sw * 0.12, BAND * px); }
  } else { f.fillStyle = look.panel; f.fillRect(0, Y(BAND), cw, BAND * px); }
  if (shape === 'halo') { f.fillStyle = col; f.fillRect(0, Y(0.035), cw, 0.035 * px); }
  if (shape === 'gloss') { f.fillStyle = col; f.fillRect(0, Y(0.05), cw, 0.05 * px); f.fillRect(0, Y(BAND), cw, 0.012 * px); }
  if (shape === 'brass') { f.fillStyle = BRASS; for (const y of [0.07, BAND - 0.082]) f.fillRect(X(-W / 2 + 0.12), Y(y + 0.012), (W - 0.24) * px, 0.012 * px); }
  if (shape === 'split') { f.fillStyle = WHITE; f.fillRect(X(W / 2 - blockW), Y(BAND), blockW * px, BAND * px); }
  const faceTex = new THREE.CanvasTexture(face); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 8;
  add(new THREE.BoxGeometry(W, BAND, DEPTH), new THREE.MeshStandardMaterial({ color: look.edge, roughness: 0.6 }), 0, BAND / 2, DEPTH / 2);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, alphaTest: 0.5, roughness: shape === 'gloss' ? 0.18 : shape === 'slats' ? 0.75 : 0.45, metalness: shape === 'brass' || shape === 'halo' ? 0.25 : 0 }); faceMat.userData.own = true;
  add(new THREE.PlaneGeometry(W, H), faceMat, 0, BAND / 2, DEPTH + 0.002);
  const lift = shape === 'disc' ? 0.045 : 0; // the disc stands proud of the panel, and everything raised with it
  if (shape === 'disc') { // a white disc larger than the band, carrying the emblem
    const c = new THREE.CylinderGeometry(discR, discR, DEPTH + 0.04, 48); c.rotateX(Math.PI / 2);
    add(c, new THREE.MeshStandardMaterial({ color: 0xfbfaf5, roughness: 0.3 }), markX, BAND / 2, (DEPTH + 0.04) / 2);
    add(new THREE.TorusGeometry(discR, 0.022, 10, 56), new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.4 }), markX, BAND / 2, DEPTH + 0.04);
  }

  // ---- the raised parts: emblem, name, second line ----
  const raised = canvas(), r = raised.getContext('2d')!;
  const ar = /[؀-ۿ]/.test(o.name);
  // "صيدلية X" → a small word above a big name; anything else is one big line
  const m = ar ? o.name.match(/^\s*(صيدلية)\s+(.+)$/) : o.name.match(/^(.+?)\s+(Pharmacy)\s*$/i);
  const big = m ? (ar ? m[2] : m[1]) : o.name, small = m ? (ar ? m[1] : m[2].toUpperCase()) : '';
  const other = ar ? 'PHARMACY' : 'صيدلية';
  const markS = shape === 'disc' ? 0.7 : shape === 'split' ? 0.56 : 0.52;
  const textR = shape === 'disc' ? markX - discR - 0.22 : shape === 'split' ? W / 2 - blockW - 0.28 : markX - 0.44, textL = -W / 2 + 0.3; // the name's box (right and left edge)
  drawMark(r, o.mark, X(markX), Y(BAND / 2), markS * px, look.mark);
  const fit = (t: string, size: number, maxW: number) => { let p = size * px; r.font = font(p); while (r.measureText(t).width > maxW * px && p > 18) { p -= 3; r.font = font(p); } return p; };
  r.textBaseline = 'middle'; r.fillStyle = look.text;
  // the name is set flush to the emblem's side (right for Arabic), the second language at the far end
  r.textAlign = ar ? 'right' : 'left';
  const nameX = ar ? X(textR) : X(textL);
  const bp = fit(big, small ? 0.4 : 0.36, (textR - textL) * 0.66);
  if (small) { r.font = font(0.15 * px, 700); r.fillText(small, nameX, Y(BAND - 0.15)); r.font = font(bp); r.fillText(big, nameX, Y(BAND / 2 - 0.1) + bp * 0.04); }
  else r.fillText(big, nameX, Y(BAND / 2) + bp * 0.04);
  // the other language, letter-spaced, with a hairline under it
  r.fillStyle = look.sub; r.textAlign = ar ? 'left' : 'right'; r.font = font(0.115 * px, 700);
  const sp = r as unknown as { letterSpacing?: string }; const canSpace = 'letterSpacing' in r;
  if (canSpace && ar) sp.letterSpacing = `${Math.round(0.045 * px)}px`;
  const subX = ar ? X(textL) : X(textR), subW = r.measureText(other).width;
  r.fillText(other, subX, Y(BAND / 2)); if (canSpace) sp.letterSpacing = '0px';
  r.fillRect(ar ? subX : subX - subW, Y(BAND / 2 - 0.12), subW, 0.008 * px);

  const rTex = new THREE.CanvasTexture(raised); rTex.colorSpace = THREE.SRGBColorSpace; rTex.anisotropy = 8;
  const LAYERS = 5, STEP = 0.006, z0 = DEPTH + 0.006 + lift;
  for (let i = 0; i < LAYERS; i++) {
    const front = i === LAYERS - 1;
    const mat = new THREE.MeshStandardMaterial({ map: rTex, transparent: true, alphaTest: 0.5, roughness: shape === 'brass' ? 0.3 : 0.45, metalness: shape === 'brass' ? 0.75 : 0, color: front ? 0xffffff : 0x8f8a80 });
    if (front) { mat.emissive.set(0xffffff); mat.emissiveMap = rTex; mat.emissiveIntensity = 0.3 * look.lit * o.glow; mat.userData.own = true; mat.userData.base = 0.3 * look.lit; mat.userData.lit = true; }
    add(new THREE.PlaneGeometry(W, H), mat, 0, BAND / 2, z0 + i * STEP);
  }

  // ---- the halo: the raised parts, blurred, glowing on the panel behind them ----
  const halo = canvas(), h = halo.getContext('2d')!; const OFF = cw * 2;
  h.shadowColor = look.glowCol; h.shadowBlur = 0.07 * px; h.shadowOffsetX = OFF; h.drawImage(raised, -OFF, 0); h.shadowBlur = 0.16 * px; h.drawImage(raised, -OFF, 0);
  const hTex = new THREE.CanvasTexture(halo); hTex.colorSpace = THREE.SRGBColorSpace;
  const hMat = new THREE.MeshBasicMaterial({ map: hTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: Math.min(1, 0.34 * o.glow), toneMapped: false }); hMat.userData.own = true; hMat.userData.halo = 0.34;
  add(new THREE.PlaneGeometry(W, H), hMat, 0, BAND / 2, DEPTH + 0.004 + lift);

  blade(g, o, col);
}
/** The projecting LED cross on the pillar. */
function blade(g: THREE.Group, o: SignOpts, col: string) {
  if (!o.blade) return;
  const [bx, by] = o.blade, S = 0.52, T = 0.09, out = 0.5;
  const c2 = document.createElement('canvas'); c2.width = c2.height = 256; const b = c2.getContext('2d')!;
  b.fillStyle = '#10161a'; b.fillRect(0, 0, 256, 256); b.fillStyle = col; const a = 196, t = 68; b.fillRect(128 - a / 2, 128 - t / 2, a, t); b.fillRect(128 - t / 2, 128 - a / 2, t, a);
  b.fillStyle = 'rgba(255,255,255,.9)'; const a2 = 150, t2 = 22; b.fillRect(128 - a2 / 2, 128 - t2 / 2, a2, t2); b.fillRect(128 - t2 / 2, 128 - a2 / 2, t2, a2);
  const bt = new THREE.CanvasTexture(c2); bt.colorSpace = THREE.SRGBColorSpace;
  const lit = new THREE.MeshStandardMaterial({ map: bt, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.55 * o.glow, roughness: 0.4 }); lit.userData.own = true; lit.userData.base = 0.55; lit.userData.lit = true;
  const dark = new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.5 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(T, S, S), [lit, lit, dark, dark, dark, dark]); box.position.set(bx, by, o.z + out + S / 2 - 0.1); g.add(box);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, out), dark); arm.position.set(bx, by + S / 2 - 0.05, o.z + out / 2); g.add(arm);
}

/** The printed light boxes (Basel's reference picture, 2026-12-16): a tall lit face, printed. Six different designs, not six colours:
 *  each has its own background, its own picture at one end and its own place for the emblem; all carry the same four lines
 *  (the name, the name in the other language, what is sold, the pharmacist). */
function flexSign(o: SignOpts, col: string, BAND: number, face: HTMLCanvasElement, X: (m: number) => number, Y: (m: number) => number, px: number, add: (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x?: number, y?: number, z?: number) => THREE.Mesh) {
  const W = o.W, v = o.shape, f = face.getContext('2d')!, ar = /[؀-ۿ]/.test(o.name), cw = face.width, u = px;
  const mix = (k: number, to = 0xffffff) => '#' + o.color.clone().lerp(new THREE.Color(to), k).getHexString();
  const light = mix(0.55), pale = mix(0.86), deep = mix(0.45, 0x000000);
  const dir = ar ? 1 : -1, wx = (m: number) => X(dir * m); // m < 0 = the picture end (left for Arabic), m > 0 = the emblem end
  const circle = (x: number, y: number, r: number, fill: string) => { f.fillStyle = fill; f.beginPath(); f.arc(wx(x), Y(y), r * u, 0, 6.3); f.fill(); };
  const ring = (x: number, y: number, r: number, stroke: string, w = 0.012) => { f.strokeStyle = stroke; f.lineWidth = w * u; f.beginPath(); f.arc(wx(x), Y(y), r * u, 0, 6.3); f.stroke(); };
  const leaf = (x: number, y: number, a: number, k: number, c = '#3f9a56') => { f.save(); f.translate(wx(x), Y(y)); f.rotate(a * dir); f.fillStyle = c; f.beginPath(); f.moveTo(0, 0); f.quadraticCurveTo(0.05 * u * k, -0.07 * u * k, 0, -0.17 * u * k); f.quadraticCurveTo(-0.05 * u * k, -0.07 * u * k, 0, 0); f.fill(); f.strokeStyle = 'rgba(255,255,255,.5)'; f.lineWidth = 2; f.beginPath(); f.moveTo(0, -0.01 * u * k); f.lineTo(0, -0.15 * u * k); f.stroke(); f.restore(); };
  const cap = (x: number, y: number, a: number, c1: string, c2: string, k = 1) => { f.save(); f.translate(wx(x), Y(y)); f.rotate(a); const l = 0.06 * u * k, r = 0.022 * u * k; f.fillStyle = 'rgba(0,0,0,.12)'; f.beginPath(); f.roundRect(-l + r * 0.3, -r + r * 0.4, 2 * l, 2 * r, r); f.fill(); f.fillStyle = c1; f.beginPath(); f.roundRect(-l, -r, l, 2 * r, [r, 0, 0, r]); f.fill(); f.fillStyle = c2; f.beginPath(); f.roundRect(0, -r, l, 2 * r, [0, r, r, 0]); f.fill(); f.fillStyle = 'rgba(255,255,255,.45)'; f.beginPath(); f.roundRect(-l * 0.8, -r * 0.7, l * 1.6, r * 0.45, r * 0.2); f.fill(); f.restore(); };
  /** boxes, a dropper bottle, a jar, a blister, capsules and leaves, around (cx, 0) */
  const stillLife = (cx: number, k = 1) => {
    const sx = (m: number) => wx(cx) + m * k * u, sy = (m: number) => Y(m * k + (1 - k) * 0.2), q = u * k;
    const box = (x: number, y: number, w: number, h: number, stripe: string) => { f.fillStyle = 'rgba(0,0,0,.10)'; f.fillRect(sx(x) - w * q / 2 + 6, sy(y + h) + 6, w * q, h * q); f.fillStyle = '#fdfdfb'; f.fillRect(sx(x) - w * q / 2, sy(y + h), w * q, h * q); f.fillStyle = stripe; f.fillRect(sx(x) - w * q / 2, sy(y + h * 0.42), w * q, h * 0.2 * q); f.fillStyle = '#c9d3d6'; f.fillRect(sx(x) - w * q * 0.36, sy(y + h * 0.82), w * q * 0.5, h * 0.07 * q); f.strokeStyle = 'rgba(0,0,0,.12)'; f.lineWidth = 2; f.strokeRect(sx(x) - w * q / 2, sy(y + h), w * q, h * q); };
    box(-0.3, 0.3, 0.3, 0.44, col); box(0.02, 0.3, 0.26, 0.36, '#3d7fc4');
    f.fillStyle = '#a8621c'; f.beginPath(); f.roundRect(sx(0.3) - 0.07 * q, sy(0.62), 0.14 * q, 0.32 * q, 0.02 * q); f.fill(); f.fillStyle = '#f3ead8'; f.fillRect(sx(0.3) - 0.07 * q, sy(0.52), 0.14 * q, 0.12 * q); f.fillStyle = '#20262a'; f.fillRect(sx(0.3) - 0.04 * q, sy(0.74), 0.08 * q, 0.12 * q); f.beginPath(); f.arc(sx(0.3), sy(0.76), 0.035 * q, 0, 6.3); f.fill();
    f.fillStyle = '#f6efe9'; f.beginPath(); f.roundRect(sx(0.52) - 0.1 * q, sy(0.46), 0.2 * q, 0.16 * q, 0.02 * q); f.fill(); f.fillStyle = '#d9b7a0'; f.fillRect(sx(0.52) - 0.105 * q, sy(0.52), 0.21 * q, 0.06 * q); f.strokeStyle = 'rgba(0,0,0,.12)'; f.strokeRect(sx(0.52) - 0.1 * q, sy(0.46), 0.2 * q, 0.16 * q);
    f.fillStyle = '#dfe5e8'; f.beginPath(); f.roundRect(sx(-0.2) - 0.2 * q, sy(0.27), 0.4 * q, 0.15 * q, 0.02 * q); f.fill(); for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { f.fillStyle = j ? '#e98c6b' : '#ffffff'; f.beginPath(); f.ellipse(sx(-0.2) + (i - 2) * 0.07 * q, sy(0.225 - j * 0.06), 0.026 * q, 0.02 * q, 0, 0, 6.3); f.fill(); }
    const m2x = (m: number) => cx + dir * m * k; // capsules and leaves use the mirrored helpers
    cap(m2x(0.2), 0.17, 0.4, col, '#ffffff', k); cap(m2x(0.36), 0.2, -0.5, '#e0473c', '#f5d04a', k); cap(m2x(0.5), 0.15, 0.1, '#3d7fc4', '#ffffff', k); cap(m2x(0.08), 0.12, -0.2, '#f5d04a', '#ffffff', k);
    leaf(m2x(0.42), 0.62, 0.5, k); leaf(m2x(0.42), 0.62, -0.2, 1.1 * k); leaf(m2x(0.66), 0.3, 0.9, 0.8 * k); leaf(m2x(0.66), 0.3, 0.2, 0.9 * k);
  };
  /** a mortar and pestle */
  const mortar = (x: number, y: number, k: number, c: string) => { const q = u * k, cx = wx(x), cy = Y(y);
    f.save(); f.translate(cx, cy); f.rotate(-0.6 * dir); f.fillStyle = mix(0.3, 0x000000); f.beginPath(); f.roundRect(-0.035 * q, -0.62 * q, 0.07 * q, 0.5 * q, 0.035 * q); f.fill(); f.restore();
    f.fillStyle = c; f.beginPath(); f.moveTo(cx - 0.34 * q, cy - 0.16 * q); f.lineTo(cx + 0.34 * q, cy - 0.16 * q); f.bezierCurveTo(cx + 0.34 * q, cy + 0.2 * q, cx + 0.2 * q, cy + 0.3 * q, cx + 0.12 * q, cy + 0.32 * q); f.lineTo(cx - 0.12 * q, cy + 0.32 * q); f.bezierCurveTo(cx - 0.2 * q, cy + 0.3 * q, cx - 0.34 * q, cy + 0.2 * q, cx - 0.34 * q, cy - 0.16 * q); f.fill();
    f.beginPath(); f.roundRect(cx - 0.38 * q, cy - 0.21 * q, 0.76 * q, 0.07 * q, 0.03 * q); f.fill(); f.beginPath(); f.roundRect(cx - 0.2 * q, cy + 0.3 * q, 0.4 * q, 0.06 * q, 0.02 * q); f.fill();
    f.fillStyle = 'rgba(255,255,255,.22)'; f.beginPath(); f.ellipse(cx - 0.16 * q, cy + 0.02 * q, 0.05 * q, 0.14 * q, 0.3, 0, 6.3); f.fill(); };
  const hexes = (x0: number, x1: number, stroke: string) => { f.strokeStyle = stroke; f.lineWidth = 0.008 * u; const r = 0.13; for (let row = 0; row < 7; row++) for (let c = 0; c < 14; c++) { const hx = x0 + c * r * 1.732 + (row % 2 ? r * 0.866 : 0), hy = row * r * 1.5; if (hx > x1) continue; f.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3, qx = wx(hx) + Math.cos(a) * r * u, qy = Y(hy) + Math.sin(a) * r * u; if (i) f.lineTo(qx, qy); else f.moveTo(qx, qy); } f.closePath(); f.stroke(); } };
  const badge = (x: number, y: number, r: number, draw: (cx: number, cy: number, q: number) => void) => { circle(x, y, r, col); ring(x, y, r + 0.035, light, 0.01); f.fillStyle = '#fff'; f.strokeStyle = '#fff'; draw(wx(x), Y(y), r * u); };

  f.save(); f.beginPath(); f.rect(0, Y(BAND), cw, BAND * px); f.clip();
  const dark = v === 'flex4';
  // ---- background and picture ----
  if (dark) { const g2 = f.createLinearGradient(wx(-W / 2), 0, wx(W / 2), 0); g2.addColorStop(0, deep); g2.addColorStop(0.55, col); g2.addColorStop(1, deep); f.fillStyle = g2; } else f.fillStyle = '#ffffff';
  f.fillRect(0, Y(BAND), cw, BAND * px);
  let tx = 0.62, tw = 2.55, ex = W / 2 - 0.62, es = 0.86, ec = col; // text centre and width, emblem place, size and colour
  if (v === 'flex') {
    const ribbon = (pts: number[], fill: string | CanvasGradient) => { f.fillStyle = fill; f.beginPath(); f.moveTo(wx(pts[0]), Y(pts[1])); f.bezierCurveTo(wx(pts[2]), Y(pts[3]), wx(pts[4]), Y(pts[5]), wx(pts[6]), Y(pts[7])); f.lineTo(wx(pts[8]), Y(pts[9])); f.bezierCurveTo(wx(pts[10]), Y(pts[11]), wx(pts[12]), Y(pts[13]), wx(pts[14]), Y(pts[15])); f.closePath(); f.fill(); };
    const grad = f.createLinearGradient(wx(-W / 2), 0, wx(-0.4), 0); grad.addColorStop(0, col); grad.addColorStop(1, light);
    f.fillStyle = pale; f.fillRect(Math.min(wx(-W / 2), wx(-1.25)), Y(BAND), Math.abs(wx(-1.25) - wx(-W / 2)), BAND * px);
    ribbon([-W / 2, 0.5, -2.0, 0.1, -1.4, 0.02, -0.5, -0.02, -1.5, -0.02, -1.9, -0.02, -2.3, 0.0, -W / 2, 0.16], grad);
    ribbon([-1.9, BAND + 0.02, -1.2, BAND - 0.1, -1.25, 0.55, -0.55, -0.02, -0.95, -0.02, -1.5, 0.45, -1.55, BAND - 0.2, -2.4, BAND + 0.02], light);
    ribbon([-1.45, BAND + 0.02, -0.95, BAND - 0.2, -1.1, 0.4, -0.75, -0.02, -0.9, -0.02, -1.25, 0.4, -1.1, BAND - 0.25, -1.62, BAND + 0.02], col);
    stillLife(-2.0);
  } else if (v === 'flex2') { // botanical: soft circles, a mortar and pestle among leaves, the emblem in a coloured circle
    circle(-2.02, 0.56, 0.86, pale); circle(-1.05, 1.02, 0.3, light); circle(-1.0, 0.12, 0.16, pale); ring(-2.02, 0.56, 0.95, light, 0.008);
    for (const [a, k] of [[-1.25, 2.3], [-0.85, 2.7], [-0.45, 2.4], [0.5, 2.5], [0.9, 2.8], [1.3, 2.2]] as [number, number][]) leaf(-2.02 + Math.sin(a) * 0.2, 0.42, a, k, a < 0 ? '#3f9a56' : '#5cb06c');
    mortar(-2.02, 0.5, 0.82, col); cap(-1.42, 0.16, 0.3, col, '#fff', 1.6); cap(-2.56, 0.2, -0.4, '#f5d04a', '#fff', 1.4);
    f.fillStyle = col; f.fillRect(0, Y(0.045), cw, 0.045 * u);
    circle(ex, BAND / 2 + 0.02, 0.47, col); ring(ex, BAND / 2 + 0.02, 0.53, light, 0.012); ec = '#ffffff'; es = 0.66; tx = 0.2; tw = 2.35;
  } else if (v === 'flex3') { // a slanted colour block for the emblem, three round badges at the other end
    const poly = (pts: number[], fill: string) => { f.fillStyle = fill; f.beginPath(); pts.forEach((_, i) => { if (i % 2) return; if (i) f.lineTo(wx(pts[i]), Y(pts[i + 1])); else f.moveTo(wx(pts[i]), Y(pts[i + 1])); }); f.closePath(); f.fill(); };
    poly([1.12, 0, 1.58, BAND, 1.76, BAND, 1.3, 0], light); poly([1.36, 0, 1.82, BAND, W / 2, BAND, W / 2, 0], col);
    ex = 2.1; ec = '#ffffff'; es = 0.8; tx = -0.2; tw = 2.2;
    badge(-2.25, 0.66, 0.24, (cx, cy, q) => { f.save(); f.translate(cx, cy); f.rotate(-0.6); f.beginPath(); f.roundRect(-q * 0.6, -q * 0.24, q * 1.2, q * 0.48, q * 0.24); f.fill(); f.fillStyle = col; f.fillRect(-q * 0.04, -q * 0.24, q * 0.08, q * 0.48); f.restore(); });
    badge(-1.62, 0.66, 0.24, (cx, cy, q) => { f.beginPath(); f.moveTo(cx - q * 0.45, cy + q * 0.5); f.quadraticCurveTo(cx - q * 0.6, cy - q * 0.5, cx + q * 0.5, cy - q * 0.55); f.quadraticCurveTo(cx + q * 0.55, cy + q * 0.45, cx - q * 0.45, cy + q * 0.5); f.fill(); });
    badge(-2.25 + 0.315, 0.22, 0.2, (cx, cy, q) => { f.fillRect(cx - q * 0.55, cy - q * 0.18, q * 1.1, q * 0.36); f.fillRect(cx - q * 0.18, cy - q * 0.55, q * 0.36, q * 1.1); });
    f.fillStyle = col; f.fillRect(Math.min(wx(-W / 2), wx(-1.2)), Y(BAND), Math.abs(wx(-1.2) - wx(-W / 2)), 0.05 * u);
  } else if (v === 'flex4') { // deep colour, white type: rings of light and the products on it
    for (const r of [0.5, 0.74, 0.98, 1.22]) ring(-2.0, 0.5, r, 'rgba(255,255,255,.16)', 0.01);
    circle(-2.0, 0.42, 0.62, 'rgba(255,255,255,.14)'); stillLife(-2.0); ec = '#ffffff';
    f.fillStyle = 'rgba(255,255,255,.85)'; f.fillRect(0, Y(0.03), cw, 0.03 * u);
  } else if (v === 'flex5') { // science: a honeycomb of molecules, one big capsule, a pulse line
    hexes(-W / 2 - 0.1, -0.95, mix(0.72)); hexes(1.7, W / 2 + 0.2, mix(0.8));
    cap(-1.95, 0.62, -0.42 * dir, col, light, 7.2);
    cap(-2.45, 0.2, 0.5, '#f5d04a', '#fff', 1.5); cap(-1.35, 0.22, -0.2, '#3d7fc4', '#fff', 1.5); circle(-1.2, 0.95, 0.05, light); circle(-2.5, 1.0, 0.07, light); circle(-1.02, 0.5, 0.035, col);
    f.strokeStyle = col; f.lineWidth = 0.014 * u; f.lineJoin = 'round'; f.beginPath(); const e = [[-W / 2, 0.07], [-1.3, 0.07], [-1.2, 0.17], [-1.1, 0.0], [-0.98, 0.3], [-0.86, 0.07], [W / 2, 0.07]]; e.forEach(([x, y], i) => { if (i) f.lineTo(wx(x), Y(y)); else f.moveTo(wx(x), Y(y)); }); f.stroke();
  } else { // flex6: a great coloured arc for the emblem, skincare still life on a soft shape
    circle(W / 2 + 0.25, BAND / 2, 1.18, light); circle(W / 2 + 0.32, BAND / 2, 1.06, col); ex = W / 2 - 0.5; ec = '#ffffff'; es = 0.72; tx = 0.28; tw = 2.3;
    f.fillStyle = pale; f.beginPath(); f.ellipse(wx(-1.95), Y(0.3), 0.95 * u, 0.5 * u, 0, 0, 6.3); f.fill(); ring(-1.95, 0.3, 1.08, pale, 0.01); stillLife(-2.0, 0.92);
  }
  f.restore();
  drawMark(f, o.mark, wx(ex), Y(BAND / 2 + (v === 'flex2' ? 0.02 : 0)), es * px, ec);
  // ---- the four lines ----
  const cx = wx(tx), maxW = tw * px, ink = dark ? '#ffffff' : '#101a2e', ink2 = dark ? 'rgba(255,255,255,.92)' : '#1d2a3f';
  const line = (t: string, y: number, size: number, c: string, w = 800) => { if (!t) return; let p = size * px; f.font = font(p, w); while (f.measureText(t).width > maxW && p > 14) { p -= 2; f.font = font(p, w); } f.fillStyle = c; f.textAlign = 'center'; f.textBaseline = 'middle'; f.fillText(t, cx, Y(y)); };
  const L2 = o.lines || {}, up = v === 'flex5' ? 0.06 : 0;
  line(o.name, 0.84 + up, 0.33, ink, 800); line(L2.other || '', 0.55 + up, 0.125, ink2, 700); line(L2.tag || '', 0.36 + up, 0.115, ink2, 700); line(L2.by || '', 0.18 + up, 0.105, ink2, 700);
  f.fillStyle = dark ? 'rgba(255,255,255,.8)' : col; f.fillRect(cx - 0.5 * px, Y(0.455 + up), 1.0 * px, 0.008 * px);
  const tex = new THREE.CanvasTexture(face); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  add(new THREE.BoxGeometry(W, BAND, 0.16), new THREE.MeshStandardMaterial({ color: 0x1b2023, roughness: 0.5 }), 0, BAND / 2, 0.08);
  add(new THREE.BoxGeometry(W + 0.05, BAND + 0.05, 0.03), new THREE.MeshStandardMaterial({ color: 0x1b2023, roughness: 0.5 }), 0, BAND / 2, 0.15); // a slim dark frame
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, roughness: 0.35, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.34 * o.glow }); mat.userData.own = true; mat.userData.base = 0.34; mat.userData.lit = true;
  add(new THREE.PlaneGeometry(W, BAND + 2 * PAD), mat, 0, BAND / 2, 0.168);
}
/** The lighting mood changed: only the glow strength. */
export function signGlow(g: THREE.Group, glow: number) {
  for (const c of g.children) for (const m of ([] as THREE.Material[]).concat((c as THREE.Mesh).material || [])) {
    if (m.userData.lit) (m as THREE.MeshStandardMaterial).emissiveIntensity = (m.userData.base || 0.3) * glow;
    if (m.userData.halo) m.opacity = Math.min(1, m.userData.halo * glow);
  }
}
