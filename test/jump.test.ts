// Jumping: how high for how long a press, coming down, what is in the way, and everybody in a room seeing the same of it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { brief, position, unfold, type Captain } from '../src/fleet.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { BOATS, type BoatId } from '../src/sim/boats.ts';
import { Cheats, NORMAL } from '../src/sim/cheats.ts';
import { hullToHull, outline, reachOf, solidsNear } from '../src/sim/contact.ts';
import { LEAP, heightFor, roofsOf } from '../src/sim/jump.ts';
import { type MateState } from '../src/sim/mates.ts';
import { Referee } from '../src/sim/referee.ts';
import { Shore, rideOf } from '../src/sim/shore.ts';
import { DT, type Sim } from '../src/sim/sim.ts';
import { stations } from '../src/sim/stations.ts';
import { vessel, type Kind } from '../src/sim/traffic.ts';
import { wrap, type World } from '../src/sim/world.ts';
import { loadWorld, makeSim } from './load.ts';
import { Room, type Line } from './rooms.ts';

const world = loadWorld(), raw = fs.readFileSync(new URL('../public/data/foghorn-city.bin', import.meta.url)), land = new Shore(world, unpackCity(new Uint8Array(raw[0] === 0x1f ? gunzipSync(raw) : raw)));
const DEEP = (w: World): [number, number] => { for (let x = 0; x < 6000; x += 100) for (let y = -2000; y < 6000; y += 100) if (w.depth(x, y) > 10 && w.clearance(x, y) > 240 && !solidsNear(w, x, y, 260).length) return [x, y]; throw new Error('no open water'); };
const [X, Y] = DEEP(world);
/** A boat that may jump, under way on open water or wherever she is put. `pace` is how many seconds of the sim pass in one of the player's. */
function boat(o: { id?: BoatId; x?: number; y?: number; h?: number; v?: number; pace?: number; wheels?: boolean; w?: World; shore?: Shore } = {}): Sim {
  const s = makeSim(o.w ?? world, { boat: o.id ?? 'yacht', density: 0, seed: 2, wind: 2 }), h = o.h ?? 0, v = o.v ?? 0; s.castOff(); s.pace = o.pace ?? 1; s.jump.on = true; s.jump.land = o.shore ?? land; if (o.wheels) s.setLand(o.shore ?? land);
  Object.assign(s.boat, { x: o.x ?? X, y: o.y ?? Y, h: wrap(h + 2 * Math.PI), vx: Math.sin(h) * v, vy: Math.cos(h) * v }); return s;
}
const go = (s: Sim, sec: number, each: (s: Sim) => void = () => {}) => { for (let t = 0; t < sec; t += DT / s.pace) { s.step(); each(s); } };
/** Holds the button for so long, and carries on until she is down. Times are the player's. */
function leap(s: Sim, hold: number, each: (s: Sim) => void = () => {}) {
  const z = s.boat.heave; let t = 0, top = z; s.jump.held = true; do { s.step(); t += DT / s.pace; if (t >= hold) s.jump.held = false; top = Math.max(top, s.boat.heave); each(s); } while (s.jump.up && t < 9); s.jump.held = false; return { top: top - z, air: t };
}
const has = (s: Sim, type: string, msg = '') => s.events.some((e) => e.type === type && e.msg.includes(msg));

