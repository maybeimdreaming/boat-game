// She should sail as a calm helmsman would: no swinging from side to side for boats that are far away or only correcting their course.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWorld, makeSim } from './load.ts';
import { wrap } from '../src/sim/world.ts';
import { Traffic } from '../src/sim/traffic.ts';
import type { Vessel } from '../src/sim/traffic.ts';

const w = loadWorld('empire-harbor');
/** Along the Midtown shore with nobody about but what `put` adds and moves. Gives back the times she changed sides and how far her bow swung, in degrees. */
function alongMidtown(put: (sim: ReturnType<typeof makeSim>) => (t: number, dt: number) => void) {
  const sim = makeSim(w, { seed: 5, density: 0, hazards: 0 }, 'Fulton Wharf'), g = w.meta.places.find((p) => p.n === 'Midtown East Quay')!, ap = sim.ap; sim.setDestination(sim.resolve(g.x, g.y, g.n, g.mode)); assert.ok(sim.engage());
  while (sim.boat.y < 3700) sim.step(); const move = put(sim), t0 = sim.t; let side = 0, flips = 0, left = 0, right = 0; const h0 = sim.boat.h;
  while (sim.t < t0 + 60) { move(sim.t - t0, 1 / 30); sim.step(); const d = ap.lastFrame?.offset ?? 0; if (Math.abs(d) > 5) { if (side && Math.sign(d) !== side) flips++; side = Math.sign(d); } const e = (wrap(sim.boat.h - h0) * 180) / Math.PI; left = Math.min(left, e); right = Math.max(right, e); }
  return { flips, swung: right - left, hits: sim.stats.collisions };
}
const add = (sim: ReturnType<typeof makeSim>, v: Partial<Vessel> & Pick<Vessel, 'kind' | 'x' | 'y' | 'h' | 'spd' | 'len' | 'beam'>): Vessel => { const q: Vessel = { id: 9001, vx: 0, vy: 0, name: '', seg: 0, dir: 1, wait: 0, cruise: v.spd, off: 0, seen: false, own: true, ...v }; sim.traffic.list.push(q); return q; };
const go = (v: Vessel, turn: number, dt: number) => { v.turn = turn; v.h = wrap(v.h + turn * dt); v.vx = Math.sin(v.h) * v.spd; v.vy = Math.cos(v.h) * v.spd; v.x += v.vx * dt; v.y += v.vy * dt; };

test('a jet ski going round in circles well off to one side is left to it', () => {
  const r = alongMidtown((sim) => { const v = add(sim, { kind: 'jetski', x: sim.boat.x + 120, y: sim.boat.y + 500, h: 0, spd: 10, len: 3.2, beam: 1.2 }); return (_t, dt) => go(v, 0.14, dt); });
  assert.equal(r.hits, 0); assert.equal(r.flips, 0, 'changed sides'); assert.ok(r.swung < 25, `swung through ${r.swung.toFixed(0)} degrees`);
});

test('a ferry that corrects her course a little at a time does not send her from one side to the other', () => {
  const r = alongMidtown((sim) => { const v = add(sim, { kind: 'ferry', x: sim.boat.x + 60, y: sim.boat.y + 900, h: Math.PI, spd: 11, len: 34, beam: 9 }); return (t, dt) => go(v, t % 3 < 1 ? (t % 6 < 3 ? 0.12 : -0.12) : 0, dt); });
  assert.equal(r.hits, 0); assert.equal(r.flips, 0, 'changed sides');
});

test('other boats ease the wheel off as they come on to a new course', () => {
  const tr = new Traffic(w, 4, 1), far = { x: 1e5, y: 1e5, vx: 0, vy: 0 }; let jerks = 0, n = 0; const was = new Map<Vessel, number>();
  for (let i = 0; i < 30 * 60; i++) { tr.step(1 / 30, far as never); for (const v of tr.list) { if (v.kind !== 'ferry' || v.berth) continue; const r = v.turn ?? 0, q = was.get(v); if (q !== undefined) { n++; if (Math.abs(q) > 0.1 && Math.abs(r) < 0.01) jerks++; } was.set(v, r); } }
  assert.ok(n > 1000); assert.equal(jerks, 0, 'hard over one moment and amidships the next');
});
