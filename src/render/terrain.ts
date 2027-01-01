import * as THREE from 'three';
import { World } from '../sim/world.ts';
import type { Seg, Structure } from '../sim/world.ts';
import type { Theme } from './theme.ts';
import type { Level as Detail } from './level.ts';
import { next } from './look.ts';

const T = 64; // cells per tile side
const LODS = [1, 2, 4, 8, 16], verts = (lod: number) => (T / lod + 1) * (T / lod + 5);
const MAX_LOD_CAPS = [16, 64, 288, 1280] as const;
const MAX_LOD_CAPS_NEXT = [48, 144, 480, 1440] as const;

/** Pre-sizes per-LOD BatchedMesh slot capacities for the world's land tiles and tile footprint, preventing mid-cruise reallocations and 16->32-bit index buffer promotions on 51 km maps like Great Leaks. */
export function terrainCapacities(landTiles: number, tileW: number, tileH: number, wide = false): [number, number, number, number] {
  const area = Math.max(1, tileW * tileH);
  const clampCap = (want: number, min: number, max: number) => Math.max(1, Math.min(Math.max(1, landTiles), Math.max(min, Math.min(max, want))));
  if (wide) {
    return [
      clampCap(Math.ceil((Math.PI * 2000 * 2000) / area) + 6, 24, MAX_LOD_CAPS_NEXT[0]),
      clampCap(Math.ceil((Math.PI * (4100 * 4100 - 1300 * 1300)) / area) + 12, 64, MAX_LOD_CAPS_NEXT[1]),
      clampCap(Math.ceil((Math.PI * (8200 * 8200 - 3200 * 3200)) / area) + 20, 192, MAX_LOD_CAPS_NEXT[2]),
      clampCap(Math.ceil((Math.PI * (16600 * 16600 - 7000 * 7000)) / area) + 32, 192, MAX_LOD_CAPS_NEXT[3]),
    ];
  }
  return [
    clampCap(Math.ceil((Math.PI * 1300 * 1300) / area) + 4, 12, MAX_LOD_CAPS[0]),
    clampCap(Math.ceil((Math.PI * (2900 * 2900 - 800 * 800)) / area) + 8, 48, MAX_LOD_CAPS[1]),
    clampCap(Math.ceil((Math.PI * (6800 * 6800 - 2200 * 2200)) / area) + 16, 128, MAX_LOD_CAPS[2]),
    clampCap(Math.ceil((Math.PI * (16600 * 16600 - 5800 * 5800)) / area) + 32, 128, MAX_LOD_CAPS[3]),
  ];
}
/** Every tile of one level has the same outline, so they share an index list. Skirts hide the cracks between neighbouring levels. */
const outline = (lod: number) => {
  const n = T / lod, m = n + 1, idx: number[] = []; let v = m * m;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const a = r * m + c; idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
  for (const [top, flip] of [[(k: number) => k, 1], [(k: number) => n * m + k, 0], [(k: number) => k * m, 0], [(k: number) => k * m + n, 1]] as [(k: number) => number, number][]) for (let k = 0; k <= n; k++, v++) if (k) { const p = v - 1, pt = top(k - 1), t = top(k); if (flip) idx.push(pt, p, t, t, p, v); else idx.push(pt, t, p, t, v, p); }
  return idx;
}, INDEX = new Map(LODS.map((lod) => [lod, outline(lod)]));
/** How far off, in metres, each level of detail gives way to the next: 2, 4, 8 and 16 cells to a step. */
const STEPS: Record<Detail, readonly number[]> = { full: [900, 2400, 6000, 9500], balanced: [700, 1900, 4600, 7000], light: [0, 600, 1900, 4600] };
const STEPS_FULL_NEXT: readonly number[] = [1450, 3400, 7200, 11000];
/** One draw call for all tiles of one level of detail; slots are reused as tiles come and go. */
interface Level { batch: THREE.BatchedMesh; free: number[]; used: number; cap: number; scratch: THREE.BufferGeometry }

/** Land tiles built on demand at a level of detail that depends on distance. */
export class Terrain {
  readonly group = new THREE.Group(); readonly mat: THREE.Material;
  private w: World; private has: Uint8Array; private nx: number; private ny: number; private live = new Map<number, { lod: number; slot: number }>(); private lo = new THREE.Color(); private hi = new THREE.Color(); private levels: Level[]; private tint: boolean;
  private lastX = NaN; private lastY = NaN; private lastFar = -1; private pending = true;

