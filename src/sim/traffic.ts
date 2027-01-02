// Everything else on the water: ferries and ships on planned routes, wandering small craft, drifting debris, moored boats,
// and NPC small craft that naturally approach, tie up at open pier berths, linger, and cast off again.
import { World, clamp, wrap } from './world.ts';
import type { Busy, TrafficRoute } from './world.ts';
import { berthOccupied } from './berths.ts';
import type { Berth } from './berths.ts';
import { marinaFleetSlots, stations } from './stations.ts';
import { thrustLeft } from './damage.ts';
import type { Body } from './damage.ts';
import { adrift } from './wreck.ts';

export type Kind = 'ferry' | 'ship' | 'sailboat' | 'powerboat' | 'kayak' | 'whale' | 'log' | 'moored' | 'patrol' | 'swimmer' | 'pot' | 'container' | 'dredger' | 'tug' | 'barge' | 'towline' | 'jetski' | 'mark';
/** Lies there or trails along with nobody aboard, so it sees nothing and minds nothing. */
export const isThing = (k: Kind) => k === 'log' || k === 'pot' || k === 'mark' || k === 'container' || k === 'towline';
/** The ones a boat could simply edge past. */
export const isSmall = (k: Kind) => isThing(k) && k !== 'towline';
export interface Vessel {
  id: number; kind: Kind; x: number; y: number; h: number; spd: number; vx: number; vy: number; len: number; beam: number; name: string;
  route?: number[]; seg: number; dir: 1 | -1; wait: number; goal?: [number, number]; cruise: number; off: number; seen: boolean;
  /** Rate of turn in rad/s, which real vessels broadcast. */
  turn?: number;
  /** Drift from being hit, m/s east and north, and how long she lies stopped afterwards. */
  px?: number; py?: number; halt?: number;
  /** The shut bridge she is lying off, if any. bridges.ts sets it. */
  held?: unknown;
  /** Her damage, once something has hit her, and seconds since her decks went under. See wreck.ts. */
  body?: Body; sunk?: number;
  /** Moved by hazards.ts and not here. */
  own?: boolean;
  /** In a room: the player whose game is moving her, and whether her blue lights are on. See follow.ts. */
  by?: number; lit?: boolean;
  /** Pier berth currently targeted, occupied, or being vacated by an NPC boat. */
  berth?: Berth;
  /** Live docking state for NPC powerboats and sailboats visiting harbor slips. */
  dockPhase?: 'approach' | 'docked' | 'undock';
  /** Remaining dwell / timeout seconds for the current docking phase. */
  dockTimer?: number;
  /** Cooldown seconds after leaving a berth before this NPC seeks another dock. */
  dockCool?: number;
  /** Where it was when it turned in for the berth. The way from there was clear, so it leaves the same way. */
  from?: [number, number];
}
/** One of these with every field there from the start, in one order, whatever kind it is. Hundreds of them are gone through at every step, and a browser
 *  is several times as quick about that, and makes far less litter, when they are all built alike. */
export const vessel = (v: Vessel): Vessel => ({ id: v.id, kind: v.kind, x: v.x, y: v.y, h: v.h, spd: v.spd, vx: v.vx, vy: v.vy, len: v.len, beam: v.beam, name: v.name, route: v.route, seg: v.seg, dir: v.dir, wait: v.wait, goal: v.goal, cruise: v.cruise, off: v.off, seen: v.seen, turn: v.turn ?? 0, px: v.px ?? 0, py: v.py ?? 0, halt: v.halt ?? 0, held: v.held, body: v.body, sunk: v.sunk, own: v.own, by: v.by, lit: v.lit, berth: v.berth, dockPhase: v.dockPhase, dockTimer: v.dockTimer, dockCool: v.dockCool ?? 0, from: v.from });
/** Somebody the others on the water have to mind: where a player is and how she moves. */
export interface Own { x: number; y: number; vx: number; vy: number }
type Spot = { x: number; y: number };
const NOBODY: Own = { x: 1e8, y: 1e8, vx: 0, vy: 0 };
/** Whichever player is nearest. In a room there are several, and each boat minds the one closest to it. */
export function nearest<T extends Spot = Own>(own: T | readonly T[], v: Spot): T {
  if (!Array.isArray(own)) return own as T; let best = NOBODY as Spot as T, d = Infinity;
  for (const o of own as readonly T[]) { const q = (o.x - v.x) ** 2 + (o.y - v.y) ** 2; if (q < d) { d = q; best = o; } } return best;
}
export const rng = (a: number) => {
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.mark = () => { const saved = a; return () => { a = saved; }; };
  return next;
};

