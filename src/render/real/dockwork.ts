// How the docks are put together: thin plank decks on beams, held up by piles that stand in the water, with rubbing timbers and
// toe rails along the edges. Where two docks meet, one stops at the edge of the other. What is solid is the world's own business
// (`World.segs`); this only draws the same outlines.
import * as THREE from 'three';
import type { Seg, Structure, World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing } from '../level.ts';
import { batch } from '../terrain.ts';
import { bounded } from './land-piers.ts';
import { heap, mess } from './clutter.ts';
import type { Mess } from './clutter.ts';
import { dockMaterial } from './docklife.ts';
import { Fused, glowSet } from './finish.ts';
import { laid, wound } from './moor.ts';
import { Kit } from './shapes.ts';
import { DECK, LAY, Pieces, pole, standing, timber, uPlanks } from './timber.ts';
import type { Work } from '../chores.ts';

type P2 = readonly [number, number];
/** A straight stretch of dock: from (x, y) along (tx, ty) for `l` metres, `r` to each side, its deck at `h`. */
export interface Run { x: number; y: number; tx: number; ty: number; l: number; r: number; h: number; /** The whole piece it was cut from, and how far along that it starts. */ of: Seg; from: number }
/** Part of an edge that nothing joins: from, to, and which side it is on. */
export interface Rim { of: Seg; side: 1 | -1; a: number; b: number }

const inPoly = (x: number, y: number, p: number[]) => { let k = false; for (let n = p.length / 2, i = 0, j = n - 1; i < n; j = i++) if ((p[2 * i + 1] > y) !== (p[2 * j + 1] > y) && x < ((p[2 * j] - p[2 * i]) * (y - p[2 * i + 1])) / (p[2 * j + 1] - p[2 * i + 1]) + p[2 * i]) k = !k; return k; };
const len = (g: Seg) => Math.hypot(g.bx - g.ax, g.by - g.ay);
/** Open docks run on a little past both ends, as they always have been drawn. */
const past = (g: Seg) => g.r * 0.7;
/** Whether a point lies on a dock that runs on `a` and `b` metres past its ends. */
const on = (o: Seg, x: number, y: number, a = past(o), b = a) => { const l = len(o), ux = (o.bx - o.ax) / l, uy = (o.by - o.ay) / l, u = (x - o.ax) * ux + (y - o.ay) * uy, v = (x - o.ax) * uy - (y - o.ay) * ux; return u > -a && u < l + b && Math.abs(v) < o.r; };
/** Whether one end of `g` lies on `o`: which end, or 0. */
const endOn = (g: Seg, o: Seg) => (on(o, g.ax, g.ay) ? 1 : 0) | (on(o, g.bx, g.by) ? 2 : 0);
const known = new WeakMap<World, ReturnType<typeof lay>>();

