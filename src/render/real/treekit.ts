// The new trees, 1 high, standing at the origin: bark on trunk and limbs, and foliage on flat cards cut out by a picture.
// They come in the order of the old ones (trees.ts), which decides where each kind grows and how thick its solid trunk is.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';
import { FROND, LEAVES, NEEDLES, SPRAY } from './leafart.ts';

type P3 = [number, number, number];
type Blob5 = [number, number, number, number, number]; // x, y, z, radius, height ratio
/** 2 for close by, 1 for the middle distance and phones, 0 for the light level. */
export type Fine = 0 | 1 | 2;
const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], norm = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Collects triangles. aL holds: 1 for leaves, how much light gets there, how red the bark is, and how far it swings in the wind. */
class Wood {
  private p: number[] = []; private n: number[] = []; private t: number[] = []; private l: number[] = []; readonly R: () => number; private red: number;
  constructor(seed: number, red = 0) { this.R = rng(seed); this.red = red; }
  private at(p: P3, n: P3, u: number, v: number, l: [number, number, number, number]) { this.p.push(...p); this.n.push(...n); this.t.push(u, v); this.l.push(...l); }
  /** A round, tapering stem through some points. Optional `flute` sculpts old-growth root buttresses near ground level. */
  stem(pts: P3[], rs: number[], sides: number, shade = 1, flute = 0) {
    const ring = (i: number, k: number): [P3, P3] => {
      const d = norm(add(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(0, i - 1)], -1)),
        x = norm(cross(d, Math.abs(d[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0])),
        y = cross(d, x),
        a = (k / sides) * Math.PI * 2,
        o: P3 = add([x[0] * Math.cos(a), x[1] * Math.cos(a), x[2] * Math.cos(a)], y, Math.sin(a)),
        fl = flute ? 1 + flute * Math.exp(-Math.max(0, pts[i][1]) * 16) * (0.65 * Math.cos(a * 5 + 0.4) + 0.35 * Math.sin(a * 3 - 0.8)) : 1;
      return [add(pts[i], o, rs[i] * fl), o];
    };
    for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < sides; k++) { const q = [[i, k], [i, k + 1], [i + 1, k + 1], [i + 1, k]].map(([a, b]) => [...ring(a, b), b / sides, pts[a][1]] as [P3, P3, number, number]); for (const e of [0, 1, 2, 0, 2, 3]) this.at(q[e][0], q[e][1], q[e][2], q[e][3], [0, shade, this.red, 0.2]); }
  }
  /** A card with its middle at c, reaching s along both a and b. */
  card(c: P3, a: P3, b: P3, s: number, cell: number, n: P3, shade: number) {
    const [u0, v0] = [(cell & 1) * 0.5, (cell >> 1) * 0.5]; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) this.at(add(add(c, a, (u * 2 - 1) * s), b, (v * 2 - 1) * s), n, u0 + u * 0.5, v0 + v * 0.5, [1, shade, 0, 1]);
  }
  /** A strip of foliage along a line, `w` wide to either side in the direction `b`, from the foot of its picture to the tip. */
  strip(pts: P3[], b: P3, w: number, cell: number, n: P3, s0: number, s1: number, half: -1 | 0 | 1 = 0) {
    const [u0, v0] = [(cell & 1) * 0.5, (cell >> 1) * 0.5], K = pts.length - 1, lo = half > 0 ? 0 : -1, hi = half < 0 ? 0 : 1;
    for (let i = 0; i < K; i++) for (const [e, v] of [[0, lo], [1, lo], [1, hi], [0, lo], [1, hi], [0, hi]]) { const u = (i + e) / K; this.at(add(pts[i + e], b, v * w), n, u0 + u * 0.5, v0 + (v * 0.5 + 0.5) * 0.5, [1, s0 + (s1 - s0) * u, 0, 0.4 + 0.6 * u]); }
  }
  /** The same strip folded along its middle, both halves dipping by `dip`, so that close by it doesn't look like a sheet. */
  bough(pts: P3[], b: P3, dip: number, w: number, cell: number, n: P3, s0: number, s1: number) { this.strip(pts, norm(add(b, [0, 1, 0], dip)), w, cell, n, s0, s1, -1); this.strip(pts, norm(add(b, [0, 1, 0], -dip)), w, cell, n, s0, s1, 1); }
  /** Brings foliage that sticks out back inside a height of 1.02 and a width of `wide`, since a few big cards reach further than many small ones. Nothing below `foot` moves up or down. */
  trim(foot: number, wide: number) {
    const { p, l } = this; let top = 0, r = 0; for (let i = 0; i < p.length; i += 3) { top = Math.max(top, p[i + 1]); if (l[(i / 3) * 4]) r = Math.max(r, Math.hypot(p[i], p[i + 2])); }
    const ky = Math.min(1, (1.02 - foot) / (top - foot)), k = Math.min(1, wide / r); for (let i = 0; i < p.length; i += 3) { if (p[i + 1] > foot) p[i + 1] = foot + (p[i + 1] - foot) * ky; if (l[(i / 3) * 4]) { p[i] *= k; p[i + 2] *= k; } } return this;
  }
  done() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.t, 2], ['aL', this.l, 4]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n)); return g; }
}