  private steps: readonly number[];
  constructor(w: World, mat: THREE.Material = new THREE.MeshLambertMaterial({ vertexColors: true }), level: Detail = 'full') {
    const fullNext = level === 'full' && next();
    this.steps = fullNext ? STEPS_FULL_NEXT : STEPS[level];
    this.mat = mat; this.tint = mat.vertexColors; this.w = w; this.nx = Math.floor((w.w - 1) / T); this.ny = Math.floor((w.h - 1) / T); this.has = new Uint8Array(this.nx * this.ny);
    let landTiles = 0;
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) for (let r = 0; r <= T && !this.has[j * this.nx + i]; r++) for (let c = 0; c <= T; c++) if (w.z[(j * T + r) * w.w + i * T + c] > -8) { this.has[j * this.nx + i] = 1; landTiles++; break; }
    const caps: number[] = terrainCapacities(landTiles, T * w.dx, T * w.dy, fullNext); caps.push(caps[3]); if (!this.steps[0]) caps[0] = 1;
    this.levels = LODS.map((lod, l) => {
      const cap = caps[l], n = verts(lod), g = new THREE.BufferGeometry(), batch = new THREE.BatchedMesh(cap, cap * n, cap * INDEX.get(lod)!.length, mat); batch.frustumCulled = false; /* each tile is culled by itself */ batch.sortObjects = false; this.group.add(batch);
      for (const k of this.tint ? ['position', 'normal', 'color'] : ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(INDEX.get(lod)!); return { batch, free: [], used: 0, cap, scratch: g };
    });
  }
  theme(t: Theme) { this.lo.set(t.land2); this.hi.set(t.land); for (const k of [...this.live.keys()]) this.drop(k); for (const l of this.levels) l.batch.visible = false; this.pending = true; this.lastX = NaN; }
  private drop(k: number) { const o = this.live.get(k)!, l = this.levels[LODS.indexOf(o.lod)]; l.batch.setVisibleAt(o.slot, false); l.free.push(o.slot); this.live.delete(k); }

  update(x: number, y: number, budget = 3, far = 5600) {
    if (!this.pending && far === this.lastFar && Math.hypot(x - this.lastX, y - this.lastY) < 20) return 0;
    const w = this.w, ci = (x + w.halfX) / w.dx / T, cj = (w.halfY - y) / w.dy / T, sx = T * w.dx, sy = T * w.dy; const todo: [number, number, number, number][] = [];
    let dropped = false;
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const k = j * this.nx + i; if (!this.has[k]) continue; const d = Math.hypot((i + 0.5 - ci) * sx, (j + 0.5 - cj) * sy), cur = this.live.get(k);
      if (d > far * 1.1) { if (cur) { this.drop(k); dropped = true; } continue; }
      const [s1, s2, s3, s4] = this.steps, lod = d < s1 ? 1 : d < s2 ? 2 : d < s3 ? 4 : d < s4 ? 8 : 16; if (!cur || (cur.lod !== lod && !(cur.lod < lod && d < 1.12 * (cur.lod === 1 ? s1 + 80 : cur.lod === 2 ? s2 : cur.lod === 4 ? s3 : s4)))) todo.push([d, i, j, lod]);
    }
    if (todo.length > 1) todo.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, lod] of todo.slice(0, budget)) { const k = j * this.nx + i; if (this.live.has(k)) this.drop(k); this.live.set(k, { lod, slot: this.build(i, j, lod) }); }
    if (todo.length || dropped) for (const l of this.levels) l.batch.visible = l.used > l.free.length;
    this.lastX = x; this.lastY = y; this.lastFar = far; this.pending = todo.length > budget;
    return todo.length;
  }
  private build(ti: number, tj: number, lod: number): number {
    const w = this.w, l = this.levels[LODS.indexOf(lod)], g = l.scratch, n = T / lod, W = w.w - 1, H = w.h - 1, Z = w.z, pos = g.attributes.position.array, nor = g.attributes.normal.array, col = g.attributes.color?.array, z = (c: number, r: number) => Z[Math.min(H, Math.max(0, r)) * w.w + Math.min(W, Math.max(0, c))] / 10, { lo, hi } = this; let v = 0;
    const put = (c: number, r: number, drop: number) => {
      const C = ti * T + c, R = tj * T + r, h = z(C, R), gx = (z(C + lod, R) - z(C - lod, R)) / (2 * lod * w.dx), gy = (z(C, R + lod) - z(C, R - lod)) / (2 * lod * w.dy), L = Math.hypot(gx, 1, gy);
      pos[v] = w.cx(C); pos[v + 1] = h - drop; pos[v + 2] = -w.cy(R); nor[v] = -gx / L; nor[v + 1] = 1 / L; nor[v + 2] = -gy / L; if (col) { const k = Math.min(1, 0.35 + h / 60); col[v] = lo.r + (hi.r - lo.r) * k; col[v + 1] = lo.g + (hi.g - lo.g) * k; col[v + 2] = lo.b + (hi.b - lo.b) * k; } v += 3;
    };
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) put(c * lod, r * lod, 0);
    const s = 12 * lod; for (let k = 0; k <= n; k++) put(k * lod, 0, s); for (let k = 0; k <= n; k++) put(k * lod, T, s); for (let k = 0; k <= n; k++) put(0, k * lod, s); for (let k = 0; k <= n; k++) put(T, k * lod, s);
    g.computeBoundingSphere(); const b = l.batch; let slot = l.free.pop();
    if (slot === undefined) { if (l.used === l.cap) { l.cap *= 2; b.setInstanceCount(l.cap); b.setGeometrySize(l.cap * verts(lod), l.cap * INDEX.get(lod)!.length); } slot = b.addInstance(b.addGeometry(g)); l.used++; } else { b.setGeometryAt(slot, g); b.setVisibleAt(slot, true); }
    return slot;
  }
}