const DIM: Record<Kind, [number, number, number]> = { // length, beam, cruise m/s
  ferry: [40, 11, 14], ship: [290, 40, 5.5], sailboat: [11, 3.4, 2.8], powerboat: [9, 3, 8], kayak: [4.5, 0.8, 1.2], whale: [13, 3.5, 1.1], log: [5, 0.8, 0], moored: [10, 3.2, 0], patrol: [10, 3.3, 18],
  swimmer: [1.8, 0.9, 0.8], pot: [0.6, 0.6, 0], container: [12.2, 2.4, 0], dredger: [58, 17, 0], tug: [26, 9, 2.7], barge: [68, 18, 2.7], towline: [105, 0.6, 2.7], jetski: [3.2, 1.2, 11], mark: [1.6, 1.6, 0],
};
const LABEL: Record<Kind, string> = { ferry: 'ferry', ship: 'ship', sailboat: 'sailboat', powerboat: 'powerboat', kayak: 'kayak', whale: 'whale', log: 'floating debris', moored: 'anchored boat', patrol: 'harbor patrol boat', swimmer: 'swimmer', pot: 'crab pot', container: 'floating container', dredger: 'dredger', tug: 'tug', barge: 'barge', towline: 'tow line', jetski: 'jet ski', mark: 'marker buoy' };
export const label = (v: { kind: Kind }) => LABEL[v.kind];

/** Where a vessel will be in `t` seconds: she carries on round the turn she is in, which gradually straightens out. Writes x, y and her heading's sine and cosine. */
export function foresee(v: Vessel, dt: number, n: number, out: Float64Array, at: number, turn = v.turn ?? 0) {
  const w = clamp(turn, -0.4, 0.4), T = Math.min(25, 1 / Math.max(0.04, Math.abs(w))); let x = v.x, y = v.y, s = Math.sin(v.h), c = Math.cos(v.h);
  if (Math.abs(w) < 0.002 || v.spd < 0.05) { for (let k = 0; k < n; k++, at += 4) { const t = (k + 1) * dt; out[at] = x + v.vx * t; out[at + 1] = y + v.vy * t; out[at + 2] = s; out[at + 3] = c; } return; }
  for (let k = 0; k < n; k++, at += 4) {
    const m = v.h + w * T * (1 - Math.exp((-(k + 0.5) * dt) / T)), h = v.h + w * T * (1 - Math.exp((-(k + 1) * dt) / T)); x += Math.sin(m) * v.spd * dt; y += Math.cos(m) * v.spd * dt; s = Math.sin(h); c = Math.cos(h);
    out[at] = x; out[at + 1] = y; out[at + 2] = s; out[at + 3] = c;
  }
}

const lieHeading = (b: Berth, h: number) => (Math.abs(wrap(b.h - h)) < Math.PI / 2 ? b.h : wrap(b.h + Math.PI));

export class Traffic {
  readonly list: Vessel[] = [];
  private w: World; private rnd: () => number;
  private readonly blockersScratch: Vessel[] = [];

