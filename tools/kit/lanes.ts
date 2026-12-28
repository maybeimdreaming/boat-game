// The small streets of a place, tidied up for the game: what the drawing lays down twice is kept once, and nothing runs under a main road or through a house.
import { Net } from '../../src/sim/streetnet.ts';
import { decks, standing } from '../../src/sim/fixtures.ts';
import { segDist } from '../../src/sim/world.ts';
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
  // Beside a bridge that is too low to drive under there is a railing in the way, and landmarks stand where they stand.
  const rails = new Near<{ x: number; y: number; d: { ax: number; ay: number; bx: number; by: number; half: number; then: number } }>(); let span = 0; for (const d of decks(w)) { const x = (d.ax + d.bx) / 2, y = (d.ay + d.by) / 2; if (Math.min(d.ah, d.bh) - w.height(x, y) > 5.5) continue; rails.add({ x, y, d }); span = Math.max(span, Math.hypot(d.bx - d.ax, d.by - d.ay) / 2 + Math.max(d.half, d.then)); }
  // No street runs into the columns of a bridge overhead, or off the edge of the map.
  const posts = new Near<{ x: number; y: number; r: number }>(); let thick = 0; for (const q of b.structures) if (q.k === 'pylon') for (let i = 0; i + 3 < q.p.length; i += 2) { const L = Math.hypot(q.p[i + 2] - q.p[i], q.p[i + 3] - q.p[i + 1]), n = Math.max(1, Math.ceil(L / 2)); for (let k = 0; k <= n; k++) posts.add({ x: q.p[i] + ((q.p[i + 2] - q.p[i]) * k) / n, y: q.p[i + 1] + ((q.p[i + 3] - q.p[i + 1]) * k) / n, r: q.r }); thick = Math.max(thick, q.r); }
  const marks = b.sights.flatMap((q) => standing(q).filter((o) => o.p.length > 5).map((o) => o.p)), barred = (x: number, y: number, m: number) => rails.some(x, y, span + m + 5, (r) => segDist(x, y, r.d.ax, r.d.ay, r.d.bx, r.d.by) < Math.max(r.d.half, r.d.then) + m + 4.5) || Math.abs(x) > w.halfX - 70 || Math.abs(y) > w.halfY - 70 || posts.some(x, y, thick + m + 1, (q, d) => d < q.r + Math.min(m, 4.1)) || marks.some((p) => { let pos = 0, neg = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; if (segDist(x, y, p[i], p[i + 1], p[j], p[j + 1]) < m + 1.5) return true; if ((p[j] - p[i]) * (y - p[i + 1]) - (p[j + 1] - p[i + 1]) * (x - p[i]) > 0) pos++; else neg++; } return !pos || !neg; });
  // The widest first, so that where two run side by side the better one stays.
  for (const { p, half } of [...b.lanes].sort((a, c) => c.half - a.half)) {
    let run: Dot[] = []; const fresh: Dot[] = [], end = () => {
      const a = run; run = []; if (a.length < 2 || a.length * STEP < SHORTEST) return; let town = 0; for (const q of a) { const c = Math.floor((q.x + b.c.halfX) / 20), r = Math.floor((b.c.halfY - q.y) / 20); if (b.cover[r * b.cw + c] === 1) town++; }
      out.push({ p: thin(a.map((q): Pt => [q.x, q.y]), 0.25), half, kind: half < 4 ? 2 : town > a.length / 2 ? 1 : 0 }); fresh.push(...a); };
    for (const q of dots(p, half)) {
      const on = roads.some(q.x, q.y, 24, (r, d) => d < r.half + 1.5), twin = !on && done.some(q.x, q.y, 16, (r, d) => d < (r.half + half) * 0.85 && Math.abs(r.tx * q.tx + r.ty * q.ty) > 0.93), steep = w.height(q.x, q.y) < 0.6 || Math.hypot(w.height(q.x + 8, q.y) - w.height(q.x - 8, q.y), w.height(q.x, q.y + 8) - w.height(q.x, q.y - 8)) / 16 > 0.4;
      if (barred(q.x, q.y, half)) { end(); continue; }
      if (on || twin || steep || housed(q.x, q.y, half * 0.8)) { if (on && run.length) run.push(q); end(); if (on) run = [q]; } else run.push(q);
    }
    end(); for (const q of fresh) done.add(q);
  }
  /** Whether a street can go straight from one spot to another: on dry land, not up a wall, through no house. */
  const clear = (a: Pt, z: Pt, half: number) => { const L = Math.hypot(z[0] - a[0], z[1] - a[1]), n = Math.ceil(L / 4); for (let i = 1; i <= n; i++) { const x = a[0] + ((z[0] - a[0]) * i) / n, y = a[1] + ((z[1] - a[1]) * i) / n; if (w.height(x, y) < 0.8 || Math.hypot(w.height(x + 8, y) - w.height(x - 8, y), w.height(x, y + 8) - w.height(x, y - 8)) / 16 > 0.4 || housed(x, y, half * 0.7) || barred(x, y, half) || b.sights.some((s) => Math.hypot(s.x - x, s.y - y) < 25)) return false; } return true; };
  const lanes = weave(b, w, out, clear);
  if (w.meta.id === 'flamingo') for (const link of flamingoLinks()) {
    if (clear(link.p[0], link.p[1], link.half)) lanes.push(link);
  }
  // A house that still has a corner in a street makes way.
  const cells = new Near<Dot>(); let broad = 0; for (const l of lanes) if (l.kind !== 2) { broad = Math.max(broad, l.half); for (const q of dots(l.p, l.half)) cells.add(q); }
  const kept = b.buildings.filter((q) => { const c = Math.cos(q.a), s = Math.sin(q.a); return !cells.some(q.x, q.y, Math.hypot(q.w, q.l) / 2 + broad + 1, (d) => { const dx = d.x - q.x, dy = d.y - q.y; return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - q.w / 2), Math.max(0, Math.abs(dy * c - dx * s) - q.l / 2)) < d.half + 0.2; }); }), gone = b.buildings.length - kept.length; if (gone) { b.buildings.length = 0; for (const q of kept) b.buildings.push(q); console.log(`${gone} buildings made way for streets`); }
  return lanes;
}

