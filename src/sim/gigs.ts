// Work beyond the usual lifts: VIP charters, parcel runs, anchoring cruises and tows, plus harbors that get busy for a while.
// A gig is an ordinary Ride with a `gig` on it, so the map, the self-driving, charging stops and saves treat it like any other.
// Drill mode: ?gig=vip, parcel, cruise or salvage makes that one ask next, whatever the boat, weather or rating.
import { boatById, type BoatId } from './boats.ts';
import { stranger } from './look.ts';
import { est, fareFor, reachOf, type Party, type Ride, type Rides } from './rides.ts';
import type { Sim } from './sim.ts';
import { stations } from './stations.ts';
import { vessel } from './traffic.ts';
import type { Vessel } from './traffic.ts';
import type { Place, World } from './world.ts';
import { anchorages, casualtySpot, landmarkFor, nearestDockTo, remoteness, type Hull } from './gigs-places.ts';

export type GigKind = 'vip' | 'parcel' | 'cruise' | 'salvage';
export const GIG_KINDS: readonly GigKind[] = ['vip', 'parcel', 'cruise', 'salvage'];
/** `run`: straight there. Cruises: `see` a landmark, `anchor` in a cove, `wait` there, `back` home. Tows: `seek` them, `hook` on, `tow` them in. */
export type GigStage = 'run' | 'see' | 'anchor' | 'wait' | 'back' | 'seek' | 'hook' | 'tow';
const STAGES: Record<GigKind, readonly GigStage[]> = { vip: ['run'], parcel: ['run'], cruise: ['see', 'anchor', 'wait', 'back'], salvage: ['seek', 'hook', 'tow'] };
export interface GigRun {
  kind: GigKind; stage: GigStage; /** Seconds in this stage. */ t: number; /** How many of its lines have been said. */ said: number;
  /** Where it ends. */ home: Place; /** The cove, or where to stop beside the stranded boat. */ spot?: Place; /** Something to sail past on the way. */ see?: Place;
  /** What is being carried, or what went wrong out there. */ what: string; /** Over the evening, which tips better. */ sunset?: boolean;
  /** The stranded boat. */ hull?: Hull; /** She was driving herself before the anchor went down, so she may carry on. */ auto?: boolean;
}
/** A harbor with more people than boats, for a while. */
export interface Surge { at: Place; mult: number; /** Seconds left. */ left: number }

/** Seconds at anchor on a cruise, seconds to make a tow line fast, and how near and how slow (m/s) that needs. */
export const SWING = 50, HOOKING = 8, HOOK_NEAR = 80, HOOK_SLOW = 1;
/** Trips finished before each kind asks, and the stars a VIP looks for. */
export const UNLOCK: Record<GigKind, number> = { parcel: 3, cruise: 4, salvage: 6, vip: 8 }, VIP_STARS = 4.5;
const CHANCE = 0.4, SPARE = 0.14, NMI = 1852;
/** The boat each kind of work suits, and how much better it pays in her. */
export const SUITS: Partial<Record<GigKind, { boat: BoatId; pay: number }>> = { parcel: { boat: 'runabout', pay: 1.35 }, salvage: { boat: 'launch', pay: 1.35 } };

interface Spot { x: number; y: number }
const gap = (p: Spot, q: Spot) => Math.hypot(p.x - q.x, p.y - q.y), nmi = (m: number) => (m * 1.12) / NMI;

const VIPS = ['Augustine Vale', 'Marguerite Oyelaran', 'Baron von Buoy', 'Coco Bellweather', 'Lady Pemberwick', 'Rex Sterling'];
const SENDERS = ['Dot\u2019s Bakery', 'Brine & Sons', 'Harbor Florist', 'The Net Loft', 'Island Pharmacy', 'Second Tide Books'];
const CARGO = ['sourdough starter, live', 'a wedding cake', 'reading glasses, forty pairs', 'a cello', 'antibiotics', 'very good cheese', 'one lobster, name of Gerald', 'the only spare key'];
const HOSTS = ['Marisol', 'Desmond', 'Ingrid', 'Teo', 'Winnie', 'Olu'];
const SKIPPERS = ['Second Wind', 'Knot Today', 'Pier Pressure', 'Aunt Tilly', 'Loan Shark', 'Reel Trouble'];
const TROUBLE = ['Motor quit', 'Flat battery', 'Rope round the prop', 'Steering jammed', 'Out of charge'];