/** Tall, straight and red, bare below, with short drooping branches. At full close-up LOD (`f === 2`), sculpted fluted roots, subtle trunk curve, asymmetrical tiered old-growth boughs with light gaps, and woody undersides. */
function redwood(f: Fine) {
  const w = new Wood(5, 1), { R } = w;
  if (f === 2) {
    const hs = [-0.04, 0.006, 0.028, 0.085, 0.22, 0.46, 0.74, 1];
    const r = (y: number) => 0.0046 + 0.0285 * Math.pow(1 - Math.max(0, y), 0.86) + 0.021 * Math.exp(-Math.max(0, y) * 35);
    const axis = (y: number): P3 => {
      const m = Math.max(0, y), sw = Math.sin(m * Math.PI * 1.12);
      return [0.0085 * sw + 0.0035 * Math.sin(m * 5.1), y, -0.0062 * sw + 0.0028 * (Math.cos(m * 4.2) - 1)];
    };
    w.stem(hs.map(axis), hs.map(r), 12, 1, 0.24);
    // Six irregular old-growth canopy tiers (totalling n = 156 boughs, within 1700-tri LOD2 budget) with deliberate vertical sky/light gaps between shelves.
    const tiers: [number, number, number, number, number][] = [
      // [centerY, halfBand, count, reachScale, biasAngle]
      [0.37, 0.032, 25, 0.92, 0.4],
      [0.48, 0.034, 30, 1.16, 2.3],
      [0.60, 0.034, 30, 1.08, 4.6],
      [0.71, 0.032, 28, 0.96, 1.1],
      [0.82, 0.030, 25, 0.82, 3.7],
      [0.92, 0.028, 18, 0.66, 5.4],
    ];
    let idx = 0;
    tiers.forEach(([cy, band, count, reachK, biasA], ti) => {
      for (let j = 0; j < count; j++, idx++) {
        const u = (j + 0.2 + 0.6 * R()) / count;
        const y = Math.min(0.985, Math.max(0.32, cy + (u * 2 - 1) * band + (R() - 0.5) * 0.012));
        const t = Math.max(0, Math.min(1, (y - 0.34) / 0.65));
        // Cluster boughs asymmetrically around each tier's favoured azimuths so light and mist slice between limbs.
        const a = j * 2.39996 + ti * 1.17 + (R() - 0.5) * 0.55;
        const asym = 0.72 + 0.38 * Math.cos(a - biasA) + 0.22 * Math.sin(a * 2 + ti * 1.9);
        const major = ti < 4 && j % 3 === 0;
        const L = (0.162 * Math.pow(1 - t, 0.56) * reachK * Math.max(0.42, asym) * (major ? 1.12 + 0.28 * R() : 0.64 + 0.48 * R()) + 0.020);
        const droop = (major ? 0.50 : 0.42) + 0.14 * (1 - t) * R();
        const up = -0.44 + 1.02 * t + (R() - 0.5) * 0.24;
        const dir: P3 = [Math.cos(a), 0, Math.sin(a)], b0: P3 = [-dir[2], 0, dir[0]], tr = axis(y);
        const from: P3 = [tr[0] + dir[0] * r(y) * 0.55, y, tr[2] + dir[2] * r(y) * 0.55];
        const line = (k: number): P3 => add(add(from, dir, L * k), [0, 1, 0], L * (up * k - droop * k * k + 0.09 * k * k * k));
        const pts = (major ? [0, 0.5, 1] : [0, 1]).map(line);
        const nn = norm([dir[0] * 0.78, 0.64, dir[2] * 0.78]), wide = L * (major ? 0.54 : 0.48) + 0.008, s = 0.50 + 0.36 * t;
        const roll = (R() - 0.5) * 0.95, b1 = norm([b0[0], Math.sin(roll), b0[2]]);
        if (ti < 5) w.bough(pts, b1, major ? 0.46 : 0.38, wide, SPRAY, nn, s * 0.65, s + 0.17);
        else w.strip(pts, b1, wide, SPRAY, nn, s * 0.62, s + 0.16);
        if (major || ti === 5 || (ti < 4 && j % 2 === 1)) w.strip([pts[0], pts[pts.length - 1]], norm([b0[0] * 0.35, 1, b0[2] * 0.35]), wide * 0.72, SPRAY, nn, s * 0.54, s + 0.05);
        // Richer visible woody structural branch undersides reaching out beneath major boughs.
        if (major) {
          const under = (k: number): P3 => add(line(k), [0, -1, 0], 0.0035 + 0.004 * k);
          const br = 0.0052 * (1 - 0.42 * t);
          w.stem([from, under(0.32), under(0.68)], [br, br * 0.54, 0.001], 3, 0.62);
        } else if (ti < 3 && j % 4 === 1) {
          w.stem([from, add(line(0.45), [0, -1, 0], 0.003)], [0.0032, 0.001], 3, 0.66);
        }
      }
    });
    const top = axis(0.93), tip = axis(1.02);
    w.strip([top, tip], [1, 0, 0], 0.024, SPRAY, [0, 1, 0], 0.9, 1.05);
    w.strip([top, tip], [0, 0, 1], 0.024, SPRAY, [0, 1, 0], 0.9, 1.05);
    return w.done();
  }
  const n = [34, 76, 130][f], hs = f ? [-0.04, 0.03, 0.5, 1] : [-0.04, 1], r = (y: number) => 0.0045 + 0.0285 * Math.pow(1 - Math.max(0, y), 0.85) + 0.016 * Math.exp(-Math.max(0, y) * 45);
  w.stem(hs.map((y) => [0, y, 0] as P3), hs.map(r), [4, 6, 11][f]);
  for (let i = 0; i < n; i++) {
    const t = (i + R() * 0.8) / n, y = 0.37 + 0.62 * Math.pow(t, 0.92), a = i * 2.39996 + R() * 0.5, L = (0.158 * Math.pow(1 - t, 0.62) * (0.62 + 0.55 * R()) + 0.022) * (t < 0.12 ? 0.75 : 1), up = -0.35 + 0.95 * t, dir: P3 = [Math.cos(a), 0, Math.sin(a)], b0: P3 = [-dir[2], 0, dir[0]], from: P3 = [dir[0] * r(y) * 0.6, y, dir[2] * r(y) * 0.6];
    const line = (k: number): P3 => add(add(from, dir, L * k), [0, 1, 0], L * (up * k - 0.42 * k * k)), pts = [0, 1].map(line), nn = norm([dir[0] * 0.8, 0.62, dir[2] * 0.8]), wide = L * [0.80, 0.66, 0.50][f] + 0.008, s = 0.52 + 0.34 * t;
    const roll = (R() - 0.5) * 0.9; { const b1 = norm([b0[0], Math.sin(roll), b0[2]]); w.strip(pts, b1, wide, SPRAY, nn, s * 0.62, s + 0.16); } if (f || i % 2) w.strip([pts[0], pts[pts.length - 1]], norm([b0[0] * 0.35, 1, b0[2] * 0.35]), wide * 0.72, SPRAY, nn, s * 0.55, s + 0.04);
  }
  w.strip([[0, 0.93, 0], [0, 1.02, 0]], [1, 0, 0], 0.022, SPRAY, [0, 1, 0], 0.9, 1.05); w.strip([[0, 0.93, 0], [0, 1.02, 0]], [0, 0, 1], 0.022, SPRAY, [0, 1, 0], 0.9, 1.05); return w.done();
}
interface Shape { seed: number; blobs: Blob5[]; /** Trunk: how high it forks, and how thick it is at the foot. */ fork: number; r: number; cell: number; /** Cards for each level, and their size at the finest. */ n: [number, number, number]; /** Baseline f=2 count used to keep f=0/f=1 card sizes unchanged when f=2 is enriched. */ nRef?: number; size: number; /** Lies flat, as cypress does. */ flat?: number; roots?: boolean; props?: boolean }
/** Anything with a rounded crown: limbs reach from the trunk to each part of it, and foliage sits mostly on the outside. */
function crowned(o: Shape, f: Fine) {
  const w = new Wood(o.seed), { R } = w, B = o.blobs, tot = B.reduce((a, b) => a + b[3] * b[3], 0), mid: P3 = [0, B.reduce((a, b) => a + b[1] * b[3] * b[3], 0) / tot, 0], lo = Math.min(...B.map((b) => b[1] - b[3] * b[4])), hi = Math.max(...B.map((b) => b[1] + b[3] * b[4])), fork: P3 = [0.012, o.fork, -0.008], sides = [4, 5, 9][f];
  w.stem(f === 2 ? [[0, -0.04, 0], [0, 0.012, 0], [0.004, 0.06, 0], fork] : [[0, -0.04, 0], fork], f === 2 ? [o.r * 1.5, o.r * 1.32, o.r, o.r * 0.72] : [o.r * 1.1, o.r * 0.72], sides);
  for (const b of f ? B : []) { const end: P3 = [b[0], b[1] + b[3] * 0.1, b[2]], half: P3 = [b[0] * 0.55 + (R() - 0.5) * 0.03, o.fork + (end[1] - o.fork) * 0.42, b[2] * 0.55 + (R() - 0.5) * 0.03]; w.stem([fork, half, end], [o.r * 0.60, o.r * 0.36, o.r * 0.12], f === 2 ? 6 : 3, 0.8); if (f === 2) for (let k = 0; k < 3; k++) { const a = R() * 6.283; w.stem([half, [b[0] + Math.cos(a) * b[3] * 0.65, b[1] + (R() - 0.3) * b[3] * b[4] * 0.6, b[2] + Math.sin(a) * b[3] * 0.65]], [o.r * 0.24, o.r * 0.06], 3, 0.7); } }
  if (o.roots || o.props) for (let i = 0, N = o.props ? 7 : [4, 6, 10][f]; i < N; i++) { const a = i * 1.05 + 0.3, q = o.props ? 0.10 + 0.13 * R() : 0.30 + 0.08 * R(), c = Math.cos(a), s = Math.sin(a); if (o.props) w.stem([[c * q, -0.05, s * q], [c * q * 1.1, 0.55, s * q * 1.1]], [0.016, 0.010], f === 2 ? 5 : 3, 0.7); else w.stem([[c * q, -0.12, s * q], [c * q * 0.75, 0.14, s * q * 0.75], [c * 0.02, 0.34, s * 0.02]], [0.010, 0.013, 0.015], 3, 0.75); }
  const n = o.n[f], big = o.size * (f === 2 ? 1 : Math.sqrt((o.nRef ?? o.n[2]) / n) * 0.94);
  B.forEach((b, bi) => { const m = Math.max(2, Math.round((n * b[3] * b[3]) / tot)); for (let i = 0; i < m; i++) {
    const y = 1 - (2 * (i + 0.5)) / m, a = i * 2.39996 + bi, q = Math.sqrt(1 - y * y), k = i % 5 === 4 ? 0.45 : 0.72 + 0.26 * R(), d: P3 = [q * Math.cos(a), y < 0 ? y * 0.7 : y, q * Math.sin(a)], c: P3 = [b[0] + d[0] * b[3] * k, b[1] + d[1] * b[3] * b[4] * k, b[2] + d[2] * b[3] * k];
    const out = norm(add(norm([d[0], d[1] / b[4], d[2]]), norm(add(c, mid, -1)), 0.8)), n0 = norm(add(out, [0, 1, 0], 0.25)), side = norm(cross(out, Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, out), t = R() * 6.283, e1 = norm(add([side[0] * Math.cos(t), side[1] * Math.cos(t), side[2] * Math.cos(t)], up, Math.sin(t))), e2 = cross(out, e1), s = big * (0.8 + 0.4 * R()) * (b[3] / 0.33 * 0.5 + 0.5);
    // How much sky gets there: less inside, underneath, and low in the crown.
    const lit = (0.48 + 0.30 * ((c[1] - lo) / (hi - lo)) + 0.26 * Math.max(0, d[1]) + 0.10 * R()) * (k < 0.6 ? 0.55 : 1), tip = norm(add(e2, out, (R() - 0.5) * 1.1)), low = o.flat ?? 1;
    if (o.cell === NEEDLES) { // boughs that reach outward in flat layers
      const dir = norm([out[0] + 0.25 * e1[0], out[1] * 0.35 + 0.16, out[2] + 0.25 * e1[2]]), b1 = norm(cross(dir, [0, 1, 0])), pts: P3[] = [add(c, dir, -s * 1.25), add(add(c, dir, s * 1.15), [0, 1, 0], -s * 0.22)], n1 = norm(add(n0, [0, 1, 0], 0.5)), tilt = (R() - 0.5) * 0.7;
      // Close by each bough is folded, with a second card standing through it. Those deep inside, where hardly any sky gets to, are a single card.
      const side1 = norm(add(b1, [0, 1, 0], tilt)), deep = f === 2 && k < 0.5; if (f === 2 && !deep) w.bough(pts, side1, 0.45, s * 1.0, NEEDLES, n1, lit * 0.78, lit * 1.12); else w.strip(pts, side1, s * 1.05, NEEDLES, n1, lit * 0.72, lit * 1.12); if (!deep && !(f === 2 && o.nRef && i % 3 === 1)) w.strip(pts, norm(add([0, 1, 0], b1, 0.45)), s * [0.72, 0.72, 0.5][f], NEEDLES, n1, lit * 0.74, lit); continue; }
    const sq = (v: P3): P3 => [v[0], v[1] * low, v[2]]; w.card(c, sq(e1), sq(tip), s, o.cell, n0, lit); w.card(c, sq(norm(add(e1, e2, 0.6))), sq(norm(add(out, e2, -0.35))), s * 0.95, o.cell, n0, lit * 0.94);
  } }); return w.trim(o.fork, 1.1 * Math.max(...B.map((b) => Math.hypot(b[0], b[2]) + b[3]))).done();
}
/** A curved stem with ring marks, and a head of long arching fronds, the oldest hanging. */
export function palm(f: Fine) {
  const w = new Wood(12), { R } = w, top: P3 = [0.0, 0.86, 0.0]; w.stem((f === 2 ? [0, 0.03, 0.25, 0.5, 0.75, 1] : f ? [0, 0.5, 1] : [0, 1]).map((t) => [0.05 * Math.sin(t * Math.PI), -0.03 + (top[1] + 0.03) * t, 0] as P3), f === 2 ? [0.036, 0.027, 0.021, 0.019, 0.018, 0.022] : f ? [0.030, 0.020, 0.019] : [0.028, 0.020], [4, 5, 9][f]);
  const N = [8, 13, 25][f], K = [2, 2, 5][f]; for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N, a = i * 2.39996 + R() * 0.2, L = 0.34 * (0.85 + 0.25 * R()) * (t < 0.12 ? 0.75 : 1), rise = 1.15 - 1.45 * t, d: P3 = [Math.cos(a), 0, Math.sin(a)], b: P3 = [-d[2], 0, d[0]], pts = Array.from({ length: K + 1 }, (_, k): P3 => { const u = k / K, g = L * (u - 0.16 * u * u * (1 + 0.6 * Math.abs(rise))); return [d[0] * g * Math.cos(rise * 0.75), top[1] + L * (Math.sin(rise * 0.75) * u - (0.62 + 0.15 * t) * u * u * (1.0 - 0.25 * Math.abs(rise))), d[2] * g * Math.cos(rise * 0.75)]; });
    const nn = norm([d[0] * 0.7, 0.75, d[2] * 0.7]), s = 0.84 - 0.34 * t, W = L * [0.34, 0.29, 0.23][f]; // folded along the rib, so that it shows from the side as well
    if (f === 2) { w.strip(pts, norm([b[0], 0.55, b[2]]), W, FROND, nn, s * 0.72, s, -1); w.strip(pts, norm([b[0], -0.55, b[2]]), W, FROND, nn, s * 0.72, s, 1); } else { const tilt = i % 2 ? 0.8 : -0.8; w.strip(pts, norm([b[0], tilt, b[2]]), W, FROND, nn, s * 0.72, s); }
  } return w.done();
}

