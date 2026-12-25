// Sees that every dock can be walked to: a group of piers with no foot on land gets a gangway, and one that stops short of firm ground is carried on to it.
import type { Structure } from '../../src/sim/world.ts';
import type { Builder } from './build.ts';
import type { Pt } from './shape.ts';

interface Seg { a: Pt; b: Pt; r: number; s: Structure }
const r1 = (v: number) => Math.round(v * 10) / 10, FIRM = 1.5, REACH = 300, FARTHEST = 420;
const cross = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
/** Distance from a point to a segment. */
export function off(p: Pt, a: Pt, b: Pt): number { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); }
/** Distance between two segments. */
export function between(a: Pt, b: Pt, c: Pt, d: Pt): number { if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0; return Math.min(off(a, c, d), off(b, c, d), off(c, a, b), off(d, a, b)); }
export function segments(list: readonly Structure[]): Seg[] { const out: Seg[] = []; for (const s of list) { if (s.k !== 'pier') continue; const n = s.p.length / 2, P = (i: number): Pt => [s.p[2 * (i % n)], s.p[2 * (i % n) + 1]]; for (let i = 0; i < (s.c ? n : n - 1); i++) out.push({ a: P(i), b: P(i + 1), r: s.r, s }); } return out; }
/** Piers that touch, gathered into groups. */
export function groups(segs: readonly Seg[]): Seg[][] {
  const top = segs.map((_, i) => i), of = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; }, first = new Map<Structure, number>(), box = new Map<string, number[]>(); segs.forEach((g, i) => { const f = first.get(g.s); if (f === undefined) first.set(g.s, i); else top[of(i)] = of(f); const l = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), n = Math.max(1, Math.ceil(l / 30)), seen = new Set<string>(); for (let k = 0; k <= n; k++) for (const u of [-6, 6]) for (const v of [-6, 6]) seen.add(`${Math.floor((g.a[0] + ((g.b[0] - g.a[0]) * k) / n + u) / 40)},${Math.floor((g.a[1] + ((g.b[1] - g.a[1]) * k) / n + v) / 40)}`); for (const k of seen) { const q = box.get(k); if (q) q.push(i); else box.set(k, [i]); } });
  for (const l of box.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const p = segs[l[i]], q = segs[l[j]]; if (of(l[i]) !== of(l[j]) && between(p.a, p.b, q.a, q.b) < p.r + q.r + 0.3) top[of(l[i])] = of(l[j]); }
  const out = new Map<number, Seg[]>(); segs.forEach((g, i) => { const t = of(i), l = out.get(t); if (l) l.push(g); else out.set(t, [g]); }); return [...out.values()];
}
/** Points along a group, a few metres apart, with the way each piece runs. */
const walk = (l: readonly Seg[], step = 4): { p: Pt; end: boolean; out: Pt }[] => l.flatMap((g) => { const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) || 1, n = Math.max(1, Math.round(L / step)), t: Pt = [(g.b[0] - g.a[0]) / L, (g.b[1] - g.a[1]) / L]; return Array.from({ length: n + 1 }, (_, i) => ({ p: [g.a[0] + (t[0] * L * i) / n, g.a[1] + (t[1] * L * i) / n] as Pt, end: !g.s.c && (i === 0 || i === n), out: (i === 0 ? [-t[0], -t[1]] : t) as Pt })); });