const SAYS = {
  hello: {
    vip: ['Good. You\u2019re punctual. Let\u2019s keep it that way.', 'I was told there would be a captain. I see a very well dressed one.', 'Smoothly, please. I\u2019m wearing linen.'],
    parcel: ['All aboard and strapped down. Please don\u2019t tilt it.', 'That\u2019s the lot. They\u2019re waiting on the dock already.', 'Handle with care. It says so on every side.'],
    cruise: ['We brought sandwiches. There\u2019s one for you.', 'No rush at all. That\u2019s the whole idea.', 'Somewhere quiet, please. We\u2019ve had a week.'],
    salvage: ['', '', ''],
  } satisfies Record<GigKind, string[]>,
  mayday: ['Is that you with the lights? Please be you with the lights.', 'We\u2019re the ones going sideways.', 'Take your time. We\u2019re not going anywhere, which is the problem.'],
  hook: ['Line\u2019s coming over. Hold her still.', 'Got your line. Making it fast.'],
  tow: ['We\u2019re on. Nice and easy home, please.', 'All fast. My hero, and I mean that financially.'],
  towMid: ['Never been so happy to go eight knots.', 'I\u2019m steering back here. It isn\u2019t doing anything, but I\u2019m steering.'],
  see: ['Oh, look at that. Slow down, I want the good side.', 'Every postcard in town is of this and none of them get it right.'],
  drop: ['Perfect. Just the sound of the chain.', 'This is it. Nobody say anything for a minute.'],
  dropGold: ['Anchor down, sun going down. You planned this.', 'Look at that light on the water. Worth every dollar.'],
  up: ['All right. Back to the world.', 'We could stay, but the sandwiches are gone.'],
  parcelMid: ['They\u2019ve texted twice. No pressure.', 'Tracking says \u201con a boat\u201d. Accurate.'],
} as const;
const THANKS = {
  parcel: ['Arrived in one piece, and so did the box.', 'Signed for. That was quick.', 'Better than the post, and the post has a truck.'],
  parcelLate: ['It got here. We had started without it.', 'Delivered, eventually. The box looks tired.'],
  cruise: ['An hour of nothing at all. Five stars.', 'We didn\u2019t check our phones once.', 'The quietest boat we\u2019ve ever been on.'],
  salvage: ['Towed in by a sock. I\u2019ll be telling that one for years.', 'You came out in that. Drinks are on me, forever.', 'Safe, dry and only slightly embarrassed.'],
  rough: ['We got there. Bits of us are still out there.', 'It was more exciting than we ordered.'],
} as const;

export class Gigs {
  /** Gigs finished, by kind. */ done: Record<GigKind, number> = { vip: 0, parcel: 0, cruise: 0, salvage: 0 };
  surge: Surge | null = null; /** The hour of the day, when somebody is keeping one. */ hour: number | null = null;
  private R: () => number; private drill: GigKind | null; private kept: string; private calm = 90; private last: GigKind | null = null;

  /** `text` is what `save` wrote. `drill` makes one kind ask every time, and saves nothing. */
  constructor(R: () => number = Math.random, text: string | null = null, drill: string | null = null) {
    this.R = R; this.drill = GIG_KINDS.find((k) => k === drill) ?? null;
    try { const j = JSON.parse(text || 'null') as Record<string, unknown> | null; for (const k of GIG_KINDS) { const v = j?.[k]; if (typeof v === 'number' && Number.isInteger(v) && v >= 0) this.done[k] = v; } } catch { /* nothing done yet, then */ }
    this.kept = JSON.stringify(this.done);
  }
  save() { return this.drill ? this.kept : JSON.stringify(this.done); }
  reset() { for (const k of GIG_KINDS) this.done[k] = 0; this.surge = null; this.calm = 90; this.last = null; }
  private pick<T>(a: readonly T[]): T { return a[Math.min(a.length - 1, Math.floor(this.R() * a.length))]; }

