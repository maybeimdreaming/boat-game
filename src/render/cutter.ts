// A big white coast guard cutter that never made it home: aground on one beach of every map, bow up the sand and stern in the
// water, rusted through, with her mast snapped and her plates torn open. Drawn in both views from the `cutter` in a map's sights.
// Built like the vessels: bow toward -Z, y up from the keel, metres. She is 127 m long, the size of the real thing.
import * as THREE from 'three';
import { rng } from '../sim/traffic.ts';
import { CUTTER, clamp } from '../sim/world.ts';
import { seat } from '../sim/shipwrecked.ts';
import type { Sight, World } from '../sim/world.ts';
import { drawing, light } from './level.ts';
import { next } from './look.ts';
import { air } from './real/air.ts';
import { at, cyl, limb, surf, tube } from './real/shapes.ts';
import type { P3 } from './real/shapes.ts';
import { dress, sheet } from './real/surfaces.ts';

const L = CUTTER.length, HALF = CUTTER.beam / 2, WL = 6.4, TOP = 16;
/** Along the ship as a share of her length from the bow, the way the picture is measured. */
const Z = (p: number) => (p - 0.5) * L;
const PAL = { white: 0xf1efe8, dark: 0x1b1f23, mast: 0x30363b, deck: 0x7c8386, rust: 0x7a4124, raw: 0x4a2c1d, red: 0xb8301f, dome: 0xd9583f, orange: 0xe58a2c, yellow: 0xd9b43a, steel: 0x9aa1a3, blue: 0x1f3f8c, wood: 0x8d7a5e, glass: 0x1c2b33 };
type Mat = 'paint' | 'rust' | 'dark' | 'glass' | 'wood';
type Put = (c: number, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) => void;
type PutM = (m: Mat, c: number, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) => void;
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
function livery(rich = false): THREE.CanvasTexture {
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
    g.fillStyle = '#22262a'; for (let p = 0.3; p < 0.97; p += 0.031) {
      const y = deckY(p) - 1.05, px = X(p);
      g.beginPath(); g.ellipse(px, Y(y), 0.17, 0.17, 0, 0, 6.2832); g.fill();
      if (rich) {
        g.strokeStyle = 'rgba(72,42,24,.75)'; g.lineWidth = 0.07; g.stroke();
        streak(g, px, Y(y - 0.14), 0.24 + R() * 0.22, 1.8 + R() * 3.8, 0.45 + R() * 0.35);
        streak(g, px + (R() - 0.5) * 0.18, Y(y - 0.16), 0.11, 2.6 + R() * 4.2, 0.55);
      }
      if (R() < 0.35) {
        g.fillStyle = '#22262a'; g.fillRect(px + 0.9, Y(y - 0.5), 0.75, 0.32);
        if (rich) streak(g, px + 1.25, Y(y - 0.8), 0.85, 2.2 + R() * 3.5, 0.45 + R() * 0.3);
      }
      g.fillStyle = '#22262a';
    }
    // Her bottom: black at the waterline, dull red below, with weed and shell where the sea has been.
    g.fillStyle = '#17191b'; g.fillRect(0, Y(WL + 0.45), L, 0.95); g.fillStyle = '#5b2a22'; g.fillRect(0, Y(WL - 0.5), L, TOP);
    for (let i = 0; i < 900; i++) { const y = WL + 0.5 - R() * R() * 5.5; g.fillStyle = ['rgba(70,82,48,.35)', 'rgba(150,146,128,.30)', 'rgba(38,30,24,.35)'][Math.floor(R() * 3)]; g.fillRect(R() * L, Y(y), 0.2 + R() * 1.3, 0.1 + R() * 0.3); }
    // Plates pressed in between the frames, as thin shadows, and the welds.
    for (let x = 0; x < L; x += 2.4) { g.fillStyle = 'rgba(60,58,54,.10)'; g.fillRect(x, 0, 0.5, TOP); g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x + 0.7, 0, 0.5, TOP); } g.fillStyle = 'rgba(70,50,36,.28)'; for (const y of [8.6, 10.6]) g.fillRect(0, Y(y), L, 0.06);
    // Rust: a wash of it, scabs where paint has gone, and long tears down from every scupper.
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(150,92,52,${0.05 + R() * 0.09})`; blotch(g, R, R() * L, Y(6 + R() * 8), 1 + R() * 5, 0.6 + R() * 2.2); g.fill(); }
    for (let i = 0; i < 340; i++) streak(g, R() * L, Y(deckY(0.5) - R() * R() * 5 + 0.4), 0.08 + R() * 0.45, 0.8 + R() * 5.5, 0.25 + R() * 0.5);
    for (let i = 0; i < 230; i++) { const x = R() * L, y = 5 + R() * 9, r = 0.1 + R() * R() * 1.0; g.fillStyle = 'rgba(104,54,28,.75)'; blotch(g, R, x, Y(y), r * 1.3, r, 12); g.fill(); g.fillStyle = 'rgba(66,34,20,.6)'; blotch(g, R, x, Y(y), r * 0.7, r * 0.5, 10); g.fill(); streak(g, x, Y(y), r * 1.4, r * 4, 0.5); }
    if (rich) {
      // Hawsepipe opening at the bow with heavy vertical rust curtain streaming down to the waterline.
      const hx = X(0.052), hy = deckY(0.052) - 1.55;
      g.fillStyle = 'rgba(32,18,12,.92)'; g.beginPath(); g.ellipse(hx, Y(hy), 0.72, 0.95, 0, 0, 6.2832); g.fill();
      g.strokeStyle = 'rgba(84,42,22,.85)'; g.lineWidth = 0.18; g.stroke();
      for (let i = 0; i < 11; i++) streak(g, hx + (R() - 0.5) * 1.25, Y(hy - 0.4), 0.26 + R() * 0.52, 4.5 + R() * 5.8, 0.55 + R() * 0.35);
      // Deck-edge scupper weepers and welded strake seam rust.
      for (let p = 0.03; p < 0.98; p += 0.022) { const sy = deckY(p) - 0.22; streak(g, X(p), Y(sy), 0.12 + R() * 0.28, 1.4 + R() * 4.4, 0.35 + R() * 0.38); }
      for (const wy of [8.6, 10.6]) for (let i = 0; i < 42; i++) { const wx = R() * L; streak(g, wx, Y(wy), 0.1 + R() * 0.35, 0.5 + R() * 2.2, 0.3 + R() * 0.35); }
      // Peeled white paint patches revealing red-oxide/ochre primer and dark corroded iron beneath (leaving hull numbers/text legible).
      for (let i = 0; i < 88; i++) {
        const p = 0.03 + R() * 0.94, y = 6.2 + R() * (deckY(p) - 6.8);
        if ((p > 0.075 && p < 0.135 && y > 9.1 && y < 12.6) || (p > 0.44 && p < 0.68 && y > 8.1 && y < 10.8)) continue;
        const x = X(p), r = 0.28 + R() * R() * 1.15;
        g.fillStyle = 'rgba(42,36,32,.48)'; blotch(g, R, x + 0.05, Y(y - 0.05), r * 1.38, r * 0.88, 14); g.fill();
        g.fillStyle = R() < 0.55 ? 'rgba(162,74,42,.82)' : 'rgba(176,124,68,.76)'; blotch(g, R, x, Y(y), r * 1.24, r * 0.78, 14); g.fill();
        g.fillStyle = 'rgba(54,28,17,.90)'; blotch(g, R, x + (R() - 0.5) * r * 0.25, Y(y), r * 0.82, r * 0.52, 12); g.fill();
        g.fillStyle = 'rgba(30,18,13,.85)'; blotch(g, R, x, Y(y - r * 0.08), r * 0.42, r * 0.28, 10); g.fill();
        streak(g, x, Y(y - r * 0.25), r * 1.35, 1.4 + r * 3.8, 0.52);
      }
      // Intense waterline corrosion band and grounded algae / barnacle tide line.
      for (let i = 0; i < 160; i++) {
        const x = R() * L, y = WL + (R() - 0.45) * 1.1, r = 0.18 + R() * 0.85;
        g.fillStyle = 'rgba(116,52,24,.68)'; blotch(g, R, x, Y(y), r * 1.6, r * 0.55, 12); g.fill();
        streak(g, x, Y(y), r * 0.9, 1.0 + R() * 2.4, 0.45);
      }
      for (let i = 0; i < 650; i++) {
        const x = R() * L, y = WL + 0.45 - R() * R() * 3.2;
        g.fillStyle = i % 3 ? 'rgba(38,54,24,.58)' : 'rgba(178,172,154,.48)';
        g.fillRect(x, Y(y), 0.12 + R() * 0.95, 0.08 + R() * 0.26);
      }
    }
    // Scraped to bare steel along the turn of the bilge.
    for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(150,146,140,${0.15 + R() * 0.3})`; g.fillRect(R() * L * 0.8, Y(3 + R() * 4), 2 + R() * 9, 0.05 + R() * 0.12); }
    for (const t of TEARS[side]) {
      if (rich) { g.fillStyle = 'rgba(154,72,38,.78)'; blotch(g, R, X(t.p), Y(t.y), t.w / 2 + 1.35, t.h / 2 + 1.05, 28); g.fill(); }
      g.fillStyle = 'rgba(58,30,18,.92)'; blotch(g, R, X(t.p), Y(t.y), t.w / 2 + 0.75, t.h / 2 + 0.6, 26); g.fill();
      for (let i = 0; i < (rich ? 16 : 9); i++) streak(g, X(t.p) + (R() - 0.5) * t.w, Y(t.y - t.h * 0.3), 0.3 + R() * 0.75, 2 + R() * (rich ? 4.5 : 3), 0.72);
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; blotch(g, R, X(t.p), Y(t.y), t.w / 2, t.h / 2, 26); g.fill(); g.globalCompositeOperation = 'source-over';
    }
    g.restore();
  }
  return texture(c);
}
/** Flaking white paint, eight metres across, tinted by whatever it is laid on. */
function flaking(rich = false): THREE.CanvasTexture {
  const N = light() ? 256 : 512, { c, g } = canvas(N, N), R = rng(16); g.scale(N / 8, N / 8); g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, 8, 8);
  const all = (f: (dx: number) => void) => { for (const d of [-8, 0, 8]) f(d); };
  for (let i = 0; i < 26; i++) { const x = R() * 8, y = R() * 8, s = R(); g.fillStyle = `rgba(140,104,74,${0.05 + s * 0.08})`; all((d) => { g.beginPath(); g.ellipse(x + d, y, 0.5 + s, 0.4 + s * 0.8, 0, 0, 6.2832); g.fill(); }); }
  for (let i = 0; i < (rich ? 150 : 110); i++) { const x = R() * 8, y = R() * 7, w = 0.03 + R() * 0.14, h = 0.4 + R() * 2.4, a = 0.2 + R() * 0.45; all((d) => streak(g, x + d, y, w, Math.min(h, 8 - y), a)); }
  for (let i = 0; i < (rich ? 82 : 60); i++) {
    const x = 0.6 + R() * 6.8, y = 0.6 + R() * 6.8, r = 0.03 + R() * R() * R() * 0.42;
    if (rich) { g.fillStyle = 'rgba(164,84,48,.55)'; blotch(g, R, x, y, r * (1.0 + R()), r * 1.25, 14); g.fill(); }
    g.fillStyle = `rgba(118,68,38,${0.35 + R() * 0.4})`; blotch(g, R, x, y, r * (0.7 + R()), r, 14); g.fill(); streak(g, x, y, r * 1.3, r * 5, 0.4);
  }
  const t = texture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// ---- what stands on her ----