/** Works out which stretches of which docks to draw, so that no two decks lie in each other. */
export const layDocks = (w: World) => { let l = known.get(w); if (!l) known.set(w, (l = lay(w))); return l; };
function lay(w: World): { runs: Run[]; rims: Rim[]; platforms: Structure[] } {
  const all = w.segs.filter((g) => g.s.k === 'pier' && !g.s.c && len(g) > 0.5), platforms = [...new Set(w.segs.filter((g) => g.s.k === 'pier' && g.s.c).map((g) => g.s))], runs: Run[] = [], rims: Rim[] = [], order = new Map(all.map((g, i) => [g, i]));
  const G = 40, grid = new Map<number, Seg[]>(), key = (i: number, j: number) => i * 40_000 + j; for (const g of all) { const m = g.r * 2 + 1; for (let i = Math.floor((Math.min(g.ax, g.bx) - m) / G); i <= Math.floor((Math.max(g.ax, g.bx) + m) / G); i++) for (let j = Math.floor((Math.min(g.ay, g.by) - m) / G); j <= Math.floor((Math.max(g.ay, g.by) + m) / G); j++) { const k = key(i, j), l = grid.get(k); if (l) l.push(g); else grid.set(k, [g]); } }
  const boxes = platforms.map((s) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < s.p.length; i += 2) { x0 = Math.min(x0, s.p[i]); x1 = Math.max(x1, s.p[i]); y0 = Math.min(y0, s.p[i + 1]); y1 = Math.max(y1, s.p[i + 1]); } return { s, x0, y0, x1, y1 }; });
  const about = (g: Seg) => { const L = len(g), tx = (g.bx - g.ax) / L, ty = (g.by - g.ay) / L, e = past(g), near = new Set<Seg>(); for (let d = -e; d <= L + e + G / 2; d += G / 2) for (const o of grid.get(key(Math.floor((g.ax + tx * Math.min(d, L + e)) / G), Math.floor((g.ay + ty * Math.min(d, L + e)) / G))) ?? []) if (o !== g && Math.abs(o.s.h - g.s.h) < 0.5) near.add(o); return [...near]; };
  // A dock that ends on another gives way to it. Where two meet at a corner, or cross, the wider one goes through, and round the corner far enough to close it.
  const wins = (o: Seg, g: Seg) => { const a = endOn(g, o), b = endOn(o, g); if (!a !== !b) return !!a; return o.r - g.r > 0.01 || (Math.abs(o.r - g.r) <= 0.01 && (len(o) - len(g) > 0.01 || (Math.abs(len(o) - len(g)) <= 0.01 && order.get(o)! < order.get(g)!))); };
  const ends = new Map(all.map((g) => { let a = past(g), b = a; for (const o of about(g)) { const e = endOn(g, o); if (e && endOn(o, g) && wins(g, o)) { if (e & 1) a = Math.max(a, o.r); if (e & 2) b = Math.max(b, o.r); } } return [g, [a, b] as const]; }));
  for (const g of all) {
    const near = about(g), [e, f] = ends.get(g)!, L = len(g), tx = (g.bx - g.ax) / L, ty = (g.by - g.ay) / L;
    const mine = boxes.filter((b) => Math.abs(b.s.h - g.s.h) < 0.5 && Math.min(g.ax, g.bx) < b.x1 + 4 && Math.max(g.ax, g.bx) > b.x0 - 4 && Math.min(g.ay, g.by) < b.y1 + 4 && Math.max(g.ay, g.by) > b.y0 - 4);
    const over = near.filter((o) => wins(o, g)), hit = (o: Seg, x: number, y: number) => { const [a, b] = ends.get(o)!; return on(o, x, y, a, b); };
    const at = (d: number, s: number): P2 => [g.ax + tx * d + ty * s, g.ay + ty * d - tx * s], covered = (d: number, s: number, l: Seg[]) => { const [x, y] = at(d, s); return l.some((o) => hit(o, x, y)) || mine.some((b) => inPoly(x, y, b.s.p)); };
    /** The stretches where `shut` is false, to the centimetre. */
    const clear = (shut: (d: number) => boolean) => { const out: [number, number][] = [], step = 0.45, edge = (a: number, b: number) => { const sa = shut(a); for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (shut(m) === sa) a = m; else b = m; } return (a + b) / 2; }; let from = shut(-e) ? NaN : -e, was = -e; for (let d = -e + step; ; d += step) { const q = Math.min(d, L + f), s = shut(q); if (s && !Number.isNaN(from)) { out.push([from, edge(was, q)]); from = NaN; } else if (!s && Number.isNaN(from)) from = edge(was, q); was = q; if (q >= L + f) break; } if (!Number.isNaN(from)) out.push([from, L + f]); return out.filter(([a, b]) => b - a > 0.12); };
    // Covered only where both edges and the middle are, so a slanting joint leaves no hole.
    const s = g.r - 0.08; for (const [a, b] of clear((d) => covered(d, 0, over) && covered(d, s, over) && covered(d, -s, over))) {
      // Where a slanting joint still leaves two decks over each other, this one lies a finger lower.
      let under = false; for (let d = a + 0.02; d < b && !under; d += Math.min(0.3, Math.max(0.02, b - d))) if (d - a < 5 || b - d < 5) under = [-0.97, -0.5, 0, 0.5, 0.97].some((k) => covered(d, k * g.r, over)); runs.push({ x: g.ax + tx * a, y: g.ay + ty * a, tx, ty, l: b - a, r: g.r, h: g.s.h - (under ? 0.014 : 0), of: g, from: a });
    }
    const any = near; for (const side of [1, -1] as const) for (const [a, b] of clear((d) => covered(d, side * (g.r + 0.02), any))) rims.push({ of: g, side, a, b });
  }
  return { runs, rims, platforms };
}

