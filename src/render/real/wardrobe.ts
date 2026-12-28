// Sock Boy's wardrobe: patterns, shirts, coats, shoes, hats and things round the neck. Anything here can also be worn by somebody with an ordinary head.
import * as THREE from 'three';
import { next } from '../look.ts';
import { S } from './finish.ts';
import type { Finish } from './finish.ts';
import { ELBOW, HIP, KNEE, LX, SX, WAIST, ball, shade } from './figure.ts';
import type { Body } from './figure.ts';
import { at, box, cyl, limb, surf } from './shapes.ts';
import type { P3 } from './shapes.ts';
import type { Look, Wear } from '../../sim/look.ts';

const TAU = Math.PI * 2, FRONT = -Math.PI / 2, GOLD: Finish = { c: 0xdead38, r: 0.24, m: 1 }, V = (l: number[][]) => l.map(([r, h]) => new THREE.Vector2(r, h));
export type Torso = (u: number, a: number, out?: number) => P3;
/** Radial drape in metres, evaluated on the same profile for cloth, trims and patches. */
export function drape(u: number, a: number) {
  const side = Math.cos(a), tension = Math.sin(Math.PI * u);
  const waist = Math.exp(-((u - 0.22) ** 2) * 36);
  const crease = Math.sin(43 * u + 2.8 * side + 1.3 * Math.sin(3 * a));
  const ribs = Math.cos(9 * a + 2 * u) + 0.42 * Math.sin(15 * a - 4 * u);
  return tension * (0.0026 * ribs + 0.006 * waist * crease + 0.003 * side * side * Math.sin(33 * u - 3 * a));
}

const knit = (g: THREE.BufferGeometry, su: number, sv: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };
const ring = (r: number, t: number, sx = 1, sz = 1, n = 34) => { const g = new THREE.TorusGeometry(r, t, 8, n).rotateX(Math.PI / 2); g.scale(sx, 1, sz); return g; };
/** A small round patch lying on a curved surface. `p` gives points by angle and height. */
const spot = (p: (du: number, da: number) => P3, r: number, ra: number, petals = 0) => surf(3, petals ? 20 : 12, (u, v) => { const a = v * TAU, k = petals ? 0.62 + 0.38 * Math.abs(Math.cos((a * petals) / 2)) : 1; return p(Math.sin(a) * r * u * k, Math.cos(a) * ra * u * k); });

/** The cloth of the body, with its pattern. `u` runs from hem to neck. */
export function cloth(b: Body, torso: Torso, W: Wear, main: Finish, second: Finish) {
  const part = (f: Finish, u0: number, u1: number, n: number, out = 0) => b.add(f, f.s === S.knit ? knit(surf(n, 40, (u, v) => torso(u0 + (u1 - u0) * u, v * TAU, out)), (u1 - u0) * 48, 46) : surf(n, 36, (u, v) => torso(u0 + (u1 - u0) * u, v * TAU, out)), 'chest', 'hips', WAIST, 0.08);
  if (next()) {
    // A turned hem and two narrow side seams share the garment's skin weights.
    const thread = { c: shade(main.c, 0.64), r: 0.94 };
    b.add(thread, surf(3, 40, (u, v) => torso(0.018 + 0.006 * u, TAU * v, 0.0018)), 'chest', 'hips', WAIST, 0.08);
    for (const a of [0, Math.PI]) {
      b.add(thread, surf(42, 3, (u, v) => torso(u * 0.62, a + (v - 0.5) * 0.024, 0.0018)), 'chest', 'hips', WAIST, 0.08);
    }
  }
  if (W.pattern === 'stripes') { const n = 15; for (let i = 0; i < n; i++) part(i % 2 ? second : main, i / n, (i + 1) / n, 4); return; }
  if (W.pattern === 'band') { part(main, 0, 0.44, 18); part(second, 0.44, 0.62, 8); part(main, 0.62, 1, 16); return; }
  part(main, 0, 1, 42); if (W.pattern === 'plain') return;
  if (W.pattern === 'anchor') {
    const q = (x: number, y: number): P3 => torso(0.55 + y * 1.9, FRONT + x * 7, 0.0042), line = (l: [number, number][], r = 0.0036) => limb(l.map(([x, y]) => q(x, y)), l.map(() => r), 0.6, 16, 6);
    b.add(second, [line([[0, 0.028], [0, -0.034]]), line([[-0.016, 0.018], [0.016, 0.018]]), line([[-0.030, -0.012], [-0.022, -0.030], [0, -0.038], [0.022, -0.030], [0.030, -0.012]]), line(Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * TAU) * 0.007, 0.035 + Math.sin((i / 8) * TAU) * 0.007]), 0.0024)], 'chest'); return;
  }
  const flowers = W.pattern === 'flowers', rows = flowers ? 6 : 9, round = flowers ? 7 : 12;
  for (let i = 0; i < rows; i++) for (let j = 0; j < round; j++) {
    const u = 0.07 + (i / rows) * 0.80, a = ((j + (i % 2) * 0.5) / round) * TAU + (flowers ? Math.sin(i * 7.3 + j * 3.1) * 0.12 : 0), big = flowers ? 1 + 0.25 * Math.sin(i * 5 + j * 9) : 1;
    b.add(second, spot((du, da) => torso(u + du, a + da, 0.0026), (flowers ? 0.056 : 0.019) * big, (flowers ? 0.24 : 0.075) * big, flowers ? 5 : 0), 'chest', 'hips', WAIST, 0.08);
    if (flowers) b.add({ c: 0xffd257, r: 0.8 }, spot((du, da) => torso(u + du, a + da, 0.0040), 0.013, 0.055), 'chest', 'hips', WAIST, 0.08);
  }
}
/** One arm of a shirt or coat down to the wrist, or above the elbow. */
export function longSleeve(b: Body, f: Finish, cuff: Finish, s: number, fat = 0, W?: Wear, second?: Finish) {
  const arm = s > 0 ? 'armR' : 'armL', fore = s > 0 ? 'foreR' : 'foreL', x = s * SX, e = s * (SX + 0.03), h = s * (SX + 0.036), pts: P3[] = [[x - s * 0.030, 1.414, 0.003], [x + s * 0.004, 1.376, 0.003], [x + s * 0.019, ELBOW + 0.13, 0.003], [e, ELBOW, 0.004], [h, 0.99, -0.004], [h, 0.880, -0.010]], r = [0.040, 0.056, 0.050, 0.046, 0.041, 0.035].map((v) => v + fat);
  const g = limb(pts, r, 1, 26, 16); b.add(f, f.s === S.knit ? knit(g, 44, 26) : g, arm, fore, ELBOW, 0.05); b.add(cuff, limb([[h, 0.908, -0.008], [h, 0.886, -0.010], [h, 0.866, -0.011]], [0.034 + fat, 0.036 + fat, 0.033 + fat], 1, 7, 14), fore);
  if (W?.pattern === 'stripes' && second) for (let i = 0; i < 5; i++) { const y = 1.32 - i * 0.085, k = Math.max(0, (1.33 - y) / 0.45); b.add(second, at(ring(0.0545 - k * 0.014 + fat, 0.0042, 1, 1.02, 20).scale(1, 3.6, 1), x + s * (0.012 + k * 0.024), y, 0.003 - k * 0.012), arm, fore, ELBOW, 0.05); }
}

