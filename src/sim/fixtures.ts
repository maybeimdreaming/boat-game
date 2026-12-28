// What stands on the land besides buildings and trees, as far as something driving into it can tell: the landmarks, and the decks of the
// bridges with their railings and towers. No page and no drawing here. render/sights.ts, render/spans.ts and real/land.ts draw the same things.
import type { Sight, Span, World } from './world.ts';

/** A solid part of a landmark: a box `w` by `l`, or round if it has an `r`. `x` is the way the landmark faces, `z` is to its right. */
interface Part { x: number; z: number; w: number; l: number; r?: number; h: number }
const part = (x: number, z: number, w: number, l: number, h: number): Part => ({ x, z, w, l, h }), round = (x: number, z: number, r: number, h: number): Part => ({ x, z, w: 0, l: 0, r, h });
/** Landmarks, by the sizes they are drawn at. */
const PARTS: Record<string, { what: string; parts: Part[] }> = {
  lighthouse: { what: 'a lighthouse', parts: [round(0, 0, 4.9, 30), part(-13, 0, 8.2, 13.2, 5)] },
  crane: { what: 'a harbor crane', parts: [-9, 9].flatMap((x) => [-9, 9].map((z) => part(x, z, 2, 5.6, 38))) },
  police: { what: 'the police station', parts: [part(-6, 0, 21.4, 35.6, 9), part(7.2, 0, 6.6, 10.6, 4.3), part(8.8, -10.5, 0.4, 5, 4.2), round(10, 13, 0.15, 11)] },
  horn: { what: 'the fog station', parts: [part(-3, 0, 17.4, 24.4, 7), round(-15, 9, 2.6, 24)] },
  clock: { what: 'the market hall', parts: [part(0, 0, 41.2, 117.2, 17)] },
  wheel: { what: 'the big wheel', parts: [part(0, 0, 19, 46, 6)] },
  hut: { what: 'a lifeguard hut', parts: [part(0, 0, 5.2, 5.2, 5.5)] },
  flags: { what: 'a flagpole', parts: Array.from({ length: 9 }, (_, i) => round(0, (i - 4) * 15, 0.12, 15)) },
};
/** The outlines of a landmark, where it stands, or none if there is nothing to it that would stop a boat. */
export function standing(s: Sight): { p: number[]; h: number; what: string }[] {
  const t = PARTS[s.k]; if (!t) return []; const c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0);
  return t.parts.map(({ x, z, w, l, r, h }) => { const at: [number, number][] = r ? Array.from({ length: 8 }, (_, i) => [x + r * Math.cos((i / 4) * Math.PI), z + r * Math.sin((i / 4) * Math.PI)]) : [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [x + (u * w) / 2, z + (v * l) / 2]); return { p: at.flatMap(([u, v]) => [s.x + u * c + v * q, s.y + u * q - v * c]), h, what: t.what }; });
}