const CAP = 2600, REACH = 44, PITCH = 0.151;
export interface Dockwork { /** Decks and platforms, drawn from afar too, and thrown on the shade map. */ base: THREE.Object3D[]; /** Smaller things and how far off they still show. */ props: [THREE.InstancedMesh | THREE.Mesh, number][]; /** The same, but only made when she first comes within reach: where, how big a patch, how far off it shows. */ later: { x: number; y: number; r: number; range: number; make: () => Work<THREE.Mesh | null> }[]; /** Same again for a sharp shadow close to her: shapes and where they stand. */ posts: [THREE.BufferGeometry, number[][]][]; update(x: number, y: number): void }
type M16 = number[];
const T = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, lx = 0, lz = 0): M16 => { const c = Math.cos(ry), s = Math.sin(ry); return [c * sx, 0, -s * sx, 0, lx * sy, sy, lz * sy, 0, s * sz, 0, c * sz, 0, x, y, z, 1]; };

/** Builds every dock of a place. */
export function dockwork(w: World): Dockwork {
  const full = drawing.level === 'full', { runs, rims, platforms } = layDocks(w), R = rng(2204), grey = timber(1), brown = timber(0.25), base: THREE.Object3D[] = [], props: Dockwork['props'] = [], posts: Dockwork['posts'] = [], later: Dockwork['later'] = [];
  const V = (g: Seg, d: number, s: number, y: number, L = len(g)): [number, number, number] => { const tx = (g.bx - g.ax) / L, ty = (g.by - g.ay) / L; return [g.ax + tx * d + ty * s, y, -(g.ay + ty * d - tx * s)]; };
  const cells = <K,>(size: number) => { const m = new Map<string, K>(); return { m, of: (x: number, y: number, make: () => K) => { const k = `${Math.floor(x / size)},${Math.floor(y / size)}`; let c = m.get(k); if (!c) m.set(k, (c = make())); return c; } }; };
  /** Work put off until she comes near, by patches of `size` metres. */
  const patches = (size: number) => cells<{ x: number; y: number; jobs: ((p: Pieces) => void)[] }>(size), put = (c: ReturnType<typeof patches>, size: number, x: number, y: number, job: (p: Pieces) => void) => c.of(x, y, () => ({ x: (Math.floor(x / size) + 0.5) * size, y: (Math.floor(y / size) + 0.5) * size, jobs: [] })).jobs.push(job);

  // ---- decks: a thin slab. Close by on Full real planks lie on it, so it sits a little lower and goes dark in the gaps ----
  const slabs = cells<Pieces>(1500), drop = full ? 0.018 : 0;
  for (const q of runs) {
    const P = slabs.of(q.x, q.y, () => new Pieces()), nx = q.ty, ny = -q.tx, at = (d: number, s: number, y: number) => [q.x + q.tx * d + nx * s, y, -(q.y + q.ty * d + ny * s)] as const, top = q.h - drop, low = q.h - 0.30, r = q.r, i = r - 0.07;
    // Boards run across, so u counts along the dock.
    P.quad(at(0, r, top), at(q.l, r, top), at(q.l, -r, top), at(0, -r, top), DECK, LAY.boards, [q.from + q.l / 2, 0]);
    P.quad(at(0, -i, low), at(q.l, -i, low), at(q.l, i, low), at(0, i, low), 0.6, LAY.boards);
    for (const s of [1, -1]) { const a = at(0, s * i, low), b = at(q.l, s * i, low), c = at(q.l, s * i, top - 0.02), d = at(0, s * i, top - 0.02); if (s > 0) P.quad(b, c, d, a, 0.3 + (q.from % 1)); else P.quad(d, a, b, c, 0.7 + (q.from % 1)); }
    for (const [d, o] of [[0, 1], [q.l, -1]] as const) P.quad(at(d, -i * o, low), at(d, i * o, low), at(d, i * o, top - 0.01), at(d, -i * o, top - 0.01), 0.45);
  }
  for (const s of platforms) {
    const o = s.p.length / 2, v2 = Array.from({ length: o }, (_, i) => new THREE.Vector2(s.p[2 * i], s.p[2 * i + 1])); if (THREE.ShapeUtils.isClockWise(v2)) v2.reverse(); const P = slabs.of(v2[0].x, v2[0].y, () => new Pieces());
    let best = 0, tx = 1, ty = 0; v2.forEach((p, i) => { const q = v2[(i + 1) % o], l = p.distanceTo(q); if (l > best) { best = l; tx = (q.x - p.x) / l; ty = (q.y - p.y) / l; } }); P.flat(v2, s.h, tx, ty);
    v2.forEach((p, i) => { const q = v2[(i + 1) % o]; P.quad([p.x, -2, -p.y], [q.x, -2, -q.y], [q.x, s.h, -q.y], [p.x, s.h, -p.y], 0.2 + i * 0.31, LAY.boards); });
  }
  if (slabs.m.size) { const b = batch([...slabs.m.values()].map((p) => p.geometry()), grey); b.castShadow = b.receiveShadow = true; base.push(b); }

  // ---- piles, beams and rails ----
  const P: M16[] = [], C: M16[] = [], B: M16[] = [], F: M16[] = [], B1 = full ? 250 : 180, B2 = 500, beams = patches(B1), rails = patches(B2), wet = (x: number, y: number) => w.depth(x, y) > 0.3;
  const pileAt = (g: Seg, d: number, s: number, tall: number) => { const [x, , z] = V(g, d, s, 0), deep = Math.min(3.4, Math.max(0.6, w.depth(x, -z) + 0.4)), a = R() * 6.28, lean = 0.018 * R(); P.push(T(x, (tall - deep) / 2, z, 0.88 + R() * 0.26, tall + deep, 0.88 + R() * 0.26, a, Math.cos(a) * lean, Math.sin(a) * lean)); return [x, z] as const; };
  for (const { of: g, side, a, b } of rims) {
    const L = len(g), h = g.s.h, o = g.r + 0.16, id = R(), mx = (g.ax + g.bx) / 2, my = (g.ay + g.by) / 2;
    // A toe rail on blocks, set in from the edge, in lengths that a truck could bring.
    put(rails, B2, mx, my, (K) => { const R = rng(1 + Math.floor(id * 1e9)); for (let d = a + 0.05; d < b - 0.4; ) { const n = Math.min(b - 0.05, d + 4.6 + R()), s = side * (g.r - 0.1); K.beam(V(g, d, s, h + 0.155), V(g, n - 0.015, s, h + 0.155), 0.14, 0.13, R()); d = n; } });
    if (full) put(beams, B1, mx, my, (D) => { const s = side * (g.r - 0.1); for (let k = a + 0.3; k < b - 0.3; k += 1.55) D.beam(V(g, k, s, h + 0.045), V(g, k + 0.3, s, h + 0.045), 0.13, 0.09, id + k, { top: false, bottom: false }); });
    // The rubbing timber that boats lie against, along the outside of the piles.
    if (b - a > 1.2) put(rails, B2, mx, my, (K) => K.beam(V(g, a, side * (g.r + 0.02), h - 0.42), V(g, b, side * (g.r + 0.02), h - 0.42), 0.16, 0.24, id));
    const n = Math.max(1, Math.floor(L / 5.5)); for (let i = 0; i <= n; i++) {
      const d = (i / n) * L; if (d < a + 0.1 || d > b - 0.1) continue; const [x, , z] = V(g, d, side * o, 0), tall = h + 0.72 + R() * 0.42; pileAt(g, d, side * o, tall); C.push(T(x, tall + 0.02, z, 1, 1, 1));
      if (i % 2 && w.depth(x, -z) > 0.6) F.push(T(x, 1.12, z, 1, 1, 1, Math.atan2(-side * (g.bx - g.ax), side * (g.by - g.ay)))); if (i % 3 === 1) { const q = V(g, d + 0.7, side * (g.r - 0.42), h); B.push(T(q[0], q[1], q[2], 1, 1, 1, Math.atan2(g.bx - g.ax, -(g.by - g.ay)))); }
    }
  }
  for (const q of runs) { // under the deck: a cross beam at every pair of piles, bearers along, and braces down to the water
    const g = q.of, L = len(g), n = Math.max(1, Math.floor(L / 5.5)), o = g.r + 0.16, h = g.s.h, mx = (g.ax + g.bx) / 2, my = (g.ay + g.by) / 2, hang = (job: (p: Pieces) => void) => put(beams, B1, mx, my, job), id = R(), lines = g.r > 1.6 ? [-0.62, 0, 0.62] : [-0.42, 0.42];
    if (full) hang((D) => { for (const k of lines) D.beam(V(g, q.from, k * g.r, h - 0.40), V(g, q.from + q.l, k * g.r, h - 0.40), 0.09, 0.22, id + k, { ends: false, top: false }); });
    for (let i = 0; i <= n; i++) { const d = (i / n) * L; if (d < q.from + 0.1 || d > q.from + q.l - 0.1) continue; const u = id + i * 0.31; hang((D) => D.beam(V(g, d, -o - 0.12, h - 0.60), V(g, d, o + 0.12, h - 0.60), 0.24, 0.24, u));
      const [x, , z] = V(g, d, 0, 0); if (!wet(x, -z)) continue; if (g.r > 1.6 && full) pileAt(g, d, 0, h - 0.7);
      if (i % 2 === 0) { const y0 = h - 0.85, y1 = 0.35; hang((D) => { D.beam(V(g, d + 0.15, -o, y0), V(g, d + 0.15, o, y1), 0.07, 0.18, u + 0.4); if (full) D.beam(V(g, d - 0.15, o, y0), V(g, d - 0.15, -o, y1), 0.07, 0.18, u + 0.7); }); } }
  }
  // Platforms stand behind a row of piles with a heavy beam along the top.
  for (const s of platforms) for (let n = s.p.length / 2, i = 0; i < n; i++) { const ax = s.p[2 * i], ay = s.p[2 * i + 1], bx = s.p[(2 * i + 2) % (2 * n)], by = s.p[(2 * i + 3) % (2 * n)], l = Math.hypot(bx - ax, by - ay); if (l < 1) continue; const tx = (bx - ax) / l, ty = (by - ay) / l, out = inPoly((ax + bx) / 2 + ty * 0.3, (ay + by) / 2 - tx * 0.3, s.p) ? -1 : 1, id = R(), at = (d: number, o: number, y: number): [number, number, number] => [ax + tx * d + ty * o * out, y, -(ay + ty * d - tx * o * out)];
    const dry = ![...w.near((ax + bx) / 2, (ay + by) / 2, 3)].some((q) => q.s !== s && q.s.k === 'pier'); put(rails, B2, (ax + bx) / 2, (ay + by) / 2, (K) => { K.beam(at(0, 0.09, s.h - 0.22), at(l, 0.09, s.h - 0.22), 0.2, 0.34, id); K.beam(at(0, 0.09, 1.0), at(l, 0.09, 1.0), 0.18, 0.24, id + 0.3); if (dry) K.beam(at(0, -0.2, s.h + 0.12), at(l, -0.2, s.h + 0.12), 0.2, 0.22, id + 0.6); });
    const m = Math.max(1, Math.round(l / 4)); for (let k = 0; k < m; k++) { const [x, , z] = at(((k + 0.5) / m) * l, 0.34, 0); if (!wet(x, -z)) continue; const top = s.h + (dry ? 0.5 + R() * 0.3 : -0.1), deep = 2.6; P.push(T(x, (top - deep) / 2, z, 1, top + deep, 1, R() * 6)); if (dry) C.push(T(x, top + 0.02, z)); } }

  const ready = (o: THREE.Mesh) => { o.geometry.computeBoundingSphere(); o.receiveShadow = true; o.matrixAutoUpdate = false; return o; }, reach = (size: number) => size * 0.71 + 20;
  for (const [c, m, range, size] of [[beams, brown, full ? 240 : 110, B1], [rails, grey, full ? 800 : 400, B2]] as const) for (const p of c.m.values()) later.push({ x: p.x, y: p.y, r: reach(size), range, make: function* () { const q = new Pieces(); for (const j of p.jobs) { j(q); yield; } p.jobs.length = 0; return q.empty ? null : ready(new THREE.Mesh(q.geometry(), m)); } });
  { // what lies about on them
    const S = 120, range = full ? 110 : 45, c = cells<{ x: number; y: number; l: Mess[] }>(S), plastic = dockMaterial(glowSet()), hemp = laid({ color: 0xb7a27d }); for (const q of mess(w)) c.of(q.x, q.y, () => ({ x: (Math.floor(q.x / S) + 0.5) * S, y: (Math.floor(q.y / S) + 0.5) * S, l: [] })).l.push(q);
    for (const p of c.m.values()) { let all: (THREE.Mesh | null)[] | null = null; const build = function* (): Work<(THREE.Mesh | null)[]> { if (all) return all; const wood = new Pieces(), bits = new Fused(), rope: THREE.BufferGeometry[] = []; for (const q of p.l) { heap(q, wood, bits, rope, wound); yield; } return (all = [wood.empty ? null : ready(new THREE.Mesh(wood.geometry(), brown)), bits.empty ? null : ready(new THREE.Mesh(yield* bits.weld(), plastic)), rope.length ? ready(new Kit().add(hemp, rope).build(false).children[0] as THREE.Mesh) : null]); }; for (const i of [0, 1, 2]) later.push({ x: p.x, y: p.y, r: reach(S), range, make: function* () { return (yield* build())[i]; } }); }
  }
  const k = full ? 1 : 0.75, spread = (g: THREE.BufferGeometry, m: THREE.Material, l: M16[], range: number, shadow = false, size = 700) => { const c = cells<M16[]>(size); for (const q of l) c.of(q[12], q[14], () => []).push(q); for (const a of c.m.values()) { const im = new THREE.InstancedMesh(g, m, a.length), M = im.instanceMatrix.array as Float32Array; a.forEach((q, i) => M.set(q, i * 16)); bounded(im, 8); im.receiveShadow = true; props.push([im, range * k]); } if (shadow) posts.push([g, l]); };
  const iron = standing('paint', {}, { color: 0x1c2226, roughness: 0.55, metalness: 0.35 });
  spread(pole(new THREE.CylinderGeometry(0.17, 0.2, 1, full ? 11 : 8, 1, full /* capped, or closed by its own top */), 0.2, 1), brown, P, 900, true);
  if (full) spread(capShape(), standing('zinc', { tint: 0.5 }, { color: 0x8d9496, roughness: 0.7, metalness: 0.25 }), C, 130, false, 250); spread(tyreShape(full), standing(null, {}, { color: 0x121315, roughness: 0.94 }, 'diffuseColor.rgb *= 0.7 + 0.9 * texture2D(uNoise, tiP * 0.7).g;', 'tyre'), F, 170, true, full ? 250 : 350); spread(bollardShape(full), iron, B, 170, true, full ? 250 : 350);

  // ---- planks, close by ----
  let planks: THREE.InstancedMesh | null = null, px = NaN, py = NaN; if (full && runs.length) {
    planks = new THREE.InstancedMesh(plankShape(), grey, CAP); planks.count = 0; planks.frustumCulled = false; planks.receiveShadow = true; planks.matrixAutoUpdate = false; base.push(planks);
  }
  const fract = (v: number) => v - Math.floor(v), dice = (a: number, b: number) => fract(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453);
  return { base, props, later, posts, update(x, y) {
    if (!planks || Math.hypot(x - px, y - py) < 5) return; px = x; py = y; uPlanks.value.set(x, -y, REACH - 1.5); const M = planks.instanceMatrix.array as Float32Array; let n = 0;
    for (const q of runs) { const u = (x - q.x) * q.tx + (y - q.y) * q.ty, v = (x - q.x) * q.ty - (y - q.y) * q.tx, off = Math.abs(v); if (off > REACH || u < -REACH || u > q.l + REACH) continue; const half = Math.sqrt(REACH * REACH - off * off), a = Math.max(0, Math.ceil((u - half) / PITCH)), b = Math.min(Math.floor(q.l / PITCH), Math.floor((u + half) / PITCH)), id = q.of.ax * 0.37 + q.of.ay * 0.11;
      for (let i = a; i < b && n < CAP; i++) { const r = dice(i, id), t = dice(i + 0.5, id), d = (i + 0.5) * PITCH, L = 2 * q.r + 0.10 + (r - 0.5) * 0.07, s = (t - 0.5) * 0.05, yaw = Math.atan2(-q.ty, q.tx) * -1 + (r - 0.5) * 0.006, c = Math.cos(yaw), e = Math.sin(yaw), W = PITCH - 0.007 - 0.004 * t, o = n++ * 16;
        // The plank's own z runs across the dock, its x along it.
        M[o] = c * W; M[o + 1] = (r - 0.5) * 0.004; M[o + 2] = -e * W; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = 1; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = e * L; M[o + 9] = (t - 0.5) * 0.008; M[o + 10] = c * L; M[o + 11] = 0; M[o + 12] = q.x + q.tx * d + q.ty * s; M[o + 13] = q.h + 0.002 + (r * t) * 0.004; M[o + 14] = -(q.y + q.ty * d - q.tx * s); M[o + 15] = 1; } }
    planks.count = n; planks.visible = n > 0; planks.instanceMatrix.needsUpdate = true;
  } };
}
/** A plank one metre each way, to be stretched. The shader stretches the sizes of its faces the same, so those of its thin sides are set to come out right. */
function plankShape() { const g = new Pieces().beam([0, -0.022, -0.5], [0, -0.022, 0.5], 1, 0.044, 0.5, { bottom: false }).geometry(), { normal: n, uv, aT } = g.attributes; for (let i = 0; i < n.count; i++) { if (Math.abs(n.getX(i)) > 0.5) { uv.setX(i, uv.getX(i) / 0.142); aT.setX(i, aT.getX(i) / 0.142); } if (Math.abs(n.getZ(i)) > 0.5) { uv.setY(i, uv.getY(i) / 2.4); aT.setY(i, aT.getY(i) / 2.4); } aT.setW(i, LAY.plank); } return g; }
const capShape = () => new THREE.LatheGeometry([[0.212, -0.07], [0.215, 0.0], [0.17, 0.045], [0, 0.10]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
/** An old tyre hung from two ropes against the piles. */
function tyreShape(full: boolean) { return new THREE.TorusGeometry(0.3, 0.11, full ? 8 : 5, full ? 18 : 10).rotateY(Math.PI / 2).translate(0.3, 0, 0); }
/** A cast bollard: wide foot, waist and a mushroom head. */
function bollardShape(full: boolean) { return new THREE.LatheGeometry([[0.0, 0.0], [0.19, 0], [0.19, 0.035], [0.125, 0.06], [0.095, 0.13], [0.09, 0.25], [0.12, 0.31], [0.165, 0.34], [0.165, 0.375], [0.13, 0.41], [0, 0.425]].map(([x, y]) => new THREE.Vector2(x, y)), full ? 12 : 7); }