/** Packs still geometries that share a material into one draw call; each is still culled by itself. */
export function batch(list: THREE.BufferGeometry[], mat: THREE.Material): THREE.BatchedMesh {
  const b = new THREE.BatchedMesh(Math.max(1, list.length), list.reduce((s, g) => s + g.attributes.position.count, 0), list.reduce((s, g) => s + (g.index?.count ?? 0), 0), mat);
  for (const g of list) { g.computeBoundingSphere(); b.addInstance(b.addGeometry(g)); g.dispose(); } b.frustumCulled = false; b.sortObjects = false; b.matrixAutoUpdate = false; return b;
}

/** Piers, breakwaters and pylons, extruded from their charted outlines and merged by map cell. */
export function buildStructures(w: World, mat: THREE.Material, want: (s: Structure) => boolean = (s) => s.k !== 'lowbridge' /* the road itself is drawn from its span */): THREE.Group {
  const cells = new Map<string, { p: number[]; i: number[] }>(), group = new THREE.Group();
  const cell = (x: number, y: number) => { const k = `${Math.floor(x / 1500)},${Math.floor(y / 1500)}`; let c = cells.get(k); if (!c) cells.set(k, (c = { p: [], i: [] })); return c; };
  const prism = (o: number[][], base: number, top: number) => {
    const c = cell(o[0][0], o[0][1]), v2 = o.map(([x, y]) => new THREE.Vector2(x, y)); if (THREE.ShapeUtils.isClockWise(v2)) v2.reverse();
    let b = c.p.length / 3; for (const p of v2) c.p.push(p.x, top, -p.y);
    for (const f of THREE.ShapeUtils.triangulateShape(v2, [])) c.i.push(b + f[0], b + f[1], b + f[2]);
    for (let k = 0; k < v2.length; k++) { const p = v2[k], q = v2[(k + 1) % v2.length]; b = c.p.length / 3; c.p.push(p.x, base, -p.y, q.x, base, -q.y, q.x, top, -q.y, p.x, top, -p.y); c.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  };
  const bar = (g: Seg, h: number) => { const L = Math.hypot(g.bx - g.ax, g.by - g.ay) || 1, tx = (g.bx - g.ax) / L, ty = (g.by - g.ay) / L, r = g.r, e = r * 0.7; prism([[g.ax - tx * e + ty * r, g.ay - ty * e - tx * r], [g.bx + tx * e + ty * r, g.by + ty * e - tx * r], [g.bx + tx * e - ty * r, g.by + ty * e + tx * r], [g.ax - tx * e - ty * r, g.ay - ty * e + tx * r]], h > 1 ? h - 1.1 : -2, h); };
  const filled = new Set<Structure>();
  for (const g of w.segs) {
    const s = g.s; if (s.k === 'hulk' /* cutter.ts draws her */ || !want(s)) continue;
    if (s.c && s.k !== 'ruin') { if (filled.has(s)) continue; filled.add(s); const o: number[][] = []; for (let k = 0; k < s.p.length; k += 2) o.push([s.p[k], s.p[k + 1]]); prism(o, -2, s.h); } else bar(g, s.h);
  }
  const parts: THREE.BufferGeometry[] = []; for (const c of cells.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setIndex(c.i); const flat = g.toNonIndexed(); flat.computeVertexNormals(); g.dispose(); parts.push(flat); }
  group.add(batch(parts, mat)); return group;
}

export function buildBridges(
  w: World,
  plain: THREE.Material,
  bold: THREE.Material,
  plainLine?: THREE.LineBasicMaterial,
  boldLine?: THREE.LineBasicMaterial,
): THREE.Group {
  const G = new THREE.Group();
  const plainGeos: THREE.BufferGeometry[] = [], boldGeos: THREE.BufferGeometry[] = [];
  const plainLines: number[] = [], boldLines: number[] = [];
  const tmp = new THREE.Object3D();
  const addBox = (geos: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, wd: number, ht: number) => {
    const len = a.distanceTo(b); if (len < 1e-4) return;
    const g = new THREE.BoxGeometry(wd, ht, len);
    tmp.position.copy(a).add(b).multiplyScalar(0.5);
    tmp.lookAt(b);
    tmp.updateMatrix();
    g.applyMatrix4(tmp.matrix);
    geos.push(g);
  };
  const V = (x: number, y: number, h: number) => new THREE.Vector3(x, h, -y);
  for (const br of w.meta.bridges) {
    const isPlain = br.k === 'harp';
    const geos = isPlain ? plainGeos : boldGeos;
    const line = isPlain ? plainLines : boldLines;
    const d = br.deck, height = (x: number, y: number) => { let best = 60, bd = 1e9; for (const p of d) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < bd) { bd = q; best = p[2]; } } return best; };
    for (let i = 1; i < d.length; i++) addBox(geos, V(d[i - 1][0], d[i - 1][1], d[i - 1][2]), V(d[i][0], d[i][1], d[i][2]), br.w, 6);
    const dir = (i: number) => { const t = br.towers, a = t[Math.max(0, i - 1)], b = t[Math.min(t.length - 1, i + 1)], q = a === b ? [d.at(-1)![0] - d[0][0], d.at(-1)![1] - d[0][1]] : [b[0] - a[0], b[1] - a[1]], L = Math.hypot(q[0], q[1]) || 1; return [q[0] / L, q[1] / L]; };
    br.towers.forEach(([x, y, h], i) => {
      const [tx, ty] = dir(i), o = br.w / 2 + 2;
      for (const s of [1, -1]) addBox(geos, V(x + ty * o * s, y - tx * o * s, 0), V(x + ty * o * s, y - tx * o * s, h), 9, 7);
      for (const f of [0.55, 0.72, 0.87, 0.985]) addBox(geos, V(x + ty * o, y - tx * o, h * f), V(x - ty * o, y + tx * o, h * f), 6, 8);
    });
    // Main cables: a parabola between towers, straight runs to the shore ends.
    const pts: number[][] = [d[0], ...br.towers, d.at(-1)!];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, [tx, ty] = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = 26, mid = i > 1 && i < pts.length - 1, sag = mid ? (a[2] + b[2]) / 2 - height((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - 9 : 0, o = br.w / 2 + 1;
      for (const s of [1, -1]) { let prev: THREE.Vector3 | null = null; for (let k = 0; k <= n; k++) { const u = k / n, x = a[0] + (b[0] - a[0]) * u + ty * o * s, y = a[1] + (b[1] - a[1]) * u - tx * o * s, h = a[2] + (b[2] - a[2]) * u - sag * 4 * u * (1 - u), p = V(x, y, h); if (prev) addBox(geos, prev, p, 1.6, 1.6); prev = p; const dk = height(x, y); if (h > dk + 3) line.push(p.x, p.y, p.z, p.x, dk, p.z); } }
    }
  }
  const pLine = plainLine ?? new THREE.LineBasicMaterial({ color: (plain as THREE.MeshLambertMaterial).color, transparent: true, opacity: 0.55 });
  const bLine = boldLine ?? new THREE.LineBasicMaterial({ color: (bold as THREE.MeshLambertMaterial).color, transparent: true, opacity: 0.55 });
  if (plainGeos.length) G.add(batch(plainGeos, plain));
  if (boldGeos.length) G.add(batch(boldGeos, bold));
  if (plainLines.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(plainLines, 3)); G.add(new THREE.LineSegments(lg, pLine)); }
  if (boldLines.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(boldLines, 3)); G.add(new THREE.LineSegments(lg, bLine)); }
  G.userData.hangers = { plain: pLine, bold: bLine };
  return G;
}
