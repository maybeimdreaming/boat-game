// The world of a room, which runs on the server: the clock, the tide, the weather, everyone else's boats, the drawbridges, the hazards and the patrols.
// Every game in the room follows this one (follow.ts) and only moves its own boat.
import { boatById } from './boats.ts';
import { Bridges } from './bridges.ts';
import type { Crosser } from './bridges.ts';
import { Hazards } from './hazards.ts';
import { Mates } from './mates.ts';
import type { MateState } from './mates.ts';
import { Police } from './police.ts';
import { marinaFleetBoats } from './stations.ts';
import { daylight } from './sun.ts';
import { Traffic, vessel } from './traffic.ts';
import type { Vessel } from './traffic.ts';
import { Weather } from './weather.ts';
import { FETCHED, PACE, ROOM_FLEET, SHARED, hourAt, packBody, phaseNo, reckon, sane, wayOf } from './wire.ts';
import type { Act, Fell, News, Row, State, Way } from './wire.ts';
import { weight } from './gun.ts';
import { Wrecks, batter, breakable } from './wreck.ts';
import { clamp, wrap } from './world.ts';
import type { World } from './world.ts';

/** Seconds of the game in one step. Nothing here needs the fine steps that the player's own hull does. */
const STEP = 1 / 15;
/** The most real seconds made up for at once, when the machine has been busy elsewhere. */
const BEHIND = 0.6;
/** Game seconds for which a player's game keeps hold of a boat without saying anything more. */
const GRIP = 1.5 * PACE;
/** The most that what they say is carried on, to make up for the time it took to arrive. */
const LATE = 0.5 * PACE;
/** Game seconds between one full account of the weather and the next. */
const SKY = 5 * PACE;
/** A knock is only believed from this near, in metres past the end of her. Game time runs fast, and news comes late. */
const REACH = 120;
/** How near a player on wheels has to be to a tree or lamp post to have driven over it, in metres, the most that a room remembers, and the most told at once. */
const BRUSH = 40, FORESTRY = 4000, TOLD = 40;

/** What one game has been told so far. */
export class Ear { /** How many of the fallen trees. */ fell = 0; sent = new Map<number, { way: Way; t: number; state: string }>(); bridges: string[] = []; sky = -1; bolts = 0; started = false }
interface Skipper { state: MateState; dry: boolean; fresh: boolean }

export class OneWorld {
  t = 0; readonly traffic: Traffic; readonly hazards: Hazards; readonly weather: Weather; readonly bridges: Bridges; readonly police = new Police(); readonly wrecks = new Wrecks(); readonly tide: number; readonly world: World;
  private acc = 0; private mates = new Mates(); private skippers = new Map<number, Skipper>(); private tSky = 0; private skyN = 0; private skyAt = -1e9; private skyWas = ''; private roll = 0; private turn = 0;
  /** Who is moving which boat, and until when. */ private held = new Map<Vessel, { id: number; until: number; lit: boolean }>(); private fetched = new Map<number, Vessel>(); /** Who knocked her last. */ private culprit = new WeakMap<Vessel, number>();
  private fallen: Fell[] = []; private gone = new Set<string>(); private parked: readonly Vessel[]; private spots: Vessel[] = [];

  constructor(world: World, seed: number, much = 1) {
    this.world = world; this.traffic = new Traffic(world, seed, much); this.hazards = new Hazards(world, this.traffic, seed, much); this.weather = new Weather(world, seed); this.bridges = new Bridges(world); this.tide = (Math.abs(Math.sin(seed * 12.9898)) * 43758.5453) % 1; this.parked = marinaFleetBoats(world, ROOM_FLEET);
  }
  get hour() { return hourAt(this.t); }
  /** The time just now, between two steps. */
  get now() { return this.t + this.acc; }

