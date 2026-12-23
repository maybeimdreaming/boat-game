// Ride-Share: people waiting at the docks who will pay to be somewhere else. Most trips are shared: several people and groups get on
// together, each is dropped at a dock of their own, and each pays on the way off.
import type { Sim } from './sim.ts';
import type { Place, World } from './world.ts';
import type { Station } from './stations.ts';
import { stations } from './stations.ts';
import { readLook, stranger, type Look } from './look.ts';
import { crippled } from './damage.ts';

/** `offer`: waiting for an answer. `pickup`: on the way to them. `board` and `leave`: stepping on and off. `ride`: under way. */
export type Leg = 'offer' | 'pickup' | 'board' | 'ride' | 'leave';
/** Somebody on their own, or a group, who pay together and get off together. */
export interface Party { name: string; people: Look[]; to: Place; nmi: number; /** What they pay, before any tip. */ fare: number; stars: number; /** Seconds from setting off that it ought to take to get them there. */ due: number; /** They have got on. */ on: boolean; /** They have got off. */ out: boolean }
export interface Ride { /** Where people are getting on, or last did. */ from: Place; /** The next stop. */ to: Place; /** In the order they are dropped off. */ parties: Party[]; /** How far away they were waiting when they asked. */ away: number; busy: number; leg: Leg; /** Seconds in this leg. */ t: number; clock: number; /** The boat was driving itself when the leg began, so it carries on by itself. */ drive: boolean; /** Set when they get off without paying. */ void: boolean; /** How many times somebody has joined along the way. */ joins: number }
export interface Receipt { name: string; to: string; fare: number; tip: number; stars: number; said: string }
/** The parties still to be delivered, how many people that is, what they will pay, and the docks they want in turn. */
export const waiting = (r: Ride) => r.parties.filter((p) => !p.out), heads = (l: Party[]) => l.reduce((n, p) => n + p.people.length, 0), worth = (l: Party[]) => l.reduce((n, p) => n + p.fare, 0), stops = (r: Ride) => [...new Set(waiting(r).map((p) => p.to))];
/** Names in a row: Ada, Ben and Cleo. */
export const listed = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
/** Seconds an offer stands, seats for passengers, and what sharing the boat takes off a fare. */
export const OFFER = 30, CREW = 6, SHARED = 0.85;
/** How often somebody is waiting to join at a stop, and how many times that can happen on one trip. */
const JOIN = 0.65, JOINS = 2;
/** The first few rides are short hops, and the range opens up as you go. In metres, as the gull flies. */
export const reachOf = (count: number) => (count < 3 ? 2800 : count < 6 ? 5200 : Infinity);
const NMI = 1852, NAMES = 'Ada Ben Cleo Dev Esme Finn Gia Hugo Ines Jonah Kaya Leo Mina Noor Otis Priya Quinn Rosa Sami Tess Uma Vik Wren Yuki Zane'.split(' ');
/** Longer trips and bigger parties pay more, and so does a busy spell. Going a long way to fetch them is paid at about what it costs. */
export const fareFor = (nmi: number, people: number, busy = 1, away = 0) => Math.round((9 + 5 * people + nmi * (6.5 + 2.4 * people)) * busy + away * 4);
export const partyName = (r: Pick<Party, 'name' | 'people'>) => { const n = r.people.length - 1; return n ? `${r.name} and ${n} other${n > 1 ? 's' : ''}` : r.name; };
/** Seconds it takes a party to step on or off. */
export const stepping = (n: number) => 7 + n * 1.6;
const THANKS = { good: ['Smoothest ride on the bay.', 'I forgot nobody was driving.', 'Better than the ferry.', 'Your captain is very quiet. I like that.', 'Is he a sock? Five stars either way.'], fair: ['It got us there.', 'A bit bumpy, but the view was nice.', 'I spilled my coffee. Twice.'], poor: ['I would like to speak to the sock.', 'I kissed the dock when we got here.', 'Next time I will swim.'] };
const CHAT = ['So nobody is driving?', 'Is that a sock?', 'Does it always talk about kilowatt hours?', 'My cousin gets seasick just looking at boats.', 'Can we wave at the sea lions?', 'How much was this boat?', 'Do you take cards?', 'I had a dream about an artifact once.'];

