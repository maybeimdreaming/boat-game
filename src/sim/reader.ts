// Finds other vessels in the cameras' pictures, from the colours alone, and works out where they are.
// The only outside knowledge it has is what a boat's own computer has: where each camera sits, how it is pointed, and her own position and heading.
// Something that stands out from the water is measured where it meets the water. The eye is a known height up, so the further below the
// horizon that line falls, the nearer it is. Following it from picture to picture then gives its course and speed.
import type { Picture } from './picture.ts';
import { DOWN, TALL, UP, WIDE } from './picture.ts';
import type { Kind, Vessel } from './traffic.ts';
import { clamp, wrap } from './world.ts';

/** One thing found in one picture, in metres on the water, with how sure each way is: `along` the line of sight and `across` it. */
export interface Find { cam: number; x: number; y: number; d: number; dir: number; along: number; across: number; wide: number; tall: number; /** Direction its near side lies in, when it is big enough to tell. */ lie: number | null; edge: boolean; c: [number, number, number]; box: [number, number, number, number] }
/** What has been found is numbered from here, clear of the game's own numbers. */
export const FOUND = 1_000_000;
const LEAST = 0.45, AIRS = [120, 200, 320, 500, 800, 1300, 2200, 4000, 9000], EYES = new WeakMap<Picture, { ref: Float32Array; thr: Float32Array; n: number; sea: number[] | null; odd: number; far: Float32Array }>();

