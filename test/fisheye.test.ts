// The fisheye cameras: what their glass shows, the water close alongside that nothing saw before, and the side view that comes up as she moves over.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BlindSpot, SIDE_CAM, beside, movingTo } from '../src/sim/blindspot.ts';
import { CAMERAS, Eyes } from '../src/sim/cameras.ts';
import { Lens } from '../src/sim/fisheye.ts';
import { Painter, TALL, UP, WIDE } from '../src/sim/picture.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';
import { loadWorld, makeSim } from './load.ts';

const world = loadWorld(), O = (() => { for (let x = -9000; x < 9000; x += 300) for (let y = -9000; y < 9000; y += 300) { let ok = true; for (let a = 0; a < 6.28 && ok; a += 0.4) for (let s = 0; s <= 800 && ok; s += 100) ok = world.clearance(x + Math.sin(a) * s, y + Math.cos(a) * s) > 60; if (ok) return { x, y, h: 0.7 }; } throw new Error('no open water'); })();
const put = (kind: Kind, d: number, bearing: number, len: number, beam: number, id = 900): Vessel => ({ id, kind, x: O.x + Math.sin(O.h + bearing) * d, y: O.y + Math.cos(O.h + bearing) * d, h: O.h, spd: 0, vx: 0, vy: 0, len, beam, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false });

test('four fisheyes between them see all the way round, each more than half of it', () => { const f = CAMERAS.filter((c) => c.fisheye); assert.equal(f.length, 4); for (const c of f) assert.ok(c.fov > Math.PI); assert.ok(SIDE_CAM.port >= 0 && SIDE_CAM.starboard >= 0); assert.ok(CAMERAS[SIDE_CAM.port].a < 0); });
test('a swimmer and a kayak right beside her are seen, on either side and astern', () => {
  for (const b of [-1.57, 1.57, 1.2, -1.9, Math.PI]) for (const [kind, len, beam] of [['swimmer', 1.8, 0.6], ['kayak', 4.5, 0.8]] as const) { const d = Math.abs(b) === Math.PI ? 14 : 9, v = put(kind, d, b, len, beam), e = new Eyes(); e.pictures = true; for (let i = 0; i < 150; i++) e.step(world, O, [v], 1 / 30); assert.ok(e.list.some((q) => Math.hypot(q.x - v.x, q.y - v.y) < 3), `${kind} at ${b.toFixed(1)}: ${e.list.map((q) => `${q.kind} ${Math.hypot(q.x - v.x, q.y - v.y).toFixed(0)} m off`).join() || 'nothing'}`); }
});
test('the glass bows the horizon, blacks out its corners and shows her own deck, and a spot goes to the same place both ways', () => {
  const cam = CAMERAS[SIDE_CAM.starboard], L = new Lens(cam, 300, 200), p = new Painter(CAMERAS).take(SIDE_CAM.starboard, world, O, [], { light: 1, clear: 9000 }), out = new Uint8ClampedArray(300 * 200 * 4); L.draw(p, out);
  const at = (x: number, y: number) => [...out.subarray((y * 300 + x) * 4, (y * 300 + x) * 4 + 3)]; assert.deepEqual(at(0, 0), [0, 0, 0]); assert.deepEqual(at(299, 199), [0, 0, 0]);
  const [, mid] = L.spot(WIDE / 2, UP), [, side] = L.spot(WIDE * 0.95, UP); assert.ok(side > mid + 15, `${mid.toFixed(0)} in the middle, ${side.toFixed(0)} at the side`); const low = at(150, 197), sky = at(150, 10); assert.ok(sky[2] > 150, 'sky'); assert.ok(Math.min(...low) > 80 && Math.max(...low) - Math.min(...low) < 12, `her own side: ${low}`);
  p.px.fill(0); const X = 400, Y = UP + 30; for (let y = Y - 2; y <= Y + 2; y++) for (let x = X - 4; x <= X + 4; x++) p.px[(y * WIDE + x) * 3] = 255; L.draw(p, out); const [u, v] = L.spot(X + 0.5, Y + 0.5); assert.ok(at(Math.round(u), Math.round(v))[0] > 60, 'painted here, shown there'); assert.ok(Y < TALL);
});
test('the side camera comes up for the side she moves over to, stays a moment, and says who is there', () => {
  const sim = makeSim(world, { seed: 3, density: 0, hazards: 0 }), spot = new BlindSpot(); Object.assign(sim.boat, { x: O.x, y: O.y, h: O.h }); sim.moored = null; assert.equal(movingTo(sim), 0); assert.equal(spot.tick(sim, 0.1), 0);
  sim.boat.sway = 0.8; spot.tick(sim, 0.1); assert.equal(spot.tick(sim, 0.1), 1); sim.boat.sway = 0; assert.equal(spot.tick(sim, 1), 1, 'gone at once'); assert.equal(spot.tick(sim, 1.5), 0);
  sim.boat.sway = -0.8; for (let i = 0; i < 5; i++) spot.tick(sim, 0.1); assert.equal(spot.side, -1); assert.equal(spot.gap, Infinity); sim.eyes.list = [put('kayak', 12, -1.57, 4.5, 0.8)]; spot.tick(sim, 0.1); assert.ok(spot.gap > 7 && spot.gap < 12, String(spot.gap)); assert.equal(beside(sim, 1), Infinity);
});
test('self-driving brings it up on the side of the berth as she comes alongside', () => {
  const sim = makeSim(world, { seed: 6, density: 0, hazards: 0 }), p = world.meta.places.find((q) => q.n === 'Fort Thimble')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); const seen = new Set<string>(); let ok = 0, n = 0;
  while (sim.ap.engaged && sim.t < 1800) { sim.step(); const s = movingTo(sim); if (s) seen.add(sim.ap.phase); if (sim.ap.phase === 'dock') { n++; const b = sim.ap.goal!.mode === 'dock' ? sim.ap.goal!.berth : null; if (b && s === Math.sign((b.x - b.ox - sim.boat.x) * Math.cos(sim.boat.h) - (b.y - b.oy - sim.boat.y) * Math.sin(sim.boat.h))) ok++; } }
  assert.ok(seen.has('undock') && seen.has('dock'), [...seen].join()); assert.ok(n && ok / n > 0.9, `${ok} of ${n}`);
});
