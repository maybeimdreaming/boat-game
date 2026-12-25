// Location-exclusive special passengers (one signature easter egg per non-Flamingo place) and ambient horn call-and-response.
// Deterministic drill mode: ?egg=<id> (e.g. ?egg=fog-listener, ?egg=bridge-spotter, ?egg=pizza-courier) or ?egg=1 makes the local guest ask next without changing saved progress.
import { KN } from './autopilot.ts';
import type { Look } from './look.ts';
import { est, fareFor, type Party, type Ride, type Rides } from './rides.ts';
import type { Sim } from './sim.ts';
import { stations } from './stations.ts';
import type { Place, World } from './world.ts';

export type EggId = 'fog-listener' | 'bridge-spotter' | 'pizza-courier';

export interface EggSpec {
  id: EggId;
  /** World meta.id where this passenger exclusively appears. */
  place: string;
  name: string;
  look: Look;
  /** Anchor spot label for round-trip outings, or '' for dock-to-dock crossings. */
  spotName: string;
  kind: 'roundtrip' | 'crossing';
}

export interface EggRun {
  id: EggId;
  stage: 'out' | 'wait' | 'back';
  /** Seconds spent in the current stage. */
  t: number;
  /** Listening point (roundtrip) or destination dock (crossing). */
  spot: Place;
  /** Pickup dock (and return dock for roundtrip). */
  home: Place;
  /** Generous tip on completion (brisk tip for pizza-courier). */
  tip: number;
  /** Texts already sent in this stage. */
  said: number;
  /** Brisk target time in seconds for timed runs. */
  par?: number;
}

export const EGGS: Record<EggId, EggSpec> = {
  'fog-listener': {
    id: 'fog-listener',
    place: 'foghorn',
    name: 'The Fog Listener',
    look: { head: 'person', skin: 0xf2c9a8, hair: 0x6e4425, eyes: 0x3f6d95, style: 'curly', beard: true, glasses: true, hat: 'beanie', sock: 0xf3ead8, stripe: 0x2f7bff, stripe2: 0x2a9d5c, top: 0x2f6b4f, legs: 0x20242c, build: 0.96, height: 1.0 },
    spotName: 'Listening Spot',
    kind: 'roundtrip',
  },
  'bridge-spotter': {
    id: 'bridge-spotter',
    place: 'great-leaks',
    name: 'The Bridge Collector',
    look: { head: 'person', skin: 0xc08457, hair: 0x15110f, eyes: 0x3a2415, style: 'short', beard: false, glasses: true, hat: 'sun', sock: 0xf3ead8, stripe: 0xf0a020, stripe2: 0x2f7bff, top: 0xe9b949, legs: 0x2a3547, build: 1.02, height: 1.03 },
    spotName: '',
    kind: 'crossing',
  },
  'pizza-courier': {
    id: 'pizza-courier',
    place: 'empire-harbor',
    name: 'Late-Night Pizza Courier',
    look: { head: 'person', skin: 0xdfa67e, hair: 0x3b2417, eyes: 0x4a3220, style: 'short', beard: false, glasses: false, hat: 'beanie', sock: 0xf3ead8, stripe: 0xe23a2b, stripe2: 0xf0a020, top: 0xc2402f, legs: 0x16181d, build: 0.95, height: 0.98 },
    spotName: '',
    kind: 'crossing',
  },
};

export const EGG_IDS = Object.keys(EGGS) as EggId[];
/** Seconds the Fog Listener idles on station to record foghorns & sea lions. */
export const LISTEN_SEC = 18;
/** Rides before an egg can appear naturally, minimum rides between appearances, and roll chance. */
const FIRST = 2, REST = 3, CHANCE = 0.22;
/** Arrival radius (m) and slow-enough threshold (m/s) for open-water recording. */
const NEAR = 150, SLOW = 4 * KN;
const gap = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

