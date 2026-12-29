// Somebody with an ordinary head, close enough to talk to: skin, eyes, hair and clothes over the shapes in human.ts,
// all in one skinned mesh with one material. What is finer than a few millimetres, like lips, brows, weave and strands
// of hair, is drawn for each pixel.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { drawing } from '../level.ts';
import { B, SX, ease } from './figure.ts';
import type { Bone } from './figure.ts';
import { EYE, HEAD_Y, collar, everyBody, faceFrom, front, headField, lookout, outward, sculpt } from './human.ts';
import type { Cut, Face, Frame, Piece, Sculpt } from './human.ts';
import { limb, surf } from './shapes.ts';
import type { P3 } from './shapes.ts';
import type { Look } from '../../sim/look.ts';
import { LOOK as HOODED } from '../../sim/deckster.ts';

/** What a corner is made of (aM.x). The other three numbers mean something different to each. */
const K = { plain: 0, skin: 1, face: 2, eye: 3, hair: 4, jersey: 5, woven: 6, lash: 7 } as const;
type Rgb = [number, number, number];
const rgb = (c: number, k = 1): Rgb => { const q = new THREE.Color(c); return [q.r * k, q.g * k, q.b * k]; }, TAU = Math.PI * 2;

/** Numbers put one after another, in room that is used again for the next person. */
class Room<T extends Float32Array | Uint16Array | Uint32Array> {
  n = 0; a: T; private make: (n: number) => T;
  constructor(make: (n: number) => T) { this.make = make; this.a = make(1 << 16); }
  /** Makes place for `n` more and says where they start. */
  more(n: number): number { const at = this.n; this.n += n; if (this.n > this.a.length) { const b = this.make(Math.max(this.n, this.a.length * 2)); b.set(this.a); this.a = b; } return at; }
  set(v: ArrayLike<number>) { const at = this.more(v.length); this.a.set(v, at); }
  take(): T { return this.a.slice(0, this.n) as T; }
}
const f32 = () => new Room((n) => new Float32Array(n)), u16 = () => new Room((n) => new Uint16Array(n)), rooms = { pos: f32(), nor: f32(), uv: f32(), col: f32(), mat: f32(), sw: f32(), si: u16(), ix: new Room((n) => new Uint32Array(n)) };

/** Puts one person together. Only one at a time: they share the room it is done in. */
export class Assembly {
  constructor() { for (const r of Object.values(rooms)) r.n = 0; }
  private join(g: { p: ArrayLike<number>; n: ArrayLike<number>; uv?: ArrayLike<number>; ix?: ArrayLike<number> }, m: [number, number, number, number], c: Rgb) {
    const n = g.p.length / 3, base = rooms.pos.n / 3; rooms.pos.set(g.p); rooms.nor.set(g.n); if (g.uv) rooms.uv.set(g.uv); else { const at = rooms.uv.more(n * 2); rooms.uv.a.fill(0, at, at + n * 2); }
    const ca = rooms.col.more(n * 3), ma = rooms.mat.more(n * 4), C = rooms.col.a, M = rooms.mat.a; for (let i = 0; i < n; i++) { C[ca + 3 * i] = c[0]; C[ca + 3 * i + 1] = c[1]; C[ca + 3 * i + 2] = c[2]; M[ma + 4 * i] = m[0]; M[ma + 4 * i + 1] = m[1]; M[ma + 4 * i + 2] = m[2]; M[ma + 4 * i + 3] = m[3]; }
    const many = g.ix ? g.ix.length : n, at = rooms.ix.more(many), I = rooms.ix.a; for (let i = 0; i < many; i++) I[at + i] = base + (g.ix ? g.ix[i] : i);
  }
  /** A modelled piece, which knows which joints move it. */
  body(s: Sculpt, m: [number, number, number, number], c: Rgb) { this.join(s, m, c); rooms.si.set(s.si); rooms.sw.set(s.sw); return this; }
  /** Anything else, held by one joint or by two that trade places round the height `y`. */
  part(g: THREE.BufferGeometry | THREE.BufferGeometry[], m: [number, number, number, number], c: Rgb, high: Bone, low: Bone = high, y = 0, soft = 0.05) {
    for (const q of Array.isArray(g) ? g : [g]) { const p = q.attributes.position.array, n = p.length / 3; this.join({ p, n: q.attributes.normal.array, uv: q.attributes.uv?.array, ix: q.index?.array }, m, c); const a = rooms.si.more(n * 4), b = rooms.sw.more(n * 4), S = rooms.si.a, W = rooms.sw.a; for (let i = 0; i < n; i++) { const k = high === low ? 0 : 1 - ease((p[3 * i + 1] - y) / (2 * soft) + 0.5); S[a + 4 * i] = B[high]; S[a + 4 * i + 1] = B[low]; S[a + 4 * i + 2] = S[a + 4 * i + 3] = 0; W[b + 4 * i] = 1 - k; W[b + 4 * i + 1] = k; W[b + 4 * i + 2] = W[b + 4 * i + 3] = 0; } } return this;
  }
  /** Sets one of the numbers in aM for each corner of what was added last. */
  last(n: number, k: 1 | 2 | 3, f: (i: number) => number) { const base = rooms.mat.n / 4 - n; for (let i = 0; i < n; i++) rooms.mat.a[(base + i) * 4 + k] = f(i); return this; }
  /** Adds what another figure's kit made, such as a hat or a hoodie, keeping its colours and its joints. */
  graft(g: THREE.BufferGeometry) { const a = g.attributes, n = a.position.count, m = a.aM; this.join({ p: a.position.array, n: a.normal.array, uv: a.uv.array, ix: g.index!.array }, [K.plain, 0, 0, 0], [0, 0, 0]); rooms.col.a.set(a.color.array, rooms.col.n - n * 3); rooms.si.set(a.skinIndex.array); rooms.sw.set(a.skinWeight.array); const base = rooms.mat.n / 4 - n; for (let i = 0; i < n; i++) { const knit = m.getX(i) > 0.8; rooms.mat.a.set([knit ? K.jersey : K.plain, knit ? 9 : m.getX(i), m.getY(i), 0], (base + i) * 4); } return this; }
  geometry() { const g = new THREE.BufferGeometry(), put = (k: string, a: THREE.TypedArray, n: number) => g.setAttribute(k, new THREE.BufferAttribute(a, n)); put('position', rooms.pos.take(), 3); put('normal', rooms.nor.take(), 3); put('uv', rooms.uv.take(), 2); put('color', rooms.col.take(), 3); put('aM', rooms.mat.take(), 4); put('skinIndex', rooms.si.take(), 4); put('skinWeight', rooms.sw.take(), 4); const ix = rooms.ix; g.setIndex(new THREE.BufferAttribute(rooms.pos.n / 3 > 65535 ? ix.take() : new Uint16Array(ix.a.subarray(0, ix.n)), 1)); return g; }
}

