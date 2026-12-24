// Riders' texts, and what is left for the driving display.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Rides, waiting } from '../src/sim/rides.ts';
import { stations } from '../src/sim/stations.ts';
import { boarding, joining, stay, under, type Text } from '../src/sim/texts.ts';
import { rng } from '../src/sim/traffic.ts';
import { Quiet, type Now } from '../src/ui/quiet.ts';

const world = loadWorld();
test('on an ordinary trip riders say hello, make a remark or two, and send a review with the tip', () => {
  const sim = makeSim(world, { density: 0, seed: 3 }), rides = new Rides(rng(3)), texts: Text[] = []; sim.startAtBerth(stations(world).find((s) => s.name === 'Argyle Pier')!.berths[0]); rides.on = true; let names: string[] = [], stops = 0;
  for (let i = 0; i < 4000 * 30 && !(rides.count && !rides.ride); i++) { sim.step(); const r = rides.step(sim, 1 / 30); if (r === 'offer') { rides.accept(sim); rides.on = false; names = waiting(rides.ride!).map((p) => p.name); } if (r === 'paid') { stops++; assert.ok(rides.texts.at(-1)!.stars !== undefined); } if (r === 'boarding') assert.equal(rides.texts.length, 1); texts.push(...rides.texts.splice(0)); }
  assert.ok(stops); const said = texts.filter((t) => t.stars !== undefined); assert.equal(said.length, names.length, 'a review from everyone'); assert.deepEqual(said.map((t) => t.text).sort(), rides.reviews.map((v) => v.text).sort()); assert.ok(said.every((t) => t.tip !== undefined && t.note)); assert.ok(texts.length <= names.length + 3, `${texts.length}`); assert.ok(texts.every((t) => names.some((n) => t.who.startsWith(n)) && t.text.length < 110)); assert.equal(new Set(said.map((t) => t.text)).size, said.length, 'in their own words');
});
test('a cancelled ride gets its one star when they step off, and nothing piles up while nobody is reading', () => {
  const sim = makeSim(world, { density: 0, seed: 5 }), rides = new Rides(rng(5)); sim.startAtBerth(stations(world).find((s) => s.name === 'Argyle Pier')!.berths[0]); rides.on = true;
  const until = (w: string) => { for (let i = 0; i < 2500 * 30; i++) { sim.step(); const r = rides.step(sim, 1 / 30); if (r === 'offer') rides.accept(sim); if (r === w) return; } assert.fail(`never ${w}`); };
  until('aboard'); rides.texts = []; rides.cancel(sim); assert.equal(rides.texts.length, 0); until('left'); assert.equal(rides.texts.length, 1); assert.equal(rides.texts[0].stars, 1); for (let i = 0; i < 30; i++) rides.text({ who: 'Ada', text: String(i) }); assert.equal(rides.texts.length, 8); assert.equal(rides.texts.at(-1)!.text, '29');
});
test('the lines take turns, fit the party, and the small print adds up', () => {
  assert.notEqual(boarding(1, 0), boarding(1, 1)); assert.match(boarding(3, 0), /^Three/); assert.match(joining(1, 'Argyle Pier', 0), /Argyle Pier/); for (let i = 0; i < 9; i++) for (const n of [1, 2, 6]) assert.ok(!/undefined/.test(boarding(n, i) + joining(n, 'X', i)));
  const usd = (n: number) => '$' + n; assert.equal(under({ who: 'A', text: '', stars: 5, tip: 9, note: 'Smooth ride' }, usd), '$9 tip \u00b7 Smooth ride'); assert.equal(under({ who: 'A', text: '', stars: 2, tip: 0, note: 'Late' }, usd), 'No tip \u00b7 Late'); assert.equal(under({ who: 'A', text: '', stars: 5, tip: 9 }, null), ''); assert.equal(under({ who: 'A', text: 'hi' }, usd), ''); assert.ok(stay({ who: 'A', text: 'hi' }) >= 4000 && stay({ who: 'A', text: 'x'.repeat(400) }) <= 11_000);
});
test('the driving display keeps to what matters, and says it once', () => {
  const sim = makeSim(world, { density: 0 }), b = sim.bridges.list.find((q) => q.matters && !q.d.every)!, at = (o: Partial<Now> = {}): Now => ({ t: 0, wall: 0, driving: true, riders: false, boat: { x: b.x + 4000, y: b.y, vx: 0, vy: 0 }, bridges: sim.bridges, ...o }), q = new Quiet(), open = `${b.d.n} is open`;
  for (const [k, m] of [['collision', 'Hit a pier'], ['ground', 'Touched the bottom'], ['police', 'Stop the boat'], ['takeover', 'No safe route'], ['charge', '19% left'], ['flood', 'Pumps running'], ['ticket', '40'], ['divert', 'Damaged']]) for (let i = 0; i < 3; i++) assert.ok(q.shows(k, m, at()), k);
  assert.equal(q.shows('weather', 'Rain setting in', at()), false); assert.equal(q.shows('weather', 'Clearing up', at()), false); assert.ok(q.shows('weather', 'Squall on the way', at())); assert.equal(q.shows('weather', 'In the squall. Strong wind and heavy rain', at({ t: 90, wall: 90 })), false); assert.ok(q.shows('weather', 'Squall on the way', at({ t: 2000, wall: 2000 })));
  assert.equal(q.shows('slow', 'Down to 12 kn until she can see further', at()), false); assert.ok(q.shows('slow', 'Down to 15 kn to save charge', at())); assert.equal(q.shows('slow', 'Down to 8 kn to save charge', at({ t: 30, wall: 30 })), false); assert.ok(q.shows('slow', 'Down to 8 kn because of the damage', at({ t: 30, wall: 30 }))); assert.equal(q.shows('slow', 'Down to 8 kn to save charge', at({ t: 1200, wall: 5 })), false, 'nor in quick time');
  assert.ok(q.shows('arrived', 'Docked at Argyle Pier', at())); assert.equal(q.shows('arrived', 'Docked at Argyle Pier', at({ riders: true })), false);
  assert.equal(q.shows('bridge', open, at()), false); assert.equal(q.shows('bridge', open, at({ driving: false })), false, 'not for one you have nothing to do with'); const near = { driving: false, boat: { x: b.x + 200, y: b.y, vx: -3, vy: 0 } }; assert.ok(q.shows('bridge', open, at(near))); assert.equal(q.shows('bridge', `${b.d.n} is about to open`, at(near)), false); assert.ok(q.shows('horn', b.d.n, at({ driving: false }))); assert.ok(q.shows('bridge', open, at({ driving: false })), 'the one you called'); assert.equal(q.shows('horn', b.d.n, at()), false);
});
test('nothing riders say is written across the view', () => { const main = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'); assert.ok(main.includes('chats.take(rides.texts)')); assert.ok(!/alerts\.show\([^;]*(rides\.(texts|reviews|last)|partyName|\.said)/.test(main)); });
