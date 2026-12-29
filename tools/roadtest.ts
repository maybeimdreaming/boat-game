// A road test for the self-driving: whole trips, dock to dock, on every place, in every boat, in the kinds of weather, light and
// traffic she really meets, with a note of each moment that went badly and what was going on at the time. The score card at the end
// is the same whoever is driving, so two versions of the code can be compared trip by trip.
//   node tools/roadtest.ts [--trips 96] [--set 1] [--workers 4] [--out file.json] [--against file.json] [--pictures] [--only fog] [--place empire-harbor] [--candidate file.json] [--list whale]
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadWorld, makeSim } from '../test/load.ts';
import { PLACES } from '../src/places.ts';
import { BOATS } from '../src/sim/boats.ts';
import { KN, paceLimit } from '../src/sim/autopilot.ts';
import type { ProfileName } from '../src/sim/autopilot.ts';
import { awaken } from '../src/sim/brain.ts';
import { NEAR_MISS } from '../src/sim/practice.ts';
import { DT } from '../src/sim/sim.ts';
import { rng } from '../src/sim/traffic.ts';
import { wrap } from '../src/sim/world.ts';
import type { World } from '../src/sim/world.ts';

export const SKIES = ['clear', 'fog', 'rain', 'squalls', 'night', 'busy'] as const;
export type Sky = (typeof SKIES)[number];
const NAMES: ProfileName[] = ['Sloth', 'Chill', 'Standard', 'Hurry'];
/** One bad moment. */
export interface Moment { t: number; what: string; kind: string; sep: number; kn: number; their: number; seen: boolean; phase: string; note: string; x: number; y: number }
export interface Drive {
  n: number; place: string; boat: string; profile: ProfileName; sky: Sky; from: string; to: string; ok: boolean; time: number; km: number; /** Time against what the route itself allows with nothing in the way. */ slow: number;
  hits: number; grounds: number; takeovers: number; near: number; whale: number; swimmer: number; bow: number; /** Seconds stopped in open water with no bridge to wait for. */ stopped: number; /** Hard braking, times. */ jolts: number; /** Changes of mind: a side-step or slow-down taken back within a few seconds. */ dither: number; /** Times her bow swung one way and then back the other, by 4 degrees or more. */ swings: number; /** Degrees she turned through for each kilometre sailed. */ turning: number; speeding: number; touch: number; moments: Moment[];
}
const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };

/** What to sail on trip `n`: every place, boat, pace and sky comes round, in an order that mixes them. */
function brief(n: number) { return { place: n % 4, boat: BOATS[Math.floor(n / 4) % 4].id, profile: NAMES[Math.floor(n / 16 + n / 4 + n) % 4], sky: SKIES[(n * 5 + Math.floor(n / 6)) % 6] }; }