  // ---- busy harbors ----
  /** Lets a busy spell run down, and starts another now and then at a dock within reach. */
  tick(sim: Sim, rides: Rides, dt: number) {
    if (this.surge) { if ((this.surge.left -= dt) <= 0) { this.surge = null; this.calm = 240 + this.R() * 240; } return; }
    if (!rides.on || rides.count < 3 || (this.calm -= dt) > 0) return;
    const l = this.docks(sim).filter((p) => gap(p, sim.boat) > 700 && gap(p, sim.boat) < 6500); this.calm = 60; if (!l.length) return;
    this.surge = { at: this.pick(l), mult: 1.4 + Math.round(this.R() * 6) / 10, left: 300 + this.R() * 180 };
  }

  // ---- who asks ----
  private docks(sim: Sim): Place[] { return stations(sim.world).filter((s) => s.berths.length).map((s) => sim.world.meta.places.find((p) => p.mode === 'dock' && p.n === s.name)!); }
  /** Whether it is the sort of weather that strands people. */
  static rough(sim: Sim): boolean { const w = sim.weather?.here; return sim.env().sea > 1.05 || (!!w && (w.rain > 0.3 || w.squall > 0.15 || w.fog > 0.4)); }
  get evening() { return this.hour !== null && this.hour >= 16.75 && this.hour < 20.25; }
  /** The kinds that could ask now, and how likely each is beside the others. */
  odds(sim: Sim, rides: Rides): Map<GigKind, number> {
    const out = new Map<GigKind, number>(), open = (k: GigKind) => rides.count >= UNLOCK[k], boat = sim.spec.id, rough = Gigs.rough(sim);
    if (open('vip') && rides.rating >= VIP_STARS) out.set('vip', 1);
    if (open('parcel')) out.set('parcel', boat === 'runabout' ? 2.2 : 1);
    if (open('cruise') && !rough && rides.seats >= 2) out.set('cruise', this.evening ? 2.4 : 1);
    if (open('salvage') && (rough || boat === 'launch')) out.set('salvage', (rough ? 2 : 0.6) * (boat === 'launch' ? 1.6 : 1));
    if (this.last && out.size > 1 && out.has(this.last)) out.set(this.last, out.get(this.last)! * 0.35); return out;
  }
  find(sim: Sim, rides: Rides): Ride | null {
    let kind = this.drill; if (!kind) {
      const odds = this.odds(sim, rides); if (!odds.size || this.R() > CHANCE) return null; let n = this.R() * [...odds.values()].reduce((a, b) => a + b, 0);
      for (const [k, v] of odds) { kind = k; if ((n -= v) <= 0) break; }
    }
    const r = kind === 'vip' ? this.vip(sim, rides) : kind === 'parcel' ? this.parcel(sim, rides) : kind === 'cruise' ? this.cruise(sim, rides) : this.salvage(sim); if (r) this.last = kind; return r;
  }
  /** Docks to start from, the nearest first, and a test for whether the battery will stand so many metres. */
  private start(sim: Sim) {
    const b = sim.boat, left = Math.max(sim.charge, sim.moored ? sim.shore.charge : 0) - SPARE, all = this.docks(sim);
    return { all, near: all.filter((p) => gap(p, b) < 6000).sort((p, q) => gap(p, b) - gap(q, b)).slice(0, 4), can: (m: number) => sim.chargeFor(m * 1.4, Math.min(24, sim.ap.cruiseKn)) < left };
  }
  private suited(sim: Sim, k: GigKind) { const s = SUITS[k]; return s && s.boat === sim.spec.id ? s.pay : 1; }
  private ride(sim: Sim, gig: GigRun, from: Place, to: Place, name: string, people: Party['people'], fare: number, due: number): Ride {
    const far = gap(from, sim.boat) < 560 ? 0 : gap(from, sim.boat), eta = far ? est(sim, far, 1) : est(sim, 0, 1) / 2;
    const p: Party = { name, people, from, to, nmi: nmi(gap(from, gig.kind === 'salvage' ? gig.home : to)), fare: Math.round(fare), eta, wait: 0, at: 0, due, held: 0, lost: {}, stars: 5, on: false, out: false };
    return { from, to, way: [to], parties: [p], away: nmi(far), busy: 1, leg: 'offer', t: 0, clock: 0, drive: true, void: false, joins: 0, gig };
  }

