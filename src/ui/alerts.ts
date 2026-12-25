// On-screen alerts in the FSD manner: a line of type straight on the view, under a glow that says how urgent it is.
export type Level = 'plain' | 'blue' | 'red';
const RANK: Record<Level, number> = { plain: 0, blue: 1, red: 2 };

export class Alerts {
  private box: HTMLElement; private glow: HTMLElement; private until = 0; private level: Level = 'plain'; private held = ''; private wipe: ReturnType<typeof setTimeout> | undefined;
  constructor(box: HTMLElement, glow: HTMLElement) { this.box = box; this.glow = glow; }

  /** A more urgent alert is never covered by a lesser one while it is showing. */
  show(title: string, sub = '', level: Level = 'plain', ms = 3200) {
    const now = performance.now(); if (now < this.until && RANK[level] < RANK[this.level]) return;
    this.level = level; this.until = now + ms; this.held = ''; this.box.querySelector('b')!.textContent = title; this.box.querySelector('span')!.textContent = sub;
    this.box.classList.toggle('red', level === 'red'); this.box.classList.add('show'); this.glow.className = level === 'plain' ? '' : level;
  }
  /** Keeps an alert up for as long as its cause lasts. */
  hold(id: string, on: boolean, title: string, sub: string, level: Level) {
    if (on) { if (this.held !== id) { this.show(title, sub, level, 1e9); if (this.box.querySelector('b')!.textContent === title) this.held = id; } else this.box.querySelector('span')!.textContent = sub; } else if (this.held === id) this.clear();
  }
  /** One blue wash from the top edge, when self-driving takes the helm. */
  sweep() { if (performance.now() < this.until && this.level !== 'plain') return; this.glow.className = ''; void this.glow.offsetWidth; this.glow.className = 'sweep'; }
  /** A short, faint wash that says something was heard. */
  blink() { if (performance.now() < this.until && this.level !== 'plain') return; this.glow.className = ''; void this.glow.offsetWidth; this.glow.className = 'blink'; }
  clear() { this.until = 0; this.held = ''; this.level = 'plain'; this.box.classList.remove('show'); this.glow.className = ''; clearTimeout(this.wipe); this.wipe = setTimeout(() => { if (this.until) return; this.box.querySelector('b')!.textContent = this.box.querySelector('span')!.textContent = ''; }, 320); /* once it has faded, so nobody hears an old one read out */ }
  /** Extends an active alert deadline while the game is paused so alerts freeze instead of expiring silently. */
  freeze(ms: number) { if (this.until > 0 && ms > 0) this.until += ms; }
  tick(paused = false) { if (paused) return; if (this.until && performance.now() > this.until) this.clear(); }
}
