// The shape of a person: a body, clothes and a head modelled as smooth volumes that run into one another, then turned
// into a mesh. Shoulders, armpits and knees have no joins that way. Used by passengers (people.ts) and by everybody in
// the streets (clothes.ts). Everyone here is made up; faces come from a handful of numbers and resemble nobody.
// Standing at the origin, feet at y = 0, facing -Z, joints as in figure.ts.
import * as THREE from 'three';
import { B, ELBOW, HIP, KNEE, SHOULDER, SX, ease } from './figure.ts';

type Field = (x: number, y: number, z: number) => number;
/** Runs two volumes into each other over `k` metres. */
const blend = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
const carve = (a: number, b: number, k: number) => -blend(-a, b, k);
/** Nearly the distance to an egg. */
const egg = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => { const u = x / rx, v = y / ry, w = z / rz, a = Math.sqrt(u * u + v * v + w * w), p = u / rx, q = v / ry, r = w / rz, b = Math.sqrt(p * p + q * q + r * r); return b < 1e-9 ? -Math.min(rx, ry, rz) : (a * (a - 1)) / b; };
/** A rod between two points that tapers from r0 to r1. */
const rod = (x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r0: number, r1: number) => { const dx = bx - ax, dy = by - ay, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz))); const u = x - ax - dx * t, v = y - ay - dy * t, w = z - az - dz * t; return Math.sqrt(u * u + v * v + w * w) - r0 - (r1 - r0) * t; };

// ---- body ----
/** How far out the arms are held while modelling, so that sleeves and sides don't run together, and how far when they hang. */
const HELD = 0.80, HANG = Math.atan2(0.03, SHOULDER - ELBOW), UPPER = Math.hypot(0.03, SHOULDER - ELBOW), FORE = 0.262, sh = Math.sin(HELD), ch = Math.cos(HELD);
/** Broader or slighter, 1 being ordinary, and 0 to 1 from narrow hips and wide shoulders to the other way about. */
export interface Frame { build: number; curve: number }
/** `open` is a jacket that hangs open over a shirt. */
export type Cut = 'tee' | 'long' | 'jacket' | 'open' | 'hoodie';
/** Half the width of the gap down the front of an open jacket. */
export const gapAt = (y: number) => 0.018 + Math.max(0, y - 0.88) * 0.095;

function trunk(f: Frame): Field {
  const w = f.build, c = f.curve;
  return (x, y, z) => {
    let d = egg(x, y - 1.235, z - 0.004, 0.148 * w * (1.03 - 0.08 * c), 0.225, 0.108 * w);
    d = blend(d, egg(x, y - 1.04, z + 0.002, 0.134 * w * (1.02 - 0.10 * c), 0.16, 0.100 * w), 0.09);
    d = blend(d, egg(x, y - 0.925, z - 0.006, 0.152 * w * (0.97 + 0.09 * c), 0.125, 0.106 * w), 0.08);
    d = blend(d, egg(x - 0.072, y - (1.305 - 0.02 * c), z + 0.066, 0.078, 0.062, 0.040 + 0.022 * c), 0.05);
    d = blend(d, egg(x - 0.068, y - 0.895, z - 0.052, 0.080, 0.085, 0.062), 0.05);
    d = blend(d, rod(x, y, z, 0.02, 1.452, 0.008, SX - 0.012, SHOULDER + 0.004 - 0.01 * c, 0.004, 0.050, 0.050 * (1.02 - 0.08 * c)), 0.06);
    return d;
  };
}
const throat: Field = (x, y, z) => rod(x, y, z, 0, 1.40, 0.016, 0, 1.555, 0.002, 0.056, 0.051);
/** Along the arm as it is held: metres from the shoulder, and how far off its middle line. */
const armward = (x: number, y: number) => (x - SX) * sh - (y - SHOULDER) * ch;
const arm = (f: Frame): Field => { const m = 0.94 + (f.build - 1) * 0.6 - 0.07 * f.curve; return (x, y, z) => {
  const ex = SX + UPPER * sh, ey = SHOULDER - UPPER * ch, wx = ex + FORE * sh, wy = ey - FORE * ch; let d = rod(x, y, z, SX - 0.004, SHOULDER - 0.004, 0.002, ex, ey, 0.004, 0.053 * m, 0.040 * m);
  d = blend(d, rod(x, y, z, ex, ey, 0.004, ex + (wx - ex) * 0.35, ey + (wy - ey) * 0.35, 0.002, 0.039 * m, 0.041 * m), 0.03); return blend(d, rod(x, y, z, ex + (wx - ex) * 0.35, ey + (wy - ey) * 0.35, 0.002, wx, wy, -0.008, 0.041 * m, 0.0222), 0.03);
}; };
const leg = (f: Frame): Field => { const w = 0.55 + 0.45 * f.build; return (x, y, z) => {
  let d = rod(x, y, z, 0.086, 0.86, 0.0, 0.094, KNEE, -0.004, 0.083 * w, 0.055 * w); d = blend(d, rod(x, y, z, 0.094, KNEE, -0.004, 0.098, 0.08, 0.012, 0.053 * w, 0.038 * w), 0.04); return blend(d, egg(x - 0.096, y - 0.33, z - 0.022, 0.048 * w, 0.13, 0.045 * w), 0.04);
}; };