/** Posts and two rails between two points, with a few posts gone and a few leaning. */
function rail(put: Put, R: () => number, a: P3, b: P3, gone = 0.22, rich = false, putM?: PutM) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / (light() ? 5 : 2.6))), ry = Math.atan2(b[0] - a[0], b[2] - a[2]); let broken = false;
  for (let i = 0; i < n; i++) {
    const lost: boolean = R() < (broken ? 0.55 : gone); broken = lost; const u = i / n, v = (i + 0.5) / n, tip = R() < (rich ? 0.28 : 0.15) ? (R() - 0.5) * 1.3 : 0, y = a[1] + (b[1] - a[1]) * u;
    const px = a[0] + (b[0] - a[0]) * u, pz = a[2] + (b[2] - a[2]) * u;
    const postCol = rich && R() < 0.45 ? (R() < 0.5 ? PAL.rust : PAL.raw) : PAL.white;
    if (rich && putM) {
      putM(postCol === PAL.white ? 'paint' : 'rust', postCol, at(at(bx(0.075, 1.1, 0.075), 0, 0.55, 0), px, y, pz, (R() - 0.5) * (tip ? 0.45 : 0.08), ry, tip));
      putM('rust', PAL.raw, at(bx(0.16, 0.04, 0.16), px, y + 0.02, pz, 0, ry));
    } else {
      put(PAL.white, at(at(bx(0.07, 1.1, 0.07), 0, 0.55, 0), px, y, pz, 0, ry, tip));
    }
    if (lost) {
      if (rich && putM && R() < 0.35) putM('rust', PAL.rust, at(at(bx(0.055, 0.055, len / n * 0.72), 0, 0, len / n * 0.36), px, y + 0.95, pz, 0.55 + R() * 0.55, ry + (R() - 0.5) * 0.35));
      continue;
    }
    const rx = a[0] + (b[0] - a[0]) * v, ry0 = a[1] + (b[1] - a[1]) * v, rz = a[2] + (b[2] - a[2]) * v;
    for (const h of [0.58, 1.08]) {
      if (rich && putM) {
        const rc = R() < 0.38 ? PAL.rust : PAL.white, sag = tip ? (R() - 0.5) * 0.14 : 0;
        putM(rc === PAL.white ? 'paint' : 'rust', rc, at(bx(0.055, 0.055, len / n + 0.05), rx, ry0 + h - Math.abs(sag) * 0.3, rz, sag, ry));
      } else {
        put(PAL.white, at(bx(0.055, 0.055, len / n + 0.05), rx, ry0 + h, rz, 0, ry));
      }
    }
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

// ---- B-03d close-up craft helpers (only called when next() && !light()) ----
/** Jagged curled steel plate shard bent outward from a hull breach. */
function tornPlate(w: number, h: number, curl: number, side: number, R: () => number): THREE.BufferGeometry {
  const k0 = 0.28 + R() * 0.42, k1 = (R() - 0.5) * 0.35, tw = (R() - 0.5) * 0.35;
  return surf(2, 3, (u, v) => {
    const tap = 1 - v * (1 - k0), x = side * (curl * v * v + tw * (u - 0.5) * v);
    const y = (u - 0.5) * w * tap + k1 * v * w, z = v * h;
    return [x, y, z];
  }, side < 0);
}
/** One heavy oval anchor chain link. */
const chainLink = (r = 0.19) => { const g = new THREE.TorusGeometry(r, r * 0.28, 5, 8); g.scale(1, 1.38, 1); return g; };
/** Rusted stockless anchor (shank, crown, twin angled flukes, shackle). */
function anchorGeo(scale = 1): THREE.BufferGeometry[] {
  const s = scale;
  return [
    at(bx(0.24 * s, 2.5 * s, 0.24 * s), 0, 1.25 * s, 0),
    at(bx(0.36 * s, 0.45 * s, 1.55 * s), 0, 0.18 * s, 0),
    at(bx(0.18 * s, 1.35 * s, 0.52 * s), 0, 0.72 * s, 0.78 * s, 0.42),
    at(bx(0.18 * s, 1.35 * s, 0.52 * s), 0, 0.72 * s, -0.78 * s, -0.42),
    at(new THREE.TorusGeometry(0.24 * s, 0.06 * s, 5, 10), 0, 2.55 * s, 0),
  ];
}
/** Raised coamed watertight deck hatch with dog-wheel; optionally propped ajar. */
function deckHatch(putM: PutM, x: number, y: number, z: number, w: number, l: number, ajar = 0) {
  putM('rust', PAL.raw, at(bx(w, 0.34, l), x, y + 0.17, z));
  putM('dark', PAL.dark, at(bx(w - 0.18, 0.06, l - 0.18), x, y + 0.33, z));
  const lid = at(bx(w + 0.08, 0.09, l + 0.08), 0, 0.04, l / 2);
  const wheel = at(new THREE.TorusGeometry(0.2, 0.032, 5, 10).rotateX(Math.PI / 2), 0, 0.16, l * 0.55);
  const bar = at(bx(0.38, 0.035, 0.035), 0, 0.16, l * 0.55);
  const H = new THREE.Matrix4().makeRotationX(-ajar).setPosition(x, y + 0.34, z - l / 2);
  putM('paint', PAL.white, lid.applyMatrix4(H));
  putM('rust', PAL.rust, wheel.applyMatrix4(H), bar.applyMatrix4(H));
  for (const s of [-0.32, 0.32]) putM('rust', PAL.raw, at(bx(0.12, 0.12, 0.16), x + s * w, y + 0.35, z - l / 2));
}
/** Twin-bitt rusted mooring bollard on a steel baseplate. */
function bollard(putM: PutM, x: number, y: number, z: number, ry = 0) {
  const M = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
  const add = (c: number, ...g: THREE.BufferGeometry[]) => putM('rust', c, ...g.map((q) => q.applyMatrix4(M)));
  add(PAL.raw, at(bx(0.46, 0.09, 1.15), 0, 0.045, 0));
  for (const s of [-0.34, 0.34]) add(PAL.rust, at(cyl(0.15, 0.17, 0.62, 8), 0, 0.36, s), at(cyl(0.2, 0.16, 0.09, 8), 0, 0.69, s));
}

function build(put: Put, rich = false, putM?: PutM) {
  const R = rng(1789), low = light(), pm: PutM = putM ?? ((_, c, ...g) => put(c, ...g));
  // Weather decks, the transom with its stern ramp, and the dark inside that shows through the tears, with its frames.
  const deck = (a: number, b: number) => surf(26, 2, (u, v) => { const p = a + (b - a) * u, y = deckY(p) - 0.12; return [wide(p, y) * (v * 2 - 1), y, rake(p, y)]; }, true); put(PAL.deck, deck(0.004, 1));
  put(PAL.white, surf(8, 6, (u, v) => { const y = keelY(1) + (deckY(1) - keelY(1)) * v; return [wide(1, y) * (u * 2 - 1), y, Z(1)]; })); put(PAL.dark, at(bx(4.6, 4.4, 0.3), 0, 8.2, Z(1) + 0.02)); put(PAL.rust, at(at(bx(4.5, 0.25, 5), 0, 0, 2.5), 0, 6.1, Z(1), 0.62));
  for (const s of [1, -1]) {
    put(PAL.raw, surf(34, 5, plate(s, -1.5), s < 0));
    if (!low) for (let p = 0.27; p < 0.95; p += 0.0165) for (const [y0, y1] of [[3, 6.3], [6.3, 9.8]]) {
      const a = wide(p, y0) - 0.75, b = wide(p, y1) - 0.75, l = Math.hypot(b - a, y1 - y0);
      put(PAL.rust, at(bx(1.1, l, 0.16), s * (a + b) / 2, (y0 + y1) / 2, Z(p), 0, 0, -s * Math.atan2(b - a, y1 - y0)));
      if (rich) pm('rust', PAL.raw, at(bx(0.22, l, 0.34), s * ((a + b) / 2 - 0.52), (y0 + y1) / 2, Z(p), 0, 0, -s * Math.atan2(b - a, y1 - y0)));
    }
    if (!low) for (const y of [4.6, 7.7]) put(PAL.rust, surf(30, 1, (u, v) => { const p = 0.96 - u * 0.7; return [s * (wide(p, y) - 0.35 - v * 1.2), y, Z(p)]; }, s > 0));
  }
  // Torn plates curling out from the edges of the holes.
  if (rich) {
    TEARS.forEach((l, side) => {
      const s = side ? 1 : -1;
      for (const t of l) {
        const count = t.w > 10 ? 16 : 9;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * 6.283 + (R() - 0.5) * 0.3, p = t.p + (Math.cos(a) * t.w * 0.48) / L, y = clamp(t.y + Math.sin(a) * t.h * 0.48, 1.2, deckY(p) - 0.35);
          const shard = tornPlate(0.65 + R() * 1.15, 0.7 + R() * 1.25, 0.35 + R() * 0.7, s, R);
          const c = i % 3 === 0 ? PAL.white : i % 3 === 1 ? PAL.rust : PAL.raw;
          pm(c === PAL.white ? 'paint' : 'rust', c, at(shard, s * (wide(p, y) - 0.05), y, Z(p), a + (R() - 0.5) * 0.6, (R() - 0.5) * 0.45, 0));
        }
        // Inside the big amidships breaches: torn 'tween-deck shelf, snapped ribs, dark bulkhead & rusted pipes.
        if (t.w > 10) {
          const p0 = t.p - (t.w * 0.42) / L, p1 = t.p + (t.w * 0.42) / L;
          pm('rust', PAL.raw, surf(10, 2, (u, v) => { const p = p0 + (p1 - p0) * u, jag = v > 0.7 ? (Math.sin(u * 29 + side) * 0.38) : 0; return [s * (wide(p, 6.25) - 1.55 + v * 1.15 + jag), 6.25 - v * 0.25 * Math.abs(Math.sin(u * 13)), Z(p)]; }, s > 0));
          for (let k = 0; k < 5; k++) {
            const p = p0 + ((k + 0.5) / 5) * (p1 - p0), y = t.y + (k % 2 ? 0.9 : -1.1);
            pm('rust', PAL.rust, at(bx(0.24, 1.6 + R() * 0.9, 0.18), s * (wide(p, y) - 0.45), y, Z(p), (R() - 0.5) * 0.4, 0, s * (0.25 + R() * 0.4)));
          }
          for (const zp of [p0 + 0.015, p1 - 0.015]) pm('dark', PAL.dark, at(bx(2.2, 5.8, 0.2), s * (wide(zp, t.y) - 1.8), t.y, Z(zp)));
          for (const yp of [4.2, 5.5, 7.2]) pm('rust', PAL.raw, at(cyl(0.09, 0.09, t.w * 0.85, 6).rotateX(Math.PI / 2), s * (wide(t.p, yp) - 1.2), yp, Z(t.p)));
        }
      }
    });
    // Dented and buckled steel bulwarks along foredeck and flight deck edges.
    for (const s of [1, -1]) for (const [p0, p1] of [[0.025, 0.285], [0.705, 0.985]]) {
      pm('paint', PAL.white, surf(16, 1, (u, v) => {
        const p = p0 + (p1 - p0) * u, y0 = deckY(p) - 0.12;
        const kink = 0.24 * Math.exp(-(((p - 0.14) * 32) ** 2)) + 0.32 * Math.exp(-(((p - 0.84) * 28) ** 2)) + 0.05 * Math.sin(p * 85 + s);
        return [s * (wide(p, y0) - 0.04 - kink * v), y0 + v * 0.46, rake(p, y0)];
      }, s < 0));
      pm('rust', PAL.rust, surf(16, 1, (u, v) => {
        const p = p0 + (p1 - p0) * u, y0 = deckY(p) + 0.34;
        const kink = 0.24 * Math.exp(-(((p - 0.14) * 32) ** 2)) + 0.32 * Math.exp(-(((p - 0.84) * 28) ** 2)) + 0.05 * Math.sin(p * 85 + s);
        return [s * (wide(p, y0) - 0.02 - kink - v * 0.14), y0, rake(p, y0)];
      }, s > 0));
    }
  } else {
    TEARS.forEach((l, side) => { const s = side ? 1 : -1; for (const t of l) for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + R(), p = t.p + (Math.cos(a) * t.w * 0.47) / L, y = clamp(t.y + Math.sin(a) * t.h * 0.47, 1, deckY(p) - 0.4); put(i % 3 ? PAL.rust : PAL.white, at(bx(0.07, 0.8 + R() * 1.2, 0.6 + R() * 1.1), s * (wide(p, y) + 0.3), y, Z(p), (R() - 0.5) * 1.5, 0, s * (Math.sin(a) > 0 ? -0.8 : 0.8) * (0.5 + R()))); } });
  }

  // Deckhouse, in three steps, flush with her sides as on the real ships.
  const D = 11.6; put(PAL.white, house(0.285, 0.70, D - 0.6, 15.9, 15.9, 15.3, 2.2)); put(PAL.white, house(0.302, 0.685, 15.9, 18.9, 14.9, 14.1, 1.4)); put(PAL.deck, at(bx(15.2, 0.1, L * 0.38), 0, 15.95, Z(0.492)), at(bx(13.9, 0.1, L * 0.36), 0, 18.95, Z(0.50)));
  // The bridge: a band of raked windows all the way round under a flat grey-edged roof, and wings out to her sides.
  put(PAL.white, house(0.312, 0.402, 18.9, 20.2, 15.8, 16.2, -0.1));
  put(PAL.dark, house(rich ? 0.317 : 0.313, 0.398, 20.2, 22.1, rich ? 14.9 : 15.7, rich ? 15.7 : 16.5, -0.75));
  put(PAL.steel, house(0.303, 0.408, 22.1, 22.45, 16.9, 16.9)); put(PAL.white, house(0.306, 0.404, 22.45, 22.75, 16.4, 16.0)); put(PAL.steel, house(0.306, 0.408, 18.75, 19.0, 16.6, 16.6));
  for (let i = 0; i <= 11; i++) put(PAL.white, at(bx(0.16, 2.0, 0.18), -8 + i * 1.455, 21.15, Z(0.313) - 0.42, -0.37)); for (const s of [1, -1]) for (let i = 1; i < 8; i++) put(PAL.white, at(bx(0.18, 1.95, 0.16), s * 8.06, 21.15, Z(0.313) + i * 1.36, 0, 0, -s * 0.2));
  if (rich) {
    // Individual weathered bridge window panes: intact reflective glass, cracked panes, and missing panes showing dark bridge console inside.
    pm('dark', 0x262a2e, at(bx(9.2, 1.0, 1.1), 0, 20.6, Z(0.313) + 1.3), at(cyl(0.45, 0.45, 0.08, 10).rotateX(Math.PI / 2), 0, 21.25, Z(0.313) + 1.1));
    const frontMissing = new Set([3, 8]), frontCracked = new Set([1, 5, 9]);
    for (let i = 0; i < 11; i++) {
      const wx = -7.27 + i * 1.455, wz = Z(0.313) - 0.4;
      if (frontMissing.has(i)) {
        // Jagged glass corner shards left in the empty frame.
        pm('glass', PAL.glass, at(bx(0.32, 0.28, 0.03), wx - 0.52, 21.85, wz - 0.24, -0.37, 0, 0.28), at(bx(0.28, 0.24, 0.03), wx + 0.54, 20.42, wz + 0.26, -0.37, 0, -0.35));
      } else {
        pm('glass', i % 2 ? 0x192831 : 0x21333d, at(bx(1.32, 1.88, 0.04), wx, 21.15, wz, -0.37));
        if (frontCracked.has(i)) pm('rust', PAL.steel, at(bx(0.03, 1.55, 0.06), wx - 0.1, 21.15, wz - 0.03, -0.37, 0, 0.52), at(bx(0.025, 0.85, 0.06), wx + 0.18, 21.35, wz - 0.1, -0.37, 0, -0.68));
      }
    }
    for (const s of [1, -1]) for (let i = 0; i < 7; i++) {
      const wz = Z(0.313) + (i + 0.5) * 1.36;
      if (s < 0 && i === 4) { pm('glass', PAL.glass, at(bx(0.03, 0.3, 0.28), s * 8.02, 21.8, wz - 0.45, 0, 0, -s * 0.2)); continue; }
      pm('glass', i % 2 ? 0x1a2932 : 0x233540, at(bx(0.04, 1.85, 1.24), s * 8.02, 21.15, wz, 0, 0, -s * 0.2));
      if (i === 2 || i === 5) pm('rust', PAL.steel, at(bx(0.06, 1.3, 0.03), s * 8.04, 21.15, wz, 0.48, 0, -s * 0.2));
    }
    // Bridge wing signal-lamp stands, rusted brow visor drip lip, and bridge-front ladder.
    for (const s of [1, -1]) pm('rust', PAL.raw, at(cyl(0.14, 0.18, 1.05, 8), s * 7.8, 23.25, Z(0.345)), at(cyl(0.24, 0.22, 0.32, 8), s * 7.8, 23.85, Z(0.345), 0.4, s * 0.5));
    pm('rust', PAL.rust, at(bx(16.8, 0.12, 0.22), 0, 22.08, Z(0.303) - 0.14));
  }
  // Two of the panes boarded up, and one row of glass gone, with a curtain of rust below.
  for (const [i, t] of [[2, 0.1], [7, -0.14]]) put(PAL.wood, at(bx(1.5, 0.5, 0.08), -7.3 + i * 1.455, 21.4, Z(0.313) - 0.62, -0.37, 0, t), at(bx(1.6, 0.45, 0.08), -7.3 + i * 1.455, 20.8, Z(0.313) - 0.42, -0.37, 0, -t)); put(PAL.rust, at(bx(2.7, 0.7, 0.05), 3.6, 19.6, Z(0.312) - 0.06));
  // On its roof: a white dome, a smaller one knocked off its stand, a searchlight, and a lamp on a pole.
  const ball = (r: number) => new THREE.SphereGeometry(r, low ? 10 : 20, low ? 7 : 14); put(PAL.white, at(ball(1.35), -3.6, 24.3, Z(0.372)), at(cyl(0.7, 0.9, 0.9, 12), -3.6, 23.1, Z(0.372)), at(ball(0.8), 4.9, 23.35, Z(0.352)), at(cyl(0.35, 0.45, 0.8, 10), 2.8, 23.1, Z(0.36))); put(PAL.raw, at(cyl(0.3, 0.45, 0.9, 8), 4.1, 23.1, Z(0.375), 0.3)); put(PAL.steel, at(cyl(0.45, 0.4, 0.7, 12), -6.2, 23.6, Z(0.335), 1.2)); put(PAL.white, at(cyl(0.07, 0.1, 5, 6), 0.6, 25.1, Z(0.335), 0.1, 0, 0.16)); put(PAL.red, at(ball(0.24), 0.2, 27.7, Z(0.335) + 0.25));
  // The dark lattice mast, raked aft. It stands to two thirds of its height; the rest has folded over and hangs down her port side.
  const foot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.12, 0, rich ? 0.095 : 0.05)).setPosition(0, 18.9, Z(0.432)), hAll = 15.5; lattice(put, foot, hAll, 2.0, 1.25, low ? 4 : 7); const tip = new THREE.Vector3(-1.1, hAll, 0).applyMatrix4(foot);
  const fold = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.25, 0.3, 2.35)).setPosition(tip), hang = (c: number, ...g: THREE.BufferGeometry[]) => put(c, ...g.map((q) => q.applyMatrix4(fold))), stand = (c: number, ...g: THREE.BufferGeometry[]) => put(c, ...g.map((q) => q.applyMatrix4(foot))); lattice(put, fold, 8.5, 1.15, 0.8, low ? 2 : 4);
  hang(PAL.white, at(bx(3.4, 0.25, 3.4), 0, 8.6, 0), at(bx(1.5, 1.3, 1.1), 0.3, 9.4, 0.2), at(bx(5.2, 0.3, 0.5), 0, 5.2, -1)); hang(PAL.steel, ...[-1.4, 0, 1.4].map((x) => at(cyl(0.05, 0.07, 2.8, 5), x, 10, -1.3, 0, 0, x * 0.2)));
  for (const [y, w, t] of [[5.4, 7.6, 0.1], [10.6, 9.4, -0.28]]) stand(PAL.white, at(bx(w, 0.2, 0.24), 0, y, -1.7, 0, 0, t), ...[-1, 1].map((s) => at(cyl(0.06, 0.08, 1.5, 5), s * w * 0.45, y + 0.6 + s * t * w * 0.45, -1.7)));
  stand(PAL.white, at(bx(2.2, 1.3, 1.4), 0.4, 11.9, -2.0), at(bx(1.5, 1.0, 1.0), -1.6, 7.4, -1.9), at(bx(1.1, 1.1, 0.9), 1.0, 3.4, -2.2), at(bx(2.6, 0.18, 2.0), 0.2, 11.1, -2.0)); for (const [x, y] of [[0.4, 4.4], [-0.5, 9.4], [0.3, 13.6]]) stand(PAL.steel, at(ball(0.2), x, y, -2.1));
  if (rich) {
    // Tilted radar scanner bar, bent whip antennas, and rusted mast ladder rungs.
    pm('rust', PAL.rust, at(bx(4.2, 0.26, 0.32), 0.3, 10.35, 0.2, 0.08, 0.42, -0.18).applyMatrix4(fold));
    for (let y = 0.8; y < hAll - 0.8; y += 0.65) { const r = 2.0 + (1.25 - 2.0) * (y / hAll); pm('rust', PAL.raw, at(bx(0.55, 0.05, 0.05), 0, y, r + 0.08).applyMatrix4(foot)); }
    for (const s of [-1, 1]) pm('rust', PAL.raw, at(cyl(0.03, 0.05, 3.8, 5), s * 3.8, 12.2, -1.7, 0.18, 0, s * 0.35).applyMatrix4(foot));
  }
  // Stays, parted and trailing.
  if (!low) put(PAL.dark, tube([[tip.x, tip.y, tip.z], [-3, 28, Z(0.5)], [-6.9, 19.2, Z(0.56)]], 0.045, 14), tube([[0.4, 31, Z(0.44)], [4.5, 24.4, Z(0.46)], [7.4, 16.6, Z(0.47)], [8.6, 12, Z(0.475)]], 0.045, 16), tube([[tip.x - 4, tip.y - 6, tip.z], [-9.3, 18, Z(0.43)], [-9.0, 10, Z(0.425)]], 0.045, 14));
  // Her flag, in rags, still on its halyard.
  { const fy = 27.6, fz = Z(0.468); put(PAL.steel, at(cyl(0.04, 0.05, 6, 5), 3.2, 26.4, fz, 0, 0, -0.2)); for (let i = 0; i < 7; i++) { const l = [2.3, 1.7, 2.4, 1.3, 2.0, 0.9, 1.5][i]; put(i & 1 ? PAL.white : PAL.red, at(bx(0.04, 0.2, l), 3.45, fy + 0.6 - i * 0.2, fz + l / 2, 0.12 + i * 0.03)); } put(PAL.blue, at(bx(0.06, 0.8, 0.95), 3.46, fy + 0.3, fz + 0.48, 0.12)); }

  // Funnel block with two bent exhausts, and the red dome behind it. One pipe has come down on the deck.
  put(PAL.white, house(0.475, 0.575, 18.9, 23.4, 9.6, 8.8, 0.8, 0.5)); put(PAL.deck, at(bx(8.7, 0.1, L * 0.088), 0, 23.45, Z(0.526))); for (const z of [0.492, 0.52, 0.548]) for (const s of [1, -1]) put(PAL.dark, at(bx(0.1, 1.1, 2.2), s * 4.66, 21.6, Z(z), 0, 0, s * 0.09));
  const pipe = (x: number, z: number) => limb([[x, 23.2, z], [x, 24.9, z], [x, 25.9, z + 0.6], [x, 26.2, z + 2.0]], [0.75, 0.75, 0.75, 0.78], 1, 14, 12); put(PAL.white, pipe(-1.7, Z(0.50)), at(limb([[0, 0, 0], [0, 1.7, 0], [0, 2.7, 0.6], [0, 3.0, 2.0]], [0.75, 0.75, 0.75, 0.78], 1, 14, 12), 6.1, 19.8, Z(0.52), 1.45, 0.5, 0)); put(PAL.raw, at(cyl(0.78, 0.8, 0.5, 12), 1.7, 23.6, Z(0.50)), at(cyl(0.68, 0.68, 0.1, 12), -1.7, 26.2, Z(0.50) + 2.05, 1.45)); put(PAL.dome, at(ball(1.15), 0.8, 25.1, Z(0.563)), at(cyl(0.9, 1.0, 1.1, 12), 0.8, 24, Z(0.563)));
  if (rich) {
    // Rusted exhaust cowl collars, sheared starboard stub teeth, intake drip trays, and funnel maintenance ladder.
    pm('rust', PAL.raw, at(cyl(0.84, 0.82, 0.45, 12), -1.7, 23.6, Z(0.50)), at(new THREE.TorusGeometry(0.78, 0.08, 6, 12), -1.7, 26.2, Z(0.50) + 1.98));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; pm('rust', PAL.rust, at(bx(0.24, 0.35 + (i % 2) * 0.28, 0.08), 1.7 + Math.cos(a) * 0.74, 23.95, Z(0.50) + Math.sin(a) * 0.74, (i % 2 ? 0.25 : -0.2), a)); }
    for (const z of [0.492, 0.52, 0.548]) for (const s of [1, -1]) pm('rust', PAL.rust, at(bx(0.18, 0.1, 2.35), s * 4.72, 21.02, Z(z), 0, 0, s * 0.09));
    for (let y = 19.3; y < 23.3; y += 0.48) pm('rust', PAL.raw, at(bx(0.55, 0.04, 0.04), -2.4, y, Z(0.575) + 0.06));
    for (const s of [-0.27, 0.27]) pm('rust', PAL.raw, at(bx(0.05, 4.3, 0.05), -2.4 + s, 21.3, Z(0.575) + 0.06));
  }
  // Hangar, its shutters stove in, and everything bolted along the sides: doors, lockers, raft canisters.
  put(PAL.white, house(0.575, 0.70, 18.6, 21.8, 13.6, 13.0)); put(PAL.steel, house(0.572, 0.703, 21.8, 22.0, 13.9, 13.9)); const zH = Z(0.70); for (const [x, w] of [[-3.3, 5.2], [3.3, 5.2]]) { put(PAL.dark, at(bx(w, 6.6, 0.3), x, 15.2, zH + 0.02)); if (x < 0) for (let i = 0; i < 6; i++) put(PAL.steel, at(bx(w - 0.1, 0.95, 0.12), x, 18 - i * 1.0, zH + 0.25 + (i > 3 ? (i - 3) * 0.5 : 0), i > 3 ? -0.5 : 0)); else for (let i = 0; i < 3; i++) put(PAL.rust, at(bx(w - 0.4, 0.95, 0.12), x + 0.3, 17.9 - i * 0.9, zH + 0.3 + i * 0.35, -0.3 * i, 0, 0.12 * i)); }
  for (const s of [1, -1]) {
    for (const [p, y, w, h, c] of [[0.345, 14.0, 1.0, 2.0, PAL.dark], [0.42, 14.0, 1.0, 2.0, PAL.steel], [0.45, 17.3, 1.0, 1.9, PAL.dark], [0.475, 17.4, 0.6, 0.6, PAL.dark], [0.49, 17.4, 0.6, 0.6, PAL.dark], [0.625, 17.2, 1.2, 2.0, PAL.steel], [0.66, 17.0, 1.0, 1.9, PAL.dark], [0.68, 14.0, 1.0, 2.0, PAL.red]] as const) put(c, at(bx(0.14, h, w), s * (y > 16 ? 7.32 : 7.84), y, Z(p), 0, 0, s * 0.1));
    for (const [p, lost] of [[0.64, 0], [0.655, s > 0 ? 1 : 0], [0.67, 0]]) if (!lost) put(PAL.white, at(cyl(0.45, 0.45, 1.5, 12), s * 7.6, 19.6, Z(p), Math.PI / 2)); put(PAL.red, at(bx(0.16, 1.0, 0.7), s * 7.35, 17.3, Z(0.64)), at(bx(0.16, 0.8, 0.6), s * 7.85, 13.6, Z(0.60)));
    // The boat bay. To port the orange boat hangs by one fall; to starboard there are only the empty davits.
    put(PAL.dark, at(bx(0.5, 3.5, 10.5), s * 7.45, 14.0, Z(0.545)), at(bx(0.5, 1.7, 10.5), s * 7.12, 17.0, Z(0.545)));
    for (const p of [0.515, 0.575]) {
      put(rich ? PAL.rust : PAL.white, limb([[s * 7.2, 15.8, Z(p)], [s * 7.8, 18.3, Z(p)], [s * 9.6, 18.5, Z(p)]], [0.2, 0.2, 0.14], 1, 8, 6));
      if (rich) {
        // Corroded davit gussets, winch drum, pulley sheave, and rusted keel chock.
        pm('rust', PAL.raw, at(bx(1.1, 0.18, 0.22), s * 8.15, 17.6, Z(p), 0, 0, s * 0.55), at(cyl(0.28, 0.28, 0.45, 8).rotateX(Math.PI / 2), s * 7.35, 16.5, Z(p)), at(cyl(0.16, 0.16, 0.14, 8).rotateX(Math.PI / 2), s * 9.55, 18.35, Z(p)));
        pm('rust', PAL.rust, at(bx(0.95, 0.42, 0.26), s * 7.65, 12.75, Z(p)));
      }
    }
    if (s < 0) {
      const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.5, 0, -0.18)).setPosition(-9.3, 15.2, Z(0.545)), b = (c: number, g: THREE.BufferGeometry) => put(c, g.applyMatrix4(M));
      b(PAL.orange, limb([[0, 0, 3.6], [0, 0, 1.5], [0, 0, -1.8], [0, 0.35, -3.9]], [1.05, 1.15, 1.05, 0.25], 0.55, 14, 12)); b(PAL.dark, at(bx(1.3, 0.5, 4.2), 0, 0.5, 0.6)); b(PAL.yellow, at(bx(0.8, 0.9, 0.9), 0, 0.95, 0.8));
      put(PAL.dark, tube([[-9.5, 18.4, Z(0.515)], [-9.4, 17.3, Z(0.517)], [-9.3, 17.0, Z(0.522)]], 0.05, 6));
      if (rich) pm('rust', PAL.raw, tube([[-9.5, 18.4, Z(0.575)], [-9.6, 15.8, Z(0.576)], [-9.8, 12.6, Z(0.58)]], 0.04, 8));
    } else if (rich) {
      // Parted starboard wire fall & empty rusted hook block dangling from the empty davit.
      pm('rust', PAL.raw, tube([[9.5, 18.4, Z(0.515)], [9.65, 15.6, Z(0.516)], [9.5, 13.1, Z(0.52)]], 0.04, 8), at(bx(0.22, 0.36, 0.14), 9.5, 13.0, Z(0.52)));
    }
    if (rich) pm('rust', PAL.rust, at(cyl(0.06, 0.06, L * 0.34, 6).rotateX(Math.PI / 2), s * 7.82, 12.4, Z(0.49)));
    rail(put, R, [s * 7.0, 19, Z(0.41)], [s * 7.0, 19, Z(0.47)], 0.22, rich, pm); rail(put, R, [s * 6.4, 22, Z(0.58)], [s * 6.4, 22, Z(0.695)], 0.22, rich, pm); rail(put, R, [s * 8.0, 22.75, Z(0.31)], [s * 7.8, 22.75, Z(0.40)], 0.35, rich, pm);
    for (const [a, b] of [[0.03, 0.09], [0.09, 0.16], [0.16, 0.22], [0.22, 0.28], [0.71, 0.80], [0.80, 0.90], [0.90, 0.985]]) { const p = (q: number): P3 => { const y = deckY(q); return [s * (wide(q, y) - 0.2), y - 0.1, rake(q, y)]; }; rail(put, R, p(a), p(b), a > 0.7 ? 0.35 : 0.2, rich, pm); }
  }
  rail(put, R, [-6.4, 22, Z(0.695)], [6.4, 22, Z(0.695)], 0.22, rich, pm); rail(put, R, [-7.6, 22.75, Z(0.31)], [7.6, 22.75, Z(0.31)], 0.4, rich, pm);

  // Foredeck: the gun with its barrel drooping, a breakwater, windlass, bollards, and the staff at the stem.
  const fd = deckY(0.17); put(PAL.white, at(cyl(1.9, 2.1, 0.5, 18), 0, fd + 0.2, Z(0.175)), at(house(0.5 - 2.1 / L, 0.5 + 2.1 / L, 0, 2.3, 3.4, 2.1, 1.3, 0.5), 0, fd + 0.4, Z(0.175), 0, 0.5)); put(PAL.steel, at(at(cyl(0.11, 0.17, 4.6, 8), 0, 2.3, 0), -0.7, fd + 1.7, Z(0.175) - 1.2, -1.72, 0.5)); for (const s of [1, -1]) put(PAL.white, at(bx(5.4, 0.95, 0.14), s * 2.4, deckY(0.135) + 0.4, Z(0.135), -0.25, -s * 0.42));
  if (rich) {
    // Detailed windlass chain gypsies, twin-bitt rusted bollards, Panama chocks, and watertight deck hatches.
    for (const s of [1, -1]) {
      const wy = deckY(0.085);
      pm('rust', PAL.raw, at(cyl(0.52, 0.62, 0.85, 10), s * 1.2, wy + 0.35, Z(0.085)), at(cyl(0.66, 0.66, 0.16, 10), s * 1.2, wy + 0.82, Z(0.085)));
      pm('rust', PAL.rust, at(new THREE.TorusGeometry(0.26, 0.035, 5, 10), s * 1.2, wy + 0.98, Z(0.085)));
      for (const p of [0.06, 0.125, 0.24, 0.75, 0.92]) { const y = deckY(p) - 0.1; bollard(pm, s * (wide(p, y) - 1.05), y, Z(p), s * 0.12); }
      // Hawsepipe steel bolsters on both bows.
      const hy = deckY(0.052) - 1.55;
      pm('rust', PAL.raw, at(new THREE.TorusGeometry(0.75, 0.14, 6, 12).rotateY(Math.PI / 2), s * (wide(0.052, hy) + 0.06), hy, rake(0.052, hy)));
    }
    deckHatch(pm, 0, deckY(0.108) - 0.12, Z(0.108), 1.55, 1.55, 0.38);
    deckHatch(pm, -2.5, deckY(0.215) - 0.12, Z(0.215), 1.35, 1.35, 0);
    deckHatch(pm, 4.4, deckY(0.735) - 0.12, Z(0.735), 1.65, 1.45, 0.15);
    deckHatch(pm, -4.4, deckY(0.85) - 0.12, Z(0.85), 1.35, 1.35, 0);
    put(PAL.white, at(cyl(0.05, 0.08, 4.6, 6), 0, deckY(0.01) + 2.1, Z(0.012), 0.1, 0, 0.12), at(bx(3.0, 1.1, 2.4), 2.6, deckY(0.25) + 0.4, Z(0.25)), at(bx(1.6, 1.4, 1.6), -3.1, deckY(0.255) + 0.55, Z(0.255)));
    // Linked anchor chain running from windlass through port hawsepipe down to the beach, plus jammed starboard anchor.
    const chainPts = new THREE.CatmullRomCurve3([[-1.1, deckY(0.082) + 0.35, Z(0.082)], [-1.65, deckY(0.052) + 0.15, Z(0.05)], [-2.35, 10.6, Z(0.048)], [-2.05, 5.2, Z(0.06)], [-1.65, 0.4, Z(0.07)]].map((p) => new THREE.Vector3(...p)));
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), links = 36;
    for (let i = 0; i <= links; i++) {
      const t = i / links, pt = chainPts.getPoint(t), tan = chainPts.getTangent(t);
      q.setFromUnitVectors(up, tan);
      const M = new THREE.Matrix4().compose(pt, q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeRotationY((i & 1) * Math.PI / 2));
      pm('rust', i % 3 ? PAL.raw : PAL.rust, chainLink(0.18).applyMatrix4(M));
    }
    const sbM = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.12, 0.25, -0.34)).setPosition(2.45, 8.6, Z(0.055));
    pm('rust', PAL.raw, ...anchorGeo(1.05).map((g) => g.applyMatrix4(sbM)));
  } else {
    put(PAL.steel, ...[1, -1].flatMap((s) => [at(cyl(0.5, 0.6, 0.9, 12), s * 1.2, deckY(0.085) + 0.4, Z(0.085)), ...[0.06, 0.24].map((p) => at(cyl(0.22, 0.25, 0.8, 8), s * (wide(p, deckY(p)) - 0.9), deckY(p) + 0.3, Z(p)))])); put(PAL.white, at(cyl(0.05, 0.08, 4.6, 6), 0, deckY(0.01) + 2.1, Z(0.012), 0.1, 0, 0.12), at(bx(3.0, 1.1, 2.4), 2.6, deckY(0.25) + 0.4, Z(0.25)), at(bx(1.6, 1.4, 1.6), -3.1, deckY(0.255) + 0.55, Z(0.255)));
    // Anchor chain run out over the bow and down.
    put(PAL.raw, tube([[-0.8, deckY(0.07), Z(0.07)], [-1.7, deckY(0.045) + 0.2, Z(0.042)], [-2.3, 10.5, Z(0.045)], [-1.9, 5, Z(0.06)], [-1.6, 0.4, Z(0.07)]], 0.17, 22)); put(PAL.raw, at(bx(0.4, 2.6, 0.5), 2.6, 9.6, Z(0.055), 0, 0, -0.3), at(bx(0.4, 0.45, 2.0), 2.3, 8.5, Z(0.055)));
  }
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
function litter(put: Put, w: World, s: Sight, M?: THREE.Matrix4, rich = false, putM?: PutM) {
  // The crate its builder sits on, and his laptop on another one in front of him.
  const his = seat(w); if (his) {
    const H = new THREE.Matrix4().makeRotationY(-his.a).setPosition(his.x, his.h, -his.y), b = (c: number, g: THREE.BufferGeometry) => put(c, g.applyMatrix4(H)), low = w.height(his.x + Math.sin(his.a) * 0.95, his.y + Math.cos(his.a) * 0.95) - his.h;
    b(PAL.wood, at(bx(0.62, 0.6, 0.5), 0, 0.14, 0.04)); b(PAL.wood, at(bx(0.6, 0.6, 0.45), 0, low + 0.14, -0.95, 0, 0.08)); b(PAL.steel, at(bx(0.36, 0.02, 0.25), 0, low + 0.45, -0.93)); b(PAL.steel, at(bx(0.36, 0.25, 0.015), 0, low + 0.57, -1.09, -0.25)); b(0x3f8cff, at(bx(0.33, 0.21, 0.01), 0, low + 0.57, -1.08, -0.25));
  }
  const R = rng(Math.round(s.x + s.y)), a = s.a ?? 0; for (let i = 0; i < (light() ? 14 : 38); i++) {
    const d = L * (R() * 0.62 - 0.08), o = (R() < 0.5 ? 1 : -1) * (12 + R() * R() * 26), x = s.x + Math.cos(a) * d - Math.sin(a) * o, y = s.y + Math.sin(a) * d + Math.cos(a) * o, h = w.height(x, y); if (h < 0.25 || h > 6 || (his && Math.hypot(x - his.x, y - his.y) < 4)) continue; const k = Math.floor(R() * 7), t = R() * 6.283;
    if (k < 3) put([PAL.rust, PAL.white, PAL.raw][k], at(bx(1 + R() * 2.4, 0.08, 0.8 + R() * 1.8), x, h + 0.15, -y, (R() - 0.5) * 0.5, t, (R() - 0.5) * 0.5)); else if (k === 3) put(PAL.blue, at(cyl(0.3, 0.3, 0.9, 10), x, h + 0.22, -y, 1.5, t)); else if (k === 4) put(PAL.wood, at(bx(0.25, 0.12, 2.4 + R() * 2), x, h + 0.08, -y, 0, t)); else if (k === 5) put(PAL.orange, at(new THREE.TorusGeometry(0.38, 0.1, 6, 14), x, h + 0.12, -y, 1.4, t)); else put(PAL.white, at(cyl(0.45, 0.45, 1.5, 12), x, h + 0.35, -y, 1.5, t));
  }
  if (rich && M && putM) {
    // Anchor chain spilling from the bow into a tangled coil on the beach sand, ending in a half-buried rusted anchor.
    const drop = new THREE.Vector3(-1.65, 0.4, Z(0.07)).applyMatrix4(M);
    let cx = drop.x, cz = drop.z;
    const dir = a - 0.55;
    for (let i = 0; i < 24; i++) {
      const ang = dir + Math.sin(i * 0.48) * 1.15, step = 0.36;
      cx += Math.cos(ang) * step; cz -= Math.sin(ang) * step;
      const gh = w.height(cx, -cz);
      putM('rust', i % 3 ? PAL.raw : PAL.rust, at(chainLink(0.18), cx, gh + 0.08 + (i % 2) * 0.05, cz, i & 1 ? Math.PI / 2 : 0.35, ang, (i % 3) * 0.25));
    }
    const ah = w.height(cx, -cz), aM = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.38, dir + 0.6, 0.25)).setPosition(cx, ah + 0.18, cz);
    putM('rust', PAL.raw, ...anchorGeo(1.05).map((g) => g.applyMatrix4(aM)));
  }
}

