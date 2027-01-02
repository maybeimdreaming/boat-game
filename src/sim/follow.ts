// The room's world as one game follows it. The server (oneworld.ts) decides what the weather, the bridges and everyone else's boats do; this carries
// it all on smoothly between one piece of news and the next, and tells the server when the player's own boat has knocked into something.
import type { Berth } from './berths.ts';
import { RoomClock } from './clock.ts';
import type { Sim } from './sim.ts';
import type { Stem } from './shore.ts';
import { stations } from './stations.ts';
import { vessel } from './traffic.ts';
import type { Vessel } from './traffic.ts';
import { BUMPS, FELLS, FETCHED, HOLDS, PACE, hourAt, phaseOf, reckon, sane, unpackBody, wayOf } from './wire.ts';
import type { Act, Bump, Fell, Hold, News, Row, State, Way } from './wire.ts';
import { clamp, wrap } from './world.ts';

/** Seconds of the game in which a boat that was drawn in the wrong place slides over to the right one, and how far off is too far to slide, in metres. */
const SLIDE = 0.45 * PACE, JUMP = 45;
/** How near a tree that somebody else drove over has to be before it falls here. */
const SEEN = 900;
interface Rec { v: Vessel; way: Way; t: number; /** How far from there she is drawn. */ ox: number; oy: number; oh: number; /** Where she was left at the last step. */ lx: number; ly: number }

export class Follow {
  /** The room's clock, in game seconds since it began. */ get t() { return this.clock.t; }
  private clock = new RoomClock(); private sim: Sim; private recs = new Map<number, Rec>(); private stash: { list: Vessel[]; tide: number } | null = null; private bumps = new Map<number, Bump>(); private blew = false; private felled: Fell[] = []; private down: Fell[] = []; private turn = 0;
  /** Every tree and post near a point, from whoever draws them. */ stems: ((x: number, y: number, rad: number) => Stem[]) | null = null;
  private heard = 0; private at = { x: 0, y: 0, h: 0, vx: 0, vy: 0 };
  constructor(sim: Sim) { this.sim = sim; }
  /** Whether the room's world is the one she is in. */
  get on() { return !!this.stash; }
  get hour() { return hourAt(this.t); }

  /** Leaves her own world for the room's. It waits as it is until she comes back. */
  private enter(tide: number) {
    const s = this.sim, list = s.traffic.list; if (!this.stash) { this.stash = { list: list.splice(0), tide: s.tide }; if (s.astern) list.push(s.astern.v); s.shared = this; s.police?.follow(true); s.eyes.forget(); }
    s.tide = tide;
  }
  /** Back to her own world, out of the way of anyone who lies where she is now. */
  leave() {
    const s = this.sim, was = this.stash; if (!was) return; this.stash = null; this.recs.clear(); this.bumps.clear(); this.felled.length = this.down.length = 0; s.shared = null; s.tide = was.tide; if (s.weather) s.weather.led = false; s.police?.follow(false);
    const list = s.traffic.list; list.length = 0; for (const v of was.list) if (v !== s.astern?.v && (v.own || v.kind === 'patrol' || Math.hypot(v.x - s.boat.x, v.y - s.boat.y) > v.len / 2 + (s.moored ? 15 : 60))) list.push(v); if (s.astern) list.push(s.astern.v); s.eyes.forget();
  }

