// Players meeting each other: a crash is felt once by both, whichever game sees it first, and only what is fair works in a room.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { boatById, type BoatId } from '../src/sim/boats.ts';
import { sound } from '../src/sim/damage.ts';
import { solidsNear } from '../src/sim/contact.ts';
import { Cheats } from '../src/sim/cheats.ts';
import { clash, type Blow, type MateState } from '../src/sim/mates.ts';
import type { Sim } from '../src/sim/sim.ts';
import { findBerths } from '../src/sim/berths.ts';

const world = loadWorld(), KN = 0.514444;
const DEEP: [number, number] = (() => {
  for (let x = 0; x < 6000; x += 100) for (let y = -2000; y < 6000; y += 100) if (world.depth(x, y) > 10 && world.clearance(x, y) > 240 && !solidsNear(world, x, y, 260).length) return [x, y];
  throw new Error('no open water');
})();
const state = (s: Sim, id: number): MateState => ({ id, name: `Boat${id}`, boat: s.spec.id, x: s.boat.x, y: s.boat.y, z: s.boat.heave, h: s.boat.h, vx: s.boat.vx, vy: s.boat.vy, tied: !!s.moored, lost: !!s.over });

/** Two games in one room. News takes `late` steps to arrive, positions and crashes alike. */
function room(a: BoatId, b: BoatId, late = 5) {
  const sims = [a, b].map((boat, i) => { const s = makeSim(world, { density: 0, seed: 2 + i, wind: 0, tide: 0, boat }); s.moored = null; s.mates.on = true; return s; });
  const post: { at: number; go: () => void }[] = []; let n = 0; const blows: Blow[] = [];
  sims.forEach((s, i) => { s.mates.send = (_to, blow) => { blows.push(blow); post.push({ at: n + late, go: () => sims[1 - i].struck(i + 1, blow) }); }; });
  const step = (hold?: () => void) => {
    hold?.(); if (n % 3 === 0) sims.forEach((s, i) => { const p = state(s, i + 1); post.push({ at: n + late, go: () => sims[1 - i].mates.sync([p]) }); });
    for (let k = 0; k < post.length;) if (post[k].at <= n) post.splice(k, 1)[0].go(); else k++;
    n++; for (const s of sims) s.step();
  };
  return { a: sims[0], b: sims[1], blows, step, run: (sec: number, hold?: () => void) => { for (let i = 0; i < sec * 30; i++) step(hold); } };
}
/** `a` runs at `kn` into the side of `b`, who lies still. */
function ram(kn: number, late = 5, a: BoatId = 'yacht', b: BoatId = 'yacht') {
  const r = room(a, b, late), [x, y] = DEEP; Object.assign(r.b.boat, { x, y: y + 45, h: Math.PI / 2, vx: 0, vy: 0, r: 0 });
  Object.assign(r.a.boat, { x, y, h: 0, vx: 0, vy: kn * KN, r: 0 });
  r.run(45 / (kn * KN) + 3, () => { if (!r.a.stats.collisions && !r.b.stats.collisions) { r.a.boat.vx = 0; r.a.boat.vy = kn * KN; r.a.boat.r = 0; } }); return r;
}

