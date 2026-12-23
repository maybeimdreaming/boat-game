// What touches what. Every hull is a convex outline seen from above, piers and walls are thick lines, rocks and buoys are
// discs. Each test gives the gap, the point of contact and the direction that pushes the boat clear.
import { BOAT } from './world.ts';
import type { World } from './world.ts';
import type { Kind, Vessel } from './traffic.ts';

/** A convex outline, clockwise from above: x, y, x, y ... */
export type Shape = number[];
/** `gap` is negative when they overlap. (nx, ny) points from the other thing toward the boat, (x, y) is where they meet. */
export interface Touch { gap: number; nx: number; ny: number; x: number; y: number }

/** Outlines in the hull's own frame as [across, ahead] fractions of half beam and half length, starboard side from the bow aft. */
const SIDES: Record<Kind, [number, number][]> = {
  ferry: [[0.55, 1], [0.85, 0.72], [1, 0.4], [1, -1]], ship: [[0.12, 1], [0.62, 0.9], [1, 0.72], [1, -0.86], [0.8, -1]],
  sailboat: [[0.06, 1], [0.5, 0.62], [0.9, 0.2], [1, -0.15], [0.72, -1]], moored: [[0.06, 1], [0.5, 0.62], [0.9, 0.2], [1, -0.15], [0.72, -1]], powerboat: [[0.08, 1], [0.6, 0.68], [0.95, 0.25], [1, -0.1], [0.94, -1]],
  patrol: [[0.08, 1], [0.6, 0.68], [0.95, 0.25], [1, -0.1], [0.94, -1]], kayak: [[0.1, 1], [0.8, 0.4], [1, 0], [0.8, -0.4], [0.1, -1]], whale: [[0.4, 1], [0.9, 0.6], [1, 0.25], [0.6, -0.4], [0.2, -1]], log: [[1, 1], [1, -1]],
  swimmer: [[0.6, 1], [1, 0], [0.6, -1]], pot: [[0.5, 1], [1, 0.4], [1, -0.4], [0.5, -1]], mark: [[0.5, 1], [1, 0.4], [1, -0.4], [0.5, -1]], container: [[1, 1], [1, -1]], dredger: [[0.8, 1], [1, 0.9], [1, -1]], tug: [[0.35, 1], [0.8, 0.75], [1, 0.3], [0.95, -0.8], [0.6, -1]], barge: [[0.7, 1], [1, 0.85], [1, -1]], towline: [[1, 1], [1, -1]], jetski: [[0.2, 1], [0.9, 0.2], [0.9, -1]],
};
/** The player's boat in metres, from the drawn hull: a fine bow, full sides, and the swim platform behind the stern. */
export const AFT = 7.2;
const OWN: [number, number][] = [[0.1, 6.15], [0.85, 5.35], [1.4, 4.3], [1.8, 2.7], [2, 0.4], [1.95, -4], [1.88, -6.2], [1.7, -AFT]];
const mirror = (s: [number, number][]): [number, number][] => [...s, ...[...s].reverse().map(([a, f]): [number, number] => [-a, f])];
const FULL = Object.fromEntries(Object.entries(SIDES).map(([k, s]) => [k, mirror(s)])) as Record<Kind, [number, number][]>, MINE = mirror(OWN);

export function outline(b: { x: number; y: number; h: number }): Shape { const s = Math.sin(b.h), c = Math.cos(b.h), o: Shape = []; for (const [a, f] of MINE) o.push(b.x + s * f + c * a, b.y + c * f - s * a); return o; }
export function hullOf(v: Vessel): Shape { const s = Math.sin(v.h), c = Math.cos(v.h), o: Shape = []; for (const [p, q] of FULL[v.kind]) { const a = (p * v.beam) / 2, f = (q * v.len) / 2; o.push(v.x + s * f + c * a, v.y + c * f - s * a); } return o; }

const insideOf = (p: Shape, x: number, y: number) => { for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; if ((p[j] - p[i]) * (y - p[i + 1]) - (p[j + 1] - p[i + 1]) * (x - p[i]) > 0) return false; } return true; };

