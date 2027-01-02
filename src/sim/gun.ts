// The deck gun that captains in a room can have, from the hidden page. Keep it out of the changelog, the README, the help and the key lists.
// The shooter's game aims, rolls where each round goes and says so; the server checks it (gunnery.ts) and tells everybody, the shooter too. Only then does
// it hurt, and how much a round does is written here and never sent, so both captains count the same and nobody can claim more.
import type { BoatId, BoatSpec } from './boats.ts';
import { PACE } from './clock.ts';
import { FENDER_J, strike } from './damage.ts';
import type { Body, Zone } from './damage.ts';
import { person } from './hazards.ts';
import { SHARED } from './wire.ts';
import type { Sim } from './sim.ts';
import type { Vessel } from './traffic.ts';
import { breakable } from './wreck.ts';
import { clamp, wrap } from './world.ts';
import type { World } from './world.ts';

/** Rounds a second of play, rounds in a belt, and seconds to put in the next one. */
export const RATE = 9, BELT = 54, RELOAD = 3;
/** How far a round carries, in metres. */
export const REACH = 300;
/** Seconds of play in which nobody can be hit after casting off, and after having been sunk. Firing ends it. */
export const START = 8, AGAIN = 40;
/** Joules that one round puts into a hull: about ninety sink a Solstice 41, which is most of two belts with every round on her, and thirty a small open boat. */
const ROUND_J = 3300;
/** How far off the line a round may go, in radians: lying still, and as much again at speed. */
const SPREAD = 0.016;
/** How far round from her bow the gun turns either way, and how fast, in radians and radians a second. */
const ARC = 2.6, SWING = 4;

/** Where it stands on each boat: metres ahead of her middle, and the height of the foredeck there. */
export const MOUNT: Record<BoatId, readonly [ahead: number, up: number]> = { yacht: [4.5, 1.7], runabout: [4, 1.36], catamaran: [4.6, 1.44], launch: [4.9, 2] };

/** What a shooter says: when by the room's clock, how many rounds, which way and how far they went, who was hit (a captain's number, a vessel's, or 0), by how many, and where on her in metres ahead of and to starboard of the middle. */
export type Burst = [t: number, n: number, a: number, d: number, to: number, k: number, ahead: number, across: number];
/** The same as the server settled it, for everybody: whose it was, and then the burst. */
export type Shot = [from: number, ...burst: Burst];
/** The most rounds in one burst. */
export const MOST = 4;

const round = (v: number, k: number) => Math.round(v * k) / k;
export function burst(q: unknown): Burst | null {
  if (!Array.isArray(q) || q.length !== 8 || !q.every(Number.isFinite)) return null; const [, n, a, d, to, k, ahead, across] = q as Burst;
  return Number.isInteger(n) && n >= 1 && n <= MOST && Number.isInteger(k) && k >= 0 && k <= n && Number.isInteger(to) && to >= 0 && Math.abs(a) < 7 && d >= 0 && d <= REACH * 1.2 && Math.abs(ahead) < 400 && Math.abs(across) < 80 ? (q as Burst) : null;
}
export function shot(q: unknown): Shot | null { return Array.isArray(q) && Number.isInteger(q[0]) && q[0] > 0 && burst(q.slice(1)) ? (q as Shot) : null; }

/** Rounds into one side of `b`. `scale` is above 1 for a weak hull and below for a strong one. Returns the hull health it cost. */
export const riddle = (b: Body, rounds: number, zone: Zone, scale: number) => (rounds > 0 && scale > 0 ? strike(b, rounds * ROUND_J * scale + FENDER_J, zone, 1, false) : 0);
/** What so many rounds come to against a boat that isn't a player's, in joules, for `batter`. */
export const weight = (rounds: number) => rounds * ROUND_J + FENDER_J;
/** The share of her hull that a round costs a boat of this kind. */
export const share = (s: BoatSpec) => ROUND_J / 300_000 / s.toughness;

