// The shop's street sign (الآرمة) as a small brand study: six sign builds × three emblems × any colour.
// Built apart from the merged facade so it swaps at once. Each sign is: a panel (box + a painted face), RAISED letters and emblem
// (the same cut-out picture stacked in a few layers, so they read as 3 cm channel letters), a soft halo behind them that the
// lighting mood drives, and a projecting LED cross on the pillar (the "blade" every pharmacy street front has).
import * as THREE from 'three';
import { HYGIEIA } from './hygieia';

export type SignShape = 'flex' | 'halo' | 'slats' | 'gloss' | 'split' | 'disc' | 'brass';
export const SIGN_SHAPES: SignShape[] = ['flex', 'halo', 'slats', 'gloss', 'split', 'disc', 'brass'];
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
  const { shape, W } = o, col = '#' + o.color.getHexString(), BAND = shape === 'flex' ? 1.16 : 0.74, H = BAND + 2 * PAD;
  const px = 2048 / W, cw = 2048, ch = Math.round(H * px);
  const X = (m: number) => cw / 2 + m * px, Y = (m: number) => ch - (m + PAD) * px; // metres (x from the centre, y from the band's bottom) → pixels
  const canvas = () => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(o.cx + x, o.y + y, o.z + z); g.add(m); return m; };
  const dim = o.color.clone().multiplyScalar(0.7).getHex();

  if (shape === 'flex') { flexSign(o, col, BAND, canvas(), X, Y, px, add); blade(g, o, col); return; }
  // ---- what each build is made of ----
  const look = {
    halo: { panel: INK, edge: 0x14181b, text: WHITE, mark: col, sub: 'rgba(255,255,255,.62)', glowCol: '#ffe2b0', lit: 1.0 },
    slats: { panel: '', edge: 0x8a6a45, text: WHITE, mark: WHITE, sub: 'rgba(255,255,255,.85)', glowCol: '#ffe9c4', lit: 1.0 },
    gloss: { panel: WHITE, edge: 0xe4e1d8, text: col, mark: col, sub: '#7d8588', glowCol: col, lit: 0.45 },
    split: { panel: col, edge: dim, text: WHITE, mark: col, sub: 'rgba(255,255,255,.78)', glowCol: '#ffffff', lit: 0.8 },
    disc: { panel: col, edge: dim, text: WHITE, mark: col, sub: 'rgba(255,255,255,.78)', glowCol: '#ffffff', lit: 0.8 },
    brass: { panel: '#23292c', edge: 0x15191b, text: BRASS, mark: BRASS, sub: 'rgba(201,162,90,.85)', glowCol: '#ffd590', lit: 1.6 },
  }[shape as Exclude<SignShape, 'flex'>];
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

/** The printed light box (Basel's reference picture): a tall white lit face with colour waves, a still life of products at one
 *  end, the emblem at the other, and four lines: the name, the name in the other language, what is sold, and the pharmacist. */
