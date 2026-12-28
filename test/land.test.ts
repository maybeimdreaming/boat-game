// Driving on land: up the shore, along the roads, over the bridges and back in, in every boat and every place.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Cars } from '../src/render/cars.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { Shore, rideOf } from '../src/sim/shore.ts';
import { legs, standing } from '../src/sim/fixtures.ts';
import type { Stem } from '../src/sim/shore.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { World } from '../src/sim/world.ts';
import { loadWorld, makeSim } from './load.ts';

const IDS = ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor'], BOATS = ['runabout', 'yacht', 'catamaran', 'launch'] as const;
const town = (id: string) => { const raw = readFileSync(new URL(`../public/data/${id}-city.bin`, import.meta.url)); return unpackCity(new Uint8Array(raw[0] === 0x1f ? gunzipSync(raw) : raw)); };
/** Open water with an easy beach straight ahead, clear of docks and buildings. */
function beaches(w: World, land: Shore, many: number): [number, number, number][] {
  const out: [number, number, number][] = []; let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 60000 && out.length < many; k++) { const x = (rnd() * 1.8 - 0.9) * w.halfX, y = (rnd() * 1.8 - 0.9) * w.halfY, h = rnd() * 6.283, s = Math.sin(h), c = Math.cos(h); if (!(w.clearance(x, y) > 20) || !w.reachable(x, y)) continue; let dry = 0, ok = true, was = -9; for (let r = 0; r < 170 && ok && dry < 9; r += 6) { const X = x + s * r, Y = y + c * r, z = w.height(X, Y); if (w.structDist(X, Y, 16) < 14 || land.near(X, Y, 9).size || (z > -2 && z - was > 2.4 && was > -5)) ok = false; if (z > 0.5) dry++; else if (dry) ok = false; was = z; } if (ok && dry >= 9) out.push([x, y, h]); }
  return out;
}
const put = (s: Sim, x: number, y: number, h: number, z = 0) => { s.castOff(); Object.assign(s.boat, { x, y, h, heave: z, vx: 0, vy: 0, r: 0 }); };
const go = (s: Sim, seconds: number, throttle: number, rudder = 0) => { for (let i = 0; i < seconds * 30; i++) { s.manual = { throttle, rudder, sway: 0, yaw: 0 }; s.step(); } };