export function drive(worlds: readonly World[], n: number, set: number, o: { pictures?: boolean; sky?: Sky; w?: Float32Array; place?: string } = {}): Drive {
  const b = brief(n), only = o.place ? worlds.findIndex((w) => w.meta.id === o.place) : -1; if (only >= 0) b.place = only; const sky = o.sky ?? b.sky, world = worlds[b.place], R = rng(n * 7919 + set * 1_000_003), docks = world.meta.places.filter((p) => p.mode === 'dock'), P = world.meta.places;
  let a = docks[0], z = P[1]; for (let i = 0; i < 400; i++) { a = docks[(R() * docks.length) | 0]; z = P[(R() * P.length) | 0]; const d = Math.hypot(a.x - z.x, a.y - z.y); if (a !== z && d > 1500 && d < 7000) break; }
  const sim = makeSim(world, { seed: set * 100_000 + n, boat: b.boat, weather: true, hazards: sky === 'busy' ? 1.6 : 1, density: sky === 'busy' ? 1.8 : 1, tide: R() }, a.n), ap = sim.ap, boat = sim.boat;
  sim.weather!.ask(sky === 'fog' ? 'fog' : sky === 'rain' ? 'rain' : sky === 'squalls' ? 'squalls' : sky === 'clear' ? 'fair' : 'changing', boat.x, boat.y, true); sim.eyes.light = sky === 'night' ? 0.03 : 1; sim.eyes.pictures = !!o.pictures; ap.profile = b.profile; if (o.w) ap.brain = awaken(o.w);
  { const l = sim.traffic.list; for (let i = l.length - 1; i >= 0; i--) if (Math.hypot(l[i].x - boat.x, l[i].y - boat.y) < l[i].len / 2 + 14) l.splice(i, 1); } // nobody else is tied up where she is
  const goal = sim.resolve(z.x, z.y, z.n, z.mode), D: Drive = { n, place: world.meta.id, boat: b.boat, profile: b.profile, sky, from: a.n, to: z.n, ok: false, time: 0, km: 0, slow: 0, hits: 0, grounds: 0, takeovers: 0, near: 0, whale: 0, swimmer: 0, bow: 0, stopped: 0, jolts: 0, dither: 0, swings: 0, turning: 0, speeding: 0, touch: 0, moments: [] };
  sim.setDestination(goal); let ideal = 0; if (!goal || !sim.engage()) { D.moments.push({ t: 0, what: 'no start', kind: '', sep: 0, kn: 0, their: 0, seen: true, phase: '', note: sim.events.at(-1)?.msg ?? 'no goal', x: boat.x, y: boat.y }); return D; }
  const least = new Map<number, Moment>(), noted = new Set<number>(); let ev = 0, k = 0, u0 = 0, hard = 0, was = 0, wasF = 1, wasAt = -99, wasFrom = 0, wasFromF = 1, stop = 0, turned = 0, far = 0, way = 0, hWas = boat.h;
  const now = (what: string, kind = '', sep = 0, their = 0, seen = true, note = ''): Moment => ({ t: Math.round(sim.t), what, kind, sep: +sep.toFixed(1), kn: +sim.speedKn.toFixed(1), their: +(their / KN).toFixed(1), seen, phase: ap.phase, note, x: Math.round(boat.x), y: Math.round(boat.y) });
  while (ap.engaged && sim.t < 5400) {
    sim.step(); for (; ev < sim.events.length + sim.dropped; ev++) { const e = sim.events[ev - sim.dropped]; if (!e) continue; if (e.type === 'collision' || e.type === 'ground' || e.type === 'takeover' || e.type === 'over' || e.type === 'divert') D.moments.push(now(e.type, '', 0, 0, true, e.msg)); }
    if (!ideal && ap.phase === 'cruise' && ap.path) ideal = sim.t + ap.eta();
    if (k++ % 3) continue; const T = 3 * DT, u = boat.vx * Math.sin(boat.h) + boat.vy * Math.cos(boat.h), acc = (u - u0) / T; u0 = u; const sp = Math.hypot(boat.vx, boat.vy);
    if (acc < -1.1 && ap.phase === 'cruise') { if (!hard) { D.jolts++; } hard = 10; } else if (hard) hard--;
    { const dh = wrap(boat.h - hWas); hWas = boat.h; if (ap.phase === 'cruise') { D.turning += Math.abs(dh); turned += dh; if (way >= 0 ? turned > far : turned < far) far = turned; else if (Math.abs(turned - far) > 0.07) { if (way) D.swings++; way = turned > far ? 1 : -1; far = turned; } } }
    if (ap.phase === 'cruise') {
      const d = ap.lastFrame?.offset ?? 0, f = ap.lastFrame?.factor ?? 1; if (Math.abs(d - was) > 20 || Math.abs(f - wasF) > 0.25) { if (sim.t - wasAt < 6 && Math.abs(d - wasFrom) < 13 && Math.abs(f - wasFromF) < 0.2) D.dither++; wasFrom = was; wasFromF = wasF; wasAt = sim.t; was = d; wasF = f; }
      if (sp > (paceLimit(b.profile, world.clearance(boat.x, boat.y)) + 2) * KN) D.speeding += T;
      if (sp < 0.5 && !ap.waiting && sim.t > 60) { D.stopped += T; stop += T; if (stop > 20 && stop - T <= 20) D.moments.push(now('stopped', ap.focus?.kind ?? '', 0, 0, true, `${ap.status}, ${ap.detail}`)); } else stop = 0;
    }
    if (sim.moored) continue; if (ap.phase === 'dock' || ap.phase === 'align') D.touch = sp;
    for (const v of sim.traffic.list) {
      const dx = boat.x - v.x, dy = boat.y - v.y, R2 = v.len / 2 + 130; if (dx * dx + dy * dy > R2 * R2) continue; const s = sim.separation(v), old = least.get(v.id);
      if (!old || s < old.sep) { const seen = [...sim.eyes.tracks.values()].some((q) => q.looks > 1 && Math.hypot(q.as.x - v.x, q.as.y - v.y) < 12 + v.len / 2); least.set(v.id, now('close', v.kind, s, v.spd, seen, `${ap.lastFrame?.offset ?? 0} m x${ap.lastFrame?.factor ?? 1} ${ap.status}`)); }
      if (v.spd > 0.8 && ap.phase === 'cruise' && sp > 1) { const hx = Math.sin(v.h), hy = Math.cos(v.h), ahead = dx * hx + dy * hy - v.len / 2; if (ahead > 0 && ahead < 30 + v.spd * 6 && Math.abs(dx * hy - dy * hx) < v.beam / 2 + 12) { D.bow += T; if (!noted.has(v.id)) { noted.add(v.id); D.moments.push(now('cut across', v.kind, s, v.spd, true, ap.status)); } } }
    }
  }
  D.time = Math.round(sim.t); D.km = +(sim.stats.distance / 1000).toFixed(2); D.ok = !ap.engaged && (goal.mode === 'dock' ? !!sim.moored : goal.mode === 'hold' ? true : !!sim.anchor) && !sim.over; D.slow = +(sim.t / Math.max(1, ideal)).toFixed(3); D.hits = sim.stats.collisions; D.grounds = sim.stats.groundings; D.takeovers = D.moments.filter((m) => m.what === 'takeover').length;
  for (const [id, m] of least) { void id; if (m.kind === 'patrol') continue; if (m.kind === 'whale') { if (m.sep < 91) { D.whale++; D.moments.push(m); } if (m.sep >= NEAR_MISS.whale) continue; } if (m.kind === 'swimmer' && m.sep < 30) D.swimmer++; if (m.sep < NEAR_MISS[m.kind as keyof typeof NEAR_MISS]) { D.near++; if (m.kind !== 'whale') D.moments.push({ ...m, what: 'near miss' }); } }
  if (!D.ok && !D.moments.some((m) => m.what === 'over' || m.what === 'takeover')) D.moments.push(now('never arrived', '', 0, 0, true, `${ap.phase} ${ap.status} ${ap.detail}`)); D.stopped = Math.round(D.stopped); D.speeding = Math.round(D.speeding); D.bow = +D.bow.toFixed(1); D.turning = +((D.turning * 180) / Math.PI / Math.max(0.1, D.km)).toFixed(1); D.touch = +D.touch.toFixed(2); return D;
}

