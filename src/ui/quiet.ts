// Which sailing news is worth writing across the view. The card at the bottom always says what she is doing, and what riders say goes in their texts,
// so this keeps the big type for what changes what you would do next.
import type { Bridges } from '../sim/bridges.ts';

/** How things stand: seconds on the sim's clock and the player's own, whether she is driving herself, whether riders are counting on her, and where she is and is heading. */
export interface Now { t: number; wall: number; driving: boolean; riders: boolean; boat: { x: number; y: number; vx: number; vy: number }; bridges: Bridges }
/** The same thing isn't said again for this long, on both clocks. */
const AGAIN = 900, WALL = 60;
/** A bridge you are steering for has your attention from here, in metres. */
const NEAR = 350;

export class Quiet {
  private last = new Map<string, { t: number; wall: number }>(); /** The bridge you sounded the horn for. */ private called = '';
  private again(k: string, n: Now) { const p = this.last.get(k); if (p && n.t >= p.t && (n.t - p.t < AGAIN || n.wall - p.wall < WALL)) return false; this.last.set(k, { t: n.t, wall: n.wall }); return true; }
  /** Whether to show something that has happened. Anything not named here always is: knocks, groundings, the patrol, a low battery, being asked to take over. */
  shows(type: string, msg: string, n: Now): boolean {
    if (type === 'weather') return !/^(Rain|Clearing)/.test(msg) && this.again(/squall/i.test(msg) ? 'squall' : msg, n); // you can see rain for yourself, and one warning of a squall is enough
    if (type === 'slow') return !/see further$/.test(msg) && this.again(msg.replace(/\d+/g, ''), n); // the fog has been announced already
    if (type === 'horn') { if (!n.driving) this.called = msg; return !n.driving; }
    if (type === 'bridge') return !n.driving && this.mine(msg, n); // driving herself she waits by herself, and the card says so
    if (type === 'arrived') return !n.riders; // at a stop, the people getting on and off say it all
    return msg === 'Rerouting' ? this.again(msg, n) : true;
  }
  /** Whether a bridge is one you called, or one you are heading for. */
  private mine(msg: string, n: Now): boolean {
    const b = n.bridges.list.find((q) => msg.startsWith(q.d.n)); if (!b || /about to|stopped/.test(msg)) return false; const dx = b.x - n.boat.x, dy = b.y - n.boat.y;
    if (b.d.n === this.called && / open$/.test(msg)) { this.called = ''; return true; } return b.matters && Math.hypot(dx, dy) < NEAR && dx * n.boat.vx + dy * n.boat.vy > 0;
  }
}
