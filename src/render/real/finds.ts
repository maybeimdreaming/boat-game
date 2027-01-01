// The things worth finding in each city, built when somebody comes near, and the ball of yarn, which rolls. src/sim/finds.ts says where they are.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOM, YARN, findsOf } from '../../sim/finds.ts';
import type { Find, FindKind } from '../../sim/finds.ts';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import type { Danger } from '../walkers.ts';
import { drawing, light } from '../level.ts';
import type { Level } from '../level.ts';
import { next } from '../look.ts';
import { oneOffKitMaterial } from './oneoffs-next.ts';
import { GLASS, GREY, IRON, PALE, WOOD, box, part, rod } from './townkit.ts';
import type { Paint } from './townkit.ts';
import { FLAT, MOVERS, ONE_OFFS } from './oneoffs.ts';
import type { Bit, Guest, Mover, Pose } from './findkit.ts';

/** How far off they are built, in metres. The big ones stand out from a good way off. */
export const SEEN: Record<Level, number> = { full: 1000, balanced: 650, light: 380 };
const TEAL: Paint = [0.05, 0.30, 0.36], GOLD: Paint = [0.72, 0.44, 0.06], CREAM: Paint = [0.72, 0.66, 0.54], SCARLET: Paint = [0.58, 0.06, 0.05], STONE: Paint = [0.42, 0.40, 0.37], DARK: Paint = [0.10, 0.10, 0.11];
/** Carries where each point is on it, from 0 to 1, as its colour. */
const placed = (g: THREE.BufferGeometry, glow: number, f: (x: number, y: number, z: number) => Paint) => { const q = part(g, PALE, 0, glow), p = q.attributes.position, c = q.attributes.color; for (let i = 0; i < p.count; i++) c.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i))); return q; };