/** Real-view PBR hull material: Coast Guard livery + A-01 paint & rust micro-relief + grounded wet/algae/barnacle tide band. */
function hullMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const rust = sheet('rust');
  const base = air(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.14 }), 'cutter-hull', (s) => {
    s.uniforms.uCrC = rust.map; s.uniforms.uCrD = rust.detail; s.uniforms.uCrK = rust.have;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCrC, uCrD; uniform float uCrK;')
      .replace('#include <emissivemap_fragment>', `{
        vec3 Nw = inverseTransformDirection(normal, viewMatrix);
        vec2 rp = (abs(Nw.x) > abs(Nw.z) ? vec2(vWp.z, -vWp.y) : vec2(vWp.x, -vWp.y)) * 1.45;
        vec3 rc = texture2D(uCrC, rp).rgb, rd = texture2D(uCrD, rp).xyz;
        float lum = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
        float rustMask = clamp((diffuseColor.r - diffuseColor.b) * 3.4, 0.0, 1.0) * smoothstep(0.62, 0.14, lum);
        float corrode = clamp(rustMask + smoothstep(0.16, 0.04, lum) * 0.55, 0.0, 1.0);
        if (uCrK > 0.0) {
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.72, rc * (0.65 + 0.55 * diffuseColor.r), 0.72), corrode * 0.85);
          roughnessFactor = mix(roughnessFactor, mix(0.84, 0.96, rd.z), corrode * 0.85);
          vec2 rb = (rd.xy * 2.0 - 1.0) * 1.25 * corrode;
          vec3 tA = abs(Nw.x) > abs(Nw.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
          vec3 rN = normalize(Nw + tA * rb.x + vec3(0.0, -rb.y, 0.0));
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(rN, 0.0)).xyz), corrode * 0.65));
        } else {
          roughnessFactor = mix(roughnessFactor, 0.92, corrode * 0.75);
        }
        float n1 = texture2D(uNoise, vWp.xz * 0.09 + vec2(0.0, vWp.y * 0.22)).r;
        float n2 = texture2D(uNoise, vWp.xz * 0.37 + vec2(vWp.y * 0.45, 0.13)).g;
        float wy = vWp.y + (n1 - 0.5) * 0.55;
        float wet = 1.0 - smoothstep(0.35, 1.65, wy);
        float algae = (1.0 - smoothstep(0.15, 1.05, wy)) * smoothstep(0.32, 0.72, n2);
        float barn = (1.0 - smoothstep(0.1, 0.85, wy)) * smoothstep(0.68, 0.86, n1 * 0.5 + n2 * 0.5);
        diffuseColor.rgb *= 1.0 - 0.42 * wet;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.062, 0.024), algae * 0.78);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.26, 0.21), barn * 0.65);
        roughnessFactor = mix(roughnessFactor, 0.28, wet * (1.0 - barn * 0.7));
      }
      #include <emissivemap_fragment>`);
  });
  return dress(base, 'paint', { tint: 1, bump: 0.95, vary: true });
}
const matOf = (c: number): Mat => (c === PAL.rust || c === PAL.raw ? 'rust' : c === PAL.dark || c === PAL.mast ? 'dark' : c === PAL.wood ? 'wood' : 'paint');