/** Least overlap of `a` and `b` along the edge directions of `a`: [overlap, nx, ny], the normal pointing out of `a`. Negative overlap means they are apart. */
function sweep(a: Shape, b: Shape): [number, number, number] {
  let best = Infinity, nx = 0, ny = 0;
  for (let i = 0; i < a.length; i += 2) {
    const j = (i + 2) % a.length, ex = a[j] - a[i], ey = a[j + 1] - a[i + 1], L = Math.hypot(ex, ey); if (L < 1e-6) continue; const ox = -ey / L, oy = ex / L; let low = Infinity;
    for (let k = 0; k < b.length; k += 2) low = Math.min(low, (b[k] - a[i]) * ox + (b[k + 1] - a[i + 1]) * oy); if (-low < best) { best = -low; nx = ox; ny = oy; }
  }
  return [best, nx, ny];
}
/** Nearest point to (px, py) on a segment, as [x, y, distance]. */
function onSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): [number, number, number] {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0, x = ax + t * dx, y = ay + t * dy; return [x, y, Math.hypot(px - x, py - y)];
}

/** Boat outline against another convex outline. */
export function hullToHull(me: Shape, other: Shape): Touch {
  const p = sweep(me, other), q = sweep(other, me);
  if (p[0] > 0 && q[0] > 0) {
    const mine = p[0] < q[0], gap = -Math.min(p[0], q[0]), nx = mine ? -p[1] : q[1], ny = mine ? -p[2] : q[2]; let x = 0, y = 0, n = 0;
    for (let i = 0; i < me.length; i += 2) if (insideOf(other, me[i], me[i + 1])) { x += me[i]; y += me[i + 1]; n++; }
    for (let i = 0; i < other.length; i += 2) if (insideOf(me, other[i], other[i + 1])) { x += other[i]; y += other[i + 1]; n++; }
    if (!n) { let d = Infinity; for (let i = 0; i < me.length; i += 2) { const v = me[i] * nx + me[i + 1] * ny; if (v < d) { d = v; x = me[i]; y = me[i + 1]; } } n = 1; }
    return { gap, nx, ny, x: x / n, y: y / n };
  }
  const t: Touch = { gap: Infinity, nx: 0, ny: 1, x: 0, y: 0 };
  const near = (pts: Shape, poly: Shape, flip: number) => { for (let i = 0; i < pts.length; i += 2) for (let j = 0; j < poly.length; j += 2) { const k = (j + 2) % poly.length, [x, y, d] = onSeg(pts[i], pts[i + 1], poly[j], poly[j + 1], poly[k], poly[k + 1]); if (d < t.gap) { t.gap = d; t.nx = ((pts[i] - x) / (d || 1)) * flip; t.ny = ((pts[i + 1] - y) / (d || 1)) * flip; t.x = flip > 0 ? pts[i] : x; t.y = flip > 0 ? pts[i + 1] : y; } } };
  near(me, other, 1); near(other, me, -1); return t;
}
/** Boat outline against a disc. */
export function hullToDisc(me: Shape, cx: number, cy: number, r: number): Touch {
  let bx = 0, by = 0, d = Infinity; for (let i = 0; i < me.length; i += 2) { const j = (i + 2) % me.length, [x, y, q] = onSeg(cx, cy, me[i], me[i + 1], me[j], me[j + 1]); if (q < d) { d = q; bx = x; by = y; } }
  const s = insideOf(me, cx, cy) ? -1 : 1; return { gap: d * s - r, nx: ((bx - cx) / (d || 1)) * s, ny: ((by - cy) / (d || 1)) * s, x: bx, y: by };
}
const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
/** Boat outline against a thick line. (hx, hy) is the middle of the hull, used when the line runs right through it. */
export function hullToLine(me: Shape, ax: number, ay: number, bx: number, by: number, r: number, hx: number, hy: number): Touch {
  const t: Touch = { gap: Infinity, nx: 0, ny: 1, x: 0, y: 0 }; let through = insideOf(me, ax, ay) || insideOf(me, bx, by), cutX = 0, cutY = 0, cuts = 0;
  for (let i = 0; i < me.length; i += 2) {
    const j = (i + 2) % me.length, [x, y, d] = onSeg(me[i], me[i + 1], ax, ay, bx, by); if (d < t.gap) { t.gap = d; t.nx = (me[i] - x) / (d || 1); t.ny = (me[i + 1] - y) / (d || 1); t.x = me[i]; t.y = me[i + 1]; }
    for (const [ex, ey] of [[ax, ay], [bx, by]]) { const [qx, qy, e] = onSeg(ex, ey, me[i], me[i + 1], me[j], me[j + 1]); if (e < t.gap) { t.gap = e; t.nx = (qx - ex) / (e || 1); t.ny = (qy - ey) / (e || 1); t.x = qx; t.y = qy; } }
    const a = cross(ax, ay, bx, by, me[i], me[i + 1]), b = cross(ax, ay, bx, by, me[j], me[j + 1]);
    if (a * b < 0 && cross(me[i], me[i + 1], me[j], me[j + 1], ax, ay) * cross(me[i], me[i + 1], me[j], me[j + 1], bx, by) < 0) { through = true; const k = a / (a - b); cutX += me[i] + (me[j] - me[i]) * k; cutY += me[i + 1] + (me[j + 1] - me[i + 1]) * k; cuts++; }
  }
  if (!through) { t.gap -= r; return t; }
  // The line is inside the hull: push out toward whichever side of it, or end of it, most of the boat is on.
  const [mx, my, d] = onSeg(hx, hy, ax, ay, bx, by), L = Math.hypot(bx - ax, by - ay) || 1; let nx = (hx - mx) / (d || 1), ny = (hy - my) / (d || 1); if (d < 0.05) { nx = -(by - ay) / L; ny = (bx - ax) / L; }
  let deep = 0; for (let i = 0; i < me.length; i += 2) deep = Math.max(deep, -((me[i] - mx) * nx + (me[i + 1] - my) * ny)); if (cuts) { t.x = cutX / cuts; t.y = cutY / cuts; } else { t.x = mx; t.y = my; }
  t.gap = -Math.min(deep, 3) - r; t.nx = nx; t.ny = ny; return t;
}

