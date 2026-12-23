// The hidden page: what it can change, whether it has been found, and the word that opens it.
// Keep the word and the page out of the README, the roadmap and anything the game says before it is found.
import { WISHES } from './weather.ts';
import type { Wish } from './weather.ts';

/** Every choice on the page, at its value in the normal game. A new one needs a line here, a row in ui/cheats.ts, and reading in useCheats in main.ts. */
export const NORMAL = {
  /** How much blows hurt: '1' as it should be, '0.5' half, '0' nothing breaks. */ harm: '1',
  /** The battery stays full. */ endless: false,
  /** What the docks and the self-driving do for nothing. */ freePower: false, freeRepairs: false, freeDriving: false,
  /** No wallet: nothing costs anything, and nobody pays. */ noMoney: false,
  noPatrol: false, /** Nobody asks for a lift. */ noRides: false,
  /** Left to change by itself, or held to one kind. */ weather: 'changing' as Wish,
};
export type Choices = typeof NORMAL;
export const HARMS = [['1', 'Realistic'], ['0.5', 'Forgiving'], ['0', 'Off']] as const;
/** What the Add button puts in the wallet. */
export const GIFT = 500;

export class Cheats {
  /** The word has been typed on this device. */ unlocked = false; /** The one switch over all of them. The choices are remembered while it is off. */ on = true;
  private set: Choices = { ...NORMAL };
  constructor(text: string | null = null) {
    try {
      const s = JSON.parse(text ?? '') as { unlocked?: unknown; on?: unknown; set?: Record<string, unknown> }; this.unlocked = s.unlocked === true; this.on = s.on !== false;
      for (const k of Object.keys(NORMAL) as (keyof Choices)[]) { const v = s.set?.[k]; if (typeof v === typeof NORMAL[k]) (this.set as Record<string, unknown>)[k] = v; }
    } catch { /* nothing saved, or not readable: the normal game */ }
    if (!HARMS.some(([k]) => k === this.set.harm)) this.set.harm = NORMAL.harm; if (!WISHES.includes(this.set.weather)) this.set.weather = NORMAL.weather;
  }
  get active() { return this.unlocked && this.on; }
  /** What the game goes by: the choices made, or the normal game while the page is locked or switched off. */
  get now(): Readonly<Choices> { return this.active ? this.set : NORMAL; }
  pick<K extends keyof Choices>(k: K, v: Choices[K]) { this.set[k] = v; }
  save() { return JSON.stringify({ unlocked: this.unlocked, on: this.on, set: this.set }); }
  /** Three of these were once ordinary settings. Whoever had one easy finds it that way if they ever open the page. Returns what is back to normal until then. */
  carry(old: { harm: string | null; money: string | null; police: string | null }): string[] {
    const back: string[] = [];
    if (old.harm === '0.5' || old.harm === '0') { this.set.harm = old.harm; back.push('damage'); }
    if (old.money === '0') { this.set.noMoney = true; back.push('money'); }
    if (old.police === '0') { this.set.noPatrol = true; back.push('the harbor patrol'); }
    return back;
  }
}

const WORD = 'ahsok', GAP = 2000;
/** True once `text` ends in the word, whatever a phone's keyboard has done with capitals and spaces. */
export const opens = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '').endsWith(WORD);
/** Listens for the word among the keys that steer. Most of its letters do something of their own, so it also says when one may be the word and not the helm. */
export class Listener {
  private n = 0; private last = -Infinity;
  /** `now` in milliseconds. `first`: this could be the start. `part`: far enough in to be likely. `done`: that was it. */
  press(key: string, now: number): 'first' | 'part' | 'done' | null {
    const k = key.toLowerCase(); if (now - this.last > GAP) this.n = 0; this.last = now; this.n = k === WORD[this.n] ? this.n + 1 : k === WORD[0] ? 1 : 0;
    if (this.n === WORD.length) { this.n = 0; return 'done'; } return this.n === 1 ? 'first' : this.n > 2 ? 'part' : null;
  }
}
/** Stands between the keyboard and the helm. A key that may be part of the word only reaches the helm once it is held, so typing it leaves her tied up, or driving herself. */
export class Gate {
  private heard = new Listener(); private waits = new Map<string, ReturnType<typeof setTimeout>>(); private through: (code: string) => void; /** The last key heard could be the start of the word. */ fresh = false;
  constructor(through: (code: string) => void) { this.through = through; }
  /** `now`: let the key through. `wait`: call `hold` with it. `done`: the word is complete, and this key does nothing else. `idle` is true when nobody is steering. */
  hear(key: string, now: number, idle: boolean): 'now' | 'wait' | 'done' { const w = this.heard.press(key, now); this.fresh = w === 'first'; return w === 'done' ? 'done' : w === 'part' || (w === 'first' && idle) ? 'wait' : 'now'; }
  /** Lets a key through once it has been down for a moment. */
  hold(code: string) { this.drop(code); this.waits.set(code, setTimeout(() => { this.waits.delete(code); this.through(code); }, 180)); }
  /** The key is up, or all of them are to be forgotten. */
  drop(code?: string) { for (const [k, t] of this.waits) if (!code || k === code) { clearTimeout(t); this.waits.delete(k); } }
}
/** Seven taps in a row, for anyone without a keyboard. */
export class Taps { private n = 0; private last = -Infinity; /** True on the seventh. */ hit(now: number) { this.n = now - this.last < 1200 ? this.n + 1 : 1; this.last = now; if (this.n < 7) return false; this.n = 0; return true; } miss() { this.n = 0; } }
/** The same way in by direction, for swipes and controllers. It goes as far one way as the other, so the view ends up about where it began. */
export type Dir = 'up' | 'down' | 'left' | 'right';
const WAY: readonly Dir[] = ['right', 'right', 'up', 'left', 'left', 'down', 'down', 'up'], PAUSE = 1800;
export class Combo {
  private seen: Dir[] = []; private last = -Infinity;
  /** True when this direction finishes it. Null is anything that was not a clean move in one direction, and starts it over. */
  hit(d: Dir | null, now: number): boolean {
    if (!d || now - this.last > PAUSE) this.seen = []; this.last = now; if (!d) return false; this.seen.push(d); if (this.seen.length > WAY.length) this.seen.shift();
    if (this.seen.length < WAY.length || this.seen.some((v, i) => v !== WAY[i])) return false; this.seen = []; return true;
  }
}
/** Which way a finger went, if it was a quick, straight swipe and not a drag to look around. */
export function swipeOf(dx: number, dy: number, ms: number): Dir | null { const x = Math.abs(dx), y = Math.abs(dy); if (ms > 600 || Math.max(x, y) < 36 || Math.max(x, y) < 1.7 * Math.min(x, y)) return null; return x > y ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }
