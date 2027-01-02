// Odometer, trip and energy figures for the cards, in the units a skipper would use.
import type { Sim } from '../sim/sim.ts';
import type { StoreKey } from '../sim/slots.ts';

export interface Leg { d: number; t: number; e: number; self: number }
export class Trips {
  odo: number; best: number; trip!: Leg; charge!: Leg; samples: number[] = []; total = { interventions: 0, contacts: 0 };
  private sim: Sim; private used = 0; private last: { d: number; c: number }; private saved = 0; private save: (k: StoreKey, v: string) => void; private odo0: number; private mark: { d: number; c: number }; private wasMoored = true;
  constructor(sim: Sim, get: (k: StoreKey) => string | null, save: (k: StoreKey, v: string) => void) {
    this.sim = sim; this.save = save; this.odo0 = this.odo = Number(get('odo')) || 0; this.best = Number(get('best')) || 0; this.last = { d: sim.stats.distance, c: sim.charge }; this.mark = { d: this.last.d, c: 0 }; this.start(); this.charge = { ...this.trip };
  }
  private now(): Leg { const s = this.sim.stats; return { d: s.distance, t: this.sim.swell /* the player's time, not the sim's */, e: this.used, self: s.selfDriven }; }
  /** Writes the miles down, which otherwise happens every 400 m. */
  keep() { this.saved = this.sim.stats.distance; this.save('odo', String(Math.round(this.odo))); this.save('best', String(Math.round(this.best))); }
  start() { this.trip = this.now(); }
  since(l: Leg): Leg { const n = this.now(); return { d: n.d - l.d, t: n.t - l.t, e: n.e - l.e, self: n.self - l.self }; }
  tick() {
    const s = this.sim, d = s.stats.distance, pack = s.spec.packKwh; if (s.charge < this.last.c) this.used += (this.last.c - s.charge) * pack; this.last = { d, c: s.charge }; this.odo = this.odo0 + d; this.best = Math.max(this.best, s.streak);
    if (d - this.mark.d > 40) { this.samples.push(Math.max(0, ((this.used - this.mark.c) / (d - this.mark.d)) * 1852)); this.mark = { d, c: this.used }; if (this.samples.length > 90) this.samples.shift(); if (d - this.saved > 400) this.keep(); }
    if (this.wasMoored && !s.moored) this.charge = this.now(); this.wasMoored = !!s.moored;
  }
  /** kWh per nautical mile lately, and how far the rest of the battery goes at that rate. */
  rate() { const s = this.samples.slice(-45); return (s.reduce((a, b) => a + b, 0) + 7.5 * 12) / (s.length + 12); }
  range() { return (this.sim.charge * this.sim.spec.packKwh) / Math.max(0.5, this.rate()); }
}
