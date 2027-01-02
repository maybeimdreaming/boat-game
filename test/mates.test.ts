// Players meeting each other: a crash is felt once by both, whichever game sees it first, and only what is fair works in a room.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { boatById, type BoatId } from '../src/sim/boats.ts';
import { sound } from '../src/sim/damage.ts';
import { solidsNear } from '../src/sim/contact.ts';
import { Cheats } from '../src/sim/cheats.ts';
import { clash, type MateState } from '../src/sim/mates.ts';
import { Referee } from '../src/sim/referee.ts';
import { PACE } from '../src/sim/wire.ts';
import { Room, gapOn, type Line } from './rooms.ts';
import type { Sim } from '../src/sim/sim.ts';
import { findBerths } from '../src/sim/berths.ts';

const world = loadWorld(), KN = 0.514444;
const DEEP: [number, number] = (() => {
  for (let x = 0; x < 6000; x += 100) for (let y = -2000; y < 6000; y += 100) if (world.depth(x, y) > 10 && world.clearance(x, y) > 240 && !solidsNear(world, x, y, 260).length) return [x, y];
  throw new Error('no open water');
})();
const state = (s: Sim, id: number): MateState => ({ id, name: `Boat${id}`, boat: s.spec.id, x: s.boat.x, y: s.boat.y, z: s.boat.heave, h: s.boat.h, vx: s.boat.vx, vy: s.boat.vy, tied: !!s.moored, lost: !!s.over });
const slow: Line = { ms: 110, jitter: 60, loss: 0.02 }, quick: Line = { ms: 8 };
const count = (s: Sim, type: string) => s.events.filter((e) => e.type === type).length;

/** Two games in one room on the real server, lying apart on open water. */
function pair(a: BoatId = 'yacht', b: BoatId = 'yacht', lines: [Line, Line] = [quick, quick], seed = 1) {
  const r = new Room(world, { lines, boats: [a, b], seed }); r.run(1.5); r.put(0, DEEP[0], DEEP[1] - 120, 0); r.put(1, DEEP[0], DEEP[1] + 120, 0); r.run(1.5);
  return { r, a: r.seats[0].sim, b: r.seats[1].sim };
}
/** Holds a boat on a course and a speed until she hits something. */
const hold = (r: Room, i: number, h: number, kn: number) => { const s = r.seats[i].sim, was = s.stats.collisions; r.seats[i].hands = () => { if (s.stats.collisions === was && !s.over) Object.assign(s.boat, { h, vx: Math.sin(h) * kn * KN, vy: Math.cos(h) * kn * KN, r: 0 }); }; };
/** `a` runs at `kn` into the side of `b`, who lies still. */
function ram(kn: number, a: BoatId = 'yacht', b: BoatId = 'yacht', lines: [Line, Line] = [quick, quick]) {
  const p = pair(a, b, lines), [x, y] = DEEP; p.r.put(1, x, y, Math.PI / 2); p.r.put(0, x, y - 45, 0); hold(p.r, 0, 0, kn); p.r.run(45 / (kn * KN) / PACE + 1.5); p.r.close(); return p;
}