/** What makes one shirt different from another. The plain cloth is already there. */
export function shirt(b: Body, torso: Torso, W: Wear, main: Finish, second: Finish, trim: Finish) {
  const collar = (f: Finish) => { for (const s of [1, -1]) b.add(f, limb([[s * 0.060, 1.482, 0.030], [s * 0.066, 1.472, -0.030], [s * 0.034, 1.440, -0.092], [s * 0.012, 1.428, -0.094]], [0.012, 0.018, 0.019, 0.005], 0.36, 12, 10), 'chest'); };
  const seam = (f: Finish, u0: number, u1: number, half = 0.055, out = 0.003) => b.add(f, surf(16, 4, (u, v) => torso(u0 + (u1 - u0) * u, FRONT + (v - 0.5) * 2 * half, out)), 'chest', 'hips', WAIST, 0.08), buttons = (f: Finish, us: number[], da = 0, r = 0.0062) => { for (const u of us) { const [x, y, z] = torso(u, FRONT + da, 0.006); b.add(f, ball(r, x, y, z, 1, 1, 0.55, 10), 'chest', 'hips', WAIST, 0.08); } };
  b.add(trim, surf(6, 34, (u, v) => torso(-0.01 + u * 0.045, v * TAU, 0.003 + 0.002 * Math.sin(u * Math.PI))), 'chest', 'hips', WAIST, 0.08);
  if (W.top === 'jacket') { b.add(trim, [at(ring(0.0625, 0.0072), 0, 1.474, 0.004, 0.10), at(ring(0.072, 0.006), 0, 1.462, 0.005, 0.16), limb([torso(0.97, FRONT, 0.001), torso(0.72, FRONT, 0.001), torso(0.32, FRONT, 0.001), torso(0.01, FRONT, 0.001)], [0.0085, 0.009, 0.0085, 0.0085], 0.35, 20, 6)], 'chest', 'hips', WAIST, 0.08); }
  if (W.top === 'tee') b.add(trim, at(ring(0.066, 0.0062), 0, 1.468, 0.004, 0.14), 'chest');
  if (W.top === 'polo') { collar(second); seam(trim, 0.60, 0.86); buttons(second, [0.66, 0.74, 0.82]); }
  if (W.top === 'shirt') { collar(main); seam(trim, 0.0, 0.88); buttons({ c: 0xf4f1ea, r: 0.4 }, [0.10, 0.24, 0.38, 0.52, 0.66, 0.79]); }
  if (W.top === 'sailor') {
    b.add(second, [surf(10, 18, (u, v) => { const x = (v - 0.5) * 0.23, p = torso(0.90 - u * 0.30, Math.PI / 2 - x * 6.2, 0.008); return [x * (0.72 + 0.28 * u), p[1], p[2] + 0.004]; }), ...[1, -1].map((s) => surf(12, 5, (u, v) => { const p = torso(0.93 - u * 0.33, FRONT + s * (1.05 - u * 0.98 - v * (0.44 - u * 0.30)), 0.007); return p; }))], 'chest');
    b.add({ c: 0xf4f2ec, r: 0.85 }, limb([-0.55, -0.28, 0, 0.28, 0.55].map((a) => torso(0.63, Math.PI / 2 + a, 0.011)), [0.0024, 0.0024, 0.0024], 1, 14, 5), 'chest');
    const [x, y, z] = torso(0.60, FRONT, 0.014); b.add({ c: 0xc2402f, r: 0.8 }, [ball(0.013, x, y, z, 1, 1, 0.8), ...[1, -1].map((s) => limb([[x, y, z], [s * 0.022, y - 0.045, z - 0.004], [s * 0.034, y - 0.088, z + 0.002]], [0.007, 0.013, 0.015], 0.35, 8, 8))], 'chest');
  }
  if (W.top === 'sweater') { b.add({ ...trim, s: S.knit }, [knit(at(ring(0.070, 0.017, 1, 1), 0, 1.470, 0.004, 0.08), 40, 6), knit(surf(5, 40, (u, v) => torso(u * 0.075, v * TAU, 0.006 + 0.004 * Math.sin(u * Math.PI))), 5, 60)], 'chest', 'hips', WAIST, 0.08); for (const c of [-0.34, 0, 0.34]) b.add(main, [0, Math.PI].map((ph) => limb(Array.from({ length: 22 }, (_, i) => torso(0.10 + (i / 21) * 0.72, FRONT + c + 0.055 * Math.sin(i * 0.95 + ph), 0.0045 + 0.002 * Math.cos(i * 0.95 + ph))), [0.0052, 0.0056, 0.0052], 1, 60, 6)), 'chest', 'hips', WAIST, 0.08); }
}

