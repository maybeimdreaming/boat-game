// Practice situations played twice, once told where everyone is and once finding them in the camera pictures, to see what reading the pictures costs her.
//   node tools/lookout.ts [--runs 160] [--first 7000000] [--workers 4] [--dev] [--candidate file.json] [--out file.json] [--against file.json] [--told]
import fs from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { loadWorld } from '../test/load.ts';
import { PLACES } from '../src/places.ts';
import { awaken } from '../src/sim/brain.ts';
import { Gym } from '../src/sim/practice.ts';
import type { Outcome } from '../src/sim/practice.ts';
import { DT } from '../src/sim/sim.ts';
import { SHIPPED } from '../src/sim/weights.ts';

type Row = Outcome & { n: number; pictures: boolean; /** Closest to a whale and to a swimmer, metres. */ whale: number; swimmer: number; /** Hard braking, and choices taken back within six seconds. */ jolts: number; dither: number };
const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
if (!isMainThread) {
  const gym = Gym.fleet(PLACES.filter((p) => p.ready).map((p) => loadWorld(p.id))), file = arg('candidate', ''), w = file ? Float32Array.from((JSON.parse(fs.readFileSync(file, 'utf8')) as { w: number[] }).w) : SHIPPED;
  parentPort!.on('message', ({ n, pictures }: { n: number; pictures: boolean }) => {
    const more = { whale: Infinity, swimmer: Infinity, jolts: 0, dither: 0 }; let k = 0, u0 = NaN, hard = 0, was = 0, wasF = 1, at = -99, from = 0, fromF = 1;
    const out = gym.play('sail', n, awaken(w), true, (s) => {
      s.eyes.pictures = pictures; const go = s.step.bind(s), b = s.boat;
      s.step = () => {
        go(); if (k++ % 3) return; const u = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h); if (k > 90 && (u - u0) / (3 * DT) < -1.1) { if (!hard) more.jolts++; hard = 10; } else if (hard) hard--; u0 = u;
        const f = s.ap.lastFrame; if (f && (Math.abs(f.offset - was) > 20 || Math.abs(f.factor - wasF) > 0.25)) { if (s.t - at < 6 && Math.abs(f.offset - from) < 13 && Math.abs(f.factor - fromF) < 0.2) more.dither++; from = was; fromF = wasF; at = s.t; was = f.offset; wasF = f.factor; }
        for (const v of s.traffic.list) if ((v.kind === 'whale' || v.kind === 'swimmer') && Math.hypot(v.x - b.x, v.y - b.y) < 150) more[v.kind] = Math.min(more[v.kind], s.separation(v));
      };
    });
    parentPort!.postMessage({ ...out, ...more, n, pictures });
  });
} else {
  const first = Number(arg('first', '7000000')), modes = process.argv.includes('--told') ? [false] : process.argv.includes('--seen') ? [true] : [false, true], jobs = Array.from({ length: Number(arg('runs', '160')) }, (_, i) => modes.map((pictures) => ({ n: first + i, pictures }))).flat(), rows: Row[] = [], t0 = Date.now();
  await new Promise<void>((done) => { let left = jobs.length; for (let i = 0; i < Number(arg('workers', '4')); i++) { const w = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) }), go = () => { const j = jobs.shift(); if (j) w.postMessage(j); else void w.terminate(); }; w.on('message', (r: Row) => { rows.push(r); go(); if (!--left) done(); }); w.on('error', (e) => { throw e; }); go(); } });
  rows.sort((a, b) => a.n - b.n); if (arg('out', '')) fs.writeFileSync(arg('out', ''), JSON.stringify(rows));
  const M: [string, (r: Row) => number][] = [['finished %', (r) => (r.ok ? 100 : 0)], ['collisions', (r) => r.collisions], ['near misses', (r) => r.nearMisses], ['crowding s', (r) => r.crowding], ['bow s', (r) => r.bow], ['time s', (r) => r.time], ['jerk', (r) => r.jerk], ['yaw', (r) => r.yaw], ['whales <91 m', (r) => ((r.whale ?? 999) < 91 ? 1 : 0)], ['whales <45 m', (r) => ((r.whale ?? 999) < 45 ? 1 : 0)], ['swimmers <30', (r) => ((r.swimmer ?? 999) < 30 ? 1 : 0)], ['hard braking', (r) => r.jolts], ['mind changes', (r) => r.dither], ['cost', (r) => Math.min(60, r.cost)]], mean = (q: Row[], f: (r: Row) => number) => q.reduce((s, r) => s + f(r), 0) / Math.max(1, q.length);
  const old = arg('against', '') ? (JSON.parse(fs.readFileSync(arg('against', ''), 'utf8')) as Row[]) : null;
  for (const [name, f] of M) { const cells = modes.map((p) => { const q = rows.filter((r) => r.pictures === p), was = old?.filter((r) => r.pictures === p && q.some((s) => s.n === r.n)); let s = `${p ? 'seen' : 'told'} ${mean(q, f).toFixed(3).padStart(8)}`; if (was?.length) { const by = new Map(was.map((r) => [r.n, r])), d = q.filter((r) => by.has(r.n)).map((r) => f(r) - f(by.get(r.n)!)), m = d.reduce((a, b) => a + b, 0) / d.length, se = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, d.length - 1) / d.length); s += ` (${m >= 0 ? '+' : ''}${m.toFixed(3)} ±${(1.96 * se).toFixed(3)})`; } return s; }); console.log(`${name.padEnd(12)} ${cells.join('    ')}`); }
  if (process.argv.includes('--list')) for (const r of rows) if (r.collisions || r.groundings || r.nearMisses || !r.ok) console.log(`#${r.n} ${r.pictures ? 'seen' : 'told'} ${r.kind} ${r.profile} near ${r.nearMisses} hits ${r.collisions} ground ${r.groundings} least ${r.minSep.toFixed(1)} m ${r.ok ? '' : 'did not finish'}`);
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