/** A number from 0 to 1 that stays with somebody, whatever they have on. */
const hash = (o: Look, i: number) => { const v = Math.sin((o.height * 977.1 + o.build * 531.7 + (o.skin % 997) + (o.hair % 991) * 1.3 + (o.eyes % 983) * 0.7) * 0.37 + i * 19.19) * 43758.5453; return v - Math.floor(v); };
/** Shape of the body and face, from a look. The same person always gets the same one. */
export function frameOf(o: Look): { frame: Frame; face: number; curve: number } { const curve = o.beard ? 0 : o.style === 'long' || o.style === 'bun' ? (hash(o, 1) < 0.8 ? 1 : 0.5) : hash(o, 1) < 0.35 ? 1 : hash(o, 1) < 0.5 ? 0.5 : 0; return { frame: { build: o.build, curve }, face: Math.floor(hash(o, 2) * 9), curve }; }

// ---- head and hair ----
interface Head { q: Face; reach: (dx: number, dy: number, dz: number) => number; skin: THREE.BufferGeometry }
const heads = new Map<string, Head>();
const headName = (seed: number, curve: number) => `${seed}/${curve}/${drawing.level}`;
function headOf(seed: number, curve: number): Head { const had = heads.get(headName(seed, curve)); if (had) return had; const work = heading(seed, curve); for (;;) { const r = work.next(); if (r.done) return r.value; } }
function* heading(seed: number, curve: number): Generator<void, Head> {
  const key = headName(seed, curve), q = faceFrom(seed + 1, curve), f = headField(q), k = drawing.level === 'full' ? 1 : 0.72, nu = Math.round(62 * k), nv = Math.round(66 * k);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ix: number[] = [], e = 0.0009; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    if (j === 0) yield;
    const [dx, dy, dz] = lookout(i / nu, j / nv), t = outward(f, dx, dy, dz), x = dx * t, y = dy * t - 0.008, z = dz * t - 0.006, gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1; pos.push(x, y + HEAD_Y, z); nor.push(gx / l, gy / l, gz / l); uv.push(z < -0.01 ? x : 9, y / q.long);
    if (i < nu && j < nv) { const a = i * (nv + 1) + j, b = a + nv + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } }
  const skin = new THREE.BufferGeometry(); skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); skin.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); skin.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); skin.setIndex(ix);
  const h: Head = { q, skin, reach: (dx, dy, dz) => outward(f, dx, dy, dz) }; heads.set(key, h); return h;
}
/** The hair of one style over one head. `edge` is 0 where it ends and 1 well inside, so that its ends can be ragged. */
function hairOf(h: Head, style: Look['style'], hat: boolean, curve: number): { g: THREE.BufferGeometry; edge: number[] } {
  const curl = style === 'curly', long = style === 'long', back = style === 'bun', nu = long ? 34 : 22, nv = 60, edge: number[] = [], thick = (hat ? 0.004 : curl ? 0.030 : long ? 0.012 : back ? 0.007 : 0.013 + 0.004 * curve);
  const g = surf(nu, nv, (u, v): P3 => {
    const a = (v * 2 - 1) * Math.PI, side = Math.abs(a), temple = Math.exp(-(((side - 0.72) / 0.22) ** 2)), ear = Math.exp(-(((side - 1.72) / 0.20) ** 2)), top = 0.80 - 0.13 * temple + (long || back ? -0.02 : 0) + (hat ? 0.22 : 0), end = top + (1.62 - top) * ease((side - 0.92) / 0.42) + 0.42 * ease((side - 1.75) / 0.5) - 0.16 * ear * (long ? 0 : 1);
    const hang = long ? ease((side - 1.05) / 0.38) * (0.235 + 0.02 * Math.sin(a * 5)) : 0, w = long ? Math.min(1, u / 0.55) : u, q = w * end, dx = Math.sin(a) * Math.sin(q), dy = Math.cos(q), dz = -Math.cos(a) * Math.sin(q), fall = 1 - ease((w - 0.72) / 0.28) * (hang > 0.02 ? 0.3 : 1);
    // Fuller on top, close at the sides and the nape.
    const crown = Math.exp(-(((q - 0.35) / 0.55) ** 2)), quiff = style === 'short' && !hat ? 0.010 * Math.exp(-(((q - 0.70) / 0.2) ** 2 + (a / 0.7) ** 2)) : 0, lump = curl ? 0.008 * Math.sin(q * 21 + 2 * Math.sin(a * 5)) * Math.sin(a * 9 + q * 7) : 0.0018 * Math.sin(a * 17 + 3 * Math.sin(q * 5));
    const t = h.reach(dx, dy, dz) + (thick * (curl ? 0.75 + 0.35 * crown : 0.42 + 0.75 * crown) + quiff + lump) * Math.max(0.10, fall); let x = dx * t, y = dy * t - 0.008, z = dz * t - 0.006;
    if (long && u > 0.55) { const d = (u - 0.55) / 0.45, s = Math.sin(a); y -= d * hang; x = x * (1 + 0.06 * Math.sin(d * 2.6)) + s * 0.012 * Math.sin(d * 3.1); z += (0.040 * d + 0.006 * Math.sin(d * 9 + a * 6)) * (hang / 0.235) * (0.4 + 0.6 * Math.max(0, -Math.cos(a))); }
    return [x, y + HEAD_Y, z];
  }, true), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); edge.push(Math.min(1, (1 - u) / (long ? 0.10 : 0.16))); uv.setXY(i, u * (long ? 3.2 : 1.2) + (curl ? 20 : 0), uv.getY(i) * 1.0); }
  return { g, edge };
}
const lid = (s: number, up: boolean, q: Face, open: number) => { const c = Math.max(0, 1 - s * s); return up ? 0.0047 * open * c ** 0.75 + 0.0006 * s : -0.0036 * open * c ** 0.85 + 0.0006 * s - 0.0002 * q.eyes; };

