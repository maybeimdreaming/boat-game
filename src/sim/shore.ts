// The land as somewhere to drive: how high the ground is, which roads, bridges and piers are above it, and which buildings are in
// the way. Also how the boat moves once she is up on wheels. No page and no drawing here, so tests can run it.
import type { BoatSpec } from './boats.ts';
import type { Shape, Touch } from './contact.ts';
import type { Boat, Controls } from './physics.ts';
import { clamp, segDist } from './world.ts';
import type { World } from './world.ts';
import { decks, legs, standing } from './fixtures.ts';
import type { Deck } from './fixtures.ts';
import type { Streets } from './city.ts';
import { Roads } from './roadpilot.ts';
import type { OnRoad } from './roadpilot.ts';

/** The buildings of a place, as `unpackCity` in render/real/land.ts reads them. */
export interface Town { n: number; x: Int16Array; y: Int16Array; w: Uint8Array; l: Uint8Array; a: Uint8Array; h: Uint8Array; polys: Int16Array; /** Steps per metre. */ k: number }
/** Something standing on the land: its outline, clockwise from above, and how high it goes. */
export interface Block { p: Shape; x: number; y: number; r: number; base: number; top: number; what: string }
/** A tree, a palm or a lamp post. It goes over when she drives into it. */
export interface Stem { x: number; y: number; base: number; /** Round the trunk. */ r: number; h: number; what: string; /** Which way it fell, once it has. */ fell: [number, number] | null }
export interface Ground { z: number; /** On a road, a bridge or a pier, and not on grass or sand. */ paved: boolean }

/** The tallest step her wheels will climb, in metres. */
export const STEP = 1.3;
/** Tarmac lies this far above the heights on the map, as it is drawn. */
const TAR = 0.14, CELL = 50, key = (i: number, j: number) => (j + 5000) * 10000 + i + 5000;
/** How far the waterline is above the ground when she stands on her wheels. */
export const rideOf = (s: BoatSpec) => s.draft + 0.5;

/** From the top of a bridge's deck to its underside. */
const THICK = 1.6;
/** How high a railing is, and half the width of a tyre. */
const RAIL = 0.95, TYRE = 0.2;
/** How far along a stretch of deck a point is, 0 to 1, how far to the right of its middle, and which way right is. */
const along = (d: Deck, x: number, y: number): [number, number, number, number] => { const dx = d.bx - d.ax, dy = d.by - d.ay, L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L; return [((x - d.ax) * dx + (y - d.ay) * dy) / (L * L), (x - d.ax) * nx + (y - d.ay) * ny, nx, ny]; };
/** The same, going round the outside of the corner where a stretch meets the next. */
const across = (d: Deck, x: number, y: number): [number, number, number, number] => { const a = along(d, x, y); if (a[0] <= 1 || !d.next || along(d.next, x, y)[0] >= 0) return a; const dx = x - d.bx, dy = y - d.by, r = Math.hypot(dx, dy) || 1, s = a[1] < 0 ? -1 : 1; return [1, r * s, (dx / r) * s, (dy / r) * s]; };