test('the longer it is held the higher she goes, up to a limit, in every boat and at any pace', () => {
  for (const { id } of BOATS) for (const pace of [1, 3, 5]) {
    let was = 0; for (const hold of [0.03, 0.2, 0.45, 0.7, LEAP.most]) { const { top, air } = leap(boat({ id, pace, v: 10 }), hold); assert.ok(top > was + 0.5, `${id}, ${hold} s: ${top}`); assert.ok(Math.abs(top - heightFor(hold)) < 0.9, `${id} ${pace}x ${hold} s: ${top} for ${heightFor(hold)}`); assert.ok(air > 1 && air < 4, `${air} s in the air`); was = top; }
    assert.ok(Math.abs(leap(boat({ id, pace }), 5).top - was) < 0.7, 'no more after that');
  }
  assert.ok(heightFor(0.05) > 1.9 && heightFor(0.05) < 2.6); assert.ok(heightFor(9) > 12 && heightFor(9) < 13.5);
});
test('in the air she keeps her speed and her spin, and neither the motors nor the rudder do anything', () => {
  const a = boat({ v: 9 }), b = boat({ v: 9 }); for (const s of [a, b]) { s.boat.r = 0.3; s.jump.held = true; } for (let i = 0; i < 60; i++) { a.manual = { throttle: 1, rudder: 1, sway: 1, yaw: 1 }; a.step(); b.step(); } assert.ok(a.jump.up && b.jump.up && a.lifted); assert.ok(a.perch(10) > 4 && a.perch(10) < 6, 'the camera goes half the way'); 
  assert.ok(Math.abs(Math.hypot(a.boat.vx, a.boat.vy) - 9) < 0.3); assert.ok(Math.hypot(a.boat.x - b.boat.x, a.boat.y - b.boat.y) < 0.1); assert.ok(Math.abs(a.boat.h - b.boat.h) < 0.01 && a.boat.h > 0.2, 'she goes on turning'); assert.equal(a.boat.wet.some((v) => v > 0), false);
});
test('she plunges, bobs up and settles, the harder the higher, and water costs her nothing', () => {
  let was = 0.5; for (const hold of [0.05, 0.4, 1]) for (const pace of [1, 4]) {
    const s = boat({ pace }); leap(s, hold); const fell = s.events.find((e) => e.type === 'splash')!; assert.ok(fell.hit!.kn > 2); let deep = 9, high = -9; go(s, 1.5, () => { deep = Math.min(deep, s.boat.heave); }); go(s, 2, () => { high = Math.max(high, Math.abs(s.boat.heave)); });
    assert.ok(deep < -0.15 && deep > -2, `${hold} s at ${pace}: ${deep}`); assert.ok(high < 0.9, `settled: ${high}`); assert.equal(s.body.hull, 1); assert.ok(!s.over && !s.jump.settle); if (pace === 1) { assert.ok(deep < was); was = deep; }
  }
});
test('one press is one jump, and only from the water or the ground', () => {
  const s = boat({ v: 5 }); s.jump.held = true; let leaps = 0; go(s, 12, () => { leaps = s.events.filter((e) => e.type === 'leap').length; }); assert.equal(leaps, 1, 'holding on is not asking again'); s.jump.held = false; s.step(); s.jump.held = true; s.step(); assert.ok(s.jump.up); const v = s.boat.heaveV; s.jump.held = false; go(s, 0.1); s.jump.held = true; go(s, 0.1); assert.ok(s.boat.heaveV < v - 1.5, 'nothing to push against up there');
});
test('tied up, at anchor, towing, held or lost she stays where she is', () => {
  const s = boat(), tries = () => { s.jump.held = false; s.step(); s.jump.held = true; s.step(); s.step(); const up = s.jump.up; s.jump.held = false; return up; };
  s.startAtBerth(stations(world)[0].berths[0]); assert.ok(!tries()); assert.ok(s.moored && has(s, 'tethered', 'Cast off')); s.castOff(); Object.assign(s.boat, { x: X, y: Y }); s.dropAnchor(10, 30); assert.ok(!tries()); assert.ok(s.anchor && has(s, 'tethered', 'anchor')); s.weighAnchor();
  s.setTow(vessel({ id: 9, kind: 'powerboat', x: X, y: Y - 30, h: 0, spd: 0, vx: 0, vy: 0, len: 8, beam: 3, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false })); s.astern!.hooked = true; assert.ok(!tries()); s.dropTow(); s.jump.on = false; assert.ok(!tries()); s.jump.on = true; s.bankrupt(); assert.ok(!tries());
});
test('it takes the helm from the self-driving, which will not have it back before she is down', () => {
  const s = boat({ v: 6 }); s.setDestination(s.resolve(X + 900, Y + 300)); assert.ok(s.engage()); go(s, 3); s.jump.held = true; s.step(); assert.ok(s.jump.up && !s.ap.engaged && has(s, 'disengage')); assert.equal(s.engage(), false); assert.ok(has(s, 'wait', 'down')); assert.equal(s.tieSpot(), null); assert.equal(s.anchorSpot(), null);
  s.jump.held = false; go(s, 4); assert.ok(!s.jump.up && s.engage()); go(s, 5); assert.ok(s.ap.engaged && !s.over);
});
test('her last place afloat is where she took off, and starting again puts her down', () => { const s = boat({ v: 8 }), [x, y] = [s.boat.x, s.boat.y]; s.jump.held = true; go(s, 1); const at = s.afloatAt; assert.ok(s.jump.up && Math.hypot(at[0] - x, at[1] - y) < 1); s.restart(); assert.ok(!s.jump.up && s.boat.heave === 0); });