/** The face and everything on it. */
function head(b: Assembly, o: Look, seed: number, curve: number) {
  const h = headOf(seed, curve), q = h.q, skin = rgb(o.skin), hairC = new THREE.Color(o.hair), grey = hairC.r * 0.3 + hairC.g * 0.6 + hairC.b * 0.1, shadow = o.beard ? 1 : curve < 0.4 ? 0.55 * hash(o, 7) : 0; b.part(h.skin, [K.face, shadow, Math.min(1, Math.sqrt(grey)), hash(o, 5)], skin, 'head');
  for (const s of [1, -1]) {
    const cx = s * EYE.x * q.eyes, cy = HEAD_Y + EYE.y * q.long, cz = EYE.z, R = EYE.r + 0.0013, open = 0.80 + 0.18 * hash(o, 6) - 0.12 * (1 - curve);
    const ball = surf(10, 14, (u, v) => { const t = u * 1.35, a = v * TAU; return [cx + Math.cos(a) * Math.sin(t) * EYE.r, cy + Math.sin(a) * Math.sin(t) * EYE.r, cz - Math.cos(t) * EYE.r]; }, true), uv = ball.attributes.uv, p = ball.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - cx) / EYE.r * s, (p.getY(i) - cy) / EYE.r); b.part(ball, [K.eye, 0, 0, 0], rgb(o.eyes), 'head');
    // Lids slide over the ball, a little proud of it, and run back under the skin round the socket.
    for (const up of [true, false]) { const g = surf(6, 14, (u, v) => { const k = v * 2 - 1, x = k * 0.0129, from = lid(k * s, up, q, open), y = from + ((up ? 0.0122 : -0.0118) - from) * u, r2 = R * R - x * x - y * y; return [cx + x, cy + y, cz - Math.sqrt(Math.max(1e-7, r2)) - (u === 0 ? -0.0010 : 0) - 0.0008 * Math.sin(u * 3)]; }, up); const t = g.attributes.uv; for (let i = 0; i < t.count; i++) t.setXY(i, 5, up ? t.getX(i) : 2 + t.getX(i)); b.part(g, [K.face, 0, 0, hash(o, 5)], skin, 'head'); }
    b.part(surf(1, 12, (u, v) => { const k = v * 2 - 1, x = k * 0.0125, y = lid(k * s, true, q, open), z = Math.sqrt(Math.max(1e-7, R * R - x * x - y * y)); return [cx + x * (1 + 0.10 * u), cy + y + u * (0.0010 + 0.0012 * curve) + 0.0002, cz - z - 0.0004 - u * (0.0026 + 0.002 * curve) * (1 - 0.5 * k * k)]; }, true), [K.lash, 0, 0, 0], [0.008, 0.006, 0.005], 'head');
    // An ear: the rolled rim, the bowl, the lobe.
    const ex = s * (h.reach(s, 0.05, 0.12) * 0.985 + 0.0015), E = (y: number, z: number, out: number): P3 => [ex + s * out, HEAD_Y + y, z + 0.012]; b.part([limb([E(0.004, -0.012, 0.000), E(0.020, -0.013, 0.004), E(0.030, 0.000, 0.009), E(0.024, 0.014, 0.013), E(0.004, 0.015, 0.012), E(-0.014, 0.005, 0.007), E(-0.026, -0.005, 0.004)], [0.0022, 0.0034, 0.0038, 0.0036, 0.0032, 0.0040, 0.0046], 1, 22, 7), limb([E(0.016, 0.004, 0.006), E(0.002, 0.006, 0.007), E(-0.010, -0.001, 0.004)], [0.0030, 0.0036, 0.0026], 1, 9, 6), surf(5, 8, (u, v) => { const a = v * TAU; return E(0.003 + Math.sin(a) * 0.023 * u, 0.001 + Math.cos(a) * 0.012 * u, 0.0015 + 0.006 * u * u * (0.5 + 0.5 * Math.cos(a))); }, s > 0)], [K.skin, 0.55, 0, 0], skin, 'head');
  }
  const hat = o.hat !== 'none'; if (o.style !== 'bald' && o.hat !== 'hood') {
    const { g, edge } = hairOf(h, o.style, hat, curve); b.part(g, [K.hair, 1, hash(o, 8), 0], rgb(o.hair), 'head').last(edge.length, 1, (i) => edge[i]);
    if (o.style === 'bun' && !hat) { const g2 = surf(12, 18, (u, v) => { const t = u * Math.PI, a = v * TAU, r = 0.036 + 0.0025 * Math.sin(a * 3 + t * 5); return [Math.cos(a) * Math.sin(t) * r * 1.05, HEAD_Y + 0.066 + Math.sin(a) * Math.sin(t) * r, 0.112 + Math.cos(t) * r * -0.85]; }); b.part(g2, [K.hair, 1, hash(o, 8), 0], rgb(o.hair), 'head'); }
  } else if (o.hat === 'hood') { const { g, edge } = hairOf(h, 'short', true, curve); b.part(g, [K.hair, 1, hash(o, 8), 0], rgb(o.hair), 'head').last(edge.length, 1, (i) => edge[i]); }
  if (o.beard) { // short and close, thicker at the chin
    const edge: number[] = [], g = surf(14, 40, (u, v): P3 => { const a = (v * 2 - 1) * 1.72, k = Math.abs(a), from = 1.92 - 0.46 * ease((k - 0.40) / 0.85) + 0.24 * (1 - ease((k - 0.24) / 0.13)), t = from + (2.72 - from) * u, dx = Math.sin(a) * Math.sin(t), dy = Math.cos(t), dz = -Math.cos(a) * Math.sin(t), r = h.reach(dx, dy, dz) + 0.0012 + 0.0072 * Math.sin(Math.min(1, u * 2.4) * 1.57) * (1 - 0.55 * ease((k - 0.5) / 1.0)) * (1 - ease((u - 0.8) / 0.2)); return [dx * r, dy * r - 0.008 + HEAD_Y, dz * r - 0.006]; }, false), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); edge.push(Math.min(1, u / 0.22, v / 0.08, (1 - v) / 0.08)); uv.setXY(i, u * 1.4 + 20, v * 0.8); } b.part(g, [K.hair, 1, 0.5, 0], rgb(o.hair, 0.85), 'head').last(edge.length, 1, (i) => edge[i]);
  }
  if (o.glasses) glasses(b, o, q, h);
}
function glasses(b: Assembly, o: Look, q: Face, h: Head) {
  const dark = o.hat === 'hood' || hash(o, 9) < 0.5, thin = !dark && hash(o, 10) < 0.5, c = thin ? rgb(0x8c8f94) : hash(o, 11) < 0.4 ? rgb(0x3a2213) : rgb(0x0b0b0d), m: [number, number, number, number] = [K.plain, 0.22, thin ? 0.8 : 0.05, 0], cy = HEAD_Y + EYE.y - 0.001, wide = 0.0245, tall = dark ? 0.0195 : 0.0175, r = thin ? 0.0009 : 0.0019;
  const rim = (s: number, a: number, k = 1): P3 => { const cs = Math.cos(a), sn = Math.sin(a), n = 2.6, f = (Math.abs(cs) ** n + Math.abs(sn) ** n) ** (-1 / n), x = s * (0.0325 * q.eyes) + cs * f * wide * k, y = sn * f * tall * k; return [x, cy + y, -0.1015 + 4.2 * Math.max(0, Math.abs(x) - 0.012) ** 2 + (y < 0 ? 0.0015 : 0)]; };
  const temple = h.reach(1, 0.1, 0) + 0.002; for (const s of [1, -1]) {
    b.part(surf(26, 6, (u, v) => { const p = rim(s, u * TAU), a = v * TAU, i = rim(s, u * TAU, 1.1), dx = i[0] - p[0], dy = i[1] - p[1], l = Math.hypot(dx, dy); return [p[0] + (dx / l) * Math.cos(a) * r, p[1] + (dy / l) * Math.cos(a) * r, p[2] + Math.sin(a) * r * 1.2]; }), m, c, 'head');
    b.part(limb([[s * 0.0565, cy + 0.006, -0.0940], [s * temple * 0.99, cy + 0.006, -0.045], [s * (temple + 0.001), cy + 0.004, 0.004], [s * temple, cy - 0.012, 0.026]], [r * 1.1, r, r, r], 1.4, 10, 6), m, c, 'head');
    if (dark) b.part(surf(4, 20, (u, v) => rim(s, v * TAU, u)), [K.plain, 0.05, 0.25, 0], [0.006, 0.007, 0.009], 'head');
  }
  b.part(limb([[-0.0095, cy + 0.004, -0.1005], [0, cy + 0.0075, -0.1035], [0.0095, cy + 0.004, -0.1005]], [r, r, r], 1, 6, 6), m, c, 'head');
}

