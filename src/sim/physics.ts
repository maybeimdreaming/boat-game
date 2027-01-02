// Hull dynamics in six degrees of freedom: thrust, drag and wind relative to moving water, and buoyancy on real waves.
import type { BoatSpec } from './boats.ts';
import { clamp } from './world.ts';

export const MASS = 13_000, INERTIA = 220_000, F_MAX = 30_000, SWAY_MAX = 9_000, YAW_MAX = 48_000, RUDDER_K = 520;

export interface Boat {
  x: number; y: number; h: number; vx: number; vy: number; r: number;
  throttle: number; rudder: number; sway: number; yaw: number; // actuator states after lag
  heave: number; pitch: number; roll: number; heaveV: number; pitchV: number; rollV: number;
  wet: number[]; slam: number; uWas: number; ax: number; // panel immersion, how hard the bow last hit, and fore-and-aft acceleration
}
/** As much of a boat as it takes to say where she is going. */
export type Afloat = Pick<Boat, 'x' | 'y' | 'h' | 'vx' | 'vy' | 'r' | 'throttle' | 'rudder' | 'sway' | 'yaw'>;
export interface Controls { throttle: number; rudder: number; sway: number; yaw: number }
export interface Env { cx: number; cy: number; wx: number; wy: number; t: number; sea: number; /** 0..1, how open the water is here. */ shelter?(x: number, y: number): number; /** Height of passing vessels' wakes. */ wake?(x: number, y: number): number; /** How fast the waves run beside everything else: 1 unless told otherwise. */ run?: number }

export const newBoat = (x: number, y: number, h: number): Boat => ({ x, y, h, vx: 0, vy: 0, r: 0, throttle: 0, rudder: 0, sway: 0, yaw: 0, heave: 0, pitch: 0, roll: 0, heaveV: 0, pitchV: 0, rollV: 0, wet: Array(10).fill(0.334), slam: 0, uWas: 0, ax: 0 });
export const idle = (): Controls => ({ throttle: 0, rudder: 0, sway: 0, yaw: 0 });

/** Hull resistance in newtons for a speed through the water. */
export const surgeDrag = (u: number) => 100 * u + 118 * u * Math.abs(u) + (u > 0 ? 3200 * Math.exp(-(((u - 5.8) / 1.9) ** 2)) : 0); // with the hump she climbs to get on the plane
export const swayDrag = (v: number, u: number) => (800 + 1500 * Math.abs(u)) * v + 2600 * v * Math.abs(v);
export const yawDrag = (r: number, u: number) => (60_000 + 12_000 * Math.abs(u)) * r + 200_000 * r * Math.abs(r);
/** Body-frame wind force [surge, sway] for apparent wind components. */
export const windForce = (wu: number, wv: number): [number, number] => [5.5 * wu * Math.abs(wu), 17 * wv * Math.abs(wv)];

// The sea, shared with the water shader: [direction rad, wavelength m, amplitude m, speed m/s]. Deep-water waves,
// so long ones outrun short ones and the pattern keeps changing.
export const WAVES: readonly (readonly [number, number, number, number])[] = [
  [1.45, 62, 0.34, 9.84], [1.2, 48, 0.22, 8.66], [1.9, 37, 0.19, 7.6], [1.72, 29, 0.13, 6.73], [1.05, 23, 0.10, 6.0], [1.32, 17.5, 0.075, 5.23], [2.3, 13.5, 0.055, 4.59], [1.98, 9.5, 0.035, 3.85],
];
/** Sharpens crests and flattens troughs, as real waves do. */
export const CREST = 0.17;
const TWO_PI = 2 * Math.PI;
const DIR = WAVES.map(([d, l, a, c]) => [(Math.sin(d) * TWO_PI) / l, (Math.cos(d) * TWO_PI) / l, (c * TWO_PI) / l, a] as const);
const PH = new Float64Array(WAVES.length);

export function waveHeight(x: number, y: number, t: number, sea: number): number {
  let z = 0;
  for (let k = 0; k < DIR.length; k++) {
    const w = DIR[k], p = w[0] * x + w[1] * y - w[2] * t, s = Math.sin(p);
    z += w[3] * (s - CREST * (1 - 2 * s * s));
  }
  return z * sea;
}