export function landDocks(b: Builder, places: readonly { x: number; y: number }[]): string[] {
  // Of two piers that run through each other, the shorter goes.
  { const l = segments(b.structures).filter((g) => !g.s.c), gone = new Set<Structure>(), len = (s: Structure) => { let t = 0; for (let i = 2; i < s.p.length; i += 2) t += Math.hypot(s.p[i] - s.p[i - 2], s.p[i + 1] - s.p[i - 1]); return t; }; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const p = l[i], q = l[j]; if (p.s === q.s || gone.has(p.s) || gone.has(q.s) || Math.abs(p.a[0] - q.a[0]) > 300 || Math.abs(p.a[1] - q.a[1]) > 300 || between(p.a, p.b, q.a, q.b) > 0) continue; if (Math.min(off(p.a, q.a, q.b), off(p.b, q.a, q.b), off(q.a, p.a, p.b), off(q.b, p.a, p.b)) > 2.5) gone.add(len(p.s) < len(q.s) ? p.s : q.s); } if (gone.size) { const keep = b.structures.filter((s) => !gone.has(s)); b.structures.length = 0; b.structures.push(...keep); } }
  const lost: string[] = [], high = (l: readonly Seg[]) => walk(l, 3).reduce((m, q) => Math.max(m, b.lie(...q.p)), -99), bars: { a: Pt; b: Pt; r: number }[] = b.spans.flatMap((s) => Array.from({ length: s.p.length / 3 - 1 }, (_, i) => ({ a: [s.p[3 * i], s.p[3 * i + 1]] as Pt, b: [s.p[3 * i + 3], s.p[3 * i + 4]] as Pt, r: s.w / 2 }))); for (const d of b.drawbridges) bars.push({ a: d.a, b: d.b, r: d.w });
  for (let round = 0; round < 4; round++) {
    const all = groups(segments(b.structures)), up = all.map((l) => high(l) >= 0.5); let made = 0;
    all.forEach((l, me) => {
      if (up[me]) return; const mid = l[0].a, near = all.flatMap((o, i) => (i === me ? [] : o.filter((g) => off(mid, g.a, g.b) < 700).map((g) => ({ g, up: up[i] })))), walls = bars.filter((q) => off(mid, q.a, q.b) < 700), ports = places.filter((p) => Math.hypot(p.x - mid[0], p.y - mid[1]) < 700); let best: { a: Pt; b: Pt } | null = null, m = 1e9;
      for (const q of walk(l)) {
        if (b.c.shoreDist(...q.p) < -REACH) continue; const ways: [Pt, number][] = Array.from({ length: 24 }, (_, k): [Pt, number] => [[Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12)], q.end ? 25 : 40]); if (q.end) ways.push([q.out, 0]); else ways.push([[-q.out[1], q.out[0]], 22], [[q.out[1], -q.out[0]], 22]);
        for (const [[dx, dy], extra] of ways) {
          if (extra >= m) continue; const at = (s: number): Pt => [q.p[0] + dx * s, q.p[1] + dy * s]; let s = 3; for (; s < REACH && s + extra < m; s += 3) if (b.lie(...at(s)) >= FIRM) break; if (s >= REACH || s + extra >= m) continue; let cost = s + extra, end = s + 3;
          // Another pier in the way will do as well, if that one can be walked to.
          let stop = 1e9, bad = false; for (const { g, up: ok } of near) { if (between(q.p, at(end), g.a, g.b) > g.r + 6) continue; let t = 0; while (t < end && off(at(t), g.a, g.b) > g.r) t += 0.5; if (t < end && ok) stop = Math.min(stop, t); else { bad = true; break; } } if (bad) continue; if (stop < end) { end = stop + 0.4; cost = end + extra; if (end < 2) continue; }
          if (l.some((g) => off(at(Math.min(end, 9)), g.a, g.b) < g.r + 4 || between(at(Math.min(end, 9)), at(end), g.a, g.b) < g.r + 4) && end > 9) continue; if (walls.some((w) => between(q.p, at(end), w.a, w.b) < w.r + 4)) continue; for (const p of ports) if (off([p.x, p.y], q.p, at(end)) < 26) cost += 45; if (cost < m) { m = cost; best = { a: q.p, b: at(end) }; }
        }
      }
      if (best) { b.structures.push({ k: 'pier', r: 1.5, h: l[0].s.h > 2.6 ? 2.2 : l[0].s.h, c: 0, p: [...best.a, ...best.b].map(r1) }); made++; } else if (round === 3 && l.some((g) => b.c.shoreDist(...g.a) > -FARTHEST)) lost.push(`dock with no way ashore at ${Math.round(mid[0])}, ${Math.round(mid[1])}`);
    }); if (!made) break;
  }
  // A foot that stands on a wet beach goes on to where it is dry.
  for (const l of groups(segments(b.structures))) { const h = high(l); if (h < 0.3 || h >= FIRM) continue; let best: { s: Structure; first: boolean; to: Pt; d: number } | null = null; for (const g of l) { if (g.s.c) continue; const n = g.s.p.length, A: Pt = [g.s.p[0], g.s.p[1]], Z: Pt = [g.s.p[n - 2], g.s.p[n - 1]]; for (const [e, i, first] of [[A, [g.s.p[2], g.s.p[3]], true], [Z, [g.s.p[n - 4], g.s.p[n - 3]], false]] as [Pt, Pt, boolean][]) { if (b.lie(...e) < 0.2) continue; const L = Math.hypot(e[0] - i[0], e[1] - i[1]) || 1; for (let d = 2; d < 40; d += 2) { const to: Pt = [e[0] + ((e[0] - i[0]) / L) * d, e[1] + ((e[1] - i[1]) / L) * d]; if (b.lie(...to) >= FIRM) { if (!best || d < best.d) best = { s: g.s, first, to, d }; break; } } } } if (best) { const p = best.s.p; if (best.first) { p[0] = r1(best.to[0]); p[1] = r1(best.to[1]); } else { p[p.length - 2] = r1(best.to[0]); p[p.length - 1] = r1(best.to[1]); } } }
  // One that runs into a bank ends at the foot of it, and nothing is built over a pier.
  for (const s of b.structures) { if (s.k !== 'pier' || s.c) continue; for (const z of [false, true]) { const n = s.p.length, e: Pt = z ? [s.p[n - 2], s.p[n - 1]] : [s.p[0], s.p[1]], i: Pt = z ? [s.p[n - 4], s.p[n - 3]] : [s.p[2], s.p[3]], L = Math.hypot(e[0] - i[0], e[1] - i[1]) || 1; let d = 0; while (d < L - 3 && b.lie(e[0] + ((i[0] - e[0]) / L) * d, e[1] + ((i[1] - e[1]) / L) * d) > s.h + 0.3) d++; if (d) { const o = z ? n - 2 : 0; s.p[o] = r1(e[0] + ((i[0] - e[0]) / L) * d); s.p[o + 1] = r1(e[1] + ((i[1] - e[1]) / L) * d); } } }
  const l = segments(b.structures).filter((g) => !g.s.c), keep = b.buildings.filter((q) => { const R = Math.hypot(q.w, q.l) / 2, C = Math.cos(q.a), S = Math.sin(q.a); return !l.some((g) => { if (Math.abs(g.a[0] - q.x) > R + 320 || Math.abs(g.a[1] - q.y) > R + 320 || off([q.x, q.y], g.a, g.b) > R + g.r) return false; const n = Math.max(1, Math.ceil(Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) / 2)); for (let i = 0; i <= n; i++) { const x = g.a[0] + ((g.b[0] - g.a[0]) * i) / n - q.x, y = g.a[1] + ((g.b[1] - g.a[1]) * i) / n - q.y; if (Math.abs(x * C + y * S) < q.w / 2 + g.r - 0.5 && Math.abs(y * C - x * S) < q.l / 2 + g.r - 0.5) return true; } return false; }); }); b.buildings.length = 0; for (const q of keep) b.buildings.push(q);
  return lost;
}