  private vip(sim: Sim, rides: Rides): Ride | null {
    const { all, near, can } = this.start(sim), b = sim.boat; for (const from of near) {
      const to = all.filter((p) => gap(p, from) > 2200 && gap(p, from) < 13_000 && can(gap(b, from) + gap(from, p))); if (!to.length) continue;
      const at = this.pick(to), n = Math.min(rides.seats, 1 + Math.floor(this.R() * 2)), d = gap(from, at);
      return this.ride(sim, { kind: 'vip', stage: 'run', t: 0, said: 0, home: at, what: 'Private charter' }, from, at, this.pick(VIPS), Array.from({ length: n }, () => stranger(this.R)), fareFor(nmi(d), n, 2.4, nmi(gap(b, from))), est(sim, d, 1));
    } return null;
  }
  private parcel(sim: Sim, rides: Rides): Ride | null {
    const { all, near, can } = this.start(sim), b = sim.boat, most = Math.min(9500, reachOf(rides.count) * 1.4); for (const from of near) {
      const to = all.filter((p) => gap(p, from) > 1600 && gap(p, from) < most && can(gap(b, from) + gap(from, p))).sort((p, q) => remoteness(q, all) - remoteness(p, all)).slice(0, 4); if (!to.length) continue;
      const at = this.pick(to), d = gap(from, at);
      return this.ride(sim, { kind: 'parcel', stage: 'run', t: 0, said: 0, home: at, what: this.pick(CARGO) }, from, at, this.pick(SENDERS), [], (28 + nmi(d) * 23) * this.suited(sim, 'parcel') + nmi(gap(b, from)) * 4, est(sim, d, 1));
    } return null;
  }
  private cruise(sim: Sim, rides: Rides): Ride | null {
    const { near, can } = this.start(sim), b = sim.boat, sunset = this.evening; for (const home of near) {
      const coves = anchorages(sim.world).filter((p) => gap(p, home) > 900 && gap(p, home) < 9000 && can(gap(b, home) + gap(home, p) * 2)).sort((p, q) => gap(p, home) - gap(q, home)).slice(0, 4);
      for (let i = coves.length; i > 0; i--) {
        const cove = coves.splice(Math.floor(this.R() * i), 1)[0], g = sim.resolve(cove.x, cove.y, cove.n, 'anchor'); if (g?.mode !== 'anchor') continue;
        const spot: Place = { n: cove.n, x: g.x, y: g.y, mode: 'anchor', sub: '' }, see = landmarkFor(sim.world, home, spot), whole = see ? gap(home, see) + gap(see, spot) + gap(spot, home) : gap(home, spot) * 2, sight = see && can(gap(b, home) + whole) ? see : undefined;
        const m = sight ? whole : gap(home, spot) * 2, n = Math.max(1, Math.min(rides.seats, 2 + Math.floor(this.R() * 3))), first = sight ?? spot;
        return this.ride(sim, { kind: 'cruise', stage: sight ? 'see' : 'anchor', t: 0, said: 0, home, spot, ...(sight && { see: sight }), what: sunset ? 'Sunset cruise' : 'Scenic cruise', ...(sunset && { sunset }) }, home, first, this.pick(HOSTS), Array.from({ length: n }, () => stranger(this.R)), 20 + fareFor(nmi(m), n, 1.15, nmi(gap(b, home))), est(sim, m, 2) + SWING);
      }
    } return null;
  }
  private salvage(sim: Sim): Ride | null {
    const { all, can } = this.start(sim), b = sim.boat; if (sim.anchor && !sim.selfDriving) return null; const at = casualtySpot(sim, all, this.R, (p, home) => can(gap(b, p) + gap(p, home) * 1.3)); if (!at) return null;
    const { hull, spot } = at, home = nearestDockTo(all, hull), rough = Gigs.rough(sim);
    const r = this.ride(sim, { kind: 'salvage', stage: 'seek', t: 0, said: 0, home, spot, hull, what: this.pick(TROUBLE) }, spot, spot, this.pick(SKIPPERS), [], (90 + nmi(gap(hull, home)) * 34 + nmi(gap(b, hull)) * 13) * (rough ? 1.3 : 1) * this.suited(sim, 'salvage'), est(sim, gap(b, spot) + gap(hull, home) * 2, 2)); return r;
  }

