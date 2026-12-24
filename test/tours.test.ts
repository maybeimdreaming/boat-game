// The boat must drive itself between every destination, through traffic, wind and tide, without touching anything.
import assert from 'node:assert/strict';
import os from 'node:os';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import type { Leg } from './load.ts';

const TOURS = [
  { stops: ['Pepperwood', 'Argyle Pier', 'Paddle Lagoon', 'Market Wharf', 'Regatta Cove'], seed: 1, tide: 0.25, wind: 6 },
  { stops: ['Market Wharf', 'Bellwether', 'Foghorn Rock', 'Hammock Cove', 'Pepperwood'], seed: 2, tide: 0.75, wind: 8 },
  { stops: ['Argyle Pier', 'Juniper Cove', 'Kiln Harbor', 'Quill Marina', 'Bathhouse Cove'], seed: 3, tide: 0.25, wind: 9 },
  { stops: ['Fort Thimble', 'Ropewalk Harbor', 'Lookout Cove', 'Bellwether', 'Argyle Pier'], seed: 4, tide: 0.6, wind: 5 },
  { stops: ['Juniper Cove', 'Fort Thimble', 'Regatta Cove', 'Foghorn Rock', 'Paddle Lagoon'], seed: 5, tide: 0.0, wind: 7 },
  { stops: ['Quill Marina', 'Pepperwood', 'Bathhouse Cove', 'Juniper Cove', 'Market Wharf'], seed: 6, tide: 0.75, wind: 4 },
  { stops: ['Ropewalk Harbor', 'Kiln Harbor', 'Lookout Cove', 'Fort Thimble', 'Argyle Pier'], seed: 7, tide: 0.25, wind: 9 },
  { stops: ['Bellwether', 'Quill Marina', 'Hammock Cove', 'Ropewalk Harbor', 'Foghorn Rock'], seed: 8, tide: 0.5, wind: 6 },
];
// Weather that changes on the way, with swimmers, crab pots, tows and the rest about: what is met is settled by the seed.
const WILD = [
  { stops: ['Quill Marina', 'Pepperwood', 'Bathhouse Cove', 'Juniper Cove'], seed: 104, tide: 0.92, wind: 5, sky: 'changing', profile: 'Hurry' },
  { stops: ['Ropewalk Harbor', 'Tannery Basin', 'Fort Thimble', 'Argyle Pier'], seed: 105, tide: 0.15, wind: 5, sky: 'squalls', profile: 'Standard' },
  { stops: ['Market Wharf', 'Foghorn Rock', 'Bellwether', 'Hammock Cove'], seed: 106, tide: 0.38, wind: 5, sky: 'fog', profile: 'Chill' },
];
// SOAK=n repeats every tour n more times with fresh traffic, tide, wind and driving profile.
const base = [...TOURS] as (typeof TOURS[number] & { profile?: string })[];
for (let k = 1; k <= Number(process.env.SOAK ?? 0); k++) for (const [i, o] of base.entries()) TOURS.push({ ...o, seed: o.seed + 100 * k, tide: (i * 0.37 + k * 0.23) % 1, wind: 3 + ((i * 5 + k * 3) % 9), profile: ['Hurry', 'Chill', 'Standard', 'Hurry', 'Sloth'][(i + k) % 5] } as (typeof TOURS)[number]);
TOURS.push(...WILD);
const run = (o: object) => new Promise<Leg[]>((ok, no) => { const w = new Worker(new URL('./tour.worker.ts', import.meta.url), { workerData: o }); w.once('message', ok); w.once('error', no); });

// Bounded so the suite leaves the machine usable.
const slots = Math.max(1, Math.min(6, os.availableParallelism() - 2));
test('self-driving tours', { concurrency: slots }, async (t) => {
  await Promise.all(TOURS.map((o) => t.test(o.stops.join(' > ') + ('sky' in o ? `, ${(o as { sky: string }).sky}` : ''), async () => {
    const legs = await run(o);
    for (const l of legs) console.log(`${l.ok ? 'ok  ' : 'FAIL'} s${o.seed} ${`${l.from} > ${l.to}`.padEnd(38)} ${String(l.sec).padStart(5)}s ${l.km.toFixed(1).padStart(5)}km top ${l.topKn}kn hit ${l.collisions} ground ${l.groundings} closest ${l.minSep}m ${l.sepKind} ${l.note} ${l.ok ? '' : l.end}`);
    for (const l of legs) { assert.ok(l.ok, `${l.from} > ${l.to}: ${l.note} ${l.end}`); assert.equal(l.collisions, 0, `${l.from} > ${l.to}: ${l.note}`); assert.equal(l.groundings, 0, `${l.from} > ${l.to}: ${l.note}`); }
    assert.equal(legs.length, o.stops.length - 1);
  })));
});
