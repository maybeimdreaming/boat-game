// The state of the boat: hull, motors, steering and water aboard, what a blow does to them, and when a trip is over.
import { clamp } from './world.ts';

export type Zone = 'bow' | 'port' | 'starboard' | 'stern';
/** Everything is 0..1. `hull`, `motors` and `steering` are health; the four sides and `water` count up from nothing. */
export interface Body { hull: number; motors: number; steering: number; bow: number; port: number; starboard: number; stern: number; water: number }
export const sound = (): Body => ({ hull: 1, motors: 1, steering: 1, bow: 0, port: 0, starboard: 0, stern: 0, water: 0 });

export type FailKind = 'sunk' | 'charge' | 'aground' | 'disabled' | 'incident' | 'police' | 'broke';
export interface Failure { kind: FailKind; title: string; detail: string; t: number; /** The other player whose boat did it, if one did. */ by?: string; /** That crash was our own doing. */ fault?: boolean }

/** Blows softer than this many joules are what fenders are for. */
export const FENDER_J = 1800;
const HULL_J = 300_000; // what it takes to break her
/** A side opens up past this much damage, and lets water in. */
export const BREACH = 0.5;

/** Where on the boat a point lies, from metres ahead of and to starboard of her middle. */
export const zoneAt = (ahead: number, across: number): Zone => (ahead > 3 ? 'bow' : ahead < -4.6 ? 'stern' : across < 0 ? 'port' : 'starboard');

/** Takes a blow of `joules` on one side. Returns the hull health it cost. */
export function strike(b: Body, joules: number, zone: Zone, hardness: number, below: boolean): number {
  const d = (Math.max(0, joules - FENDER_J) / HULL_J) * hardness; if (d <= 0) return 0;
  const cost = Math.min(b.hull, d); b.hull -= cost; b[zone] = Math.min(1, b[zone] + d * 1.5);
  if (zone === 'stern' || below) { b.motors = Math.max(0, b.motors - d * (zone === 'stern' ? 1.1 : 0.7)); b.steering = Math.max(0, b.steering - d * (zone === 'stern' ? 0.9 : 0.5)); }
  return cost;
}
/** Water coming in through open sides, and the pumps throwing it out again while there is power. Per second. */
export function leak(b: Body, power: boolean, pumpMult = 1): number {
  let q = 0; for (const z of ['bow', 'port', 'starboard', 'stern'] as const) q += Math.max(0, b[z] - BREACH) * 0.024; if (b.hull <= 0) q += 0.07; return q - (power && b.hull > 0 ? 0.0045 * pumpMult : 0);
}
/** What the damage leaves: the share of thrust and of rudder, and the speed the self-driving will not exceed, in knots. */
export const thrustLeft = (b: Body) => (b.motors <= 0 ? 0 : 0.25 + 0.75 * b.motors) * (1 - 0.55 * Math.min(1, b.water));
export const rudderLeft = (b: Body) => (b.steering <= 0 ? 0 : 0.3 + 0.7 * b.steering);
export const safeKn = (b: Body) => (b.water > 0.12 || b.hull < 0.35 || b.motors < 0.3 ? 7 : b.hull < 0.6 || b.motors < 0.6 || b.steering < 0.6 ? 12 : 99);
/** Bad enough that the sensible thing is the nearest dock. */
export const crippled = (b: Body) => b.water > 0.12 || b.hull < 0.4 || b.motors < 0.35 || b.steering < 0.3;
/** How far any dock will plug a hole for nothing: just enough to keep the water out. */
export const PLUG = 0.45;
/** Mends her a little while she is tied up, up to `cap`. A full repair takes four minutes. With a cap of 0 nothing is mended, but holes are plugged and she is pumped dry. */
export function mend(b: Body, dt: number, cap = 1) {
  const k = dt / 240, up = (v: number) => (v < cap ? Math.min(cap, v + k) : v), left = Math.min(PLUG, (1 - cap) * 0.9), down = (v: number) => (v > left ? Math.max(left, v - (cap ? k * 2 : dt / 60)) : v); b.hull = up(b.hull); b.motors = up(b.motors); b.steering = up(b.steering); b.bow = down(b.bow); b.port = down(b.port); b.starboard = down(b.starboard); b.stern = down(b.stern); b.water = Math.max(0, b.water - dt / 25);
}
/** Which way she leans and trims with water in her, from the sides that let it in: [to starboard, bow down], each -1..1. */
export const list = (b: Body): [number, number] => { const h = (v: number) => Math.max(0, v - BREACH * 0.8); return [clamp((h(b.starboard) - h(b.port)) * 2, -1, 1), clamp((h(b.bow) - h(b.stern)) * 2, -1, 1)]; };
