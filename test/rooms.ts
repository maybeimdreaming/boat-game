// A room with players in it, run faster than life: the real server and the real game on both ends of made-up lines that are as slow,
// as uneven and as prone to stall as they are told to be. Everything goes by one made-up clock, so a run comes out the same each time.
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import type { WebSocket as Peer } from 'ws';
import { sailing } from '../server/sailing.ts';
import { Fleet, type Captain } from '../src/fleet.ts';
import type { BoatId } from '../src/sim/boats.ts';
import { hullToHull, outline } from '../src/sim/contact.ts';
import { boatById } from '../src/sim/boats.ts';
import { Follow } from '../src/sim/follow.ts';
import { DT, type Sim } from '../src/sim/sim.ts';
import { PACE } from '../src/sim/wire.ts';
import { wrap, type World } from '../src/sim/world.ts';
import { makeSim } from './load.ts';

/** One player's line: milliseconds each way, how much more now and then, and how often a message has to be sent again, which holds up all those behind it. */
export interface Line { ms: number; jitter?: number; loss?: number }
export const LINES = {
  home: { ms: 4, jitter: 2 }, near: { ms: 25, jitter: 10 }, far: { ms: 80, jitter: 25, loss: 0.005 }, poor: { ms: 130, jitter: 80, loss: 0.03 },
} satisfies Record<string, Line>;

let clock = 0; const real = performance.now.bind(performance);
const post: { at: number; n: number; go: () => void }[] = []; let posted = 0;
const later = (at: number, go: () => void) => { post.push({ at, n: posted++, go }); };
const rng = (s: number) => () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;

/** Both ends of a connection. */
function connect(line: Line, seed: number, board: (ws: Peer) => void, count: { up: number; down: number }) {
  const R = rng(seed * 7919 + 13), last = [0, 0], ahead = (way: 0 | 1, go: () => void) => {
    let at = clock + line.ms + R() * (line.jitter ?? 0); if (R() < (line.loss ?? 0)) at += 200 + 2 * line.ms; last[way] = Math.max(last[way] + 0.01, at); later(last[way], go);
  };
  const far = new EventEmitter() as unknown as Peer & EventEmitter & { readyState: number }, near = { readyState: 0, bufferedAmount: 0 } as Record<string, unknown>;
  const shut = (code: number, reason: string) => { if (far.readyState !== 1) return; (far as { readyState: number }).readyState = 3; near.readyState = 3; far.emit('close', code, reason); ahead(1, () => (near.onclose as (e: object) => void)?.({ code, reason })); };
  Object.assign(far, { readyState: 1, bufferedAmount: 0, send: (m: string) => { count.down += m.length; ahead(1, () => near.readyState === 1 && (near.onmessage as (e: object) => void)?.({ data: m })); }, close: (code = 1000, reason = '') => shut(code, reason), terminate: () => shut(1006, '') });
  Object.assign(near, { send: (m: string) => { count.up += m.length; ahead(0, () => far.readyState === 1 && far.emit('message', Buffer.from(m), false)); }, close: () => { near.readyState = 3; ahead(0, () => shut(1000, '')); } });
  ahead(1, () => { board(far); near.readyState = 1; (near.onopen as () => void)?.(); });
  return [near as unknown as WebSocket, (ms: number) => { last[0] = Math.max(last[0], clock + ms); last[1] = Math.max(last[1], clock + ms); }] as const;
}

export interface Seat { sim: Sim; fleet: Fleet; follow: Follow; /** Where her own boat is drawn. */ at: { x: number; y: number; h: number }; /** Where the others are drawn. */ seen: Captain[]; bytes: { up: number; down: number }; /** Nothing gets through for so many milliseconds, and then it all comes at once. */ stall(ms: number): void; /** Runs before each picture. */ hands: ((s: Sim) => void) | null; acc: number; fps: number; due: number; last: number; closed: string[]; id: number }
export interface RoomOpts { lines: Line[]; boats?: BoatId[]; /** Other traffic on the water: none unless asked. */ world?: boolean; fps?: number[]; seed?: number; place?: string }