for (const id of IDS) {
  const w = loadWorld(id), land = new Shore(w, town(id));
  test(`${id}: every boat drives up a beach, unhurt, and back into the water`, () => {
    const B = beaches(w, land, 4); assert.equal(B.length, 4); BOATS.forEach((boat, i) => {
      const s = makeSim(w, { boat, density: 0, seed: 3 }); s.setLand(land); put(s, ...B[i]); let up = false; for (let t = 0; t < 60 && !up; t++) { go(s, 1, 0.8); up = s.ashore && s.boat.heave > rideOf(s.spec) + 0.4; } assert.ok(up, `${boat} got ashore`); assert.equal(s.wheels.down, 1); assert.equal(s.body.hull, 1); assert.ok(!s.over);
      const [x, y] = s.afloatAt; assert.ok(w.depth(x, y) > 0.5, 'her last place afloat is water'); if (s.engage()) { assert.ok(s.ap.goal?.mode === 'hold' && s.ap.goal.road && s.ap.goal.roam, 'with nowhere to go she takes the nearest road'); s.disengage(); }
      go(s, 4, 0); assert.ok(Math.hypot(s.boat.vx, s.boat.vy) < 1.5, `${boat} stands still`); for (let t = 0; t < 120 && s.ashore; t++) go(s, 1, -0.6); assert.ok(!s.ashore, `${boat} got back afloat`); go(s, 5, 0); assert.ok(Math.abs(s.boat.heave) < 1.5 && !s.over);
    });
  });
  test(`${id}: she stays on top of every road and bridge, and buildings are solid`, () => {
    const s = makeSim(w, { boat: 'runabout', density: 0, seed: 3 }); s.setLand(land); let far = 0, stood = 0;
    for (const r of w.meta.roads!) for (let i = 0; i + 1 < r.h!.length; i += 6) { const x = (r.p[2 * i] + r.p[2 * i + 2]) / 2, y = (r.p[2 * i + 1] + r.p[2 * i + 3]) / 2, z = (r.h![i] + r.h![i + 1]) / 2, g = land.ground(x, y, z + 0.4); assert.ok(g.paved && g.z > z - 0.05 && g.z < z + 1.6, `${r.n} at ${x | 0}, ${y | 0}: ${g.z.toFixed(1)} for ${z.toFixed(1)}`); }
    for (const r of w.meta.roads!) { if (r.gate !== undefined || r.h!.length < 6) continue; const i = r.h!.length >> 1, h = Math.atan2(r.p[2 * i + 2] - r.p[2 * i], r.p[2 * i + 3] - r.p[2 * i + 1]), z = r.h![i]; put(s, r.p[2 * i], r.p[2 * i + 1], (h + 2 * Math.PI) % (2 * Math.PI), z + rideOf(s.spec) + 0.2); go(s, 1.5, 0.6); stood++; if (Math.abs(s.boat.heave - rideOf(s.spec) - z) > 4) far++; } assert.ok(stood > 10); assert.equal(far, 0, 'none fell through');
    let hit = 0; for (const b of land.blocks) { if (hit >= 12) break; if (b.r > 40 || b.r < 6) continue; const d = b.r + 16, x = b.x - d; if (w.height(x, b.y) < 1.5 || Math.abs(w.height(x, b.y) - b.base) > 1 || land.near(x, b.y, 11).size || [...land.near(b.x, b.y, d)].length > 1 || [...w.near(x, b.y, d)].length || b.top - b.base < 5) continue; put(s, x, b.y, Math.PI / 2, w.height(x, b.y) + rideOf(s.spec)); let far = 0; for (let t = 0; t < 180; t++) { s.manual = { throttle: 1, rudder: 0, sway: 0, yaw: 0 }; s.step(); if (land.inside(s.boat.x, s.boat.y, s.boat.heave)) far++; } assert.equal(far, 0, `through the wall at ${b.x | 0}, ${b.y | 0}`); hit++; } assert.ok(hit >= 3, `${hit} walls tried`); assert.equal(s.body.hull, 1);
  });
}

test('with it off a beach is still a beach, and turning it off ashore puts her back in the water', () => {
  const w = loadWorld('foghorn'), land = new Shore(w, town('foghorn')), [B] = beaches(w, land, 1), s = makeSim(w, { boat: 'yacht', density: 0, seed: 3 }); put(s, ...B); go(s, 60, 0.8); assert.ok(!s.ashore && s.wheels.down === 0); assert.ok(w.height(s.boat.x, s.boat.y) < 0.5, 'she stopped at the shore');
  const q = makeSim(w, { boat: 'yacht', density: 0, seed: 3 }); q.setLand(land); put(q, ...B); for (let t = 0; t < 60 && !q.ashore; t++) go(q, 1, 0.8); go(q, 3, 0.8); assert.ok(q.ashore); assert.ok(q.setLand(null)); assert.ok(!q.ashore && w.depth(q.boat.x, q.boat.y) > 0.5); go(q, 5, 0); assert.ok(!q.over && q.body.hull === 1);
});

