// Work that can wait a moment, done a little with every picture. A boat, a bridge or a street takes a fast computer 20 to 60 ms to
// put together, and a picture has 16 ms, so made in one go each of them is a stutter. Here they are written as generators that
// `yield` now and then, and are worked through a few steps at a time, the nearest first.

/** A job in steps. What it returns is what was made. */
export type Work<T> = Generator<void, T, void>;
/** Does a whole job at once, for when there is a loading screen up. */
export function whole<T>(w: Work<T>): T { for (;;) { const r = w.next(); if (r.done) return r.value; } }

interface Chore { work: Work<unknown>; /** Hands over what was made. */ done: (made: never) => void; /** How badly it is wanted: lowest first, and it may change as she gets about. */ near: () => number }
/** Milliseconds for each picture, and how much is made ready for the next one without looking at the clock: nothing. */
const SHARE = 2;

export class Chores {
  private list: Chore[] = []; private now: Chore | null = null;
  /** The longest single step since this was last asked for, in ms, and what it belonged to. For the tests and the stutter list. */ worst = 0;
  /** Milliseconds worked since somebody last set this back to 0. */ spent = 0;
  get waiting() { return this.list.length + (this.now ? 1 : 0); }
  add<T>(work: Work<T>, done: (made: T) => void, near: () => number = () => 0) { this.list.push({ work, done: done as Chore['done'], near }); }
  /** One picture's worth. Always gets at least one step done, however slow the machine. Says whether something was finished, which then goes to the graphics card with this picture. */
  run(ms = SHARE): boolean {
    if (!this.now && !this.list.length) return false; let made = false; const from = performance.now(); let t = from;
    do {
      if (!this.now) { let k = 0, d = Infinity; for (let i = 0; i < this.list.length; i++) { const q = this.list[i].near(); if (q < d) { d = q; k = i; } } this.now = this.list[k]; this.list[k] = this.list[this.list.length - 1]; this.list.pop(); }
      const c = this.now; let r: IteratorResult<void, unknown>; try { r = c.work.next(); if (r.done) { this.now = null; made = true; c.done(r.value as never); } } catch (e) { this.now = null; console.error(e); break; /* one thing missing is better than a game that stands still */ } const u = performance.now(); if (u - t > this.worst) this.worst = u - t; t = u;
      if (r.done && ms < 100) break; // what was made has yet to go to the graphics card, so that is enough for this picture
    } while (t - from < ms && (this.now || this.list.length)); this.spent += t - from; return made;
  }
  /** Finishes everything there is. */
  finish() { while (this.waiting) this.run(1e9); }
  /** Forgets it all, when the view goes. */
  clear() { this.list.length = 0; this.now = null; }
}
/** The one queue of the detailed view. */
export const chores = new Chores();
