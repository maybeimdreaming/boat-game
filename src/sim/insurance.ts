// The insurance everyone pays for while sailing with other players: so much a day, by what the boat is worth and how many accidents they have caused.
// In return it covers most of the bill when somebody else sinks them. Sailing alone costs nothing. Pure module (no DOM).

/** A day of sailing together, in seconds by the clock on the wall, so nobody's own day length or the pace of the game changes the price. */
export const DAY = 24 * 60;
/** Accidents on record beyond this many cost no more. */
export const MOST_ACCIDENTS = 5;
/** The share of a claim or a tow that is covered when another player was to blame. */
export const COVERED = 0.75;
const BASE = 10, WORTH = 0.015, EACH = 0.25;

/** What a day costs in a boat worth `price` dollars. */
export const premium = (price: number, accidents: number) => Math.round((BASE + price * WORTH) * (1 + EACH * Math.min(MOST_ACCIDENTS, accidents)));
/** What is left to pay of a bill for a crash. */
export const share = (bill: number, by?: string, fault?: boolean) => (by && !fault ? Math.round((bill * (1 - COVERED)) / 5) * 5 : bill);

const num = (v: unknown, most = 1e6) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(0, v)) : 0);

export class Policy {
  /** Accidents on record. Each day without a new one takes one off. */
  accidents = 0;
  /** Seconds into the day, and what it has come to so far. Counted as it goes, so changing to a cheap boat just before the bill saves nothing. */
  t = 0; run = 0;
  /** Billed and not paid yet. It waits until there is money for it, so nobody goes into debt over it. */
  due = 0;
  private clean = true;

  accident() { this.accidents = Math.min(MOST_ACCIDENTS, this.accidents + 1); this.clean = false; }
  /** Time spent in a room. True when a day is up and its bill has been added to what is due. */
  tick(dt: number, price: number): boolean {
    this.run += (premium(price, this.accidents) * dt) / DAY; this.t += dt; if (this.t < DAY) return false;
    this.t -= DAY; this.due += Math.round(this.run); this.run = 0; if (this.clean) this.accidents = Math.max(0, this.accidents - 1); this.clean = true; return true;
  }
  save() { return { accidents: this.accidents, t: Math.round(this.t), run: Math.round(this.run * 100) / 100, due: this.due, clean: this.clean }; }
  /** Careers from before there was insurance start with the claims they have made. */
  static load(raw: unknown, claims = 0): Policy {
    const p = new Policy(), r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null; if (!r) { p.accidents = Math.min(MOST_ACCIDENTS, claims); return p; }
    p.accidents = Math.floor(num(r.accidents, MOST_ACCIDENTS)); p.t = num(r.t, DAY); p.run = num(r.run); p.due = Math.round(num(r.due)); p.clean = r.clean !== false; return p;
  }
}
