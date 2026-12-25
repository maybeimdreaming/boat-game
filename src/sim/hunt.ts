// The hunt for the lost artifact: notes found out in the world, riddles answered in the log, and a code for a compartment nobody mentioned.
import { CLUES } from './clues.ts';
import type { Lead, PlaceClue, Where } from './clues.ts';
import type { Sim } from './sim.ts';

export interface SavedHunt { v: 1; notes: Record<string, number>; solved: string[]; open: boolean; rattles: number; /** The player knows there is a hunt, and there is something on its page they haven't read. */ told?: boolean; news?: boolean; /** How many milestones have been handed over, and whether the prize has. */ paid?: number; prized?: boolean }
/** What turns up each time another place is solved: some money, and a word from somebody who would rather you stopped. */
export interface Milestone { cash: number; text: string }
export const SALESMAN = 'The salesman', MILESTONES: readonly Milestone[] = [
  { cash: 100, text: 'Courtesy call! You haven\u2019t read anything odd about your boat lately, have you? No reason.' },
  { cash: 200, text: 'Me again. If anybody mentions a compartment, that\u2019s for snacks.' },
  { cash: 300, text: 'I\u2019d like to buy the boat back. Full price, today. Don\u2019t clean under the dash first.' },
  { cash: 400, text: 'That\u2019s all of the numbers, isn\u2019t it. Could we talk about this?' },
];
export type HuntEvent = { type: 'note'; clue: PlaceClue; lead: Lead } | { type: 'rattle' } | { type: 'card' };
const PART = 3, DOCK = 450, SETTLE = 6, RATTLES = 3, RATTLE_KN = 14, TRIES = 3, WAIT = 20, LATE = 300;
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\b(an?|the|its|it is|this is|im|i am|youre|you are|my|your)\b/g, '').replace(/\s+/g, '');

export class Hunt {
  readonly clues: readonly PlaceClue[]; open = false; /** Something on the Artifact page is waiting to be read. */ news = false;
  private notes: Record<string, number> = {}; private solved = new Set<string>(); private rattles = 0; private shook = false; private tied = 0; private misses = 0; private until = 0; private told = false; private sailed = false; private paid = 0; private prized = false; private since = -1;
  constructor(clues: readonly PlaceClue[] = CLUES) { this.clues = clues; }

  /** What this map knows, or null if nobody here has heard of it. */
  here(map: string): PlaceClue | null { return this.clues.find((c) => c.map === map) ?? null; }
  isSolved(c: PlaceClue) { return this.solved.has(c.id); }
  /** The notes found so far, oldest first, and where to look for the next one. */
  found(c: PlaceClue): Lead[] { return c.leads.slice(0, this.isSolved(c) ? c.leads.length : this.notes[c.id] ?? 0); }
  next(c: PlaceClue): Lead | null { return c.leads[this.found(c).length] ?? null; }
  /** Every part of the code, in order, with null for the ones still to be earned. */
  parts(): { clue: PlaceClue; digits: string | null }[] { return this.clues.map((clue) => ({ clue, digits: this.isSolved(clue) ? clue.digits : null })); }
  get length() { return this.clues.length * PART; }
  get complete() { return this.clues.every((c) => this.isSolved(c)); }

  /** The places solved so far, in the order of the code. */
  get done(): PlaceClue[] { return this.clues.filter((c) => this.isSolved(c)); }
  /** Hands over the next milestone that has been earned, once each, whatever order the places were solved in. Saves from before there were any catch up. */
  claim(): Milestone | null { return this.paid < Math.min(this.done.length, MILESTONES.length) ? MILESTONES[this.paid++] : null; }
  /** The prize has been handed over. */
  get given() { return this.open && this.prized; }
  /** True the first time it is asked once the compartment is open. */
  prize(): boolean { if (!this.open || this.prized) return false; return (this.prized = true); }

