// When to draw, and a record of when it came too late. Both are fed once for each time the screen asks for a picture.

/** Keeps an even beat on a screen of any speed. A 90 Hz phone held to "60 a second" by the clock alone shows one picture for one turn of the screen and the next for two, which looks
 *  worse than a steady 45. So a picture always lasts a whole number of turns, and each lasts as many as the last. */
export class Metronome {
  private last = -1; private ran = -1; private gaps: number[] = []; /** Milliseconds from one turn of the screen to the next. */ period = 1000 / 60; /** Milliseconds each picture lasts as things are. */ lasts = 1000 / 60;
  /** Whether a picture is due. `want` is how long each should last, 0 for as fast as the screen goes. */
  due(now: number, want: number): boolean {
    if (this.last >= 0) { const g = now - this.last; if (g > 2 && g < 60 && this.gaps.push(g) >= 40) { this.gaps.sort((a, b) => a - b); this.period = this.gaps[10]; /* most are one turn, and the long ones are our own doing */ this.gaps.length = 0; } } this.last = now;
    const turns = want ? Math.max(1, Math.round(want / this.period + 0.05)) : 1; this.lasts = turns * this.period; if (this.ran >= 0 && now - this.ran < (turns - 0.5) * this.period) return false; this.ran = now; return true;
  }
}

/** The parts of a picture's work that are timed. */
export const PARTS = { sim: 'the sea and the other boats', think: 'self-driving deciding', look: 'self-driving reading its cameras', build: 'putting boats, bridges and streets together', view: 'getting the picture ready', corner: 'the small picture in the corner', dash: 'the dashboard and the maps', shader: 'a new effect being made ready', upload: 'new shapes going to the graphics card', outside: 'the graphics card, or the browser itself' } as const;
export type Part = keyof typeof PARTS;
export interface Stutter { /** Seconds since the record began. */ at: number; /** Milliseconds from the picture before to this one, and how long it should have been. */ ms: number; want: number; cause: Part; /** What our own code took of it. */ code: number }
/** Notes each picture that came late enough to be seen, and what the time went on. */
export class Stutters {
  readonly list: Stutter[] = []; /** Pictures seen, and how many were late. */ pictures = 0; late = 0; private t = 0; private was = -1; private usual = 1000 / 60; private spent = new Map<Part, number>(); private made = [0, 0]; private quiet = 30;
  /** Adds to what the picture now being made has taken. */
  took(part: Part, ms: number) { this.spent.set(part, (this.spent.get(part) ?? 0) + ms); }
  /** Something else had the screen: what comes next says nothing about how she sails. */
  pause() { this.was = -1; this.quiet = 30; this.spent.clear(); }
  /** At the start of each picture. `want` is how long the one before should have lasted; `programs` and `shapes` are how many of each the graphics card has been given so far. */
  picture(now: number, want: number, programs: number, shapes: number) {
    const gap = now - this.was, fresh = programs > this.made[0] ? 'shader' : shapes > this.made[1] + 3 ? 'upload' : null, first = this.was < 0; this.was = now; this.made = [programs, shapes]; if (first || this.quiet > 0) { this.quiet--; this.spent.clear(); return; }
    this.pictures++; this.t += gap / 1000; const should = Math.max(want, this.usual); if (gap < should * 1.25) this.usual += (Math.max(want, gap) - this.usual) * 0.05; else if (gap < 200) this.usual += (Math.min(gap, this.usual * 2) - this.usual) * 0.01;
    if (gap > should * 1.5 && gap > should + 7) {
      let code = 0, most = 0, cause: Part = 'outside'; for (const [k, v] of this.spent) { code += v; if (v > most) { most = v; cause = k; } } if (fresh && (code < gap * 0.5 || cause === 'view')) cause = fresh; else if (code < gap * 0.5) cause = 'outside';
      this.late++; this.list.push({ at: this.t, ms: gap, want: should, cause, code }); if (this.list.length > 300) this.list.shift();
    } this.spent.clear();
  }
  /** One line for the page with the settings. */
  brief(): string {
    if (this.pictures < 300) return 'Sail for a minute, then look here for what made it stutter.'; if (!this.list.length) return `No stutters in the last ${span(this.t)}.`; const [[cause, n]] = this.causes(), worst = Math.max(...this.list.map((s) => s.ms));
    return `${this.late} late picture${this.late === 1 ? '' : 's'} in ${span(this.t)}, the worst ${Math.round(worst)} ms. Most often: ${PARTS[cause]} (${n}).`;
  }
  causes(): [Part, number][] { const m = new Map<Part, number>(); for (const s of this.list) m.set(s.cause, (m.get(s.cause) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }
  /** All of it in words, to copy and pass on. `about` says what it ran on. */
  report(about: string): string {
    const of = (k: Part) => this.list.filter((s) => s.cause === k); return [about, `${this.pictures} pictures in ${span(this.t)}, ${this.late} late, usually ${this.usual.toFixed(1)} ms each`, ...this.causes().map(([k, n]) => `${n} times ${PARTS[k]}, worst ${Math.round(Math.max(...of(k).map((s) => s.ms)))} ms`), 'The longest:', ...[...this.list].sort((a, b) => b.ms - a.ms).slice(0, 15).map((s) => `${s.at.toFixed(1)} s: ${Math.round(s.ms)} ms, our code ${Math.round(s.code)}, ${PARTS[s.cause]}`)].join('\n');
  }
}
const span = (s: number) => (s < 90 ? `${Math.round(s)} seconds` : `${Math.round(s / 60)} minutes`);