// ---- Dialogue libraries ----
const FOG_HELLO = [
  'Don\u2019t mind the headphones and foam mic. I archive coastal foghorn acoustics.',
  'Electric boat! Finally, a hull that doesn\u2019t ruin my low-frequency recordings.',
  'Brought two windscreens and a thermos. Out to the echo pocket and back, please.',
];
const FOG_PIN = [
  'Dropped a pin where the bay acoustics bounce cleanly off the headlands.',
  'Pin\u2019s in. Right in the sweet spot between the diaphone and the sea-lion choir.',
  'Head for my mark—best reverb in the entire bay out there.',
];
const FOG_OUT = [
  'Fun fact: damp fog slows high notes and lets a foghorn travel miles. Pure cinema.',
  'A sea lion once barked in F-sharp directly into my condenser mic. Career highlight.',
  'Zero engine roar on this boat. My noise floor is going to look immaculate.',
];
const FOG_START = [
  'Kill the way—rolling tape. Hold her steady for eighteen seconds.',
  'Perfect drift. Recording now—try not to sneeze near the stern.',
  'Levels look gorgeous. Give me eighteen quiet seconds right here.',
];
const FOG_MID1 = [
  'Hear that? Distant foghorn over minor-key gull commentary. Sublime.',
  'Getting crisp sea-lion percussion off the port bow. Don\u2019t touch a dial.',
  'The swell against the hull adds a lovely 40-hertz warmth.',
];
const FOG_MID2 = [
  'That pelican just coughed over take two. Holding steady for clean room tone.',
  'Wait for it... yes! Textbook bay echo. Four more seconds.',
  'Almost wrapped—nobody drop a cleat until the red light blinks off.',
];
const FOG_BACK = [
  'Got it! Museum-grade foghorn reverb. Back to the dock whenever you\u2019re ready.',
  'That\u2019s a wrap. Best acoustic take since last October. Home, captain.',
  'Saved to dual SD cards. Let\u2019s bring these priceless honks ashore.',
];
const FOG_REVIEW = [
  'Whisper-quiet hull, rock-steady hold, zero motor hum on the tape. Five stars.',
  'Best floating recording studio in Foghorn Bay. Worth every cent of the tip.',
  'Captured two foghorns and a baritone sea lion in crystal clarity. Masterful.',
];

const BRIDGE_HELLO = [
  'Binoculars, hull ledger, and three sharpened pencils—ready to cross the straits!',
  'I\u2019ve logged 114 lake freighters this season. Let\u2019s make it 115.',
  'Love a freshwater crossing! No salt crust on my lenses today.',
];
const BRIDGE_PIN = [
  'Charted across the channel—prime sightlines for ore boats and lift spans.',
  'Keep an eye on the main lane. Rumor says an iron-ore laker is making her run.',
  'Nothing beats watching a 700-foot hull slide past a freshwater drawbridge.',
];
const BRIDGE_MID = [
  'Did you know freshwater lakers outlast ocean ships by decades? Almost zero rust.',
  'Check the counterweight geometry on these straits bridges—pure industrial poetry.',
  'I grade every drawbridge by bell pitch and lift speed. This harbor is top tier.',
];
const BRIDGE_SPOT = [
  'Whoa—spot that hull line! Putting a gold star in the ledger for this crossing.',
  'If an ore boat blows a master salute right now, I might actually tear up.',
  'Look at those harbor cranes and channel marks. Best maritime view on the lakes.',
];
const BRIDGE_REVIEW = [
  'Logged three hull numbers and a glorious bridge angle. Finest skipper on the lakes!',
  'Textbook seamanship across the straits. My spotting notebook is overflowing.',
  'Five stars and a hefty tip—smooth deck for steady binocular work.',
];

