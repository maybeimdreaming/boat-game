// What can be heard from where the boat is: the weather, how much town and greenery there is ashore, roads, bridges, landmarks, other boats
// and animals, each with how loud it is and which side it is on. ui/soundscape.ts turns this into sound. Nothing here makes a noise or touches
// the page, so tests can run it.
import type { Sim } from './sim.ts';
import type { Kind } from './traffic.ts';
import { stations } from './stations.ts';
import { clamp, segDist } from './world.ts';
import type { World } from './world.ts';

/** Something at a distance. `near` is 0 to 1, `pan` -1 to port and 1 to starboard. */
export interface Afar { near: number; pan: number }
export type SpotKind = 'buoy' | 'foghorn' | 'lions' | 'wheel' | 'clock' | 'crane' | 'flags' | 'whale' | 'drawbell' | 'drawspan';
export interface Spot extends Afar { k: SpotKind; /** The same number for the same thing every time. */ id: number }
/** Another boat with an engine. */
export interface Engine extends Afar { id: number; kind: Kind; /** 0 to 1, how hard she is working. */ push: number }
export interface Heard {
  /** Wind over the deck in m/s, her own way through the air included, and the side it comes from. */ wind: number; windPan: number; /** The wind itself, as somebody standing still would feel it. */ blow: number;
  rain: number; fog: number; squall: number; /** The side the nearest squall is on, for its thunder. */ stormPan: number;
  /** 1 under a marina's roof, where rain drums overhead. */ roof: number; /** 1 at the helm, with the cabin round you. */ inside: number;
  /** Height of the waves here, and how fast she is going, in m/s. */ sea: number; speed: number; tied: boolean; /** On her wheels, with no water along the hull. */ ashore?: boolean;
  /** Waves breaking on a shore. */ surf: Afar;
  /** Buildings, big roads, and a road deck right overhead. */ town: Afar; road: Afar; over: number;
  /** Trees, parks and marsh ashore. */ green: Afar; /** Any shore or dock close enough for gulls. */ shore: Afar;
  /** Masts with loose lines to rattle. */ masts: Afar;
  /** 0 to 24, and daylight 0 to 1. */ hour: number; day: number;
  warm: boolean; lakes: boolean;
  spots: Spot[]; engines: Engine[]; /** The nearest big ship under way, for her horn. */ ship: (Afar & { id: number }) | null;
}

/** The buildings and land cover of a place, as render/real/land.ts unpacks them. */
export interface Town { n: number; x: Int16Array; y: Int16Array; w: Uint8Array; l: Uint8Array; h: Uint8Array; k: number; cover: Uint8Array; cw: number; ch: number }

const CELL = 250, ROADS = 400, STEP = 40;
/** How far off each kind of engine can be made out, in metres. */
const CARRY: Partial<Record<Kind, number>> = { ship: 1100, ferry: 750, tug: 700, dredger: 800, powerboat: 380, patrol: 450, jetski: 480 };
/** How far off each landmark can be. */
const REACH = { lions: 750, wheel: 900, clock: 2400, crane: 1300, flags: 260, foghorn: 7000, buoy: 520, whale: 320, drawbell: 750, drawspan: 550 } as const;
export const QUIET: Heard = { wind: 0, windPan: 0, blow: 0, rain: 0, fog: 0, squall: 0, stormPan: 0, roof: 0, inside: 0, sea: 0, speed: 0, tied: false, surf: { near: 0, pan: 0 }, town: { near: 0, pan: 0 }, road: { near: 0, pan: 0 }, over: 0, green: { near: 0, pan: 0 }, shore: { near: 0, pan: 0 }, masts: { near: 0, pan: 0 }, hour: 12, day: 1, warm: false, lakes: false, spots: [], engines: [], ship: null };

/** 1 close by, falling away smoothly to nothing at `far`. */
export const fade = (d: number, far: number) => { const t = clamp(1 - d / far, 0, 1); return t * t; };

