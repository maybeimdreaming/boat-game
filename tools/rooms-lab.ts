// Crashes between players, tried on good and bad lines: node tools/rooms-lab.ts [scene] [line]. Prints what each of them saw: how far the other
// was drawn from where she really was (middle and worst twentieth), how much the gap between the hulls differed on the two screens, how deep they
// went into each other, the biggest jolt from one picture to the next, the shove each got (tonne metres a second) and what it cost them.
import { solidsNear } from '../src/sim/contact.ts';
import { LINES, Room, gapOn, type Line, type Seat } from '../test/rooms.ts';
import { loadWorld } from '../test/load.ts';
import type { BoatId } from '../src/sim/boats.ts';
import { PACE } from '../src/sim/wire.ts';
import { wrap } from '../src/sim/world.ts';
import { stations } from '../src/sim/stations.ts';

const KN = 0.514444, world = loadWorld();
/** The middle of the widest stretch of open water. */
const [X, Y] = (() => { let best = [0, 0], top = 0; for (let x = -world.halfX; x < world.halfX; x += 100) for (let y = -world.halfY; y < world.halfY; y += 100) { const c = world.clearance(x, y); if (c > top && world.depth(x, y) > 10 && !solidsNear(world, x, y, 300).length) { top = c; best = [x, y]; } } return best; })();
/** A berth with water to come at it from the side. */
const PIER = (() => { for (const st of stations(world)) for (const b of st.berths) { let ok = true; for (let d = 2; d < 60; d += 3) if (world.depth(b.x + b.ox * d, b.y + b.oy * d) < 3 || (d > 6 && world.clearance(b.x + b.ox * d, b.y + b.oy * d) < 4)) ok = false; if (ok && Math.abs(Math.sin(b.h) * b.ox + Math.cos(b.h) * b.oy) < 0.1 && world.clearance(b.x + b.ox * 40, b.y + b.oy * 40) > 20) return b; } throw new Error('no such berth'); })();
const full = (s: Seat, throttle = 1, rudder = 0) => { Object.assign(s.sim.manual, { throttle, rudder, sway: 0, yaw: 0 }); };
/** Keeps a boat at a speed and on a heading until something touches her. */
const cruise = (s: Seat, h: number, v: number) => { const b = s.sim.boat; if (s.sim.stats.collisions) return full(s, 0); full(s, 0.0001); Object.assign(b, { h: wrap(h), vx: Math.sin(h) * v, vy: Math.cos(h) * v, r: 0 }); };
interface Scene { boats?: BoatId[]; sec: number; set(r: Room): void }
const SCENES: Record<string, Scene> = {
  'ram in the side, 10 kn': { sec: 4, set: (r) => { r.put(0, X, Y - 70, 0); r.put(1, X, Y, Math.PI / 2); r.seats[0].hands = () => cruise(r.seats[0], 0, 10 * KN); } },
  'ram in the side, 24 kn': { sec: 4, set: (r) => { r.put(0, X, Y - 130, 0); r.put(1, X, Y, Math.PI / 2); r.seats[0].hands = () => cruise(r.seats[0], 0, 24 * KN); } },
  'ram while she crosses': { sec: 6, set: (r) => { r.put(0, X, Y - 150, 0); r.put(1, X - 100, Y, Math.PI / 2); r.seats[0].hands = () => cruise(r.seats[0], 0, 18 * KN); r.seats[1].hands = () => cruise(r.seats[1], Math.PI / 2, 12 * KN); } },
  'chased and rammed while weaving': { sec: 7, set: (r) => { const [A, B] = r.seats; r.put(0, X, Y - 70, 0, 18 * KN); r.put(1, X, Y, 0.2, 12 * KN); let t = 0; B.hands = (s) => { t += 1 / 60; full(B, 0.3, s.stats.collisions ? 0 : Math.sin(t * 2.2)); }; A.hands = () => { const q = A.seen[0]; if (q) cruise(A, Math.atan2(q.x - A.sim.boat.x, q.y - A.sim.boat.y), 24 * KN); }; } },
  'pinned against a pier': { sec: 8, set: (r) => { const [A] = r.seats, w = PIER; r.put(1, w.x + w.ox * 1.5, w.y + w.oy * 1.5, w.h); r.put(0, w.x + w.ox * 22, w.y + w.oy * 22, Math.atan2(-w.ox, -w.oy)); A.hands = () => full(A, 0.5); } },
  'rammed against a pier': { sec: 5, set: (r) => { const [A] = r.seats, w = PIER; r.put(1, w.x + w.ox * 1.5, w.y + w.oy * 1.5, w.h); r.put(0, w.x + w.ox * 45, w.y + w.oy * 45, Math.atan2(-w.ox, -w.oy)); A.hands = () => cruise(A, Math.atan2(-w.ox, -w.oy), 12 * KN); } },
  'rammed at a dock, tied up': { sec: 5, set: (r) => { const [A, B] = r.seats, w = PIER; B.sim.startAtBerth(w); r.put(0, w.x + w.ox * 45, w.y + w.oy * 45, Math.atan2(-w.ox, -w.oy)); A.hands = () => cruise(A, Math.atan2(-w.ox, -w.oy), 12 * KN); } },
  'head on, 12 kn each': { sec: 4, set: (r) => { r.put(0, X, Y - 90, 0); r.put(1, X + 0.8, Y + 90, Math.PI); r.seats[0].hands = () => cruise(r.seats[0], 0, 12 * KN); r.seats[1].hands = () => cruise(r.seats[1], Math.PI, 12 * KN); } },
  'glancing, overtaking': { sec: 5, set: (r) => { r.put(0, X, Y - 90, 0.06); r.put(1, X + 6, Y, 0); r.seats[0].hands = () => cruise(r.seats[0], 0.045, 20 * KN); r.seats[1].hands = () => cruise(r.seats[1], 0, 8 * KN); } },
  'side by side, leaning in': { sec: 8, set: (r) => { r.put(0, X, Y, 0, 10 * KN); r.put(1, X + 7, Y, 0, 10 * KN); r.seats[0].hands = () => full(r.seats[0], 0.45, 0.12); r.seats[1].hands = () => full(r.seats[1], 0.45, 0); } },
  'pushing one that lies still': { sec: 8, set: (r) => { r.put(0, X, Y - 16, 0); r.put(1, X, Y, Math.PI / 2); r.seats[0].hands = () => full(r.seats[0], 0.5); } },
  'pushing her stern round': { sec: 8, set: (r) => { r.put(0, X, Y - 16, 0); r.put(1, X + 5, Y, Math.PI / 2); r.seats[0].hands = () => full(r.seats[0], 0.35); } },
  'a near miss': { sec: 4, set: (r) => { r.put(0, X, Y - 130, 0); r.put(1, X + 6, Y + 130, Math.PI); r.seats[0].hands = () => cruise(r.seats[0], 0, 20 * KN); r.seats[1].hands = () => cruise(r.seats[1], Math.PI, 20 * KN); } },
  'weaving about, no contact': { sec: 12, set: (r) => { r.put(0, X, Y, 0, 10); r.put(1, X + 130, Y, 0, 10); let t = 0; for (const s of r.seats) s.hands = () => { t += 1 / 120; full(s, 1, Math.sin(t * 1.7 + s.id * 2)); }; } },
};
const PAIRS: [string, Line, Line][] = [['home', LINES.home, LINES.home], ['near', LINES.near, LINES.near], ['far', LINES.far, LINES.far], ['near/poor', LINES.near, LINES.poor]];
const pick = process.argv[2] ?? '', only = process.argv[3] ?? '';
const q = (l: number[], p: number) => l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))] : 0;

