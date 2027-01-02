// The main roads you see from a boat, with traffic that keeps moving day and night.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import type { City } from '../../sim/city.ts';
import { STONE, chains, crossroads } from '../../sim/kerbs.ts';
import type { Span } from '../../sim/kerbs.ts';
import { Bed, PAINT, dressRoadShader } from './roadbed.ts';
import { Cars } from '../cars.ts';
import { next, old } from '../look.ts';
import { Fleet } from './fleet.ts';
import { HeavyFleet } from './trucks3d.ts';
import * as beams from './beams.ts';
import { lamplit } from './lamps.ts';
import type { Block, Car, Loose } from '../cars.ts';
import { drawing, light } from '../level.ts';
import { MIRROR_GLSL, mirrors, uMirror } from './mirror.ts';
import { roadRain } from './wetstreet.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 900, SIGHT = { full: 1500, balanced: 1100, light: 800 }, MOST = { full: 160, balanced: 110, light: 60 };

/** Road surfaces, a patch of map at a time, plus where the median lamps and palms go: x, y up, z, repeated. The deck of a great bridge brings its own surface, and so does an opening span. */
export function streets(w: World, city: City | null = null): { meshes: THREE.Mesh[]; lamps: number[]; palms: number[] } {
  const meshes: THREE.Mesh[] = [], lamps: number[] = [], palms: number[] = [], road = roadMaterial(), roads = w.meta.roads ?? [], all = city?.chains ?? chains(roads), X = crossroads(all), gaps = city?.openings, UP = 0.14, cells = new Map<string, { p: number[]; r: number[]; j: number[]; ix: number[] }>();
  const cell = (x: number, y: number) => { const k = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`; let c = cells.get(k); if (!c) cells.set(k, (c = { p: [], r: [], j: [], ix: [] })); return c; };
  /** How far down the side of a road goes. Banked up, it stands between walls. */
  const wall = (x: number, y: number, h: number) => { const g = w.height(x, y); return g > 0.3 ? Math.min(5, Math.max(1.6, h - g + 0.9)) : 1.6; };
  // Nothing stands where cars turn in or out of a small street.
  const doors = new Map<string, { x: number; y: number; r: number }[]>(); if (city) for (let n = 0; n < city.streets.n; n++) for (const e of [0, 1] as const) { const m = city.mouth(n, e); if (m) { const k = `${Math.floor(m.x / 60)},${Math.floor(m.y / 60)}`, l = doors.get(k) ?? []; l.push({ x: m.x, y: m.y, r: m.w + 9 }); doors.set(k, l); } }
  const turning = (x: number, y: number, more: number) => { const i = Math.floor(x / 60), j = Math.floor(y / 60); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (doors.get(`${a},${b}`)?.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + more)) return true; return false; };
  all.forEach((r, q) => {
    if (r.own || r.gate !== undefined) return; const n = r.x.length, L = r.s[n - 1], [from, to] = X.cut[q], [meetA, meetB] = X.meets[q], out = Math.max(...r.lanes.map(Math.abs)), P = r.x.map((x, i) => ({ x, y: r.y[i], h: r.h![i] + UP, s: r.s[i], nx: 0, ny: 0 }));
    // Points to the right of the way it runs, square to the bend.
    for (let i = 0; i < n; i++) { const d = (a: number, b: number) => { const l = Math.hypot(P[b].x - P[a].x, P[b].y - P[a].y) || 1; return [(P[b].y - P[a].y) / l, -(P[b].x - P[a].x) / l]; }, [ax, ay] = d(Math.max(0, i - 1), Math.max(1, i)), [bx, by] = d(Math.min(n - 2, i), Math.min(n - 1, i + 1)), k = Math.max(0.5, 1 + ax * bx + ay * by); P[i].nx = (ax + bx) / k; P[i].ny = (ay + by) / k; }
    const at = (d: number): (typeof P)[number] => { let i = 1; while (i < n - 1 && P[i].s < d) i++; const a = P[i - 1], b = P[i], l = b.s - a.s || 1, t = Math.min(1, Math.max(0, (d - a.s) / l)); if (t < 1e-4) return { ...a }; if (t > 1 - 1e-4) return { ...b }; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, s: d, nx: (b.y - a.y) / l, ny: -(b.x - a.x) / l }; };
    const wide = out > 7.3, zoned = [from > 0 || meetA, to < L || meetB], open = gaps?.[q], median = wide ? (open?.median ?? []).map((v): Span => [v[0] < from + 13 && zoned[0] ? from : Math.max(from, v[0]), v[1] > to - 13 && zoned[1] ? to : Math.min(to, v[1])]).filter((v) => v[1] > v[0]) : [], mouths = open?.all ?? [];
    // How far it is to the nearest junction, for the light of the lamps, and to where the grass in the middle ends.
    const calm = (s: number) => { let m = Math.min(20, zoned[0] ? s - from : 20, zoned[1] ? to - s : 20); for (const [a, b] of mouths) m = Math.min(m, Math.max(0, a - s, s - b)); return m; }, green = (s: number, a: number, b: number) => { const m = (a + b) / 2; if (median.some((v) => m > v[0] && m < v[1])) return -1; let d = 9; for (const v of median) d = Math.min(d, Math.max(0, v[0] - s, s - v[1])); return Math.min(d, zoned[0] ? s - from : 9, zoned[1] ? to - s : 9); };
    // The stop line lies where both kerbs stand. Where they never do, there is none.
    const halt = (s: number, way: 1 | -1): number => { for (let k = 0.7; k < 14; k += 0.5) { const v = at(s + way * k), z = X.zones.find((q) => v.x > q.box[0] && v.x < q.box[2] && v.y > q.box[1] && v.y < q.box[3]), K = city?.kerbs, o = r.half; if ([1, -1].every((n) => Math.min(z?.kerbs.edge(v.x + v.nx * n * o, v.y + v.ny * n * o) ?? 99, K?.edge(v.x + v.nx * n * o, v.y + v.ny * n * o) ?? 99) > -0.4)) return k - 0.7; } return 99; }, room = to - from > 24, haltA = meetA && room ? halt(from, 1) : 99, haltB = meetB && room ? halt(to, -1) : 99;
    const mid = (from + to) / 2, stops = [from, to, mid, from + haltA, to - haltB, from + 20, to - 20, ...(wide ? [from + 3, to - 3, ...median.flatMap((v) => [v[0] - 3, ...v, v[1] + 3])] : []), ...mouths.flatMap((v, i) => [...v, i ? (mouths[i - 1][1] + v[0]) / 2 : v[0] - 20]), (mouths[mouths.length - 1]?.[1] ?? 0) + 20].filter((s) => s >= from && s <= to); for (const v of P) if (v.s > from && v.s < to) stops.push(v.s); stops.sort((a, b) => a - b); const S = stops.filter((s, i) => !i || s - stops[i - 1] > 0.02);
    const prof: [number, number][] = [[-r.half - 0.6, 1], [-r.half, 0], [r.half, 0], [r.half + 0.6, 1]], row = (c: ReturnType<typeof cell>, v: (typeof P)[number], a: number, b: number) => { const g = wall(v.x, v.y, v.h), end = a + b < 2 * mid ? (haltA < 99 ? Math.min(-1, -1 - v.s + from + haltA) : -99) : haltB < 99 ? Math.max(1, 1 + to - haltB - v.s) : 99; for (const [o, down] of prof) { c.p.push(v.x + v.nx * o, v.h - down * g, -(v.y + v.ny * o)); c.r.push(o, v.s, r.half, out); c.j.push(calm(v.s), green(v.s, a, b), end); } };
    for (let i = 1; i < S.length; i++) { const a = at(S[i - 1]), b = at(S[i]), c = cell(b.x, b.y), base = c.p.length / 3; row(c, a, S[i - 1], S[i]); row(c, b, S[i - 1], S[i]); for (let k = base; k < base + 3; k++) c.ix.push(k, k + 1, k + 4, k + 1, k + 5, k + 4); }
    // Along each road from its own start, as the map has it.
    for (const part of r.parts) { const R = roads[part.road], m = R.p.length / 2; let len = 0; for (let i = 1; i < m; i++) len += Math.hypot(R.p[2 * i] - R.p[2 * i - 2], R.p[2 * i + 1] - R.p[2 * i - 1]);
      for (let s = 24, i = 0; s < len - 24; s += 10, i++) {
        if (i % 3 === 1 && !wide) continue; const side = i % 3 === 0 ? (wide ? 0 : r.half + 1) : wide && i % 3 === 1 ? 0.01 : -1; /* in the planted middle, or beside the road */ if (side < 0) continue; const d = part.s + (part.back ? len - s : s), v = at(d), k = part.back ? -1 : 1, x = v.x + v.nx * side * k, y = v.y + v.ny * side * k; if (d < from + 2 || d > to - 2 || median.some((g) => d > g[0] - 1.5 && d < g[1] + 1.5) || turning(v.x, v.y, side > 1 ? 1 : 0)) continue;
        if (side > 1 && city && city.kerb(x, y, 2, -1 - q) < 0.4) continue; (i % 3 === 0 ? lamps : palms).push(x, v.h, -y); } }
  });
  // Where roads meet, bend sharply or end, one outline goes round all of them.
  const G = 2.5; for (const { kerbs, box } of X.zones) {
    const c = cell((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), F = kerbs.fill(Math.floor(box[0] / G) * G, Math.floor(box[1] / G) * G, Math.ceil(box[2] / G) * G, Math.ceil(box[3] / G) * G, G, drawing.level === 'full' ? 0.05 : 0.1), high = (x: number, y: number) => { let a = 0, b = 0; for (const h of kerbs.near(x, y)) { const k = 1 / (0.5 + Math.max(0, h.d)) ** 4; a += k * h.h; b += k; } return b ? a / b : 0; };
    const B = new Bed([4, 3], high), P0 = [5, 0, 10.5, 0, 0, -1, 99]; for (const q of F.tar) B.patch(q, UP - 0.015, () => P0); for (const q of F.stone) B.patch(q, UP - 0.02, (x, y) => [7.9 + Math.max(0, Math.min(STONE - 0.08, kerbs.edge(x, y))), 0.675, 10.5, 0, 0, -1, 99]);
    for (const q of F.slab) { const [X0, Y0] = q.rim, h = kerbs.near(X0, Y0).reduce((a, b) => (b.d < a.d ? b : a)), ux = -h.gy, uy = h.gx; B.patch(q, UP - 0.025, (x, y) => [907.9 + (x - X0) * uy - (y - Y0) * ux, (x - X0) * ux + (y - Y0) * uy, 10.5, 0, 0, -1, 99]);
      // The outside goes down to the ground, as along the rest of the road.
      for (const l of [q.rim, ...q.holes]) for (let i = 0; i < l.length; i += 2) { const k = (i + 2) % l.length, ax = l[i], ay = l[i + 1], bx = l[k], by = l[k + 1], mx = (ax + bx) / 2, my = (ay + by) / 2, len = Math.hypot(bx - ax, by - ay); if (len < 0.05 || kerbs.edge(mx, my) < kerbs.wide(mx, my) - 0.12) continue; const nx = ((by - ay) / len) * 0.6, ny = (-(bx - ax) / len) * 0.6, base = c.p.length / 3; for (const [x, y] of [[ax, ay], [bx, by]]) { const z = high(x, y) + UP - 0.025; c.p.push(x, z, -y, x + nx, z - wall(x, y, z), -(y + ny)); for (const o of [908.5, 909]) { c.r.push(o, 0, 10.4, 0); c.j.push(0, -1, 99); } } c.ix.push(base, base + 1, base + 2, base + 1, base + 3, base + 2); } }
    const base = c.p.length / 3; for (const v of B.p) c.p.push(v); for (const v of B.v[0]) c.r.push(v); for (const v of B.v[1]) c.j.push(v); for (const v of B.ix) c.ix.push(base + v);
  }
  for (const c of cells.values()) { if (!c.ix.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(c.r, 4)); g.setAttribute('aJ', new THREE.Float32BufferAttribute(c.j, 3)); g.setIndex(c.ix); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, road); m.receiveShadow = true; meshes.push(m); }
  return { meshes, lamps, palms };
}

/** Whether cars are the modelled ones of cars3d.ts: everywhere but on Light, and not with `?look=old`. */
export const modelled = () => !light() && !old();

/** The cars on the main roads, drawn by a Fleet, or as one batch of plain shapes on Light. */
export class Traffic {
  readonly mesh: THREE.Object3D; readonly fleet: Fleet | null = null; readonly heavy: HeavyFleet | null = null; private plain: THREE.InstancedMesh | null = null; private look: THREE.InstancedBufferAttribute | null = null; private cars: Cars; private most = MOST[drawing.level]; private at = new Float32Array(16);
  private motion = new WeakMap<Car | Loose, { spin: number; speed: number; brake: number }>();
  constructor(w: World, taxis = 0.08) {
    this.cars = new Cars(w.meta.roads ?? [], w.halfX, w.halfY, this.most, SIGHT[drawing.level]); if (modelled()) { this.fleet = new Fleet(this.most, taxis, true); const heavy = new HeavyFleet(32, taxis > 0.3 ? 'empire' : w.meta.look === 'tropic' ? 'flamingo' : 'foghorn'); if (heavy.enabled) { this.heavy = heavy; this.fleet.group.add(...heavy.meshes); } this.mesh = this.fleet.group; return; }
    const g = carGeometry(), m = new THREE.InstancedMesh(g, carMaterial(), this.most); this.look = new THREE.InstancedBufferAttribute(new Float32Array(this.most), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute('aS', this.look); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; this.mesh = this.plain = m;
  }
  /** Every car there is just now, those shoved aside as well. */ get all() { return this.cars.loose.length ? [...this.cars.list, ...this.cars.loose] : this.cars.list; }
  aside(c: object, to: [number, number] | null) { this.cars.aside(c, to); }
  private shining = lamplit();
  /** How far off the next car is in the light of this one, bumper to bumper. */
  private room(c: Car | Loose, list: readonly (Car | Loose)[]): number {
    let near = 1e9; for (const o of list) { const x = o.x - c.x, y = o.y - c.y; if (o === c || Math.abs(x) > 48 || Math.abs(y) > 48) continue; const on = x * c.dx + y * c.dy; if (on > 1 && on < near && Math.abs(x * c.dy - y * c.dx) < 1.5) near = on; } return near - 4.7;
  }
  /** `down` tells whether an opening span is shut, by its place on the map's list, `block` is anything big out on the road and `others` are more of the same. Returns how hard that hit a car, in m/s. */
  update(dt: number, x: number, y: number, down: (gate: number) => boolean, block: Block | null = null, others: readonly Block[] = []): number {
    if (!this.cars.lanes.length) return 0; this.cars.block = block; this.cars.others = others; const hard = this.cars.step(dt, x, y, down), list = this.all, n = Math.min(list.length, this.most); this.fleet?.start(x, y); this.heavy?.start(x, y);
    for (let i = 0; i < n; i++) {
      const c = list[i], m = this.plain ? this.plain.instanceMatrix.array : this.at, a = this.plain ? i * 16 : 0, f = Math.hypot(c.dx, c.dy) || 1; m[a] = -c.dy / f; m[a + 1] = 0; m[a + 2] = -c.dx / f; m[a + 3] = 0; m[a + 4] = -c.dh * c.dx / f; m[a + 5] = f; m[a + 6] = c.dh * c.dy / f; m[a + 7] = 0; m[a + 8] = c.dx; m[a + 9] = c.dh; m[a + 10] = -c.dy; m[a + 11] = 0; m[a + 12] = c.x; m[a + 13] = c.h + 0.14; m[a + 14] = -c.y; m[a + 15] = 1;
      if (this.look) { this.look.setX(i, c.look); continue; }
      // Wheels turn with the road, and the brake lamps come on as it slows.
      const speed = 'v' in c ? c.v : c.vx * c.dx + c.vy * c.dy; let s = this.motion.get(c); if (!s) this.motion.set(c, (s = { spin: 0, speed, brake: 0 })); s.spin = (s.spin + (dt * speed) / 0.345) % (Math.PI * 2); s.brake = speed < 0.35 || speed < s.speed - dt * 0.8 ? 1 : Math.max(0, s.brake - dt * 4); s.speed = speed; if (this.shining && beams.near(c.x, c.y)) beams.car(c, s.brake, this.room(c, list)); if (this.heavy?.add(m, 0, c.look, Math.max(0, speed))) continue; this.fleet!.add(m, 0, c.look, s.spin, s.brake, Math.max(0, speed));
    }
    this.fleet?.finish(); this.heavy?.finish(); if (this.plain) { this.plain.count = n; this.plain.instanceMatrix.needsUpdate = this.look!.needsUpdate = true; } return hard;
  }
}
export function roadMaterial() {
  const fresh = next() && !light();
  const mat = air(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'road', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; attribute vec3 aJ; varying vec4 vR; varying vec3 vJ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aR; vJ = aJ;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR; varying vec3 vJ;' + PAINT).replace('#include <map_fragment>', `
      float u = abs(vR.x), fw = max(fwidth(vR.x), 0.02), n = texture2D(uNoise, vWp.xz / 6.0).g, m = texture2D(uNoise, vWp.xz / 61.0).r, dash = step(0.62, fract(vR.y / 12.0)); vec3 c = tarmacOf(n, m);
      #define LINE(p, wd) clamp((wd - abs(u - p)) / fw + 0.5, 0.0, 1.0) * min(1.0, wd * 2.0 / fw)
      // vR: across, along, half the width, and how far out the outermost lane runs (0 where roads meet). The limits stay clear of any width or lane there is, or rounding makes the paint flicker.
      float wide = step(7.3, vR.w), four = step(4.0, vR.w), mid = step(7.5, vR.z), lane = wide > 0.5 ? 6.2 : vR.w > 6.4 ? 5.0 : 4.3, edge = max(vR.z - mix(0.85, 2.6, mid), min(vR.w + 1.5, vR.z - 0.3));
      // vJ: metres to the nearest junction, metres to where the grass in the middle ends (below 0 where there is none), and 1 or -1 plus the metres to the stop line at either end.
      float fs = max(fwidth(vR.y), 0.02), nose = clamp(vJ.y, 0.0, 2.6), tip = sqrt(max(0.0, 6.76 - (2.6 - nose) * (2.6 - nose))) * step(0.0, vJ.y), lined = step(0.01, vR.w), ahead = abs(vJ.z) - 1.0;
      float pDash = LINE(lane, 0.08) * dash * four, pEdge = LINE((edge - 0.3), 0.08) * lined, pCenter = LINE(mix(0.15, 1.0, mid), 0.07) * (1.0 - wide) * lined;
      float pStop = clamp((0.24 - abs(ahead - 0.7)) / fs + 0.5, 0.0, 1.0) * min(1.0, 0.48 / fs) * step(0.0, vR.x * vJ.z) * step(wide > 0.5 ? 2.7 : 0.3, u) * step(u, edge - 0.4) * lined;
      float rdPaintM = clamp(max(max(pDash, pEdge), max(pCenter, pStop)), 0.0, 1.0);
      float rdMedM = wide * smoothstep(tip + fw, tip - fw, u) * step(0.01, tip), rdMedG = step(u, tip - 0.9) * step(0.3, fract(vR.y / 24.0)), rdPaveM = step(edge, u);
      c = mix(c, vec3(0.62, 0.61, 0.57), pDash); c = mix(c, vec3(0.62, 0.61, 0.57), pEdge); c = mix(c, vec3(0.66, 0.47, 0.08), pCenter);
      c = mix(c, vec3(0.62, 0.61, 0.57), pStop);
      c = mix(c, mix(vec3(0.27, 0.15, 0.10), vec3(0.075, 0.11, 0.035), rdMedG) * (0.7 + 0.6 * n), rdMedM); if (u > edge) c = slabsOf(uNoise, u - edge, vR.y, fw, fs, n, m); diffuseColor.rgb = c;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * vec3(1.0, 0.60, 0.28) * diffuseColor.rgb * (0.22 + 1.25 * mix(0.375, pow(0.5 + 0.5 * cos(vR.y * 6.28318 / 30.0), 2.0), smoothstep(0.0, 18.0, vJ.x)));');
    if (!fresh) return;
    // Photographed PBR road & sidewalk surfaces (`tarmac`, `paving`, `concrete`) + boulevard rain wetness & night specular sheen.
    dressRoadShader(s, {
      pave: 'rdPaveM',
      kerbOut: 'u - edge',
      along: 'vR.y',
      laneU: 'u',
      junc: 'vJ.x',
      gutterGap: 'max(edge - u, 0.0)',
      wheelTrack: 'abs(abs(u - (wide > 0.5 ? (u < 6.2 ? 4.4 : 8.0) : four > 0.5 ? (u < lane ? lane * 0.5 : lane + 1.85) : max(edge * 0.5, 1.8))) - 0.77)',
      paintMask: 'rdPaintM',
      fw: 'fw',
      fs: 'fs',
      median: 'rdMedM',
      medianIn: 'max(tip - u, 0.0)',
      medianGrass: 'rdMedG',
    });
    const useMir = mirrors();
    s.uniforms.uRoadRain = roadRain;
    if (useMir) Object.assign(s.uniforms, uMirror);
    s.fragmentShader = `uniform float uRoadRain;\n${useMir ? MIRROR_GLSL : ''}` + s.fragmentShader
      .replace('diffuseColor.rgb = c;', `
        float mrWet = smoothstep(0.002, 0.14, uRoadRain) * (1.0 - rdMedM) * (1.0 - 0.48 * rdPaveM);
        float mrGut = smoothstep(0.0, 0.7, 1.0 - max(edge - u, 0.0));
        float mrPool = smoothstep(0.47, 0.65, 0.50 * m + 0.36 * texture2D(uNoise, vWp.zx / 23.0).g + 0.14 * n + 0.17 * mrGut + 0.08 * roadRut) * roadAsph;
        float mrNight = smoothstep(0.05, 0.35, uNight);
        float mrDamp = smoothstep(0.30, 0.78, 0.52 * m + 0.34 * n + 0.14 * texture2D(uNoise, vWp.zx / 13.0).g);
        float mrTrack = clamp(0.55 * roadRut + 0.35 * mrDamp + 0.25 * mrPool, 0.0, 1.0);
        c *= 1.0 - mrWet * (0.28 + 0.28 * mrPool);
        c *= 1.0 - mrNight * (1.0 - mrWet) * roadAsph * (0.06 + 0.09 * mrTrack) * (1.0 - 0.70 * roadPaint);
        diffuseColor.rgb = c;`)
      .replace('#include <metalnessmap_fragment>', `
        float mrNightR = mix(0.54, 0.26, mrTrack);
        float mrPaveNightR = mix(0.76, 0.56, mrDamp);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(mrPaveNightR, mrNightR, roadAsph)), mrNight * (1.0 - mrWet) * (1.0 - rdMedM) * 0.75);
        roughnessFactor = mix(roughnessFactor, mix(min(roughnessFactor, 0.46), 0.095, mrPool), mrWet);
        #include <metalnessmap_fragment>`)
      .replace('#include <clearcoat_normal_fragment_begin>', `
        if (mrWet * mrPool > 0.005) {
          normal = normalize(mix(normal, roadFlatN, mrWet * mrPool * 0.85));
        }
        #include <clearcoat_normal_fragment_begin>`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${useMir ? '\n        reflectedLight.indirectSpecular *= 1.0 - mrMirK;' : ''}`)
      .replace('totalEmissiveRadiance += STREETLIT', `
        ${useMir ? `
        float mrMirK = 0.0; vec3 mrDx = dFdx(vWp), mrDy = dFdy(vWp);
        if (mrWet > 0.005 && distance(cameraPosition, vWp) < 140.0) {
          vec2 mrBump = (texture2D(uNoise, vWp.xz * 0.8).rg - 0.5) * mix(0.055, 0.010, mrPool) + roadN.xz * mix(0.035, 0.006, mrPool);
          vec4 mrSeen = vec4(0.0); float mrBlur = mix(0.10, 0.018, mrPool);
          for (int i = 0; i < 4; i++) {
            vec2 o = vec2(i == 0 ? -0.375 : i == 1 ? 0.125 : i == 2 ? 0.375 : -0.125, float(i) * 0.25 - 0.375);
            vec3 fromM = vWp + mrDx * o.x + mrDy * o.y;
            vec3 rayM = reflect(normalize(fromM - cameraPosition), normalize(vec3(mrBump.x + o.x * mrBlur * 0.5, 1.0, mrBump.y + o.y * mrBlur)));
            rayM.y = max(rayM.y, 0.01);
            vec4 q = mirrored(fromM + vec3(0.0, 0.03, 0.0), rayM, mrBlur);
            mrSeen += vec4(q.rgb * q.w, q.w) * 0.25;
          }
          float mrEdge = pow(1.0 - clamp(-normalize(vWp - cameraPosition).y, 0.0, 1.0), 4.0);
          mrMirK = mrSeen.w * mrWet;
          totalEmissiveRadiance += mrSeen.rgb * mrWet * (0.03 + 0.85 * mrEdge) * mix(0.42, 0.95, mrPool);
        }` : 'const float mrMirK = 0.0;'}
        if (mrNight * (1.0 - mrWet) > 0.005 && rdMedM < 0.5) {
          float mrCamD = distance(cameraPosition, vWp);
          if (mrCamD < 120.0) {
            vec3 mrEye = normalize(vWp - cameraPosition);
            float mrSkim = pow(1.0 - clamp(-mrEye.y, 0.0, 1.0), 3.4);
            float mrFade = 1.0 - smoothstep(55.0, 120.0, mrCamD);
            float mrWave = pow(0.5 + 0.5 * cos(vR.y * 6.28318 / 30.0 + (n - 0.5) * 0.7), 2.5);
            float mrPoolL = mix(0.375, mrWave, smoothstep(0.0, 18.0, vJ.x));
            vec3 mrLamp = vec3(1.0, 0.64, 0.28) * (0.016 + 0.052 * mrPoolL) * (0.35 + 0.65 * mrTrack);
            vec3 mrSky = mix(vec3(0.014, 0.020, 0.036), vec3(0.032, 0.042, 0.068), mrSkim) * (0.30 + 0.70 * mrTrack);
            totalEmissiveRadiance += (mrLamp + mrSky) * mrSkim * mrNight * (1.0 - mrWet) * mix(0.28, 1.0, roadAsph) * mrFade;
          }
        }
        totalEmissiveRadiance += STREETLIT`);
  });
  if (fresh) {
    const baseKey = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => `${baseKey}|road-pbr`;
  }
  return mat;
}
/** A car seen from the water: body, glasshouse, lamps. aK: 0 paint, 1 glass, 2 headlamp, 3 tail lamp, 4 tyre. Faces +z. */
function carGeometry(): THREE.BufferGeometry {
  const part = (g: THREE.BufferGeometry, k: number) => { g.deleteAttribute('uv'); g.setAttribute('aK', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; }, B = (w: number, h: number, l: number, y: number, z: number, x = 0) => new THREE.BoxGeometry(w, h, l).translate(x, y, z), cab = new THREE.CylinderGeometry(0.88, 1.28, 0.62, 4, 1).rotateY(Math.PI / 4).scale(0.88, 1, 1.5).translate(0, 1.18, -0.25);
  if (light()) return mergeGeometries([part(B(1.8, 0.75, 4.5, 0.58, 0), 0), part(cab, 1), part(B(1.6, 0.16, 0.06, 0.68, 2.26), 2), part(B(1.6, 0.14, 0.06, 0.74, -2.26), 3)])!;
  return mergeGeometries([part(B(1.8, 0.62, 4.5, 0.60, 0), 0), part(cab, 1), part(B(1.2, 0.05, 1.7, 1.50, -0.25), 0), part(B(1.6, 0.16, 0.06, 0.68, 2.26), 2), part(B(1.6, 0.14, 0.06, 0.74, -2.26), 3), part(B(1.84, 0.5, 0.62, 0.30, 1.4), 4), part(B(1.84, 0.5, 0.62, 0.30, -1.4), 4)])!;
}
export function carMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }), 'car', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS, aK; varying float vK; varying vec3 vPaint; float ch(float n) { return fract(sin(n * 12.9898) * 43758.5453); }')
      .replace('#include <begin_vertex>', `float r1 = ch(aS * 91.7), r2 = ch(aS * 57.3 + 0.37), van = step(0.86, r2); vec3 transformed = position * vec3(1.0 + 0.1 * van, 1.0 + (0.75 + 0.35 * r1) * van * step(0.7, position.y), 1.0 + 0.14 * van); vK = aK; if (van > 0.5 && aK > 0.5 && aK < 1.5) vK = 0.0;
        vPaint = r2 < 0.26 ? vec3(0.62) : r2 < 0.44 ? vec3(0.035) : r2 < 0.60 ? vec3(0.27, 0.28, 0.29) : r2 < 0.70 ? vec3(0.34, 0.03, 0.03) : r2 < 0.80 ? vec3(0.04, 0.10, 0.26) : r2 < 0.86 ? vec3(0.62, 0.42, 0.05) : vec3(0.60, 0.60, 0.57);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK; varying vec3 vPaint;').replace('#include <color_fragment>', 'diffuseColor.rgb = vK < 0.5 ? vPaint : vK < 1.5 ? vec3(0.03, 0.035, 0.04) : vK < 2.5 ? vec3(0.8) : vK < 3.5 ? vec3(0.35, 0.02, 0.02) : vec3(0.02);')
      .replace('#include <emissivemap_fragment>', 'if (vK > 1.5 && vK < 3.5) totalEmissiveRadiance += (vK < 2.5 ? vec3(1.0, 0.92, 0.76) * 9.0 : vec3(1.0, 0.04, 0.02) * 4.5) * (0.04 + uNight);'); });
}