/** Creases where cloth bunches and pulls: the crook of an elbow, over a belt, behind a knee, at the ankle. */
const crumple = (x: number, y: number, z: number, at: number, reach: number, wave: number, seed: number) => Math.exp(-((at / reach) ** 2)) * Math.sin(at * wave + 2.2 * Math.sin(x * 23 + seed) + 1.7 * Math.sin(z * 27 + seed * 1.7) + y * 3);

function garment(cut: Cut, f: Frame): Field {
  const t = trunk(f), a = arm(f), loose = cut === 'tee' ? 0.008 : cut === 'long' ? 0.009 : cut === 'hoodie' ? 0.015 : 0.016, hem = cut === 'tee' ? 0.895 : cut === 'long' ? 0.885 : 0.865, end = cut === 'tee' ? 0.150 : UPPER + FORE - 0.018, w = f.build, c = f.curve;
  return (x, y, z) => {
    // It hangs from chest and shoulder blades, not close round the waist.
    let d = t(x, y, z) - loose; const fall = Math.max(egg(x, 0, z - 0.002, (0.148 + 0.012 * c) * w + loose * 0.4, 1, (0.108 + 0.010 * c) * w + loose * 0.5), Math.abs(y - 1.05) - 0.23); d = blend(d, fall, 0.05);
    const along = armward(x, y), sleeve = a(x, y, z) - loose * (cut === 'tee' ? 1.25 : 0.95) - (cut === 'tee' ? 0.006 : 0) * Math.min(1, Math.max(0, along / 0.15)) - (along > UPPER + FORE - 0.05 && cut !== 'tee' ? 0.004 : 0); d = blend(d, Math.max(sleeve, along - end), 0.045);
    d -= 0.0042 * crumple(x, y, z, y - 0.955, 0.075, 95, 1) + 0.0030 * crumple(x, y, z, along - UPPER, 0.07, 100, 4) * (cut === 'tee' ? 0 : 1.5) + 0.0036 * Math.exp(-(((x - 0.13) / 0.05) ** 2 + ((y - 1.28) / 0.09) ** 2)) * Math.sin((x + y) * 80 + z * 20) + 0.0022 * Math.sin(x * 26 + 2.5 * Math.sin(y * 9)) * Math.max(0, Math.min(1, (1.15 - y) * 5));
    if (cut === 'open' && z < 0) { const k = gapAt(y) - x; d += 0.0135 * ease(k / 0.020 + 0.35) - 0.0035 * Math.exp(-(((k + 0.012) / 0.016) ** 2)); } // the shirt lies lower, and the edges stand up a little
    if (cut === 'hoodie' && z < 0) d -= 0.0075 * ease((0.104 - x) / 0.007 + 0.5) * ease((1.075 - y - Math.max(0, x - 0.062) * 1.5) / 0.007 + 0.5) * ease((y - 0.945) / 0.007 + 0.5); // the pocket
    return Math.max(d, hem + 0.012 * Math.cos(z * 9) - y);
  };
}
/** `gap` keeps the legs apart from each other below the crotch, by half a cube on either side. */
const trousers = (f: Frame, gap: number): Field => { const t = trunk(f), l = leg(f), w = 0.55 + 0.45 * f.build; return (x, y, z) => {
  let d = blend(l(x, y, z) - 0.008, rod(x, y, z, 0.095, 0.60, 0, 0.101, 0.05, 0.010, 0.057 * w, 0.053 * w), 0.025); d = blend(d, t(x, y, z) - 0.007, 0.03);
  d -= 0.0045 * crumple(x, y, z, y - KNEE, 0.07, 85, 2) + 0.0060 * crumple(x, y, z, y - 0.115, 0.055, 105, 5) + 0.0045 * crumple(x, y, z, y - 0.85, 0.055, 70, 3) * Math.max(0, Math.min(1, -z * 14)); return Math.max(d, 0.052 - y, y - 0.985, y < 0.86 ? gap * (1 - ease((y - 0.765) / 0.075)) - x : -1);
}; };
const shoe: Field = (x, y, z) => { const u = x - 0.099 - 0.10 * Math.max(0, -z - 0.02) * 0.5; let d = egg(u, y - 0.045, z + 0.082, 0.043, 0.046, 0.115); d = blend(d, egg(u, y - 0.056, z - 0.022, 0.036, 0.050, 0.058), 0.045); d = blend(d, rod(u, y, z, 0, 0.07, 0.012, 0, 0.105, 0.016, 0.038, 0.037), 0.03); return Math.max(d, 0.022 - y); };
const sole: Field = (x, y, z) => { const u = x - 0.099 - 0.10 * Math.max(0, -z - 0.02) * 0.5, wide = 0.040 + 0.006 * Math.cos((z + 0.09) * 17); return Math.max(Math.hypot(u / wide, Math.max(0, Math.abs(z + 0.050) - 0.088) / 0.044) * 0.04 - 0.04, Math.abs(y - 0.015) - 0.015); };

