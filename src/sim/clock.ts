// The clock of a room, as one game keeps it. The server's news says what the time was when it left; the quickest news tells it best.
// Two games may run a little apart by the wall, but what one says was so at a moment is so for the other at that same moment.
import { ROOM_PACE, ROOM_RATE } from './pace.ts';
import { clamp } from './world.ts';

/** Game seconds in a real one, for a whole room. */
export const PACE = ROOM_PACE * ROOM_RATE;
/** How much quicker or slower the clock may run to come into step, and how far out it has to be to be put right at once, in seconds. */
const SLEW = 0.25, LEAP = 5;

export class RoomClock {
  /** Game seconds since the room began. */ t = 0;
  /** Nobody has said what time it is yet. */ unset = true;
  private lead = 0; private slew = 0;
  /** It was `t` at the server when this was sent, and it came at `now` by this machine's clock, in milliseconds. `fresh` forgets what it went by before. */
  hear(t: number, now: number, fresh = false) {
    const lead = t - (now / 1000) * PACE; if (fresh || this.unset) { this.unset = false; this.lead = lead; this.t = t; this.slew = 0; } else this.lead = lead > this.lead ? lead : this.lead + (lead - this.lead) * 0.01;
  }
  /** Before the steps of a picture: how far it is from the server's. */
  aim(now: number) { if (this.unset) return; const off = this.lead + (now / 1000) * PACE - this.t; if (Math.abs(off) > LEAP) { this.t += off; this.slew = 0; } else this.slew = clamp(off * 0.05, -SLEW, SLEW); }
  step(dt: number) { this.t += dt * (1 + this.slew); }
}
