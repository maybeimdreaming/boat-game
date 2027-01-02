// Lawns in town: mown, edged along the pavement and round the houses, with a bed of dark soil at the foot of the walls.
// A small map that follows the camera tells the ground and the grass how far each spot is from the pavement and from a wall, and whether
// a lawn belongs there. The ground wears it, short blades stand on it close by, and the tall tufts of the meadows keep off it. Behind ?look=next, on Full.
import * as THREE from 'three';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing } from '../level.ts';
import { next } from '../look.ts';
import { Growth, growing } from './grass.ts';
import type { Spread } from './grass.ts';
import { manner } from './yards.ts';

/** Cells to a side of the map, and metres to a cell. It wraps round, so that only what comes into view is worked out. */
export const SIDE = 192, CELL = 2;
/** How far from the camera the map is good for. */
const REACH = (SIDE * CELL) / 2 - 10;
/** How far behind a pavement a town's lawns go, in metres. */
const BACK = 42;
const blank = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };
/** The map: metres behind the pavement, metres from a wall, how sure it is that a lawn belongs here, and whether weeds are kept down. */
export const uTurf: { value: THREE.DataTexture } = { value: blank() }, uTurfAt = { value: new THREE.Vector2(1e9, 0) };

/** Reads the map. x: metres behind the pavement, y: metres from a wall, z: 1 where there is a lawn for certain and 0.5 where there is one if the ground is green, w: 1 where weeds are kept down. */
export const TURF_GLSL = /* glsl */ `
uniform sampler2D uTurf; uniform vec2 uTurfAt;
vec4 turfAt(vec2 p) { vec4 t = textureLod(uTurf, p / ${(SIDE * CELL).toFixed(1)}, 0.0); float k = 1.0 - smoothstep(${(REACH * 0.8).toFixed(1)}, ${REACH.toFixed(1)}, distance(p, uTurfAt)); return vec4(t.x * 12.0 - 3.0, t.y * 9.0 - 1.0, t.z * k, t.w * k); }
vec3 turfColour(float a, float b, vec3 near_) { return mix(mix(vec3(0.048, 0.076, 0.021), vec3(0.086, 0.112, 0.037), smoothstep(0.30, 0.70, a * 0.6 + b * 0.4)), near_, 0.14); }
// The way the mower went: up and down along the street.
float turfStripe(float behind) { return smoothstep(-0.25, 0.25, sin(behind * 5.1)) - 0.5; }`;

/** Whether this game has lawns of this sort. */
export const turfed = () => next() && drawing.level === 'full';

export class Turf {
  private w: World; private city: City; private data = new Uint8Array(SIDE * SIDE * 4); private tex: THREE.DataTexture; private i0 = NaN; private j0 = NaN; private zones = new Map<number, number>(); private metro: boolean;
  private laid: (x: number, y: number) => boolean;
  /** `laid`: whether a spot is on or just beside a lot that somebody looks after. */
  constructor(w: World, city: City, laid: (x: number, y: number) => boolean = () => false) {
    this.laid = laid; this.w = w; this.city = city; this.metro = manner(w.meta.id, w.meta.look === 'tropic') === 'metro'; const t = (this.tex = new THREE.DataTexture(this.data, SIDE, SIDE)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; uTurf.value = t;
  }
  /** What the nearest street is to a square of 12 m: 0 none, 1 a street among gardens, 2 one in town. */
  private zone(x: number, y: number): number {
    const i = Math.floor(x / 12), j = Math.floor(y / 12), k = (i + 30000) * 60000 + j + 30000, had = this.zones.get(k); if (had !== undefined) return had; const X = (i + 0.5) * 12, Y = (j + 0.5) * 12; let m = BACK, z = 0;
    for (const q of this.city.pieces(X, Y, BACK)) { if (q.kind === 2) continue; const dx = q.bx - q.ax, dy = q.by - q.ay, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((X - q.ax) * dx + (Y - q.ay) * dy) / l)), d = Math.hypot(X - q.ax - dx * t, Y - q.ay - dy * t) - q.half; if (d < m) { m = d; z = q.kind === 1 ? 2 : 1; } }
    if (!z && this.city.kerb(X, Y, 26) < 26) z = 2; if (this.zones.size > 20000) this.zones.clear(); this.zones.set(k, z); return z;
  }
  /** Metres to the nearest wall: below 0 inside a building, and 8 where there is none near. */
  private wall(x: number, y: number): number {
    let m = 8; for (const { p } of this.city.homes(x, y, 8)) { let far = -1e9; for (let i = 0; i < p.length; i += 2) { const k = (i + 2) % p.length, dx = p[k] - p[i], dy = p[k + 1] - p[i + 1], l = Math.hypot(dx, dy) || 1; far = Math.max(far, ((x - p[i]) * dy - (y - p[i + 1]) * dx) / l); } if (far < m) m = far; } return m;
  }
  /** What the map holds for a spot. */
  at(x: number, y: number): [behind: number, wall: number, lawn: number, kept: number] {
    const z = this.zone(x, y); if (!z || this.w.height(x, y) < 0.9) return [9, 8, 0, 0]; const K = this.city.kerbs, e = K.edge(x, y), behind = e > 90 ? 9 : e - K.wide(x, y), wall = this.wall(x, y);
    // A strip between a pavement and a house is always somebody's front garden, except in the middle of a big city.
    return [behind, wall, z === 1 || (!this.metro && behind + wall < 7.5) || this.laid(x, y) ? 1 : 0.5, 1];
  }
  /** Follows the camera: works out what came into view. */
  update(x: number, y: number) {
    const i0 = Math.round(x / CELL) - SIDE / 2, j0 = Math.round(y / CELL) - SIDE / 2; uTurfAt.value.set(x, y); if (i0 === this.i0 && j0 === this.j0) return; const all = !(Math.abs(i0 - this.i0) < SIDE && Math.abs(j0 - this.j0) < SIDE), wrap = (v: number) => ((v % SIDE) + SIDE) % SIDE, D = this.data;
    for (let j = j0; j < j0 + SIDE; j++) { const old = !all && j >= this.j0 && j < this.j0 + SIDE; for (let i = i0; i < i0 + SIDE; i++) { if (old && i >= this.i0 && i < this.i0 + SIDE) { i = Math.min(i0 + SIDE, this.i0 + SIDE) - 1; continue; } const q = this.at((i + 0.5) * CELL, (j + 0.5) * CELL), o = (wrap(j) * SIDE + wrap(i)) * 4; D[o] = Math.max(0, Math.min(255, ((q[0] + 3) / 12) * 255)); D[o + 1] = Math.max(0, Math.min(255, ((q[1] + 1) / 9) * 255)); D[o + 2] = q[2] * 255; D[o + 3] = q[3] * 255; } }
    this.i0 = i0; this.j0 = j0; this.tex.needsUpdate = true;
  }
  /** How far behind the pavement and from a wall a spot is, read off the map. Cheap, for the many blades. */
  read(x: number, y: number): [behind: number, wall: number] {
    const u = x / CELL - 0.5, v = y / CELL - 0.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, D = this.data, g = (a: number, b: number, c: number) => D[((((b % SIDE) + SIDE) % SIDE) * SIDE + (((a % SIDE) + SIDE) % SIDE)) * 4 + c], f = (c: number) => (g(i, j, c) * (1 - s) + g(i + 1, j, c) * s) * (1 - t) + (g(i, j + 1, c) * (1 - s) + g(i + 1, j + 1, c) * s) * t;
    return [(f(0) / 255) * 12 - 3, (f(1) / 255) * 9 - 1];
  }
  /** Whether weeds and tall grass are kept off a spot. */
  kept(x: number, y: number): boolean { return this.zone(x, y) > 0; }
  dispose() { this.tex.dispose(); if (uTurf.value === this.tex) uTurf.value = blank(); }
}