/** What each camera last made of the sky. They all look at the same one, so the middle view of the seven is used, and a ship that fills a picture to the top is not taken for it. */
const SHARED = new WeakMap<object, number[][]>();
/** Reads one picture taken from `o`. */
export function read(p: Picture, cam: number, o: { x: number; y: number; h: number }, lenses: readonly { a: number; fov: number }[] = []): Find[] {
  const { px, f, cam: C } = p, out: Find[] = [], v = new Uint8Array(WIDE), sh = Math.sin(o.h), ch = Math.cos(o.h), ex = o.x + C.x * ch + C.y * sh, ey = o.y - C.x * sh + C.y * ch, a = o.h + C.a, sa = Math.sin(a), ca = Math.cos(a), eye = C.z;
  const landish = (r: number, g: number, b: number) => { const m = r - b, q = g - (r + b) / 2; if (q > 4 && q < 34 && m > -14 && m < 62 && g < 190) return true; return m > 9 && m < 62 && Math.abs(r - g) < 26 && g < 185 && g > 0.45 * (r + b) && r > 24 && r + g + b > 80; };
  // What plain sky and plain water look like, and how much each row varies by itself. Further from that than waves and grain ever go, and it is something.
  // Water fades towards the colour of the sky with distance, at a rate that depends on the haze. So the sea close to and the sky settle every row between,
  // for whichever haze fits the most of the picture, and a ship that fills the view is not taken for the sea. This changes slowly, so it is done every few pictures.
  let e = EYES.get(p); if (!e) EYES.set(p, (e = { ref: new Float32Array(TALL * 3).fill(-1), thr: new Float32Array(TALL).fill(17), n: 0, sea: null, odd: 0, far: new Float32Array(TALL).fill(1) })); const { ref, thr, far } = e;
  const off = (r: number, x: number) => { const q = (r * WIDE + x) * 3, e = r * 3; return Math.max(Math.abs(px[q] - ref[e]), Math.abs(px[q + 1] - ref[e + 1]), Math.abs(px[q + 2] - ref[e + 2])); }, land = (r: number, x: number) => { const q = (r * WIDE + x) * 3; return landish(px[q], px[q + 1], px[q + 2]); };
  if (e.n++ < 3 || e.n % 12 === 0) {
    const mid = (r: number, k: number) => { let n = 0; for (let x = (r * 5) % 9; x < WIDE; x += 9) { const q = (r * WIDE + x) * 3; if (!landish(px[q], px[q + 1], px[q + 2])) v[n++] = px[q + k]; } return n < 9 ? -1 : v.subarray(0, n).sort()[n >> 1]; };
    const sky = [mid(2, 0), mid(2, 1), mid(2, 2)], sea = [0, 1, 2].map((k) => (mid(TALL - 2, k) + mid(TALL - 5, k)) / 2); if (sky[0] < 0) for (let k = 0; k < 3; k++) sky[k] = ref[k] >= 0 ? ref[k] : 90;
    if (sea[0] >= 0 && (!e.sea || sea.every((q, k) => Math.abs(q - e!.sea![k]) < 12) || ++e.odd > 4)) { e.sea = sea; e.odd = 0; } // something alongside can cover the nearest water for a moment
    if (lenses.length) { let all = SHARED.get(p.set); if (!all) SHARED.set(p.set, (all = [])); all[cam] = sky.slice(); const a = all.filter(Boolean); if (a.length > 2) for (let k = 0; k < 3; k++) sky[k] = a.map((c) => c[k]).sort((x, y) => x - y)[a.length >> 1]; }
    const near = e.sea ?? sky, back = (d: number, clear: number) => Math.exp(-(d - (eye * f) / (DOWN - 2)) / clear); let most = -1, air = 9000;
    for (const clear of AIRS) { let n = 0; for (let r = UP + 1; r < TALL; r += r < UP + 12 ? 1 : 5) { const q = back((eye * f) / (r + 0.5 - UP), clear); for (let x = (r * 11) % 23; x < WIDE; x += 23) { const i = (r * WIDE + x) * 3; let m = 0; for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(px[i + k] - sky[k] - (near[k] - sky[k]) * q)); if (m < 14) n += 1 - m / 14; } } if (n > most) { most = n; air = clear; } }
    for (let r = 0; r < TALL; r++) { const q = r < UP ? 0 : Math.min(1, back((eye * f) / (r + 0.5 - UP), air)); far[r] = q; for (let k = 0; k < 3; k++) { const m = sky[k] + (near[k] - sky[k]) * q, g = r < UP ? -1 : mid(r, k); ref[r * 3 + k] = g >= 0 && Math.abs(g - m) < 7 ? g : m; } }
    for (let r = 0; r < TALL; r++) { let n = 0; for (let x = (r * 7) % 13; x < WIDE; x += 13) if (!land(r, x)) { const m = off(r, x); if (m < 27) v[n++] = m; } if (n > 8) thr[r] = clamp(v.subarray(0, n).sort()[n >> 1] * 3.2 + 3, 4 + ref[1] * 0.052, 26); }
  }
  const foot = new Float32Array(WIDE), top = new Float32Array(WIDE), rs = new Float32Array(WIDE), gs = new Float32Array(WIDE), bs = new Float32Array(WIDE), shore = new Uint8Array(WIDE);
  // Up from the bottom, the first thing in each column that is neither water nor land: that is where a hull meets the sea.
  // Close to, where everything is many rows tall, two rows in three are skipped and the edge found by stepping back down.
  for (let r = TALL - 1; r >= UP; r -= r > UP + 22 ? 3 : 1) {
    const a = ref[r * 3], b = ref[r * 3 + 1], c = ref[r * 3 + 2], w = thr[r]; let i = r * WIDE * 3; for (let x = 0; x < WIDE; x++, i += 3) {
      const d = px[i] - a, l = px[i + 1] - b, g = px[i + 2] - c; if ((d <= w && d >= -w && l <= w && l >= -w && g <= w && g >= -w) || foot[x]) continue; const q = far[r], brown = landish(px[i], px[i + 1], px[i + 2]) || (q < 0.85 && q > 0.06 && landish(ref[0] + (px[i] - ref[0]) / q, ref[1] + (px[i + 1] - ref[1]) / q, ref[2] + (px[i + 2] - ref[2]) / q)); // as it would look with the haze taken away
      if (brown) { if (shore[x]) continue; let t = r; while (t > UP && (land(t - 1, x) || off(t - 1, x) >= thr[t - 1])) t--; if (t <= UP + 1) { shore[x] = 1; continue; } } // brown or green all the way up to the horizon is land; with water beyond it, it is afloat
      if (r > UP && (off(r - 1, x) < thr[r - 1] || land(r - 1, x)) && off(r, x) < w * 2) continue; // a glint, not a hull
      let low = r; while (low < TALL - 1 && r > UP + 19 && low < r + 3 && off(low + 1, x) >= thr[low + 1] && (brown || !land(low + 1, x))) low++;
      let t = low, k = 0; while (t > 0 && off(t - 1, x) >= thr[t - 1] && (brown || !land(t - 1, x))) t--; const e = Math.max(t, low - 1); k = Math.max(thr[e], off(e, x)); let s = e; for (let q = e; q <= Math.min(TALL - 1, low + 1); q++) s += Math.min(1, off(q, x) / k);
      foot[x] = low === TALL - 1 ? TALL + 1 : s; top[x] = t; const m = (((t + low * 3) >> 2) * WIDE + x) * 3; rs[x] = px[m]; gs[x] = px[m + 1]; bs[x] = px[m + 2];
    }
  }
  // Neighbouring columns that meet the water at the same place belong together. A step in that line, or in the colour, is where one thing ends and another begins.
  for (let x = 0; x < WIDE; x++) {
    if (!foot[x]) continue; let e = x; while (e + 1 < WIDE && foot[e + 1] && Math.abs(foot[e + 1] - foot[e]) < Math.max(1.3, (foot[e] - UP) * 0.10)) e++;
    const n = e - x + 1, tall = [...top.subarray(x, e + 1)].sort((p, q) => p - q), low = [...foot.subarray(x, e + 1)].sort((p, q) => p - q), y = low[Math.floor(n * 0.6)] - UP, cut = x === 0 || e === WIDE - 1, m = (x + e) >> 1, hi = UP - tall[Math.min(n - 1, Math.floor(n * 0.08))];
    // One row on the horizon and nothing standing above it is a far shore showing through the haze, or could be.
    if (n >= 1 && y > (hi > 0 ? 0.4 : 1.6) && (n >= 2 || off(UP, x) > thr[UP]) && !(y >= DOWN)) {
      const zAt = (r: number) => (eye * f) / Math.max(0.35, r), z = zAt(y), slip = (z * z * (0.10 + 0.25 / Math.sqrt(n))) / (eye * f), u = ((x + e + 1) / 2 - WIDE / 2) / f, X = z * u, d = Math.hypot(z, X), wide = (n * z) / f, high = eye + (hi * z) / f;
      let lie: number | null = null, len = wide; if (n > 14 && z < 900) { const q = Math.max(1, n >> 3), avg = (i: number) => { let s = 0; for (let k = 0; k < q; k++) s += foot[i + k]; return zAt(s / q - UP); }, z0 = avg(x), z1 = avg(e - q + 1), x0 = (z0 * (x + q / 2 - WIDE / 2)) / f, x1 = (z1 * (e - q / 2 + 1 - WIDE / 2)) / f, L = Math.hypot(x1 - x0, z1 - z0); if (L > 6 && Math.abs(z1 - z0) < 2.2 * Math.abs(x1 - x0)) { lie = wrap(a + Math.atan2(x1 - x0, z1 - z0)); len = Math.max(wide, (L * n) / (n - q)); } }
      if (wide > LEAST && d < 6000) out.push({ cam, x: ex + sa * z + ca * X, y: ey + ca * z - sa * X, d, dir: Math.atan2(sa * z + ca * X, ca * z - sa * X), along: slip + 0.6 + d * 0.004, across: d / f + 0.4 + (cut ? wide * 0.5 : 0), wide: len, tall: high, lie, edge: cut, c: [rs[m], gs[m], bs[m]], box: [x, UP - hi, e + 1, UP + y] });
    } x = e;
  }
  // A wide lens leaves whatever a longer one can also see to the longer one, except close to.
  const mine = p.cam.fov * 0.98; return out.filter((q) => q.wide >= LEAST && (q.d < 45 || !lenses.some((l) => l.fov < mine && Math.abs(wrap(q.dir - o.h - l.a)) < l.fov / 2 - 0.03)));
}

