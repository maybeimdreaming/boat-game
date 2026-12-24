// Contact, damage, and every way a trip can end.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { hullOf, hullToDisc, hullToHull, hullToLine, outline, solidsNear } from '../src/sim/contact.ts';
import type { Shape } from '../src/sim/contact.ts';
import { crippled, sound, strike } from '../src/sim/damage.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';

const world = loadWorld(), place = (n: string) => world.meta.places.find((p) => p.n === n)!, KN = 0.514444;
const over = (sim: Sim) => sim.over?.kind ?? null;
const calm = (o = {}) => makeSim(world, { density: 0, seed: 2, wind: 0, tide: 0, ...o });
const put = (sim: Sim, x: number, y: number, h: number, kn: number) => { sim.moored = null; sim.anchor = null; Object.assign(sim.boat, { x, y, h, vx: Math.sin(h) * kn * KN, vy: Math.cos(h) * kn * KN, r: 0 }); };
const run = (sim: Sim, sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) sim.step(); };
/** Runs in at a steady speed until something is touched. */
const approach = (sim: Sim, kn: number, sec = 90) => { const n = sim.stats.collisions + sim.stats.groundings; run(sim, sec, () => { if (sim.stats.collisions + sim.stats.groundings > n) return true; sim.boat.vx = Math.sin(sim.boat.h) * kn * KN; sim.boat.vy = Math.cos(sim.boat.h) * kn * KN; sim.boat.r = 0; return false; }); };
const DEEP: [number, number] = (() => { for (let x = 0; x < 6000; x += 100) for (let y = -2000; y < 6000; y += 100) if (world.depth(x, y) > 10 && world.clearance(x, y) > 240 && !solidsNear(world, x, y, 260).length) return [x, y]; throw new Error('no open water'); })();
const other = (sim: Sim, kind: Kind, x: number, y: number, h: number, len: number, beam: number): Vessel => { const v: Vessel = { id: 9000, kind, x, y, h, spd: 0, vx: 0, vy: 0, len, beam, name: '', seg: 0, dir: 1, wait: 1e6, cruise: 0, off: 0, seen: false }; sim.traffic.list.push(v); return v; };
/** A long pier in deep enough water with room beside it: its middle, the way out from it, and its half width. */
const PIER = (() => { for (const s of world.segs) { const L = Math.hypot(s.bx - s.ax, s.by - s.ay); if (s.s.k !== 'pier' || L < 60) continue; const f = world.depth(s.ax - (s.bx - s.ax) * 0.3, s.ay - (s.by - s.ay) * 0.3) > 2.5 ? 1 : -1 /* along it means toward the shore, so that backing off leads out */, tx = (f * (s.bx - s.ax)) / L, ty = (f * (s.by - s.ay)) / L, mx = (s.ax + s.bx) / 2, my = (s.ay + s.by) / 2; for (const q of [1, -1]) { const ox = ty * q, oy = -tx * q; let ok = true; for (let k = 6; k <= 70 && ok; k += 4) for (let j = -L / 2 - 14; j <= 48 && ok; j += 6) { const x = mx + ox * k + tx * j, y = my + oy * k + ty * j; ok = world.depth(x, y) > 2.5 && world.structDist(x, y, 9) > Math.min(8, k - s.r - 0.5); } if (ok) return { x: mx, y: my, ox, oy, tx, ty, r: s.r, seg: s }; } } throw new Error('no pier'); })();
const intoPier = (kn: number, deg: number, o = {}) => { const sim = calm(o), a = (deg * Math.PI) / 180, dx = -PIER.ox * Math.sin(a) + PIER.tx * Math.cos(a), dy = -PIER.oy * Math.sin(a) + PIER.ty * Math.cos(a), h = Math.atan2(dx, dy), back = 11; put(sim, PIER.x + PIER.ox * (PIER.r + 3.2 + 6 * Math.sin(a)) - dx * back * 0.3, PIER.y + PIER.oy * (PIER.r + 3.2 + 6 * Math.sin(a)) - dy * back * 0.3, h, kn); return sim; };
const gapTo = (sim: Sim) => hullToLine(outline(sim.boat), PIER.seg.ax, PIER.seg.ay, PIER.seg.bx, PIER.seg.by, PIER.seg.r, sim.boat.x, sim.boat.y).gap;

