// What gets left lying about on docks: crates, lobster pots, fish boxes, barrels, floats, a hose on its post, coils of old rope.
// It stands along the edges, out of the way of berths, of whoever sells or fishes there, and of the lanes people walk.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { stations } from '../../sim/stations.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing } from '../level.ts';
import { layDocks } from './dockwork.ts';
import { Fused } from './finish.ts';
import type { Finish } from './finish.ts';
import { box, cyl, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import type { Pieces } from './timber.ts';

const KINDS = ['crates', 'pots', 'boxes', 'barrel', 'floats', 'hose', 'coil', 'crates', 'boxes'] as const;
export interface Mess { kind: (typeof KINDS)[number]; x: number; y: number; /** Height of the deck. */ h: number; /** The way along the dock. */ tx: number; ty: number; /** Which side of it is the water. */ side: 1 | -1; r: number; seed: number }
const known = new WeakMap<World, Mess[]>();
/** Where it all is. The same every time for a place. */
export function mess(w: World): Mess[] {
  let l = known.get(w); if (l) return l; known.set(w, (l = [])); const R = rng(771), keep: [number, number, number][] = []; for (const s of stations(w)) for (const b of s.berths) keep.push([b.x, b.y, s.marina ? 13 : 9.5]);
  for (const q of layDocks(w).rims) { const g = q.of, L = Math.hypot(g.bx - g.ax, g.by - g.ay), tx = (g.bx - g.ax) / L, ty = (g.by - g.ay) / L; for (let d = q.a + 2.6 + R() * 6; d < q.b - 1.6; d += 6 + R() * 15) { const off = q.side * (g.r - 0.40), x = g.ax + tx * d + ty * off, y = g.ay + ty * d - tx * off, kind = KINDS[Math.floor(R() * KINDS.length)], seed = Math.floor(R() * 1e9) + 1; if (R() < 0.35 || w.height(x, y) > g.s.h - 0.3 || keep.some(([a, b, r]) => Math.hypot(a - x, b - y) < r)) continue; l.push({ kind, x, y, h: g.s.h, tx, ty, side: q.side, r: 0.45, seed }); } }
  return l;
}

const fish = [0x2f6fae, 0xd9d6cc, 0x2f8f7c, 0xc7562c], tubs = [0x2a5d9c, 0x1f2a33, 0x2d6b4a], float_ = [0xe2582a, 0xe9e4d6, 0xe8b13a];
/** Adds one heap: what is made of wood to `wood`, painted and plastic things to `f`, rope to `rope`. */
export function heap(q: Mess, wood: Pieces, f: Fused, rope: THREE.BufferGeometry[], wound: (g: THREE.BufferGeometry, r: number, long: number) => THREE.BufferGeometry) {
  const R = rng(q.seed), full = drawing.level === 'full', turn = Math.atan2(q.ty, q.tx), W = (u: number, v: number, y: number): P3 => [q.x + q.tx * u + q.ty * v * q.side, q.h + y, -(q.y + q.ty * u - q.tx * v * q.side)], put = (g: THREE.BufferGeometry, u: number, v: number, y: number, ry = 0) => { g.rotateY(turn + ry); const p = W(u, v, y); g.translate(p[0], p[1], p[2]); return g; };
  /** A box of slats, `n` to a side, turned by `a`. */
  const slats = (u: number, v: number, y: number, a: number, l: number, d: number, h: number, n: number, lid: boolean) => { const ca = Math.cos(a), sa = Math.sin(a), P = (i: number, j: number, k: number) => W(u + i * ca - j * sa, v + i * sa + j * ca, y + k), t = 0.018, b = h / n; for (let k = 0; k < n; k++) for (const e of [-1, 1]) { wood.beam(P(-l / 2, (e * d) / 2, b * (k + 0.5)), P(l / 2, (e * d) / 2, b * (k + 0.5)), t, b * 0.82, R()); wood.beam(P((e * l) / 2, -d / 2, b * (k + 0.5)), P((e * l) / 2, d / 2, b * (k + 0.5)), t, b * 0.82, R()); } for (const i of [-1, 1]) for (const j of [-1, 1]) wood.beam(P(i * (l / 2 - 0.03), j * (d / 2 - 0.03), 0), P(i * (l / 2 - 0.03), j * (d / 2 - 0.03), h), 0.045, 0.045, R()); const m = Math.max(3, Math.round(d / 0.11)); for (const k of lid ? [0.01, h] : [0.01]) for (let j = 0; j < m; j++) wood.beam(P(-l / 2, -d / 2 + (d * (j + 0.5)) / m, k), P(l / 2, -d / 2 + (d * (j + 0.5)) / m, k), (d / m) * 0.86, t, R()); };
  if (q.kind === 'crates') { slats(0, 0, 0, (R() - 0.5) * 0.3, 0.72, 0.5, 0.44, 4, true); if (R() < 0.6) slats(0.05, 0.02, 0.46, (R() - 0.5) * 0.7, 0.66, 0.46, 0.4, 4, R() < 0.5); if (R() < 0.7) slats(0.85, 0.02, 0, (R() - 0.5) * 0.4, 0.68, 0.48, 0.42, 4, false); }
  else if (q.kind === 'pots') { const n = 2 + Math.floor(R() * 3); for (let i = 0; i < n; i++) { const u = (i % 2) * 0.95, y = i > 1 ? 0.42 : 0, a = (R() - 0.5) * 0.16; slats(u, 0, y, a, 0.86, 0.46, 0.38, full ? 5 : 3, true); f.add({ c: 0x3b4a3c, r: 0.95 }, put(box(0.8, 0.31, 0.4, 0), u, 0, y + 0.2, a)); } }
  else if (q.kind === 'boxes') { const c0 = fish[Math.floor(R() * fish.length)], n = 2 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const m: Finish = { c: R() < 0.8 ? c0 : fish[Math.floor(R() * fish.length)], r: 0.55 }, a = (R() - 0.5) * 0.12, y = i * 0.2; f.add(m, put(box(0.78, 0.17, 0.44, 0), 0, 0, y + 0.095, a), put(box(0.84, 0.035, 0.5, 0), 0, 0, y + 0.19, a)); for (const e of [-0.26, 0, 0.26]) for (const j of [-1, 1]) f.add(m, put(box(0.03, 0.15, 0.03, 0), e, j * 0.225, y + 0.1, a)); if (i === n - 1) f.add({ c: 0x20262a, r: 0.9 }, put(box(0.72, 0.01, 0.38, 0), 0, 0, y + 0.206, a)); } }
  else if (q.kind === 'barrel') { const m: Finish = { c: tubs[Math.floor(R() * tubs.length)], r: 0.5 }; f.add(m, put(cyl(0.27, 0.27, 0.86, full ? 18 : 10), 0, 0, 0.43), put(cyl(0.285, 0.285, 0.035, full ? 18 : 10), 0, 0, 0.3), put(cyl(0.285, 0.285, 0.035, full ? 18 : 10), 0, 0, 0.58), put(cyl(0.285, 0.285, 0.04, full ? 18 : 10), 0, 0, 0.85)); f.add({ c: 0x101417, r: 0.6 }, put(cyl(0.25, 0.25, 0.005, 14), 0, 0, 0.873)); }
  else if (q.kind === 'floats') { const n = 5 + Math.floor(R() * 5), k = float_[Math.floor(R() * float_.length)]; for (let i = 0; i < n; i++) { const r = 0.1 + R() * 0.05, a = R() * 6.28, d = i < 5 ? 0.24 : 0.1; f.add({ c: R() < 0.7 ? k : float_[1], r: 0.5 }, put(new THREE.SphereGeometry(r, full ? 12 : 8, full ? 8 : 6).scale(1, 0.9, 1), Math.cos(a) * d * 1.3, Math.sin(a) * d * 0.8, i < 5 ? r : 0.24 + R() * 0.06)); } const l: P3[] = Array.from({ length: 7 }, (_, i) => W((i / 6 - 0.5) * 1.1, 0.16 * Math.sin(i * 2.3 + q.seed), 0.03 + 0.2 * Math.max(0, Math.sin((i / 6) * Math.PI)))); if (full) rope.push(wound(tube(l, 0.014, 24), 0.014, 1.5)); }
  else if (q.kind === 'hose') { wood.beam(W(0, 0.12, 0), W(0, 0.12, 1.05), 0.1, 0.1, R()); const y: Finish = { c: R() < 0.5 ? 0xd8a51e : 0x2f7d4a, r: 0.5 }; for (let i = 0; i < 4; i++) f.add(y, put(new THREE.TorusGeometry(0.19 + 0.012 * i, 0.014, 6, full ? 20 : 10).scale(1, 1.25, 1), 0, 0.05 - 0.028 * i, 0.68 - 0.02 * i)); f.add({ c: 0xa8b0b4, r: 0.35, m: 0.8 }, put(cyl(0.02, 0.02, 0.2, 8), 0, 0.02, 0.98), put(box(0.1, 0.03, 0.03, 0), 0, 0.02, 1.09)); }
  else { const n = full ? 6 : 3; for (let i = 0; i < n; i++) { const r = 0.3 - 0.035 * (i % 3) - R() * 0.02; rope.push(put(wound(new THREE.TorusGeometry(r, 0.024, 6, full ? 22 : 12), 0.024, 6.28 * r).rotateX(Math.PI / 2), R() * 0.04, R() * 0.04, 0.024 + 0.042 * i, R() * 6)); } }
}
