// One-finger swipes, wherever they start. It only watches: whatever is under the finger still gets its touches.
import type { Dir } from '../sim/cheats.ts';

/** Which way a finger went, or null if it hardly moved, took its time, or went off at an angle. */
export function swipeOf(dx: number, dy: number, ms: number): Dir | null { const x = Math.abs(dx), y = Math.abs(dy); if (ms > 900 || Math.max(x, y) < 24 || Math.max(x, y) < 1.15 * Math.min(x, y)) return null; return x > y ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }

export class Swipes {
  private down = new Map<number, [number, number]>(); private at: [number, number, number] | null = null; private to: [number, number] = [0, 0];
  /** `ok` is false where a swipe does something of its own, like scrolling a list. `first`: no other finger is down, so any still on the books was lost along the way. */
  start(id: number, x: number, y: number, t: number, ok: boolean, first = false) { if (first) this.down.clear(); this.at = !this.down.size && ok ? [x, y, t] : null; this.down.set(id, [x, y]); this.to = [x, y]; } // a second finger spoils it
  move(id: number, x: number, y: number) { if (this.down.has(id)) this.to = [x, y]; }
  /** The finger is up, or the browser has taken the touch over, in which case where it last was will do. */
  end(id: number, t: number): Dir | null { if (!this.down.delete(id) || this.down.size) return null; const a = this.at; this.at = null; return a && swipeOf(this.to[0] - a[0], this.to[1] - a[1], t - a[2]); }
}
