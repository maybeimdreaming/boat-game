// How quickly the world goes by at normal speed.
// Boats are slow for the size of the maps: at a true pace a short ride takes ten minutes. So, as open world games do, a second
// of play covers several seconds of sailing out on open water, fewer by the docks, where there is more to do, and fewer still
// on land. In a room with other players there is one pace for everybody, everywhere, so the world can be the same for all of them.
import type { World } from './world.ts';
import { clamp } from './world.ts';
import { stations } from './stations.ts';

/** Seconds of the sim for each second of play: on open water, beside a dock, up on her wheels, and while people step on or off. */
export const PACE = { open: 5, dock: 3, land: 2, step: 1.5 } as const;
/** The same in a room with other players. It never changes there, wherever anybody is or whatever they are doing. */
export const ROOM_PACE = 4;
/** How time runs in a room on top of that, for everyone in it. Boats only meet fairly if a second is as long for one as for the other. The server hands this out. */
export const ROOM_RATE = 1;
/** Metres from the nearest berth within which it is all dock, and beyond which it is all open water. */
const NEAR = 90, FAR = 260;

const berths = new WeakMap<World, [x: number, y: number][]>();
function toBerth(w: World, x: number, y: number): number {
  let l = berths.get(w); if (!l) berths.set(w, (l = stations(w).flatMap((s) => s.berths.map((b): [number, number] => [b.x, b.y]))));
  let d = Infinity; for (const [bx, by] of l) d = Math.min(d, Math.hypot(bx - x, by - y));
  return d;
}
/** The normal pace at a place. */
export function paceAt(w: World, x: number, y: number, ashore = false): number {
  if (ashore) return PACE.land;
  const k = clamp((toBerth(w, x, y) - NEAR) / (FAR - NEAR), 0, 1);
  return PACE.dock + (PACE.open - PACE.dock) * k * k * (3 - 2 * k);
}
/** Moves a pace towards another without a jolt. `dt` is the player's own time. */
export const ease = (now: number, to: number, dt: number) => now + (to - now) * (1 - Math.exp(-dt * 2));

/** How long the player will wait for something that takes `s` seconds of sailing and ends at a dock. */
export function wait(s: number, ashore = false, room = false): number {
  if (room) return s / ROOM_PACE;
  if (ashore) return s / PACE.land;
  const slow = 60; return s <= slow ? s / PACE.dock : slow / PACE.dock + (s - slow) / PACE.open;
}
