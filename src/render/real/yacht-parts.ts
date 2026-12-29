// Parts that the remodelled Solstice, Twinfin and Ironclad (B-02) share: hull lines with a knuckle, upholstery, helm seats,
// hatches, rails, rope and lettering. Sizes are in metres. Few triangles go into flat things: a bevelled box costs 44, a
// rounded one 300, and they catch the light the same way.
import * as THREE from 'three';
import { at, cyl, limb, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { drawing, light } from '../level.ts';
import { M } from './boatfinish.ts';
import { Fused, S } from './finish.ts';
import type { Finish } from './finish.ts';
import { moulding } from './skipjack.ts';
import type { Slice } from './skipjack.ts';
import type { BuildOut, Palette } from './yacht-kit.ts';

/** What a remodelled boat adds: parts that turn with the wheel, lettering, and how to paint and let go of it. */
export interface Remodel extends BuildOut { motors: THREE.Object3D[]; extra: THREE.Object3D[]; repaint: () => void; discard: () => void }

export const full = () => drawing.level === 'full', small = () => !light();
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const flat = (g: THREE.BufferGeometry, sx = 1, sz = sx) => { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / sx; uv[i * 2 + 1] = p.getZ(i) / sz; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
/** Deck planks running fore and aft. */
export const planks = (g: THREE.BufferGeometry) => flat(g, 0.42, 1.7);
/** Exactly as many steps as asked for, at every level of detail: for shapes whose corners matter. */
export function sheet(nu: number, nv: number, f: (u: number, v: number) => P3): THREE.BufferGeometry {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), uv = new Float32Array((nu + 1) * (nv + 1) * 2), ix: number[] = []; let o = 0, q = 0;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { pos.set(f(i / nu, j / nv), o); o += 3; uv[q++] = i / nu; uv[q++] = j / nv; if (i < nu && j < nv) { const a = i * (nv + 1) + j, c = a + nv + 1; ix.push(a, c, a + 1, a + 1, c, c + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

/** A box with its edges taken off. Its corners share the normals of the flat sides, so the narrow bevels shade as if they were round. */
export function bevel(w: number, h: number, l: number, r = 0.012): THREE.BufferGeometry {
  const m = Math.min(w, h, l); if (light() || m < 0.02 || r <= 0) return new THREE.BoxGeometry(w, h, l); r = Math.min(r, m * 0.45);
  const D = [w / 2, h / 2, l / 2], pos: number[] = [], nor: number[] = [], ix: number[] = [], id = (ax: number, s: readonly number[]) => ax * 8 + (s[0] > 0 ? 4 : 0) + (s[1] > 0 ? 2 : 0) + (s[2] > 0 ? 1 : 0);
  for (let ax = 0; ax < 3; ax++) for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) { const s = [a, b, c]; for (let k = 0; k < 3; k++) { pos.push(s[k] * (k === ax ? D[k] : D[k] - r)); nor.push(k === ax ? s[k] : 0); } }
  const tri = (a: number, b: number, c: number) => { const v = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), p = v(a), n = v(b).sub(p).cross(v(c).sub(p)); if (n.dot(p.clone().add(v(b)).add(v(c))) < 0) ix.push(a, c, b); else ix.push(a, b, c); }, quad = (a: number, b: number, c: number, d: number) => { tri(a, b, c); tri(b, d, c); };
  for (let ax = 0; ax < 3; ax++) { const u = (ax + 1) % 3, v = (ax + 2) % 3, e = (sa: number, su: number, sv: number) => { const s = [0, 0, 0]; s[ax] = sa; s[u] = su; s[v] = sv; return s; }; for (const a of [-1, 1]) { quad(id(ax, e(a, -1, -1)), id(ax, e(a, 1, -1)), id(ax, e(a, -1, 1)), id(ax, e(a, 1, 1))); for (const b of [-1, 1]) quad(id(ax, e(a, b, -1)), id(ax, e(a, b, 1)), id(u, e(a, b, -1)), id(u, e(a, b, 1))); } }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) tri(id(0, [a, b, c]), id(1, [a, b, c]), id(2, [a, b, c]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(ix); return flat(g);
}
/** A rounded slab: `n` is how square it is seen from above. The edge is a proper radius, the top nearly flat. */
export const slab = (w: number, h: number, l: number, x: number, y: number, z: number, o: { n?: number; r?: number; round?: number; crown?: number; under?: number } = {}) => {
  const r = Math.min(o.r ?? 0.02, h / 2.1), n = o.n ?? 9, i = o.under ?? 0, s: Slice[] = [[y - h / 2, w / 2 - r - i, l / 2 - r - i, z, n], [y - h / 2 + r, w / 2 - i * 0.4, l / 2 - i * 0.4, z, n], [y + h / 2 - r, w / 2, l / 2, z, n], [y + h / 2 - r * 0.3, w / 2 - r * 0.3, l / 2 - r * 0.3, z, n], [y + h / 2, w / 2 - r, l / 2 - r, z, n]];
  return moulding(s, o.round ?? 32, 4, false, x, o.crown ?? 0);
};

const SOFT: readonly (readonly [r: number, y: number])[] = [[0.93, 0], [0.99, 0.14], [1, 0.40], [0.985, 0.66], [0.945, 0.84], [0.86, 0.95], [0.62, 1.0], [0, 1.03]];
/** A cushion, plump and piped, with its ribs ending on its own edges. `turn` runs them the other way. It sits on `y`, or leans when turned. */
export function cushion(k: Fused, f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, o: { rx?: number; ry?: number; rz?: number; turn?: boolean; pipe?: Finish | null; ribs?: number; n?: number; round?: number } = {}) {
  const n = 2 / (o.n ?? 9), c = Math.min(w, l) / 2, across = o.turn ? l : w, along = o.turn ? w : l, ribs = o.ribs ?? Math.max(1, Math.round(across / 0.17)), ends = Math.max(1, Math.round(along / 0.62));
  const ring = (a: number, r: number, up: number): P3 => { const t = a * Math.PI * 2 + 0.1, C = Math.cos(t), D = Math.sin(t), q = (1 - r) * c; return [Math.sign(C) * Math.pow(Math.abs(C), n) * (r > 0.8 ? w / 2 - q : (w / 2) * r), up * h, Math.sign(D) * Math.pow(Math.abs(D), n) * (r > 0.8 ? l / 2 - q : (l / 2) * r)]; };
  const g = sheet(o.round ?? (full() ? 26 : light() ? 10 : 20), light() ? 4 : 7, (a, v) => { const t = v * 7, i = Math.min(6, Math.floor(t)), e = t - i, p = SOFT[i], q = SOFT[i + 1]; return ring(a, p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e); });
  const P = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < P.count; i++) { const a = (o.turn ? P.getZ(i) / l : P.getX(i) / w) + 0.5, b = (o.turn ? P.getX(i) / w : P.getZ(i) / l) + 0.5; uv.setXY(i, a * ribs * 0.17 + 1.7, b * ends * 0.62 + 6.2); }
  const put = (q: THREE.BufferGeometry) => at(at(q, 0, 0, 0, o.rx, 0, o.rz), x, y, z, 0, o.ry); k.add(f, put(g));
  if (o.pipe !== null && small()) { const m = full() ? 26 : 20; k.add(o.pipe ?? { ...f, c: new THREE.Color(f.c).multiplyScalar(0.62).getHex(), s: 0 }, put(sheet(m, 3, (a, v) => { const t = v * Math.PI, p = ring(a, 0.99, 0.70), q = ring(a, 0.99 + 0.0065 * Math.sin(t) / c, 0.70); return [q[0], p[1] + 0.0065 * Math.cos(t), q[2]]; }))); }
}
/** A cushion standing up, facing the bow, `lean` back from upright. */
export const backrest = (k: Fused, f: Finish, w: number, tall: number, deep: number, x: number, y: number, z: number, lean = 0.16, ry = 0, o: Parameters<typeof cushion>[8] = {}) => { cushion(k, f, w, deep, tall, x, y, z, { rx: -Math.PI / 2 - lean, ry, ...o }); if (small()) k.add({ ...f, s: 0 }, at(at(new THREE.BoxGeometry(w * 0.955, tall * 0.955, 0.012), 0, 0, 0.004, lean), x, y, z, 0, ry)); };

/** Rope laid through points, with its strands. */
export function rope(pts: P3[], r = 0.011, n = 40): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, light() ? Math.ceil(n / 2) : n, r, light() ? 3 : 5), L = c.getLength(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L); return g;
}
export const LINE: Finish = { c: 0xe4dfd0, r: 0.88, s: M.rope }, NAVY: Finish = { c: 0x24344f, r: 0.9, s: M.rope };
/** A line laid down in a flat coil on deck, with its tail. */
export const coil = (f: Finish, k: Fused, x: number, y: number, z: number, r = 0.17, turns = 4) => k.add(f, rope(Array.from({ length: turns * 9 + 1 }, (_, i): P3 => { const a = (i / 9) * Math.PI * 2, q = r - 0.024 * (i / 9) + 0.004 * Math.sin(i * 2.3); return [x + Math.cos(a) * q, y + 0.012 + 0.003 * Math.sin(i * 1.7), z + Math.sin(a) * q]; }), 0.0115, turns * (full() ? 13 : 9)));

/** A deck hatch: a frame, dark acrylic, two hinges and a handle. */
export function hatch(k: Fused, P: Palette, w: number, l: number, x: number, y: number, z: number, rx = 0) {
  const on = (g: THREE.BufferGeometry, dx: number, dy: number, dz: number) => at(at(g, dx, dy, dz), x, y, z, rx);
  k.add({ ...P.steel, r: 0.28, s: M.metal }, on(bevel(w, 0.026, l, 0.010), 0, 0, 0)); k.add(P.rubber, on(bevel(w - 0.05, 0.028, l - 0.05, 0.004), 0, 0.001, 0)); k.add(P.glass, on(bevel(w - 0.066, 0.030, l - 0.066, 0.006), 0, 0.004, 0));
  if (small()) k.add(P.steel, ...[-0.3, 0.3].map((q) => on(bevel(0.055, 0.016, 0.05, 0.005), w * q, 0.018, l / 2 - 0.01))), k.add(P.dark, ...[-0.28, 0.28].map((q) => on(bevel(0.09, 0.012, 0.022, 0.004), w * q, 0.024, -l / 2 + 0.07)));
}
/** A thin dark line where one moulding meets the next, or round a lid. */
export const seam = (f: Finish, k: Fused, pts: P3[], r = 0.003) => { if (small()) k.add(f, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.01), pts.length * 3, r, 4)); };