  constructor(w: World, seed: number, density = 1) {
    this.w = w; this.rnd = rng(seed); const R = this.rnd;
    const mk = (kind: Kind, x: number, y: number, name = ''): Vessel => {
      const [len, beam, cruise] = DIM[kind];
      const v = vessel({ id: this.list.length + 1, kind, x, y, h: R() * 2 * Math.PI, spd: 0, vx: 0, vy: 0, len, beam, name, seg: 0, dir: 1, wait: 0, cruise: cruise * (0.85 + R() * 0.3), off: 0, seen: false });
      this.list.push(v); return v;
    };
    if (density <= 0) return;
    for (const r of w.meta.routes) this.onRoute(mk(r.k, 0, 0, r.n), r);
    const spots = (kind: Kind, n: number, lo: number, hi: number, near?: [number, number, number], gap = 0) => {
      for (let i = 0, t = 0; i < n * density && t < 4000; t++) {
        const a = R() * 6.283, d = near ? Math.sqrt(R()) * near[2] : 0;
        const x = near ? near[0] + Math.cos(a) * d : (R() - 0.42) * 1.5 * w.halfX * 0.9, y = near ? near[1] + Math.sin(a) * d : (R() - 0.5) * 1.8 * w.halfY;
        const c = w.clearance(x, y); if (c < lo || c > hi || !w.reachable(x, y)) continue;
        if (gap && this.list.some((v) => Math.hypot(v.x - x, v.y - y) < gap)) continue;
        mk(kind, x, y); i++;
      }
    };
    const room = { sailboat: [90, 250], powerboat: [120, 250], kayak: [30, 110], whale: [240, 250], log: [60, 250] } as const;
    for (const { k, n, at } of w.meta.busy ?? [{ k: 'sailboat', n: 48 }, { k: 'powerboat', n: 16 }, { k: 'kayak', n: 10 }, { k: 'whale', n: 3 }, { k: 'log', n: 60 }] as Busy[]) spots(k, n, room[k][0], room[k][1], at);
    for (const p of w.meta.places) if (p.moored) spots('moored', p.moored, 40, 250, [p.x, p.y, 420], 75);
    this.seedDockedBerths(mk, density);
  }

  /** Seeds a natural scattering of visiting NPC boats already tied up in secondary harbor slips (never blocking primary slips or marina fleet slots). */
  private seedDockedBerths(mk: (kind: Kind, x: number, y: number, name?: string) => Vessel, density: number) {
    const R = this.rnd;
    for (const st of stations(this.w)) {
      if (st.marina || st.berths.length < 2) continue;
      if (R() > Math.min(0.55, 0.38 * density)) continue;
      const b = st.berths[1];
      if (berthOccupied(b, this.list)) continue;
      const kind: Kind = R() < 0.55 ? 'powerboat' : 'sailboat';
      const v = mk(kind, b.x, b.y);
      v.h = R() < 0.5 ? b.h : wrap(b.h + Math.PI);
      v.berth = b;
      v.dockPhase = 'docked';
      v.dockTimer = 45 + R() * 115;
    }
  }

  /** Directs a roaming NPC powerboat/sailboat to approach and dock at `berth` (used by live AI and deterministic tests). */
  assignBerth(v: Vessel, berth: Berth, timeout = 90) {
    v.berth = berth;
    v.from = [v.x, v.y];
    v.dockPhase = 'approach';
    v.dockTimer = timeout;
    v.goal = undefined;
  }

  private onRoute(v: Vessel, r: TrafficRoute) {
    v.route = r.p; const n = r.p.length / 2; v.dir = r.k === 'ferry' && this.rnd() < 0.5 ? -1 : 1;
    v.seg = clamp(Math.floor(this.rnd() * n), 2, n - 3); v.x = r.p[2 * v.seg]; v.y = r.p[2 * v.seg + 1];
    const k = v.seg + v.dir; v.h = Math.atan2(r.p[2 * k] - v.x, r.p[2 * k + 1] - v.y);
  }