/** The right hand without its fingers, hanging: wrist, palm, knuckles and the whole thumb. The palm faces in. */
const KNUCKLES: [number, number][] = [[-0.0345, 0.791], [-0.0180, 0.793], [-0.0022, 0.7915], [0.0125, 0.787]];
const hand: Field = (X, y, z) => {
  const x = X - SX - 0.0362; let d = rod(x, y, z, 0, 0.950, -0.007, 0, 0.880, -0.009, 0.0215, 0.0205), p = 1; for (const [kz, ky] of KNUCKLES) { p = blend(p, rod(x, y, z, 0, 0.866, -0.010 + (kz + 0.011) * 0.35, -0.002, ky + 0.004, kz, 0.0150, 0.0092), 0.010); p = blend(p, Math.hypot(x - 0.0035, (y - ky - 0.004) * 0.8, z - kz) - 0.0068, 0.006); }
  d = blend(d, p, 0.022); d = blend(d, egg(x + 0.0070, y - 0.836, z + 0.031, 0.0125, 0.031, 0.0145), 0.014); d = blend(d, egg(x + 0.0060, y - 0.826, z - 0.010, 0.0095, 0.032, 0.0110), 0.014);
  d = blend(d, rod(x, y, z, -0.004, 0.862, -0.024, -0.010, 0.824, -0.0495, 0.0120, 0.0108), 0.012); d = blend(d, rod(x, y, z, -0.010, 0.824, -0.0495, -0.0165, 0.797, -0.0590, 0.0104, 0.0093), 0.005); return blend(d, rod(x, y, z, -0.0165, 0.797, -0.0590, -0.0215, 0.774, -0.0615, 0.0093, 0.0072), 0.004);
};