const slew = (v: number, to: number, rate: number) => v + clamp(to - v, -rate, rate);

/** Outside forces, and water aboard: 0 dry, 1 swamped, more once she is going down. `lean` and `dip` say which side and end it lies in. */
export interface Extra { fx: number; fy: number; n: number; water?: number; lean?: number; dip?: number; /** Depth of the bottom, where a sunken boat comes to rest. */ bed?: number; /** Active gyro stabilizer roll/slam scale (1 = off, 0.55 = stabilized). */ gyro?: number; /** Just down from a jump: how many seconds of the sim pass in one of the player's, which is what the hull then moves by. */ slow?: number }
export const NO_EXTRA: Readonly<Extra> = Object.freeze({ fx: 0, fy: 0, n: 0 });

/** Per-boat scaling factors relative to the default Solstice 41 yacht. Returns exact legacy constants for stock yacht. */
export function boatScales(spec?: BoatSpec) {
  const custom = !!spec && (spec.id !== 'yacht' || spec.fMax !== F_MAX || spec.swayMax !== SWAY_MAX || spec.yawMax !== YAW_MAX || spec.topKn !== 27 || spec.mass !== MASS || spec.inertia !== INERTIA);
  if (!custom) {
    return {
      mass: MASS, inertia: INERTIA, fMax: F_MAX, swayMax: SWAY_MAX, yawMax: YAW_MAX, rudderK: RUDDER_K,
      lenScale: 1, beamScale: 1, inertiaScale: 1, surgeScale: 1, windScale: 1,
    };
  }
  const lenScale = spec.length / 12.5, beamScale = spec.beam / 4.0, inertiaScale = spec.inertia / INERTIA;
  return {
    mass: spec.mass, inertia: spec.inertia, fMax: spec.fMax, swayMax: spec.swayMax, yawMax: spec.yawMax, rudderK: spec.rudderK,
    lenScale, beamScale, inertiaScale,
    surgeScale: (spec.fMax / F_MAX) * ((27 / spec.topKn) ** 2),
    windScale: lenScale * (spec.airDraft / 5.0),
  };
}

export function stepBoat(b: Boat, c: Controls, e: Env, dt: number, extra: Extra = NO_EXTRA, spec?: BoatSpec) {
  b.throttle = slew(b.throttle, clamp(c.throttle, -0.6, 1), 0.9 * dt); b.rudder = slew(b.rudder, clamp(c.rudder, -1, 1), 2.2 * dt);
  b.sway = slew(b.sway, clamp(c.sway, -1, 1), 2 * dt); b.yaw = slew(b.yaw, clamp(c.yaw, -1, 1), 2.5 * dt);
  float(b, e, swim(b, e, dt, extra, boatScales(spec)), extra.slow ? dt / extra.slow : dt, extra, spec);
}
/** Thrust, drag and wind for one step, with the controls where they have got to, and the move they make. Another player's boat is carried on this way too. Returns her speed through the water. */
export function swim(b: Afloat, e: Env, dt: number, extra: Extra, k: ReturnType<typeof boatScales>): number {
  const { mass, inertia, fMax, swayMax, yawMax, rudderK, lenScale, inertiaScale, surgeScale, windScale } = k;
  const sh = Math.sin(b.h), ch = Math.cos(b.h);
  const rx = b.vx - e.cx, ry = b.vy - e.cy, u = rx * sh + ry * ch, v = rx * ch - ry * sh;
  const ax = e.wx - b.vx, ay = e.wy - b.vy, wu = ax * sh + ay * ch, wv = ax * ch - ay * sh;
  const wX = 5.5 * wu * Math.abs(wu) * windScale, wY = 17 * wv * Math.abs(wv) * windScale;
  // Thrusters lose their bite with speed, as real ones do.
  const lowSpeed = clamp(1.4 - Math.abs(u) / 4, 0, 1);
  const X = b.throttle * fMax - surgeDrag(u) * surgeScale + wX, Y = b.sway * swayMax * lowSpeed - swayDrag(v, u) * lenScale + wY;
  const N = b.rudder * rudderK * u * Math.abs(u) + b.yaw * yawMax * lowSpeed - yawDrag(b.r, u) * inertiaScale + extra.n;
  b.vx += ((X * sh + Y * ch + extra.fx) / mass) * dt; b.vy += ((X * ch - Y * sh + extra.fy) / mass) * dt;
  b.r += (N / inertia) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.h = (b.h + b.r * dt + TWO_PI) % TWO_PI; return u;
}

