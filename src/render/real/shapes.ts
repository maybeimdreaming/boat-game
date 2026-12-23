// Building blocks for the detailed models: smooth surfaces from functions, and merging by material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type P3 = [number, number, number];
/** A smooth patch over u, v in 0..1. `flip` turns it to face the other way. */
export function surf(nu: number, nv: number, f: (u: number, v: number) => P3, flip = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], ix: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { pos.push(...f(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1; flip ? ix.push(a, b, c, b, d, c) : ix.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
/** The same patch on both sides of the centreline. */
export const both = (nu: number, nv: number, f: (u: number, v: number) => P3, flip = false) => [surf(nu, nv, f, flip), surf(nu, nv, (u, v) => { const p = f(u, v); return [-p[0], p[1], p[2]]; }, !flip)];
export const at = <T extends THREE.BufferGeometry>(g: T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): T => { g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); return g; };
export const box = (w: number, h: number, l: number, r = 0.04) => (r > 0 ? new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w / 2.01, h / 2.01, l / 2.01)) : new THREE.BoxGeometry(w, h, l));
export const cyl = (r0: number, r1: number, h: number, n = 14) => new THREE.CylinderGeometry(r0, r1, h, n);
export const tube = (pts: P3[], r: number, n = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 7);
/** A tapering limb through points: rounded ends, elliptical if `flat` is under 1. For people, spars and fairings. */
export function limb(pts: P3[], rs: number[], flat = 1, n = 12, m = 10): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), P = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0);
  return surf(n, m, (u, v) => { const t = 0.5 - 0.5 * Math.cos(u * Math.PI), q = t * (rs.length - 1), i = Math.min(rs.length - 2, Math.floor(q)), end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 9))), r = (rs[i] + (rs[i + 1] - rs[i]) * (q - i)) * end; c.getPointAt(t, P); c.getTangentAt(t, T); Y.crossVectors(T, Math.abs(T.x) > 0.95 ? Y.set(0, 0, 1) : side).normalize(); X.crossVectors(Y, T); const a = v * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r * flat; return [P.x + X.x * x + Y.x * y, P.y + X.y * x + Y.y * y, P.z + X.z * x + Y.z * y]; }, true);
}
export const mirror = (g: THREE.BufferGeometry) => { const m = g.clone(); m.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)); if (!m.index) m.setIndex(Array.from({ length: m.attributes.position.count }, (_, i) => i)); const ix = m.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } return m; };
export const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];

/** Collects geometry per material, then merges it so a whole boat is only a few draw calls. */
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(m: THREE.Material, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) { const l = this.parts.get(m) ?? []; for (const q of g.flat()) { let n = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); l.push(n); } this.parts.set(m, l); return this; }
  build(shadow = true): THREE.Group { const g = new THREE.Group(); for (const [m, l] of this.parts) { const q = new THREE.Mesh(mergeGeometries(l), m); q.castShadow = shadow && !m.transparent; q.receiveShadow = shadow; g.add(q); } return g; }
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