export class Room {
  readonly seats: Seat[] = []; readonly hub; private tick = 0; private wasOn = false; n = 0;
  /** Called after every picture of every player. */ watch: ((s: Seat) => void) | null = null;
  constructor(w: World, o: RoomOpts) {
    clock += 100_000; post.length = 0; performance.now = () => clock; const place = w.meta.id, room = `room${Math.round(clock)}x`; this.hub = sailing(createServer(), undefined, () => w); this.tick = clock;
    o.lines.forEach((line, i) => {
      const boat = o.boats?.[i] ?? 'yacht', sim = makeSim(w, { seed: 3 + i, density: o.world ? 0.2 : 0, weather: true, boat }), follow = new Follow(sim), bytes = { up: 0, down: 0 }, closed: string[] = []; let hold: (ms: number) => void = () => {};
      const fleet = new Fleet(new URL(`http://harbor.test/sail?room=${room}&place=${place}`), () => {}, () => { const [ws, h] = connect(line, (o.seed ?? 1) * 31 + i, (ws) => { ws.once('close', (c: number, r: unknown) => closed.push(`${c} ${r}`)); this.hub.board(ws, place, room); }, bytes); hold = h; return ws; });
      fleet.name = `Skipper${'ABCDEFGH'[i]}`; fleet.onWorld = (n, me, now) => follow.hear(n, me, now); fleet.act = (me) => follow.act(me); fleet.onHit = (from, b) => sim.struck(from, b); fleet.onTime = (t, now, first) => sim.mates.clock.hear(t, now, first);
      sim.pace = PACE; this.seats.push({ sim, fleet, follow, at: { x: 0, y: 0, h: 0 }, seen: [], bytes, stall: (ms) => hold(ms), hands: null, acc: 0, fps: o.fps?.[i] ?? 60, due: clock + i * 3.7, last: clock, closed, id: 0 });
    });
    if (!o.world) this.calm();
  }
  /** Nobody else about, flat water and no wind. */
  private calm() { this.wasOn = true; }
  private still() { for (const s of this.hub.seas.values()) { s.world.traffic.list.length = 0; s.world.hazards.step = () => {}; s.world.traffic.step = () => {}; } for (const { sim } of this.seats) { const e = sim.env(); e.cx = e.cy = e.wx = e.wy = 0; } }
  /** Real seconds. */
  run(sec: number) {
    for (const end = clock + sec * 1000; clock < end; ) {
      clock += 1; this.n++; if (this.wasOn) this.still();
      if (post.length) { const now: typeof post = []; for (let i = 0; i < post.length; ) if (post[i].at <= clock) { now.push(post[i]); post[i] = post[post.length - 1]; post.pop(); } else i++; now.sort((a, b) => a.at - b.at || a.n - b.n); for (const p of now) p.go(); }
      if (clock - this.tick >= 100) { this.tick += 100; this.hub.broadcast(); }
      for (const s of this.seats) if (clock >= s.due) { s.due += 1000 / s.fps; this.frame(s); }
    }
  }
  /** What the frame loop in main.ts does for a room. */
  private prev = new Map<Seat, { x: number; y: number; h: number; z: number }>();
  private frame(s: Seat) {
    const { sim, fleet, follow } = s, b = sim.boat, dt = Math.min(0.1, (clock - s.last) / 1000), prev = this.prev.get(s) ?? { x: b.x, y: b.y, h: b.h, z: b.heave }; this.prev.set(s, prev); s.last = clock; s.hands?.(sim);
    s.acc += dt * PACE; if (follow.on) follow.aim(clock); sim.mates.on = true; sim.mates.clock.aim(clock); sim.mates.send = (to, t) => fleet.hit(to, t); while (s.acc >= DT) { Object.assign(prev, { x: b.x, y: b.y, h: b.h, z: b.heave }); sim.step(); s.acc -= DT; }
    const a = s.acc / DT; s.at = { x: prev.x + (b.x - prev.x) * a, y: prev.y + (b.y - prev.y) * a, h: wrap(prev.h + wrap(b.h - prev.h) * a) };
fleet.reckon = (heard) => { sim.mates.sync(heard); return sim.mates.drawn(a); }; fleet.tick(clock, sim.say(prev.z + (b.heave - prev.z) * a)); s.seen = fleet.players; s.id = fleet.id; this.watch?.(s);
  }
  /** Puts a boat somewhere, under way. Speeds in metres a second of the game. */
  put(i: number, x: number, y: number, h: number, v = 0) { const { sim } = this.seats[i]; sim.moored = null; Object.assign(sim.boat, { x, y, h: wrap(h), vx: Math.sin(h) * v, vy: Math.cos(h) * v, r: 0 }); this.prev.delete(this.seats[i]); }
  close() { this.hub.stop(); performance.now = real; }
  get now() { return clock; }
}
/** The gap between two hulls as one player sees it, in metres. Below 0 they overlap. */
export const gapOn = (s: Seat, id: number) => { const q = s.seen.find((p) => p.id === id); return q ? hullToHull(outline(s.at, s.sim.spec), outline(q, boatById(q.boat))).gap : Infinity; };
