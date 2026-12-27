// A big white coast guard cutter that never made it home: aground on one beach of every map, bow up the sand and stern in the
// water, rusted through, with her mast snapped and her plates torn open. Drawn in both views from the `cutter` in a map's sights.
// Built like the vessels: bow toward -Z, y up from the keel, metres. She is 127 m long, the size of the real thing.
import * as THREE from 'three';
import { rng } from '../sim/traffic.ts';
import { CUTTER, clamp } from '../sim/world.ts';
import { seat } from '../sim/shipwrecked.ts';
import type { Sight, World } from '../sim/world.ts';
import { drawing, light } from './level.ts';
import { at, cyl, limb, surf, tube } from './real/shapes.ts';
import type { P3 } from './real/shapes.ts';

const L = CUTTER.length, HALF = CUTTER.beam / 2, WL = 6.4, TOP = 16;
/** Along the ship as a share of her length from the bow, the way the picture is measured. */
const Z = (p: number) => (p - 0.5) * L;
const PAL = { white: 0xf1efe8, dark: 0x1b1f23, mast: 0x30363b, deck: 0x7c8386, rust: 0x7a4124, raw: 0x4a2c1d, red: 0xb8301f, dome: 0xd9583f, orange: 0xe58a2c, yellow: 0xd9b43a, steel: 0x9aa1a3, blue: 0x1f3f8c, wood: 0x8d7a5e };
type Put = (c: number, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) => void;
const bx = (w: number, h: number, l: number) => new THREE.BoxGeometry(w, h, l);

// ---- her lines ----
const deckY = (p: number) => 11.6 + 2.9 * Math.pow(clamp((0.42 - p) / 0.42, 0, 1), 1.6);
const keelY = (p: number) => 4.4 * Math.pow(clamp((p - 0.74) / 0.26, 0, 1), 1.5);
/** Half her width at a share of her length and a height: fine and flared at the bow, full amidships, a flat transom. */
function wide(p: number, y: number): number {
  const taper = (from: number, k: number) => Math.pow(Math.max(0, 1 - Math.pow(clamp((from - p) / from, 0, 1), k)), 0.85), k0 = keelY(p), aft = 1 - 0.1 * Math.pow(clamp((p - 0.7) / 0.3, 0, 1), 2);
  const deck = HALF * taper(0.40, 2.5) * aft, water = HALF * 0.97 * taper(0.52, 1.75) * aft;
  if (y >= WL) { const t = (y - WL) / (deckY(p) - WL); return water + (deck - water) * (0.45 * t + 0.55 * t * t); }
  return water * Math.pow(clamp((y - k0) / (WL - k0), 0, 1), 0.24 + 0.75 * Math.pow(clamp((0.5 - p) / 0.5, 0, 1), 1.5));
}
/** The stem rakes forward: low down, the bow starts further aft. */
const rake = (p: number, y: number) => Z(p) + 8.5 * Math.pow(1 - p, 9) * (1 - y / deckY(0));
/** One side of the hull, `off` metres out from the plating, with the dents of a hard landing. */
const plate = (s: number, off: number) => (u: number, v: number): P3 => {
  const p = 1 - u, y = keelY(p) + (deckY(p) - keelY(p)) * v, dent = off ? 0 : 0.16 * Math.sin(p * 61 + y * 0.9 + s) * Math.sin(p * 23 + y * 1.7) + 0.9 * Math.exp(-(((p - 0.235) * 26) ** 2) - ((y - 5) / 2.6) ** 2);
  return [s * Math.max(0, wide(p, y) + off - dent * Math.min(1, wide(p, y) / 3)), y, rake(p, y)];
};

// ---- paint and rust ----
interface Tear { p: number; y: number; w: number; h: number }
/** Where her plates are torn open, port and starboard. The letters are left readable. */
const TEARS: Tear[][] = [
  [{ p: 0.34, y: 6.0, w: 14, h: 5.4 }, { p: 0.70, y: 7.6, w: 6.5, h: 3.0 }, { p: 0.045, y: 9.4, w: 2.6, h: 1.7 }, { p: 0.87, y: 8.6, w: 3.4, h: 1.8 }],
  [{ p: 0.36, y: 6.0, w: 15, h: 5.6 }, { p: 0.74, y: 8.0, w: 5.4, h: 2.7 }, { p: 0.055, y: 9.0, w: 2.8, h: 1.7 }, { p: 0.92, y: 7.8, w: 3.0, h: 1.9 }],
];
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d')! }; };
const texture = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = light() ? 1 : 8; return t; };
/** Rust running down from a point, `w` wide and `h` long, in whatever units the canvas is set to. */
function streak(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a: number) {
  const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, `rgba(112,52,22,${a})`); q.addColorStop(0.3, `rgba(140,72,34,${a * 0.6})`); q.addColorStop(1, 'rgba(150,90,50,0)');
  g.fillStyle = q; g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y); g.lineTo(x + w * 0.2, y + h); g.lineTo(x - w * 0.2, y + h); g.fill();
}
function blotch(g: CanvasRenderingContext2D, R: () => number, x: number, y: number, rx: number, ry: number, n = 22) { g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, k = 0.62 + R() * 0.5; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k); } g.closePath(); }

