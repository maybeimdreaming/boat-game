// Other players' boats, as the simulation meets them. Each game moves its own boat, and says where she was at what moment by the room's clock. Until
// more is heard, every other game sails her on from there by the same physics as its own, with the helm as her skipper last had it: so everybody sees
// everybody where they are now, and not where they were. When two of them meet, each game gives both the same shove at once, and the server settles how
// hard it was and who was to blame (see referee.ts).
import type { BoatId, BoatSpec } from './boats.ts';
import { boatById } from './boats.ts';
import { heft } from './bump.ts';
import type { Heft } from './bump.ts';
import { RoomClock } from './clock.ts';
import { strike } from './damage.ts';
import { G, glide } from './jump.ts';
import type { Body, Zone } from './damage.ts';
import { NO_EXTRA, boatScales, swim } from './physics.ts';
import { ROOM_PACE } from './pace.ts';
import type { Afloat, Env } from './physics.ts';
import type { Vessel } from './traffic.ts';
import { wrap } from './world.ts';

/** One player's boat: `tied` while at a dock, where nobody can hurt her, and `lost` once her trip is over. */
export interface MateState {
  id: number; name: string; boat: BoatId; x: number; y: number; z: number; h: number; vx: number; vy: number; tied: boolean; lost: boolean;
  /** When this was so, by the room's clock. */ t?: number; /** How fast she turns, in radians a second. */ turn?: number;
  /** Throttle, rudder, side thrust and turning thrust, where they have got to. Left out when something else has hold of her: the ground, a wall, an anchor. */ helm?: number[];
  /** Which way a wall she lies against pushes her, in radians from north. */ prop?: number;
  /** Up in the air: how fast she rises, in m/s by the player's clock. Below 0 she is coming down. */ up?: number;
}
/** A shove that this game gave another player's boat, kept until she says where it took her. */
interface Nudge { t: number; vx: number; vy: number; r: number; x: number; y: number }
export interface Mate {
  id: number; spec: BoatSpec; z: number; tied: boolean; lost: boolean; /** She has been clear of us at least once. Two players often start on the same berth, and must not blow up there. */ solid: boolean;
  /** Where she is by our reckoning. */ b: Afloat; heft: Heft; /** The last that was heard of her, and when that was so. */ said: MateState; at: number;
  /** How far from there she is drawn, and how that changes: a wrong reckoning is put right over a moment. */ off: [x: number, y: number, h: number, vx: number, vy: number, r: number]; was: { x: number; y: number; z: number; h: number }; shown: MateState;
  /** In the air: how fast she rises, and how far from her reckoned height she is drawn. */ up: number; dz: number; /** She has just come down on the water: how hard, 0 to 1, until whoever shows it puts it back to 0. */ slap: number;
  nudges: Nudge[]; /** What she has given us in return. */ took: { t: number; px: number; py: number }[]; /** The last crash with her that the server was told of. */ told: { t: number; j: number }; scales: ReturnType<typeof boatScales>;
}
/** Half of a crash, as the server settled it: joules, the shove in kg m/s east and north, where it landed in metres ahead of and to starboard of the middle, how fast they closed, and how much of that speed was ours. `t` is when. */
export interface Blow { t: number; j: number; px: number; py: number; ahead: number; across: number; kn: number; ours: number }
export type MateBoat = Vessel & { mate: Mate };

/** Between players a blow does this much of what it does elsewhere. At this, a ram in the side at full speed sinks most boats, and one at half speed takes about a quarter of the hull. */
const CLASH = 0.62;
/** The bow is built for it: whoever rams comes off better than whoever is rammed. */
const STEM = 0.5;
/** Whoever brought at least this much of the speed to a crash is to blame for it. Head on, both are. */
export const BLAME = 0.4;
/** A crash of this many joules goes on the record of whoever is to blame: two yachts at about 11 knots. */
export const ACCIDENT_J = 100_000;
/** Bumping the same player again within this many seconds is still the same accident. */
const AGAIN = 30;
const HARD = 0.9;
/** Reports of the same crash come within this many seconds of the game. Anything softer than so many joules is what fenders are for. */
export const SAME = 4, SOFT = 1500;
/** Seconds of the game after which a boat that nothing is heard of is not carried on any further, and can't be run into. */
export const QUIET = 5;
/** The longest that news is carried on, one step of it, how quickly a wrong reckoning is put right, and how far off is too far to slide. */
const LONGEST = 4, STEP = 1 / 30, EASE = 3.6, JUMP = 45;