function sockStatue(): Bit[] {
  const n = light() ? 8 : 20, path = new THREE.CatmullRomCurve3([[0, 9.6, -0.9], [0, 7.4, -0.9], [0, 5.2, -0.95], [0, 3.6, -0.7], [0, 2.75, 0.5], [0, 2.7, 2.1], [0, 2.75, 3.1]].map((p) => new THREE.Vector3(...(p as [number, number, number])))), seg = light() ? 14 : 40, tube = new THREE.TubeGeometry(path, seg, 1.25, n, false), q = part(tube, CREAM), c = q.attributes.color, per = n * 6;
  for (let s = 0; s < seg; s++) { const t = s / seg, col = t < 0.13 ? SCARLET : t < 0.17 ? CREAM : t < 0.21 ? SCARLET : t > 0.93 ? SCARLET : t > 0.52 && t < 0.70 ? GOLD : Math.floor(t * 20) % 2 ? TEAL : CREAM; for (let i = s * per; i < (s + 1) * per; i++) c.setXYZ(i, ...col); }
  const eye = (x: number) => [part(new THREE.SphereGeometry(0.42, n, 8).translate(x, 7.0, 0.25), [0.85, 0.85, 0.82]), part(new THREE.SphereGeometry(0.2, n, 6).translate(x * 0.94, 6.98, 0.55), IRON)];
  return [[mergeGeometries([part(rod(3.1, 3.5, 2.4, 8, 0, 0.1), STONE), part(rod(2.7, 2.9, 0.35, 8, 0, 1.4), PALE), part(box(2.0, 0.6, 0.3, 0, 0.7, 3.2), GOLD, 0, 2), q, part(new THREE.SphereGeometry(1.26, n, 8).translate(0, 2.75, 3.1), SCARLET), part(new THREE.TorusGeometry(1.22, 0.2, 6, n).rotateX(Math.PI / 2).translate(0, 9.6, -0.9), SCARLET), part(rod(1.1, 1.1, 0.1, n, 0, 9.5, -0.9), DARK), ...eye(-0.5), ...eye(0.5)])!, 0, 0]];
}
function fountain(): Bit[] {
  const n = light() ? 10 : 28, lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n), water: Paint = [0.10, 0.27, 0.30];
  return [[mergeGeometries([part(lathe([[4.6, -1.2], [4.6, 0.75], [4.2, 0.75], [4.2, 0.1]]), STONE), part(new THREE.CircleGeometry(4.25, n).rotateX(-Math.PI / 2).translate(0, 0.52, 0), water), part(lathe([[0.5, 0], [0.4, 1.7], [2.1, 2.15], [2.1, 2.35], [0.3, 2.2]]), PALE), part(new THREE.CircleGeometry(2.05, n).rotateX(-Math.PI / 2).translate(0, 2.27, 0), water), part(lathe([[0.25, 2.2], [0.2, 3.3], [0.95, 3.6], [0.95, 3.7], [0.1, 3.6]]), PALE),
    part(new THREE.CylinderGeometry(2.12, 2.5, 1.7, n, 1, true).translate(0, 1.4, 0), PALE, 0, 4), part(new THREE.CylinderGeometry(0.97, 1.15, 1.35, n, 1, true).translate(0, 2.95, 0), PALE, 0, 4), part(new THREE.CylinderGeometry(0.05, 0.4, 1.5, 8, 1, true).translate(0, 4.3, 0), PALE, 0, 4)])!, 0, 0]];
}
function market(): Bit[] {
  const goods: Paint[] = [[0.62, 0.08, 0.05], [0.72, 0.40, 0.04], [0.20, 0.40, 0.07], [0.42, 0.10, 0.34], [0.70, 0.58, 0.12]], roofs = [SCARLET, TEAL, GOLD, [0.10, 0.34, 0.14] as Paint];
  return [-9, -3, 3, 9].flatMap((x, i) => [-1, 1].map((s, k): Bit => { const f = -s, c = roofs[(i + k * 2) % 4], g: THREE.BufferGeometry[] = [-1.3, 1.3].flatMap((u) => [-1, 1].map((v) => part(box(0.09, 2.7, 0.09, u, 1.25, v), WOOD))); for (let t = 0; t < 6; t++) g.push(part(box(0.5, 0.06, 2.7, 0, 0, 0).rotateX(f * 0.2).translate(-1.25 + t * 0.5, 2.68, 0), t % 2 ? CREAM : c)); g.push(part(box(2.6, 0.12, 1.1, 0, 0.85, f * 0.55), WOOD), part(box(2.6, 0.7, 0.06, 0, 0.45, f * 1.06), c), part(box(2.4, 0.06, 0.5, 0, 1.5, -f * 0.7), WOOD), part(box(0.3, 0.1, 0.3, 0, 2.35, 0), PALE, 0, 1));
    for (let t = 0; t < 5; t++) g.push(part(box(0.42, 0.2, 0.7, -1 + t * 0.5, 1.0, f * 0.55), goods[(t + i + k) % 5]), part(box(0.34, 0.26, 0.3, -1 + t * 0.5, 1.66, -f * 0.7), goods[(t * 2 + i) % 5])); return [mergeGeometries(g)!, x, s * 7.5]; }));
}
function trucks(): Bit[] {
  return [[-9, SCARLET, CREAM], [0, TEAL, GOLD], [9, GOLD, SCARLET]].map(([x, a, b]): Bit => { const A = a as Paint, B = b as Paint, n = light() ? 6 : 12, g = [part(box(5.0, 2.1, 2.2, 0.5, 1.75, 0), A), part(box(5.02, 0.3, 2.22, 0.5, 0.95, 0), B), part(box(1.2, 1.5, 2.1, -2.6, 1.35, 0), A), part(box(0.1, 0.6, 1.8, -3.2, 1.7, 0), GLASS), part(box(2.6, 1.0, 0.06, 0.7, 1.95, 1.1), [0.60, 0.46, 0.26], 0, 2), part(box(2.8, 0.08, 0.5, 0.7, 1.38, 1.35), GREY), part(box(2.4, 0.5, 0.08, 0.7, 3.1, 0.6), B, 0, 2), part(rod(0.18, 0.18, 0.5, 6, 2.2, 3.0, -0.5), GREY), ...[-2.3, 1.9].flatMap((u) => [-0.95, 0.95].map((v) => part(rod(0.42, 0.42, 0.28, n).rotateX(Math.PI / 2).translate(u, 0.42, v), DARK)))];
    for (let t = 0; t < 7; t++) g.push(part(box(0.42, 0.05, 1.3).rotateX(0.35).translate(-0.8 + t * 0.44 + 0.2, 2.62, 1.7), t % 2 ? CREAM : B)); return [mergeGeometries(g)!, x as number, -7.5]; });
}
const court = (): Bit[] => [-1, 1].map((s): Bit => [mergeGeometries([part(rod(0.1, 0.13, 3.4, 8, 0, 1.6), IRON), part(box(1.3, 0.1, 0.1, -s * 0.6, 3.3, 0), IRON), part(box(0.06, 1.1, 1.8, -s * 1.2, 3.5, 0), PALE), part(box(0.02, 0.45, 0.6, -s * 1.24, 3.35, 0), SCARLET), part(new THREE.TorusGeometry(0.24, 0.025, 5, light() ? 8 : 16).rotateX(Math.PI / 2).translate(-s * 1.5, 3.05, 0), [0.75, 0.22, 0.03]), part(new THREE.CylinderGeometry(0.23, 0.14, 0.42, 8, 1, true).translate(-s * 1.5, 2.83, 0), [0.6, 0.6, 0.6])])!, s * 13.6, 0]);
function drivein(): Bit[] {
  const g = [placed(new THREE.PlaneGeometry(17.4, 8.4).translate(0, 8.2, 0.36), 3, (x, y) => [x / 17.4 + 0.5, (y - 4) / 8.4, 0]), part(box(18.4, 9.4, 0.5, 0, 8.2, 0), DARK), part(box(18.8, 0.5, 0.8, 0, 13.0, 0), SCARLET)]; for (const x of [-7.4, -2.5, 2.5, 7.4]) g.push(part(box(0.4, 4.6, 0.5, x, 1.6, 0), IRON), part(box(0.3, 9.5, 0.3).rotateX(0.35).translate(x, 3.8, -2), IRON)); for (let i = 0; i < 9; i++) g.push(part(box(0.22, 0.22, 0.22, -8.8 + i * 2.2, 13.35, 0.2), PALE, 0, 1));
  return [[mergeGeometries(g)!, 0, -22]];
}
const BUILD: Record<Exclude<FindKind, 'yarn'>, () => Bit[]> = { sock: sockStatue, fountain, market, trucks, court, drivein, ...ONE_OFFS };
/** Too big, or made of fog. Shadows only reach about 11 m from the boat, and half a house's shadow looks worse than none. */ const SHADELESS: ReadonlySet<FindKind> = new Set<FindKind>(['garage', 'apartment', 'hotel', 'ladies', 'cheese', 'gate', 'bones', 'fogger']);
/** The small ones are left out sooner. */ const reach = (k: FindKind) => Math.min(SEEN[drawing.level], ROOM[k] * 60);