/** A thin wire or a strip of trim, four-sided: enough for what is never seen as round. */
export const wire = (pts: P3[], r: number, n = 40, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), full() ? n : light() ? Math.ceil(n * 0.45) : Math.ceil(n * 0.75), r, light() ? 3 : 4);
/** Half-round trim along her side: `at` gives the line, `r` how far it stands out and `h` how high it is. */
export const trim = (line: (u: number, up: number, off: number) => P3, r: number, h: number, n = 64) => { const g = sheet(full() ? n : light() ? Math.ceil(n * 0.4) : Math.ceil(n * 0.7), light() ? 1 : 4, (u, v) => { const t = light() ? (v ? 2 : 1) * Math.PI / 3 : v * Math.PI; return line(u, -Math.cos(t) * h, Math.sin(t) * r); }), m = g.clone(); m.scale(-1, 1, 1); const ix = m.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } return [g, m]; };
/** Mooring cleats where they have always been, on both sides, and where the ropes go to on the starboard one. */
export function cleats(k: Fused, P: Palette, H: HullLines, us: [number, number, number], xOff = 0): P3[] {
  for (const u of us) for (const s of [1, -1]) { const x = s * (xOff + H.half(u) - 0.1), y = H.deck(u) + 0.045, q = H.z(u), n = light() ? 5 : 9; k.add(P.steel, limb([[x, y + 0.068, q - 0.15], [x, y + 0.052, q], [x, y + 0.068, q + 0.15]], [0.011, 0.021, 0.011], 0.8, n, 7), ...[-0.045, 0.045].map((e) => at(cyl(0.012, 0.019, 0.06, 7), x, y + 0.02, q + e)), at(bevel(0.058, 0.010, 0.21, 0.004), x, y, q)); if (small()) k.add({ c: 0x0a0b0c, r: 0.8 }, at(bevel(0.066, 0.004, 0.218, 0), x, y - 0.005, q)); }
  return [us[0], us[1], us[1], us[2]].map((u): P3 => [xOff + H.half(u) - 0.1, H.deck(u) + 0.11, H.z(u)]);
}
/** A camera the self-driving sees by: a small hooded pod with a coated lens. */
export function eye(k: Fused, P: Palette, x: number, y: number, z: number, a: number) {
  const s = Math.sin(a), f = Math.cos(a), out = (d: number): P3 => [x + s * d, y, z - f * d]; k.add(P.dark, at(bevel(0.12, 0.10, 0.18, 0.03), x, y, z, 0, -a), at(bevel(0.11, 0.012, 0.07, 0.004), ...((q) => [q[0], y + 0.044, q[2]] as P3)(out(0.11)), 0, -a)); k.add(P.steel, at(cyl(0.040, 0.043, 0.02, 12), ...out(0.094), Math.PI / 2, 0, a)); k.add(P.glass, at(new THREE.SphereGeometry(0.031, 8, 4, 0, 6.2832, 0, 1.4), ...out(0.094), -Math.PI / 2, 0, a));
}

