// Everything else on the water: ferries and ships on planned routes, wandering small craft, drifting debris, moored boats.
import { World, clamp, wrap } from './world.ts';
import type { Busy, TrafficRoute } from './world.ts';

export type Kind = 'ferry' | 'ship' | 'sailboat' | 'powerboat' | 'kayak' | 'whale' | 'log' | 'moored' | 'patrol' | 'swimmer' | 'pot' | 'container' | 'dredger' | 'tug' | 'barge' | 'towline' | 'jetski' | 'mark';
/** Lies there or trails along with nobody aboard, so it sees nothing and minds nothing. */
export const isThing = (k: Kind) => k === 'log' || k === 'pot' || k === 'mark' || k === 'container' || k === 'towline';
/** The ones a boat could simply edge past. */
export const isSmall = (k: Kind) => isThing(k) && k !== 'towline';
export interface Vessel {
  id: number; kind: Kind; x: number; y: number; h: number; spd: number; vx: number; vy: number; len: number; beam: number; name: string;
  route?: number[]; seg: number; dir: 1 | -1; wait: number; goal?: [number, number]; cruise: number; off: number; seen: boolean;
  /** Rate of turn in rad/s, which real vessels broadcast. */
  turn?: number;
  /** Drift from being hit, m/s east and north, and how long she lies stopped afterwards. */
  px?: number; py?: number; halt?: number;
  /** The shut bridge she is lying off, if any. bridges.ts sets it. */
  held?: unknown;
  /** Moved by hazards.ts and not here. */
  own?: boolean;
}
export const rng = (a: number) => {
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.mark = () => { const saved = a; return () => { a = saved; }; };
  return next;
};

const DIM: Record<Kind, [number, number, number]> = { // length, beam, cruise m/s
  ferry: [40, 11, 14], ship: [290, 40, 5.5], sailboat: [11, 3.4, 2.8], powerboat: [9, 3, 8], kayak: [4.5, 0.8, 1.2], whale: [13, 3.5, 1.1], log: [5, 0.8, 0], moored: [10, 3.2, 0], patrol: [10, 3.3, 18],
  swimmer: [1.8, 0.9, 0.8], pot: [0.6, 0.6, 0], container: [12.2, 2.4, 0], dredger: [58, 17, 0], tug: [26, 9, 2.7], barge: [68, 18, 2.7], towline: [105, 0.6, 2.7], jetski: [3.2, 1.2, 11], mark: [1.6, 1.6, 0],
};
const LABEL: Record<Kind, string> = { ferry: 'ferry', ship: 'ship', sailboat: 'sailboat', powerboat: 'powerboat', kayak: 'kayak', whale: 'whale', log: 'floating debris', moored: 'anchored boat', patrol: 'harbor patrol boat', swimmer: 'swimmer', pot: 'crab pot', container: 'floating container', dredger: 'dredger', tug: 'tug', barge: 'barge', towline: 'tow line', jetski: 'jet ski', mark: 'marker buoy' };
export const label = (v: { kind: Kind }) => LABEL[v.kind];

/** Where a vessel will be in `t` seconds: she carries on round the turn she is in, which gradually straightens out. Writes x, y and her heading's sine and cosine. */
export function foresee(v: Vessel, dt: number, n: number, out: Float64Array, at: number) {
  const w = clamp(v.turn ?? 0, -0.4, 0.4), T = Math.min(25, 1 / Math.max(0.04, Math.abs(w))); let x = v.x, y = v.y, s = Math.sin(v.h), c = Math.cos(v.h);
  if (Math.abs(w) < 0.002 || v.spd < 0.05) { for (let k = 0; k < n; k++, at += 4) { const t = (k + 1) * dt; out[at] = x + v.vx * t; out[at + 1] = y + v.vy * t; out[at + 2] = s; out[at + 3] = c; } return; }
  for (let k = 0; k < n; k++, at += 4) {
    const m = v.h + w * T * (1 - Math.exp((-(k + 0.5) * dt) / T)), h = v.h + w * T * (1 - Math.exp((-(k + 1) * dt) / T)); x += Math.sin(m) * v.spd * dt; y += Math.cos(m) * v.spd * dt; s = Math.sin(h); c = Math.cos(h);
    out[at] = x; out[at + 1] = y; out[at + 2] = s; out[at + 3] = c;
  }
}

export class Traffic {
  readonly list: Vessel[] = [];
  private w: World; private rnd: () => number;

