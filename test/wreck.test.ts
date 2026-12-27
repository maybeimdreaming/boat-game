// Other people's boats: what a hit does to them, how they go down, and what follows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { solidsNear } from '../src/sim/contact.ts';
import { Hazards } from '../src/sim/hazards.ts';
import { Police } from '../src/sim/police.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';
import { adrift, batter, goingDown, settle, sinking } from '../src/sim/wreck.ts';

const world = loadWorld(), KN = 0.514444;
const DEEP: [number, number] = (() => {
  for (let x = 0; x < 6000; x += 100) for (let y = -2000; y < 6000; y += 100) if (world.depth(x, y) > 10 && world.clearance(x, y) > 240 && !solidsNear(world, x, y, 260).length) return [x, y];
  throw new Error('no open water');
})();
const SIZE: Partial<Record<Kind, [number, number]>> = { powerboat: [9, 3], sailboat: [11, 3.4], moored: [10, 3.2], ferry: [40, 11], ship: [290, 40], patrol: [10, 3.3] };
const run = (sim: Sim, sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) sim.step(); };
const boat = (kind: Kind, x: number, y: number): Vessel => ({ id: 9000, kind, x, y, h: 1.57, spd: 0, vx: 0, vy: 0, len: SIZE[kind]![0], beam: SIZE[kind]![1], name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false });
/** Drives into the side of a boat lying across the way, at `kn`. */
const ram = (kind: Kind, kn: number, o: { harm?: number; police?: boolean } = {}) => {
  const sim = makeSim(world, { density: 0, seed: 2, wind: 0, tide: 0 }), [x, y] = DEEP;
  sim.moored = null; sim.harm = o.harm ?? 1; Object.assign(sim.boat, { x, y, h: 0, vx: 0, vy: kn * KN, r: 0 });
  if (o.police) { sim.police = new Police(); sim.step(); }
  const v = boat(kind, x, y + SIZE[kind]![1] / 2 + 14); sim.traffic.list.push(v);
  run(sim, 20, () => { if (sim.stats.collisions) return true; sim.boat.vx = 0; sim.boat.vy = kn * KN; sim.boat.r = 0; return false; });
  assert.equal(sim.stats.collisions, 1, `${kind} was hit`); return { sim, v };
};
const said = (sim: Sim, type: string) => sim.events.filter((e) => e.type === type).map((e) => e.msg);