/** A rail through points with its posts, each on a small foot. */
export function rail(k: Fused, f: Finish, top: P3[], foot: (p: P3, i: number) => P3 | null, r = 0.0145, n = 60) {
  k.add(f, light() ? wire(top, r, n * 0.8) : tube(top, r, n)); top.forEach((p, i) => { const q = foot(p, i); if (!q) return; const h = p[1] - q[1], g = new THREE.CylinderGeometry(r * 0.8, r * 0.8, Math.hypot(h, p[2] - q[2], p[0] - q[0]), light() ? 3 : 7); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(p[0] - q[0], h, p[2] - q[2]).normalize()))); k.add(f, at(g, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)); if (small()) k.add(f, at(cyl(r * 1.7, r * 2.1, 0.012, 10), q[0], q[1] + 0.006, q[2])); });
}

/** A helm seat on a pedestal, which stands on a floor `deck` above `fl`: a deep pan, a wrapped back in a glossy shell, arms and a footrest. The top of the pan is 0.785 over `fl`, where people sit. */
export function helmSeat(k: Fused, P: Palette, x: number, fl: number, z: number, hide: Finish, trim: Finish, deck = 0) {
  const y = fl + 0.655; cushion(k, hide, 0.50, 0.135, 0.50, x, y, z - 0.01, { ribs: 3, n: 5 });
  const wrap = (a: number, v: number, g: number): P3 => { const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), w = (0.255 + 0.018 * Math.sin(v * 2.6) - 0.10 * smooth(0.78, 1.02, v)) + g, px = Math.sign(c) * Math.pow(Math.abs(c), 0.55) * w, side = Math.pow(Math.abs(px) / w, 3), lean = 0.10 * v + 0.05 * v * v, end = Math.pow(Math.sin(Math.min(1, Math.max(0, v * 1.02 + 0.02)) * Math.PI), 0.16); return [px, 0.66 * v, lean + (s < 0 ? -0.045 * end - 0.085 * side * (1 - smooth(0.62, 0.95, v)) : 0.030 * end + g) * Math.pow(Math.abs(s), 0.5) - (s < 0 ? 0 : 0.055 * side * (1 - smooth(0.62, 0.95, v)))]; };
  const R = full() ? 30 : light() ? 10 : 20, V = full() ? 9 : light() ? 4 : 6, pad = sheet(R, V, (a, v) => wrap(a, v, 0)), uv = pad.attributes.uv, p = pad.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, 1.7 + (p.getX(i) / 0.51 + 0.5) * 0.51, 6.2 + p.getY(i) / 0.66 * 0.62);
  k.add(hide, at(pad, x, y + 0.10, z + 0.27)); k.add(trim, at(sheet(R >> 1, V, (a, v) => wrap(-0.035 + a * 0.57, 0.02 + v * 0.93, 0.013)), x, y + 0.10, z + 0.275));
  cushion(k, hide, 0.29, 0.085, 0.16, x, y + 0.855, z + 0.42, { rx: -Math.PI / 2 - 0.2, ribs: 1, n: 5, round: light() ? 8 : 18, pipe: null }); k.add(P.steel, ...[-0.07, 0.07].map((q) => at(cyl(0.007, 0.007, 0.12, 6), x + q, y + 0.77, z + 0.425, 0.2)));
  for (const s of [1, -1]) { k.add(P.dark, at(bevel(0.036, 0.022, 0.30, 0.008), x + s * 0.292, y + 0.265, z + 0.06, -0.04), at(bevel(0.020, 0.05, 0.20, 0.006), x + s * 0.290, y + 0.225, z + 0.20, -0.7)); k.add(hide, at(bevel(0.062, 0.034, 0.29, 0.014), x + s * 0.294, y + 0.290, z + 0.05, -0.04)); }
  k.add(P.dark, at(bevel(0.44, 0.045, 0.44, 0.012), x, y - 0.018, z)); k.add({ ...P.steel, r: 0.22, s: M.metal }, at(cyl(0.050, 0.056, 0.60 - deck, 16), x, fl + 0.31 + deck / 2, z), at(cyl(0.075, 0.075, 0.05, 16), x, fl + 0.46, z), at(cyl(0.16, 0.185, 0.028, 26), x, fl + deck + 0.014, z)); if (small()) k.add(P.dark, ...Array.from({ length: 6 }, (_, i) => at(cyl(0.011, 0.011, 0.012, 6), x + Math.cos(i * 1.047) * 0.14, fl + deck + 0.031, z + Math.sin(i * 1.047) * 0.14)));
  k.add(P.steel, tube([[x - 0.17, fl + 0.62, z - 0.16], [x - 0.17, fl + 0.36, z - 0.33], [x - 0.13, fl + 0.32, z - 0.37], [x + 0.13, fl + 0.32, z - 0.37], [x + 0.17, fl + 0.36, z - 0.33], [x + 0.17, fl + 0.62, z - 0.16]], 0.012, 30)); k.add({ ...P.rubber, s: M.rubber }, at(cyl(0.017, 0.017, 0.24, 8), x, fl + 0.32, z - 0.37, 0, 0, Math.PI / 2));
}

