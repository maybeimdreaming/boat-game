// The harbor patrol. A few boats go about their rounds, and somebody has to see you before anything happens: one of them, another
// boat, or people on shore, who call it in to the nearest patrol. Stop and it is a ticket, whoever was driving; run and be caught, and the trip is over.
import { KN, zoneLimit } from './autopilot.ts';
import type { Sim } from './sim.ts';
import { isThing, nearest, rng, vessel } from './traffic.ts';
import type { Own, Traffic, Vessel } from './traffic.ts';
import { BOATS, Raid } from './raid.ts';
import { adrift, mended } from './wreck.ts';
import { clamp, wrap } from './world.ts';
import type { World } from './world.ts';

const AWAY = 1e7, TOP = 18.5, RUSH = 32, SLACK = 3, STOPPED = 3 * KN, FEWEST = 12, MOST = 28, PATCH = 1500;
/** What there is to see: a little over the limit, a lot over it, or handling that puts people at risk. */
export type Offence = 'speeding' | 'excess' | 'danger';
/** Chance in each second that somebody right beside you takes notice and does something about it. Patrols are looking for it; other people mostly let it go. */
const NOTICE: Record<Offence, { patrol: number; boat: number; shore: number }> = { speeding: { patrol: 0.015, boat: 0.0006, shore: 0.0004 }, excess: { patrol: 0.028, boat: 0.022, shore: 0.009 }, danger: { patrol: 0.3, boat: 0.035, shore: 0.015 } };
/** How far off each of them can make out what you are doing, by day. */
const SIGHT = { patrol: 1100, boat: 550, shore: 420 }, EXCESS = 6, HAIL = 2600;
export const PATROL = 5000;
/** As much of a game as the patrols need for their rounds. A whole Sim is one, and so is a room on the server. */
export interface Scene { world: World; boat: { x: number; y: number }; traffic: Traffic; t: number; stats: { collisions: number } }
export class Police {
  state: 'off' | 'called' | 'chase' | 'ticket' | 'leave' = 'off'; /** How much speeding they have seen, in rough seconds. */ heat = 0;
  /** Knots over the limit at the worst moment, and how many tickets there have been. */ worst = 0; tickets = 0;
  /** Counts how long she has been stopped for them, from 0 to 1. */ writing = 0;
  /** Every boat on patrol, and the one dealing with you, or the last that did. */
  readonly units: Vessel[] = Array.from({ length: FEWEST }, (_, i) => Police.unit(i));
  private static unit(i: number): Vessel { return vessel({ id: PATROL + i, kind: 'patrol' as const, x: AWAY, y: AWAY, h: 0, spd: 0, vx: 0, vy: 0, len: 10, beam: 3.3, name: 'Harbor Patrol', seg: 0, dir: 1 as const, wait: 0, cruise: TOP, off: 0, seen: false }); }
  v: Vessel = this.units[0]; /** 1 in full daylight, less in the dark, when everyone sees less. The game sets it. */ light = 1; /** 1 on a clear day, less when rain or fog hides you. The weather sets it. */ haze = 1; /** Set when a saved trip was left in the middle of a chase: they are waiting where you come back. */ wanted = false;
  /** What was seen, and who saw it. */ offence: Offence = 'speeding'; witness: 'patrol' | 'boat' | 'shore' = 'patrol'; private rnd: (() => number) | null = null; private look = 0; /** Seconds before anyone bothers with her again. */ rest = 0; private route: number[] = []; private ask = 0; private waySeq = 0; private jam = new Map<number, { t: number; a: number }>(); private risk = 0; private hits = 0; private seenAt: [number, number] = [0, 0]; private beats = new Map<number, [number, number]>();
  private warned = false; private crumbs: [number, number][] = []; private t = 0; private lost = 0; private grab = 0; private a = 0;