// ---- what is in the way ----
const thing = (s: Sim, kind: Kind, len: number, beam: number, x: number, y: number, h = 0) => { const v = vessel({ id: 77, kind, x, y, h, spd: 0, vx: 0, vy: 0, len, beam, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false }); s.traffic.step = () => {}; s.traffic.list.push(v); return v; };
test('she clears whatever is low enough, and hits it if she is not high enough', () => {
  for (const [kind, len, beam] of [['log', 9, 0.8], ['container', 12.2, 2.4], ['powerboat', 8, 3], ['swimmer', 1, 1]] as const) {
    const over = boat({ v: 13 }); thing(over, kind, len, beam, X, Y + 20, Math.PI / 2); leap(over, 0.6); assert.ok(over.boat.y > Y + 35); assert.equal(over.stats.collisions, 0, kind); assert.ok(!over.over);
    const into = boat({ v: 13 }); thing(into, kind, len, beam, X, Y + 26, Math.PI / 2); go(into, 2.5); assert.ok(into.stats.collisions > 0, kind);
  }
});
test('coming down on a boat hurts both, by the same rules as any crash, and not at all with damage off', () => {
  const fall = (hold: number, harm = 1) => { const s = boat(); s.harm = harm; const v = thing(s, 'powerboat', 9, 3, X + 60, Y); leap(s, hold, () => { if (s.boat.heave > 1.5 && s.boat.heaveV < 2) v.x = X + 1; }); go(s, 1); return { s, v }; }; // it drifts in under her
  const low = fall(0.05), high = fall(1), none = fall(1, 0); assert.ok(high.s.body.hull < low.s.body.hull && high.s.body.hull < 0.95, `${low.s.body.hull}, ${high.s.body.hull}`); assert.ok(high.s.body.hull > 0.2 && !high.s.over); assert.ok(high.v.body && high.v.body.hull < 1); assert.equal(none.s.body.hull, 1); assert.ok(hullToHull(outline(high.s.boat, high.s.spec), outline({ x: high.v.x, y: high.v.y, h: 0 }, high.s.spec)).gap > -4);
});
test('the edge of the chart holds her in the air too', () => { const s = boat({ x: world.halfX - 40, v: 13, h: Math.PI / 2 }); leap(s, 1); go(s, 2); assert.ok(s.boat.x <= world.halfX - 11); });
test('under a marina\u2019s roof she bumps her head and comes down where she was', () => {
  for (const q of roofsOf(world)) { const s = boat({ x: q.x, y: q.y }), b = stations(world).find((t) => t.marina && Math.hypot(t.berths[0].x - q.x, t.berths[0].y - q.y) < 4)!.berths[0]; s.parkedFleet = () => []; s.startAtBerth(b); s.castOff(); s.jump.on = true; const { top } = leap(s, 1); assert.ok(top < q.base - s.spec.airDraft + 0.6, `${top}`); go(s, 2); assert.ok(Math.hypot(s.boat.x - b.x, s.boat.y - b.y) < 4 && s.body.hull > 0.98 && !s.over); }
});
test('a shut drawbridge stops a jump from below, and a good one goes right over it', () => {
  let over = 0, under = 0; const why: string[] = []; for (const [i, d] of boat().bridges.list.entries()) {
    const at = (off: number, h: number, v: number) => boat({ id: 'runabout', x: d.x + d.nx * off, y: d.y + d.ny * off, h, v, pace: v ? 5 : 1 }), h = Math.atan2(-d.nx, -d.ny);
    const s = at(80, h, 13); if (world.depth(s.boat.x, s.boat.y) < 2 || world.depth(d.x - d.nx * 120, d.y - d.ny * 120) < 2) continue; leap(s, 1); const [side] = d.from(s.boat.x, s.boat.y); if (side < -d.d.w / 2 && !s.stats.collisions) over++; else why.push(`${i}: ${side.toFixed(0)} ${d.d.w} ${d.half.toFixed(0)} ${s.events.map((e) => e.type + e.msg).join('/')}`);
    if (d.d.clear > s.spec.airDraft + 0.3) { const u = at(0, h, 0); leap(u, 1, () => assert.ok(u.boat.heave + u.spec.airDraft < d.d.clear + 1.5 || u.boat.heave - u.spec.draft > d.d.clear, `bridge ${i}`)); go(u, 1); assert.ok(!u.over); under++; }
  } assert.ok(over >= 2, `${over} jumped ${why.join()}`); assert.ok(under >= 1);
});

