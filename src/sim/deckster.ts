// SPOILERS. A passenger with errands of his own. Now and then, near a police station, somebody asks Schlooper for a ride to nowhere in particular.
// He puts a spot far out at sea into the GPS, leaves a few closed bags there, comes back to the dock and tips very well. After three or four of those,
// the harbor patrol is waiting for him: they take him off the boat, and leave her where she is with whatever is in the battery and nothing for the trip.
// To see him without waiting for luck: ?place=flamingo&deckster=0 makes him the next to ask, and ?deckster=3 makes the next trip the one that goes wrong. Neither is remembered.
import { KN } from './autopilot.ts';
import type { Look } from './look.ts';
import { est, fareFor, type Party, type Ride, type Rides } from './rides.ts';
import type { Sim } from './sim.ts';
import { stations } from './stations.ts';
import type { Place, World } from './world.ts';

export const NAME = 'Sketchy Passenger', REAL = 'Deckster Moorgan', SPOT = 'Unmarked spot';
/** A plain grey hoodie, hood up, and sunglasses: easy to spot, and nothing to remember him by. */
export const LOOK: Look = { head: 'person', skin: 0xdfa67e, hair: 0x3b2417, eyes: 0x4a3220, style: 'short', beard: false, glasses: true, hat: 'hood', sock: 0xf3ead8, stripe: 0x16181d, stripe2: 0x2f7bff, top: 0x565b63, legs: 0x20242c, build: 1.06, height: 1.01 };
/** Out to the spot, over the side with the bags, back again; or the patrol, and no way back. */
export interface Errand { stage: 'out' | 'dump' | 'bust' | 'back'; /** Seconds in this stage. */ t: number; spot: Place; home: Place; /** How many bags he brought, and how many are over the side. */ bags: number; gone: number; tip: number; /** How much he has had to say in this stage. */ said: number }
/** A bag on its way down to the water, or in it. `t` is when it left his hands, on the sim's clock. `stay` ones float for longer. */
export interface Bag { fx: number; fy: number; x: number; y: number; t: number; stay: boolean }
export interface News { title: string; sub: string; tone: 'plain' | 'blue' | 'red'; ms: number }

/** Rides you have to have given first, rides between one errand and the next, and how likely he is to be the one who asks when a police station is near. */
const FIRST = 2, REST = 2, CHANCE = 0.25;
/** When the first bag goes over, and the time between them and after the last. */
export const HEAVE = 6, EACH = 2.8, AFTER = 5;
/** Close enough to the spot, in metres, and slow enough to work, in m/s. */
const NEAR = 150, SLOW = 4 * KN;
const gap = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
// What he texts, trip by trip: each list runs from the first errand to the last there can be. He is polite, a little too casual, and never quite answers the question nobody asked.
const HELLO: readonly ((bags: string) => string)[] = [
  (n) => `Just me and ${n} bags. I\u2019ve got them, thanks.`,
  () => 'That\u2019s a police station. Huh. Lovely building.',
  () => 'Please don\u2019t lift that one. Or the others.',
  () => 'If anyone asks, I was home all evening.',
  () => 'Me again. New hoodie.',
  (n) => `Same deal. ${n[0].toUpperCase()}${n.slice(1)} bags, zero small talk.`,
  () => 'You\u2019re my favorite captain. Don\u2019t tell anyone I said that.',
];
const PIN = [
  'I dropped a pin. It looks like nothing because it is nothing.',
  'New pin. Same idea, different nothing.',
  'Pin\u2019s in. Don\u2019t bother zooming in.',
  'One more pin. I\u2019m running out of ocean.',
  'You know how this goes. Pin\u2019s in.',
  'Dropped a pin out past the shelf. Very scenic nothing.',
  'Pin\u2019s on the chart. Deep water, quiet neighbors.',
];
const OUT = [
  'Do you fish? I don\u2019t fish. I just really like it out here.',
  'What do I do? Waste management. Freelance.',
  'Does this app keep a trip history? Asking for me.',
  'Do the cameras on this thing record, or do they just look?',
  'I\u2019ve been thinking about taking up golf instead.',
  'Nice quiet motors. Really lets you hear yourself think.',
  'People underestimate how big the ocean is. I don\u2019t.',
];
const DUMP = [
  'It\u2019s yard waste. I have a lot of yard.',
  'Old clothes, mostly.',
  'There\u2019s a nice view off the other side, if you\u2019re looking for one.',
  'It\u2019s all biodegradable. I looked it up.',
  'That\u2019s the last of it. The freezer\u2019s finally empty.',
  'Spring cleaning. Out of season, I know.',
  'Heavy bags. Must be the humidity.',
];
const BACK = [
  'I feel lighter already. Home, please.',
  'Nice whale. We should both remember seeing a whale.',
  'She rides higher on the way back. Funny, that.',
  'Same time next week? Don\u2019t write that down.',
  'Fresh air really clears the mind. Back to the dock.',
  'Lovely dolphin tour, if anyone asks what we were out here for.',
];
const REVIEW = [
  'Nice boat, quiet captain. Didn\u2019t ask about the bags, so I won\u2019t bring them up either.',
  'Took me to the middle of nowhere and back, exactly as requested.',
  'Plenty of room for luggage. Even more on the way home.',
  'I\u2019d recommend it to a friend, if he could keep it to himself.',
  'Discreet service, steady deck, zero follow-up questions.',
  'Five stars. Let\u2019s both forget we ever met.',
];
/** And on the last one: as they close in, once they are alongside, and a while after they have gone. */
const COPS = 'Are those friends of yours?', ALONGSIDE = 'For the record, I\u2019ve never seen this boat before.', CUSTODY = 'They gave me one message and I\u2019m using it on you. Five stars. I can\u2019t pay you, though.';
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five'];

