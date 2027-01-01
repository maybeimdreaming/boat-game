// Clipped hedges and garden bushes, made of the same leaf pictures as the trees and worn with the same material.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';
import { LEAVES } from './leafart.ts';

type V = readonly [number, number, number];
/** Leaf cards set on the skin of a shape round a dark heart of twigs. `skin` says where a card goes and the way it looks. */
function clipped(n: number, seed: number, size: number, skin: (u: number, v: number, i: number) => [V, V], heart: V, lift: number): THREE.BufferGeometry {
  const R = rng(seed), p: number[] = [], N: number[] = [], t: number[] = [], l: number[] = [], put = (a: V, o: V, u: number, v: number, leaf: number, shade: number) => { p.push(...a); N.push(...o); t.push(u, v); l.push(leaf, shade, 0, leaf * 0.5); };
  const u0 = (LEAVES & 1) * 0.5, v0 = (LEAVES >> 1) * 0.5;
  for (let i = 0; i < n; i++) {
    const [c, o] = skin(R(), R(), i), roll = R() * 6.283, tip = (R() - 0.5) * 0.9, s = size * (0.8 + 0.4 * R()), L = Math.hypot(...o) || 1, d: V = [o[0] / L, o[1] / L, o[2] / L];
    // Two directions across the card, tilted a little so that no two lie in one plane.
    const q: V = Math.abs(d[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], a0: V = [d[1] * q[2] - d[2] * q[1], d[2] * q[0] - d[0] * q[2], d[0] * q[1] - d[1] * q[0]], k = Math.hypot(...a0), a1: V = [a0[0] / k, a0[1] / k, a0[2] / k], b1: V = [d[1] * a1[2] - d[2] * a1[1], d[2] * a1[0] - d[0] * a1[2], d[0] * a1[1] - d[1] * a1[0]], C = Math.cos(roll), S = Math.sin(roll);
    const a: V = [a1[0] * C + b1[0] * S + d[0] * tip * 0.5, a1[1] * C + b1[1] * S + d[1] * tip * 0.5, a1[2] * C + b1[2] * S + d[2] * tip * 0.5], b: V = [b1[0] * C - a1[0] * S - d[0] * tip * 0.4, b1[1] * C - a1[1] * S - d[1] * tip * 0.4, b1[2] * C - a1[2] * S - d[2] * tip * 0.4], shade = 0.42 + 0.58 * Math.min(1, Math.max(0, c[1] / lift)) * (0.75 + 0.25 * Math.max(0, d[1]));
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const e = (x * 2 - 1) * s, f = (y * 2 - 1) * s, Y = c[1] + a[1] * e + b[1] * f; put([c[0] + a[0] * e + b[0] * f, Math.max(-0.05, Y), c[2] + a[2] * e + b[2] * f], d, u0 + x * 0.5, v0 + y * 0.5, 1, shade * (0.85 + 0.15 * y)); }
  }
  const [hx, hy, hz] = heart, box = new THREE.BoxGeometry(hx * 2, hy, hz * 2).translate(0, hy / 2 - 0.02, 0).toNonIndexed(), P = box.attributes.position, O = box.attributes.normal; for (let i = 0; i < P.count; i++) if (O.getY(i) > -0.5) put([P.getX(i), P.getY(i), P.getZ(i)], [O.getX(i), O.getY(i), O.getZ(i)], 0.5, 0.5, 0, 0.16);
  const g = new THREE.BufferGeometry(); for (const [k, a, w] of [['position', p, 3], ['normal', N, 3], ['uv', t, 2], ['aL', l, 4]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, w)); g.computeBoundingSphere(); return g;
}
/** A hedge cut square, `long` metres along x, standing at the origin. */
export function hedgeShape(long: number, high: number, deep: number, n: number, seed = 3): THREE.BufferGeometry {
  const x = long / 2, z = deep / 2, top = long * deep, side = long * high, end = deep * high, all = top + 2 * side + 2 * end;
  return clipped(n, seed, Math.min(0.46, 0.96 * Math.sqrt(all / n)), (u, v, i) => {
    let k = ((i + 0.5) / n) * all; const a = (u - 0.5) * long * 0.96, y = (0.10 + 0.86 * v) * high; if ((k -= top) < 0) return [[((i * 0.618) % 1 - 0.5) * long * 0.94, high * 0.97, (v - 0.5) * deep * 0.8], [0, 1, 0.01]]; if ((k -= side) < 0) return [[((i * 0.618) % 1 - 0.5) * long * 0.96, y, z * 0.92], [0, 0.25, 1]]; if ((k -= side) < 0) return [[((i * 0.618) % 1 - 0.5) * long * 0.96, y, -z * 0.92], [0, 0.25, -1]];
    return [[(i & 1 ? 1 : -1) * x * 0.95, y, (a / long) * deep * 0.9], [i & 1 ? 1 : -1, 0.25, 0]];
  }, [x * 0.90, high * 0.78, z * 0.62], high);
}
/** A round bush a metre across and about as high. */
export function bushShape(n: number, seed = 5): THREE.BufferGeometry {
  return clipped(n, seed, 0.30, (u, v, i) => { const y = (i + 0.4) / n, a = i * 2.39996 + u, r = Math.sqrt(1 - y * y * 0.86), k = 0.36 + 0.14 * v; return [[Math.cos(a) * r * k, 0.14 + y * 0.68, Math.sin(a) * r * k], [Math.cos(a) * r, 0.25 + y, Math.sin(a) * r]]; }, [0.22, 0.5, 0.22], 0.9);
}
