// Charging stations at the harbours, what they ask for power and repairs, and the skipper's money.
import type { Berth } from './berths.ts';
import { findBerths } from './berths.ts';
import type { Body } from './damage.ts';
import type { Sim } from './sim.ts';
import type { World } from './world.ts';

export const PACK = 240; // kWh
export interface Station { name: string; x: number; y: number; /** Dollars per kWh. */ price: number; /** The berths with a charging post, best first. */ berths: Berth[] }
const books = new WeakMap<World, Station[]>();
/** One station per harbour, with a post at each of its best berths. City docks charge more than quiet ones. */
export function stations(w: World): Station[] {
  let s = books.get(w); if (!s) books.set(w, (s = w.meta.places.filter((p) => p.mode === 'dock').map((p, i) => ({ name: p.n, x: p.x, y: p.y, price: Math.round((0.38 + (p.sub === 'San Francisco' ? 0.17 : 0) + ((i * 37) % 11) * 0.012) * 100) / 100, berths: findBerths(w, p.x, p.y, 450, 5) })))); return s;
}
/** The station whose power reaches a boat tied up here. */
export const stationAt = (w: World, x: number, y: number): Station | null => stations(w).find((s) => Math.hypot(s.x - x, s.y - y) < 520) ?? null;

/** Dollars to put right everything that is wrong with her. */
export const repairCost = (b: Body) => Math.ceil((1 - b.hull) * 900 + (1 - b.motors) * 600 + (1 - b.steering) * 300);
export const chargeCost = (from: number, to: number, price: number) => Math.max(0, to - from) * PACK * price;
/** What the harbour does for nothing, so nobody is ever stranded: a slow trickle of power and enough repairs to be safe. */
export const FREE_CHARGE = 0.35, FREE_MEND = 0.55;
export const TOW = 150, START_CASH = 600;

/** The wallet, and the taps it opens at the dock. Money is counted as the power flows and the work is done, so you can stop at any point. */
export class Purse {
  cash = START_CASH; /** Off means everything is free, as before there was money. */ on = true;
  /** Plug in on arrival, and up to where. */ auto = true; limit = 1;
  repairing = false; /** Spent since tying up. */ power = 0; work = 0; private c = 0; private r = 0; private at: Berth | null = null;
  /** Called after every step of the sim. Returns true when a job has just been finished. */
  step(sim: Sim): 'charged' | 'repaired' | 'broke' | null {
    const m = sim.moored, S = sim.shore; if (!this.on) { S.charge = 1; S.fast = true; S.mend = 1; S.quick = true; this.at = m; return null; }
    if (m !== this.at) { this.at = m; this.c = sim.charge; this.r = repairCost(sim.body); this.power = this.work = 0; this.repairing = false; }
    if (!m) return null; const st = stationAt(sim.world, m.x, m.y); let said: 'charged' | 'repaired' | 'broke' | null = null;
    const dc = sim.charge - this.c, cost = repairCost(sim.body), dr = this.r - cost; this.c = sim.charge; this.r = cost;
    if (S.fast && dc > 0 && st) { const p = dc * PACK * st.price; this.cash -= p; this.power += p; } if (S.quick && dr > 0) { this.cash -= dr; this.work += dr; }
    if (this.cash <= 0 && (S.fast || S.quick)) { this.cash = 0; this.repairing = false; said = 'broke'; }
    if (S.fast && sim.charge >= this.limit - 1e-6 && dc > 0) said = 'charged'; if (this.repairing && cost <= 0) { this.repairing = false; said = 'repaired'; }
    const pay = !!st && this.auto && this.cash > 0; S.fast = pay && sim.charge < this.limit; S.charge = pay ? Math.max(FREE_CHARGE, this.limit) : FREE_CHARGE; S.quick = this.repairing && this.cash > 0; S.mend = S.quick ? 1 : FREE_MEND; return said;
  }
  pay(n: number) { const p = this.on ? Math.min(this.cash, Math.max(0, n)) : 0; this.cash -= p; return p; }
  earn(n: number) { if (this.on) this.cash += n; }
  /** The excess on the insurance after losing the boat: always less than doing the work yourself, never nothing. */
  excess(sim: Sim) { return this.on ? Math.round(250 + repairCost(sim.body) * 0.35 + (1 - Math.max(0, sim.charge)) * PACK * 0.3) : 0; }
}
