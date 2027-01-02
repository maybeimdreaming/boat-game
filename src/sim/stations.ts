// Charging stations at the harbours, what they ask for power and repairs, and the skipper's money.
import type { Berth } from './berths.ts';
import { findBerths, findOpenBerths } from './berths.ts';
import { BOATS, boatById } from './boats.ts';
import type { BoatId, BoatSpec } from './boats.ts';
import type { Body } from './damage.ts';
import type { Sim } from './sim.ts';
import { vessel } from './traffic.ts';
import type { Vessel } from './traffic.ts';
import type { World } from './world.ts';
import { placeInfo } from '../places.ts';

export const PACK = 240; // kWh
export interface Station { name: string; x: number; y: number; /** Dollars per kWh. */ price: number; /** Full-service marina: 2× supercharging, express repairs, upgrade shop, boatyard & brokerage. */ marina: boolean; /** The berths with a charging post, best first. */ berths: Berth[] }
const books = new WeakMap<World, Station[]>();

/** Nobody should be further than this from a yard that can mend her, in metres as the gull flies, and how many marinas a map may have to manage it. */
const COVER = 11_000, MOST = 7;
/** Picks 2–3 well-spaced full-service marinas per map, always favouring the starting harbour and named marinas/wharves, and more on a map so big that some dock would be left far from repairs. */
function pickMarinas(w: World, list: Station[]): Set<string> {
  const picked: Station[] = [], startName = placeInfo(w.meta.id).start;
  const target = Math.min(list.length, list.length >= 10 ? 3 : 2);
  const add = (s: Station | undefined) => { if (s && !picked.includes(s)) picked.push(s); };
  add(list.find((s) => s.name === startName) ?? list[0]);
  const named = list.filter((s) => !picked.includes(s) && /marina|quay|wharf|yacht|boatyard/i.test(s.name));
  while (picked.length < target) {
    const pool = named.some((s) => !picked.includes(s)) ? named.filter((s) => !picked.includes(s)) : list.filter((s) => !picked.includes(s));
    if (!pool.length) break;
    // Pick the candidate farthest from already-chosen marinas so coverage spans the whole map.
    let best = pool[0], bestDist = -1;
    for (const c of pool) {
      const d = Math.min(...picked.map((p) => Math.hypot(p.x - c.x, p.y - c.y)));
      if (d > bestDist) { bestDist = d; best = c; }
    }
    add(best);
  }
  // The only places that repair her, so fill in wherever the nearest is a long haul: each time the dock that brings the farthest one closest.
  const wide = ({ berths: [b] }: Station) => w.clearance(b.x + b.ox * 40, b.y + b.oy * 40) >= 32; // not up a narrow basin, which her parked boats would close off
  const room = list.filter((s) => s.berths.length >= 3 && wide(s)), lag = (l: Station[]) => { let far = 0, sum = 0; for (const s of list) { const d = Math.min(...l.map((p) => Math.hypot(p.x - s.x, p.y - s.y))); far = Math.max(far, d); sum += d; } return { far, sum }; };
  while (picked.length < MOST && lag(picked).far > COVER) {
    let best: Station | undefined, low = Infinity;
    for (const c of room) { if (picked.includes(c)) continue; const { far, sum } = lag([...picked, c]), v = far + sum / list.length; if (v < low) { low = v; best = c; } }
    if (!best) break; add(best);
  }
  return new Set(picked.map((s) => s.name));
}

