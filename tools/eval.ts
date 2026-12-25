// Compares drivers on identical paired runs that practice never saw: held-out short situations (held-out routes and
// berths, their own seeds) and full harbour-to-harbour trips with normal traffic at every speed profile.
//   nice node tools/eval.ts [--sail 640] [--berth 320] [--trips 30] [--workers 8] [--set 2 for a different held-out set] [--weights file.json ...] [--out file.json]
import { PLACES } from '../src/places.ts';
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadWorld, makeSim } from '../test/load.ts';
import { awaken, newborn } from '../src/sim/brain.ts';
import { Gym, Referee, headsOf, safePair } from '../src/sim/practice.ts';
import { HEADS } from '../src/sim/brain.ts';
import type { Group, Outcome } from '../src/sim/practice.ts';
import type { ProfileName } from '../src/sim/autopilot.ts';
import { SHIPPED } from '../src/sim/weights.ts';

type Arm = 'shipped' | 'old' | 'previous' | 'unpractised' | 'new';
type Job = { group: Group; n: number; held: boolean } | { trip: number };
type Row = Outcome & { group: string; n: number; arm: Arm; km: number };
const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const PROFILES: ProfileName[] = ['Sloth', 'Chill', 'Standard', 'Hurry'];

if (!isMainThread) {
  const { files, arms } = workerData as { files: string[]; arms: Arm[] }, gym = Gym.fleet(PLACES.filter(p => p.ready).map(p => loadWorld(p.id))), w = files.length ? newborn() : SHIPPED;
  for (const f of files) { const q = JSON.parse(fs.readFileSync(f, 'utf8')) as { group: Group; w: number[] }; for (const h of headsOf(q.group)) for (let k = HEADS[h][0]; k < HEADS[h][1]; k++) w![k] = q.w[k]; }
  const previous = workerData.previous as string;
  const candidate = workerData.candidate as string;
  const proposed = candidate ? Float32Array.from(JSON.parse(fs.readFileSync(candidate, 'utf8')).w) : w;
  const brains = { shipped: awaken(SHIPPED), old: null, previous: previous ? awaken(Float32Array.from(JSON.parse(fs.readFileSync(previous, 'utf8')).w)) : null, unpractised: awaken(newborn()), new: awaken(proposed) }; if (!brains.new || (arms.includes('previous') && !brains.previous)) throw new Error('no usable weights');
  const trip = (i: number, arm: Arm): Row => {
    const { world, boat } = gym.scenario(i), P = world.meta.places, docks = P.filter((p) => p.mode === 'dock'), seed = 700_000 + i, a = docks[(i * 7) % docks.length], others = P.filter((p) => p !== a), to = others[(i * 11 + 3) % others.length], profile = PROFILES[i % 4];
    const sim = makeSim(world, { seed, boat, weather: true, hazards: 1, tide: (i * 0.377) % 1, wind: 3 + ((i * 2.7) % 9) }, a.n); sim.ap.brain = brains[arm]; sim.ap.profile = profile; const ref = new Referee(sim);
    sim.setDestination(sim.resolve(to.x, to.y, to.n, to.mode)); sim.engage(); while (sim.ap.engaged && sim.t < 7200) { sim.step(); ref.tick(); }
    const ok = !sim.ap.engaged && !!(sim.moored ?? sim.anchor), o = ref.finish('harbour', sim.t, ok, sim.events.filter((e) => e.type === 'takeover').length); return { ...o, group: 'trip', n: i, arm, km: sim.stats.distance / 1000 };
  };
  parentPort!.on('message', (j: Job) => parentPort!.postMessage(arms.map((arm) => ('trip' in j ? trip(j.trip, arm) : { ...gym.play(j.group, j.n, brains[arm], j.held), group: j.group, n: j.n, arm, km: 0 }))));
} else if (process.argv.includes('--harbors')) {
  const { harborMatrix } = await import('../test/harbor-matrix.ts');
  const repeats = Number(arg('soak', '0'));
  if (!Number.isSafeInteger(repeats) || repeats < 0) throw Error('Expected a nonnegative integer for --soak');
  const rows = [...harborMatrix(repeats)];
  console.table(rows);
  if (!rows.every(row => row.ok)) process.exitCode = 1;
} else {
  const files: string[] = []; for (let i = process.argv.indexOf('--weights') + 1; i && i < process.argv.length && !process.argv[i].startsWith('--'); i++) files.push(process.argv[i]);
  const candidate = arg('candidate', '');
  if (candidate && files.length) throw Error('Choose either --candidate or --weights');
  const arms = arg('arms', candidate ? 'shipped,new' : 'old,unpractised,new').split(',') as Arm[], base = arg('base', arms[0]) as Arm, held = !process.argv.includes('--dev'), set = Number(arg('set', '1')), first = held ? 1_000_000_000 + (set - 1) * 10_000_000 : 6_000_000 + Number(arg('skip', '0')), jobs: Job[] = [];
  for (let i = 0; i < Number(arg('trips', '0')); i++) jobs.push({ trip: held ? i + (set - 1) * 1000 : i + 5000 + Number(arg('skip', '0')) }); for (let i = 0; i < Number(arg('sail', '640')); i++) jobs.push({ group: 'sail', n: first + i, held }); for (let i = 0; i < Number(arg('berth', '320')); i++) jobs.push({ group: 'berth', n: first + i, held });
  const rows: Row[] = [], t0 = Date.now(); let left = jobs.length;
  await new Promise<void>((done) => { for (let k = 0; k < Number(arg('workers', '8')); k++) { const w = new Worker(new URL(import.meta.url), { workerData: { files, arms, candidate, previous: arg('previous', '') } }), go = () => { const j = jobs.shift(); if (j) w.postMessage(j); else void w.terminate(); }; w.on('message', (r: Row[]) => { rows.push(...r); go(); if (!--left) done(); }); w.on('error', (e) => { throw e; }); go(); } });
  if (arg('out', '')) fs.writeFileSync(arg('out', ''), JSON.stringify(rows));
  // A previous build can have a different feature layout. Compare its saved
  // outcomes by scenario ID without loading incompatible weights.
  const against = arg('against', '');
  if (against || (candidate && arms.includes('shipped'))) {
    const saved: Row[] = against ? JSON.parse(fs.readFileSync(against, 'utf8')) : rows;
    const key = (r: Row) => r.group + '/' + r.n;
    const prior = new Map(saved.filter(r => r.arm === (against ? 'new' : 'shipped')).map(r => [key(r), r]));
    const now = rows.filter(r => r.arm === 'new');
    if (!now.length || now.length !== prior.size) throw Error('unmatched evaluation sets');
    let delta = 0;
    for (const r of now) {
      const before = prior.get(key(r));
      if (!before || before.kind !== r.kind || before.profile !== r.profile) throw Error('unmatched ' + key(r));
      delta += r.cost - before.cost;
      if (!safePair([r], [before])) { console.error('Safety regression', key(r)); process.exitCode = 1; }
    }
    console.log('Mean paired cost change', delta / now.length);
    if (!(delta < 0)) process.exitCode = 1;
  }
  const table = (title: string, pick: (r: Row) => boolean) => {
    const by = new Map<string, Partial<Record<Arm, Row>>>(); for (const r of rows) if (pick(r)) { const k = r.group + r.n; by.set(k, { ...by.get(k), [r.arm]: r }); } const P = [...by.values()]; if (!P.length) return; console.log(`\n${title}: ${P.length} paired runs`);
    const M: [string, (r: Row) => number][] = [['success %', (r) => (r.ok ? 100 : 0)], ['collisions', (r) => r.collisions], ['groundings', (r) => r.groundings], ['takeovers', (r) => r.takeovers], ['near misses', (r) => r.nearMisses], ['closest pass m (<=130)', (r) => (Number.isFinite(r.minSep) ? Math.min(130, r.minSep) : 130)], ['crowding s', (r) => r.crowding], ['bow s', (r) => r.bow], ['time s', (r) => (r.ok ? r.time : NaN)], ['docking s', (r) => r.dockTime], ['touch m/s', (r) => r.touch], ['jerk m/s3', (r) => r.jerk], ['yaw rad/s', (r) => r.yaw], ['speeding s', (r) => r.speeding], ['cost', (r) => r.cost]];
    for (const [name, f] of M) {
      const cells: string[] = []; for (const a of arms) { const good = P.filter((p) => arms.every((b) => Number.isFinite(f(p[b]!)))), x = good.map((p) => f(p[a]!)); if (!x.length) continue; const m = x.reduce((s, v) => s + v, 0) / x.length; let c = `${a} ${m.toFixed(3)}`; if (a !== base) { const d = good.map((p) => f(p[a]!) - f(p[base]!)), dm = d.reduce((s, v) => s + v, 0) / d.length, se = Math.sqrt(d.reduce((s, v) => s + (v - dm) ** 2, 0) / Math.max(1, d.length - 1) / d.length); c += ` (${dm >= 0 ? '+' : ''}${dm.toFixed(3)} ±${(1.96 * se).toFixed(3)})`; } cells.push(c.padEnd(a === base ? 20 : 40)); }
      if (cells.length) console.log(`  ${name.padEnd(23)} ${cells.join(' ')}`);
    }
  };
  table('Under way (short)', (r) => r.group === 'sail'); table('Docking and leaving (short)', (r) => r.group === 'berth'); table('Full trips', (r) => r.group === 'trip'); if (process.argv.includes('--split')) { for (const p of PROFILES) table(`Full trips, ${p}`, (r) => r.group === 'trip' && r.profile === p); for (const k of ['crossing', 'head-on', 'overtaking', 'busy', 'debris', 'harbour', 'dock', 'undock']) table(k, (r) => r.group !== 'trip' && r.kind === k); }
  console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