interface Site { f: Find; mesh: THREE.Group | null; moving: { m: Mover; p: Pose; mesh: THREE.Mesh }[] }
/** The ball, rolling: where its middle is and how fast it goes. */
export interface Ball { x: number; y: number; z: number; vx: number; vy: number }
/** One step of a ball that can be pushed about. She shoves it, hills pull at it, and it comes back off houses. */
export function roll(b: Ball, dt: number, boat: Danger, ground: (x: number, y: number) => number, wall: (x: number, y: number) => boolean) {
  const e = 1.5, wet = ground(b.x, b.y) < 0.2, gx = (ground(b.x + e, b.y) - ground(b.x - e, b.y)) / (2 * e), gy = (ground(b.x, b.y + e) - ground(b.x, b.y - e)) / (2 * e), hill = Math.hypot(gx, gy) > 0.06 && !wet ? 5 : 0;
  b.vx -= gx * hill * dt; b.vy -= gy * hill * dt; const k = Math.exp(-dt * (wet ? 1.4 : 0.35)); b.vx *= k; b.vy *= k;
  if (boat.on || wet) { const s = Math.sin(boat.h), c = Math.cos(boat.h), dx = b.x - boat.x, dy = b.y - boat.y, f = dx * s + dy * c, r = dx * c - dy * s, F = Math.max(-boat.len / 2, Math.min(boat.len / 2, f)), Q = Math.max(-boat.beam / 2, Math.min(boat.beam / 2, r)), ef = f - F, er = r - Q, d = Math.hypot(ef, er); if (d < YARN) { const nf = d > 0.01 ? ef / d : 0, nr = d > 0.01 ? er / d : 1, nx = nf * s + nr * c, ny = nf * c - nr * s, out = YARN - d; b.x += nx * out; b.y += ny * out; const v = (boat.vx - b.vx) * nx + (boat.vy - b.vy) * ny; if (v > 0) { b.vx += nx * v * 1.35; b.vy += ny * v * 1.35; } } }
  const x = b.x + b.vx * dt, y = b.y + b.vy * dt; if (wall(x, y) && !wall(b.x, b.y)) { const sx = wall(x, b.y), sy = wall(b.x, y); if (sx || !sy) b.vx *= -0.55; if (sy || !sx) b.vy *= -0.55; } else { b.x = x; b.y = y; } if (Math.hypot(b.vx, b.vy) < 0.05) b.vx = b.vy = 0; b.z = Math.max(0.2, ground(b.x, b.y)) + YARN - (wet ? 1 : 0.12);
}
export class Finds {
  readonly group = new THREE.Group(); readonly balls: { b: Ball; mesh: THREE.Mesh }[] = []; private sites: Site[]; private kit: THREE.Material; private street: THREE.Material; private ground: (x: number, y: number) => number; private city: City; private axis = new THREE.Vector3(); private q = new THREE.Quaternion(); private t = 0; /** Notes just played on the floor piano. */ readonly notes: number[] = [];
  constructor(w: World, city: City, kit: THREE.Material, street: THREE.Material, ground: (x: number, y: number) => number) { this.kit = next() && !light() ? oneOffKitMaterial() : kit; this.street = street; this.ground = ground; this.city = city; this.sites = findsOf(w.meta.id).map((f) => ({ f, mesh: null, moving: [] })); }
  private floor(f: Find): THREE.BufferGeometry {
    const R = ROOM[f.kind], n = 36, m = Math.ceil(R / 2), s = Math.sin(f.a), c = Math.cos(f.a), p: number[] = [], r4: number[] = [], t: number[] = [], ix: number[] = [], kind = f.kind === 'court' ? 3 : f.kind === 'drivein' ? 0 : 11, half = kind === 0 ? 100 : -50, wide = f.kind === 'court' ? 1.02 : 1;
    for (let i = 0; i <= m; i++) for (let k = 0; k <= n; k++) { const a = (k / n) * 2 * Math.PI, r = (R * wide * i) / m, u = Math.cos(a) * r, v = Math.sin(a) * r, x = f.x + c * u + s * v, y = f.y - s * u + c * v; p.push(x, this.ground(x, y) + 0.09, -y); r4.push(kind === 11 ? u + 60 : kind === 0 ? u + 30 : u, v, half, 40); t.push(kind); if (i < m && k < n) { const q = i * (n + 1) + k; ix.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(r4, 4)); g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1)); const N = new Float32Array(p.length); for (let k = 1; k < N.length; k += 3) N[k] = 1; g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(ix); return g;
  }
  private build(q: Site): THREE.Group {
    const f = q.f, G = new THREE.Group(), s = Math.sin(f.a), c = Math.cos(f.a), floor = new THREE.Mesh(this.floor(f), this.street); floor.receiveShadow = true; G.add(floor); const own = (g: THREE.BufferGeometry) => { g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g; };
    if (f.kind === 'yarn') { if (!this.balls.length) { const mesh = new THREE.Mesh(own(placed(new THREE.SphereGeometry(YARN, light() ? 14 : 36, light() ? 9 : 24), 5, (x, y, z) => [x / YARN / 2 + 0.5, y / YARN / 2 + 0.5, z / YARN / 2 + 0.5])), this.kit), b = { x: f.x, y: f.y, z: this.ground(f.x, f.y) + YARN - 0.12, vx: 0, vy: 0 }; mesh.position.set(b.x, b.z, -b.y); mesh.updateMatrixWorld(); this.balls.push({ b, mesh }); this.group.add(mesh); } }
    else { const all = BUILD[f.kind]().map(([g, x, z]) => { const X = f.x - c * x + s * z, Y = f.y + s * x + c * z; const z0 = this.ground(X, Y) + 0.09, q = g.rotateY(Math.PI - f.a).translate(X, z0, -Y), p = q.attributes.position; if (FLAT.has(f.kind)) for (let i = 0; i < p.count; i++) if (p.getY(i) < z0 + 0.3) p.setY(i, p.getY(i) + this.ground(p.getX(i), -p.getZ(i)) + 0.09 - z0); return q; }), m = new THREE.Mesh(own(mergeGeometries(all)!), this.kit); m.receiveShadow = !light(); m.geometry.computeBoundingSphere(); const casts = m.castShadow = !light() && !SHADELESS.has(f.kind) && m.geometry.boundingSphere!.radius < 11; G.add(m);
      q.moving = (MOVERS[f.kind as keyof typeof MOVERS]?.() ?? []).map((v) => { const mesh = new THREE.Mesh(own(v.g), this.kit); mesh.rotation.order = 'YXZ'; mesh.receiveShadow = !light(); mesh.castShadow = casts; G.add(mesh); return { m: v, mesh, p: { x: v.at[0], y: v.at[1], z: v.at[2], yaw: 0, pitch: 0, roll: 0, u: 0, v: 0, w: 0 } }; }); this.move(q, 0, { x: 1e4, z: 0, d: 1e4, len: 1, kn: 0, on: false }); }
    this.group.add(G); return G;
  }
  private move(q: Site, dt: number, b: Guest) {
    const f = q.f, s = Math.sin(f.a), c = Math.cos(f.a), line = q.moving.map((o) => o.p); for (const { m, p, mesh } of q.moving) { const note = m.tick(p, this.t, dt, b, line); if (typeof note === 'number') this.notes.push(note); const X = f.x - c * p.x + s * p.z, Y = f.y + s * p.x + c * p.z; mesh.position.set(X, this.ground(X, Y) + 0.09 + p.y, -Y); mesh.rotation.set(p.pitch, Math.PI - f.a + p.yaw, p.roll); mesh.updateMatrixWorld(); }
  }
  update(dt: number, x: number, y: number, boat: Danger) {
    this.t += dt; const far = SEEN[drawing.level]; for (const q of this.sites) { const R = reach(q.f.kind), d = Math.hypot(q.f.x - x, q.f.y - y); if (!q.mesh && d < R) q.mesh = this.build(q); else if (q.mesh && d > R * 1.3) { q.mesh.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.group.remove(q.mesh); q.mesh = null; q.moving = []; }
      if (dt > 0 && q.moving.length && d < 260) { const s = Math.sin(q.f.a), c = Math.cos(q.f.a), dx = boat.x - q.f.x, dy = boat.y - q.f.y; this.move(q, dt, { x: dy * s - dx * c, z: dx * s + dy * c, d: Math.hypot(dx, dy), len: boat.len, kn: Math.hypot(boat.vx, boat.vy) * 1.944, on: boat.on }); } }
    for (const { b, mesh } of this.balls) { mesh.visible = Math.hypot(b.x - x, b.y - y) < far * 1.3; if (dt <= 0 || !mesh.visible) continue; const X = b.x, Y = b.y; roll(b, dt, boat, (u, v) => this.city.world.height(u, v), (u, v) => this.city.housed(u, v, YARN)); const l = Math.hypot(b.x - X, b.y - Y); if (l > 1e-5) mesh.quaternion.premultiply(this.q.setFromAxisAngle(this.axis.set(-(b.y - Y) / l, 0, -(b.x - X) / l), l / YARN)); mesh.position.set(b.x, b.z, -b.y); mesh.updateMatrixWorld(); }
  }
}