const PIZZA_HELLO = [
  'Three stacked supreme pies—extra mozzarella! Please tell me this boat is quick.',
  'Do NOT let these boxes slide! Delivery across the river before the crust softens.',
  'Harbor express, right? Three piping-hot pies and a very hungry penthouse.',
];
const PIZZA_PIN = [
  'Straight across the harbor—every second counts while the cheese is still stretchy!',
  'Punch it when we clear the no-wake buoys! Bridge traffic would\u2019ve killed these pies.',
  'Client promised double tip if the oregano still hits them from ten feet away.',
];
const PIZZA_MID = [
  'Holding the stack like a newborn! Smooth wake, captain—garlic knots are shifting.',
  'Faster than the ferry, drier than the subway, and smells ten times better.',
  'Just checked the thermal bag: still 165 degrees. We\u2019re making harbor history!',
];
const PIZZA_NEAR = [
  'I can see the pier! Keep her level on the turn—three intact pies incoming!',
  'Almost there! Nobody on the dock has any idea how fresh this delivery is.',
  'Line up that berth—we\u2019re about to shatter the cross-river pizza record!',
];
const PIZZA_REVIEW_FAST = [
  'Piping hot, zero cheese slide, beat the bridge traffic by twenty minutes! Hero!',
  'Delivered so fast the crust still crackled. Huge tip—you earned every dollar!',
  'Five stars! Best waterborne pizza sprint in Empire Harbor history.',
];
const PIZZA_REVIEW_STEADY = [
  'Took it steady, kept every box upright, and the pies stayed warm. Solid run!',
  'Zero spilled garlic knots and a smooth dockside landing. Still tipping nicely!',
  'Not a land-speed record, but every slice arrived intact. Five stars, captain.',
];

/** Picks a scenic, reachable open-water listening spot on Foghorn Bay within `reach` metres of `from`. */
export function listeningSpot(w: World, from: Place, reach: number, R: () => number): Place | null {
  const lanes = w.meta.routes;
  const clearOfLanes = (x: number, y: number) => {
    for (const r of lanes) for (let j = 0; j < r.p.length; j += 2) if (Math.hypot(r.p[j] - x, r.p[j + 1] - y) < 260) return false;
    return true;
  };
  const valid = (x: number, y: number, minClr: number) => {
    const d = Math.hypot(x - from.x, y - from.y);
    return d >= 1100 && d <= Math.min(reach, 9500) && w.inside(x, y) && w.reachable(x, y) && w.depth(x, y) >= 7 && w.clearance(x, y) >= minClr && clearOfLanes(x, y);
  };
  const near: Place[] = [];
  const landmarks: { x: number; y: number }[] = [
    ...(w.meta.sights ?? []).filter((s) => s.k === 'horn' || s.k === 'lighthouse' || s.k === 'lions'),
    ...(w.meta.bridges ?? []).flatMap((b) => b.towers.map((t) => ({ x: t[0], y: t[1] }))),
  ];
  for (const lm of landmarks) {
    for (const rad of [220, 360, 540, 760]) {
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785 + R() * 0.25, x = lm.x + Math.cos(a) * rad, y = lm.y + Math.sin(a) * rad;
        if (valid(x, y, 100)) near.push({ n: EGGS['fog-listener'].spotName, x: Math.round(x), y: Math.round(y), mode: 'anchor', sub: '' });
      }
    }
  }
  if (near.length) {
    near.sort((p, q) => gap(p, from) - gap(q, from));
    return near[Math.floor(R() * Math.min(6, near.length))];
  }
  const open: Place[] = [];
  for (let i = 0; i < 1200 && open.length < 24; i++) {
    const a = R() * Math.PI * 2, r = 1200 + R() * Math.max(400, Math.min(reach, 8500) - 1200);
    const x = from.x + Math.cos(a) * r, y = from.y + Math.sin(a) * r;
    if (valid(x, y, 120)) open.push({ n: EGGS['fog-listener'].spotName, x: Math.round(x), y: Math.round(y), mode: 'anchor', sub: '' });
  }
  open.sort((p, q) => gap(p, from) - gap(q, from));
  return open.length ? open[Math.floor(R() * Math.min(6, open.length))] : null;
}