/** A hood pulled up: a shell `thick` metres deep round the head, open at the face, that comes down on the shoulders. */
const hood = (thick: number): Field => (x, y, z) => {
  const Y = y - HEAD_Y; let d = blend(egg(x, Y - 0.010, z - 0.020, 0.101, 0.136, 0.122), egg(x, Y - 0.050, z - 0.082, 0.062, 0.066, 0.058), 0.06); d = blend(d, rod(x, y, z, 0, 1.485, 0.020, 0.045, 1.425, 0.022, 0.082, 0.088), 0.07);
  d -= 0.0040 * Math.sin(Y * 46 + 2.2 * Math.sin(z * 26) + x * 20) * Math.max(0, Math.min(1, (z + 0.02) * 12)) + 0.0045 * crumple(x, y, z, y - 1.475, 0.035, 120, 3); const face = egg(x, Y + 0.006, z + 0.110, 0.0765 - 0.10 * Math.max(0, -Y - 0.05), 0.120, 0.082); d -= 0.0045 * Math.exp(-((face / 0.007) ** 2));
  d -= (thick - 0.013) * 0.45; return carve(Math.max(d, -(d + thick), 1.425 + 0.05 * Math.max(0, x - 0.04) + (z < 0 ? 0.02 : 0) - y), face, 0.011);
};
/** How far forward the cloth is, straight ahead of a point. */
export function front(cut: Cut, f: Frame): (x: number, y: number) => number { const d = garment(cut, tidy(f)); return (x, y) => { let z = -0.25; while (z < 0 && d(Math.abs(x), y, z) > 0) z += 0.001; return z; }; }

/** Where the neck comes out of the cloth, `a` round it from the right, for a collar to lie on. */
export function collar(cut: Cut, f: Frame, r = 0.0605): (a: number) => [number, number, number] { const d = garment(cut, tidy(f)), at = Array.from({ length: 37 }, (_, i): [number, number, number] => { const a = (i / 36) * Math.PI * 2, x = Math.cos(a) * r, z = 0.009 + Math.sin(a) * r; let y = 1.56; while (y > 1.36 && d(Math.abs(x), y, z) > 0) y -= 0.001; return [x, y, z]; }); return (a) => at[Math.round((a / (Math.PI * 2)) * 36) % 36]; }

