// Ride-Share: people waiting at the docks who will pay to be somewhere else. Offers, fares, the trip itself, and what they thought of it.
import type { Sim } from './sim.ts';
import type { Place, World } from './world.ts';
import type { Station } from './stations.ts';
import { stations } from './stations.ts';
import { readLook, stranger, type Look } from './look.ts';
import { crippled } from './damage.ts';

/** `offer`: waiting for an answer. `pickup`: on the way to them. `board` and `leave`: stepping on and off. `ride`: under way. */
export type Leg = 'offer' | 'pickup' | 'board' | 'ride' | 'leave';
export interface Ride { from: Place; to: Place; people: Look[]; name: string; nmi: number; /** What they pay, before any tip. */ fare: number; /** How far away they were waiting when they asked. */ away: number; busy: number; leg: Leg; /** Seconds in this leg. */ t: number; stars: number; /** Seconds the trip ought to take. */ due: number; clock: number; /** The boat was driving itself when the leg began, so it carries on by itself. */ drive: boolean; /** Set when they get off without paying. */ void: boolean }
export interface Receipt { name: string; to: string; fare: number; tip: number; stars: number; said: string }
export const OFFER = 30, CREW = 6;
/** The first few rides are short hops, and the range opens up as you go. In metres, as the gull flies. */
export const reachOf = (count: number) => (count < 3 ? 2800 : count < 6 ? 5200 : Infinity);
const NMI = 1852, NAMES = 'Ada Ben Cleo Dev Esme Finn Gia Hugo Ines Jonah Kaya Leo Mina Noor Otis Priya Quinn Rosa Sami Tess Uma Vik Wren Yuki Zane'.split(' ');
/** Longer trips and bigger parties pay more, and so does a busy spell. Going a long way to fetch them is paid at about what it costs. */
export const fareFor = (nmi: number, people: number, busy = 1, away = 0) => Math.round((9 + 5 * people + nmi * (6.5 + 2.4 * people)) * busy + away * 4);
export const partyName = (r: Pick<Ride, 'name' | 'people'>) => { const n = r.people.length - 1; return n ? `${r.name} and ${n} other${n > 1 ? 's' : ''}` : r.name; };
/** Seconds it takes a party to step on or off. */
export const stepping = (n: number) => 7 + n * 1.6;
const THANKS = { good: ['Smoothest ride on the bay.', 'I forgot nobody was driving.', 'Better than the ferry.', 'Your captain is very quiet. I like that.', 'Is he a sock? Five stars either way.'], fair: ['It got us there.', 'A bit bumpy, but the view was nice.', 'I spilled my coffee. Twice.'], poor: ['I would like to speak to the sock.', 'I kissed the dock when we got here.', 'Next time I will swim.'] };
const CHAT = ['So nobody is driving?', 'Is that a sock?', 'Does it always talk about kilowatt hours?', 'My cousin gets seasick just looking at boats.', 'Can we wave at the sea lions?', 'How much was this boat?', 'Do you take cards?', 'I had a dream about an artifact once.'];

export class Rides {
  on = false; ride: Ride | null = null; last: Receipt | null = null;
  /** Whether the skipper is a sock, for those who remark on it. */ sock = true;
  /** Rides finished, dollars earned, and the average of the stars. */
  count = 0; total = 0; rating = 5; private rest = 5; private R: () => number; private hurt = 0; private hits = 0; private tickets = 0; private chats = 0; private near: string | null = null;
  constructor(R: () => number = Math.random) { this.R = R; }
  private pick<T>(a: readonly T[]) { return a[Math.min(a.length - 1, Math.floor(this.R() * a.length))]; }
  /** Something somebody might say here and now: not about a sock who isn't one, or a boat that drives itself when it didn't. */
  private remark(a: readonly string[], drive: boolean) { return this.pick(a.filter((s) => (this.sock || !/sock/i.test(s)) && (drive || !/driving/i.test(s)))); }
  /** Somebody is counting on the boat. */
  get busy() { const r = this.ride; return !!r && r.leg !== 'offer' && r.leg !== 'leave' && !r.void; }
  get aboard() { return !!this.ride && (this.ride.leg === 'ride' || this.ride.leg === 'leave'); }

