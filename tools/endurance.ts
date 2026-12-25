// Long-running, resumable practice. Only completed counterfactual runs count.
// Usage: nice node tools/endurance.ts --target 250000 --workers 4
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { pack, unpackWeights, usable } from '../src/sim/brain.ts';
import { regret, safePair, study } from '../src/sim/practice.ts';
import type { Lesson, Outcome } from '../src/sim/practice.ts';
import { SHIPPED, SHIPPED_TRIPS, SHIPPED_VERSION } from '../src/sim/weights.ts';

function option(name: string, fallback: number) {
  const index = process.argv.indexOf('--' + name);
  const n = index < 0 ? fallback : Number(process.argv[index + 1]);
  if (!Number.isSafeInteger(n) || n <= 0) throw Error('Invalid --' + name);
  return n;
}
const target = option('target', 250000), workers = option('workers', 4);
const batch = option('batch', 128), checks = option('checks', 64);
if (workers > 8 || batch < 8 || checks < 16) throw Error('Use 1–8 workers, batch >= 8 and checks >= 16');
if (!usable(SHIPPED)) throw Error('No starting model');
const dir = '.train/endurance-v' + SHIPPED_VERSION;
fs.mkdirSync(dir, { recursive: true });
function write(name: string, data: unknown) {
  const path = dir + '/' + name;
  fs.writeFileSync(path + '.tmp', JSON.stringify(data));
  fs.renameSync(path + '.tmp', path);
}
const start = { base: pack(SHIPPED), w: pack(SHIPPED), trips: SHIPPED_TRIPS, next: 20000000, scenarios: 0,
  rounds: 0, adopted: 0, modelTrips: SHIPPED_TRIPS, hard: [] as number[] };
const file = dir + '/state.json';
const state: typeof start = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : start;
let champ = unpackWeights(state.w);
if (!usable(champ) || state.base !== pack(SHIPPED)) throw Error('Checkpoint is for a different model');
const pool = Array.from({ length: workers }, () => new Worker(new URL('./train.ts', import.meta.url)));
let stopping = false;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });

async function run<T>(jobs: object[]) {
  const results: T[] = [];
  let cursor = 0;
  await Promise.all(pool.map(async worker => {
    while (cursor < jobs.length) {
      const id = cursor++;
      const reply = once(worker, 'message');
      worker.postMessage({ ...jobs[id], id, group: 'sail' });
      const [message] = await reply;
      if (message.id !== id) throw Error('Unexpected worker response');
      results[id] = message;
    }
  }));
  return results;
}
async function compare(a: Float32Array, b: Float32Array, first: number) {
  const jobs = [];
  for (let i = 0; i < checks; i++) for (const w of [a, b]) jobs.push({ w, play: [first + i] });
  const out = await run<{ out: Outcome[] }>(jobs);
  const rows = out.map(r => r.out[0]), before = rows.filter((_, i) => !(i % 2)), after = rows.filter((_, i) => i % 2);
  const diffs = after.map((r, i) => r.cost - before[i].cost);
  const mean = diffs.reduce((sum, d) => sum + d, 0) / checks;
  const se = Math.sqrt(diffs.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (checks * (checks - 1)));
  return { mean, se, safe: safePair(after, before) };
}

try {
  while (state.trips < target && !stopping) {
    const seeds = Array.from({ length: batch }, (_, i) =>
      i % 5 === 4 && state.hard.length ? state.hard.shift()! : state.next++);
    const runs = await run<{ lessons: Lesson[]; runs: number }>(seeds.map(ponder => ({ w: champ, ponder })));
    const train: Lesson[] = [], test: Lesson[] = [];
    for (const [i, r] of runs.entries()) {
      state.trips += r.runs;
      if (seeds[i] % 8 === 0) test.push(...r.lessons);
      else {
        train.push(...r.lessons);
        if (r.lessons.some(l => Math.max(...l.q) - Math.min(...l.q) > 10) && state.hard.length < batch)
          state.hard.push(seeds[i]);
      }
    }
    state.scenarios += seeds.length;
    state.rounds++;
    const candidate = study(champ, train, { epochs: 12, rate: 0.004, keep: 0.02, seed: state.rounds });
    const improves = test.length > 0 && regret(candidate, test) < regret(champ, test);
    const fixed = improves ? await compare(champ, candidate, 60000000) : null;
    const fresh = fixed?.safe && fixed.mean < 0 ? await compare(champ, candidate, 70000000 + checks * state.rounds) : null;
    if (fresh?.safe && fresh.mean + 1.96 * fresh.se < 0) {
      champ = candidate;
      state.adopted++;
      state.modelTrips = state.trips;
      state.w = pack(champ);
      write('candidate-' + state.rounds + '.json', { group: 'sail', trips: state.modelTrips, next: state.next, w: [...champ] });
    }
    write('state.json', state);
    const { trips, rounds, scenarios, adopted, modelTrips } = state;
    const report = JSON.stringify({ trips, rounds, scenarios, adopted, modelTrips, fixed, fresh, at: new Date() });
    fs.appendFileSync(dir + '/progress.jsonl', report + '\n');
    console.log(report);
  }
} finally {
  await Promise.all(pool.map(w => w.terminate()));
}
