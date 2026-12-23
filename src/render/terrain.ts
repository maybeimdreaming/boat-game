import * as THREE from 'three';
import { World } from '../sim/world.ts';
import type { Seg, Structure } from '../sim/world.ts';
import type { Theme } from './theme.ts';

const T = 64; // cells per tile side
/** Land tiles built on demand at a level of detail that depends on distance. */
export class Terrain {
  readonly group = new THREE.Group(); readonly mat: THREE.Material;
  private w: World; private has: Uint8Array; private nx: number; private ny: number; private live = new Map<number, { lod: number; mesh: THREE.Mesh }>(); private lo = new THREE.Color(); private hi = new THREE.Color();

  constructor(w: World, mat: THREE.Material = new THREE.MeshLambertMaterial({ vertexColors: true })) {
    this.mat = mat; this.w = w; this.nx = Math.floor((w.w - 1) / T); this.ny = Math.floor((w.h - 1) / T); this.has = new Uint8Array(this.nx * this.ny);
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) for (let r = 0; r <= T && !this.has[j * this.nx + i]; r++) for (let c = 0; c <= T; c++) if (w.z[(j * T + r) * w.w + i * T + c] > -8) { this.has[j * this.nx + i] = 1; break; }
  }
  theme(t: Theme) { this.lo.set(t.land2); this.hi.set(t.land); for (const v of this.live.values()) { this.group.remove(v.mesh); v.mesh.geometry.dispose(); } this.live.clear(); }

  update(x: number, y: number, budget = 3, far = 5600) {
    const w = this.w, ci = (x + w.halfX) / w.dx / T, cj = (w.halfY - y) / w.dy / T, size = T * 10; const todo: [number, number, number, number][] = [];
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const k = j * this.nx + i; if (!this.has[k]) continue; const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) * size, cur = this.live.get(k);
      if (d > far * 1.1) { if (cur) { this.group.remove(cur.mesh); cur.mesh.geometry.dispose(); this.live.delete(k); } continue; }
      const lod = d < 900 ? 1 : d < 2400 ? 2 : d < 6000 ? 4 : 8; if (!cur || (cur.lod !== lod && !(cur.lod < lod && d < (cur.lod === 1 ? 1100 : cur.lod === 2 ? 2700 : 6600)))) todo.push([d, i, j, lod]);
    }
    todo.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, lod] of todo.slice(0, budget)) { const k = j * this.nx + i, old = this.live.get(k); if (old) { this.group.remove(old.mesh); old.mesh.geometry.dispose(); } const mesh = this.build(i, j, lod); this.live.set(k, { lod, mesh }); this.group.add(mesh); }
    return todo.length;
  }
  private build(ti: number, tj: number, lod: number): THREE.Mesh {
    const w = this.w, n = T / lod, m = n + 1, pos = new Float32Array((m * m + 4 * m) * 3), col = new Float32Array(pos.length), nor = new Float32Array(pos.length), idx: number[] = [], z = (c: number, r: number) => w.z[Math.min(w.h - 1, Math.max(0, r)) * w.w + Math.min(w.w - 1, Math.max(0, c))] / 10, tmp = new THREE.Color(); let v = 0;
    const put = (c: number, r: number, drop: number) => {
      const C = ti * T + c, R = tj * T + r, h = z(C, R), gx = (z(C + lod, R) - z(C - lod, R)) / (2 * lod * w.dx), gy = (z(C, R + lod) - z(C, R - lod)) / (2 * lod * w.dy), L = Math.hypot(gx, 1, gy);
      pos.set([w.cx(C), h - drop, -w.cy(R)], v * 3); nor.set([-gx / L, 1 / L, -gy / L], v * 3); tmp.copy(this.lo).lerp(this.hi, Math.min(1, 0.35 + h / 60)); col.set([tmp.r, tmp.g, tmp.b], v * 3); return v++;
    };
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) put(c * lod, r * lod, 0);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const a = r * m + c; idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
    // Skirts hide the cracks between neighbouring levels of detail.
    const edge = (f: (k: number) => [number, number, number], flip: boolean) => { let p = -1, pt = -1; for (let k = 0; k <= n; k++) { const [c, r, top] = f(k), b = put(c, r, 12 * lod); if (k) flip ? idx.push(pt, p, top, top, p, b) : idx.push(pt, top, p, top, b, p); p = b; pt = top; } };
    edge((k) => [k * lod, 0, k], true); edge((k) => [k * lod, T, n * m + k], false); edge((k) => [0, k * lod, k * m], false); edge((k) => [T, k * lod, k * m + n], true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere();
    return new THREE.Mesh(g, this.mat);
  }
}