  constructor(w: World, seed: number, density = 1) {
    this.w = w; this.rnd = rng(seed); const R = this.rnd;
    const mk = (kind: Kind, x: number, y: number, name = ''): Vessel => {
      const [len, beam, cruise] = DIM[kind];
      const v: Vessel = { id: this.list.length + 1, kind, x, y, h: R() * 2 * Math.PI, spd: 0, vx: 0, vy: 0, len, beam, name, seg: 0, dir: 1, wait: 0, cruise: cruise * (0.85 + R() * 0.3), off: 0, seen: false };
      this.list.push(v); return v;
    };
    if (density <= 0) return;
    for (const r of w.meta.routes) this.onRoute(mk(r.k, 0, 0, r.n), r);
    const spots = (kind: Kind, n: number, lo: number, hi: number, near?: [number, number, number], gap = 0) => {
      for (let i = 0, t = 0; i < n * density && t < 4000; t++) {
        const a = R() * 6.283, d = near ? Math.sqrt(R()) * near[2] : 0;
        const x = near ? near[0] + Math.cos(a) * d : (R() - 0.42) * 1.5 * w.halfX * 0.9, y = near ? near[1] + Math.sin(a) * d : (R() - 0.5) * 1.8 * w.halfY;
        const c = w.clearance(x, y); if (c < lo || c > hi || !w.reachable(x, y)) continue;
        if (gap && this.list.some((v) => Math.hypot(v.x - x, v.y - y) < gap)) continue;
        mk(kind, x, y); i++;
      }
    };
    const room = { sailboat: [90, 250], powerboat: [120, 250], kayak: [30, 110], whale: [240, 250], log: [60, 250] } as const;
    for (const { k, n, at } of w.meta.busy ?? [{ k: 'sailboat', n: 48 }, { k: 'powerboat', n: 16 }, { k: 'kayak', n: 10 }, { k: 'whale', n: 3 }, { k: 'log', n: 60 }] as Busy[]) spots(k, n, room[k][0], room[k][1], at);
    for (const p of w.meta.places) if (p.moored) spots('moored', p.moored, 40, 250, [p.x, p.y, 420], 75);
  }

  private onRoute(v: Vessel, r: TrafficRoute) {
    v.route = r.p; const n = r.p.length / 2; v.dir = r.k === 'ferry' && this.rnd() < 0.5 ? -1 : 1;
    v.seg = clamp(Math.floor(this.rnd() * n), 2, n - 3); v.x = r.p[2 * v.seg]; v.y = r.p[2 * v.seg + 1];
    const k = v.seg + v.dir; v.h = Math.atan2(r.p[2 * k] - v.x, r.p[2 * k + 1] - v.y);
  }

