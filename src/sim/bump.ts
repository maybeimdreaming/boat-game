// Two boats meeting: how hard, and the shove each gets from it. Every game in a room and the server work it out here, so they come to the same answer.
import type { BoatSpec } from './boats.ts';
import type { Touch } from './contact.ts';
import { FALL } from './jump.ts';
import type { Afloat } from './physics.ts';

type Moving = Pick<Afloat, 'x' | 'y' | 'vx' | 'vy' | 'r'>;
/** What a boat weighs in a crash: kilograms, and how hard she is to turn. Nothing moves a boat that is tied up, or is being pushed up against a wall. */
export interface Heft { im: number; ii: number }
export const heft = (s: BoatSpec): Heft => ({ im: 1 / s.mass, ii: 1 / s.inertia });
export const FAST: Heft = { im: 0, ii: 0 };

/** How much of the speed they spring apart with, and how well one hull grips another. */
const SPRING = 0.16, GRIP = 0.28;
/** The shove on the first boat, in kg m/s, and the joules that go into the two hulls. The second gets the same the other way. `vn` is how fast they close, in m/s. */
export interface Shove { px: number; py: number; j: number; vn: number; /** How fast they slide along each other. */ vt: number; /** The same as `vn` with a fall counted in. */ hit: number }

/** `t` says how the first touches the second. `down` is how fast one comes down on the other, in m/s. Null if they are already parting. */
export function bump(a: Moving, A: Heft, b: Moving, B: Heft, t: Touch, down = 0): Shove | null {
  const { nx, ny } = t, ax = t.x - a.x, ay = t.y - a.y, bx = t.x - b.x, by = t.y - b.y;
  const vx = a.vx + a.r * ay - b.vx - b.r * by, vy = a.vy - a.r * ax - b.vy + b.r * bx, near = vx * nx + vy * ny, vn = Math.min(0, near); if (near >= 0 && down < 1) return null; const fall = down < 1 ? 0 : down;
  const weigh = (ux: number, uy: number) => A.im + B.im + (ux * ay - uy * ax) ** 2 * A.ii + (ux * by - uy * bx) ** 2 * B.ii, kn = weigh(nx, ny) || 1e-9, J = (-(1 + (vn < -0.6 ? SPRING : 0)) * vn) / kn;
  const tx = -ny, ty = nx, vt = vx * tx + vy * ty, Q = Math.max(-GRIP * J, Math.min(GRIP * J, -vt / (weigh(tx, ty) || 1e-9)));
  return { px: nx * J + tx * Q, py: ny * J + ty * Q, j: (0.5 * vn * vn) / kn + (FALL * 0.5 * fall * fall) / (A.im + B.im || 1e-9), vn: -vn, vt, hit: Math.hypot(vn, fall) };
}
/** Gives a boat a shove at a point. */
export function shove(b: Moving, H: Heft, px: number, py: number, x: number, y: number) { b.vx += px * H.im; b.vy += py * H.im; b.r = Math.max(-0.9, Math.min(0.9, b.r + (px * (y - b.y) - py * (x - b.x)) * H.ii)); }
