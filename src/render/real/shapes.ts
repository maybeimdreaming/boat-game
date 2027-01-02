// Building blocks for the detailed models: smooth surfaces from functions, and merging by material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { ROUND, drawing, light } from '../level.ts';
import { whole } from '../chores.ts';
import type { Work } from '../chores.ts';

export type P3 = [number, number, number];
/** How many steps a curve gets at this level of detail, though never so few that a round thing stops looking round. */
const steps = (n: number, least: number) => { const k = ROUND[drawing.level]; return k === 1 ? n : Math.max(Math.min(n, k > 0.6 ? least + 2 : least), Math.round(n * k)); };
/** A smooth patch over u, v in 0..1. `flip` turns it to face the other way. */
export function surf(nu: number, nv: number, f: (u: number, v: number) => P3, flip = false): THREE.BufferGeometry {
  nu = steps(nu, 3); nv = steps(nv, 3); const N = (nu + 1) * (nv + 1), pos = new Float32Array(N * 3), uv = new Float32Array(N * 2), ix = new Uint16Array(nu * nv * 6); let o = 0, q = 0, k = 0;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = f(i / nu, j / nv); pos[o++] = p[0]; pos[o++] = p[1]; pos[o++] = p[2]; uv[q++] = i / nu; uv[q++] = j / nv; }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1; ix[k++] = a; ix[k++] = flip ? b : c; ix[k++] = flip ? c : b; ix[k++] = b; ix[k++] = flip ? c + 1 : c; ix[k++] = flip ? c : c + 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeVertexNormals(); return g;
}
/** The same patch on both sides of the centreline. */
export const both = (nu: number, nv: number, f: (u: number, v: number) => P3, flip = false) => [surf(nu, nv, f, flip), surf(nu, nv, (u, v) => { const p = f(u, v); return [-p[0], p[1], p[2]]; }, !flip)];
export const at = <T extends THREE.BufferGeometry>(g: T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): T => { g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); return g; };
/** A rounded box, stretched from one shared template so building hundreds stays quick. */
let tmpl: { p: Float32Array; n: Float32Array; uv: THREE.BufferAttribute } | null = null;
export const box = (w: number, h: number, l: number, r = 0.04): THREE.BufferGeometry => {
  if (r <= 0 || light()) return new THREE.BoxGeometry(w, h, l); if (!tmpl) { const g = new RoundedBoxGeometry(4, 4, 4, 2, 1); tmpl = { p: g.attributes.position.array as Float32Array, n: g.attributes.normal.array as Float32Array, uv: g.attributes.uv as THREE.BufferAttribute }; }
  const q = Math.min(r, w / 2.01, h / 2.01, l / 2.01), d = [w / 2 - q, h / 2 - q, l / 2 - q], a = tmpl.p, p = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { const v = a[i], s = v < 0 ? -1 : 1; p[i] = s * d[i % 3] * (Math.abs(v) >= 0.999 ? 1 : Math.abs(v)) + s * Math.max(0, Math.abs(v) - 1) * q; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(tmpl.n.slice(), 3)); g.setAttribute('uv', tmpl.uv.clone()); return g;
};
export const cyl = (r0: number, r1: number, h: number, n = 14) => new THREE.CylinderGeometry(r0, r1, h, steps(n, 6));
export const tube = (pts: P3[], r: number, n = 40) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); c.arcLengthDivisions = Math.min(200, n * 2); return new THREE.TubeGeometry(c, steps(n, 6), r, light() ? 4 : 7); };
/** A tapering limb through points: rounded ends, elliptical if `flat` is under 1. For people, spars and fairings. */
export function limb(pts: P3[], rs: number[], flat = 1, n = 12, m = 10): THREE.BufferGeometry {
  n = steps(n, 4); m = steps(m, 5);
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), P = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0); c.arcLengthDivisions = 24;
  const pos = new Float32Array((n + 1) * (m + 1) * 3), uv = new Float32Array((n + 1) * (m + 1) * 2), ix = new Uint16Array(n * m * 6); let o = 0, q = 0, k = 0;
  for (let i = 0; i <= n; i++) {
    const t = 0.5 - 0.5 * Math.cos((i / n) * Math.PI), w = t * (rs.length - 1), j = Math.min(rs.length - 2, Math.floor(w)), end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 9))), r = (rs[j] + (rs[j + 1] - rs[j]) * (w - j)) * end, tt = c.getUtoTmapping(t, 0); c.getPoint(tt, P); c.getTangent(tt, T); if (Math.abs(T.x) > 0.95) Y.crossVectors(T, Y.set(0, 0, 1)).normalize(); else Y.crossVectors(T, side).normalize(); X.crossVectors(Y, T);
    for (let v = 0; v <= m; v++) { const a = (v / m) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r * flat; pos[o++] = P.x + X.x * x + Y.x * y; pos[o++] = P.y + X.y * x + Y.y * y; pos[o++] = P.z + X.z * x + Y.z * y; uv[q++] = i / n; uv[q++] = v / m; if (i < n && v < m) { const A = i * (m + 1) + v, C = A + m + 1; ix[k++] = A; ix[k++] = A + 1; ix[k++] = C; ix[k++] = A + 1; ix[k++] = C + 1; ix[k++] = C; } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeVertexNormals(); return g;
}
export const mirror = (g: THREE.BufferGeometry) => { const m = g.clone(); m.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)); if (!m.index) m.setIndex(Array.from({ length: m.attributes.position.count }, (_, i) => i)); const ix = m.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } return m; };
export const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];

