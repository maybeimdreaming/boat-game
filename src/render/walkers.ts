// People out for a walk in the streets near the boat. They keep to the pavement, turn round where a street ends, and run for the wall when a
// boat on wheels comes at them, so nobody is ever hit. Nothing here draws or touches the page, so tests can run it.
import { PATCH, chance } from '../sim/city.ts';
import { old } from './look.ts';
import type { City, Thing, ThingKind } from '../sim/city.ts';

interface Motion { remaining: number; duration: number; kind: number; visits: number }
export interface Walker { pose?: number; motion?: Motion; x: number; y: number; /** The ground underfoot. */ z: number; /** The way they face, as a compass bearing. */ a: number; /** 0 to 1, for their clothes. */ look: number; /** Metres walked, which moves the legs. */ gait: number; /** 0 strolling to 1 running, arms up. */ fright: number; lane: number; s: number; dir: 1 | -1; side: 1 | -1; out: number; v: number; /** Current resolved lateral offset from the kerb, kept for hysteresis around obstacles. */ lat?: number }
/** What they look out for. `h` is a compass bearing, `on` false while she is afloat. */
export interface Danger { x: number; y: number; h: number; vx: number; vy: number; len: number; beam: number; on: boolean }

const WALK = 1.75, WALL = 2.3;
const HOUSE_SPAWN = 0.65, HOUSE_STEP = 0.62, HOUSE_CLAMP = 0.52;
const KERB_SPAWN = 0.32, KERB_STEP = 0.28, KERB_CLAMP = 0.25;
const WATER_MIN = 0.35, STRUCT_MIN = 0.45;
const PROP_SPAWN = 0.48, PROP_STEP = 0.42, PROP_CLAMP = 0.38;
const SEP_DIST = 0.82, SEP_MIN = 0.56;
const PROP_CELL = 8, PROP_RUN = 50;
const EMPTY_THINGS: readonly Thing[] = [];
const cellKey = (i: number, j: number) => (i + 50000) * 100000 + j + 50000;

/** Oriented box half-extents `[hx, hz]` in each prop's local frame (`+Z` faces `t.a`, `+X` is left). */
const PROP_BOX: Partial<Record<ThingKind, readonly [number, number]>> = {
  car: [0.95, 2.22],
  shelter: [1.72, 0.78],
  stand: [1.32, 0.98],
  cart: [0.92, 0.48],
  bench: [0.92, 0.30],
};

/** Push vector `[dx, dy]` needed to move `(px, py)` clear of `t` by `pad`, or `null` if already clear. */
function propClearPush(px: number, py: number, t: Thing, pad: number): [number, number] | null {
  const dx = px - t.x, dy = py - t.y;
  const box = PROP_BOX[t.kind];
  if (box) {
    const [hx, hz] = box;
    const s = Math.sin(t.a), c = Math.cos(t.a);
    // Local +Z = (s, c), local +X = (-c, s).
    const lx = -dx * c + dy * s;
    const lz = dx * s + dy * c;
    const cx = lx < -hx ? -hx : lx > hx ? hx : lx;
    const cz = lz < -hz ? -hz : lz > hz ? hz : lz;
    const ex = lx - cx, ez = lz - cz;
    const d2 = ex * ex + ez * ez;
    if (d2 >= pad * pad) return null;
    let plx = 0, plz = 0;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2), need = pad - d;
      plx = (ex / d) * need;
      plz = (ez / d) * need;
    } else {
      // Strictly inside the box: push out through the nearest face.
      const ox = hx - Math.abs(lx), oz = hz - Math.abs(lz);
      if (ox < oz) plx = (lx >= 0 ? 1 : -1) * (ox + pad);
      else plz = (lz >= 0 ? 1 : -1) * (oz + pad);
    }
    return [-plx * c + plz * s, plx * s + plz * c];
  }
  const r = Math.max(t.r, 0.32) + pad;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 < 1e-8) return [r, 0];
  const d = Math.sqrt(d2), need = r - d;
  return [(dx / d) * need, (dy / d) * need];
}

function hitsProps(px: number, py: number, props: readonly Thing[], pad: number): boolean {
  for (let i = 0; i < props.length; i++) if (propClearPush(px, py, props[i], pad)) return true;
  return false;
}

function deflectProps(px: number, py: number, props: readonly Thing[], pad: number): [number, number] {
  let x = px, y = py;
  for (let pass = 0; pass < 2; pass++) {
    let moved = false;
    for (let i = 0; i < props.length; i++) {
      const push = propClearPush(x, y, props[i], pad);
      if (push) { x += push[0]; y += push[1]; moved = true; }
    }
    if (!moved) break;
  }
  return [x, y];
}