  step(
    dt: number,
    players: Own | readonly Own[],
    extraBlockers: readonly Vessel[] = [],
    playerBerth: Berth | null = null,
  ) {
    const blockers = this.blockersScratch;
    let n = 0; for (const v of this.list) blockers[n++] = v;
    for (const v of extraBlockers) blockers[n++] = v; blockers.length = n; // emptied first, the list would be made anew at every step

    for (const v of this.list) {
      if (v.kind === 'patrol' || v.own) continue; // see police.ts and hazards.ts
      if (v.kind === 'log' || v.kind === 'moored') { if (v.px || v.py) this.move(v, v.h, dt); if (v.kind === 'moored') v.h = wrap(4.5 + Math.sin(v.id * 7.3) * 0.25); continue; }
      if (v.body && adrift(v)) { v.spd = Math.max(0, v.spd - 1.2 * dt); this.move(v, v.h, dt); continue; }
      if (v.dockCool && v.dockCool > 0) v.dockCool = Math.max(0, v.dockCool - dt);
      const own = nearest(players, v);
      if (v.dockPhase && v.berth) {
        this.stepDocking(v, dt, own, blockers, playerBerth);
        continue;
      }
      let want = v.body ? v.cruise * thrustLeft(v.body) : v.cruise, tx: number, ty: number;
      if (v.route) {
        const p = v.route, n = p.length / 2;
        if (v.wait > 0) { v.wait -= dt; v.spd = Math.max(0, v.spd - dt); this.move(v, v.h, dt); continue; }
        const look = v.kind === 'ship' ? 5 : 2; let k = clamp(v.seg + look * v.dir, 0, n - 1);
        while (k !== (v.dir > 0 ? n - 1 : 0) && Math.hypot(p[2 * k] - v.x, p[2 * k + 1] - v.y) < (v.kind === 'ship' ? 130 : 45) + Math.abs(v.off)) { v.seg += v.dir; k = clamp(v.seg + look * v.dir, 0, n - 1); }
        tx = p[2 * k]; ty = p[2 * k + 1];
        const end = v.dir > 0 ? n - 1 : 0, left = Math.hypot(p[2 * end] - v.x, p[2 * end + 1] - v.y);
        if (v.kind === 'ferry') want = Math.min(want, 1.5 + left / 18);
        if (k === end && left < (v.kind === 'ship' ? 140 : 14)) {
          if (v.kind === 'ship') { v.seg = 0; v.x = p[0]; v.y = p[1]; v.h = Math.atan2(p[4] - p[0], p[5] - p[1]); continue; }
          v.dir = v.dir > 0 ? -1 : 1; v.wait = 45; v.off = 0; continue;
        }
        if (v.off) { const dx = tx - v.x, dy = ty - v.y, L = Math.hypot(dx, dy) || 1, o = v.off; if (this.w.clearance(v.x + (dy / L) * o, v.y - (dx / L) * o) > 40) { tx += (dy / L) * o; ty -= (dx / L) * o; } }
      } else {
        if (!v.goal || Math.hypot(v.goal[0] - v.x, v.goal[1] - v.y) < 25) {
          if ((v.kind === 'powerboat' || v.kind === 'sailboat') && !(v.dockCool && v.dockCool > 0) && this.rnd() < 0.34) {
            const b = this.pickBerth(v, own, blockers, playerBerth);
            if (b) {
              this.assignBerth(v, b);
              this.stepDocking(v, dt, own, blockers, playerBerth);
              continue;
            }
          }
          v.goal = this.pick(v);
        }
        [tx, ty] = v.goal;
        if (v.dockCool) { const room = this.w.clearance(v.x, v.y); if (room < 45) want = Math.min(want, 1.6 + room / 14); } // slowly, till she is out of the harbor
      }
      // Give way: if the player is close ahead and closing, ease off and shift to starboard.
      const dx = own.x - v.x, dy = own.y - v.y, d = Math.hypot(dx, dy), brg = Math.abs(wrap(Math.atan2(dx, dy) - v.h));
      if (d < v.len / 2 + 60 + v.spd * 28 && brg < 1.1) {
        const rx = own.vx - v.vx, ry = own.vy - v.vy, rr = rx * rx + ry * ry, t = rr ? clamp(-(dx * rx + dy * ry) / rr, 0, 45) : 0;
        const cpa = Math.hypot(dx + rx * t, dy + ry * t), safe = v.len * 0.35 + 45;
        if (cpa < safe && t < 40) {
          if (v.kind !== 'ship') want = Math.min(want, Math.max(0, (d - v.len / 2 - 35) / 14));
          else want *= 0.5;
          if (v.kind === 'ferry') v.off = Math.min(90, v.off + 4 * dt);
        }
      } else if (v.off) v.off = Math.max(0, v.off - 2 * dt);
      const acc = v.kind === 'ship' ? 0.03 : v.kind === 'ferry' ? 0.7 : 0.8, top = v.kind === 'ship' ? 0.02 : v.kind === 'ferry' ? 0.12 : v.kind === 'whale' ? 0.08 : 0.35;
      // Slow down for a turn that is too tight to make at speed, rather than circling the mark for ever.
      const err = wrap(Math.atan2(tx - v.x, ty - v.y) - v.h), bend = Math.abs(err) > 1.57 ? 1 : Math.sin(Math.abs(err)); if (bend > 0.1) want = Math.min(want, Math.max(v.kind === 'ship' ? 2.5 : 1.5, (top * Math.hypot(tx - v.x, ty - v.y)) / (2 * bend)));
      // Nobody drives on into a boat sitting right under the bow.
      if (v.kind !== 'ship' && v.kind !== 'whale' && d < v.len / 2 + 45) { const sh = Math.sin(v.h), ch = Math.cos(v.h), on = dx * sh + dy * ch - v.len / 2; if (on > -6 && on < 12 + (v.spd * v.spd) / 2 && Math.abs(dx * ch - dy * sh) < v.beam / 2 + 9) want = 0; }
      if ((v.kind === 'powerboat' || v.kind === 'sailboat') && want > 2.5 && this.w.clearance(v.x, v.y) < 60) want = 2.5; // up a canal or off a pier, slow enough to turn round in it
      if (v.halt && v.halt > 0) { v.halt -= dt; want = 0; } if (v.held) want = 0;
      v.spd += clamp(want - v.spd, -acc * dt * 1.6, acc * dt);
      const turn = v.kind === 'ship' ? top : top * clamp(v.spd / 1.5, 0.15, 1); // hardly any steering without way on
      // The wheel comes off as she lines up, as on any boat, rather than hard over until she is dead on and then let go.
      const r = clamp(err * (v.kind === 'ferry' ? 0.7 : 1.4), -turn, turn); this.move(v, v.h + clamp(r * dt, -Math.abs(err), Math.abs(err)), dt);
    }
  }