  // ---- what the players do ----
  pose(id: number, state: MateState, a: Act | null) {
    const was = this.skippers.get(id), jumped = !was || Math.hypot(was.state.x - state.x, was.state.y - state.y) > 80; this.skippers.set(id, { state: { ...state }, dry: !!a?.dry, fresh: true });
    // Somebody lying where a player has just been put gets out of the way.
    if (jumped) for (const v of this.traffic.list) if (v.dockPhase && v.berth && Math.hypot(v.berth.x - state.x, v.berth.y - state.y) < v.len / 2 + 9) v.dockTimer = Math.min(v.dockTimer ?? 0, 0);
    if (!a) return; if (a.dry) for (const f of a.fell ?? []) { const k = `${Math.round(f[0])},${Math.round(f[1])}`; if (this.fallen.length < FORESTRY && !this.gone.has(k) && Math.hypot(f[0] - state.x, f[1] - state.y) < BRUSH) { this.gone.add(k); this.fallen.push(f); } }
    if (a.horn) this.bridges.horn(state.x, state.y, boatById(state.boat), state.h); for (const b of a.bump ?? []) this.bump(id, state, b); for (const h of a.hold ?? []) this.hold(id, h, clamp(this.t - (a.t ?? this.t), 0, LATE));
  }
  leave(id: number) { this.skippers.delete(id); this.drop(id); for (const [v, h] of this.held) if (h.id === id) this.held.delete(v); }
  private drop(id: number) { const v = this.fetched.get(id), i = v ? this.traffic.list.indexOf(v) : -1; if (i >= 0) this.traffic.list.splice(i, 1); this.fetched.delete(id); }
  /** Up on her wheels. */
  dry(id: number) { return !!this.skippers.get(id)?.dry; }
  /** Rounds from a captain's deck gun (gunnery.ts). `sees` says whether they could have got to her. Gives back where on her they landed, or null if they didn't. */
  shot(id: number, to: number, rounds: number, ahead: number, across: number, sees: (v: Vessel, len: number) => boolean): [number, number] | null {
    const v = this.find(to); if (!v || v.id >= FETCHED || v.own || v.sunk !== undefined || v.dockPhase === 'docked' || !breakable(v) || !sees(v, v.len)) return null;
    const f = clamp(ahead, -v.len / 2, v.len / 2), q = clamp(across, -v.beam / 2, v.beam / 2), s = Math.sin(v.h), c = Math.cos(v.h); batter(v, weight(rounds), v.x + s * f + c * q, v.y + c * f - s * q); if (v.body) this.culprit.set(v, id); return [f, q];
  }
  private find(id: number) { return this.traffic.list.find((v) => wireId(v) === id); }
  private bump(id: number, me: MateState, [to, dx, dy, px, py, j, x, y, halt]: NonNullable<Act['bump']>[number]) {
    const v = this.find(to); if (!v || v.id >= FETCHED || Math.hypot(v.x - me.x, v.y - me.y) > v.len / 2 + REACH) return; const W = this.world;
    if (!this.held.has(v)) {
      if (v.kind !== 'ship' && W.depth(v.x + dx, v.y + dy) > 0.8) { v.x += dx; v.y += dy; }
      if (v.kind !== 'ship') { v.px = (v.px ?? 0) + px; v.py = (v.py ?? 0) + py; const m = Math.hypot(v.px, v.py); if (m > 9) { v.px *= 9 / m; v.py *= 9 / m; } if (halt) v.halt = 40; }
    }
    if (j > 0) { batter(v, j, x, y); if (v.body) this.culprit.set(v, id); }
  }
  private hold(id: number, [to, ...q]: NonNullable<Act['hold']>[number], late: number) {
    const way = q.slice(0, 7) as Way; if (!sane(way)) return; let v = this.find(to);
    if (to === FETCHED + id) { if (!v) { v = vessel({ id: to, kind: 'powerboat', x: way[0], y: way[1], h: 0, spd: 0, vx: 0, vy: 0, len: 9, beam: 3, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false, own: true }); this.traffic.list.push(v); this.fetched.set(id, v); } }
    else if (!v || v.kind !== 'patrol' || v.sunk !== undefined) return;
    const h = this.held.get(v); if (h && h.id !== id && h.until > this.t) return; this.held.set(v, { id, until: this.t + GRIP, lit: q[7] === 1 });
    reckon(way, late, spot); Object.assign(v, { ...spot, h: wrap(spot.h), spd: way[3], turn: way[4], px: 0, py: 0 }); // from where she was when it was sent to where she is now
  }

  // ---- time ----
  /** Moves everything on by so many real seconds. */
  advance(real: number) {
    this.acc += Math.min(BEHIND, Math.max(0, real)) * PACE; if (this.acc < STEP) return;
    this.mates.clock.t = this.t; this.mates.sync([...this.skippers.values()].map((s) => s.state)); this.spots = this.mates.list.filter((v) => !v.mate.lost); while (this.acc >= STEP) { this.acc -= STEP; this.step(STEP); }
  }
  private step(dt: number) {
    this.t += dt; const all = this.spots, light = daylight(this.hour);
    // Between one report and the next, players are taken to carry on as they were.
    this.mates.step(dt);
    for (const [v, h] of this.held) { if (h.until > this.t) { v.x += v.vx * dt; v.y += v.vy * dt; v.h += (v.turn ?? 0) * dt; } else { this.held.delete(v); if (v.id >= FETCHED) this.drop(v.id - FETCHED); } }
    if ((this.tSky -= dt) <= 0) { this.tSky += 0.2; const at = all.length ? all[this.turn++ % all.length] : this.world.meta.places[0]; this.weather.step(0.2, at.x, at.y, all); }
    const boats: Crosser[] = this.mates.list.filter((v) => !v.mate.lost).map((v) => ({ x: v.x, y: v.y, vx: v.vx, vy: v.vy, spec: v.mate.spec, tied: v.mate.tied, ashore: !!this.skippers.get(v.mate.id)?.dry })), list = this.traffic.list;
    this.bridges.run(dt, boats, list, () => {}); this.traffic.step(dt, all, [...this.parked, ...all]); this.hazards.step(dt, all, light);
    this.police.rounds({ world: this.world, traffic: this.traffic, t: this.t, stats: { collisions: 0 } }, all, dt, (u) => this.held.has(u)); this.wrecks.step(this.traffic, this.hazards, all, light, dt, () => {});
  }