/** One station per harbour, with a post at each of its best berths. City docks charge more than quiet ones. */
export function stations(w: World): Station[] {
  let s = books.get(w);
  if (!s) {
    s = w.meta.places.filter((p) => p.mode === 'dock').map((p, i) => ({
      name: p.n, x: p.x, y: p.y,
      price: Math.round((0.38 + (p.dear ? 0.17 : 0) + ((i * 37) % 11) * 0.012) * 100) / 100,
      marina: false,
      berths: findBerths(w, p.x, p.y, 450, 5),
    }));
    const full = pickMarinas(w, s);
    for (const q of s) q.marina = full.has(q.name);
    books.set(w, s);
  }
  return s;
}
/** The station whose power reaches a boat tied up here. */
export const stationAt = (w: World, x: number, y: number): Station | null => stations(w).find((s) => Math.hypot(s.x - x, s.y - y) < 520) ?? null;
/** Closest full-service marina to `(x, y)`. */
export const nearestMarina = (w: World, x: number, y: number): Station | null => {
  let best: Station | null = null, dist = Infinity;
  for (const s of stations(w)) {
    if (!s.marina) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < dist) { dist = d; best = s; }
  }
  return best;
};

/** Where a hull lies when she comes to `(x, y)`: square under the canopy if that is a marina's own spot and it is free, and never half in front of one, where its posts are in the way. */
export function berthAt(w: World, x: number, y: number, radius: number, vessels: readonly Vessel[], spec?: BoatSpec): Berth | null {
  const near = stations(w).filter((s) => s.marina && Math.hypot(s.x - x, s.y - y) < radius + 260), own = near.find((s) => Math.hypot(s.x - x, s.y - y) < 60)?.berths[0];
  const askew = (b: Berth) => near.some(({ berths: [c] }) => { const dx = b.x - c.x, dy = b.y - c.y, along = Math.abs(dx * Math.sin(c.h) + dy * Math.cos(c.h)); return Math.abs(dx * c.ox + dy * c.oy) < 8 && along > 3.2 && along < 9.5 + (spec?.length ?? 15) / 2; });
  const under = own && findOpenBerths(w, own.x, own.y, 8, 1, vessels, spec)[0]; if (under && !askew(under)) return under;
  return findOpenBerths(w, x, y, radius, 5, vessels, spec).find((b) => !askew(b)) ?? null;
}

/** Solid water-side dolphin piling clusters supporting each Full-Service Marina's covered boathouse canopy. */
export interface MarinaPiling { x: number; y: number; r: number; what: string; kind: 'buoy'; station: string }
const pilingBooks = new WeakMap<World, MarinaPiling[]>();
/** Matches `marina3d.ts` outer dolphin clusters (`OUTER_COL_OFF = 9.5 m`, `colZ = ±8.3 m`, timber cluster radius `0.78 m`). */
export function marinaPilings(w: World): readonly MarinaPiling[] {
  let list = pilingBooks.get(w);
  if (!list) {
    list = [];
    for (const s of stations(w)) {
      if (!s.marina || !s.berths.length) continue;
      const b0 = s.berths[0];
      const sh = Math.sin(b0.h), ch = Math.cos(b0.h);
      for (const along of [-8.3, 8.3]) {
        list.push({
          x: b0.x + b0.ox * 9.5 - sh * along,
          y: b0.y + b0.oy * 9.5 - ch * along,
          r: 0.78,
          what: 'a marina piling',
          kind: 'buoy',
          station: s.name,
        });
      }
    }
    pilingBooks.set(w, list);
  }
  return list;
}

/** A mooring slot reserved outside a Full-Service Marina for a non-active fleet vessel. */
export interface FleetSlot {
  x: number;
  y: number;
  h: number;
  ox: number;
  oy: number;
  shelter: number;
  phase: number;
}

const fleetSlotBooks = new WeakMap<World, Map<string, FleetSlot[]>>();