interface Spot { x: number; y: number }
const gap = (p: Spot, q: Spot) => Math.hypot(p.x - q.x, p.y - q.y), bySize = (k: number) => (k < 0.46 ? 1 : k < 0.76 ? 2 : k < 0.91 ? 3 : 4);
/** The longest trip on offer, in metres, for somebody with this many behind them. */
const longest = (count: number) => (count < 3 ? 7500 : count < 6 ? 10_500 : 16_000);
/** The shortest way round a few docks from a starting point, and how long it is. */
function shortest<T extends Spot>(from: Spot, l: T[]): { m: number; l: T[] } { let best = { m: Infinity, l }; const go = (at: Spot, rest: T[], m: number, done: T[]) => { if (!rest.length) { if (m < best.m) best = { m, l: done }; return; } for (const s of rest) go(s, rest.filter((o) => o !== s), m + gap(at, s), [...done, s]); }; go(from, l, 0, []); return best; }

export class Rides {
  on = false; ride: Ride | null = null; last: Receipt | null = null;
  /** Whether the skipper is a sock, for those who remark on it. */ sock = true;
  /** Trips finished, dollars earned, and the average of the stars. */
  count = 0; total = 0; rating = 5; private rest = 5; private R: () => number; private hurt = 0; private hits = 0; private tickets = 0; private chats = 0; private near: string | null = null; private off = 0; /** Requests turned down or left to lapse in a row. */ private snubs = 0; /** Who is speaking. */ who = '';
  constructor(R: () => number = Math.random) { this.R = R; }
  private pick<T>(a: readonly T[]) { return a[Math.min(a.length - 1, Math.floor(this.R() * a.length))]; }
  /** Something somebody might say here and now: not about a sock who isn't one, or a boat that drives itself when it didn't. */
  private remark(a: readonly string[], drive: boolean) { return this.pick(a.filter((s) => (this.sock || !/sock/i.test(s)) && (drive || !/driving/i.test(s)))); }
  /** Somebody is counting on the boat. */
  get busy() { const r = this.ride; return !!r && r.leg !== 'offer' && !r.void && waiting(r).length > 0; }
  get aboard() { return !!this.ride && (this.ride.leg === 'ride' || this.ride.leg === 'leave'); }

  /** Moves things along by `dt` seconds of the sim and `wall` seconds of the player's own time. Returns what has just happened. */
  step(sim: Sim, dt: number, wall = dt): 'offer' | 'gone' | 'boarding' | 'aboard' | 'paid' | 'next' | 'joined' | 'left' | 'chat' | null {
    const r = this.ride; if (sim.over) { if (this.aboard && !r!.void && r!.leg === 'ride') this.score(1); this.clear(); return null; }
    if (!r) { if (!this.on) return null; this.rest -= wall; if (this.rest > 0 || (sim.ap.goal && !sim.moored) || sim.pulledOver || sim.tying || crippled(sim.body)) return null; this.ride = this.find(sim); this.rest = this.ride ? (12 + this.R() * 14) * (1 + (5 - this.rating) * 0.3) : 6; return this.ride ? 'offer' : null; }
    if (r.leg === 'offer') { r.t += wall; if (r.t > OFFER || !this.on) { this.snub(); return 'gone'; } return null; }
    if (!sim.moored && (r.leg === 'board' || r.leg === 'leave') && waiting(r).some((p) => p.on)) { this.shut(r); this.to(r, 'ride'); return 'next'; } // cast off early, with some of them still aboard
    r.t += dt; const m = sim.moored; if (!m) r.drive = sim.ap.engaged; // whoever brings her in decides who takes her out again
    const at = (p: Place) => !!m && Math.hypot(m.x - p.x, m.y - p.y) < 560;
    if (r.leg === 'pickup') { if (at(r.from)) { this.to(r, 'board'); return 'boarding'; } this.carryOn(sim, r, r.from); return null; }
    if (r.leg === 'board') {
      if (!m) { this.to(r, 'pickup'); return null; } const fresh = waiting(r).filter((p) => !p.on), join = fresh.length < waiting(r).length; if (r.t < stepping(heads(fresh))) return null; for (const p of fresh) p.on = true; if (join) { this.to(r, 'ride'); this.sail(sim, r.to); return 'next'; }
      this.to(r, 'ride'); r.clock = 0; this.hurt = this.damage(sim); this.hits = sim.stats.collisions + sim.stats.groundings; this.tickets = sim.police?.tickets ?? 0; this.chats = 0; this.sail(sim, r.to); return 'aboard';
    }
    if (r.leg === 'ride') {
      r.clock += dt; this.judge(sim, r, dt); const here = r.void ? [] : waiting(r).filter((p) => p.on && at(p.to)); if (here.length) return this.settle(sim, r, here); if (r.void && m) { this.off = heads(waiting(r)); for (const p of r.parties) p.out = true; this.to(r, 'leave'); return 'left'; }
      if (!r.void) this.carryOn(sim, r, r.to); if (this.chats < 2 && r.clock > (this.chats + 0.5) * r.parties[r.parties.length - 1].due * 0.36 && !m) { this.chats++; this.who = this.pick(waiting(r)).name; this.near = this.remark(CHAT, r.drive); return 'chat'; } return null;
    }
    if (waiting(r).length) { if (r.t < stepping(this.off) && m) return null; if (waiting(r).some((p) => !p.on)) { this.to(r, 'board'); return 'joined'; } this.to(r, 'ride'); r.to = waiting(r)[0].to; if (m) this.sail(sim, r.to); return 'next'; }
    if (r.t > stepping(this.off) + 5 || !m) { this.ride = null; this.rest = 8 + this.R() * 10; } return null;
  }
  /** What one of them has just said. */
  get line() { return this.near ?? ''; }

