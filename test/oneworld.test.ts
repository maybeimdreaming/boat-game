// Everybody in a room has the same world: the server runs it, and each game follows. Here two games hear of it late, and not equally late.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Follow } from '../src/sim/follow.ts';
import type { MateState } from '../src/sim/mates.ts';
import { Ear, OneWorld } from '../src/sim/oneworld.ts';
import { Police } from '../src/sim/police.ts';
import { DT, type Sim } from '../src/sim/sim.ts';
import type { Vessel } from '../src/sim/traffic.ts';
import { PACE, SHARED, act, reckon, type Act, type News, type Way } from '../src/sim/wire.ts';
import type { World } from '../src/sim/world.ts';

const world = loadWorld('foghorn');
interface Player { sim: Sim; follow: Follow; ear: Ear; id: number; late: number; acc: number }
/** A server and some games, all by one made-up clock. Each game hears the news `late` ms after it was sent, give or take a few. */
function room(lates: number[], w: World = world, much = 1) {
  const sea = new OneWorld(w, 4242, much), post: { at: number; go: () => void }[] = []; let now = 1000, n = 0, bytes = 0;
  const players: Player[] = lates.map((late, i) => { const sim = makeSim(w, { seed: 11 + i * 7, density: 0.3, weather: true, hazards: 0.3 }); sim.police = new Police(); sim.mates.on = true; sim.pace = PACE; return { sim, follow: new Follow(sim), ear: new Ear(), id: i + 1, late, acc: 0 }; });
  const state = (p: Player): MateState => { const b = p.sim.boat; return { id: p.id, name: `Boat${p.id}`, boat: p.sim.spec.id, x: b.x, y: b.y, z: b.heave, h: b.h, vx: b.vx, vy: b.vy, tied: !!p.sim.moored, lost: !!p.sim.over }; };
  const send = (late: number, go: () => void) => post.push({ at: now + late + ((n * 37) % 23), go });
  /** Real seconds, in pictures of 1/60 s. */
  const run = (sec: number, each?: () => void) => {
    for (const end = n + Math.round(sec * 60); n < end; n++) {
      now += 1000 / 60; each?.();
      for (let k = 0; k < post.length;) if (post[k].at <= now) post.splice(k, 1)[0].go(); else k++;
      for (const p of players) { p.acc += PACE / 60; if (p.follow.on) p.follow.aim(now); while (p.acc >= DT) { p.acc -= DT; p.sim.step(); } }
      if (n % 6) continue; sea.advance(0.1);
      for (const p of players) {
        const s = state(p), a = p.follow.act(p.id), sent = a && (JSON.parse(JSON.stringify(a)) as Act); send(p.late, () => { const ok = sent ? act(sent) : null; assert.ok(!sent || ok, `the server takes ${JSON.stringify(sent)}`); sea.pose(p.id, s, ok); });
        const text = JSON.stringify(sea.news(p.ear, p.id)); bytes += text.length; send(p.late, () => p.follow.hear(JSON.parse(text) as News, p.id, now));
      }
    }
  };
  return { sea, players, run, get bytes() { return bytes; }, get now() { return now; } };
}
const byId = (s: Sim) => new Map(s.traffic.list.map((v) => [v.id, v]));
/** The same boats in the same places, as near as the eye can tell: farther off from a player, a few metres do not show. */
function same(r: ReturnType<typeof room>) {
  const [a, b] = r.players.map((p) => byId(p.sim)), S = new Map(r.sea.traffic.list.filter((v) => v.x < 1e6).map((v) => [v.id + SHARED, v])); assert.ok(S.size > 100);
  assert.deepEqual([...a.keys()].sort(), [...S.keys()].sort()); assert.deepEqual([...b.keys()].sort(), [...S.keys()].sort());
  for (const [id, v] of S) for (const [i, q] of [a.get(id)!, b.get(id)!].entries()) {
    assert.equal(q.kind, v.kind); const p = r.players[i], late = Math.abs(p.follow.t - r.sea.t), d = Math.hypot(v.x - p.sim.boat.x, v.y - p.sim.boat.y), off = Math.hypot(q.x - v.x, q.y - v.y), ok = 1.5 + d * 0.004 + Math.hypot(v.vx, v.vy) * (late + 0.5);
    assert.ok(off < ok, `${v.kind} ${id} is ${off.toFixed(1)} m out at ${d.toFixed(0)} m, for ${p.late} ms`);
  }
}