test('a ram hurts both boats, and whoever is rammed more, however slow the line', () => {
  for (const lines of [[quick, quick], [slow, quick], [quick, slow], [slow, slow]] as [Line, Line][]) {
    const { a, b } = ram(20, 'yacht', 'yacht', lines), at = lines.map((l) => l.ms).join(' and '); assert.ok(a.body.hull < 0.97, `rammer, ${at}: ${a.body.hull}`); assert.ok(b.body.hull < a.body.hull, `rammed, ${at}: ${b.body.hull}`);
    assert.ok(b.body.hull > 0.2 && b.body.hull < 0.75, `not finished yet at 20 knots, ${at}: ${b.body.hull}`); assert.ok(!a.over); assert.ok(b.events.some((e) => (e.type === 'collision' || e.type === 'harm') && e.msg.includes('SkipperA')));
    assert.deepEqual([count(a, 'fault'), count(b, 'fault'), a.stats.collisions, b.stats.collisions], [1, 0, 1, 1], at);
  }
});
test('one ram in the side at full speed sinks her, and the rammer limps away with the blame', () => {
  for (const id of ['yacht', 'runabout'] as const) for (const lines of [[quick, quick], [slow, slow]] as [Line, Line][]) {
    const { a, b } = ram(boatById(id).topKn, id, id, lines); assert.equal(b.over?.kind, 'sunk', `${id}, ${lines[0].ms} ms: hull ${b.body.hull}`); assert.equal(b.over?.by, 'SkipperA'); assert.equal(b.over?.fault, false);
    assert.ok(!a.over && a.body.hull > 0.25 && a.body.hull < 0.8, `${id}: ${a.body.hull}`); assert.equal(count(a, 'fault'), 1); assert.equal(count(b, 'fault'), 0);
  }
});
test('head on, both are to blame and are hurt alike, and a bump is nobody\u2019s accident', () => {
  const { r, a, b } = pair('yacht', 'yacht', [slow, quick]), [x, y] = DEEP; r.put(0, x, y - 40, 0); r.put(1, x, y + 40, Math.PI); hold(r, 0, 0, 12); hold(r, 1, Math.PI, 12); r.run(3.5); r.close();
  for (const s of [a, b]) assert.equal(count(s, 'fault'), 1); assert.ok(a.body.hull < 0.97 && Math.abs(a.body.hull - b.body.hull) < 0.02, `${a.body.hull} and ${b.body.hull}`);
  const soft = ram(5); for (const s of [soft.a, soft.b]) assert.equal(count(s, 'fault'), 0);
});
test('a gentle touch costs nothing', () => { const { a, b } = ram(1.5); assert.ok(a.body.hull > 0.99 && b.body.hull > 0.99); });
test('a ram at somebody crossing is the rammer\u2019s doing, on any line', () => {
  for (const lines of [[quick, quick], [slow, slow]] as [Line, Line][]) {
    const { r, a, b } = pair('yacht', 'yacht', lines), [x, y] = DEEP; r.put(0, x, y - 90, 0); r.put(1, x - 58, y, Math.PI / 2); hold(r, 0, 0, 18); hold(r, 1, Math.PI / 2, 12); r.run(5); r.close();
    assert.ok(a.stats.collisions && b.stats.collisions, 'both felt it'); assert.deepEqual([count(a, 'fault'), count(b, 'fault')], [1, 0], `${lines[0].ms} ms`);
  }
});
test('others are seen where they are, they never jump, and two hulls never share a place', () => {
  for (const [line, far, hop] of [[quick, 1, 0.35], [{ ms: 60, jitter: 25, loss: 0.01 }, 2.6, 0.4], [slow, 5, 0.5]] as [Line, number, number][]) {
    const { r } = pair('yacht', 'launch', [line, line]), [x, y] = DEEP, off: number[] = [], last = new Map<string, number[]>(); let jump = 0, deep = 0; r.put(0, x, y - 30, 0, 8); r.put(1, x + 14, y, 0, 8); let t = 0;
    r.seats.forEach((s, i) => { s.hands = () => { t += 1 / 120; Object.assign(s.sim.manual, { throttle: 0.7, rudder: i ? Math.sin(t) * 0.6 : 0.5 * Math.sign(r.seats[1].at.x - s.at.x) * Math.cos(s.sim.boat.h) }); }; }); r.run(0.6);
    r.watch = (s) => {
      const o = r.seats.find((q) => q !== s)!, p = s.seen[0]; if (!p) return; off.push(Math.hypot(p.x - o.at.x, p.y - o.at.y)); deep = Math.min(deep, gapOn(s, o.id));
      const key = s.fleet.name, q = last.get(key); if (q && q.length === 4) jump = Math.max(jump, Math.hypot(p.x - 2 * q[2] + q[0], p.y - 2 * q[3] + q[1])); last.set(key, q ? [...q.slice(-2), p.x, p.y] : [p.x, p.y]);
    }; r.run(8); r.close(); off.sort((a, b) => a - b); const most = off[Math.floor(off.length * 0.95)];
    assert.ok(most < far, `${line.ms} ms: ${most.toFixed(2)} m out`); assert.ok(jump < hop, `${line.ms} ms: a jump of ${jump.toFixed(2)} m`); assert.ok(deep > -0.45, `${line.ms} ms: ${deep.toFixed(2)} m into each other`);
  }
});
test('a boat that lies still is pushed along by another, and both see the same of it', () => {
  for (const line of [quick, slow]) {
    const { r, a, b } = pair('yacht', 'yacht', [line, line]), [x, y] = DEEP; r.put(0, x, y - 14, 0); r.put(1, x, y, Math.PI / 2); r.seats[0].hands = (s) => { s.manual.throttle = 0.5; }; r.run(7);
    assert.ok(b.boat.y > y + 15, `pushed ${(b.boat.y - y).toFixed(1)} m`); assert.ok(a.boat.vy > 0.5, 'and the one behind is not stopped dead'); const g = r.seats.map((s, i) => gapOn(s, r.seats[1 - i].id)); assert.ok(Math.abs(g[0] - g[1]) < 1.2 && Math.min(...g) > -0.4, `gaps ${g}`); r.close();
  }
});
test('ramming again and again sinks her, and the game over says who did it', () => {
  const { r, a, b } = pair('launch', 'runabout'), [x, y] = DEEP; let t = 0;
  for (; t < 8 && !b.over; t++) { r.seats[0].hands = null; r.put(1, x, y + 60, Math.PI / 2); r.put(0, x, y, 0); r.run(1); r.put(1, x, y + 30, Math.PI / 2); hold(r, 0, 0, 12); r.run(3); }
  assert.ok(t > 1, 'not at the first go'); r.seats[0].hands = null; r.run(100); assert.equal(b.over?.kind, 'sunk'); assert.equal(b.over?.by, 'SkipperA'); assert.ok(!a.over); r.close();
  b.restart(true); assert.equal(b.hurtBy, ''); assert.ok(b.moored);
});
test('nobody can be hurt at a dock, and two who start on one berth drift apart unharmed', () => {
  const { r, a, b } = pair(), p = world.meta.places.find((q) => q.mode === 'dock')!, berth = findBerths(world, p.x, p.y, 450, 1)[0]; a.startAtBerth(berth); b.startAtBerth(berth); r.run(1);
  b.struck(1, { t: 0, j: 1e6, px: 1e5, py: 0, ahead: 0, across: 0, kn: 30, ours: 0 }); assert.equal(b.body.hull, 1);
  a.castOff(); r.run(1); assert.equal(a.stats.collisions, 0); assert.equal(a.body.hull, 1); assert.ok(!a.mates.list[0].mate.solid);
  Object.assign(a.boat, { x: a.boat.x + 70 }); r.run(1); assert.ok(a.mates.list[0].mate.solid, 'solid from then on'); r.close();
});
test('eight of them in one heap, on lines of all kinds, with one that stalls', () => {
  const r = new Room(world, { lines: [quick, slow, quick, slow, quick, quick, slow, quick], boats: ['yacht', 'launch', 'runabout', 'catamaran', 'yacht', 'yacht', 'runabout', 'launch'] }); r.run(2); const [x, y] = DEEP;
  r.seats.forEach((s, i) => r.put(i, x + Math.sin(i * 1.9) * 2000, y + i * 300, 0)); r.run(0.5); r.seats.forEach((s, i) => { const a = (i / 8) * 2 * Math.PI; r.put(i, x + Math.sin(a) * 60, y + Math.cos(a) * 60, a + Math.PI, 5); s.hands = (q) => { q.manual.throttle = 0.5; }; }); let deep = 0; r.run(0.8);
  r.watch = (s) => { for (const q of s.seen) { const v = s.sim.mates.find(q.id)!; if (v.mate.solid && !s.sim.over && !v.mate.lost && !s.sim.mates.quiet(v.mate)) deep = Math.min(deep, gapOn(s, q.id)); } }; r.run(3); r.seats[3].stall(3000); r.run(6);
  assert.deepEqual(r.seats.flatMap((s) => s.closed), [], 'nobody is thrown out for a bad line'); assert.ok(r.seats.every((s) => s.seen.length === 7 && s.sim.stats.collisions > 0)); assert.ok(r.seats.every((s) => Number.isFinite(s.sim.boat.x + s.sim.boat.r))); assert.ok(deep > -2.2, `${deep.toFixed(2)} m into each other`); r.close();
});
test('a boat that nothing is heard of stays put and can\u2019t be run into', () => {
  const s = makeSim(world, { density: 0 }), [x, y] = DEEP; s.moored = null; s.mates.on = true; Object.assign(s.boat, { x, y: y - 80 }); const p = { ...state(s, 2), y, vx: 5, t: 0.001 }; s.mates.clock.hear(0.01, 0); s.mates.sync([p]); for (let i = 0; i < 300; i++) s.step(); const at = s.mates.list[0].x; assert.ok(s.mates.quiet(s.mates.list[0].mate)); for (let i = 0; i < 90; i++) s.step(); assert.equal(s.mates.list[0].x, at);
  Object.assign(s.boat, { x: at, y }); for (let i = 0; i < 30; i++) s.step(); assert.equal(s.stats.collisions, 0);
});