const area = (p: Shape) => { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
const clockwise = (p: Shape): Shape => { if (area(p) <= 0) return p; const q: Shape = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
const within = (p: Shape, x: number, y: number) => { for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; if ((p[j] - p[i]) * (y - p[i + 1]) - (p[j + 1] - p[i + 1]) * (x - p[i]) > 0) return false; } return true; };

export class Shore {
  readonly world: World; readonly blocks: Block[] = []; private grid = new Map<number, Block[]>(); private roads = new Map<number, [road: number, i: number][]>(); private decks = new Map<number, Deck[]>();
  /** Trees and posts within `rad` of a point. Only whoever draws them knows where they stand, so that is where this comes from. */ stems: ((x: number, y: number, rad: number) => Stem[]) | null = null;
  /** The cars about just now, from whoever moves them. */ cars: (() => readonly OnRoad[]) | null = null; /** Asks one of them to pull over to a spot, or to be gone if there is no room. */ aside: ((c: OnRoad, to: [number, number] | null) => void) | null = null; private net: Roads | null = null;
  /** The roads, and the small streets where they are known, as something to find a way along. */ get roadmap(): Roads { return (this.net ??= new Roads(this.world, this.small)); }
  /** Whether an opening span is shut to boats, so that a car may set out over it. */ readonly shut: (gate: number) => boolean; /** Whether its deck is still down, for whoever is on it. */ private flat: (gate: number) => boolean; /** Small streets, which the map's own list of roads leaves out. */ streets: ((x: number, y: number) => boolean) | null = null; /** How high the ground under them is, where it comes up to meet a main road. */ bank: ((x: number, y: number, g: number) => number) | null = null;
  private small: Streets | null = null; /** Gives the self-driving the small streets as well. */ set lanes(s: Streets | null) { this.small = s; this.net = null; }
  constructor(world: World, town: Town | null = null, shut: (gate: number) => boolean = () => true, flat = shut) {
    this.world = world; this.shut = shut; this.flat = flat;
    (world.meta.roads ?? []).forEach((r, n) => { for (let i = 0; i + 3 < r.p.length; i += 2) this.cells(Math.min(r.p[i], r.p[i + 2]) - r.half, Math.min(r.p[i + 1], r.p[i + 3]) - r.half, Math.max(r.p[i], r.p[i + 2]) + r.half, Math.max(r.p[i + 1], r.p[i + 3]) + r.half, (k) => { const l = this.roads.get(k); if (l) l.push([n, i / 2]); else this.roads.set(k, [[n, i / 2]]); }); });
    if (town) this.town(town);
    for (const s of world.meta.sights ?? []) for (const q of standing(s)) this.add(q.p, q.h, q.what); for (const q of legs(world)) this.add(q.p, q.top, 'a bridge tower');
    for (const d of decks(world)) this.cells(Math.min(d.ax, d.bx) - d.half - 2, Math.min(d.ay, d.by) - d.half - 2, Math.max(d.ax, d.bx) + d.half + 2, Math.max(d.ay, d.by) + d.half + 2, (k) => { const l = this.decks.get(k); if (l) l.push(d); else this.decks.set(k, [d]); });
  }
  private cells(x0: number, y0: number, x1: number, y1: number, f: (k: number) => void) { for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) f(key(i, j)); }
  /** Reads the same buildings the shore is drawn from. */
  private town(c: Town) {
    for (let i = 0; i < c.n; i++) this.box(c.x[i] / c.k, c.y[i] / c.k, c.w[i] / 2, c.l[i] / 2, (c.a[i] / 255) * Math.PI, c.h[i] / 2);
    for (let i = 0; i < c.polys.length; ) { const n = c.polys[i++], h = c.polys[i++] / 10, p: Shape = []; for (let k = 0; k < n; k++, i += 2) p.push(c.polys[i] / c.k, c.polys[i + 1] / c.k); this.add(p, h, 'a building'); }
  }
  /** Something square-cornered: `w` across, `l` along, turned `a` radians from east. */
  box(x: number, y: number, w: number, l: number, a: number, h: number, what = 'a building') {
    const c = Math.cos(a), s = Math.sin(a), p: Shape = []; for (const [u, v] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) p.push(x + (c * w * u + s * l * v) / 2, y + (s * w * u - c * l * v) / 2); this.add(p, h, what);
  }
  /** Any outline with no dents in it, standing on the ground. */
  add(p: Shape, h: number, what: string) {
    if (p.length < 6) return; let x = 0, y = 0; const n = p.length / 2; for (let i = 0; i < p.length; i += 2) { x += p[i] / n; y += p[i + 1] / n; } let r = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < p.length; i += 2) { r = Math.max(r, Math.hypot(p[i] - x, p[i + 1] - y)); x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const base = Math.max(0, this.world.height(x, y)), b: Block = { p: clockwise(p), x, y, r, base, top: base + h, what }; this.blocks.push(b); this.cells(x0, y0, x1, y1, (k) => { const l = this.grid.get(k); if (l) l.push(b); else this.grid.set(k, [b]); });
  }
  /** Whatever stands within `rad` of a point. */
  near(x: number, y: number, rad: number): Set<Block> { const out = new Set<Block>(); this.cells(x - rad, y - rad, x + rad, y + rad, (k) => { for (const b of this.grid.get(k) ?? []) if (Math.hypot(b.x - x, b.y - y) < b.r + rad) out.add(b); }); return out; }
  /** The building a point is inside, if any. */
  inside(x: number, y: number, z: number): Block | null { for (const b of this.grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []) if (z < b.top && Math.hypot(b.x - x, b.y - y) <= b.r && within(b.p, x, y)) return b; return null; }

  /** What a wheel at height `z` stands on: the ground, or a road, bridge or pier no more than a step above it. A bridge overhead is not underfoot. */
  ground(x: number, y: number, z: number): Ground {
    const w = this.world, g: Ground = { z: w.facet(x, y), paved: false }, up = (h: number) => { if (h >= g.z - 0.25 && h <= z + STEP) { g.z = Math.max(g.z, h); g.paved = true; } };
    let close = Infinity, road = NaN; // the nearest piece of road counts: the rounded end of the next one up a hill is no step
    for (const [n, i] of this.roads.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []) {
      const r = w.meta.roads![n], ax = r.p[2 * i], ay = r.p[2 * i + 1], dx = r.p[2 * i + 2] - ax, dy = r.p[2 * i + 3] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = Math.hypot(x - ax - dx * t, y - ay - dy * t); if (d > r.half + 0.5 || d >= close || (r.gate !== undefined && !this.flat(r.gate))) continue; const a = r.h?.[i] ?? 2, h = a + ((r.h?.[i + 1] ?? 2) - a) * t + TAR; if (h >= g.z - 0.25 && h <= z + STEP) { close = d; road = h; }
    } if (close < Infinity) up(road);
    for (const d of this.decks.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []) { if (d.gate !== undefined && !this.flat(d.gate)) continue; const [t, o] = across(d, x, y); if (t >= 0 && t <= 1 && Math.abs(o) < d.half + (d.then - d.half) * t) up(d.ah + (d.bh - d.ah) * t + TAR); }
    for (const s of w.near(x, y, 0.1)) if ((s.s.k === 'pier' || s.s.k === 'wall') && segDist(x, y, s.ax, s.ay, s.bx, s.by) < s.r) up(s.s.h);
    if (!g.paved && this.streets?.(x, y)) { g.paved = true; g.z = (this.bank?.(x, y, g.z) ?? g.z) + TAR; } return g;
  }
  /** The railing of a bridge that a wheel at (x, y), `z` high, has run into, with the middle of the boat at (mx, my): how far in, and the way back out. */
  rail(x: number, y: number, z: number, mx: number, my: number): Touch | null {
    let hit: Touch | null = null; for (const d of this.decks.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []) {
      if (d.gate !== undefined && !this.flat(d.gate)) continue; const [t, o, nx, ny] = across(d, x, y); if (t < 0 || t > 1) continue; const h = d.ah + (d.bh - d.ah) * t, half = d.half + (d.then - d.half) * t; if (z < h - 0.8 || z > h + RAIL) continue; const side = o < 0 ? -1 : 1, m = along(d, mx, my)[1] * side; if (d.open & (side < 0 ? 1 : 2)) continue;
      // Whichever side of the railing the middle of her is on, that is where the wheel belongs.
      const deep = m < half ? Math.abs(o) + TYRE - half : half + 0.4 + TYRE - Math.abs(o), way = m < half ? -side : side; if (deep > 0 && deep < 2 && (!hit || -deep < hit.gap)) hit = { gap: -deep, nx: nx * way, ny: ny * way, x, y };
    } return hit;
  }
  /** The bridge deck in the way of something that reaches from `lo` to `hi` at a point, if there is one: its top, its underside, and the way out to the side that (mx, my) is on. */
  overhead(x: number, y: number, lo: number, hi: number, mx: number, my: number): { top: number; under: number; nx: number; ny: number } | null {
    for (const d of this.decks.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []) { if (d.gate !== undefined && !this.flat(d.gate)) continue; const [t, o, nx, ny] = across(d, x, y); if (t < 0 || t > 1 || Math.abs(o) > d.half + (d.then - d.half) * t + 0.4) continue; const top = d.ah + (d.bh - d.ah) * t + TAR, under = top - THICK; if (under >= hi || top <= lo) continue; const side = along(d, mx, my)[1] < 0 ? -1 : 1; return { top, under, nx: nx * side, ny: ny * side }; } return null;
  }
  /** How much of the way from one point to another is clear of buildings, 0 to 1. Points are east, north, up. */
  sight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 1.2)); for (let i = 1; i <= n; i++) { const t = i / n; if (this.inside(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return Math.max(0, (i - 1.5) / n); } return 1;
  }
}

