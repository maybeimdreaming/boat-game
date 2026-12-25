// The learned driver: its weights load, it is deterministic and quick, it can't override the safety rules, and it falls back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Brain, DOCK, JUDGE, PACE, SIZE, awaken, newborn, pack, unpackWeights, usable } from '../src/sim/brain.ts';
import { createLearner } from '../src/sim/learner.ts';
import type { Store } from '../src/sim/learner.ts';
import { Coach, Gym, Learner, dice, safePair, snapshot } from '../src/sim/practice.ts';
import type { CoachNews } from '../src/sim/practice.ts';
import { SHIPPED, SHIPPED_VERSION } from '../src/sim/weights.ts';
import { Traffic } from '../src/sim/traffic.ts';
import { loadWorld, makeSim, runLeg } from './load.ts';

const world = loadWorld(), gym = new Gym(world);
const under = (seed: number, brain: Brain | null | undefined, sec: number) => { const sim = makeSim(world, { seed, tide: 0.25, wind: 7 }); if (brain !== undefined) sim.ap.brain = brain; const p = world.meta.places.find((q) => q.n === 'Argyle Pier')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); sim.engage(); for (let i = 0; i < sec * 30; i++) sim.step(); return sim; };

test('the shipped weights load and are in charge', () => {
  assert.ok(usable(SHIPPED), 'weights'); assert.equal(SHIPPED.length, SIZE); assert.ok(SHIPPED_VERSION >= 1);
  const sim = under(3, undefined, 120), d = sim.ap.decision; assert.ok(sim.ap.brain); assert.ok(d.learned && d.id > 100 && d.n > 50 && d.confidence >= 0 && d.confidence <= 1);
  assert.equal(sim.ap.ribbon.length, 2 + 2 * d.len[d.chosen]); assert.ok(Math.abs(sim.ap.ribbon[2] - d.xy[d.chosen * 60]) < 0.01);
});
test('the same trip comes out the same every time', () => { const a = under(5, undefined, 200), b = under(5, undefined, 200); assert.deepEqual([a.boat.x, a.boat.y, a.boat.h], [b.boat.x, b.boat.y, b.boat.h]); });
test('missing or damaged weights fall back to the hand-written driver', () => {
  const nan = newborn(); nan[5] = NaN; for (const w of [null, undefined, new Float32Array(3), nan, unpackWeights('not base64!'), unpackWeights('')]) assert.equal(awaken(w), null);
  const sim = makeSim(world, { seed: 1, tide: 0.25, wind: 6 }); sim.ap.brain = awaken(nan); const l = runLeg(sim, 'Argyle Pier'); assert.ok(l.ok, l.note); assert.equal(sim.ap.decision.learned, false); assert.equal(l.collisions, 0);
});
test('no weights, however bad, can choose a way that hits something while a clear one exists', () => {
  let seen = 0; for (let k = 0; k < 6; k++) {
    const w = newborn(k + 1).map((v, i) => (i < JUDGE.length ? -v * 4 : v * 3 + Math.sin(i * k))), { sim } = gym.setup('sail', 40 + k); sim.ap.brain = awaken(w); sim.ap.setGoal(sim.ap.goal);
    for (let i = 0, id = 0; i < 1500 && sim.ap.engaged; i++) { sim.step(); const d = sim.ap.decision; if (d.id === id || !d.learned) continue; id = d.id; if (d.blocked.subarray(0, d.n).some((b) => !b)) { assert.equal(d.blocked[d.chosen], 0); seen++; } }
  } assert.ok(seen > 200, String(seen));
});
test('learned settings stay inside their limits', () => {
  const b = new Brain(newborn().map((v, i) => v * 50 * Math.sin(i))); for (let k = 0; k < 200; k++) {
    const x = Array.from({ length: 11 }, (_, i) => 3 * Math.sin(k * 1.7 + i * 2.3)), p = b.pace(x), d = b.dock(x); for (const [n, [lo, , hi]] of Object.entries(PACE)) assert.ok(p[n as keyof typeof PACE] >= lo - 1e-9 && p[n as keyof typeof PACE] <= hi + 1e-9, n); for (const [n, [lo, , hi]] of Object.entries(DOCK)) assert.ok(d[n as keyof typeof DOCK] >= lo - 1e-9 && d[n as keyof typeof DOCK] <= hi + 1e-9, n);
  }
});
test('a decision is quick enough for a phone', () => {
  const sim = under(3, undefined, 200), ap = sim.ap as unknown as { localPlan(): void }; for (let i = 0; i < 200; i++) ap.localPlan(); const t = performance.now(); for (let i = 0; i < 200; i++) ap.localPlan(); const ms = (performance.now() - t) / 200;
  const f = new Float32Array(JUDGE.length).fill(0.3), b = sim.ap.brain!, t1 = performance.now(); let s = 0; for (let i = 0; i < 65_000; i++) s += b.score(f, 0); const net = (performance.now() - t1) / 1000; console.log(`decision ${ms.toFixed(3)} ms, of which network ${net.toFixed(4)} ms`, s ? '' : ''); assert.ok(ms < 6, `${ms} ms`);
});
test('weights survive being packed', () => { const w = newborn(9); assert.deepEqual(unpackWeights(pack(w)), w); });
test('one learning step moves downhill', () => { const l = new Learner(newborn()), was = l.w.slice(); l.step('berth', [{ seed: 11, d: 1 }, { seed: 12, d: -1 }], 0.3, 0.3); let moved = 0; l.w.forEach((v, i) => { moved += Number(v !== was[i]); }); assert.ok(moved > 100 && usable(l.w)); });
test('practice runs headless, counts its trips and reports', () => {
  const c = new Coach(gym, { w: SHIPPED ?? newborn(), version: 4, trips: 100 }, { pairs: 1, gens: 1, check: 2 }).practise(); let n: CoachNews | undefined; for (let i = 0; i < 60 && !n?.last; i++) n = c.next().value; assert.ok(n?.last, 'finished one round'); assert.equal(n.trips, 104);
});
test('the learner remembers, adopts and resets', () => {
  const kept = new Map<string, string>(), store: Store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) }, ap: { brain: Brain | null } = { brain: null };
  const fake = { postMessage() {}, terminate() {}, onmessage: null as ((e: MessageEvent) => void) | null, onerror: null }, l = createLearner(ap, { store, data: './', worker: () => fake as never }); assert.equal(ap.brain?.version, SHIPPED_VERSION);
  let told = 0; l.onUpdate(() => told++); l.start(); assert.ok(l.running); const w = newborn(3), t = l.trips;
  fake.onmessage!({ data: { trips: t + 50, doing: 'checking', progress: 1, score: 9, adopted: { w, milestone: { version: l.version + 1, trips: t + 50, score: 9, at: 1 } } } } as MessageEvent); assert.equal(l.version, SHIPPED_VERSION + 1); assert.deepEqual(ap.brain!.w, w); assert.ok(told >= 2); l.stop(); assert.equal(l.running, false);
  const again = createLearner(ap, { store, data: './' }); assert.equal(again.version, SHIPPED_VERSION + 1); assert.equal(again.localTrips, t + 50 - (t - l.localTrips + 50)); assert.equal(again.history.length, 1);
  again.reset(); assert.equal(again.version, SHIPPED_VERSION); assert.equal(again.history.length, 0); kept.set('driver.learned', '{"from":1,"w":"@@"'); assert.equal(createLearner(ap, { store, data: './' }).version, SHIPPED_VERSION);
});
test('a remembered moment plays out the same again', () => {
  const { sim } = gym.setup('sail', 12), d = dice(5); (sim.traffic as unknown as { rnd: () => number }).rnd = d.f; sim.ap.setGoal(sim.ap.goal); for (let i = 0; i < 400; i++) sim.step(); const back = snapshot(sim, d.s);
  const go = (c: number) => { sim.ap.tryOut = c; for (let i = 0; i < 700; i++) sim.step(); sim.ap.tryOut = -1; const b = sim.boat; return [b.x, b.y, b.h, b.roll, sim.traffic.list.reduce((s, v) => s + v.x, 0), sim.stats.minSep]; };
  const a = go(-1); back(); const other = go(30); back(); assert.deepEqual(go(-1), a); assert.notDeepEqual(other, a);
});
test('ferries keep crossing instead of circling a mark they cannot reach', () => {
  const t = new Traffic(world, 1), own = { x: 1e6, y: 1e6, vx: 0, vy: 0 }, ferries = t.list.filter((v) => v.kind === 'ferry'), calls = new Map(ferries.map((v) => [v.id, 0]));
  for (let i = 0; i < 30 * 3600; i++) { t.step(1 / 30, own); for (const v of ferries) if (v.wait > 44.98) calls.set(v.id, calls.get(v.id)! + 1); } for (const v of ferries) assert.ok(calls.get(v.id)! >= 2, `${v.name} arrived ${calls.get(v.id)} times in an hour`);
});
test('boxed in, she moves clear of a ship or ferry bearing down on her, and does not end up waiting for a boat that waits for her', () => {
  for (const n of [1020000231, 1020000553]) { const { sim, limit } = gym.setup('sail', n, true); sim.ap.setGoal(sim.ap.goal); while (sim.t < limit && sim.ap.engaged && sim.ap.phase === 'cruise') sim.step(); assert.equal(sim.stats.collisions, 0, String(n)); assert.ok(sim.ap.phase !== 'cruise' || sim.speedKn > 3, `${n} still stuck`); }
});
test('after going round something she comes back to her route', () => {
  const sim = makeSim(world, { seed: 3, density: 0, tide: 0.25, wind: 5 }), p = world.meta.places.find((q) => q.n === 'Argyle Pier')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); sim.engage(); while (sim.ap.phase !== 'cruise' || sim.ap.s < 1200) sim.step();
  const at = sim.ap.path!.at(sim.ap.s + 260); sim.traffic.list.push({ id: 900, kind: 'moored', x: at[0], y: at[1], h: 0, spd: 0, vx: 0, vy: 0, len: 10, beam: 3.2, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false });
  let widest = 0; const from = sim.ap.s; while (sim.ap.s < from + 900) { sim.step(); widest = Math.max(widest, Math.abs(sim.ap.offset)); } assert.ok(widest > 10, `side-step ${widest}`); assert.ok(Math.abs(sim.ap.offset) < 6, `still ${sim.ap.offset.toFixed(0)} m off`); assert.equal(sim.stats.collisions, 0);
});

