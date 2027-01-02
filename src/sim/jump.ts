// Boats that jump. Jets under the hull throw her up the moment the button goes down, and go on lifting for as long as it is held, up to a limit.
// From there on nobody steers: nothing is in the water, so she keeps her speed and her spin, and comes down by her own weight. Coming down, the hull
// meets the water with the same panels that float it (physics.ts), which is where the splash, the plunge and the bob come from.
//
// Up and down go by the player's own clock and not by the sim's, which runs several times faster. A fall of ten metres takes the eye a second and a half.
import type { Shape } from './contact.ts';
import type { Afloat, Boat } from './physics.ts';
import type { Shore } from './shore.ts';
import { stations } from './stations.ts';
import type { Kind, Vessel } from './traffic.ts';
import { clamp } from './world.ts';
import type { World } from './world.ts';

export const G = 9.81;
/** Metres a second straight up at the start, metres a second squared she gains while it is held, and how many seconds of that there are. */
export const LEAP = { kick: 5.8, lift: 5, most: 0.9 } as const;
/** How much of a fall goes into a boat or a rock that she comes down on. The water round about takes the rest. */
export const FALL = 0.5;
/** Seconds of the player's until a spin has worn off in the air, and how long the water has her back in the player's time after a landing. */
const SPIN = 1.2, SETTLE = 1.8, GRACE = 3.5;
/** How high she gets, from the waterline, for a button held so many seconds. */
export const heightFor = (held: number) => { const t = Math.min(held, LEAP.most), v = LEAP.kick + LEAP.lift * t; return LEAP.kick * t + (LEAP.lift * t * t) / 2 + (v * v) / (2 * G); };

/** Carries a boat on through the air for `dt` seconds of the sim, `pace` of which pass in one of the player's. */
export function glide(b: Afloat, dt: number, pace: number) { b.x += b.vx * dt; b.y += b.vy * dt; b.h = (b.h + b.r * dt + 2 * Math.PI) % (2 * Math.PI); b.r *= Math.exp(-dt / pace / SPIN); }

export class Jump {
  /** She may. Off in the normal game, and then nothing here is ever worked out. */ on = false;
  /** The button is down. */ held = false;
  /** In the air. Until she is down, `heaveV`, `pitchV` and `rollV` of the boat go by the player's clock. */ up = false;
  /** Seconds left of the landing, which goes by the same clock. */ settle = 0;
  /** Seconds left in which running onto the bottom is still the jump's doing. */ grace = 0;
  /** Where she left the water, or null if it was from land. */ from: [x: number, y: number, h: number] | null = null;
  /** What she could fly into or come down on, for as long as she may jump. */ land: Shore | null = null;
  /** Seconds in the air so far, and how high she was when she left. */ t = 0; base = 0;
  private burnt = 0; private ready = true;

  /** True once for each press. */
  asked(): boolean { if (!this.held) { this.ready = true; return false; } const go = this.on && this.ready; this.ready = false; return go; }
  /** Off she goes. `pace`: how many seconds of the sim pass in one of the player's. */
  leap(b: Boat, pace: number, from: Jump['from']) {
    if (!this.settle) { b.pitchV *= pace; b.rollV *= pace; b.heaveV *= pace; } this.settle = 0; this.up = true; this.t = this.burnt = 0; this.from = from; this.base = b.heave; b.heaveV = clamp(b.heaveV, 0, 1) + LEAP.kick;
  }
  /** One step of `s` seconds, straight up or down, and how she lies meanwhile: her nose follows the way she is going. */
  rise(b: Boat, s: number) {
    this.t += s; const burn = this.held && this.burnt < LEAP.most && this.t - this.burnt < 1e-6 + s; if (burn) this.burnt += s;
    const a = burn ? LEAP.lift : -G; b.heave += b.heaveV * s + (a * s * s) / 2; b.heaveV += a * s;
    const u = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h), nose = clamp(Math.atan2(b.heaveV, Math.max(5, Math.abs(u))) * 0.4, -0.2, 0.3) * clamp(Math.abs(u) / 5, 0, 1) * (u < 0 ? -1 : 1);
    b.pitchV += ((nose - b.pitch) * 9 - b.pitchV * 4) * s; b.pitch = clamp(b.pitch + b.pitchV * s, -0.34, 0.34); b.rollV += (-b.roll * 3 - b.rollV * 2) * s; b.roll = clamp(b.roll + b.rollV * s, -0.39, 0.39);
    b.wet.fill(0); b.slam = 0; b.ax = 0; b.uWas = u;
  }
  /** Down on the water. Hitting it takes some of her way off. */
  splash(b: Boat) { const keep = 1 - Math.min(0.3, 0.012 * Math.max(0, -b.heaveV)); b.vx *= keep; b.vy *= keep; this.up = false; this.settle = SETTLE; this.grace = GRACE; b.pitch = clamp(b.pitch, -0.34, 0.34); }
  /** Back to the sim's clock. */
  calm(b: Boat, pace: number) { if (this.up || this.settle) { b.heaveV /= pace; b.pitchV /= pace; b.rollV /= pace; } this.up = false; this.settle = 0; }
  /** Put down somewhere else. */
  stop() { this.up = false; this.settle = this.grace = 0; }
}

/** How high each kind of boat or thing stands out of the water where a hull would meet it, in metres. Masts are apart, and go by length. */
const TOP: Record<Kind, number> = { ferry: 14, ship: 40, sailboat: 2, powerboat: 3, kayak: 1, whale: 1, log: 0.5, moored: 2, patrol: 4.5, swimmer: 0.6, pot: 0.5, container: 1.6, dredger: 20, tug: 10, barge: 4, towline: 0.6, jetski: 1.4, mark: 2.5 };
export const topOf = (v: Vessel) => TOP[v.kind];
export const mastOf = (v: Vessel) => (v.kind === 'sailboat' || v.kind === 'moored' ? v.len * 1.25 : 0);
/** Rocks and wrecks that show, those that only just do, and buoys and beacons. */
export const ROCK = 2, BUOY = 4.5;

/** The roof over a marina's best berth: where it is, and between which heights. */
export interface Roof { x: number; y: number; r: number; p: Shape; base: number; top: number }
const roofs = new WeakMap<World, Roof[]>();
/** As marina3d.ts draws them: 15 m wide and 18 m long, and 2.5 m out from the middle of the berth. */
export function roofsOf(w: World): readonly Roof[] {
  let l = roofs.get(w); if (!l) roofs.set(w, (l = stations(w).flatMap((s): Roof[] => {
    const b = s.marina ? s.berths[0] : undefined; if (!b) return []; const x = b.x + b.ox * 2.5, y = b.y + b.oy * 2.5, n = Math.sin(b.h), c = Math.cos(b.h);
    return [{ x, y, r: 12, base: 7.5, top: 10.5, p: [[1, 1], [1, -1], [-1, -1], [-1, 1]].flatMap(([a, f]) => [x + c * a * 7.5 + n * f * 9.1, y - n * a * 7.5 + c * f * 9.1]) }];
  }))); return l;
}