/** The docks with a police station in plain sight. */
export function watched(w: World): Place[] {
  const docks = stations(w).filter((s) => s.berths.length).map((s) => w.meta.places.find((p) => p.n === s.name)!), out = new Set<Place>();
  for (const s of w.meta.sights ?? []) { if (s.k !== 'police') continue; const d = docks.find((p) => p.n === s.dock) ?? docks.filter((p) => gap(p, s) < 900).sort((p, q) => gap(p, s) - gap(q, s))[0]; if (d) out.add(d); } return [...out];
}
/** Somewhere out in deep, open water with nothing round it, that she can get to from `from` within `reach` metres. */
export function nowhere(w: World, from: Place, reach: number, R: () => number): Place | null {
  const l: Place[] = [], lanes = w.meta.routes; for (let i = 0; i < 2500 && l.length < 40; i++) {
    const x = (R() * 2 - 1) * (w.halfX - 1000), y = (R() * 2 - 1) * (w.halfY - 1000), d = Math.hypot(x - from.x, y - from.y); if (d > reach || d < 2500 || w.depth(x, y) < 25 || w.clearance(x, y) < 240 || w.exposed(x, y) < 0.7 || !w.reachable(x, y)) continue;
    let ok = true; for (let k = 0; k < 8 && ok; k++) ok = w.clearance(x + Math.sin(k * 0.785) * 800, y + Math.cos(k * 0.785) * 800) > 60; for (const r of lanes) for (let j = 0; j < r.p.length && ok; j += 2) ok = Math.hypot(r.p[j] - x, r.p[j + 1] - y) > 450;
    if (ok) l.push({ n: SPOT, x: Math.round(x), y: Math.round(y), mode: 'anchor', sub: '' });
  }
  l.sort((p, q) => gap(p, from) - gap(q, from)); return l.length ? l[Math.floor(R() * Math.min(10, l.length))] : null; // one of the nearer ones: it is a long way as it is
}

export class Deckster {
  /** Errands he has paid for, how many it takes before somebody notices, and whether they have. */
  done = 0; limit: number; caught = false; /** What the driving display says when it goes wrong. */ news: News = { title: '', sub: '', tone: 'plain', ms: 0 }; /** What is in the water, or on its way there. */ bags: Bag[] = [];
  private last = -REST; private R: () => number; private kept = ''; private drill = false; private drove = false;
  /** `text` is what `save` wrote, and `drill` how many errands to pretend are behind him. */
  constructor(R: () => number = Math.random, text: string | null = null, drill: string | null = null) {
    this.R = R; this.limit = this.draw(); const s = (text ?? '').split('|').map(Number); if (s.length === 4 && s.every((v) => Number.isInteger(v))) { this.done = Math.max(0, s[0]); this.limit = s[1] === 4 ? 4 : 3; this.caught = s[2] === 1; this.last = s[3]; }
    this.kept = this.text(); if (drill !== null) { this.drill = true; this.done = Math.max(0, Math.floor(Number(drill) || 0)); this.limit = 3; this.caught = false; }
  }
  private draw() { return this.R() < 0.5 ? 3 : 4; }
  private text() { return [this.done, this.limit, this.caught ? 1 : 0, this.last].join('|'); }
  save() { return this.drill ? this.kept : this.text(); }
  /** A new game: he has never met you. */
  reset() { this.done = 0; this.limit = this.draw(); this.caught = false; this.last = -REST; this.bags = []; }
  /** Whether the patrol will be there this time. With the patrol switched off nobody ever is. */
  private due(sim: Sim) { return this.done >= this.limit && !!sim.police; }
  private pick<T>(a: readonly T[]) { return a[this.done % a.length]; }
  /** What he texts as he gets on. */
  hello(o: Errand) { return this.pick(HELLO)(COUNT[o.bags] ?? String(o.bags)); }
  private send(rides: Rides, text: string, note?: string): 'said' { rides.text({ who: NAME, text, note }); return 'said'; }