/** Where a line from (x, y) towards `a` enters a hull: how far along, and where on her. Null if it goes by. */
export function entry(v: { x: number; y: number; h: number; len: number; beam: number }, x: number, y: number, a: number): { d: number; ahead: number; across: number } | null {
  const sh = Math.sin(v.h), ch = Math.cos(v.h), px = x - v.x, py = y - v.y, f = px * sh + py * ch, s = px * ch - py * sh, sa = Math.sin(a), ca = Math.cos(a), df = sa * sh + ca * ch, ds = sa * ch - ca * sh; let t0 = 0, t1 = Infinity;
  for (const [p, q, half] of [[f, df, v.len / 2], [s, ds, v.beam * 0.46]] as const) { if (Math.abs(q) < 1e-9) { if (Math.abs(p) > half) return null; continue; } const u = (-half - p) / q, w = (half - p) / q; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)); }
  return t0 > t1 ? null : { d: t0, ahead: f + df * t0, across: s + ds * t0 };
}
/** How far a round gets before there is land in the way, looking no further than `far`. Rounds never go ashore. */
export function shoreAt(w: World, x: number, y: number, a: number, far: number): number {
  const sa = Math.sin(a), ca = Math.cos(a); for (let d = 6; d < far; d += 6) if (w.height(x + sa * d, y + ca * d) > 0.3) return d - 6; return far;
}

/** Who can't be hit for now: everybody at a dock or sunk, and for a while after they set out. By the room's clock. */
export class Truce {
  private of = new Map<number, { held: boolean; sunk: boolean; until: number }>();
  see(id: number, tied: boolean, lost: boolean, t: number) {
    let e = this.of.get(id); if (!e) this.of.set(id, (e = { held: true, sunk: false, until: t })); if (lost) e.sunk = true;
    if (tied || lost) e.held = true; else if (e.held) { e.held = false; e.until = t + (e.sunk ? AGAIN : START) * PACE; e.sunk = false; }
  }
  fired(id: number) { const e = this.of.get(id); if (e && !e.held) e.until = -Infinity; }
  safe(id: number, t: number) { const e = this.of.get(id); return !e || e.held || t < e.until; }
  /** Seconds of play that are left of it. */
  left(id: number, t: number) { const e = this.of.get(id); return e && !e.held ? Math.max(0, (e.until - t) / PACE) : 0; }
  leave(id: number) { this.of.delete(id); }
}

/** Why the gun is silent, or '' when it isn't. */
export type Hold = '' | 'dock' | 'safe' | 'far' | 'astern' | 'people' | 'shore' | 'idle';
/** Something that could be shot at. `to` is how the server knows her, and 0 for what only stops a round. */
export interface Mark { v: Vessel; to: number; captain: boolean; d: number; hold: Hold }

/** How much nearer the middle of the picture than another boat one has to be to be picked instead, as a share of its width: whoever is aimed at keeps the mark, and captains come before the rest. */
const STICK = 0.05, REST = 0.1, WIDE = 0.3;
/** Who is aimed at: the one nearest to (px, py) on the screen. From the middle only the side they are on counts, so that a boat close by is not too low. */
export function choose(marks: readonly Mark[], where: (m: Mark) => readonly [number, number] | null, px: number, py: number, w: number, pointed: boolean, was: number): Mark | null {
  let best: Mark | null = null, least = Infinity; for (const m of marks) {
    if (!m.to) continue; const q = where(m); if (!q) continue; const off = (pointed ? Math.hypot(q[0] - px, q[1] - py) : Math.abs(q[0] - px)) / w; if (off > (pointed ? 0.14 : WIDE)) continue;
    const cost = off + (m.captain ? 0 : REST) - (m.to === was ? STICK : 0) + (m.hold === 'far' ? 0.15 : 0) + (m.d / REACH) * 0.04; if (cost < least) { least = cost; best = m; }
  } return best;
}