const SUMS: [string, (d: Drive) => number, number][] = [['arrived %', (d) => (d.ok ? 100 : 0), 1], ['hits', (d) => d.hits, -1], ['groundings', (d) => d.grounds, -1], ['takeovers', (d) => d.takeovers, -1], ['near misses', (d) => d.near, -1], ['whales inside 91 m', (d) => d.whale, -1], ['swimmers inside 30 m', (d) => d.swimmer, -1], ['s across a bow', (d) => d.bow, -1], ['s stopped', (d) => d.stopped, -1], ['hard braking', (d) => d.jolts, -1], ['changes of mind', (d) => d.dither, -1], ['swings', (d) => d.swings ?? NaN, -1], ['degrees turned / km', (d) => d.turning ?? NaN, -1], ['s speeding', (d) => d.speeding, -1], ['time x ideal', (d) => (d.ok ? d.slow : NaN), -1], ['touch m/s', (d) => (d.ok && d.touch ? d.touch : NaN), -1]];
export function card(rows: readonly Drive[], old: readonly Drive[] | null = null, title = '') {
  const was = new Map(old?.map((d) => [d.n, d])), pair = old ? rows.filter((d) => was.has(d.n)) : rows; if (!pair.length) return; console.log(`\n${title || 'All'}: ${pair.length} trips, ${pair.reduce((s, d) => s + d.km, 0).toFixed(0)} km`);
  for (const [name, f] of SUMS) {
    const good = pair.filter((d) => Number.isFinite(f(d)) && (!old || Number.isFinite(f(was.get(d.n)!)))), mean = (q: (d: Drive) => number) => good.reduce((s, d) => s + q(d), 0) / Math.max(1, good.length), m = mean(f); let line = `  ${name.padEnd(22)}`;
    if (old) { const g = (d: Drive) => f(was.get(d.n)!), dm = m - mean(g), se = Math.sqrt(good.reduce((s, d) => s + (f(d) - g(d) - dm) ** 2, 0) / Math.max(1, good.length - 1) / good.length); line += `${mean(g).toFixed(3).padStart(9)} ->${m.toFixed(3).padStart(9)}   ${dm >= 0 ? '+' : ''}${dm.toFixed(3)} ±${(1.96 * se).toFixed(3)}`; } else line += m.toFixed(3).padStart(9); console.log(line);
  }
}