/** Something followed from picture to picture. Position and speed, each with how unsure it is. */
export interface Lead { as: Vessel; s: Float64Array; P: Float64Array; cam: number; px: number; d: number; gone: number; looks: number; wide: number; tall: number; box: Find['box']; near: [number, number]; still: number; c: Find['c'] }
/** A filter for position and velocity with a measurement that is good across the line of sight and poorer along it. */
function believe(k: Lead, zx: number, zy: number, dir: number, along: number, across: number) {
  const s = Math.sin(dir), c = Math.cos(dir), A = along * along, B = across * across, r00 = s * s * A + c * c * B, r11 = c * c * A + s * s * B, r01 = s * c * (A - B), P = k.P, S00 = P[0] + r00, S01 = P[1] + r01, S11 = P[5] + r11, det = S00 * S11 - S01 * S01, i00 = S11 / det, i01 = -S01 / det, i11 = S00 / det, y0 = zx - k.s[0], y1 = zy - k.s[1], K = new Float64Array(8);
  for (let i = 0; i < 4; i++) { const a = P[i * 4], b = P[i * 4 + 1]; K[i * 2] = a * i00 + b * i01; K[i * 2 + 1] = a * i01 + b * i11; } for (let i = 0; i < 4; i++) k.s[i] += K[i * 2] * y0 + K[i * 2 + 1] * y1;
  const Q = P.slice(); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) P[i * 4 + j] = Q[i * 4 + j] - K[i * 2] * Q[j] - K[i * 2 + 1] * Q[4 + j];
}
const miss = (k: Lead, zx: number, zy: number, dir: number, along: number, across: number) => { const s = Math.sin(dir), c = Math.cos(dir), dx = zx - k.s[0], dy = zy - k.s[1], P = k.P, va = along * along + s * s * P[0] + 2 * s * c * P[1] + c * c * P[5], vb = across * across + c * c * P[0] - 2 * s * c * P[1] + s * s * P[5], u = dx * s + dy * c, v = dx * c - dy * s; return (u * u) / va + (v * v) / vb; };
/** Size by kind, once it is known what it is. */
const SIZE: Partial<Record<Kind, [number, number]>> = { ferry: [40, 11], ship: [290, 40], sailboat: [11, 3.4], powerboat: [9, 3], kayak: [4.5, 0.8], whale: [13, 3.5], log: [5, 0.8], moored: [10, 3.2], swimmer: [1.8, 0.6], barge: [68, 18], towline: [105, 0.6], mark: [1.4, 1.4] };
/** Bright paint on something this small is a cap or a float, and there may be somebody under it. */
const bright = ([r, g, b]: Find['c']) => Math.max(r, g, b) > 130 && Math.max(r, g, b) - Math.min(r, g, b) > 70;
const name = (w: number, h: number, c: Find['c']): Kind => (h < 0.75 && w > 22 ? 'towline' : (w > 75 && h > 5) || h > 22 ? 'ship' : w > 19 && h > 4.6 ? 'ferry' : w > 19 && h > 1.75 ? 'barge' : h > 5.5 ? 'sailboat' : h > 1.4 && w < 2.2 && bright(c) ? 'mark' : h > 1.75 ? 'powerboat' : w > 7.5 ? 'whale' : h > 0.85 ? 'kayak' : w < 3 && bright(c) ? 'swimmer' : 'log');