  /** Takes the job. Unless the player is steering, the boat sets off for them by itself. */
  accept(sim: Sim) { const r = this.ride; if (!r || r.leg !== 'offer') return; this.snubs = 0; r.drive = sim.selfDriving && (sim.ap.engaged || !!sim.moored || !!sim.anchor); this.to(r, 'pickup'); if (!(sim.moored && Math.hypot(sim.moored.x - r.from.x, sim.moored.y - r.from.y) < 560)) this.sail(sim, r.from); }
  /** Where the boat is wanted next, if she isn't heading there already. */
  astray(sim: Sim): Place | null {
    const r = this.ride, want = !r || r.void ? [] : r.leg === 'pickup' ? [r.from] : r.leg === 'ride' ? stops(r) : [], g = sim.ap.goal, near = (q: { x: number; y: number } | null) => !!q && want.some((p) => Math.hypot(q.x - p.x, q.y - p.y) < 600);
    return !want.length || near(g) || near(sim.moored) || (sim.moored && r!.drive) ? null : want[0]; // any of their docks will do, in any order
  }
  /** Sets course for them again after going somewhere else, and lets the boat drive if it may. */
  back(sim: Sim) { const p = this.astray(sim), r = this.ride; if (!p || !r) return; r.drive = sim.selfDriving; this.sail(sim, p); }
  decline() { if (this.ride?.leg === 'offer') this.snub(); }
  /** Asks less and less often while nobody is interested. */
  private snub() { this.ride = null; this.snubs = Math.min(6, this.snubs + 1); this.rest = (22 + this.R() * 14) * this.snubs; }
  /** Calls it off. Anyone aboard gets off at the next dock without paying. */
  cancel(sim: Sim) {
    const r = this.ride; if (!r) return; if (!waiting(r).some((p) => p.on)) { if (r.leg !== 'leave') this.ride = null; this.rest = 15; return; }
    this.shut(r); r.void = true; this.score(1); if (r.leg !== 'ride') this.to(r, 'ride'); if (sim.ap.goal && !sim.moored && stops(r).some((p) => p.n === sim.ap.goal!.name)) { const g = sim.nearestDock(); if (g) sim.setDestination(g); }
  }
  /** Leaves behind anyone who had not got on yet. */
  private shut(r: Ride) { r.parties = r.parties.filter((p) => p.on); const w = waiting(r); if (w.length) r.to = w[0].to; }
  clear() { this.ride = null; this.rest = 10; }
  /** A new game: nobody has heard of you. */
  reset() { this.clear(); this.snubs = 0; this.last = null; this.count = this.total = 0; this.rating = 5; }

  /** The ride under way, written down so a reload does not leave anybody standing on a dock. */
  save(): string { const r = this.ride; return r && r.leg !== 'offer' ? JSON.stringify({ ...r, from: r.from.n, to: r.to.n, parties: r.parties.map((p) => ({ ...p, to: p.to.n })) }) : ''; }
  /** Picks up what `save` wrote, if it makes sense on this map. */
  load(text: string | null, sim: Sim) {
    try {
      type Flat<T extends { to: Place }> = Omit<T, 'to' | 'from' | 'parties'> & { to: string }; const j = JSON.parse(text || 'null') as (Flat<Ride> & { from: string; parties: Flat<Party>[] }) | null, w: World = sim.world, dock = (n: string) => w.meta.places.find((p) => p.mode === 'dock' && p.n === n), fine = (...a: number[]) => a.every((v) => Number.isFinite(v)); if (!j) return;
      const from = dock(j.from), to = dock(j.to); if (!from || !to || !['pickup', 'board', 'ride', 'leave'].includes(j.leg) || !fine(j.away, j.busy, j.t, j.clock, j.joins) || !Array.isArray(j.parties) || !j.parties.length) return;
      const parties = j.parties.map((p): Party | null => { const to = dock(p.to); return to && typeof p.name === 'string' && Array.isArray(p.people) && p.people.length && fine(p.nmi, p.fare, p.stars, p.due) ? { name: p.name, people: p.people.map((l) => readLook(JSON.stringify(l))), to, nmi: p.nmi, fare: p.fare, stars: p.stars, due: p.due, on: p.on === true, out: p.out === true } : null; }).filter((p) => p !== null); if (parties.length !== j.parties.length || heads(parties.filter((p) => !p.out)) > CREW) return;
      this.ride = { from, to, parties, away: j.away, busy: j.busy, leg: j.leg, t: j.t, clock: j.clock, drive: j.drive === true, void: j.void === true, joins: j.joins }; this.off = 0; this.hurt = this.damage(sim); this.hits = sim.stats.collisions + sim.stats.groundings; this.tickets = sim.police?.tickets ?? 0; this.chats = 1;
    } catch { /* nobody aboard, then */ }
  }