/** Both sides of the hull, port above starboard, drawn in metres. Torn places are cut right through. */
function livery(): THREE.CanvasTexture {
  const W = drawing.level === 'full' ? 4096 : light() ? 1024 : 2048, { c, g } = canvas(W, W / 4), R = rng(751), k = W / L;
  for (const side of [0, 1]) {
    g.save(); g.setTransform(k, 0, 0, W / 8 / TOP, 0, (side * W) / 8); g.beginPath(); g.rect(0, 0, L, TOP); g.clip();
    // `X` runs left to right as she is seen from this side: the bow is on the left to port and on the right to starboard.
    const X = (p: number) => (side ? 1 - p : p) * L, Y = (y: number) => TOP - y, dir = side ? -1 : 1;
    g.fillStyle = '#eceae2'; g.fillRect(0, 0, L, TOP);
    // The slash: a broad red band, a gap, and a narrow blue one, leaning forward at the top, with a badge of crossed anchors.
    const band = (from: number, w: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(X(from), 0); g.lineTo(X(from) + dir * w, 0); g.lineTo(X(from) + dir * (w + 6.6), TOP); g.lineTo(X(from) + dir * 6.6, TOP); g.fill(); };
    band(0.142, 7.6, '#c4281c'); band(0.142 + 8.5 / L, 1.9, '#1d4594');
    const bxx = X(0.142) + dir * 5.4, by = Y(11.2); g.strokeStyle = '#f0ede4'; g.lineWidth = 0.3; g.beginPath(); g.ellipse(bxx, by, 1.45, 1.45, 0, 0, 6.2832); g.stroke(); g.beginPath(); g.ellipse(bxx, by, 0.62, 0.62, 0, 0, 6.2832); g.stroke(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(bxx - s * 1.0, by - 1.0); g.lineTo(bxx + s * 1.0, by + 1.0); g.stroke(); }
    const write = (t: string, p: number, y: number, h: number, w: number, lean = 0) => { g.save(); g.translate(X(p), Y(y)); g.transform(1, 0, lean, 1, 0, 0); g.font = '700 100px "Inter Variable", Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const m = g.measureText(t).width || 1; g.scale(w / m, h / 73); g.fillStyle = '#1a1c1f'; g.fillText(t, 0, 0); g.restore(); };
    write('751', 0.105, 10.1, 2.5, 5.6, -0.08); write('U.S. COAST GUARD', 0.56, 9.0, 1.55, 25);
    // Portholes and freeing ports in a row under the deck edge.
    g.fillStyle = '#22262a'; for (let p = 0.3; p < 0.97; p += 0.031) { const y = deckY(p) - 1.05; g.beginPath(); g.ellipse(X(p), Y(y), 0.17, 0.17, 0, 0, 6.2832); g.fill(); if (R() < 0.35) g.fillRect(X(p) + 0.9, Y(y - 0.5), 0.75, 0.32); }
    // Her bottom: black at the waterline, dull red below, with weed and shell where the sea has been.
    g.fillStyle = '#17191b'; g.fillRect(0, Y(WL + 0.45), L, 0.95); g.fillStyle = '#5b2a22'; g.fillRect(0, Y(WL - 0.5), L, TOP);
    for (let i = 0; i < 900; i++) { const y = WL + 0.5 - R() * R() * 5.5; g.fillStyle = ['rgba(70,82,48,.35)', 'rgba(150,146,128,.30)', 'rgba(38,30,24,.35)'][Math.floor(R() * 3)]; g.fillRect(R() * L, Y(y), 0.2 + R() * 1.3, 0.1 + R() * 0.3); }
    // Plates pressed in between the frames, as thin shadows, and the welds.
    for (let x = 0; x < L; x += 2.4) { g.fillStyle = 'rgba(60,58,54,.10)'; g.fillRect(x, 0, 0.5, TOP); g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x + 0.7, 0, 0.5, TOP); } g.fillStyle = 'rgba(70,50,36,.28)'; for (const y of [8.6, 10.6]) g.fillRect(0, Y(y), L, 0.06);
    // Rust: a wash of it, scabs where paint has gone, and long tears down from every scupper.
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(150,92,52,${0.05 + R() * 0.09})`; blotch(g, R, R() * L, Y(6 + R() * 8), 1 + R() * 5, 0.6 + R() * 2.2); g.fill(); }
    for (let i = 0; i < 340; i++) streak(g, R() * L, Y(deckY(0.5) - R() * R() * 5 + 0.4), 0.08 + R() * 0.45, 0.8 + R() * 5.5, 0.25 + R() * 0.5);
    for (let i = 0; i < 230; i++) { const x = R() * L, y = 5 + R() * 9, r = 0.1 + R() * R() * 1.0; g.fillStyle = 'rgba(104,54,28,.75)'; blotch(g, R, x, Y(y), r * 1.3, r, 12); g.fill(); g.fillStyle = 'rgba(66,34,20,.6)'; blotch(g, R, x, Y(y), r * 0.7, r * 0.5, 10); g.fill(); streak(g, x, Y(y), r * 1.4, r * 4, 0.5); }
    // Scraped to bare steel along the turn of the bilge.
    for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(150,146,140,${0.15 + R() * 0.3})`; g.fillRect(R() * L * 0.8, Y(3 + R() * 4), 2 + R() * 9, 0.05 + R() * 0.12); }
    for (const t of TEARS[side]) {
      g.fillStyle = 'rgba(58,30,18,.92)'; blotch(g, R, X(t.p), Y(t.y), t.w / 2 + 0.75, t.h / 2 + 0.6, 26); g.fill(); for (let i = 0; i < 9; i++) streak(g, X(t.p) + (R() - 0.5) * t.w, Y(t.y - t.h * 0.3), 0.3 + R() * 0.7, 2 + R() * 3, 0.7);
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; blotch(g, R, X(t.p), Y(t.y), t.w / 2, t.h / 2, 26); g.fill(); g.globalCompositeOperation = 'source-over';
    }
    g.restore();
  }
  return texture(c);
}
/** Flaking white paint, eight metres across, tinted by whatever it is laid on. */
function flaking(): THREE.CanvasTexture {
  const N = light() ? 256 : 512, { c, g } = canvas(N, N), R = rng(16); g.scale(N / 8, N / 8); g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, 8, 8);
  const all = (f: (dx: number) => void) => { for (const d of [-8, 0, 8]) f(d); };
  for (let i = 0; i < 26; i++) { const x = R() * 8, y = R() * 8, s = R(); g.fillStyle = `rgba(140,104,74,${0.05 + s * 0.08})`; all((d) => { g.beginPath(); g.ellipse(x + d, y, 0.5 + s, 0.4 + s * 0.8, 0, 0, 6.2832); g.fill(); }); }
  for (let i = 0; i < 110; i++) { const x = R() * 8, y = R() * 7, w = 0.03 + R() * 0.14, h = 0.4 + R() * 2.4, a = 0.2 + R() * 0.45; all((d) => streak(g, x + d, y, w, Math.min(h, 8 - y), a)); }
  for (let i = 0; i < 60; i++) { const x = 0.6 + R() * 6.8, y = 0.6 + R() * 6.8, r = 0.03 + R() * R() * R() * 0.42; g.fillStyle = `rgba(118,68,38,${0.35 + R() * 0.4})`; blotch(g, R, x, y, r * (0.7 + R()), r, 14); g.fill(); streak(g, x, y, r * 1.3, r * 5, 0.4); }
  const t = texture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// ---- what stands on her ----
