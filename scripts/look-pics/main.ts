// Draws the 3D medicine packs of the extra looks (public/looks/*.webp). Run by render.py, not part of the app.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const SIZE = 440;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1.5); renderer.setSize(SIZE, SIZE); renderer.setClearColor(0, 0);
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
const scene = new THREE.Scene();
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.95;
const key = new THREE.DirectionalLight(0xfffaf2, 2.5); key.position.set(-0.3, 1.0, 0.5); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.blurSamples = 16; key.shadow.bias = -0.0005;
Object.assign(key.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 3 }); scene.add(key);
const rim = new THREE.DirectionalLight(0xdfe8ff, 0.9); rim.position.set(0.6, 0.4, -0.5); scene.add(rim);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.ShadowMaterial({ color: 0x1b2260, opacity: 0.34 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const cam = new THREE.PerspectiveCamera(22, 1, 0.05, 10); cam.position.set(0.1, 0.17, 0.66); cam.lookAt(0, 0.07, 0);
const root = new THREE.Group(); scene.add(root);

type G2 = CanvasRenderingContext2D;
function tex(w: number, h: number, draw: (g: G2, w: number, h: number) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const std = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ roughness: 0.5, ...o });
function add(m: THREE.Object3D) { m.traverse((x) => { x.castShadow = true; x.receiveShadow = true; }); root.add(m); return m; }
const rr = (g: G2, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

/** carton: label art drawn on the front; sides in the accent */
function carton(w: number, h: number, d: number, side: string, top: string, art: (g: G2, w: number, h: number) => void) {
  const geo = new RoundedBoxGeometry(w, h, d, 5, 0.0035);
  const front = std({ map: tex(640, Math.round(640 * h / w), art), roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const s = std({ color: side, roughness: 0.45, clearcoat: 0.3 }), t = std({ color: top, roughness: 0.45, clearcoat: 0.3 });
  const m = new THREE.Mesh(geo, [s, s, t, t, front, s]); m.position.y = h / 2; return m;
}
function lathe(pts: [number, number][], mat: THREE.Material, seg = 48) { return new THREE.Mesh(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), mat); }
function wrapLabel(r: number, y0: number, h: number, art: (g: G2, w: number, h: number) => void, arc = 4.6) {
  const w = Math.round(900), hh = Math.round(900 * h / (r * arc));
  const geo = new THREE.CylinderGeometry(r, r, h, 64, 1, true, -arc / 2, arc);
  const m = new THREE.Mesh(geo, std({ map: tex(w, hh, art), roughness: 0.5, side: THREE.DoubleSide })); m.position.y = y0 + h / 2; return m;
}
function cap(r: number, h: number, y: number, col: string, ribs = true) {
  const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48), std({ color: col, roughness: 0.4 })); m.position.y = y + h / 2; g.add(m);
  if (ribs) for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; const b = new THREE.Mesh(new THREE.BoxGeometry(0.0016, h * 0.82, 0.0016), m.material); b.position.set(Math.cos(a) * r, y + h / 2, Math.sin(a) * r); b.rotation.y = -a; g.add(b); }
  return g;
}
function blister(w: number, h: number, cols: number, rows: number, pill: string, round = true) {
  const g = new THREE.Group(); const foil = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.0016, 3, 0.0008), std({ color: 0xe9edf3, metalness: 0.85, roughness: 0.3 })); g.add(foil);
  const pm = std({ color: pill, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 });
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 24, 16), pm); s.scale.set(round ? 1 : 1.55, 1, 0.55);
    s.position.set((i - (cols - 1) / 2) * (w / (cols + 0.35)), (j - (rows - 1) / 2) * (h / (rows + 0.3)), 0.0012); g.add(s);
  }
  return g;
}
function capsule(c1: string, c2: string) {
  const g = new THREE.Group(); const r = 0.0052, l = 0.0075;
  const a = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 8, 24), std({ color: c1, roughness: 0.2, clearcoat: 1 })); a.position.y = l / 2; g.add(a);
  const b = new THREE.Mesh(new THREE.CapsuleGeometry(r * 1.04, l, 8, 24), std({ color: c2, roughness: 0.2, clearcoat: 1 })); b.position.y = -l / 2; g.add(b);
  g.rotation.z = Math.PI / 2; return g;
}
const marks = {
  sweep: (c: string, c2: string) => (g: G2, w: number, h: number) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h * 0.2); g.bezierCurveTo(w * 0.6, h * 0.52, w * 0.35, h * 0.2, 0, h * 0.44); g.fill(); g.fillStyle = c2; g.beginPath(); g.arc(w * 0.17, h * 0.2, h * 0.1, 0, 7); g.fill(); },
  disc: (c: string, c2: string) => (g: G2, w: number, h: number) => { g.fillStyle = c; g.fillRect(0, 0, w, h * 0.42); g.fillStyle = c2; g.beginPath(); g.arc(w * 0.24, h * 0.42, h * 0.24, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(w * 0.24, h * 0.42, h * 0.1, 0, 7); g.fill(); },
  bars: (c: string, c2: string) => (g: G2, w: number, h: number) => { g.fillStyle = c; g.fillRect(0, 0, w * 0.3, h); g.fillStyle = c2; for (let i = 0; i < 3; i++) { rr(g, w * 0.07, h * (0.16 + i * 0.25), w * 0.16, h * 0.14, h * 0.07); g.fill(); } },
  diag: (c: string, c2: string) => (g: G2, w: number, h: number) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.62, 0); g.lineTo(w * 0.3, h * 0.44); g.lineTo(0, h * 0.44); g.fill(); g.fillStyle = c2; g.beginPath(); g.moveTo(w * 0.66, 0); g.lineTo(w * 0.86, 0); g.lineTo(w * 0.54, h * 0.44); g.lineTo(w * 0.34, h * 0.44); g.fill(); },
};
const plain = (mark: (g: G2, w: number, h: number) => void) => (g: G2, w: number, h: number) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); mark(g, w, h); };
const bottleLabel = (c: string, icon: (g: G2, x: number, y: number, s: number) => void) => (g: G2, w: number, h: number) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = c; g.fillRect(0, 0, w, h * 0.3); g.fillRect(0, h * 0.9, w, h * 0.1);
  g.fillStyle = '#fff'; icon(g, w * 0.5, h * 0.16, h * 0.09);
};
const ico = {
  sun: (g: G2, x: number, y: number, s: number) => { g.beginPath(); g.arc(x, y, s * 0.55, 0, 7); g.fill(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.save(); g.translate(x, y); g.rotate(a); rr(g, -s * 0.09, -s * 1.2, s * 0.18, s * 0.42, s * 0.09); g.fill(); g.restore(); } },
  drop: (g: G2, x: number, y: number, s: number) => { g.beginPath(); g.moveTo(x, y - s * 1.1); g.bezierCurveTo(x + s, y, x + s * 0.7, y + s, x, y + s); g.bezierCurveTo(x - s * 0.7, y + s, x - s, y, x, y - s * 1.1); g.fill(); },
  leaf: (g: G2, x: number, y: number, s: number) => { g.beginPath(); g.moveTo(x - s, y + s * 0.8); g.quadraticCurveTo(x - s, y - s, x + s, y - s); g.quadraticCurveTo(x + s, y + s, x - s, y + s * 0.8); g.fill(); },
  moon: (g: G2, x: number, y: number, s: number) => { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); },
  wave: (g: G2, x: number, y: number, s: number) => { g.lineWidth = s * 0.34; g.strokeStyle = '#fff'; g.lineCap = 'round'; for (const dy of [-0.5, 0.5]) { g.beginPath(); g.moveTo(x - s * 1.4, y + dy * s); g.bezierCurveTo(x - s * 0.7, y + dy * s - s * 0.7, x - s * 0.1, y + dy * s + s * 0.7, x + s * 0.6, y + dy * s); g.stroke(); } },
};


