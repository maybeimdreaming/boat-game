// Finds places the boat can physically lie alongside or anchor, straight from the charted structures and depths.
import { BOAT, World } from './world.ts';
import type { BoatSpec } from './boats.ts';
import { solidsNear } from './contact.ts';
import { isThing } from './traffic.ts';
import type { Traffic, Vessel } from './traffic.ts';

export interface Berth { x: number; y: number; h: number; ox: number; oy: number; off: number } // (ox,oy): unit vector pointing away from the pier
export interface AnchorSpot { x: number; y: number; depth: number }

const HALF = BOAT.length / 2, RB = BOAT.beam / 2, FENDER = 0.6;

/** True when another vessel is physically sitting in `b`, or has reserved `b` while docking/undocking. */
export function berthOccupied(b: Berth, vessels: readonly Vessel[], spec?: BoatSpec, ignoreId?: number): boolean {
  const half = spec && spec.id !== 'yacht' ? spec.length / 2 : HALF;
  const rb = spec && spec.id !== 'yacht' ? spec.beam / 2 : RB;
  const sh = Math.sin(b.h), ch = Math.cos(b.h);
  for (const v of vessels) {
    if (v.id === ignoreId || isThing(v.kind)) continue;
    // Active berth reservation by a docking/docked/undocking NPC boat
    if (v.berth && Math.abs(v.berth.x - b.x) < v.len / 2 + half + 2.5 && Math.hypot(v.berth.x - b.x, v.berth.y - b.y) < v.len / 2 + half + 2.5) return true;
    // Physical hull overlap in the berth's oriented frame (includes 3D swim-platform/outboard overhangs)
    const dx = v.x - b.x, dy = v.y - b.y, far = (v.len + v.beam) / 2 + half + rb + 6; if (Math.abs(dx) > far || Math.abs(dy) > far) continue; // nowhere near, like nearly all of them
    const along = Math.abs(dx * sh + dy * ch);
    const across = Math.abs(dx * b.ox + dy * b.oy);
    if (along < v.len / 2 + half + 3.0 && across < v.beam / 2 + rb + 2.8) return true;
    // Prevent perpendicular corner L-pier slips from clipping bows/sterns against a moored vessel on the corner
    if (across < 8.5 && Math.hypot(dx, dy) < v.len / 2 + half + 2.2) return true;
  }
  return false;
}

/** Finds up to `limit` physically valid berths near `(x, y)` that are NOT occupied or reserved by any vessel in `vessels`. */
export function findOpenBerths(
  w: World,
  x: number,
  y: number,
  radius: number,
  limit: number,
  vessels: readonly Vessel[],
  spec?: BoatSpec,
  ignoreId?: number,
): Berth[] {
  const candidates = findBerths(w, x, y, radius, Math.max(limit + 8, 12), spec);
  const out: Berth[] = [];
  for (const b of candidates) {
    if (out.length >= limit) break;
    if (!berthOccupied(b, vessels, spec, ignoreId)) out.push(b);
  }
  return out;
}

function hullFree(w: World, x: number, y: number, tx: number, ty: number, gap: number, depth: number, half = HALF, rb = RB): boolean {
  const span = half - rb * 0.6, rad = Math.max(25, half + rb + 18), lim = Math.max(12, rb + gap + 6);
  for (const q of solidsNear(w, x, y, rad)) for (let k = -2; k <= 2; k++) if (Math.hypot(q.x - x - tx * span * (k / 2), q.y - y - ty * span * (k / 2)) < q.r + rb + 0.8) return false; // charted rocks, wrecks and buoys
  for (let k = -2; k <= 2; k++) {
    const px = x + tx * span * (k / 2), py = y + ty * span * (k / 2);
    if (w.depth(px, py) < depth || w.structDist(px, py, lim) < rb + gap) return false;
  }
  return true;
}

export function findBerths(w: World, x: number, y: number, radius: number, limit = 6, spec?: BoatSpec): Berth[] {
  const custom = !!spec && spec.id !== 'yacht';
  const length = custom ? spec.length : BOAT.length, half = custom ? spec.length / 2 : HALF, rb = custom ? spec.beam / 2 : RB, draft = custom ? spec.draft : BOAT.draft;
  const out: (Berth & { d: number })[] = [], seen = new Set<unknown>();
  for (const g of w.near(x, y, radius)) {
    if (g.s.k !== 'pier' || seen.has(g)) continue; seen.add(g);
    const L = Math.hypot(g.bx - g.ax, g.by - g.ay); if (L < length + 1.5) continue;
    const tx = (g.bx - g.ax) / L, ty = (g.by - g.ay) / L;
    for (let t = half + 0.75; t <= L - half - 0.7; t += 6) for (const side of [1, -1]) {
      const ox = ty * side, oy = -tx * side, o = g.r + rb + FENDER, bx = g.ax + tx * t + ox * o, by = g.ay + ty * t + oy * o, d = Math.hypot(bx - x, by - y);
      if (d > radius || !hullFree(w, bx, by, tx, ty, FENDER - 0.15, draft + 0.6, half, rb)) continue;
      for (const off of [22, 17, 27, 13, 33]) {
        const sx = bx + ox * off, sy = by + oy * off;
        if (!w.reachable(sx, sy)) continue;
        let ok = true; for (let k = 2; k <= off && ok; k += 2.5) ok = hullFree(w, bx + ox * k, by + oy * k, tx, ty, 1.2, draft + 0.6, half, rb);
        if (ok) { out.push({ x: bx, y: by, h: Math.atan2(tx, ty), ox, oy, off, d: d + (w.clearance(sx, sy) < 20 ? 60 : 0) }); break; }
      }
    }
  }
  out.sort((a, b) => a.d - b.d);
  const pick: typeof out = [];
  for (const b of out) { if (pick.length >= limit) break; if (pick.every((q) => Math.hypot(q.x - b.x, q.y - b.y) > length + 3)) pick.push(b); }
  return pick;
}

/** Nearest spot with sand-anchoring depth, room to swing, and no ferry lane or neighbour inside the circle. */
export function findAnchorSpot(w: World, tr: Traffic, x: number, y: number, radius = 900, spec?: BoatSpec): AnchorSpot | null {
  const minDepth = spec && spec.id !== 'yacht' ? Math.max(2.4, spec.draft + 1.3) : 2.4;
  const lanes = w.meta.routes;
  for (let R = 0; R <= radius; R += 30) for (let k = 0, n = Math.max(1, Math.round(R / 5)); k < n; k++) {
    const a = (k / n) * 6.283, px = x + Math.cos(a) * R, py = y + Math.sin(a) * R, d = w.depth(px, py);
    if (d < minDepth || d > 16 || w.clearance(px, py) < Math.min(110, 34 + d * 5) || !w.reachable(px, py)) continue;
    if (solidsNear(w, px, py, 34 + d * 5).length) continue;
    if (tr.list.some((v) => (v.kind === 'moored' || v.kind === 'dredger' || isThing(v.kind)) && Math.hypot(v.x - px, v.y - py) < 80)) continue;
    let lane = false; for (const r of lanes) for (let i = 0; i < r.p.length && !lane; i += 4) lane = Math.hypot(r.p[i] - px, r.p[i + 1] - py) < 130;
    if (!lane) return { x: px, y: py, depth: d };
  }
  return null;
}