/** Picks a scenic crossing dock for `bridge-spotter` or `pizza-courier`. */
function crossingDock(sim: Sim, home: Place, docks: Place[], id: EggId, reach: number, R: () => number): Place | null {
  const w = sim.world, minD = id === 'pizza-courier' ? 1100 : 1600, maxD = Math.min(reach, id === 'pizza-courier' ? 9000 : 12_500);
  let pool = docks.filter((p) => p !== home && gap(p, home) >= minD && gap(p, home) <= maxD);
  if (!pool.length) pool = docks.filter((p) => p !== home && gap(p, home) >= 500 && gap(p, home) <= reach);
  if (!pool.length) return null;
  if (id === 'bridge-spotter') {
    const interest = [
      ...(w.meta.drawbridges ?? []).map((d) => ({ x: (d.a[0] + d.b[0]) / 2, y: (d.a[1] + d.b[1]) / 2 })),
      ...(w.meta.bridges ?? []).flatMap((b) => b.towers.map((t) => ({ x: t[0], y: t[1] }))),
      ...(w.meta.sights ?? []).filter((s) => s.k === 'crane'),
    ];
    const score = (p: Place) => {
      const mx = (home.x + p.x) / 2, my = (home.y + p.y) / 2;
      const bonus = interest.some((q) => Math.hypot(q.x - mx, q.y - my) < 2800 || Math.hypot(q.x - p.x, q.y - p.y) < 1600) ? -2200 : 0;
      return gap(home, p) + bonus;
    };
    pool.sort((a, b) => score(a) - score(b));
  } else {
    pool.sort((a, b) => gap(home, a) - gap(home, b));
  }
  return pool[Math.floor(R() * Math.min(4, pool.length))];
}

/** Controller for location-exclusive easter egg passengers across non-Flamingo worlds. */
export class LocationEggs {
  /** Completed trips per egg ID. */
  done: Record<EggId, number> = { 'fog-listener': 0, 'bridge-spotter': 0, 'pizza-courier': 0 };
  private last = -REST;
  private R: () => number;
  private kept = '';
  private drillId: string | null = null;

  /** `text` is what `save()` wrote; `drill` accepts an EggId (or `'1'`/`'any'`) to guarantee the matching egg next without altering saved progress. */
  constructor(R: () => number = Math.random, text: string | null = null, drill: string | null = null) {
    this.R = R;
    if (text) {
      try {
        const j = JSON.parse(text) as { d?: Record<string, unknown>; l?: unknown } | null;
        if (j && typeof j === 'object') {
          for (const id of EGG_IDS) {
            const v = j.d?.[id];
            if (typeof v === 'number' && Number.isInteger(v) && v >= 0) this.done[id] = v;
          }
          if (typeof j.l === 'number' && Number.isInteger(j.l)) this.last = j.l;
        }
      } catch { /* start fresh on unreadable saves */ }
    }
    this.kept = this.text();
    if (drill !== null && drill !== '') {
      this.drillId = drill;
    }
  }

  private text() { return JSON.stringify({ d: this.done, l: this.last }); }
  save() { return this.drillId !== null ? this.kept : this.text(); }
  reset() {
    for (const id of EGG_IDS) this.done[id] = 0;
    this.last = -REST;
  }

  private pick<T>(id: EggId, a: readonly T[]): T { return a[(this.done[id] ?? 0) % a.length]; }
  private send(rides: Rides, id: EggId, text: string, note?: string): 'said' {
    rides.text({ who: EGGS[id].name, text, note });
    return 'said';
  }

  /** Greeting text when the special guest steps aboard. */
  hello(e: EggRun): string {
    if (e.id === 'fog-listener') return this.pick(e.id, FOG_HELLO);
    if (e.id === 'bridge-spotter') return this.pick(e.id, BRIDGE_HELLO);
    return this.pick(e.id, PIZZA_HELLO);
  }