  /** The fine for what they saw, higher for somebody they know, up to a point. */
  get fine() { return Math.round((25 + this.worst) * (1 + 0.15 * Math.min(3, this.tickets)) * this.strict / 5) * 5; }
  /** 1 as a rule; higher means bigger fines and less patience. */ strict = 1;
  get gap() { return this.away; } private away = AWAY;
  /** Several of them at once, come for somebody aboard. Nobody is stopped for anything else meanwhile. */ raid: Raid | null = null;
  /** The nearest few drop everything and surround her. */
  surround(sim: Sim) { if (this.raid?.phase === 'lurking') this.raid.pounce(); else this.muster(sim, false); }
  /** The same few creep up with their lights out, ready for that. It has to be asked for again and again, or they go back to their rounds. */
  shadow(sim: Sim) { if (this.raid) this.raid.keep(); else if (this.state === 'off') this.muster(sim, true); }
  private muster(sim: Sim, quiet: boolean) { if (!this.rnd) this.post(sim); if (this.led && this.units.filter((u) => !u.by).length < BOATS) return; this.stand(); const b = sim.boat, far = (u: Vessel) => Math.hypot(u.x - b.x, u.y - b.y); this.raid = new Raid(sim, this.units.filter((u) => !u.by).sort((p, q) => far(p) - far(q) + (Number(adrift(p)) - Number(adrift(q))) * 1e8).slice(0, BOATS), quiet); }
  /** Whether she may not move until they say so. */
  get holding() { return !!this.raid?.holds; }
  /** Whether this one has its blue lights on. */
  lit(v: Vessel) { if (v.by) return !!v.lit; return this.raid ? this.raid.loud && this.raid.has(v) : v === this.v && (this.state === 'called' || this.state === 'chase' || this.state === 'ticket'); }
  /** Takes them all off the water. They start their rounds afresh the next time they are asked to step. */
  clear() { if (this.led) { this.raid = null; this.stand(); return; } for (const v of this.units) { mended(v); v.x = v.y = AWAY; } this.beats.clear(); this.jam.clear(); this.crumbs.length = 0; this.rnd = null; this.raid = null; this.stand(); }
  /** In a room the server takes the patrols on their rounds. This game only moves the ones that are dealing with its own player, and says so to the rest. */
  led = false; private kept: Vessel[] = [];
  /** Joins the room's patrols, or goes back to its own. Whatever was going on is dropped. */
  follow(on: boolean) {
    if (on === this.led) return; this.raid = null; this.stand(); this.crowd.clear(); this.crumbs.length = 0; if (on) this.kept = this.units.slice(); this.led = on; this.units.length = 0; if (!on) this.units.push(...this.kept);
    this.v = this.units[0] ?? Police.unit(0); if (on) this.rnd ??= rng(Math.floor(Math.random() * 1e9)); else if (this.kept.every((u) => u.x >= AWAY)) this.rnd = null;
  }
  /** The ones this game is moving. */
  get claimed(): Vessel[] { return !this.led ? [] : this.raid ? this.raid.posts.map((p) => p.v) : this.state === 'off' || !this.units.includes(this.v) ? [] : [this.v]; }
  /** The rounds of them all, for a room full of players. `skip` are the ones some player's game is moving. */
  rounds(at: Omit<Scene, 'boat'>, players: readonly Own[], dt: number, skip: (u: Vessel) => boolean) {
    const s: Scene = { ...at, boat: nearest(players, at.world.meta.places[0]) }; if (!this.rnd) this.post(s);
    for (const u of this.units) if (!skip(u)) { s.boat = nearest(players, u); this.round(s, u, dt); }
  }
  /** Lets you go, and goes back to its rounds. */
  private stand() { this.state = 'off'; this.heat = this.worst = this.writing = this.t = this.lost = this.grab = 0; this.warned = false; this.away = AWAY; this.risk = 0; this.route = []; this.ask = 0; this.waySeq++; }