  // ---- under way ----
  hello(r: Ride): string { return this.pick(SAYS.hello[r.gig!.kind]); }
  private say(rides: Rides, r: Ride, l: readonly string[], note?: string): 'said' { rides.text({ who: r.parties[0].name, text: this.pick(l), note }); return 'said'; }
  private turn(g: GigRun, s: GigStage) { g.stage = s; g.t = 0; g.said = 0; }
  /** Sets off for the next part of the job. */
  private next(sim: Sim, r: Ride, rides: Rides, s: GigStage, to: Place) { this.turn(r.gig!, s); r.say = undefined; r.to = r.parties[0].to = to; r.way = [to]; rides.sail(sim, to); }

  /** Keeps the stranded boat in the sim for as long as the job needs her, and out of it otherwise. The ride is what counts, so a reload, a cancelled job or a lost boat all come out right. */
  sync(sim: Sim, r: Ride | null) {
    const g = r?.gig, hull = g?.hull; if (!r || !g || !hull || r.leg !== 'ride' || r.void || sim.over) { if (sim.astern) sim.dropTow(); return; }
    if (!sim.astern) sim.setTow(castaway(r.parties[0].name, hull)); const v = sim.astern!.v; sim.astern!.hooked = g.stage === 'tow'; hull.x = v.x; hull.y = v.y; hull.h = v.h;
  }
  /** One step of a parcel run, cruise or tow. VIPs ride like anybody else. */
  step(sim: Sim, r: Ride, rides: Rides, dt: number): 'said' | 'paid' | null {
    const g = r.gig!, p = r.parties[0], b = sim.boat, m = sim.moored, sp = Math.hypot(b.vx, b.vy); g.t += dt; rides.judge(sim, r, dt);
    if (g.kind === 'parcel') {
      if (m && gap(m, g.home) < 560) return this.finish(sim, r, rides, r.clock <= p.due ? 0.4 : r.clock <= p.due + 150 ? 0.1 : 0, r.clock <= p.due + 150 ? THANKS.parcel : THANKS.parcelLate, r.clock <= p.due ? 'Delivered on time' : 'Delivered late');
      if (!g.said && !m && gap(b, g.home) < gap(p.from, g.home) * 0.5) { g.said = 1; return this.say(rides, r, SAYS.parcelMid); } rides.carryOn(sim, r, g.home); return null;
    }
    if (g.kind === 'cruise') {
      const spot = g.spot!; if (g.stage === 'see') { if (gap(b, g.see!) < 220) { this.next(sim, r, rides, 'anchor', spot); return this.say(rides, r, SAYS.see); } rides.carryOn(sim, r, g.see!); return null; }
      const down = gap(b, spot) < 950 && (!!sim.anchor || (sim.ap.engaged && sim.ap.phase === 'hold'));
      if (g.stage === 'anchor') { if (sim.ap.engaged) g.auto = true; else if (!sim.anchor) g.auto = false; r.say = !g.auto && gap(b, spot) < 950 ? 'Drop the anchor here' : undefined; if (down && !(sim.anchor && sim.ap.engaged)) { this.turn(g, 'wait'); return this.say(rides, r, g.sunset ? SAYS.dropGold : SAYS.drop); } rides.carryOn(sim, r, spot); return null; }
      if (g.stage === 'wait') { r.say = down ? 'Enjoying the quiet' : 'Drop the anchor again'; if (!down) { g.t -= dt; g.auto = false; return null; } if (g.t < SWING) return null; r.drive = !!g.auto && sim.selfDriving; this.next(sim, r, rides, 'back', g.home); return this.say(rides, r, SAYS.up); }
      if (m && gap(m, g.home) < 560) return this.finish(sim, r, rides, g.sunset ? 0.45 : 0.25, p.stars >= 4 ? THANKS.cruise : THANKS.rough, g.sunset ? 'A sunset at anchor' : 'Time at anchor'); rides.carryOn(sim, r, g.home); return null;
    }
    const near = gap(b, g.hull!) < HOOK_NEAR;
    if (g.stage === 'seek') { r.say = near && sp >= HOOK_SLOW ? 'Slow down to pass a line' : undefined; if (near && sp < HOOK_SLOW && !m) { this.turn(g, 'hook'); return this.say(rides, r, SAYS.hook); } if (!g.said && g.t > 4) { g.said = 1; return this.say(rides, r, SAYS.mayday, `${g.what}, ${nmi(gap(b, g.hull!)).toFixed(1)} nmi off`); } rides.carryOn(sim, r, g.spot!); return null; }
    if (g.stage === 'hook') { r.say = 'Hold still, making the line fast'; if (!near || sp > HOOK_SLOW * 1.6) { this.turn(g, 'seek'); g.said = 1; return null; } if (g.t < HOOKING) return null; this.next(sim, r, rides, 'tow', g.home); this.sync(sim, r); return this.say(rides, r, SAYS.tow); }
    if (m && gap(m, g.home) < 560) { const res = this.finish(sim, r, rides, r.clock <= p.due ? 0.3 : 0.12, p.stars >= 4 ? THANKS.salvage : THANKS.rough, 'Towed in safely'); this.sync(sim, r); return res; }
    if (!g.said && g.t > 60) { g.said = 1; return this.say(rides, r, SAYS.towMid); } rides.carryOn(sim, r, g.home); return null;
  }
  /** `share` of the fare goes on top, if they liked it. Knocks and a wild ride come off the stars, and off that. Cabin Lounge boosts Scenic/Sunset Cruise tips. */
  private finish(sim: Sim, r: Ride, rides: Rides, share: number, l: readonly string[], why: string): 'paid' {
    const p = r.parties[0], s = Math.round(p.stars * 2) / 2, tipMult = r.gig!.kind === 'cruise' ? (sim.garage?.tipMult() ?? 1) : 1;
    this.done[r.gig!.kind]++; return rides.tipped(r, p, s >= 3 ? Math.round(p.fare * share * (s >= 4.5 ? 1 : 0.5) * tipMult) : 0, this.pick(l), why, s);
  }