/** Marks along a finger, across it and round to the back of it, for the nail and the creases to be drawn by. */
function tagged(g: THREE.BufferGeometry, s: number, j: P3[]): THREE.BufferGeometry { const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, tip = j[j.length - 1], last = j[j.length - 2], dx = tip[0] - last[0], dy = tip[1] - last[1], l = Math.hypot(dx, dy), bx = (-dy / l) * s, by = (dx / l) * s, k = Math.sign(bx * s) || 1; for (let i = 0; i < p.count; i++) uv.setXY(i, 1 + uv.getX(i), n.getZ(i) * ((n.getX(i) * bx + n.getY(i) * by) * k > 0 ? 1 : 9)); return g; }
/** A hand, relaxed: a palm, four fingers with their joints and a thumb. */
export function handShape(s: number): THREE.BufferGeometry[] {
  const x = s * (SX + 0.0362), out: THREE.BufferGeometry[] = []; out.push(limb([[x, 0.895, -0.010], [x, 0.868, -0.011], [x - s * 0.001, 0.835, -0.013], [x - s * 0.002, 0.795, -0.014], [x - s * 0.003, 0.777, -0.014]], [0.0165, 0.0185, 0.0265, 0.0285, 0.0225], 0.55, 14, 14).applyMatrix4(new THREE.Matrix4().makeTranslation(-x, 0, 0.013)).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).applyMatrix4(new THREE.Matrix4().makeTranslation(x, 0, -0.013)));
  [[-0.0345, 0.074, 0.0080], [-0.0180, 0.082, 0.0084], [-0.0022, 0.077, 0.0081], [0.0125, 0.061, 0.0070]].forEach(([z, len, r], i) => { // each joint bends the next bone further in, the little finger most
    const c = 0.78 + 0.13 * i, y = 0.790 - 0.0016 * i * i * 0.4, joints: P3[] = [[x - s * 0.001, y + 0.014, z + 0.002]]; let a = 0.20 * c, px = x - s * 0.002, py = y; for (const [bone, bend] of [[0.47, 0.42], [0.31, 0.24], [0.22, 0]] as const) { joints.push([px, py, z + 0.001 * i]); px -= s * Math.sin(a) * bone * len; py -= Math.cos(a) * bone * len; a += bend * c; } joints.push([px, py, z + 0.0015 * i]);
    out.push(tagged(limb(joints, [r * 0.96, r * 1.10, r * 1.05, r * 0.98, r * 0.70], 1, 16, 10), s, joints)); });
  out.push(limb([[x - s * 0.004, 0.858, -0.028], [x - s * 0.010, 0.832, -0.048], [x - s * 0.017, 0.806, -0.060], [x - s * 0.021, 0.782, -0.063]], [0.0125, 0.0112, 0.0095, 0.0070], 1, 11, 8)); return out;
}