/** Posts and two rails between two points, with a few posts gone and a few leaning. */
function rail(put: Put, R: () => number, a: P3, b: P3, gone = 0.22) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / (light() ? 5 : 2.6))), ry = Math.atan2(b[0] - a[0], b[2] - a[2]); let broken = false;
  for (let i = 0; i < n; i++) {
    const lost: boolean = R() < (broken ? 0.55 : gone); broken = lost; const u = i / n, v = (i + 0.5) / n, tip = R() < 0.15 ? (R() - 0.5) * 1.3 : 0, y = a[1] + (b[1] - a[1]) * u; put(PAL.white, at(at(bx(0.07, 1.1, 0.07), 0, 0.55, 0), a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u, 0, ry, tip)); if (lost) continue;
    for (const h of [0.58, 1.08]) put(PAL.white, at(bx(0.055, 0.055, len / n + 0.05), a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v + h, a[2] + (b[2] - a[2]) * v, 0, ry));
  }
}
/** A block of deckhouse between two heights: narrower at the top, with its front and back leaning in. */
function house(p0: number, p1: number, y0: number, y1: number, w0: number, w1: number, front = 0, back = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const up = q.getY(i) > 0, aft = q.getZ(i) > 0; q.setXYZ(i, q.getX(i) * (up ? w1 : w0), up ? y1 : y0, (aft ? Z(p1) : Z(p0)) + (up ? (aft ? -back : front) : 0)); } g.computeVertexNormals(); return g;
}
/** A four-legged lattice tower from the origin up, plated in between, square and tapering. */
function lattice(put: Put, M: THREE.Matrix4, h: number, r0: number, r1: number, bays: number) {
  const add = (c: number, g: THREE.BufferGeometry) => put(c, g.applyMatrix4(M)), r = (y: number) => r0 + (r1 - r0) * (y / h), bar = (a: P3, b: P3, t: number) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(); add(PAL.mast, bx(t, l, t).applyMatrix4(new THREE.Matrix4().compose(A.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)))); };
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (const [x, z] of C) bar([x * r0, 0, z * r0], [x * r1, h, z * r1], 0.24);
  for (let i = 0; i < bays; i++) { const y0 = (i / bays) * h, y1 = ((i + 1) / bays) * h, a = r(y0), b = r(y1); C.forEach(([x, z], k) => { const [x2, z2] = C[(k + 1) % 4]; bar([x * b, y1, z * b], [x2 * b, y1, z2 * b], 0.14); bar(i & 1 ? [x * a, y0, z * a] : [x2 * a, y0, z2 * a], i & 1 ? [x2 * b, y1, z2 * b] : [x * b, y1, z * b], 0.12); }); if (i % 3 !== 2) add(PAL.dark, at(new THREE.CylinderGeometry(b * 1.18, a * 1.18, y1 - y0, 4, 1, true).rotateY(Math.PI / 4), 0, (y0 + y1) / 2, 0)); }
}

