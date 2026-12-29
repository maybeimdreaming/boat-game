// Cars in metres, front at +Z as in streets.ts. Each is one indexed mesh: a body swept from tail to nose, a cabin
// swept over it, and four wheels that turn. Gaps, lamps, grilles, windows and what is seen through them are drawn
// for each pixel by coachwork.ts from the sizes in CARS, so close and distant shapes wear exactly the same car.
// Every car here is invented: no badge, name or grille belongs to a real maker.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** What a corner belongs to (aK). All three corners of a triangle agree on it. */
export const PART = { body: 0, cabin: 1, tyre: 2, rim: 3, under: 4, mirror: 5, sign: 6 } as const;
type Point = [number, number, number];
type Line = [z: number, y: number][];
export interface Car3D {
  /** Half its length, half its width, radius of a wheel, clearance underneath. */ end: number; half: number; wheel: number; low: number;
  axles: [rear: number, front: number];
  /** Seen from the side: middle of bonnet and boot, the shoulder along the doors, and the glass and roof. */ top: Line; shoulder: Line; roof: Line;
  /** Where the roof meets windscreen and rear window, and half its width. */ glass: [rear: number, front: number]; rail: number;
  /** Behind this the sides are metal. The slant is metres forward for each metre up. */ pillar: number; slant: number;
  /** Middle of the door post, rear edge of the last door, front edge of the first. */ doors: [post: number, rear: number, front: number];
  /** Lamps and grille: from and to along the face, height of the middle, half the height. */ lamp: number[]; tail: number[]; grille: number[];
}
export const CARS: readonly Car3D[] = [
  { // a low coupe with a sloping back
    end: 2.2, half: 0.915, wheel: 0.335, low: 0.15, axles: [-1.33, 1.37],
    top: [[-2.2, 0.80], [-2.12, 0.93], [-1.95, 0.985], [-1.3, 0.96], [0, 0.93], [0.95, 0.925], [1.5, 0.875], [1.9, 0.80], [2.08, 0.75], [2.2, 0.69]],
    shoulder: [[-2.2, 0.78], [-2.0, 0.885], [-1.35, 0.925], [-0.3, 0.88], [0.9, 0.86], [1.4, 0.845], [1.9, 0.77], [2.2, 0.67]],
    roof: [[-1.93, 0.985], [-1.35, 1.15], [-0.85, 1.265], [-0.3, 1.325], [0.0, 1.325], [0.2, 1.29], [0.6, 1.13], [1.1, 0.90]], glass: [-0.62, 0.1], rail: 0.56,
    pillar: -1.12, slant: 0.9, doors: [-0.52, -0.52, 0.83], lamp: [0.52, 1.03, 0.645, 0.034], tail: [0.0, 1.02, 0.80, 0.030], grille: [0.62, 0.23, 0.43, 0],
  },
  { // a family saloon, and in yellow the taxi
    end: 2.36, half: 0.92, wheel: 0.335, low: 0.165, axles: [-1.40, 1.42],
    top: [[-2.36, 0.86], [-2.28, 1.0], [-2.1, 1.05], [-1.5, 1.045], [0, 1.0], [1.0, 0.985], [1.55, 0.935], [2.0, 0.875], [2.22, 0.835], [2.36, 0.775]],
    shoulder: [[-2.36, 0.83], [-2.15, 0.95], [-1.5, 0.965], [-0.3, 0.935], [0.95, 0.91], [1.5, 0.89], [2.05, 0.835], [2.36, 0.755]],
    roof: [[-1.85, 1.045], [-1.45, 1.215], [-1.05, 1.375], [-0.65, 1.435], [-0.1, 1.455], [0.18, 1.43], [0.6, 1.24], [1.16, 0.965]], glass: [-0.93, 0.1], rail: 0.585,
    pillar: -1.32, slant: 0.75, doors: [-0.13, -1.0, 0.87], lamp: [0.50, 1.06, 0.69, 0.048], tail: [0.44, 1.08, 0.86, 0.055], grille: [0.44, 0.44, 0.71, 1],
  },
  { // a delivery van with bare sides behind the driver
    end: 2.39, half: 0.955, wheel: 0.345, low: 0.19, axles: [-1.45, 1.52],
    top: [[-2.39, 1.08], [-2.34, 1.12], [-2.2, 1.12], [0, 1.10], [1.45, 1.155], [1.8, 1.10], [2.1, 1.02], [2.28, 0.95], [2.39, 0.87]],
    shoulder: [[-2.39, 1.05], [-2.25, 1.06], [0, 1.05], [1.3, 1.05], [1.8, 1.0], [2.15, 0.93], [2.39, 0.85]],
    roof: [[-2.375, 1.10], [-2.365, 1.45], [-2.33, 1.82], [-2.25, 1.985], [-2.05, 2.03], [-0.8, 2.055], [0.45, 2.04], [0.78, 1.97], [1.2, 1.60], [1.72, 1.14]], glass: [-2.28, 0.72], rail: 0.775,
    pillar: 0.28, slant: 0.06, doors: [0.22, 0.22, 1.28], lamp: [0.60, 1.08, 0.80, 0.085], tail: [0.76, 1.05, 0.84, 0.17], grille: [0.56, 0.56, 0.76, 2],
  },
  { // a tall family car, the kind most streets are full of
    end: 2.33, half: 0.945, wheel: 0.372, low: 0.205, axles: [-1.36, 1.37],
    top: [[-2.33, 1.08], [-2.27, 1.115], [-2.1, 1.12], [0, 1.09], [1.0, 1.105], [1.5, 1.065], [1.95, 1.015], [2.18, 0.97], [2.33, 0.90]],
    shoulder: [[-2.33, 1.05], [-2.15, 1.06], [-1.3, 1.05], [0, 1.02], [1.0, 1.01], [1.5, 0.995], [2.0, 0.955], [2.33, 0.88]],
    roof: [[-2.30, 1.12], [-2.20, 1.35], [-2.02, 1.555], [-1.75, 1.655], [-1.0, 1.70], [-0.15, 1.705], [0.12, 1.665], [0.55, 1.43], [1.13, 1.075]], glass: [-1.93, 0.02], rail: 0.63,
    pillar: -1.72, slant: 0.42, doors: [-0.18, -1.02, 0.86], lamp: [0.56, 1.08, 0.80, 0.044], tail: [0.40, 1.09, 0.965, 0.052], grille: [0.50, 0.46, 0.80, 3],
  },
];
/** Which body a car gets from a number between 0 and 1. */
export const kindOf = (look: number): number => (look < 0.10 ? 0 : look < 0.50 ? 1 : look < 0.62 ? 2 : 3);