// The folded storm hood sits behind the neck. Its two ends wrap over the shoulders.
function stormGear(b: Body, torso: Torso, shell: Finish) {
  const lining = { c: 0x132637, r: 0.82 }, tape = { c: 0xe2ece3, r: 0.36, k: 0.4 };
  const hood: P3[] = [[-0.072,1.388,-0.104],[-0.142,1.459,-0.035],[-0.129,1.464,0.084],[0,1.389,0.148],[0.129,1.464,0.084],[0.142,1.459,-0.035],[0.072,1.388,-0.104]];
  b.add(shell, limb(hood, [0.02,0.048,0.058,0.085,0.058,0.048,0.02], 0.84, 30, 10), 'chest');
  b.add(lining, limb(hood.map(([x,y,z]) => [x*0.88,y+0.029,z*0.87]), [0.01,0.023,0.029,0.043,0.029,0.023,0.01], 0.85, 24, 8), 'chest');
  for (const side of [-1,1]) {
    const arm = side > 0 ? 'armR' : 'armL';
    for (const [y,h,r,f] of [[1.29,0.077,0.068,lining],[1.297,0.034,0.069,tape]] as const) {
      b.add(f, at(cyl(r,r,h,16),side*0.194,y,0.003,0,0,side*0.105),arm);
    }
    const pocket = (u: number,v: number,out: number) => torso(u, FRONT + side*(0.24 + v*0.61),out);
    const layer = (f: Finish, start: number, height: number, depth: number) =>
      b.add(f, surf(6,8,(u,v) => pocket(start + u*height,side > 0 ? v : 1-v,depth + 0.009*Math.sin(Math.PI*v)*Math.sin(Math.PI*u))), 'chest','hips',WAIST,0.08);
    layer(lining,0.075,0.209,0.029);
    layer(shell,0.085,0.19,0.033);
    layer(lining,0.215,0.076,0.046);
    layer(tape,0.228,0.019,0.052);
    b.add(lining, limb([torso(0.84,FRONT+side*0.77,0.048),torso(0.68,FRONT+side*0.54,0.034),torso(0.56,FRONT+side*0.38,0.033)], [0.005,0.004,0.004],1,10,6),'chest');
    b.add(lining, ball(0.012,...torso(0.56,FRONT+side*0.38,0.033),0.8,1.4,0.8,8),'chest');
  }
}