  /** News from the server, at `now` by this machine's clock in milliseconds. `me` is this player's number. */
  hear(n: News, me: number, now: number) {
    if (!n || !Number.isFinite(n.t)) return; const s = this.sim, first = !!n.all; if (!first && !this.on) return; this.heard = now;
    if (first) this.enter(Number.isFinite(n.all!.tide) ? n.all!.tide : 0); this.clock.hear(n.t, now, first);
    if (first) { const live = new Set((n.v ?? []).map((r) => r[0])); for (const id of [...this.recs.keys()]) if (!live.has(id)) this.drop(id); }
    for (const r of n.v ?? []) if (Array.isArray(r) && Number.isInteger(r[0]) && r.slice(1, 8).every(Number.isFinite) && sane(r.slice(1, 8) as number[])) this.row(r, n.t, me);
    for (const id of n.gone ?? []) this.drop(id);
    for (const b of n.b ?? []) if (Array.isArray(b)) s.bridges.told(s, b[0], b.slice(1), first);
    if (n.sky && s.weather) s.weather.follow(n.sky); if (n.bolt) s.weather?.flash(s.boat.x, s.boat.y); for (const f of n.fell ?? []) if (Array.isArray(f) && f.length === 4 && f.every(Number.isFinite)) this.down.push(f); this.patrols();
  }
  private patrols() { const p = this.sim.police; if (!p) return; p.follow(true); p.units.length = 0; for (const { v } of this.recs.values()) if (v.kind === 'patrol') p.units.push(v); }
  private drop(id: number) { const r = this.recs.get(id), list = this.sim.traffic.list, i = r ? list.indexOf(r.v) : -1; if (i >= 0) list.splice(i, 1); this.recs.delete(id); this.bumps.delete(id); }
  private row(q: Row, t: number, me: number) {
    const [id] = q, way = q.slice(1, 8) as Way, state = q[8], make = q[9]; let r = this.recs.get(id);
    if (!r || make) {
      if (!make) return; if (r) this.drop(id);
      const v = vessel({ id, kind: make.k, x: way[0], y: way[1], h: wrap(way[2]), spd: way[3], vx: way[5], vy: way[6], turn: way[4], len: make.l, beam: make.b, name: make.n ?? '', seg: 0, dir: 1, wait: 0, cruise: make.c, off: 0, seen: false });
      r = { v, way, t, ox: 0, oy: 0, oh: 0, lx: v.x, ly: v.y }; this.recs.set(id, r); this.sim.traffic.list.push(v);
    }
    if (state !== undefined) this.state(r, state || {}, way, me, !make); if (this.mine(r.v)) return;
    const v = r.v; r.way = way; r.t = t; const p = this.at; reckon(way, this.t - t, p); r.ox = v.x - p.x; r.oy = v.y - p.y; r.oh = wrap(v.h - p.h); r.lx = v.x; r.ly = v.y; if (Math.hypot(r.ox, r.oy) > JUMP) { r.ox = r.oy = r.oh = 0; this.place(r); };
  }
  private state(r: Rec, s: State, way: Way, me: number, live: boolean) {
    const v = r.v, was = v.sunk; v.by = s.held && s.held !== me ? s.held : undefined; v.lit = !!s.lit;
    if (s.dock && phaseOf(s.dock[0])) { v.dockPhase = phaseOf(s.dock[0]); if (v.berth?.x !== s.dock[1] || v.berth.y !== s.dock[2]) v.berth = this.berth(s.dock[1], s.dock[2]); } else { delete v.dockPhase; delete v.berth; }
    if (Array.isArray(s.body) && s.body.length === 8 && s.body.every(Number.isFinite)) v.body = unpackBody(s.body); else v.body = undefined;
    if (s.sunk === undefined) { v.sunk = undefined; return; } if (was === undefined) v.sunk = s.sunk;
    // Everybody has the same wreckage, so it starts from where the server has her and not from where she is drawn here.
    if (live && was === undefined && s.sunk < 20) this.sim.lost({ ...v, x: way[0], y: way[1], h: way[2], vx: way[5], vy: way[6] }, s.by === me);
  }
  private berth(x: number, y: number): Berth { for (const st of stations(this.sim.world)) for (const b of st.berths) if (Math.hypot(b.x - x, b.y - y) < 0.1) return b; return { x, y, h: 0, ox: 0, oy: 0, off: 12 } as Berth; }
  /** Moved by this game: patrols that are dealing with this player. */
  private mine(v: Vessel) { return v.kind === 'patrol' && !v.by && !!this.sim.police?.claimed.includes(v); }

  /** Before the steps of a picture: how far the clock is from the server's. */
  aim(now: number) { this.clock.aim(now); }
  /** True once the server has been silent for so long that following it is only guesswork. */
  stale(now: number) { return this.on && now - this.heard > 10_000; }