/** colour: [main, second] */
const COLORS: Record<string, [string, string]> = { red: ['#ff3b2f', '#2438f5'], blue: ['#1f7bff', '#ffd400'], teal: ['#00a892', '#b9f4ea'], violet: ['#7a35ff', '#c9b0ff'], orange: ['#ff7a00', '#ffd2a6'], pink: ['#e5148a', '#ffb3dc'] };
/** Where the name goes: three corners (top left, top right, bottom left) of a flat patch on the pack. */
let patch: [THREE.Object3D, number, number, number, number, number] | null = null;
const face = (o: THREE.Object3D, w: number, h: number, d: number, y0: number, y1: number, x = 0.92) => { patch = [o, w * x / 2, h * (0.5 - y0), h * (0.5 - y1), d / 2 + 0.0004, 0]; };
const white = (rough = 0.28) => std({ color: '#ffffff', roughness: rough, clearcoat: 0.5 });
/** a bottle in its own group: the label centre is at height y */
const onBottle = (g: THREE.Object3D, r: number, y: number, h: number) => { patch = [g, r * 0.8, y + h / 2, y - h / 2, r * 0.95, 0]; };

const BUILD: Record<string, (c: string, c2: string) => void> = {
  tabs(c, c2) {
    const m = add(carton(0.134, 0.086, 0.04, c, c, plain(marks.sweep(c, c2)))); m.rotation.y = -0.42; m.position.x = -0.008; face(m, 0.134, 0.086, 0.04, 0.46, 0.8);
    const b = add(blister(0.085, 0.045, 6, 2, '#ffffff', false)); b.scale.setScalar(0.8); b.position.set(0.056, 0.012, 0.08); b.rotation.set(-1.15, 0.5, 0.1);
  },
  caps(c, c2) {
    const m = add(carton(0.105, 0.1, 0.038, c, c, plain(marks.diag(c, c2)))); m.rotation.y = -0.4; m.position.x = -0.012; face(m, 0.105, 0.1, 0.038, 0.47, 0.8);
    for (const [x, z, r] of [[0.052, 0.058, 0.4], [0.03, 0.075, -0.5]] as const) { const k = capsule(c, '#ffd400'); k.position.set(x, 0.0055, z); k.rotation.y = r; k.scale.setScalar(1.25); add(k); }
  },
  gel(c, c2) {
    const g = new THREE.Group();
    g.add(lathe([[0, 0], [0.034, 0], [0.037, 0.004], [0.037, 0.088], [0.034, 0.097], [0.027, 0.1], [0.027, 0.104], [0, 0.104]], white()));
    g.add(cap(0.0295, 0.022, 0.1, c)); g.add(wrapLabel(0.0374, 0.01, 0.074, bottleLabel(c, ico.sun))); g.position.x = -0.012; add(g); onBottle(g, 0.0374, 0.048, 0.034);
    for (const [x, z, r] of [[0.054, 0.05, 0.5], [0.07, 0.025, -0.9], [0.04, 0.072, 2.2]] as const) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.0068, 24, 16), std({ color: c === '#ff7a00' ? c : '#ffc21a', roughness: 0.12, clearcoat: 1 })); s.scale.set(1.5, 0.95, 0.95); s.position.set(x, 0.0065, z); s.rotation.y = r; add(s); }
    void c2;
  },
  fizz(c, c2) {
    const g = new THREE.Group(); g.add(lathe([[0, 0], [0.021, 0], [0.022, 0.002], [0.022, 0.12], [0, 0.12]], white()));
    g.add(cap(0.0232, 0.02, 0.116, c)); g.add(wrapLabel(0.0223, 0.008, 0.104, bottleLabel(c, ico.drop))); g.position.x = -0.014; g.scale.setScalar(1.08); add(g); onBottle(g, 0.0223, 0.054, 0.046);
    for (const [x, y, z, a] of [[0.044, 0.004, 0.03, 0], [0.046, 0.0165, 0.02, 1.2]] as const) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.0075, 48), std({ color: c2, roughness: 0.6 })); t.position.set(x, y, z); t.rotation.x = a ? 1.15 : 0; add(t); }
  },
  sachet(c, c2) {
    const m = add(carton(0.09, 0.118, 0.045, c, c, plain(marks.disc(c, c2)))); m.rotation.y = -0.4; m.position.set(-0.022, m.position.y, -0.01); face(m, 0.09, 0.118, 0.045, 0.62, 0.9);
    const s = add(carton(0.05, 0.078, 0.004, '#e9edf3', '#e9edf3', (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = c; g.fillRect(0, h * 0.1, w, h * 0.34); g.strokeStyle = '#d5dae4'; g.lineWidth = 6; for (const y of [0.05, 0.95]) { g.setLineDash([14, 10]); g.beginPath(); g.moveTo(0, h * y); g.lineTo(w, h * y); g.stroke(); } g.setLineDash([]); g.fillStyle = c2; g.beginPath(); g.arc(w / 2, h * 0.68, w * 0.16, 0, 7); g.fill(); })); s.rotation.set(-0.12, 0.12, 0.05); s.position.set(0.05, 0.039, 0.045);
  },
  syrup(c) {
    const g = new THREE.Group();
    g.add(lathe([[0, 0], [0.031, 0], [0.034, 0.004], [0.034, 0.086], [0.031, 0.1], [0.016, 0.113], [0.0145, 0.117], [0.0145, 0.128], [0, 0.128]], std({ color: '#8c3a06', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 })));
    g.add(cap(0.0168, 0.02, 0.124, '#ffffff')); g.add(wrapLabel(0.0344, 0.01, 0.07, bottleLabel(c, ico.leaf))); add(g); onBottle(g, 0.0344, 0.045, 0.034);
  },
  drops(c) {
    const g = new THREE.Group(); g.add(lathe([[0, 0], [0.021, 0], [0.023, 0.003], [0.023, 0.052], [0.019, 0.06], [0.01, 0.064], [0.01, 0.07], [0, 0.07]], white()));
    g.add(lathe([[0.0095, 0.07], [0.008, 0.078], [0.0045, 0.098], [0.003, 0.108], [0, 0.109]], std({ color: c, roughness: 0.3, clearcoat: 0.6 }))); g.add(wrapLabel(0.0233, 0.006, 0.044, bottleLabel(c, ico.drop))); g.position.set(0.036, 0, 0.012); g.scale.setScalar(1.05); add(g);
    const m = add(carton(0.06, 0.118, 0.044, c, c, plain((q, w, h) => { q.fillStyle = c; q.fillRect(0, 0, w, h * 0.34); q.fillRect(0, h * 0.94, w, h * 0.06); q.fillStyle = '#fff'; ico.drop(q, w / 2, h * 0.17, h * 0.07); }))); m.rotation.y = -0.4; m.position.set(-0.032, m.position.y, -0.012); face(m, 0.06, 0.118, 0.044, 0.44, 0.72);
  },
  spray(c) {
    const g = new THREE.Group(); g.add(lathe([[0, 0], [0.027, 0], [0.03, 0.004], [0.03, 0.078], [0.026, 0.092], [0.013, 0.1], [0.013, 0.108], [0, 0.108]], white()));
    g.add(cap(0.015, 0.012, 0.1, c)); g.add(lathe([[0.0085, 0.112], [0.0085, 0.128], [0.006, 0.134], [0, 0.134]], std({ color: c, roughness: 0.3, clearcoat: 0.6 })));
    const nose = new THREE.Mesh(new RoundedBoxGeometry(0.038, 0.012, 0.016, 4, 0.004), std({ color: c, roughness: 0.3, clearcoat: 0.6 })); nose.position.set(-0.012, 0.136, 0); g.add(nose);
    g.add(wrapLabel(0.0304, 0.008, 0.066, bottleLabel(c, ico.drop))); add(g); onBottle(g, 0.0304, 0.041, 0.034);
  },
  inhaler(c) {
    const g = new THREE.Group(); const blue = std({ color: c, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 }), deep = std({ color: new THREE.Color(c).multiplyScalar(0.45), roughness: 0.32, clearcoat: 0.6 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.082, 0.032, 6, 0.012), blue); body.position.y = 0.062; g.add(body);
    const mouth = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.03, 0.06, 6, 0.011), blue); mouth.position.set(0, 0.015, 0.016); g.add(mouth);
    const capm = new THREE.Mesh(new RoundedBoxGeometry(0.039, 0.033, 0.022, 6, 0.01), deep); capm.position.set(0, 0.015, 0.04); g.add(capm);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.05, 40), std({ color: 0xdfe4ea, metalness: 0.95, roughness: 0.22 })); can.position.y = 0.115; g.add(can);
    g.rotation.y = -0.85; g.scale.setScalar(1.12); add(g);
  },
  wash(c) {
    const g = new THREE.Group(); g.add(lathe([[0, 0], [0.032, 0], [0.036, 0.005], [0.036, 0.105], [0.031, 0.122], [0.02, 0.13], [0, 0.13]], std({ color: '#ffffff', roughness: 0.2, clearcoat: 0.8 }))); g.add(lathe([[0, 0.13], [0.021, 0.13], [0.021, 0.152], [0.018, 0.155], [0, 0.155]], std({ color: c, roughness: 0.3, clearcoat: 0.6 })));
    g.add(wrapLabel(0.0364, 0.014, 0.084, bottleLabel(c, ico.wave))); g.scale.setScalar(0.94); add(g); onBottle(g, 0.0364, 0.055, 0.04);
  },
  cream(c, c2) {
    const g = new THREE.Group(); const r = 0.0165, h = 0.105;
    const geo = new THREE.CylinderGeometry(r, r, h, 48, 24, true); const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = (y + h / 2) / h, k = Math.pow(t, 1.7); p.setZ(i, p.getZ(i) * (1 - k * 0.94)); p.setX(i, p.getX(i) * (1 + k * 0.5)); }
    geo.computeVertexNormals();
    const body = new THREE.Mesh(geo, std({ map: tex(900, 600, (q, w, hh) => { q.fillStyle = '#fff'; q.fillRect(0, 0, w, hh); q.fillStyle = c; q.fillRect(0, hh * 0.6, w, hh * 0.4); q.fillStyle = c2; q.fillRect(0, hh * 0.52, w, hh * 0.05); }), roughness: 0.3, clearcoat: 0.6, side: THREE.DoubleSide })); body.position.y = h / 2 + 0.02; body.rotation.y = Math.PI; g.add(body);
    const crimp = new THREE.Mesh(new THREE.BoxGeometry(r * 3.06, 0.008, 0.0022), std({ color: '#dfe4ea', metalness: 0.7, roughness: 0.35 })); crimp.position.y = h + 0.023; g.add(crimp);
    g.add(lathe([[0, 0.014], [0.0105, 0.014], [0.0155, 0.022], [0, 0.022]], std({ color: '#fff', roughness: 0.3 }))); g.add(cap(0.0105, 0.016, 0, c));
    g.rotation.y = -0.2; g.scale.setScalar(1.02); g.position.set(0.042, 0, 0.012); add(g);
    const m = add(carton(0.062, 0.132, 0.036, c, c, plain((q, w, hh) => { q.fillStyle = c; q.fillRect(0, hh * 0.68, w, hh * 0.32); q.fillStyle = c2; q.beginPath(); q.arc(w / 2, hh * 0.68, w * 0.24, 0, 7); q.fill(); }))); m.rotation.y = -0.45; m.position.x = -0.032; m.position.z = -0.012; face(m, 0.062, 0.132, 0.036, 0.12, 0.42);
  },
  liquid(c) {
    const g = new THREE.Group(); g.add(lathe([[0, 0], [0.03, 0], [0.034, 0.005], [0.034, 0.1], [0.03, 0.116], [0.016, 0.128], [0.014, 0.131], [0.014, 0.14], [0, 0.14]], std({ color: '#cfe6ff', roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04 })));
    g.add(cap(0.0165, 0.016, 0.138, c)); g.add(wrapLabel(0.0344, 0.02, 0.076, bottleLabel(c, ico.wave))); g.scale.setScalar(0.98); add(g); onBottle(g, 0.0344, 0.057, 0.036);
  },
  shot(c, c2) {
    const m = add(carton(0.112, 0.074, 0.044, c, c, plain(marks.bars(c, c2)))); m.rotation.y = -0.4; m.position.set(-0.016, m.position.y, -0.016); patch = [m, 0, 0.002, -0.018, 0.0224, 0.046];
    for (const [x, z] of [[0.05, 0.03], [0.068, 0.012]] as const) { const g = new THREE.Group(); g.add(lathe([[0, 0], [0.0088, 0], [0.0095, 0.002], [0.0095, 0.032], [0.0055, 0.038], [0.0055, 0.044], [0, 0.044]], std({ color: '#d9ecff', roughness: 0.05, clearcoat: 1 }))); g.add(cap(0.0068, 0.008, 0.042, c, false)); g.add(wrapLabel(0.0097, 0.005, 0.02, (q, w, h) => { q.fillStyle = '#fff'; q.fillRect(0, 0, w, h); q.fillStyle = c; q.fillRect(0, 0, w, h * 0.35); })); g.position.set(x, 0, z); add(g); }
  },
  box(c, c2) {
    const m = add(carton(0.14, 0.072, 0.05, c, c, plain(marks.bars(c, c2)))); m.rotation.y = -0.4; const t = add(carton(0.14, 0.072, 0.05, c, c, plain(marks.bars(c, c2)))); t.rotation.y = -0.24; t.position.set(-0.003, 0.108, -0.004); patch = [t, 0, 0.012, -0.018, 0.0254, 0.066];
  },
};
const v3 = (o: THREE.Object3D, x: number, y: number, z: number) => { const p = o.localToWorld(new THREE.Vector3(x, y, z)).project(cam); return [(p.x + 1) / 2, (1 - p.y) / 2]; };
Object.assign(window, { FORMS: Object.keys(BUILD), COLORS: Object.keys(COLORS), shoot: (f: string, c: string) => {
  while (root.children.length) root.remove(root.children[0]);
  patch = null; BUILD[f](...COLORS[c]); scene.updateMatrixWorld(true); cam.updateMatrixWorld(); renderer.render(scene, cam);
  let at: number[][] | null = null;
  if (patch) { const [o, x, y0, y1, z, right] = patch; const l = right ? -right * 0.42 : -x, r = right || x; at = [v3(o, l, y0, z), v3(o, r, y0, z), v3(o, l, y1, z)]; }
  return { png: canvas.toDataURL('image/png'), at };
}, READY: true });