  /** Looks around. Call it now and then as the boat moves; `t` is the simulation's own clock. */
  step(sim: Sim): HuntEvent | null {
    this.tied = sim.moored ? this.tied || sim.t : 0; if (sim.over) return null;
    const c = this.here(sim.world.meta.name), lead = c && this.next(c);
    if (c && lead && this.reached(sim, lead.at)) { this.notes[c.id] = this.found(c).length + 1; this.told = this.news = true; return { type: 'note', clue: c, lead }; }
    // One card for anyone who hasn't noticed there is a hunt: at the first dock they come in to, or out on the water if they never do.
    if (this.since < 0) this.since = sim.t; if (!sim.moored) this.sailed = true;
    if (c && lead && !this.told && !this.open && (sim.moored ? this.sailed && sim.t - this.tied >= SETTLE : sim.t - this.since >= LATE)) { this.told = this.news = true; return { type: 'card' }; }
    // Something loose under the dash, for those who listen: once a session at first, and again when the whole code is in hand.
    if (!this.open && !this.shook && sim.speedKn > RATTLE_KN) { this.shook = true; if (this.rattles < RATTLES || this.complete) { this.rattles++; return { type: 'rattle' }; } }
    return null;
  }
  private reached(sim: Sim, at: Where): boolean {
    if (!('dock' in at)) return Math.hypot(sim.boat.x - at.x, sim.boat.y - at.y) <= at.r;
    const p = sim.world.meta.places.find((q) => q.n === at.dock); return !!p && !!sim.moored && sim.t - this.tied >= SETTLE && Math.hypot(sim.moored.x - p.x, sim.moored.y - p.y) <= DOCK;
  }

  /** The player has the Artifact page in front of them. True if that changed anything. */
  read(): boolean { const was = this.news || !this.told; this.news = false; this.told = true; return was; }

  /** Tries an answer to a place's riddle, once all its notes are in. */
  answer(c: PlaceClue, text: string): boolean {
    if (this.isSolved(c)) return true; const a = plain(text); if (this.next(c) || !a || !c.answers.some((v) => plain(v) === a)) return false;
    this.solved.add(c.id); if (this.complete) this.shook = false; return true;
  }
  /** Seconds before the lock listens again, after a few wrong codes in a row. `now` is in seconds. */
  jammed(now: number) { return Math.max(0, Math.ceil(this.until - now)); }
  /** Tries the lock. The right code opens it for good, however it was come by. */
  unlock(code: string, now: number): boolean {
    if (this.open) return true; if (this.jammed(now)) return false;
    if (code === this.clues.map((c) => c.digits).join('')) { this.open = true; return true; }
    if (++this.misses >= TRIES) { this.misses = 0; this.until = now + WAIT; } return false;
  }

  save(): SavedHunt { return { v: 1, notes: { ...this.notes }, solved: [...this.solved], open: this.open, rattles: this.rattles, told: this.told, news: this.news, paid: this.paid, prized: this.prized }; }
  /** Picks up what `save` wrote. Anything missing or damaged counts as not found yet; places this version doesn't know are kept for one that does. */
  load(text: string | null): this {
    try {
      const s = JSON.parse(text ?? '') as Partial<SavedHunt>; if (s?.v !== 1) return this;
      for (const [k, n] of Object.entries(s.notes ?? {})) if (Number.isInteger(n) && n > 0) this.notes[k] = n;
      if (Array.isArray(s.solved)) for (const k of s.solved) if (typeof k === 'string') this.solved.add(k);
      this.told = s.told === true; this.news = s.news === true; this.open = s.open === true; this.prized = s.prized === true; this.paid = Number.isInteger(s.paid) ? Math.min(MILESTONES.length, Math.max(0, s.paid!)) : 0; this.rattles = Number.isInteger(s.rattles) ? Math.max(0, s.rattles!) : 0;
    } catch { /* nothing saved, or not ours */ } return this;
  }
}