  // ---- what they hear of it ----
  /** What has changed for one player since the last time. `me` is their number, or 0 for nobody in particular. */
  news(ear: Ear, me = 0): News {
    const out: News = { t: Math.round(this.t * 1000) / 1000 }, first = !ear.started, at = this.mates.find(me) ?? this.skippers.get(me)?.state, rows: Row[] = [], gone: number[] = [], live = new Set<number>(); if (first) { ear.started = true; out.all = { tide: this.tide }; }
    const n = this.roll++;
    for (const v of this.traffic.list) {
      if (v.x > 1e6) continue; const id = wireId(v); if (id === FETCHED + me) continue; live.add(id); const was = ear.sent.get(id), d = at ? Math.hypot(v.x - at.x, v.y - at.y) : 3000; if (was && d > 1500 && (n + v.id) % 5) continue; // far off, now and then will do
      const s = this.stateOf(v), state = s ? JSON.stringify(s) : ''; if (s && v.sunk !== undefined) s.sunk = Math.round(v.sunk * 10) / 10; if (was && was.state === state) {
        reckon(was.way, this.t - was.t, spot); const mine = this.held.get(v)?.id === me && me > 0; // her own game knows best where she is
        if (mine || (Math.hypot(spot.x - v.x, spot.y - v.y) < Math.max(0.15, d * 0.0015) && Math.abs(Math.sin((spot.h - v.h) / 2)) < 0.012 + d * 1e-5)) { if (mine) { was.way = wayOf(v); was.t = this.t; } continue; }
      }
      const way = wayOf(v); if (!was) rows.push([id, ...way, s ?? 0, { k: v.kind, l: v.len, b: v.beam, c: Math.round(v.cruise * 100) / 100, ...(v.name && { n: v.name }) }]); else if (was.state !== state) rows.push([id, ...way, s ?? 0]); else rows.push([id, ...way]);
      ear.sent.set(id, { way, t: this.t, state });
    }
    for (const id of ear.sent.keys()) if (!live.has(id)) { gone.push(id); ear.sent.delete(id); }
    if (rows.length) out.v = rows; if (gone.length) out.gone = gone;
    const bridges = this.bridges.list.length ? this.bridges.save() : []; bridges.forEach((q, i) => { const key = `${q[0]}${q[3]}`; if (ear.bridges[i] === key) return; ear.bridges[i] = key; (out.b ??= []).push([i, ...q]); });
    this.look(); if (ear.sky !== this.skyN) { ear.sky = this.skyN; out.sky = this.sky; } if (ear.bolts !== this.weather.flashes) { if (!first) out.bolt = 1; ear.bolts = this.weather.flashes; }
    if (ear.fell < this.fallen.length) { out.fell = this.fallen.slice(ear.fell, ear.fell + TOLD); ear.fell += out.fell.length; } return out;
  }
  private sky = null as unknown as NonNullable<News['sky']>;
  private look() { const w = this.weather, key = `${w.pattern}${w.cells.length}`; if (key === this.skyWas && this.t - this.skyAt < SKY) return; this.skyWas = key; this.skyAt = this.t; this.skyN++; this.sky = w.share(); }
  /** For telling whether anything has changed, so the seconds since she went under are left at 1: every game counts them by itself. */
  private stateOf(v: Vessel): State | null {
    const h = this.held.get(v); if (!h && !v.body && !(v.dockPhase && v.berth) && v.sunk === undefined) return null; const by = this.culprit.get(v);
    return { ...(v.dockPhase && v.berth && { dock: [phaseNo(v.dockPhase), Math.round(v.berth.x * 100) / 100, Math.round(v.berth.y * 100) / 100] as [number, number, number] }), ...(v.body && { body: packBody(v.body) }), ...(v.sunk !== undefined && { sunk: 1, ...(by !== undefined && { by }) }), ...(h && { held: h.id, ...(h.lit && { lit: 1 as const }) }) };
  }
}
const spot = { x: 0, y: 0, h: 0, vx: 0, vy: 0 };
const wireId = (v: Vessel) => (v.id >= FETCHED ? v.id : v.id + SHARED);