test('two players see the same boats, bridges, weather, sea and time of day', () => {
  const r = room([30, 140]), [a, b] = r.players; r.run(3); same(r);
  for (let k = 0; k < 20; k++) { r.run(6); same(r); for (const p of r.players) for (const [i, d] of p.sim.bridges.list.entries()) { const s = r.sea.bridges.list[i]; if (s.t > 2) assert.equal(d.state, s.state); assert.ok(Math.abs(d.up - s.up) < 0.12); } }
  const lag = a.follow.t - b.follow.t; assert.ok(Math.abs(lag) < 0.9, `clocks ${lag}`); assert.ok(Math.abs(a.follow.hour - b.follow.hour) < 0.01); assert.ok(Math.abs(a.sim.swell - b.sim.swell) < 0.25, 'waves'); assert.equal(a.sim.tide, b.sim.tide);
  for (const [x, y] of [[0, 0], [2000, -1500], [-3000, 2500]]) { const p = a.sim.weather!.at(x, y), q = b.sim.weather!.at(x, y); for (const k of ['wx', 'wy', 'sea', 'rain', 'fog', 'cloud'] as const) assert.ok(Math.abs(p[k] - q[k]) < 0.1, `${k}: ${p[k]} and ${q[k]}`); }
  assert.ok(r.bytes / 2 / 123 < 14_000, `${Math.round(r.bytes / 2 / 123)} bytes a second for each player`);
});

/** Open water with room all round, and a boat lying there for somebody to hit. */
function target(r: ReturnType<typeof room>, kind: Vessel['kind'] = 'sailboat') {
  const v = r.sea.traffic.list.find((q) => q.kind === kind && !q.own && !q.dockPhase && world.clearance(q.x, q.y) > 200)!; assert.ok(v); return v;
}
const put = (p: Player, x: number, y: number, h: number, kn = 0) => { p.sim.moored = null; Object.assign(p.sim.boat, { x, y, h, vx: Math.sin(h) * kn * 0.514, vy: Math.cos(h) * kn * 0.514, r: 0 }); };

