import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Cheats } from '../src/sim/cheats.ts';
import { sound } from '../src/sim/damage.ts';
import { boatById } from '../src/sim/boats.ts';
import * as THREE from 'three';
import { GunScene, Rounds } from '../src/render/gun.ts';
import type { Deck } from '../src/render/gun.ts';
import { AGAIN, BELT, Gunner, RATE, REACH, RELOAD, START, Truce, burst, choose, entry, riddle, share } from '../src/sim/gun.ts';
import type { Burst, Mark, Shot } from '../src/sim/gun.ts';
import { PACE, SHARED } from '../src/sim/wire.ts';
import { loadWorld } from './load.ts';
import { LINES, Room } from './rooms.ts';
import type { Line } from './rooms.ts';

const near = (a: number, b: number, by: number, text = '') => assert.ok(Math.abs(a - b) <= by, `${text} ${a} is not within ${by} of ${b}`);
const rng = (s: number) => () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
const w = loadWorld('foghorn');
/** Open water with nothing round it. */
const [X, Y] = (() => { let best = [0, 0], most = 0; for (let x = -8000; x < 8000; x += 200) for (let y = -8000; y < 8000; y += 200) { const c = Math.min(w.clearance(x, y), w.clearance(x + 400, y), w.clearance(x - 300, y)); if (c > most && w.depth(x, y) > 5) { most = c; best = [x, y]; } } return best; })();

test('the gun is for rooms only, and only once the page is open and the switch is on', () => {
  const c = new Cheats(); c.shared = true; c.pick('gun', true); assert.equal(c.now.gun, false); c.unlocked = true; assert.equal(c.now.gun, true);
  c.on = false; assert.equal(c.now.gun, false); c.on = true; c.pick('gun', false); assert.equal(c.now.gun, false);
});

test('what is no burst is turned away', () => {
  const ok = [1, 2, 0.5, 100, 2, 1, 3, 1]; assert.ok(burst(ok));
  for (const [i, v] of [[0, NaN], [1, 0], [1, 5], [1, 1.5], [2, 9], [3, -1], [3, 1e6], [4, -2], [4, 1.5], [5, 3], [5, -1], [6, 1e4], [7, Infinity], [0, '1']] as [number, unknown][]) { const q: unknown[] = [...ok]; q[i] = v; assert.equal(burst(q), null, `${i} ${v}`); }
  for (const q of [null, 7, 'x', {}, [], ok.slice(1), [...ok, 1]]) assert.equal(burst(q), null);
});

test('a line enters a hull where it should', () => {
  const v = { x: 0, y: 100, h: 0, len: 12, beam: 4 }, e = entry(v, 0, 0, 0)!; near(e.d, 94, 1e-9); near(e.ahead, -6, 1e-9); assert.equal(entry(v, 0, 0, 0.05), null); assert.equal(entry(v, 0, 0, Math.PI), null);
  const side = entry({ ...v, h: Math.PI / 2 }, 0, 0, 0.03)!; near(side.d, 98.2, 0.1); near(side.ahead, 2.95, 0.05); assert.ok(side.across > 1.5);
});

test('about ninety rounds sink a Solstice 41, and a tougher boat takes more', () => {
  const rounds = (scale: number) => { const b = sound(); let n = 0; while (b.hull > 0) { riddle(b, 2, 'port', scale); n += 2; } return n; };
  near(rounds(1), 91, 2); assert.ok(rounds(1 / boatById('launch').toughness) > 150); const light = rounds(1 / boatById('runabout').toughness); assert.ok(light < 84 && light > BELT * 1.4, 'never in one belt'); near(1 / share(boatById('yacht')), 91, 1);
});

test('nobody can be hit at a dock or just after setting out, and firing gives that up', () => {
  const t = new Truce(); t.see(1, true, false, 0); assert.ok(t.safe(1, 1e6)); t.see(1, false, false, 100); assert.ok(t.safe(1, 100 + START * PACE - 1)); assert.ok(!t.safe(1, 101 + START * PACE));
  t.see(1, false, true, 300); assert.ok(t.safe(1, 300)); t.see(1, true, false, 310); t.see(1, false, false, 320); assert.ok(t.safe(1, 320 + AGAIN * PACE - 1)); assert.ok(!t.safe(1, 321 + AGAIN * PACE));
  t.see(2, true, false, 0); t.fired(2); assert.ok(t.safe(2, 1), 'still tied up'); t.see(2, false, false, 5); t.fired(2); assert.ok(!t.safe(2, 6)); assert.ok(t.safe(3, 0), 'nobody knows her');
});

