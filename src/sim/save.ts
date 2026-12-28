// A trip, written down so a reload carries on where the skipper was.
import type { Berth } from './berths.ts';
import { boatById } from './boats.ts';
import type { BoatId } from './boats.ts';
import { sound } from './damage.ts';
import type { Body, Failure } from './damage.ts';
import type { Police } from './police.ts';
import type { Sim } from './sim.ts';
import { clamp } from './world.ts';
import type { World } from './world.ts';

type Spot = [x: number, y: number, h: number, ox: number, oy: number, off: number];
export interface Saved {
  v: 1; map: string; boat?: BoatId; at: [x: number, y: number, h: number]; charge: number; body: Body; tide: number; wind: number;
  fouled?: number;
  moored?: Spot; home?: Spot; anchor?: [x: number, y: number, horiz: number, depth: number]; over?: Failure;
  /** Where she was going, and whether she was driving herself there. */
  goal?: { x: number; y: number; n: string; m: 'dock' | 'anchor' | 'hold'; self: boolean; /** She was only driving about. */ roam?: true };
  /** What the drawbridges were doing. */
  bridges?: number[][]; /** The weather, with whatever is drifting across. */ sky?: object;
  law?: { tickets: number; heat: number; worst: number; /** Seconds of peace left after the last ticket. */ rest?: number; /** They were after her. */ run?: boolean };
}
const cm = (v: number) => Math.round(v * 100) / 100, fine = (v: number) => Math.round(v * 1e4) / 1e4;
const pack = (b: Berth): Spot => [cm(b.x), cm(b.y), fine(b.h), fine(b.ox), fine(b.oy), cm(b.off)], nums = (a: unknown, n: number): a is number[] => Array.isArray(a) && a.length === n && a.every((v) => Number.isFinite(v));
/** The tide goes round every 44,712 seconds, so where it is in its cycle says it all. */
const phase = (sim: Sim) => fine((sim.tide + sim.t / 44_712) % 1);

export function save(sim: Sim, law?: Police): Saved {
  const [ax, ay, ah] = sim.afloatAt, g = sim.ap.goal, running = law && (law.state === 'chase' || law.state === 'ticket');
  return {
    v: 1, map: sim.world.meta.name, boat: sim.spec.id, at: [cm(ax), cm(ay), fine(ah)], charge: fine(sim.charge), body: { ...sim.body }, tide: phase(sim), wind: cm(sim.wind),
    ...(sim.fouled > 0.1 && { fouled: cm(sim.fouled) }),
    ...(sim.moored && { moored: pack(sim.moored) }), ...(sim.home && { home: pack(sim.home) }), ...(sim.anchor && { anchor: [cm(sim.anchor.x), cm(sim.anchor.y), cm(sim.anchor.horiz), cm(sim.anchor.depth)] as [number, number, number, number] }), ...(sim.over && { over: { ...sim.over } }),
    ...(sim.bridges.list.length && { bridges: sim.bridges.save() }),
    ...(sim.weather && { sky: sim.weather.save() }),
    ...(g && !sim.over && { goal: g.mode === 'hold' && g.roam ? { x: cm(ax), y: cm(ay), n: g.name, m: g.mode, self: sim.ap.engaged && !g.road, roam: true as const } : g.mode === 'hold' && g.road ? { x: cm(g.road.to[0]), y: cm(g.road.to[1]), n: g.name, m: g.road.to[2], self: false } : { x: cm(g.x), y: cm(g.y), n: g.name, m: g.mode, self: sim.ap.engaged } }),
    ...(law && { law: { tickets: law.tickets, heat: fine(law.heat), worst: fine(law.worst), ...(law.rest > 0 && { rest: Math.round(law.rest) }), ...(running && { run: true }) } }), // leaving in the middle of a chase does not shake them off
  };
}

/** Reads what `save` wrote. Null if it is missing, damaged, or from another map. */
export function read(text: string | null, w: World): Saved | null {
  try {
    const s = JSON.parse(text ?? '') as Saved; if (s?.v !== 1 || s.map !== w.meta.name || !nums(s.at, 3) || !Number.isFinite(s.charge) || !Number.isFinite(s.tide) || !Number.isFinite(s.wind)) return null;
    if (s.boat !== undefined && typeof s.boat !== 'string') return null;
    if (s.fouled !== undefined && (!Number.isFinite(s.fouled) || s.fouled < 0)) return null;
    if (Math.abs(s.at[0]) > w.halfX || Math.abs(s.at[1]) > w.halfY || w.depth(s.at[0], s.at[1]) < -4) return null; if (Object.keys(sound()).some((k) => !Number.isFinite(s.body?.[k as keyof Body]))) return null;
    if ((s.moored && !nums(s.moored, 6)) || (s.home && !nums(s.home, 6)) || (s.anchor && !nums(s.anchor, 4)) || (s.goal && !nums([s.goal.x, s.goal.y], 2)) || (s.over && typeof s.over.title !== 'string') || (s.law && !nums([s.law.tickets, s.law.heat, s.law.worst], 3))) return null; return s;
  } catch { return null; }
}

