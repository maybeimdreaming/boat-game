// The great bridges: towers, cables, deck and lamps.
import * as THREE from 'three';
import { World } from '../../sim/world.ts';
import type { Bridge } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import { Kit, at } from './shapes.ts';
import { bounded } from './land-piers.ts';
import type { Stem } from '../../sim/shore.ts';
import { opened, shoulders } from '../../sim/fixtures.ts';
import { old } from '../look.ts';
import { drawing, light } from '../level.ts';
import { SKIN, steel } from './steelwork.ts';
import { standing } from './timber.ts';
import { soleShape } from '../spare.ts';

/** Something she can knock over, and where it is drawn. */
export interface Standing extends Stem { parts: () => [THREE.InstancedMesh, number][]; /** Its lamp: which lights it is one of, and its place there. */ light?: () => [THREE.BufferAttribute, number]; /** Anything else to do once it is down. */ gone?: () => void; down?: boolean }

/** Corners and triangles of very many small parts, in plain arrays that grow. Parts share corners, and which way a corner faces takes four bytes, not twelve. */
class Soup {
  private rich: boolean; private v = new Float32Array(8 * 256); private f = new Int8Array(4 * 256); private ix = new Uint32Array(512); private n = 0; private m = 0;
  constructor(rich: boolean) { this.rich = rich; }
  private more(k: number) { if (this.m + k <= this.ix.length) return; const a = new Uint32Array(this.ix.length * 2 + k); a.set(this.ix); this.ix = a; }
  /** The next three or four corners make a flat piece. */
  face(k: 3 | 4) { this.more(6); const { ix, n } = this; for (const i of k === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) ix[this.m++] = n + i; }
  /** The next 2k + 2 corners, by turns from either end, make a round bar. */
  ring(k: number) { this.more(6 * k); const { ix, n } = this; for (let i = 0; i < k; i++) { const a = n + 2 * i; for (const o of [0, 2, 3, 0, 3, 1]) ix[this.m++] = a + o; } }
  put(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, a: number, b: number, c: number) {
    let o = this.n * 8; if (o === this.v.length) { const V = new Float32Array(o * 2), F = new Int8Array(o); V.set(this.v); F.set(this.f); this.v = V; this.f = F; } const V = this.v, F = this.f;
    V[o] = x; V[o + 1] = y; V[o + 2] = z; V[o + 3] = u; V[o + 4] = v; V[o + 5] = a; V[o + 6] = b; V[o + 7] = c; o = this.n++ * 4; F[o] = Math.round(nx * 127); F[o + 1] = Math.round(ny * 127); F[o + 2] = Math.round(nz * 127);
  }
  shape(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), { n, v, f } = this, take = (at: number, k: number) => { const d = new Float32Array(n * k); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) d[i * k + j] = v[i * 8 + at + j]; return new THREE.BufferAttribute(d, k); };
    g.setAttribute('position', take(0, 3)); if (this.rich) { g.setAttribute('normal', new THREE.BufferAttribute(f.slice(0, n * 4), 4, true)); g.setAttribute('uv', take(3, 2)); g.setAttribute('aP', take(5, 3)); }
    else { const d = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) d[i * 3 + j] = f[i * 4 + j] / 127; g.setAttribute('normal', new THREE.BufferAttribute(d, 3)); }
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(this.ix.subarray(0, this.m)) : this.ix.slice(0, this.m), 1)); return g;
  }
}

