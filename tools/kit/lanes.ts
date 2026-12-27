// The small streets of a place, tidied up for the game: what the drawing lays down twice is kept once, and nothing runs under a main road or through a house.
import type { World } from '../../src/sim/world.ts';
import type { Builder } from './build.ts';
import type { Pt } from './shape.ts';

export interface Lane { p: Pt[]; half: number; /** 0 among gardens, 1 in town, 2 a footpath. */ kind: 0 | 1 | 2 }
const STEP = 6, HASH = 40, SHORTEST = 28;

/** Points in a grid, for asking what is near a spot. */
class Near<T extends { x: number; y: number }> {
  private m = new Map<number, T[]>(); private key(i: number, j: number) { return (i + 5000) * 10000 + j + 5000; }
  add(v: T) { const k = this.key(Math.floor(v.x / HASH), Math.floor(v.y / HASH)), a = this.m.get(k); if (a) a.push(v); else this.m.set(k, [v]); }
  some(x: number, y: number, r: number, f: (v: T, d: number) => boolean) { for (let i = Math.floor((x - r) / HASH); i <= Math.floor((x + r) / HASH); i++) for (let j = Math.floor((y - r) / HASH); j <= Math.floor((y + r) / HASH); j++) for (const v of this.m.get(this.key(i, j)) ?? []) { const d = Math.hypot(v.x - x, v.y - y); if (d <= r && f(v, d)) return true; } return false; }
}
interface Dot { x: number; y: number; tx: number; ty: number; half: number }
/** Points every STEP metres along a line, both ends included, with the way it runs. */
function dots(p: readonly Pt[], half: number): Dot[] {
  const out: Dot[] = []; let left = 0; for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], l = Math.hypot(bx - ax, by - ay); if (l < 1e-6) continue; const tx = (bx - ax) / l, ty = (by - ay) / l; let d = left; for (; d < l; d += STEP) out.push({ x: ax + tx * d, y: ay + ty * d, tx, ty, half }); left = d - l; }
  const z = out[out.length - 1], e = p[p.length - 1]; if (z && Math.hypot(z.x - e[0], z.y - e[1]) > 1) out.push({ ...z, x: e[0], y: e[1] }); return out;
}
/** Leaves out points that lie within `e` metres of the line without them. */
function thin(p: Pt[], e: number): Pt[] { if (p.length < 3) return p; const a = p[0], b = p[p.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let m = 0, k = 0; for (let i = 1; i < p.length - 1; i++) { const d = l < 1.01 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs((p[i][0] - a[0]) * (b[1] - a[1]) - (p[i][1] - a[1]) * (b[0] - a[0])) / l; if (d > m) { m = d; k = i; } } return m < e ? [a, b] : [...thin(p.slice(0, k + 1), e).slice(0, -1), ...thin(p.slice(k), e)]; }

export function lanesOf(b: Builder, w: World): Lane[] {
  const roads = new Near<Dot>(), done = new Near<Dot>(), out: Lane[] = [];
  for (const r of b.roads) { const n = r.p.length / 2, p: Pt[] = Array.from({ length: n }, (_, i) => [r.p[2 * i], r.p[2 * i + 1]]); for (let i = 1; i < n; i++) { const h = ((r.h?.[i - 1] ?? 2) + (r.h?.[i] ?? 2)) / 2, m = [(p[i - 1][0] + p[i][0]) / 2, (p[i - 1][1] + p[i][1]) / 2]; if (h - w.height(m[0], m[1]) < 7) for (const d of dots([p[i - 1], p[i]], r.half)) roads.add(d); } }
  // In a house: corners and all, for the few that were put up by force.
  const homes = new Near<{ x: number; y: number; c: number; s: number; w: number; l: number }>(); let big = 0; for (const q of b.buildings) { homes.add({ x: q.x, y: q.y, c: Math.cos(q.a), s: Math.sin(q.a), w: q.w / 2, l: q.l / 2 }); big = Math.max(big, Math.hypot(q.w, q.l) / 2); }
  const housed = (x: number, y: number, m: number) => homes.some(x, y, big + m, (q) => { const dx = x - q.x, dy = y - q.y; return Math.abs(dx * q.c + dy * q.s) < q.w + m && Math.abs(dy * q.c - dx * q.s) < q.l + m; });
  // The widest first, so that where two run side by side the better one stays.
  for (const { p, half } of [...b.lanes].sort((a, c) => c.half - a.half)) {
    let run: Dot[] = []; const fresh: Dot[] = [], end = () => {
      const a = run; run = []; if (a.length < 2 || a.length * STEP < SHORTEST) return; let town = 0; for (const q of a) { const c = Math.floor((q.x + b.c.halfX) / 20), r = Math.floor((b.c.halfY - q.y) / 20); if (b.cover[r * b.cw + c] === 1) town++; }
      out.push({ p: thin(a.map((q): Pt => [q.x, q.y]), 0.25), half, kind: half < 4 ? 2 : town > a.length / 2 ? 1 : 0 }); fresh.push(...a); };
    for (const q of dots(p, half)) {
      const on = roads.some(q.x, q.y, 24, (r, d) => d < r.half + 1.5), twin = !on && done.some(q.x, q.y, 16, (r, d) => d < (r.half + half) * 0.85 && Math.abs(r.tx * q.tx + r.ty * q.ty) > 0.93), steep = w.height(q.x, q.y) < 0.6 || Math.hypot(w.height(q.x + 8, q.y) - w.height(q.x - 8, q.y), w.height(q.x, q.y + 8) - w.height(q.x, q.y - 8)) / 16 > 0.4;
      if (on || twin || steep || housed(q.x, q.y, half * 0.8)) { if (on && run.length) run.push(q); end(); if (on) run = [q]; } else run.push(q);
    }
    end(); for (const q of fresh) done.add(q);
  }
  return out;
}

/** As streets.bin has them: for each its half width, kind and number of points, where it starts, and the way from each point to the next in quarter metres. */
export function packLanes(l: Lane[]): Uint8Array {
  const n = l.length, m = l.reduce((s, q) => s + q.p.length - 1, 0), at = new Int32Array(n * 2), count = new Uint16Array(n), d = new Uint8Array(m * 4); let k = 0;
  l.forEach((q, i) => { let x = Math.round(q.p[0][0] * 4), y = Math.round(q.p[0][1] * 4); at[2 * i] = x; at[2 * i + 1] = y; count[i] = q.p.length; for (const [px, py] of q.p.slice(1)) { const X = Math.round(px * 4), Y = Math.round(py * 4), u = (X - x) & 0xffff, v = (Y - y) & 0xffff; x = X; y = Y; d[k] = u & 255; d[m + k] = u >> 8; d[2 * m + k] = v & 255; d[3 * m + k] = v >> 8; k++; } });
  return Buffer.concat([new Uint8Array(Uint32Array.of(n, m).buffer), new Uint8Array(at.buffer), new Uint8Array(count.buffer), Uint8Array.from(l, (q) => Math.round(q.half * 10)), Uint8Array.from(l, (q) => q.kind), d]);
}
