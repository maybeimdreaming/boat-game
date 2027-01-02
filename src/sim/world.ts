// The static world: terrain/depth grid, structures, navaids, tidal current. No DOM, no rendering.
// Coordinates: metres, x east, y north, origin at the region centre. Headings are compass radians.

import type { Wild } from './hazards.ts';
import { Bits } from './bits.ts';
import type { Climate } from './weather.ts';
export interface Structure { k: 'pier' | 'wall' | 'ruin' | 'pylon' | 'lowbridge' | 'hulk'; r: number; h: number; c: 0 | 1; p: number[] }
export interface Navaid { k: 'red' | 'green' | 'yellow' | 'white' | 'mixed'; b: 0 | 1; x: number; y: number; n: string }
export interface Hazard { k: 'rock' | 'wreck' | 'obstruction'; x: number; y: number; r: number; awash: 0 | 1 }
/** A great bridge: its deck and towers as x, y and height. `harp` hangs from fans of straight stays, and the usual kind from a swept cable. Its piers are ordinary structures. */
export interface Bridge { n: string; w: number; deck: number[][]; towers: number[][]; k?: 'cable' | 'harp'; /** Colour of the steel. */ tint?: number }
/** A bridge that opens. `a` to `b` is the opening span only, from pier face to pier face across the channel; the fixed road and piers either side are ordinary
 *  structures ('lowbridge', 'pylon'). Leave about 45 m between the faces or the route planner finds no way through. */
export interface Drawbridge {
  n: string; a: [number, number]; b: [number, number];
  /** Width of the road, and the height under it when shut, both in metres. Anything lower than that goes under without waiting; the player needs 5.5. */ w: number; clear: number;
  /** One leaf hinged at `a`, two leaves meeting in the middle, a span that goes straight up, or one that swings aside round `a`. */ k: 'bascule' | 'double' | 'lift' | 'swing';
  /** Seconds between openings, for one that keeps a timetable, and how far into that it starts. Without `every` it opens to the horn. */ every?: number; phase?: number;
}
export interface Place { n: string; x: number; y: number; mode: 'dock' | 'anchor'; sub: string; /** Boats lying at moorings around it. */ moored?: number; /** Charges city prices. */ dear?: boolean }
/** A fixed road bridge on columns: x, y and height of the deck, repeated. The columns are in `structures`. */
export interface Span { n: string; w: number; p: number[]; /** Where another bridge forks off: x, y, the way it goes, and half the opening in the railing, repeated. */ cut?: number[] }
/** One stretch of a main road, from one junction to the next: x, y repeated, the height of the tarmac at each point, and the number of the junction at either end. Stretches with an end in common meet there.
 *  `lanes` are metres right of the middle, seen along the stretch: traffic in those above 0 runs from the first point to the last, the rest the other way. */
export interface Road { n: string; half: number; lanes: number[]; p: number[]; h?: number[]; e?: [number, number]; /** The opening span it crosses, by its place in `drawbridges`. */ gate?: number; /** Drawn by something else, as the deck of a great bridge is. */ own?: boolean }
export interface Label { n: string; x: number; y: number; k: 'land' | 'water' }
export interface TrafficRoute { k: 'ferry' | 'ship'; n: string; p: number[] }
/** So many boats of a kind, all over the place or within `at[2]` metres of a spot. */
export interface Busy { k: 'sailboat' | 'powerboat' | 'kayak' | 'whale' | 'log'; n: number; at?: [number, number, number] }
export interface Sight { k: 'lighthouse' | 'crane' | 'hut' | 'police' | 'horn' | 'clock' | 'wheel' | 'lions' | 'flags' | 'cutter'; x: number; y: number; a?: number; /** The dock it stands by, for a police station: a name from `places`. */ dock?: string }
export interface Meta {
  /** The place's name in src/places.json. */ id: string;
  /** The middle of this map in one frame shared by every place, metres east and north, in whole tiles of 640 m, so that places could one day be joined. */ at?: [number, number];
  /** Colours, plants and building styles: a cool hilly bay's, or a warm coast's. */ look?: 'bay' | 'tropic';
  /** A fog bank that hangs off the coast and pours in through a gap: where it has thinned out to nothing and where it is thick (metres east), and the middle and half width of the gap (metres north). */ fogbank?: [number, number, number, number];
  /** Size of the grid that says how much ocean swell gets in, packed after the currents. */ openW?: number; openH?: number;
  spans?: Span[]; roads?: Road[];
  name: string; w: number; h: number; dx: number; dy: number; curW: number; curH: number;
  structures: Structure[]; navaids: Navaid[]; hazards: Hazard[]; bridges: Bridge[]; places: Place[]; labels: Label[];
  routes: TrafficRoute[]; attribution: string;
  drawbridges?: Drawbridge[]; /** What the weather is usually like; weather.ts has the defaults. */ climate?: Partial<Climate>; /** How much there is to steer round besides boats, or where; hazards.ts has the usual amounts. */ wild?: Wild;
  /** Who is out on the water; traffic.ts has the usual crowd. */ busy?: Busy[]; /** Landmarks drawn from a model; render/sights.ts has them. `a` is where each faces, radians from east. */ sights?: Sight[];
}
export interface Seg { ax: number; ay: number; bx: number; by: number; r: number; s: Structure }
/** The opening span of a drawbridge as something solid, for as long as `shut` is true. bridges.ts works it. */
export interface Gate { d: Drawbridge; g: Seg; shut: boolean }

