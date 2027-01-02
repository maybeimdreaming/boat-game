// What goes between the server and the games in a room so that everybody sees the same world. The server sends each boat's position and speed only
// when a game that carries her on by itself would no longer have her in the right place, so most of the time there is next to nothing to say.
import { PACE } from './clock.ts';
import type { BoatId } from './boats.ts';
import type { Body } from './damage.ts';
import type { Kind } from './traffic.ts';
import type { Sky } from './weather.ts';

export { PACE };
/** Every vessel in a room has her usual number plus this, so nobody mistakes her for one from their own game. */
export const SHARED = 100_000;
/** Which boat is missing from the ones that lie at the marinas. Going by everyone's own would leave a different gap for each player. */
export const ROOM_FLEET: BoatId = 'runabout';
/** The stranded boat a player is fetching, by player. */
export const FETCHED = 910_000;
/** A room's day lasts 24 minutes of play, starting in the morning. */
const DAWN = 9, DAY = 24 * 60;
export const hourAt = (t: number) => (DAWN + (t / PACE / DAY) * 24) % 24;

/** Where she is and how she moves: x, y, heading, speed, rate of turn, and metres a second east and north. */
export type Way = [x: number, y: number, h: number, spd: number, turn: number, vx: number, vy: number];
/** What changes now and then. All of it is said again when any of it does. */
export interface State { /** Docking: approach, docked or undock, and where. */ dock?: [phase: number, x: number, y: number]; body?: number[]; /** Seconds since her decks went under, and who did it. */ sunk?: number; by?: number; /** The player whose game is moving her, and whether her blue lights are on. */ held?: number; lit?: 1 }
/** What never changes. */
export interface Make { k: Kind; l: number; b: number; n?: string; c: number }
export type Row = [id: number, ...way: Way, state?: State | 0, make?: Make];
/** News of the world. The first of it, `all`, has everything. */
export interface News { t: number; all?: { tide: number }; v?: Row[]; gone?: number[]; /** Drawbridges: which, then as Bridges.save has them. */ b?: number[][]; sky?: Sky; bolt?: 1; /** Trees and lamp posts that players have driven over. */ fell?: Fell[] }

/** A knock that a player gave a vessel: where she was pushed, her change of speed, how hard in joules and where, and whether she stops for it. */
export type Bump = [id: number, dx: number, dy: number, px: number, py: number, j: number, x: number, y: number, halt: number];
/** A vessel that this player's game is moving. */
export type Hold = [id: number, ...way: Way, lit: number];
/** What a player's game has to say about the world, along with its own position. */
export interface Act { /** The room's clock as this game has it, so that what it holds can be carried on to now. */ t?: number; bump?: Bump[]; hold?: Hold[]; horn?: 1; /** Up on her wheels. */ dry?: 1; /** What she has just driven over. */ fell?: Fell[] }
/** A tree or lamp post that has gone over: where it stood, and which way it fell. */
export type Fell = [x: number, y: number, dx: number, dy: number];

const DOCK = ['approach', 'docked', 'undock'] as const, PARTS = ['hull', 'motors', 'steering', 'bow', 'port', 'starboard', 'stern', 'water'] as const;
export const phaseOf = (n: number) => DOCK[n], phaseNo = (p: (typeof DOCK)[number]) => DOCK.indexOf(p);
const round = (v: number, k: number) => Math.round(v * k) / k;
export const packBody = (b: Body) => PARTS.map((k) => round(b[k], k === 'water' ? 50 : 1000));
export const unpackBody = (a: readonly number[]) => Object.fromEntries(PARTS.map((k, i) => [k, a[i]])) as unknown as Body;
export const wayOf = (v: { x: number; y: number; h: number; spd: number; turn?: number; vx: number; vy: number }): Way => [round(v.x, 100), round(v.y, 100), round(v.h, 1e4), round(v.spd, 100), round(v.turn ?? 0, 1e4), round(v.vx, 1000), round(v.vy, 1000)];
/** Where she will be `t` seconds on if she carries on round the same turn. Writes x, y, heading and velocity. Both sides reckon this way, so both know when it goes wrong. */
export function reckon(w: Way, t: number, out: { x: number; y: number; h: number; vx: number; vy: number }) {
  const [x, y, h, , turn, vx, vy] = w, a = turn * t; out.h = h + a;
  if (Math.abs(a) < 1e-4) { out.x = x + vx * t; out.y = y + vy * t; out.vx = vx; out.vy = vy; return; }
  const s = Math.sin(a), c = Math.cos(a), k = 1 - c; out.x = x + (vx * s + vy * k) / turn; out.y = y + (vy * s - vx * k) / turn; out.vx = vx * c + vy * s; out.vy = vy * c - vx * s;
}

const nums = (a: unknown, n: number): a is number[] => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
const EDGE = 40_000, FAST = 60;
export const sane = (w: readonly number[]) => Math.abs(w[0]) < EDGE && Math.abs(w[1]) < EDGE && Math.abs(w[2]) < 50 && w[3] >= 0 && w[3] < FAST && Math.abs(w[4]) < 5 && Math.hypot(w[5], w[6]) < FAST;
/** The most of each that one message may carry. */
export const BUMPS = 6, HOLDS = 6, FELLS = 12;
/** Checks what a player sent. Null if it makes no sense. */
export function act(q: unknown): Act | null {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null; const { t, bump = [], hold = [], horn, dry, fell } = q as Act; if (t !== undefined && !Number.isFinite(t)) return null;
  if (!Array.isArray(bump) || !Array.isArray(hold) || bump.length > BUMPS || hold.length > HOLDS) return null;
  if (!bump.every((b) => nums(b, 9) && Math.hypot(b[1], b[2]) <= 6 && Math.hypot(b[3], b[4]) <= 20 && b[5] >= 0 && b[5] <= 5e7 && Math.abs(b[6]) < EDGE && Math.abs(b[7]) < EDGE)) return null;
  if (!hold.every((b) => nums(b, 9) && sane(b.slice(1, 8)))) return null;
  if (fell !== undefined && !(Array.isArray(fell) && fell.length <= FELLS && fell.every((b) => nums(b, 4) && Math.abs(b[0]) < EDGE && Math.abs(b[1]) < EDGE && Math.abs(Math.hypot(b[2], b[3]) - 1) < 0.1))) return null;
  return { ...(fell && { fell }), bump, hold, ...(t !== undefined && { t }), ...(horn === 1 && { horn }), ...(dry === 1 && { dry }) };
}
