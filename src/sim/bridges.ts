// Bridges that open. Each works through the same steps as a real one: somebody asks (a horn, or the timetable), bells and barriers clear the road,
// the span goes up, boats go through, and it comes down only when nobody is under it or about to be. While it is down it is as solid as a pier.
import { BOAT, clamp, segDist } from './world.ts';
import type { Drawbridge, Gate, World } from './world.ts';
import type { BoatSpec } from './boats.ts';
import type { Path } from './planner.ts';
import type { Sim } from './sim.ts';
import type { Vessel } from './traffic.ts';

export type BridgeState = 'shut' | 'warning' | 'opening' | 'open' | 'closing';
/** Seconds each step takes, how long the road gets between openings, and the shortest and longest the span stays up. */
const BELLS = 9, RISE = 20, FALL = 20, ROAD = 25, LEAST = 25, MOST = 100;
/** It neither starts to come down nor carries on while a tall boat is this close to the span, in metres. */
const KEEP = 30;
/** How far off a horn is heard, how far short of the span to wait, and the gap between seconds of warning and metres of room. */
export const HEARD = 650, SHORT = 48;
/** What the default yacht needs over her, with something in hand for the waves. */
export const HEADROOM = BOAT.airDraft + 0.5;
/** What a given boat needs over her, with wave margin. */
export const headroom = (spec?: BoatSpec): number => (spec && spec.id !== 'yacht' ? spec.airDraft + 0.5 : HEADROOM);

export class Draw {
  readonly d: Drawbridge; readonly gate: Gate; readonly x: number; readonly y: number; /** Unit vector along the channel, and half the length of the span. */ readonly nx: number; readonly ny: number; readonly half: number;
  state: BridgeState = 'shut'; /** Seconds in this state. */ t = 99; /** 0 down, 1 fully up. */ up = 0; asked = false; /** Seconds since the start of its timetable. */ clock: number;
  constructor(gate: Gate) {
    const d = (this.d = gate.d), [ax, ay] = d.a, [bx, by] = d.b, L = Math.hypot(bx - ax, by - ay) || 1; this.gate = gate; this.x = (ax + bx) / 2; this.y = (ay + by) / 2; this.nx = (by - ay) / L; this.ny = -(bx - ax) / L; this.half = L / 2; this.clock = d.every ? (d.phase ?? 0) % d.every : 0;
  }
  /** Height under it now, at the lowest place a boat would pass. Tilting leaves clear the middle long before they are upright. */
  get room() { return this.up >= 0.97 ? 99 : this.d.clear + this.up * (this.d.k === 'lift' ? 26 : this.d.k === 'swing' ? 0 : 14); }
  /** Whether a boat `tall` metres high can go under as it stands. */
  fits(tall: number) { return this.room >= tall; }
  /** Somewhere a boat `tall` metres high has to wait for, whatever it is doing now. */
  mattersFor(tall = HEADROOM) { return this.d.clear < tall; }
  /** Somewhere a tall boat has to wait for, whatever it is doing now. */
  get matters() { return this.d.clear < HEADROOM; }
  /** Seconds until it is up, if it is on its way or keeps a timetable; null when it waits to be asked. */
  get wait(): number | null {
    const go = RISE * (1 - this.up); if (this.state === 'open') return 0; if (this.state === 'opening') return go; if (this.state === 'warning') return BELLS - this.t + RISE;
    if (this.asked) return (this.state === 'closing' ? FALL * this.up : 0) + Math.max(0, ROAD - (this.state === 'shut' ? this.t : 0)) + BELLS + RISE;
    return this.d.every ? this.d.every - this.clock + BELLS + RISE : null;
  }
  /** Distance from the middle of the road, signed along the channel, and how far off the centre of the span. */
  from(x: number, y: number): [number, number] { const dx = x - this.x, dy = y - this.y; return [dx * this.nx + dy * this.ny, dx * this.ny - dy * this.nx]; }
}

/** A boat that somebody steers, as the bridges see her. */
export interface Crosser { x: number; y: number; vx: number; vy: number; spec: BoatSpec; /** At a dock, so not on her way anywhere. */ tied: boolean; /** Up on the road, on her wheels. */ ashore: boolean }
export class Bridges {
  readonly list: Draw[]; private look = 0; private busy = new Map<Draw, boolean>(); /** Boats too tall to go under everything, listed again every quarter second. */ private high: Vessel[] = [];
  constructor(w: World) { this.list = w.gates.map((g) => new Draw(g)); this.solid(); }
  /** Tells the map which spans are down for a given boat. Several sims can share one map, so this is said again at every step. */
  private solid(tall = HEADROOM) { for (const b of this.list) b.gate.shut = !b.fits(tall); }
  sync(spec?: BoatSpec) { this.solid(headroom(spec)); }