export const BOAT = { length: 12.5, beam: 4, draft: 1.1, airDraft: 5 } as const;
/** Water shallower than this is treated as blocked by the route planner. */
export const SAFE_DEPTH = BOAT.draft + 0.8;
export const MAX_CLEAR = 250;
/** Height a boat needs under a road to go beneath it, and how thick the road is. */
const UNDER = BOAT.airDraft + 0.5, DECK = 1.6;
export const CUR_SCALE = 40; // int8 units per m/s

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };

export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  const ex = px - ax - t * dx, ey = py - ay - t * dy; return Math.sqrt(ex * ex + ey * ey); // several times quicker than Math.hypot, and asked for thousands of times a second
}

/** The ship lying wrecked on a beach: `a` is where her bow points, and she lies with her middle on the spot. render/cutter.ts draws her. */
export const CUTTER = { length: 127.4, beam: 16.5 } as const;

const HASH = 50;

export class World {
  readonly meta: Meta;
  readonly z: Int16Array; // decimetres above water, row 0 = north
  readonly cur: Int8Array;
  readonly w: number; readonly h: number; readonly dx: number; readonly dy: number;
  readonly halfX: number; readonly halfY: number;
  /** Distance in metres to the nearest cell the boat cannot use (capped). 0 = blocked. */
  readonly clear: Uint8Array;
  /** 1 where a cell is connected to open water for this boat. */
  /** What a boat can get to. */ readonly reach: Bits;
  readonly segs: Seg[] = [];
  /** Not part of the clearance grid, so routes may be planned through them. */
  readonly gates: Gate[] = [];
  /** How much of the ocean's swell gets to each part of the map, 0..255, on a coarse grid. One cell of 255 where the map does not say. */
  readonly open: Uint8Array;
  private hash = new Map<number, Seg[]>();

