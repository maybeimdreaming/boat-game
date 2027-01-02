// Fixed-step simulation tying the world, boat, traffic and autopilot together. Deterministic for a given seed.
import { World, clamp, segDist, wrap } from './world.ts';
import type { Seg } from './world.ts';
import type { Place } from './world.ts';
import { boatById } from './boats.ts';
import type { BoatId, BoatSpec } from './boats.ts';
import type { Garage } from './upgrades.ts';
import { boatScales, helmShare, idle, newBoat, stepBoat, surgeDrag, waveHeight } from './physics.ts';
import type { Boat, Controls, Env, Extra } from './physics.ts';
import { hullOf, hullToDisc, hullToHull, hullToLine, outline, reachOf, solidsNear } from './contact.ts';
import { clock, spent } from './spent.ts';
import { berthAt, marinaFleetBoats, marinaPilings, nearestMarina, stationAt, stations } from './stations.ts';
import type { Shape, Touch } from './contact.ts';
import { BREACH, crippled, leak, list, mend, rudderLeft, safeKn, sound, strike, thrustLeft, zoneAt } from './damage.ts';
import type { Body, FailKind, Failure, Zone } from './damage.ts';
import { Traffic, label, rng } from './traffic.ts';
import type { Kind, Vessel } from './traffic.ts';
import type { Police } from './police.ts';
import { Bridges } from './bridges.ts';
import { Weather, gusty, skyKn } from './weather.ts';
import { Flotsam, raftsOf } from './flotsam.ts';
import { Wrecks, batter, under } from './wreck.ts';
import { ROOM_FLEET } from './wire.ts';
import type { Follow } from './follow.ts';
import { riddle } from './gun.ts';
import { Hazards, fouls, person } from './hazards.ts';
import { Eyes } from './cameras.ts';
import { Autopilot, KN, MPH, PROFILES, hullPoints, zoneLimit } from './autopilot.ts';
import type { Goal, Host, PlanFn } from './autopilot.ts';
import { HAUL, anchorSpot, haul, tieSpot } from './moor.ts';
import { dockside, toBerth } from './pace.ts';
import { berthOccupied, findAnchorSpot, findOpenBerths } from './berths.ts';
import type { Berth } from './berths.ts';
import { FAST, bump, heft, shove } from './bump.ts';
import { ACCIDENT_J, BLAME, Mates, clash } from './mates.ts';
import type { Blow, MateBoat, MateState } from './mates.ts';
import { STEP, feel, rideOf, roll, shallow, stowed, wheelAt } from './shore.ts';
import { clearWay } from './roadpilot.ts';
import type { RoadRoute } from './roadpilot.ts';
import type { Shore, Wheels } from './shore.ts';
import { BUOY, FALL, Jump, ROCK, glide, mastOf, roofsOf, topOf } from './jump.ts';

/** `hit` comes with a collision: which side, what it cost the hull, and how fast they closed. */
export interface SimEvent { t: number; type: string; msg: string; hit?: { zone: Zone; cost: number; kn: number; x: number; y: number } }
export interface SimOpts { seed?: number; density?: number; tide?: number; wind?: number; /** Weather that changes as you go. Without it the wind stays as it starts. */ weather?: boolean; /** Swimmers, crab pots, races, tows and the like: 1 for the usual amount, 0 for none. */ hazards?: number; /** Playable boat type. Defaults to 'yacht'. */ boat?: BoatId; plan: PlanFn }
export const DT = 1 / 30;
/** The quickest she turns by hand, in radians for each second the player sees, and how long the wheel takes to go right over. */
const TURN = 1.15, WHEEL = 0.28;
/** Metres of tow line. */
export const TOWLINE = 30;
const BREACH_SAFE = 0.45; // scraping alone never opens her up
/** What a boat weighs, for sharing out a blow. Tonnes would be kinder to read, but everything here is in kilograms. */
const WEIGHT: Record<Kind, number> = { ferry: 190_000, ship: 60_000_000, sailboat: 5500, powerboat: 3200, kayak: 130, whale: 28_000, log: 850, moored: 6500, patrol: 5200, swimmer: 80, pot: 18, container: 11_000, dredger: 2_400_000, tug: 420_000, barge: 2_800_000, towline: 60_000, jetski: 430, mark: 90 };

