// The water's edge: sea walls and promenades where the city meets the bay, boulders along rocky shores.
// Everything stands on or behind the zero contour, so nothing here reaches into water a boat can use.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import type { CityData } from './land.ts';

export interface Edge { ax: number; ay: number; bx: number; by: number; anx: number; any: number; bnx: number; bny: number; kind: 0 | 1 | 2; s: number; run: number } // kind: 0 sand, 1 rock, 2 sea wall; n points inland; s: metres along shoreline number `run`
/** Traces the shoreline through the height grid (marching squares), with normals shared between neighbours. */
export function trace(w: World, c: CityData, mask: Uint8Array): Edge[] {
  const W = w.w, H = w.h, z = w.z, L = 0.5, nx = new Map<number, [number, number]>(), segs: [number, number, number, number, number, number, number][] = [], X = (q: number) => (q + 0.5) * w.dx - w.halfX, Y = (r: number) => w.halfY - (r + 0.5) * w.dy;
  const pt = [0, 0], cut = (i: number, r: number, q: number, e: number) => { let k: number; if (e === 0 || e === 2) { const j = e ? i + W : i, a = z[j], b = z[j + 1]; pt[0] = X(q + (L - a) / (b - a)); pt[1] = Y(e ? r + 1 : r); k = j * 2; } else { const j = e === 1 ? i + 1 : i, a = z[j], b = z[j + W]; pt[0] = X(e === 1 ? q + 1 : q); pt[1] = Y(r + (L - a) / (b - a)); k = j * 2 + 1; } return k; };
  for (let r = 1; r < H - 2; r++) for (let q = 1, i = r * W + 1, p = (z[i] > 0 ? 1 : 0) | (z[i + W] > 0 ? 8 : 0); q < W - 2; q++, i++) {
    const m = p | (z[i + 1] > 0 ? 2 : 0) | (z[i + W + 1] > 0 ? 4 : 0); p = ((m & 2) >> 1) | ((m & 4) << 1); if (m === 0 || m === 15) continue;
    for (const [e0, e1] of CASES[m]) { const k0 = cut(i, r, q, e0), x0 = pt[0], y0 = pt[1], k1 = cut(i, r, q, e1), x1 = pt[0], y1 = pt[1], l = Math.hypot(x1 - x0, y1 - y0); if (l < 0.05) continue; let px = -(y1 - y0) / l, py = (x1 - x0) / l; if (w.height((x0 + x1) / 2 + px * 2, (y0 + y1) / 2 + py * 2) < w.height((x0 + x1) / 2 - px * 2, (y0 + y1) / 2 - py * 2)) { px = -px; py = -py; } for (const k of [k0, k1]) { const n = nx.get(k); if (n) { n[0] += px * l; n[1] += py * l; } else nx.set(k, [px * l, py * l]); } segs.push([x0, y0, x1, y1, k0, k1, 0]); }
  }
  // Round off the stair-steps of the 10 m grid, never moving a point out into water deep enough to float a boat.
  const link = new Map<number, number[]>(); segs.forEach((g, i) => { for (const k of [g[4], g[5]]) { const l = link.get(k); if (l) l.push(i); else link.set(k, [i]); } });
  for (let pass = 0; pass < 2; pass++) { const to: [number, number, number][] = []; for (const [k, l] of link) { if (l.length !== 2) continue; const g = segs[l[0]], h = segs[l[1]], ag = g[4] === k, ah = h[4] === k, x = ag ? g[0] : g[2], y = ag ? g[1] : g[3], X1 = x * 0.4 + ((ag ? g[2] : g[0]) + (ah ? h[2] : h[0])) * 0.3, Y1 = y * 0.4 + ((ag ? g[3] : g[1]) + (ah ? h[3] : h[1])) * 0.3; if (w.height(X1, Y1) > -0.8) to.push([k, X1, Y1]); } for (const [k, x, y] of to) for (const i of link.get(k)!) { const g = segs[i]; if (g[4] === k) { g[0] = x; g[1] = y; } else { g[2] = x; g[3] = y; } } }
  const built = (x: number, y: number) => { const q = Math.floor(((x + w.halfX) / (2 * w.halfX)) * c.cw), r = Math.floor(((w.halfY - y) / (2 * w.halfY)) * c.ch), i = r * c.cw + q; return mask[i] ? 1 : c.cover[i] === 5 ? 0.6 : 0; }, out: Edge[] = [];
  // Follow each shoreline end to end, so pavements and lamps are spaced along it.
  const order: [number, number, number][] = []; let run = 0;
  for (let i0 = 0; i0 < segs.length; i0++) { if (segs[i0][6]) continue; let i = i0, d = 0; run++; while (i >= 0) { const g = segs[i]; g[6] = 1; order.push([i, d, run]); d += Math.hypot(g[2] - g[0], g[3] - g[1]); i = -1; for (const j of link.get(g[5])!) if (!segs[j][6]) { const n = segs[j]; if (n[4] !== g[5]) segs[j] = [n[2], n[3], n[0], n[1], n[5], n[4], 0]; i = j; break; } } }
  for (const [i, s0, rn] of order) { const [ax, ay, bx, by, k0, k1] = segs[i];
    const a = nx.get(k0)!, b = nx.get(k1)!, la = Math.hypot(a[0], a[1]) || 1, lb = Math.hypot(b[0], b[1]) || 1, mx = (ax + bx) / 2, my = (ay + by) / 2, ux = a[0] / la + b[0] / lb, uy = a[1] / la + b[1] / lb, u = Math.hypot(ux, uy) || 1; let sum = 0; for (const d of [3, 9, 18, 32]) sum += built(mx + (ux / u) * d, my + (uy / u) * d); const rise = w.height(mx + (ux / u) * 11, my + (uy / u) * 11);
    out.push({ ax, ay, bx, by, anx: a[0] / la, any: a[1] / la, bnx: b[0] / lb, bny: b[1] / lb, kind: sum >= 2 && rise < 7 && rise > 0.5 ? 2 : rise > 1.7 ? 1 : 0, s: s0, run: rn });
  }
  return out;
}
const CASES: [number, number][][] = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]], [[2, 3]], [[0, 2]], [[0, 1], [2, 3]], [[1, 2]], [[3, 1]], [[0, 1]], [[3, 0]], []];