/** Picks up to 3 non-overlapping mooring slots outside a full-service marina (`berths[1..3]`, with flank open-water fallback). */
export function marinaFleetSlots(w: World, st: Station): FleetSlot[] {
  let bySt = fleetSlotBooks.get(w);
  if (!bySt) {
    bySt = new Map();
    fleetSlotBooks.set(w, bySt);
  }
  const hit = bySt.get(st.name);
  if (hit) return hit;

  const b0 = st.berths[0];
  if (!st.marina || !b0) {
    bySt.set(st.name, []);
    return [];
  }

  const slots: FleetSlot[] = [];
  const used: { x: number; y: number }[] = [{ x: b0.x, y: b0.y }];
  const farEnough = (x: number, y: number, minDist = 22) =>
    used.every((u) => Math.hypot(u.x - x, u.y - y) >= minDist);

  // Never park a fleet boat inside the canopy mouth / approach corridor directly in front of b0.
  const clearOfApproach = (x: number, y: number) => {
    const out = (x - b0.x) * b0.ox + (y - b0.y) * b0.oy;
    const along = Math.abs((x - b0.x) * Math.sin(b0.h) + (y - b0.y) * Math.cos(b0.h));
    return !(out > -2 && out < b0.off + 12 && along < 12);
  };

  for (let i = 1; i < st.berths.length && slots.length < 3; i++) {
    const b = st.berths[i];
    if (!farEnough(b.x, b.y, 22) || !clearOfApproach(b.x, b.y)) continue;
    used.push({ x: b.x, y: b.y });
    slots.push({
      x: b.x,
      y: b.y,
      h: b.h,
      ox: b.ox,
      oy: b.oy,
      shelter: w.shelter(b.x, b.y),
      phase: i * 1.9 + (b.x * 0.013 + b.y * 0.017),
    });
  }

  if (slots.length < 3) {
    const sh = Math.sin(b0.h);
    const ch = Math.cos(b0.h);
    // Flank-only fallback positions spaced cleanly so fleet boats never sit bumper-to-bumper or block the canopy.
    const candidates: [number, number][] = [
      [24, 0],
      [-24, 0],
      [48, 0],
      [-48, 0],
      [24, 18],
      [-24, 18],
      [26, 28],
      [-26, 28],
    ];
    for (const [along, out] of candidates) {
      if (slots.length >= 3) break;
      const cx = b0.x + sh * along + b0.ox * out;
      const cy = b0.y + ch * along + b0.oy * out;
      if (!farEnough(cx, cy, 22) || !clearOfApproach(cx, cy)) continue;
      if (w.depth(cx, cy) < 1.8) continue;
      if (w.structDist(cx, cy, 8) < 3.4) continue;
      used.push({ x: cx, y: cy });
      slots.push({
        x: cx,
        y: cy,
        h: b0.h,
        ox: b0.ox,
        oy: b0.oy,
        shelter: w.shelter(cx, cy),
        phase: slots.length * 2.1 + (cx * 0.013 + cy * 0.017),
      });
    }
  }

  bySt.set(st.name, slots);
  return slots;
}

const fleetVesselBooks = new WeakMap<World, Map<BoatId, readonly Vessel[]>>();

/**
 * Physical hull descriptors for the non-active fleet boats moored outside every Full-Service Marina.
 * Shared between 3D visuals (`marina3d.ts`), berth occupancy, collision, and FSD camera perception.
 */
export function marinaFleetBoats(w: World, activeBoatId: BoatId): readonly Vessel[] {
  const active = boatById(activeBoatId).id;
  let byBoat = fleetVesselBooks.get(w);
  if (!byBoat) {
    byBoat = new Map();
    fleetVesselBooks.set(w, byBoat);
  }
  const hit = byBoat.get(active);
  if (hit) return hit;

  const out: Vessel[] = [];
  let id = -1000;
  for (const st of stations(w)) {
    if (!st.marina) continue;
    const slots = marinaFleetSlots(w, st);
    let idx = 0;
    for (const spec of BOATS) {
      if (spec.id === active) continue;
      if (idx >= slots.length) break;
      const slot = slots[idx++];
      const extraOut = Math.max(0, (spec.beam - 4.0) * 0.5) + 0.15;
      out.push(vessel({
        id: id--,
        kind: 'moored',
        x: slot.x + slot.ox * extraOut,
        y: slot.y + slot.oy * extraOut,
        h: slot.h,
        spd: 0,
        vx: 0,
        vy: 0,
        len: spec.length,
        beam: spec.beam,
        name: spec.name,
        seg: 0,
        dir: 1,
        wait: 0,
        cruise: 0,
        off: 0,
        seen: false,
        own: true,
      }));
    }
  }
  byBoat.set(active, out);
  return out;
}