test('cars stop for her, and get shoved aside if she runs into them', () => {
  const w = loadWorld('empire-harbor'), cars = new Cars(w.meta.roads!, w.halfX, w.halfY, 160, 1500), down = () => true, R = w.meta.roads!.find((q) => q.half > 9 && q.gate === undefined)!, m = R.h!.length & ~1; for (let i = 0; i < 900; i++) cars.step(1 / 30, R.p[m], R.p[m + 1], down);
  const r = cars.list.filter((c) => 'edge' in c.on && c.v > 6 && c.on.len - c.s > 90)[0]; assert.ok(r); const f = Math.hypot(r.dx, r.dy), x = r.x + (r.dx / f) * 45, y = r.y + (r.dy / f) * 45, floor = (_x: number, _y: number, h: number) => h;
  cars.block = { x, y, h: r.h + r.dh * 45, long: 5, wide: 2.4, s: r.dy / f, c: -r.dx / f, vx: 0, vy: 0, floor }; for (let i = 0; i < 600; i++) { cars.step(1 / 30, x, y, down); if (i > 30) for (const c of cars.list) assert.ok(Math.hypot(c.x - x, c.y - y) > 2.4 || Math.abs(c.h - cars.block.h) > 3, 'a car drove into her'); } assert.ok(cars.list.some((c) => c.v < 0.3 && Math.hypot(c.x - x, c.y - y) < 30), 'somebody is waiting');
  const c = cars.list.find((q) => Math.hypot(q.x - x, q.y - y) < 30 && q.v < 0.3)!; cars.block = { ...cars.block, x: c.x, y: c.y, h: c.h, vx: 12, vy: 0 }; assert.ok(cars.step(1 / 30, x, y, down) > 5); assert.ok(cars.loose.length); assert.ok(!cars.list.includes(c)); cars.block = null; for (let i = 0; i < 400; i++) cars.step(1 / 30, x, y, down); assert.ok(cars.loose.every((q) => Math.hypot(q.vx, q.vy) < 0.1 && Number.isFinite(q.x)), 'they come to rest');
});

test('every tree and lamp post goes over when she drives into it, whatever its size, and from a crawl too', () => {
  const w = loadWorld('empire-harbor'), land = new Shore(w, null), r = w.meta.roads!.filter((q) => q.half > 9 && q.gate === undefined && !q.own).sort((a, b) => b.p.length - a.p.length)[0], i = r.h!.length >> 1, h = Math.atan2(r.p[2 * i + 2] - r.p[2 * i], r.p[2 * i + 3] - r.p[2 * i + 1]), at = [r.p[2 * i], r.p[2 * i + 1]];
  for (const [tall, d] of [[8, 18], [30, 18], [30, 7.5]]) for (const boat of ['runabout', 'yacht', 'catamaran', 'launch'] as const) {
    const s = makeSim(w, { boat, density: 0, seed: 3 }); s.setLand(land); const z = land.ground(at[0], at[1], r.h![i] + 0.5).z, tree: Stem = { x: at[0] + Math.sin(h) * d, y: at[1] + Math.cos(h) * d, base: z, r: tall / 30, h: tall, what: 'a tree', fell: null }; land.stems = () => [tree];
    put(s, at[0], at[1], (h + 2 * Math.PI) % (2 * Math.PI), z + rideOf(s.spec)); let snaps = 0, hits = 0; for (let t = 0; t < 4 * 30; t++) { s.manual = { throttle: 1, rudder: 0, sway: 0, yaw: 0 }; s.step(); snaps += s.events.filter((e) => e.type === 'snap').length; hits += s.events.filter((e) => e.type === 'collision').length; s.events.length = 0; }
    const gone = (s.boat.x - at[0]) * Math.sin(h) + (s.boat.y - at[1]) * Math.cos(h); assert.equal(snaps, 1); assert.equal(hits, 0); assert.ok(gone > d + 5, `${boat} got ${gone.toFixed(1)} m`); assert.ok(tree.fell![0] * Math.sin(h) + tree.fell![1] * Math.cos(h) > 0.9, 'it falls the way she was going'); assert.equal(s.body.hull, 1);
  }
  land.stems = null;
});

