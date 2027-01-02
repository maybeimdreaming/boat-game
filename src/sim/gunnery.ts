// The server's side of the deck gun (gun.ts). A game says what it fired at and when. What can't be so is dropped here: too many rounds, too far off,
// land in the way, or somebody who can't be hit. Everybody in the room, the shooter too, then hears the same.
import { boatById } from './boats.ts';
import { PACE } from './clock.ts';
import { BELT, RATE, REACH, RELOAD, Truce, shoreAt } from './gun.ts';
import type { Burst, Shot } from './gun.ts';
import type { MateState } from './mates.ts';
import type { OneWorld } from './oneworld.ts';
import type { Referee } from './referee.ts';
import { SHARED } from './wire.ts';
import { clamp } from './world.ts';

/** Rounds at once that are let pass, since pictures are not drawn evenly. */
const QUICK = 5;
/** Metres by which a target may be off the line: what two games may differ by, and a little more with distance. */
const SLACK = 10, WIDER = 0.04;

/** What a shooter can have left: no more than the gun could have fired since it was last heard. By the room's clock, so a line that stalls costs nobody a round. */
class Magazine {
  private quick = QUICK; private belt = BELT; private at = -Infinity;
  take(n: number, t: number) {
    const dt = Math.max(0, t - this.at) / PACE; this.at = Math.max(this.at, t); this.quick = Math.min(QUICK, this.quick + dt * RATE * 1.15); this.belt = Math.min(BELT, this.belt + (dt * BELT) / (BELT / RATE + RELOAD) * 1.1);
    const k = Math.min(n, Math.floor(this.quick), Math.floor(this.belt + 1)); if (k > 0) { this.quick -= k; this.belt -= k; } return Math.max(0, k);
  }
}

export class Gunnery {
  private truce = new Truce(); private guns = new Map<number, Magazine>(); private referee: Referee;
  constructor(referee: Referee) { this.referee = referee; }
  /** Somebody says where they are. */
  pose(id: number, p: MateState, now: number) { this.truce.see(id, p.tied, p.lost, now); }
  leave(id: number) { this.truce.leave(id); this.guns.delete(id); }
  /** What becomes of a burst, or null if it never was. */
  settle(id: number, [t, n, a, d, to, k, ahead, across]: Burst, now: number, sea: OneWorld | null): Shot | null {
    const me = this.referee.where(id, t, now); if (!me || me.p.tied || me.p.lost || sea?.dry(id)) return null;
    let gun = this.guns.get(id); if (!gun) this.guns.set(id, (gun = new Magazine())); const rounds = gun.take(n, t); if (!rounds) return null; this.truce.fired(id);
    const miss: Shot = [id, t, rounds, a, d, 0, 0, 0, 0], hits = Math.min(k, rounds); if (!hits || !to || to === id) return miss;
    const { x, y } = me.at, sees = (v: { x: number; y: number }, len: number) => {
      const dx = v.x - x, dy = v.y - y, far = Math.hypot(dx, dy), sa = Math.sin(a), ca = Math.cos(a), slack = SLACK + far * WIDER; if (far > REACH + len / 2 + slack || (far > len && dx * sa + dy * ca < 0) || Math.abs(dx * ca - dy * sa) > len / 2 + slack) return false;
      const clear = far - len / 2 - 15; return !sea || clear < 12 || shoreAt(sea.world, x, y, Math.atan2(dx, dy), clear) >= clear - 12;
    };
    if (to >= SHARED) { const at = sea?.shot(id, to, hits, ahead, across, sees); return at ? [id, t, rounds, a, d, to, hits, ...at] : miss; }
    const her = this.referee.where(to, t, now); if (!her || her.p.lost || this.truce.safe(to, now) || Math.abs(her.p.z - me.p.z) > 3 || sea?.dry(to)) return miss; const s = boatById(her.p.boat);
    return sees(her.at, s.length) ? [id, t, rounds, a, d, to, hits, clamp(ahead, -s.length / 2, s.length / 2), clamp(across, -s.beam / 2, s.beam / 2)] : miss;
  }
}