export class Follower {
  readonly leads = new Map<number, Lead>(); private next = FOUND;
  /** Carries everything on by `dt`. */
  advance(dt: number) {
    for (const k of this.leads.values()) { const { s, P } = k; s[0] += s[2] * dt; s[1] += s[3] * dt; const q = 0.25, Q = P.slice(); for (let i = 0; i < 4; i++) { P[i] = Q[i] + dt * Q[8 + i]; P[4 + i] = Q[4 + i] + dt * Q[12 + i]; } const R = P.slice(); for (let i = 0; i < 4; i++) { P[i * 4] = R[i * 4] + dt * R[i * 4 + 2]; P[i * 4 + 1] = R[i * 4 + 1] + dt * R[i * 4 + 3]; } P[0] += q * dt * dt * 0.25; P[5] += q * dt * dt * 0.25; P[10] += q * dt; P[15] += q * dt; this.tell(k); }
  }
  /** Fits one picture's finds to what is already being followed, best matches first, and starts following the rest. */
  take(finds: Find[], cam: number, boat: { x: number; y: number }, dry: (x: number, y: number) => boolean = () => false) {
    finds = finds.filter((q) => !dry(q.x, q.y));
    const pairs: [number, Lead, Find][] = []; for (const q of finds) for (const k of this.leads.values()) { const [x, y] = this.middle(k, q), bx = k.s[0] - boat.x, by = k.s[1] - boat.y, bd = Math.hypot(bx, by); if (Math.max(bd, q.d) / Math.max(8, Math.min(bd, q.d)) > 1.7 || (bd > 15 && Math.abs(wrap(Math.atan2(bx, by) - q.dir)) > 0.05 + (k.as.len * 0.6 + 4 + k.gone * 4) / bd)) continue; const m = miss(k, x, y, q.dir, q.along, q.across + (q.edge ? 8 : 0)); if (m < 14) pairs.push([m + Math.abs(Math.log((k.tall + 0.5) / (q.tall + 0.5))) * 3, k, q]); }
    pairs.sort((p, q) => p[0] - q[0]); const used = new Set<Find>(), done = new Set<Lead>();
    for (const [, k, q] of pairs) {
      if (used.has(q)) continue; if (done.has(k)) { used.add(q); continue; } used.add(q); done.add(k); const [x, y] = this.middle(k, q); believe(k, x, y, q.dir, q.along, q.across + (q.edge ? 8 : 0)); if (k.gone > 0 || q.box[2] - q.box[0] > k.px * 0.6 || k.cam === cam) { k.cam = cam; k.px = q.box[2] - q.box[0]; k.box = q.box; k.d = q.d; k.c = q.c; } k.gone = 0; k.looks++;
      const w = q.edge ? 0 : 0.12; k.tall += (q.tall - k.tall) * (q.along < 40 ? 0.15 : 0.04); k.wide = q.wide > k.wide ? k.wide + (q.wide - k.wide) * w * 2 : k.wide + (q.wide - k.wide) * w * 0.15; if (q.lie !== null && k.wide > 14) { const g = Math.abs(wrap(q.lie - k.as.h)) < Math.PI / 2 ? q.lie : wrap(q.lie + Math.PI); if (Math.hypot(k.s[2], k.s[3]) < 1.5) k.as.h = wrap(k.as.h + wrap(g - k.as.h) * 0.3); } this.tell(k);
    }
    for (const q of finds) if (!used.has(q) && q.d < 4000) {
      const s = Math.sin(q.dir), c = Math.cos(q.dir), A = q.along ** 2, B = q.across ** 2, P = new Float64Array(16); P[0] = s * s * A + c * c * B; P[5] = c * c * A + s * s * B; P[1] = P[4] = s * c * (A - B); P[10] = P[15] = 20; const kind = name(q.wide, q.tall, q.c), id = this.next++;
      const k: Lead = { as: { id, kind, x: q.x, y: q.y, h: q.lie ?? q.dir + Math.PI / 2, spd: 0, vx: 0, vy: 0, len: q.wide, beam: 3, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false }, s: new Float64Array([q.x, q.y, 0, 0]), P, cam, px: q.box[2] - q.box[0], d: q.d, gone: 0, looks: 1, wide: q.wide, tall: q.tall, box: q.box, near: [q.x, q.y], still: 0, c: q.c }; const [x, y] = this.middle(k, q); k.s[0] = x; k.s[1] = y; this.tell(k); this.leads.set(id, k);
    }
  }
  /** The middle of her, from the near side that was measured. */
  private middle(k: Lead, q: Find): [number, number] { const v = k.as, a = wrap(v.h - q.dir), deep = Math.min(Math.abs(Math.cos(a)) * v.len * 0.5 + Math.abs(Math.sin(a)) * v.beam * 0.5, v.len * 0.5) * (v.kind === 'ship' ? 0.6 : 0.8); return [q.x + Math.sin(q.dir) * deep, q.y + Math.cos(q.dir) * deep]; }
  /** Turns what is known into the vessel the driver steers by. */
  private tell(k: Lead) {
    const v = k.as, s = k.s, kind = name(k.wide, k.tall, k.c), size = SIZE[kind]!; v.kind = kind; v.len = kind === 'ship' ? clamp(k.wide, 120, 320) : kind === 'ferry' ? clamp(k.wide, 30, 60) : kind === 'barge' || kind === 'towline' ? clamp(k.wide, 20, 110) : size[0]; v.beam = size[1]; v.x = s[0]; v.y = s[1];
    // A speed smaller than its own doubt is no speed at all.
    const sp = Math.hypot(s[2], s[3]), doubt = Math.sqrt((k.P[10] + k.P[15]) / 2), real = kind !== 'log' && kind !== 'mark' && sp > Math.max(0.7, doubt * 2.2) && k.looks > 6; if (real) { v.vx = s[2]; v.vy = s[3]; v.spd = sp; v.h = Math.atan2(s[2], s[3]); } else { v.vx = v.vy = v.spd = 0; }
  }
}