/** Corners this far apart, in metres: tops and trousers, then skin and shoes. */
const FINE = { full: [0.0175, 0.0125], balanced: [0.026, 0.017], light: [0.045, 0.030] };
/** The same for a hood, which is thin. */
const FOLD = { full: 0.0092, balanced: 0.011, light: 0.014 };
/** What strangers wear, from their number: a tee, a long sleeve or a jacket over one. */
const cutOf = (o: Look): Cut => (hash(o, 3) < 0.42 ? 'tee' : hash(o, 3) < 0.72 ? 'long' : hash(o, 4) < 0.6 ? 'open' : 'jacket');
/** Builds the whole person. `extra` is a hat or a hoodie made with the ordinary kit. */
export function passenger(o: Look, extra: THREE.BufferGeometry | null): THREE.BufferGeometry {
  const { frame, face, curve } = frameOf(o), b = new Assembly(), [big, small] = FINE[drawing.level], skin = rgb(o.skin), hood = o.hat === 'hood', cut: Cut = hood ? 'hoodie' : cutOf(o), coat = cut === 'jacket' || cut === 'open', add = (p: Piece, m: [number, number, number, number], c: Rgb, step = big, bare?: number) => b.body(sculpt(p, frame, step, bare), m, c), seed = hash(o, 4);
  const jeans = hash(o, 12) < 0.5, pattern = hood ? 6 : cut === 'tee' ? (seed < 0.6 ? 0 : seed < 0.85 ? 1 : 2) : cut === 'long' ? (seed < 0.35 ? 0 : seed < 0.55 ? 1 : seed < 0.8 ? 3 : 4) : 5;
  if (!hood) { const edge = collar(cut, frame), r = coat ? 0.0105 : 0.0085, tall = coat ? 1.9 : cut === 'long' && pattern > 2 ? 2.1 : 1.1; b.part(surf(36, 8, (u, v) => { const [x, y, z] = edge(u * TAU), a = v * TAU, k = Math.cos(a) * r; return [x + Math.cos(u * TAU) * k, y + Math.sin(a) * r * tall + 0.003 * (tall - 1), z + Math.sin(u * TAU) * k]; }), [K.jersey, 9, 0, 0], rgb(o.top, 0.86), 'chest'); }
  add(cut, [coat ? K.woven : K.jersey, pattern, seed, cut === 'tee' ? 1 : 0], rgb(o.top));
  if (hood) { // the hood itself, and two cords with metal ends
    add('hood', [K.jersey, 9, 0, 0], rgb(o.top), FOLD[drawing.level]); const z = front('hoodie', frame); for (const s of [1, -1]) { const x = s * 0.030, y0 = 1.425, long = s > 0 ? 0.135 : 0.115; b.part(limb([0, 0.33, 0.66, 1].map((t): P3 => [x + s * 0.006 * Math.sin(t * 2.4), y0 - long * t, z(x, y0 - long * t) - 0.0045 - (t === 0 ? -0.004 : 0)]), [0.0026, 0.0026, 0.0026, 0.0026], 1, 14, 6), [K.jersey, 9, 0, 0], [0.62, 0.60, 0.55], 'chest'); b.part(limb([[x + s * 0.004, y0 - long + 0.004, z(x, y0 - long) - 0.0045], [x + s * 0.004, y0 - long - 0.012, z(x, y0 - long - 0.012) - 0.0045]], [0.0033, 0.0033], 1, 4, 6), [K.plain, 0.28, 0.9, 0], [0.55, 0.56, 0.58], 'chest'); }
  }
  add('legs', [K.woven, jeans ? 8 : 7, seed, 0], rgb(o.legs));
  add('neck', [K.skin, 0, 0, 0], skin, small); if (cut === 'tee') add('arms', [K.skin, 0, 0, 0], skin, small, 0.12); for (const s of [1, -1]) b.part(handShape(s), [K.skin, 0.25, 0, 0], skin, s > 0 ? 'foreR' : 'foreL');
  const smart = hash(o, 13) < 0.3, shoeC = smart ? rgb(0x1a110b) : hash(o, 13) < 0.55 ? rgb(0xd9d7d0) : hash(o, 13) < 0.8 ? rgb(0x17181b) : rgb(o.stripe, 0.6); add('shoe', [smart ? K.plain : K.woven, smart ? 0.35 : 9, 0, 0], shoeC, small); add('sole', [K.plain, 0.75, 0, 0], smart ? [0.012, 0.010, 0.009] : [0.62, 0.61, 0.57], small);
  head(b, o, face, curve); if (extra) b.graft(extra); return b.geometry();
}

/** Makes the shapes that people are put together from, a little at a time, until there are none left to make. Call it for each frame with the milliseconds it may take. */
let ahead: Generator<void, void> | null = null, aheadFor = '';
export function readyPeople(ms: number): boolean {
  if (aheadFor !== drawing.level) { aheadFor = drawing.level; ahead = (function* () { const [big, small] = FINE[drawing.level]; yield* everyBody(big, small, 0.12, FOLD[drawing.level], frameOf(HOODED).frame); for (const curve of [0, 1, 0.5]) for (let face = 0; face < 9; face++) if (!heads.has(headName(face, curve))) yield* heading(face, curve); })(); }
  if (!ahead) return true; const end = performance.now() + ms; do if (ahead.next().done) { ahead = null; return true; } while (performance.now() < end); return false;
}