/** What everybody heard, and who is firing. */
interface Gun { g: Gunner; heard: Shot[]; fired: Burst[]; faults: string[]; want: boolean; pick: ((l: readonly Mark[]) => Mark | null) | null; at: number }
function arm(r: Room): Gun[] {
  const guns = r.seats.map((s, i): Gun => ({ g: new Gunner(s.sim, rng(91 + i * 7)), heard: [], fired: [], faults: [], want: false, pick: (l) => l.find((m) => m.captain) ?? null, at: r.now }));
  r.seats.forEach((s, i) => {
    const q = guns[i]; q.g.on = true; q.g.send = (b) => s.fleet.fire(b); q.g.shown = (b) => q.fired.push([...b]); q.g.sank = (n) => q.faults.push(n);
    s.fleet.onShot = (m) => { q.heard.push(m); q.g.settled(m, s.fleet.id); if (m[4 + 1] === s.fleet.id) s.sim.shot(m[0], m[6], m[7], m[8]); };
  });
  r.watch = (s) => { const q = guns[r.seats.indexOf(s)], dt = (r.now - q.at) / 1000; q.at = r.now; q.g.watch(); q.g.step(dt, q.want, q.pick?.(q.g.around()) ?? null, s.sim.boat.h); };
  return guns;
}
const pair = (lines: Line[], opts: Partial<ConstructorParameters<typeof Room>[1]> = {}, gap = 90) => {
  const r = new Room(w, { lines, ...opts }), guns = arm(r); r.run(1.5); lines.forEach((_, i) => r.put(i, X + i * gap, Y, 0)); r.run(START + 1.5); guns.forEach((g) => { g.heard.length = g.fired.length = 0; }); return { r, guns };
};
let now: () => number; before(() => { now = performance.now; }); after(() => { performance.now = now; });

for (const [name, line] of Object.entries(LINES)) test(`both captains count the same hits on a ${name} line, stalls and all`, () => {
  const { r, guns: [a, b] } = pair([line, line]), [p, q] = r.seats; a.want = true; r.run(2); q.stall(900); r.run(1.5); p.stall(900); r.run(2.5); a.want = false; r.run(3);
  assert.ok(a.heard.length > 15, `${a.heard.length} bursts`); assert.deepEqual(a.heard, b.heard); assert.equal(a.heard.length, a.fired.length, 'none lost');
  const said = a.fired.reduce((n, s) => n + s[5], 0), held = a.heard.reduce((n, s) => n + s[6], 0); assert.ok(said > 20 && held >= said * 0.97, `${held} of ${said} hits stood`);
  const was = sound(); for (const s of b.heard) if (s[5] === q.fleet.id) riddle(was, s[6], 'port', 1); near(q.sim.body.hull, was.hull, 1e-6, 'the damage is what both heard'); assert.equal(p.sim.body.hull, 1); assert.equal(q.sim.over, null); assert.deepEqual(p.closed.concat(q.closed), []); r.close();
});

test('a captain who is fired on long enough goes down, by the usual card, and it counts against the shooter once', () => {
  const { r, guns: [a, b] } = pair([LINES.near, LINES.near]), q = r.seats[1]; a.want = true; for (let i = 0; i < 40 && !q.sim.over; i++) r.run(1); assert.ok(q.sim.over, 'still afloat'); assert.equal(q.sim.over!.kind, 'sunk'); assert.equal(q.sim.over!.by, r.seats[0].fleet.name); assert.equal(q.sim.over!.fault, false); assert.match(q.sim.over!.detail, /after being shot at by SkipperA/);
  r.run(4); assert.deepEqual(a.faults, [q.fleet.name]); assert.deepEqual(b.faults, []); const n = a.heard.length; r.run(2); assert.ok(a.heard.slice(n).every((s) => s[6] === 0), 'nobody hits a wreck');
  // Back at a dock she is safe, and for a good while after she leaves it.
  q.sim.restart(true); r.run(2); assert.ok(q.sim.moored); r.put(1, X + 90, Y, 0); q.sim.castOff(); r.run(3); const hull = q.sim.body.hull; r.run(AGAIN - 8); assert.equal(q.sim.body.hull, hull); assert.equal(a.g.truce.safe(q.fleet.id, r.seats[0].sim.mates.clock.t), true);
  r.run(18); assert.ok(q.sim.body.hull < hull, 'and then she can be hit again'); r.close();
});