// ---- land ----
/** Jumps at every shore there is, and looks at where she ends up. */
function shores(wheels: boolean, many: number) {
  let seed = 11, dry = 0, down = 0; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < many; k++) {
    let x = 0, y = 0; do { x = (rnd() - 0.5) * 1.8 * world.halfX; y = (rnd() - 0.5) * 1.8 * world.halfY; } while (!(world.clearance(x, y) > 10 && world.clearance(x, y) < 90 && world.reachable(x, y)));
    const s = boat({ id: BOATS[k % 4].id, x, y, h: rnd() * 6.28, v: 13, pace: 4, wheels }); s.harm = 0; leap(s, rnd() * 1.1); go(s, 3); const b = s.boat, at = `${k}: ${x | 0}, ${y | 0}`; if (has(s, 'dry')) dry++; if (s.ashore) down++;
    assert.ok([b.x, b.y, b.heave, b.pitch, b.roll, b.vx, b.vy].every(Number.isFinite), at); assert.ok(!s.jump.up, `${at} came down`); if (s.ashore) { for (const q of land.near(b.x, b.y, reachOf(s.spec))) assert.ok(b.heave - s.spec.draft >= q.top || hullToHull(outline(b, s.spec), q.p).gap > -0.5, `${at} is inside ${q.what}`); assert.ok(Math.abs(b.heave - rideOf(s.spec) - land.ground(b.x, b.y, b.heave - rideOf(s.spec)).z) < 4, `${at} stands on something`); } else assert.ok(world.depth(b.x, b.y) > 0.3 && Math.abs(b.heave) < 2, `${at} floats`);
  } return { dry, down };
}
test('without wheels, land is nowhere to come down: she is back where she took off, unhurt', () => { const { dry, down } = shores(false, 120); assert.ok(dry > 10, `${dry}`); assert.equal(down, 0); });
test('with Drive on Land she comes down on her wheels, never inside a building or half in the ground', () => { const { dry, down } = shores(true, 120); assert.ok(down > 10, `${down}`); assert.ok(dry < 3); });
test('on her wheels she jumps from the road, and back into the water', () => {
  const r = world.meta.roads!.find((q) => q.gate === undefined && q.h!.length > 6 && q.h![3] < 8)!, s = boat({ wheels: true, x: r.p[6], y: r.p[7], h: Math.atan2(r.p[8] - r.p[6], r.p[9] - r.p[7]), pace: 2 }); s.boat.heave = r.h![3] + rideOf(s.spec) + 0.2; go(s, 1); assert.ok(s.ashore && !s.wheels.air); const { top } = leap(s, 0.5); assert.ok(top > 5 && top < 8.5, `${top}`); assert.ok(s.ashore && s.body.hull === 1); go(s, 1); assert.ok(!s.wheels.air);
});