if (process.argv[1]?.endsWith('roadtest.ts')) {
  const set = Number(arg('set', '1')), pictures = process.argv.includes('--pictures'), sky = arg('only', '') as Sky | '', cand = arg('candidate', ''), place = arg('place', '');
  if (!isMainThread) { const worlds = PLACES.filter((p) => p.ready).map((p) => loadWorld(p.id)), w = cand ? Float32Array.from((JSON.parse(fs.readFileSync(cand, 'utf8')) as { w: number[] }).w) : undefined; void workerData; parentPort!.on('message', (n: number) => parentPort!.postMessage(drive(worlds, n, set, { pictures, ...(sky && { sky }), ...(place && { place }), ...(w && { w }) }))); }
  else {
    const first = Number(arg('first', '0')), total = Number(arg('trips', '96')), jobs = Array.from({ length: total }, (_, i) => first + i), rows: Drive[] = [], t0 = Date.now();
    await new Promise<void>((done) => { let left = jobs.length; for (let i = 0; i < Number(arg('workers', '4')); i++) { const w = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) }), go = () => { const n = jobs.shift(); if (n === undefined) void w.terminate(); else w.postMessage(n); }; w.on('message', (d: Drive) => { rows.push(d); go(); if (!--left) done(); }); w.on('error', (e) => { throw e; }); go(); } });
    rows.sort((a, b) => a.n - b.n); if (arg('out', '')) fs.writeFileSync(arg('out', ''), JSON.stringify(rows)); const old = arg('against', '') ? (JSON.parse(fs.readFileSync(arg('against', ''), 'utf8')) as Drive[]) : null; card(rows, old);
    if (process.argv.includes('--split')) for (const s of SKIES) card(rows.filter((d) => d.sky === s), old, s);
    const what = arg('list', ''); if (what) for (const d of rows) for (const m of d.moments) if (what === 'all' || `${m.what} ${m.kind}`.includes(what)) console.log(`#${d.n} ${d.place} ${d.boat} ${d.profile} ${d.sky} ${d.from} -> ${d.to} | ${m.t}s ${m.what} ${m.kind} ${m.sep} m, ${m.kn} kn, them ${m.their} kn${m.seen ? '' : ', unseen'}, ${m.phase} @${m.x},${m.y} | ${m.note}`);
    console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}