/** Worn over the shirt, open or closed at the front. */
export function coat(b: Body, torso: Torso, W: Wear) {
  if (W.over === 'none') return; const c = W.overc, wrap = (f: Finish, u0: number, u1: number, open: (u: number) => number, out: number, n = 26) => b.add(f, surf(n, 40, (u, v) => { const g = open(u); return torso(u0 + (u1 - u0) * u, FRONT + g + v * (TAU - 2 * g), out); }), 'chest', 'hips', WAIST, 0.08), brass = (us: number[], da: number, r = 0.0072) => { for (const s of [1, -1]) for (const u of us) { const [x, y, z] = torso(u, FRONT + s * da, 0.020); b.add(GOLD, ball(r, x, y, z, 1, 1, 0.55, 10), 'chest', 'hips', WAIST, 0.08); } };
  const lapel = (f: Finish, from: number, to: number, gap: (u: number) => number, wide: number, out: number) => { for (const s of [1, -1]) b.add(f, surf(14, 5, (u, v) => { const q = from + (to - from) * u, k = Math.sin(Math.min(1, u * 1.25 + 0.06) * Math.PI * 0.9); return torso(q, FRONT + s * (gap(q) + v * wide * k), out + 0.004 * v); }), 'chest', 'hips', WAIST, 0.08); };
  if (W.over === 'lifevest') {
    const f: Finish = { c, r: 0.82 }, web: Finish = { c: 0x1b1e24, r: 0.7 }; for (const [u0, u1] of [[0.20, 0.36], [0.375, 0.535], [0.55, 0.71]]) b.add(f, surf(9, 44, (u, v) => torso(u0 + (u1 - u0) * u, FRONT + v * TAU, 0.010 + 0.024 * Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) ** 0.5)), 'chest', 'hips', WAIST, 0.08);
    for (const s of [1, -1]) b.add(f, limb([torso(0.70, FRONT + s * 0.62, 0.018), torso(0.86, FRONT + s * 0.78, 0.022), [s * 0.108, 1.452, 0.004], torso(0.86, Math.PI / 2 - s * 0.78, 0.022), torso(0.70, Math.PI / 2 - s * 0.62, 0.018)], [0.034, 0.036, 0.030, 0.036, 0.034], 0.42, 22, 10), 'chest');
    for (const u of [0.28, 0.455, 0.63]) { b.add(web, surf(2, 44, (k, v) => torso(u + (k - 0.5) * 0.040, v * TAU, 0.036)), 'chest', 'hips', WAIST, 0.08); const [x, y, z] = torso(u, FRONT, 0.040); b.add({ c: 0x0d0f13, r: 0.35, k: 0.6 }, at(box(0.040, 0.026, 0.012, 0.004), x, y, z), 'chest', 'hips', WAIST, 0.08); }
    b.add({ c: 0xe9eef2, r: 0.3, k: 0.5 }, [1, -1].map((s) => surf(3, 6, (k, v) => torso(0.755 + (k - 0.5) * 0.05, FRONT + s * (0.44 + v * 0.34), 0.042))), 'chest'); return;
  }
  if (W.over === 'blazer') {
    const f: Finish = { c, r: 0.78 }, gap = (u: number) => -0.03 + 0.70 * Math.max(0, u - 0.40) ** 1.1; wrap(f, -0.02, 0.93, (u) => gap(-0.02 + u * 0.95), 0.013); lapel({ c: shade(c, 0.72), r: 0.62 }, 0.42, 0.92, gap, 0.34, 0.016); for (const s of [1, -1]) longSleeve(b, f, { c: 0xdead38, r: 0.35, m: 0.7 }, s, 0.006); brass([0.12, 0.25, 0.38], 0.22);
    if (next()) for (const side of [-1, 1]) {
      const braid = { c: 0xf4c95e, r: 0.42, m: 0.38 };
      const board = { c: 0x101927, r: 0.68 };
      const shoulder = (x: number, y: number, width: number, height: number, depth: number) =>
        at(box(width, height, depth, 0.003), side*x, y, 0, 0, 0, -side*0.35);
      b.add(board, shoulder(0.15, 1.444, 0.112, 0.028, 0.086), 'chest');
      for (let j = 0; j < 4; j++) {
        b.add(braid, shoulder(0.141+j*0.015,1.451-j*0.0055,0.008,0.031,0.089),'chest');
        b.add(braid, at(cyl(0.052+j*0.0006,0.052+j*0.0006,0.01,16),side*0.214,0.932+j*0.019,-0.008),side > 0 ? 'foreR' : 'foreL');
      }
      const edge = [0.43,0.57,0.74,0.81,0.85,0.92].map((u,j) =>
        torso(u, FRONT + side*(gap(u)+[0,0.24,0.48,0.61,0.38,0.56][j]),0.029));
      b.add(braid, limb(edge,edge.map(()=>0.0035),1,18,5),'chest');
      if (side < 0 && W.neck === 'tie') {
        for (let j = 0; j < 4; j++) {
          const [x,y,z] = torso(0.645, FRONT - 0.43 - j*0.105,0.026);
          b.add({c:[0xa42834,0xf3c45a,0x3880b5,0xf4ebdb][j],r:0.6},at(box(0.016,0.021,0.007),x,y,z,0,0.36),'chest');
        }
      }
    }
    b.add(GOLD, [1, -1].map((s) => at(box(0.066, 0.009, 0.050, 0.004), s * 0.150, 1.432, 0.003, 0, 0, -s * 0.36)), 'chest'); const [x, y, z] = torso(0.66, FRONT + 0.72, 0.017); b.add({ c: 0xf4f2ec, r: 0.8 }, [at(box(0.034, 0.018, 0.004, 0.002), x, y, z, 0, -0.55), at(box(0.014, 0.026, 0.004, 0.002), x - 0.004, y + 0.008, z, 0, -0.55, 0.3)], 'chest'); return;
  }
  if (W.over === 'slicker') {
    const f: Finish = { c, r: 0.30, k: 0.7 }, band: Finish = { c: shade(c, 0.80), r: 0.4, k: 0.4 }; wrap(f, -0.02, 0.965, () => 0.02, 0.018); b.add(f, surf(8, 40, (u, v) => { const p = torso(0, v * TAU, 0.020 + u * 0.016); return [p[0], p[1] - u * 0.075, p[2]]; }), 'hips'); b.add(band, surf(26, 5, (u, v) => torso(u * 0.93, FRONT + (v - 0.5) * 0.24, 0.023)), 'chest', 'hips', WAIST, 0.08); b.add(band, at(ring(0.083, 0.017), 0, 1.468, 0.008, 0.10), 'chest');
    if (next()) stormGear(b, torso, f);
    for (const s of [1, -1]) { longSleeve(b, f, band, s, 0.010); b.add(band, surf(4, 8, (u, v) => torso(0.13 + u * 0.11, FRONT + s * (0.36 + v * 0.46), 0.024)), 'chest', 'hips', WAIST, 0.08); } for (const u of [0.10, 0.30, 0.50, 0.70, 0.86]) { const [x, y, z] = torso(u, FRONT, 0.028); b.add({ c: 0xc9ced4, r: 0.25, m: 0.9 }, ball(0.0075, x, y, z, 1, 1, 0.5, 10), 'chest', 'hips', WAIST, 0.08); } return;
  }
  const f: Finish = { c, r: 0.84 }, gap = (u: number) => -0.02 + 1.05 * Math.max(0, u - 0.36); wrap(f, 0.02, 0.90, (u) => gap(0.02 + u * 0.88), 0.010); lapel({ c: shade(c, 0.76), r: 0.8 }, 0.36, 0.88, gap, 0.10, 0.013); for (const u of [0.09, 0.17, 0.25, 0.33]) { const [x, y, z] = torso(u, FRONT + 0.07, 0.015); b.add(GOLD, ball(0.0062, x, y, z, 1, 1, 0.55, 10), 'chest', 'hips', WAIST, 0.08); }
  b.add(GOLD, limb([torso(0.17, FRONT + 0.10, 0.015), torso(0.115, FRONT + 0.34, 0.016), torso(0.16, FRONT + 0.60, 0.015)], [0.0019, 0.0019, 0.0019], 1, 14, 5), 'chest', 'hips', WAIST, 0.08);
}