for (const [name, sc] of Object.entries(SCENES)) { if (!name.includes(pick)) continue; console.log(`\n${name}`); for (const [line, l0, l1] of PAIRS) {
  if (only && line !== only) continue; const r = new Room(world, { lines: [l0, l1], boats: sc.boats }); r.run(1.2); const [A, B] = r.seats; // joined, and lying apart
  r.put(0, X, Y - 200, 0); r.put(1, X, Y + 200, 0); r.run(1.5); sc.set(r);
  const off: number[] = [], jerk: number[] = [], own: number[] = [], split: number[] = []; let deep = [0, 0]; const trail = new Map<string, { x: number; y: number }[]>(), m0 = [0, 1].map((i) => r.seats[i].sim.spec.mass); let first = 0, t0 = r.now, gaps = [Infinity, Infinity];
  r.watch = (s) => {
    const o = s === A ? B : A, p = s.seen.find((k) => k.id === o.id); if (!p) return; const me = s === A ? 0 : 1; if (r.now - t0 > 700) off.push(Math.hypot(p.x - o.at.x, p.y - o.at.y));
    const g = gapOn(s, o.id); gaps[me] = g; if (s.sim.mates.list[0]?.mate.solid) deep[me] = Math.min(deep[me], g); if (r.now - t0 > 700 && Math.min(gaps[0], gaps[1]) < 15) split.push(Math.abs(gaps[0] - gaps[1]));
    if (!first && (A.sim.stats.collisions || B.sim.stats.collisions)) first = r.now;
    for (const [key, at, into] of [[`o${me}`, p, jerk], [`m${me}`, s.at, own]] as const) { const t = trail.get(key) ?? []; t.push({ x: at.x, y: at.y }); if (t.length > 3) t.shift(); trail.set(key, t); if (t.length === 3 && r.now - t0 > 700) into.push(Math.hypot(t[2].x - 2 * t[1].x + t[0].x, t[2].y - 2 * t[1].y + t[0].y)); }
  };
  const ev = [A, B].map((s) => s.sim.events.length); let done = 0, sum = '';
  const mom = () => [0, 1].map((i) => { const b = r.seats[i].sim.boat; return [b.vx * m0[i] / 1e3, b.vy * m0[i] / 1e3]; }); let before = mom();
  for (let k = 0; k < sc.sec * 20; k++) { if (!first) before = mom(); r.run(0.05); if (first && !done && r.now - first > 900) { done = 1; const a = mom(); sum = `push A ${[0, 1].map((i) => (a[0][i] - before[0][i]).toFixed(0)).join(',')} B ${[0, 1].map((i) => (a[1][i] - before[1][i]).toFixed(0)).join(',')}`; } }
  const say = (s: Seat, i: number) => `hull ${s.sim.body.hull.toFixed(2)} hits ${s.sim.events.slice(ev[i]).filter((e) => e.type === 'collision').length} fault ${s.sim.events.filter((e) => e.type === 'fault').length}`;
  console.log(`  ${line.padEnd(10)} off ${q(off, 0.5).toFixed(1)}/${q(off, 0.95).toFixed(1)} m  gaps differ ${q(split, 0.5).toFixed(1)}/${q(split, 0.98).toFixed(1)} m  overlap ${deep.map((d) => (-d).toFixed(1)).join('/')}  jump other ${q(jerk, 0.99).toFixed(2)}/${q(jerk, 1).toFixed(2)} own ${q(own, 0.99).toFixed(2)}/${q(own, 1).toFixed(2)}  ${sum}  A ${say(A, 0)}  B ${say(B, 1)}${A.closed.length + B.closed.length ? ` closed ${A.closed}${B.closed}` : ''}`);
  r.close();
} }
console.log('pace', PACE);