export class Sim implements Host {
  readonly world: World; readonly boat: Boat; spec: BoatSpec; private baseSpec: BoatSpec; garage: Garage | null = null; readonly traffic: Traffic; readonly eyes = new Eyes(); readonly bridges: Bridges; readonly weather: Weather | null; readonly hazards: Hazards | null; /** Seconds until a line round the propeller is cut away. */ fouled = 0; readonly ap: Autopilot; readonly plan: PlanFn;
  t = 0; events: SimEvent[] = []; /** How many of the oldest events have been let go, so whoever reads them in turn can tell where the list now starts. */ dropped = 0; moored: Berth | null = null; anchor: { x: number; y: number; horiz: number; depth: number } | null = null;
  /** Seconds of the sim that pass in each second of play. The game sets it (see pace.ts); 1 is true to life. The waves and the player's own hands keep to real time. */ pace = 1; /** The clock the waves run on. */ swell = 0; private wheel = 0;
  manual: Controls = idle(); charge = 1; streak = 0;
  stats = { distance: 0, selfDriven: 0, interventions: 0, collisions: 0, groundings: 0, failures: 0, minSep: Infinity, minSepKind: '' };
  /** The state of the boat, and why the trip is over once it is. */
  body: Body = sound(); over: Failure | null = null; aground = 0;
  /** How much blows hurt and batteries matter: 1 realistic, less is kinder, 0 switches damage and failures off. */
  harm = 1;
  /** What the dock gives while tied up: how far it charges and mends, and whether at full speed. Everything, unless someone is counting money. */
  shore = { charge: 1, fast: true, mend: 1, quick: true, marina: false };
  /** Multiplies what a knock does to her. */
  tough = 1;
  /** What share of the usual power she uses. */
  drain = 1;
  /** True when Patrol Radar & Stealth Suite is actively holding FSD to the legal speed limit past nearby patrol boats. */
  patrolDuck = false;
  /** A stranded boat somebody has asked her to fetch, and whether she is on the line. */
  astern: { v: Vessel; hooked: boolean } | null = null;
  /** The land as somewhere to drive, while she is allowed up on it. Null in the normal game, when dry land stops her. */
  coast: Shore | null = null;
  /** Leaping out of the water, for whoever has found out how. */
  readonly jump = new Jump();
  /** Her wheels, when she has them. */
  wheels: Wheels = stowed();
  private feet = { z: [0, 0, 0, 0], paved: 0 }; /** The last place she was properly afloat: where a saved trip carries on, and where she goes if the wheels are taken away. */ private wetAt: [x: number, y: number, h: number] | null = null; private tWet = 0;
  /** Off while the self-driving is not paid for. */
  selfDriving = true;
  /** The harbor patrol, when there is one. */
  police: Police | null = null;
  /** Other boats that are damaged, sinking or gone. */
  readonly wrecks = new Wrecks();
  /** Life rafts and debris where they went down. Only for show. */
  readonly flotsam = new Flotsam();
  /** Other players in the same room. */
  readonly mates = new Mates();
  /** The room's world, while she is in one. The server moves everything in it but her. */
  shared: Follow | null = null;
  /** The last player whose boat did her harm, until something else does or she is mended. */
  hurtBy = ''; private hurtFault = false;
  /** The berth she is being pulled in to on her lines, after the skipper has thrown them. */
  tying: Berth | null = null;
  home: Berth | null = null; private stuckT = 0; private flatT = 0; private warned = 1; private sideT = 0; private diverted = false; private why = ''; /** What the cause did to her, in the words of the card at the end. */ private how = 'hitting'; private get cause() { return this.why; } private set cause(v) { this.why = v; this.how = 'hitting'; } private tWatch = 0; private saveKn = 99; private wasKn = 99; private wetSaid = 0; private vhfHornT = 0; private aisWarnT = 0;
  tide: number; wind: number; private windDir: number; private _env: Env = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea: 1 }; private tEnv = 0; private hitAt = -99; private groundAt = -99;
  private readonly allVesselsBuf: Vessel[] = [];

  constructor(world: World, o: SimOpts) {
    this.world = world; this.baseSpec = this.spec = boatById(o.boat); this.weather = o.weather ? new Weather(world, o.seed ?? 1) : null; this.bridges = new Bridges(world); this.bridges.sync(this.spec); this.plan = o.plan; const seed = o.seed ?? 1, R = rng(seed * 77 + 5);
    this.traffic = new Traffic(world, seed, o.density ?? 1); this.hazards = o.hazards ? new Hazards(world, this.traffic, seed, o.hazards) : null; this.tide = o.tide ?? R(); this.wind = o.wind ?? 4 + R() * 5; this.windDir = (world.meta.climate?.dir ?? 1.4) + (R() - 0.5) * 0.6; // blowing toward the east, as it mostly does
    this.boat = newBoat(0, 0, 0); this._env.shelter = (x, y) => world.shelter(x, y); this._env.wake = (x, y) => this.wakeAt(x, y); this.ap = new Autopilot(this); this.updateEnv();
  }
  /** Switches the active boat type (used by the start screen and docked switcher). */
  setBoat(id: BoatId) { this.baseSpec = boatById(id); this.refreshSpec(); }
  /** Attaches the persistent upgrade garage and applies current upgrade levels to the active boat spec. */
  setGarage(g: Garage | null) { this.garage = g; this.refreshSpec(); }
  /** Recomputes effective BoatSpec after an upgrade install or boat switch. */
  refreshSpec() { this.spec = this.garage ? this.garage.tune(this.baseSpec) : this.baseSpec; this.bridges.sync(this.spec); }
  private get bowArm() { return this.spec.id === 'yacht' ? 5.5 : this.spec.length * 0.44; }
  /** Seconds for a full 0 -> 100% charge at the dock, proportional to battery size (2× faster at full-service marinas). */
  chargeSeconds(fast: boolean) {
    const base = (fast ? 420 : 1500) * (this.spec.packKwh === 240 ? 1 : this.spec.packKwh / 240);
    return fast && this.shore.marina ? base * 0.5 : base;
  }

  env() { return this._env; }
  private wakers: Vessel[] = [];
  /** The two arms of waves trailing behind passing vessels, which rock the boat as she crosses them. */
  private wakeAt(x: number, y: number): number {
    let z = 0; for (const v of this.wakers) {
      const s = Math.hypot(v.vx, v.vy); if (s < 0.5) continue; // stopped, or taken off the water, since the list was made
      const hx = v.vx / s, hy = v.vy / s, back = v.len * 0.4 - (x - v.x) * hx - (y - v.y) * hy, side = Math.abs((x - v.x) * hy - (y - v.y) * hx); if (back < 4 || back > 520) continue;
      const off = (side - v.beam / 2 - 0.3536 * back) / (4 + 0.09 * back); if (Math.abs(off) > 2.5) continue; const k = (9.81 * 1.5) / (s * s);
      z += Math.min(0.55, v.beam * 0.045) * Math.min(1, s / 7) * Math.cbrt(30 / (30 + back)) * Math.exp(-off * off) * Math.sin(k * (back * 0.8165 + side * 0.5774));
    } return z;
  }
  /** What the tide and the gusts go by: her own time, or the room's. */
  private get clock() { return this.shared?.t ?? this.t; }
  private updateEnv() {
    const phase = Math.sin(this.tide * 2 * Math.PI + (this.clock * 2 * Math.PI) / 44_712), [cx, cy] = this.world.peakCurrent(this.boat.x, this.boat.y), gust = 1 + 0.18 * Math.sin(this.clock * 0.31) + 0.1 * Math.sin(this.clock * 0.83 + 1);
    const w = this.wind * gust, e = this._env; e.cx = cx * phase; e.cy = cy * phase; e.wx = Math.sin(this.windDir) * w; e.wy = Math.cos(this.windDir) * w; e.t = this.swell; e.run = 1 / this.pace;
    e.sea = clamp(this.wind / 8, 0.3, 1.4); // shelter() then calms it near shore
    if (this.weather) { const l = this.weather.here; [e.wx, e.wy] = gusty(l.wx, l.wy, this.clock, l.squall); e.sea = l.sea; this.wind = Math.hypot(l.wx, l.wy); this.eyes.sight = l.sight; if (this.police) this.police.haze = clamp(l.sight / 1400, 0.12, 1); }
    this.wakers = this.traffic.list.filter((v) => Math.hypot(v.vx, v.vy) > 3 && Math.hypot(v.x - this.boat.x, v.y - this.boat.y) < 600); for (const v of this.mates.list) if (v.spd > 3 && v.mate.z < 1 && !v.mate.lost && Math.hypot(v.x - this.boat.x, v.y - this.boat.y) < 600) this.wakers.push(v);
  }

  emit(type: string, msg: string, hit?: SimEvent['hit']) { this.events.push(hit ? { t: this.t, type, msg, hit } : { t: this.t, type, msg }); if (this.events.length > 200) this.dropped += this.events.splice(0, 100).length; }
  secureLines(b: Berth) { this.moored = this.home = b; this.anchor = null; this.wheels = stowed(); const o = this.boat; o.vx = o.vy = o.r = 0; }
  /** One long blast, which is how a drawbridge is asked to open. Returns true if one heard it. */
  horn(): boolean { this.shared?.horn(); const b = this.bridges.horn(this.boat.x, this.boat.y, this.spec, this.boat.h); this.emit('horn', !b ? '' : b.d.every && b.state === 'shut' ? `${b.d.n} keeps a timetable` : b.d.n); return !!b; }
  castOff() { this.moored = null; }
  /** Up on her wheels, or in the air above them. */
  get ashore() { return this.wheels.on; }
  /** Clear of the water altogether: on her wheels, or in a jump. */
  get lifted() { return this.wheels.on || this.jump.up; }
  /** How high the camera behind her goes with her when she is at `z`. In a jump it only goes half the way, so that the eye sees how high she is. */
  perch(z: number) { const { up, base } = this.jump; return up ? Math.max(0, base + (z - base) * 0.5) : this.ashore ? Math.max(0, z) : 0; }
  /** Where a trip should carry on from: here, or where she left the water. */
  get afloatAt(): [x: number, y: number, h: number] { const b = this.boat; return this.jump.up && this.jump.from ? this.jump.from : this.ashore && this.wetAt ? this.wetAt : [b.x, b.y, b.h]; }
  /** Gives her wheels, or takes them away and puts her back in the water. True if she had to be moved. */
  setLand(s: Shore | null): boolean { if (!s && this.ap.driver) { if (this.ap.engaged) this.disengage(); this.ap.setGoal(null); } this.coast = s; return !s && this.relaunch(); }
  /** Back in the water where she left it. */
  relaunch(): boolean {
    const was = this.ashore; this.jump.stop(); this.wheels = stowed(); if (this.ap.driver) { this.ap.disengage(); this.ap.setGoal(null); } if (!was) return false;
    if (this.wetAt) { Object.assign(this.boat, newBoat(...this.wetAt)); this.updateEnv(); } else { const b = this.home ?? this.nearestDock()?.berth; if (b) this.startAtBerth(b); } this.manual = idle(); return true;
  }
  setTow(v: Vessel) { this.dropTow(); this.traffic.list.push(v); this.astern = { v, hooked: false }; }
  dropTow() { const v = this.astern?.v, l = this.traffic.list, i = v ? l.indexOf(v) : -1; if (i >= 0) l.splice(i, 1); this.astern = null; }
  /** What she can pull with a boat behind her, and how fast the self-driving will take it. */
  get towing() { return !!this.astern?.hooked; }
  private get towPull() { return !this.towing ? 1 : this.baseSpec.id === 'launch' ? 0.92 : 0.7; }
  private get towKn() { return !this.towing ? 99 : this.baseSpec.id === 'launch' ? 14 : 10; }
  /** The boat on the line follows once it is taut, and stops when it goes slack. */
  private trail(dt: number) {
    const t = this.astern; if (!t) return; const v = t.v, dx = this.boat.x - v.x, dy = this.boat.y - v.y, d = Math.hypot(dx, dy) || 1, s = t.hooked ? clamp((d - TOWLINE) * 0.6, 0, 14) : 0;
    v.vx = (dx / d) * s; v.vy = (dy / d) * s; v.spd = s; v.x += v.vx * dt; v.y += v.vy * dt; if (s > 0.3) v.h = (v.h + clamp(wrap(Math.atan2(dx, dy) - v.h), -0.6 * dt, 0.6 * dt) + 2 * Math.PI) % (2 * Math.PI);
  }
  /** Non-active fleet vessels moored outside every Full-Service Marina (shared with 3D marina visuals). */
  parkedFleet(): readonly Vessel[] { return marinaFleetBoats(this.world, this.shared ? ROOM_FLEET : this.spec.id); }
  /** All other vessels that can occupy berths or be seen by FSD cameras (live traffic + moored marina fleet). */
  berthBlockers(): readonly Vessel[] {
    const out = this.allVesselsBuf;
    let n = 0;
    for (const v of this.traffic.list) if (!this.towing || v !== this.astern!.v) out[n++] = v; // what follows on a line is not in the way
    for (const v of this.parkedFleet()) out[n++] = v;
    for (const v of this.mates.list) if (!v.mate.lost) out[n++] = v;
    out.length = n; return out;
  }
  /** True when another vessel (NPC, moored boat, or parked marina fleet boat) occupies or has reserved `b`. */
  isBerthOccupied(b: Berth): boolean { return berthOccupied(b, this.berthBlockers(), this.spec); }
  /** Nearest open alternative berth near `b` at the same pier/harbor, or null if every slip is currently taken. */
  altBerth(b: Berth): Berth | null {
    const open = findOpenBerths(this.world, b.x, b.y, 260, 4, this.berthBlockers(), this.spec);
    return open.find((cand) => Math.hypot(cand.x - b.x, cand.y - b.y) > 4) ?? open[0] ?? null;
  }
  /** Where she could tie up by hand from here, or null. */
  tieSpot(): Berth | null { return this.over || this.jump.up || this.ashore || this.police?.holding || this.moored || this.ap.engaged || this.tying ? null : tieSpot(this.world, this.boat, this.berthBlockers(), this.spec); }
  /** Throws the lines. They pull her in over the next few seconds. */
  tieUp(): boolean { const b = this.tieSpot(); if (!b) return false; this.anchor = null; this.manual = idle(); this.tying = b; this.emit('info', 'Lines ashore'); return true; }
  /** How she would lie to her anchor here, or null where it would not hold. */
  anchorSpot(): { depth: number; horiz: number } | null { return this.over || this.jump.up || this.ashore || this.police?.holding || this.moored || this.anchor || this.ap.engaged || this.tying ? null : anchorSpot(this.world, this.boat, this.spec); }
  anchorHere(): boolean { const a = this.anchorSpot(); if (!a) return false; this.dropAnchor(a.depth, a.horiz); this.emit('info', `Anchor down in ${a.depth.toFixed(0)} m`); return true; }
  dropAnchor(depth: number, horiz: number) { const b = this.boat, arm = this.bowArm; this.anchor = { x: b.x + Math.sin(b.h) * arm, y: b.y + Math.cos(b.h) * arm, horiz, depth }; }
  weighAnchor() { this.anchor = null; }

  startAtBerth(b: Berth) { this.jump.stop(); Object.assign(this.boat, newBoat(b.x, b.y, (b.h + 2 * Math.PI) % (2 * Math.PI))); this.mates.ghost(); this.moored = this.home = b; this.anchor = this.tying = null; this.wheels = stowed(); this.updateEnv(); }

  /** Turns a tapped point or a named place into something the boat can do: dock, anchor or hold. */
  resolve(x: number, y: number, name = '', prefer: Place['mode'] | null = null, radius = 450): Goal | null {
    const w = this.world, water = w.depth(x, y) > 1.5;
    if (prefer !== 'anchor') {
      const b = berthAt(w, x, y, prefer === 'dock' ? radius : water ? 45 : 300, this.berthBlockers(), this.spec);
      if (b) return { mode: 'dock', name: name || this.nameNear(b.x, b.y, 'dock'), berth: b, x: b.x, y: b.y };
    }
    const spot = findAnchorSpot(w, this.traffic, x, y, prefer === 'anchor' ? 600 : 90, this.spec);
    if (spot) return { mode: 'anchor', name: name || this.nameNear(spot.x, spot.y, 'anchor'), spot, x: spot.x, y: spot.y };
    if (w.reachable(x, y) && w.clearance(x, y) >= 30) return { mode: 'hold', name: name || this.nameNear(x, y, 'hold'), x, y };
    const far = findAnchorSpot(w, this.traffic, x, y, 900, this.spec);
    return far && { mode: 'anchor', name: name || this.nameNear(far.x, far.y, 'anchor'), spot: far, x: far.x, y: far.y };
  }
  private nameNear(x: number, y: number, kind: string): string {
    let best = '', d = kind === 'dock' ? 600 : 900;
    for (const p of [...this.world.meta.places, ...this.world.meta.labels.filter((l) => l.k === 'water' || kind === 'dock')]) { const q = Math.hypot(p.x - x, p.y - y); if (q < d && p.n !== this.world.meta.name) { d = q; best = p.n; } }
    return best || 'Dropped pin';
  }
  setDestination(g: Goal | null) {
    this.diverted = false; this.saveKn = 99; if (g && this.ashore && !(g.mode === 'hold' && g.road)) { const r = this.byRoad(g.x, g.y, g.name, g.mode); if (!r) { if (this.ap.engaged) this.disengage('No way there by road'); this.ap.setGoal(null); return; } g = r; } this.ap.setGoal(g);
  }
  /** The way by road to wherever is nearest to a point, for when she is on her wheels. */
  byRoad(x: number, y: number, name = '', mode: Goal['mode'] = 'hold'): Goal | null {
    const land = this.coast, b = this.boat; if (!land || !this.ashore) return null; const route = land.roadmap.route(b.x, b.y, b.h, b.heave - rideOf(this.spec), [x, y], this.spec, (px, py) => clearWay(land, b.x, b.y, px, py, this.spec.beam / 2 + 0.8)); if (!route) return null;
    const [ex, ey] = route.path.at(route.path.length); return { mode: 'hold', name: name || route.names[route.names.length - 1]?.n || 'Dropped pin', x: ex, y: ey, road: { route, to: [x, y, mode] } };
  }
  /** Somewhere to go, by water or by road, whichever she can use from here. */
  reachable(x: number, y: number, name = '', prefer: Place['mode'] | null = null): Goal | null { return this.ashore ? this.byRoad(x, y, name, prefer ?? 'hold') : this.resolve(x, y, name, prefer); }
  engage(): boolean {
    this.tying = null; if (this.over || this.ap.engaged || this.police?.holding) return false; if (this.jump.up) { this.emit('wait', 'Wait until she is down'); return false; }
    if (!this.ap.goal) { if (!this.selfDriving) { this.emit('unpaid', 'Self-driving is not paid for'); return false; } const g = this.somewhere(); if (!g) { this.emit('wait', this.ashore ? 'No road near enough. Drive her to one first' : 'Nowhere to go from here'); return false; } this.ap.setGoal(g); const ok = this.setOff(); if (!ok) this.ap.setGoal(null); return ok; }
    return this.setOff();
  }
  private setOff(): boolean {
    if (!this.ap.goal) return false; { /* a way worked out on the water is no good on land, or the other way round, or from somewhere else */ const g = this.ap.goal, r = g.mode === 'hold' ? g.road : undefined; if (g.mode === 'hold' && g.roam) { /* worked out just now, from here */ } else if (this.ashore) { const n = this.byRoad(...(r ? r.to : [g.x, g.y] as const).slice(0, 2) as [number, number], g.name, r ? r.to[2] : g.mode); if (!n) { this.emit('wait', this.wheels.air ? 'Wait until she is down' : 'No road near enough. Drive her to one first'); return false; } this.ap.setGoal(n); } else if (r) { const n = this.resolve(r.to[0], r.to[1], g.name, r.to[2] === 'hold' ? null : r.to[2]); if (!n) { this.emit('wait', 'No way there by water'); return false; } this.ap.setGoal(n); } } if (!this.selfDriving) { this.emit('unpaid', 'Self-driving is not paid for'); return false; }
    if (this.moored && this.harm) {
      const g = this.ap.goal, d = this.ap.path ? this.ap.path.length : Math.hypot(g.x - this.boat.x, g.y - this.boat.y) * 1.25; if (this.chargeFor(d, 8) > this.charge - 0.05) { this.emit('wait', `Charge to ${Math.min(100, Math.ceil(this.chargeFor(d, 8) * 100 + 6))}% ${g.mode === 'hold' && g.roam ? 'before setting out' : `to reach ${g.name}`}`); return false; }
      if (crippled(this.body) && this.shore.mend) { this.emit('wait', 'Too damaged to leave. Repairs are under way'); return false; }
      if (this.body.water > 0.03 || [this.body.bow, this.body.port, this.body.starboard, this.body.stern].some((v) => v > BREACH)) { this.emit('wait', 'Still plugging the hole and pumping her out'); return false; }
      if (this.body.motors <= 0) { this.emit('wait', 'Motors out. She needs a tow'); return false; }
      if (crippled(this.body) && !(g.mode === 'dock' && stationAt(this.world, g.x, g.y)?.marina)) { this.emit('wait', `Too damaged for anything but a marina. ${nearestMarina(this.world, this.boat.x, this.boat.y)?.name ?? 'The nearest'} can mend her`); return false; }
    }
    const m = this.moored, a = !!this.anchor; this.manual = idle();
    const ok = this.ap.engage(m, a); if (ok) this.emit('engage', 'Self-driving on'); return ok;
  }
  // ---- nowhere to go ----
  /** Off she goes with no destination, dropping the one she had. */
  roam(): boolean { if (!this.ap.engaged) { this.ap.setGoal(null); return this.engage(); } const g = this.somewhere(); if (g) this.ap.setGoal(g); else this.emit('wait', 'Nowhere to go from here'); return !!g; }
  private tRoam = 0; private seen: [number, number][] = []; private luck = 11;
  private roll() { return (this.luck = (this.luck * 48271) % 2147483647) / 2147483647; }
  /** With no destination: along the roads if she is on her wheels, or else out over the water. She stays on whichever she is on. */
  private somewhere(): Goal | null {
    const b = this.boat, roam = { last: false }, land = this.coast; if (this.ashore) return land ? this.along(land.roadmap.roam(b.x, b.y, b.h, b.heave - rideOf(this.spec), this.spec, null, (x, y) => clearWay(land, b.x, b.y, x, y, this.spec.beam / 2 + 0.8))) : null;
    const w = this.world, m = this.moored, x0 = m ? m.x + m.ox * m.off : b.x, y0 = m ? m.y + m.oy * m.off : b.y, h = m ? Math.atan2(m.ox, m.oy) : b.h; let best: [number, number] | null = null, top = -Infinity;
    for (let i = 0; i < 160 && (i < 60 || !best); i++) {
      const wide = i < 30 ? 1.2 : i < 60 ? 2.2 : Math.PI, turn = (this.roll() * 2 - 1) * wide, far = i < 60 ? 1500 + this.roll() * 3000 : 600 + this.roll() * 6000, x = x0 + Math.sin(h + turn) * far, y = y0 + Math.cos(h + turn) * far; if (Math.abs(x) > w.halfX - 500 || Math.abs(y) > w.halfY - 500 || w.clearance(x, y) < (i < 100 ? 70 : 35) || w.depth(x, y) < this.spec.draft + 2 || !w.reachable(x, y)) continue;
      let shut = 0; const n = Math.ceil(far / 60); for (let k = 1; k < n; k++) if (w.clearance(x0 + ((x - x0) * k) / n, y0 + ((y - y0) * k) / n) < 25) shut++; const old = this.seen.reduce((s, [u, v]) => s + Math.max(0, 1 - Math.hypot(u - x, v - y) / 1800), 0), good = this.roll() * 0.6 - (shut / n) * 3 - Math.abs(turn) * 0.35 - old; if (good > top) { top = good; best = [x, y]; }
    }
    if (!best) return null; this.seen.push(best); if (this.seen.length > 12) this.seen.shift(); return { mode: 'hold', name: 'No destination', x: best[0], y: best[1], roam };
  }
  private along(route: RoadRoute | null): Goal | null { if (!route) return null; const [x, y] = route.path.at(route.path.length); return { mode: 'hold', name: 'No destination', x, y, roam: { last: false }, road: { route, to: [x, y, 'hold'] } }; }
  /** She has come to the end of a road with nowhere to go: back the other way. */
  onward(): boolean { const g = this.ashore ? this.somewhere() : null; if (g) this.ap.setGoal(g); return !!g; }
  /** Nobody is paying for any more driving: she finds somewhere to stop. */
  wrapUp() { const g = this.ap.goal; if (g?.mode !== 'hold' || !g.roam || g.roam.last) return; if (this.ashore) { g.roam.last = true; return; } const n = this.nearestDock(); if (n) { this.ap.setGoal(n); this.emit('divert', `Heading for ${n.name}`); } else g.roam.last = true; }
  /** Finds her the next stretch before she gets to the end of this one. */
  private wander(dt: number) {
    const ap = this.ap, g = ap.goal; if (g?.mode !== 'hold' || !g.roam || g.roam.last || (this.tRoam -= dt) > 0) return; this.tRoam = 0.5; const b = this.boat;
    if (ap.driver) {
      if (ap.remaining > 900 || !this.coast) return; const route = ap.driver.route, q = route.legs.find((l) => ap.s < l.to); if (!q || ap.s < q.from + 12 || ap.s > q.to - 40 || Math.abs(ap.path!.project(b.x, b.y, ap.s)[1]) > 1.5) return; // not in the middle of a corner
      const n = this.along(this.coast.roadmap.roam(b.x, b.y, b.h, b.heave - rideOf(this.spec), this.spec, { route, s: ap.s })); this.tRoam = 4; if (n?.mode === 'hold' && n.road!.route.path.length > ap.remaining + 100) ap.setGoal(n); return;
    }
    if (ap.phase === 'hold') { const n = this.somewhere(); this.tRoam = 5; if (n) ap.setGoal(n); return; }
    if (ap.phase !== 'cruise' || !ap.path) return; const dock = this.harm ? this.closest() : null;
    if (dock && (crippled(this.body) || this.chargeFor(Math.hypot(dock.x - b.x, dock.y - b.y) * 1.6 + 1500, Math.min(ap.cruiseKn, 15)) > this.charge - 0.08)) { const n = crippled(this.body) ? this.nearestYard() ?? this.nearestDock() : this.nearestDock(); this.tRoam = 5; if (n) { ap.setGoal(n); this.emit('divert', `${crippled(this.body) ? 'Damaged' : 'The battery is getting low'}. Heading for ${n.name}`); } return; }
    if (ap.remaining < 700) { const n = this.somewhere(); this.tRoam = 4; if (n) ap.follow(n); }
  }
  private closest() { const b = this.boat; let d = Infinity, best: Place | null = null; for (const p of this.world.meta.places) { const q = Math.hypot(p.x - b.x, p.y - b.y); if (p.mode === 'dock' && q < d) { d = q; best = p; } } return best; }

  disengage(why = 'You took over') { if (!this.ap.engaged) return; this.ap.disengage(); this.stats.interventions++; this.streak = 0; this.emit('disengage', why); }

  step() {
    const dt = DT, b = this.boat, hurt = this.body; this.t += dt; this.swell += dt / this.pace; if (this.fouled > 0 && (this.fouled -= dt) <= 0) { this.fouled = 0; this.emit('info', 'Propeller clear'); }
    if ((this.tEnv -= dt) <= 0) { this.tEnv = 0.2; const news = this.weather?.step(0.2, b.x, b.y); if (news) this.emit('weather', news); this.updateEnv(); } if (this.mates.on) { this.mates.env = this._env; this.mates.step(dt); } const S = this.shared; if (S) { S.step(dt); this.swell = S.t / this.pace; } this._env.t = this.swell;
    if (!S) this.bridges.step(this, dt); this.trail(dt);
    const fleet = this.parkedFleet();
    const playerBerth = this.moored ?? this.tying ?? (this.ap.goal?.mode === 'dock' ? this.ap.goal.berth : null);
    if (!S) { this.traffic.step(dt, b, fleet, playerBerth); this.hazards?.step(dt, b, this.eyes.light); } this.police?.step(this, dt);
    if (!S) this.wrecks.step(this.traffic, this.hazards, b, this.eyes.light, dt, (v) => this.sank(v)); this.flotsam.step(this.world, this._env, b, this.spec.length, this.spec.beam, this.ashore || this.jump.up, this.traffic.list, dt, this.mates.list); { const t = clock.now(); this.eyes.step(this.world, b, this.berthBlockers(), dt); spent.look += clock.now() - t; } const pulled = this.pulledOver, held = !!this.police?.holding;
    if (this.jump.on) this.hop(held); const m = this.manual, active = !this.over && !held && Math.abs(m.throttle) + Math.abs(m.rudder) + Math.abs(m.sway) > 0.05;
    if (active) { if (this.ap.engaged) this.disengage(); if (this.moored) this.castOff(); if (this.anchor) this.weighAnchor(); this.tying = null; }
    if (this.jump.grace > 0) this.jump.grace -= dt / this.pace;
    if (this.jump.settle && ((this.jump.settle -= dt / this.pace) <= 0 || this.tying || this.moored || this.ashore)) this.jump.calm(b, this.pace);
    if (this.tying && !this.over) {
      if (this.isBerthOccupied(this.tying)) { this.tying = null; this.emit('info', 'Berth occupied'); return; }
      stepBoat(b, idle(), this._env, dt, undefined, this.spec);
      if (haul(b, this.tying, HAUL * dt)) { const to = this.tying; this.tying = null; this.secureLines(to); this.ap.setGoal(null); this.emit('arrived', `Docked at ${this.nameNear(to.x, to.y, 'dock')}`); }
      return;
    }
    if (this.ap.engaged && !held && !pulled) this.wander(dt);
    const c: Controls = this.over ? idle() : held || this.ap.engaged ? (held || pulled ? { throttle: clamp(-(b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h)) * 0.35, -0.6, 0), rudder: 0, sway: 0, yaw: clamp(-b.r * 3, -1, 1) } : this.ap.step(dt)) : this.byHand(m, dt);
    if (this.moored) { { const S = this.shore; if (this.charge < S.charge) this.charge = Math.min(S.charge, this.charge + dt / this.chargeSeconds(S.fast)); } if (this.charge > this.warned + 0.05) this.warned = this.charge; mend(hurt, dt * (this.shore.quick ? (this.shore.marina ? 2 : 1) : 0.4), this.shore.mend); this.stuckT = this.flatT = 0; this.saveKn = this.wasKn = 99; this.ap.limpKn = this.paceNow; /* mended and charged, she is quick again */ const x = b.x, y = b.y, h = b.h; stepBoat(b, idle(), this._env, dt, undefined, this.spec); b.x = x; b.y = y; b.h = h; b.vx = b.vy = b.r = 0; return; }
    const extra: Extra = { fx: 0, fy: 0, n: 0, ...(this.garage && this.garage.gyroScale() < 1 && { gyro: this.garage.gyroScale() }) };
    if (this.anchor && !this.ap.engaged) {
      const arm = this.bowArm, bx = b.x + Math.sin(b.h) * arm, by = b.y + Math.cos(b.h) * arm, dx = this.anchor.x - bx, dy = this.anchor.y - by, d = Math.hypot(dx, dy), over = d - this.anchor.horiz * 0.9;
      if (over > 0 && d > 1e-6) { const F = Math.min(26_000, over * 2600), fx = (dx / d) * F - b.vx * 2500, fy = (dy / d) * F - b.vy * 2500; extra.fx = fx; extra.fy = fy; extra.n = (fx * Math.cos(b.h) - fy * Math.sin(b.h)) * arm; }
    }
    if (hurt.water > 0) { extra.water = hurt.water; [extra.lean, extra.dip] = list(hurt); extra.bed = this.world.depth(b.x, b.y); }
    // Damage and an empty battery leave less to work with, whoever is steering.
    const foulKeep = this.garage ? this.garage.foulClear().keep : 0.35;
    const power = this.charge <= 0 ? 0 : this.harm && this.charge < 0.05 ? 0.35 : 1, push = thrustLeft(hurt) * power * (this.fouled > 0 ? foulKeep : 1) * this.towPull, turn = rudderLeft(hurt) * (power ? 1 : 0); this.left = push;
    if (this.jump.settle) { extra.slow = this.pace; extra.bed ??= this.world.depth(b.x, b.y); }
    if (this.coast && !this.jump.up) this.legs(dt);
    if (this.jump.up) this.soar(c, dt); else if (this.ashore) { this.drive({ throttle: c.throttle * power, rudder: c.rudder, sway: 0, yaw: 0 }, dt); this.contacts(dt); } else {
    const x0 = b.x, y0 = b.y, whole = push === 1 && turn === 1; stepBoat(b, whole ? c : { throttle: clamp(c.throttle, -0.6, 1) * push, rudder: clamp(c.rudder, -1, 1) * turn, sway: c.sway * power, yaw: c.yaw * power }, this._env, dt, extra, this.spec); this.contacts(dt);
    if (this.aground > 1.5 && this.world.depth(b.x, b.y) < this.world.depth(x0, y0)) { b.x = x0; b.y = y0; b.vx = b.vy = 0; } // that far up is dry land: she can slide off it, never climb it
    }
    this.charge = Math.max(this.harm ? 0 : 0.01, this.charge - (Math.abs(b.throttle) + 0.02) * dt * this.spec.useRate * (held ? 0 : this.drain));
    if (this.garage && !this.over) {
      const w = this.weather?.here, skyClear = w ? clamp(1 - w.cloud * 0.5 - w.rain * 0.4, 0.2, 1) : 1;
      const gain = this.garage.solarRate(this.eyes.light, skyClear) + (b.ax < -0.45 && Math.hypot(b.vx, b.vy) > 2 ? this.garage.regenRate() : 0);
      if (gain > 0) this.charge = Math.min(1, this.charge + gain * dt);
      if (this.garage.hasVhf()) {
        if (this.vhfHornT > 0) this.vhfHornT -= dt;
        if (this.aisWarnT > 0) this.aisWarnT -= dt;
        if (!this.ap.engaged && this.vhfHornT <= 0 && Math.hypot(b.vx, b.vy) > 1.5) {
          for (const br of this.bridges.list) {
            if (!br.mattersFor(this.spec.airDraft + 0.5) || br.d.every || br.state === 'open' || br.state === 'opening' || br.asked) continue;
            const [along, across] = br.from(b.x, b.y), toward = -(b.vx * br.nx + b.vy * br.ny) * Math.sign(along);
            if (Math.abs(along) < 260 && Math.abs(across) < br.half + 24 && toward > 1.2) { this.vhfHornT = 22; this.horn(); break; }
          }
        }
        if (this.police && this.police.state === 'off' && this.aisWarnT <= 0 && this.speedKn > 8) {
          const nearP = this.traffic.list.find((v) => v.kind === 'patrol' && Math.hypot(v.x - b.x, v.y - b.y) < 420);
          if (nearP) { this.aisWarnT = 45; this.emit('ais', `Patrol on AIS ${Math.round(Math.hypot(nearP.x - b.x, nearP.y - b.y))} m away`); }
        }
      }
    }
    const v = Math.hypot(b.vx, b.vy) * dt; this.stats.distance += v; if (this.ap.engaged) { this.stats.selfDriven += v; this.streak += v; }
    this.watch(dt);
  }

  /** Something wrong with the helm, felt only when steering by hand: a pull to one side, and less power ahead. See src/sim/jinx.ts. */
  quirk: { pull: number; power: number } | null = null;
  /** Metres to the nearest berth, looked up twice a second while steering by hand, and how much of the motors' pull is left. */
  private berthOff = Infinity; private tBerth = 0; private left = 1;
  /** What the player's hands do to the controls. When the world goes by quicker than life the wheel is eased, or she would spin like a top. */
  private byHand(m: Controls, dt: number): Controls {
    const q = this.quirk; if (q) m = { ...m, throttle: m.throttle > 0 ? m.throttle * q.power : m.throttle, rudder: clamp(m.rudder + q.pull, -1, 1) };
    const b = this.boat, u = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h);
    if (!this.ashore && !this.aground && this.police?.state !== 'chase') { /* sliding off the bottom or getting away takes all she has */ if ((this.tBerth -= dt) <= 0) { this.tBerth = 0.5; this.berthOff = toBerth(this.world, b.x, b.y); } m = { ...m, throttle: dockside(m.throttle, u, this.berthOff, this.left) }; }
    if (this.pace <= 1) { this.wheel = m.rudder; return { ...m, yaw: m.rudder * 0.8 }; }
    const most = this.ashore ? 1 : helmShare(u, TURN / this.pace, this.spec), by = dt / this.pace / WHEEL;
    this.wheel += clamp(m.rudder * most - this.wheel, -by, by); return { ...m, rudder: this.wheel, yaw: this.wheel * 0.8 };
  }

  // ---- in the air ----
  /** Whether the button has just gone down, and whether she can jump from here. It counts as taking the helm. */
  private hop(held: boolean) {
    const J = this.jump, b = this.boat; if (!J.asked() || J.up || this.over || held || this.tying) return;
    if (this.moored || this.anchor) { this.emit('tethered', this.moored ? 'Cast off first' : 'Raise the anchor first'); return; } if (this.towing) { this.emit('tethered', 'Not with a boat on the line'); return; }
    if (this.ashore ? this.wheels.air : b.heave > 1.6) return; if (this.ap.engaged) this.disengage();
    J.leap(b, this.ashore ? 1 : this.pace, this.ashore ? null : [b.x, b.y, b.h]); this.aground = 0; this.emit('leap', '');
  }
  /** One step of a flight. Nothing is in the water, so the motors and the rudder do nothing, though they still turn. */
  private soar(c: Controls, dt: number) {
    const J = this.jump, b = this.boat, W = this.wheels, w = this.world, S = this.spec, s = dt / this.pace, to = (v: number, t: number, r: number) => v + clamp(t - v, -r * dt, r * dt), x0 = b.x, y0 = b.y, land = this.coast ?? J.land;
    b.throttle = to(b.throttle, clamp(c.throttle, -0.6, 1), 0.9); b.rudder = to(b.rudder, clamp(c.rudder, -1, 1), 2.2); b.sway = to(b.sway, 0, 2); b.yaw = to(b.yaw, 0, 2.5);
    const head = b.heave + S.airDraft, keel = b.heave - S.draft; glide(b, dt, this.pace); J.rise(b, s); this.aground = 0; this.contacts(dt); if (!J.up) return;
    // Under a bridge or a marina's roof she bumps her head. Against the side of one she stops.
    const sh = Math.sin(b.h), ch = Math.cos(b.h), arm = S.length * 0.42, lid = (under: number) => { const v = b.heaveV; b.heave = Math.min(b.heave, Math.max(under - S.airDraft, 0)); if (v > 0) { b.heaveV = -0.15 * v; this.emit('thump', '', { zone: 'bow', cost: 0, kn: v / KN, x: b.x, y: b.y }); } };
    for (const q of roofsOf(w)) if (Math.hypot(q.x - b.x, q.y - b.y) < q.r + arm && b.heave + S.airDraft > q.base && head <= q.base + 0.3 && hullToHull(outline(b, S), q.p).gap < 0) lid(q.base);
    let deck = -Infinity; if (land) for (const f of [0, arm, -arm]) {
      const q = land.overhead(b.x + sh * f, b.y + ch * f, b.heave - S.draft, b.heave + S.airDraft, x0, y0); if (!q) continue;
      if (head <= q.under + 0.5) lid(q.under); else if (keel >= q.top - 0.8) deck = Math.max(deck, q.top);
      else { b.x = x0; b.y = y0; this.collide({ gap: -0.05, nx: q.nx, ny: q.ny, x: b.x + sh * f, y: b.y + ch * f }, 'a bridge', 1, null, false, dt); break; }
    }
    // Down: on her wheels, if she has them and there is something to stand on, or else in the water.
    const fall = -b.heaveV; if (this.coast) {
      feel(b, S, this.coast, this.feet); const z = this.feet.z, most = Math.max(...z), mean = z.reduce((n, v) => n + Math.max(v, 0), 0) / 4; W.down = clamp(W.down + (most > b.heave - 6 ? 2.2 : -1.1) * dt, 0, 1);
      if (most > 0 && b.heave <= mean && (fall > 0 || b.heave < mean - 0.4)) { J.calm(b, this.pace); W.on = true; W.down = 1; W.air = false; b.heave = mean; b.heaveV = 0; this.emit('thump', '', { zone: 'bow', cost: 0, kn: Math.max(0, fall) / KN, x: b.x, y: b.y }); this.unwedge(); return; }
    } else {
      let up = deck > -Infinity ? 9 : 0; for (const [x, y] of hullPoints(b, S)) { const g = w.inside(x, y) ? w.facet(x, y) : -99; if (b.heave <= Math.max(0.35, g + S.draft)) up = Math.max(up, S.draft + g); }
      if (up > 0.25) { this.emit('thump', '', { zone: 'bow', cost: 0, kn: Math.max(0, fall) / KN, x: b.x, y: b.y }); this.putBack(); return; }
    }
    if (fall <= 0) return; const e = this._env, sea = e.sea * w.shelter(b.x, b.y); for (const f of [0, arm, -arm]) {
      const x = b.x + sh * f, y = b.y + ch * f; if (b.heave + f * b.pitch > 0.3 + waveHeight(x, y, e.t, sea) + this.wakeAt(x, y)) continue;
      J.splash(b); W.on = W.air = false; this.emit('splash', 'down', { zone: 'bow', cost: 0, kn: 21 * (fall / 15.5) ** 1.5, x: b.x, y: b.y }); return;
    }
  }
  /** Nowhere to come down. She is back where she last floated. */
  private putBack() {
    const from = this.jump.from ?? this.wetAt; this.jump.stop(); this.wheels = stowed(); this.manual = idle(); this.mates.ghost(); if (from) { Object.assign(this.boat, newBoat(...from)); this.updateEnv(); } else { const b = this.home ?? this.nearestDock()?.berth; if (b) this.startAtBerth(b); } this.emit('dry', '');
  }
  /** She has come down half inside something, or between two houses with no room for her: over to the nearest clear spot, or back to the water. */
  private unwedge() {
    const b = this.boat, land = this.coast!, S = this.spec, reach = reachOf(S), clear = (x: number, y: number) => { const me = outline({ x, y, h: b.h }, S), keel = land.ground(x, y, b.heave - rideOf(S)).z; for (const q of land.near(x, y, reach)) if (keel < q.top && hullToHull(me, q.p).gap < 0.2) return false; return true; }; if (clear(b.x, b.y)) return;
    for (let r = 2; r <= 40; r += 2) for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI, x = b.x + Math.sin(a) * r, y = b.y + Math.cos(a) * r, z = land.ground(x, y, b.heave - rideOf(S)).z + rideOf(S); if (z < 0.5 || Math.abs(z - b.heave) > 3 || !clear(x, y)) continue; b.x = x; b.y = y; b.heave = z; b.vx *= 0.3; b.vy *= 0.3; return; } this.putBack();
  }
  /** How fast she is coming down on something whose top is `top` high, or 0 if she meets it from the side. */
  private onto(top: number): number { const b = this.boat; return this.jump.up && b.heaveV < -1 && b.heave - this.spec.draft > top - 1.2 ? -b.heaveV : 0; }

  // ---- on land ----
  /** Sees whether she is on her wheels, and has them come down in time or fold away. */
  private legs(dt: number) {
    const b = this.boat, W = this.wheels, was = W.on; W.on = (!this.ap.engaged || !!this.ap.driver) && feel(b, this.spec, this.coast!, this.feet);
    if (was && !W.on) { b.pitchV = b.rollV = 0; if (b.heaveV < -2) this.emit('splash', '', { zone: 'bow', cost: 0, kn: -b.heaveV / KN, x: b.x, y: b.y }); b.heaveV = Math.max(b.heaveV, -5); b.wet.fill(0.334); b.uWas = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h); }
    if (!W.on) W.air = false; if (!W.on && this.ap.engaged && this.ap.driver) this.disengage('She is off the road');
    if (!was && W.on) { this.anchor = null; if (this.ap.goal && !this.ap.driver && !this.ap.engaged) this.ap.path = null; } if (!W.on) for (let i = 0; i < 4; i++) W.give[i] *= 0.9;
    W.down = clamp(W.down + (W.on || (!this.ap.engaged && shallow(b, this.spec, this.world)) ? 2.2 : -1.1) * dt, 0, 1);
    if (!W.on && (this.tWet -= dt) <= 0 && this.world.clearance(b.x, b.y) >= 9 && this.world.reachable(b.x, b.y)) { this.tWet = 0.5; this.wetAt = [b.x, b.y, b.h]; }
  }
  private drive(c: Controls, dt: number) {
    const b = this.boat, thump = roll(b, c, this.spec, this.feet.z, this.feet.paved, this.wheels, dt); if (thump > 2) this.emit('thump', '', { zone: 'bow', cost: 0, kn: thump / KN, x: b.x, y: b.y });
  }

  // ---- what can end a trip ----
  /** Share of the battery it takes to cover `metres` at `kn`, with something in hand for wind, current and slowing down. */
  chargeFor(metres: number, kn: number): number {
    const u = Math.max(1, kn * KN), { fMax, surgeScale } = boatScales(this.spec);
    return (metres * ((surgeDrag(u) * surgeScale) / fMax + 0.02) * this.spec.useRate * 1.15 * this.drain) / u;
  }
  /** True while the self-driving holds still for the patrol. */
  get pulledOver() { const p = this.police; return !!p && this.ap.engaged && !this.moored && (p.state === 'chase' || p.state === 'ticket'); }
  /** Out of money, and no more to be had. This one counts even with damage turned off. */
  bankrupt() { this.ap.disengage(); this.manual = idle(); this.streak = 0; this.stats.failures++; this.over = { kind: 'broke', title: 'Broke', detail: 'You said no to the loan, so the boat went back to the salesman. He says he\u2019ll miss her.', t: this.t }; this.emit('over', 'Broke'); }
  /** Run down by the harbor patrol. */
  caught() { this.fail('police', 'Caught by the harbor patrol', 'You ran, and their boat is faster. Yours is impounded until the fine is paid.'); }
  private fail(kind: FailKind, title: string, detail: string) { if (this.over || !this.harm) return; this.ap.disengage(); this.manual = idle(); this.streak = 0; this.stats.failures++; this.over = { kind, title, detail, t: this.t, ...(this.hurtBy && (kind === 'sunk' || kind === 'disabled') && { by: this.hurtBy, fault: this.hurtFault }) }; this.emit('over', title); }
  private watch(dt: number) {
    const b = this.boat, h = this.body; if (!this.harm) { if (h.water || h.hull < 1) this.body = sound(); return; }
    const lost = this.over?.kind === 'sunk', pump = this.garage?.pumpMult() ?? 1; h.water = clamp(h.water + (lost ? 0.16 : this.mates.on && this.ashore ? -0.04 : leak(h, this.charge > 0, pump)) * dt, 0, lost ? 2.4 : 1); if (this.over) return;
    if (h.hull <= 0 && this.ashore) { this.fail('disabled', 'Boat wrecked', `She is in pieces${this.cause ? ` after ${this.how} ${this.cause}` : ''}. Somebody will have to tow what is left.`); return; }
    if (h.hull <= 0) { this.fail('sunk', 'Boat lost', `The hull gave way${this.cause ? ` after ${this.how} ${this.cause}` : ''}.`); return; }
    if (h.water >= 1) { this.fail('sunk', 'Boat lost', `She took on more water than the pumps could clear${this.cause ? ` after ${this.how} ${this.cause}` : ''}.`); return; }
    const sp = Math.hypot(b.vx, b.vy);
    if (h.motors <= 0 && sp < 1.5) { this.fail('disabled', 'Motors out', `No drive left${this.cause ? ` after ${this.how} ${this.cause}` : ''}. The boat is drifting.`); return; }
    if (this.charge <= 0) { this.flatT += dt; if (this.flatT > 6 && (sp < 1.6 || this.flatT > 25)) { this.fail('charge', 'Out of charge', 'The battery is flat and the boat is drifting.'); return; } } else this.flatT = 0;
    // Aground with less pull astern than it would take to slide off.
    this.stuckT = this.aground > 0 && sp < 0.15 && this.grip(this.aground) * this.spec.mass > this.spec.fMax * 0.6 * thrustLeft(h) ? this.stuckT + dt : 0; if (this.stuckT > 5) { this.fail('aground', 'Hard aground', `Stuck on the bottom, too far up to back off.`); return; }
    if ((this.tWatch -= dt) > 0) return; this.tWatch = 1;
    const wet = h.water > 0.45 ? 2 : h.water > 0.03 ? 1 : 0; if (wet > this.wetSaid) this.emit('flood', wet > 1 ? 'She is going down. Get to a dock or into the shallows' : leak(h, this.charge > 0) > 0 ? 'The pumps are not keeping up' : 'Pumps running'); this.wetSaid = wet ? Math.max(wet, this.wetSaid) : 0;
    for (const p of [0.05, 0.1, 0.2]) if (this.charge < p && this.warned >= p) { this.warned = this.charge; this.emit('charge', p === 0.05 ? 'Power is limited. Get to a dock now' : `${Math.round(this.charge * 100)}% left, about ${Math.round(this.charge / this.chargeFor(1852, 21))} nmi`); break; }
    this.mindTheBoat();
  }
  /** The speed the damage and the weather leave her. */
  private get paceNow() { return Math.min(this.harm ? safeKn(this.body) : 99, this.weather ? skyKn(this.weather.here) : 99); }
  /** Once a second: hold the self-driving to a speed the boat and battery can take, auto-duck past patrols with Stealth Radar, and head for the nearest dock when neither will do. */
  private mindTheBoat() {
    if (this.ap.driver) { this.wasKn = this.saveKn = 99; this.ap.limpKn = 99; this.patrolDuck = false; return; } // rolling takes next to nothing, and hurts nothing
    const ap = this.ap, was = this.wasKn, sky = this.weather ? skyKn(this.weather.here) : 99, hurt = Math.min(this.paceNow, this.towKn);
    this.patrolDuck = false;
    let patrolCap = 99;
    if (ap.engaged && this.police && this.garage?.hasPatrolRadar()) {
      const b = this.boat, lim = zoneLimit(this.world.clearance(b.x, b.y));
      const stealthLv = this.garage.stealthLevel();
      const patrolNear = this.police.units.some((u) => Math.hypot(u.x - b.x, u.y - b.y) < 1300);
      const boatNear = stealthLv >= 2 && this.traffic.list.some((v) => v.kind !== 'patrol' && v.kind !== 'whale' && v.kind !== 'log' && v.kind !== 'pot' && v.kind !== 'swimmer' && v.kind !== 'mark' && v.kind !== 'moored' && Math.hypot(v.x - b.x, v.y - b.y) < 550);
      const normalTop = Math.min(ap.maxKn ?? 99, PROFILES[ap.profile].kn, this.spec.topKn);
      if ((patrolNear || boatNear) && normalTop > lim + 0.5) {
        patrolCap = lim;
        this.patrolDuck = true;
      }
    }
    if (!ap.engaged || !ap.goal || !ap.path) { this.wasKn = Math.min(hurt, this.saveKn); ap.limpKn = Math.min(this.wasKn, patrolCap); return; }
    // Once slowed to save charge she stays slowed for the rest of the trip, so the pace does not hunt up and down.
    const spare = this.charge - 0.04, left = ap.remaining, fits = (kn: number) => this.chargeFor(left, kn) <= spare; if (!fits(Math.min(ap.cruiseKn, 99))) this.saveKn = Math.min(this.saveKn, fits(15) ? 15 : 8); this.wasKn = Math.min(hurt, this.saveKn); ap.limpKn = Math.min(this.wasKn, patrolCap);
    if (!this.patrolDuck && ap.limpKn < Math.min(was, ap.maxKn ?? 99, PROFILES[ap.profile].kn) - 0.5) this.emit('slow', ap.limpKn < hurt ? `Down to ${ap.limpKn} kn to save charge` : `Down to ${ap.limpKn} kn ${this.towing && this.towKn <= Math.min(sky, safeKn(this.body)) ? 'with a boat in tow' : sky <= safeKn(this.body) ? (this.weather!.here.sight < 520 ? 'until she can see further' : 'in this sea') : 'because of the damage'}`);
    const flat = !fits(8), bad = crippled(this.body); if (this.diverted || !(flat || bad) || ap.phase !== 'cruise') return;
    const yard = bad && this.body.water <= 0.12 ? this.nearestYard() : null, n = yard && this.chargeFor(Math.hypot(yard.x - this.boat.x, yard.y - this.boat.y) * 1.35, 8) <= spare ? yard : this.nearestDock(); this.diverted = true; // a marina if she will make it, or else anywhere that floats her
    if (!n || (ap.goal.mode === 'dock' && Math.hypot(ap.goal.x - n.x, ap.goal.y - n.y) < 500) || left < 900) return;
    ap.setGoal(n); this.emit('divert', `${bad ? 'Damaged' : 'Not enough charge'}. Heading for ${n.name}`);
  }
  /** The closest harbour with an open berth. */
  nearestDock(): (Goal & { mode: 'dock' }) | null {
    const b = this.boat; for (const p of this.world.meta.places.filter((q) => q.mode === 'dock').sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))) { const g = this.resolve(p.x, p.y, p.n, 'dock'); if (g?.mode === 'dock') return g; } return null;
  }
  /** The closest marina with an open berth, where she can be mended. */
  nearestYard(): (Goal & { mode: 'dock' }) | null {
    const b = this.boat; for (const s of stations(this.world).filter((q) => q.marina).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))) { const g = this.resolve(s.x, s.y, s.name, 'dock'); if (g?.mode === 'dock') return g; } return null;
  }
  /** Towed to the nearest marina, patched up enough to sail. The rest of the repairs and the charging happen there. */
  tow(): string {
    const g = this.nearestYard() ?? this.nearestDock(); if (!g) return ''; const h = this.body; this.reset(g.berth); this.charge = Math.max(this.charge, 0.3);
    this.body = { ...sound(), hull: Math.max(0.6, h.hull), motors: Math.max(0.6, h.motors), steering: Math.max(0.6, h.steering), bow: Math.min(0.4, h.bow), port: Math.min(0.4, h.port), starboard: Math.min(0.4, h.starboard), stern: Math.min(0.4, h.stern) }; return g.name;
  }
  /** Back to the last dock with the boat as good as new, or `yard`: to the nearest marina, where the insurers have had her rebuilt. */
  restart(yard = false): string { const b = (yard ? this.nearestYard()?.berth : null) ?? this.homeBerth(); this.reset(b); this.charge = 1; this.body = sound(); return this.nameNear(b.x, b.y, 'dock'); }
  /** Back from the pound at the last dock, just as she was when they took her. */
  release(): string { const h = { ...this.body }, c = this.charge, b = this.homeBerth(); this.reset(b); this.charge = c; this.body = h; return this.nameNear(b.x, b.y, 'dock'); }
  /** The last dock, unless another player lies there by now. */
  private homeBerth(): Berth { const h = this.home; return h && !this.mates.near(h.x, h.y) ? h : this.nearestDock()?.berth ?? h!; }
  /** Put down at a dock on joining a room, with the boat, her damage and her charge as they were. */
  spawn(b: Berth) { this.reset(b); }
  private reset(b: Berth) { this.police?.clear(); if (this.ap.engaged) this.ap.disengage(); this.ap.setGoal(null); this.ap.status = 'Ready'; this.ap.limpKn = 99; this.manual = idle(); this.over = null; this.fouled = this.stuckT = this.flatT = this.aground = 0; this.warned = 1; this.wetSaid = 0; this.saveKn = this.wasKn = 99; this.diverted = false; this.cause = this.hurtBy = ''; this.hurtFault = false; this.streak = 0; this.eyes.tracks.clear(); this.eyes.list = []; this.startAtBerth(b); }

  // ---- contact ----
  /** How hard the bottom holds her, in m/s2, for how far up it she has run. */
  private grip(up: number) { const g = 0.9 + 6.5 * up * up; return this.harm ? g : Math.min(1, g); }
  private contacts(dt: number) {
    const b = this.boat, w = this.world, reach = reachOf(this.spec), ashore = this.ashore, keel = b.heave - this.spec.draft; let me: Shape | null = null; const hull = () => (me ??= outline(b, this.spec)), seen = new Set<Seg>();
    const flying = this.jump.up, over = (top: number) => flying && keel > top;
    for (const v of this.mates.list) { // before the walls, so that a wall has the last word
      const m = v.mate; if (m.lost || Math.abs(m.z - b.heave) > 2.5) continue; // gone, or over or under us on a bridge
      if (Math.abs(v.x - b.x) > 60 || Math.abs(v.y - b.y) > 60) { m.solid = true; continue; } if (this.mates.quiet(m)) continue;
      const t = hullToHull(hull(), outline(v, m.spec)); if (!m.solid) { m.solid = t.gap > 0.5; continue; }
      if (t.gap < 0) { this.meet(v, t, dt); me = null; }
    }
    for (const g of w.near(b.x, b.y, reach + 3)) {
      if (seen.has(g)) continue; seen.add(g); if (segDist(b.x, b.y, g.ax, g.ay, g.bx, g.by) - g.r > reach) continue;
      if ((ashore || flying) && (keel > g.s.h - (flying && !this.coast ? 0 : STEP) || (g.s.k === 'lowbridge' && keel + this.spec.draft + this.spec.airDraft < g.s.h))) continue; // up on it, or over or under it
      const t = hullToLine(hull(), g.ax, g.ay, g.bx, g.by, g.r, b.x, b.y); if (t.gap < 0) { const k = g.s.k; this.collide(t, k === 'pylon' ? 'a bridge pier' : k === 'wall' ? 'a sea wall' : k === 'ruin' ? 'old pilings' : k === 'hulk' ? 'the wreck' : k === 'lowbridge' ? (w.gates.some((q) => q.g === g) ? 'a shut drawbridge' : 'a low bridge') : 'a pier', k === 'pier' || k === 'ruin' ? 1 : 1.3, null, false, dt, this.onto(g.s.h)); me = null; }
    }
    const land = this.coast ?? (flying ? this.jump.land : null); this.soft = flying && !this.mates.on; // nothing hurts her over land, as when she drives there
    if (ashore || flying) {
      for (const q of land?.near(b.x, b.y, reach) ?? []) { if (keel > q.top) continue; const t = hullToHull(hull(), q.p); if (t.gap < 0) { this.collide(t, q.what, 1, null, false, dt); me = null; } }
      for (const q of land?.stems?.(b.x, b.y, reach) ?? []) {
        if (q.fell || keel > q.base + q.h * 0.6 || b.heave + 2 < q.base) continue; const t = hullToDisc(hull(), q.x, q.y, q.r); if (t.gap >= 0) continue; const sp = Math.hypot(b.vx, b.vy);
        if (sp < 0.2) continue; // she has to be moving to push it over
        q.fell = [b.vx / sp, b.vy / sp]; this.shared?.fell(q); const keep = 1 - Math.min(0.3, 0.04 + q.h * 0.008); b.vx *= keep; b.vy *= keep; this.emit('snap', '', { zone: 'bow', cost: 0, kn: sp / KN, x: q.x, y: q.y });
      }
      // A railing stops her wheels. The hull is above it.
      if (this.coast) { const sh = Math.sin(b.h), ch = Math.cos(b.h), z = b.heave - rideOf(this.spec); for (const [a, f] of wheelAt(this.spec)) { const t = this.coast!.rail(b.x + sh * f + ch * a, b.y + ch * f - sh * a, z + b.pitch * f - b.roll * a, b.x, b.y); if (t) this.collide(t, 'a bridge railing', 1, null, false, dt); } }
      this.aground = 0; this.edge(); if (flying ? keel > 50 : keel > 1.5) { this.soft = false; return; } // too high up for anything afloat
    } this.soft = false;
    if (flying) for (const q of roofsOf(w)) { if (Math.hypot(q.x - b.x, q.y - b.y) > q.r + reach || keel > q.top || b.heave + this.spec.airDraft <= q.base + 0.4) continue; const t = hullToHull(hull(), q.p); if (t.gap < 0) { this.collide(t, 'a marina roof', 0.7, null, false, dt, this.onto(q.top)); me = null; } }
    for (const q of solidsNear(w, b.x, b.y, reach + 6)) { const top = q.kind === 'rock' ? ROCK : BUOY; if (over(top)) continue; if (Math.hypot(q.x - b.x, q.y - b.y) - q.r > reach) continue; const t = hullToDisc(hull(), q.x, q.y, q.r); if (t.gap < 0) { this.collide(t, q.what, q.kind === 'rock' ? 1.6 : 0.7, null, q.kind === 'rock', dt, this.onto(top)); me = null; } }
    for (const q of marinaPilings(w)) { if (over(8)) continue; if (Math.hypot(q.x - b.x, q.y - b.y) - q.r > reach) continue; const t = hullToDisc(hull(), q.x, q.y, q.r); if (t.gap < 0) { this.collide(t, q.what, 1.05, null, false, dt); me = null; } }
    for (const v of this.traffic.list) {
      if ((this.towing && v === this.astern!.v) || (v.body && under(v))) continue;
      if (Math.abs(v.x - b.x) > 250 || Math.abs(v.y - b.y) > 250) continue; const top = topOf(v); if (over(top)) { this.mast(v, keel, hull, dt); continue; } const t = this.touch(v, hull());
      if (t.gap < this.stats.minSep) { this.stats.minSep = t.gap; this.stats.minSepKind = v.kind; } if (t.gap < 0) { this.collide(t, `a ${label(v)}`, person(v.kind) || v.kind === 'whale' || v.kind === 'pot' || v.kind === 'mark' ? 0.35 : 0.9, v, v.kind === 'log' || v.kind === 'container', dt, this.onto(top)); me = null; }
    }
    for (const v of this.parkedFleet()) {
      if (Math.abs(v.x - b.x) > 60 || Math.abs(v.y - b.y) > 60 || over(3)) continue; const t = this.touch(v, hull());
      if (t.gap < this.stats.minSep) { this.stats.minSep = t.gap; this.stats.minSepKind = v.kind; } if (t.gap < 0) { this.collide(t, `moored ${v.name}`, 0.95, null, false, dt, this.onto(3)); me = null; }
    }
    // The bottom: friction that grows the further up she runs. The edge of the chart: a soft wall.
    if (ashore || flying || (this.coast && !this.ap.engaged)) { this.aground = 0; this.edge(); return; }
    let up = 0; for (const [x, y] of hullPoints(b, this.spec)) if (w.inside(x, y)) up = Math.max(up, this.spec.draft - w.depth(x, y));
    this.edge();
    this.aground = Math.max(0, up); if (up <= 0) return; if (this.jump.grace > 0 && up > 0.25) { this.putBack(); this.aground = 0; return; } // she came down with the beach right ahead
    const sp = Math.hypot(b.vx, b.vy), stop = this.grip(up) * dt;
    if (this.t - this.groundAt > 8) {
      this.stats.groundings++; const cost = this.harm ? strike(this.body, Math.min(170_000, 0.5 * this.spec.mass * sp * sp * 0.28) * this.harm * (this.tough / this.spec.toughness), 'bow', 1, true) : 0; this.cause = 'the bottom'; this.emit('ground', cost > 0.01 ? `Ran onto the bottom at ${(sp / KN).toFixed(0)} kn` : 'Touched the bottom', { zone: 'bow', cost, kn: sp / KN, x: b.x, y: b.y });
      if (this.ap.engaged) { this.ap.disengage(); this.streak = 0; this.emit('takeover', 'Aground. Back off slowly into deeper water'); }
    } this.groundAt = this.t;
    const deeper = sp > 0.01 && w.depth(b.x + b.vx * dt, b.y + b.vy * dt) > w.depth(b.x, b.y), k = (up > 1.5 && !deeper) || sp <= stop ? 0 : 1 - stop / sp; b.vx *= k; b.vy *= k; b.r *= Math.exp(-dt * (1 + up * 6)); // over 1.5 m up is dry land
  }
  /** Passing over a sailing boat, there is still her mast. */
  private mast(v: Vessel, keel: number, hull: () => Shape, dt: number) { const m = mastOf(v); if (!m || keel > m) return; const t = hullToDisc(hull(), v.x + Math.sin(v.h) * v.len * 0.08, v.y + Math.cos(v.h) * v.len * 0.08, 0.15); if (t.gap < 0) this.collide(t, `a ${label(v)}\u2019s mast`, 0.5, v, false, dt); }
  /** The chart ends here. */
  private edge() { const b = this.boat, X = this.world.halfX - 12, Y = this.world.halfY - 12; if (Math.abs(b.x) > X || Math.abs(b.y) > Y) { if (Math.abs(b.x) > X) { b.x = clamp(b.x, -X, X); b.vx = 0; } if (Math.abs(b.y) > Y) { b.y = clamp(b.y, -Y, Y); b.vy = 0; } if (this.t - this.sideT > 12) this.emit('edge', 'This is as far as the chart goes'); this.sideT = this.t; } }
  /** Shares out the momentum of a contact, pushes the two apart, and works out the harm. */
  private collide(t: Touch, what: string, hardness: number, v: Vessel | null, below: boolean, dt: number, fell = 0) {
    const b = this.boat, { nx, ny } = t, dx = t.x - b.x, dy = t.y - b.y, im = 1 / this.spec.mass, iv = v ? 1 / WEIGHT[v.kind] : 0, back = Math.min(1.2, -t.gap + 0.01), mine = im / (im + iv), harm = (this.ashore || this.soft) && !this.mates.on ? 0 : this.harm, hurtScale = harm * (this.tough / this.spec.toughness);
    b.x += nx * back * mine; b.y += ny * back * mine; const give = v && mine < 1 ? back * (1 - mine) : 0; if (v && give) { v.x -= nx * give; v.y -= ny * give; } if (!v) { this.prop.a = Math.atan2(nx, ny); this.prop.t = this.t; }
    const arm = (ax: number, ay: number) => ax * dy - ay * dx, vx = b.vx + b.r * dy - (v?.vx ?? 0), vy = b.vy - b.r * dx - (v?.vy ?? 0), vn = vx * nx + vy * ny; // speed of the hull where they meet
    if (v && harm && fouls(v.kind) && this.fouled <= 0) { const fc = this.garage ? this.garage.foulClear() : { sec: 25, keep: 0.35 }; this.fouled = fc.sec; this.emit('fouled', fc.sec <= 5 ? 'Line cutter slicing through crab-pot line' : 'Line round the propeller. Cutting it away'); }
    let cost = 0, holed = false, px = 0, py = 0, blow = 0; const ahead = dx * Math.sin(b.h) + dy * Math.cos(b.h), across = dx * Math.cos(b.h) - dy * Math.sin(b.h), zone = zoneAt(ahead, across);
    if (fell) b.heaveV = 0.12 * fell;
    if (vn < 0 || fell) {
      const an = arm(nx, ny), Kn = im + (an * an) / this.spec.inertia + iv, near = Math.min(0, vn), e = near < -0.6 ? 0.16 : 0, J = (-(1 + e) * near) / Kn, tx = -ny, ty = nx, vt = vx * tx + vy * ty, at = arm(tx, ty), Kt = im + (at * at) / this.spec.inertia + iv, Q = clamp(-vt / Kt, -0.28 * J, 0.28 * J);
      const fx = nx * J + tx * Q, fy = ny * J + ty * Q; b.vx += fx * im; b.vy += fy * im; b.r = clamp(b.r + arm(fx, fy) / this.spec.inertia, -0.9, 0.9);
      if (v && this.shared) { if (v.kind !== 'ship') { px = -fx * iv; py = -fy * iv; const m = Math.hypot(px, py); if (m > 9) { px *= 9 / m; py *= 9 / m; } } } else if (v && v.kind !== 'ship') { v.px = (v.px ?? 0) - fx * iv; v.py = (v.py ?? 0) - fy * iv; const m = Math.hypot(v.px, v.py); if (m > 9) { v.px *= 9 / m; v.py *= 9 / m; } if (vn < -1) v.halt = 40; }
      const J2 = (0.5 * near * near) / Kn + (FALL * 0.5 * fell * fell) / (im + iv); // what she comes down on feels half of it, and the water the rest
      if (harm) cost = strike(this.body, J2 * hurtScale, zone, hardness, below);
      if (cost > 0) this.hurtBy = '';
      if (v && harm && v !== this.astern?.v && !this.police?.raid?.has(v)) { blow = J2; holed = batter(this.shared ? { ...v, ...(v.body && { body: { ...v.body } }) } : v, J2, t.x, t.y); } // whoever she is there to rescue, or is held by, is left out of it
      // Scraping along something takes the shine off, and more if it goes on.
      if (harm && !cost && this.body.hull > 0.02 && Math.abs(vt) > 1.2) { const q = Math.abs(vt) * 0.0012 * dt * hardness * hurtScale; this.body.hull = Math.max(0.02, this.body.hull - q); this.body[zone] = Math.min(BREACH_SAFE, this.body[zone] + q * 2); }
    }
    if (v && (give || px || py || blow)) this.shared?.bump(v, -nx * give, -ny * give, px, py, blow, t.x, t.y, vn < -1);
    const kn = Math.hypot(Math.max(0, -vn), fell) / KN, fresh = this.t - this.hitAt > 8; if (vn < -0.3 || fresh) this.cause = `${what}${kn > 0.8 ? ` at ${this.ashore ? `${(kn * MPH).toFixed(0)} mph` : `${kn.toFixed(0)} kn`}` : ''}`;
    if (fresh && kn < (this.ashore && !v ? 3.5 : 0.6) && !cost) return; // resting on the fenders, or a wheel brushing a wall
    if (fresh) this.stats.collisions++; if (fresh || holed || cost > 0.03) this.emit('collision', `Hit ${this.cause}${holed ? '. She is taking on water' : ''}`, { zone, cost, kn, x: t.x, y: t.y }); this.hitAt = this.t;
    if (v && person(v.kind) && kn > (v.kind === 'swimmer' ? 1 : 3)) this.fail('incident', v.kind === 'swimmer' ? 'You hit a swimmer' : v.kind === 'jetski' ? 'You hit a jet skier' : 'You hit a kayaker', 'The Coast Guard is on its way. Your trip ends here.'); else if (v?.kind === 'whale' && kn > 4) this.fail('incident', 'You hit a whale', 'Boats must stay 100 yards from whales. Your trip ends here.');
    if (cost > 0.1 && this.ap.engaged) { this.ap.disengage(); this.streak = 0; this.emit('takeover', `Hit ${this.cause}`); }
  }
  /** A wall, pier or rock that she has just been up against: which way it pushes her, in radians from north, and when. */
  private prop = { a: 0, t: -9 }; /** What she touches just now does her no harm. */ private soft = false;
  /** Up against another player's boat. Both get the same shove here at once, and her game works out the same by itself. What it costs, and whose doing it was, the server says. */
  private meet(v: MateBoat, t: Touch, dt: number) {
    const b = this.boat, m = v.mate, down = Math.max(0, b.heave > m.z ? (this.jump.up ? -b.heaveV : 0) - m.up : -m.up), { nx, ny } = t, held = this.t - this.prop.t < 0.3 && nx * Math.sin(this.prop.a) + ny * Math.cos(this.prop.a) < -0.35, p = m.said.prop, stuck = m.tied || (p !== undefined && nx * Math.sin(p) + ny * Math.cos(p) > 0.35);
    const me = held && !stuck ? FAST : heft(this.spec), her = stuck ? FAST : m.heft, back = Math.min(0.35, -t.gap + 0.01), mine = me.im / (me.im + her.im);
    b.x += nx * back * mine; b.y += ny * back * mine; const q = m.b, s = bump(b, me, { x: v.x, y: v.y, vx: q.vx, vy: q.vy, r: q.r }, her, t, down); if (down > 1) { if (b.heave > m.z) b.heaveV = 0.12 * down; else if (!this.jump.up && !this.jump.settle) b.heaveV = Math.max(Math.min(b.heaveV, -1.2), b.heaveV - down * 0.08); m.up = Math.max(m.up, 0); } if (s) shove(b, me, s.px, s.py, t.x, t.y);
    this.mates.nudge(v, her, s ? -s.px : 0, s ? -s.py : 0, t, -nx * back * (1 - mine), -ny * back * (1 - mine)); if (!s) return;
    const dx = t.x - b.x, dy = t.y - b.y, zone = zoneAt(dx * Math.sin(b.h) + dy * Math.cos(b.h), dx * Math.cos(b.h) - dy * Math.sin(b.h)), kn = s.hit / KN, fresh = this.t - this.hitAt > 8; this.mates.tell(m, s.j);
    if (this.harm && this.body.hull > 0.02 && Math.abs(s.vt) > 1.2) { const k = Math.abs(s.vt) * 0.0012 * dt * 0.9 * this.harm * (this.tough / this.spec.toughness); this.body.hull = Math.max(0.02, this.body.hull - k); this.body[zone] = Math.min(BREACH_SAFE, this.body[zone] + k * 2); } // the shine comes off
    if (s.hit > 0.3 || fresh) this.cause = `${v.name}${kn > 0.8 ? ` at ${kn.toFixed(0)} kn` : ''}`; if (fresh && kn < 0.6) return; // resting on the fenders
    if (fresh) { this.stats.collisions++; this.emit('collision', `Hit ${this.cause}`, { zone, cost: 0, kn, x: t.x, y: t.y }); } this.hitAt = this.t;
  }
  /** A crash with another player, as the server settled it. The shove is given only as far as it was not felt here already. */
  struck(from: number, blow: Blow) {
    const v = this.mates.find(from), b = this.boat; if (!v?.mate.solid || this.over || this.moored || this.tying) return; const s = Math.sin(b.h), c = Math.cos(b.h);
    const half = this.spec.length * 0.6, ahead = clamp(blow.ahead, -half, half), across = clamp(blow.across, -this.spec.beam, this.spec.beam), x = b.x + s * ahead + c * across, y = b.y + c * ahead - s * across;
    const felt = this.mates.felt(v.mate, blow.px, blow.py, blow.t - 1.2), k = (1 - felt) * Math.min(1, (12 * this.spec.mass) / Math.max(1, Math.hypot(blow.px, blow.py))); if (k > 0.1) { shove(b, heft(this.spec), blow.px * k, blow.py * k, x, y); v.mate.took.push({ t: this.mates.clock.t, px: blow.px * k, py: blow.py * k }); }
    const zone = zoneAt(ahead, across), cost = this.harm ? clash(this.body, blow.j, zone, this.harm * (this.tough / this.spec.toughness)) : 0, fault = blow.ours >= BLAME, told = this.t - this.hitAt < 8; if (cost > 0) { this.hurtBy = v.name; this.hurtFault = fault; }
    if (fault && blow.j >= ACCIDENT_J && this.mates.blame(from, this.t)) this.emit('fault', v.name); const kn = blow.kn.toFixed(0), what = fault ? `Hit ${v.name} at ${kn} kn` : `${v.name} hit you at ${kn} kn`; this.cause = `${v.name} at ${kn} kn`;
    if (!told) this.stats.collisions++; this.hitAt = this.t; if (!told || cost > 0.004) this.emit(told ? 'harm' : 'collision', what, { zone, cost, kn: blow.kn, x, y });
    if (cost > 0.1 && this.ap.engaged) { this.ap.disengage(); this.streak = 0; this.emit('takeover', what); }
  }
  /** What the others in a room are told about her: where she is at this moment of its clock, and what her helm is doing. */
  say(z = this.boat.heave): Omit<MateState, 'id' | 'name'> {
    const b = this.boat, tied = !!(this.moored || this.tying), r2 = (q: number) => Math.round(q * 100) / 100, r3 = (q: number) => Math.round(q * 1e3) / 1e3, leans = this.t - this.prop.t < 0.3, S = this.spec, B = this.baseSpec;
    return { boat: S.id, x: r2(b.x), y: r2(b.y), z: r2(z), h: r3(wrap(b.h)), vx: r2(b.vx), vy: r2(b.vy), tied, lost: !!this.over, ...(!this.mates.clock.unset && { t: r3(this.mates.clock.t) }), turn: r3(b.r), ...(this.jump.up && { up: r2(b.heaveV) }),
      // Something else has hold of her, and she won't go where the helm says.
      ...(!tied && !this.ashore && !this.jump.up && !this.anchor && !leans && this.aground <= 0 && { helm: [(b.throttle * S.fMax) / B.fMax, b.rudder, (b.sway * S.swayMax) / B.swayMax, (b.yaw * S.yawMax) / B.yawMax].map(r2) }), ...(leans && { prop: r3(wrap(this.prop.a)) }) };
  }
  /** Rounds from another captain's deck gun, as the server settled them, and where on her they landed. */
  shot(from: number, rounds: number, ahead: number, across: number) {
    const v = this.mates.find(from), b = this.boat; if (!v || this.over || this.moored || this.tying || this.ashore) return; const s = Math.sin(b.h), c = Math.cos(b.h), zone = zoneAt((ahead * 12.5) / this.spec.length, across);
    const cost = riddle(this.body, rounds, zone, this.harm * (this.tough / this.spec.toughness)); if (cost > 0) { this.hurtBy = v.name; this.hurtFault = false; } this.cause = v.name; this.how = 'being shot at by'; this.emit('shot', v.name, { zone, cost, kn: 0, x: b.x + s * ahead + c * across, y: b.y + c * ahead - s * across });
  }
  /** In a room: somebody has gone down. If it was this player's doing it counts as it does anywhere else; if not, they only see it happen. */
  lost(v: Vessel, ours: boolean) { if (ours) this.sank(v); else { this.flotsam.spill(v); if (Math.hypot(v.x - this.boat.x, v.y - this.boat.y) < 1500) this.emit('wreck', `The ${label(v)} is going down`); } }
  /** Another boat has gone down after being hit. Everyone aboard gets off, and the patrol hears about it. */
  private sank(v: Vessel) { const n = raftsOf(v.kind); this.flotsam.spill(v); this.emit('sank', `The ${label(v)} is going down. ${n ? `Everyone is safe in the life raft${n > 1 ? 's' : ''}` : 'Nobody was aboard'}`); this.police?.sank(this, v); }
  private touch(v: Vessel, me: Shape): Touch { const far = Math.hypot(v.x - this.boat.x, v.y - this.boat.y) - Math.hypot(v.len, v.beam) / 2 - reachOf(this.spec); if (far > 0) { const g = this.rough(v); if (g > 10) return { gap: g, nx: 0, ny: 1, x: 0, y: 0 }; } return hullToHull(me, hullOf(v)); }
  /** Quick estimate of the gap, good enough at a distance. */
  private rough(v: Vessel) { const H = Math.max(0, v.len / 2 - v.beam / 2), sx = Math.sin(v.h) * H, sy = Math.cos(v.h) * H; let m = Infinity; for (const [x, y] of hullPoints(this.boat, this.spec)) m = Math.min(m, segDist(x, y, v.x - sx, v.y - sy, v.x + sx, v.y + sy)); return m - v.beam / 2 - this.spec.beam / 2; }
  /** Hull-to-hull gap to a vessel in metres. */
  separation(v: Vessel, me: Shape | null = null): number { const g = this.rough(v); return g > 10 ? g : hullToHull(me ?? outline(this.boat, this.spec), hullOf(v)).gap; }
  get speedKn() { return Math.hypot(this.boat.vx, this.boat.vy) / KN; }
  get courseDelta() { return wrap(Math.atan2(this.boat.vx, this.boat.vy) - this.boat.h); }
}