/** Collects geometry per material, then merges it so a whole boat is only a few draw calls. */
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(m: THREE.Material, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) { const l = this.parts.get(m) ?? [], shape = m.userData.shape as ((g: THREE.BufferGeometry) => THREE.BufferGeometry) | undefined; /* a material that needs coordinates of its own makes them */ for (const q of g.flat()) { if (shape) { l.push(shape(q)); continue; } let n = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); l.push(n); } this.parts.set(m, l); return this; }
  build(shadow = true): THREE.Group { return whole(this.weld(shadow)); }
  /** The same in steps, a material at a time. */
  *weld(shadow = true): Work<THREE.Group> { const g = new THREE.Group(); for (const [m, l] of this.parts) { yield; const q = new THREE.Mesh(mergeGeometries(l), m); q.castShadow = shadow && !m.transparent; q.receiveShadow = shadow; g.add(q); } return g; }
}
/** Rounds off the corners of a line of points, leaving both ends where they are. */
export function round(X: Float32Array, Y: Float32Array, n: number, passes: number) { for (let k = passes; k > 0; k--) { let px = X[0], py = Y[0]; for (let i = 1; i < n - 1; i++) { const cx = X[i], cy = Y[i]; X[i] = (px + 2 * cx + X[i + 1]) / 4; Y[i] = (py + 2 * cy + Y[i + 1]) / 4; px = cx; py = cy; } } }
export interface HullSpec { len: number; beam: number; draft: number; deck: number; sheer: number; full: number; flare: number; chine: number; rake: number; stern?: number }
/** Hull lines as functions of u (0 stern, 1 stem) and v (0 at the chine, 1 at the deck edge). */
export function lines(s: HullSpec) {
  const half = (u: number) => { const st = 1 - (1 - (s.stern ?? 0.94)) * Math.pow(Math.max(0, 1 - u / s.full), 2), e = Math.max(0, (u - s.full) / (1 - s.full)); return (s.beam / 2) * st * Math.pow(Math.max(0, 1 - Math.pow(e, 2.3)), 0.82); };
  const deck = (u: number) => s.deck + s.sheer * u * u, zz = (u: number, v: number) => s.len / 2 - u * s.len - s.rake * Math.pow(u, 7) * (v - 1) * -1 + (v < 1 ? s.rake * Math.pow(u, 7) * 0 : 0);
  const cy = (u: number) => s.chine + (s.deck * 0.42) * Math.pow(u, 4), cw = (u: number) => half(u) * (s.flare - 0.22 * Math.pow(u, 3)), kz = (u: number, y: number) => zz(u, 1) + s.rake * Math.pow(u, 6) * Math.max(0, 1 - (y + s.draft) / (deck(u) + s.draft));
  const side = (u: number, v: number, off = 0): P3 => { const y = cy(u) + (deck(u) - cy(u)) * v, w = cw(u) + (half(u) - cw(u)) * (0.35 * v + 0.65 * Math.pow(v, 1 + 1.2 * u)) + off; return [Math.max(0, w), y, kz(u, y)]; };
  const keel = (u: number) => -s.draft + (s.draft + cy(u) * 0.55) * Math.pow(u, 5), bottom = (u: number, v: number): P3 => { const y = keel(u) + (cy(u) - keel(u)) * Math.pow(v, 1.15); return [cw(u) * v, y, kz(u, y)]; };
  return { half, deck, side, bottom, z: (u: number) => zz(u, 1) };
}