  private to(r: Ride, l: Leg) { r.leg = l; r.t = 0; }
  private sail(sim: Sim, p: Place) { const g = sim.resolve(p.x, p.y, p.n, 'dock'); if (!g) return; const r = this.ride!, go = r.drive; sim.setDestination(g); if (go && sim.selfDriving) sim.engage(); }
  /** After a stop somewhere else, to charge for instance, sets off again once there is enough in the battery. */
  private carryOn(sim: Sim, r: Ride, p: Place) { if (r.drive && sim.selfDriving && !crippled(sim.body) && sim.moored && !sim.ap.engaged && r.t > 6 && sim.charge > sim.chargeFor(Math.hypot(p.x - sim.boat.x, p.y - sim.boat.y) * 1.4, sim.ap.cruiseKn) + 0.12) { r.t = 0; this.sail(sim, p); } }
  private damage(sim: Sim) { const b = sim.body; return 3 - b.hull - b.motors - b.steering; }
  /** Bumps, tickets, a wild ride and being late all cost stars. */
  private judge(sim: Sim, r: Ride, dt: number) {
    const h = sim.stats.collisions + sim.stats.groundings, d = this.damage(sim), n = sim.police?.tickets ?? 0, roll = Math.abs(sim.boat.roll); let cost = 0; if (h > this.hits) { cost += 0.5 * (h - this.hits) + Math.max(0, d - this.hurt) * 6; this.hits = h; } this.hurt = d; if (n > this.tickets) { cost += 1; this.tickets = n; }
    if (roll > 0.24) cost += (roll - 0.24) * 3.6 * dt; for (const p of waiting(r)) p.stars = Math.max(1, p.stars - cost - (r.clock > p.due * 1.25 ? 0.0022 * dt : 0));
  }
  /** The first few marks count for less, so one bad day does not finish you. */
  private score(s: number) { const n = Math.min(this.count, 40) + 4; this.rating = (this.rating * n + s) / (n + 1); }
  /** Everyone for this dock pays and gets off. The trip is done when the last of them has. */
  private settle(sim: Sim, r: Ride, here: Party[]): 'paid' {
    let fare = 0, tip = 0, marks = 0; for (const p of here) { const s = Math.round(p.stars * 2) / 2; p.out = true; this.score(s); marks += s; fare += p.fare; tip += s >= 3 ? Math.round(p.fare * (s - 2.5) * 0.09) : 0; }
    const s = marks / here.length; this.off = heads(here); this.total += fare + tip; if (waiting(r).length) this.hail(sim, r, here[0].to); else this.count++; this.last = { name: listed(here.map((p) => p.name)), to: here[0].to.n, fare, tip, stars: s, said: this.remark(s >= 4.5 ? THANKS.good : s >= 3 ? THANKS.fair : THANKS.poor, r.drive) }; this.to(r, 'leave'); return 'paid';
  }