  step(dt: number) {
    if (this.sim.police?.led === false) this.patrols(); // switched on after she joined
    this.clock.step(dt); const s = this.sim, k = Math.exp(-dt / SLIDE), held = s.police?.claimed ?? []; s.bridges.drift(s, dt); this.topple();
    for (const r of this.recs.values()) {
      const v = r.v; if (v.sunk !== undefined) v.sunk += dt;
      if (held.length && held.includes(v) && !v.by) { r.way = wayOf(v); r.t = this.t; r.ox = r.oy = r.oh = 0; r.lx = v.x; r.ly = v.y; continue; }
      r.ox = (r.ox + v.x - r.lx) * k; r.oy = (r.oy + v.y - r.ly) * k; r.oh *= k; this.place(r);
    }
  }
  private place(r: Rec) {
    const v = r.v, p = this.at; reckon(r.way, this.t - r.t, p); v.x = r.lx = p.x + r.ox; v.y = r.ly = p.y + r.oy; v.h = wrap(p.h + r.oh); v.vx = p.vx; v.vy = p.vy; v.spd = r.way[3]; v.turn = r.way[4];
  }

  /** The player's boat has run into somebody: she gives way here at once, and the server hears of it. */
  bump(v: Vessel, dx: number, dy: number, px: number, py: number, j: number, x: number, y: number, halt: boolean) {
    const r = this.recs.get(v.id); if (!r) return; if (px || py) { const w = wayOf({ x: 0, y: 0, h: 0, spd: v.spd, turn: 0, vx: v.vx + px, vy: v.vy + py }), at = this.at; reckon(r.way, this.t - r.t, at); r.way = [at.x, at.y, at.h, r.way[3], r.way[4] * 0.5, w[5], w[6]]; r.t = this.t; }
    const b = this.bumps.get(v.id); if (!b) { if (this.bumps.size < BUMPS) this.bumps.set(v.id, [v.id, dx, dy, px, py, j, x, y, halt ? 1 : 0]); return; }
    b[1] = clamp(b[1] + dx, -4, 4); b[2] = clamp(b[2] + dy, -4, 4); b[3] = clamp(b[3] + px, -14, 14); b[4] = clamp(b[4] + py, -14, 14); if (j > b[5]) { b[5] = j; b[6] = x; b[7] = y; } if (halt) b[8] = 1;
  }
  horn() { this.blew = true; }
  /** She has driven over a tree or a lamp post. */
  fell(q: Stem) { if (q.fell && this.felled.length < 60) this.felled.push([Math.round(q.x * 100) / 100, Math.round(q.y * 100) / 100, Math.round(q.fell[0] * 1000) / 1000, Math.round(q.fell[1] * 1000) / 1000]); }
  /** What others drove over goes down here too once she is near enough to see it, one look at a time. Some computers draw fewer trees, and then there is nothing to fall. */
  private topple() {
    if (!this.down.length || !this.stems) return; const i = this.turn++ % this.down.length, [x, y, dx, dy] = this.down[i], b = this.sim.boat; if (Math.hypot(x - b.x, y - b.y) > SEEN) return;
    this.down.splice(i, 1); let best: Stem | null = null, near = 0.8; for (const q of this.stems(x, y, 1)) { const d = Math.hypot(q.x - x, q.y - y); if (d < near) { near = d; best = q; } } if (best && !best.fell) { best.fell = [dx, dy]; this.stems(x, y, 1); }
  }
  /** What the server should hear along with where she is. Said once. */
  act(me: number): Act | undefined {
    if (!this.on) return; const s = this.sim, hold: Hold[] = (s.police?.claimed ?? []).filter((v) => !v.by && this.recs.has(v.id)).map((v) => [v.id, ...wayOf(v), s.police!.lit(v) ? 1 : 0] as Hold); if (s.astern) hold.push([FETCHED + me, ...wayOf(s.astern.v), 0]);
    const bump = [...this.bumps.values()].map((b) => b.map((q) => Math.round(q * 1000) / 1000) as Bump); this.bumps.clear(); const horn = this.blew; this.blew = false;
    const fell = this.felled.splice(0, FELLS);
    return { ...(fell.length && { fell }), t: Math.round(this.t * 1000) / 1000, ...(bump.length && { bump }), ...(hold.length && { hold: hold.slice(0, HOLDS) }), ...(horn && { horn: 1 as const }), ...(s.ashore && { dry: 1 as const }) };
  }
}
