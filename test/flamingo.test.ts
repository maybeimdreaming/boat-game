// Flamingo Coast: every harbour and anchorage, under and through its drawbridges, without touching anything.
import assert from 'node:assert/strict';
import os from 'node:os';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import type { Leg } from './load.ts';

const TOURS = [
  { stops: ['Flamingo Marina', 'Sundown Harbor', 'Rialto Cove', 'Port Terminal', 'Breakwater Marina'], seed: 1, tide: 0.25, wind: 6 },
  { stops: ['Rivertown', 'Flamingo Marina', 'Stadium Basin', 'Coconut Landing'], seed: 2, tide: 0.75, wind: 8 },
  { stops: ['Canal Street', 'Manatee Lagoon', 'Pelican Cut Marina', 'Sunday Sandbar'], seed: 3, tide: 0.5, wind: 5 },
  { stops: ['Long Key Yacht Basin', 'Smuggler\u2019s Cove', 'Cape Light', 'The Stilts', 'The Flats', 'Mangrove Landing'], seed: 4, tide: 0.1, wind: 7 },
  { stops: ['Breakwater Marina', 'Reef Stop', 'Pelican Cut Marina'], seed: 5, tide: 0.9, wind: 6 },
  { stops: ['Coconut Landing', 'Coconut Moorings', 'Pine Key Lagoon', 'Long Key Yacht Basin'], seed: 6, tide: 0.4, wind: 9 },
  { stops: ['Port Terminal', 'Rivertown', 'Sundown Harbor'], seed: 7, tide: 0.65, wind: 5, sky: 'squalls', profile: 'Standard' },
  { stops: ['Pelican Cut Marina', 'Canal Street', 'Flamingo Marina'], seed: 8, tide: 0.3, wind: 5, sky: 'changing', profile: 'Hurry' },
];
const run = (o: object) => new Promise<Leg[]>((ok, no) => { const w = new Worker(new URL('./tour.worker.ts', import.meta.url), { workerData: { place: 'flamingo', ...o } }); w.once('message', ok); w.once('error', no); });
const slots = Math.max(1, Math.min(6, os.availableParallelism() - 1));
test('self-driving tours of Flamingo Coast', { concurrency: slots }, async (t) => {
  await Promise.all(TOURS.map((o) => t.test(o.stops.join(' > '), async () => {
    const legs = await run(o);
    for (const l of legs) console.log(`${l.ok ? 'ok  ' : 'FAIL'} s${o.seed} ${`${l.from} > ${l.to}`.padEnd(44)} ${String(l.sec).padStart(5)}s ${l.km.toFixed(1).padStart(5)}km top ${l.topKn}kn hit ${l.collisions} ground ${l.groundings} closest ${l.minSep}m ${l.sepKind} ${l.note} ${l.ok ? '' : l.end}`);
    for (const l of legs) { assert.ok(l.ok, `${l.from} > ${l.to}: ${l.note} ${l.end}`); assert.equal(l.collisions, 0, `${l.from} > ${l.to}: ${l.note}`); assert.equal(l.groundings, 0, `${l.from} > ${l.to}: ${l.note}`); }
    assert.equal(legs.length, o.stops.length - 1);
  })));
});