test('who shoots back gives up the head start', () => {
  const r = new Room(w, { lines: [LINES.home, LINES.home] }), [a, b] = arm(r); r.run(1.5); r.put(0, X, Y, 0); r.run(START + 1.5); r.put(1, X + 90, Y, 0); a.want = true; r.run(3); assert.equal(r.seats[1].sim.body.hull, 1); assert.equal(a.g.hold, 'safe'); b.want = true; r.run(3); assert.ok(r.seats[1].sim.body.hull < 1); assert.ok(r.seats[0].sim.body.hull < 1); r.close();
});

test('a belt runs out, and the next one takes a moment', () => {
  const { r, guns: [a] } = pair([LINES.home, LINES.home]); r.seats[1].sim.harm = 0; a.want = true; r.run(BELT / RATE + 0.5); const n = a.fired.reduce((s, b) => s + b[1], 0); assert.equal(n, BELT); assert.ok(a.g.reload > 0); r.run(RELOAD - 1); assert.equal(a.fired.reduce((s, b) => s + b[1], 0), BELT); r.run(2); assert.ok(a.fired.reduce((s, b) => s + b[1], 0) > BELT); r.close();
});

test('the server believes no more than the gun can do', () => {
  const { r, guns: [a, b] } = pair([LINES.home, LINES.home, LINES.home]), [p, q, o] = r.seats, t = () => p.sim.mates.clock.t, way = Math.PI / 2, at = (d: number) => r.put(1, X + d, Y, 0);
  const total = () => a.heard.reduce((n, s) => n + s[6], 0), fire = (...x: Burst) => { a.g.on = false; p.fleet.fire(x); r.run(0.3); };
  for (let i = 0; i < 100; i++) p.fleet.fire([t(), 4, way, 90, q.fleet.id, 4, 0, 0]); r.run(0.3); assert.ok(a.heard.reduce((n, s) => n + s[2], 0) <= 12, 'a hundred bursts at once'); assert.ok(total() > 0);
  const sent = a.heard.length; r.run(12); let from = total(); fire(t(), 2, -way, 90, q.fleet.id, 2, 0, 0); assert.equal(total(), from, 'the other way'); assert.ok(a.heard.length > sent);
  fire(t(), 2, way, 90, p.fleet.id, 2, 0, 0); assert.equal(total(), from, 'at herself'); fire(t(), 2, way, 90, 7, 2, 0, 0); assert.equal(total(), from, 'at nobody'); fire(t(), 2, way, 90, SHARED + 5, 2, 0, 0); assert.equal(total(), from, 'at no vessel');
  at(REACH + 60); r.run(1); fire(t(), 2, way, 300, q.fleet.id, 2, 0, 0); assert.equal(total(), from, 'too far off'); at(90); r.run(START + 1); fire(t(), 2, way, 90, q.fleet.id, 2, 300, 50); from = total(); assert.ok(Math.abs(a.heard.at(-1)![7]) <= 6.3 && Math.abs(a.heard.at(-1)![8]) <= 2.1, 'somewhere on her');
  const n = a.heard.length; fire(t() - 100, 2, way, 90, q.fleet.id, 2, 0, 0); fire(t() + 50, 2, way, 90, q.fleet.id, 2, 0, 0); assert.equal(a.heard.length, n, 'neither long ago nor yet to come');
  q.sim.moored = q.sim.home; r.run(0.5); fire(t(), 2, way, 90, q.fleet.id, 2, 0, 0); assert.equal(total(), from, 'tied up'); q.sim.moored = null;
  p.sim.moored = p.sim.home; r.run(0.5); const m = a.heard.length; fire(t(), 2, way, 90, q.fleet.id, 2, 0, 0); assert.equal(a.heard.length, m, 'not from a dock'); assert.deepEqual(a.heard, b.heard);
  (o.fleet as unknown as { socket: WebSocket }).socket.send('{"gun":[1,2]}'); r.run(0.3); assert.deepEqual(o.closed, ['1008 Invalid shot']); assert.deepEqual(p.closed, []); r.close();
});