  // ---- for the screen ----
  /** What to call the job on the ride card: a title, what is happening, and a line of detail. */
  card(r: Ride): { title: string; way: string; sub: string } | null {
    const g = r.gig, p = r.parties[0]; if (!g || !p || r.void) return null; const offer = r.leg === 'offer', n = p.people.length, suit = SUITS[g.kind], best = offer && suit ? `\nPays more in the ${boatById(suit.boat).name}` : '';
    if (g.kind === 'vip') return offer ? { title: 'VIP charter', way: '', sub: `${p.name}${n > 1 ? ' + 1' : ''} to ${p.to.n}\nSmooth and spotless, please` } : null;
    if (g.kind === 'parcel') return { title: offer ? 'Harbor Express' : r.leg === 'pickup' ? `Collect from ${p.name}` : r.leg === 'board' ? 'Loading up' : `Deliver to ${g.home.n}`, way: r.leg === 'ride' ? g.what : '', sub: offer ? `${p.name} to ${g.home.n}, ${p.nmi.toFixed(1)} nmi\nCarrying ${g.what}${best}` : '' };
    if (g.kind === 'cruise') return { title: offer ? g.what : r.leg !== 'ride' ? '' : (r.say ?? (g.stage === 'see' ? `Past ${g.see!.n}` : g.stage === 'back' ? `Back to ${g.home.n}` : `Anchor at ${g.spot!.n}`)), way: r.leg !== 'ride' ? '' : g.stage === 'wait' ? `Under way in ${Math.max(0, Math.ceil(SWING - g.t))} s` : `${g.what} for ${p.name}${n > 1 ? ` + ${n - 1}` : ''}`, sub: offer ? `${p.name}${n > 1 ? ` + ${n - 1}` : ''}, out and back\n${g.see ? `Past ${g.see.n}, then a` : 'A'}nchor at ${g.spot!.n}` : '' };
    return { title: offer ? 'Tow wanted' : (r.say ?? (g.stage === 'tow' ? `Tow to ${g.home.n}` : `Reach ${p.name}`)), way: offer ? `${p.name}, adrift ${g.spot!.n.replace(/^O/, 'o')}` : g.stage === 'tow' ? `${p.name} on the line` : g.what, sub: offer ? `${g.what}\nTow to ${g.home.n}, ${p.nmi.toFixed(1)} nmi${best}` : '' };
  }