/** Things fixed to the sea bed that charts mark with a point, and how wide they are to a hull. */
export interface Solid { x: number; y: number; r: number; what: string; kind: 'rock' | 'buoy' }
const HASH = 100, books = new WeakMap<World, Map<number, Solid[]>>();
/** Rocks, wrecks, buoys and beacons near a point. */
export function solidsNear(w: World, x: number, y: number, rad: number): Solid[] {
  let m = books.get(w); if (!m) {
    m = new Map(); books.set(w, m); const all: Solid[] = [...w.meta.hazards.map((h): Solid => ({ x: h.x, y: h.y, r: h.r * 0.5, what: h.k === 'obstruction' ? 'an obstruction' : `a ${h.k}`, kind: 'rock' })), ...w.meta.navaids.map((n): Solid => ({ x: n.x, y: n.y, r: n.b ? 1.1 : 1.2, what: n.b ? 'a beacon' : 'a buoy', kind: 'buoy' }))];
    for (const s of all) { const k = (Math.floor(s.y / HASH) + 5000) * 10000 + Math.floor(s.x / HASH) + 5000, l = m.get(k); if (l) l.push(s); else m.set(k, [s]); }
  }
  const out: Solid[] = []; for (let j = Math.floor((y - rad) / HASH); j <= Math.floor((y + rad) / HASH); j++) for (let i = Math.floor((x - rad) / HASH); i <= Math.floor((x + rad) / HASH); i++) for (const s of m.get((j + 5000) * 10000 + i + 5000) ?? []) if (Math.abs(s.x - x) < rad && Math.abs(s.y - y) < rad) out.push(s); return out;
}
/** How far from the middle of the boat any part of her reaches. */
export const REACH = Math.hypot(BOAT.beam / 2, AFT) + 0.1;
