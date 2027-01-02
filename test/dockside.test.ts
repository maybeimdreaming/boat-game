import test from 'node:test';
import assert from 'node:assert/strict';
import { PACE, ROOM_PACE, DOCKSIDE, dockside, toBerth } from '../src/sim/pace.ts';
import { BOATS } from '../src/sim/boats.ts';
import { boatScales, newBoat, stepBoat } from '../src/sim/physics.ts';
import { loadWorld, makeSim } from './load.ts';

const DT = 1 / 30, calm = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea: 0 }, KN = 0.5144;
/** The lever right down from a standstill at a berth, in still water. Seconds of play, metres and knots. */
function away(spec: (typeof BOATS)[number], secs: number, pace: number, eased = true, from = 0) {
  const b = newBoat(0, 0, 0); let top = 0;
  for (let t = 0; t < secs * pace; t += DT) { stepBoat(b, { throttle: eased ? dockside(1, b.vy, from + b.y) : 1, rudder: 0, sway: 0, yaw: 0 }, calm, DT, undefined, spec); if (b.y < DOCKSIDE.near) top = Math.max(top, b.vy / KN); }
  return { m: b.y, kn: b.vy / KN, top };
}
test('every boat eases away from her dock, solo and in a room, and is soon at full power', () => {
  for (const spec of BOATS) for (const pace of [PACE.dock, ROOM_PACE]) {
    const was = away(spec, 1.5, pace, false), now = away(spec, 1.5, pace), on = away(spec, 20, pace), free = away(spec, 20, pace, false), say = `${spec.id} at ${pace}: ${was.m.toFixed(1)} m before, ${now.m.toFixed(1)} m now, top ${on.top.toFixed(1)} kn, after 20 s ${on.kn.toFixed(1)} of ${free.kn.toFixed(1)} kn`;
    console.log(say); assert.ok(now.m < was.m * 0.5, say); assert.ok(now.m > 0.5, say); assert.ok(on.top < DOCKSIDE.kn + 1.5, say); assert.ok(on.kn > free.kn * 0.9, say);
  }
});
test('brakes, speed and open water keep the whole lever', () => {
  assert.equal(dockside(-0.6, 3, 5), -0.6); assert.equal(dockside(1, -2, 5), 1); assert.equal(dockside(1, 9, 5), 1); assert.equal(dockside(1, 0, 90), 1); assert.equal(dockside(0, 1, 5), 0);
  assert.ok(Math.abs(dockside(-0.6, 0, 5)) < 0.3 && dockside(-0.6, 0, 5) < 0); assert.ok(dockside(0.5, 0, 5) < dockside(1, 0, 5), 'half the lever is less than all of it');
});
test('it is in the helm of the game, and not in the self-driving', () => {
  const sim = makeSim(loadWorld(), { density: 0, hazards: 0 }); assert.ok(toBerth(sim.world, sim.boat.x, sim.boat.y) < 5); sim.pace = 1; sim.manual.throttle = 1;
  for (let i = 0; i < 90; i++) sim.step(); assert.ok(sim.boat.throttle > 0.05 && sim.boat.throttle <= 0.31, `${sim.boat.throttle}`); assert.ok(boatScales(sim.spec).fMax > 0);
});
test('a tired boat still gets off in a blow, and her damage does not count twice', () => {
  const wind = { ...calm, cy: -2, wy: -17 }, gone = (spec: (typeof BOATS)[number], left: number, lever: number) => { const b = newBoat(0, 0, 0), s = Math.sign(lever); let t = 0; const e = s > 0 ? wind : { ...wind, cy: 2, wy: 17 };
    for (; t < 200 && b.y * s < DOCKSIDE.far; t += DT) stepBoat(b, { throttle: dockside(lever, b.vy, Math.abs(b.y), left) * left, rudder: 0, sway: 0, yaw: 0 }, e, DT, undefined, spec); return t; };
  for (const spec of BOATS) for (const left of [1, 0.35, 0.25]) for (const lever of [1, -0.6]) { const now = gone(spec, left, lever); assert.ok(now < 90, `${spec.id} with ${left} left at ${lever}: ${now.toFixed(0)} s`); }
  assert.equal(dockside(1, 0, 5, 0.25), 1); assert.ok(Math.abs(dockside(1, 0, 5, 0.6) * 0.6 - DOCKSIDE.power) < 1e-9);
});
test('aground beside a dock, or with the patrol after her, she has the whole lever', () => {
  const sim = makeSim(loadWorld(), { density: 0, hazards: 0 }), at = sim as unknown as { byHand(m: object, dt: number): { throttle: number } }, go = (throttle: number) => at.byHand({ throttle, rudder: 0, sway: 0, yaw: 0 }, DT).throttle;
  assert.ok(go(1) < 0.31 && go(-0.6) > -0.2); sim.aground = 0.2; assert.equal(go(-0.6), -0.6); sim.aground = 0;
  const was = sim.police; for (const [state, all] of [['chase', true], ['off', false], ['ticket', false]] as const) { sim.police = { state } as unknown as typeof sim.police; assert.equal(go(1) === 1, all, state); } sim.police = was;
});
