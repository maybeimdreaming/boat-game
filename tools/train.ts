// Trains the driver by practice and writes src/sim/weights.ts. See src/sim/practice.ts for what it practises.
//   nice node tools/train.ts --group sail --minutes 15 --workers 5 --out .train/sail       practise one group
//   nice node tools/train.ts --lessons --rounds 3 --from .train/sail.best.json --out .train/judge   teach the judge by playing out the alternatives
//   Add --heads pace to practise only corner speed, braking, look-ahead and steering.
//   Add --pictures 0.5 to have her find everyone in the camera pictures in half of the runs.
//   node tools/train.ts --ship .train/sail.best.json .train/berth.best.json --version 1    merge heads and write the weights file
import { JUDGE } from '../src/sim/brain.ts';
import { PLACES } from '../src/places.ts';
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadWorld } from '../test/load.ts';
import { HEADS, SIZE, awaken, newborn, pack, usable } from '../src/sim/brain.ts';
import { Gym, Learner, headsOf, ponder, regret, study, tryPair } from '../src/sim/practice.ts';
import type { Group, Lesson } from '../src/sim/practice.ts';

type Job = { id: number; w: Float32Array | null; group: Group } & ({ seed: number; sigma: number; runs: number[]; heads?: (keyof typeof HEADS)[] } | { play: number[] } | { ponder: number });
const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };

if (!isMainThread) {
  const gym = Gym.fleet(PLACES.filter(p => p.ready).map(p => loadWorld(p.id))); gym.pictures = (workerData as { pictures: number }).pictures;
  parentPort!.on('message', (j: Job) => {
    if ('play' in j) { const b = awaken(j.w); parentPort!.postMessage({ id: j.id, out: j.play.map((n) => gym.play(j.group, n, b)) }); }
    else if ('ponder' in j) parentPort!.postMessage({ id: j.id, ...ponder(gym, awaken(j.w)!, j.ponder) });
    else parentPort!.postMessage({ id: j.id, d: tryPair(gym, j.w!, j.group, j.seed, j.sigma, j.runs, j.heads) });
  });
} else if (process.argv.includes('--ship')) {
  const at = process.argv.indexOf('--ship'), w = newborn(); let trips = 0;
  for (let i = at + 1; i < process.argv.length && !process.argv[i].startsWith('--'); i++) { const f = JSON.parse(fs.readFileSync(process.argv[i], 'utf8')) as { group: Group; w: number[]; trips: number }; if (f.w.length !== SIZE) throw new Error('wrong size'); for (const h of headsOf(f.group)) for (let k = HEADS[h][0]; k < HEADS[h][1]; k++) w[k] = f.w[k]; trips += f.trips; }
  const candidate = arg('candidate', '');
  if (candidate) {
    if (trips || !process.argv.includes('--version')) throw Error('Use --ship --candidate FILE --version N');
    const saved = JSON.parse(fs.readFileSync(candidate, 'utf8'));
    const full = Float32Array.from(saved.w);
    if (!usable(full) || !Number.isSafeInteger(saved.trips) || saved.trips < 0) throw Error('Invalid candidate');
    w.set(full);
    trips = saved.trips;
  }
  fs.writeFileSync(new URL('../src/sim/weights.ts', import.meta.url), `// Written by tools/train.ts. Do not edit by hand.\nimport { unpackWeights } from './brain.ts';\nexport const SHIPPED_VERSION = ${arg('version', '1')};\n/** Practice runs behind these weights. */\nexport const SHIPPED_TRIPS = ${trips};\nexport const SHIPPED = unpackWeights('${pack(w)}');\n`);
  console.log(`shipped ${SIZE} weights, ${trips} practice runs`);
} else {
  const group = arg('group', 'sail') as Group, out = arg('out', `.train/${group}`), n = Number(arg('workers', '4')), pairs = Number(arg('pairs', '40')), runs = Number(arg('runs', '2')), sigma0 = Number(arg('sigma', '0.3')), rate = Number(arg('rate', '0.35')), stop = Date.now() + Number(arg('minutes', '10')) * 60_000, VAL = Number(arg('val', '240'));
  const heads = arg('heads', '') ? (arg('heads', '').split(',') as (keyof typeof HEADS)[]) : undefined; // practise only part of the driver, which takes far fewer runs
  const from = arg('from', ''), prev = from ? (JSON.parse(fs.readFileSync(from, 'utf8')) as { w: number[]; trips: number; next: number }) : null;
  if (prev && prev.w.length !== SIZE) throw Error('Incompatible checkpoint. Start a fresh run.');
  const learner = new Learner(prev ? Float32Array.from(prev.w) : newborn()), log = fs.createWriteStream(`${out}.log`, { flags: 'a' }); let trips = prev?.trips ?? 0, next = prev?.next ?? 10_000, id = 0;
  const wait = new Map<number, (m: never) => void>(), pool = Array.from({ length: n }, () => { const w = new Worker(new URL(import.meta.url), { workerData: { pictures: Number(arg('pictures', '0')) } }); w.on('message', (m: { id: number }) => { wait.get(m.id)!(m as never); wait.delete(m.id); idle(w); }); w.on('error', (e) => { throw e; }); return w; }), queue: object[] = [], free: Worker[] = [...pool];
  const idle = (w: Worker) => { const j = queue.shift(); if (j) w.postMessage(j); else free.push(w); };
  const ask = <T>(j: object) => new Promise<T>((ok) => { const q = { ...j, id: ++id }; wait.set(id, ok as (m: never) => void); const w = free.pop(); if (w) w.postMessage(q); else queue.push(q); });
  // A fixed validation set, separate from both practice and the frozen evaluation set, picks which checkpoint to keep.
  const val = Array.from({ length: VAL }, (_, i) => 5_000_000 + i), check = async (w: Float32Array | null) => { const parts: number[][] = []; for (let i = 0; i < VAL; i += 10) parts.push(val.slice(i, i + 10)); const r = await Promise.all(parts.map((play) => ask<{ out: { cost: number }[] }>({ w, group, play }))); return r.flatMap((q) => q.out.map((o) => Math.min(60, o.cost))); };
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length, say = (s: string) => { log.write(s + '\n'); console.log(s); };
  const old = await check(null), avg = learner.w.slice(); let best = mean(await check(learner.w)); say(`hand-written ${mean(old).toFixed(3)}  start ${best.toFixed(3)}`);
  const save = (f: string, w: Float32Array) => fs.writeFileSync(f, JSON.stringify({ group, trips, next, w: Array.from(w) }));
  if (process.argv.includes('--lessons')) {
    // Policy improvement by look-ahead: from real moments, play several candidates for real, then fit the judge to prefer what turned out cheap.
    const all: Lesson[] = [], test: Lesson[] = [];
    const replay = arg('replay', '');
    if (replay) {
      const saved = JSON.parse(fs.readFileSync(replay, 'utf8')) as { x: number[]; q: number[] }[];
      for (const l of saved) {
        if (l.x.length !== JUDGE.length * l.q.length || !l.q.length) throw Error('Invalid replay features');
        all.push({ x: Float32Array.from(l.x), q: Float32Array.from(l.q) });
      }
    }
    let w: Float32Array = learner.w.slice();
    for (let round = 1; round <= Number(arg('rounds', '3')); round++) {
      const until = Date.now() + (Number(arg('minutes', '10')) * 60_000) / Number(arg('rounds', '3')); let fresh = 0;
      await Promise.all(pool.map(async () => { while (Date.now() < until) { const k = next++, r = await ask<{ lessons: Lesson[]; runs: number }>({ w, group, ponder: k }); trips += r.runs; fresh += r.lessons.length; (k % 8 === 0 ? test : all).push(...r.lessons); } }));
      let pick = w, low = Infinity, how = ''; for (const keep of [0.02, 0.005, 0.001]) { const c = study(w, all, { epochs: 40, rate: 0.01, keep }), q = regret(c, test); how += ` ${keep}:${q.toFixed(3)}`; if (q < low) { low = q; pick = c; } }
      const c = await check(pick), m = mean(c), d = c.map((v, i) => v - old[i]), dm = mean(d), se = Math.sqrt(mean(d.map((v) => (v - dm) ** 2)) / d.length);
      say(`round ${round} lessons ${all.length}+${test.length} (${fresh} new) trips ${trips} regret start ${regret(learner.w, test).toFixed(3)} now ${regret(w, test).toFixed(3)} ->${how} (train ${regret(pick, all).toFixed(3)}) val ${m.toFixed(3)} best ${best.toFixed(3)} vs hand ${dm.toFixed(3)} ± ${(1.96 * se).toFixed(3)} ${new Date().toISOString().slice(11, 19)}`); w = pick; avg.set(w); save(`${out}.r${round}.json`, w); if (m < best) { best = m; save(`${out}.best.json`, w); }
    }
    fs.writeFileSync(`${out}.lessons.json`, JSON.stringify(all.map((l) => ({ x: Array.from(l.x, (v) => +v.toFixed(4)), q: Array.from(l.q, (v) => +v.toFixed(3)) }))));
  } else for (let gen = 1; Date.now() < stop; gen++) {
    const sigma = Math.max(sigma0 * 0.4, sigma0 * 0.995 ** gen), tries = await Promise.all(Array.from({ length: pairs }, () => { const seed = next, rs = Array.from({ length: runs }, () => next++); return ask<{ d: number }>({ w: learner.w, group, seed, sigma, runs: rs, ...(heads && { heads }) }).then((r) => ({ seed, d: r.d })); }));
    trips += pairs * runs * 2; learner.step(group, tries, sigma, rate, heads); for (let i = 0; i < SIZE; i++) avg[i] += (learner.w[i] - avg[i]) * 0.12;
    if (gen % 12 === 0) { const c = await check(avg), m = mean(c), d = c.map((v, i) => v - old[i]), dm = mean(d), se = Math.sqrt(mean(d.map((v) => (v - dm) ** 2)) / d.length); if (m < best) { best = m; save(`${out}.best.json`, avg); } save(`${out}.last.json`, avg); say(`gen ${gen} trips ${trips} val ${m.toFixed(3)} best ${best.toFixed(3)} vs hand ${dm.toFixed(3)} ± ${(1.96 * se).toFixed(3)} sigma ${sigma.toFixed(3)} ${new Date().toISOString().slice(11, 19)}`); }
  }
  save(`${out}.last.json`, avg); log.end(); await Promise.all(pool.map((w) => w.terminate()));
}