export function greatBridge(on: { bridges: THREE.Group; points: (l: number[], c: () => number) => THREE.Points; plantStem: (s: Standing) => void; /** Takes something small that need not be drawn from far off. */ detail?: (m: THREE.Mesh, range: number) => void }, w: World, br: Bridge, road: number[], R: () => number) {
  const harp = br.k === 'harp', d = br.deck, tint = br.tint ?? 0x9aa3a8, top = br.towers.length ? Math.max(...br.towers.map((t) => t[2])) : Math.max(60, ...d.map((p) => p[2]));
  const rich = !old() && !light(), glow = `totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.9, 0.78) * uNight * (0.08 + 0.42 * smoothstep(${(top + 10).toFixed(1)}, 60.0, vWp.y) * smoothstep(36.0, 70.0, vWp.y));`;
  const mat: THREE.MeshStandardMaterial = rich ? steel(tint, { age: harp ? 0.2 : 0.42, key: `br${harp}-${Math.round(top)}`, glow, rough: 0.5 }) : air(new THREE.MeshStandardMaterial({ color: tint, roughness: 0.55, metalness: 0.1 }), `br${harp}-${Math.round(top)}`, (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', glow); }), asphalt = rich ? standing('tarmac', { by: 'ground' }, { color: 0x3a3d40 }, '', 'deck') : air(new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.9 }), 'plain'), stone = rich ? mat : air(new THREE.MeshStandardMaterial({ color: 0x8f8b82, roughness: 0.95 }), 'plain'), K = new Kit(), V = (x: number, y: number, h: number) => new THREE.Vector3(x, h, -y);
  // Thousands of struts, so their triangles are written straight into one buffer per material.
  const soup = new Map<THREE.Material, Soup>(), near = new Map<number, Soup>(); const fine = drawing.level === 'full', patch = (d: number) => Math.floor(d / 220); let bit = -1; /* which stretch of the bridge the small parts go to, or -1 for what is always drawn */
  const into = (m: THREE.Material) => { const l = (bit < 0 ? soup : near) as Map<unknown, Soup>, k = bit < 0 ? m : bit; let q = l.get(k); if (!q) l.set(k, (q = new Soup(rich))); return q; };
  const frame = (a: THREE.Vector3, b: THREE.Vector3) => { const l = a.distanceTo(b) || 1, zx = (b.x - a.x) / l, zy = (b.y - a.y) / l, zz = (b.z - a.z) / l, up = Math.abs(zy) > 0.95; let xx = up ? 0 : zz, xy = up ? -zz : 0, xz = up ? zy : -zx; const k = Math.hypot(xx, xy, xz) || 1; xx /= k; xy /= k; xz /= k; return [xx, xy, xz, zy * xz - zz * xy, zz * xx - zx * xz, zx * xy - zy * xx, zx, zy, zz]; };
  const bar = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, w2 = w, skin: number = harp ? SKIN.welded : SKIN.riveted) => {
    const q = into(m), F = frame(a, b), len = a.distanceTo(b), quad = (A: number[], B: number[], C: number[], D: number[], nx: number, ny: number, nz: number) => { const end = A[2] === B[2] && B[2] === C[2], flat = A[1] === B[1] && B[1] === C[1], W = end || flat ? w : h, H = end ? h : len; q.face(4); for (const v of [A, B, C, D]) { const o = v[2] ? b : a, X = (v[0] * (v[2] ? w2 : w)) / 2, Y = (v[1] * h) / 2; q.put(o.x + F[0] * X + F[3] * Y, o.y + F[1] * X + F[4] * Y, o.z + F[2] * X + F[5] * Y, nx, ny, nz, ((end || flat ? v[0] : v[1]) * W) / 2, end ? (v[1] * h) / 2 : (v[2] - 0.5) * len, W / 2, H / 2, skin); } };
    quad([1, -1, 1], [1, -1, 0], [1, 1, 0], [1, 1, 1], F[0], F[1], F[2]); quad([-1, -1, 0], [-1, -1, 1], [-1, 1, 1], [-1, 1, 0], -F[0], -F[1], -F[2]); quad([-1, 1, 1], [1, 1, 1], [1, 1, 0], [-1, 1, 0], F[3], F[4], F[5]); quad([-1, -1, 0], [1, -1, 0], [1, -1, 1], [-1, -1, 1], -F[3], -F[4], -F[5]); quad([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], F[6], F[7], F[8]); quad([1, -1, 0], [-1, -1, 0], [-1, 1, 0], [1, 1, 0], -F[6], -F[7], -F[8]); };
  const rod = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number, k = 6, skin: number = SKIN.plain, from = 0) => { const out = into(m), len = a.distanceTo(b), F = frame(a, b), N = Array.from({ length: k + 1 }, (_, i) => { const c = Math.cos((i / k) * 2 * Math.PI), s = Math.sin((i / k) * 2 * Math.PI); return [F[0] * c + F[3] * s, F[1] * c + F[4] * s, F[2] * c + F[5] * s]; }); out.ring(k); for (let i = 0; i <= k; i++) for (const o of [a, b]) { const q = N[i]; out.put(o.x + q[0] * r, o.y + q[1] * r, o.z + q[2] * r, q[0], q[1], q[2], (i / k) * 6.283 * r, from + (o === b ? len : 0), r, len / 2, skin); } };
  // Resample the deck evenly, so everything that hangs from it or stands on it is spaced alike.
  const { p: dp, wide } = shoulders(br), dk = Array.from({ length: dp.length / 3 }, (_, i) => dp.slice(3 * i, 3 * i + 3)), S: [number, number, number, number, number, number][] = []; let L = 0; for (let i = 1; i < dk.length; i++) { const a = dk[i - 1], b = dk[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 15)), tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l; for (let k = i === 1 ? 0 : 1; k <= n; k++) S.push([a[0] + tx * l * (k / n), a[1] + ty * l * (k / n), a[2] + (b[2] - a[2]) * (k / n), tx, ty, wide(L + l * (k / n))]); L += l; }
  const o = br.w / 2, off = (p: typeof S[0], s: number, h: number) => V(p[0] + p[4] * s, p[1] - p[3] * s, p[2] + h), lampL: number[] = [], poles: [THREE.Vector3, number][] = [], nearest = (x: number, y: number) => { let b = S[0], m = 1e9; for (const p of S) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < m) { m = q; b = p; } } return b; }, line: number[] = [];
  const { p: rp, off: open } = opened(w, { n: br.n, w: br.w, p: dp }, wide), gap = (x: number, y: number, s: number) => { for (let i = 0; i + 1 < open.length; i++) if ((open[i] | open[i + 1]) & (s < 0 ? 1 : 2)) { const ax = rp[3 * i], ay = rp[3 * i + 1], dx = rp[3 * i + 3] - ax, dy = rp[3 * i + 4] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < 1) return true; } return false; };
  for (let i = 0, along = 0; i + 1 < open.length; i++) { const l = Math.hypot(rp[3 * i + 3] - rp[3 * i], rp[3 * i + 4] - rp[3 * i + 1]) || 1, wa = wide(along), wb = wide((along += l)), at0 = (k: number): typeof S[0] => [rp[3 * k], rp[3 * k + 1], rp[3 * k + 2], (rp[3 * i + 3] - rp[3 * i]) / l, (rp[3 * i + 4] - rp[3 * i + 1]) / l, 0]; for (const s of [1, -1]) if (!((open[i] | open[i + 1]) & (s < 0 ? 1 : 2))) { if (!rich) { bar(mat, off(at0(i), s * wa, 0.6), off(at0(i + 1), s * wb, 0.6), 0.4, 1.3); continue; }
    // A kerb with three rails over it, and posts close by.
    bar(mat, off(at0(i), s * wa, 0.2), off(at0(i + 1), s * wb, 0.2), 0.42, 0.6, 0.42, SKIN.welded); for (const [h, t] of [[0.72, 0.09], [0.96, 0.09], [1.22, 0.17]]) bar(mat, off(at0(i), s * wa, h), off(at0(i + 1), s * wb, h), t, t, t, SKIN.plain);
    const A = off(at0(i), s * wa, 0), B = off(at0(i + 1), s * wb, 0), n = Math.max(1, Math.round(l / (fine ? 2.5 : 5))); for (let k = 0; k < n; k++) { const q = A.clone().lerp(B, (k + 0.5) / n); bit = patch(along - l + (l * (k + 0.5)) / n); bar(mat, q.clone().setY(q.y + 0.45), q.clone().setY(q.y + 1.2), 0.14, 0.1, 0.14, SKIN.plain); } bit = -1; } }
  /** What holds the road up, seen from the water: all of it within the slim box that stands for it otherwise. Returns how long this piece is. */
  const under = (a: typeof S[0], b: typeof S[0], run: number) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (t: number, k: number, h: number) => { const A = off(a, k * a[5], h); return A.lerp(off(b, k * b[5], h), t); }, n = Math.max(1, Math.round(l / (fine ? 5 : 7.5)));
    if (harp) { // a closed box of welded plate with a sloping side, and brackets out to the edge
      bar(mat, at(0, 0, -2.55), at(1, 0, -2.55), a[5] * 1.16, 4.05, b[5] * 1.16); bar(mat, at(0, 0, -0.75), at(1, 0, -0.75), a[5] * 1.9, 0.62, b[5] * 1.9); bit = patch(run + l / 2);
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; for (const s of [1, -1]) { bar(mat, at(t, s * 0.92, -1.2), at(t, s * 0.57, -3.3), 0.28, 0.5, 0.28, SKIN.plain); bar(mat, at(t, s * 0.92, -1.2), at(t, s * 0.57, -1.2), 0.2, 0.36, 0.2, SKIN.plain); } bar(mat, at(t, -0.56, -4.6), at(t, 0.56, -4.6), 0.3, 0.12); }
    } else { // two deep girders, cross beams between them, bearers under the road and flat bracing below
      for (const s of [1, -1]) { bar(mat, at(0, s * 0.86, -1.95), at(1, s * 0.86, -1.95), 0.32, 3.0); for (const h of [-0.52, -3.5]) bar(mat, at(0, s * 0.86, h), at(1, s * 0.86, h), 1.0, 0.14); }
      for (const k of [-0.52, -0.17, 0.17, 0.52]) bar(mat, at(0, k, -0.82), at(1, k, -0.82), 0.3, 0.7); bit = patch(run + l / 2);
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; bar(mat, at(t, -0.85, -1.75), at(t, 0.85, -1.75), 0.34, 1.3); bar(mat, at(t, -0.85, -2.42), at(t, 0.85, -2.42), 0.62, 0.1); for (const s of [1, -1]) { bar(mat, at(t, s * 0.895, -0.6), at(t, s * 0.895, -3.42), 0.16, 0.34, 0.16, SKIN.plain); bar(mat, at(t, s * 0.99, -0.6), at(t, s * 0.89, -2.0), 0.16, 0.24, 0.16, SKIN.plain); } }
      const m = Math.max(1, Math.round(l / 10)); for (let k = 0; k < m; k++) { bar(mat, at(k / m, -0.84, -3.3), at((k + 1) / m, 0.84, -3.3), 0.34, 0.2); bar(mat, at(k / m, 0.84, -3.3), at((k + 1) / m, -0.84, -3.3), 0.34, 0.2); }
    }
    for (const k of harp ? [0.7] : [0.3, 0.36]) rod(mat, at(0, k, harp ? -1.35 : -2.62), at(1, k, harp ? -1.35 : -2.62), 0.14, 7); // water and power for the lamps
    bit = -1; return l;
  };
  // The deck: a slim box, deeper in the middle, with a rail and a lamp now and then. The piers under it are the map's own structures.
  for (let i = 1, run = 0; i < S.length; i++) { const a = S[i - 1], b = S[i]; bar(asphalt, off(a, 0, 0), off(b, 0, 0), a[5] * 2, 0.9, b[5] * 2); if (rich) run += under(a, b, run); else { bar(mat, off(a, 0, -1.6), off(b, 0, -1.6), a[5] * 1.88, 2.4, b[5] * 1.88); bar(mat, off(a, 0, -3.6), off(b, 0, -3.6), a[5], 2, b[5]); } for (const s of [a[5], -a[5]]) { if (i % 3 === 0 && !gap(a[0], a[1], s)) { poles.push([off(a, s * 0.95, 0.45), lampL.length / 3]); lampL.push(...off(a, s * 0.95, 9).toArray()); } } }
  // Where the road turns off right at the end of the bridge, a wedge of tarmac fills the outside of the corner.
  for (const [e, sign] of [[S[0], -1], [S[S.length - 1], 1]] as const) for (const r of w.meta.roads ?? []) {
    if (r.own || !r.h) continue; const n = r.h.length - 1, k = Math.hypot(r.p[0] - e[0], r.p[1] - e[1]) < 2 ? 1 : Math.hypot(r.p[2 * n] - e[0], r.p[2 * n + 1] - e[1]) < 2 ? n - 1 : -1; if (k < 0) continue;
    const a0 = Math.atan2(e[4] * sign, e[3] * sign), a1 = Math.atan2(r.p[2 * k + 1] - e[1], r.p[2 * k] - e[0]), turn = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); if (Math.abs(turn) < 0.15 || Math.abs(turn) > 2) continue;
    const out = -Math.sign(turn) * (Math.PI / 2), wedge = into(asphalt), rim = (t: number, h: number) => V(e[0] + Math.cos(a0 + out + turn * t) * e[5], e[1] + Math.sin(a0 + out + turn * t) * e[5], e[2] + h), mid = V(e[0], e[1], e[2] + 0.38), tri = (A: THREE.Vector3, B: THREE.Vector3, C: THREE.Vector3) => { const q = B.clone().sub(A).cross(C.clone().sub(A)).normalize(); wedge.face(3); for (const v of [A, B, C]) wedge.put(v.x, v.y, v.z, q.x, q.y, q.z, 0, 0, 0, 0, 0); };
    for (let i = 0; i < 6; i++) { let t0 = i / 6, t1 = (i + 1) / 6; if (turn < 0) [t0, t1] = [t1, t0]; const A = rim(t0, 0.38), B = rim(t1, 0.38), C = rim(t0, -2.8), D = rim(t1, -2.8); tri(mid, A, B); tri(A, C, B); tri(B, C, D); }
  }
  for (const s of [1, -1]) for (let k = 0; k < Math.min(90, L / 34); k++) { const i = Math.floor(R() * (d.length - 1)), a = d[i], b = d[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, q = s * (2.5 + Math.floor(R() * 3) * 3.4), A = [a[0] + ty * q, a[2] + 1.6, -(a[1] - tx * q)], B = [b[0] + ty * q, b[2] + 1.6, -(b[1] - tx * q)]; road.push(...(s > 0 ? [...A, ...B] : [...B, ...A]), R(), (21 + R() * 6) / l); }
  /** A leg with its corners standing proud of its sides, and a rib up each broad face, so that it catches the light like the real ones. */
  const leg = (a: THREE.Vector3, b: THREE.Vector3, w: number, l: number) => { const F = frame(a, b), move = (p: THREE.Vector3, s: number, t: number) => p.clone().add(new THREE.Vector3(F[0] * s + F[3] * t, F[1] * s + F[4] * t, F[2] * s + F[5] * t)), c = 0.23; bar(mat, a, b, w * 0.88, l * 0.88); for (const s of [1, -1]) { for (const t of [1, -1]) bar(mat, move(a, (s * w * (1 - c)) / 2, (t * l * (1 - c)) / 2), move(b, (s * w * (1 - c)) / 2, (t * l * (1 - c)) / 2), w * c, l * c); bar(mat, move(a, s * w * 0.46, 0), move(b, s * w * 0.46, 0), w * 0.05, l * 0.2); bar(mat, move(a, 0, s * l * 0.46), move(b, 0, s * l * 0.46), w * 0.2, l * 0.05); } };
  const collar = (p: THREE.Vector3, w: number, l: number) => bar(mat, p.clone().setY(p.y - 0.45), p.clone().setY(p.y + 0.45), w + 0.5, l + 0.5);
  for (const [x, y, h] of br.towers) {
    const p = nearest(x, y), [, , dk, tx, ty] = p, at2 = (s: number, z: number) => V(x + ty * s, y - tx * s, z), foot = 0;
    if (rich) for (const s of [1, -1]) { const foot = w.near(x + ty * s * (o + 3), y - tx * s * (o + 3), 6), up = Math.max(4, ...[...foot].filter((q) => q.s.k === 'pylon' && q.s.h < 20).map((q) => q.s.h)); for (const [e, h] of [[2.6, 0.7], [1.5, 1.5]]) bar(mat, at2(s * (o + 3.2), up - 0.3), at2(s * (o + 3.2), up + h), (harp ? 5 : 8.6) + e, (harp ? 6.4 : 9.6) + e, (harp ? 5 : 8.6) + e, SKIN.riveted); }
    else { const g = new THREE.CylinderGeometry(1, 1.08, 9, 26); g.scale(o + 13, 1, 14); g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(tx, ty)).setPosition(x, 2.5, -y)); K.add(stone, g); }
    if (harp) { // two legs that lean together over the road and run up as one mast, with the stays fanned out from it
      const join = dk + (h - dk) * 0.42; for (const s of [1, -1]) { bar(mat, at2(s * (o + 3.5), foot), at2(s * (o + 3), dk), 5, 6.4); bar(mat, at2(s * (o + 3), dk - 1), at2(s * 1.6, join), 4.4, 5.8); } bar(mat, at2(o + 3, dk - 6), at2(-o - 3, dk - 6), 4.6, 4); bar(mat, at2(0, join - 4), at2(0, h), 5.4, 5); bar(mat, at2(0, h), at2(0, h + 7), 1, 1); lampL.push(...at2(0, h + 7).toArray());
      for (const e of [1, -1]) for (let k = 1; k <= 13; k++) { const r = 26 + k * 22.5, q = nearest(x + tx * r * e, y + ty * r * e); if (Math.hypot(q[0] - x, q[1] - y) < r * 0.8) continue; for (const s of [1, -1]) { const a = at2(s * 1.4, h - 4 - (13 - k) * 3.6), b = off(q, s * o * 0.92, 0.6); rod(mat, a, b, 0.17, 4); } }
    } else { // tapered legs drawn together at the top, joined by arches
      const w = o + 3, lean = (z: number) => w * (1 - 0.26 * Math.max(0, (z - dk) / (h - dk))), arch = (z: number, rise: number, t: number) => { let pr: THREE.Vector3 | null = null; for (let i = 0; i <= 10; i++) { const u = i / 5 - 1, q = at2(u * lean(z), z + rise * (1 - u * u)); if (pr) bar(mat, pr, q, 5.4, t); pr = q; } };
      for (const s of [1, -1]) { if (rich) { leg(at2(s * w, foot), at2(s * w, dk), 8.6, 9.6); for (let z = 14; z < dk - 6; z += 12) collar(at2(s * w, z), 8.6, 9.6); } else bar(mat, at2(s * w, foot), at2(s * w, dk), 8.6, 9.6); for (let i = 0; i < 6; i++) { const a = dk + ((h - dk) * i) / 6, b = dk + ((h - dk) * (i + 1)) / 6, t = 8 - i * 0.6; if (rich) { leg(at2(s * lean(a), a), at2(s * lean(b), b + 0.3), t * 0.92, t); collar(at2(s * lean(b), b), t * 0.92, t); } else bar(mat, at2(s * lean(a), a), at2(s * lean(b), b + 0.3), t * 0.92, t); } if (rich) { bar(mat, at2(s * lean(h), h - 0.5), at2(s * lean(h), h + 1.5), 6.2, 7.4); bar(mat, at2(s * lean(h), h + 1.4), at2(s * lean(h), h + 3.2), 3.2, 5.6); } else K.add(mat, at(new THREE.SphereGeometry(3.4, 14, 9), ...at2(s * lean(h), h + 0.6).toArray())); lampL.push(...at2(s * lean(h), h + 5).toArray()); }
      if (rich && dk > 34) for (const e of [1, -1]) for (let z = 13, m = Math.max(1, Math.round((dk - 24) / 24)), q = (dk - 24) / m, k = 0; k < m; k++, z += q) for (const u of [1, -1]) { const f = (u: number, z: number) => at2(u * (w - 4), z).add(V(tx * e * 3.2, ty * e * 3.2, 0)); bar(mat, f(-u, z), f(u, z + q), 1.1, 1.3); if (u > 0) bar(mat, f(-1, z + q), f(1, z + q), 1.2, 1.4); }
      bar(mat, at2(w, dk - 7), at2(-w, dk - 7), 7, 6); arch(dk + (h - dk) * 0.36, 9, 5); arch(dk + (h - dk) * 0.68, 7.5, 4.4); arch(h - 7, 6, 4.6);
    }
  }
  // Swept cables from shore to shore, and the hangers under them.
  if (!harp) { const pts: number[][] = [d[0], ...br.towers, d.at(-1)!]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, mid = i > 1 && i < pts.length - 1, n = Math.max(12, Math.round(l / 15)), sag = mid ? (a[2] + b[2]) / 2 - nearest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)[2] - 5 : l * 0.02, tie = (k: 0 | 1) => ((k ? i < pts.length - 1 : i > 1) ? (o + 3) * 0.74 : o); for (const s of [1, -1]) { let pr: THREE.Vector3 | null = null; for (let k = 0; k <= n; k++) { const u = k / n, q = tie(0) + (tie(1) - tie(0)) * u + (o + 0.6 - tie(0) + (tie(0) - tie(1)) * u) * Math.min(1, 4 * u * (1 - u)), x = a[0] + (b[0] - a[0]) * u + ty * q * s, y = a[1] + (b[1] - a[1]) * u - tx * q * s, h = a[2] + (b[2] - a[2]) * u - sag * 4 * u * (1 - u), p = V(x, y, h), dk = nearest(x, y)[2]; if (pr) rod(mat, pr, p, 0.6, rich ? 12 : 7, SKIN.cable); pr = p; if (rich && h > dk + 2) rod(mat, p, V(x, y, dk + 0.4), 0.075, 4); if (h > dk + 2) line.push(p.x, p.y, p.z, p.x, dk, p.z); } } } }
  for (const [m, q] of soup) if (rich) { const o = new THREE.Mesh(soleShape(q.shape()), m); on.bridges.add(o); } else K.add(m, q.shape());
  for (const q of near.values()) { const g = q.shape(); g.computeBoundingSphere(); on.detail?.(new THREE.Mesh(soleShape(g), mat), drawing.level === 'full' ? 900 : 420); }
  soup.clear(); near.clear(); // what can be knocked over later holds on to everything in here
   if (!rich) on.bridges.add(K.build(false)); const lit = on.points(lampL, () => 0.8); on.bridges.add(lit);
  if (poles.length) { const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 8.55, 4).translate(0, 4.275, 0), mat, poles.length), M = new THREE.Matrix4(); poles.forEach(([v, n], i) => { im.setMatrixAt(i, M.makeTranslation(v.x, v.y, v.z)); on.plantStem({ x: v.x, y: -v.z, base: v.y, r: 0.16, h: 8.55, what: 'a lamp post', fell: null, parts: () => [[im, i]], light: () => [lit.geometry.attributes.position as THREE.BufferAttribute, n] }); }); on.bridges.add(bounded(im)); }
  if (line.length) {
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
    const lm = air(new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.6 }), 'line', (g) => {
      // Keep shared fog/haze from air(), and fade thin hanger lines with distance so they don't alias into a solid wall.
      g.vertexShader = g.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAway;').replace('#include <project_vertex>', '#include <project_vertex>\nvAway = -mvPosition.z;');
      g.fragmentShader = g.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAway;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.8 * uNight; diffuseColor.a *= clamp(420.0 / max(vAway, 1.0), 0.05, 1.0);');
    });
    on.bridges.add(new THREE.LineSegments(lg, lm));
  }
}