test('the gap between shapes is exact, checked against thousands of points', () => {
  const dots = (p: Shape) => { const o: [number, number][] = []; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; for (let k = 0; k < 40; k++) o.push([p[i] + ((p[j] - p[i]) * k) / 40, p[i + 1] + ((p[j + 1] - p[i + 1]) * k) / 40]); } return o; };
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, me = outline({ x: 0, y: 0, h: 0.7 }), mine = dots(me); let apart = 0, touching = 0;
  for (let n = 0; n < 60; n++) {
    const v = { kind: (['ferry', 'kayak', 'sailboat', 'log'] as Kind[])[n % 4], x: (rnd() - 0.5) * 50, y: (rnd() - 0.5) * 50, h: rnd() * 6.3, len: [40, 4.5, 11, 5][n % 4], beam: [11, 0.8, 3.4, 0.8][n % 4] } as Vessel, t = hullToHull(me, hullOf(v)); let d = Infinity; for (const a of mine) for (const b of dots(hullOf(v))) d = Math.min(d, Math.hypot(a[0] - b[0], a[1] - b[1]));
    if (t.gap > 0) { apart++; assert.ok(Math.abs(t.gap - d) < 0.35 && t.gap <= d + 1e-6, `${v.kind} ${t.gap} vs ${d}`); } else { touching++; const moved = outline({ x: t.nx * (0.02 - t.gap), y: t.ny * (0.02 - t.gap), h: 0.7 }); assert.ok(hullToHull(moved, hullOf(v)).gap >= -1e-6, 'pushing out by the depth clears it'); }
    const cx = v.x, cy = v.y, q = hullToDisc(me, cx, cy, 2); let e = Infinity; for (const a of mine) e = Math.min(e, Math.hypot(a[0] - cx, a[1] - cy)); if (q.gap > -2) assert.ok(Math.abs(q.gap + 2 - e) < 0.05);
  }
  assert.ok(apart > 15 && touching > 5, `${apart} apart, ${touching} touching`);
});
test('the bow is pointed: a post beside it is missed, the same post dead ahead is not', () => {
  const me = outline({ x: 0, y: 0, h: 0 }); assert.ok(hullToDisc(me, 1.9, 5.8, 0.5).gap > 0); assert.ok(hullToDisc(me, 0, 6.4, 0.5).gap < 0); assert.ok(hullToDisc(me, 0, -7, 0.5).gap < 0, 'the swim platform counts');
});
test('coming alongside gently costs nothing; harder hits cost more', () => {
  const cost = (kn: number) => { const sim = intoPier(kn, 90); approach(sim, kn); run(sim, 1); assert.equal(sim.stats.collisions, 1, `${kn} kn met the pier`); return 1 - sim.body.hull; };
  const [soft, slow, mid, fast] = [0.9, 5, 10, 20].map(cost); assert.equal(soft, 0); assert.ok(slow > 0.02 && slow < 0.15, `5 kn cost ${slow}`); assert.ok(mid > slow * 2 && mid < 0.7, `10 kn cost ${mid}`); assert.ok(fast > 0.95, `20 kn cost ${fast}`);
});
test('she never ends up inside a pier, at any speed or angle, and can always back away', () => {
  for (const kn of [2, 6, 12, 24]) for (const deg of [12, 35, 60, 90]) {
    const sim = intoPier(kn, deg, {}); sim.harm = 0; sim.manual.throttle = 0.6; for (let i = 0; i < 240; i++) { sim.step(); assert.ok(gapTo(sim) > -0.35, `${kn} kn at ${deg} degrees: ${gapTo(sim).toFixed(2)} m inside`); assert.ok(Number.isFinite(sim.boat.x + sim.boat.r)); }
    sim.manual.throttle = -0.6; run(sim, 25, () => gapTo(sim) > 4); assert.ok(gapTo(sim) > 2, `${kn} kn at ${deg} degrees: stuck with ${gapTo(sim).toFixed(2)} m`);
  }
});
test('a glancing touch slides along instead of stopping her dead', () => { const sim = intoPier(8, 10); run(sim, 12, () => sim.stats.collisions > 0); const v = sim.speedKn; run(sim, 0.7); assert.ok(sim.stats.collisions === 1 && sim.speedKn > v * 0.55, `${v} to ${sim.speedKn} kn`); assert.ok(sim.body.hull > 0.93, `${sim.body.hull}`); });
test('small things give way, ships do not', () => {
  const hit = (kind: Kind, len: number, beam: number, kn: number) => { const sim = calm(), [x, y] = DEEP; put(sim, x, y, 0, kn); const v = other(sim, kind, x, y + 30, 1.57, len, beam); v.name = 'x'; sim.manual.throttle = 0.5; run(sim, 12, () => sim.stats.collisions > 0); assert.equal(sim.stats.collisions, 1, kind); const vy = sim.boat.vy; run(sim, 1); return { sim, v, vy, moved: Math.hypot(v.x - x, v.y - y - 30) }; };
  const log = hit('log', 5, 0.8, 12); assert.ok(log.moved > 1 && log.vy > 4, 'she knocks a log aside and carries on'); assert.ok(log.sim.body.hull > 0.6 && log.sim.body.hull < 1);
  const ship = hit('ship', 290, 40, 12); assert.ok(ship.moved < 0.05 && ship.vy < 1, 'a ship stops her'); assert.ok(ship.sim.body.hull < log.sim.body.hull);
});
test('hitting a person or a whale at speed ends the trip', () => {
  for (const [kind, len, beam] of [['kayak', 4.5, 0.8], ['whale', 13, 3.5]] as const) { const sim = calm(), [x, y] = DEEP; put(sim, x, y, 0, 15); other(sim, kind, x, y + 25, 1.57, len, beam); run(sim, 6, () => !!sim.over); assert.equal(sim.over?.kind, 'incident', kind); }
});
test('a side stove in floods her until she sinks, and the pumps cope with less', () => {
  const [x, y] = DEEP, flood = (d: number) => { const sim = calm(); put(sim, x, y, 0, 0); sim.body.port = d; sim.body.hull = 0.3; return sim; };
  const bad = flood(1); run(bad, 60); assert.ok(bad.body.water > 0.2 && !bad.over); assert.ok(bad.boat.roll < -0.02, `leans to the hole: ${bad.boat.roll}`); const z = bad.boat.heave; run(bad, 240, () => !!bad.over); assert.equal(over(bad), 'sunk'); run(bad, 40); assert.ok(bad.boat.heave < z - 1.5, `goes under: ${bad.boat.heave}`);
  const ok = flood(0.65); run(ok, 300); assert.equal(ok.over, null); assert.ok(ok.body.water < 0.05);
});
test('she can run out of charge, with warnings first', () => {
  const sim = calm(); put(sim, ...DEEP, 0, 0); sim.charge = 0.21; sim.manual.throttle = 1; let turn = 0; run(sim, 900, () => { sim.manual.rudder = 0.6; turn++; return !!sim.over; }); assert.equal(sim.over?.kind, 'charge', `${sim.charge} ${JSON.stringify(sim.events.slice(-3))}`); assert.equal(sim.charge, 0); assert.equal(sim.events.filter((e) => e.type === 'charge').length, 3); assert.ok(turn > 0);
});
test('a soft grounding can be backed off, a fast one onto the shore cannot', () => {
  // A beach: from deep water straight up to dry land with nothing built nearby.
  const beach = (): [number, number, number] => { for (let x = -9000; x < 9000; x += 90) for (let y = -8000; y < 8000; y += 90) { if (world.depth(x, y) < 3) continue; for (const h of [0, 1.57, 3.14, 4.71]) { const at = (k: number) => [x + Math.sin(h) * k, y + Math.cos(h) * k] as const, d = (k: number) => world.depth(...at(k)); let ok = d(20) > 2.5 && d(160) < -0.2 && d(200) < -0.2; for (let k = 0; k <= 200 && ok; k += 20) ok = world.structDist(...at(k), 14) >= 13 && !solidsNear(world, ...at(k), 14).length; if (ok) return [x, y, h]; } } throw new Error('no beach'); }, at = beach();
  const go = (kn: number, thr: number) => { const sim = calm(); put(sim, ...at, kn); approach(sim, kn, 260); sim.manual.throttle = thr; assert.equal(sim.stats.groundings, 1); return sim; };
  const soft = go(2.5, 0); assert.ok(soft.body.hull > 0.97); soft.manual.throttle = -0.6; run(soft, 40, () => soft.aground === 0 && soft.speedKn > 1); assert.equal(soft.aground, 0, 'backs off'); assert.equal(soft.over, null);
  const hard = go(24, 1); run(hard, 20, () => !!hard.over); assert.ok(['aground', 'sunk', 'disabled'].includes(over(hard) ?? ''), JSON.stringify([hard.aground, hard.body])); assert.ok(hard.body.hull < 0.8);
});
test('losing the motors leaves her adrift', () => { const sim = calm(); put(sim, ...DEEP, 0, 6); sim.body.motors = 0; sim.manual.throttle = 1; run(sim, 90, () => !!sim.over); assert.equal(sim.over?.kind, 'disabled'); });
test('a tow brings her to a dock patched up, starting over makes her new, and either way she can sail again', () => {
  const sim = calm(), home = sim.moored!; put(sim, ...DEEP, 0, 0); sim.charge = 0.02; sim.body.hull = 0; sim.step(); assert.equal(over(sim), 'sunk'); sim.manual.throttle = 1; run(sim, 2); assert.ok(sim.over, 'nothing works once it is over'); assert.equal(sim.engage(), false);
  const n = sim.tow(); assert.ok(n && sim.moored && !sim.over); assert.ok(sim.charge >= 0.3 && sim.body.hull >= 0.6 && sim.body.hull < 1); assert.ok(!crippled(sim.body)); run(sim, 120); assert.ok(sim.body.hull === 1 && sim.charge > 0.5, 'mends and charges at the dock');
  sim.body.hull = 0; put(sim, ...DEEP, 0, 0); sim.step(); assert.equal(over(sim), 'sunk'); sim.restart(); assert.ok(sim.moored && !over(sim) && sim.charge === 1 && sim.body.hull === 1); void home;
  const p = place('Market Wharf'); sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); run(sim, 60); assert.ok(sim.speedKn > 3);
});
test('self-driving waits for charge, saves it, and turns for the nearest dock when it will not reach', () => {
  const wait = calm(), p = place('Ropewalk Harbor'); wait.charge = 0.1; wait.setDestination(wait.resolve(p.x, p.y, p.n, p.mode)); assert.equal(wait.engage(), false); assert.equal(wait.events.at(-1)!.type, 'wait'); run(wait, 200); assert.ok(wait.engage(), 'goes once there is enough');
  const low = calm(); low.setDestination(low.resolve(p.x, p.y, p.n, p.mode)); assert.ok(low.engage()); run(low, 150); low.charge = 0.16; run(low, 5); assert.ok(low.events.some((e) => e.type === 'divert'), JSON.stringify(low.events.slice(-4))); run(low, 1800, () => !low.ap.engaged); assert.ok(low.moored, low.ap.status); assert.equal(low.over, null);
});
test('damaged, she slows down and makes for a dock', () => {
  const sim = calm(), p = place('Ropewalk Harbor'); sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); run(sim, 150); sim.body.hull = 0.3; sim.body.motors = 0.4; run(sim, 40); assert.ok(sim.speedKn < 8, `${sim.speedKn}`); assert.ok(sim.events.some((e) => e.type === 'divert')); run(sim, 2400, () => !sim.ap.engaged); assert.ok(sim.moored, sim.ap.status); assert.equal(sim.stats.collisions, 0);
});
test('with damage off nothing hurts and no trip ends', () => { const sim = intoPier(24, 90); sim.harm = 0; sim.charge = 0.001; run(sim, 40); assert.equal(sim.over, null); assert.equal(sim.body.hull, 1); assert.ok(sim.charge > 0); });
test('one blow is counted once and lands on the side it hit', () => { const b = sound(); assert.equal(strike(b, 1000, 'bow', 1, false), 0); strike(b, 60_000, 'port', 1, false); assert.ok(b.port > 0.2 && b.starboard === 0 && b.motors === 1); strike(b, 60_000, 'stern', 1, false); assert.ok(b.motors < 0.85 && b.steering < 0.9); });
test('she cannot climb the shore, even with damage off', () => {
  const sim = calm(); sim.harm = 0; let at: [number, number] | null = null; for (let x = -9000; x < 9000 && !at; x += 90) for (let y = -8000; y < 8000 && !at; y += 90) { const d = (k: number) => world.depth(x, y + k); if (d(0) > 3 && d(20) > 2.5 && d(160) < -0.2 && d(400) < -3 && world.structDist(x, y + 100, 25) >= 25) at = [x, y]; }
  put(sim, ...at!, 0, 10); sim.manual.throttle = 1; run(sim, 400); const h = -world.depth(sim.boat.x, sim.boat.y); assert.ok(h < 2.5, `${h.toFixed(1)} m up the hill`); sim.manual.throttle = -0.6; const y = sim.boat.y; run(sim, 60); assert.ok(sim.boat.y < y - 2, 'backs off again');
});