test('a nudge does nothing, a knock leaves its mark, and a ram sinks her', () => {
  assert.equal(ram('powerboat', 1.5).v.body, undefined);
  const knock = ram('powerboat', 8); assert.ok(knock.v.body!.hull < 1 && knock.v.body!.hull > 0.4, `${knock.v.body!.hull}`);
  run(knock.sim, 200); assert.equal(knock.v.sunk, undefined, 'still afloat');
  for (const kind of ['powerboat', 'sailboat', 'moored'] as const) {
    const { sim, v } = ram(kind, 22); assert.ok(adrift(v), kind); assert.match(said(sim, 'collision')[0], /taking on water/);
    run(sim, 240, () => v.sunk !== undefined); assert.notEqual(v.sunk, undefined, `${kind} goes down`);
    run(sim, goingDown(v) + 1); assert.ok(!sim.traffic.list.includes(v), 'and is taken off the water'); assert.equal(said(sim, 'sank').length, 1);
  }
});
test('knocks add up', () => { const v = boat('sailboat', 0, 0); let n = 0; while (!adrift(v) && n < 20) { batter(v, 40_000, 1, 0); n++; } assert.ok(n > 1 && n < 6, `${n} knocks`); });
test('big ones shrug off what would sink a small one, but can be sunk', () => {
  const { v } = ram('ferry', 20); assert.ok(v.body!.hull > 0.4 && v.body!.hull < 1, `${v.body!.hull}`); assert.ok((ram('ship', 20).v.body?.hull ?? 1) > 0.97);
  const f = boat('ferry', 0, 0); for (let i = 0; i < 12; i++) batter(f, 400_000, 1, 0); assert.ok(f.body!.hull <= 0);
});
test('with damage switched off nobody else breaks either', () => assert.equal(ram('powerboat', 22, { harm: 0 }).v.body, undefined));
test('she settles, leans to the hole and disappears under', () => {
  const v = boat('sailboat', 0, 0); batter(v, 200_000, 0, -1.7); // heading east, so this is her starboard side
  assert.ok(v.body!.starboard > 0.9); v.body!.water = 0.8; const half = settle(v); assert.ok(half.down > 0.2 && half.lean > 0.05);
  v.body!.water = 1; v.sunk = goingDown(v); const gone = settle(v); assert.equal(sinking(v), 1); assert.ok(gone.down > v.len * 1.5 && gone.lean > half.lean);
});
test('once she is under there is nothing left to hit', () => {
  const { sim, v } = ram('powerboat', 22); v.sunk = goingDown(v) * 0.5; v.body!.water = 1; Object.assign(sim.boat, { x: v.x, y: v.y, vx: 0, vy: 0 });
  const { x, y } = sim.boat; sim.step(); assert.ok(Math.hypot(sim.boat.x - x, sim.boat.y - y) < 0.2);
});
test('another turns up later, but not while you are near', () => {
  const { sim, v } = ram('powerboat', 22), all = sim.traffic.list; v.body!.water = 1;
  const wait = (sec: number, own: { x: number; y: number }) => { for (let i = 0; i < sec; i++) sim.wrecks.step(sim.traffic, null, own, 1, 1, () => {}); };
  wait(400, sim.boat); assert.ok(!all.includes(v)); wait(400, sim.boat); assert.ok(!all.includes(v));
  wait(2, { x: 1e6, y: 0 }); assert.equal(all.filter((q) => q === v).length, 1); assert.equal(v.body, undefined); assert.equal(v.sunk, undefined); assert.ok(world.reachable(v.x, v.y));
});
test('the patrol comes for somebody who sinks a boat, and the fine is steep', () => {
  const { sim, v } = ram('powerboat', 22, { police: true }), law = sim.police!; law.rest = 500; v.body!.water = 1; sim.step(); assert.equal(law.rest, 0); assert.ok(law.fine >= 110, `$${law.fine}`);
  Object.assign(law.units[0], { x: sim.boat.x + 90, y: sim.boat.y + 20 }); run(sim, 40, () => law.state === 'chase'); assert.equal(law.state, 'chase'); assert.equal(law.offence, 'danger');
  // Sink that one too, and the next takes over.
  const w = law.v, next = law.units.find((q) => q !== w)!; Object.assign(next, { x: sim.boat.x - 300, y: sim.boat.y });
  w.body = { hull: 0, motors: 1, steering: 1, bow: 1, port: 0, starboard: 0, stern: 0, water: 1 }; sim.step(); sim.step(); assert.notEqual(law.v, w); assert.equal(law.state, 'chase');
  run(sim, 60); assert.ok(!sim.traffic.list.includes(w)); law.clear(); sim.step(); assert.equal(sim.traffic.list.filter((q) => q === w).length, 1); assert.equal(w.body, undefined);
});
test('a tow with a wreck at one end is let go, and the other end stays afloat', () => {
  const own = { x: 0, y: 0, vx: 0, vy: 0 };
  for (const [end, other] of [['tug', 'barge'], ['barge', 'tug']] as const) {
    const sim = makeSim(world, { density: 0, seed: 3, wind: 0, tide: 0 }), hz = new Hazards(world, sim.traffic, 3), all = sim.traffic.list, first = (k: Kind) => all.find((v) => v.kind === k)!, v = first(end), rest = first(other), line = first('towline');
    assert.ok(v, 'there is a tow on this map'); for (let i = 0; i < 40; i++) batter(v, 2_000_000, v.x, v.y);
    for (let i = 0; i < 30 * 200; i++) { hz.step(1 / 30, own); sim.traffic.step(1 / 30, own); sim.wrecks.step(sim.traffic, hz, own, 1, 1 / 30, () => {}); }
    assert.deepEqual([line, v, rest].map((q) => all.includes(q)), [false, false, true], `${end} sunk`); assert.ok(world.depth(rest.x, rest.y) > 1);
  }
});