test('a boat that one player sinks goes down for everybody, and only the one who did it answers for it', () => {
  const r = room([40, 120]), [a, b] = r.players; r.run(2); const v = target(r), id = v.id + SHARED; put(b, v.x + 150, v.y, 0); r.run(1);
  let hits = 0; for (let k = 0; k < 14 && v.sunk === undefined; k++) { const q = byId(a.sim).get(id); if (!q) break; put(a, q.x - Math.cos(q.h) * 16, q.y + Math.sin(q.h) * 16, q.h + Math.PI / 2, 24); a.sim.body.hull = 1; for (const z of ['bow', 'port', 'starboard', 'stern', 'water'] as const) a.sim.body[z] = 0; const was = a.sim.stats.collisions; r.run(3); if (a.sim.stats.collisions > was) hits++; }
  assert.ok(hits > 0, 'she was hit'); assert.ok(v.body, 'and the server knows'); for (const p of r.players) { const q = byId(p.sim).get(id); if (q) assert.ok(Math.abs(q.body!.hull - v.body.hull) < 0.01, 'both see the damage'); }
  for (let k = 0; k < 60 && v.sunk === undefined; k++) r.run(5); assert.ok(v.sunk !== undefined, 'she goes down'); r.run(1);
  const said = (p: Player, type: string) => p.sim.events.filter((e) => e.type === type).length; assert.equal(said(a, 'sank'), 1); assert.equal(said(b, 'sank'), 0); assert.ok(a.sim.police!.heat > 5); assert.equal(b.sim.police!.heat, 0);
  const rafts = r.players.map((p) => p.sim.flotsam.list.filter((q) => q.k === 'raft')); assert.equal(rafts[0].length, 1); assert.equal(rafts[1].length, 1); assert.ok(Math.hypot(rafts[0][0].x - rafts[1][0].x, rafts[0][0].y - rafts[1][0].y) < 6, 'the raft is in the same place');
  r.run(30); for (const p of r.players) assert.ok(!byId(p.sim).has(id), 'and she is gone');
});
test('one player calls a drawbridge and it opens for both', () => {
  const r = room([20, 90]), [a, b] = r.players; r.run(2); const i = r.sea.bridges.list.findIndex((q) => q.matters && !q.d.every), d = r.sea.bridges.list[i]; assert.ok(d);
  put(a, d.x + d.nx * 200, d.y + d.ny * 200, 0); for (let k = 0; k < 90 && d.state !== 'shut'; k++) r.run(1); a.sim.horn(); for (let k = 0; k < 30 && d.up < 0.8; k++) r.run(0.5);
  assert.ok(['opening', 'open'].includes(d.state), d.state); for (const p of r.players) { const q = p.sim.bridges.list[i]; assert.equal(q.state, d.state); assert.ok(Math.abs(q.up - d.up) < 0.1); assert.ok(p.sim.bridges.list[i].gate); } assert.ok(b.sim.bridges.list[i].up > 0.5);
});
test('a patrol that is after one player is the same boat for the other, lights and all', () => {
  const r = room([30, 80]), [a, b] = r.players; r.run(2); const v = target(r, 'powerboat'); put(a, v.x + 60, v.y, 0); put(b, v.x - 60, v.y, 0); r.run(1); const law = a.sim.police!; law.surround(a.sim); assert.equal(law.claimed.length, 4); r.run(2);
  for (const u of law.claimed) { const q = byId(b.sim).get(u.id)!; assert.ok(Math.hypot(q.x - u.x, q.y - u.y) < 12, `${Math.hypot(q.x - u.x, q.y - u.y)}`); assert.ok(b.sim.police!.lit(q)); assert.equal(q.by, a.id); assert.ok(!law.units.some((k) => k === u && k.by)); }
  b.sim.police!.surround(b.sim); assert.ok(b.sim.police!.claimed.every((u) => !law.claimed.some((k) => k.id === u.id)), 'the other player gets different ones');
  law.clear(); b.sim.police!.clear(); r.run(4); for (const p of r.players) assert.ok(p.sim.police!.units.every((u) => !u.by), 'and they go back on their rounds'); same(r);
});
test('somebody who joins later finds the world as it is, and leaving gives back their own', () => {
  const r = room([30, 60]), [a, b] = r.players, own = b.sim.traffic.list.slice(), tide = b.sim.tide; r.run(20); const early = r.sea.t; b.follow.leave(); assert.deepEqual(own.filter((v) => !b.sim.traffic.list.includes(v)).length <= 2, true); assert.ok(b.sim.traffic.list.every((v) => v.id < SHARED)); assert.equal(b.sim.tide, tide); assert.equal(b.sim.shared, null); assert.equal(b.sim.weather!.led, false); assert.equal(b.sim.police!.led, false);
  for (let k = 0; k < 90; k++) b.sim.step(); b.ear = new Ear(); r.run(3); assert.ok(r.sea.t > early); assert.ok(b.follow.on && a.follow.on); same(r);
});
test('the boats that others steer mind every player, and a silent player is let go of', () => {
  const r = room([20, 20]); r.run(1); const v = target(r, 'powerboat'); assert.ok(v); put(r.players[1], v.x + Math.sin(v.h) * 55, v.y + Math.cos(v.h) * 55, 0); const at = r.players[1].sim.boat; let near = Infinity; r.run(14, () => { near = Math.min(near, Math.hypot(v.x - at.x, v.y - at.y)); }); assert.ok(near > 7, `passed at ${near}`);
  r.sea.pose(5, { id: 5, name: 'Gone', boat: 'yacht', x: 0, y: 0, z: 0, h: 0, vx: 0, vy: 0, tied: false, lost: false }, { hold: [[r.sea.police.units[0].id + SHARED, 0, 0, 0, 0, 0, 0, 0, 1]] }); r.sea.leave(5); r.run(1); same(r);
});
test('a turn is reckoned the same for any length of step, and nonsense from a player is refused', () => {
  const w: Way = [10, 20, 0.5, 8, 0.12, Math.sin(0.5) * 8, Math.cos(0.5) * 8], one = { x: 0, y: 0, h: 0, vx: 0, vy: 0 }; reckon(w, 6, one); let x = 10, y = 20, h = 0.5; for (let i = 0; i < 6000; i++) { h += 0.12 * 0.0005; x += Math.sin(h) * 8 * 0.001; y += Math.cos(h) * 8 * 0.001; h += 0.12 * 0.0005; }
  assert.ok(Math.hypot(one.x - x, one.y - y) < 0.02 && Math.abs(one.h - h) < 1e-6);
  for (const bad of [[], 'x', { bump: 1 }, { bump: [[1, 2]] }, { bump: [[1, 0, 0, 900, 0, 1, 0, 0, 0]] }, { bump: Array(9).fill([1, 0, 0, 0, 0, 1, 0, 0, 0]) }, { hold: [[1, 0, 0, 0, 999, 0, 0, 0, 0]] }]) assert.equal(act(bad), null);
});
