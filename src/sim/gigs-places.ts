// Where gigs go: out-of-the-way docks, coves, landmarks worth sailing past, and open water to be stranded in.
import type { Sim } from './sim.ts';
import type { Place, Sight, World } from './world.ts';

/** A boat adrift. */
export interface Hull { x: number; y: number; h: number }
interface Spot { x: number; y: number }
const gap = (p: Spot, q: Spot) => Math.hypot(p.x - q.x, p.y - q.y);

/** How far a dock is from its two nearest neighbours: islands and dead ends come out highest. */
export const remoteness = (p: Place, all: readonly Place[]) => { const [a = 0, b = a] = all.filter((q) => q !== p).map((q) => gap(p, q)).sort((x, y) => x - y); return a + b; };
export const anchorages = (w: World): Place[] => w.meta.places.filter((p) => p.mode === 'anchor');
export const nearestDockTo = (all: readonly Place[], p: Spot): Place => all.reduce((a, b) => (gap(b, p) < gap(a, p) ? b : a));

const SIGHTS: Partial<Record<Sight['k'], string>> = { lighthouse: 'the lighthouse', horn: 'the foghorn', clock: 'the clock tower', wheel: 'the big wheel', lions: 'the sea lions' };
const views = new WeakMap<World, Place[]>();
/** Open water with a good view of each landmark on the map. */
export function viewpoints(w: World): Place[] {
  let l = views.get(w); if (l) return l; l = [];
  const marks = [...(w.meta.sights ?? []).flatMap((s) => (SIGHTS[s.k] ? [{ n: SIGHTS[s.k]!, x: s.x, y: s.y }] : [])), ...(w.meta.bridges ?? []).flatMap((b) => (b.towers.length ? [{ n: b.n, x: b.towers[0][0], y: b.towers[0][1] }] : []))];
  for (const m of marks) search: for (const R of [180, 260, 360, 480]) for (let k = 0; k < 12; k++) {
    const x = Math.round(m.x + Math.cos(k * 0.5236) * R), y = Math.round(m.y + Math.sin(k * 0.5236) * R);
    if (w.inside(x, y) && w.reachable(x, y) && w.clearance(x, y) >= 80) { l.push({ n: m.n, x, y, mode: 'anchor', sub: '' }); break search; }
  }
  views.set(w, l); return l;
}
/** The landmark that takes them least out of their way, if any is worth the detour. */
export function landmarkFor(w: World, home: Spot, cove: Spot): Place | undefined {
  const extra = (p: Spot) => gap(home, p) + gap(p, cove) - gap(home, cove); return viewpoints(w).filter((p) => gap(p, home) > 500 && gap(p, cove) > 500 && extra(p) < 4000).sort((p, q) => extra(p) - extra(q))[0];
}

/** Open water off the ferry and ship lanes, with a place to stop beside it. `can` says whether the battery will stand it. */
export function casualtySpot(sim: Sim, docks: readonly Place[], R: () => number, can: (p: Spot, home: Place) => boolean): { hull: Hull; spot: Place } | null {
  const w = sim.world, b = sim.boat; if (!docks.length) return null; for (let i = 0; i < 1200; i++) {
    const a = R() * 6.283, d = 1200 + R() * 3600, x = Math.round(b.x + Math.sin(a) * d), y = Math.round(b.y + Math.cos(a) * d); if (!w.inside(x, y) || !w.reachable(x, y) || w.depth(x, y) < 3.5 || w.clearance(x, y) < 120) continue;
    const at = { x, y }, home = nearestDockTo(docks, at), off = gap(at, home); if (off < 900 || off > 5000 || !can(at, home) || w.meta.routes.some((r) => { for (let j = 0; j < r.p.length; j += 2) if (Math.hypot(r.p[j] - x, r.p[j + 1] - y) < 300) return true; return false; }) || sim.traffic.list.some((v) => gap(v, at) < 120)) continue;
    // Stop on the side nearer home, so the tow starts the right way round.
    const ux = (home.x - x) / off, uy = (home.y - y) / off; return { hull: { x, y, h: R() * 6.283 }, spot: { n: `Off ${home.n}`, x: Math.round(x + ux * 48), y: Math.round(y + uy * 48), mode: 'anchor', sub: '' } };
  } return null;
}
