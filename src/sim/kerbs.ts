// Where the tarmac ends and the pavement starts, for every road and street that meet, worked out together. Each stretch with nothing else near
// it can be laid as a plain ribbon. Everywhere else, at junctions, bends and where a street comes out on a main road at a slant, one outline
// goes round all of them: corners are rounded, the pavement keeps its width, and nothing runs across anybody else's lanes.
// Nothing here draws or touches the page. Metres, x east and y north.

/** One road or street, as somewhere to drive: `half` is the middle to the kerb, `pave` the pavement outside that. */
export interface Course { /** Its own number. A small street has its number in the streets file, a main road -1 less its place in the map's list. */ id: number; half: number; pave: number; /** Corners with another like it are rounded this much. */ round: number; x: number[]; y: number[]; /** How high it runs at each point, if it is not simply laid on the ground. */ h?: number[]; /** What stands at each end. */ ends?: [End, End]; /** How far along it counts from at its first point. */ s0?: number; /** The deck of a bridge, which has its own surface: it opens the kerb, and nothing is laid on it. */ deck?: boolean }
/** The end of a line: cut square, with a round patch of tarmac `disc` metres across its middle on top of that. */
export interface End { disc: number; /** It meets something there. */ joined: boolean; /** The road goes on, but not in here. */ open?: boolean }
/** A piece of a course with no sharp bend in it. */
interface Leg { c: Course; x: Float64Array; y: Float64Array; /** Metres along the course. */ s: Float64Array; a: End; b: End; n: number; /** The place of its first point among those of the course. */ from: number; /** What is known of each step along it, plus one: see `state`. */ known: Uint8Array; step: number }
/** What one leg looks like from a spot: metres to its kerb (below 0 on its tarmac), the way straight off it, and how far along the course that is. */
export interface Hit { leg: Leg; d: number; gx: number; gy: number; s: number; h: number }
/** A stretch of a course, in metres along it. */
export type Span = [from: number, to: number];
/** One arm of a street up to a junction, or the bare middle of one: `lane` is where its tarmac can be laid as a ribbon, `side` where its pavements can. */
export interface Run { c: Course; lane: Span; side: Span | null; /** Whether a real junction lies at either end, and not just a bend or the end of the street. */ meet: [boolean, boolean]; /** The junction is with a main road. */ main: [boolean, boolean] }
/** A flat patch: an outline with holes, x and y by turns, and how far each corner is from the kerb. */
export interface Patch { rim: number[]; holes: number[][] }

