// The self-driving subscription: a real bite of the game's own money for each game day, about what one party pays, and what happens when it isn't there.
import type { Sim } from './sim.ts';
import type { Purse } from './stations.ts';

/** Dollars for one day, how long a day is in seconds of play, and how many come free with the boat. */
export const DAY_PRICE = 35, DAY = 1440, FREE_DAYS = 3;
export class Subscription {
  /** Seconds left of what is paid for. */ left = FREE_DAYS * DAY; /** Carry on paying at the end of each day. */ renew = true; /** Nothing to pay, and the days don’t count down. */ free = false;
  /** Paid up to here, and only seeing out the trip she is on. */ grace = false; private told = false;
  reset() { this.left = FREE_DAYS * DAY; this.grace = this.told = false; }
  /** Called after every step of the sim, once the purse has had its turn. Never borrows, and never asks to: with too little in hand, self-driving stops until there is enough. */
  step(sim: Sim, purse: Purse, dt: number, busy = false): 'renewed' | 'ending' | 'ended' | null {
    if (!purse.on || this.free) { sim.selfDriving = true; this.grace = this.told = false; return null; }
    if (this.left > 0) this.left = Math.max(0, this.left - dt); if (this.left > 0) { sim.selfDriving = true; this.grace = this.told = false; return null; }
    if (sim.over) return null; // nothing to pay for until she sails again
    if (this.renew && !purse.ask && purse.cash >= DAY_PRICE) { purse.cash -= DAY_PRICE; this.left = DAY; sim.selfDriving = true; this.grace = this.told = false; return 'renewed'; }
    if (sim.ap.engaged || (busy && (sim.selfDriving || this.grace))) { if (this.grace) { sim.wrapUp(); return null; } this.grace = true; sim.wrapUp(); return 'ending'; } // nobody is put off half way across, and a ride that has been taken on is finished
    this.grace = false; sim.selfDriving = false; if (this.told) return null; this.told = true; return 'ended';
  }
}