/** A blow from another player on one side of `b`. `scale` is above 1 for a weak hull and below for a strong one. Returns the hull health it cost. */
export function clash(b: Body, joules: number, zone: Zone, scale: number): number {
  return strike(b, joules * CLASH * (zone === 'bow' ? STEM : 1) * scale, zone, HARD, false);
}
const CALM: Env = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea: 0 };
/** What was said of her, as something to sail on. */
export const afloat = (p: MateState): Afloat => { const [throttle = 0, rudder = 0, sway = 0, yaw = 0] = p.helm ?? []; return { x: p.x, y: p.y, h: wrap(p.h), vx: p.tied ? 0 : p.vx, vy: p.tied ? 0 : p.vy, r: p.tied ? 0 : p.turn ?? 0, throttle, rudder, sway, yaw }; };
/** Carries her on for one step. */
export function sail(b: Afloat, p: MateState, scales: Mate['scales'], dt: number, env: Env = CALM) {
  if (p.tied) return; if (p.up !== undefined) { glide(b, dt, ROOM_PACE); return; } if (p.helm) { swim(b, env, dt, NO_EXTRA, scales); return; }
  const a = b.r * dt, s = Math.sin(a), c = Math.cos(a), vx = b.vx; b.vx = vx * c + b.vy * s; b.vy = b.vy * c - vx * s; b.h = wrap(b.h + a); b.x += b.vx * dt; b.y += b.vy * dt;
}

/** How high somebody in the air is by now, and how fast she rises, `s` seconds of the game after she said so. */
export function aloft(p: MateState, s: number): [z: number, up: number] { if (p.up === undefined) return [p.z, 0]; const t = s / ROOM_PACE, z = p.z + p.up * t - (G * t * t) / 2; return z < Math.min(0, p.z) ? [Math.min(0, p.z), 0] : [z, p.up - G * t]; }

export class Mates {
  readonly list: MateBoat[] = [];
  /** True while in a room, even an empty one. */
  on = false;
  readonly clock = new RoomClock();
  /** Wind and current where we are, which is near enough to anyone we could meet. */
  env: Env = CALM;
  /** Tells the server that we ran into somebody, and when. */
  send: ((to: number, t: number) => void) | null = null;
  private blamed = new Map<number, number>(); private out: MateState[] = [];