  /** `done` holds the clearance and reach grids when a worker has already worked them out. */
  constructor(meta: Meta, z: Int16Array, cur: Int8Array, done?: { clear: Uint8Array; reach: Uint8Array | Bits }, open?: Uint8Array) {
    this.meta = meta; this.z = z; this.cur = cur; this.open = open ?? Uint8Array.of(255);
    this.w = meta.w; this.h = meta.h; this.dx = meta.dx; this.dy = meta.dy;
    this.halfX = (this.w * this.dx) / 2; this.halfY = (this.h * this.dy) / 2;
    for (const s of meta.structures) {
      const n = s.p.length / 2;
      for (let i = 0; i < (s.c ? n : n - 1); i++) {
        const j = (i + 1) % n;
        this.addSeg({ ax: s.p[2 * i], ay: s.p[2 * i + 1], bx: s.p[2 * j], by: s.p[2 * j + 1], r: s.r, s });
      }
    }
    for (const d of meta.drawbridges ?? []) this.gates.push({ d, shut: true, g: { ax: d.a[0], ay: d.a[1], bx: d.b[0], by: d.b[1], r: d.w / 2, s: { k: 'lowbridge', r: d.w / 2, h: d.clear + 1.2, c: 0, p: [...d.a, ...d.b] } } });
    // The pier at each end of the span, standing just clear of the opening.
    for (const { d } of this.gates) { const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) || 1, tx = (d.b[0] - d.a[0]) / L, ty = (d.b[1] - d.a[1]) / L, w = d.w / 2; for (const [[x, y], k] of [[d.a, -1], [d.b, 1]] as const) { const cx = x + tx * k * 2.4, cy = y + ty * k * 2.4, p = [cx + ty * w, cy - tx * w, cx - ty * w, cy + tx * w]; this.addSeg({ ax: p[0], ay: p[1], bx: p[2], by: p[3], r: 1.8, s: { k: 'pylon', r: 1.8, h: d.clear, c: 0, p } }); } }
    this.lowDecks(); this.hulks();
    this.clear = done?.clear ?? this.buildClearance();
    this.reach = done?.reach ? (done.reach instanceof Bits ? done.reach : new Bits(done.reach)) : this.buildReach();
  }

  /** A fixed road too low to pass under is as solid as a wall, all the way along to where it climbs high enough or meets an opening span. */
  private lowDecks() {
    for (const { p, w } of this.meta.spans ?? []) {
      const r = w / 2; for (let i = 0; i + 5 < p.length; i += 3) {
        const low = Math.min(p[i + 2], p[i + 5]) - DECK; if (low >= UNDER) continue; let [ax, ay, bx, by] = [p[i], p[i + 1], p[i + 3], p[i + 4]]; const L = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / L, ty = (by - ay) / L;
        // Its rounded end would reach into the gap where a drawbridge opens, so it stops short there. The pier covers the rest.
        const open = (x: number, y: number) => this.gates.some(({ d }) => Math.hypot(d.a[0] - x, d.a[1] - y) < 2 || Math.hypot(d.b[0] - x, d.b[1] - y) < 2), back = Math.min(r, L); if (open(ax, ay)) { ax += tx * back; ay += ty * back; } if (open(bx, by)) { bx -= tx * back; by -= ty * back; }
        this.addSeg({ ax, ay, bx, by, r, s: { k: 'lowbridge', r, h: low, c: 0, p: [ax, ay, bx, by] } });
      }
    }
  }

  /** A wrecked ship is as solid as a sea wall: her body, and a narrower stretch for the bow. */
  private hulks() {
    for (const s of this.meta.sights ?? []) {
      if (s.k !== 'cutter') continue; const c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0), half = CUTTER.length / 2;
      for (const [a, b, r] of [[-half + 8, half * 0.4, CUTTER.beam / 2], [half * 0.4, half - 4, CUTTER.beam / 4]]) { const p = [s.x + c * a, s.y + q * a, s.x + c * b, s.y + q * b]; this.addSeg({ ax: p[0], ay: p[1], bx: p[2], by: p[3], r, s: { k: 'hulk', r, h: 12, c: 0, p } }); }
    }
  }

  private addSeg(g: Seg) {
    this.segs.push(g);
    const x0 = Math.floor((Math.min(g.ax, g.bx) - g.r) / HASH), x1 = Math.floor((Math.max(g.ax, g.bx) + g.r) / HASH);
    const y0 = Math.floor((Math.min(g.ay, g.by) - g.r) / HASH), y1 = Math.floor((Math.max(g.ay, g.by) + g.r) / HASH);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = (y + 5000) * 10000 + x + 5000;
      const a = this.hash.get(k); if (a) a.push(g); else this.hash.set(k, [g]);
    }
  }

  /** Structure segments near a point, possibly with duplicates. `rad` should stay small. */
  *near(x: number, y: number, rad: number): Generator<Seg> {
    const x0 = Math.floor((x - rad) / HASH), x1 = Math.floor((x + rad) / HASH);
    const y0 = Math.floor((y - rad) / HASH), y1 = Math.floor((y + rad) / HASH);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const a = this.hash.get((j + 5000) * 10000 + i + 5000);
      if (a) yield* a;
    }
    for (const { g, shut } of this.gates) if (shut && segDist(x, y, g.ax, g.ay, g.bx, g.by) - g.r < rad) yield g;
  }

  /** Metres from a point to the nearest structure surface, up to `rad`. */
  structDist(x: number, y: number, rad = 25): number {
    let m = rad;
    const x0 = Math.floor((x - rad) / HASH), x1 = Math.floor((x + rad) / HASH);
    const y0 = Math.floor((y - rad) / HASH), y1 = Math.floor((y + rad) / HASH);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const a = this.hash.get((j + 5000) * 10000 + i + 5000);
      if (a) for (let k = 0; k < a.length; k++) { const g = a[k]; m = Math.min(m, segDist(x, y, g.ax, g.ay, g.bx, g.by) - g.r); }
    }
    for (let k = 0; k < this.gates.length; k++) { const q = this.gates[k]; if (q.shut) { const g = q.g; m = Math.min(m, segDist(x, y, g.ax, g.ay, g.bx, g.by) - g.r); } }
    return m;
  }

  col(x: number) { return Math.floor((x + this.halfX) / this.dx); }
  row(y: number) { return Math.floor((this.halfY - y) / this.dy); }
  cx(c: number) { return (c + 0.5) * this.dx - this.halfX; }
  cy(r: number) { return this.halfY - (r + 0.5) * this.dy; }
  inside(x: number, y: number) { return Math.abs(x) < this.halfX - 1 && Math.abs(y) < this.halfY - 1; }

  /** Ground height in metres relative to the water surface (negative = depth). */
  height(x: number, y: number): number {
    const fx = clamp((x + this.halfX) / this.dx - 0.5, 0, this.w - 1.001);
    const fy = clamp((this.halfY - y) / this.dy - 0.5, 0, this.h - 1.001);
    const c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, i = r * this.w + c, z = this.z;
    return ((z[i] * (1 - u) + z[i + 1] * u) * (1 - v) + (z[i + this.w] * (1 - u) + z[i + this.w + 1] * u) * v) / 10;
  }
  /** The same as it is drawn: two flat triangles between four points of the map, not a curve. This is what wheels stand on. */
  facet(x: number, y: number): number {
    const fx = clamp((x + this.halfX) / this.dx - 0.5, 0, this.w - 2), fy = clamp((this.halfY - y) / this.dy - 0.5, 0, this.h - 2), c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, i = r * this.w + c, z = this.z, b = z[i + 1], d = z[i + this.w], e = z[i + this.w + 1];
    return (u + v < 1 ? z[i] + u * (b - z[i]) + v * (d - z[i]) : e + (1 - u) * (d - e) + (1 - v) * (b - e)) / 10;
  }
  depth(x: number, y: number) { return -this.height(x, y); }
  clearance(x: number, y: number) {
    const c = this.col(x), r = this.row(y);
    return !(c >= 0 && r >= 0 && c < this.w && r < this.h) ? 0 : this.clear[r * this.w + c];
  }
  /** 0.1 in the inner harbours to 1 in open water: how much of the sea reaches this spot. */
  shelter(x: number, y: number): number {
    const fx = clamp((x + this.halfX) / this.dx - 0.5, 0, this.w - 1.001), fy = clamp((this.halfY - y) / this.dy - 0.5, 0, this.h - 1.001), c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, i = r * this.w + c, k = this.clear;
    const m = (k[i] * (1 - u) + k[i + 1] * u) * (1 - v) + (k[i + this.w] * (1 - u) + k[i + this.w + 1] * u) * v; return (0.1 + 0.9 * clamp((m - 15) / 215, 0, 1)) * this.exposed(x, y);
  }
  /** 1 on the open sea and wherever the map says nothing, less in waters the swell hardly reaches. */
  exposed(x: number, y: number): number {
    const { openW: W = 1, openH: H = 1 } = this.meta, a = this.open; if (a.length < 2) return 1; const fx = clamp(((x + this.halfX) / (2 * this.halfX)) * W - 0.5, 0, W - 1.001), fy = clamp(((this.halfY - y) / (2 * this.halfY)) * H - 0.5, 0, H - 1.001), c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, i = r * W + c;
    return ((a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + W] * (1 - u) + a[i + W + 1] * u) * v) / 255;
  }
  reachable(x: number, y: number) {
    const c = this.col(x), r = this.row(y);
    return c >= 0 && r >= 0 && c < this.w && r < this.h && this.reach.has(r * this.w + c);
  }

  /** Peak-ebb current at a point, m/s [east, north]. Multiply by the tide phase. */
  peakCurrent(x: number, y: number): [number, number] {
    const { curW: W, curH: H } = this.meta;
    const fx = clamp(((x + this.halfX) / (2 * this.halfX)) * W - 0.5, 0, W - 1.001);
    const fy = clamp(((this.halfY - y) / (2 * this.halfY)) * H - 0.5, 0, H - 1.001);
    const c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, a = this.cur;
    const f = (o: number) => {
      const i = (r * W + c) * 2 + o;
      return ((a[i] * (1 - u) + a[i + 2] * u) * (1 - v) + (a[i + W * 2] * (1 - u) + a[i + W * 2 + 2] * u) * v) / CUR_SCALE;
    };
    return [f(0), f(1)];
  }

  private buildClearance(): Uint8Array {
    const { w, h, z } = this, n = w * h;
    const d = new Uint16Array(n), INF = 60000, lim = -SAFE_DEPTH * 10;
    for (let i = 0; i < n; i++) d[i] = z[i] > lim ? 0 : INF;
    for (let x = 0; x < w; x++) d[x] = d[(h - 1) * w + x] = 0;
    for (let y = 0; y < h; y++) d[y * w] = d[y * w + w - 1] = 0;
    const disc = (x: number, y: number, r: number) => {
      for (let j = this.row(y + r); j <= this.row(y - r); j++) for (let i = this.col(x - r); i <= this.col(x + r); i++) {
        if (i < 0 || j < 0 || i >= w || j >= h) continue;
        if (Math.hypot(this.cx(i) - x, this.cy(j) - y) <= r) d[j * w + i] = 0;
      }
    };
    for (const g of this.segs) {
      const L = Math.hypot(g.bx - g.ax, g.by - g.ay), m = Math.max(1, Math.ceil(L / 5));
      for (let k = 0; k <= m; k++) disc(g.ax + ((g.bx - g.ax) * k) / m, g.ay + ((g.by - g.ay) * k) / m, g.r + 7);
    }
    for (const q of this.meta.hazards) disc(q.x, q.y, q.r + 7);
    for (const q of this.meta.navaids) disc(q.x, q.y, 9);
    // Two-pass chamfer distance transform, in tenths of a cell.
    const A = 10, B = 14;
    for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      const v = d[i]; if (!v) continue;
      d[i] = Math.min(v, d[i - 1] + A, d[i - w] + A, d[i - w - 1] + B, d[i - w + 1] + B);
    }
    for (let y = h - 2; y > 0; y--) for (let x = w - 2, i = y * w + w - 2; x > 0; x--, i--) {
      const v = d[i]; if (!v) continue;
      d[i] = Math.min(v, d[i + 1] + A, d[i + w] + A, d[i + w + 1] + B, d[i + w - 1] + B);
    }
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.min(MAX_CLEAR, d[i]); // a cell is ~10 m, so tenths of a cell = metres
    return out;
  }

  private buildReach(): Bits {
    const { w, h, clear } = this, out = new Bits(w * h); let q = new Int32Array(1 << 16); // goes round and round: only the edge of what has been reached is in it, never the whole map
    // Seed from the most open cell near the middle of the map.
    let s = 0, best = -1;
    for (let r = h * 0.4 | 0; r < h * 0.6; r += 5) for (let c = w * 0.4 | 0; c < w * 0.65; c += 5) {
      const i = r * w + c; if (clear[i] > best) { best = clear[i]; s = i; }
    }
    let a = 0, n = 0, full = q.length; const add = (j: number) => {
      if (clear[j] < 10 || out.has(j)) return; out.add(j);
      if (n === full) { const more = new Int32Array(full * 2); more.set(q.subarray(a)); more.set(q.subarray(0, a), full - a); q = more; a = 0; full *= 2; }
      q[(a + n++) & (full - 1)] = j;
    };
    out.add(s); q[n++] = s;
    while (n) { const i = q[a]; a = (a + 1) & (full - 1); n--; add(i - 1); add(i + 1); add(i - w); add(i + w); }
    return out;
  }
}