/** Paint for the hull and for everything else. Each view makes its own kind of material from these. */
export type Painter = (o: { map: THREE.Texture; vertexColors?: boolean; alphaTest?: number; side?: THREE.Side }) => THREE.Material;
export function cutters(w: World, paint: Painter): THREE.Group {
  const out = new THREE.Group(), all = (w.meta.sights ?? []).filter((s) => s.k === 'cutter'); if (!all.length) return out;
  const rich = next() && !light();
  const baseSkin = paint({ map: livery(rich), alphaTest: 0.5, side: THREE.DoubleSide });
  const isReal = rich && baseSkin instanceof THREE.MeshStandardMaterial;
  let skin: THREE.Material = baseSkin;
  let mats: Record<Mat, THREE.Material> | null = null;
  let worn: THREE.Material | null = null;
  if (isReal) {
    skin = hullMaterial((baseSkin as THREE.MeshStandardMaterial).map!);
    baseSkin.dispose();
    mats = {
      paint: dress(air(new THREE.MeshStandardMaterial({ map: flaking(true), vertexColors: true, roughness: 0.72, metalness: 0.1, side: THREE.DoubleSide }), 'cutter-paint'), 'paint', { tint: 0.92, bump: 1.15, vary: true }),
      rust: dress(air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.28, side: THREE.DoubleSide }), 'cutter-rust'), 'rust', { tint: 0.55, bump: 1.4, vary: true }),
      dark: dress(air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.22, side: THREE.DoubleSide }), 'cutter-dark'), 'hull', { tint: 0.55, bump: 1.0 }),
      glass: air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.62, side: THREE.DoubleSide }), 'cutter-glass'),
      wood: dress(air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), 'cutter-wood'), 'deck', { tint: 0.55, bump: 1.25 }),
    };
  } else {
    worn = paint({ map: flaking(false), vertexColors: true, side: THREE.DoubleSide });
  }
  const merge = (list: { c: number; g: THREE.BufferGeometry; local: boolean }[], M: THREE.Matrix4) => {
    const n = list.reduce((k, q) => k + q.g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), T = new Float32Array(n * 2), col = new THREE.Color(); let o = 0;
    list.forEach(({ c, g, local }, k) => {
      const p = g.attributes.position, m = g.attributes.normal; col.set(c); for (let i = 0; i < p.count; i += 3) { const ax = Math.abs(m.getX(i) + m.getX(i + 1) + m.getX(i + 2)), ay = Math.abs(m.getY(i) + m.getY(i + 1) + m.getY(i + 2)), az = Math.abs(m.getZ(i) + m.getZ(i + 1) + m.getZ(i + 2)); for (let j = i; j < i + 3; j++) { const [u, v] = ay > ax && ay > az ? [p.getX(j), p.getZ(j)] : ax > az ? [p.getZ(j), p.getY(j)] : [p.getX(j) + 3, p.getY(j)]; T[(o + j) * 2] = u / 8 + (k % 5) * 0.17; T[(o + j) * 2 + 1] = v / 8; } }
      if (local) g.applyMatrix4(M); P.set(p.array, o * 3); N.set(m.array, o * 3); for (let j = o; j < o + p.count; j++) { C[j * 3] = col.r; C[j * 3 + 1] = col.g; C[j * 3 + 2] = col.b; } o += p.count; g.dispose();
    });
    const g = new THREE.BufferGeometry(); for (const [k, a, d] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['uv', T, 2]] as const) g.setAttribute(k, new THREE.BufferAttribute(a, d));
    return g;
  };
  for (const s of all) {
    const M = lie(w, s), parts: { m: Mat; c: number; g: THREE.BufferGeometry; local: boolean }[] = []; let local = true;
    const putM: PutM = (m, c, ...g) => { for (const q of g.flat()) parts.push({ m, c, g: q.index ? q.toNonIndexed() : q, local }); };
    const put: Put = (c, ...g) => putM(matOf(c), c, ...g);
    build(put, rich, putM); local = false; litter(put, w, s, M, rich, putM);
    const sides = [-1, 1].map((q) => { const g = surf(90, 12, plate(q, 0), q < 0), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const f = p.getZ(i) / L + 0.5; uv.setXY(i, q < 0 ? f : 1 - f, 1 - (TOP - p.getY(i)) / TOP / 2 - (q < 0 ? 0 : 0.5)); } return new THREE.Mesh(g.applyMatrix4(M), skin); });
    const meshes: THREE.Mesh[] = [...sides];
    if (mats) {
      for (const k of ['paint', 'rust', 'dark', 'glass', 'wood'] as const) {
        const sub = parts.filter((p) => p.m === k);
        if (sub.length) meshes.push(new THREE.Mesh(merge(sub, M), mats[k]));
      }
    } else {
      meshes.push(new THREE.Mesh(merge(parts, M), worn!));
    }
    for (const m of meshes) { m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.geometry.computeBoundingSphere(); out.add(m); }
  }
  return out;
}
