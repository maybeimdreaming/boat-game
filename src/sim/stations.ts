// Charging stations at the harbours, what they ask for power and repairs, and the skipper's money.
import type { Berth } from './berths.ts';
import { findBerths } from './berths.ts';
import type { Body } from './damage.ts';
import type { Sim } from './sim.ts';
import type { World } from './world.ts';
import { placeInfo } from '../places.ts';

export const PACK = 240; // kWh
export interface Station { name: string; x: number; y: number; /** Dollars per kWh. */ price: number; /** Full-service marina: 2× supercharging, express repairs, upgrade shop, boatyard & brokerage. */ marina: boolean; /** The berths with a charging post, best first. */ berths: Berth[] }
const books = new WeakMap<World, Station[]>();

/** Picks 2–3 well-spaced full-service marinas per map, always favouring the starting harbour and named marinas/wharves. */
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

/** Dollars to put right everything that is wrong with her. */
export const repairCost = (b: Body) => Math.ceil((1 - b.hull) * 900 + (1 - b.motors) * 600 + (1 - b.steering) * 300);
export const chargeCost = (from: number, to: number, price: number, pack = PACK) => Math.max(0, to - from) * pack * price;
/** What the harbour does for nothing, so nobody is ever stranded: a slow trickle of power and enough repairs to be safe. */
export const FREE_CHARGE = 0.35, FREE_MEND = 0.55;
export const TOW = 90, START_CASH = 140; // a first tow never has to be paid for on credit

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
    if (S.fast && sim.charge >= this.limit - 1e-6 && dc > 0) said = 'charged'; if (this.repairing && cost <= 0 && sides <= 0.001) { this.repairing = false; said = 'repaired'; }
    const pay = !!st && this.auto && !this.ask && (this.freePower || this.cash > 0 || this.credit || this.lend); S.fast = pay && sim.charge < this.limit; S.charge = st ? (pay ? Math.max(FREE_CHARGE, this.limit) : FREE_CHARGE) : 0; S.quick = (this.repairing || this.freeWork) && !this.ask; S.mend = S.quick ? 1 : FREE_MEND; return said;
  }
  earn(n: number) { if (this.on) this.cash += n; }
  /** The excess on the insurance after losing the boat: always less than doing the work yourself, never nothing. */
  excess(sim: Sim) { return this.on ? Math.round(250 + repairCost(sim.body) * 0.35 + (1 - Math.max(0, sim.charge)) * sim.spec.packKwh * 0.3 * this.hard) : 0; }
}