const CELL = 24, SEE = 9, SHARP = Math.cos(0.42), TIGHT = 1.2, KERB = 0.3, UNDER = 0.06, SCRAP = 14, ISLE = 14; // the kerb goes a little way in under the tarmac, and the pavement under the kerb, so that no gap shows
/** Width of the kerb stones, as the outlines have them. */ export const STONE = KERB;
/** Shortest stretch laid as a ribbon, in steps of about 1.5 m. */ const LEAST = 3;
const key = (i: number, j: number) => (i + 8000) * 20000 + j + 8000;
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What a box holds: tarmac, kerbstones, and pavement behind them. */
export interface Paving { tar: Patch[]; stone: Patch[]; slab: Patch[] }
export class Kerbs {
  readonly legs: Leg[] = []; private of = new Map<number, Leg[]>(); private hits: Hit[] = []; private pool: Hit[] = [];
  // Every straight piece of every leg: where it starts, the way it runs, how long it is, whose it is. Then which of them come near each square of the map.
  private ax: Float64Array; private ay: Float64Array; private ux: Float64Array; private uy: Float64Array; private len: Float64Array; private who: Int32Array; private nth: Int32Array; private cells = new Map<number, number>(); private start: Int32Array; private list: Int32Array;
  constructor(courses: Iterable<Course>) {
    for (const c of courses) this.add(c); let n = 0; for (const l of this.legs) n += l.n - 1; const F = () => new Float64Array(n); this.ax = F(); this.ay = F(); this.ux = F(); this.uy = F(); this.len = F(); this.who = new Int32Array(n); this.nth = new Int32Array(n); let k = 0;
    this.legs.forEach((l, w) => { for (let i = 0; i + 1 < l.n; i++, k++) { const dx = l.x[i + 1] - l.x[i], dy = l.y[i + 1] - l.y[i], L = Math.hypot(dx, dy) || 1; this.ax[k] = l.x[i]; this.ay[k] = l.y[i]; this.ux[k] = dx / L; this.uy[k] = dy / L; this.len[k] = L; this.who[k] = w; this.nth[k] = i; } });
    const count: number[] = [], pairs: number[] = []; for (k = 0; k < n; k++) {
      const l = this.legs[this.who[k]], i = this.nth[k], r = Math.max(l.c.half, i ? 0 : l.a.disc, i + 2 === l.n ? l.b.disc : 0) + SEE, L = this.len[k], m = Math.max(1, Math.ceil(L / CELL)), was: number[] = []; let old = was;
      for (let p = 0; p < m; p++) { const x0 = this.ax[k] + (this.ux[k] * L * p) / m, y0 = this.ay[k] + (this.uy[k] * L * p) / m, x1 = this.ax[k] + (this.ux[k] * L * (p + 1)) / m, y1 = this.ay[k] + (this.uy[k] * L * (p + 1)) / m, now: number[] = []; for (let a = Math.floor((Math.min(x0, x1) - r) / CELL); a <= Math.floor((Math.max(x0, x1) + r) / CELL); a++) for (let b = Math.floor((Math.min(y0, y1) - r) / CELL); b <= Math.floor((Math.max(y0, y1) + r) / CELL); b++) { const q = key(a, b); now.push(q); if (old.includes(q)) continue; let c = this.cells.get(q); if (c === undefined) { this.cells.set(q, (c = count.length)); count.push(0); } count[c]++; pairs.push(c, k); } old = now; }
    }
    this.start = new Int32Array(count.length + 1); for (let i = 0; i < count.length; i++) this.start[i + 1] = this.start[i] + count[i]; const at = this.start.slice(); this.list = new Int32Array(pairs.length / 2); for (let i = 0; i < pairs.length; i += 2) this.list[at[pairs[i]]++] = pairs[i + 1];
  }
  private add(c: Course) {
    const n = c.x.length, s = [c.s0 ?? 0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(c.x[i] - c.x[i - 1], c.y[i] - c.y[i - 1])); const [A, B] = c.ends ?? [{ disc: c.half, joined: false }, { disc: c.half, joined: false }], cut = [0], mine: Leg[] = [];
    for (let i = 1; i + 1 < n; i++) { const ax = c.x[i] - c.x[i - 1], ay = c.y[i] - c.y[i - 1], bx = c.x[i + 1] - c.x[i], by = c.y[i + 1] - c.y[i]; if (ax * bx + ay * by < SHARP * Math.hypot(ax, ay) * Math.hypot(bx, by)) cut.push(i); } cut.push(n - 1);
    const turn: End = { disc: c.half, joined: true }; for (let k = 0; k + 1 < cut.length; k++) { const u = cut[k], v = cut[k + 1] + 1, m = Math.max(2, Math.ceil((s[v - 1] - s[u]) / 1.5)), leg: Leg = { c, x: Float64Array.from(c.x.slice(u, v)), y: Float64Array.from(c.y.slice(u, v)), s: Float64Array.from(s.slice(u, v)), a: k ? turn : A, b: k + 2 < cut.length ? turn : B, n: v - u, from: u, known: new Uint8Array(m + 1), step: (s[v - 1] - s[u]) / m }; this.legs.push(leg); mine.push(leg); }
    const had = this.of.get(c.id); if (had) had.push(...mine); else this.of.set(c.id, mine);
  }
  /** Every leg whose kerb is within 9 m of a spot. What it returns is used again on the next call. */
  near(x: number, y: number): Hit[] {
    const out = this.hits; out.length = 0; const cell = this.cells.get(key(Math.floor(x / CELL), Math.floor(y / CELL))); if (cell === undefined) return out;
    for (let q = this.start[cell], z = this.start[cell + 1]; q < z; q++) {
      const k = this.list[q], ax = this.ax[k], ay = this.ay[k], ux = this.ux[k], uy = this.uy[k], L = this.len[k], px = x - ax, py = y - ay, f = px * ux + py * uy, v = px * uy - py * ux, leg = this.legs[this.who[k]], i = this.nth[k], half = leg.c.half, first = i === 0, last = i + 2 === leg.n, far = (first || last ? Math.max(half, first ? leg.a.disc : 0, last ? leg.b.disc : 0) : half) + SEE;
      if (v > far || v < -far || f < -far || f > L + far) continue; let d: number, gx: number, gy: number; const t = f < 0 ? 0 : f > L ? L : f, over = f - t, past = (over < 0 && first) || (over > 0 && last); if (past && (over < 0 ? leg.a.open : leg.b.open)) continue;
      if (past) { // past the end: cut square
        const o = Math.abs(over), w = Math.max(0, Math.abs(v) - half), e = over < 0 ? -1 : 1, sv = v < 0 ? -1 : 1; d = Math.sqrt(w * w + o * o); gx = (ux * e * o + uy * sv * w) / d; gy = (uy * e * o - ux * sv * w) / d;
        const disc = over < 0 ? leg.a.disc : leg.b.disc; if (disc > 0) { const r = Math.sqrt(v * v + o * o), m = r - disc; if (m < d) { d = m; gx = (ux * e * o + uy * v) / r; gy = (uy * e * o - ux * v) / r; } }
      } else { const ex = px - ux * t, ey = py - uy * t, r = Math.sqrt(ex * ex + ey * ey); d = r - half; if (r > 1e-9) { gx = ex / r; gy = ey / r; } else { gx = uy; gy = -ux; } }
      for (let e = 0; e < 2; e++) if (e ? last && leg.b.disc > half : first && leg.a.disc > half) { const disc = e ? leg.b.disc : leg.a.disc, qx = e ? px - ux * L : px, qy = e ? py - uy * L : py, r = Math.sqrt(qx * qx + qy * qy), m = r - disc; if (m < d) { d = m; gx = r > 1e-9 ? qx / r : ux; gy = r > 1e-9 ? qy / r : uy; } }
      if (d > SEE) continue; let had: Hit | null = null; for (const o of out) if (o.leg === leg) had = o; if (had && had.d <= d) continue; if (!had) { had = this.pool[out.length] ??= { leg, d, gx, gy, s: 0, h: NaN }; had.leg = leg; out.push(had); }
      had.d = d; had.gx = gx; had.gy = gy; had.s = leg.s[i] + t + (past ? over : 0); const H = leg.c.h, m = leg.from + i; had.h = H ? H[m] + (H[m + 1] - H[m]) * (t / L) : NaN;
    } return out;
  }
  /** Whether a course of some kind comes near a box. */
  touches(x0: number, y0: number, x1: number, y1: number, which: (c: Course) => boolean): boolean { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) { const c = this.cells.get(key(i, j)); if (c !== undefined) for (let q = this.start[c]; q < this.start[c + 1]; q++) if (which(this.legs[this.who[this.list[q]]].c)) return true; } return false; }
  /** Metres to the kerb line round everything here, corners rounded: below 0 on tarmac. `only` leaves some out. */
  edge(x: number, y: number, only?: (c: Course) => boolean): number { return this.line(this.near(x, y), only); }
  private line(H: Hit[], only?: (c: Course) => boolean): number {
    let m = 99; for (const h of H) if (h.d < m && (!only || only(h.leg.c))) m = h.d;
    for (let i = 0; i < H.length; i++) { const p = H[i]; if (p.d > 9 || (only && !only(p.leg.c))) continue; for (let j = i + 1; j < H.length; j++) {
      const q = H[j]; if (q.d > 9 || (only && !only(q.leg.c))) continue; const c = p.gx * q.gx + p.gy * q.gy; if (c > 0.995) continue;
      // Two kerbs that close in on each other very slowly: the point between them is cut off where it gets too narrow to stand on.
      if (c < -0.9) { const k = Math.max(-30, ((p.d + q.d) / 2 - TIGHT) / Math.max(0.08, Math.sqrt((1 + c) / 2))); if (k < m) m = k; continue; }
      // A circle that touches both kerbs. The sharper the corner between them, the smaller it is.
      const full = Math.min(p.leg.c.round, q.leg.c.round), R = c < 0 ? TIGHT + (full - TIGHT) * smooth(-0.92, -0.15, c) : full * (1 + 0.8 * c), a = R - p.d, b = R - q.d; if (a <= 0 || b <= 0 || a <= b * c || b <= a * c) continue; const k = R - Math.sqrt((a * a + b * b - 2 * a * b * c) / Math.max(1e-6, 1 - c * c)); if (k < m) m = Math.max(k, -30);
    } } return m;
  }
  /** How wide the pavement is here: that of the nearest street, easing from one to the next. */
  wide(x: number, y: number): number { return this.broad(this.near(x, y)); }
  private broad(H: Hit[]): number { let m = 99; for (const h of H) m = Math.min(m, h.d); let a = 0, w = 0; for (const h of H) { const k = 1 - (h.d - m) / 4; if (k > 0) { a += k * h.leg.c.pave; w += k; } } return w ? a / w : 0; }
  /** A spot on a course and the way it runs. */
  private at(leg: Leg, s: number): [number, number, number, number] { let i = 0; while (i + 2 < leg.n && leg.s[i + 1] < s) i++; const l = leg.s[i + 1] - leg.s[i] || 1, t = (s - leg.s[i]) / l, ux = (leg.x[i + 1] - leg.x[i]) / l, uy = (leg.y[i + 1] - leg.y[i]) / l; return [leg.x[i] + ux * t * l, leg.y[i] + uy * t * l, ux, uy]; }
  private done = new Map<number, Run[]>();
  /** What there is at a distance along a leg. 0: other tarmac. 1: only its own tarmac. 2: its pavements are its own as well. */
  private state(leg: Leg, s: number): 0 | 1 | 2 {
    const c = leg.c, [x, y, ux, uy] = this.at(leg, s); const alone = (o: number) => { const H = this.near(x + uy * o, y - ux * o); return H.length === 1 && H[0].d > -0.02; }; if (alone(c.half) && alone(-c.half)) return 2; let v: 1 | 2 = 2;
    for (const o of [0, -c.half * 0.5, c.half * 0.5, -c.half, c.half]) { const H = this.near(x + uy * o, y - ux * o); for (const h of H) if (h.leg !== leg && h.d < 0.3) return 0; if (Math.abs(o) === c.half && (Math.abs(this.line(H)) > 0.02 || Math.abs(this.broad(H) - c.pave) > 0.05)) v = 1; }
    if (v === 2) for (const o of [-c.half - c.pave, c.half + c.pave]) { const H = this.near(x + uy * o, y - ux * o); if (Math.abs(this.line(H) - c.pave) > 0.03 || Math.abs(this.broad(H) - c.pave) > 0.05) return 1; } return v;
  }
  /** The same at one of the steps along it, worked out once. */
  private step(leg: Leg, i: number): number { return (leg.known[i] ||= 1 + this.state(leg, leg.s[0] + i * leg.step)) - 1; }
  /** Whether a step is part of a stretch long enough to be laid. */
  private laid(leg: Leg, i: number, k: 1 | 2): boolean { const n = leg.known.length; if (i < 0 || i >= n || this.step(leg, i) < k) return false; let c = 1; for (let u = i - 1; u >= 0 && c < LEAST && this.step(leg, u) >= k; u--) c++; for (let u = i + 1; u < n && c < LEAST && this.step(leg, u) >= k; u++) c++; return c >= LEAST; }
  private spans(leg: Leg, k: 1 | 2): Span[] {
    const l: Span[] = [], n = leg.known.length - 1, S = (i: number) => leg.s[0] + i * leg.step, find = (a: number, b: number) => { for (let i = 0; i < 5; i++) { const m = (a + b) / 2; if (this.state(leg, m) >= k) a = m; else b = m; } return a; };
    for (let i = 0; i <= n; i++) { if (this.step(leg, i) < k) continue; let e = i; while (e < n && this.step(leg, e + 1) >= k) e++; if (e - i + 1 >= LEAST) l.push([i ? find(S(i), S(i - 1)) : leg.s[0], e < n ? find(S(e), S(e + 1)) : leg.s[leg.n - 1]]); i = e; } return l;
  }
  /** The stretches of a course that nothing else comes near. */
  runs(id: number): Run[] {
    let out = this.done.get(id); if (out) return out; this.done.set(id, (out = [])); for (const leg of this.of.get(id) ?? []) {
      const c = leg.c, s0 = leg.s[0], s1 = leg.s[leg.n - 1], sides = this.spans(leg, 2); for (const lane of this.spans(leg, 1)) {
        const inside = sides.filter((q) => q[0] >= lane[0] - 0.1 && q[1] <= lane[1] + 0.1), meet: [boolean, boolean] = [false, false], main: [boolean, boolean] = [false, false];
        for (const z of [0, 1] as const) { const e = lane[z] + (z ? 1.2 : -1.2); if (e < s0 - 2 || e > s1 + 2) continue; const [x, y, ux, uy] = this.at(leg, Math.max(s0, Math.min(s1, e))), arms = new Map<Leg, number>(); let sum = 0; for (const k of [0.2, 0.9, 2]) for (const h of this.near(x + (z ? ux : -ux) * k * c.half, y + (z ? uy : -uy) * k * c.half)) { if (h.leg === leg || h.d > 0.3) continue; const L = h.leg, through = h.s - L.s[0] > c.half * 0.5 && L.s[L.n - 1] - h.s > c.half * 0.5; arms.set(L, Math.max(arms.get(L) ?? 0, through ? 2 : 1)); if (L.c.id < 0) main[z] = true; } for (const v of arms.values()) sum += v; meet[z] = sum >= 2; if (!meet[z]) main[z] = false; }
        // Pavements in several bits: each bit has its ribbon, the tarmac goes with the first.
        out.push({ c, lane, side: inside[0] ?? null, meet, main }); for (const q of inside.slice(1)) out.push({ c, lane: [q[0], q[0]], side: q, meet: [false, false], main: [false, false] });
      }
    } return out;
  }
  /** How far a spot beside a course is from where its ribbon starts: above 0 where there is none, up to 12 m. */
  gap(h: Hit): number { const { leg, s } = h, i = (s - leg.s[0]) / leg.step, a = Math.floor(i), free = this.laid(leg, a, 2) && this.laid(leg, a + 1, 2); for (let k = 1; k < 9; k++) for (const u of [a + 1 - k, a + k]) if (this.laid(leg, u, 2) !== free) { const d = Math.max(0.01, (Math.abs(u - i) - 0.5) * leg.step); return free ? -d : d; } return free ? -12 : 12; }
  /** How far into a street from `s`, going up (1) or down (-1), a kerb stands on both sides for `room` metres on end, clear of the tarmac of any main road. Where streets meet at a slant one side has it long before the other. Infinity if that never comes within `most` metres. */
  mouth(c: Course, s: number, way: 1 | -1, most: number, room = 0): number {
    const l = this.rows(c, way > 0 ? s : s - most, way > 0 ? s + most : s, Array.from({ length: Math.floor(most / 0.5) }, (_, i) => s + way * i * 0.5)); if (way < 0) l.reverse(); const o = c.half + 0.25, main = (k: Course) => k.id < 0; let since = NaN;
    for (const q of l) { const at = Math.abs(q.s - s), side = (k: number, only?: (k: Course) => boolean) => this.edge(q.x + q.nx * k, q.y + q.ny * k, only); if (side(o) > 0.12 && side(-o) > 0.12 && (c.id < 0 || [-0.8, 0, 0.8].every((k) => side(k * c.half, main) > 0.3))) { if (Number.isNaN(since)) since = at; if (at - since >= room - 0.01) return since; } else since = NaN; } return Infinity;
  }
  /** The points of a course between two distances along it, with the way square to its right, mitred at bends. */
  rows(c: Course, from: number, to: number, stops: number[] = []): { x: number; y: number; nx: number; ny: number; s: number; h: number }[] {
    const legs = this.of.get(c.id)!, leg = legs.find((l) => l.s[0] <= (from + to) / 2 && l.s[l.n - 1] >= (from + to) / 2) ?? legs[0], S = [from, to, ...stops.filter((s) => s > from + 0.05 && s < to - 0.05)]; for (let i = 1; i + 1 < leg.n; i++) if (leg.s[i] > from + 0.05 && leg.s[i] < to - 0.05) S.push(leg.s[i]); S.sort((a, b) => a - b);
    return S.filter((s, i) => !i || s - S[i - 1] > 0.02).map((s) => { const [x, y, ux, uy] = this.at(leg, s); let nx = uy, ny = -ux, h = 0; for (let i = 1; i + 1 < leg.n; i++) if (Math.abs(leg.s[i] - s) < 0.03) { const l = leg.s[i + 1] - leg.s[i] || 1, vx = (leg.x[i + 1] - leg.x[i]) / l, vy = (leg.y[i + 1] - leg.y[i]) / l, k = 1 + ux * vx + uy * vy; nx = (uy + vy) / k; ny = -(ux + vx) / k; } if (c.h) { let i = 0; while (i + 2 < leg.n && leg.s[i + 1] < s) i++; const o = leg.from + i, t = (s - leg.s[i]) / (leg.s[i + 1] - leg.s[i] || 1); h = c.h[o] + (c.h[o + 1] - c.h[o]) * t; } return { x, y, nx, ny, s, h }; });
  }
  /** Whether a spot belongs to a stretch that is laid as a ribbon. */
  plain(H: Hit[]): boolean { let b: Hit | null = null; for (const h of H) if (!b || h.d < b.d) b = h; if (!b || b.leg.c.deck || b.d > b.leg.c.pave + 1) return true; const leg = b.leg, i = (b.s - leg.s[0]) / leg.step, a = Math.floor(i); return i >= 0 && i <= leg.known.length - 1 && this.laid(leg, a, 2) && (i === a || this.laid(leg, a + 1, 2)); }

  /** The tarmac and pavement that no ribbon covers in a box, on a grid of `g` metres. `fine` is how closely curves are followed, `skip` a line to keep out of: only where it is above 0 is anything laid. Neighbouring boxes on the same grid fit together. */
  fill(x0: number, y0: number, x1: number, y1: number, g: number, fine = 0.04, skip?: (x: number, y: number, H: Hit[]) => number): Paving { const w = this.filling(x0, y0, x1, y1, g, fine, skip); for (;;) { const r = w.next(); if (r.done) return r.value; } }
  /** The same in small steps, for while she is under way: a whole box takes a good computer 30 ms. */
  *filling(x0: number, y0: number, x1: number, y1: number, g: number, fine = 0.04, skip?: (x: number, y: number, H: Hit[]) => number): Generator<void, Paving, void> {
    const nx = Math.round((x1 - x0) / g), ny = Math.round((y1 - y0) / g), W = nx + 1, need = new Uint8Array(nx * ny), segs = new Set<number>(); let any = false;
    for (let i = Math.floor((x0 - SEE) / CELL); i <= Math.floor((x1 + SEE) / CELL); i++) for (let j = Math.floor((y0 - SEE) / CELL); j <= Math.floor((y1 + SEE) / CELL); j++) { const c = this.cells.get(key(i, j)); if (c !== undefined) for (let q = this.start[c]; q < this.start[c + 1]; q++) segs.add(this.list[q]); }
    // Squares round every stretch that no ribbon covers.
    for (const q of segs) {
      yield; const leg = this.legs[this.who[q]]; if (leg.c.deck) continue; const i0 = this.nth[q], a = (leg.s[i0] - leg.s[0]) / leg.step, b = (leg.s[i0 + 1] - leg.s[0]) / leg.step, m = Math.max(leg.c.half, leg.a.disc, leg.b.disc) + leg.c.pave + 1.6;
      for (let k = Math.floor(a); k <= Math.ceil(b); k++) {
        const d = Math.max(0, Math.min(this.len[q], (k - a) * leg.step)), x = this.ax[q] + this.ux[q] * d, y = this.ay[q] + this.uy[q] * d; if (x < x0 - m || x > x1 + m || y < y0 - m || y > y1 + m) continue; const end = k <= 0 || k >= leg.known.length - 1; if (!end && this.laid(leg, k, 2)) continue;
        for (let j = Math.max(0, Math.floor((y - m - y0) / g)); j <= Math.min(ny - 1, Math.floor((y + m - y0) / g)); j++) for (let i = Math.max(0, Math.floor((x - m - x0) / g)); i <= Math.min(nx - 1, Math.floor((x + m - x0) / g)); i++) if (!need[j * nx + i]) { need[j * nx + i] = this.plain(this.near(x0 + (i + 0.5) * g, y0 + (j + 0.5) * g)) ? 2 : 1; if (need[j * nx + i] === 1) any = true; }
      }
    }
    const none = { tar: [], stone: [], slab: [] }; if (!any) return none; const cells: number[] = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let on = false; for (let v = Math.max(0, j - 1); v <= Math.min(ny - 1, j + 1) && !on; v++) for (let u = Math.max(0, i - 1); u <= Math.min(nx - 1, i + 1); u++) if (need[v * nx + u] === 1) { on = true; break; } if (on) cells.push(j * nx + i); }
    /** It goes in under the end of each ribbon by about a metre and a half, cut square across. */
    const room = (x: number, y: number, H: Hit[]) => { let b: Hit | null = null; for (const h of H) if (!b || h.d < b.d) b = h; const k = !b ? 1 : b.leg.c.deck ? 1 : this.gap(b) + 1.5; return skip ? Math.min(k, skip(x, y, H)) : k; };
    const F = new Float64Array(W * (ny + 1)).fill(NaN), P = new Float64Array(F.length), K = new Float64Array(F.length).fill(1), at = (k: number) => { if (!Number.isNaN(F[k])) return; const x = x0 + (k % W) * g, y = y0 + Math.floor(k / W) * g, H = this.near(x, y); F[k] = this.line(H); P[k] = F[k] - this.broad(H); K[k] = room(x, y, H); };
    type V = [x: number, y: number, f: number, p: number, k: number]; const probe = (x: number, y: number): V => { const H = this.near(x, y), f = this.line(H); return [x, y, f, f - this.broad(H), room(x, y, H)]; }, cut = new Map<string, V>();
    /** The part of a small shape where a value is on one side of a limit. The spot where an edge crosses it is found on the real line. */
    const clip = (p: V[], n: 2 | 3 | 4, lim: number, over: boolean): V[] => { const o: V[] = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], u = over ? a[n] - lim : lim - a[n], v = over ? b[n] - lim : lim - b[n]; if (u >= 0) o.push(a); if (u >= 0 !== v >= 0) { const fwd = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]), A = fwd ? a : b, B = fwd ? b : a, id = `${n},${lim},${A[0]},${A[1]},${B[0]},${B[1]}`; let q = cut.get(id); if (!q) { let lo = A, hi = B; for (let r = 0; r < 5; r++) { const t = Math.max(0.04, Math.min(0.96, (lim - lo[n]) / (hi[n] - lo[n] || 1))); q = probe(lo[0] + (hi[0] - lo[0]) * t, lo[1] + (hi[1] - lo[1]) * t); if (Math.abs(q[n] - lim) < 0.004) break; if (q[n] > lim === lo[n] > lim) lo = q; else hi = q; } q![n] = lim; cut.set(id, q!); } o.push(q!); } } return o.length > 2 ? o : []; };
    const tar: V[][] = [], stone: V[][] = [], slab: V[][] = [];
    let turn = 0; for (const c of cells) {
      if (!(++turn % 24)) yield; const i = c % nx, j = Math.floor(c / nx), k = [j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i]; k.forEach(at); let q = k.map((n): V => [x0 + (n % W) * g, y0 + Math.floor(n / W) * g, F[n], P[n], K[n]]); if (q.some((v) => v[4] < 0)) { q = clip(q, 4, 0, true); if (!q.length) continue; }
      if (q.every((v) => v[2] <= 0)) { tar.push(q); continue; } if (q.every((v) => v[3] >= 0)) continue; const t = clip(q, 2, 0, false); if (t.length) tar.push(t); const r = clip(q, 2, -UNDER, true), a = r.length ? clip(r, 2, KERB, false) : []; if (a.length) stone.push(a); const b = r.length ? clip(r, 2, KERB - UNDER, true) : [], e = b.length ? clip(b, 3, 0, false) : []; if (e.length) slab.push(e);
    } // Between two corners on a curve the line is followed more closely.
    const curve = function* (l: Patch[], lims: number[], rim: boolean): Generator<void, Patch[], void> {
      const bend = (ax: number, ay: number, bx: number, by: number, lim: number, out: number[], deep: number) => { const L = Math.hypot(bx - ax, by - ay); if (L < 12 * fine || deep > 3) return; const nx = (by - ay) / L, ny = -(bx - ax) / L, V = (o: number) => { const v = probe((ax + bx) / 2 + nx * o, (ay + by) / 2 + ny * o); return lim > 50 ? v[3] : v[2] - lim; }; let o = 0, v = V(0); if (Math.abs(v) < fine || Math.abs(v) > L * 0.45) return; const w = V(0.05) - v, dir = w > 0 ? -1 : 1; let a = 0, b = NaN; for (let k = 0; k < 4; k++) { o = a + dir * v; const u = V(o); if (Math.abs(u) < 0.01) { b = o; break; } a = o; v = u; b = o; } if (!(Math.abs(b) < L * 0.6)) return; const x = (ax + bx) / 2 + nx * b, y = (ay + by) / 2 + ny * b; bend(ax, ay, x, y, lim, out, deep + 1); out.push(x, y); bend(x, y, bx, by, lim, out, deep + 1); };
      const loop = function* (p: number[]) { const o: number[] = [], n = p.length, on = (i: number) => { const v = probe(p[i], p[i + 1]); for (const lim of lims) if (Math.abs(v[2] - lim) < 0.03) return lim; return rim && Math.abs(v[3]) < 0.03 ? 99 : NaN; }; const K = Array.from({ length: n / 2 }, (_, i) => on(2 * i)); for (let i = 0; i < n; i += 2) { const k = (i + 2) % n; if (i % 32 === 30) yield; o.push(p[i], p[i + 1]); if (K[i / 2] === K[k / 2] && !edge(p[i], p[i + 1], p[k], p[k + 1])) bend(p[i], p[i + 1], p[k], p[k + 1], K[i / 2], o, 0); } return o; }; const edge = (ax: number, ay: number, bx: number, by: number) => (Math.abs(ax - bx) < 1e-6 && (Math.abs(ax - x0) < 1e-6 || Math.abs(ax - x1) < 1e-6)) || (Math.abs(ay - by) < 1e-6 && (Math.abs(ay - y0) < 1e-6 || Math.abs(ay - y1) < 1e-6));
      const out: Patch[] = []; for (const q of l) { const rim = yield* loop(q.rim), holes: number[][] = []; for (const h of q.holes) holes.push(yield* loop(h)); out.push({ rim, holes }); yield; } return out;
    };
    const box = [x0, y0, x1, y1] as const, size = (h: number[]) => { let a = 0; for (let i = 0; i < h.length; i += 2) { const k = (i + 2) % h.length; a += h[i] * h[k + 1] - h[k] * h[i + 1]; } return Math.abs(a) / 2; };
    // A scrap of pavement with tarmac all round it goes under, and a scrap of grass between pavements is paved over.
    const holes = (l: Patch[], keep: (h: number[]) => boolean) => l.map((q) => ({ rim: q.rim, holes: q.holes.filter(keep) }));
    const T = join(tar, ...box); yield; const Q = join(stone, ...box); yield; const B = join(slab, ...box); yield; return { tar: yield* curve(holes(T, (h) => size(h) > ISLE), [0], false), stone: yield* curve(Q, [-UNDER, KERB], false), slab: yield* curve(holes(B, (h) => size(h) > SCRAP || !h.every((_, i) => i & 1 || probe(h[i], h[i + 1])[3] > -0.05)), [KERB - UNDER], true) };
  }
}