export const WALL = 2.0;
/** Sea walls with a parapet and a paved walk behind, one mesh per map cell, made when the boat first comes near. */
export function seaWalls(w: World, edges: Edge[], cell = 1500): { x: number; y: number; make: () => THREE.Mesh | null }[] {
  const mat = air(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'seawall', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aE; varying vec2 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = aE;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vE;').replace('#include <map_fragment>', `
      vec2 gp = vec2(vWp.x, -vWp.z); float pd = length(vWp - cameraPosition), dn = exp(-pd / 130.0), n = texture2D(uNoise, gp / 11.0 + vWp.y / 9.0).g, m = texture2D(uNoise, gp / 47.0).r; vec3 c;
      if (vE.y < 0.5) { float jo = smoothstep(0.02, 0.05, abs(fract(vE.x / 4.0) - 0.5) * 2.0 - 0.0), run = texture2D(uNoise, vec2(vE.x / 3.1, vWp.y / 26.0)).g; c = mix(vec3(0.30, 0.285, 0.255), vec3(0.42, 0.40, 0.36), m) * (0.62 + 0.62 * run) * mix(1.0, 0.7 + 0.3 * jo, dn); c = mix(c, c * vec3(1.1, 0.78, 0.55), smoothstep(0.60, 0.75, run) * 0.6); c = mix(vec3(0.030, 0.042, 0.022) * (0.7 + 0.9 * n), c, smoothstep(0.35, 1.25, vWp.y + (run - 0.5) * 0.9)); }
      else if (vE.y < 1.5) c = vec3(0.50, 0.475, 0.43) * (0.80 + 0.36 * n);
      else { vec2 q = abs(fract(gp / 1.5) - 0.5); float g = smoothstep(0.44, 0.485, max(q.x, q.y)); c = mix(vec3(0.27, 0.255, 0.235), vec3(0.36, 0.325, 0.28), m) * (0.76 + 0.48 * n) * (1.0 - 0.45 * g * dn); }
      diffuseColor.rgb = c;`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uNight * diffuseColor.rgb * vec3(1.0, 0.62, 0.32) * 0.55 * step(0.5, vE.y) * pow(0.5 + 0.5 * cos(vE.x * 6.28318 / 28.0), 3.0);'); });
  const by = new Map<number, Edge[]>(); for (const g of edges) if (g.kind === 2) { const k = Math.floor((g.ay + w.halfY) / cell) * 100 + Math.floor((g.ax + w.halfX) / cell), l = by.get(k); if (l) l.push(g); else by.set(k, [g]); }
  // Profile from the water inland: [distance, height, part]
  const D = 8.5, T = WALL + 0.55, make = (list: Edge[]) => {
    const p = new Float32Array(list.length * 90), e = new Float32Array(list.length * 60); let o = 0, q = 0;
    for (const g of list) {
      if (w.structDist((g.ax + g.bx) / 2, (g.ay + g.by) / 2, 6) < 0.5) continue; const r0 = g.s, r1 = g.s + Math.hypot(g.bx - g.ax, g.by - g.ay), ha = w.height(g.ax + g.anx * D, g.ay + g.any * D), hb = w.height(g.bx + g.bnx * D, g.by + g.bny * D), ta = Math.max(WALL, ha + 0.12), tb = Math.max(WALL, hb + 0.12);
      const A = (d: number, y: number) => { p[o++] = g.ax + g.anx * d; p[o++] = y; p[o++] = -(g.ay + g.any * d); }, B = (d: number, y: number) => { p[o++] = g.bx + g.bnx * d; p[o++] = y; p[o++] = -(g.by + g.bny * d); };
      const quad = (d0: number, a0: number, b0: number, d1: number, a1: number, b1: number, part: number) => { A(d0, a0); B(d0, b0); B(d1, b1); A(d0, a0); B(d1, b1); A(d1, a1); for (const r of [r0, r1, r1, r0, r1, r0]) { e[q++] = r; e[q++] = part; } };
      quad(0, -1.6, -1.6, 0, T, T, 0); quad(0, T, T, 0.45, T, T, 1); quad(0.45, T, T, 0.45, WALL, WALL, 1); quad(0.45, WALL, WALL, D, ta, tb, 2); quad(D, ta, tb, D + 0.3, Math.min(ta, ha) - 0.6, Math.min(tb, hb) - 0.6, 1);
    }
    if (!o) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.slice(0, o), 3)); g.setAttribute('aE', new THREE.BufferAttribute(e.slice(0, q), 2)); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
  };
  return [...by].map(([k, l]) => ({ x: ((k % 100) + 0.5) * cell - w.halfX, y: (Math.floor(k / 100) + 0.5) * cell - w.halfY, make: () => make(l) }));
}

/** Boulders heaped along steep natural shores. Returns instance matrices by map cell. */
export function boulders(w: World, edges: Edge[], R: () => number, dens: number, cell = 900): Map<number, number[]> {
  const by = new Map<number, number[]>(); for (const g of edges) {
    if (g.kind !== 1) continue; const mx = (g.ax + g.bx) / 2, my = (g.ay + g.by) / 2, k = Math.floor((my + w.halfY) / cell) * 100 + Math.floor((mx + w.halfX) / cell); let e = by.get(k); if (!e) by.set(k, (e = [])); const l = Math.hypot(g.bx - g.ax, g.by - g.ay);
    for (let n = Math.floor((l / 2.1) * dens + R()); n > 0; n--) { const u = R(), v = R(), d = 0.2 + v * v * 6.5, x = g.ax + (g.bx - g.ax) * u + (g.anx + (g.bnx - g.anx) * u) * d, y = g.ay + (g.by - g.ay) * u + (g.any + (g.bny - g.any) * u) * d, z = w.height(x, y); if (z < 0 || w.structDist(x, y, 9) < 6) continue; const s = 0.45 + R() * R() * 1.5, a = R() * 6.28, ca = Math.cos(a), sa = Math.sin(a), sx = s * (0.8 + R() * 0.7), sz = s * (0.8 + R() * 0.5), sy = s * (0.55 + R() * 0.5); e.push(ca * sx, 0, -sa * sx, 0, (R() - 0.5) * 0.5 * sy, sy, (R() - 0.5) * 0.5 * sy, 0, sa * sz, 0, ca * sz, 0, x, z + s * 0.08, -y, 1); }
  }
  return by;
}