/** What her wheels are doing, for whoever draws them. */
export interface Wheels { /** They have the boat's weight, or she is in the air. */ on: boolean; /** 0 stowed, 1 down. */ down: number; /** How far they have rolled, in metres. */ rolled: number; steer: number; /** How far each is from where it sits at rest: front left, front right, back left, back right. */ give: [number, number, number, number]; /** Off the ground altogether. */ air: boolean; paved: boolean }
export const stowed = (): Wheels => ({ on: false, down: 0, rolled: 0, steer: 0, give: [0, 0, 0, 0], air: false, paved: false });
/** Where they are: metres to starboard and ahead of the middle. */
export const wheelAt = (s: BoatSpec): [number, number][] => { const a = s.beam / 2 + 0.05, f = s.length * 0.33; return [[-a, f], [a, f], [-a, -f], [a, -f]]; };
const ROAD = 24, ROUGH = 15, BACK = 5;

/** Finds what is under each wheel. True if any of them is on something, or she is up in the air. */
export function feel(b: Boat, s: BoatSpec, land: Shore, out: { z: number[]; paved: number }): boolean {
  const sh = Math.sin(b.h), ch = Math.cos(b.h), ride = rideOf(s), mid = land.ground(b.x, b.y, b.heave - ride); let most = -Infinity; out.paved = 0;
  wheelAt(s).forEach(([a, f], i) => { const g = land.ground(b.x + sh * f + ch * a, b.y + ch * f - sh * a, b.heave + b.pitch * f - b.roll * a - ride); if (mid.paved && mid.z > 1 && mid.z - g.z > 1.5) g.z = mid.z; /* over the edge of a deck, but the middle of her is still on it: the other wheels hold her up */ out.z[i] = g.z + ride; if (g.paved) out.paved++; most = Math.max(most, g.z + ride); });
  return most > 0 || b.heave > 0.8;
}
/** Is anything she can reach here within a couple of metres of her wheels? They come down a little early. */
export const shallow = (b: Boat, s: BoatSpec, w: World) => { const sh = Math.sin(b.h), ch = Math.cos(b.h), L = s.length * 1.2; return [0, L].some((d) => w.height(b.x + sh * d, b.y + ch * d) > -rideOf(s) - 0.3); };