  // ---- after a reload ----
  /** Checks a saved gig against this map. */
  revive(j: unknown, w: World): GigRun | null {
    const o = j as Partial<GigRun> | null | undefined, num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v); if (!o || !GIG_KINDS.includes(o.kind!) || !STAGES[o.kind!].includes(o.stage!) || !num(o.t) || !num(o.said) || typeof o.what !== 'string') return null;
    const home = w.meta.places.find((p) => p.mode === 'dock' && p.n === o.home?.n), sea = (p?: Place): Place | undefined => (p && typeof p.n === 'string' && num(p.x) && num(p.y) && w.reachable(p.x, p.y) ? { n: p.n, x: p.x, y: p.y, mode: 'anchor', sub: '' } : undefined), spot = sea(o.spot), see = sea(o.see), h = o.hull;
    const hull = h && num(h.x) && num(h.y) && num(h.h) && w.inside(h.x, h.y) ? { x: h.x, y: h.y, h: h.h } : undefined; if (!home || ((o.kind === 'cruise' || o.kind === 'salvage') && !spot) || (o.stage === 'see' && !see) || (o.kind === 'salvage' && !hull)) return null;
    return { kind: o.kind!, stage: o.stage!, t: Math.max(0, o.t), said: Math.max(0, o.said), home, what: o.what.slice(0, 60), ...(spot && { spot }), ...(see && { see }), ...(hull && { hull }), ...(o.sunset === true && { sunset: true }), ...(o.auto === true && { auto: true }) };
  }
}
/** Work with nobody aboard: a parcel, or people who stay on their own boat. */
export const unmanned = (g?: GigRun | null) => g?.kind === 'parcel' || g?.kind === 'salvage';
/** The stranded boat, as something in the water. Nothing moves her but the sea and a tow. */
const castaway = (name: string, h: Hull): Vessel => vessel({ id: 900_001, kind: 'powerboat', x: h.x, y: h.y, h: h.h, spd: 0, vx: 0, vy: 0, len: 9, beam: 3, name, seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false, own: true });
