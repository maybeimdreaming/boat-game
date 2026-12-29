// The main roads you see from a boat, with traffic that keeps moving day and night.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import type { City } from '../../sim/city.ts';
import { Cars } from '../cars.ts';
import { next } from '../look.ts';
import { carBody } from './cars3d.ts';
import { coachwork, paint } from './coachwork.ts';
import type { Block, Car, Loose } from '../cars.ts';
import { drawing, light } from '../level.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 900, SIGHT = { full: 1500, balanced: 1100, light: 800 }, MOST = { full: 160, balanced: 110, light: 60 };

/** Road surfaces, a patch of map at a time, plus where the median lamps and palms go: x, y up, z, repeated. The deck of a great bridge brings its own surface, and so does an opening span. */
export function streets(w: World, city: City | null = null): { meshes: THREE.Mesh[]; lamps: number[]; palms: number[] } {
  const meshes: THREE.Mesh[] = [], lamps: number[] = [], palms: number[] = [], road = roadMaterial(), all = w.meta.roads ?? [], UP = 0.14, cells = new Map<string, { p: number[]; r: number[]; ix: number[] }>();
  const cell = (x: number, y: number) => { const k = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`; let c = cells.get(k); if (!c) cells.set(k, (c = { p: [], r: [], ix: [] })); return c; };
  const nodes = new Map<number, { x: number; y: number; h: number; arms: { r: (typeof all)[number]; dx: number; dy: number; len: number; at: (d: number) => [number, number, number] }[] }>();
  // Nothing stands where cars turn in or out of a small street.
  const doors = new Map<string, { x: number; y: number; r: number }[]>(); if (city) for (let n = 0; n < city.streets.n; n++) for (const e of [0, 1] as const) { const m = city.mouth(n, e); if (m) { const k = `${Math.floor(m.x / 60)},${Math.floor(m.y / 60)}`, l = doors.get(k) ?? []; l.push({ x: m.x, y: m.y, r: m.w + 9 }); doors.set(k, l); } }
  const turning = (x: number, y: number, more: number) => { const i = Math.floor(x / 60), j = Math.floor(y / 60); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (doors.get(`${a},${b}`)?.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + more)) return true; return false; };
  all.forEach((r) => {
    const n = r.p.length / 2, P = Array.from({ length: n }, (_, i) => ({ x: r.p[2 * i], y: r.p[2 * i + 1], h: (r.h?.[i] ?? 2) + UP, s: 0, nx: 0, ny: 0 })); for (let i = 1; i < n; i++) P[i].s = P[i - 1].s + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); const L = P[n - 1].s;
    // Points to the right of the way it runs, square to the bend.
    for (let i = 0; i < n; i++) { const d = (a: number, b: number) => { const l = Math.hypot(P[b].x - P[a].x, P[b].y - P[a].y) || 1; return [(P[b].y - P[a].y) / l, -(P[b].x - P[a].x) / l]; }, [ax, ay] = d(Math.max(0, i - 1), Math.max(1, i)), [bx, by] = d(Math.min(n - 2, i), Math.min(n - 1, i + 1)), k = Math.max(0.5, 1 + ax * bx + ay * by); P[i].nx = (ax + bx) / k; P[i].ny = (ay + by) / k; }
    const at = (d: number): [number, number, number] => { let i = 1; while (i < n - 1 && P[i].s < d) i++; const a = P[i - 1], b = P[i], t = Math.min(1, Math.max(0, (d - a.s) / (b.s - a.s || 1))); return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.h + (b.h - a.h) * t]; };
    if (r.e) for (const z of [0, 1] as const) { const [x, y, h] = at(z ? L : 0), [qx, qy] = at(z ? Math.max(0, L - 12) : Math.min(L, 12)), l = Math.hypot(qx - x, qy - y) || 1; let N = nodes.get(r.e[z]); if (!N) nodes.set(r.e[z], (N = { x, y, h, arms: [] })); N.arms.push({ r, dx: (qx - x) / l, dy: (qy - y) / l, len: L, at: z ? (d) => at(L - d) : at }); }
    if (r.own || r.gate !== undefined) return; const out = Math.max(...r.lanes.map(Math.abs)), prof: [number, number][] = [[-r.half - 0.6, -1.6], [-r.half, 0], [r.half, 0], [r.half + 0.6, -1.6]]; let c = cell(0, 0), base = -1; const row = (q: (typeof P)[number]) => { const g = w.height(q.x, q.y), wall = g > 0.3 ? Math.min(5, Math.max(1.6, q.h - g + 0.9)) : 1.6; /* banked up, it stands between walls */ for (const [s, y] of prof) { c.p.push(q.x + q.nx * s, q.h + (y ? -wall : 0), -(q.y + q.ny * s)); c.r.push(s, q.s, r.half, out); } };
    for (let i = 1; i < n; i++) { const m = cell(P[i].x, P[i].y); if (m !== c || base < 0) { c = m; row(P[i - 1]); } base = c.p.length / 3 - 4; row(P[i]); for (let k = 0; k < 3; k++) { const a = base + k; c.ix.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } }
    for (let s = 24, i = 0; s < L - 24; s += 10, i++) { if (i % 3 === 1 && r.half <= 11) continue; const [x, y, h] = at(s), [qx, qy] = at(s + 1), side = i % 3 === 0 ? (r.half > 7 ? 0 : r.half + 1) : r.half > 11 && i % 3 === 1 ? 0.01 : -1; if (side < 0 || turning(x, y, side > 1 ? 1 : 0)) continue; (i % 3 === 0 ? lamps : palms).push(x + (qy - y) * side, h, -(y - (qx - x) * side)); }
  });
  // Where roads meet, the lines stop: a patch of plain tarmac over the ends. Where one ends for good, room to turn round.
  for (const N of nodes.values()) {
    const A = N.arms.filter((a) => a.r.gate === undefined && !a.r.own); if (!A.length || (N.arms.length === 2 && (A.length < 2 || A[0].dx * A[1].dx + A[0].dy * A[1].dy < -0.985))) continue; const c = cell(N.x, N.y), rim: [number, number, number][] = [], wide = Math.max(...A.map((a) => a.r.half)), H = N.h + 0.03;
    if (N.arms.length < 3) { const R = N.arms.length === 1 ? Math.max(11, wide + 2) : wide; for (let k = 0; k < 16; k++) rim.push([N.x + Math.cos((k * Math.PI) / 8) * R, N.y + Math.sin((k * Math.PI) / 8) * R, H]); }
    else for (const a of A) { const [x, y, h] = a.at(Math.min(a.len * 0.4, wide * 1.15 + 3)); for (const s of [-1, 1]) rim.push([x + a.dy * s * a.r.half, y - a.dx * s * a.r.half, h + 0.03]); }
    rim.sort((p, q) => Math.atan2(p[1] - N.y, p[0] - N.x) - Math.atan2(q[1] - N.y, q[0] - N.x)); const base = c.p.length / 3; c.p.push(N.x, H, -N.y); c.r.push(2.5, 0, 10.5, 0); for (const [x, y, h] of rim) { c.p.push(x, h, -y); c.r.push(2.5, 0, 10.5, 0); } for (let k = 0; k < rim.length; k++) c.ix.push(base, base + 1 + k, base + 1 + ((k + 1) % rim.length));
  }
  for (const c of cells.values()) { if (!c.ix.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(c.r, 4)); g.setIndex(c.ix); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, road); m.receiveShadow = true; meshes.push(m); }
  return { meshes, lamps, palms };
}

function trafficBatch(g: THREE.BufferGeometry, material: THREE.Material, capacity: number, close = false) {
  const attr = (name: string, size: number) => {
    const data = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    data.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, data);
    return data;
  };
  const mesh = new THREE.InstancedMesh(g, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return { mesh, look: attr('aS', 1), drive: close ? attr('aDrive', 2) : null };
}

/** The same simulation feeds one distant batch and, on the two upper tiers, three close bodies. */
export class Traffic {
  readonly mesh: THREE.InstancedMesh;
  private cars: Cars;
  private batches: ReturnType<typeof trafficBatch>[];
  private radius: number;
  private motion = new WeakMap<Car | Loose, { spin: number; speed: number; brake: number }>();
  constructor(w: World) {
    const most = MOST[drawing.level], detail = next() && !light();
    this.cars = new Cars(w.meta.roads ?? [], w.halfX, w.halfY, most, SIGHT[drawing.level]);
    this.radius = drawing.level === 'full' ? 95 : 52;
    this.batches = [trafficBatch(carGeometry(), carMaterial(detail), most)];
    this.mesh = this.batches[0].mesh;
    if (detail) {
      const material = coachwork();
      for (const kind of [0, 1, 2] as const) {
        const batch = trafficBatch(carBody(kind), material, most, true);
        this.mesh.add(batch.mesh);
        this.batches.push(batch);
      }
    }
  }
  /** Every car there is just now, those shoved aside as well. */ get all() { return this.cars.loose.length ? [...this.cars.list, ...this.cars.loose] : this.cars.list; }
  aside(c: object, to: [number, number] | null) { this.cars.aside(c, to); }
  /** `down` tells whether an opening span is shut, by its place on the map's list, and `block` is anything big out on the road. Returns how hard that hit a car, in m/s. */
  update(dt: number, x: number, y: number, down: (gate: number) => boolean, block: Block | null = null): number {
    if (!this.cars.lanes.length) return 0;
    this.cars.block = block;
    const hard = this.cars.step(dt, x, y, down), capacity = this.batches[0].look.count;
    for (const b of this.batches) b.mesh.count = 0;
    const list = this.all;
    for (let i = 0; i < Math.min(list.length, capacity); i++) {
      const c = list[i];
      let batch = this.batches[0], seed = c.look;
      if (this.batches.length > 1) {
        const kind = c.look < .34 ? 0 : c.look < .86 ? 1 : 2;
        seed = (c.look * 31) % 1 + (kind === 2 ? 1 : 0);
        let state = this.motion.get(c);
        const radius = this.radius + (state ? 8 : 0);
        if ((c.x-x)**2 + (c.y-y)**2 < radius**2) {
          batch = this.batches[kind + 1];
          const speed = 'v' in c ? c.v : c.vx*c.dx + c.vy*c.dy;
          if (!state) {
            state = { spin: 0, speed, brake: 0 };
            this.motion.set(c, state);
          }
          state.spin = (state.spin + dt * speed / (kind === 2 ? .35 : .324)) % (Math.PI * 2);
          state.brake = speed < .35 || speed < state.speed - dt * .8 ? 1 : Math.max(0, state.brake - dt*4);
          state.speed = speed;
          batch.drive!.setXY(batch.mesh.count, state.spin, state.brake);
        } else if (state) this.motion.delete(c);
      }
      const m = batch.mesh.instanceMatrix.array, a = batch.mesh.count * 16;
      batch.look.setX(batch.mesh.count++, seed);
      const f = Math.hypot(c.dx, c.dy) || 1, sx = -c.dy / f, sz = -c.dx / f; m[a] = sx; m[a + 1] = 0; m[a + 2] = sz; m[a + 3] = 0; m[a + 4] = -c.dh * c.dx / f; m[a + 5] = f; m[a + 6] = c.dh * c.dy / f; m[a + 7] = 0; m[a + 8] = c.dx; m[a + 9] = c.dh; m[a + 10] = -c.dy; m[a + 11] = 0; m[a + 12] = c.x; m[a + 13] = c.h + 0.14; m[a + 14] = -c.y; m[a + 15] = 1;
    }
    for (const b of this.batches) {
      if (!b.mesh.count) continue;
      b.mesh.instanceMatrix.needsUpdate = b.look.needsUpdate = true;
      if (b.drive) b.drive.needsUpdate = true;
    }
    return hard;
  }
}
export function roadMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'road', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aR;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR;').replace('#include <map_fragment>', `
      float u = abs(vR.x), fw = max(fwidth(vR.x), 0.02), n = texture2D(uNoise, vWp.xz / 6.0).g, m = texture2D(uNoise, vWp.xz / 61.0).r, dash = step(0.62, fract(vR.y / 12.0)); vec3 c = mix(vec3(0.070, 0.072, 0.078), vec3(0.125, 0.123, 0.120), m) * (0.75 + 0.5 * n);
      #define LINE(p, wd) clamp((wd - abs(u - p)) / fw + 0.5, 0.0, 1.0) * min(1.0, wd * 2.0 / fw)
      // vR: across, along, half the width, and how far out the outermost lane runs (0 where roads meet). The limits stay clear of any width or lane there is, or rounding makes the paint flicker.
      float wide = step(7.3, vR.w), four = step(4.0, vR.w), mid = step(7.5, vR.z), lane = wide > 0.5 ? 6.2 : vR.w > 6.4 ? 5.0 : 4.3, edge = max(vR.z - mix(0.85, 2.6, mid), min(vR.w + 1.5, vR.z - 0.3));
      c = mix(c, vec3(0.62, 0.61, 0.57), LINE(lane, 0.08) * dash * four); c = mix(c, vec3(0.62, 0.61, 0.57), LINE((edge - 0.3), 0.08)); c = mix(c, vec3(0.66, 0.47, 0.08), LINE(mix(0.15, 1.0, mid), 0.07) * (1.0 - wide));
      c = mix(c, mix(vec3(0.27, 0.15, 0.10), vec3(0.075, 0.11, 0.035), step(u, 1.7) * step(0.3, fract(vR.y / 24.0))) * (0.7 + 0.6 * n), wide * smoothstep(2.6 + fw, 2.6 - fw, u)); c = mix(c, vec3(0.36, 0.345, 0.315) * (0.8 + 0.35 * n), smoothstep(-fw, fw, u - edge)); diffuseColor.rgb = c;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * vec3(1.0, 0.60, 0.28) * diffuseColor.rgb * (0.25 + 1.1 * pow(0.5 + 0.5 * cos(vR.y * 6.28318 / 30.0), 2.0));'); });
}
/** A car seen from the water: body, glasshouse, lamps. aK: 0 paint, 1 glass, 2 headlamp, 3 tail lamp, 4 tyre. Faces +z. */
function carGeometry(): THREE.BufferGeometry {
  const part = (g: THREE.BufferGeometry, k: number) => { g.deleteAttribute('uv'); g.setAttribute('aK', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; }, B = (w: number, h: number, l: number, y: number, z: number, x = 0) => new THREE.BoxGeometry(w, h, l).translate(x, y, z), cab = new THREE.CylinderGeometry(0.88, 1.28, 0.62, 4, 1).rotateY(Math.PI / 4).scale(0.88, 1, 1.5).translate(0, 1.18, -0.25);
  if (light()) return mergeGeometries([part(B(1.8, 0.75, 4.5, 0.58, 0), 0), part(cab, 1), part(B(1.6, 0.16, 0.06, 0.68, 2.26), 2), part(B(1.6, 0.14, 0.06, 0.74, -2.26), 3)])!;
  return mergeGeometries([part(B(1.8, 0.62, 4.5, 0.60, 0), 0), part(cab, 1), part(B(1.2, 0.05, 1.7, 1.50, -0.25), 0), part(B(1.6, 0.16, 0.06, 0.68, 2.26), 2), part(B(1.6, 0.14, 0.06, 0.74, -2.26), 3), part(B(1.84, 0.5, 0.62, 0.30, 1.4), 4), part(B(1.84, 0.5, 0.62, 0.30, -1.4), 4)])!;
}
export function carMaterial(detail = next() && !light()) {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }), detail ? 'car-far' : 'car', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float aS, aK; varying float vK; varying vec3 vPaint; float ch(float n) { return fract(sin(n * 12.9898) * 43758.5453); }`)
      .replace('#include <begin_vertex>', `float r1 = ch(aS * 91.7), ${detail ? 'r2 = fract(aS), van = step(1.0, aS);' : 'r2 = ch(aS * 57.3 + 0.37), van = step(0.86, r2);'} vec3 transformed = position * vec3(1.0 + 0.1 * van, 1.0 + (0.75 + 0.35 * r1) * van * step(0.7, position.y), 1.0 + 0.14 * van); vK = aK; if (van > 0.5 && aK > 0.5 && aK < 1.5) vK = 0.0;
        ${paint}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK; varying vec3 vPaint;').replace('#include <color_fragment>', 'diffuseColor.rgb = vK < 0.5 ? vPaint : vK < 1.5 ? vec3(0.03, 0.035, 0.04) : vK < 2.5 ? vec3(0.8) : vK < 3.5 ? vec3(0.35, 0.02, 0.02) : vec3(0.02);')
      .replace('#include <emissivemap_fragment>', 'if (vK > 1.5 && vK < 3.5) totalEmissiveRadiance += (vK < 2.5 ? vec3(1.0, 0.92, 0.76) * 9.0 : vec3(1.0, 0.04, 0.02) * 4.5) * (0.04 + uNight);'); });
}