  /** Whether he is the next to ask for a ride. Exclusive to Flamingo Coast. */
  find(sim: Sim, rides: Rides): Ride | null {
    if (this.caught || sim.world.meta.id !== 'flamingo') return null; if (this.last > rides.count) this.last = rides.count; const b = sim.boat, at = watched(sim.world).filter((p) => gap(p, b) < 7500).sort((p, q) => gap(p, b) - gap(q, b)); if (!at.length || (!this.drill && (rides.count < FIRST || rides.count - this.last < REST || this.R() > CHANCE))) return null;
    const kn = Math.min(24, sim.ap.cruiseKn), left = Math.max(sim.charge, sim.moored ? sim.shore.charge : 0) - 0.15, need = (m: number) => sim.chargeFor(m * 1.4, kn);
    for (const home of at) {
      const far = gap(home, b) < 560 ? 0 : gap(home, b); let reach = 24_000; while (reach > 2500 && need(far + reach * 2) > left) reach -= 500; const spot = reach > 2500 ? nowhere(sim.world, home, reach, this.R) : null; if (!spot) continue;
      const nmi = (gap(home, spot) * 1.12) / 1852, away = (far * 1.12) / 1852, eta = far ? est(sim, far, 1) : est(sim, 0, 1) / 2, p: Party = { name: NAME, people: [LOOK], from: home, to: spot, nmi, fare: fareFor(nmi * 2, 1, 1, away), eta, wait: 0, at: 0, due: est(sim, gap(home, spot), 0), held: 0, lost: {}, stars: 5, on: false, out: false };
      return { from: home, to: spot, way: [spot], parties: [p], away, busy: 1, leg: 'offer', t: 0, clock: 0, drive: true, void: false, joins: 0, odd: { stage: 'out', t: 0, spot, home, bags: 3 + Math.floor(this.R() * 2), gone: 0, tip: 200 + 50 * Math.min(4, this.done) + 25 * Math.floor(this.R() * 3), said: 0 } };
    } return null;
  }

