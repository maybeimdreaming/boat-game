// The hidden page: the normal game until it is found, and what each choice does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Cheats, Combo, Gate, Listener, NORMAL, STEPS, Taps, opens } from '../src/sim/cheats.ts';
import { DT } from '../src/sim/sim.ts';
import type { Dir } from '../src/sim/cheats.ts';
import { Swipes, swipeOf } from '../src/ui/swipes.ts';
import type { Sim } from '../src/sim/sim.ts';
import { sound } from '../src/sim/damage.ts';
import { Purse, stations } from '../src/sim/stations.ts';
import { Subscription } from '../src/sim/subscription.ts';

const world = loadWorld(), type = (l: Listener, s: string, from = 0, gap = 150) => [...s].map((c, i) => l.press(c, from + i * gap));
const tied = (cash: number, charge: number): { sim: Sim; purse: Purse } => { const sim = makeSim(world, { density: 0, seed: 2 }), purse = new Purse(); purse.cash = cash; sim.startAtBerth(stations(world)[0].berths[0]); sim.charge = charge; return { sim, purse }; };
const run = (sim: Sim, purse: Purse, sec: number) => { for (let i = 0; i < sec * 30; i++) { sim.step(); purse.step(sim); } };

test('the word is heard among other keys, in any case, and not when typed in bits', () => {
  assert.deepEqual(type(new Listener(), 'ahsok'), ['first', null, 'part', 'part', 'done']); const l = new Listener(); assert.equal(type(l, 'wwaAHSOK').at(-1), 'done'); assert.equal(type(l, 'ahsok', 9000).at(-1), 'done', 'twice');
  for (const s of ['ahsk', 'ahsso', 'ahsoak', 'wasdqe', 'hsok']) assert.ok(!type(new Listener(), s).includes('done'), s); assert.ok(!type(new Listener(), 'ahsok', 0, 2500).includes('done'), 'too slow');
  assert.ok(opens('Ahsok') && opens('ah sok ') && opens('oh ahsok') && !opens('ahsoka') && !opens('') && !opens('sok'));
});
test('every load starts locked, in the normal game, and nothing is read back or written', () => {
  const c = new Cheats(); assert.equal(c.unlocked, false); assert.deepEqual(c.now, NORMAL); assert.ok(!('save' in c)); const main = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'); assert.equal(main.match(/new Cheats\(/g)?.length, 1); assert.match(main, /new Cheats\(\)/); assert.match(main, /saved\?\.boat && newToBoats/, 'a borrowed boat is not kept by reloading');
});
test('choices count only while the page is unlocked and switched on', () => {
  const c = new Cheats(); c.pick('noMoney', true); c.pick('harm', '0.5'); assert.deepEqual(c.now, NORMAL); c.unlocked = true; assert.equal(c.now.noMoney, true); assert.equal(c.now.harm, '0.5');
  c.on = false; assert.deepEqual(c.now, NORMAL); c.on = true; assert.deepEqual(c.now, { ...NORMAL, noMoney: true, harm: '0.5' }); assert.deepEqual(new Cheats().now, NORMAL); assert.equal(NORMAL.noMoney, false, 'the normal game is never written to');
});
test('an easy setting from before is back to normal, and is still there if the page is found', () => {
  const c = new Cheats(); assert.deepEqual(c.carry({ harm: '1', money: '1', police: null }), []); assert.equal(c.carry({ harm: '0', money: '0', police: '0' }).length, 3); assert.deepEqual(c.now, NORMAL); c.unlocked = true; assert.deepEqual([c.now.harm, c.now.noMoney, c.now.noPatrol], ['0', true, true]);
});
test('an endless battery uses nothing and never keeps her at the dock', () => {
  const sim = makeSim(world, { density: 0, seed: 2, wind: 4, tide: 0 }), p = world.meta.places.find((q) => q.n === 'Argyle Pier')!; sim.charge = 0.06; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.equal(sim.engage(), false); sim.drain = 0; assert.ok(sim.engage());
  const far = makeSim(world, { density: 0, seed: 2 }); far.drain = 0; far.moored = null; far.manual.throttle = 1; const c = far.charge; for (let i = 0; i < 300; i++) far.step(); assert.equal(far.charge, c);
});
test('free charging and free repairs cost nothing and fill her right up', () => {
  const { sim, purse } = tied(0, 0.4); sim.body = { ...sound(), hull: 0.3, motors: 0.5 }; purse.freePower = purse.freeWork = true; purse.sync(sim); run(sim, purse, 900); assert.equal(purse.cash, 0); assert.equal(purse.ask, null); assert.equal(purse.level, 0); assert.ok(sim.charge > 0.99, `${sim.charge}`); assert.ok(sim.body.hull > 0.99, `${sim.body.hull}`);
});
test('each of the two is free on its own', () => {
  const a = tied(500, 0.4); a.purse.freePower = true; a.sim.body = { ...sound(), hull: 0.8 }; a.purse.repairing = false; run(a.sim, a.purse, 5); a.purse.repairing = true; run(a.sim, a.purse, 400); assert.equal(a.purse.power, 0); assert.ok(a.purse.work > 100, `${a.purse.work}`);
  const b = tied(500, 0.4); b.purse.freeWork = true; b.sim.body = { ...sound(), hull: 0.8 }; run(b.sim, b.purse, 400); assert.equal(b.purse.work, 0); assert.ok(b.purse.power > 20, `${b.purse.power}`); assert.ok(b.sim.body.hull > 0.99);
});
test('a battery filled by hand at the dock is not billed', () => {
  const { sim, purse } = tied(100, 0.3); run(sim, purse, 1); const was = purse.cash; sim.charge = 1; purse.sync(sim); run(sim, purse, 5); assert.ok(was - purse.cash < 0.01, `${was - purse.cash}`);
});
test('free self-driving needs no money, and paying again starts where it was', () => {
  const sim = makeSim(world, { density: 0, seed: 2 }), purse = new Purse(), sub = new Subscription(); purse.cash = 0; sub.left = 10; sub.free = true; for (let i = 0; i < 100; i++) assert.equal(sub.step(sim, purse, 1), null); assert.ok(sim.selfDriving); assert.equal(sub.left, 10); sub.free = false; const said: (string | null)[] = []; for (let i = 0; i < 12; i++) said.push(sub.step(sim, purse, DT * 30)); assert.ok(said.includes('ended')); assert.equal(sim.selfDriving, false);
});
/** The way main.ts treats the keyboard, with a real boat behind it. Holds each key for `down` ms with `gap` ms between. Returns whether the word was heard. */
const keyboard = (tick: (ms: number) => void, sim: Sim, word: string, down: number, gap: number) => {
  const keys = new Set<string>(), read = () => { sim.manual.rudder = -Number(keys.has('a')); sim.manual.throttle = -0.6 * Number(keys.has('s')); }, gate = new Gate((c) => { keys.add(c); read(); }); let now = 0, got = false; const pass = (ms: number) => { for (let i = 0; i < ms; i += 30) { now += 30; tick(30); sim.step(); } };
  for (const c of word) { const w = gate.hear(c, now, sim.ap.engaged || !!sim.moored); if (w === 'done') { got = true; gate.drop(); keys.clear(); read(); break; } if (w === 'wait') gate.hold(c); else { keys.add(c); read(); } pass(down); gate.drop(c); keys.delete(c); read(); pass(gap); } pass(300); return got;
};
const under = () => { const sim = makeSim(world, { density: 0, seed: 2, wind: 4, tide: 0 }), p = world.meta.places.find((q) => q.n === 'Argyle Pier')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); for (let i = 0; i < 30 * 60; i++) sim.step(); assert.ok(sim.ap.engaged); return sim; };
test('typing the word leaves her tied up, or driving herself', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const tick = (ms: number) => t.mock.timers.tick(ms), a = tied(100, 0.8).sim; assert.ok(keyboard(tick, a, 'ahsok', 90, 90)); assert.ok(a.moored); assert.ok(!a.manual.rudder && !a.manual.throttle);
  const b = under(); assert.ok(keyboard(tick, b, 'ahsok', 90, 90)); assert.ok(b.ap.engaged); assert.equal(b.stats.interventions, 0);
});
test('holding the same keys still takes the helm, and by hand they work at once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const tick = (ms: number) => t.mock.timers.tick(ms), b = under(); assert.ok(!keyboard(tick, b, 'a', 300, 30)); assert.ok(!b.ap.engaged); const g = new Gate(() => {}); assert.equal(g.hear('a', 0, false), 'now'); assert.equal(g.hear('d', 100, true), 'now'); assert.equal(g.hear('s', 200, true), 'now');
  const got: string[] = [], h = new Gate((c) => got.push(c)); h.hear('a', 0, false); h.hear('h', 100, false); assert.equal(h.hear('s', 200, false), 'wait'); h.hold('s'); tick(100); assert.deepEqual(got, []); tick(100); assert.deepEqual(got, ['s'], 'braking after a turn and a horn is only a moment late');
});
test('seven taps in a row open the box, and slower or fewer do not', () => {
  const n = (gap: number, k: number, x = new Taps()) => Array.from({ length: k }, (_, i) => x.hit(i * gap)).filter(Boolean).length; assert.equal(n(200, 6), 0); assert.equal(n(200, 7), 1); assert.equal(n(1500, 20), 0); const x = new Taps(); for (let i = 0; i < 6; i++) x.hit(i * 100); x.miss(); assert.equal(x.hit(700), false);
});
const WAY: Dir[] = ['right', 'right', 'up', 'left', 'left', 'down', 'down', 'up'], feed = (way: (Dir | null)[], gap = 500, c = new Combo()) => way.map((d, i) => c.hit(d, i * gap)), done = (a: number[]) => a.filter((n) => n === STEPS).length;
test('the right directions open the page, wherever they start, and nothing else does', () => {
  assert.deepEqual(feed(WAY), [1, 2, 3, 4, 5, 6, 7, 8]); assert.equal(feed(['up', 'right', ...WAY]).at(-1), STEPS, 'after a few others'); assert.equal(feed(['right', ...WAY]).at(-1), STEPS, 'one too many at the start'); assert.equal(feed([...WAY.slice(0, 5), 'right', ...WAY]).at(-1), STEPS, 'a slip, and from the top');
  assert.equal(done(feed(WAY, 2500)), 1, 'slowly'); assert.equal(done(feed([...WAY.slice(0, 4), null, ...WAY.slice(4)])), 1, 'something in the middle that was no swipe'); assert.equal(done(feed([...WAY, ...WAY])), 2, 'twice');
  assert.equal(done(feed(WAY, 3500)), 0, 'too slow'); assert.equal(done(feed(WAY.slice(1))), 0); assert.equal(done(feed([...WAY].reverse())), 0); const n = (d: Dir) => WAY.filter((v) => v === d).length; assert.equal(n('left'), n('right')); assert.equal(n('up'), n('down'));
});
test('looking around for a long while does not open it by chance', () => {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, c = new Combo(), D: Dir[] = ['up', 'down', 'left', 'right']; let n = 0; for (let i = 0; i < 3000; i++) if (c.hit(r() < 0.35 ? null : D[Math.floor(r() * 4)], i * 700) === STEPS) n++; assert.equal(n, 0);
});
/** Fingers the way they really go: started anywhere, a bit crooked, a bit curved, some short and some long. */
const finger = (s: Swipes, d: Dir, i: number, t: number, o: { ok?: boolean; cut?: boolean; two?: boolean } = {}) => {
  const len = [150, 60, 34, 210, 90, 45, 120, 70][i % 8], off = [0.5, -0.4, 0.3, -0.55, 0.2, 0.6, -0.3, 0.45][i % 8] * len, x0 = 180 + ((i * 37) % 60), y0 = 300 + ((i * 53) % 90), [dx, dy] = d === 'right' ? [len, off] : d === 'left' ? [-len, off] : d === 'up' ? [off, -len] : [off, len], id = 40 + i, ms = 90 + ((i * 61) % 400);
  s.start(id, x0, y0, t, o.ok ?? true); if (o.two) s.start(id + 100, 50, 50, t + 10, true); for (let k = 1; k <= 6; k++) s.move(id, x0 + (dx * k) / 6 + Math.sin(k) * 2, y0 + (dy * k) / 6); if (o.two) s.end(id + 100, t + ms); return s.end(id, t + ms);
};
test('crooked, short and hurried swipes on a phone are still read right, and open the page', () => { const s = new Swipes(), c = new Combo(); let n = 0; WAY.forEach((d, i) => { const got = finger(s, d, i, i * 700); assert.equal(got, d, `${i}`); n = c.hit(got, i * 700); }); assert.equal(n, STEPS); });
test('taps, slow drags, two fingers and lists are not swipes', () => {
  const s = new Swipes(); assert.equal(finger(s, 'up', 0, 0, { ok: false }), null); assert.equal(finger(s, 'up', 0, 0, { two: true }), null); assert.equal(finger(s, 'up', 0, 0), 'up', 'and one after that is'); assert.equal(s.end(99, 5), null);
  s.start(7, 10, 10, 0, true); s.start(1, 100, 100, 50, true, true); s.move(1, 200, 100); assert.equal(s.end(1, 200), 'right', 'a finger that never came up does not spoil the next');
  s.start(1, 100, 100, 0, true); s.move(1, 105, 103); assert.equal(s.end(1, 90), null); s.start(1, 100, 100, 0, true); s.move(1, 300, 100); assert.equal(s.end(1, 1500), null); assert.equal(swipeOf(60, 58, 200), null); assert.equal(swipeOf(60, 40, 200), 'right');
});
test('nothing players read gives the page away', () => {
  for (const f of ['README.md', 'ROADMAP.md', 'docs/HOW-IT-WORKS.md', 'docs/SELF-DRIVING.md', 'docs/PLACES.md', 'docs/GRAPHICS-PLAN.md', 'docs/GRAPHICS-SWARM.md', 'docs/graphics-notes/G-01.md', 'docs/graphics-notes/G-04.md', 'docs/graphics-notes/L-01.md', 'docs/graphics-notes/N-01.md', 'docs/graphics-notes/C-01.md', 'docs/graphics-notes/C-03.md', 'index.html']) assert.doesNotMatch(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /cheat|ahsok|hidden (page|menu)|right, right|secret (sequence|swipe)/i, f);
});