  /** Executes NPC berth approach -> docked dwell -> clean undock back to open water. */
  private stepDocking(
    v: Vessel,
    dt: number,
    own: { x: number; y: number; vx: number; vy: number },
    blockers: readonly Vessel[],
    playerBerth: Berth | null,
  ) {
    const b = v.berth!;
    const abort = (cool = 65) => {
      v.berth = undefined;
      v.dockPhase = undefined;
      v.dockTimer = undefined;
      v.dockCool = cool;
      v.goal = v.from ?? this.pick(v);
      v.from = undefined;
    };
    const takenByPlayer =
      (playerBerth && Math.hypot(playerBerth.x - b.x, playerBerth.y - b.y) < 12) ||
      Math.hypot(own.x - b.x, own.y - b.y) < v.len / 2 + 9;

    if (v.dockPhase === 'docked') {
      v.spd = 0;
      v.vx = 0;
      v.vy = 0;
      v.turn = 0;
      if (v.px || v.py) {
        const k = Math.exp(-dt * 3);
        const px = (v.px ?? 0) * k;
        const py = (v.py ?? 0) * k;
        v.px = Math.abs(px) < 0.01 ? 0 : px;
        v.py = Math.abs(py) < 0.01 ? 0 : py;
      }
      v.dockTimer = (v.dockTimer ?? 60) - dt;
      if (v.dockTimer <= 0 || (v.halt && v.halt > 0)) {
        // Wait briefly before casting off if the player is sitting right off the beam.
        const sx = b.x + b.ox * 9, sy = b.y + b.oy * 9;
        if (Math.hypot(own.x - sx, own.y - sy) > 13 || v.dockTimer <= -20) {
          v.halt = 0;
          v.dockPhase = 'undock';
          v.dockTimer = 35;
        }
      }
      return;
    }

    if (v.dockPhase === 'undock') {
      v.dockTimer = (v.dockTimer ?? 30) - dt;
      const outTarget = Math.min(18, b.off);
      const sx = b.x + b.ox * outTarget, sy = b.y + b.oy * outTarget;
      const dx = sx - v.x, dy = sy - v.y, dist = Math.hypot(dx, dy);
      const outNow = (v.x - b.x) * b.ox + (v.y - b.y) * b.oy;
      if (outNow >= Math.min(14, b.off * 0.72) || dist < 2.2 || v.dockTimer <= 0) {
        abort(110 + this.rnd() * 110);
        return;
      }
      // Pause gently if player is directly in the undock path.
      const pd = Math.hypot(own.x - sx, own.y - sy);
      const stepSpd = pd < 11 ? 0 : Math.min(1.8, Math.max(0.6, dist * 0.35));
      const ux = dist > 1e-4 ? dx / dist : b.ox, uy = dist > 1e-4 ? dy / dist : b.oy;
      v.vx = ux * stepSpd;
      v.vy = uy * stepSpd;
      v.spd = stepSpd;
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      // Gradually swing bow toward open water once clear of the pier edge.
      if (outNow > 4) {
        const openH = Math.atan2(b.ox, b.oy);
        const turn = clamp(wrap(openH - v.h), -0.35 * dt, 0.35 * dt);
        v.turn = dt > 0 ? turn / dt : 0;
        v.h = wrap(v.h + turn);
      } else {
        v.turn = 0;
      }
      return;
    }

    // dockPhase === 'approach'
    v.dockTimer = (v.dockTimer ?? 85) - dt;
    if (v.dockTimer <= 0 || takenByPlayer || berthOccupied(b, blockers, undefined, v.id)) {
      abort(55);
      return;
    }
    const sx = b.x + b.ox * b.off, sy = b.y + b.oy * b.off;
    const out = (v.x - b.x) * b.ox + (v.y - b.y) * b.oy;
    const along = Math.abs((v.x - b.x) * Math.sin(b.h) + (v.y - b.y) * Math.cos(b.h));
    const dStand = Math.hypot(sx - v.x, sy - v.y);
    const inSlotZone = dStand < Math.max(7.5, b.off * 0.42) || (out > -1 && out < b.off + 4 && along < 6.5);

    if (inSlotZone) {
      // Smooth thruster-assisted final slide alongside the pier into (b.x, b.y) aligned with b.h.
      const dx = b.x - v.x, dy = b.y - v.y, dist = Math.hypot(dx, dy);
      const wantH = lieHeading(b, v.h);
      const hErr = wrap(wantH - v.h);
      const pd = Math.hypot(own.x - v.x, own.y - v.y);
      const slideSpd = pd < v.len / 2 + 12 ? 0 : clamp(dist * 0.32, 0.35, 1.45);
      if (dist > 0.05) {
        v.vx = (dx / dist) * slideSpd;
        v.vy = (dy / dist) * slideSpd;
      } else {
        v.vx = 0;
        v.vy = 0;
      }
      v.spd = Math.hypot(v.vx, v.vy);
      const dH = clamp(hErr, -0.55 * dt, 0.55 * dt);
      v.turn = dt > 0 ? dH / dt : 0;
      v.h = wrap(v.h + dH);
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      if (dist < 0.75 && Math.abs(hErr) < 0.14) {
        v.x = b.x;
        v.y = b.y;
        v.h = wantH;
        v.spd = v.vx = v.vy = v.turn = 0;
        v.dockPhase = 'docked';
        v.dockTimer = 45 + this.rnd() * 95;
      }
      return;
    }

    // Outer approach leg to standoff point (sx, sy)
    const err = wrap(Math.atan2(sx - v.x, sy - v.y) - v.h);
    let want = Math.min(v.cruise, 4.5, Math.max(1.3, dStand * 0.14));
    const bend = Math.abs(err) > 1.57 ? 1 : Math.sin(Math.abs(err));
    if (bend > 0.1) want = Math.min(want, Math.max(1.2, (0.35 * dStand) / (2 * bend)));
    const pdx = own.x - v.x, pdy = own.y - v.y, pd = Math.hypot(pdx, pdy);
    if (pd < v.len / 2 + 28) {
      const sh = Math.sin(v.h), ch = Math.cos(v.h), on = pdx * sh + pdy * ch - v.len / 2;
      if (on > -4 && on < 14 && Math.abs(pdx * ch - pdy * sh) < v.beam / 2 + 8) want = 0;
    }
    if (v.halt && v.halt > 0) { v.halt -= dt; want = 0; }
    if (v.held) want = 0;
    v.spd += clamp(want - v.spd, -1.2 * dt, 0.8 * dt);
    const turn = 0.38 * clamp(v.spd / 1.4, 0.25, 1);
    this.move(v, v.h + clamp(err, -turn * dt, turn * dt), dt);
  }