// ---- the referee ----
const said = (id: number, x: number, y: number, h: number, v: number, t: number, more: Partial<MateState> = {}): MateState => ({ id, name: `Boat${id}`, boat: 'yacht', x, y, z: 0, h, vx: Math.sin(h) * v, vy: Math.cos(h) * v, tied: false, lost: false, t, turn: 0, helm: [0.5, 0, 0, 0], ...more });
/** One that runs at 8 m/s into another lying across her way. They meet at about t = 11. */
function case1(more: Partial<MateState> = {}) { const r = new Referee(); for (let t = 5; t <= 10.8; t += 0.2) { r.pose(1, said(1, 0, -8.2 + (t - 11) * 8, 0, 8, t), t); r.pose(2, said(2, 0, 0, Math.PI / 2, 0, t, { helm: [0, 0, 0, 0], ...more }), t); } return r; }
test('the referee gives both the same crash, equal and opposite, and counts it once', () => {
  const r = case1(), [a, b] = r.claim(1, 2, 11, 11.4)!; assert.equal(a.j, b.j); assert.ok(Math.abs(a.px + b.px) < 1e-6 && Math.abs(a.py + b.py) < 1e-6 && a.py < 0); assert.ok(a.ours > 0.95 && b.ours < 0.05); assert.ok(a.ahead > 5 && Math.abs(b.across) > 1); assert.ok(a.kn > 14 && a.kn < 17);
  assert.equal(r.claim(2, 1, 11.1, 11.5), null, 'the other game says the same'); assert.equal(r.claim(1, 2, 11.3, 11.6), null);
});
test('the referee believes nothing that can\u2019t be so', () => {
  assert.equal(case1().claim(1, 2, 7, 11), null, 'they were far apart then'); assert.equal(case1().claim(1, 2, 50, 11), null, 'not yet'); assert.equal(case1().claim(1, 2, 11, 40), null, 'long ago'); assert.equal(case1().claim(1, 3, 11, 11), null, 'nobody there'); assert.equal(case1().claim(1, 1, 11, 11), null);
  assert.equal(case1({ z: 9 }).claim(1, 2, 11, 11), null, 'on the bridge above'); assert.equal(case1({ lost: true }).claim(1, 2, 11, 11), null); assert.ok(case1({ tied: true }).claim(1, 2, 11, 11)); assert.equal(case1({ tied: true }).claim(2, 1, 11, 11), null, 'she is tied up');
  const r = new Referee(); for (let t = 5; t < 11; t += 0.2) { r.pose(1, said(1, 0, 0, 0, 0, t), t); r.pose(2, said(2, 0, 0, 0, 0, t), t); } assert.equal(r.claim(1, 2, 10.9, 11), null, 'two on one berth');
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