/** Small shapes side by side made into large ones: what two of them share is dropped, the rest is followed round, and points on a straight line go. */
function join(shapes: [number, number, ...number[]][][], x0: number, y0: number, x1: number, y1: number): Patch[] {
  const next = new Map<string, [string, number, number][]>(), id = (v: readonly number[]) => `${Math.round(v[0] * 500)},${Math.round(v[1] * 500)}`, at = new Map<string, [number, number]>();
  for (const s of shapes) for (let i = 0; i < s.length; i++) { const a = s[i], b = s[(i + 1) % s.length], A = id(a), B = id(b); if (A === B) continue; at.set(A, [a[0], a[1]]); at.set(B, [b[0], b[1]]); const back = next.get(B), k = back?.findIndex((q) => q[0] === A) ?? -1; if (k >= 0) { back!.splice(k, 1); if (!back!.length) next.delete(B); } else { const l = next.get(A), e: [string, number, number] = [B, b[0] - a[0], b[1] - a[1]]; if (l) l.push(e); else next.set(A, [e]); } }
  const outer: { p: number[]; a: number }[] = [], inner: number[][] = []; while (next.size) {
    const from = next.keys().next().value as string, loop: [number, number][] = []; let q = from, dx = 0, dy = 0; do { const l = next.get(q); if (!l) break; loop.push(at.get(q)!); let k = 0; if (l.length > 1) { let best = -9; l.forEach((e, i) => { /* the sharpest turn to the left keeps two shapes that touch at a corner apart */ const t = Math.atan2(dx * e[2] - dy * e[1], dx * e[1] + dy * e[2]); if (t > best) { best = t; k = i; } }); } const [e] = l.splice(k, 1); if (!l.length) next.delete(q); q = e[0]; dx = e[1]; dy = e[2]; } while (q !== from);
    const p = straight(loop, (v) => Math.abs(v[0] - x0) < 1e-6 || Math.abs(v[0] - x1) < 1e-6 || Math.abs(v[1] - y0) < 1e-6 || Math.abs(v[1] - y1) < 1e-6); if (p.length < 6) continue; let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } if (a > 0.02) outer.push({ p, a }); else if (a < -0.02) inner.push(p);
  }
  const out = outer.sort((a, b) => a.a - b.a).map(({ p }): Patch => ({ rim: p, holes: [] })); for (const h of inner) { const o = out.find((q) => within(q.rim, h[0], h[1])); if (o) o.holes.push(h); } return out;
}
const within = (p: number[], x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
/** Drops points within 2 cm of the line between those that stay. A crossing of the edge of the box stays, so that the next box fits. */
function straight(l: [number, number][], keep: (v: [number, number]) => boolean): number[] {
  const n = l.length; if (n < 3) return []; const hold = l.map((v, i) => { const a = l[(i + n - 1) % n], b = l[(i + 1) % n]; return keep(v) && !(keep(a) && keep(b) && Math.abs((v[0] - a[0]) * (b[1] - a[1]) - (v[1] - a[1]) * (b[0] - a[0])) < 1e-6); }); let from = hold.indexOf(true); if (from < 0) { let m = Infinity; l.forEach((v, i) => { if (v[0] + v[1] * 1e-3 < m) { m = v[0] + v[1] * 1e-3; from = i; } }); hold[from] = true; }
  const out: number[] = [], thin = (a: number, b: number) => { const [ax, ay] = l[a % n], [bx, by] = l[b % n], L = Math.hypot(bx - ax, by - ay); let m = 0.035, k = -1; for (let i = a + 1; i < b; i++) { const [x, y] = l[i % n], d = L < 1e-6 ? Math.hypot(x - ax, y - ay) : Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / L; if (d > m) { m = d; k = i; } } if (k >= 0) { thin(a, k); thin(k, b); } else out.push(ax, ay); };
  let a = from; for (let i = from + 1; i <= from + n; i++) if (hold[i % n]) { thin(a, i); a = i; } return out;
}

/** Kerbs of a main road, the way `roadMaterial` paints it: how far out the tarmac goes, and the lanes on it. */
export const kerbOf = (r: { half: number; lanes: number[] }): number => Math.max(r.half - (r.half >= 7.5 ? 2.6 : 0.85), Math.min(Math.max(0, ...r.lanes.map(Math.abs)) + 1.5, r.half - 0.3));
interface Main { p: number[]; h?: number[]; half: number; lanes: number[]; e?: [number, number]; gate?: number; own?: boolean; /** Half the width of a small street that carries on from its start or its end, where no other main road does. */ tip?: [number, number] }
/** What stands at either end of every main road: where several meet they are cut square in the middle of the junction, a bend is rounded off, and the end of a road is wide enough to turn round. */
export function mainEnds(roads: readonly Main[]): [End, End][] {
  const at = new Map<number, { i: number; z: 0 | 1; dx: number; dy: number }[]>(); roads.forEach((r, i) => { if (!r.e) return; const n = r.p.length / 2; for (const z of [0, 1] as const) { const a = z ? n - 1 : 0, b = z ? n - 2 : 1, dx = r.p[2 * b] - r.p[2 * a], dy = r.p[2 * b + 1] - r.p[2 * a + 1], l = Math.hypot(dx, dy) || 1, q = { i, z, dx: dx / l, dy: dy / l }, k = at.get(r.e[z]); if (k) k.push(q); else at.set(r.e[z], [q]); } });
  const out = roads.map((r): [End, End] => { const o = kerbOf(r); return [{ disc: o, joined: false }, { disc: o, joined: false }]; }); for (const A of at.values()) {
    const own = (q: { i: number }) => kerbOf(roads[q.i]); if (A.length === 1) { const r = roads[A[0].i]; if (r.gate === undefined && !r.own) out[A[0].i][A[0].z] = r.tip?.[A[0].z] ? { disc: Math.min(own(A[0]), r.tip[A[0].z]), joined: true } : { disc: Math.max(own(A[0]) + 1.5, 9.5), joined: false }; continue; }
    // A gap of more than half the way round between two of them needs filling, or there is a notch on the outside of the bend.
    A.sort((a, b) => Math.atan2(a.dy, a.dx) - Math.atan2(b.dy, b.dx)); for (const q of A) out[q.i][q.z] = { disc: 0, joined: true }; A.forEach((q, k) => { const o = A[(k + 1) % A.length]; let t = Math.atan2(o.dy, o.dx) - Math.atan2(q.dy, q.dx); if (t <= 0) t += 2 * Math.PI; if (t > Math.PI + 0.01) { const d = Math.min(own(q), own(o)); for (const v of [q, o]) out[v.i][v.z].disc = Math.max(out[v.i][v.z].disc, d); } });
  } return out;
}

/** Roads that simply carry on into one another, as one line. `parts` says which roads, where along the line each starts, and whether it runs the other way. */
export interface Chain extends Main { x: number[]; y: number[]; s: number[]; parts: { road: number; s: number; back: boolean }[] }
export function chains(roads: readonly Main[]): Chain[] {
  const at = new Map<number, { i: number; z: 0 | 1 }[]>(), done = new Set<number>(), out: Chain[] = []; roads.forEach((r, i) => { if (r.e) for (const z of [0, 1] as const) { const l = at.get(r.e[z]); if (l) l.push({ i, z }); else at.set(r.e[z], [{ i, z }]); } });
  const way = (i: number, z: 0 | 1) => { const p = roads[i].p, n = p.length / 2, a = z ? n - 1 : 0, b = z ? n - 2 : 1, dx = p[2 * b] - p[2 * a], dy = p[2 * b + 1] - p[2 * a + 1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
  /** The road that carries on where this one ends. */
  const next = (i: number, z: 0 | 1): { i: number; z: 0 | 1 } | null => { const r = roads[i], l = r.e ? at.get(r.e[z])! : []; if (l.length !== 2) return null; const o = l[0].i === i && l[0].z === z ? l[1] : l[0], q = roads[o.i]; if (o.i === i || q.own || q.gate !== undefined || q.half !== r.half || Math.abs(kerbOf(q) - kerbOf(r)) > 0.01 || !q.h !== !r.h) return null; const [ax, ay] = way(i, z), [bx, by] = way(o.i, o.z); return ax * bx + ay * by < -SHARP ? o : null; };
  roads.forEach((r, i) => {
    if (done.has(i)) return; done.add(i); if (r.own || r.gate !== undefined) { out.push(chain([{ road: i, back: false }])); return; } const l = [{ road: i, back: false }];
    for (const z of [1, 0] as const) { let q = { i, z } as { i: number; z: 0 | 1 }; for (;;) { const o = next(q.i, q.z); if (!o || done.has(o.i)) break; done.add(o.i); if (z) l.push({ road: o.i, back: o.z === 1 }); else l.unshift({ road: o.i, back: o.z === 0 }); q = { i: o.i, z: o.z ? 0 : 1 }; } } out.push(chain(l));
  }); return out;
  function chain(l: { road: number; back: boolean }[]): Chain {
    const first = roads[l[0].road], x: number[] = [], y: number[] = [], h: number[] = [], s: number[] = [], parts: Chain['parts'] = []; for (const { road, back } of l) { const r = roads[road], n = r.p.length / 2; parts.push({ road, s: s[s.length - 1] ?? 0, back }); for (let k = x.length ? 1 : 0; k < n; k++) { const i = back ? n - 1 - k : k, X = r.p[2 * i], Y = r.p[2 * i + 1], d = x.length ? Math.hypot(X - x[x.length - 1], Y - y[y.length - 1]) : 0; if (x.length && d < 0.01) continue; s.push((s[s.length - 1] ?? 0) + d); x.push(X); y.push(Y); h.push(r.h?.[i] ?? 2); } }
    const z = roads[l[l.length - 1].road], e = first.e && z.e ? [first.e[l[0].back ? 1 : 0], z.e[l[l.length - 1].back ? 0 : 1]] as [number, number] : undefined; return { x, y, h, s, parts, p: x.flatMap((v, i) => [v, y[i]]), half: first.half, lanes: first.lanes, e, gate: first.gate, own: first.own };
  }
}
/** Part of a main road as a course: from one of its points to another. */
export const mainCourse = (c: Chain, id: number, ends: [End, End], a = 0, b = c.x.length - 1): Course => { const o = kerbOf(c); return { id: -1 - id, half: o, pave: c.half - o, round: 6.5, x: c.x.slice(a, b + 1), y: c.y.slice(a, b + 1), h: c.h!.slice(a, b + 1), s0: c.s[a], ends: [a ? OPEN : ends[0], b < c.x.length - 1 ? OPEN : ends[1]], deck: c.own || c.gate !== undefined }; };
const OPEN: End = { disc: 0, joined: true, open: true };
/** Every place where main roads meet, bend sharply or end, with the kerbs there, and for each road the part that is a plain ribbon. */
export function crossroads(all: readonly Chain[]): { zones: { kerbs: Kerbs; box: [number, number, number, number]; arms: number }[]; cut: [number, number][]; meets: [boolean, boolean][] } {
  const ends = mainEnds(all), top = new Map<number, number>(), find = (n: number): number => { let v = n; while (top.get(v) !== undefined && top.get(v) !== v) v = top.get(v)!; return v; }, plain = (c: Chain) => !c.own && c.gate === undefined, by = new Map<number, number[]>(); all.forEach((c, i) => { if (c.e) for (const e of c.e) { const l = by.get(e); if (l) { if (!l.includes(i)) l.push(i); } else by.set(e, [i]); } });
  for (const c of all) if (c.e && plain(c) && c.s[c.s.length - 1] < 60) top.set(find(c.e[0]), find(c.e[1])); const group = new Map<number, Set<number>>(); for (const e of by.keys()) { const g = find(e), l = group.get(g); if (l) l.add(e); else group.set(g, new Set([e])); }
  const cut = all.map((c): [number, number] => [0, c.s[c.s.length - 1]]), meets = all.map((): [boolean, boolean] => [false, false]), zones: { kerbs: Kerbs; box: [number, number, number, number]; arms: number }[] = [];
  for (const nodes of group.values()) {
    const arms = new Set([...nodes].flatMap((e) => by.get(e)!)), mine = [...arms].filter((i) => plain(all[i])), count = [...arms].reduce((s, i) => s + (nodes.has(all[i].e![0]) ? 1 : 0) + (nodes.has(all[i].e![1]) ? 1 : 0), 0); if (!mine.length || (count === 2 && mine.length < 2 && nodes.size === 1 && arms.size > 1)) continue; // the end of a bridge: the road runs right up to it
    const list: Course[] = []; for (const i of arms) { if (!plain(all[i]) && !all[i].h) continue; const c = all[i], n = c.x.length - 1, L = c.s[n], A = nodes.has(c.e![0]), B = nodes.has(c.e![1]); if (L < 620 || (A && B)) { list.push(mainCourse(c, i, [A ? ends[i][0] : OPEN, B ? ends[i][1] : OPEN])); continue; } if (A) { let k = 1; while (k < n && c.s[k] < 260) k++; list.push(mainCourse(c, i, ends[i], 0, k)); } else { let k = n - 1; while (k > 0 && L - c.s[k] < 260) k--; list.push(mainCourse(c, i, ends[i], k, n)); } }
    const kerbs = new Kerbs(list); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const see = (x: number, y: number, r: number) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
    for (const i of mine) { const c = all[i], L = c.s[c.s.length - 1], side = kerbs.runs(-1 - i).flatMap((r) => (r.side ? [r.side] : [])), A = nodes.has(c.e![0]), B = nodes.has(c.e![1]), r = c.half + 14, big = side.filter((q) => q[1] - q[0] > 3); const a = A ? big[0]?.[0] ?? L : 0, b = B ? big[big.length - 1]?.[1] ?? 0 : L; if (A) { cut[i][0] = a; meets[i][0] = arms.size > 2 || count > 2; } if (B) { cut[i][1] = b; meets[i][1] = arms.size > 2 || count > 2; }
      c.s.forEach((s, k) => { if ((A && s <= a + 1) || (B && s >= b - 1)) see(c.x[k], c.y[k], r); }); const spot = (s: number) => { let k = 0; while (k + 2 < c.s.length && c.s[k + 1] < s) k++; const t = (s - c.s[k]) / (c.s[k + 1] - c.s[k] || 1); see(c.x[k] + (c.x[k + 1] - c.x[k]) * t, c.y[k] + (c.y[k + 1] - c.y[k]) * t, r); }; if (A) spot(Math.min(L, a)); if (B) spot(Math.max(0, b)); if (cut[i][1] < cut[i][0]) cut[i][1] = cut[i][0]; }
    if (x0 < x1) zones.push({ kerbs, box: [x0, y0, x1, y1], arms: count });
  } return { zones, cut, meets };
}

/** A line as the ends are worked out from: a small street, or a stretch of main road that lies on the ground. */
export interface Track { id: number; half: number; p: number[]; s: number[] }
/** Where each small street really ends: on the middle of the road it runs into, not short of it or sticking out on the far side. `level` says whether a street at one spot can join a main road at another. */
export function streetEnds(small: readonly Track[], mains: readonly Track[], level: (road: number, s: number, x: number, y: number) => boolean): { p: number[]; s0: number; ends: [End, End] }[] {
  const all = [...small, ...mains], C = 30, cells = new Map<number, number[]>(); all.forEach((l, n) => { for (let i = 0; i + 3 < l.p.length; i += 2) { const L = Math.hypot(l.p[i + 2] - l.p[i], l.p[i + 3] - l.p[i + 1]), m = Math.max(1, Math.ceil(L / C)), seen = new Set<number>(), r = l.half + 4; for (let k = 0; k <= m; k++) { const x = l.p[i] + ((l.p[i + 2] - l.p[i]) * k) / m, y = l.p[i + 1] + ((l.p[i + 3] - l.p[i + 1]) * k) / m; for (const u of [-r, r]) for (const v of [-r, r]) seen.add(key(Math.floor((x + u) / C), Math.floor((y + v) / C))); } for (const q of seen) { const c = cells.get(q); if (c) c.push(n, i / 2); else cells.set(q, [n, i / 2]); } } });
  const nearest = (n: number, x: number, y: number, but: number) => { const best = new Map<number, { l: Track; d: number; s: number; x: number; y: number }>(), c = cells.get(key(Math.floor(x / C), Math.floor(y / C))) ?? []; for (let q = 0; q < c.length; q += 2) { const l = all[c[q]], i = c[q + 1], ax = l.p[2 * i], ay = l.p[2 * i + 1], dx = l.p[2 * i + 2] - ax, dy = l.p[2 * i + 3] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), X = ax + dx * t, Y = ay + dy * t, d = Math.hypot(x - X, y - Y), s = l.s[i] + t * (l.s[i + 1] - l.s[i]); if (c[q] === n && Math.abs(s - but) < 40) continue; if (d >= l.half + 3.5) continue; const had = best.get(c[q]); if (!had || d < had.d) best.set(c[q], { l, d, s, x: X, y: Y }); } return best; };
  return small.map((l, n) => {
    const ends: [End, End] = [{ disc: l.half, joined: false }, { disc: l.half, joined: false }]; let p = l.p.slice(), s0 = 0; for (const z of [1, 0] as const) {
      const m = p.length, x = z ? p[m - 2] : p[0], y = z ? p[m - 1] : p[1], len = l.s[l.s.length - 1]; let bx = x, by = y; for (let i = 1; i < m / 2; i++) { const k = z ? m - 2 - 2 * i : 2 * i; bx = p[k]; by = p[k + 1]; if (Math.hypot(bx - x, by - y) > 5) break; } const L = Math.hypot(x - bx, y - by) || 1, tx = (x - bx) / L, ty = (y - by) / L;
      let to: { l: Track; d: number; s: number; x: number; y: number } | null = null, other = 0, meet: { x: number; y: number; d: number } | null = null; for (const [k, q] of nearest(n, x, y, z ? len : 0)) { if (q.l.id < 0 && !level(-1 - q.l.id, q.s, x, y)) continue; const T = q.l.s[q.l.s.length - 1], room = Math.max(2, l.half * 0.6); if (q.l.id < 0 || (q.s - q.l.s[0] > room && T - q.s > room)) { if (!to || q.d - q.l.half < to.d - to.l.half) to = q; } else { other = Math.max(other, q.l.half); if (k < n && q.d > 0.3 && (!meet || q.d < meet.d)) meet = q; } }
      if (to) {
        ends[z] = { disc: Math.min(l.half, to.l.half - 0.5), joined: true }; /* round, for where the other one ends here too */ const q = to.l.p; let hit: [number, number, number] | null = null; // where its last few metres cross the middle of the other
        for (let i = 0, back = 0; i + 1 < m / 2 && back < 22 && !hit; i++) { const a = z ? m - 2 - 2 * i : 2 * i, b = z ? a - 2 : a + 2, ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], el = Math.hypot(ex, ey) || 1; for (let k = 0; k + 3 < q.length; k += 2) { if (Math.abs(q[k] - x) > 400 && Math.abs(q[k + 2] - x) > 400) continue; const fx = q[k + 2] - q[k], fy = q[k + 3] - q[k + 1], D = ex * fy - ey * fx; if (Math.abs(D) < 1e-9) continue; const t = ((q[k] - p[a]) * fy - (q[k + 1] - p[a + 1]) * fx) / D, u = ((q[k] - p[a]) * ey - (q[k + 1] - p[a + 1]) * ex) / D; if (t < 0 || t > 1 || u < 0 || u > 1 || back + t * el > 22) continue; hit = [p[a] + ex * t, p[a + 1] + ey * t, b]; if (!z) s0 += back + t * el; break; } back += el; }
        if (hit) { const [hx, hy, b] = hit; p = z ? [...p.slice(0, b + 2), hx, hy] : [hx, hy, ...p.slice(b)]; }
        else { // straight on until it is there, or if it only grazes the other, straight across to it
          let go = Infinity; for (let k = 0; k + 3 < q.length; k += 2) { const fx = q[k + 2] - q[k], fy = q[k + 3] - q[k + 1], D = tx * fy - ty * fx, fl = Math.hypot(fx, fy); if (Math.abs(D) < 0.15 * fl) continue; const t = ((q[k] - x) * fy - (q[k + 1] - y) * fx) / D, u = ((q[k] - x) * ty - (q[k + 1] - y) * tx) / D; if (t >= 0 && u > -0.01 && u < 1.01) go = Math.min(go, t); }
          const [X, Y] = go < 5 * (to.l.half + 4) ? [x + tx * go, y + ty * go] : [to.x, to.y], add = Math.hypot(X - x, Y - y); if (add > 0.05) { if (z) p.push(X, Y); else { p.unshift(X, Y); s0 -= add; } } }
      } else if (other) { ends[z] = { disc: Math.min(l.half, other), joined: true }; if (meet) { if (z) p.push(meet.x, meet.y); else { p.unshift(meet.x, meet.y); s0 -= meet.d; } } }
    } return { p, s0, ends };
  });
}