// ---- rooms ----
const quick: Line = { ms: 8 }, slow: Line = { ms: 110, jitter: 60, loss: 0.02 };
test('how fast she rises goes out with where she is, only while she is up, and older games are none the worse', () => {
  const s = boat({ v: 5 }); assert.equal(s.say().up, undefined); s.jump.held = true; go(s, 0.3); const p = s.say(); assert.ok(p.up! > 5 && !p.helm && p.z > 1); const c: Captain = { ...position(p)!, id: 3, name: 'Ada' }; assert.equal(c.up, p.up); assert.deepEqual(unfold(brief(c), [c]), c); const still = { ...c, up: undefined, helm: [1, 0, 0, 0] }; assert.equal(unfold(brief(still), [still])!.up, undefined); assert.equal(position({ ...p, up: 99 }), null); assert.equal(position({ ...p, up: 'high' }), null);
});
test('everybody in a room sees the same jump, on any line, and nobody is thrown out or snapped back', () => {
  for (const lines of [[quick, quick], [slow, slow]] as [Line, Line][]) {
    const r = new Room(world, { lines, boats: ['yacht', 'runabout'] }); r.run(1.5); r.put(0, X, Y - 100, 0, 11); r.put(1, X + 60, Y, 0); r.run(1); const [a, b] = r.seats, s = a.sim; s.jump.on = true; s.jump.land = land; r.put(0, X, Y - 100, 0, 11); r.run(0.6);
    let top = 0, seen = 0, off = 0, apart = 0, jump = 0, was: number[] | null = null; r.watch = (q) => { if (q === a) top = Math.max(top, s.boat.heave); else { const m = b.seen.find((p) => p.id === a.id); if (!m) return; seen = Math.max(seen, m.z); off = Math.max(off, Math.abs(m.z - s.boat.heave)); apart = Math.max(apart, Math.hypot(m.x - a.at.x, m.y - a.at.y)); if (was) jump = Math.max(jump, Math.hypot(m.x - was[0], m.y - was[1])); was = [m.x, m.y]; } };
    s.jump.held = true; r.run(0.7); s.jump.held = false; r.run(4); r.close(); const at = `${lines[0].ms} ms`; assert.ok(top > 9, at); assert.ok(Math.abs(seen - top) < 1.2, `${at}: ${seen} for ${top}`); assert.ok(off < (lines[0] === quick ? 1.5 : 4.5), `${at}: ${off} m out`); assert.ok(apart < (lines[0] === quick ? 1.5 : 8), `${at}: ${apart} m apart`); assert.ok(jump < 3, `${at}: moved ${jump} m in one picture`); assert.deepEqual([a.closed, b.closed], [[], []]); assert.equal(s.body.hull, 1);
  }
});
test('coming down on another captain is a crash like any other: both are hurt, once, and the one who fell is to blame', () => {
  for (const lines of [[quick, quick], [slow, quick], [quick, slow], [slow, slow]] as [Line, Line][]) {
    const r = new Room(world, { lines }); r.run(1.5); r.put(0, X, Y - 60, 0); r.put(1, X, Y, Math.PI / 2); r.run(1.5); const a = r.seats[0].sim, b = r.seats[1].sim; a.jump.on = true; a.jump.land = land; a.jump.held = true; r.run(1); a.jump.held = false; // let go above her
    const hang = a.boat; Object.assign(hang, { x: X + 1, y: Y, vx: 0, vy: 0 }); r.run(4); r.close(); const at = lines.map((l) => l.ms).join(' and ');
    assert.ok(a.body.hull < 0.9 && b.body.hull < 0.9, `${at}: ${a.body.hull}, ${b.body.hull}`); assert.ok(a.body.hull > 0.2 && b.body.hull > 0.2); const faults = (s: Sim) => s.events.filter((e) => e.type === 'fault').length; assert.deepEqual([faults(a), faults(b)], [1, 0], at); assert.ok(hullToHull(outline(a.boat, a.spec), outline(b.boat, b.spec)).gap > -0.5, `${at}: apart again`);
  }
});
test('passing over another captain is no crash, whoever says so', () => {
  const r = new Room(world, { lines: [quick, slow] }); r.run(1.5); r.put(0, X, Y - 60, 0); r.put(1, X, Y, Math.PI / 2); r.run(1.5); const a = r.seats[0].sim, b = r.seats[1].sim; r.put(0, X, Y - 90, 0, 12); a.jump.on = true; a.jump.land = land; a.jump.held = true; r.run(1); a.jump.held = false; r.run(4); r.close(); assert.ok(a.boat.y > Y + 30); assert.deepEqual([a.stats.collisions, b.stats.collisions, a.body.hull, b.body.hull], [0, 0, 1, 1]);
  const p = (id: number, y: number, z: number, t: number, up?: number): MateState => ({ id, name: 'a', boat: 'yacht', x: 0, y, z, h: 0, vx: 0, vy: 0, tied: false, lost: false, t, ...(up !== undefined && { up }) }), f = new Referee(); for (let t = 100; t < 103; t += 0.2) { f.pose(1, p(1, 60, 0, t), t); f.pose(2, p(2, 0, 0, t), t); } f.pose(1, p(1, 0, 9, 103, 0), 103); f.pose(2, p(2, 0, 0, 103), 103); assert.equal(f.claim(1, 2, 103, 103), null, 'nine metres up'); f.pose(1, p(1, 0, 3, 104, -10), 104); f.pose(2, p(2, 0, 0, 104), 104); const hit = f.claim(1, 2, 104.2, 104.3)!; assert.ok(hit && hit[0].ours > 0.95 && hit[1].ours < 0.05 && hit[0].kn > 15, JSON.stringify(hit));
});