/** The gun on the player's own boat. */
export class Gunner {
  /** Chosen on the hidden page, and in a room. */ on = false; rounds = BELT; /** Seconds until the next belt is in. */ reload = 0; /** Which way it points, from north. */ facing = 0; hold: Hold = 'idle'; firing = false;
  readonly truce = new Truce(); send: ((b: Burst) => void) | null = null; /** Called with each burst as it is fired, before anybody else knows. */ shown: ((b: Burst) => void) | null = null;
  /** The boat of a captain we had hit went down. */ sank: ((name: string, id: number) => void) | null = null;
  private sim: Sim; private due = 0; private luck: () => number; private now: Burst | null = null; private first = true; private rest = 0; private tally = new Map<number, { hull: number; t: number; lost: boolean }>(); private marks: Mark[] = [];
  constructor(sim: Sim, luck: () => number = Math.random) { this.sim = sim; this.luck = luck; }
  /** Where the gun stands. */
  get at(): [x: number, y: number] { const b = this.sim.boat, f = MOUNT[this.sim.spec.id][0]; return [b.x + Math.sin(b.h) * f, b.y + Math.cos(b.h) * f]; }
  /** She is somewhere she may fire from. */
  get free() { const s = this.sim; return this.on && s.mates.on && !s.over && !s.moored && !s.tying && !s.ashore && !s.police?.holding; }

  /** Keeps count of who can be hit, and of who went down after we had hit them. For everybody in a room, with a gun or without. */
  watch() {
    const t = this.sim.mates.clock.t; for (const v of this.sim.mates.list) {
      const m = v.mate; this.truce.see(m.id, m.tied, m.lost, t); const e = this.tally.get(m.id); if (!e) continue;
      if (m.lost && !e.lost && e.hull >= 0.25 && t - e.t < 60 * PACE) this.sank?.(v.name, m.id); if (m.lost || m.tied) this.tally.delete(m.id);
    }
  }
  /** The server has settled a burst, ours or somebody else's. */
  settled([from, t, , , , to, k]: Shot, me: number) {
    this.truce.fired(from); if (from !== me || !k || to >= SHARED) return; const v = this.sim.mates.find(to); if (!v) return;
    const e = this.tally.get(to) ?? { hull: 0, t, lost: v.mate.lost }; e.hull += k * share(v.mate.spec); e.t = t; this.tally.set(to, e);
  }
  /** Everything near enough to matter, nearest first. The list is used again each time. */
  around(far = REACH * 1.5): readonly Mark[] {
    const l = this.marks, s = this.sim, [x, y] = this.at, t = s.mates.clock.t; l.length = 0; const near = (v: Vessel) => { const d = Math.hypot(v.x - x, v.y - y); return d < far + v.len / 2 ? d : 0; };
    for (const v of s.mates.list) { const m = v.mate, d = m.lost || Math.abs(m.z - s.boat.heave) > 2.5 || s.mates.quiet(m) ? 0 : near(v); if (d) l.push({ v, to: m.id, captain: true, d, hold: m.tied ? 'dock' : this.truce.safe(m.id, t) ? 'safe' : d > REACH ? 'far' : '' }); }
    for (const v of s.traffic.list) { const d = v.x > 1e6 || v === s.astern?.v ? 0 : near(v); if (!d) continue; const can = breakable(v) && v.sunk === undefined && !v.own && !s.police?.raid?.has(v) && v.id >= SHARED; l.push({ v, to: can ? v.id : 0, captain: false, d, hold: person(v.kind) || v.kind === 'whale' ? 'people' : !can || v.dockPhase === 'docked' ? 'dock' : d > REACH ? 'far' : '' }); }
    for (const v of s.parkedFleet()) { const d = near(v); if (d) l.push({ v, to: 0, captain: false, d, hold: 'dock' }); }
    return l.sort((a, b) => a.d - b.d);
  }

