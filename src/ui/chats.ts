// Riders' texts: small bubbles by the Schlooper button. They come and go by themselves, and a tap opens the app where the rest of it is.
import './chats.css';
import { stay, under, type Text } from '../sim/texts.ts';

/** How many show at once. */
const MOST = 2;
const TINT = ['#ffc93c', '#8fd3ff', '#ff9d8f', '#b7e3a1', '#d9c2ff', '#ffd9a0'], tint = (who: string) => TINT[[...who].reduce((n, c) => n + c.charCodeAt(0), 0) % TINT.length];

export class Chats {
  private box: HTMLElement; private o: { usd(): ((n: number) => string) | null; open(review: boolean): void; ping(): void }; private late: { t: Text; at: number }[] = []; private live: { e: HTMLElement; until: number }[] = [];
  constructor(box: HTMLElement, o: Chats['o']) { this.box = box; this.o = o; box.id = 'chats'; box.setAttribute('role', 'log'); box.setAttribute('aria-label', 'Messages from riders'); }
  /** Takes everything in the list, and leaves it empty. */
  take(l: Text[]) { if (l.length) for (const t of l.splice(0)) if (t.after) this.late.push({ t, at: performance.now() + t.after * 1000 }); else this.add(t); }
  private add(t: Text) {
    const e = document.createElement('button'), put = (tag: string, s: string) => { const n = document.createElement(tag); n.textContent = s; return n; }, face = put('i', t.who[0]), top = put('b', t.who), words = document.createElement('span'), small = under(t, this.o.usd());
    face.style.background = tint(t.who); face.setAttribute('aria-hidden', 'true'); if (t.stars !== undefined) top.append(put('em', `${t.stars.toFixed(1)} \u2605`)); words.append(top, put('span', t.text)); if (small) words.append(put('small', small)); e.append(face, words); e.onclick = () => { this.o.open(t.stars !== undefined); this.clear(); };
    if (t.stars === undefined) this.o.ping(); /* a review comes with the sound of being paid */ this.box.append(e); this.live.push({ e, until: performance.now() + stay(t) }); while (this.live.length > MOST) this.live.shift()!.e.remove();
  }
  /** Shifts queued and visible chat deadlines forward while the game is paused. */
  freeze(ms: number) { if (ms <= 0) return; for (const q of this.late) q.at += ms; for (const q of this.live) q.until += ms; }
  /** Called with the readouts, so nothing has to be animated in between. */
  tick(paused = false) { if (paused) return; const now = performance.now(); if (this.late.length) { const due = this.late.filter((q) => q.at <= now); if (due.length) { this.late = this.late.filter((q) => q.at > now); for (const q of due) this.add(q.t); } } if (this.live.length) this.live = this.live.filter((q) => { if (q.until < now) { q.e.remove(); return false; } return true; }); }
  clear() { for (const q of this.live) q.e.remove(); this.live = []; }
}