  /** Picks a nearby open, non-primary harbor berth with clear approach water for an NPC boat. */
  private pickBerth(
    v: Vessel,
    own: { x: number; y: number },
    blockers: readonly Vessel[],
    playerBerth: Berth | null,
  ): Berth | null {
    const candidates: Berth[] = [];
    for (const st of stations(this.w)) {
      if (st.berths.length < 2) continue;
      if (Math.hypot(st.x - v.x, st.y - v.y) > 1100) continue;
      const fleetSlots = st.marina ? marinaFleetSlots(this.w, st) : [];
      const open: Berth[] = [];
      for (let i = 0; i < st.berths.length; i++) {
        // Keep marina covered canopy slip (i === 0) and fleet showcase slots strictly clear of visiting NPCs.
        if (st.marina && i === 0) continue;
        const b = st.berths[i];
        if (fleetSlots.some((fs) => Math.hypot(fs.x - b.x, fs.y - b.y) < 14)) continue;
        if (playerBerth && Math.hypot(playerBerth.x - b.x, playerBerth.y - b.y) < 12) continue;
        if (Math.hypot(own.x - b.x, own.y - b.y) < v.len / 2 + 12) continue;
        if (berthOccupied(b, blockers, undefined, v.id)) continue;
        open.push(b);
      }
      // Leave at least one slip open at the station so NPCs don't lock the player out of a harbor.
      if (open.length < 2 && !st.marina) continue;
      for (const b of open) {
        const sx = b.x + b.ox * b.off, sy = b.y + b.oy * b.off;
        const dist = Math.hypot(sx - v.x, sy - v.y);
        if (dist < 30 || dist > 1100) continue;
        let clear = true;
        for (let s = 20; s < dist; s += 24) {
          const u = s / dist;
          if (this.w.clearance(v.x + (sx - v.x) * u, v.y + (sy - v.y) * u) < 22) { clear = false; break; }
        }
        if (clear) candidates.push(b);
      }
    }
    if (!candidates.length) return null;
    return candidates[Math.floor(this.rnd() * candidates.length)];
  }