/** An open tube of cloth or rubber round a leg. */
const tubeOf = (x: number, z: number, y0: number, y1: number, r0: number, r1: number) => surf(6, 22, (u, v) => { const a = v * TAU, r = r0 + (r1 - r0) * u; return [x + Math.cos(a) * r, y0 + (y1 - y0) * u, z + Math.sin(a) * r]; });
/** Trousers, shorts or overalls, and what is on the feet. */
export function below(b: Body, o: Look, W: Wear, torso: Torso, sk: Finish, w: number) {
  const lg: Finish = { c: o.legs, r: 0.9 }, hem: Finish = { c: shade(o.legs, 0.82), r: 0.92 }, short = W.bottom === 'shorts', shoe: Finish = { c: W.shoec, r: 0.68 };
  b.add(lg, limb([[0, 0.985, 0.002], [0, 0.90, 0.002], [0, 0.82, 0.002]], [0.126 * w, 0.140 * w, 0.088], 0.72, 10, 20), 'hips');
  if (W.bottom === 'overalls') {
    b.add(lg, [surf(14, 40, (u, v) => torso(-0.01 + u * 0.30, v * TAU, 0.0065)), surf(12, 14, (u, v) => torso(0.28 + u * 0.36, FRONT + (v - 0.5) * (1.62 - u * 0.30), 0.0075))], 'chest', 'hips', WAIST, 0.08); b.add(hem, surf(6, 10, (u, v) => torso(0.42 + u * 0.13, FRONT + (v - 0.5) * 0.72, 0.0115)), 'chest', 'hips', WAIST, 0.08);
    for (const s of [1, -1]) { b.add(lg, limb([torso(0.62, FRONT + s * 0.56, 0.010), torso(0.84, FRONT + s * 0.70, 0.012), [s * 0.098, 1.446, 0.003], torso(0.80, Math.PI / 2 - s * 0.55, 0.012), torso(0.28, Math.PI / 2 - s * 0.18, 0.010)], [0.018, 0.018, 0.018, 0.018, 0.018], 0.28, 30, 8), 'chest', 'hips', WAIST, 0.08); const [x, y, z] = torso(0.615, FRONT + s * 0.56, 0.016); b.add({ c: 0xc9a24a, r: 0.3, m: 0.9 }, ball(0.0095, x, y, z, 1, 1, 0.5, 10), 'chest'); }
  }
  for (const s of [1, -1]) {
    const thigh = s > 0 ? 'thighR' : 'thighL', shin = s > 0 ? 'shinR' : 'shinL', f = s * (LX + 0.010), a = s * (LX + 0.008), leg: P3[] = [[s * LX * 0.92, HIP + 0.03, 0.004], [s * LX, 0.70, 0.002], [s * (LX + 0.006), KNEE, 0], [a, 0.27, 0.006], [a, 0.085, 0.008]];
    if (short) {
      b.add(lg, limb([[s * LX * 0.92, HIP + 0.03, 0.004], [s * LX * 0.98, 0.74, 0.002], [s * (LX + 0.004), 0.565, 0.001]], [0.075 * w, 0.081 * w, 0.077], 1, 16, 18), thigh); b.add(hem, tubeOf(s * (LX + 0.004), 0.001, 0.622, 0.552, 0.0785, 0.0815), thigh); b.add(sk, limb([[s * LX, 0.66, 0.002], [s * (LX + 0.006), KNEE, -0.002], [a, 0.30, 0.012], [a, 0.075, 0.010]], [0.060, 0.050, 0.050, 0.031], 1, 22, 16), thigh, shin, KNEE, 0.055);
      if (W.socks) { b.add({ c: o.sock, r: 0.97, s: S.knit }, knit(limb([[a, 0.31, 0.011], [a, 0.20, 0.012], [a, 0.070, 0.010]], [0.052, 0.049, 0.036], 1, 12, 18), 16, 30), shin); for (const [y, col] of [[0.292, o.stripe], [0.268, o.stripe2]] as const) b.add({ c: col, r: 0.95 }, at(ring(0.0505, 0.0062, 1, 1, 24), a, y, 0.011), shin); }
    } else { b.add(lg, limb(leg, [0.074 * w, 0.077 * w, 0.059, 0.054, 0.048], 1, 26, 16), thigh, shin, KNEE, 0.055); if (W.shoes !== 'boots') b.add(hem, tubeOf(a, 0.008, 0.135, 0.078, 0.0535, 0.0520), shin); }
    const foot = (q: Finish, k = 1) => b.add(q, limb([[f, 0.052, 0.058], [f, 0.060, 0], [f, 0.050, -0.084], [f + s * 0.004, 0.040, -0.165]], [0.037 * k, 0.045 * k, 0.042 * k, 0.029 * k], 0.88, 14, 12), shin), sole = (c: number, h = 0.022) => b.add({ c, r: 0.85 }, at(box(0.090, h, 0.262, 0.010), f, h / 2 + 0.001, -0.052), shin), bare: Finish = W.socks ? { c: o.sock, r: 0.97, s: S.knit } : sk;
    if (W.shoes === 'boots') { const r: Finish = { ...shoe, r: 0.26, k: 0.8 }; foot(r, 1.10); b.add(r, tubeOf(a, 0.009, 0.345, 0.040, 0.0665, 0.0555), shin); b.add({ c: shade(W.shoec, 0.7), r: 0.4, k: 0.5 }, at(ring(0.0660, 0.0062, 1, 1, 24), a, 0.342, 0.009), shin); sole(0xe9e4d8, 0.026); }
    else if (W.shoes === 'flipflops') { foot(bare, 0.88); b.add(shoe, at(box(0.092, 0.016, 0.262, 0.007), f, 0.009, -0.052), shin); b.add({ c: shade(W.shoec, 0.72), r: 0.5 }, [1, -1].map((k) => limb([[f, 0.066, -0.118], [f + k * 0.030, 0.076, -0.070], [f + k * 0.043, 0.020, -0.010]], [0.0052, 0.0062, 0.0058], 1, 10, 7)), shin); }
    else if (W.shoes === 'loafers') { foot({ c: W.shoec, r: 0.42, k: 0.3 }); b.add({ c: shade(W.shoec, 1.35), r: 0.6 }, limb([[f - 0.030, 0.070, -0.052], [f, 0.094, -0.060], [f + 0.030, 0.070, -0.052]], [0.007, 0.010, 0.007], 0.6, 10, 8), shin); sole(0xf0ebdf, 0.016); }
    else if (W.shoes === 'none') foot(bare, 0.92);
    else { foot(shoe); b.add({ c: shade(o.top, 0.9), r: 0.8 }, at(box(0.038, 0.012, 0.065, 0.004), f, 0.072, -0.048, 0.28), shin); sole(0x262930); }
  }
}