/** A dash: a padded roll, a stitched face and a carbon pod round the screens, whose middle is at `x`, `y` + 0.27, `z`. With `more`, switches, a compass and the radio. */
export function dash(k: Fused, P: Palette, F: ReturnType<typeof finishes>, hide: Finish, top: Finish, o: { x: number; y: number; z: number; w: number; deep: number; more: boolean; /** how much narrower the top gets toward the glass, 0 to 1 */ nose?: number; /** how wide the pod round the screens is */ pod?: number; /** how far the padded roll stands out in front of the screens */ out?: number }) {
  const { y, z } = o, back = z - 0.075 + (o.out ?? 0), n = small(), pod = o.pod ?? 1.74, at0 = (dx: number, dy: number, dz: number, g: THREE.BufferGeometry, rx = 0) => at(g, o.x + dx, y + dy, z + dz, rx);
  k.add(hide, sheet(n ? 30 : 10, n ? 9 : 4, (a, v) => { const t = v * Math.PI * 0.94; return [(a - 0.5) * o.w, y + 0.055 - 0.441 * (1 - Math.cos(t)) / 2, back + 0.085 * Math.pow(Math.sin(t), 0.45) - 0.03 * v - 0.05 * Math.pow(Math.abs(a - 0.5) * 2, 4)]; })); k.add(top, sheet(n ? 24 : 6, n ? 4 : 1, (a, v) => [(a - 0.5) * (o.w - 0.02) * (1 - (o.nose ?? 0) * v * v), y + 0.055 + 0.022 * Math.sin(v * Math.PI), back - v * o.deep]));
  k.add(F.carbon, ...slab(pod, 0.50, 0.085, 0, 0, 0, { n: 7, r: 0.03, round: 32 }).map((g) => at0(0, 0.262, -0.057, g, -0.35)), at0(0, 0.512, -0.060, bevel(pod + 0.06, 0.022, 0.26, 0.009), -0.12)); k.add(P.led, at(bevel(o.w - 0.22, 0.007, 0.007, 0), 0, y + 0.028, z + 0.009 + (o.out ?? 0)));
  if (!o.more) return; for (let i = 0; i < 7; i++) k.add(P.steel, at0(-0.15 + i * 0.046, 0.025, 0.033, cyl(0.012, 0.012, 0.016, 10), Math.PI / 2 - 0.3)); k.add(F.carbon, at0(-0.012, 0.024, 0.023, bevel(0.36, 0.05, 0.014, 0.004), -0.3));
  k.add(P.dark, at0(-0.13, 0.532, -0.115, cyl(0.070, 0.075, 0.025, 18))); k.add(P.glass, at0(-0.13, 0.543, -0.115, new THREE.SphereGeometry(0.056, 14, 6, 0, 6.2832, 0, 1.571))); if (pod < 1.74) return; k.add(P.dark, at0(1.04, 0.02, 0.025, bevel(0.055, 0.12, 0.035, 0.012), -0.2)); k.add(F.rubber, wire([[1.04, -0.04, 0.035], [1.06, -0.16, 0.065], [1.02, -0.20, 0.045], [1.00, -0.06, 0.015]].map(([a, b, c]): P3 => [o.x + a, y + b, z + c]), 0.005, 20));
}