function flexSign(o: SignOpts, col: string, BAND: number, face: HTMLCanvasElement, X: (m: number) => number, Y: (m: number) => number, px: number, add: (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x?: number, y?: number, z?: number) => THREE.Mesh) {
  const W = o.W, f = face.getContext('2d')!, ar = /[؀-ۿ]/.test(o.name), cw = face.width;
  const light = '#' + o.color.clone().lerp(new THREE.Color(0xffffff), 0.55).getHexString(), pale = '#' + o.color.clone().lerp(new THREE.Color(0xffffff), 0.86).getHexString();
  f.save(); f.beginPath(); f.rect(0, Y(BAND), cw, BAND * px); f.clip();
  f.fillStyle = '#ffffff'; f.fillRect(0, Y(BAND), cw, BAND * px);
  // waves: ribbons sweeping across the product end (left for Arabic, right otherwise)
  const dir = ar ? 1 : -1, wx = (m: number) => X(dir * m);
  const ribbon = (pts: number[], fill: string | CanvasGradient) => { f.fillStyle = fill; f.beginPath(); f.moveTo(wx(pts[0]), Y(pts[1])); f.bezierCurveTo(wx(pts[2]), Y(pts[3]), wx(pts[4]), Y(pts[5]), wx(pts[6]), Y(pts[7])); f.lineTo(wx(pts[8]), Y(pts[9])); f.bezierCurveTo(wx(pts[10]), Y(pts[11]), wx(pts[12]), Y(pts[13]), wx(pts[14]), Y(pts[15])); f.closePath(); f.fill(); };
  const grad = f.createLinearGradient(wx(-W / 2), 0, wx(-0.4), 0); grad.addColorStop(0, col); grad.addColorStop(1, light);
  f.fillStyle = pale; f.fillRect(Math.min(wx(-W / 2), wx(-1.25)), Y(BAND), Math.abs(wx(-1.25) - wx(-W / 2)), BAND * px);
  ribbon([-W / 2, 0.5, -2.0, 0.1, -1.4, 0.02, -0.5, -0.02, -1.5, -0.02, -1.9, -0.02, -2.3, 0.0, -W / 2, 0.16], grad);
  ribbon([-1.9, BAND + 0.02, -1.2, BAND - 0.1, -1.25, 0.55, -0.55, -0.02, -0.95, -0.02, -1.5, 0.45, -1.55, BAND - 0.2, -2.4, BAND + 0.02], light);
  ribbon([-1.45, BAND + 0.02, -0.95, BAND - 0.2, -1.1, 0.4, -0.75, -0.02, -0.9, -0.02, -1.25, 0.4, -1.1, BAND - 0.25, -1.62, BAND + 0.02], col);
  // the still life: boxes, a dropper bottle, a jar, a blister, capsules and leaves
  const sx = (m: number) => wx(-2.0 + dir * m * 1), sy = (m: number) => Y(m), u = px; // offsets from the group's centre, metres
  const box = (x: number, y: number, w: number, h: number, stripe: string) => { f.fillStyle = 'rgba(0,0,0,.10)'; f.fillRect(sx(x) - w * u / 2 + 6, sy(y + h) + 6, w * u, h * u); f.fillStyle = '#fdfdfb'; f.fillRect(sx(x) - w * u / 2, sy(y + h), w * u, h * u); f.fillStyle = stripe; f.fillRect(sx(x) - w * u / 2, sy(y + h * 0.42), w * u, h * 0.2 * u); f.fillStyle = '#c9d3d6'; f.fillRect(sx(x) - w * u * 0.36, sy(y + h * 0.82), w * u * 0.5, h * 0.07 * u); f.strokeStyle = 'rgba(0,0,0,.12)'; f.lineWidth = 2; f.strokeRect(sx(x) - w * u / 2, sy(y + h), w * u, h * u); };
  box(-0.3, 0.3, 0.3, 0.44, col); box(0.02, 0.3, 0.26, 0.36, '#3d7fc4');
  // dropper bottle
  f.fillStyle = '#a8621c'; f.beginPath(); f.roundRect(sx(0.3) - 0.07 * u, sy(0.62), 0.14 * u, 0.32 * u, 0.02 * u); f.fill(); f.fillStyle = '#f3ead8'; f.fillRect(sx(0.3) - 0.07 * u, sy(0.52), 0.14 * u, 0.12 * u); f.fillStyle = '#20262a'; f.fillRect(sx(0.3) - 0.04 * u, sy(0.74), 0.08 * u, 0.12 * u); f.beginPath(); f.arc(sx(0.3), sy(0.76), 0.035 * u, 0, 6.3); f.fill();
  // jar
  f.fillStyle = '#f6efe9'; f.beginPath(); f.roundRect(sx(0.52) - 0.1 * u, sy(0.46), 0.2 * u, 0.16 * u, 0.02 * u); f.fill(); f.fillStyle = '#d9b7a0'; f.fillRect(sx(0.52) - 0.105 * u, sy(0.52), 0.21 * u, 0.06 * u); f.strokeStyle = 'rgba(0,0,0,.12)'; f.strokeRect(sx(0.52) - 0.1 * u, sy(0.46), 0.2 * u, 0.16 * u);
  // blister
  f.fillStyle = '#dfe5e8'; f.beginPath(); f.roundRect(sx(-0.2) - 0.2 * u, sy(0.27), 0.4 * u, 0.15 * u, 0.02 * u); f.fill(); for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { f.fillStyle = j ? '#e98c6b' : '#ffffff'; f.beginPath(); f.ellipse(sx(-0.2) + (i - 2) * 0.07 * u, sy(0.225 - j * 0.06), 0.026 * u, 0.02 * u, 0, 0, 6.3); f.fill(); }
  // capsules
  const cap = (x: number, y: number, a: number, c1: string, c2: string) => { f.save(); f.translate(sx(x), sy(y)); f.rotate(a); f.fillStyle = c1; f.beginPath(); f.roundRect(-0.06 * u, -0.022 * u, 0.06 * u, 0.044 * u, [0.022 * u, 0, 0, 0.022 * u]); f.fill(); f.fillStyle = c2; f.beginPath(); f.roundRect(0, -0.022 * u, 0.06 * u, 0.044 * u, [0, 0.022 * u, 0.022 * u, 0]); f.fill(); f.restore(); };
  cap(0.2, 0.17, 0.4, col, '#ffffff'); cap(0.36, 0.2, -0.5, '#e0473c', '#f5d04a'); cap(0.5, 0.15, 0.1, '#3d7fc4', '#ffffff'); cap(0.08, 0.12, -0.2, '#f5d04a', '#ffffff');
  // leaves
  const leaf = (x: number, y: number, a: number, k: number) => { f.save(); f.translate(sx(x), sy(y)); f.rotate(a); f.fillStyle = '#3f9a56'; f.beginPath(); f.moveTo(0, 0); f.quadraticCurveTo(0.05 * u * k, -0.07 * u * k, 0, -0.17 * u * k); f.quadraticCurveTo(-0.05 * u * k, -0.07 * u * k, 0, 0); f.fill(); f.restore(); };
  leaf(0.42, 0.62, 0.5, 1); leaf(0.42, 0.62, -0.2, 1.1); leaf(0.44, 0.62, 1.1, 0.8); leaf(0.66, 0.3, 0.9, 0.8); leaf(0.66, 0.3, 0.2, 0.9);
  f.restore();
  // the emblem at the other end
  drawMark(f, o.mark, X(dir * (W / 2 - 0.62)), Y(BAND / 2), 0.86 * px, col);
  // the four lines, centred between the waves and the emblem
  const cx = X(dir * 0.62), maxW = 2.55 * px;
  const line = (t: string, y: number, size: number, c: string, w = 800) => { if (!t) return; let p = size * px; f.font = font(p, w); while (f.measureText(t).width > maxW && p > 14) { p -= 2; f.font = font(p, w); } f.fillStyle = c; f.textAlign = 'center'; f.textBaseline = 'middle'; f.fillText(t, cx, Y(y)); };
  const L2 = o.lines || {};
  line(o.name, 0.84, 0.33, '#101a2e', 800); line(L2.other || '', 0.55, 0.125, '#1d2a3f', 700); line(L2.tag || '', 0.36, 0.115, '#1d2a3f', 700); line(L2.by || '', 0.18, 0.105, '#1d2a3f', 700);
  f.fillStyle = col; f.fillRect(cx - 0.5 * px, Y(0.455), 1.0 * px, 0.008 * px);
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