for (const id of IDS) test(`${id}: bridge railings hold her, and no tower or landmark stands on a road`, () => {
  const w = loadWorld(id), land = new Shore(w, null); let tried = 0;
  const all = [...w.meta.spans!.filter((s) => !s.cut).map((s) => ({ n: s.n, p: s.p })), ...w.meta.bridges.map((b) => ({ n: b.n, p: b.deck.flat() }))];
  for (const [n, q] of all.entries()) {
    const i = Math.max(0, ((q.p.length / 3) >> 1) - 1), dx = q.p[3 * i + 3] - q.p[3 * i], dy = q.p[3 * i + 4] - q.p[3 * i + 1], z = (q.p[3 * i + 2] + q.p[3 * i + 5]) / 2, x = q.p[3 * i] + dx / 2, y = q.p[3 * i + 1] + dy / 2, L = Math.hypot(dx, dy); if (!L || z - w.height(x, y) < 3) continue; // somewhere to fall
    const s = makeSim(w, { boat: BOATS[n % 4], density: 0, seed: 3 }), side = n & 1 ? 1 : -1, h = (Math.atan2(dx, dy) + side * 0.8 + 2 * Math.PI) % (2 * Math.PI); s.setLand(land); put(s, x, y, h, z + rideOf(s.spec) + 0.2); Object.assign(s.boat, { vx: 14 * Math.sin(h), vy: 14 * Math.cos(h) }); let hits = 0;
    for (let t = 0; t < 60; t++) { s.manual = { throttle: 1, rudder: 0, sway: 0, yaw: 0 }; s.step(); hits += s.events.filter((e) => e.type === 'collision').length; s.events.length = 0; } assert.ok(s.wheels.on && s.boat.heave - rideOf(s.spec) > z - 2.5, `${BOATS[n % 4]} went through the railing of ${q.n}`); assert.ok(hits > 0, `she never met the railing of ${q.n}`); assert.equal(s.body.hull, 1); tried++;
  } assert.ok(tried >= 3, `${tried} bridges tried`);
  const solid = [...w.meta.sights!.flatMap((s) => standing(s).map((q) => ({ p: q.p, what: q.what }))), ...legs(w).map((q) => ({ p: q.p, what: 'a bridge tower' }))]; assert.ok(solid.length > 5);
  for (const b of solid) for (let i = 0; i < b.p.length; i += 2) { const j = (i + 2) % b.p.length, n = Math.ceil(Math.hypot(b.p[j] - b.p[i], b.p[j + 1] - b.p[i + 1]) / 2); for (let k = 0; k < n; k++) { const x = b.p[i] + ((b.p[j] - b.p[i]) * k) / n, y = b.p[i + 1] + ((b.p[j + 1] - b.p[i + 1]) * k) / n; for (const r of w.meta.roads!) for (let m = 0; m + 1 < r.h!.length; m++) { if (Math.abs(r.p[2 * m] - x) > 2000 || Math.abs(r.p[2 * m + 1] - y) > 2000) continue; const ax = r.p[2 * m], ay = r.p[2 * m + 1], ex = r.p[2 * m + 2] - ax, ey = r.p[2 * m + 3] - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1))); assert.ok(Math.hypot(ax + ex * t - x, ay + ey * t - y) > r.half - 1, `${b.what} stands on ${r.n} at ${x | 0}, ${y | 0}`); } } }
});

test('she cannot slip off the corners where a great bridge narrows to the road that goes on from it', () => {
  let tried = 0; for (const id of IDS) { const w = loadWorld(id), land = new Shore(w, null);
    for (const [n, b] of w.meta.bridges.entries()) for (const last of [false, true]) for (const side of [-1, 1]) {
      const d = last ? [...b.deck].reverse() : b.deck, [ex, ey, ez] = d[0]; if (ez - w.height(ex, ey) < 4) continue; const l = Math.hypot(ex - d[1][0], ey - d[1][1]), sh = (ex - d[1][0]) / l, ch = (ey - d[1][1]) / l, s = makeSim(w, { boat: BOATS[(n + tried) % 4], density: 0, seed: 3 }); s.setLand(land);
      const o = side * (b.w / 2 - s.spec.beam / 2 - 1), z = ez + ((d[1][2] - ez) * 45) / l, h = (Math.atan2(sh, ch) + 2 * Math.PI) % (2 * Math.PI); put(s, ex - sh * 45 + ch * o, ey - ch * 45 - sh * o, h, z + rideOf(s.spec) + 0.2); s.boat.vx = sh * 14; s.boat.vy = ch * 14;
      for (let t = 0; t < 120; t++) { s.manual = { throttle: 0.7, rudder: 0, sway: 0, yaw: 0 }; s.step(); if ((s.boat.x - ex) * sh + (s.boat.y - ey) * ch > 8) break; } assert.ok(s.wheels.on && s.boat.heave - rideOf(s.spec) > ez - 2.5, `${s.spec.id} fell off the end of ${b.n}`); tried++;
    } } assert.ok(tried > 20, `${tried} corners tried`);
});