/** One step on wheels. `z` is what `feel` found. Returns how hard she came down, in m/s. */
export function roll(b: Boat, c: Controls, s: BoatSpec, z: number[], paved: number, W: Wheels, dt: number): number {
  const slew = (v: number, to: number, rate: number) => v + clamp(to - v, -rate, rate);
  b.throttle = slew(b.throttle, clamp(c.throttle, -0.6, 1), 2 * dt); b.rudder = slew(b.rudder, clamp(c.rudder, -1, 1), 3 * dt); b.sway = b.yaw = 0;
  // Up and down. A wheel with no ground under it is held up by the water, if she gets that low.
  const q = z.map((v) => Math.max(v, 0)), [[a, f]] = wheelAt(s).map(([u, v]) => [-u, v]), mean = (q[0] + q[1] + q[2] + q[3]) / 4, steep = (q[0] + q[1] - q[2] - q[3]) / (4 * f), tip = clamp(steep, -0.7, 0.7), lean = clamp((q[0] + q[2] - q[1] - q[3]) / (4 * a), -0.45, 0.45), rate = 1 - Math.exp(-dt * 11);
  let thump = 0; const over = b.heave - mean; W.air = over > 0.35;
  if (over > 0.06) { b.heaveV -= 9.81 * dt; b.heave += b.heaveV * dt; if (b.heave < mean) { thump = Math.max(0, (b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h)) * steep - b.heaveV - 1.5); b.heave = mean; b.heaveV *= -0.12; } }
  else { const was = b.heave; b.heave += (mean - b.heave) * (1 - Math.exp(-dt * 16)); b.heave = Math.max(b.heave, mean - 0.3); b.heaveV = clamp((b.heave - was) / dt, -12, 7); }
  if (!W.air) { b.pitch += (tip - b.pitch) * rate; b.roll += (lean - b.roll) * rate; } else { b.pitch += (clamp(b.heaveV * 0.02, -0.4, 0.2) - b.pitch) * dt; b.roll *= 1 - dt * 0.6; }
  b.pitchV = b.rollV = b.slam = b.uWas = b.ax = 0; b.wet.fill(0);
  // Along and across. All four wheels steer, so she gets round a street corner, and she can turn on the spot.
  const sh = Math.sin(b.h), ch = Math.cos(b.h); let u = b.vx * sh + b.vy * ch, v = b.vx * ch - b.vy * sh; const t = b.throttle, top = paved > 1 ? ROAD : ROUGH;
  if (!W.air) {
    const brake = (t < 0 && u > 0.3) || (t > 0 && u < -0.3), pull = brake ? Math.sign(t) * 9 * Math.min(1, Math.abs(t) / 0.6) : t > 0 ? t * 7 * Math.max(0, 1 - u / top) : (t / 0.6) * 4 * Math.max(0, 1 + u / BACK), drag = 0.35 + 0.012 * Math.abs(u) + (u > top ? 2 : 0);
    const hill = -9.81 * Math.sin(b.pitch) * 0.6, still = Math.abs(t) < 0.03 && Math.abs(u) < 0.6; u += (pull + (still ? 0 : hill)) * dt; const stop = (still ? 6 : Math.abs(t) < 0.03 ? drag + 3.2 /* lets go, and the motors brake her */ : drag) * dt; u = Math.abs(u) <= stop && Math.abs(t) < 0.03 ? 0 : u - Math.sign(u) * stop;
    if (steep * u > 0 && Math.abs(steep) > 0.6) u -= Math.sign(u) * Math.min(Math.abs(u), (18 + 50 * (Math.abs(steep) - 0.6)) * dt); // too steep to climb
    v *= Math.exp(-dt * (paved > 1 ? 9 : 4.5)); const bend = (u * Math.tan(0.5 * b.rudder) * 2) / (s.length * 0.66), grip = 7 / Math.max(1, Math.abs(u)), spot = b.rudder * 0.6 * clamp(1 - Math.abs(u) / 2.5, 0, 1) * (u < -0.2 ? -1 : 1); b.r += (clamp(bend, -grip, grip) + spot - b.r) * (1 - Math.exp(-dt * 7));
  }
  b.vx = u * sh + v * ch; b.vy = u * ch - v * sh; b.x += b.vx * dt; b.y += b.vy * dt; b.h = (b.h + b.r * dt + 2 * Math.PI) % (2 * Math.PI);
  W.rolled += u * dt; W.steer = b.rudder * 0.5; W.paved = paved > 1; wheelAt(s).forEach(([p, d], i) => { W.give[i] = clamp(z[i] - (b.heave + b.pitch * d - b.roll * p), -0.45, 0.45); });
  return thump;
}