function build(put: Put) {
  const R = rng(1789), low = light();
  // Weather decks, the transom with its stern ramp, and the dark inside that shows through the tears, with its frames.
  const deck = (a: number, b: number) => surf(26, 2, (u, v) => { const p = a + (b - a) * u, y = deckY(p) - 0.12; return [wide(p, y) * (v * 2 - 1), y, rake(p, y)]; }, true); put(PAL.deck, deck(0.004, 1));
  put(PAL.white, surf(8, 6, (u, v) => { const y = keelY(1) + (deckY(1) - keelY(1)) * v; return [wide(1, y) * (u * 2 - 1), y, Z(1)]; })); put(PAL.dark, at(bx(4.6, 4.4, 0.3), 0, 8.2, Z(1) + 0.02)); put(PAL.rust, at(at(bx(4.5, 0.25, 5), 0, 0, 2.5), 0, 6.1, Z(1), 0.62));
  for (const s of [1, -1]) { put(PAL.raw, surf(34, 5, plate(s, -1.5), s < 0)); if (!low) for (let p = 0.27; p < 0.95; p += 0.0165) for (const [y0, y1] of [[3, 6.3], [6.3, 9.8]]) { const a = wide(p, y0) - 0.75, b = wide(p, y1) - 0.75, l = Math.hypot(b - a, y1 - y0); put(PAL.rust, at(bx(1.1, l, 0.16), s * (a + b) / 2, (y0 + y1) / 2, Z(p), 0, 0, -s * Math.atan2(b - a, y1 - y0))); } if (!low) for (const y of [4.6, 7.7]) put(PAL.rust, surf(30, 1, (u, v) => { const p = 0.96 - u * 0.7; return [s * (wide(p, y) - 0.35 - v * 1.2), y, Z(p)]; }, s > 0)); }
  // Torn plates curling out from the edges of the holes.
  TEARS.forEach((l, side) => { const s = side ? 1 : -1; for (const t of l) for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + R(), p = t.p + (Math.cos(a) * t.w * 0.47) / L, y = clamp(t.y + Math.sin(a) * t.h * 0.47, 1, deckY(p) - 0.4); put(i % 3 ? PAL.rust : PAL.white, at(bx(0.07, 0.8 + R() * 1.2, 0.6 + R() * 1.1), s * (wide(p, y) + 0.3), y, Z(p), (R() - 0.5) * 1.5, 0, s * (Math.sin(a) > 0 ? -0.8 : 0.8) * (0.5 + R()))); } });

  // Deckhouse, in three steps, flush with her sides as on the real ships.
  const D = 11.6; put(PAL.white, house(0.285, 0.70, D - 0.6, 15.9, 15.9, 15.3, 2.2)); put(PAL.white, house(0.302, 0.685, 15.9, 18.9, 14.9, 14.1, 1.4)); put(PAL.deck, at(bx(15.2, 0.1, L * 0.38), 0, 15.95, Z(0.492)), at(bx(13.9, 0.1, L * 0.36), 0, 18.95, Z(0.50)));
  // The bridge: a band of raked windows all the way round under a flat grey-edged roof, and wings out to her sides.
  put(PAL.white, house(0.312, 0.402, 18.9, 20.2, 15.8, 16.2, -0.1)); put(PAL.dark, house(0.313, 0.398, 20.2, 22.1, 15.7, 16.5, -0.75)); put(PAL.steel, house(0.303, 0.408, 22.1, 22.45, 16.9, 16.9)); put(PAL.white, house(0.306, 0.404, 22.45, 22.75, 16.4, 16.0)); put(PAL.steel, house(0.306, 0.408, 18.75, 19.0, 16.6, 16.6));
  for (let i = 0; i <= 11; i++) put(PAL.white, at(bx(0.16, 2.0, 0.18), -8 + i * 1.455, 21.15, Z(0.313) - 0.42, -0.37)); for (const s of [1, -1]) for (let i = 1; i < 8; i++) put(PAL.white, at(bx(0.18, 1.95, 0.16), s * 8.06, 21.15, Z(0.313) + i * 1.36, 0, 0, -s * 0.2));
  // Two of the panes boarded up, and one row of glass gone, with a curtain of rust below.
  for (const [i, t] of [[2, 0.1], [7, -0.14]]) put(PAL.wood, at(bx(1.5, 0.5, 0.08), -7.3 + i * 1.455, 21.4, Z(0.313) - 0.62, -0.37, 0, t), at(bx(1.6, 0.45, 0.08), -7.3 + i * 1.455, 20.8, Z(0.313) - 0.42, -0.37, 0, -t)); put(PAL.rust, at(bx(2.7, 0.7, 0.05), 3.6, 19.6, Z(0.312) - 0.06));
  // On its roof: a white dome, a smaller one knocked off its stand, a searchlight, and a lamp on a pole.
  const ball = (r: number) => new THREE.SphereGeometry(r, low ? 10 : 20, low ? 7 : 14); put(PAL.white, at(ball(1.35), -3.6, 24.3, Z(0.372)), at(cyl(0.7, 0.9, 0.9, 12), -3.6, 23.1, Z(0.372)), at(ball(0.8), 4.9, 23.35, Z(0.352)), at(cyl(0.35, 0.45, 0.8, 10), 2.8, 23.1, Z(0.36))); put(PAL.raw, at(cyl(0.3, 0.45, 0.9, 8), 4.1, 23.1, Z(0.375), 0.3)); put(PAL.steel, at(cyl(0.45, 0.4, 0.7, 12), -6.2, 23.6, Z(0.335), 1.2)); put(PAL.white, at(cyl(0.07, 0.1, 5, 6), 0.6, 25.1, Z(0.335), 0.1, 0, 0.16)); put(PAL.red, at(ball(0.24), 0.2, 27.7, Z(0.335) + 0.25));
  // The dark lattice mast, raked aft. It stands to two thirds of its height; the rest has folded over and hangs down her port side.
  const foot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.12, 0, 0.05)).setPosition(0, 18.9, Z(0.432)), hAll = 15.5; lattice(put, foot, hAll, 2.0, 1.25, low ? 4 : 7); const tip = new THREE.Vector3(-1.1, hAll, 0).applyMatrix4(foot);
  const fold = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.25, 0.3, 2.35)).setPosition(tip), hang = (c: number, ...g: THREE.BufferGeometry[]) => put(c, ...g.map((q) => q.applyMatrix4(fold))), stand = (c: number, ...g: THREE.BufferGeometry[]) => put(c, ...g.map((q) => q.applyMatrix4(foot))); lattice(put, fold, 8.5, 1.15, 0.8, low ? 2 : 4);
  hang(PAL.white, at(bx(3.4, 0.25, 3.4), 0, 8.6, 0), at(bx(1.5, 1.3, 1.1), 0.3, 9.4, 0.2), at(bx(5.2, 0.3, 0.5), 0, 5.2, -1)); hang(PAL.steel, ...[-1.4, 0, 1.4].map((x) => at(cyl(0.05, 0.07, 2.8, 5), x, 10, -1.3, 0, 0, x * 0.2)));
  for (const [y, w, t] of [[5.4, 7.6, 0.1], [10.6, 9.4, -0.28]]) stand(PAL.white, at(bx(w, 0.2, 0.24), 0, y, -1.7, 0, 0, t), ...[-1, 1].map((s) => at(cyl(0.06, 0.08, 1.5, 5), s * w * 0.45, y + 0.6 + s * t * w * 0.45, -1.7)));
  stand(PAL.white, at(bx(2.2, 1.3, 1.4), 0.4, 11.9, -2.0), at(bx(1.5, 1.0, 1.0), -1.6, 7.4, -1.9), at(bx(1.1, 1.1, 0.9), 1.0, 3.4, -2.2), at(bx(2.6, 0.18, 2.0), 0.2, 11.1, -2.0)); for (const [x, y] of [[0.4, 4.4], [-0.5, 9.4], [0.3, 13.6]]) stand(PAL.steel, at(ball(0.2), x, y, -2.1));
  // Stays, parted and trailing.
  if (!low) put(PAL.dark, tube([[tip.x, tip.y, tip.z], [-3, 28, Z(0.5)], [-6.9, 19.2, Z(0.56)]], 0.045, 14), tube([[0.4, 31, Z(0.44)], [4.5, 24.4, Z(0.46)], [7.4, 16.6, Z(0.47)], [8.6, 12, Z(0.475)]], 0.045, 16), tube([[tip.x - 4, tip.y - 6, tip.z], [-9.3, 18, Z(0.43)], [-9.0, 10, Z(0.425)]], 0.045, 14));
  // Her flag, in rags, still on its halyard.
  { const fy = 27.6, fz = Z(0.468); put(PAL.steel, at(cyl(0.04, 0.05, 6, 5), 3.2, 26.4, fz, 0, 0, -0.2)); for (let i = 0; i < 7; i++) { const l = [2.3, 1.7, 2.4, 1.3, 2.0, 0.9, 1.5][i]; put(i & 1 ? PAL.white : PAL.red, at(bx(0.04, 0.2, l), 3.45, fy + 0.6 - i * 0.2, fz + l / 2, 0.12 + i * 0.03)); } put(PAL.blue, at(bx(0.06, 0.8, 0.95), 3.46, fy + 0.3, fz + 0.48, 0.12)); }

  // Funnel block with two bent exhausts, and the red dome behind it. One pipe has come down on the deck.
  put(PAL.white, house(0.475, 0.575, 18.9, 23.4, 9.6, 8.8, 0.8, 0.5)); put(PAL.deck, at(bx(8.7, 0.1, L * 0.088), 0, 23.45, Z(0.526))); for (const z of [0.492, 0.52, 0.548]) for (const s of [1, -1]) put(PAL.dark, at(bx(0.1, 1.1, 2.2), s * 4.66, 21.6, Z(z), 0, 0, s * 0.09));
  const pipe = (x: number, z: number) => limb([[x, 23.2, z], [x, 24.9, z], [x, 25.9, z + 0.6], [x, 26.2, z + 2.0]], [0.75, 0.75, 0.75, 0.78], 1, 14, 12); put(PAL.white, pipe(-1.7, Z(0.50)), at(limb([[0, 0, 0], [0, 1.7, 0], [0, 2.7, 0.6], [0, 3.0, 2.0]], [0.75, 0.75, 0.75, 0.78], 1, 14, 12), 6.1, 19.8, Z(0.52), 1.45, 0.5, 0)); put(PAL.raw, at(cyl(0.78, 0.8, 0.5, 12), 1.7, 23.6, Z(0.50)), at(cyl(0.68, 0.68, 0.1, 12), -1.7, 26.2, Z(0.50) + 2.05, 1.45)); put(PAL.dome, at(ball(1.15), 0.8, 25.1, Z(0.563)), at(cyl(0.9, 1.0, 1.1, 12), 0.8, 24, Z(0.563)));
  // Hangar, its shutters stove in, and everything bolted along the sides: doors, lockers, raft canisters.
  put(PAL.white, house(0.575, 0.70, 18.6, 21.8, 13.6, 13.0)); put(PAL.steel, house(0.572, 0.703, 21.8, 22.0, 13.9, 13.9)); const zH = Z(0.70); for (const [x, w] of [[-3.3, 5.2], [3.3, 5.2]]) { put(PAL.dark, at(bx(w, 6.6, 0.3), x, 15.2, zH + 0.02)); if (x < 0) for (let i = 0; i < 6; i++) put(PAL.steel, at(bx(w - 0.1, 0.95, 0.12), x, 18 - i * 1.0, zH + 0.25 + (i > 3 ? (i - 3) * 0.5 : 0), i > 3 ? -0.5 : 0)); else for (let i = 0; i < 3; i++) put(PAL.rust, at(bx(w - 0.4, 0.95, 0.12), x + 0.3, 17.9 - i * 0.9, zH + 0.3 + i * 0.35, -0.3 * i, 0, 0.12 * i)); }
  for (const s of [1, -1]) {
    for (const [p, y, w, h, c] of [[0.345, 14.0, 1.0, 2.0, PAL.dark], [0.42, 14.0, 1.0, 2.0, PAL.steel], [0.45, 17.3, 1.0, 1.9, PAL.dark], [0.475, 17.4, 0.6, 0.6, PAL.dark], [0.49, 17.4, 0.6, 0.6, PAL.dark], [0.625, 17.2, 1.2, 2.0, PAL.steel], [0.66, 17.0, 1.0, 1.9, PAL.dark], [0.68, 14.0, 1.0, 2.0, PAL.red]] as const) put(c, at(bx(0.14, h, w), s * (y > 16 ? 7.32 : 7.84), y, Z(p), 0, 0, s * 0.1));
    for (const [p, lost] of [[0.64, 0], [0.655, s > 0 ? 1 : 0], [0.67, 0]]) if (!lost) put(PAL.white, at(cyl(0.45, 0.45, 1.5, 12), s * 7.6, 19.6, Z(p), Math.PI / 2)); put(PAL.red, at(bx(0.16, 1.0, 0.7), s * 7.35, 17.3, Z(0.64)), at(bx(0.16, 0.8, 0.6), s * 7.85, 13.6, Z(0.60)));
    // The boat bay. To port the orange boat hangs by one fall; to starboard there are only the empty davits.
    put(PAL.dark, at(bx(0.5, 3.5, 10.5), s * 7.45, 14.0, Z(0.545)), at(bx(0.5, 1.7, 10.5), s * 7.12, 17.0, Z(0.545))); for (const p of [0.515, 0.575]) put(PAL.white, limb([[s * 7.2, 15.8, Z(p)], [s * 7.8, 18.3, Z(p)], [s * 9.6, 18.5, Z(p)]], [0.2, 0.2, 0.14], 1, 8, 6));
    if (s < 0) { const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.5, 0, -0.18)).setPosition(-9.3, 15.2, Z(0.545)), b = (c: number, g: THREE.BufferGeometry) => put(c, g.applyMatrix4(M)); b(PAL.orange, limb([[0, 0, 3.6], [0, 0, 1.5], [0, 0, -1.8], [0, 0.35, -3.9]], [1.05, 1.15, 1.05, 0.25], 0.55, 14, 12)); b(PAL.dark, at(bx(1.3, 0.5, 4.2), 0, 0.5, 0.6)); b(PAL.yellow, at(bx(0.8, 0.9, 0.9), 0, 0.95, 0.8)); put(PAL.dark, tube([[-9.5, 18.4, Z(0.515)], [-9.4, 17.3, Z(0.517)], [-9.3, 17.0, Z(0.522)]], 0.05, 6)); }
    rail(put, R, [s * 7.0, 19, Z(0.41)], [s * 7.0, 19, Z(0.47)]); rail(put, R, [s * 6.4, 22, Z(0.58)], [s * 6.4, 22, Z(0.695)]); rail(put, R, [s * 8.0, 22.75, Z(0.31)], [s * 7.8, 22.75, Z(0.40)], 0.35);
    for (const [a, b] of [[0.03, 0.09], [0.09, 0.16], [0.16, 0.22], [0.22, 0.28], [0.71, 0.80], [0.80, 0.90], [0.90, 0.985]]) { const p = (q: number): P3 => { const y = deckY(q); return [s * (wide(q, y) - 0.2), y - 0.1, rake(q, y)]; }; rail(put, R, p(a), p(b), a > 0.7 ? 0.35 : 0.2); }
  }
  rail(put, R, [-6.4, 22, Z(0.695)], [6.4, 22, Z(0.695)]); rail(put, R, [-7.6, 22.75, Z(0.31)], [7.6, 22.75, Z(0.31)], 0.4);

  // Foredeck: the gun with its barrel drooping, a breakwater, windlass, bollards, and the staff at the stem.
  const fd = deckY(0.17); put(PAL.white, at(cyl(1.9, 2.1, 0.5, 18), 0, fd + 0.2, Z(0.175)), at(house(0.5 - 2.1 / L, 0.5 + 2.1 / L, 0, 2.3, 3.4, 2.1, 1.3, 0.5), 0, fd + 0.4, Z(0.175), 0, 0.5)); put(PAL.steel, at(at(cyl(0.11, 0.17, 4.6, 8), 0, 2.3, 0), -0.7, fd + 1.7, Z(0.175) - 1.2, -1.72, 0.5)); for (const s of [1, -1]) put(PAL.white, at(bx(5.4, 0.95, 0.14), s * 2.4, deckY(0.135) + 0.4, Z(0.135), -0.25, -s * 0.42));
  put(PAL.steel, ...[1, -1].flatMap((s) => [at(cyl(0.5, 0.6, 0.9, 12), s * 1.2, deckY(0.085) + 0.4, Z(0.085)), ...[0.06, 0.24].map((p) => at(cyl(0.22, 0.25, 0.8, 8), s * (wide(p, deckY(p)) - 0.9), deckY(p) + 0.3, Z(p)))])); put(PAL.white, at(cyl(0.05, 0.08, 4.6, 6), 0, deckY(0.01) + 2.1, Z(0.012), 0.1, 0, 0.12), at(bx(3.0, 1.1, 2.4), 2.6, deckY(0.25) + 0.4, Z(0.25)), at(bx(1.6, 1.4, 1.6), -3.1, deckY(0.255) + 0.55, Z(0.255)));
  // Anchor chain run out over the bow and down.
  put(PAL.raw, tube([[-0.8, deckY(0.07), Z(0.07)], [-1.7, deckY(0.045) + 0.2, Z(0.042)], [-2.3, 10.5, Z(0.045)], [-1.9, 5, Z(0.06)], [-1.6, 0.4, Z(0.07)]], 0.17, 22)); put(PAL.raw, at(bx(0.4, 2.6, 0.5), 2.6, 9.6, Z(0.055), 0, 0, -0.3), at(bx(0.4, 0.45, 2.0), 2.3, 8.5, Z(0.055)));
  // Flight deck: a ring and lines, white frames down either side, one of them flattened, and the yellow crane fallen across the stern.
  const ry = deckY(0.8) - 0.09; put(PAL.white, at(new THREE.RingGeometry(4.4, 4.75, low ? 20 : 44).rotateX(-Math.PI / 2), 0, ry, Z(0.79)), at(bx(0.3, 0.03, 24), 0, ry, Z(0.80)), at(bx(12, 0.03, 0.3), 0, ry, Z(0.79)));
  for (const [i, p] of [0.885, 0.91, 0.935, 0.96].entries()) { const flat = i === 2; for (const s of [1, -1]) put(PAL.white, flat ? at(bx(0.22, 0.22, 3), s * 5.6, D + 0.1, Z(p) + 1.4) : at(bx(0.22, 3, 0.22), s * 5.6, D + 1.4, Z(p), 0, 0, i === 3 ? 0.18 : 0)); put(PAL.white, flat ? at(bx(11.2, 0.22, 0.22), 0.6, D + 0.15, Z(p) + 2.9, 0, 0.12) : at(bx(11.4, 0.22, 0.22), i === 3 ? -0.55 : 0, D + 2.9, Z(p))); } for (const s of [1, -1]) put(PAL.white, at(bx(0.2, 0.2, L * 0.03), s * 5.6, D + 2.9, Z(0.8975)));
  put(PAL.yellow, at(cyl(0.55, 0.7, 2.4, 12), -5.2, D + 1.1, Z(0.975)), at(at(bx(0.55, 7.5, 0.6), 0, 3.75, 0), -5.2, D + 2.2, Z(0.975), 0.1, 0, -1.25), at(at(bx(0.4, 4.6, 0.45), 0, 2.3, 0), 1.9, D + 4.5, Z(0.975) + 0.4, 0.1, 0, -2.5));
}

