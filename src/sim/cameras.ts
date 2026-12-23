// The cameras the self-driving sees with. Each is fixed to the boat and looks one way, and the driver knows about another vessel
// only while one of them can make it out: in the frame, big enough to recognise at that distance, lit well enough, and not behind land or a ship.
// The chart tells her about shore, piers and depth, as a map does in a car. Everything that moves has to be seen.
import type { Kind, Vessel } from './traffic.ts';
import type { World } from './world.ts';
import { wrap } from './world.ts';

/** `x` metres to starboard and `y` ahead of her middle, `z` above the water; which way it looks from the bow, and how wide, in radians. */
export interface Camera { name: string; x: number; y: number; z: number; a: number; fov: number }
const D = Math.PI / 180, PIXELS = 1280, NEED = 6, LOOK = 0.2, FAR = 6000;
export const CAMERAS: readonly Camera[] = [
  { name: 'Bow, far', x: 0.38, y: 0.89, z: 2.95, a: 0, fov: 35 * D }, { name: 'Bow, wide', x: -0.38, y: 0.89, z: 2.95, a: 0, fov: 120 * D },
  { name: 'Port, forward', x: -1.60, y: 0.3, z: 2.86, a: -60 * D, fov: 80 * D }, { name: 'Starboard, forward', x: 1.60, y: 0.3, z: 2.86, a: 60 * D, fov: 80 * D },
  { name: 'Port, aft', x: -1.58, y: -2.4, z: 2.86, a: -130 * D, fov: 80 * D }, { name: 'Starboard, aft', x: 1.58, y: -2.4, z: 2.86, a: 130 * D, fov: 80 * D },
  { name: 'Stern', x: 0, y: -2.68, z: 3.42, a: Math.PI, fov: 75 * D },
];
/** Metres across the middle of the frame, a metre away, for one pixel. */
const focal = CAMERAS.map((c) => PIXELS / 2 / Math.tan(c.fov / 2));
/** How high each stands out of the water, and whether she carries lights after dark. */
const TALL: Record<Kind, number> = { ferry: 12, ship: 38, sailboat: 13, powerboat: 3, kayak: 1.3, whale: 1.1, log: 0.4, moored: 9, patrol: 3.6, swimmer: 0.45, pot: 0.6, container: 0.5, dredger: 16, tug: 11, barge: 3.5, towline: 0.3, jetski: 1.5, mark: 1.8 }, DARK: Partial<Record<Kind, true>> = { kayak: true, whale: true, log: true, swimmer: true, pot: true, container: true, mark: true };
/** How long something is remembered once it is out of sight: a while if it was lying still, not long if it was under way. */
const KEEP = (v: Vessel) => (v.spd < 0.3 ? 90 : 12);

/** Something seen, as the driver believes it to be. */
export interface Track { as: Vessel; /** The camera with the best view, how many pixels across, and how far off. */ cam: number; px: number; d: number; /** Seconds since any camera had it, 0 while one does. */ gone: number; /** Looks in a row, before it counts as real. */ looks: number }
export class Eyes {
  readonly tracks = new Map<number, Track>(); /** What the driver steers by. */ list: Vessel[] = []; /** 1 by day, down to 0 on a dark night. */ light = 1; /** Metres anyone can see through the rain and fog. The weather sets it. */ sight = Infinity; private t = 0;

  sees(id: number) { const k = this.tracks.get(id); return !!k && k.looks > 1 && k.gone === 0; }
  step(w: World, o: { x: number; y: number; h: number }, others: readonly Vessel[], dt: number) {
    // Between looks everything is carried on the way it was going.
    for (const k of this.tracks.values()) { const v = k.as, turn = (v.turn ?? 0) * dt; v.x += v.vx * dt; v.y += v.vy * dt; if (turn && v.spd > 0.05) { const c = Math.cos(turn), s = Math.sin(turn), vx = v.vx; v.vx = vx * c + v.vy * s; v.vy = v.vy * c - vx * s; v.h = wrap(v.h + turn); } }
    if ((this.t -= dt) > 0) return; this.t = LOOK; const lit = 0.35 + 0.65 * this.light, live = new Set<number>();
    for (const v of others) {
      const best = this.best(w, o, others, v, DARK[v.kind] ? lit : 1); if (!best) continue; live.add(v.id); const k = this.tracks.get(v.id), [cam, px, d] = best;
      if (k) { Object.assign(k.as, v); k.cam = cam; k.px = px; k.d = d; k.gone = 0; k.looks++; } else this.tracks.set(v.id, { as: { ...v }, cam, px, d, gone: 0, looks: 1 });
    }
    for (const [id, k] of this.tracks) if (!live.has(id)) { k.gone += LOOK; if (k.looks < 2 || k.gone > KEEP(k.as)) this.tracks.delete(id); }
    this.list = []; for (const k of this.tracks.values()) if (k.looks > 1) this.list.push(k.as);
  }
  /** The camera with the clearest view of her: which, how many pixels across, how far off. */
  private best(w: World, o: { x: number; y: number; h: number }, others: readonly Vessel[], v: Vessel, lit: number): [number, number, number] | null {
    const dx = v.x - o.x, dy = v.y - o.y, d = Math.max(1, Math.hypot(dx, dy)); if (d > Math.min(FAR, this.sight) + v.len) return null; const size = Math.sqrt(v.len * TALL[v.kind]); let cam = -1, px = NEED / (lit * Math.exp((-2.2 * d) / this.sight)); const at = wrap(Math.atan2(dx, dy) - o.h), wide = Math.atan(v.len / 2 / d);
    for (let i = 0; i < CAMERAS.length; i++) { const c = CAMERAS[i], p = (focal[i] * size) / d; if (p > px && Math.abs(wrap(at - c.a)) < c.fov / 2 + wide) { px = p; cam = i; } }
    if (cam < 0) return null; const eye = CAMERAS[cam].z, top = TALL[v.kind], near = Math.max(0, d - v.len / 2);
    // Land in between, or the side of a ship.
    if (d > 60) for (let s = 30; s < near; s += Math.max(20, d / 50)) if (w.height(o.x + (dx * s) / d, o.y + (dy * s) / d) > Math.max(1.5, eye + ((top - eye) * s) / d)) return null;
    for (const u of others) { if (u === v || (u.kind !== 'ship' && u.kind !== 'ferry') || TALL[u.kind] < top) continue; const ux = u.x - o.x, uy = u.y - o.y, L = Math.hypot(ux, uy); if (L > d || L < u.len / 2) continue; const half = (Math.abs(Math.sin(u.h) * dy - Math.cos(u.h) * dx) / d) * (u.len / 2) * 0.9; if (ux * dx + uy * dy > 0 && Math.abs(ux * dy - uy * dx) / d < half) return null; }
    return [cam, px, d];
  }
  /** Remembers everything as it is, and gives back a way to return to it. For practice runs that live a moment twice. */
  mark(): () => void { const t = this.t, light = this.light, was = [...this.tracks].map(([id, k]) => [id, { ...k, as: { ...k.as } }] as const); return () => { this.t = t; this.light = light; this.tracks.clear(); for (const [id, k] of was) this.tracks.set(id, { ...k, as: { ...k.as } }); this.list = [...this.tracks.values()].filter((k) => k.looks > 1).map((k) => k.as); }; }
}