/** Pulls a flat surface's picture out to `l` metres along and `w` across. */
export const long = (g: THREE.BufferGeometry, l: number, w: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l, uv.getY(i) * w); return g; };

export interface HullLines { half(u: number): number; deck(u: number): number; side(u: number, v: number, off?: number): P3; bottom(u: number, v: number): P3; z(u: number): number; knee(u: number): number; jut(u: number): number }
/** Hull lines, `u` 0 at the stern to 1 at the stem, `v` 0 at the chine to 1 at the deck edge. The topsides are hollow below a knuckle that climbs toward the bow, and spread above it. */
export function hullLines(s: { len: number; beam: number; draft: number; deck: number; sheer: number; full: number; flare: number; chine: number; rake: number; stern: number; /** how blunt the bow is from above */ bluff: number; /** height of the knuckle at the stern, and how much it climbs */ knee: [number, number]; ledge: number; hollow: number }): HullLines {
  const half = (u: number) => { const st = 1 - (1 - s.stern) * Math.pow(Math.max(0, 1 - u / s.full), 2), e = Math.max(0, (u - s.full) / (1 - s.full)); return (s.beam / 2) * st * Math.pow(Math.max(0, 1 - Math.pow(e, s.bluff)), 0.74); }, deck = (u: number) => s.deck + s.sheer * u * u, z = (u: number) => s.len / 2 - u * s.len;
  const cy = (u: number) => s.chine + s.deck * 0.42 * Math.pow(u, 4), cw = (u: number) => half(u) * (s.flare - s.hollow * Math.pow(u, 3)), aft = (u: number, y: number) => z(u) + s.rake * Math.pow(u, 6) * Math.max(0, 1 - (y + s.draft) / (deck(u) + s.draft)), knee = (u: number) => s.knee[0] + s.knee[1] * u, jut = (u: number) => s.ledge * Math.min(1, u * 6 + 0.35) * (1 - Math.pow(u, 7));
  const out = (u: number, v: number) => { const a = cw(u), b = half(u), k = knee(u), m = a + (b - a) * (0.80 - 0.26 * u); if (v <= k) { const t = v / k, h = 0.62 - 0.42 * u; return a + (m - a) * (h * t + (1 - h) * Math.pow(t, 1 + 1.7 * u)); } const t = (v - k) / (1 - k); return m + (b - m) * (0.75 * t + 0.25 * t * t); };
  const side = (u: number, v: number, off = 0): P3 => { const y = cy(u) + (deck(u) - cy(u)) * v; return [Math.max(0, out(u, v) + off), y, aft(u, y)]; }, keel = (u: number) => -s.draft + (s.draft + cy(u) * 0.55) * Math.pow(u, 5);
  return { half, deck, side, z, knee, jut, bottom: (u, v) => { const y = keel(u) + (cy(u) - keel(u)) * Math.pow(v, 1.15); return [cw(u) * v, y, aft(u, y)]; } };
}