// ---- the page ----
test('it is off until chosen on the hidden page, works in a room, and nothing is worked out while it is off', () => {
  const c = new Cheats(); assert.equal(NORMAL.jump, false); c.pick('jump', true); assert.equal(c.now.jump, false); c.unlocked = true; assert.equal(c.now.jump, true); c.shared = true; assert.equal(c.now.jump, true); c.on = false; assert.equal(c.now.jump, false);
  const s = makeSim(world, { density: 0, seed: 2 }); s.castOff(); Object.assign(s.boat, { x: X, y: Y }); let asked = 0; s.jump.asked = () => { asked++; return true; }; s.jump.held = true; go(s, 2); assert.equal(asked, 0); assert.ok(!s.jump.up);
  const plain = [0, 1].map((on) => { const q = makeSim(world, { density: 0.5, seed: 4, weather: true, hazards: 1 }); q.castOff(); q.jump.on = !!on; for (let i = 0; i < 900; i++) { q.manual = { throttle: 0.8, rudder: 0.1, sway: 0, yaw: 0 }; q.step(); } return [q.boat.x, q.boat.y, q.boat.heave, q.charge]; }); assert.deepEqual(plain[0], plain[1], 'and being allowed to changes nothing by itself');
});
test('nobody reads of it before finding the page', () => { const read = (f: string) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'); for (const f of ['index.html', 'README.md', 'src/ui/story.ts', 'src/ui/padmap.ts', 'src/ui/padhints.ts']) assert.doesNotMatch(read(f), /KeyJ|JumpButton|hold J\b/i, f); });
