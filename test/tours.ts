// Runs self-driven trips side by side in one place and checks that nothing is touched. Used by the tests that list the trips.
import assert from 'node:assert/strict';
import os from 'node:os';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import type { Leg } from './load.ts';

export interface Tour { stops: string[]; seed: number; tide: number; wind: number; sky?: string; profile?: string }
export function tours(name: string, place: string, list: Tour[]) {
  const run = (o: object) => new Promise<Leg[]>((ok, no) => { const w = new Worker(new URL('./tour.worker.ts', import.meta.url), { workerData: { place, ...o } }); w.once('message', ok); w.once('error', no); });
  const slots = Math.max(1, Math.min(6, os.availableParallelism() - 1));
test(name, { concurrency: slots }, async (t) => {
  await Promise.all(list.map((o) => t.test(o.stops.join(' > '), async () => {
    const legs = await run(o);
    for (const l of legs) console.log(`${l.ok ? 'ok  ' : 'FAIL'} s${o.seed} ${`${l.from} > ${l.to}`.padEnd(44)} ${String(l.sec).padStart(5)}s ${l.km.toFixed(1).padStart(5)}km top ${l.topKn}kn hit ${l.collisions} ground ${l.groundings} closest ${l.minSep}m ${l.sepKind} ${l.note} ${l.ok ? '' : l.end}`);
    for (const l of legs) { assert.ok(l.ok, `${l.from} > ${l.to}: ${l.note} ${l.end}`); assert.equal(l.collisions, 0, `${l.from} > ${l.to}: ${l.note}`); assert.equal(l.groundings, 0, `${l.from} > ${l.to}: ${l.note}`); }
    assert.equal(legs.length, o.stops.length - 1);
  })));
});
}