test('rounds stop at the shore, and nobody fires towards people', () => {
  const r = new Room(w, { lines: [LINES.home, LINES.home], world: true }), [a] = arm(r), { sim } = r.seats[0]; r.run(1); let spot: [number, number, number] | null = null;
  for (let x = -6000; x < 6000 && !spot; x += 100) for (let y = -6000; y < 6000; y += 100) if (w.clearance(x, y) > 60 && w.clearance(x, y) < 90 && w.depth(x, y) > 3) { for (let h = 0; h < 6.28; h += 0.3) if (w.height(x + Math.sin(h) * 130, y + Math.cos(h) * 130) > 2) { spot = [x, y, h]; break; } if (spot) break; }
  const [x, y, h] = spot!; r.put(0, x, y, h); a.pick = null; a.want = true; r.run(3); assert.ok(a.fired.length > 5); for (const q of a.fired) { const [gx, gy] = a.g.at; assert.ok(w.height(gx + Math.sin(q[2]) * q[3], gy + Math.cos(q[2]) * q[3]) < 1.5, `ashore after ${q[3]} m`); }
  // Somebody in a kayak paddles into the line.
  const v = sim.traffic.list.find((q) => q.id >= SHARED)!, was = { ...v }, paddle = (d: number, off: number) => { r.watch = null; for (let i = 0; i < 30; i++) { Object.assign(v, { kind: 'kayak', x: sim.boat.x + Math.sin(h) * d + Math.cos(h) * off, y: sim.boat.y + Math.cos(h) * d - Math.sin(h) * off, len: 4, beam: 1 }); a.g.step(0.05, true, null, h); } };
  paddle(40, 0); assert.equal(a.g.hold, 'people'); assert.equal(a.g.firing, false); paddle(40, 8); assert.equal(a.g.hold, 'people', 'nor close by'); paddle(40, 60); assert.equal(a.g.hold, ''); assert.ok(a.g.firing); Object.assign(v, was); r.close();
});

test('other boats can be sunk, everybody sees it, and it is the shooter\u2019s doing', () => {
  const r = new Room(w, { lines: [LINES.near, LINES.near], world: true }), [a, b] = arm(r), [p, q] = r.seats; r.run(1.5); const sea = [...r.hub.seas.values()][0].world;
  const v = sea.traffic.list.find((u) => u.kind === 'powerboat' && !u.dockPhase && w.clearance(u.x, u.y) > 120)!; assert.ok(v); const id = v.id + SHARED; a.pick = (l) => l.find((m) => m.to === id) ?? null; b.pick = null;
  const hover = () => { for (const i of r.seats.keys()) r.put(i, v.x - 70 - i * 25, v.y, 0); }; a.want = true; for (let i = 0; i < 60 && v.sunk === undefined; i++) { hover(); r.run(0.5); } assert.ok(v.sunk !== undefined, 'still afloat'); r.run(1);
  const seen = (s: typeof p) => s.sim.traffic.list.find((u) => u.id === id); assert.ok(seen(q)?.sunk !== undefined && seen(p)?.sunk !== undefined); assert.ok(p.sim.events.some((e) => e.type === 'sank')); assert.ok(!q.sim.events.some((e) => e.type === 'sank')); assert.deepEqual(a.heard, b.heard); r.close();
});