// ---- where she lies ----
/** Her keel follows the beach, sunk a little into it, and she has fallen over on to one bilge. */
export function lie(w: World, s: Sight): THREE.Matrix4 {
  const c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0), h = (d: number) => w.height(s.x + c * d, s.y + q * d), bow = h(L * 0.40), stern = h(-L * 0.42), pitch = clamp(Math.atan2(bow - stern, L * 0.82), 0, 0.085);
  // Deep enough in the sand that no part of her keel hangs in the air, though never so deep that she looks sunk.
  let y = Infinity; for (const d of [-0.3, -0.15, 0, 0.15, 0.3, 0.42]) y = Math.min(y, h(L * d) - Math.sin(pitch) * L * d); return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, (s.a ?? 0) - Math.PI / 2, 0.26 * (s.x > 0 ? 1 : -1), 'YXZ')).setPosition(s.x, y - 1.5, -s.y);
}
/** What came off her, scattered over the beach by her bow. */
function litter(put: Put, w: World, s: Sight) {
  // The crate its builder sits on, and his laptop on another one in front of him.
  const his = seat(w); if (his) {
    const M = new THREE.Matrix4().makeRotationY(-his.a).setPosition(his.x, his.h, -his.y), b = (c: number, g: THREE.BufferGeometry) => put(c, g.applyMatrix4(M)), low = w.height(his.x + Math.sin(his.a) * 0.95, his.y + Math.cos(his.a) * 0.95) - his.h;
    b(PAL.wood, at(bx(0.62, 0.6, 0.5), 0, 0.14, 0.04)); b(PAL.wood, at(bx(0.6, 0.6, 0.45), 0, low + 0.14, -0.95, 0, 0.08)); b(PAL.steel, at(bx(0.36, 0.02, 0.25), 0, low + 0.45, -0.93)); b(PAL.steel, at(bx(0.36, 0.25, 0.015), 0, low + 0.57, -1.09, -0.25)); b(0x3f8cff, at(bx(0.33, 0.21, 0.01), 0, low + 0.57, -1.08, -0.25));
  }
  const R = rng(Math.round(s.x + s.y)), a = s.a ?? 0; for (let i = 0; i < (light() ? 14 : 38); i++) {
    const d = L * (R() * 0.62 - 0.08), o = (R() < 0.5 ? 1 : -1) * (12 + R() * R() * 26), x = s.x + Math.cos(a) * d - Math.sin(a) * o, y = s.y + Math.sin(a) * d + Math.cos(a) * o, h = w.height(x, y); if (h < 0.25 || h > 6 || (his && Math.hypot(x - his.x, y - his.y) < 4)) continue; const k = Math.floor(R() * 7), t = R() * 6.283;
    if (k < 3) put([PAL.rust, PAL.white, PAL.raw][k], at(bx(1 + R() * 2.4, 0.08, 0.8 + R() * 1.8), x, h + 0.15, -y, (R() - 0.5) * 0.5, t, (R() - 0.5) * 0.5)); else if (k === 3) put(PAL.blue, at(cyl(0.3, 0.3, 0.9, 10), x, h + 0.22, -y, 1.5, t)); else if (k === 4) put(PAL.wood, at(bx(0.25, 0.12, 2.4 + R() * 2), x, h + 0.08, -y, 0, t)); else if (k === 5) put(PAL.orange, at(new THREE.TorusGeometry(0.38, 0.1, 6, 14), x, h + 0.12, -y, 1.4, t)); else put(PAL.white, at(cyl(0.45, 0.45, 1.5, 12), x, h + 0.35, -y, 1.5, t));
  }
}