// ---- how the hull floats ----
// Ten panels under the hull each push up by how deep they sit in the local water, so she lifts, pitches and rolls to the
// waves she is actually in, gets thrown when a crest catches her, and slams when the bow comes down.
const G = 9.81, MH = 17_000, IP = 185_000, IR = 34_000, REST = 0.334, KH = (MASS * G) / REST;
const PANELS = [[5.1, 0.55, 0.07], [2.7, 1.0, 0.105], [0, 1.15, 0.115], [-2.7, 1.15, 0.11], [-5.1, 1.1, 0.10]].flatMap(([x, y, a]) => [[x, y, a], [x, -y, a]]);
const SKEW = PANELS.reduce((s, [x, , a]) => s + a * x, 0) * MASS * G;
const step01 = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, bell = (v: number, m: number, w: number) => Math.exp(-(((v - m) / w) ** 2));
/** Running trim in radians, bow up: highest while climbing over her own bow wave, then settling as she planes. */
export const trimAt = (u: number) => 0.072 * bell(u, 6.4, 2.3) + 0.040 * step01(6, 11, u);
/** How far she sinks into the hollow of her own wave, then lifts onto the plane. */
export const riseAt = (u: number) => 0.27 * step01(5.5, 12, u) - 0.07 * bell(u, 4.6, 1.6);

/** What water does to a hull that falls into it, on top of everything else: newtons for each (m/s) squared. */
const PLUNGE = 4500;

/** How much rudder to give so that she turns no faster than `most` radians a second, at a speed through the water. */
export function helmShare(u: number, most: number, spec?: BoatSpec): number {
  const { yawMax, rudderK, inertiaScale } = boatScales(spec), give = rudderK * u * Math.abs(u) + 0.8 * yawMax * clamp(1.4 - Math.abs(u) / 4, 0, 1);
  return give > 0 ? Math.min(1, (yawDrag(most, u) * inertiaScale) / give) : 1;
}