/** Adds up things all round into one loudness and one direction. */
class Around {
  sum = 0; private e = 0; private n = 0;
  add(dx: number, dy: number, v: number) { const d = Math.hypot(dx, dy) || 1; this.sum += v; this.e += (dx / d) * v; this.n += (dy / d) * v; }
  /** East and north shares, 0 when it is the same all round. */
  way(): [number, number] { return this.sum > 0 ? [this.e / this.sum, this.n / this.sum] : [0, 0]; }
}
interface Slow { surf: number; surfWay: [number, number]; town: number; townWay: [number, number]; road: number; roadWay: [number, number]; over: number; green: number; greenWay: [number, number]; shore: number; shoreWay: [number, number]; roof: number }
interface Fixed { k: 'lions' | 'wheel' | 'clock' | 'crane' | 'flags' | 'foghorn' | 'buoy'; x: number; y: number; id: number }

export class Earshot {
  private w: World; private roads = new Map<number, number[]>(); private decks: [number, number, number, number, number][] = [];
  private mass: Float32Array | null = null; private mw = 0; private mh = 0; private plants: Uint8Array | null = null; private pw = 0; private ph = 0;
  private fixed: Fixed[] = []; private slow: Slow | null = null; private sx = 0; private sy = 0; private st = -1; private roofs: { x: number; y: number }[] | null = null;
  constructor(w: World) {
    this.w = w; let id = 1;
    for (const r of w.meta.roads ?? []) for (let i = 2; i < r.p.length; i += 2) {
      const ax = r.p[i - 2], ay = r.p[i - 1], bx = r.p[i], by = r.p[i + 1], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / STEP));
      for (let q = 0; q < n; q++) { const t = (q + 0.5) / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, k = this.key(x, y), l = this.roads.get(k), v = (L / n) * r.lanes.length; if (l) l.push(x, y, v); else this.roads.set(k, [x, y, v]); }
    }
    const deck = (p: readonly number[], wide: number) => { for (let i = 0; i + 5 < p.length; i += 3) this.decks.push([p[i], p[i + 1], p[i + 3], p[i + 4], wide / 2]); };
    for (const s of w.meta.spans ?? []) deck(s.p, s.w); for (const b of w.meta.bridges) deck(b.deck.flat(), b.w);
    for (const s of w.meta.sights ?? []) { const k = s.k === 'horn' || s.k === 'lighthouse' ? 'foghorn' : s.k; if (k === 'hut' || k === 'police' || k === 'cutter') continue; this.fixed.push({ k, x: s.x, y: s.y, id: id++ }); }
    // Most buoys only float there. Every third one carries a bell, spread along each channel.
    w.meta.navaids.forEach((a, i) => { if (a.b && (a.k === 'white' || a.k === 'mixed' || i % 3 === 0)) this.fixed.push({ k: 'buoy', x: a.x, y: a.y, id: 1000 + i }); });
  }
  private key(x: number, y: number) { return (Math.floor(y / ROADS) + 500) * 1000 + Math.floor(x / ROADS) + 500; }

  /** Tells it where the buildings and trees are, once they have loaded. Without them it goes by the roads alone. */
  town(t: Town) {
    const w = this.w; this.mw = Math.ceil((2 * w.halfX) / CELL); this.mh = Math.ceil((2 * w.halfY) / CELL); const m = (this.mass = new Float32Array(this.mw * this.mh));
    for (let i = 0; i < t.n; i++) { const c = Math.floor((t.x[i] / t.k + w.halfX) / CELL), r = Math.floor((w.halfY - t.y[i] / t.k) / CELL); if (c >= 0 && r >= 0 && c < this.mw && r < this.mh) m[r * this.mw + c] += ((t.w[i] * t.l[i]) / 4) * (t.h[i] / 2); }
    // Trees, marsh and parks, and half as much for grass, as a share of every 100 m
    this.pw = Math.ceil(t.cw / 5); this.ph = Math.ceil(t.ch / 5); const g = (this.plants = new Uint8Array(this.pw * this.ph)); for (let r = 0, i = 0; r < t.ch; r++) { const o = Math.floor(r / 5) * this.pw; for (let c = 0; c < t.cw; c++, i++) { const k = t.cover[i]; if (k === 2 || k === 3 || k === 6) g[o + Math.floor(c / 5)] += 2; else if (k === 4) g[o + Math.floor(c / 5)]++; } }
    this.st = -1;
  }

  /** What only changes as she moves along: worked out again every half second or so. */
  private look(x: number, y: number): Slow {
    const w = this.w, town = new Around(), road = new Around(), green = new Around(), shore = new Around(), surf = new Around();
    if (this.mass) {
      const c0 = Math.floor((x + w.halfX) / CELL), r0 = Math.floor((w.halfY - y) / CELL), R = 7;
      for (let r = Math.max(0, r0 - R); r <= Math.min(this.mh - 1, r0 + R); r++) for (let c = Math.max(0, c0 - R); c <= Math.min(this.mw - 1, c0 + R); c++) {
        const m = this.mass[r * this.mw + c]; if (!m) continue; const dx = (c + 0.5) * CELL - w.halfX - x, dy = w.halfY - (r + 0.5) * CELL - y; town.add(dx, dy, m / (1 + (dx * dx + dy * dy) / 160_000));
      }
    }
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const l = this.roads.get(this.key(x + i * ROADS, y + j * ROADS)); if (l) for (let q = 0; q < l.length; q += 3) { const dx = l[q] - x, dy = l[q + 1] - y; road.add(dx, dy, l[q + 2] / (1 + (dx * dx + dy * dy) / 40_000)); } }
    let over = 0; for (const [ax, ay, bx, by, half] of this.decks) { if (Math.min(ax, bx) > x + 200 || Math.max(ax, bx) < x - 200 || Math.min(ay, by) > y + 200 || Math.max(ay, by) < y - 200) continue; over = Math.max(over, fade(Math.max(0, segDist(x, y, ax, ay, bx, by) - half), 140)); }
    // Sixteen looks outward. The first land met on each is shore; past it, what grows there.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI, s = Math.sin(a), c = Math.cos(a); let met = 0, plants = 0;
      for (const d of [25, 50, 90, 140, 200, 280, 380, 500, 650, 850]) {
        const px = x + s * d, py = y + c * d; if (!w.inside(px, py)) break; const land = w.height(px, py) > 0.2; if (land && !met) { met = d; const v = fade(d, 1000); shore.add(s, c, v); surf.add(s, c, v * w.exposed(px - s * 40, py - c * 40)); }
        if (land && this.plants) { const q = Math.floor((px + w.halfX) / 100), r = Math.floor((w.halfY - py) / 100); if (q >= 0 && r >= 0 && q < this.pw && r < this.ph) plants += (this.plants[r * this.pw + q] / 50) / (1 + (d * d) / 90_000); }
      }
      if (plants) green.add(s, c, plants);
    }
    this.roofs ??= stations(w).flatMap((q) => (q.marina && q.berths[0] ? [q.berths[0]] : [])); const roof = this.roofs.some((b) => Math.hypot(b.x - x, b.y - y) < 7) ? 1 : 0;
    const full = (v: number, half: number) => v / (v + half); // loud quickly, then ever slower: a city ten times the size isn't ten times as loud
    return { surf: clamp(surf.sum / 4, 0, 1), surfWay: surf.way(), town: this.mass ? clamp(full(town.sum, 1.3e6) * 1.25, 0, 1) : clamp(full(road.sum, 900), 0, 1) * 0.7, townWay: this.mass ? town.way() : road.way(), road: clamp(full(road.sum, 700) * 1.2, 0, 1), roadWay: road.way(), over, green: clamp(full(green.sum, 5) * 1.3, 0, 1), greenWay: green.way(), shore: clamp(shore.sum / 3, 0, 1), shoreWay: shore.way(), roof };
  }

  hear(sim: Sim, hour: number, day: number, inside = 0): Heard {
    const w = this.w, b = sim.boat, sh = Math.sin(b.h), ch = Math.cos(b.h), e = sim.env(), sky = sim.weather, l = sky?.here;
    if (!this.slow || this.st < 0 || Math.abs(sim.t - this.st) > 0.5 || Math.hypot(b.x - this.sx, b.y - this.sy) > 30) { this.slow = this.look(b.x, b.y); this.st = sim.t; this.sx = b.x; this.sy = b.y; }
    const s = this.slow, side = ([x, y]: readonly [number, number]) => clamp(x * ch - y * sh, -1, 1), at = (x: number, y: number, far: number): Afar | null => { const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy); return d < far ? { near: fade(d, far), pan: d < 1 ? 0 : side([dx / d, dy / d]) * clamp(d / 30, 0, 1) } : null; };
    const ax = e.wx - b.vx, ay = e.wy - b.vy, wind = Math.hypot(ax, ay), calm = w.shelter(b.x, b.y), sea = e.sea * calm;
    let stormPan = 0, close = Infinity; for (const c of sky?.cells ?? []) if (c.k === 'squall') { const dx = c.x - b.x, dy = c.y - b.y, d = Math.hypot(dx, dy); if (d < close) { close = d; stormPan = d < 1 ? 0 : side([dx / d, dy / d]) * clamp(d / c.r, 0, 1); } }
    const spots: Spot[] = [], fog = l?.fog ?? 0, put = (k: SpotKind, id: number, p: Afar | null) => { if (p && p.near > 0.002) spots.push({ k, id, ...p }); };
    for (const f of this.fixed) { if (f.k === 'foghorn' && fog < 0.3) continue; put(f.k, f.id, at(f.x, f.y, REACH[f.k])); }
    sim.bridges.list.forEach((d, i) => { if (d.state === 'warning' || d.state === 'closing') put('drawbell', 5000 + i, at(d.x, d.y, REACH.drawbell)); if (d.state === 'opening' || d.state === 'closing') put('drawspan', 5000 + i, at(d.x, d.y, REACH.drawspan)); });
    const engines: Engine[] = [], masts = new Around(); let ship: Heard['ship'] = null;
    for (const v of sim.traffic.list) {
      const dx = v.x - b.x, dy = v.y - b.y; if (Math.abs(dx) > 2600 || Math.abs(dy) > 2600) continue; const d = Math.hypot(dx, dy), run = Math.hypot(v.vx, v.vy);
      if (v.kind === 'whale') { put('whale', v.id, at(v.x, v.y, REACH.whale)); continue; } if ((v.kind === 'moored' || v.kind === 'sailboat') && d < 260 && run < 1) masts.add(dx, dy, fade(d, 260)); if ((v.kind === 'ship' || v.kind === 'ferry') && v.sunk === undefined && run > 1 && d < 2600) { const p = at(v.x, v.y, 2600)!; if (!ship || p.near > ship.near) ship = { ...p, id: v.id }; }
      const far = CARRY[v.kind]; if (!far || v.sunk !== undefined || d > far || (run < 0.4 && v.kind !== 'dredger')) continue; engines.push({ id: v.id, kind: v.kind, push: clamp(run / Math.max(1, v.cruise || 5), 0.2, 1), ...at(v.x, v.y, far)! });
    }
    engines.sort((p, q) => q.near - p.near); engines.length = Math.min(engines.length, 3); spots.sort((p, q) => q.near - p.near);
    if (sim.moored) for (const v of sim.parkedFleet()) { const dx = v.x - b.x, dy = v.y - b.y, d = Math.hypot(dx, dy); if (d < 200) masts.add(dx, dy, 0.6 * fade(d, 260)); }
    return {
      wind, windPan: wind > 0.5 ? side([-ax / wind, -ay / wind]) * 0.8 : 0, blow: Math.hypot(e.wx, e.wy), rain: l?.rain ?? 0, fog, squall: l?.squall ?? 0, stormPan, roof: s.roof, inside, sea, speed: Math.hypot(b.vx, b.vy), tied: !!sim.moored,
      surf: { near: s.surf * clamp(e.sea / 1.2, 0.15, 1.3), pan: side(s.surfWay) }, town: { near: s.town, pan: side(s.townWay) }, road: { near: s.road, pan: side(s.roadWay) }, over: s.over, green: { near: s.green, pan: side(s.greenWay) }, shore: { near: s.shore, pan: side(s.shoreWay) },
      masts: { near: clamp(masts.sum / 1.5, 0, 1), pan: side(masts.way()) }, hour: ((hour % 24) + 24) % 24, day, warm: w.meta.look === 'tropic', lakes: w.meta.id === 'great-leaks', spots, engines, ship,
    };
  }
}