  /** Called while he is aboard. */
  step(sim: Sim, r: Ride, rides: Rides, dt: number): 'said' | 'dump' | 'bag' | 'bust' | 'taken' | 'paid' | null {
    const o = r.odd!, b = sim.boat, d = gap(b, o.spot), sp = Math.hypot(b.vx, b.vy), m = sim.moored; o.t += dt;
    if (o.stage === 'out') {
      if (!o.said && o.t > 2) { o.said = 1; return this.send(rides, this.pick(PIN), `${SPOT}, ${((d * 1.12) / 1852).toFixed(1)} nmi out to sea`); }
      if (o.said === 1 && !m && d < gap(o.home, o.spot) * 0.6) { o.said = 2; return this.send(rides, this.pick(OUT)); }
      const there = d < NEAR && (!sim.ap.engaged || sim.ap.phase === 'hold'); r.say = there && sp >= SLOW ? 'Stop the boat here' : undefined; if (there && sp < SLOW) { this.turn(o, 'dump'); r.say = 'Hold her still a minute'; return 'dump'; }
      rides.carryOn(sim, r, o.spot); return null;
    }
    if (o.stage === 'dump') {
      if (m || d > NEAR * 2) { this.turn(o, 'out'); o.said = 2; return null; } // wandered off before the last of it: back to the spot first
      if (this.due(sim) && o.t < 900) sim.police!.shadow(sim); // they creep up while he is busy
      r.say = 'Hold her still a minute'; if (sp > SLOW * 1.4) { o.t -= dt; return null; } // not while she is rushing along
      if (this.due(sim) && o.t < 900) sim.police!.shadow(sim); // they creep up while he is busy
      if (o.gone < o.bags && o.t > HEAVE + EACH * o.gone) { this.toss(sim, o); return 'bag'; } if (o.gone && !o.said) { o.said = 1; return this.send(rides, this.pick(DUMP)); }
      if (o.gone < o.bags || o.t < HEAVE + EACH * (o.bags - 1) + AFTER) return null;
      if (this.due(sim)) { this.turn(o, 'bust'); r.say = 'Stay where you are'; this.drove = r.drive || sim.ap.engaged; sim.ap.disengage(); sim.setDestination(null); sim.police!.surround(sim); this.news = { title: 'Harbor patrol', sub: 'Engines off. Everybody stay where you are', tone: 'red', ms: 7000 }; return 'bust'; }
      this.home(sim, r, o); rides.sail(sim, o.home); return null;
    }
    if (o.stage === 'bust') {
      if (!sim.police?.raid) { r.drive = this.drove; this.home(sim, r, o); rides.sail(sim, o.home); return null; } // called off half way
      r.say = 'Stay where you are'; const raid = sim.police?.raid; if (raid?.holds) { if (raid.phase === 'aboard' && o.said < 2) { o.said = 2; return this.send(rides, ALONGSIDE); } if (!o.said && o.t > 2) { o.said = 1; return this.send(rides, COPS); } return null; }
      if (raid) raid.prisoner = r.parties[0].people[0]; this.caught = true; rides.ride = null; rides.rest = 90; this.news = { title: `${REAL} is in custody`, sub: `No fare, no tip, and ${Math.round(sim.charge * 100)}% battery to get home on`, tone: 'blue', ms: 9000 }; rides.text({ who: REAL, text: CUSTODY, after: 20 }); return 'taken';
    }
    if (m && gap(m, o.home) < 560) { const tip = o.tip, text = REVIEW[this.done % REVIEW.length]; this.done++; const e = rides.tipped(r, r.parties[0], tip, text, 'No questions asked'); this.last = rides.count; return e; }
    if (!o.said && o.t > 5) { o.said = 1; return this.send(rides, BACK[this.done % BACK.length]); } rides.carryOn(sim, r, o.home); return null;
  }
  private home(sim: Sim, r: Ride, o: Errand) { this.turn(o, 'back'); r.say = undefined; const p = r.parties[0]; r.drive ||= sim.ap.engaged; r.from = r.to = p.to = o.home; r.way = [o.home]; p.due = r.clock + est(sim, gap(sim.boat, o.home), 1); }
  private turn(o: Errand, s: Errand['stage']) { o.stage = s; o.t = 0; o.said = 0; }
  /** Over the starboard side, a little way off and never quite in the same place. */
  private toss(sim: Sim, o: Errand) {
    const b = sim.boat, s = Math.sin(b.h), c = Math.cos(b.h), at = (across: number, on: number) => [b.x + c * across + s * on, b.y - s * across + c * on] as const, [fx, fy] = at(1.5, -2.7), [x, y] = at(3.9 + this.R() * 1.2, -4.4 + o.gone * 1.5 + this.R() * 0.5); this.bags = this.bags.filter((q) => sim.t - q.t < 200); this.bags.push({ fx, fy, x, y, t: sim.t, stay: this.due(sim) }); o.gone++;
  }

  /** Reads back an errand from a saved ride, if it makes sense on this map. */
  revive(j: unknown, w: World): Errand | null {
    if (w.meta.id !== 'flamingo') return null;
    const o = j as Partial<Errand> | null | undefined, n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), home = w.meta.places.find((p) => p.mode === 'dock' && p.n === o?.home?.n); if (!o || !home || !o.spot || !n(o.spot.x) || !n(o.spot.y) || !w.reachable(o.spot.x, o.spot.y) || !['out', 'dump', 'bust', 'back'].includes(o.stage as string) || ![o.t, o.bags, o.gone, o.tip, o.said].every(n)) return null;
    const spot: Place = { n: SPOT, x: o.spot.x, y: o.spot.y, mode: 'anchor', sub: '' }, bust = o.stage === 'bust'; return { stage: bust ? 'dump' : o.stage!, t: bust ? 1e3 : o.t!, spot, home, bags: o.bags!, gone: o.gone!, tip: Math.min(500, o.tip!), said: o.said! }; // going away in the middle of it does not shake them off
  }
}
/** Up from his seat, at the side of the boat. */
export const upright = (r: Ride | null | undefined) => !!r?.odd && !r.void && r.leg === 'ride' && (r.odd.stage === 'dump' || r.odd.stage === 'bust');