  /** One picture's worth of `dt` seconds. `want`: the trigger is down. `mark`: what is aimed at, or else which way. */
  step(dt: number, want: boolean, mark: Mark | null, way: number) {
    if (this.reload > 0 && (this.reload -= dt) <= 0) { this.reload = 0; this.rounds = BELT; }
    const b = this.sim.boat; if (!this.free) { this.hold = 'idle'; this.firing = false; this.first = true; this.now = null; this.facing = b.h; return; }
    const [x, y] = this.at, to = mark ? Math.atan2(mark.v.x - x, mark.v.y - y) : way, off = wrap(to - b.h), most = SWING * dt, turn = wrap(clamp(off, -ARC, ARC) - wrap(this.facing - b.h)); this.facing = wrap(this.facing + clamp(turn, -most, most));
    let far = mark ? mark.d + 45 : REACH * 0.7; this.hold = Math.abs(off) > ARC + 0.05 ? 'astern' : mark?.hold ?? ''; const all = want || this.firing ? this.around() : this.marks;
    if (!this.hold && (want || this.firing)) { const s = shoreAt(this.sim.world, x, y, to, far); if (s < (mark ? mark.d - mark.v.len / 2 - 8 : 30)) this.hold = 'shore'; far = s; if (!this.hold && this.people(all, x, y, to, mark ? mark.d + 25 : far)) this.hold = 'people'; }
    this.firing = want && !this.hold && !this.reload && Math.abs(wrap(to - this.facing)) < 0.07; if (!this.firing) { this.flush(); this.first = true; this.due = 0; if (!want && this.rounds < BELT && !this.reload && (this.rest += dt) > 2) this.reload = RELOAD * 0.6; /* a fresh belt while it's quiet */ return; }
    this.rest = 0; if (this.first) this.due = Math.max(this.due, 1); this.due = Math.min(3, this.due + dt * RATE);
    while (this.due >= 1 && this.rounds > 0) { this.due--; this.rounds--; this.round(all, x, y, far); if (this.first || (this.now && this.now[1] >= 2)) { this.flush(); this.first = false; } }
    if (!this.rounds) { this.flush(); this.reload = RELOAD; this.firing = false; this.first = true; }
  }
  /** Nobody fires with a swimmer, a paddler or a whale anywhere near the line. */
  private people(all: readonly Mark[], x: number, y: number, a: number, far: number) { const sa = Math.sin(a), ca = Math.cos(a); return all.some((m) => { if (m.hold !== 'people') return false; const dx = m.v.x - x, dy = m.v.y - y, on = dx * sa + dy * ca; return on > -5 && on < far + 15 && Math.abs(dx * ca - dy * sa) < 7 + on * 0.05 + m.v.len / 2; }); }
  private round(all: readonly Mark[], x: number, y: number, far: number) {
    const b = this.sim.boat, u = this.luck(), g = Math.sqrt(-2 * Math.log(Math.max(1e-6, u))) * Math.cos(2 * Math.PI * this.luck()), a = this.facing + g * SPREAD * (1 + Math.min(1, Math.hypot(b.vx, b.vy) / 14)); let hit: ReturnType<typeof entry> = null, who: Mark | null = null;
    for (const m of all) { if (m.d - m.v.len > far) break; const e = entry(m.v, x, y, a); if (e && e.d < far && (!hit || e.d < hit.d)) { hit = e; who = m; } }
    const to = who && !who.hold ? who.to : 0, q = (this.now ??= [round(this.sim.mates.clock.t, 1000), 0, 0, 0, 0, 0, 0, 0]); q[1]++;
    if (to && hit && (!q[4] || q[4] === to)) { q[4] = to; q[5]++; q[6] = round(hit.ahead, 100); q[7] = round(hit.across, 100); q[2] = round(a, 1e4); q[3] = round(hit.d, 10); }
    else if (!q[4]) { q[2] = round(a, 1e4); q[3] = round(hit ? hit.d : far * (0.86 + 0.14 * this.luck()), 10); }
  }
  private flush() { const q = this.now; this.now = null; if (!q) return; this.send?.(q); this.shown?.(q); }
}