/** A smooth line through points, without the overshoot that would leave dents in sheet metal. */
function line(p: Line) {
  const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (z: number) => {
    let i = 0; while (i < n - 2 && z > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = Math.min(1, Math.max(0, (z - p[i][0]) / h)), a = t * t * (3 - 2 * t);
    return p[i][1] * (1 - a) + p[i + 1][1] * a + h * t * (1 - t) * ((1 - t) * m[i] - t * m[i + 1]);
  };
}

interface Spot { p: Point; /** See aT below. */ t: [number, number, number, number] }
/** Sweep counterclockwise XY sections from rear to nose, closing each end over a shallow dome. */
function shell(rows: Spot[][], domes: number[], face: (y: number) => number = () => 0) {
  const n = rows[0].length, all = [...rows];
  for (const front of [false, true]) {
    const rim = front ? rows[rows.length - 1] : rows[0], s = front ? 1 : -1, ys = rim.map((q) => q.p[1]), mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    for (const k of domes) { const loop = rim.map(({ p, t }): Spot => ({ p: [p[0] * k, mid + (p[1] - mid) * k, p[2] + s * (0.045 * (1 - k * k) + face(mid + (p[1] - mid) * k) - face(p[1]))], t: [t[0], t[1], s * (2 - k), t[3]] })); if (front) all.push(loop); else all.unshift(loop); }
  }
  const pos: number[] = [], tag: number[] = [], ix: number[] = [];
  all.forEach((row, i) => row.forEach((q, j) => { pos.push(...q.p); tag.push(...q.t); if (i) { const a = (i - 1) * n + j, b = (i - 1) * n + (j + 1) % n; ix.push(a, b, a + n, b, b + n, a + n); } }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(tag, 4)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

/**
 * One car. `detail` 2 stands up beside you, 1 is for lesser graphics, and 0 is for a distance, with its wheels painted on.
 * aT on the body: metres below the shoulder (less than 0 on bonnet and boot), nothing, 0 along the sides to ±1 where an end begins and ±2 in its middle, how far out from the middle.
 * aT on the cabin: metres above its foot, metres below its top edge, the row it is in along the car, 0 on the sides and 1 over the top.
 */
export function carBody(kind: number, detail: 0 | 1 | 2 = 2): THREE.BufferGeometry {
  const C = CARS[kind], { end, half, wheel: R, axles } = C, top = line(C.top), shoulder = line(C.shoulder), roof = line(C.roof), arch = R + 0.048, parts: THREE.BufferGeometry[] = [];
  const put = (k: number, g: THREE.BufferGeometry, axle: number | null = null) => {
    const n = g.attributes.position.count; g.deleteAttribute('uv'); if (!g.attributes.aT) g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute('aWheel', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (axle === null ? 0 : i % 2 ? axle : R)), 2)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(n).fill(k), 1)); parts.push(g);
  };

  // ---- the body, with an opening over each wheel ----
  const CURL = 0.32, NIP = kind === 2 ? 0.11 : 0.15, bow = (z: number) => { const q = Math.max(0, (Math.abs(z) - (end - CURL)) / CURL); return NIP * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, q) ** 2.8))); };
  const wide = (z: number) => half - bow(z) - 0.035 * (Math.abs(z) / end) ** 3 + (kind === 2 ? 0 : 0.016 * axles.reduce((s, a) => s + Math.exp(-(((z - a) / 0.42) ** 2)), 0));
  /** How far the side stands in from its widest line, by height. */
  const tuck = (y: number, S: number) => { const w = 0.56 * S; return y < w ? 0.052 * ((w - y) / (w - C.low)) ** 2.2 : 0.030 * ((y - w) / (S - w)) ** 1.7; };
  const at = new Set<number>(detail === 2 ? [0, 0.35, -0.35, 0.7, -0.7] : detail === 1 ? [0, -0.6, 0.6] : [0]);
  for (const q of detail === 2 ? [0, 0.3, 0.55, 0.75, 0.9, 1] : detail === 1 ? [0, 0.5, 0.82, 1] : [0.35, 0.85, 1]) { at.add(end - CURL * (1 - q)); at.add(-end + CURL * (1 - q)); }
  if (detail) for (const a of axles) { const n = detail === 2 ? 12 : 8; for (let i = 0; i <= n; i++) at.add(a + arch * Math.cos((Math.PI * i) / n)); at.add(a - arch - 0.012); at.add(a + arch + 0.012); }
  else for (const a of axles) at.add(a);
  const sides = detail === 2 ? [0, 0.018, 0.07, 0.18, 0.32, 0.45, 0.58, 0.72, 0.85, 0.94] : detail === 1 ? [0, 0.05, 0.25, 0.56, 0.82, 0.94] : [0, 0.4, 0.8], over = detail === 2 ? [0.93, 0.80, 0.55, 0.27] : detail === 1 ? [0.90, 0.5] : [0.8];
  const face = (y: number) => (y < 0.4 ? -0.07 * ((0.4 - y) / 0.25) ** 1.5 : -0.05 * Math.min(1.1, (y - 0.4) / 0.4) ** 2);
  const rows = [...at].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 1e-4).map((z) => {
    const w = wide(z), S = shoulder(z), T = top(z), e = (Math.abs(z) - (end - CURL)) / CURL, q = Math.sign(z) * Math.max(0, e), low0 = C.low + 0.07 * Math.max(0, e) ** 2; let low = low0;
    if (detail) for (const a of axles) if (Math.abs(z - a) < arch) low = Math.max(low, R + Math.sqrt(arch * arch - (z - a) ** 2));
    const spot = (x: number, y: number, d: number): Spot => ({ p: [x, y, z + Math.sign(z) * Math.max(0, e) * face(y)], t: [d, 0, q, x / half] }), right: Spot[] = [];
    // Nearly level places keep their height past an opening, so the metal over a wheel stays smooth.
    sides.forEach((f, i) => { const y = Math.min(S - 0.012, Math.max(low0 + (S - low0) * f, low + 0.007 * i)); right.push(spot(w - tuck(y, S) - (i === 0 && detail ? 0.018 : 0), y, S - y)); });
    right.push(spot(w - 0.058, S + 0.002, 0)); for (const f of over) right.push(spot((w - 0.058) * f, S + (T - S) * (1 - f ** 2.6), -0.02 - (1 - f)));
    const mid = spot(0, T, -1); return [...right, mid, ...right.slice().reverse().map(({ p, t }): Spot => ({ p: [-p[0], p[1], p[2]], t: [t[0], t[1], t[2], -t[3]] }))];
  });
  put(PART.body, shell(rows, detail === 2 ? [0.8, 0.45, 0.02] : detail === 1 ? [0.6, 0.02] : [0.02], face));

  // ---- glass, posts and roof ----
  const z0 = C.roof[0][0], z1 = C.roof[C.roof.length - 1][0], [gr, gf] = C.glass, high = Math.max(...C.roof.map((q) => q[1])), zs = new Set<number>([z0, z1, gr, gf]);
  for (const [z] of C.roof) if (detail || [0, 2, 4, 6].includes(C.roof.findIndex((q) => q[0] === z))) zs.add(z); if (detail === 2) { const s = [...zs].sort((a, b) => a - b); for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] > 0.22) zs.add((s[i] + s[i - 1]) / 2); }
  const ups = detail === 2 ? [0, 0.3, 0.6, 0.86, 0.96] : detail === 1 ? [0, 0.5, 0.94] : [0, 0.95], cross = detail === 2 ? [0.90, 0.72, 0.4] : detail === 1 ? [0.88, 0.5] : [0.7];
  put(PART.cabin, shell([...zs].sort((a, b) => a - b).map((z) => {
    const foot = Math.min(shoulder(z), top(z)) - 0.035, peak = Math.max(foot + 0.01, roof(z)), tall = peak - foot, belt = Math.min(half - 0.075, wide(z) - 0.06), nose = 0.17 * Math.min(1, Math.max(0, (z - gf + 0.3) / 0.5)), stern = (kind === 2 ? 0.03 : 0.12) * Math.min(1, Math.max(0, (gr + 0.3 - z) / 0.5));
    const side = (y: number) => { const f = (y - foot) / (high - foot); return belt + (C.rail - belt) * f ** 1.25 + 0.012 * Math.sin(Math.PI * f); }, edge = side(peak - 0.03);
    const spot = (x: number, y: number, over: number): Spot => ({ p: [x, y, z + (stern - nose) * Math.min(1, (x / edge) ** 2)], t: [y - foot, peak - y, z, over] });
    const right = ups.map((f) => spot(side(foot + tall * f), foot + (tall - 0.012) * f, 0)); for (const f of cross) right.push(spot(edge * f, peak + 0.028 * (1 - f * f), 1));
    return [...right, spot(0, peak + 0.028, 1), ...right.slice().reverse().map(({ p, t }): Spot => ({ p: [-p[0], p[1], p[2]], t }))];
  }), []));

  // ---- underneath, wheels, mirrors ----
  if (detail) {
    put(PART.under, new THREE.BoxGeometry(half * 1.5, 0.2, end * 2 - 0.5).translate(0, C.low + 0.13, 0));
    const seg = detail === 2 ? 24 : 14, out = half - 0.028; for (const z of axles) for (const s of [-1, 1]) {
      // The dark inside of the arch, so no road shows through over the tyre.
      put(PART.under, new THREE.CylinderGeometry(arch, arch, 0.3, detail === 2 ? 12 : 8, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(s * (half - 0.19), R, z));
      const spun = (pts: [number, number][]) => { const g = new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(Math.max(r, 0.001) * R, x)), seg).rotateZ(-Math.PI / 2); if (s < 0) g.rotateY(Math.PI); return g.translate(s * out, R, z); };
      put(PART.tyre, spun(detail === 2 ? [[0.99, -0.20], [1, -0.19], [1, -0.045], [0.975, -0.016], [0.90, 0], [0.76, -0.004], [0.70, -0.016]] : [[1, -0.19], [1, -0.04], [0.92, 0], [0.70, -0.014]]), z);
      put(PART.rim, spun(detail === 2 ? [[0.71, -0.012], [0.675, -0.012], [0.65, -0.036], [0.42, -0.030], [0.16, -0.040], [0.13, -0.022], [0, -0.022]] : [[0.71, -0.012], [0.65, -0.034], [0, -0.030]]), z);
    }
  }
  const root = z1 - 0.44 - (kind === 2 ? 0.1 : 0); for (const s of detail ? [-1, 1] : []) {
    const g = detail === 2 ? new THREE.SphereGeometry(1, 10, 7) : new THREE.SphereGeometry(1, 6, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], b = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6; p.setXYZ(i, b(x) * (kind === 2 ? 0.070 : kind === 3 ? 0.083 : 0.105), b(y) * (kind === 2 ? 0.13 : 0.068), z < 0 ? Math.max(-0.35, z) * 0.10 : z * 0.085); } g.computeVertexNormals();
    put(PART.mirror, g.translate(s * (half + 0.045), shoulder(root) + (kind === 2 ? 0.18 : 0.085), root)); put(PART.under, new THREE.BoxGeometry(0.12, 0.028, 0.055).translate(s * (half - 0.055), shoulder(root) + 0.022, root));
  }
  // A lit sign for the roof, which only a taxi keeps.
  if (kind === 1) put(PART.sign, new THREE.CylinderGeometry(0.72, 1, 0.13, 4, 1).rotateY(Math.PI / 4).scale(0.37, 1, 0.13).translate(0, high + 0.085, -0.25));
  return mergeGeometries(parts)!;
}