  /** Returns a special passenger offer if this map has an exclusive egg and conditions are met. */
  find(sim: Sim, rides: Rides): Ride | null {
    const spec = Object.values(EGGS).find((e) => e.place === sim.world.meta.id);
    if (!spec) return null;
    const drilling = this.drillId !== null;
    if (drilling) {
      if (this.drillId !== '1' && this.drillId !== 'any' && this.drillId !== spec.id) return null;
    } else {
      if (this.last > rides.count) this.last = rides.count;
      if (rides.count < FIRST || rides.count - this.last < REST || this.R() > CHANCE) return null;
    }
    const b = sim.boat;
    const docks = stations(sim.world).filter((s) => s.berths.length).map((s) => sim.world.meta.places.find((p) => p.n === s.name)!).filter(Boolean);
    const near = docks.filter((p) => gap(p, b) < 7500).sort((p, q) => gap(p, b) - gap(q, b));
    if (!near.length) return null;
    const kn = Math.min(24, sim.ap.cruiseKn);
    const left = Math.max(sim.charge, sim.moored ? sim.shore.charge : 0) - 0.14;
    const need = (m: number) => sim.chargeFor(m * 1.4, kn);

    for (const home of near.slice(0, 4)) {
      const far = gap(home, b) < 560 ? 0 : gap(home, b);
      let reach = spec.kind === 'roundtrip' ? 9500 : 12_500;
      const mult = spec.kind === 'roundtrip' ? 2 : 1;
      while (reach > 1200 && need(far + reach * mult) > left) reach -= 400;
      if (reach <= 1200) continue;
      const spot = spec.kind === 'roundtrip' ? listeningSpot(sim.world, home, reach, this.R) : crossingDock(sim, home, docks, spec.id, reach, this.R);
      if (!spot) continue;

      const dist = gap(home, spot);
      const nmi = (dist * 1.12) / 1852;
      const away = (far * 1.12) / 1852;
      const eta = far ? est(sim, far, 1) : est(sim, 0, 1) / 2;
      const due = est(sim, dist, spec.kind === 'roundtrip' ? 0 : 1);
      const fare = fareFor(nmi * mult, 1, 1, away);
      const tip = spec.id === 'pizza-courier'
        ? 180 + 20 * Math.floor(this.R() * 6) // $180-$280 brisk tip
        : 160 + 20 * Math.floor(this.R() * 5); // $160-$240 generous tip
      const p: Party = { name: spec.name, people: [spec.look], from: home, to: spot, nmi, fare, eta, wait: 0, at: 0, due, held: 0, lost: {}, stars: 5, on: false, out: false };
      const egg: EggRun = { id: spec.id, stage: 'out', t: 0, spot, home, tip, said: 0, ...(spec.id === 'pizza-courier' && { par: due }) };
      return { from: home, to: spot, way: [spot], parties: [p], away, busy: 1, leg: 'offer', t: 0, clock: 0, drive: true, void: false, joins: 0, egg };
    }
    return null;
  }