/** A railing opens where another bridge forks off: more points along the deck there, each with the sides that have no railing (1 left, 2 right). */
function forked(s: Span): Span & { off?: number[] } {
  if (!s.cut) return s; let p = [...s.p], off = p.filter((_, i) => i % 3 === 0).map(() => 0); for (let c = 0; c < s.cut.length; c += 5) {
    const [x, y, tx, ty, half] = s.cut.slice(c, c + 5), q: number[] = [], o: number[] = []; let L = 0, at = 0, m = 1e9, side = 1; for (let i = 0; i + 5 < p.length; i += 3) { const dx = p[i + 3] - p[i], dy = p[i + 4] - p[i + 1], l = Math.hypot(dx, dy) || 1, t = Math.min(1, Math.max(0, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (l * l))), d = Math.hypot(p[i] + dx * t - x, p[i + 1] + dy * t - y); if (d < m) { m = d; at = L + l * t; side = dy * tx - dx * ty > 0 ? 2 : 1; } L += l; }
    let S = 0; for (let i = 0; i < p.length; i += 3) { const k = i / 3; if (Math.abs(S - at) > half) { q.push(p[i], p[i + 1], p[i + 2]); o.push(off[k]); } if (i + 5 < p.length) { const l = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]); for (const [e, f] of [[-half - 0.2, 0], [-half, side], [half, side], [half + 0.2, 0]]) { const t = (at + e - S) / l; if (t > 0 && t <= 1) { q.push(...[0, 1, 2].map((j) => p[i + j] + (p[i + 3 + j] - p[i + j]) * t)); o.push(off[k] | f); } } S += l; } } p = q; off = o;
  } return { ...s, p, off };
}
/** Tarmac by the 50 m square, to see where a road runs across the edge of a bridge. */
const tarmac = new WeakMap<World, Map<string, [road: number, i: number][]>>();
function crossed(w: World, x: number, y: number, h: number): boolean {
  let g = tarmac.get(w); const roads = w.meta.roads ?? [];
  if (!g) { tarmac.set(w, (g = new Map())); for (const [n, r] of roads.entries()) for (let i = 0; i + 3 < r.p.length; i += 2) { const [ax, ay, bx, by] = [r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3]], m = r.half + 1; for (let a = Math.floor((Math.min(ax, bx) - m) / 50); a <= Math.floor((Math.max(ax, bx) + m) / 50); a++) for (let b = Math.floor((Math.min(ay, by) - m) / 50); b <= Math.floor((Math.max(ay, by) + m) / 50); b++) { const k = `${a},${b}`, l = g.get(k); if (l) l.push([n, i / 2]); else g.set(k, [[n, i / 2]]); } } }
  for (const [n, i] of g.get(`${Math.floor(x / 50)},${Math.floor(y / 50)}`) ?? []) { const r = roads[n], ax = r.p[2 * i], ay = r.p[2 * i + 1], dx = r.p[2 * i + 2] - ax, dy = r.p[2 * i + 3] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < r.half + 0.2 && Math.abs((r.h?.[i] ?? 2) + ((r.h?.[i + 1] ?? 2) - (r.h?.[i] ?? 2)) * t - h) < 1.2) return true; } return false;
}
/** A great bridge is wider than the road that goes on from it, so it draws in over its last stretch. Gives the points of its deck, with one added where that starts, and half its width at a distance along it. */
const DRAW = 26, ONWARD = 11;
export function shoulders(b: World['meta']['bridges'][number]): { p: number[]; wide: (s: number) => number } {
  const S = [0], d = b.deck; for (let i = 1; i < d.length; i++) S.push(S[i - 1] + Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1])); const L = S[S.length - 1], q: number[] = [];
  for (let i = 0; i < d.length; i++) { q.push(...d[i].slice(0, 3)); if (i + 1 < d.length) for (const k of [DRAW, L - DRAW]) if (k > S[i] + 1 && k < S[i + 1] - 1) { const t = (k - S[i]) / (S[i + 1] - S[i]); for (let j = 0; j < 3; j++) q.push(d[i][j] + (d[i + 1][j] - d[i][j]) * t); } }
  return { p: q, wide: (s) => b.w / 2 - Math.max(0, b.w / 2 - ONWARD) * Math.max(0, 1 - Math.max(0, Math.min(s, L - s)) / DRAW) };
}
/** A bridge's deck with the openings in its railings: where another bridge forks off, and wherever a road runs across the edge, with room to turn. */
export function opened(w: World, s: Span, wide = (_: number) => s.w / 2): Span & { off: number[] } {
  const { p, off = [] } = forked(s) as Span & { off?: number[] }, n = p.length / 3, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(p[3 * i] - p[3 * i - 3], p[3 * i + 1] - p[3 * i - 2]));
  const N = Math.max(1, Math.ceil(S[n - 1])), raw = new Uint8Array(N + 1), gap = new Uint8Array(N + 1); for (let k = 0, i = 0; k <= N; k++) { while (i < n - 2 && S[i + 1] < k) i++; const l = S[i + 1] - S[i] || 1, t = Math.min(1, (k - S[i]) / l), dx = (p[3 * i + 3] - p[3 * i]) / l, dy = (p[3 * i + 4] - p[3 * i + 1]) / l, x = p[3 * i] + dx * l * t, y = p[3 * i + 1] + dy * l * t, h = p[3 * i + 2] + (p[3 * i + 5] - p[3 * i + 2]) * t; const W = wide(k) - 0.2; for (const [u, bit] of [[-W, 1], [W, 2]]) if (crossed(w, x + dy * u, y - dx * u, h)) raw[k] |= bit; }
  for (let k = 0; k <= N; k++) for (let d = -4; d <= 4; d++) gap[k] |= raw[k + d] ?? 0; const q: number[] = [], o: number[] = [], put = (i: number, t: number, bits: number) => { for (let j = 0; j < 3; j++) q.push(Math.round((p[3 * i + j] + (p[3 * i + 3 + j] - p[3 * i + j]) * t) * 1000) / 1000); o.push(bits); };
  for (let i = 0; i < n; i++) { q.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]); o.push((off[i] ?? 0) | gap[Math.min(N, Math.round(S[i]))]); if (i === n - 1) break; const l = S[i + 1] - S[i], keep = (off[i] ?? 0) & (off[i + 1] ?? 0); for (let k = Math.ceil(S[i] + 0.7); k < S[i + 1] - 0.7; k++) if (gap[k] !== gap[k - 1]) { const t = (k - 0.5 - S[i]) / l; if (t * l < 0.3 || (1 - t) * l < 0.3) continue; put(i, t - 0.1 / l, gap[k - 1] | keep); put(i, t + 0.1 / l, gap[k] | keep); } }
  return { ...s, p: q, off: o };
}
/** A straight piece of a bridge's deck. `half` is how far the inside of its railings is from the middle, `then` the same at its far end, and `open` the sides that have none. */
export interface Deck { ax: number; ay: number; ah: number; bx: number; by: number; bh: number; half: number; then: number; open: number; /** The piece that carries on from its far end. */ next?: Deck; /** The opening span it belongs to, by its place in `drawbridges`. */ gate?: number }
/** The legs of a great bridge's towers, up past the deck: outlines and how high they go. */
export function legs(w: World): { p: number[]; top: number }[] {
  return w.meta.bridges.flatMap((b) => b.towers.flatMap(([x, y, top]) => { let tx = 1, ty = 0, m = 1e9; for (let i = 1; i < b.deck.length; i++) { const [ax, ay] = b.deck[i - 1], dx = b.deck[i][0] - ax, dy = b.deck[i][1] - ay, L = Math.hypot(dx, dy) || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (L * L))), d = Math.hypot(ax + dx * t - x, ay + dy * t - y); if (d < m) { m = d; tx = dx / L; ty = dy / L; } }
    const o = b.w / 2 + 3.3, u = b.k === 'harp' ? 2.4 : 3.6, v = b.k === 'harp' ? 3.2 : 4.2; return [1, -1].map((s) => ({ top, p: [[1, 1], [1, -1], [-1, -1], [-1, 1]].flatMap(([i, j]) => [x + ty * (s * o + i * u) + tx * j * v, y - tx * (s * o + i * u) + ty * j * v]) })); }));
}
/** Every bridge deck with a railing: ordinary spans, the great bridges and the opening ones. */
export function decks(w: World): Deck[] {
  const out: Deck[] = [], run = (p: number[], wide: number | ((s: number) => number), off?: number[], gate?: number) => { let was: Deck | null = null, s = 0; const at = typeof wide === 'number' ? () => wide : wide; for (let i = 0; i + 5 < p.length; i += 3) { const half = at(s), then = at((s += Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]))), d: Deck = { ax: p[i], ay: p[i + 1], ah: p[i + 2], bx: p[i + 3], by: p[i + 4], bh: p[i + 5], half, then, open: (off?.[i / 3] ?? 0) | (off?.[i / 3 + 1] ?? 0), gate }; if (was) was.next = d; out.push((was = d)); } };
  for (const q of w.meta.spans ?? []) { const s = opened(w, q); run(s.p, s.w / 2 - 0.45, s.off); } for (const b of w.meta.bridges) { const { p, wide } = shoulders(b), s = opened(w, { n: b.n, w: b.w, p }, wide); run(s.p, (k) => wide(k) - 0.2, s.off); }
  for (const r of w.meta.roads ?? []) if (r.gate !== undefined && r.h) run(r.h.flatMap((h, i) => [r.p[2 * i], r.p[2 * i + 1], h]), w.meta.drawbridges![r.gate].w / 2 - 0.45, undefined, r.gate); return out;
}
