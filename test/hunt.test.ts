// The hunt for the artifact: that every place's clue can be found and answered, that the code opens the lock, and that progress lasts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { CLUES } from '../src/sim/clues.ts';
import type { PlaceClue } from '../src/sim/clues.ts';
import { Hunt } from '../src/sim/hunt.ts';
import { findBerths } from '../src/sim/berths.ts';

const world = loadWorld(), code = (l: readonly PlaceClue[]) => l.map((c) => c.digits).join(''), fake = (id: string, digits: string): PlaceClue => ({ ...CLUES[0], id, map: id, name: id, digits });
const solve = (h: Hunt, c: PlaceClue) => { h.load(JSON.stringify({ v: 1, notes: { [c.id]: c.leads.length } })); assert.ok(h.answer(c, c.answers[0])); };

test('every place in the hunt is complete, and its parts fit the lock', () => {
  assert.equal(new Set(CLUES.map((c) => c.id)).size, CLUES.length); assert.equal(new Set(CLUES.map((c) => c.map)).size, CLUES.length);
  for (const c of CLUES) { assert.match(c.digits, /^\d{3}$/, c.name); assert.ok(c.leads.length && c.answers.length && c.ask && c.hint, c.name); for (const l of c.leads) { assert.ok(l.lead && l.hint && l.from && l.note, c.name); for (const a of c.answers) assert.ok(!`${l.lead} ${l.hint} ${l.note} ${l.from}`.toLowerCase().includes(a), `${c.name}: a note gives the answer away`); } }
});
test('self-driving can take you to every clue on this map', () => {
  const c = CLUES.find((v) => v.map === world.meta.name)!; assert.ok(c); const sim = makeSim(world, { density: 0, seed: 1 });
  for (const { at } of c.leads) {
    if ('dock' in at) { const p = world.meta.places.find((q) => q.n === at.dock); assert.ok(p, at.dock); assert.equal(p.mode, 'dock'); assert.ok(findBerths(world, p.x, p.y, 450, 1).length, at.dock); }
    else { const g = sim.resolve(at.x, at.y); assert.ok(g && Math.hypot(g.x - at.x, g.y - at.y) <= at.r - 15, `${at.x},${at.y} ${g && Math.hypot(g.x - at.x, g.y - at.y)}`); }
  }
});
test('notes turn up one at a time, in order, and only once', () => {
  const h = new Hunt(), c = CLUES[0], sim = makeSim(world, { density: 0, seed: 1 }), got: string[] = [], look = (sec: number) => { for (let i = 0; i < sec * 30; i++) { sim.step(); const e = h.step(sim); if (e?.type === 'note') got.push(e.lead.from); } };
  const visit = (i: number) => { const at = c.leads[i].at; if ('dock' in at) { const p = world.meta.places.find((q) => q.n === at.dock)!; sim.startAtBerth(findBerths(world, p.x, p.y, 450, 1)[0]); } else { const g = sim.resolve(at.x, at.y)!; sim.moored = null; Object.assign(sim.boat, { x: g.x, y: g.y, vx: 0, vy: 0 }); } };
  look(10); assert.equal(got.length, 0, 'nothing at the first dock'); visit(c.leads.length - 1); look(1); assert.equal(got.length, 0, 'not out of turn'); assert.equal(h.answer(c, c.answers[0]), false, 'no answer before the notes');
  c.leads.forEach((l, i) => { visit(i); look(8); assert.equal(got.length, i + 1); assert.equal(got[i], l.from); look(3); assert.equal(got.length, i + 1); }); assert.equal(h.next(c), null);
});
test('answers forgive capitals, articles and punctuation, and nothing else', () => {
  const c = CLUES[0], a = c.answers[0], h = new Hunt().load(JSON.stringify({ v: 1, notes: { [c.id]: 99 } })); for (const bad of ['', '  ', 'the', 'xyzzy', a.slice(1)]) assert.equal(h.answer(c, bad), false, bad); assert.equal(h.isSolved(c), false);
  assert.ok(h.answer(c, `  The ${a.toUpperCase()}! `)); assert.equal(h.parts()[0].digits, c.digits);
});
test('the lock opens to the whole code, and makes a guesser wait', () => {
  const h = new Hunt(); assert.equal(h.length, CLUES.length * 3); const wrong = '0'.repeat(h.length); for (let i = 0; i < 3; i++) assert.equal(h.unlock(wrong, 100), false); assert.equal(h.jammed(100), 20); assert.equal(h.unlock(code(CLUES), 110), false, 'jammed'); assert.equal(h.jammed(121), 0); assert.ok(h.unlock(code(CLUES), 121)); assert.ok(h.open);
});
test('more places make a longer code and keep what was already found', () => {
  const A = fake('a', '123'), B = fake('b', '456'), one = new Hunt([A]); solve(one, A); assert.ok(one.complete); const kept = JSON.stringify(one.save());
  const two = new Hunt([B, A]).load(kept); assert.equal(two.complete, false); assert.equal(two.length, 6); assert.deepEqual(two.parts().map((p) => p.digits), [null, '123']); assert.equal(two.unlock('123', 0), false); solve(two, B); assert.ok(two.unlock('456123', 0));
  assert.ok(new Hunt([A, B, fake('c', '789')]).load(JSON.stringify(two.save())).open, 'once open, always open'); const less = new Hunt([B]).load(kept); assert.equal(less.complete, false); assert.ok(less.save().solved.includes('a'), 'kept for later');
});
test('a missing or damaged save starts the hunt afresh', () => { for (const s of [null, '', '{', 'null', '7', '{"v":2,"open":true}', '{"v":1,"notes":7,"solved":"x","open":"yes","rattles":"z"}', '{"v":1,"notes":{"bay":-4}}']) { const h = new Hunt().load(s); assert.equal(h.open, false, String(s)); assert.equal(h.complete, false); assert.equal(h.found(CLUES[0]).length, 0, String(s)); } });
test('something rattles at speed, a little at first, and again once the code is whole', () => {
  const sim = makeSim(world, { density: 0, seed: 1 }), c = CLUES[0], shake = (h: Hunt) => { sim.moored = null; sim.boat.vx = 9; sim.boat.vy = 0; return h.step(sim)?.type; }; let kept: string | null = null; const said: (string | undefined)[] = []; Object.assign(sim.boat, { x: 3000, y: 5000 });
  for (let i = 0; i < 5; i++) { const h = new Hunt().load(kept); said.push(shake(h)); assert.equal(shake(h), undefined, 'once a session'); kept = JSON.stringify(h.save()); } assert.deepEqual(said, ['rattle', 'rattle', 'rattle', undefined, undefined]);
  const h = new Hunt(CLUES).load(JSON.stringify({ v: 1, notes: Object.fromEntries(CLUES.map((v) => [v.id, 9])), solved: CLUES.slice(1).map((v) => v.id), rattles: 9 })); assert.ok(h.answer(c, c.answers[0])); assert.equal(shake(h), 'rattle'); h.open = true; assert.equal(shake(new Hunt().load(JSON.stringify(h.save()))), undefined);
});