  /** Moves things along by `dt` seconds of the sim and `wall` seconds of the player's own time. Returns what has just happened. */
  step(sim: Sim, dt: number, wall = dt): 'offer' | 'gone' | 'boarding' | 'aboard' | 'paid' | 'left' | 'chat' | null {
    const r = this.ride; if (sim.over) { if (this.aboard && !r!.void && r!.leg === 'ride') this.score(1); this.clear(); return null; }
    if (!r) { if (!this.on) return null; this.rest -= wall; if (this.rest > 0 || (sim.ap.goal && !sim.moored) || sim.pulledOver || sim.tying || crippled(sim.body)) return null; this.ride = this.find(sim); this.rest = this.ride ? (12 + this.R() * 14) * (1 + (5 - this.rating) * 0.3) : 6; return this.ride ? 'offer' : null; }
    if (r.leg === 'offer') { r.t += wall; if (r.t > OFFER || !this.on) { this.ride = null; return 'gone'; } return null; }
    r.t += dt; const m = sim.moored; if (!m) r.drive = sim.ap.engaged; // whoever brings her in decides who takes her out again
    const at = (p: Place) => !!m && Math.hypot(m.x - p.x, m.y - p.y) < 560;
    if (r.leg === 'pickup') { if (at(r.from)) { this.to(r, 'board'); return 'boarding'; } this.carryOn(sim, r, r.from); return null; }
    if (r.leg === 'board') {
      if (!m) { this.to(r, 'pickup'); return null; } if (r.t < stepping(r.people.length)) return null;
      this.to(r, 'ride'); r.clock = 0; this.hurt = this.damage(sim); this.hits = sim.stats.collisions + sim.stats.groundings; this.tickets = sim.police?.tickets ?? 0; this.chats = 0; this.sail(sim, r.to); return 'aboard';
    }
    if (r.leg === 'ride') {
      r.clock += dt; this.judge(sim, r, dt); if (!r.void && at(r.to)) return this.settle(r); if (r.void && m) { this.to(r, 'leave'); return 'left'; }
      if (!r.void) this.carryOn(sim, r, r.to); if (this.chats < 2 && r.clock > (this.chats + 0.5) * r.due * 0.36 && !m) { this.chats++; this.near = this.remark(CHAT, r.drive); return 'chat'; } return null;
    }
    if (r.t > stepping(r.people.length) + 5 || !m) { this.ride = null; this.rest = 8 + this.R() * 10; } return null;
  }
  /** What one of them has just said. */
  get line() { return this.near ?? ''; }

  /** Takes the job. Unless the player is steering, the boat sets off for them by itself. */
  accept(sim: Sim) { const r = this.ride; if (!r || r.leg !== 'offer') return; r.drive = sim.selfDriving && (sim.ap.engaged || !!sim.moored || !!sim.anchor); this.to(r, 'pickup'); if (!(sim.moored && Math.hypot(sim.moored.x - r.from.x, sim.moored.y - r.from.y) < 560)) this.sail(sim, r.from); }
  /** Where the boat is wanted next, if she isn't heading there already. */
  astray(sim: Sim): Place | null { const r = this.ride, p = r && !r.void ? (r.leg === 'pickup' ? r.from : r.leg === 'ride' ? r.to : null) : null, g = sim.ap.goal, near = (q: { x: number; y: number } | null) => !!q && Math.hypot(q.x - p!.x, q.y - p!.y) < 600; return !p || near(g) || near(sim.moored) || (sim.moored && r!.drive) ? null : p; }
  /** Sets course for them again after going somewhere else, and lets the boat drive if it may. */
  back(sim: Sim) { const p = this.astray(sim), r = this.ride; if (!p || !r) return; r.drive = sim.selfDriving; this.sail(sim, p); }
  decline() { if (this.ride?.leg === 'offer') { this.ride = null; this.rest = 10 + this.R() * 14; } }
  /** Calls it off. Anyone aboard gets off at the next dock without paying. */
  cancel(sim: Sim) { const r = this.ride; if (!r) return; if (r.leg !== 'ride') { if (r.leg !== 'leave') this.ride = null; this.rest = 15; return; } r.void = true; this.score(1); if (sim.ap.goal && sim.ap.goal.name === r.to.n) { const g = sim.nearestDock(); if (g) sim.setDestination(g); } }
  clear() { this.ride = null; this.rest = 10; }
  /** A new game: nobody has heard of you. */
  reset() { this.clear(); this.last = null; this.count = this.total = 0; this.rating = 5; }

  /** The ride under way, written down so a reload does not leave anybody standing on a dock. */
  save(): string { const r = this.ride; return r && r.leg !== 'offer' ? JSON.stringify({ ...r, from: r.from.n, to: r.to.n }) : ''; }
  /** Picks up what `save` wrote, if it makes sense on this map. */
  load(text: string | null, sim: Sim) {
    try {
      const j = JSON.parse(text || 'null') as (Omit<Ride, 'from' | 'to'> & { from: string; to: string }) | null, w: World = sim.world, dock = (n: string) => w.meta.places.find((p) => p.mode === 'dock' && p.n === n); if (!j) return; const from = dock(j.from), to = dock(j.to);
      if (!from || !to || !['pickup', 'board', 'ride', 'leave'].includes(j.leg) || !Array.isArray(j.people) || !j.people.length || j.people.length > CREW || typeof j.name !== 'string' || [j.nmi, j.fare, j.away, j.busy, j.t, j.stars, j.due, j.clock].some((v) => !Number.isFinite(v))) return;
      this.ride = { ...j, from, to, people: j.people.map((l) => readLook(JSON.stringify(l))), drive: j.drive === true, void: j.void === true }; this.hurt = this.damage(sim); this.hits = sim.stats.collisions + sim.stats.groundings; this.tickets = sim.police?.tickets ?? 0; this.chats = 1;
    } catch { /* nobody aboard, then */ }
  }