/** Dollars to put right everything that is wrong with her. */
export const repairCost = (b: Body) => Math.ceil((1 - b.hull) * 900 + (1 - b.motors) * 600 + (1 - b.steering) * 300);
export const chargeCost = (from: number, to: number, price: number, pack = PACK) => Math.max(0, to - from) * pack * price;
/** What is done for nothing, so nobody is ever stranded: a slow trickle of power at any harbour, and at a marina enough repairs to be safe. Other docks only plug a hole and pump her out. */
export const FREE_CHARGE = 0.35, FREE_MEND = 0.55;
export const START_CASH = 140;
/** A tow always ends at a marina. What it costs to be hooked up, and for each nautical mile to get there. */
export const TOW_CALL = 45, TOW_MILE = 14;
/** The nearest marina to a boat lying here, how far it is by water, near enough, in nautical miles, and what the tow costs. */
export function towTo(w: World, x: number, y: number, hard = 1): { to: Station; nmi: number; fee: number } | null {
  const to = nearestMarina(w, x, y); if (!to) return null; const nmi = (Math.hypot(to.x - x, to.y - y) * 1.15) / 1852; return { to, nmi, fee: Math.round(((TOW_CALL + TOW_MILE * nmi) * hard) / 5) * 5 };
}

/** The wallet, and the taps it opens at the dock. Money is counted as the power flows and the work is done, so you can stop at any point.
 *  A bill it can't cover is put to the player: go into debt, or lose the game. In debt every further bill carries a fee and makes life a little harder. */