/** Splits the packed binary (see tools/kit/place.ts) back into its grids. */
export function unpack(meta: Meta, raw: Uint8Array): World {
  const { w, h, curW, curH } = meta, n = w * h, z = new Int16Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0, p = 0; x < w; x++, i++) {
    p = (p + (raw[i] | (raw[n + i] << 8))) << 16 >> 16; z[i] = p;
  }
  const at = 2 * n + curW * curH * 2, open = meta.openW && meta.openH ? raw.slice(at, at + meta.openW * meta.openH) : undefined;
  return new World(meta, z, new Int8Array(raw.buffer, raw.byteOffset + 2 * n, curW * curH * 2), undefined, open);
}

/** Unpacks a gzip file. Its last four bytes say how big it gets, so the room is taken once and not grown into, which needs double. */
export async function gunzip(buf: ArrayBuffer): Promise<Uint8Array<ArrayBuffer>> {
  const rd = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), says = buf.byteLength < 18 ? 0 : new DataView(buf).getUint32(buf.byteLength - 4, true); let out = new Uint8Array(Math.min(says, buf.byteLength * 1040 /* more than gzip can manage, so the file is not one */)), n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; if (n + value.length > out.length) { const more = new Uint8Array(Math.max(out.length * 2, n + value.length)); more.set(out); out = more; } out.set(value, n); n += value.length; }
  return n === out.length ? out : out.slice(0, n);
}