  step(sim: Sim, dt: number) {
    const b = sim.boat, w = sim.world, sp = Math.hypot(b.vx, b.vy), last = this.crumbs.at(-1);
    if (!last || Math.hypot(last[0] - b.x, last[1] - b.y) > 12) { if (last && Math.hypot(last[0] - b.x, last[1] - b.y) > 200) this.crumbs.length = 0; this.crumbs.push([b.x, b.y]); if (this.crumbs.length > 160) this.crumbs.shift(); }
    if (!this.rnd) this.post(sim); if (this.wanted) { this.wanted = false; this.waiting(sim); } if (!this.led) for (const u of this.units) if ((u !== this.v || this.state === 'off') && !this.raid?.has(u)) this.round(sim, u, dt);
    if (this.raid) { this.away = this.raid.gap(sim); this.hits = sim.stats.collisions; if (!this.raid.step(sim, dt)) { for (const { v } of this.raid.posts) this.beats.delete(v.id); this.away = AWAY; if (this.raid.loud) this.rest = 60; this.raid = null; } return; }
    // What she is doing that anyone could object to. It counts the same whoever is driving.
    const lim = zoneLimit(w.clearance(b.x, b.y)), over = sp / KN - lim, about = !sim.over && !sim.moored && !sim.ashore, bad = about && over > SLACK; this.heat = bad ? Math.min(20, this.heat + dt * Math.min(3, over / 6)) : sim.over ? this.heat : Math.max(0, this.heat - dt * 0.3); /* the fine stands while the card with it is up */ if (bad) this.worst = Math.max(this.worst, over); else if (!this.heat && this.state === 'off' && !sim.over) { this.worst = 0; this.warned = false; }
    const hits = sim.stats.collisions; if (hits > this.hits && about) this.risk = 6; this.hits = hits; this.risk = Math.max(0, this.risk - dt); if (about && sp > 11 * KN && sim.traffic.list.some((o) => { if (isThing(o.kind) || o.kind === 'patrol') return false; const near = o.len / 2 + 14; return Math.abs(o.x - b.x) < near && Math.abs(o.y - b.y) < near && Math.hypot(o.x - b.x, o.y - b.y) < near; })) this.risk = Math.max(this.risk, 3);
    if (this.state === 'off') {
      if (this.heat > 2.5 && !this.warned && !sim.ap.engaged) { this.warned = true; sim.emit('speeding', `The limit here is ${lim} kn`); }
      this.rest = Math.max(0, this.rest - dt); if ((this.look -= dt) > 0 || this.rest) return; this.look = 1; const what: Offence | null = this.risk > 0 ? 'danger' : bad && this.heat > 1.5 ? (over > EXCESS ? 'excess' : 'speeding') : null; if (!what) return;
      const who = this.noticed(sim, what); if (!who) return; const unit = this.nearest(sim, who === 'patrol' ? SIGHT.patrol : HAIL); if (!unit) return;
      this.offence = what; this.witness = who; this.v = unit; this.seenAt = [b.x, b.y]; this.t = this.lost = this.grab = this.writing = 0; this.away = Math.hypot(unit.x - b.x, unit.y - b.y);
      if (who === 'patrol') this.chase(sim); else { this.state = 'called'; sim.emit('reported', who === 'boat' ? 'Another boat has called you in' : 'Somebody on shore has called you in'); }
      return;
    }
    if (this.state === 'leave' && this.taken) { this.stand(); return; }
    if (this.state !== 'leave' && (adrift(this.v) || this.taken)) { const u = this.nearest(sim, HAIL); if (!u) { this.stand(); return; } this.v = u; if (this.state !== 'called') this.chase(sim); } // theirs is sinking, so another comes
    const v = this.v, d = (this.away = Math.hypot(v.x - b.x, v.y - b.y)); this.t += dt;
    if (this.state === 'leave') { this.drive(sim, v.x + Math.sin(this.a) * 90, v.y + Math.cos(this.a) * 90, 11, dt); if (d > 500 || this.t > 60) this.stand(); return; }
    // Answering a call, they only know where you were. They have to get there and still find you.
    if (this.state === 'called') { if (sim.over || sim.moored) { this.stand(); return; } if (d < 700 && this.sees(sim, v)) { this.chase(sim); return; } const [x, y] = this.seenAt; this.drive(sim, ...this.way(sim, v, x, y), Math.hypot(x - v.x, y - v.y) < 60 ? 3 : 15, dt); if (Math.hypot(x - v.x, y - v.y) < 80 || this.t > 200) { sim.emit('missed', 'The patrol came, but you had gone'); this.stand(); } return; }
    if (sim.over) { this.drive(sim, b.x, b.y, d < 28 ? 0 : 6, dt); return; }
    // Follow the boat's own track where the straight line would cross something solid.
    let to: [number, number] = [b.x, b.y]; if (!this.open(sim, v.x, v.y, b.x, b.y)) { const c = this.crumbs.findLast((q) => this.open(sim, v.x, v.y, ...q)); to = c && Math.hypot(c[0] - v.x, c[1] - v.y) > 15 ? c : this.way(sim, v, b.x, b.y); }
    const halted = sp < STOPPED || !!sim.moored;
    if (d < 70 && to[0] === b.x) { // draw up alongside, on whichever side they already are, and match her speed
      const s = Math.sin(b.h), c = Math.cos(b.h), across = (v.x - b.x) * c - (v.y - b.y) * s, side = across < 0 ? -1 : 1, off = (halted ? 15 : 10.5) * side, aft = halted ? 4 : 2, sx = b.x + c * off - s * aft, sy = b.y - s * off - c * aft, ds = Math.hypot(sx - v.x, sy - v.y), on = (sx - v.x) * s + (sy - v.y) * c;
      if (halted) this.drive(sim, sx, sy, ds < 7 || d < 17 ? 0 : Math.min(12, Math.sqrt(7 * (ds - 6))), dt, v, 2); else { const L = 14 + sp * 1.4, clear = Math.abs(across) > 7.5; this.drive(sim, sx + s * L, sy + c * L, Math.min(TOP, Math.max(0, sp + clamp(on * 0.3, -5, clear ? 5 : on > 16 ? 3 : -2.5))), dt); }
    } else if (halted || sim.pulledOver) this.drive(sim, ...to, Math.min(RUSH, 15 + w.clearance(v.x, v.y) * 0.15, sp + 3 + Math.sqrt(8 * Math.max(0, d - 30))), dt, v, 2); // she is stopping for them, so there is nothing to chase: only not to keep her waiting
    else this.drive(sim, ...to, Math.min(TOP, sp + 1.5 + (d - 40) / 7 + 4), dt);
    if (halted && d < 48) { this.state = 'ticket'; this.writing = Math.min(1, this.writing + dt / 5); if (this.writing >= 1) { sim.emit('ticket', String(this.fine)); this.tickets++; this.rest = 600; this.state = 'leave'; this.t = 0; this.heat = this.worst = 0; this.warned = false; this.a = this.wayOut(sim); } return; }
    if (this.state === 'ticket' && !halted) { this.state = 'chase'; this.writing = 0; }
    if (sp > 5.5 * KN && d < 20) { this.grab += dt; if (this.grab > 4) { if (sim.harm) sim.caught(); else { this.worst += 10; sim.emit('ticket', String(this.fine)); this.tickets++; this.rest = 600; this.state = 'leave'; this.t = 0; this.a = this.wayOut(sim); } } } else this.grab = Math.max(0, this.grab - dt);
    // They give up once you are well off, or out of sight for long enough. Stealth suite speeds up breaking lock once LOS is broken.
    const escMult = sim.garage?.escapeSpeedMult() ?? 1;
    this.lost = d > 1300 || (d > 260 && !this.sees(sim, v)) ? this.lost + dt * escMult : Math.max(0, this.lost - dt); if (this.lost > 16 || this.t > 240 || (halted && this.t > 130)) { this.rest = 60; sim.emit('escaped', halted && d < 700 ? 'The patrol was called away' : 'They lost sight of you'); this.state = 'leave'; this.t = 0; this.a = this.wayOut(sim); this.heat = 0; }
  }
  /** Someone else's game has taken over the one that was dealing with her, or it is gone. */
  private get taken() { return !!this.v.by || (this.led && !this.units.includes(this.v)); }
  private open(sim: Scene, ax: number, ay: number, bx: number, by: number) { const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / 12); for (let i = 1; i < n; i++) if (sim.world.clearance(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n) < 7) return false; return true; }
  private wayOut(sim: Sim) { let best = this.v.h, far = -1; for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8; let s = 20; while (s < 700 && sim.world.clearance(this.v.x + Math.sin(a) * s, this.v.y + Math.cos(a) * s) > 14) s += 20; const toMe = Math.cos(a - Math.atan2(sim.boat.x - this.v.x, sim.boat.y - this.v.y)); s *= toMe > 0.5 ? 0.15 : 1; if (s > far) { far = s; best = a; } } return best; }
  private chase(sim: Sim) { this.state = 'chase'; this.t = this.lost = this.grab = this.writing = 0; sim.emit('police', this.offence === 'danger' ? 'Stop the boat. That was dangerous' : 'Stop the boat and wait for them'); }
  /** Whether land stands between a boat and hers. */
  private sees(sim: Sim, o: { x: number; y: number }) { const b = sim.boat, L = Math.hypot(o.x - b.x, o.y - b.y), n = Math.ceil(L / 40); for (let i = 1; i < n; i++) if (sim.world.height(b.x + ((o.x - b.x) * i) / n, b.y + ((o.y - b.y) * i) / n) > 5) return false; return true; }
  /** Who takes notice this second, if anyone. The nearer they are, the likelier. Stealth upgrades shrink effective sight & notice rate. */
  private noticed(sim: Sim, what: Offence): 'patrol' | 'boat' | 'shore' | null {
    const b = sim.boat, N = NOTICE[what], stealth = sim.garage?.patrolSightScale() ?? 1, dim = (0.45 + 0.55 * this.light) * this.haze * stealth, k = (this.strict ** 1.5) * stealth, chance = (d: number, far: number, p: number) => (d < far * dim ? p * k * (1 - d / (far * dim)) : 0);
    for (const u of this.units) { if (adrift(u)) continue; const p = chance(Math.hypot(u.x - b.x, u.y - b.y), SIGHT.patrol, N.patrol); if (p && this.rnd!() < p * 2 && this.sees(sim, u)) return 'patrol'; }
    for (const o of sim.traffic.list) { if (o.kind === 'patrol' || isThing(o.kind) || o.kind === 'whale') continue; const p = chance(Math.hypot(o.x - b.x, o.y - b.y), SIGHT.boat, N.boat); if (p && this.rnd!() < p && this.sees(sim, o)) return 'boat'; }
    for (const q of sim.world.meta.places) { if (q.mode !== 'dock') continue; const p = chance(Math.max(0, Math.hypot(q.x - b.x, q.y - b.y) - 200), SIGHT.shore, N.shore); if (p && this.rnd!() < p && this.sees(sim, q)) return 'shore'; } return null;
  }
  private nearest(sim: Sim, far: number): Vessel | null { const b = sim.boat; let best: Vessel | null = null; for (const u of this.units) { const d = Math.hypot(u.x - b.x, u.y - b.y); if (d < far && !adrift(u) && !u.by) { far = d; best = u; } } return best; }
  /** She has sunk somebody. For a while anyone who sees her calls it in, whatever she was let off before, and the fine is a big one. Sinking one of theirs brings the next one at once. */
  sank(sim: Sim, v: Vessel) {
    if (this.raid || sim.over || !this.rnd) return; this.rest = 0; this.heat = 20; this.worst = Math.min(400, this.worst + 90); this.risk = 60; this.offence = 'danger';
    if (v.kind !== 'patrol' || (this.state !== 'off' && this.state !== 'leave')) return; const u = this.nearest(sim, HAIL); if (u) { this.v = u; this.witness = 'patrol'; this.away = Math.hypot(u.x - sim.boat.x, u.y - sim.boat.y); this.chase(sim); }
  }
  /** Each patrol has a harbor to mind, where boats come and go and the limits are low. */
  private homes: { x: number; y: number }[] = [];
  /** Puts the patrols out on the water, one or two to a harbor and none too close. */
  private post(sim: Scene) {
    const R = (this.rnd = rng((Math.abs(Math.round(sim.boat.x * 7 + sim.boat.y * 13)) + 11) | 0)), w = sim.world, b = sim.boat; this.hits = sim.stats.collisions; const docks = w.meta.places.filter((p) => p.mode === 'dock'), spots = docks.length ? docks : w.meta.places.length ? w.meta.places : [{ x: b.x, y: b.y }], from = Math.floor(R() * spots.length), base = (w.meta.sights ?? []).filter((q) => q.k === 'police').map((q) => docks.find((p) => p.n === q.dock) ?? q);
    // One at every police station, then one to a harbor for as many as a place this size needs.
    const n = clamp(base.length + docks.length, FEWEST, MOST); while (this.units.length > n) this.units.pop(); while (this.units.length < n) this.units.push(Police.unit(this.units.length)); this.v = this.units[0]; this.homes = this.units.map((_, i) => base[i] ?? spots[(from + i - base.length) % spots.length]);
    for (const [n, u] of this.units.entries()) { const at = this.homes[n]; for (let i = 0; i < 600; i++) { const a = R() * 6.283, s = Math.sqrt(R()) * PATCH * (1 + Math.max(0, i - 200) / 60), x = at.x + Math.sin(a) * s, y = at.y + Math.cos(a) * s; if (w.clearance(x, y) < 45 || !w.reachable(x, y) || Math.hypot(x - b.x, y - b.y) < 450 || this.units.some((o) => o !== u && Math.hypot(o.x - x, o.y - y) < 350)) continue; Object.assign(u, { x, y, h: R() * 6.283 }); break; } if (u.x < AWAY && !sim.traffic.list.includes(u)) sim.traffic.list.push(u); }
  }
  private waiting(sim: Sim) {
    const b = sim.boat, u = this.units.find((q) => !q.by && !adrift(q)); if (!u || sim.moored || sim.over) return; for (const r of [330, 230, 430, 160]) for (let k = 0; k < 16; k++) { const a = b.h + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39, x = b.x + Math.sin(a) * r, y = b.y + Math.cos(a) * r; if (sim.world.clearance(x, y) < 20 || !this.open(sim, x, y, b.x, b.y)) continue; Object.assign(u, { x, y, h: a + Math.PI, spd: 9 }); this.v = u; this.away = r; this.chase(sim); return; }
  }
  /** An unhurried beat: from one stretch of open water to the next it can see. */
  private round(sim: Scene, u: Vessel, dt: number) {
    if (u.x >= AWAY) return; let to = this.beats.get(u.id); if (!to || Math.hypot(to[0] - u.x, to[1] - u.y) < 70 || this.rnd!() < dt / 240) { to = [u.x, u.y]; const at = this.homes[this.units.indexOf(u)] ?? u, far = Math.max(PATCH, Math.hypot(u.x - at.x, u.y - at.y)); for (let i = 0; i < 28; i++) { const boxed = i > 13, a = u.h + (this.rnd!() - 0.5) * (boxed ? 6.283 : 2 + i * 0.5), s = (boxed ? 90 : 300) + this.rnd!() * 1100, x = u.x + Math.sin(a) * s, y = u.y + Math.cos(a) * s; if (sim.world.reachable(x, y) && sim.world.clearance(x, y) > (boxed ? 25 : 45) && Math.hypot(x - at.x, y - at.y) < (boxed ? far + 1100 : far) && /* with nowhere like that in sight, any way out will do */ this.open(sim, u.x, u.y, x, y)) { to = [x, y]; break; } } this.beats.set(u.id, to); } this.drive(sim, ...to, 4.5, dt, u);
  }
  /** Round the piers and headlands to somewhere they cannot head straight for, by the same charts the boat uses. */
  private way(sim: Sim, u: Vessel, x: number, y: number): [number, number] {
    const p = this.route, n = p.length; if (sim.t > this.ask || (n && Math.hypot(p[n - 2] - x, p[n - 1] - y) > 150 && sim.t > this.ask - 5)) { this.ask = sim.t + 8; const seq = ++this.waySeq; void Promise.resolve(sim.plan(u.x, u.y, x, y)).then((r) => { if (seq === this.waySeq) this.route = r ?? []; }); }
    for (let i = n - 2; i >= 0; i -= 2) if (Math.hypot(p[i] - u.x, p[i + 1] - u.y) < 700 && this.open(sim, u.x, u.y, p[i], p[i + 1])) return [p[i], p[i + 1]]; return this.toward(sim, u, x, y);
  }
  /** The next point to make for on the way to a place, round whatever is in between. */
  private toward(sim: Sim, u: Vessel, x: number, y: number): [number, number] { if (this.open(sim, u.x, u.y, x, y)) return [x, y]; let best: [number, number] = [x, y], score = Infinity; const L = 260; for (let k = -6; k <= 6; k++) { const a = Math.atan2(x - u.x, y - u.y) + k * 0.4, px = u.x + Math.sin(a) * L, py = u.y + Math.cos(a) * L; if (!this.open(sim, u.x, u.y, px, py)) continue; const s = Math.hypot(x - px, y - py) + 60 * Math.abs(wrap(a - u.h)); if (s < score) { score = s; best = [px, py]; } } return best; }
  /** The boats anywhere near one of them, listed afresh once a second: most of what is out there never matters to it. */
  private crowd = new Map<Vessel, { t: number; n: number; list: Vessel[] }>();
  private around(sim: Scene, v: Vessel): Vessel[] {
    const all = sim.traffic.list, c = this.crowd.get(v); if (c && sim.t >= c.t && sim.t < c.t + 1 && c.n === all.length) return c.list; const list: Vessel[] = []; for (const o of all) if (Math.abs(o.x - v.x) < 480 && Math.abs(o.y - v.y) < 480) list.push(o);
    this.crowd.set(v, { t: sim.t - (c ? 0 : (v.id % 8) / 8), n: all.length, list }); return list; // not all in the same step
  }
  private drive(sim: Scene, tx: number, ty: number, want: number, dt: number, v = this.v, push = 1) {
    if (adrift(v)) { const k = Math.exp(-dt / 4); v.spd *= k; v.px = (v.px ?? 0) * k; v.py = (v.py ?? 0) * k; v.turn = 0; v.vx = Math.sin(v.h) * v.spd + v.px; v.vy = Math.cos(v.h) * v.spd + v.py; if (sim.world.depth(v.x + v.vx * dt, v.y + v.vy * dt) > 0.8) { v.x += v.vx * dt; v.y += v.vy * dt; } return; }
    let aim = Math.atan2(tx - v.x, ty - v.y); if (want <= 0.1) aim = v.h;
    // Round other boats rather than through them.
    for (const o of this.around(sim, v)) { const dx = o.x - v.x, dy = o.y - v.y, near = o.len / 2 + 25 + v.spd * 4; if (dx > near || dx < -near || dy > near || dy < -near || o === v || dx * dx + dy * dy > near * near) continue; const off = wrap(Math.atan2(dx, dy) - aim); if (Math.abs(off) < 0.7) aim -= (off < 0 ? -1 : 1) * (0.8 - Math.abs(off)); }
    // Room ahead comes first: with the shore close under the bow, turn for the most open water on offer.
    const W = sim.world, room = (a: number) => Math.min(W.clearance(v.x + Math.sin(a) * 12, v.y + Math.cos(a) * 12), W.clearance(v.x + Math.sin(a) * 26, v.y + Math.cos(a) * 26)); if (want > 0.1 && room(aim) < 7) { let best = -Infinity, to = aim; for (let k = -7; k <= 8; k++) { const a = aim + (k * Math.PI) / 8, s = Math.min(30, room(a)) - Math.abs(k) * 1.2; if (s > best) { best = s; to = a; } } aim = to; }
    // Off duty with her, they give her room like anyone else.
    if (v !== this.v || this.state === 'off' || this.state === 'leave') { const b = sim.boat, dx = b.x - v.x, dy = b.y - v.y, d = Math.hypot(dx, dy), off = wrap(Math.atan2(dx, dy) - aim); if (d < 22 + v.spd * 5) { if (Math.abs(off) < 1) aim -= (off < 0 ? -1 : 1) * (1.2 - Math.abs(off)); if (d < 22 && Math.abs(wrap(Math.atan2(dx, dy) - v.h)) < 0.9) want = Math.min(want, 1); } }
    const j = this.jam.get(v.id); if (j) { aim = j.a; want = Math.min(4, Math.max(want, 3)); if ((j.t -= dt) <= 0) this.jam.delete(v.id); }
    const err = wrap(aim - v.h), top = j ? 0.7 : 0.55 * clamp(v.spd / 3, 0.3, 1); if (Math.abs(err) > 0.6) want = Math.min(want, 7); v.spd += clamp(want - v.spd, -3.2 * push * dt, 2.2 * push * dt); const turn = clamp(err * 1.6, -top, top); v.h = wrap(v.h + turn * dt); v.turn = turn;
    v.vx = Math.sin(v.h) * v.spd + (v.px ?? 0); v.vy = Math.cos(v.h) * v.spd + (v.py ?? 0); if (v.px || v.py) { const k = Math.exp(-dt / 2); v.px! *= k; v.py! *= k; }
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt; if (sim.world.clearance(nx, ny) >= Math.min(8.5, sim.world.clearance(v.x, v.y))) { v.x = nx; v.y = ny; } else { // up against something: back out towards the most open water
      v.spd *= 0.9; let best = -1, a = v.h; for (let k = 0; k < 16; k++) { const q = (k * Math.PI) / 8, s = Math.min(...[3, 9, 18].map((r) => W.clearance(v.x + Math.sin(q) * r, v.y + Math.cos(q) * r))); if (s > best) { best = s; a = q; } } this.jam.set(v.id, { t: 4, a });
    }
  }
}