  /** Advances an active special guest ride. */
  step(sim: Sim, r: Ride, rides: Rides, dt: number): 'said' | 'paid' | null {
    const e = r.egg!, b = sim.boat, p = r.parties[0], m = sim.moored;
    e.t += dt;

    if (e.id === 'fog-listener') {
      const d = gap(b, e.spot), sp = Math.hypot(b.vx, b.vy);
      if (e.stage === 'out') {
        if (!e.said && e.t > 2) { e.said = 1; return this.send(rides, e.id, this.pick(e.id, FOG_PIN), `${e.spot.n}, ${((d * 1.12) / 1852).toFixed(1)} nmi out`); }
        if (e.said === 1 && !m && d < gap(e.home, e.spot) * 0.55) { e.said = 2; return this.send(rides, e.id, this.pick(e.id, FOG_OUT)); }
        const there = d < NEAR && (!sim.ap.engaged || sim.ap.phase === 'hold');
        r.say = there && sp >= SLOW ? 'Slow down to record' : undefined;
        if (there && sp < SLOW) {
          this.turn(e, 'wait');
          r.say = 'Hold still \u2014 recording';
          e.said = 1;
          return this.send(rides, e.id, this.pick(e.id, FOG_START));
        }
        rides.carryOn(sim, r, e.spot);
        return null;
      }
      if (e.stage === 'wait') {
        r.say = 'Hold still \u2014 recording';
        if (sp > SLOW * 1.4) { e.t -= dt; return null; }
        if (e.said < 2 && e.t > 6) { e.said = 2; return this.send(rides, e.id, this.pick(e.id, FOG_MID1)); }
        if (e.said < 3 && e.t > 13) { e.said = 3; return this.send(rides, e.id, this.pick(e.id, FOG_MID2)); }
        if (e.t < LISTEN_SEC) return null;
        this.turn(e, 'back');
        r.say = undefined;
        r.drive ||= sim.ap.engaged;
        r.from = r.to = p.to = e.home;
        r.way = [e.home];
        p.due = r.clock + est(sim, gap(b, e.home), 1);
        rides.sail(sim, e.home);
        e.said = 1;
        return this.send(rides, e.id, this.pick(e.id, FOG_BACK));
      }
      if (m && gap(m, e.home) < 560) {
        const text = this.pick(e.id, FOG_REVIEW);
        this.done[e.id]++;
        const res = rides.tipped(r, p, e.tip, text, 'Clean acoustic take');
        this.last = rides.count;
        return res;
      }
      rides.carryOn(sim, r, e.home);
      return null;
    }

    // Point-to-point crossings: bridge-spotter & pizza-courier
    const d = gap(b, e.spot), full = Math.max(1, gap(e.home, e.spot));
    if (m && gap(m, e.spot) < 560) {
      if (e.id === 'pizza-courier') {
        const brisk = r.clock <= Math.max(e.par ?? p.due, p.due);
        const tip = brisk ? e.tip : Math.round(e.tip * 0.6);
        const text = this.pick(e.id, brisk ? PIZZA_REVIEW_FAST : PIZZA_REVIEW_STEADY);
        const why = brisk ? 'Piping hot delivery' : 'Delivered warm & intact';
        this.done[e.id]++;
        const res = rides.tipped(r, p, tip, text, why);
        this.last = rides.count;
        return res;
      }
      const text = this.pick(e.id, BRIDGE_REVIEW);
      this.done[e.id]++;
      const res = rides.tipped(r, p, e.tip, text, 'Prime hull spotting');
      this.last = rides.count;
      return res;
    }

    if (e.id === 'bridge-spotter') {
      if (!e.said && e.t > 2.5) { e.said = 1; return this.send(rides, e.id, this.pick(e.id, BRIDGE_PIN), `Hull spotting bound for ${e.spot.n}`); }
      if (e.said === 1 && !m && d < full * 0.55) { e.said = 2; return this.send(rides, e.id, this.pick(e.id, BRIDGE_MID)); }
      if (e.said === 2 && !m && d < full * 0.25) { e.said = 3; return this.send(rides, e.id, this.pick(e.id, BRIDGE_SPOT)); }
    } else {
      if (!e.said && e.t > 2) { e.said = 1; return this.send(rides, e.id, this.pick(e.id, PIZZA_PIN), `3 hot pies for ${e.spot.n}`); }
      if (e.said === 1 && !m && d < full * 0.55) { e.said = 2; return this.send(rides, e.id, this.pick(e.id, PIZZA_MID)); }
      if (e.said === 2 && !m && d < full * 0.24) { e.said = 3; return this.send(rides, e.id, this.pick(e.id, PIZZA_NEAR)); }
    }
    rides.carryOn(sim, r, e.spot);
    return null;
  }

  private turn(e: EggRun, stage: EggRun['stage']) { e.stage = stage; e.t = 0; e.said = 0; }

  /** Revives a saved egg run if it belongs to this world and its spots are valid. */
  revive(j: unknown, w: World): EggRun | null {
    const o = j as Partial<EggRun> | null | undefined;
    const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    if (!o || typeof o.id !== 'string' || !(o.id in EGGS)) return null;
    const spec = EGGS[o.id as EggId];
    if (spec.place !== w.meta.id) return null;
    const home = w.meta.places.find((p) => p.mode === 'dock' && p.n === o.home?.n);
    if (!home || !o.spot || !['out', 'wait', 'back'].includes(o.stage as string) || ![o.t, o.tip, o.said].every(n)) return null;
    let spot: Place | undefined;
    if (spec.kind === 'roundtrip') {
      if (!n(o.spot.x) || !n(o.spot.y) || !w.reachable(o.spot.x, o.spot.y)) return null;
      spot = { n: spec.spotName, x: o.spot.x, y: o.spot.y, mode: 'anchor', sub: '' };
    } else {
      spot = w.meta.places.find((p) => p.mode === 'dock' && p.n === o.spot?.n);
    }
    if (!spot) return null;
    return {
      id: spec.id,
      stage: o.stage!,
      t: Math.max(0, o.t!),
      spot,
      home,
      tip: Math.min(400, Math.max(0, o.tip!)),
      said: Math.max(0, o.said!),
      ...(n(o.par) && { par: o.par }),
    };
  }
}