let shared: THREE.MeshStandardMaterial | null = null;
export function fleshAndCloth(): THREE.MeshStandardMaterial {
  return (shared ??= air(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'person', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aM; varying vec4 vM; varying vec2 vT; varying vec3 vB, vBn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vT = uv; vB = position; vBn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vM; varying vec2 vT; varying vec3 vB, vBn; float edgeOf(float d, float w) { return clamp(0.5 - d / max(w, 1e-5), 0.0, 1.0); }
      vec3 bumped(vec3 n, float h) { vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition), r1 = cross(b, n), r2 = cross(n, a); float det = dot(a, r1); return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      int what = int(vM.x + 0.5); float gloss = 0.6, metal = 0.0, relief = 0.0, fuzz = 0.0, blood = 0.0, px = max(length(fwidth(vB)), 1e-5), fine = 1.0 - smoothstep(0.0012, 0.004, px); vec3 c = diffuseColor.rgb;
      if (what == 0) { gloss = vM.y; metal = vM.z; }
      else if (what < 3) {
        blood = 1.0; vec2 m = vT; float n1 = texture2D(uNoise, vB.xy * 9.0 + vB.z * 7.0).r - 0.5, n2 = texture2D(uNoise, vB.yz * 60.0 + vB.x * 41.0).g - 0.5, lum = dot(c, vec3(0.3, 0.6, 0.1)), flush = 0.0; c *= 1.0 + 0.16 * n1 + 0.10 * n2 * fine; gloss = 0.57 + 0.14 * n2; relief = n2 * 0.00022 * fine;
        if (what == 1) { flush = vM.y * 0.8; if (vT.x > 1.0) { // a finger: creases over the joints, and a nail
          float u = vT.x - 1.0, w = abs(vT.y), back = step(w, 1.0); float line = exp(-pow((u - 0.52) / 0.012, 2.0)) + exp(-pow((u - 0.55) / 0.010, 2.0)) + 0.8 * exp(-pow((u - 0.70) / 0.010, 2.0)); c *= 1.0 - 0.11 * line * back; flush = max(flush, 0.5 * back * (exp(-pow((u - 0.53) / 0.06, 2.0)) + smoothstep(0.75, 0.95, u)));
          float nail = max(abs(u - 0.875) / 0.085, w / 0.66), k = back * smoothstep(1.06, 0.94, pow(pow(abs(u - 0.875) / 0.085, 3.0) + pow(w / 0.66, 3.0), 0.333)); c = mix(c, c * 0.55, back * smoothstep(1.35, 1.0, nail) * 0.5); c = mix(c, mix(c * vec3(1.15, 1.02, 0.98), vec3(0.62, 0.40, 0.34), 0.35), k); gloss = mix(gloss, 0.30, k); } }
        else if (m.x > 4.0 && m.x < 6.0) { float v = m.y < 1.5 ? m.y : m.y - 2.0; flush = 0.10; c *= 0.74 + 0.26 * smoothstep(0.0, 0.8, v); c *= 1.0 - 0.45 * smoothstep(0.10, 0.0, v); if (m.y < 1.5) c *= 1.0 - 0.22 * smoothstep(0.10, 0.0, abs(v - 0.62)); gloss = 0.42; }
        else if (m.x < 4.0) {
          float x = abs(m.x), y = m.y; vec3 hair = vec3(1.0, 0.74, 0.54) * vM.z * vM.z * 0.7 + 0.004;
          flush = 0.26 * exp(-dot(vec2(x - 0.043, y + 0.026), vec2(x - 0.043, y + 0.026)) / 0.00034) + 0.45 * exp(-dot(vec2(x, y + 0.031), vec2(x, y + 0.031)) / 0.00016) + 0.2 * exp(-dot(vec2(x, y + 0.098), vec2(x, y + 0.098)) / 0.0003);
          c *= 1.0 - 0.12 * exp(-(pow((x - 0.030) / 0.013, 2.0) + pow((y + 0.0065) / 0.0045, 2.0))); // under the eyes
          c *= 1.0 - 0.28 * exp(-(pow((x - 0.0125) / 0.005, 2.0) + pow((y - 0.010) / 0.008, 2.0))); c *= 1.0 - 0.16 * exp(-pow((x - 0.0175 - (y + 0.036) * -0.55) / 0.0024, 2.0)) * smoothstep(-0.056, -0.040, y) * smoothstep(-0.026, -0.034, y);
          c = mix(c, c * vec3(0.26, 0.16, 0.13), edgeOf((length(vec2((x - 0.0066) * 1.0, (y + 0.0408) * 1.9)) - 0.0034), max(px, 0.0012)) * 0.9); // nostrils
          // Stubble over jaw, chin and lip.
          float jaw = smoothstep(-0.034, -0.050, y + 0.35 * max(0.0, x - 0.045)) * (1.0 - smoothstep(0.0, 0.004, 0.0)) ; float grain = 0.6 + 0.8 * step(0.45, texture2D(uNoise, vec2(m.x, y) * 210.0).g); c = mix(c, c * 0.55 + hair * 0.20, vM.y * jaw * 0.62 * mix(0.9, grain, fine));
          if (vM.y > 0.99) { float mid = y + 0.0465 + 0.26 * x * step(0.010, x) * (x - 0.010) * 40.0, lipHair = smoothstep(0.0062, 0.0030, abs(mid)) * smoothstep(0.034, 0.026, x) * smoothstep(0.0, 0.0022, x + 0.0012), tuft = smoothstep(0.0060, 0.0030, length(vec2(x * 0.8, y + 0.0755))), hairs = texture2D(uNoise, vec2((m.x + sign(m.x) * (y + 0.046) * 0.7) * 95.0, y * 14.0)).g; c = mix(c, hair * (0.45 + 0.5 * hairs), clamp(max(lipHair, tuft) * (0.55 + 0.8 * mix(0.5, hairs, fine)), 0.0, 0.94)); relief += max(lipHair, tuft) * hairs * 0.0005 * fine; }
          // Lips.
          float w = 0.0238, bow = 0.0015 * exp(-pow((x - 0.0055) / 0.004, 2.0)) - 0.0010 * exp(-pow(x / 0.0028, 2.0)), k = clamp(1.0 - x / w, 0.0, 1.0), up = -0.0606 + (0.0066 + bow) * pow(k, 0.62), low = -0.0606 - 0.0088 * pow(k, 0.55), lips = edgeOf(max(y - up, low - y), max(px, 0.0011)) * step(x, w), seam = exp(-pow((y + 0.0606 - 0.0012 * x / w) / 0.00085, 2.0)) * smoothstep(w + 0.002, w - 0.002, x);
          vec3 lip = mix(c, vec3(0.42, 0.11, 0.095), 0.42) * mix(0.9, 0.80, step(-0.0606, y)); c = mix(c, lip * (0.92 + 0.12 * texture2D(uNoise, vec2(m.x * 160.0, y * 12.0)).r), lips * (0.75 + 0.2 * vM.w)); c *= 1.0 - 0.72 * seam; gloss = mix(gloss, 0.34, lips);
          // Brows, hair by hair.
          float bx = (x - 0.0140) / 0.036, by = 0.0262 + 0.0068 * sin(clamp(bx, 0.0, 1.0) * 2.0) - 0.0040 * bx * bx, bt = mix(0.0042, 0.0014, clamp(bx, 0.0, 1.0)), strand = texture2D(uNoise, vec2((m.x + sign(m.x) * (y - by) * -0.8) * 62.0, y * 9.0)).g, brow = smoothstep(1.0, 0.45, abs(y - by) / bt) * smoothstep(-0.06, 0.10, bx) * smoothstep(1.03, 0.82, bx); c = mix(c, hair * 0.55 + c * 0.06, clamp(brow * (0.45 + 0.9 * mix(0.5, strand, fine)), 0.0, 0.92)); relief += brow * strand * 0.0004 * fine; }
        c = mix(c, c * vec3(1.10, 0.80, 0.77), clamp(flush * (0.45 + 0.4 * vM.w), 0.0, 1.0)); }
      else if (what == 3) { // the eye: white, iris with its rays and dark rim, pupil
        float r = length(vT), a = atan(vT.y, vT.x), w = max(fwidth(r), 0.01), ray = texture2D(uNoise, vec2(a * 1.9, r * 0.6)).r; vec3 white = vec3(0.60, 0.56, 0.52) * (1.0 - 0.5 * smoothstep(0.55, 1.0, abs(vT.x))); white = mix(white, vec3(0.50, 0.24, 0.20), 0.6 * smoothstep(0.80, 1.0, -vT.x)); vec3 iris = c * (0.55 + 1.3 * ray) * mix(1.5, 0.8, smoothstep(0.2, 0.42, r)); iris *= 1.0 - 0.75 * smoothstep(0.40, 0.49, r); c = mix(white, iris, edgeOf(r - 0.485, w * 1.5)); c = mix(c, vec3(0.002), edgeOf(r - 0.19, w * 1.5)); c *= 1.0 - 0.62 * smoothstep(0.02, 0.48, vT.y) - 0.15 * smoothstep(-0.15, -0.4, vT.y); gloss = 0.06; }
      else if (what == 4) { // hair: strands, darker at the roots, ragged where it ends
        float curl = step(10.0, vT.x), along = vT.x - 20.0 * curl, across = vT.y; float wavy = across + 0.004 * sin(along * 14.0) + curl * 0.012 * sin(along * 55.0 + across * 60.0), s0 = texture2D(uNoise, vec2(wavy * 62.0, along * 0.8)).r, s1 = mix(s0, texture2D(uNoise, vec2(wavy * 171.0, along * 1.3 + 0.7)).r, 0.6 * (1.0 - smoothstep(0.0006, 0.002, px))), s2 = texture2D(uNoise, vec2(wavy * 9.0, along * 0.35 + 0.3)).g, keep = mix(0.5, s0, 1.0 - smoothstep(0.002, 0.008, px)); if (vM.y < 1.0 && vM.y * 1.25 < keep * 0.95 + 0.02) discard;
        c *= mix(0.56 + 0.70 * s1, 0.80 + 0.30 * s1, smoothstep(0.1, 0.6, c.r)) * (0.72 + 0.55 * s2); c *= 0.75 + 0.25 * smoothstep(0.0, 0.5, vM.y); relief = (s1 * 0.00035 + s2 * 0.0014) * (1.0 - smoothstep(0.002, 0.008, px)); gloss = 0.46 + 0.16 * s2; fuzz = 0.25; }
      else if (what < 7) { // cloth
        vec2 q = vec2(abs(vB.x) > 0.17 && vB.y < 1.40 ? vB.z : atan(vB.x, -vB.z) * 0.15, vB.y); float big = texture2D(uNoise, vB.xy * vec2(1.1, 0.7) + vB.z * 0.8).r + 0.4 * texture2D(uNoise, vB.zy * vec2(1.9, 1.3) + 0.4).r, pt = vM.y; gloss = 0.92; fuzz = 0.55; relief = big * 0.0045; float torso = step(abs(vB.x), 0.30);
        if (what == 5) { // knitted: tees and jumpers
          vec2 k = vec2(q.x, vB.y) * vec2(620.0, 480.0); float rib = abs(fract(k.x) - 0.5) * 2.0; c *= 1.0 - 0.16 * rib * (1.0 - smoothstep(0.0004, 0.0011, px)); if (pt < 8.5) { bool arm_ = abs(vB.x) > 0.165 && vB.y < 1.36; float y = vB.y;
            if (pt > 0.5 && pt < 1.5) { float st = abs(fract(y / 0.052) - 0.5) * 2.0; c = mix(c, vM.z < 0.72 ? vec3(0.62, 0.60, 0.55) : c * 0.22, edgeOf(st - 0.42, fwidth(y) / 0.026)); } else if (pt > 1.5 && pt < 2.5) { float d = max(abs(vB.x) - 0.075, abs(y - 1.285) - 0.036), k2 = vB.z < 0.0 ? edgeOf(max(d, 0.010 - abs(length(vec2(vB.x, y - 1.285)) - 0.022)), px * 1.5) : 0.0; c = mix(c, vec3(0.62, 0.58, 0.5) * step(0.2, dot(vec3(0.6), vec3(0.3)) + 0.03), k2 * 0.8); }
            else if (pt > 2.5 && pt < 3.5) { vec2 g = vec2(q.x, y) / 0.058; vec2 f = abs(fract(g) - 0.5) * 2.0, l = abs(fract(g + 0.5) - 0.5) * 2.0; c *= mix(1.0, 0.45, 0.5 * step(0.45, f.x) + 0.5 * step(0.45, f.y)); c = mix(c, vec3(0.55, 0.5, 0.42), 0.5 * max(step(0.93, l.x), step(0.93, l.y)) * (1.0 - smoothstep(0.002, 0.006, px))); }
            if (pt > 5.5 && vB.z < 0.0) { float pk = max(max(abs(vB.x) - 0.104 + 0.0, 0.945 - y), y - 1.075 + 1.5 * max(0.0, abs(vB.x) - 0.062)); c *= 1.0 - 0.40 * edgeOf(abs(pk + 0.004) - 0.0010, px) * (arm_ ? 0.0 : 1.0) - 0.22 * smoothstep(0.012, 0.0, pk) * step(0.0, pk) * (arm_ ? 0.0 : 1.0); }
            if (pt > 2.5 && pt < 5.5 && vB.z < 0.0 && !arm_) { float pl = abs(abs(vB.x) - 0.016); c *= 1.0 - 0.45 * edgeOf(pl - 0.0008, px); float by = (fract(y / 0.085) - 0.5) * 0.085, bt = length(vec2(vB.x, by)); c = mix(c, vec3(0.55, 0.53, 0.48), edgeOf(bt - 0.0055, px)); c *= 1.0 - 0.5 * edgeOf(abs(bt - 0.0062) - 0.0008, px); }
            // ribbing at the cuffs and the hem
            float band = step(y, 0.915) * step(abs(vB.x), 0.19); if (vM.w < 0.5) band = max(band, step(y, 0.905) * step(0.19, abs(vB.x))); c *= 1.0 - 0.18 * band; c *= 1.0 - 0.35 * band * (1.0 - fine * 0.4) * step(0.5, fract(q.x * 210.0)) * fine; } }
        else { vec2 k = vec2((vB.x + vB.z) * 520.0 + vB.y * 300.0, vB.y * 700.0); float tw = abs(fract(k.x) - 0.5) * 2.0; c *= 1.0 - 0.20 * tw * (1.0 - smoothstep(0.0004, 0.0012, px));
          if (pt > 7.5 && pt < 8.5) { float worn = smoothstep(0.55, 0.95, big) * 0.35 + 0.45 * exp(-pow((vB.y - 0.60) / 0.13, 2.0)) * smoothstep(0.02, -0.05, vB.z); c = mix(c, vec3(0.20, 0.25, 0.32), 0.30); c = mix(c, vec3(0.32, 0.38, 0.46), worn * 0.7); c *= 0.94 + 0.12 * texture2D(uNoise, vec2((vB.x + vB.z) * 60.0, vB.y * 14.0)).r; }
          if (pt > 6.5 && pt < 8.5) { float s1 = abs(abs(vB.x) - 0.092 - 0.02 * vB.y) ; float seam = edgeOf(abs(vB.z - 0.004) - 0.0012, px) * step(0.09, abs(vB.x)), fly = edgeOf(abs(vB.x) - 0.001, px) * step(0.86, vB.y) * step(vB.z, 0.0), pocket = edgeOf(abs(vB.y - 0.955 + (abs(vB.x) - 0.07) * 1.1) - 0.0012, px) * step(0.07, abs(vB.x)) * step(vB.z, 0.0) * step(0.86, vB.y), belt = step(0.966, vB.y); c *= 1.0 - 0.5 * max(max(seam, fly), pocket); c = mix(c, vec3(0.03, 0.018, 0.012), belt); }
          if (pt > 4.5 && pt < 5.5) { // a jacket, open or zipped, over a tee
            float open_ = vM.z < 0.6 ? 0.018 + max(0.0, vB.y - 0.88) * 0.095 : 0.0; if (vB.z < 0.0 && abs(vB.x) < open_) { c = vM.z < 0.3 ? vec3(0.58, 0.57, 0.54) : vec3(0.035, 0.037, 0.042); fuzz = 0.4; c *= 1.0 - 0.6 * smoothstep(open_ - 0.012, open_, abs(vB.x)); } else { float zip = vB.z < 0.0 ? edgeOf(abs(abs(vB.x) - open_) - 0.004, px) : 0.0; c = mix(c, vec3(0.16), zip * 0.8); gloss = 0.72; float pk = edgeOf(abs(vB.y - 1.03 - 0.5 * (abs(vB.x) - 0.12)) - 0.0018, px) * step(0.085, abs(vB.x)) * step(abs(vB.x), 0.145) * step(vB.z, 0.0); c *= 1.0 - 0.6 * pk; c *= 1.0 - 0.25 * step(vB.y, 0.90); } } } }
      else gloss = 0.7;
      diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gloss, 0.04, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (relief != 0.0) normal = bumped(normal, relief);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float face_ = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); vec3 wn = inverseTransformDirection(normal, viewMatrix); float nl = dot(wn, uKey);
          // Light goes a little way into skin and comes out red where the sun turns away; cloth and hair catch it on their fibres.
          if (blood > 0.5) { reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * sunK * vec3(0.030, 0.008, 0.004) * smoothstep(-0.38, 0.05, nl) * (1.0 - smoothstep(0.05, 0.75, nl)); reflectedLight.indirectDiffuse *= vec3(1.06, 0.99, 0.96); }
          reflectedLight.indirectDiffuse += fuzz * pow(1.0 - face_, 3.0) * (diffuseColor.rgb * 0.8 + 0.012) * uAmb * 0.8; }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.32) * 0.10;');
  }));
}