/** Something round the neck. */
export function neck(b: Body, W: Wear, torso: Torso) {
  const c = W.neckc, f: Finish = { c, r: 0.84 }, front = (u: number, out: number) => torso(u, FRONT, out), y0 = 1.466, up = W.over === 'none' ? 0 : 0.014;
  if (W.neck === 'bandana') { b.add(f, [at(ring(0.074, 0.0145), 0, y0, 0.004, 0.12), surf(12, 12, (u, v) => { const p = torso(0.915 - u * 0.26, FRONT + (v - 0.5) * 1.9 * (1 - u), 0.012 + up + 0.006 * Math.sin(v * 12) * (1 - u)); return p; }), ball(0.017, 0, y0 + 0.002, 0.090, 1.2, 0.8, 0.8)], 'chest'); b.add({ c: 0xf4f2ec, r: 0.85 }, [[0.80, -0.34], [0.80, 0.34], [0.78, 0], [0.71, -0.14], [0.71, 0.14]].map(([u, a]) => spot((du, da) => torso(u + du, FRONT + a + da, 0.019 + up), 0.010, 0.038)), 'chest'); }
  if (W.neck === 'bow') { const [, y, z] = front(0.885, 0.018 + up); b.add(f, [...[1, -1].map((s) => limb([[s * 0.004, y, z - 0.006], [s * 0.034, y + 0.002, z - 0.010], [s * 0.066, y, z + 0.002]], [0.0065, 0.0105, 0.0125], 2.5, 12, 14)), ball(0.0165, 0, y, z - 0.012, 0.9, 1, 0.8)], 'chest'); }
  if (W.neck === 'tie') { b.add(f, [at(ring(0.069, 0.0062), 0, y0 + 0.002, 0.004, 0.14), ball(0.017, 0, 1.436, front(0.89, 0.012 + up)[2], 1, 1.05, 0.62), surf(24, 6, (u, v) => { const half = u < 0.9 ? 0.012 + 0.019 * u : 0.029 * (1 - (u - 0.9) / 0.1), p = front(0.87 - u * 0.64, 0.010 + up); return [(v - 0.5) * 2 * half, p[1], p[2] - 0.004 * Math.cos((v - 0.5) * Math.PI)]; })], 'chest', 'hips', WAIST, 0.08); }
  if (W.neck === 'scarf') { const k: Finish = { c, r: 0.98, s: S.knit }, e: Finish = { c: shade(c, 0.72), r: 0.98, s: S.knit }, a = torso(0.86, FRONT + 0.42, 0.020 + up), m = torso(0.62, FRONT + 0.50, 0.022 + up), z = torso(0.36, FRONT + 0.52, 0.020 + up); b.add(k, [knit(at(ring(0.082, 0.026, 1.02, 1), 0, 1.470, 0.004, 0.10), 44, 9), knit(at(ring(0.086, 0.021, 1.02, 1), 0, 1.442, 0.002, 0.16), 44, 8), knit(limb([a, m, z], [0.030, 0.034, 0.034], 0.34, 16, 12), 24, 14)], 'chest', 'hips', WAIST, 0.08); b.add(e, knit(limb([torso(0.50, FRONT + 0.51, 0.022 + up), torso(0.36, FRONT + 0.52, 0.021 + up)], [0.0365, 0.0365], 0.36, 10, 12), 12, 14), 'chest', 'hips', WAIST, 0.08); }
  if (W.neck === 'chain') { const l = Array.from({ length: 25 }, (_, i) => { const a = (i / 24 - 0.5) * 2.5; return torso(0.90 - 0.24 * Math.cos(a) ** 2, FRONT + a * 0.86, 0.007 + up); }); b.add(GOLD, l.map((p, i) => ball(0.0062, ...p, i % 2 ? 1 : 0.6, 1, 0.8, 8)), 'chest'); const [x, y, z] = front(0.61, 0.010 + up); b.add(GOLD, [at(cyl(0.021, 0.021, 0.005, 24).rotateX(Math.PI / 2), x, y, z), at(new THREE.TorusGeometry(0.021, 0.003, 6, 24), x, y, z - 0.002)], 'chest'); }
  if (W.neck === 'lei') { const n = 22, cols = [c, 0xf4f2ec, 0xffd257]; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, fr = Math.max(0, -Math.sin(a)), p = torso(0.90 - 0.24 * fr, a, 0.020 + up); b.add({ c: cols[i % 3], r: 0.85 }, Array.from({ length: 5 }, (_, k) => { const q = (k / 5) * TAU; return ball(0.0115, p[0] + Math.cos(q) * 0.012 * Math.abs(Math.sin(a)), p[1] + Math.sin(q) * 0.012, p[2] + Math.cos(q) * 0.012 * Math.cos(a), 1, 1, 0.8, 7); }), 'chest'); } }
}
export function hands(b: Body, W: Wear) {
  if (W.watch) { const h = -(SX + 0.036); b.add({ c: 0x23262d, r: 0.6 }, limb([[h, 0.892, -0.009], [h, 0.876, -0.010]], [0.031, 0.031], 1, 4, 16), 'foreL'); b.add(GOLD, at(cyl(0.017, 0.017, 0.010, 20).rotateZ(Math.PI / 2), h - 0.031, 0.884, -0.010), 'foreL'); b.add({ c: 0xf4f2ec, r: 0.2, k: 1 }, at(cyl(0.0135, 0.0135, 0.0112, 20).rotateZ(Math.PI / 2), h - 0.032, 0.884, -0.010), 'foreL'); }
}