  private to(r: Ride, l: Leg) { r.leg = l; r.t = 0; }
  private sail(sim: Sim, p: Place) { const g = sim.resolve(p.x, p.y, p.n, 'dock'); if (!g) return; const r = this.ride!, go = r.drive; sim.setDestination(g); if (go && sim.selfDriving) sim.engage(); }
  /** After a stop somewhere else, to charge for instance, sets off again once there is enough in the battery. */
  private carryOn(sim: Sim, r: Ride, p: Place) { if (r.drive && sim.selfDriving && !crippled(sim.body) && sim.moored && !sim.ap.engaged && r.t > 6 && sim.charge > sim.chargeFor(Math.hypot(p.x - sim.boat.x, p.y - sim.boat.y) * 1.4, sim.ap.cruiseKn) + 0.12) { r.t = 0; this.sail(sim, p); } }
  private damage(sim: Sim) { const b = sim.body; return 3 - b.hull - b.motors - b.steering; }
  /** Bumps, tickets, a wild ride and being late all cost stars. */
  private judge(sim: Sim, r: Ride, dt: number) {
    const h = sim.stats.collisions + sim.stats.groundings, d = this.damage(sim), n = sim.police?.tickets ?? 0; if (h > this.hits) { r.stars -= 0.5 * (h - this.hits) + Math.max(0, d - this.hurt) * 6; this.hits = h; } this.hurt = d; if (n > this.tickets) { r.stars -= 1; this.tickets = n; }
    const roll = Math.abs(sim.boat.roll); if (roll > 0.24) r.stars -= (roll - 0.24) * 3.6 * dt; if (r.clock > r.due * 1.25) r.stars -= 0.0022 * dt; r.stars = Math.max(1, r.stars);
  }
  /** The first few marks count for less, so one bad day does not finish you. */
  private score(s: number) { const n = Math.min(this.count, 40) + 4; this.rating = (this.rating * n + s) / (n + 1); }
  private settle(r: Ride): 'paid' { const s = Math.round(r.stars * 2) / 2, tip = s >= 3 ? Math.round(r.fare * (s - 2.5) * 0.09) : 0; this.score(s); this.count++; this.total += r.fare + tip; this.last = { name: r.name, to: r.to.n, fare: r.fare, tip, stars: s, said: this.remark(s >= 4.5 ? THANKS.good : s >= 3 ? THANKS.fair : THANKS.poor, r.drive) }; this.to(r, 'leave'); return 'paid'; }

  /** Somebody at a harbour within easy reach, going somewhere the battery can manage. */
  private find(sim: Sim): Ride | null {
    const b = sim.boat, all = stations(sim.world).filter((s) => s.berths.length), d = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y), place = (s: Station) => sim.world.meta.places.find((p) => p.n === s.name)!, need = (m: number) => sim.chargeFor(m * 1.35, Math.min(24, sim.ap.cruiseKn));
    // Up to four harbours close by, where somebody could be waiting. New skippers are sent on short hops, starting from where they are tied up if they are.
    const reach = reachOf(this.count), left = Math.max(sim.charge, sim.moored ? sim.shore.charge : 0) - 0.12, from = all.filter((s) => d(s, b) < Math.min(7500, reach * 1.5)).sort((p, q) => d(p, b) - d(q, b)).slice(0, this.count < 3 ? 2 : 4), f = sim.moored && this.R() < (this.count < 3 ? 1 : 0.5) ? from[0] : from.length ? this.pick(from) : null; if (!f) return null;
    const far = all.filter((s) => s !== f && d(s, f) > 1500 && need(d(b, f) + d(f, s)) < left).sort((p, q) => d(p, f) - d(q, f)), to = far.filter((s, i) => i === 0 || d(s, f) < reach); if (!to.length) return null;
    const t = this.pick(to), q = this.R(), n = q < 0.34 ? 1 : q < 0.62 ? 2 : q < 0.78 ? 3 : q < 0.89 ? 4 : q < 0.96 ? 5 : CREW, busy = this.R() < 0.22 ? 1.2 + Math.round(this.R() * 6) / 10 : 1, nmi = (d(f, t) * 1.12) / NMI, away = d(f, b) < 560 ? 0 : (d(f, b) * 1.12) / NMI, people = Array.from({ length: n }, () => stranger(this.R));
    return { from: place(f), to: place(t), people, name: this.pick(NAMES), nmi, fare: fareFor(nmi, n, busy, away), away, busy, leg: 'offer', t: 0, stars: 5, due: (nmi / 14) * 3600 + 420, clock: 0, drive: true, void: false };
  }
}