  /** The last that was heard of everyone. */
  sync(all: readonly MateState[]) {
    for (let i = this.list.length - 1; i >= 0; i--) { const id = this.list[i].mate.id; if (!all.some((p) => p.id === id)) this.list.splice(i, 1); }
    for (const p of all) {
      let v = this.list.find((q) => q.mate.id === p.id); if (v && v.mate.said === p) continue;
      if (!v) {
        const spec = boatById(p.boat), at = { x: p.x, y: p.y, z: p.z, h: p.h };
        v = { id: -5000 - p.id, kind: 'powerboat', x: p.x, y: p.y, h: p.h, spd: 0, vx: 0, vy: 0, len: 0, beam: 0, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false, mate: { id: p.id, spec, z: p.z, tied: false, lost: false, solid: false, b: afloat(p), heft: heft(spec), said: p, at: -Infinity, off: [0, 0, 0, 0, 0, 0], was: at, shown: { ...p }, up: 0, dz: 0, slap: 0, nudges: [], took: [], told: { t: -1e9, j: 0 }, scales: boatScales(spec) } };
        this.list.push(v);
      }
      this.heard(v, p);
    }
  }
  /** Sails her on from what she says to now, with whatever we have done to her since, and slides her over from where we had her. */
  private heard(v: MateBoat, p: MateState) {
    const m = v.mate, now = this.clock.t, t = Math.min(p.t ?? now, now), fresh = m.at === -Infinity; if (!fresh && p.t !== undefined && t < m.at && m.at - t < 60) return; // older than what we know
    const was = { ...m.b }, [ox, oy, oh, ovx, ovy, or] = m.off; if (p.boat !== m.said.boat) { m.spec = boatById(p.boat); m.heft = heft(m.spec); m.scales = boatScales(m.spec); }
    if (p.up !== undefined) { const [z, up] = aloft(p, now - t); m.up = up; m.dz = fresh ? 0 : m.z - z; } else { if (m.said.up !== undefined && p.z < 2) m.slap = Math.min(1, Math.max(0, -m.up - 2) / 13); m.up = 0; }
    m.said = p; m.at = t; m.tied = p.tied; m.lost = p.lost; m.b = afloat(p); m.nudges = m.nudges.filter((n) => n.t > t);
    let k = 0; for (let s = Math.max(t, now - LONGEST); s < now - 1e-6; ) { const dt = Math.min(STEP, now - s); sail(m.b, p, m.scales, dt, this.env); s += dt; for (; k < m.nudges.length && m.nudges[k].t <= s + 1e-6; k++) this.push(m, m.nudges[k]); }
    const b = m.b, x = was.x + ox - b.x, y = was.y + oy - b.y;
    if (fresh || v.name !== p.name || Math.hypot(x, y) > JUMP) { m.off = [0, 0, 0, 0, 0, 0]; if (fresh || v.name !== p.name || Math.hypot(x, y) > 80) m.solid = false; m.z = p.z; this.place(v); m.was = { x: v.x, y: v.y, z: m.z, h: v.h }; } // launched somewhere else, perhaps on top of us
    else { m.off = [x, y, wrap(was.h + oh - b.h), was.vx + ovx - b.vx, was.vy + ovy - b.vy, was.r + or - b.r]; this.place(v); }
    v.len = m.spec.length; v.beam = m.spec.beam; v.name = p.name;
  }
  private push(m: Mate, n: Nudge) { const b = m.b; b.vx += n.vx; b.vy += n.vy; b.r += n.r; b.x += n.x; b.y += n.y; }
  private place(v: MateBoat) { const { b, off } = v.mate; v.x = b.x + off[0]; v.y = b.y + off[1]; v.h = (b.h + off[2] + 2 * Math.PI) % (2 * Math.PI); v.vx = b.vx; v.vy = b.vy; v.spd = Math.hypot(b.vx, b.vy); }
  /** Moves everybody on by a step of the game. */
  step(dt: number) {
    this.clock.step(dt);
    for (const v of this.list) {
      const m = v.mate, o = m.off; m.was.x = v.x; m.was.y = v.y; m.was.z = m.z; m.was.h = v.h; if (!this.quiet(m)) sail(m.b, m.said, m.scales, dt, this.env);
      if (o[0] || o[1] || o[2] || o[3] || o[4] || o[5]) for (let i = 0; i < 3; i++) { o[i + 3] += (-2 * EASE * o[i + 3] - EASE * EASE * o[i]) * dt; o[i] += o[i + 3] * dt; }
      if (m.said.up === undefined) m.z += (m.said.z - m.z) * Math.min(1, dt * 4); else { const [z, up] = aloft(m.said, this.clock.t - m.at); m.up = up; m.z = z + (m.dz *= 1 - Math.min(1, dt * 2)); }
      this.place(v);
    }
  }
  /** Nothing has been heard of her for so long that where she is would only be a guess. */
  quiet(m: Mate) { return this.clock.t - m.at > QUIET; }
  /** We shoved her: by how much, in kg m/s, where, and how far she was moved aside. */
  nudge(v: MateBoat, H: Heft, px: number, py: number, at: { x: number; y: number }, x: number, y: number) {
    const m = v.mate, b = m.b, r = Math.max(-0.9, Math.min(0.9, b.r + (px * (at.y - v.y) - py * (at.x - v.x)) * H.ii)) - b.r, n: Nudge = { t: this.clock.t, vx: px * H.im, vy: py * H.im, r, x, y };
    this.push(m, n); m.nudges.push(n); if (m.nudges.length > 240) m.nudges.splice(0, 60); if (px || py) { m.took.push({ t: n.t, px: -px, py: -py }); if (m.took.length > 240) m.took.splice(0, 60); } this.place(v);
  }
  /** Lets the server know of a crash, unless it has just heard of one as hard. */
  tell(m: Mate, j: number) { const t = this.clock.t; if (j < SOFT || (t - m.told.t < SAME && j < m.told.j * 1.3)) return; m.told = { t, j }; this.send?.(m.id, t); }
  /** How much of a shove (px, py) from player `id` we have already felt since `t`, 0 to 1. */
  felt(m: Mate, px: number, py: number, t: number) { const size = Math.hypot(px, py) || 1; let n = 0; for (const q of m.took) if (q.t >= t) n += (q.px * px + q.py * py) / size; return Math.max(0, Math.min(1, n / size)); }
  /** Everyone as drawn, `a` of the way from the last step to this one. */
  drawn(a: number): MateState[] {
    this.out.length = 0; for (const v of this.list) { const m = v.mate, w = m.was, s = m.shown; Object.assign(s, m.said); s.x = w.x + (v.x - w.x) * a; s.y = w.y + (v.y - w.y) * a; s.z = w.z + (m.z - w.z) * a; s.h = w.h + wrap(v.h - w.h) * a; s.vx = v.vx; s.vy = v.vy; s.up = m.said.up === undefined ? undefined : m.up; this.out.push(s); } return this.out;
  }
  clear() { this.list.length = 0; this.blamed.clear(); this.on = false; this.send = null; }
  /** Whether another player's boat lies within `r` metres of here. */
  near(x: number, y: number, r = 25) { return this.list.some((v) => !v.mate.lost && Math.hypot(v.x - x, v.y - y) < r); }
  /** Our boat has been put somewhere else: nobody is solid until they are clear of her. */
  ghost() { for (const v of this.list) v.mate.solid = false; }
  /** True the first time an accident with player `id` is put on our record. */
  blame(id: number, t: number): boolean { const was = this.blamed.get(id) ?? -Infinity; if (t - was < AGAIN) return false; this.blamed.set(id, t); return true; }
  find(id: number) { return this.list.find((v) => v.mate.id === id) ?? null; }
}
