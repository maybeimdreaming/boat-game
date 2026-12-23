// The hidden page: the normal game until it is found, and what each choice does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Cheats, Combo, Gate, Listener, NORMAL, Taps, opens, swipeOf } from '../src/sim/cheats.ts';
import { DT } from '../src/sim/sim.ts';
import type { Dir } from '../src/sim/cheats.ts';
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
test('nothing saved, or nonsense saved, is the normal game', () => {
  for (const s of [null, '', '{', '7', 'null', '[]', '{"unlocked":"yes","set":{"harm":"9","noMoney":1}}', '{"unlocked":true,"set":{"weather":"snow","noRides":"no"}}', '{"set":{"noMoney":true,"harm":"0"}}']) { const c = new Cheats(s); assert.deepEqual(c.now, NORMAL, `${s}`); }
});
test('choices count only while the page is unlocked and switched on, and are remembered', () => {
  const c = new Cheats(); c.pick('noMoney', true); c.pick('harm', '0.5'); assert.deepEqual(c.now, NORMAL); c.unlocked = true; assert.equal(c.now.noMoney, true); assert.equal(c.now.harm, '0.5');
  c.on = false; assert.deepEqual(c.now, NORMAL); const d = new Cheats(c.save()); assert.deepEqual(d.now, NORMAL); assert.ok(d.unlocked); d.on = true; assert.deepEqual(d.now, { ...NORMAL, noMoney: true, harm: '0.5' }); assert.equal(NORMAL.noMoney, false, 'the normal game is never written to');
});
test('an easy setting from before is back to normal, and is still there if the page is found', () => {
  const c = new Cheats(); assert.deepEqual(c.carry({ harm: '1', money: '1', police: null }), []); assert.equal(c.carry({ harm: '0', money: '0', police: '0' }).length, 3); assert.deepEqual(c.now, NORMAL); c.unlocked = true; assert.deepEqual([c.now.harm, c.now.noMoney, c.now.noPatrol], ['0', true, true]);
});
test('an endless battery uses nothing and never keeps her at the dock', () => {
  const sim = makeSim(world, { density: 0, seed: 2, wind: 4, tide: 0 }), p = world.meta.places.find((q) => q.n === 'Pier 39')!; sim.charge = 0.06; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.equal(sim.engage(), false); sim.drain = 0; assert.ok(sim.engage());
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
const under = () => { const sim = makeSim(world, { density: 0, seed: 2, wind: 4, tide: 0 }), p = world.meta.places.find((q) => q.n === 'Pier 39')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); for (let i = 0; i < 30 * 60; i++) sim.step(); assert.ok(sim.ap.engaged); return sim; };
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
const WAY: Dir[] = ['right', 'right', 'up', 'left', 'left', 'down', 'down', 'up'], feed = (way: (Dir | null)[], gap = 500, c = new Combo()) => way.map((d, i) => c.hit(d, i * gap));
test('swipes in the right order open the page, wherever they start, and nothing else does', () => {
  assert.deepEqual(feed(WAY).filter(Boolean).length, 1); assert.equal(feed(WAY).at(-1), true); assert.equal(feed(['up', 'right', ...WAY]).at(-1), true, 'after a few others'); assert.equal(feed(['right', ...WAY]).at(-1), true, 'one too many at the start');
  assert.ok(!feed(WAY, 2500).includes(true), 'too slow'); assert.ok(!feed([...WAY.slice(0, 4), null, ...WAY.slice(4)]).includes(true), 'a drag in the middle'); assert.ok(!feed(WAY.slice(1)).includes(true)); assert.ok(!feed([...WAY].reverse()).includes(true));
  const n = (d: Dir) => WAY.filter((v) => v === d).length; assert.equal(n('left'), n('right')); assert.equal(n('up'), n('down'));
});
test('looking around for a long while does not open it by chance', () => {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, c = new Combo(), D: Dir[] = ['up', 'down', 'left', 'right']; let n = 0; for (let i = 0; i < 5000; i++) if (c.hit(r() < 0.35 ? null : D[Math.floor(r() * 4)], i * 700)) n++; assert.equal(n, 0);
});
test('a swipe is quick, long enough and straight', () => {
  assert.equal(swipeOf(90, 10, 200), 'right'); assert.equal(swipeOf(-60, 20, 200), 'left'); assert.equal(swipeOf(5, -80, 200), 'up'); assert.equal(swipeOf(-9, 80, 200), 'down'); for (const [x, y, t] of [[90, 0, 900], [20, 0, 100], [60, 50, 200], [0, 0, 50]]) assert.equal(swipeOf(x, y, t), null);
});
test('nothing players read gives the page away', () => {
  for (const f of ['README.md', 'ROADMAP.md', 'index.html']) assert.doesNotMatch(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /cheat|ahsok|hidden (page|menu)|right, right|secret (sequence|swipe)/i, f);
});