test('two boats at speed, turning, on uneven lines: what the shooter sees is what counts', () => {
  const { r, guns: [a, b] } = pair([LINES.far, LINES.poor]), [p, q] = r.seats; r.put(0, X - 150, Y, Math.PI / 2, 9); r.put(1, X, Y, Math.PI / 2, 9);
  p.hands = (s) => { s.manual.throttle = 1; }; q.hands = (s) => { s.manual.throttle = 1; s.manual.rudder = Math.sin(r.now / 900) * 0.5; }; r.run(1); a.want = true; r.run(5); a.want = false; r.run(2);
  const said = a.fired.reduce((n, s) => n + s[5], 0), held = a.heard.reduce((n, s) => n + s[6], 0), shots = a.fired.reduce((n, s) => n + s[1], 0); assert.ok(shots > 30, `${shots} rounds`); assert.ok(said > shots * 0.1 && said < shots, `${said} of ${shots} landed`); assert.ok(held >= said * 0.9, `${held} of ${said} stood`); assert.deepEqual(a.heard, b.heard); r.close();
});

test('eight captains all firing at each other: everybody hears the same, and nobody is thrown out', () => {
  const kinds = Object.values(LINES), { r, guns } = pair(Array.from({ length: 8 }, (_, i) => kinds[i % 4]), {}, 30); guns.forEach((g) => { g.want = true; }); r.run(6); guns.forEach((g) => { g.want = false; }); r.run(3);
  const key = (l: Shot[]) => l.map((s) => s.join()).sort(); assert.ok(guns[0].heard.length > 100); for (const g of guns) assert.deepEqual(key(g.heard), key(guns[0].heard)); for (const s of r.seats) assert.deepEqual(s.closed, []); r.close();
});

test('the mark goes to who is nearest the middle, keeps to them, and prefers captains', () => {
  const m = (to: number, captain = true, hold: Mark['hold'] = '') => ({ to, captain, hold, d: 100 }) as Mark, at = new Map([[1, 500], [2, 560], [3, 505]]), where = (q: Mark) => [at.get(q.to)!, 300] as const, pick = (l: Mark[], was = 0, px = 530, pointed = false) => choose(l, where, px, 300, 1000, pointed, was)?.to;
  assert.equal(pick([m(1), m(2)], 1), 1); assert.equal(pick([m(1), m(2)], 2), 2); assert.equal(pick([m(1), m(2)], 0, 560, true), 2); assert.equal(pick([m(3, false), m(2)]), 2); assert.equal(pick([m(3, false)]), 3); assert.equal(pick([m(0, false)]), undefined); at.set(1, 950); assert.equal(pick([m(1)]), undefined);
});

test('rounds are drawn from the gun to the hull wherever she has got to, and nothing is drawn while nobody fires', () => {
  const s = new GunScene(), all = s.sample().children, [glow, wet] = all as unknown as THREE.InstancedMesh[], rounds = new Rounds(), none = new Map<number, Deck & { way: number }>(), landed: [number, number][] = []; rounds.onHit = (x, y) => landed.push([x, y]); s.update(rounds, none, 1); assert.ok(all.every((o) => !o.visible), 'nothing to see');
  const me: Deck = { boat: 'yacht', x: 0, y: 0, z: 0, h: 0 }, her = { x: 0, y: 200, h: 0, z: 0 }; rounds.fire(1, [0, 2, 0, 196, 2, 1, -6, 0]); const step = () => { her.x += 0.6; rounds.step(1 / 60, () => me, () => her); s.update(rounds, new Map([[1, { ...me, way: 0 }]]), 1); };
  step(); assert.ok(glow.visible && glow.count >= 2); assert.ok(all.some((o) => (o as THREE.Group).isGroup && o.visible), 'the gun is out'); for (let i = 0; i < 120; i++) step(); assert.equal(landed.length, 1); near(landed[0][1], 194, 0.01); assert.ok(landed[0][0] > 5 && landed[0][0] < 12); assert.equal(rounds.live, 0); assert.ok(!glow.visible && !wet.visible);
  for (let i = 0; i < 400; i++) { rounds.fire(1, [0, 4, 0, 100, 0, 0, 0, 0]); rounds.step(1 / 60, () => me, () => null); s.update(rounds, none, 1); assert.ok(rounds.live <= 160 && glow.count + wet.count <= 160 && rounds.live >= 0); } for (let i = 0; i < 200; i++) rounds.step(1 / 60, () => me, () => null); assert.equal(rounds.live, 0);
});