export class Walkers {
  private readonly animate = !old();
  readonly list: Walker[] = []; private city: City; private most: number; private reach: number; private n = 0; private wait = 0;
  private readonly hasHoused: boolean;
  private readonly hasKerbs: boolean;
  private readonly hasAround: boolean;
  private readonly hasThings: boolean;
  private readonly hasStruct: boolean;
  private readonly propPatches = new Set<number>();
  private readonly propCells = new Map<number, Thing[]>();
  private readonly nearScratch: Thing[] = [];
  constructor(city: City, most: number, reach: number) {
    this.city = city; this.most = most; this.reach = reach;
    this.hasHoused = typeof city.housed === 'function';
    this.hasKerbs = !!city.kerbs && typeof city.kerbs.edge === 'function';
    this.hasAround = typeof city.around === 'function';
    this.hasThings = typeof city.things === 'function';
    this.hasStruct = typeof city.world?.structDist === 'function';
  }
  private inHouse(x: number, y: number, pad: number): boolean { return this.hasHoused && this.city.housed(x, y, pad); }
  private kerbEdge(x: number, y: number): number { return this.hasKerbs ? this.city.kerbs.edge(x, y) : 99; }
  private indexPatch(i: number, j: number) {
    const k = cellKey(i, j);
    if (this.propPatches.has(k)) return;
    if (this.propPatches.size > 36) { this.propPatches.clear(); this.propCells.clear(); }
    this.propPatches.add(k);
    for (const t of this.city.things(i, j)) {
      const ck = cellKey(Math.floor(t.x / PROP_CELL), Math.floor(t.y / PROP_CELL));
      const list = this.propCells.get(ck);
      if (list) list.push(t);
      else this.propCells.set(ck, [t]);
    }
  }
  private around(x: number, y: number, r: number): readonly Thing[] {
    if (this.hasThings) {
      const pi0 = Math.floor((x - r - PROP_RUN) / PATCH), pi1 = Math.floor((x + r + PROP_RUN) / PATCH);
      const pj0 = Math.floor((y - r - PROP_RUN) / PATCH), pj1 = Math.floor((y + r + PROP_RUN) / PATCH);
      for (let i = pi0; i <= pi1; i++) for (let j = pj0; j <= pj1; j++) this.indexPatch(i, j);
      const out = this.nearScratch;
      out.length = 0;
      const r2 = r * r;
      const ci0 = Math.floor((x - r) / PROP_CELL), ci1 = Math.floor((x + r) / PROP_CELL);
      const cj0 = Math.floor((y - r) / PROP_CELL), cj1 = Math.floor((y + r) / PROP_CELL);
      for (let i = ci0; i <= ci1; i++) {
        for (let j = cj0; j <= cj1; j++) {
          const cell = this.propCells.get(cellKey(i, j));
          if (!cell) continue;
          for (let k = 0; k < cell.length; k++) {
            const t = cell[k], dx = t.x - x, dy = t.y - y;
            if (dx * dx + dy * dy < r2) out.push(t);
          }
        }
      }
      return out;
    }
    return this.hasAround ? this.city.around(x, y, r) : EMPTY_THINGS;
  }
  private dryAndClear(x: number, y: number): boolean {
    if (this.city.world.height(x, y) <= WATER_MIN) return false;
    if (this.hasStruct && this.city.world.structDist(x, y, 4) < STRUCT_MIN) return false;
    return true;
  }
  private isClear(x: number, y: number, housePad: number, minKerb: number, props: readonly Thing[], propPad: number): boolean {
    return this.dryAndClear(x, y) && this.kerbEdge(x, y) >= minKerb && !this.inHouse(x, y, housePad) && !hitsProps(x, y, props, propPad);
  }
  private tooClose(x: number, y: number, skip: number, minDist: number): boolean {
    const r2 = minDist * minDist;
    for (let i = 0; i < this.list.length; i++) {
      if (i === skip) continue;
      const dx = x - this.list[i].x, dy = y - this.list[i].y;
      if (dx * dx + dy * dy < r2) return true;
    }
    return false;
  }
  /** Pushes a point outside the boat's footprint, preferring an escape side that stays clear of buildings and water. */
  private clearBoat(px: number, py: number, boat: Danger, pad: number): [number, number, boolean] {
    const s = Math.sin(boat.h), c = Math.cos(boat.h);
    const dx = px - boat.x, dy = py - boat.y;
    const f = dx * s + dy * c, r = dx * c - dy * s;
    const hl = boat.len / 2 + pad, hw = boat.beam / 2 + pad;
    if (Math.abs(f) >= hl || Math.abs(r) >= hw) return [px, py, false];
    const side1 = (r < 0 ? -hw : hw) - r;
    const x1 = px + c * side1, y1 = py - s * side1;
    if (!this.inHouse(x1, y1, HOUSE_CLAMP) && this.dryAndClear(x1, y1)) return [x1, y1, true];
    const side2 = (r < 0 ? hw : -hw) - r;
    const end1 = (f < 0 ? -hl : hl) - f;
    const end2 = (f < 0 ? hl : -hl) - f;
    const alts: [number, number, number][] = [
      [px + c * side2, py - s * side2, Math.abs(side2)],
      [px + s * end1, py + c * end1, Math.abs(end1)],
      [px + s * end2, py + c * end2, Math.abs(end2)],
      [px + c * side1 + s * end1, py - s * side1 + c * end1, Math.hypot(side1, end1)],
      [px + c * side2 + s * end1, py - s * side2 + c * end1, Math.hypot(side2, end1)],
      [px + c * side1 + s * end2, py - s * side1 + c * end2, Math.hypot(side1, end2)],
      [px + c * side2 + s * end2, py - s * side2 + c * end2, Math.hypot(side2, end2)],
    ];
    alts.sort((a, b) => a[2] - b[2]);
    for (const [ax, ay] of alts) {
      if (!this.inHouse(ax, ay, HOUSE_CLAMP) && this.dryAndClear(ax, ay)) return [ax, ay, true];
    }
    return [x1, y1, true];
  }
  /** Local ring search to recover a walker if an external shove (e.g. boat) left them in an invalid spot. */
  private rescue(px: number, py: number, props: readonly Thing[]): [number, number] | null {
    for (const rad of [0.45, 0.9, 1.4, 2.0]) {
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const cx = px + Math.cos(a) * rad, cy = py + Math.sin(a) * rad;
        if (this.isClear(cx, cy, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP)) return [cx, cy];
      }
    }
    return null;
  }
  private put(x: number, y: number, inner: number) {
    if (typeof this.city.pieces !== 'function') return;
    let pick = null as { lane: number; s: number; kind: number } | null, seen = 0;
    for (const q of this.city.pieces(x, y, this.reach)) {
      const d = Math.hypot(q.ax - x, q.ay - y);
      if (q.lane < 0 || d < inner || d > this.reach || (q.kind === 0 && chance(q.lane, q.s) > 0.12)) continue;
      seen++;
      if (chance(this.n, seen, 3) < 1 / seen) pick = q;
    }
    if (!pick) return;
    const [lo, hi] = this.city.walk(pick.lane);
    if (hi - lo < 8) return;
    const k = this.n++, c = (i: number) => chance(k, i, 7);
    const L = this.city.long(pick.lane);
    const s = Math.max(lo, Math.min(hi, pick.s + c(3) * 10));
    const [mx, my] = this.city.at(pick.lane, s);
    const [ax, ay] = this.city.at(pick.lane, Math.max(0, s - 1.5));
    const [bx, by] = this.city.at(pick.lane, Math.min(L, s + 1.5));
    const l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l;
    const hw = this.city.width(pick.lane);
    const dir: 1 | -1 = c(4) < 0.5 ? 1 : -1;
    const prefSide: 1 | -1 = c(5) < 0.5 ? 1 : -1;
    const maxOut = pick.kind === 1 ? 2.5 : 1.45;
    const prefOut = pick.kind === 1 ? WALK + (c(6) - 0.5) * 0.7 : 0.95 + (c(6) - 0.5) * 0.6;
    const probes = [prefOut, prefOut - 0.35, prefOut + 0.35, prefOut - 0.7, prefOut + 0.7, prefOut - 1.05, 0.5];
    for (const side of [prefSide, (prefSide > 0 ? -1 : 1) as 1 | -1]) {
      const nx = ty * side, ny = -tx * side;
      const props = this.around(mx + nx * (hw + prefOut), my + ny * (hw + prefOut), 4.0);
      for (const rawO of probes) {
        const o = Math.max(0.4, Math.min(maxOut, rawO));
        const cx = mx + nx * (hw + o), cy = my + ny * (hw + o);
        if (!this.isClear(cx, cy, HOUSE_SPAWN, KERB_SPAWN, props, PROP_SPAWN)) continue;
        if (this.tooClose(cx, cy, -1, 0.85)) continue;
        this.list.push({
          x: cx, y: cy, z: this.city.world.height(cx, cy), a: Math.atan2(tx * dir, ty * dir),
          look: c(1), gait: c(2) * 9, fright: 0, lane: pick.lane, s, dir, side, out: o, lat: o, v: 1.1 + c(7) * 0.6,
        });
        return;
      }
    }
  }
  step(dt: number, x: number, y: number, boat: Danger) {
    for (let i = this.list.length - 1; i >= 0; i--) if (Math.hypot(this.list[i].x - x, this.list[i].y - y) > this.reach + 40 && (this.list[i].x || this.list[i].y)) this.list.splice(i, 1);
    if ((this.wait -= dt) <= 0) { this.wait = 0.25; const few = this.list.length < this.most / 3; for (let k = few ? 36 : 4; k > 0 && this.list.length < this.most; k--) this.put(x, y, few ? 12 : this.reach * 0.6); }
    const hasGuards = this.hasHoused || this.hasKerbs || this.hasAround || this.hasThings || this.hasStruct;
    for (let idx = 0; idx < this.list.length; idx++) {
      const p = this.list[idx];
      // How soon she would be here, and whether she is coming this way.
      let scare = 0; if (boat.on) { const dx = p.x - boat.x, dy = p.y - boat.y, d = Math.hypot(dx, dy) || 1, sp = Math.hypot(boat.vx, boat.vy), to = (boat.vx * dx + boat.vy * dy) / d; if (d < boat.len * 0.5 + 5 || (d < 14 + sp * 1.6 && to > 0.6 * sp && sp > 1)) scare = 1; }
      p.fright += (scare - p.fright) * Math.min(1, dt * (scare ? 9 : 0.7)); const L = this.city.long(p.lane), [lo, hi] = this.city.walk(p.lane), v = p.v * (1 + 2.4 * p.fright);
      if (scare) { const [ax, ay] = this.city.at(p.lane, Math.max(0, p.s - 1)), [bx, by] = this.city.at(p.lane, Math.min(L, p.s + 1)); p.dir = (bx - ax) * (p.x - boat.x) + (by - ay) * (p.y - boat.y) > 0 ? 1 : -1; }
      const oldX = p.x, oldY = p.y, oldA = p.a, oldS = p.s, oldDir = p.dir;
      const first = !p.x && !p.y;
      if (this.animate) advance(p, dt, v, lo, hi, !!scare);
      else {
        p.s += p.dir * v * dt; p.gait += v * dt;
        if (p.s < lo || p.s > hi) { p.s = Math.max(lo, Math.min(hi, p.s)); p.dir = p.dir > 0 ? -1 : 1; }
      }
      const [mx, my] = this.city.at(p.lane, p.s), [ax, ay] = this.city.at(p.lane, Math.max(0, p.s - 1.5)), [bx, by] = this.city.at(p.lane, Math.min(L, p.s + 1.5)), l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l;
      const hw = this.city.width(p.lane), nx = ty * p.side, ny = -tx * p.side;
      const baseOut = p.out + (WALL - p.out) * p.fright;
      let X = mx + nx * (hw + baseOut), Y = my + ny * (hw + baseOut);
      const props = this.around(X, Y, 3.6);

      if (hasGuards) {
        if (this.isClear(X, Y, HOUSE_STEP, KERB_STEP, props, PROP_STEP)) {
          p.lat = baseOut;
        } else {
          let resolved = false;
          // Try direct smooth deflection around nearby street furniture first (only lateral/forward bypasses, never stalling backwards).
          if (props.length && hitsProps(X, Y, props, PROP_STEP)) {
            const [dxP, dyP] = deflectProps(X, Y, props, PROP_STEP);
            const pushForward = (dxP - X) * tx * p.dir + (dyP - Y) * ty * p.dir;
            if (pushForward >= -0.2 && Math.hypot(dxP - X, dyP - Y) < 1.4 && this.isClear(dxP, dyP, HOUSE_STEP, KERB_STEP, props, PROP_STEP)) {
              X = dxP; Y = dyP;
              p.lat = Math.max(0.32, Math.min(2.75, (X - mx) * nx + (Y - my) * ny - hw));
              resolved = true;
            }
          }
          // Probe lateral sidewalk offsets, preferring continuity with the walker's previous offset to prevent jitter.
          if (!resolved) {
            const refOut = p.lat ?? baseOut;
            let bestO = -1, bestScore = Infinity;
            for (let o = 0.34; o <= 2.68; o += 0.18) {
              const cx = mx + nx * (hw + o), cy = my + ny * (hw + o);
              if (!this.isClear(cx, cy, HOUSE_STEP, KERB_STEP, props, PROP_STEP)) continue;
              const score = scare ? Math.abs(o - baseOut) : Math.abs(o - refOut) + 0.18 * Math.abs(o - baseOut);
              if (score < bestScore) { bestScore = score; bestO = o; }
            }
            if (bestO >= 0) {
              X = mx + nx * (hw + bestO);
              Y = my + ny * (hw + bestO);
              p.lat = bestO;
              resolved = true;
            }
          }
          // No clear strip at the new `s` (mid-block crossing, corner building, or wide shelter): turn around cleanly.
          if (!resolved && !first) {
            if (!scare) {
              p.s = oldS;
              p.dir = oldDir > 0 ? -1 : 1;
              if (this.animate && p.motion) {
                p.motion.kind = 4;
                p.motion.duration = p.motion.remaining = 0.72;
                p.pose = -4.001;
              }
            }
            if (this.isClear(oldX, oldY, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP)) {
              X = oldX; Y = oldY;
            } else {
              const saved = this.rescue(oldX, oldY, props);
              if (saved) { X = saved[0]; Y = saved[1]; }
              else { X = oldX; Y = oldY; }
            }
          }
        }
      }

      // Personal-space separation so walkers pass around each other instead of ghosting through one another.
      if (this.list.length > 1) {
        let sepX = 0, sepY = 0;
        const idle = !!(this.animate && p.motion?.kind);
        for (let j = 0; j < this.list.length; j++) {
          if (j === idx) continue;
          const q = this.list[j];
          const dx = X - q.x, dy = Y - q.y;
          if (dx > SEP_DIST || dx < -SEP_DIST || dy > SEP_DIST || dy < -SEP_DIST) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= SEP_DIST * SEP_DIST) continue;
          const d = Math.sqrt(d2);
          if (idle && d >= 0.65) continue;
          let rx: number, ry: number;
          if (d > 1e-4) {
            rx = dx / d; ry = dy / d;
            // Add a subtle right-hand lateral step when approaching head-on so walkers pass smoothly.
            if (Math.abs(rx * tx + ry * ty) > 0.65) {
              const lx = ty * p.dir, ly = -tx * p.dir;
              const bx2 = rx + lx * 0.7, by2 = ry + ly * 0.7, bl = Math.hypot(bx2, by2) || 1;
              rx = bx2 / bl; ry = by2 / bl;
            }
          } else {
            const sgn = idx < j ? 1 : -1;
            rx = nx * sgn; ry = ny * sgn;
          }
          const w = (SEP_DIST - d) * (idle ? 0.45 : 0.85);
          sepX += rx * w; sepY += ry * w;
        }
        if (sepX || sepY) {
          const mag = Math.hypot(sepX, sepY);
          if (mag > 0.75) { sepX = (sepX / mag) * 0.75; sepY = (sepY / mag) * 0.75; }
          const latDot = sepX * nx + sepY * ny, tanDot = sepX * tx + sepY * ty;
          const tries: [number, number][] = [
            [X + sepX, Y + sepY],
            [X + nx * latDot, Y + ny * latDot],
            [X + tx * tanDot, Y + ty * tanDot],
            [X + sepX * 0.5, Y + sepY * 0.5],
          ];
          for (const [cx, cy] of tries) {
            if (!hasGuards || this.isClear(cx, cy, HOUSE_CLAMP, KERB_STEP, props, PROP_CLAMP)) {
              X = cx; Y = cy;
              break;
            }
          }
        }
      }

      // Whatever happens, never under her.
      if (boat.on) { const [bx2, by2] = this.clearBoat(X, Y, boat, 0.9); X = bx2; Y = by2; }

      const alpha = Math.min(1, dt * 7);
      let nxP = first ? X : p.x + (X - p.x) * alpha, nyP = first ? Y : p.y + (Y - p.y) * alpha;
      let boatPushed = false;
      if (boat.on) { const [bx2, by2, pushed] = this.clearBoat(nxP, nyP, boat, 0.5); nxP = bx2; nyP = by2; boatPushed = pushed; }

      // Post-smoothing safety clamp: never cut corners into a building, kerb, water, or street furniture.
      if (hasGuards && !boatPushed && !first && !this.isClear(nxP, nyP, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP)) {
        let clamped = false;
        if (props.length && hitsProps(nxP, nyP, props, PROP_CLAMP)) {
          const [px2, py2] = deflectProps(nxP, nyP, props, PROP_CLAMP);
          if (this.isClear(px2, py2, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP)) {
            nxP = px2; nyP = py2; clamped = true;
          }
        }
        if (!clamped && this.isClear(X, Y, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP) && Math.hypot(X - oldX, Y - oldY) < 1.35) {
          nxP = X; nyP = Y; clamped = true;
        }
        if (!clamped && this.isClear(oldX, oldY, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP)) {
          nxP = oldX; nyP = oldY; clamped = true;
        }
        if (!clamped) {
          const saved = this.rescue(nxP, nyP, props);
          if (saved) { nxP = saved[0]; nyP = saved[1]; }
        }
      }

      // Post-smoothing personal-space guard: keep walkers from ghosting through each other in narrow corridors.
      if (!boatPushed && !first && this.list.length > 1) {
        for (let j = 0; j < this.list.length; j++) {
          if (j === idx) continue;
          const q = this.list[j];
          const dx = nxP - q.x, dy = nyP - q.y;
          if (dx > SEP_MIN || dx < -SEP_MIN || dy > SEP_MIN || dy < -SEP_MIN) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= SEP_MIN * SEP_MIN) continue;
          const d = Math.sqrt(d2);
          const ux = d > 1e-4 ? dx / d : nx * (idx < j ? 1 : -1);
          const uy = d > 1e-4 ? dy / d : ny * (idx < j ? 1 : -1);
          const push = SEP_MIN - d + 0.02;
          const cx = nxP + ux * push, cy = nyP + uy * push;
          if (!hasGuards || this.isClear(cx, cy, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP)) {
            nxP = cx; nyP = cy;
          } else {
            const oldD2 = (oldX - q.x) ** 2 + (oldY - q.y) ** 2;
            if (oldD2 > d2 && (!hasGuards || this.isClear(oldX, oldY, HOUSE_CLAMP, KERB_CLAMP, props, PROP_CLAMP))) {
              nxP = oldX; nyP = oldY;
              p.s = oldS;
              if (!scare && d < 0.5) p.dir = oldDir > 0 ? -1 : 1;
            }
          }
        }
      }

      // Final boat clearance pass so no safety clamp or personal-space nudge can ever move a walker under the hull.
      if (boat.on) { const [bx2, by2] = this.clearBoat(nxP, nyP, boat, 0.5); nxP = bx2; nyP = by2; }

      p.x = nxP; p.y = nyP; if (!this.animate || first) p.z = this.city.world.height(nxP, nyP); p.a = Math.atan2(tx * p.dir, ty * p.dir);
      if (this.animate && !first) {
        // Measure after pavement smoothing and the last collision correction.
        p.gait += Math.hypot(p.x - oldX, p.y - oldY);
        p.z = this.city.world.height(p.x, p.y);
        const delta = Math.atan2(Math.sin(p.a - oldA), Math.cos(p.a - oldA));
        const bound = dt * (scare ? 12 : 5.5);
        p.a = oldA + Math.max(-bound, Math.min(bound, delta));
      }
    }
  }
}