  /** Somebody new at a stop, if there are seats, enough in the battery, and it does not make the trip too long. The docks still to come are put back in the shortest order. */
  private hail(sim: Sim, r: Ride, here: Place) {
    const seats = CREW - heads(waiting(r)); if (!this.on || r.joins >= JOINS || seats < 1 || this.R() > JOIN) return; const now = stops(r), docks = stations(sim.world).filter((s) => s.berths.length && s.name !== here.n && gap(s, here) > 1500 && gap(s, here) < reachOf(this.count)).map((s) => sim.world.meta.places.find((p) => p.n === s.name)!);
    const ways = docks.map((to) => ({ to, w: shortest(here, now.includes(to) ? now : [...now, to]) })).filter((o) => o.w.l.length <= 3 && o.w.m < Math.max(longest(this.count) * 0.75, shortest(here, now).m * 1.05) && sim.chargeFor(o.w.m * 1.35, Math.min(24, sim.ap.cruiseKn)) < sim.charge - 0.12).sort((p, q) => p.w.m - q.w.m).slice(0, 4); if (!ways.length) return;
    const { to, w } = this.pick(ways), n = Math.min(seats, bySize(this.R())), nmi = (gap(here, to) * 1.12) / NMI, stop = w.l.indexOf(to); let m = gap(here, w.l[0]); for (let j = 1; j <= stop; j++) m += gap(w.l[j - 1], w.l[j]);
    r.parties.push({ name: this.pick(NAMES.filter((v) => !r.parties.some((p) => p.name === v))), people: Array.from({ length: n }, () => stranger(this.R)), to, nmi, fare: fareFor(nmi, n, SHARED), stars: 5, due: r.clock + (m * 1.12) / 7.2 + 420 * (stop + 1), on: false, out: false }); r.joins++; r.from = here;
    const turn = (p: Party) => (p.out ? -1 : w.l.indexOf(p.to)); r.parties.sort((p, q) => turn(p) - turn(q)); r.to = w.l[0];
  }

  /** People at a harbour within easy reach, going places the battery can manage. Usually a few parties for different docks, dropped off in the order that makes the shortest trip. */
  private find(sim: Sim): Ride | null {
    const b = sim.boat, all = stations(sim.world).filter((s) => s.berths.length), d = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y), place = (s: Station) => sim.world.meta.places.find((p) => p.n === s.name)!, need = (m: number) => sim.chargeFor(m * 1.35, Math.min(24, sim.ap.cruiseKn));
    // Up to four harbours close by, where somebody could be waiting. New skippers are sent on short hops, starting from where they are tied up if they are.
    const reach = reachOf(this.count), left = Math.max(sim.charge, sim.moored ? sim.shore.charge : 0) - 0.12, from = all.filter((s) => d(s, b) < Math.min(7500, reach * 1.5)).sort((p, q) => d(p, b) - d(q, b)).slice(0, this.count < 3 ? 2 : 4), f = sim.moored && this.R() < (this.count < 3 ? 1 : 0.5) ? from[0] : from.length ? this.pick(from) : null; if (!f) return null;
    const far = all.filter((s) => s !== f && d(s, f) > 1500 && need(d(b, f) + d(f, s)) < left).sort((p, q) => d(p, f) - d(q, f)), to = far.filter((s, i) => i === 0 || d(s, f) < reach); if (!to.length) return null;
    const fresh = this.count < 3, q = this.R(), many = fresh ? (q < 0.2 ? 1 : 2) : q < 0.2 ? 1 : q < 0.5 ? 2 : q < 0.82 ? 3 : 4, long = longest(this.count);
    const round = (l: Station[]) => shortest(f, l);
    let way = round([this.pick(to)]); const bound: Station[] = [way.l[0]]; for (let i = 1; i < many; i++) { const more = way.l.length < 3 ? to.map((s) => (way.l.includes(s) ? null : { s, w: round([...way.l, s]) })).filter((o) => !!o && o.w.m < Math.max(long, way.m) && need(d(b, f) + o.w.m) < left).sort((p, q) => p!.w.m - q!.w.m).slice(0, 4) : [], o = more.length && this.R() < 0.88 ? this.pick(more)! : null; if (o) { way = o.w; bound.push(o.s); } else bound.push(this.pick(way.l)); }
    const busy = this.R() < 0.22 ? 1.2 + Math.round(this.R() * 6) / 10 : 1, away = d(f, b) < 560 ? 0 : (d(f, b) * 1.12) / NMI, names = NAMES.slice(); let seats = CREW; const parties = bound.map((s, i): Party => {
      const k = this.R(), n = Math.min(seats - (many - 1 - i), bySize(k)), name = names.splice(Math.floor(this.R() * names.length), 1)[0], nmi = (d(f, s) * 1.12) / NMI, stop = way.l.indexOf(s); seats -= n; let m = d(f, way.l[0]); for (let j = 1; j <= stop; j++) m += d(way.l[j - 1], way.l[j]);
      return { name, people: Array.from({ length: n }, () => stranger(this.R)), to: place(s), nmi, fare: fareFor(nmi, n, busy * (many > 1 ? SHARED : 1), away / many), stars: 5, due: (m * 1.12) / 7.2 + 420 * (stop + 1), on: false, out: false };
    }).sort((p, q) => p.due - q.due);
    return { from: place(f), to: parties[0].to, parties, away, busy, leg: 'offer', t: 0, clock: 0, drive: true, void: false, joins: 0 };
  }
}