// ---- turning a volume into a mesh ----
/** A volume's surface as a mesh with one corner to each small cube it passes through. Works on one side of the body and mirrors it, sharing the corners in the middle. */
function* skinned(field: Field, lo: [number, number, number], hi: [number, number, number], step: number, whole = true): Generator<void, { p: number[]; n: number[]; ix: number[] }> {
  const x0 = whole ? -step / 2 : lo[0], nx = Math.ceil((hi[0] - x0) / step) + 1, ny = Math.ceil((hi[1] - lo[1]) / step) + 1, nz = Math.ceil((hi[2] - lo[2]) / step) + 1, D = new Float32Array(nx * ny * nz), C = new Int32Array(nx * ny * nz).fill(-1), at = (i: number, j: number, k: number) => i + nx * (j + ny * k), X = (i: number) => x0 + i * step, Y = (j: number) => lo[1] + j * step, Z = (k: number) => lo[2] + k * step, F: Field = whole ? (x, y, z) => field(Math.abs(x), y, z) : field;
  // Look at every fourth point first, and skip whatever is well clear of the surface.
  const S = 4, far = S * step * 0.95; for (let k = 0; k < nz; k += S) for (let j = 0; j < ny; j += S) { yield; for (let i = 0; i < nx; i += S) { const m = F(X(i) + 1.5 * step, Y(j) + 1.5 * step, Z(k) + 1.5 * step), skip = Math.abs(m) > far; for (let c = k; c < Math.min(nz, k + S); c++) for (let b = j; b < Math.min(ny, j + S); b++) for (let a = i; a < Math.min(nx, i + S); a++) D[at(a, b, c)] = skip ? m : F(X(a), Y(b), Z(c)); } }
  const p: number[] = [], n: number[] = [], ix: number[] = [], e = step * 0.35;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) { if (j % 8 === 0) yield; for (let i = 0; i < nx - 1; i++) {
    let mask = 0; for (let c = 0; c < 8; c++) if (D[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) mask |= 1 << c; if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, m = 0; for (let c = 0; c < 8; c++) for (const ax of [1, 2, 4]) { if (c & ax) continue; const d = c | ax, u = D[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))], v = D[at(i + (d & 1), j + ((d >> 1) & 1), k + (d >> 2))]; if (u < 0 === v < 0) continue; const t = u / (u - v); sx += (c & 1) + (ax === 1 ? t : 0); sy += ((c >> 1) & 1) + (ax === 2 ? t : 0); sz += (c >> 2) + (ax === 4 ? t : 0); m++; }
    let x = X(i) + (sx / m) * step; const y = Y(j) + (sy / m) * step, z = Z(k) + (sz / m) * step; if (whole && i === 0) x = 0; const a1 = F(x + e, y - e, z - e), a2 = F(x - e, y - e, z + e), a3 = F(x - e, y + e, z - e), a4 = F(x + e, y + e, z + e), gx = a1 - a2 - a3 + a4, gy = -a1 - a2 + a3 + a4, gz = -a1 + a2 - a3 + a4, l = Math.hypot(gx, gy, gz) || 1; C[at(i, j, k)] = p.length / 3; p.push(x, y, z); n.push(gx / l, gy / l, gz / l);
  } }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ix.push(a, c, b, a, d, c); else ix.push(a, b, c, a, c, d); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = D[at(i, j, k)] < 0; if (j && k && v !== D[at(i + 1, j, k)] < 0) quad(C[at(i, j - 1, k - 1)], C[at(i, j, k - 1)], C[at(i, j, k)], C[at(i, j - 1, k)], !v); if (i && k && v !== D[at(i, j + 1, k)] < 0) quad(C[at(i - 1, j, k - 1)], C[at(i - 1, j, k)], C[at(i, j, k)], C[at(i, j, k - 1)], !v); if (i && j && v !== D[at(i, j, k + 1)] < 0) quad(C[at(i - 1, j - 1, k)], C[at(i, j - 1, k)], C[at(i, j, k)], C[at(i - 1, j, k)], !v);
  }
  const half = p.length / 3, tri = ix.length, other = new Int32Array(half); for (let i = 0; i < half; i++) { if (whole && p[3 * i] === 0) { n[3 * i] = 0; other[i] = i; continue; } other[i] = p.length / 3; p.push(-p[3 * i], p[3 * i + 1], p[3 * i + 2]); n.push(-n[3 * i], n[3 * i + 1], n[3 * i + 2]); }
  for (let t = 0; t < tri; t += 3) ix.push(other[ix[t]], other[ix[t + 2]], other[ix[t + 1]]); return { p, n, ix };
}