// Pack an idle action and its progress into the negative half of the existing
// fright channel. Positive values keep the original running and evasion signal.
function advance(p: Walker, dt: number, speed: number, lo: number, hi: number, scare: boolean) {
  const m = p.motion ??= { remaining: 2 + p.look * 13, duration: 0, kind: 0, visits: 0 };
  m.remaining -= dt;
  if (scare || p.fright > 0.05) {
    m.kind = 0;
    m.remaining = 5;
  } else if (m.remaining <= 0) {
    const seed = Math.floor(p.look * 1e6);
    if (m.kind) {
      m.kind = 0;
      m.remaining = 9 + 16 * chance(seed, m.visits, 1);
    } else {
      m.kind = 1 + Math.floor(chance(seed, ++m.visits, 2) * 3);
      m.duration = m.remaining = 2.4 + 3.6 * chance(seed, m.visits, 3);
    }
  }
  if (!m.kind) {
    p.s += p.dir * speed * dt;
    if (p.s < lo || p.s > hi) {
      p.s = Math.max(lo, Math.min(hi, p.s));
      p.dir = p.dir > 0 ? -1 : 1;
      if (!scare) {
        m.kind = 4;
        m.duration = m.remaining = 0.72;
      }
    }
  }
  p.pose = m.kind ? -(m.kind + Math.min(0.999, 1 - m.remaining / m.duration)) : p.fright;
}