/** Words on one small picture, laid onto the hull or wherever they are wanted. Each row is an eighth of the picture. */
export class Words {
  private c = document.createElement('canvas'); private g: THREE.BufferGeometry[] = []; private map: THREE.CanvasTexture; private rows: readonly { text: string; font: string; fill: string; gap?: string }[]; readonly mat: THREE.MeshStandardMaterial;
  constructor(rows: Words['rows']) { this.rows = rows; this.c.width = 1024; this.c.height = 1024; this.map = new THREE.CanvasTexture(this.c); this.map.colorSpace = THREE.SRGBColorSpace; this.map.anisotropy = 8; this.mat = new THREE.MeshStandardMaterial({ map: this.map, transparent: true, depthWrite: false, roughness: 0.25, metalness: 0.2, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }); this.paint(); }
  paint = () => { const g = this.c.getContext('2d'); if (!g) return; g.clearRect(0, 0, 1024, 1024); g.textAlign = 'center'; this.rows.forEach((r, i) => { g.fillStyle = r.fill; g.font = r.font; g.letterSpacing = r.gap ?? '0px'; g.fillText(r.text, 512, i * 128 + 98); }); this.map.needsUpdate = true; };
  /** Lays row `i` over a patch: `f` is given how far along the words, 0 to 1, and how far up. */
  lay(i: number, f: (u: number, v: number) => P3, n = 16) { const g = sheet(n, 2, f), uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setY(q, 1 - (i + 1 - uv.getY(q)) / 8); this.g.push(g); return this; }
  mesh(): THREE.Mesh { const k = new Fused(); k.add({ c: 0xffffff, r: 0.3 }, ...this.g); const m = new THREE.Mesh(k.geometry(), this.mat); m.receiveShadow = true; return m; }
  discard = () => this.map.dispose();
}
/** A flat panel `w` by `h`, facing +Z, round a window with soft corners, and the rubber that holds the glass in it. */
export function windowPanel(w: number, h: number, gw: number, gh: number, up = 0): { panel: THREE.BufferGeometry; seal: THREE.BufferGeometry } {
  const n = full() ? 40 : light() ? 16 : 28, ring = (a: number, r: number): [number, number] => { const t = a * Math.PI * 2 + 0.01, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 0.24) * (gw / 2 + r), up + Math.sign(s) * Math.pow(Math.abs(s), 0.24) * (gh / 2 + r)]; };
  const panel = sheet(n, 1, (a, v) => { const [x, y] = ring(a, 0); if (!v) return [x, y, 0]; const k = Math.min(w / 2 / Math.max(1e-6, Math.abs(x)), (h / 2) / Math.max(1e-6, Math.abs(y - up))), px = x * k, py = (y - up) * k; return [Math.max(-w / 2, Math.min(w / 2, px)), Math.max(-h / 2, Math.min(h / 2, py + up * (Math.abs(py) >= h / 2 - 1e-4 ? 0 : 1))), 0]; });
  // Reach the outer corners, which the rays above cut off.
  const P = panel.attributes.position; for (const [cx, cy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { let best = -1, d = 1e9; for (let i = 1; i < P.count; i += 2) { const e = Math.hypot(P.getX(i) - cx * w / 2, P.getY(i) - cy * h / 2); if (e < d) { d = e; best = i; } } P.setXY(best, cx * w / 2, cy * h / 2); }
  P.setXY(P.count - 1, P.getX(1), P.getY(1)); panel.computeVertexNormals();
  return { panel, seal: sheet(n, light() ? 1 : 3, (a, v) => { const t = light() ? v : v * Math.PI, r = light() ? -0.028 + 0.040 * v : -0.008 - 0.020 * Math.cos(t), [x, y] = ring(a, r); return [x, y, light() ? 0.006 : 0.012 * Math.sin(t)]; }) };
}
/** The kinds of finish that only the remodelled boats use, from a boat's own palette. */
export function finishes(P: Palette) {
  return { white: { ...P.pearl, c: 0xf0f0ec, r: 0.34, k: 0.85, s: M.white } as Finish, shell: { ...P.shell, c: 0xe6e6e1, r: 0.46, k: 0.3, s: M.white } as Finish, metal: { ...P.steel, r: 0.24, s: M.metal } as Finish, rubber: { c: 0x17191b, r: 0.80, s: M.rubber } as Finish, carbon: { c: 0x15181b, r: 0.42, k: 1, s: M.carbon } as Finish, wood: { c: 0x9a5c2c, r: 0.38, k: 1, s: M.wood } as Finish, grip: { c: 0xd9dbd7, r: 0.80, s: S.deck } as Finish, gap: { c: 0x0a0b0c, r: 0.8 } as Finish, gel: { ...P.gel, m: 0.34, r: 0.26 } as Finish };
}