const CYPRESS: Shape = { seed: 7, r: 0.040, fork: 0.30, cell: NEEDLES, n: [16, 76, 260], size: 0.073, flat: 0.62, blobs: [[0.04, 0.76, 0, 0.40, 0.42], [-0.28, 0.60, 0.14, 0.30, 0.44], [0.36, 0.64, -0.12, 0.29, 0.42], [0.10, 0.52, 0.32, 0.26, 0.46], [-0.04, 0.55, -0.30, 0.27, 0.44]] };
const BROAD: Shape = { seed: 3, r: 0.034, fork: 0.26, cell: LEAVES, n: [15, 78, 207], nRef: 180, size: 0.096, blobs: [[0, 0.70, 0, 0.33, 0.82], [-0.24, 0.50, 0.17, 0.27, 0.86], [0.25, 0.53, -0.14, 0.28, 0.86], [0.10, 0.46, 0.25, 0.24, 0.84], [-0.08, 0.50, -0.27, 0.25, 0.84]] };
const PINE: Shape = { seed: 9, r: 0.034, fork: 0.62, cell: NEEDLES, n: [16, 74, 288], nRef: 250, size: 0.062, blobs: [[0, 0.88, 0, 0.17, 0.66], [0.10, 0.74, 0.06, 0.20, 0.52], [-0.17, 0.64, -0.05, 0.22, 0.46], [0.17, 0.53, -0.10, 0.23, 0.42], [-0.05, 0.49, 0.22, 0.22, 0.42], [-0.12, 0.40, -0.16, 0.20, 0.40]] };
const BANYAN: Shape = { seed: 15, r: 0.070, fork: 0.24, cell: LEAVES, n: [18, 88, 210], size: 0.092, props: true, blobs: [[0, 0.74, 0, 0.34, 0.66], [-0.34, 0.62, 0.12, 0.29, 0.66], [0.36, 0.62, -0.10, 0.29, 0.66], [0.08, 0.60, 0.36, 0.28, 0.66], [-0.06, 0.60, -0.36, 0.28, 0.66]] };
const GRAPE: Shape = { seed: 21, r: 0.036, fork: 0.16, cell: LEAVES, n: [14, 64, 140], size: 0.108, blobs: [[0, 0.62, 0, 0.36, 0.95], [-0.24, 0.42, 0.18, 0.28, 0.95], [0.26, 0.44, -0.14, 0.28, 0.95], [0.04, 0.36, 0.28, 0.24, 0.9]] };
const MANGROVE: Shape = { seed: 27, r: 0.034, fork: 0.34, cell: LEAVES, n: [14, 66, 150], size: 0.102, roots: true, blobs: [[0, 0.68, 0, 0.36, 0.82], [-0.28, 0.52, 0.16, 0.29, 0.82], [0.29, 0.54, -0.14, 0.29, 0.82], [0.02, 0.48, 0.30, 0.25, 0.82]] };
/** Cypress, redwood, broadleaf and pine, or for a warm coast palm, banyan, sea grape and mangrove. */
export const grow = (warm: boolean, f: Fine): THREE.BufferGeometry[] => (warm ? [palm(f), crowned(BANYAN, f), crowned(GRAPE, f), crowned(MANGROVE, f)] : [crowned(CYPRESS, f), redwood(f), crowned(BROAD, f), crowned(PINE, f)]);
/** How far each reaches from its trunk, for the width of its picture. */
export const reach = (g: THREE.BufferGeometry) => { const p = g.attributes.position; let r = 0; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); return r * 1.02; };