  step(sim: Sim, dt: number) {
    if (!this.list.length) return; const b = sim.boat;
    this.run(dt, [{ x: b.x, y: b.y, vx: b.vx, vy: b.vy, spec: sim.spec, tied: !!sim.moored, ashore: sim.ashore }], sim.traffic.list, (d, m) => this.say(sim, d, m)); this.solid(headroom(sim.spec));
  }
  private say(sim: Sim, b: Draw, m: string) { if (Math.hypot(sim.boat.x - b.x, sim.boat.y - b.y) < 900) sim.emit('bridge', m); }
  /** Works them all for everybody there is: the boats that players steer, and the rest. */
  run(dt: number, boats: readonly Crosser[], others: readonly Vessel[], tell: (b: Draw, m: string) => void) {
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.high = others.filter((v) => TALL_KINDS.has(v.kind)); for (const b of this.list) this.busy.set(b, this.wanted(boats, b)); }
    for (const b of this.list) {
      b.t += dt; const say = (m: string) => tell(b, m), to = (s: BridgeState) => { b.state = s; b.t = 0; };
      if (b.d.every && (b.clock += dt) >= b.d.every) { b.clock -= b.d.every; b.asked = true; }
      const busy = this.busy.get(b)!;
      if (b.state === 'shut') { if (b.asked && b.t > ROAD) { b.asked = false; to('warning'); say(`${b.d.n} is about to open`); } }
      else if (b.state === 'warning') { if (b.t > BELLS && !this.onto(boats, b)) to('opening'); }
      else if (b.state === 'opening') { b.up = Math.min(1, b.up + dt / RISE); if (b.up >= 1) { to('open'); say(`${b.d.n} is open`); } }
      else if (b.state === 'open') { b.asked = false; if (b.t > LEAST && !busy && !this.under(boats, b, KEEP)) to('closing'); else if (b.t > MOST && !this.under(boats, b, KEEP)) { to('closing'); say(`${b.d.n} is closing`); } }
      else if (this.under(boats, b, KEEP)) { to('opening'); say(`${b.d.n} stopped for a boat`); } else { b.up = Math.max(0, b.up - dt / FALL); if (b.up <= 0) to('shut'); }
    }
  }
  /** Follows bridges that are worked elsewhere, between one piece of news and the next. */
  drift(sim: Sim, dt: number) {
    for (const b of this.list) { b.t += dt; if (b.d.every) b.clock = Math.min(b.d.every, b.clock + dt); if (b.state === 'opening') b.up = Math.min(1, b.up + dt / RISE); else if (b.state === 'closing') b.up = Math.max(0, b.up - dt / FALL); }
    this.solid(headroom(sim.spec));
  }
  /** News of a bridge that is worked elsewhere, as `save` puts it. Says what a skipper nearby would see of it, unless it is the first we hear. */
  told(sim: Sim, i: number, q: readonly number[], quiet: boolean) {
    const b = this.list[i], to = STATES[q?.[0]]; if (!b || !to || q.length !== 5 || !q.every(Number.isFinite)) return; const was = b.state, long = b.t > MOST;
    b.state = to; b.t = Math.max(0, q[1]); b.up = clamp(q[2], 0, 1); b.asked = q[3] === 1; b.clock = q[4]; if (quiet || was === to) return; const n = b.d.n;
    if (to === 'warning') this.say(sim, b, `${n} is about to open`); else if (to === 'open') this.say(sim, b, `${n} is open`); else if (to === 'closing' && was === 'open' && long) this.say(sim, b, `${n} is closing`); else if (to === 'opening' && was === 'closing') this.say(sim, b, `${n} stopped for a boat`);
  }
  /** On her wheels she is up on the span, not under it, and it stays down until she is off. */
  private onto(boats: readonly Crosser[], b: Draw): boolean { return boats.some((o) => { if (!o.ashore) return false; const [a, c] = b.from(o.x, o.y); return Math.abs(a) < b.d.w / 2 + 6 && Math.abs(c) < b.half + o.spec.length / 2; }); }
  /** A tall boat beneath the span, or within `m` metres of it. */
  private under(boats: readonly Crosser[], b: Draw, m: number): boolean {
    const is = (x: number, y: number, len: number) => { const [a, c] = b.from(x, y); return Math.abs(a) < b.d.w / 2 + len / 2 + m && Math.abs(c) < b.half + 2; };
    return boats.some((o) => !o.ashore && b.mattersFor(headroom(o.spec)) && is(o.x, o.y, o.spec.length)) || this.high.some((v) => { const far = b.half + b.d.w + v.len + m; return Math.abs(v.x - b.x) < far && Math.abs(v.y - b.y) < far && is(v.x, v.y, v.len); });
  }
  /** Whether somebody is under it or on the way through. Boats that need it open also ask for it, and lie off until it is. */
  private wanted(boats: readonly Crosser[], b: Draw): boolean {
    let any = this.under(boats, b, 14); const coming = (x: number, y: number, vx: number, vy: number, len: number) => { const [a, c] = b.from(x, y), v = -(vx * b.nx + vy * b.ny) * Math.sign(a), t = v > 0.4 ? (Math.abs(a) - len / 2) / v : 1e9; return Math.abs(a) < 420 && t < 40 && Math.abs(c + (vx * b.ny - vy * b.nx) * t) < b.half + 6; };
    for (const o of boats) if (b.mattersFor(headroom(o.spec)) && !o.tied && !o.ashore && coming(o.x, o.y, o.vx, o.vy, o.spec.length)) any = true;
    for (const v of this.high) {
      if (Math.abs(v.x - b.x) > 420 || Math.abs(v.y - b.y) > 420) { if (v.held === b) v.held = undefined; continue; }
      const held = v.held === b, go = coming(v.x, v.y, v.vx, v.vy, v.len) || held;
      if (!go) continue; const [a] = b.from(v.x, v.y), gap = Math.abs(a) - v.len / 2 - b.d.w / 2; if (b.state === 'open' || b.matters === false) { v.held = undefined; any = true; } else if (gap > 6 || held) { v.held = gap < 45 + v.spd * v.spd ? b : undefined; if (!b.d.every) b.asked = true; }
    } return any;
  }
  /** One long blast. Returns the bridge that hears it, if there is one that answers to a horn. Of several, the one that is still down and lies ahead of `h` is meant. */
  horn(x: number, y: number, spec?: BoatSpec, h?: number): Draw | null {
    const tall = headroom(spec);
    let best: Draw | null = null, d = Infinity; for (const b of this.list) { const q = segDist(x, y, ...b.d.a, ...b.d.b); if (!b.mattersFor(tall) || q >= HEARD) continue; const up = b.state === 'open' || b.state === 'opening', astern = h !== undefined && (b.x - x) * Math.sin(h) + (b.y - y) * Math.cos(h) < 0, k = q + (up ? 2 * HEARD : 0) + (astern ? HEARD : 0); if (k < d) { d = k; best = b; } }
    if (best && !best.d.every && best.state !== 'open' && best.state !== 'opening') best.asked = true; return best;
  }
  /** Every bridge that a route goes through and may have to wait for, with how far along it that is. */
  along(p: Path, spec?: BoatSpec): { b: Draw; s: number }[] {
    const tall = headroom(spec);
    const out: { b: Draw; s: number }[] = []; for (const b of this.list) if (b.mattersFor(tall)) for (let i = 0; i + 1 < p.n; i++) { const [a0, c0] = b.from(p.p[2 * i], p.p[2 * i + 1]), [a1, c1] = b.from(p.p[2 * i + 2], p.p[2 * i + 3]); if ((a0 > 0 && a1 > 0) || (a0 < 0 && a1 < 0) || (a0 === 0 && i > 0) || a0 === a1) continue; const k = a0 / (a0 - a1); if (Math.abs(c0 + (c1 - c0) * k) < b.half + 3) { out.push({ b, s: p.s[i] + (p.s[i + 1] - p.s[i]) * k }); } }
    return out.sort((m, n) => m.s - n.s);
  }
  save(): number[][] { return this.list.map((b) => [STATES.indexOf(b.state), Math.min(999, Math.round(b.t * 10) / 10), Math.round(b.up * 1000) / 1000, b.asked ? 1 : 0, Math.round(b.clock)]); }
  restore(s: unknown, spec?: BoatSpec) {
    if (!Array.isArray(s) || s.length !== this.list.length) return; this.list.forEach((b, i) => { const q = s[i] as number[]; if (!Array.isArray(q) || q.length !== 5 || !q.every(Number.isFinite) || !STATES[q[0]]) return; b.state = STATES[q[0]]; b.t = Math.max(0, q[1]); b.up = b.state === 'open' ? 1 : b.state === 'shut' || b.state === 'warning' ? 0 : clamp(q[2], 0, 1); b.asked = q[3] === 1; b.clock = b.d.every ? clamp(q[4], 0, b.d.every - 1) : 0; }); this.solid(headroom(spec));
  }
}
const STATES: BridgeState[] = ['shut', 'warning', 'opening', 'open', 'closing'];
/** Whoever is too tall to slip under. Paddlers and swimmers just go. */
const TALL_KINDS = new Set(['ferry', 'ship', 'sailboat', 'powerboat', 'patrol', 'tug', 'barge']);