  step(dt: number, own: { x: number; y: number; vx: number; vy: number }) {
    for (const v of this.list) {
      if (v.kind === 'patrol' || v.own) continue; // see police.ts and hazards.ts
      if (v.kind === 'log' || v.kind === 'moored') { if (v.px || v.py) this.move(v, v.h, dt); if (v.kind === 'moored') v.h = wrap(4.5 + Math.sin(v.id * 7.3) * 0.25); continue; }
      let want = v.cruise, tx: number, ty: number;
      if (v.route) {
        const p = v.route, n = p.length / 2;
        if (v.wait > 0) { v.wait -= dt; v.spd = Math.max(0, v.spd - dt); this.move(v, v.h, dt); continue; }
        const look = v.kind === 'ship' ? 5 : 2; let k = clamp(v.seg + look * v.dir, 0, n - 1);
        while (k !== (v.dir > 0 ? n - 1 : 0) && Math.hypot(p[2 * k] - v.x, p[2 * k + 1] - v.y) < (v.kind === 'ship' ? 130 : 45) + Math.abs(v.off)) { v.seg += v.dir; k = clamp(v.seg + look * v.dir, 0, n - 1); }
        tx = p[2 * k]; ty = p[2 * k + 1];
        const end = v.dir > 0 ? n - 1 : 0, left = Math.hypot(p[2 * end] - v.x, p[2 * end + 1] - v.y);
        if (v.kind === 'ferry') want = Math.min(want, 1.5 + left / 18);
        if (k === end && left < (v.kind === 'ship' ? 140 : 14)) {
          if (v.kind === 'ship') { v.seg = 0; v.x = p[0]; v.y = p[1]; v.h = Math.atan2(p[4] - p[0], p[5] - p[1]); continue; }
          v.dir = v.dir > 0 ? -1 : 1; v.wait = 45; v.off = 0; continue;
        }
        if (v.off) { const dx = tx - v.x, dy = ty - v.y, L = Math.hypot(dx, dy) || 1, o = v.off; if (this.w.clearance(v.x + (dy / L) * o, v.y - (dx / L) * o) > 40) { tx += (dy / L) * o; ty -= (dx / L) * o; } }
      } else {
        if (!v.goal || Math.hypot(v.goal[0] - v.x, v.goal[1] - v.y) < 25) v.goal = this.pick(v);
        [tx, ty] = v.goal;
      }
      // Give way: if the player is close ahead and closing, ease off and shift to starboard.
      const dx = own.x - v.x, dy = own.y - v.y, d = Math.hypot(dx, dy), brg = Math.abs(wrap(Math.atan2(dx, dy) - v.h));
      if (d < v.len / 2 + 60 + v.spd * 28 && brg < 1.1) {
        const rx = own.vx - v.vx, ry = own.vy - v.vy, rr = rx * rx + ry * ry, t = rr ? clamp(-(dx * rx + dy * ry) / rr, 0, 45) : 0;
        const cpa = Math.hypot(dx + rx * t, dy + ry * t), safe = v.len * 0.35 + 45;
        if (cpa < safe && t < 40) {
          if (v.kind !== 'ship') want = Math.min(want, Math.max(0, (d - v.len / 2 - 35) / 14));
          else want *= 0.5;
          if (v.kind === 'ferry') v.off = Math.min(90, v.off + 4 * dt);
        }
      } else if (v.off) v.off = Math.max(0, v.off - 2 * dt);
      const acc = v.kind === 'ship' ? 0.03 : v.kind === 'ferry' ? 0.7 : 0.8, top = v.kind === 'ship' ? 0.02 : v.kind === 'ferry' ? 0.12 : v.kind === 'whale' ? 0.08 : 0.35;
      // Slow down for a turn that is too tight to make at speed, rather than circling the mark for ever.
      const err = wrap(Math.atan2(tx - v.x, ty - v.y) - v.h), bend = Math.abs(err) > 1.57 ? 1 : Math.sin(Math.abs(err)); if (bend > 0.1) want = Math.min(want, Math.max(v.kind === 'ship' ? 2.5 : 1.5, (top * Math.hypot(tx - v.x, ty - v.y)) / (2 * bend)));
      // Nobody drives on into a boat sitting right under the bow.
      if (v.kind !== 'ship' && v.kind !== 'whale' && d < v.len / 2 + 45) { const sh = Math.sin(v.h), ch = Math.cos(v.h), on = dx * sh + dy * ch - v.len / 2; if (on > -6 && on < 12 + (v.spd * v.spd) / 2 && Math.abs(dx * ch - dy * sh) < v.beam / 2 + 9) want = 0; }
      if (v.halt && v.halt > 0) { v.halt -= dt; want = 0; } if (v.held) want = 0;
      v.spd += clamp(want - v.spd, -acc * dt * 1.6, acc * dt);
      const turn = v.kind === 'ship' ? top : top * clamp(v.spd / 1.5, 0.15, 1); // hardly any steering without way on
      this.move(v, v.h + clamp(err, -turn * dt, turn * dt), dt);
    }
  }
  private move(v: Vessel, h: number, dt: number) {
    v.turn = dt > 0 ? wrap(h - v.h) / dt : 0; v.h = wrap(h); v.vx = Math.sin(v.h) * v.spd; v.vy = Math.cos(v.h) * v.spd;
    if (v.px || v.py) { const k = Math.exp(-dt / (v.kind === 'moored' ? 2 : 5)); v.px = Math.abs(v.px ?? 0) < 0.01 ? 0 : v.px! * k; v.py = Math.abs(v.py ?? 0) < 0.01 ? 0 : v.py! * k; if (this.w.depth(v.x + v.px * dt, v.y + v.py * dt) > 0.8) { v.vx += v.px; v.vy += v.py; } } v.x += v.vx * dt; v.y += v.vy * dt;
  }
  private pick(v: Vessel): [number, number] {
    const R = this.rnd, small = v.kind === 'kayak', lo = small ? 20 : 55, reach = small ? 250 : v.kind === 'whale' ? 500 : 1800;
    for (let k = 0; k < 40; k++) {
      const a = v.h + (R() - 0.5) * (k < 12 ? 2.4 : 6.28), d = reach * (0.3 + 0.7 * R()), gx = v.x + Math.sin(a) * d, gy = v.y + Math.cos(a) * d; let ok = true;
      for (let s = 20; s <= d; s += 20) if (this.w.clearance(v.x + Math.sin(a) * s, v.y + Math.cos(a) * s) < lo) { ok = false; break; }
      if (ok) return [gx, gy];
    }
    return [v.x - Math.sin(v.h) * 40, v.y - Math.cos(v.h) * 40];
  }
}