function float(b: Boat, e: Env, u: number, dt: number, x0: Extra, spec?: BoatSpec) {
  const custom = !!spec && spec.id !== 'yacht';
  const mass = custom ? spec.mass : MASS, massScale = custom ? mass / MASS : 1;
  const lenScale = custom ? spec.length / 12.5 : 1, beamScale = custom ? spec.beam / 4.0 : 1;
  const rollStiff = custom ? (spec.id === 'catamaran' ? 2.5 : beamScale) : 1;
  const leanScale = custom ? (spec.id === 'catamaran' ? 0.35 : spec.id === 'launch' ? 0.75 : 1) : 1;
  const kh = custom ? (mass * G) / REST : KH, mh = MH * massScale, ip = IP * massScale * lenScale * lenScale, ir = IR * massScale * beamScale * beamScale;
  const sh = Math.sin(b.h), ch = Math.cos(b.h), sea = e.sea * (e.shelter?.(b.x, b.y) ?? 1), au = Math.abs(u), damp = 56_000 * massScale * (1 + au / 11);
  for (let k = 0; k < DIR.length; k++) PH[k] = (DIR[k][2] * e.t) % TWO_PI;
  let F = -mass * G, P = -SKEW * massScale * lenScale, R = 0, bow = 0, st = 0, sb = 0, pt = 0, twist = 0, slam = 0;
  // The attitude she runs at: lift and trim from speed, the nod when power comes on or off, the lean into a turn once she
  // is planing. It comes from water pressure on the panels, so it fades on any part that leaves the water.
  const ax = clamp((u - b.uWas) / (dt * (x0.slow ?? 1)), -4, 4); b.uWas = u; b.ax += (ax - b.ax) * Math.min(1, dt * 3);
  const rise = riseAt(u), trim = trimAt(u) + b.ax * 0.024, lean = clamp(b.r * au * (0.062 * step01(4, 9, au) - 0.018) * leanScale, -0.24, 0.24);
  const wake = e.wake, run = x0.slow ? 1 : e.run ?? 1, plunge = x0.slow ? PLUNGE * massScale : 0;
  for (let i = 0; i < PANELS.length; i++) {
    const pan = PANELS[i], x = pan[0] * lenScale, y = pan[1] * beamScale, a = pan[2];
    const px = b.x + sh * x + ch * y, py = b.y + ch * x - sh * y; let h = 0, hv = 0;
    for (let k = 0; k < DIR.length; k++) {
      const d = DIR[k], p = d[0] * px + d[1] * py - PH[k], s = Math.sin(p), c = Math.cos(p), A = d[3];
      h += A * (s - CREST * (1 - 2 * s * s)); hv -= A * d[2] * c * (1 + 4 * CREST * s);
    }
    h = h * sea + (wake ? wake(px, py) : 0); hv *= sea * run;
    const z = b.heave + x * b.pitch - y * b.roll, zv = b.heaveV + x * b.pitchV - y * b.rollV, wet = clamp(REST + h - z + rise + x * trim - y * lean, 0, 1.25), into = (wet - b.wet[i]) / dt;
    let f = kh * a * wet; if (wet > 0) { f += damp * a * (hv - zv); if (plunge && hv > zv) f += plunge * a * (hv - zv) ** 2 * Math.min(1, wet * 2); }
    if (pan[0] > 2 && into > 1.0 && b.wet[i] < 0.42) { const q = into - 1.0; f += Math.min(60_000 * massScale, 5200 * massScale * q * q); slam = Math.max(slam, q * (0.5 + au / 12)); }
    b.wet[i] = wet; F += f; P += f * x; R -= f * y;
    const w = 0.5; if (pan[0] > 4) { bow += h * w; twist += h * Math.sign(y); } else if (pan[0] < -4) { st += h * w; twist -= h * Math.sign(y); } if (y > 0) sb += h / 5; else pt += h / 5;
  }
  const gyro = x0.gyro ?? 1;
  if (gyro < 1) { R *= gyro; slam *= gyro; }
  R -= (mass * G * 0.6 * rollStiff * (b.roll - lean)) / gyro;
  if (gyro < 1) R -= b.rollV * ir * (1 - gyro) * 6;
  const water = x0.water ?? 0; if (water > 0) { const W = mass * G * 1.5 * water; F -= W; R += W * 0.42 * (x0.lean ?? 0); P -= W * 1.3 * (x0.dip ?? 0); }
  b.heaveV += (F / mh) * dt; b.pitchV += (P / ip) * dt; b.rollV += (R / ir - b.rollV * 0.5) * dt;
  const deep = Math.max(water > 1 ? -2.5 - (water - 1) * 4 : -2.5, water > 0 ? 0.6 - Math.max(1.2, x0.bed ?? 99) : -99); if (b.heave < deep) b.heaveV = Math.max(0, b.heaveV); b.heave = clamp(b.heave + b.heaveV * dt, deep, 2.5); b.pitch = clamp(b.pitch + b.pitchV * dt, -0.35, 0.35); b.roll = clamp(b.roll + b.rollV * dt, -0.4, 0.4);
  b.slam = Math.max(b.slam * Math.exp(-dt * 4), clamp(slam, 0, 2));
  // Waves also shove: she surges down slopes, is set sideways, and her bow is nudged about.
  const along = ((bow - st) / (10.2 * lenScale)) * G * 0.32 + b.slam * 0.25 * clamp(u / 6, 0, 1), across = ((sb - pt) / (2.0 * beamScale)) * G * 0.12; b.vx -= (along * sh + across * ch) * dt; b.vy -= (along * ch - across * sh) * dt; b.r -= twist * 0.05 * dt;
}