  private move(v: Vessel, h: number, dt: number) {
    v.turn = dt > 0 ? wrap(h - v.h) / dt : 0; v.h = wrap(h); v.vx = Math.sin(v.h) * v.spd; v.vy = Math.cos(v.h) * v.spd;
    if (v.px || v.py) { const k = Math.exp(-dt / (v.kind === 'moored' ? 2 : 5)); v.px = Math.abs(v.px ?? 0) < 0.01 ? 0 : v.px! * k; v.py = Math.abs(v.py ?? 0) < 0.01 ? 0 : v.py! * k; if (this.w.depth(v.x + v.px * dt, v.y + v.py * dt) > 0.8) { v.vx += v.px; v.vy += v.py; } } v.x += v.vx * dt; v.y += v.vy * dt;
  }
  private pick(v: Vessel): [number, number] {
    const R = this.rnd, small = v.kind === 'kayak', lo = small ? 20 : 55, reach = small ? 250 : v.kind === 'whale' ? 500 : 1800;
    for (let k = 0; k < 40; k++) {
      const a = v.h + (R() - 0.5) * (k < 12 ? 2.4 : 6.28), d = reach * (0.3 + 0.7 * R()), gx = v.x + Math.sin(a) * d, gy = v.y + Math.cos(a) * d; let ok = true;
      for (let s = 20; s <= d; s += 20) if (this.w.clearance(v.x + Math.sin(a) * s, v.y + Math.cos(a) * s) < lo) { ok = false; break; }
      if (ok) return [gx, gy];
    }
    // Close in, by a pier say: head for the most open water that can be reached without crossing anything shallow.
    let best = -1, to: [number, number] = [v.x - Math.sin(v.h) * 40, v.y - Math.cos(v.h) * 40];
    for (let i = 0; i < 24; i++) for (let s = 10, a = v.h + (i * Math.PI) / 12, x = v.x, y = v.y; s <= 240; s += 10) {
      x = v.x + Math.sin(a) * s; y = v.y + Math.cos(a) * s; const c = this.w.clearance(x, y); if (c < 6 || this.w.depth(x, y) < 1) break;
      if (s >= 40 && c - s * 0.05 > best) { best = c - s * 0.05; to = [x, y]; }
    }
    return to;
  }
}
