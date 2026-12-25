import fs from 'node:fs';
import zlib from 'node:zlib';
import { Planner, tolls } from '../src/sim/planner.ts';
import { Sim } from '../src/sim/sim.ts';
import type { SimOpts } from '../src/sim/sim.ts';
import { berthAt } from '../src/sim/stations.ts';
import { findBerths } from '../src/sim/berths.ts';
import { FIRST, placeInfo } from '../src/places.ts';
import { unpack } from '../src/sim/world.ts';
import type { Meta, World } from '../src/sim/world.ts';

const dir = new URL('../public/data/', import.meta.url);
/** Any place by its name in src/places.json. The first in the list unless told otherwise. */
export function loadWorld(id = FIRST.id): World {
  const meta: Meta = JSON.parse(fs.readFileSync(new URL(`${id}.json`, dir), 'utf8'));
  return unpack(meta, new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`${id}.bin`, dir)))));
}
const planners = new WeakMap<World, Planner>();
export function makeSim(world: World, o: Omit<SimOpts, 'plan'> = {}, start = placeInfo(world.meta.id).start): Sim {
  let p = planners.get(world)!; if (!p) planners.set(world, (p = new Planner({ w: world.w, h: world.h, dx: world.dx, dy: world.dy, clear: world.clear, toll: tolls(world) })));
  const sim = new Sim(world, { ...o, plan: (a, b, c, d) => p.plan(a, b, c, d) });
  const s = world.meta.places.find((q) => q.n === start)!; sim.startAtBerth(berthAt(world, s.x, s.y, 450, [], sim.spec) ?? findBerths(world, s.x, s.y, 450, 1, sim.spec)[0]); return sim;
}

export interface Leg { from: string; to: string; ok: boolean; sec: number; km: number; topKn: number; collisions: number; groundings: number; minSep: number; sepKind: string; note: string; end: string }
export function runLeg(sim: Sim, to: string, maxSec = 3600): Leg {
  const from = sim.moored || sim.anchor ? '' : 'under way', place = sim.world.meta.places.find((p) => p.n === to)!, st = sim.stats, c0 = st.collisions, g0 = st.groundings, d0 = st.distance, t0 = sim.t;
  st.minSep = Infinity; st.minSepKind = ''; const ev = sim.events.length; let topKn = 0;
  const leg = (ok: boolean, note: string): Leg => ({ from, to, ok, sec: Math.round(sim.t - t0), km: +((st.distance - d0) / 1000).toFixed(1), topKn: +topKn.toFixed(1), collisions: st.collisions - c0, groundings: st.groundings - g0, minSep: +st.minSep.toFixed(1), sepKind: st.minSepKind, note, end: `${sim.ap.phase}/${sim.ap.status} @${sim.boat.x.toFixed(0)},${sim.boat.y.toFixed(0)}` });
  const goal = sim.resolve(place.x, place.y, place.n, place.mode); if (!goal) return leg(false, 'no goal');
  sim.setDestination(goal); if (!sim.engage()) return leg(false, 'would not engage');
  while (sim.t - t0 < maxSec) {
    sim.step(); topKn = Math.max(topKn, sim.speedKn);
    if (!sim.ap.engaged) {
      const right = goal.mode === 'dock' ? sim.moored !== null && Math.hypot(sim.boat.x - goal.x, sim.boat.y - goal.y) < 1 : sim.anchor !== null;
      return leg(right, sim.events.slice(ev).filter((e) => ['takeover', 'collision', 'ground'].includes(e.type)).map((e) => `${(e.t - t0).toFixed(0)}s ${e.msg}`).join('; '));
    }
  }
  return leg(false, 'timed out ' + sim.events.slice(ev).filter((e) => e.type !== 'info').map((e) => `${(e.t - t0).toFixed(0)}s ${e.msg}`).slice(0, 5).join('; '));
}