test('a ram hurts both boats, and whoever is rammed more, however late the news is', () => {
  for (const late of [0, 5, 12, 30]) {
    const { a, b } = ram(20, late); assert.ok(a.body.hull < 0.99, `rammer, ${late} late: ${a.body.hull}`); assert.ok(b.body.hull < a.body.hull, `rammed, ${late} late: ${b.body.hull}`);
    assert.ok(b.body.hull > 0.2, `not finished yet at 20 knots, ${late} late: ${b.body.hull}`); assert.ok(!a.over);
    assert.ok(Math.hypot(b.boat.vx, b.boat.vy) > 0.3 && b.boat.vy < 20 * KN, `shoved along, ${late} late`); assert.ok(b.events.some((e) => e.type === 'collision' && e.msg.includes('Boat1')));
  }
});
test('one ram in the side at full speed sinks her, and the rammer limps away with the blame', () => {
  for (const id of ['yacht', 'runabout'] as const) for (const late of [0, 12]) {
    const { a, b } = ram(boatById(id).topKn, late, id, id); assert.equal(b.over?.kind, 'sunk', `${id}, ${late} late: hull ${b.body.hull}`); assert.equal(b.over?.by, 'Boat1'); assert.equal(b.over?.fault, false);
    assert.ok(!a.over && a.body.hull > 0.25 && a.body.hull < 0.8, `${id}: ${a.body.hull}`); assert.equal(a.events.filter((e) => e.type === 'fault').length, 1); assert.equal(b.events.filter((e) => e.type === 'fault').length, 0);
  }
});
test('head on, both are to blame, and a bump is nobody\u2019s accident', () => {
  const r = room('yacht', 'yacht'), [x, y] = DEEP; Object.assign(r.a.boat, { x, y, h: 0 }); Object.assign(r.b.boat, { x, y: y + 60, h: Math.PI });
  r.run(9, () => { if (!r.a.stats.collisions && !r.b.stats.collisions) { Object.assign(r.a.boat, { vx: 0, vy: 9 * KN, r: 0 }); Object.assign(r.b.boat, { vx: 0, vy: -9 * KN, r: 0 }); } });
  for (const s of [r.a, r.b]) assert.equal(s.events.filter((e) => e.type === 'fault').length, 1);
  const slow = ram(5); for (const s of [slow.a, slow.b]) assert.equal(s.events.filter((e) => e.type === 'fault').length, 0);
});
test('a gentle touch costs nothing', () => { const { a, b } = ram(1.5); assert.ok(a.body.hull > 0.99 && b.body.hull > 0.99); });
test('the same crash told by both games counts once', () => {
  const r = room('yacht', 'yacht', 0), [x, y] = DEEP; Object.assign(r.a.boat, { x, y }); Object.assign(r.b.boat, { x: x + 40, y }); r.step(); r.step();
  const hit: Blow = { j: 400_000, px: 0, py: 40_000, ahead: 0, across: 2, kn: 15 }; r.a.struck(2, hit); const once = r.a.body.hull, v = r.a.boat.vy; assert.ok(once < 0.99 && v > 1);
  r.a.struck(2, hit); assert.equal(r.a.body.hull, once); assert.equal(r.a.boat.vy, v); r.a.struck(9, hit); assert.equal(r.a.body.hull, once, 'nor does a stranger');
});
test('ramming again and again sinks her, and the game over says who did it', () => {
  const r = room('launch', 'runabout'), [x, y] = DEEP; let t = 0;
  for (let k = 0; k < 8 && !r.b.over; k++) {
    Object.assign(r.b.boat, { x, y: y + 30, h: Math.PI / 2, vx: 0, vy: 0, r: 0 }); Object.assign(r.a.boat, { x, y: y - 20, h: 0, vx: 0, vy: 0, r: 0 }); r.run(0.5);
    const was = r.b.stats.collisions + r.b.body.hull; r.run(10, () => { if (r.b.stats.collisions + r.b.body.hull === was) { r.a.boat.vx = 0; r.a.boat.vy = 12 * KN; r.a.boat.r = 0; } }); t++;
  }
  assert.ok(t > 1, 'not at the first go'); r.run(400, () => {}); assert.equal(r.b.over?.kind, 'sunk'); assert.equal(r.b.over?.by, 'Boat1'); assert.ok(!r.a.over);
  r.b.restart(true); assert.equal(r.b.hurtBy, ''); assert.ok(r.b.moored);
});
test('nobody can be hurt at a dock, and two who start on one berth drift apart unharmed', () => {
  const r = room('yacht', 'yacht'), p = world.meta.places.find((q) => q.mode === 'dock')!, berth = findBerths(world, p.x, p.y, 450, 1)[0]; r.a.startAtBerth(berth); r.b.startAtBerth(berth); r.run(1);
  r.b.struck(1, { j: 1e6, px: 1e5, py: 0, ahead: 0, across: 0, kn: 30 }); assert.equal(r.b.body.hull, 1);
  r.a.castOff(); r.run(3); assert.equal(r.a.stats.collisions, 0); assert.equal(r.a.body.hull, 1); assert.ok(!r.a.mates.list[0].mate.solid);
  Object.assign(r.a.boat, { x: r.a.boat.x + 60 }); r.run(1); assert.ok(r.a.mates.list[0].mate.solid, 'solid from then on');
});
test('another player is somebody the self-driving sees and keeps a berth from', () => {
  const s = makeSim(world, { density: 0 }), p = world.meta.places.find((q) => q.mode === 'dock')!, berth = findBerths(world, p.x, p.y, 450, 1)[0];
  assert.equal(s.isBerthOccupied(berth), false); s.mates.sync([{ ...state(s, 3), x: berth.x, y: berth.y, h: berth.h, tied: true }]); assert.equal(s.isBerthOccupied(berth), true); s.mates.clear(); assert.equal(s.isBerthOccupied(berth), false);
});
test('a stronger hull takes less', () => {
  const weak = sound(), strong = sound(); clash(weak, 200_000, 'port', 1 / boatById('runabout').toughness); clash(strong, 200_000, 'port', 1 / boatById('launch').toughness); assert.ok(strong.hull > weak.hull);
});
test('in a room the hidden page keeps Drive on Land and nothing else, and gives the rest back afterwards', () => {
  const c = new Cheats(); c.unlocked = true; c.pick('harm', '0'); c.pick('endless', true); c.pick('allBoats', true); c.pick('driveOnLand', true); c.shared = true;
  assert.equal(c.now.harm, '1'); assert.equal(c.now.endless, false); assert.equal(c.now.allBoats, false); assert.equal(c.now.driveOnLand, true); c.unlocked = false; assert.equal(c.now.driveOnLand, false);
  c.unlocked = true; c.shared = false; assert.equal(c.now.harm, '0'); assert.equal(c.now.endless, true);
});
test('joining puts her at a dock as she was, and nobody is put back on top of another player', () => {
  const s = makeSim(world, { density: 0, seed: 3 }), docks = world.meta.places.filter((p) => p.mode === 'dock'), at = (i: number) => findBerths(world, docks[i].x, docks[i].y, 450, 1, s.spec)[0];
  s.startAtBerth(at(0)); s.moored = null; s.boat.y += 400; s.charge = 0.4; s.body.hull = 0.7; const b = at(3); s.spawn(b);
  assert.equal(s.moored, b); assert.equal(s.charge, 0.4); assert.equal(s.body.hull, 0.7); assert.ok(!s.ap.engaged);
  const other: MateState = { id: 2, name: 'Rae', boat: 'yacht', x: b.x, y: b.y, z: 0, h: b.h, vx: 0, vy: 0, tied: true, lost: false }, gap = () => Math.hypot(s.boat.x - b.x, s.boat.y - b.y);
  s.release(); assert.ok(gap() < 1); s.mates.on = true; s.mates.sync([other]);
  s.release(); assert.ok(s.moored && gap() > 15, `released ${gap()}`); s.spawn(b); s.mates.sync([other]); s.restart(); assert.ok(s.moored && gap() > 15, `restarted ${gap()}`);
});
