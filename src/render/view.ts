import * as THREE from 'three';
import type { Berth } from '../sim/berths.ts';
import type { BoatId } from '../sim/boats.ts';
import type { Glass } from './dive.ts';
import type { Sim } from '../sim/sim.ts';
import { TOWLINE } from '../sim/sim.ts';
import { sunAt } from '../sim/sun.ts';
export { sunAt };
export interface Pose { x: number; y: number; h: number; /** Height, nose-up and starboard-down angles, smoothed between steps. */ z: number; pitch: number; roll: number }
export interface TowTarget {
  x: number;
  y: number;
  /** True once the tow hawser is made fast from stern to target. */
  hooked: boolean;
  /** Optional pulsing red maritime distress flare above the stranded craft. */
  flare?: boolean;
  /** Optional heading (rad) & length (m) of the towed hull so the hawser meets her bow bridle while the flare rises over her cockpit. */
  heading?: number;
  length?: number;
}
/** Hull-local [x, y, z] stern tow cleat/bitt position for each playable boat. */
export const STERN_TOW: Record<BoatId, readonly [number, number, number]> = {
  runabout: [0, 1.08, 4.18],
  yacht: [0, 1.18, 5.82],
  launch: [0, 1.46, 5.42],
  catamaran: [0, 1.66, 5.64],
};
/** World [x, y] where a tow hawser lands on `tow`: the bow bridle when heading & length are known, else her centre. */
export function towBowPoint(tow: TowTarget): [number, number] {
  if (tow.heading == null || tow.length == null) return [tow.x, tow.y];
  const off = tow.length * 0.46;
  return [tow.x + Math.sin(tow.heading) * off, tow.y + Math.cos(tow.heading) * off];
}
/** How long to draw the tow line across `span` metres: slack while she lies waiting, pulled tight and clear of the water as the tow takes the load. `gap` is between the two boats. */
export function towLength(span: number, gap: number): number {
  const load = Math.min(1, Math.max(0, (gap - TOWLINE) / 4)), slack = Math.max(span * 1.05, span + 1);
  return slack + (span * 0.995 - slack) * load;
}
export type CamMode = 'chase' | 'helm' | 'orbit' | 'top';
export interface PhotoCamParams {
  fov: number;
  roll: number;
  dist?: number;
}
/** A way of drawing the simulation. Both views share one renderer and canvas. */
export interface View {
  /** Open berths to mark with arrows, and the point the player has tapped. */
  spots: Berth[]; pin: [number, number] | null;
  zoom: number; readonly cam: THREE.PerspectiveCamera;
  setHour(hour: number, instant?: boolean): void; resize(w: number, h: number): void; drag(dx: number, dy: number): void;
  render(pose: Pose, lead: number, dt: number, rate: number): void; setCam(m: CamMode): void;
  /** A blow at a point: shakes the camera and throws up water. `k` is 0..1. */
  jolt(x: number, y: number, k: number): void;
  /** Whether the artifact has been found. The view that can see inside the boat shows it coming out, unless `now`. */
  artifact(found: boolean, now?: boolean): void;
  /** Brings the skipper out for a close look, in a view that can draw him. `x`, `y`: how far off centre, as a share of the picture. */
  portrait?(on: boolean, x?: number, y?: number): void;
  /** Optional VHF Tow & Salvage visual hook: live Verlet towline and/or red distress flare at a world spot. */
  setTowTarget?(target: TowTarget | null): void;
  /** Shows the boat for her own screen, seen from outside and turned by dragging. `free` is the part of the picture that nothing covers, as shares of it: left, top, width, height. Null goes back to driving. */
  survey(free: readonly [number, number, number, number] | null): void;
  /** Flies the camera in to the screen at the helm: 0 is where it was, 1 is right up against the glass. */
  dive?(u: number): void;
  /** Where the corners of that screen are in the last picture, clockwise from the top left. */
  glass?(): { q: [number, number][]; g: Glass } | null;
  /** Where a spot on the boat is in the last picture: metres to starboard, up and astern. */
  onBoard(x: number, y: number, z: number): [number, number] | null;
  /** Enables or disables studio Photo Mode free camera (seamless handoff from current camera). */
  setPhotoMode?(on: boolean): void;
  /** Manipulates the Photo Mode camera: local move `(dx, dy, dz)` in metres and orbit/look `(dyaw, dpitch)` in radians. */
  movePhoto?(dx: number, dy: number, dz: number, dyaw?: number, dpitch?: number, mode?: 'orbit' | 'pan' | 'freelook'): void;
  /** Smoothly dollies the Photo Mode camera in (`delta < 0`) or out (`delta > 0`). */
  zoomPhoto?(delta: number): void;
  /** Sets Photo Mode lens/camera parameters (FOV in degrees, Dutch roll in degrees, optional preview hour). */
  setPhotoParams?(p: { fov?: number; roll?: number; hour?: number }): void;
  /** Resets Photo Mode camera back to seamless entry framing. */
  resetPhotoCam?(): void;
  /** Returns current Photo Mode camera parameters. */
  getPhotoParams?(): PhotoCamParams;
  /** Captures a maximum-visual-fidelity supersampled screenshot as a lossless PNG data URL. */
  capturePhoto?(): string | null;
}
/** Which way round the boat her own screen looks from at first: over the quarter, and from the water while she lies at a pier. */
export function facing(sim: Sim): number {
  const m = sim.moored; if (!m) return 0.62;
  const off = Math.atan2(m.ox, m.oy) - sim.boat.h - Math.PI, side = Math.atan2(Math.sin(off), Math.cos(off)); // 0 is dead astern
  return side - Math.sign(side) * 0.55;
}
const ray = new THREE.Raycaster(), p2 = new THREE.Vector2(), p3 = new THREE.Vector3(), sea = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/** The point on the water under a screen position, or null when that is sky. `up` is how high the ground is, for when she is on land. */
export function waterAt(cam: THREE.PerspectiveCamera, px: number, py: number, w: number, h: number, up = 0): [number, number] | null {
  ray.setFromCamera(p2.set((px / w) * 2 - 1, 1 - (py / h) * 2), cam); sea.constant = -up; const p = ray.ray.intersectPlane(sea, p3); return p && p.distanceTo(cam.position) < 4000 ? [p.x, -p.z] : null;
}
/** Which way a point on the screen looks, in radians from north. */
export function bearingAt(cam: THREE.PerspectiveCamera, px: number, py: number, w: number, h: number): number { ray.setFromCamera(p2.set((px / w) * 2 - 1, 1 - (py / h) * 2), cam); return Math.atan2(ray.ray.direction.x, -ray.ray.direction.z); }
/** Where a point in the world falls on screen, or null when it is behind the camera or out of frame. */
export function screenAt(cam: THREE.PerspectiveCamera, x: number, y: number, z: number, w: number, h: number): [number, number] | null {
  p3.set(x, z, -y).project(cam); return p3.z > 1 || Math.abs(p3.x) > 1.05 || Math.abs(p3.y) > 1.05 ? null : [((p3.x + 1) / 2) * w, ((1 - p3.y) / 2) * h];
}
/** Direction of the moon: full, so it rises as the sun goes down and is highest around midnight. */
export const moonAt = (hour: number): [number, number, number] => { const [e, u, n] = sunAt(hour + 11.2); return [e, u, n]; };