test('picture, weather, bridge and hazard replay can branch repeatedly', () => {
  const sim = makeSim(world, { seed: 21, weather: true, hazards: 1, density: 0.1 });
  sim.eyes.pictures = true;
  const advance = () => { for (let i = 0; i < 35; i++) sim.step(); };
  advance();
  const restore = snapshot(sim, { a: 1 });
  function run() {
    advance();
    return structuredClone([sim.eyes.list, sim.eyes.shoreDist, sim.traffic.list, sim.weather?.cells, sim.bridges.list, sim.boat]);
  }
  const expected = run();
  sim.eyes.pictures = false;
  advance();
  restore();
  assert.deepEqual(run(), expected);
  restore();
  assert.deepEqual(run(), expected);
});

test('shadow scoring never changes control and disengagement captures recent decisions', () => {
  const { sim } = gym.setup('sail', 12);
  const restore = snapshot(sim, { a: 0 });
  const drive = () => {
    for (let i = 0; i < 450; i++) sim.step();
    return structuredClone([sim.boat, sim.ap.controls, sim.ap.decision.chosen]);
  };
  const baseline = drive();
  restore();
  sim.ap.shadow = awaken(newborn());
  assert.deepEqual(drive(), baseline);
  sim.ap.disengage();
  const clip = sim.ap.clips.at(-1)!;
  assert.ok(clip.length > 0 && clip.length <= 40);
  assert.ok(clip.some(f => f.shadow !== null));
});

test('residual and linear judge gradients agree with finite differences', () => {
  const w = newborn().map((_, i) => Math.cos(i) * 0.12);
  const b = new Brain(w), x = Float32Array.from(JUDGE, (_, i) => Math.sin(i)), g = new Float64Array(w.length);
  b.gradient(x, 0, 1, g);
  for (let i = 0; i < w.length; i++) {
    const v = w[i];
    w[i] = v + 0.001;
    const plus = b.score(x, 0);
    w[i] = v - 0.001;
    const minus = b.score(x, 0);
    w[i] = v;
    assert.ok(Math.abs((plus - minus) / 0.002 - g[i]) < 0.0001, 'weight ' + i);
  }
});

test('practice cannot trade one trip’s safety for another', () => {
  const clean = { ok: true, groundings: 0, collisions: 0, nearMisses: 0, takeovers: 0 };
  const close = { ...clean, nearMisses: 1 };
  assert.ok(safePair([clean, clean], [close, clean]));
  assert.ok(!safePair([clean, close], [close, clean]));
  assert.ok(!safePair([{ ...clean, collisions: 1 }], [close]));
});