/** Piers, breakwaters and pylons, extruded from their charted outlines and merged by map cell. */
export function buildStructures(w: World, mat: THREE.Material): THREE.Group {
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
    const s = g.s;
    if (s.c && s.k !== 'ruin') { if (filled.has(s)) continue; filled.add(s); const o: number[][] = []; for (let k = 0; k < s.p.length; k += 2) o.push([s.p[k], s.p[k + 1]]); prism(o, -2, s.h); } else bar(g, s.h);
  }
  for (const c of cells.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setIndex(c.i); const flat = g.toNonIndexed(); flat.computeVertexNormals(); g.dispose(); group.add(new THREE.Mesh(flat, mat)); }
  return group;
}

export function buildBridges(w: World, plain: THREE.Material, gate: THREE.Material): THREE.Group {
  const G = new THREE.Group(), box = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, wd: number, ht: number) => { const q = new THREE.Mesh(new THREE.BoxGeometry(wd, ht, a.distanceTo(b)), m); q.position.copy(a).add(b).multiplyScalar(0.5); q.lookAt(b); G.add(q); };
  const V = (x: number, y: number, h: number) => new THREE.Vector3(x, h, -y);
  for (const br of w.meta.bridges) {
    const m = br.n.startsWith('Golden') ? gate : plain, d = br.deck, height = (x: number, y: number) => { let best = 60, bd = 1e9; for (const p of d) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < bd) { bd = q; best = p[2]; } } return best; };
    for (let i = 1; i < d.length; i++) box(m, V(d[i - 1][0], d[i - 1][1], d[i - 1][2]), V(d[i][0], d[i][1], d[i][2]), br.w, 6);
    const dir = (i: number) => { const t = br.towers, a = t[Math.max(0, i - 1)], b = t[Math.min(t.length - 1, i + 1)], q = a === b ? [d.at(-1)![0] - d[0][0], d.at(-1)![1] - d[0][1]] : [b[0] - a[0], b[1] - a[1]], L = Math.hypot(q[0], q[1]); return [q[0] / L, q[1] / L]; };
    br.towers.forEach(([x, y, h], i) => {
      const [tx, ty] = dir(i), o = br.w / 2 + 2;
      for (const s of [1, -1]) box(m, V(x + ty * o * s, y - tx * o * s, 0), V(x + ty * o * s, y - tx * o * s, h), 9, 7);
      for (const f of [0.55, 0.72, 0.87, 0.985]) box(m, V(x + ty * o, y - tx * o, h * f), V(x - ty * o, y + tx * o, h * f), 6, 8);
    });
    // Main cables: a parabola between towers, straight runs to the shore ends.
    const pts: number[][] = [d[0], ...br.towers, d.at(-1)!], line: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], [tx, ty] = [(b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]), (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1])], n = 26, mid = i > 1 && i < pts.length - 1, sag = mid ? (a[2] + b[2]) / 2 - height((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - 9 : 0, o = br.w / 2 + 1;
      for (const s of [1, -1]) { let prev: THREE.Vector3 | null = null; for (let k = 0; k <= n; k++) { const u = k / n, x = a[0] + (b[0] - a[0]) * u + ty * o * s, y = a[1] + (b[1] - a[1]) * u - tx * o * s, h = a[2] + (b[2] - a[2]) * u - sag * 4 * u * (1 - u), p = V(x, y, h); if (prev) box(m, prev, p, 1.6, 1.6); prev = p; const dk = height(x, y); if (h > dk + 3 && k % 1 === 0) line.push(p.x, p.y, p.z, p.x, dk, p.z); } }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); G.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: (m as THREE.MeshLambertMaterial).color, transparent: true, opacity: 0.55 })));
  }
  return G;
}