const REACH = 48, TAIL = 26, SCRAP = 60;
/** Makes one network of the streets: ends reach for the street across their way, tails and scraps go, and a corner of town that nothing leads to gets a street of its own. */
function weave(b: Builder, w: World, all: Lane[], clear: (a: Pt, z: Pt, half: number) => boolean): Lane[] {
  const paths = all.filter((l) => l.kind === 2); let lanes = all.filter((l) => l.kind !== 2);
  const net = () => new Net(b.roads, lanes.map((l, i) => ({ p: l.p.flat(), half: l.half, street: i })), (x, y) => w.height(x, y)), length = (p: Pt[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0), first = b.roads.length;
  /** The part of a line between two distances along it. */
  const cut = (N: Net, n: number, a: number, z: number): Pt[] => { const l = N.lines[n], p: Pt[] = [N.at(l, a)]; for (let i = 0; i < l.s.length; i++) if (l.s[i] > a + 0.5 && l.s[i] < z - 0.5) p.push([l.p[2 * i], l.p[2 * i + 1]]); p.push(N.at(l, z)); return p; };
  for (let round = 0; round < 3; round++) {
    const N = net(), longer = new Map<number, [Pt | null, Pt | null]>();
    lanes.forEach((l, i) => { const L = N.lines[first + i]; for (const z of [0, 1] as const) {
      const s = z ? L.len : 0; if (L.stops.some((q) => Math.abs(q.s - s) < 12)) continue; const [x, y] = N.at(L, s), [bx, by] = N.at(L, z ? Math.max(0, L.len - 14) : Math.min(L.len, 14)), m = Math.hypot(x - bx, y - by) || 1, tx = (x - bx) / m, ty = (y - by) / m; let to: Pt | null = null;
      for (let d = 2; d <= REACH && !to; d += 3) { const X = x + tx * d, Y = y + ty * d, q = N.near(X, Y, 3).find((v) => (v.line !== first + i || Math.abs(v.s - s) > 70) && N.level(N.lines[v.line], v.s, v.x, v.y)); if (q) to = [q.x, q.y]; }
      if (!to) { const q = N.near(x, y, 34).find((v) => (v.line !== first + i || Math.abs(v.s - s) > 90) && (v.x - x) * tx + (v.y - y) * ty > v.d * 0.1 && N.level(N.lines[v.line], v.s, v.x, v.y)); if (q) to = [q.x, q.y]; }
      if (to && clear([x, y], to, l.half)) { const e = longer.get(i) ?? [null, null]; e[z] = to; longer.set(i, e); }
    } });
    for (const [i, [a, z]] of longer) lanes[i] = { ...lanes[i], p: [...(a ? [a] : []), ...lanes[i].p, ...(z ? [z] : [])] };
    const M = net(); lanes = lanes.flatMap((l, i) => { const L = M.lines[first + i], q = L.stops; if (q.length < 2 && L.len < SCRAP + (q.length ? 0 : 40)) return []; if (!q.length) return [l]; const a = q[0].s < TAIL ? q[0].s : 0, z = L.len - q[q.length - 1].s < TAIL ? q[q.length - 1].s : L.len; return z - a < 14 ? [] : a > 1 || z < L.len - 1 ? [{ ...l, p: cut(M, first + i, a, z) }] : [l]; });
  }
  // Whatever still hangs together with no road at all.
  for (let round = 0; round < 6; round++) {
    const N = net(), size = new Map<number, number>(), key = (n: number) => { const p = N.part(n); return p < 0 ? -1 - n : p; }, main = new Set(N.lines.flatMap((l, n) => (l.road >= 0 ? [key(n)] : []))); N.lines.forEach((l, n) => size.set(key(n), (size.get(key(n)) ?? 0) + l.len)); const got = new Map<number, { a: Pt; z: Pt; d: number; half: number; kind: 0 | 1 | 2 }>();
    lanes.forEach((l, i) => { const k = key(first + i); if (main.has(k)) return; const L = N.lines[first + i]; for (let s = 0; s <= L.len; s += Math.max(9, Math.min(40, L.len / 6))) { const [x, y] = N.at(L, s), had = got.get(k)?.d ?? 260; for (const q of N.near(x, y, had)) { if (q.d >= (got.get(k)?.d ?? 260)) break; if (key(q.line) === k || q.d < 2 || !N.level(N.lines[q.line], q.s, q.x, q.y)) continue; if (!clear([x, y], [q.x, q.y], l.half)) continue; got.set(k, { a: [x, y], z: [q.x, q.y], d: q.d, half: l.half, kind: l.kind }); break; } } });
    if (!got.size) { lanes = lanes.filter((_, i) => { const k = key(first + i); return main.has(k) || size.get(k)! > 500; }); break; } const used = new Set<string>(); for (const g of got.values()) { const id = `${Math.round(Math.min(g.a[0], g.z[0]))} ${Math.round(Math.min(g.a[1], g.z[1]))}`; if (used.has(id)) continue; used.add(id); lanes.push({ p: [g.a, g.z], half: g.half, kind: g.kind }); }
  }
  return [...lanes, ...paths.filter((l) => length(l.p) > SCRAP)];
}

/** As streets.bin has them: for each its half width, kind and number of points, where it starts, and the way from each point to the next in quarter metres. */
// Side streets between existing blocks. The nearest ends face houses, so these
// join the long sides of the blocks with two T junctions apiece.
export function flamingoLinks(): Lane[] {
  return [
    { half: 4.5, kind: 0, p: [[-6878.75, 10106.25], [-6794.5, 10138.25]] },
    { half: 4.5, kind: 0, p: [[-9273.75, -8633.5], [-9196.5, -8667.25]] },
  ];
}

export function packLanes(l: Lane[]): Uint8Array {
  const n = l.length, m = l.reduce((s, q) => s + q.p.length - 1, 0), at = new Int32Array(n * 2), count = new Uint16Array(n), d = new Uint8Array(m * 4); let k = 0;
  l.forEach((q, i) => { let x = Math.round(q.p[0][0] * 4), y = Math.round(q.p[0][1] * 4); at[2 * i] = x; at[2 * i + 1] = y; count[i] = q.p.length; for (const [px, py] of q.p.slice(1)) { const X = Math.round(px * 4), Y = Math.round(py * 4), u = (X - x) & 0xffff, v = (Y - y) & 0xffff; x = X; y = Y; d[k] = u & 255; d[m + k] = u >> 8; d[2 * m + k] = v & 255; d[3 * m + k] = v >> 8; k++; } });
  return Buffer.concat([new Uint8Array(Uint32Array.of(n, m).buffer), new Uint8Array(at.buffer), new Uint8Array(count.buffer), Uint8Array.from(l, (q) => Math.round(q.half * 10)), Uint8Array.from(l, (q) => q.kind), d]);
}