export class Purse {
  cash = START_CASH; /** Off means everything is free, as before there was money. */ on = true;
  /** Plug in on arrival, and up to where. */ auto = true; limit = 1;
  /** How many bills have been paid with money that wasn't there. */ level = 0;
  /** A bill waiting for an answer. Nothing else is charged until it has one. */ ask: { n: number; fee: number; what: string; then: (paid: number) => void } | null = null;
  private queue: { n: number; what: string; then: (paid: number) => void }[] = [];
  repairing = false; /** Fast charging on credit, which the player has to ask for at each stop. */ lend = false; /** Spent since tying up. */ power = 0; work = 0; private c = 0; private r = 0; private at: Berth | null = null; private credit = false;
  /** Power for nothing, and repairs done for nothing without being asked for. */ freePower = false; freeWork = false;
  /** Takes her as she is now, so nothing that was changed by hand gets billed. */
  sync(sim: Sim) { this.c = sim.charge; this.r = repairCost(sim.body); }
  /** Whether this stop is already being paid for on credit, and picking that up again after a reload, so its fee is not asked for twice. */
  get owing() { return !!this.at && (this.credit || this.lend); }
  again(sim: Sim, paid: boolean) { if (!sim.moored) return; this.at = sim.moored; this.power = this.work = 0; this.sync(sim); this.lend = true; this.credit = paid; }
  get paid() { return this.credit; }
  /** What the next bill in the red costs on top. */
  get fee() { return 25 + 10 * Math.min(12, this.level); }
  /** 1 when solvent, creeping up with every debt: what prices, fines and knocks are multiplied by. */
  get hard() { return 1 + 0.04 * Math.min(12, this.level); }
  price(st: Station) { return this.freePower ? 0 : Math.round(st.price * this.hard * 100) / 100; }
  /** Charges `n`. Calls `then` with what it came to, straight away or once the player has agreed to the debt. */
  bill(n: number, what: string, then: (paid: number) => void = () => {}) {
    if (!this.on || n <= 0) { then(0); return; } if (this.ask) { this.queue.push({ n, what, then }); return; } if (this.cash - n >= 0) { this.cash -= n; then(n); return; }
    if (this.cash < 0) { const all = n + this.fee; this.cash -= all; this.level++; then(all); return; }
    this.ask = { n, fee: this.fee, what, then };
  }
  /** The player's answer. False means the game is over. */
  answer(yes: boolean): boolean {
    const a = this.ask; this.ask = null; if (!a || !yes) { this.queue.length = 0; return yes; }
    this.cash -= a.n + a.fee; this.level++; a.then(a.n + a.fee);
    while (!this.ask && this.queue.length) { const q = this.queue.shift()!; this.bill(q.n, q.what, q.then); }
    return true;
  }
  /** A new game. */
  reset() { this.cash = START_CASH; this.level = 0; this.ask = null; this.queue.length = 0; this.credit = this.repairing = this.lend = false; }
  /** Called after every step of the sim. Returns what has just happened, if it is worth saying. */
  step(sim: Sim): 'charged' | 'repaired' | 'fee' | null {
    const m = sim.moored, S = sim.shore;
    const st = m ? stationAt(sim.world, m.x, m.y) : null;
    S.marina = !!st?.marina;
    if (!this.on) { S.charge = 1; S.fast = true; S.mend = 1; S.quick = true; this.at = m; return null; }
    if (m !== this.at) { this.at = m; this.c = sim.charge; this.r = repairCost(sim.body); this.power = this.work = 0; this.repairing = this.credit = this.lend = false; }
    if (sim.over) { S.fast = S.quick = this.repairing = false; S.charge = S.mend = 0; this.c = sim.charge; this.r = repairCost(sim.body); return null; }
    if (!m) return null; let said: 'charged' | 'repaired' | 'fee' | null = null;
    const dc = sim.charge - this.c, cost = repairCost(sim.body), dr = this.r - cost; this.c = sim.charge; this.r = cost;
    const p = S.fast && dc > 0 && st ? dc * sim.spec.packKwh * this.price(st) : 0, q = S.quick && dr > 0 && !this.freeWork ? dr * this.hard : 0;
    if (p + q > 0) {
      // A whole stop counts as one bill, so the fee is paid once however long she stays plugged in.
      if (this.cash - p - q < 0 && !this.credit) { if (this.cash < 0) { this.credit = true; this.cash -= this.fee; this.level++; said = 'fee'; } else if (!this.ask) { this.ask = { n: 0, fee: this.fee, what: q > 0 ? 'repairs' : 'charging', then: () => { this.credit = true; } }; } }
      this.cash = this.ask ? 0 : this.cash - p - q; this.power += p; this.work += q; // the last cent buys what it buys
    }
    const sides = Math.max(sim.body.bow, sim.body.port, sim.body.starboard, sim.body.stern);
    if (S.fast && sim.charge >= this.limit - 1e-6 && dc > 0) said = 'charged'; if (this.repairing && cost <= 0 && sides <= 0.001) { this.repairing = false; said = 'repaired'; const b = sim.body; b.bow = b.port = b.starboard = b.stern = 0; /* paid for in full, the sides included */ }
    if (!st?.marina) this.repairing = false; const yard = !!st?.marina || this.freeWork; // only a marina can lift her out and mend her
    const pay = !!st && this.auto && !this.ask && (this.freePower || this.cash > 0 || this.credit || this.lend); S.fast = pay && sim.charge < this.limit; S.charge = st ? (pay ? Math.max(FREE_CHARGE, this.limit) : FREE_CHARGE) : 0; S.quick = (this.repairing || this.freeWork) && !this.ask; S.mend = S.quick ? 1 : yard ? FREE_MEND : 0; return said;
  }
  earn(n: number) { if (this.on) this.cash += n; }
  /** The excess on the insurance after losing the boat: always less than doing the work yourself, never nothing. */
  excess(sim: Sim) { return this.on ? Math.round(180 + repairCost(sim.body) * 0.25 + (1 - Math.max(0, sim.charge)) * sim.spec.packKwh * 0.3 * this.hard) : 0; }
}