/** Metres walked for one step with each foot, and how far a foot lands ahead of the hips. */
export const STRIDE = 1.26, REACH = STRIDE / 4;
/** Puts a body through its walk. aS.y is the metres walked divided by the person's scale, and aS.z above 0 how frightened they are, or below 0
 *  something they do while standing: its number, and how far through it they are. A foot on the ground goes back exactly as fast as the body goes
 *  forward, so it never slides, and the knees bend to whatever that asks of the leg. Bodies face +Z here. aP.y is how much a corner goes with
 *  the arm, less than 0 for the one at -X. Leaves the answer in walkAt and walkN. */
/** What somebody does who stays where they are, as `pose` in place of a number under 4. aS.y is then the seconds gone by, for small movements. */
export const STAYS = { sit: -4, fishSitting: -5, fishStanding: -6, serve: -7 } as const;
export const WALK_GLSL = `
  vec3 turned(vec3 v, vec3 a, vec3 b) { vec3 w = cross(a, b); return v + cross(w, v) + cross(w, cross(w, v)) / (1.0 + max(dot(a, b), -0.98)); } // turns v by whatever takes a to b
  vec2 swung(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, p.y * c - p.x * s); } // p is up and forward; more a is further forward for what hangs down
  void walk(vec3 p, vec3 n, float part, float armShare, vec3 aS, out vec3 walkAt, out vec3 walkN) {
    float mode = floor(max(0.0, -aS.z)), through = fract(max(0.0, -aS.z)), rest = mode > 0.0 ? smoothstep(0.0, 0.16, through) * (1.0 - smoothstep(0.82, 1.0, through)) : 0.0, run = max(aS.z, 0.0), side = p.x < 0.0 ? 0.0 : 1.0, sgn = p.x < 0.0 ? -1.0 : 1.0;
    float cyc = aS.y / ${STRIDE}, phase = fract(cyc + 0.5 * side), u = max(0.0, 2.0 * phase - 1.0), z = ${REACH} - ${STRIDE} * phase + ${STRIDE} * smoothstep(0.0, 1.0, u), raised = step(0.5, phase); z *= 1.0 - rest * raised;
    float arc = sin(3.14159265 * u), up = arc * arc * (0.075 + 0.14 * run) * (1.0 - rest), roll = (phase < 0.5 ? smoothstep(0.30, 0.5, phase) * 0.62 - 0.26 * (1.0 - smoothstep(0.0, 0.09, phase)) : mix(0.62, -0.26, smoothstep(0.05, 0.75, u))) * (1.0 - rest * raised);
    float drop = mix(-0.031 - 0.027 * cos(12.5663706 * cyc), -0.003, rest), weight = 0.022 * sin(6.2831853 * cyc) * (1.0 - rest) + 0.030 * rest * (sin(4.0 * through + aS.x * 6.28)), twist = 0.10 * cos(6.2831853 * cyc) * (1.0 - rest);
    bool stays = mode > 3.5, sits = stays && mode < 5.5; if (stays) { rest = 1.0; roll = 0.0; twist = 0.0; run = 0.0; drop = mode < 4.5 ? -0.31 : mode < 5.5 ? -0.36 : -0.003; weight = sits ? 0.0 : 0.010 * sin(aS.y * 0.6 + aS.x * 40.0); up = 0.0; z = sits ? 0.40 - 0.05 * side * fract(aS.x * 7.0) : 0.05 - 0.09 * side; }
    vec2 hip = vec2(0.88 + drop, sgn * twist * -0.18), ankle = vec2(0.085 + up + 0.13 * sin(max(roll, 0.0)), z + 0.13 * (1.0 - cos(max(roll, 0.0)))), d = ankle - hip; float L1 = 0.41, L2 = 0.387, l = min(length(d), L1 + L2 - 0.002), aim = atan(d.y, -d.x), open_ = acos(clamp((L1 * L1 + l * l - L2 * L2) / (2.0 * L1 * l), -1.0, 1.0)), thigh = aim + open_; vec2 knee = hip + L1 * vec2(-cos(thigh), sin(thigh)); vec2 s2 = ankle - knee; float shin = atan(s2.y, -s2.x);
    vec3 q = p, m = n;
    if (part > 3.5 && part < 4.5) { q.yz = ankle + swung(p.yz - vec2(0.085, -0.012), -roll); m.yz = swung(n.yz, -roll); }
    else if (part > 1.5 && part < 2.5) {
      float low = 1.0 - smoothstep(0.40, 0.54, p.y), top = smoothstep(0.80, 0.95, p.y); vec2 a = hip + swung(p.yz - vec2(0.88, 0.0), thigh), b = knee + swung(p.yz - vec2(0.47, 0.0), shin), c = p.yz + vec2(drop, 0.0); q.yz = mix(mix(a, b, low), c, top); m.yz = swung(n.yz, mix(mix(thigh, shin, low), 0.0, top)); }
    else {
      float w = abs(armShare), hold = aS.x * 6.28; if (w > 0.0) {
        float swing = -(${REACH} - ${STRIDE} * phase + ${STRIDE} * smoothstep(0.0, 1.0, u)) * 1.25 * (1.0 - rest) + 0.02, phone = mode == 3.0 && sgn > 0.0 ? rest : 0.0, speak = mode == 2.0 ? rest * (sgn > 0.0 ? 1.0 : 0.55) : 0.0, bend = 0.28 + 0.45 * max(0.0, swing) + 1.75 * phone + speak * (1.05 + 0.40 * sin(through * 26.0 + sgn + hold)), lift = swing + 0.42 * phone + speak * (0.28 + 0.16 * sin(through * 19.0 + sgn * 2.0));
        lift = mix(lift, 2.55 + 0.25 * sin(aS.y * 8.0 + side * 2.0), run); bend = mix(bend, 0.5, run); float fore = 1.0 - smoothstep(1.07, 1.19, p.y); vec2 S = vec2(1.40, 0.0), E = S + swung(vec2(-0.27, 0.0), lift), a = S + swung(p.yz - S, lift), b = E + swung(p.yz - vec2(1.13, 0.0), lift + bend); vec2 r = mix(a, b, fore); q.yz = mix(p.yz, r, w); m.yz = swung(n.yz, w * (lift + bend * fore)); q.x -= sgn * w * fore * (0.10 * phone + 0.05 * speak); }
      if (stays && w > 0.0) { // hands on a table, a rod or a counter: each arm bends to where its hand should be
        vec3 T = mode < 4.5 ? vec3(sgn * (0.13 + 0.05 * side), 1.105, 0.33 - 0.05 * side) : mode < 6.5 ? vec3(-0.04 + sgn * 0.035, mode < 5.5 ? 1.15 : 1.17, 0.30 + 0.05 * side) : vec3(sgn * 0.17, 1.09 + 0.05 * side * sin(aS.y * 0.9), 0.29), S3 = vec3(sgn * 0.17, 1.40, 0.0), E3 = vec3(sgn * 0.20, 1.13, 0.0), to = T - S3; float far_ = min(length(to), 0.59); to = normalize(to);
        vec3 pole = vec3(sgn * 0.45, -1.0, -0.35); pole = normalize(pole - to * dot(pole, to)); float cs = clamp((0.0738 + far_ * far_ - 0.1089) / (2.0 * 0.2717 * far_), -1.0, 1.0); vec3 E = S3 + 0.2717 * (to * cs + pole * sqrt(1.0 - cs * cs)), u0 = normalize(E3 - S3), u1 = normalize(E - S3), f0 = normalize(vec3(sgn * 0.012, -0.33, 0.014)), f1 = normalize(S3 + to * far_ - E); float fore = 1.0 - smoothstep(1.07, 1.19, p.y);
        q = mix(p, mix(S3 + turned(p - S3, u0, u1), E + turned(p - E3, f0, f1), fore), w); m = mix(n, mix(turned(n, u0, u1), turned(n, f0, f1), fore), w); }
      if (part == 5.0 && (mode != 3.0 || rest < 0.05)) q = vec3(0.0, 1.1, 0.0);
      float high = smoothstep(0.88, 1.42, p.y), nod = stays ? (mode < 4.5 || mode > 6.5 ? 0.06 : 0.16) + 0.05 * sin(aS.y * 0.31 + hold) : mode == 3.0 ? 0.30 * rest : mode == 2.0 ? 0.07 * rest * sin(24.0 * through) : 0.0, turn = -twist * 0.9 * high; if (part > 5.5 || part == 3.0) { q.yz = vec2(1.49, 0.0) + swung(q.yz - vec2(1.49, 0.0), -nod); m.yz = swung(m.yz, -nod); turn = stays ? 0.45 * sin(aS.y * 0.23 + hold) * sin(aS.y * 0.11 + 2.0 * hold) : 0.25 * rest * sin(5.0 * through + hold) * step(mode, 2.5); }
      float ct = cos(turn), st = sin(turn); q.xz = vec2(q.x * ct + q.z * st, q.z * ct - q.x * st); m.xz = vec2(m.x * ct + m.z * st, m.z * ct - m.x * st); q.z += high * (0.085 * run + 0.012); q.y += drop; }
    q.x += weight * smoothstep(0.1, 0.95, p.y); walkAt = q; walkN = m;
  }
`;