/** The hats that came later. `on` fits a part to the head. False if it isn't one of them. */
export function newHat(b: Body, o: Look, W: Wear, on: (g: THREE.BufferGeometry, up?: number, fwd?: number) => THREE.BufferGeometry, dome: (r: number, h: number) => THREE.BufferGeometry): boolean {
  const col = (d: number) => (W.hatc < 0 ? d : W.hatc), oval = <T extends THREE.BufferGeometry>(g: T) => { g.scale(0.93, 1, 1.06); return g; }, lathe = (l: number[][], n = 36) => oval(new THREE.LatheGeometry(V(l), n)), add = (f: Finish, ...g: THREE.BufferGeometry[]) => b.add(f, g.map((q) => on(q)), 'head'), band: Finish = { c: o.stripe, r: 0.8 };
  const peak = (len: number, wide: number, droop: number) => surf(8, 22, (u, v) => { const a = (v - 0.5) * wide, r = 0.088 + u * len * Math.cos(a * 0.62); return [Math.sin(a) * r * 0.93, 0.004 - u * droop - 0.010 * u * a * a, -Math.cos(a) * r * 1.06]; });
  switch (o.hat) {
    case 'cap': { const f: Finish = { c: col(0x1f3a63), r: 0.86 }; add(f, dome(0.0965, 0.092), peak(0.074, 1.95, 0.016), ball(0.008, 0, 0.094, 0, 1, 0.6, 1)); add({ c: shade(f.c, 0.72), r: 0.9 }, oval(ring(0.0965, 0.0034)), ...[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI; return limb([-1, -0.7, 0, 0.7, 1].map((k) => { const q = k * 1.5; return [Math.sin(q) * Math.cos(a) * 0.0875, Math.cos(q) * 0.093, Math.sin(q) * Math.sin(a) * 0.1015] as P3; }), [0.0014, 0.0014, 0.0014], 1, 20, 5); })); add({ c: 0xf4f2ec, r: 0.8 }, at(cyl(0.019, 0.019, 0.004, 22).rotateX(Math.PI / 2), 0, 0.046, -0.0935, 0.42)); add(band, at(box(0.007, 0.022, 0.004, 0.001), 0, 0.045, -0.0965, 0.42), at(box(0.020, 0.005, 0.004, 0.001), 0, 0.038, -0.0975, 0.42)); return true; }
    case 'bucket': { const f: Finish = { c: col(0xc9b48f), r: 0.92 }; add(f, lathe([[0, 0.086], [0.066, 0.086], [0.083, 0.078], [0.096, 0.012], [0.100, 0.002], [0.146, -0.030]])); add({ c: shade(f.c, 0.76), r: 0.92 }, oval(ring(0.146, 0.0030)).translate(0, -0.030, 0), oval(ring(0.124, 0.0014)).translate(0, -0.014, 0)); add(band, lathe([[0.0965, 0.028], [0.1005, 0.004]])); return true; }
    case 'sailor': { const f: Finish = { c: col(0xf7f5ef), r: 0.84 }; add(f, dome(0.095, 0.078), lathe([[0.095, -0.006], [0.110, -0.004], [0.121, 0.040], [0.117, 0.046], [0.108, 0.040], [0.099, 0.004]])); add({ c: shade(f.c, 0.84), r: 0.86 }, oval(ring(0.115, 0.0016)).translate(0, 0.018, 0), oval(ring(0.119, 0.0016)).translate(0, 0.032, 0)); return true; }
    case 'pirate': { const f: Finish = { c: col(0x17181d), r: 0.86 }, y = (u: number, a: number) => u * u * 0.094 * (0.5 + 0.5 * Math.cos(3 * (a - FRONT))) ** 0.8 - 0.004, r = (u: number, a: number) => 0.090 + u * (0.088 - 0.050 * (0.5 + 0.5 * Math.cos(3 * (a - FRONT)))); add(f, dome(0.0955, 0.090), surf(10, 72, (u, v) => { const a = v * TAU; return [Math.cos(a) * r(u, a) * 0.95, y(u, a), Math.sin(a) * r(u, a) * 1.05]; })); add(GOLD, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * TAU; return new THREE.Vector3(Math.cos(a) * r(1, a) * 0.95, y(1, a), Math.sin(a) * r(1, a) * 1.05); }), true), 90, 0.0032, 6, true)); add({ c: 0xf4f2ec, r: 0.6 }, ball(0.0165, 0, 0.052, -0.126, 1, 0.95, 0.42), at(box(0.017, 0.012, 0.007, 0.003), 0, 0.039, -0.124), ...[1, -1].map((s) => at(box(0.058, 0.0062, 0.005, 0.002), 0, 0.036, -0.121, 0, 0, s * 0.5))); add({ c: 0x101114, r: 0.8 }, ...[1, -1].map((s) => ball(0.0046, s * 0.0062, 0.053, -0.1325, 1, 1.1, 0.5, 8))); return true; }
    case 'cowboy': { const f: Finish = { c: col(0x8a5a34), r: 0.88 }; add(f, surf(16, 40, (u, v) => { const a = v * TAU, q = u * 1.57, dent = 0.024 * Math.exp(-((Math.cos(a) * Math.sin(q)) ** 2) / 0.05) * (1 - u) ** 0.7; return [Math.cos(a) * Math.sin(q) ** 0.62 * 0.089, 0.118 * Math.cos(q) ** 0.62 - dent, Math.sin(a) * Math.sin(q) ** 0.62 * 0.101]; }), surf(8, 52, (u, v) => { const a = v * TAU, R = 0.088 + u * 0.088; return [Math.cos(a) * R * 0.94, 0.056 * u * u * Math.cos(a) ** 2 - 0.016 * u * Math.sin(a) ** 2, Math.sin(a) * R * 1.10]; })); add({ c: 0x2b1c12, r: 0.6 }, lathe([[0.0965, 0.022], [0.0985, 0.002]])); add(GOLD, ball(0.008, 0.092, 0.012, 0, 0.5, 1, 1, 10)); return true; }
    case 'tophat': { const f: Finish = { c: col(0x17181d), r: 0.34, k: 0.4 }; add(f, lathe([[0, 0.160], [0.094, 0.160], [0.099, 0.154], [0.090, 0.080], [0.094, 0.002], [0.136, 0.000], [0.142, 0.006], [0.138, 0.010], [0.098, 0.006]])); add({ ...band, r: 0.4 }, lathe([[0.0925, 0.036], [0.0962, 0.006]])); return true; }
    case 'crown': { const f: Finish = { ...GOLD, c: col(0xf0b92e) }; add(f, surf(6, 80, (u, v) => { const a = v * TAU, k = Math.abs(((v * 8) % 1) - 0.5) * 2, h = 0.034 + 0.046 * k; return [Math.cos(a) * (0.094 + u * 0.012) * 0.93, u * h, Math.sin(a) * (0.094 + u * 0.012) * 1.06]; }), oval(ring(0.095, 0.0052)), ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * TAU; return ball(0.0068, Math.cos(a) * 0.0995, 0.083, Math.sin(a) * 0.1135, 1, 1, 1, 9); })); for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; add({ c: [0xd12f3c, 0x2f7bff, 0x2a9d5c][i % 3], r: 0.08, k: 1 }, ball(0.0082, Math.cos(a) * 0.0925, 0.019, Math.sin(a) * 0.1055, 0.8, 1, 0.8, 10)); } add({ c: 0x8c2236, r: 0.95 }, dome(0.088, 0.048)); return true; }
    case 'party': { const f: Finish = { c: col(0xd9679a), r: 0.6 }, n = 7; for (let i = 0; i < n; i++) { const a = i / n, c = (i + 1) / n; add(i % 2 ? { c: 0xf4f2ec, r: 0.6 } : f, lathe([[0.082 * (1 - a) + 0.002, a * 0.160], [0.082 * (1 - c) + 0.002, c * 0.160]])); } add(band, ...Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * TAU; return ball(0.011, Math.cos(a) * 0.010, 0.162 + 0.005 * Math.sin(a * 2), Math.sin(a) * 0.010, 1, 1, 1, 8); })); return true; }
    case 'viking': { const f: Finish = { c: col(0x9aa3ad), r: 0.34, m: 0.85 }; add(f, dome(0.0975, 0.098)); add({ c: 0x8a6a34, r: 0.4, m: 0.7 }, lathe([[0.0985, 0.020], [0.1015, -0.006]]), limb([[0, 0.006, -0.107], [0, 0.066, -0.085], [0, 0.101, 0], [0, 0.066, 0.085], [0, 0.006, 0.107]], [0.0095, 0.0095, 0.0095], 0.4, 26, 8)); for (const s of [1, -1]) { add({ c: 0xefe6d0, r: 0.45, k: 0.3 }, limb([[s * 0.086, 0.030, 0], [s * 0.128, 0.042, -0.004], [s * 0.152, 0.086, -0.010], [s * 0.143, 0.136, -0.014]], [0.022, 0.019, 0.013, 0.003], 1, 18, 14)); add({ c: 0x8a6a34, r: 0.4, m: 0.7 }, at(new THREE.TorusGeometry(0.0225, 0.0045, 7, 20).rotateY(Math.PI / 2), s * 0.096, 0.032, 0, 0, 0, s * 0.2)); } return true; }
    case 'headphones': { const f: Finish = { c: col(0x23262d), r: 0.4, k: 0.4 }; add(f, limb(Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI; return [Math.cos(a) * 0.105, -0.020 + Math.sin(a) * 0.092, 0.004] as P3; }), [0.009, 0.011, 0.009], 0.55, 30, 10), ...[1, -1].map((s) => at(cyl(0.036, 0.038, 0.024, 26).rotateZ(Math.PI / 2), s * 0.108, -0.034, 0.002))); add(band, ...[1, -1].map((s) => at(cyl(0.024, 0.024, 0.004, 22).rotateZ(Math.PI / 2), s * 0.122, -0.034, 0.002))); add({ c: 0x101216, r: 0.9 }, ...[1, -1].map((s) => at(new THREE.TorusGeometry(0.028, 0.010, 8, 22).rotateY(Math.PI / 2), s * 0.096, -0.034, 0.002))); return true; }
  }
  return false;
}
