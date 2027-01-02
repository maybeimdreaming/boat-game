// What one player knocks over ashore goes down for everybody in the room, and cars mind every boat on the road.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld } from './load.ts';
import { LINES, Room } from './rooms.ts';
import { Shore, type Stem } from '../src/sim/shore.ts';
import { Ear, OneWorld } from '../src/sim/oneworld.ts';
import { act } from '../src/sim/wire.ts';
import { Cars, type Block } from '../src/render/cars.ts';

const world = loadWorld();
/** A flat stretch of dry land. */
const [X, Y] = (() => { for (let x = -world.halfX + 400; x < world.halfX - 400; x += 60) for (let y = -world.halfY + 400; y < world.halfY - 400; y += 60) { const h = world.height(x, y); if (h > 3 && h < 30 && [-60, -30, 30, 60].every((d) => Math.abs(world.height(x, y + d) - h) < 2.5 && Math.abs(world.height(x + d, y) - h) < 2.5)) return [x, y]; } throw new Error('no land'); })();
/** Each game lists its own trees, all in the same places. */
function trees() { const all: Stem[] = [20, 30, 40].map((d) => ({ x: X, y: Y + d, base: world.height(X, Y + d), r: 0.2, h: 8, what: 'a tree', fell: null })); return { all, stems: (x: number, y: number, r: number) => all.filter((s) => Math.hypot(s.x - x, s.y - y) < r + s.r) }; }

test('trees that one player drives over go down for the others, and for whoever joins later', () => {
  const r = new Room(world, { lines: [LINES.near, LINES.far], world: true }), wood = r.seats.map(trees); r.run(1.5); assert.ok(r.seats.every((s) => s.follow.on));
  r.seats.forEach((s, i) => { const land = new Shore(world); land.stems = wood[i].stems; s.sim.setLand(land); s.follow.stems = wood[i].stems; });
  r.put(0, X, Y, 0, 8); r.seats[0].sim.boat.heave = world.height(X, Y) + 2; r.put(1, X + 200, Y, 0); r.seats[1].sim.boat.heave = world.height(X + 200, Y) + 2; r.seats[0].hands = (s) => { s.manual.throttle = 1; }; r.run(4);
  const fell = wood.map((w) => w.all.filter((s) => s.fell)); assert.equal(fell[0].length, 3, 'she drove over them'); assert.equal(fell[1].length, 3, 'and the other saw it'); wood[0].all.forEach((s, k) => assert.ok(Math.hypot(s.fell![0] - wood[1].all[k].fell![0], s.fell![1] - wood[1].all[k].fell![1]) < 0.01, 'the same way'));
  const sea = [...r.hub.seas.values()].at(-1)!.world; assert.equal(sea.news(new Ear(), 0).fell?.length, 3); r.close();
});
test('nobody can fell a tree they are nowhere near, or one while afloat', () => {
  const sea = new OneWorld(world, 5, 0), me = { id: 1, name: 'Nori', boat: 'yacht' as const, x: X, y: Y, z: 5, h: 0, vx: 0, vy: 0, tied: false, lost: false };
  sea.pose(1, me, { dry: 1, fell: [[X + 900, Y, 0, 1]] }); sea.pose(1, me, { fell: [[X + 5, Y, 0, 1]] }); assert.equal(sea.news(new Ear()).fell, undefined);
  for (let k = 0; k < 3; k++) sea.pose(1, me, { dry: 1, fell: [[X + 5, Y, 0, 1]] }); assert.equal(sea.news(new Ear()).fell?.length, 1);
  for (const bad of [[[1, 2, 3]], [[1, 2, 5, 5]], [[1e9, 0, 0, 1]], 'x', Array(99).fill([1, 1, 0, 1])]) assert.equal(act({ fell: bad }), null);
});
test('cars stop for another player in the road, and are shoved aside by one who does not', () => {
  const road = { n: 'Test', half: 6, lanes: [-2, 2], v: 12, p: [0, 0, 600, 0], h: [3, 3], e: [1, 2] } as unknown as ConstructorParameters<typeof Cars>[0][number], cars = new Cars([road], 5000, 5000, 20, 1500);
  for (let i = 0; i < 60; i++) cars.step(0.05, 300, 0, () => true); assert.ok(cars.list.length); const them: Block = { x: 300, y: 0, h: 3, long: 6, wide: 4, s: 1, c: 0, vx: 0, vy: 0, floor: () => 3 }; for (let i = 0; i < 900 && cars.list.some((c) => Math.abs(c.x - 300) < 14); i++) cars.step(0.05, 300, 0, () => true); cars.others = [them];
  for (let i = 0; i < 1200; i++) cars.step(0.05, 300, 0, () => true); assert.ok(cars.list.every((c) => Math.abs(c.x - 300) > 7), 'nobody drives through her'); assert.ok(cars.list.some((c) => c.v < 0.3 && Math.abs(c.x - 300) < 40), 'somebody waits');
  const c = cars.list.find((q) => Math.abs(q.x - 300) < 40)!; cars.others = [{ ...them, x: c.x, y: c.y, vx: 9 }]; assert.equal(cars.step(0.05, 300, 0, () => true), 0, 'which is not our doing'); assert.ok(cars.loose.length);
});