/** Where a corner lies on the body, for whoever moves it: which side, and how much it goes with the arm and the forearm. */
export interface Sculpt { p: Float32Array; n: Float32Array; ix: Uint16Array; /** Four joints and their shares for each corner. */ si: Uint16Array; sw: Float32Array; /** How much it goes with the arm, less than 0 on the left, and metres along it from the shoulder. */ arm: Float32Array }
export type Piece = Cut | 'legs' | 'arms' | 'neck' | 'shoe' | 'sole' | 'hood' | 'hand';
const kept = new Map<string, Sculpt>(); let made = 0;
/** How many pieces have been made since the start, for tests. */
export const sculpted = () => made;
/** Pieces that are the same on everybody. */
const alike = new Set<Piece>(['shoe', 'sole', 'hood', 'hand']);
/** The few builds that bodies come in, so that nearly everybody can be put together from shapes made before. */
const BUILDS = [0.97, 1.08], tidy = (f: Frame): Frame => ({ build: f.build < 1.025 ? BUILDS[0] : BUILDS[1], curve: Math.round(f.curve * 2) / 2 }), name = (piece: Piece, q: Frame, step: number, bare: number) => [piece, alike.has(piece) ? 0 : q.build, alike.has(piece) ? 0 : q.curve, step, piece === 'arms' ? bare : 0].join();
/** One piece of a person, at `step` metres between corners. Shapes are kept, since only colours differ between most people. */
export function sculpt(piece: Piece, f: Frame, step: number, bare = 0.12): Sculpt { const key = name(piece, tidy(f), step, bare), had = kept.get(key); if (had) { kept.delete(key); kept.set(key, had); return had; } const work = sculpting(piece, f, step, bare); for (;;) { const r = work.next(); if (r.done) return r.value; } }
/** Every body there can be, and a hoodie for `him`, one at a time and in small bites, for quiet moments before anybody needs them. */
export function* everyBody(big: number, small: number, bare: number, palm: number, fine: number, him: Frame): Generator<void, void> { for (const [p, step] of [['hand', palm], ['hoodie', big], ['hood', fine]] as const) if (!kept.has(name(p, tidy(him), step, bare))) yield* sculpting(p, him, step, bare);  for (const curve of [0, 1, 0.5]) for (const build of BUILDS) for (const [p, step] of [['legs', big], ['tee', big], ['long', big], ['jacket', big], ['open', big], ['neck', small], ['arms', small], ['shoe', small], ['sole', small]] as const) if (!kept.has(name(p, { build, curve }, step, bare))) yield* sculpting(p, { build, curve }, step, bare); }
function* sculpting(piece: Piece, f: Frame, step: number, bare: number): Generator<void, Sculpt> {
  const q = tidy(f), key = name(piece, q, step, bare);
  const field: Field = piece === 'legs' ? trousers(q, step * 0.56) : piece === 'shoe' ? shoe : piece === 'sole' ? sole : piece === 'hand' ? hand : piece === 'hood' ? hood(Math.max(0.013, step * 1.95)) : piece === 'neck' ? (x, y, z) => Math.max(blend(throat(x, y, z), trunk(q)(x, y, z) + 0.012, 0.03), y - 1.55, 1.36 - y, x - 0.09) : piece === 'arms' ? ((a) => (x, y, z) => Math.max(a(x, y, z), bare - armward(x, y), armward(x, y) - UPPER - FORE - 0.01))(arm(q)) : garment(piece, q);
  const reach = SX + (UPPER + FORE) * sh + 0.08, box: [[number, number, number], [number, number, number]] = piece === 'legs' ? [[0, 0.03, -0.18], [0.24, 1.02, 0.19]] : piece === 'shoe' || piece === 'sole' ? [[0.03, -0.01, -0.22], [0.17, 0.14, 0.09]] : piece === 'neck' ? [[0, 1.33, -0.14], [0.13, 1.58, 0.13]] : piece === 'hand' ? [[SX + 0.004, 0.75, -0.082], [SX + 0.072, 0.948, 0.036]] : piece === 'hood' ? [[0, 1.40, -0.16], [0.16, 1.79, 0.18]] : piece === 'arms' ? [[SX, SHOULDER - (UPPER + FORE) * ch - 0.09, -0.08], [reach, SHOULDER + 0.03, 0.08]] : [[0, 0.82, -0.2], [piece === 'tee' ? 0.40 : reach, 1.53, 0.2]];
  const m = yield* skinned(field, box[0], box[1], step, !(piece === 'shoe' || piece === 'sole' || piece === 'hand' || piece === 'arms')), n = m.p.length / 3, p = new Float32Array(m.p), nn = new Float32Array(m.n), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), am = new Float32Array(n * 2), body = trunk(q), limb = arm(q), upperBody = piece !== 'legs' && piece !== 'shoe' && piece !== 'sole' && piece !== 'neck' && piece !== 'hood' && piece !== 'hand';
  for (let i = 0; i < n; i++) {
    if (i % 400 === 0) yield; const s = p[3 * i] < 0 ? -1 : 1, x = Math.abs(p[3 * i]), y = p[3 * i + 1], z = p[3 * i + 2], put: [number, number][] = []; if (upperBody) {
      const along = armward(x, y), a = piece === 'arms' ? 1 : ease((along + 0.045) / 0.11) * ease((body(x, y, z) - limb(x, y, z)) / 0.05 + 0.55), fore = ease((along - UPPER) / 0.08 + 0.5), low = 1 - ease((y - 1.04) / 0.16 + 0.5); am[2 * i] = s * a; am[2 * i + 1] = along;
      put.push([s > 0 ? B.armR : B.armL, a * (1 - fore)], [s > 0 ? B.foreR : B.foreL, a * fore], [B.chest, (1 - a) * (1 - low)], [B.hips, (1 - a) * low]);
      // Let the arm down from where it was held: about the shoulder, and a little more at the elbow.
      const turn = (px: number, py: number, by: number, k: number) => { const c = Math.cos(by * k), v = Math.sin(by * k), dx = Math.abs(p[3 * i]) - px, dy = p[3 * i + 1] - py, ex = nn[3 * i] * s, ey = nn[3 * i + 1]; p[3 * i] = s * (px + dx * c + dy * v); p[3 * i + 1] = py - dx * v + dy * c; nn[3 * i] = s * (ex * c + ey * v); nn[3 * i + 1] = -ex * v + ey * c; };
      if (a > 0) { turn(SX, SHOULDER, HELD - HANG, a); if (fore > 0) turn(SX + 0.03, ELBOW, HANG - 0.02, a * fore); }
    } else if (piece === 'neck' || piece === 'hood') { const k = ease((y - (piece === 'hood' ? 1.495 : 1.47)) / 0.07 + 0.5); put.push([B.head, k], [B.chest, 1 - k]); }
    else if (piece === 'legs') { const side = ease(p[3 * i] / 0.05 + 0.5), down = ease((HIP - 0.01 - y) / 0.15 + 0.5), shin = ease((KNEE - y) / 0.12 + 0.5); if (shin > 0.001) put.push([s > 0 ? B.shinR : B.shinL, shin], [s > 0 ? B.thighR : B.thighL, 1 - shin]); else put.push([B.hips, 1 - down], [B.thighR, down * side], [B.thighL, down * (1 - side)]); }
    else if (piece === 'hand') put.push([s > 0 ? B.foreR : B.foreL, 1]);
    else put.push([s > 0 ? B.shinR : B.shinL, 1]);
    let sum = 0; for (const [, k] of put) sum += k; put.forEach(([bone, k], j) => { si[4 * i + j] = bone; sw[4 * i + j] = k / (sum || 1); });
  }
  const out: Sculpt = { p, n: nn, ix: new Uint16Array(m.ix), si, sw, arm: am }; kept.set(key, out); made++; if (kept.size > 64) kept.delete(kept.keys().next().value!); return out;
}
/** A piece as a geometry of its own, for the shared kit to colour and join. */
export function piece(s: Sculpt): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.n, 3)); g.setIndex(new THREE.BufferAttribute(s.ix, 1)); return g; }