/** Blades standing together, each a narrow leaf that bends over at the tip. */
export function bladeShape(n: number): THREE.BufferGeometry {
  const R = rng(47), p: number[] = [], N: number[] = [], u: number[] = [], ix: number[] = []; for (let i = 0; i < n; i++) {
    const a = R() * 6.283, r = 0.5 * Math.sqrt(R()), x = Math.cos(a) * r, z = Math.sin(a) * r, t = R() * 6.283, w = 0.030 + 0.016 * R(), h = 0.62 + 0.38 * R(), c = Math.cos(t), s = Math.sin(t), bend = 0.10 + 0.24 * R(), k = p.length / 3;
    p.push(x - c * w, -0.1, z - s * w, x + c * w, -0.1, z + s * w, x + s * bend * 0.35, h * 0.62, z - c * bend * 0.35, x + s * bend, h, z - c * bend); for (let q = 0; q < 4; q++) { N.push(s * 0.5, 0.6, -c * 0.5); u.push(0, 0); }
    ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}
/** Short blades on the lawns close by. */
export function lawn(w: World, turf: Turf, laid: (x: number, y: number) => boolean): Growth {
  const s: Spread = { far: 22, dense: 14 }, free = (x: number, y: number) => { if (!turf.kept(x, y)) return false; const [behind, wall] = turf.read(x, y); return behind > 0.02 && wall > 0.8 && !laid(x, y) && w.structDist(x, y, 3) > 0.8; };
  return new Growth(w, free, bladeShape(11), growing('lawn', s.far, 0.03, `vec4 tf = turfAt(vec2(aAt.x, -aAt.z)); vec4 l1 = textureLod(uNoise, vec2(aAt.x, -aAt.z) / 31.0, 0.0), l2 = textureLod(uNoise, vec2(aAt.x, -aAt.z) / 90.0, 0.0);
    vec2 pu = vec2(aAt.x / (2.0 * uSize.x) + 0.5, 0.5 + aAt.z / (2.0 * uSize.y)); float sand = uLook * smoothstep(0.38, 0.46, dot(textureLod(uPhoto, pu, 0.0).rgb, vec3(0.30, 0.55, 0.15))) * clamp(1.0 - textureLod(uCover, pu, 0.0).b * 1.25, 0.0, 1.0);
    want = (1.0 - sand) * max(smoothstep(0.55, 0.9, tf.z), yard * smoothstep(0.2, 0.45, tf.z)) * smoothstep(0.02, 0.12, tf.x) * smoothstep(0.85, 1.05, tf.y); size = 0.34 + 0.10 * aHow.x; high = (0.17 + 0.11 * aHow.w) * mix(0.8, 1.2, l1.g); tint = turfColour(l1.g, l2.r, green) * (1.0 + 0.10 * turfStripe(tf.x)) * mix(vec3(0.90, 0.98, 0.88), vec3(1.16, 1.06, 0.86), aHow.x);`, 0, TURF_GLSL), s, 733);
}
