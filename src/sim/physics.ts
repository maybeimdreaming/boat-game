// 3-DOF hull dynamics (surge, sway, yaw) relative to moving water, plus wave response for heave/pitch/roll.
import { BOAT, clamp } from './world.ts';

export const MASS = 13_000, INERTIA = 220_000, F_MAX = 30_000, SWAY_MAX = 9_000, YAW_MAX = 48_000, RUDDER_K = 520;

export interface Boat {
  x: number; y: number; h: number; vx: number; vy: number; r: number;
  throttle: number; rudder: number; sway: number; yaw: number; // actuator states after lag
  heave: number; pitch: number; roll: number; heaveV: number; pitchV: number; rollV: number;
}
export interface Controls { throttle: number; rudder: number; sway: number; yaw: number }
export interface Env { cx: number; cy: number; wx: number; wy: number; t: number; sea: number }

export const newBoat = (x: number, y: number, h: number): Boat => ({ x, y, h, vx: 0, vy: 0, r: 0, throttle: 0, rudder: 0, sway: 0, yaw: 0, heave: 0, pitch: 0, roll: 0, heaveV: 0, pitchV: 0, rollV: 0 });
export const idle = (): Controls => ({ throttle: 0, rudder: 0, sway: 0, yaw: 0 });

/** Hull resistance in newtons for a speed through the water. */
export const surgeDrag = (u: number) => 100 * u + 118 * u * Math.abs(u);
export const swayDrag = (v: number, u: number) => (800 + 1500 * Math.abs(u)) * v + 2600 * v * Math.abs(v);
export const yawDrag = (r: number, u: number) => (60_000 + 12_000 * Math.abs(u)) * r + 200_000 * r * Math.abs(r);
/** Body-frame wind force [surge, sway] for apparent wind components. */
export const windForce = (wu: number, wv: number): [number, number] => [5.5 * wu * Math.abs(wu), 17 * wv * Math.abs(wv)];

// Gerstner-ish wave set shared with the water shader: [direction rad, wavelength m, amplitude m, speed m/s].
export const WAVES: readonly (readonly [number, number, number, number])[] = [
  [1.45, 62, 0.42, 9.8], [1.9, 37, 0.24, 7.6], [1.05, 23, 0.14, 6.0], [2.3, 13.5, 0.07, 4.6],
];
export function waveHeight(x: number, y: number, t: number, sea: number): number {
  let z = 0;
  for (const [d, l, a, c] of WAVES) z += a * Math.sin(((x * Math.sin(d) + y * Math.cos(d) - c * t) * 2 * Math.PI) / l);
  return z * sea;
}

const slew = (v: number, to: number, rate: number) => v + clamp(to - v, -rate, rate);

export function stepBoat(b: Boat, c: Controls, e: Env, dt: number, extra: { fx: number; fy: number; n: number } = { fx: 0, fy: 0, n: 0 }) {
  b.throttle = slew(b.throttle, clamp(c.throttle, -0.6, 1), 0.9 * dt); b.rudder = slew(b.rudder, clamp(c.rudder, -1, 1), 2.2 * dt);
  b.sway = slew(b.sway, clamp(c.sway, -1, 1), 2 * dt); b.yaw = slew(b.yaw, clamp(c.yaw, -1, 1), 2.5 * dt);
  const sh = Math.sin(b.h), ch = Math.cos(b.h);
  const rx = b.vx - e.cx, ry = b.vy - e.cy, u = rx * sh + ry * ch, v = rx * ch - ry * sh;
  const ax = e.wx - b.vx, ay = e.wy - b.vy, [wX, wY] = windForce(ax * sh + ay * ch, ax * ch - ay * sh);
  // Thrusters lose their bite with speed, as real ones do.
  const lowSpeed = clamp(1.4 - Math.abs(u) / 4, 0, 1);
  const X = b.throttle * F_MAX - surgeDrag(u) + wX, Y = b.sway * SWAY_MAX * lowSpeed - swayDrag(v, u) + wY;
  const N = b.rudder * RUDDER_K * u * Math.abs(u) + b.yaw * YAW_MAX * lowSpeed - yawDrag(b.r, u) + extra.n;
  b.vx += ((X * sh + Y * ch + extra.fx) / MASS) * dt; b.vy += ((X * ch - Y * sh + extra.fy) / MASS) * dt;
  b.r += (N / INERTIA) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.h = (b.h + b.r * dt + 2 * Math.PI) % (2 * Math.PI);

  // Ride the waves: sample the surface at bow, stern and both sides and spring towards it.
  const L = BOAT.length * 0.42, B = BOAT.beam * 0.45, H = (dx: number, dy: number) => waveHeight(b.x + dx, b.y + dy, e.t, e.sea);
  const bow = H(sh * L, ch * L), st = H(-sh * L, -ch * L), sb = H(ch * B, -sh * B), pt = H(-ch * B, sh * B);
  const tz = (bow + st + sb + pt) / 4, tp = Math.atan2(bow - st, 2 * L) + clamp(u, 0, 12) * 0.0045, tr = Math.atan2(pt - sb, 2 * B) * 0.8 - b.r * u * 0.035;
  b.heaveV += ((tz - b.heave) * 14 - b.heaveV * 4.5) * dt; b.heave += b.heaveV * dt;
  b.pitchV += ((tp - b.pitch) * 10 - b.pitchV * 3.6) * dt; b.pitch += b.pitchV * dt;
  b.rollV += ((tr - b.roll) * 8 - b.rollV * 2.4) * dt; b.roll += b.rollV * dt;
}