// ---- head ----
/** What makes one face differ from the next. All around 1, but for `age`, 0 to 1. */
export interface Face { jaw: number; chin: number; nose: number; bridge: number; cheek: number; lips: number; brow: number; eyes: number; long: number }
export const HEAD_Y = 1.615, EYE = { x: 0.0312, y: 0.0085, z: -0.0775, r: 0.0122 };
export function faceFrom(seed: number, curve: number): Face { const r = (i: number) => { const v = Math.sin(seed * 91.7 + i * 37.13) * 43758.5453; return v - Math.floor(v); }, a = (i: number, k: number) => 1 + (r(i) - 0.5) * 2 * k; return { jaw: a(1, 0.10) - 0.07 * (curve - 0.5), chin: a(2, 0.16) - 0.10 * (curve - 0.5), nose: a(3, 0.18) - 0.08 * (curve - 0.5), bridge: a(4, 0.35), cheek: a(5, 0.25), lips: a(6, 0.28) + 0.10 * (curve - 0.5), brow: a(7, 0.5) - 0.45 * (curve - 0.5), eyes: a(8, 0.04), long: a(9, 0.035) }; }
/** The head without ears and hair, in its own frame with the middle between the ears at 0. */
export function headField(q: Face): Field {
  return (X, Y, z) => {
    const x = Math.abs(X), y = Y / q.long; let d = egg(x, y - 0.032, z - 0.017, 0.0745, 0.0885, 0.0940);
    d = blend(d, egg(x, y - 0.006, z + 0.024, 0.0635, 0.088, 0.0640), 0.03); d = blend(d, egg(x, y + 0.060, z + 0.022, 0.0490 * q.jaw, 0.046, 0.0560), 0.035); d = blend(d, egg(x - 0.044 * q.jaw, y + 0.054, z - 0.006, 0.0150, 0.030, 0.030), 0.035);
    d = blend(d, egg(x, y + 0.097, z + 0.0665, 0.0215 * q.chin, 0.0165, 0.0170), 0.026); d = blend(d, egg(x - 0.0445, y + 0.019, z + 0.0565, 0.0200, 0.0150 * q.cheek, 0.0225), 0.026);
    d = blend(d, rod(x, y, z, 0.006, 0.0285, -0.0835, 0.044, 0.0290, -0.0640, 0.0085 + 0.0022 * q.brow, 0.0075), 0.018);
    d = carve(d, Math.hypot(x - EYE.x * q.eyes, (y - EYE.y) * 1.15, z + 0.0985) - 0.0195, 0.016);
    d = blend(d, rod(x, y, z, 0, 0.018, -0.0835, 0, -0.027, -0.1035, 0.0060 * (0.6 + 0.4 * q.nose), 0.0080 * q.nose), 0.013); d = blend(d, Math.hypot(x, y + 0.0305, z + 0.1045) - 0.0098 * q.nose, 0.008); d = blend(d, egg(x - 0.0118 * q.nose, y + 0.0350, z + 0.0935, 0.0068, 0.0066, 0.0095), 0.006);
    d = blend(d, egg(x, y + 0.0615, z + 0.0750, 0.0290, 0.0210, 0.0200), 0.018); d = blend(d, rod(x, y, z, 0.0035, -0.0548, -0.0945, 0.0185, -0.0590, -0.0850, 0.0050 * q.lips, 0.0025), 0.006); d = blend(d, rod(x, y, z, 0, -0.0672, -0.0928, 0.0165, -0.0635, -0.0850, 0.0060 * q.lips, 0.0026), 0.006);
    d = carve(d, rod(x, y, z, 0, -0.0607, -0.1010, 0.0225, -0.0600, -0.0868, 0.0012, 0.0012), 0.004); return carve(d, egg(x, y + 0.0815, z + 0.0960, 0.019, 0.0055, 0.0080), 0.010);
  };
}
/** How far the surface of `f` is from the middle of the head, looking out along a direction. */
export function outward(f: Field, dx: number, dy: number, dz: number, from = 0.17): number { let t = from; for (let i = 0; i < 26; i++) { const d = f(dx * t, dy * t - 0.008, dz * t - 0.006); if (d < 0.0002) break; t -= Math.max(0.0004, d * 0.85); if (t < 0.02) break; } return t; }
/** From the crown (u 0) to under the chin (u 1), and round from the back through the face and round again (v 0 to 1), with most of the detail in the face. */
export function lookout(u: number, v: number): [number, number, number, number, number] { const s = v * 2 - 1, a = Math.PI * (0.40 * s + 0.60 * s * s * s), w = 2 * u - 1, t = Math.PI * 0.5 * (1.04 + 0.66 * w + 0.22 * w * w * w), q = Math.sin(t); return [Math.sin(a) * q, Math.cos(t), -Math.cos(a) * q, a, t]; }