/** A trip saved on a map that has since been taken away: she waits at the first dock instead, with her charge, her damage, her tickets and the hour of the tide as they were. Never so low or so broken that she could be stuck there.
 *  `maps` are the names of the maps there are now. Returns false, and changes nothing, for any other save. */
export function carry(sim: Sim, text: string | null, maps: readonly string[], law?: Police): boolean {
  try {
    const s = JSON.parse(text ?? '') as Saved, fit = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? clamp(v, lo, hi) : hi); if (s?.v !== 1 || typeof s.map !== 'string' || maps.includes(s.map) || !Number.isFinite(s.charge) || !s.body) return false; const body = sound(), was: Body = s.over ? body : s.body;
    if (typeof s.boat === 'string') sim.setBoat(boatById(s.boat).id);
    for (const k of Object.keys(body) as (keyof Body)[]) body[k] = k === 'hull' || k === 'motors' || k === 'steering' ? fit(was[k], 0.5, 1) : Number.isFinite(was[k]) ? clamp(was[k], 0, 1) : body[k]; body.water = 0; sim.body = body; sim.charge = fit(s.charge, 0.3, 1); if (Number.isFinite(s.tide)) sim.tide = s.tide - sim.t / 44_712;
    if (law && s.law && nums([s.law.tickets, s.law.worst], 2)) law.tickets = Math.max(0, s.law.tickets); return true;
  } catch { return false; }
}

/** Puts a fresh sim where the save left off. Returns true if she was driving herself, and should be set going again. */
export function restore(sim: Sim, s: Saved, law?: Police): boolean {
  if (s.boat) sim.setBoat(boatById(s.boat).id);
  const berth = ([x, y, h, ox, oy, off]: Spot): Berth => ({ x, y, h, ox, oy, off }), b = sim.boat, body = sound(); for (const k of Object.keys(body) as (keyof Body)[]) body[k] = clamp(s.body[k], 0, k === 'water' ? 2.4 : 1);
  sim.tide = s.tide - sim.t / 44_712; sim.wind = clamp(s.wind, 0, 40); sim.charge = clamp(s.charge, 0, 1); sim.body = body; sim.fouled = s.fouled ? clamp(s.fouled, 0, 60) : 0;
  sim.bridges.restore(s.bridges, sim.spec); sim.weather?.restore(s.sky);
  // Other boats are not saved, and have started somewhere new. Any that landed on top of her are left out.
  const list = sim.traffic.list, clear = list.filter((v) => v.own || Math.hypot(v.x - s.at[0], v.y - s.at[1]) > v.len / 2 + (s.moored ? 15 : 60)); list.splice(0, list.length, ...clear);
  if (s.moored) sim.startAtBerth(berth(s.moored)); else { sim.moored = null; Object.assign(b, { x: s.at[0], y: s.at[1], h: ((s.at[2] % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), vx: 0, vy: 0, r: 0 }); if (s.anchor) sim.anchor = { x: s.anchor[0], y: s.anchor[1], horiz: Math.max(5, s.anchor[2]), depth: Math.max(1, s.anchor[3]) }; }
  sim.weather?.step(0, b.x, b.y);
  if (s.home) sim.home = berth(s.home); if (law && s.law) { law.tickets = s.law.tickets; law.heat = clamp(s.law.heat, 0, 20); law.worst = s.law.worst; law.rest = Number.isFinite(s.law.rest) ? clamp(s.law.rest!, 0, 600) : 0; law.wanted = s.law.run === true; }
  if (s.over) { sim.over = { ...s.over, t: sim.t }; return false; }
  if (s.goal?.roam) return s.goal.self;
  if (s.goal) { const g = s.goal.m === 'hold' && sim.world.reachable(s.goal.x, s.goal.y) ? { mode: 'hold' as const, name: s.goal.n, x: s.goal.x, y: s.goal.y } : sim.resolve(s.goal.x, s.goal.y, s.goal.n, s.goal.m === 'hold' ? null : s.goal.m, 60); if (g) { sim.setDestination(g); return s.goal.self; } } return false;
}