/** Paint for the hull and for everything else. Each view makes its own kind of material from these. */
export type Painter = (o: { map: THREE.Texture; vertexColors?: boolean; alphaTest?: number; side?: THREE.Side }) => THREE.Material;
export function cutters(w: World, paint: Painter): THREE.Group {
  const out = new THREE.Group(), all = (w.meta.sights ?? []).filter((s) => s.k === 'cutter'); if (!all.length) return out;
  const skin = paint({ map: livery(), alphaTest: 0.5, side: THREE.DoubleSide }), worn = paint({ map: flaking(), vertexColors: true, side: THREE.DoubleSide });
  for (const s of all) {
    const M = lie(w, s), parts: { c: number; g: THREE.BufferGeometry }[] = [], put: Put = (c, ...g) => { for (const q of g.flat()) parts.push({ c, g: q.index ? q.toNonIndexed() : q }); };
    build(put); const ship = parts.length; litter(put, w, s);
    // One mesh for all of it. The flaking paint is laid on from the nearest side, so that rust always runs down.
    const n = parts.reduce((k, q) => k + q.g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), T = new Float32Array(n * 2), col = new THREE.Color(); let o = 0;
    parts.forEach(({ c, g }, k) => {
      const p = g.attributes.position, m = g.attributes.normal; col.set(c); for (let i = 0; i < p.count; i += 3) { const ax = Math.abs(m.getX(i) + m.getX(i + 1) + m.getX(i + 2)), ay = Math.abs(m.getY(i) + m.getY(i + 1) + m.getY(i + 2)), az = Math.abs(m.getZ(i) + m.getZ(i + 1) + m.getZ(i + 2)); for (let j = i; j < i + 3; j++) { const [u, v] = ay > ax && ay > az ? [p.getX(j), p.getZ(j)] : ax > az ? [p.getZ(j), p.getY(j)] : [p.getX(j) + 3, p.getY(j)]; T[(o + j) * 2] = u / 8 + (k % 5) * 0.17; T[(o + j) * 2 + 1] = v / 8; } }
      if (k < ship) g.applyMatrix4(M); P.set(p.array, o * 3); N.set(m.array, o * 3); for (let j = o; j < o + p.count; j++) { C[j * 3] = col.r; C[j * 3 + 1] = col.g; C[j * 3 + 2] = col.b; } o += p.count; g.dispose();
    });
    const rest = new THREE.BufferGeometry(); for (const [k, a, d] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['uv', T, 2]] as const) rest.setAttribute(k, new THREE.BufferAttribute(a, d));
    const sides = [-1, 1].map((q) => { const g = surf(90, 12, plate(q, 0), q < 0), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const f = p.getZ(i) / L + 0.5; uv.setXY(i, q < 0 ? f : 1 - f, 1 - (TOP - p.getY(i)) / TOP / 2 - (q < 0 ? 0 : 0.5)); } return new THREE.Mesh(g.applyMatrix4(M), skin); });
    for (const m of [...sides, new THREE.Mesh(rest, worn)]) { m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.geometry.computeBoundingSphere(); out.add(m); }
  }
  return out;
}