export { LocationEggs as SpecialGuests };

// ---- Ambient Horn Call-and-Response ----
const HORN_WHALE = [
  'BwoooOOOoom\u2014a deep, resonant tail-slap answers across the swell.',
  'A misty spout rises off your beam. Pretty sure that counts as a wave.',
  'Mrrroooowww... the whale holds a lower note than your horn ever could.',
  'A massive fluke lifts in salute before slipping back under.',
];
const HORN_FERRY = [
  'HOOOONK! Two booming blasts answer from the bridge\u2014captain\u2019s salute.',
  'Three cheerful shorts on the whistle. Passengers on the upper deck wave back.',
  'BWAAMP! \u201cNice horn, little boat\u2014mind our wake!\u201d',
  'A brass reply rolls off the car deck. Commuters approve.',
];
const HORN_SHIP = [
  'BRRRRRROOOOOM! Your coffee cup vibrates clear across the console.',
  'One cavernous bass blast from the wheelhouse. The windows rattle.',
  'A polite, earth-shaking foghorn salute from six decks up.',
];
const HORN_LIONS = [
  'ARK! ARK! ARK! Twelve grumpy sea lions immediately outvote your horn.',
  'A chorus of indignant barking erupts from the dock floats.',
  'One giant bull sea lion lifts his chin and barks back in rhythm.',
];
const HORN_FOGHORN = [
  'BWWWWAAAAH\u2014the station diaphone answers two octaves lower.',
  'A long, proud boom rolls across the water. You started a duet.',
];
const HORN_LIGHTHOUSE = [
  'The beacon gives a crisp double-flash from the lantern room. Message received.',
  'A distant brass bell rings twice from the headland gallery.',
  'The headland fog signal answers with a warm, gravelly blast.',
];

const lastHornAt = new WeakMap<Sim, number>();
const HORN_COOLDOWN = 15; // sim seconds between ambient horn replies

/** Returns an occasional fun call-and-response text when the player blows the horn near a ferry, whale, freighter, or lighthouse/sea-lion sight. */
export function hornReply(sim: Sim, R: () => number = Math.random): { who: string; text: string } | null {
  const prev = lastHornAt.get(sim);
  if (prev !== undefined && sim.t >= prev && sim.t - prev < HORN_COOLDOWN) return null;
  const b = sim.boat;
  const choose = <T>(a: readonly T[]) => a[Math.min(a.length - 1, Math.floor(R() * a.length))];

  type Candidate = { d: number; who: string; lines: readonly string[] };
  const hits: Candidate[] = [];

  for (const v of sim.traffic.list) {
    const d = Math.hypot(v.x - b.x, v.y - b.y);
    if (v.kind === 'whale' && d < 850) hits.push({ d, who: 'Harbor Whale', lines: HORN_WHALE });
    else if (v.kind === 'ferry' && d < 900) hits.push({ d, who: v.name || 'Commuter Ferry', lines: HORN_FERRY });
    else if (v.kind === 'ship' && d < 950) hits.push({ d, who: v.name || 'Freighter', lines: HORN_SHIP });
  }
  for (const s of sim.world.meta.sights ?? []) {
    const d = Math.hypot(s.x - b.x, s.y - b.y);
    if (s.k === 'lions' && d < 750) hits.push({ d, who: 'Sea Lions', lines: HORN_LIONS });
    else if (s.k === 'horn' && d < 800) hits.push({ d, who: 'Foghorn Station', lines: HORN_FOGHORN });
    else if (s.k === 'lighthouse' && d < 850) hits.push({ d, who: 'Lighthouse Keeper', lines: HORN_LIGHTHOUSE });
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.d - b.d);
  lastHornAt.set(sim, sim.t);
  return { who: hits[0].who, text: choose(hits[0].lines) };
}