/** Trades resolution for smoothness on slower machines, and settles: each failed attempt to win sharpness back waits longer before the next. */
export class Sharpness {
  scale: number; private best: number; private floor: number; private avg = 0.016; private n = 0; private total = 0; private long = 0; private wait = 900; private raised = false; private misses = 0; private from: { scale: number; avg: number } | null = null; private cap = 0.0182; /* seconds a frame may take, about 55 a second: a few late frames in a hundred already look choppy */
  /** Asked for something else to give up before sharpness goes; `last` when there is no sharpness left to give, or none that helps. True if it found something. */
  relief: ((last: boolean) => boolean) | null = null; private beat: 1 | 2 = 1;
  /** Settles for an even 30 a second, which leaves twice the time for each picture. */
  halve() { this.every(2); }
  /** How many sixtieths of a second a picture lasts, when something else sets the pace. */
  every(beat: 1 | 2) { if (beat === this.beat) return; this.beat = beat; this.cap = beat === 2 ? 0.0364 : 0.0182; this.wait = 480; this.from = null; this.misses = this.n = 0; }
  private slack = 1;
  /** Tells it how long a picture lasts on this screen at best, in ms, where that is longer than a sixtieth: 90 turns a second come out at 45 pictures. */
  expect(ms: number) { const k = Math.max(1, ms / ((1000 / 60) * this.beat)); if (Math.abs(k - this.slack) < 0.05) return; this.slack = k; this.n = 0; this.from = null; }
  /** Starts at `from`, works up to `best` while there is time to spare, and never goes under `floor`. */
  constructor(best: number, from = best, floor = 0.75) { this.best = best; this.scale = from; this.floor = Math.min(floor, from); if (from < best) this.wait = 480; }
  /** New bounds, for a window that has changed size. */
  bounds(best: number, floor = this.floor) { this.best = best; this.floor = Math.min(floor, best); const s = Math.min(this.scale, best); if (s !== this.scale) { this.scale = s; this.n = 0; this.from = null; this.misses = 0; } }
  /** Takes one frame time in seconds; true when `scale` has changed. */
  tick(dt: number): boolean {
    this.total++;
    this.long = dt < 0.075 ? 0 : this.long + 1; if (this.long && this.long < 20) return false; // a few long gaps are the browser pausing us, not slow drawing
    this.avg = ++this.n < 12 ? dt : this.avg * 0.97 + dt * 0.03; const beat = this.beat * this.slack, bad = this.avg > 0.026 * beat; if (this.n <= (bad ? 50 : 90)) return false;
    if (this.avg > this.cap * this.slack) {
      if (this.relief?.(false)) { this.n = 0; return false; }
      this.misses = this.from && this.avg > this.from.avg * 0.93 ? this.misses + 1 : 0; if (!this.misses) this.from = { scale: this.scale, avg: this.avg };
      // Three cuts that bought nothing (or already at floor): let relief switch to 30 fps before assuming an external cap.
      if (this.misses >= 3 || (this.misses && this.scale <= this.floor)) {
        if (this.relief?.(true)) { this.n = 0; return false; }
        if (this.relief && this.beat === 1 && this.total < 360) { this.n = 0; return false; }
        this.cap = (this.avg * 1.3) / this.slack; return this.set(this.from!.scale, false);
      }
      if (this.scale <= this.floor) { this.n = 0; this.relief?.(true); return false; } if (this.raised) this.wait = Math.max(this.wait * 3, 7200); /* two minutes: every try that fails is a moment of stutter */ return this.set(Math.max(this.floor, this.scale * (bad ? 0.77 : 0.88)), false);
    }
    if (this.n > 900) this.raised = false; if (this.avg < 0.0173 * beat && this.n > this.wait && this.scale < this.best) return this.set(Math.min(this.best, this.scale / 0.88), true); // the rush has passed
    return false;
  }
  private set(s: number, up: boolean) { if (up || s > this.scale) { this.from = null; this.misses = 0; } this.raised = up; this.n = 0; const change = s !== this.scale; this.scale = s; return change; }
}
