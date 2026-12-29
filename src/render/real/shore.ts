// The water's edge: sea walls and promenades where the city meets the water, boulders along rocky shores.
// Everything stands on or behind the zero contour, so nothing here reaches into water a boat can use.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import type { CityData } from './land.ts';

export interface Edge { ax: number; ay: number; bx: number; by: number; anx: number; any: number; bnx: number; bny: number; kind: 0 | 1 | 2; s: number; run: number } // kind: 0 sand, 1 rock, 2 sea wall; n points inland; s: metres along shoreline number `run`
/** Traces the shoreline through the height grid (marching squares), with normals shared between neighbours. */
export function trace(w: World, c: CityData, mask: Uint8Array): Edge[] {
  // Shared crossing points, by grid edge: position, summed normal, and the (at most two) segments that meet there.
  const W = w.w, H = w.h, z = w.z, L = 0.5, id = new Map<number, number>(), vx: number[] = [], vy: number[] = [], nx: number[] = [], ny: number[] = [], l0: number[] = [], l1: number[] = [], sa: number[] = [], sb: number[] = [], ox = 0.5 * w.dx - w.halfX, oy = w.halfY - 0.5 * w.dy;
  const cut = (i: number, r: number, q: number, e: number) => { const flat = e === 0 || e === 2, j = e === 2 ? i + W : e === 1 ? i + 1 : i, k = j * 2 + (flat ? 0 : 1); let v = id.get(k); if (v === undefined) { const a = z[j], b = z[flat ? j + 1 : j + W], t = (L - a) / (b - a); id.set(k, (v = vx.length)); vx.push((flat ? q + t : e === 1 ? q + 1 : q) * w.dx + ox); vy.push(oy - (flat ? (e ? r + 1 : r) : r + t) * w.dy); nx.push(0); ny.push(0); l0.push(-1); l1.push(-1); } return v; };
  for (let r = 1; r < H - 2; r++) for (let q = 1, i = r * W + 1, p = (z[i] > 0 ? 1 : 0) | (z[i + W] > 0 ? 8 : 0), end = r * W + W - 2; i < end; q++, i++) {
    const m = p | (z[i + 1] > 0 ? 2 : 0) | (z[i + W + 1] > 0 ? 4 : 0); p = ((m & 2) >> 1) | ((m & 4) << 1); if (m === 0 || m === 15) continue;
    const gx = z[i + 1] + z[i + W + 1] - z[i] - z[i + W], gy = z[i] + z[i + 1] - z[i + W] - z[i + W + 1], C = CASES[m]; for (let k = 0; k < C.length; k += 2) { const a = cut(i, r, q, C[k]), b = cut(i, r, q, C[k + 1]), n = sa.length; let px = vy[a] - vy[b], py = vx[b] - vx[a]; if (px * gx + py * gy < 0) { px = -px; py = -py; } sa.push(a); sb.push(b); for (const v of [a, b]) { nx[v] += px; ny[v] += py; if (l0[v] < 0) l0[v] = n; else l1[v] = n; } }
  }
  // Round off the stair-steps of the 10 m grid, never moving a point out into water deep enough to float a boat.
  const N = vx.length, other = (n: number, v: number) => (sa[n] === v ? sb[n] : sa[n]); for (let pass = 0; pass < 2; pass++) { const X = vx.slice(), Y = vy.slice(); for (let v = 0; v < N; v++) { if (l1[v] < 0) continue; const a = other(l0[v], v), b = other(l1[v], v), x = X[v] * 0.4 + (X[a] + X[b]) * 0.3, y = Y[v] * 0.4 + (Y[a] + Y[b]) * 0.3; if (w.height(x, y) > -0.8) { vx[v] = x; vy[v] = y; } } }
  for (let v = 0; v < N; v++) { const l = Math.hypot(nx[v], ny[v]) || 1; nx[v] /= l; ny[v] /= l; }
  const built = (x: number, y: number) => { const q = Math.max(0, Math.min(c.cw - 1, Math.floor(((x + w.halfX) / (2 * w.halfX)) * c.cw))), r = Math.max(0, Math.min(c.ch - 1, Math.floor(((w.halfY - y) / (2 * w.halfY)) * c.ch))), i = r * c.cw + q; return mask[i] ? 1 : c.cover[i] === 5 ? 0.6 : 0; }, out: Edge[] = [], done = new Uint8Array(sa.length);
  // Follow each shoreline end to end, so pavements and lamps are spaced along it.
  for (let i0 = 0, run = 0; i0 < sa.length; i0++) {
    if (done[i0]) continue; run++; for (let i = i0, a = sa[i0], d = 0; i >= 0 && !done[i]; ) {
      done[i] = 1; const b = other(i, a), ax = vx[a], ay = vy[a], bx = vx[b], by = vy[b], mx = (ax + bx) / 2, my = (ay + by) / 2, ux = nx[a] + nx[b], uy = ny[a] + ny[b], u = Math.hypot(ux, uy) || 1, ex = ux / u, ey = uy / u; let sum = 0; for (let k = 0; k < 4; k++) sum += built(mx + ex * REACH[k], my + ey * REACH[k]); const rise = w.height(mx + ex * 11, my + ey * 11);
      out.push({ ax, ay, bx, by, anx: nx[a], any: ny[a], bnx: nx[b], bny: ny[b], kind: sum >= 2 && rise < 7 && rise > 0.5 ? 2 : rise > 1.7 ? 1 : 0, s: d, run }); d += Math.hypot(bx - ax, by - ay); a = b; i = l0[b] === i ? l1[b] : l0[b];
    }
  }
  return out;
}
const REACH = [3, 9, 18, 32];
const CASES: number[][] = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [2, 3], [0, 2], [0, 1, 2, 3], [1, 2], [3, 1], [0, 1], [3, 0], []];

export function wallMaterial(): THREE.MeshStandardMaterial {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'seawall', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aE; varying vec2 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = aE;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vE;').replace('#include <map_fragment>', `
      vec2 gp = vec2(vWp.x, -vWp.z); float pd = length(vWp - cameraPosition), dn = exp(-pd / 130.0), n = texture2D(uNoise, gp / 11.0 + vWp.y / 9.0).g, m = texture2D(uNoise, gp / 47.0).r; vec3 c;
      if (vE.y < 0.5) { float jo = smoothstep(0.02, 0.05, abs(fract(vE.x / 4.0) - 0.5) * 2.0 - 0.0), run = texture2D(uNoise, vec2(vE.x / 3.1, vWp.y / 26.0)).g; c = mix(vec3(0.30, 0.285, 0.255), vec3(0.42, 0.40, 0.36), m) * (0.62 + 0.62 * run) * mix(1.0, 0.7 + 0.3 * jo, dn); c = mix(c, c * vec3(1.1, 0.78, 0.55), smoothstep(0.60, 0.75, run) * 0.6); c = mix(vec3(0.030, 0.042, 0.022) * (0.7 + 0.9 * n), c, smoothstep(0.35, 1.25, vWp.y + (run - 0.5) * 0.9)); }
      else if (vE.y < 1.5) c = vec3(0.50, 0.475, 0.43) * (0.80 + 0.36 * n);
      else { vec2 q = abs(fract(gp / 1.5) - 0.5); float g = smoothstep(0.44, 0.485, max(q.x, q.y)); c = mix(vec3(0.27, 0.255, 0.235), vec3(0.36, 0.325, 0.28), m) * (0.76 + 0.48 * n) * (1.0 - 0.45 * g * dn); }
      diffuseColor.rgb = c;`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.32) * 0.55 * step(0.5, vE.y) * pow(0.5 + 0.5 * cos(vE.x * 6.28318 / 28.0), 3.0);'); });
}
export const WALL = 2.0;
/** Sea walls with a parapet and a paved walk behind, one mesh per map cell, made when the boat first comes near. */
export function seaWalls(w: World, edges: Edge[], cell = 1500): { mat: THREE.Material; cells: { x: number; y: number; make: () => THREE.Mesh | null }[] } {
  const mat = wallMaterial();
  const by = new Map<number, Edge[]>(); for (const g of edges) if (g.kind === 2) { const k = Math.floor((g.ay + w.halfY) / cell) * 100 + Math.floor((g.ax + w.halfX) / cell), l = by.get(k); if (l) l.push(g); else by.set(k, [g]); }
  // Profile from the water inland: [distance, height, part]
  const D = 8.5, T = WALL + 0.55, make = (list: Edge[]) => {
    const p = new Float32Array(list.length * 90), e = new Float32Array(list.length * 60); let o = 0, q = 0;
    for (const g of list) {
      if (w.structDist((g.ax + g.bx) / 2, (g.ay + g.by) / 2, 8) < 4) continue; const r0 = g.s, r1 = g.s + Math.hypot(g.bx - g.ax, g.by - g.ay), ha = w.height(g.ax + g.anx * D, g.ay + g.any * D), hb = w.height(g.bx + g.bnx * D, g.by + g.bny * D), ta = Math.max(WALL, ha + 0.12), tb = Math.max(WALL, hb + 0.12);
      const A = (d: number, y: number) => { p[o++] = g.ax + g.anx * d; p[o++] = y; p[o++] = -(g.ay + g.any * d); }, B = (d: number, y: number) => { p[o++] = g.bx + g.bnx * d; p[o++] = y; p[o++] = -(g.by + g.bny * d); };
      const quad = (d0: number, a0: number, b0: number, d1: number, a1: number, b1: number, part: number) => { A(d0, a0); B(d0, b0); B(d1, b1); A(d0, a0); B(d1, b1); A(d1, a1); for (const r of [r0, r1, r1, r0, r1, r0]) { e[q++] = r; e[q++] = part; } };
      quad(0, -1.6, -1.6, 0, T, T, 0); quad(0, T, T, 0.45, T, T, 1); quad(0.45, T, T, 0.45, WALL, WALL, 1); quad(0.45, WALL, WALL, D, ta, tb, 2); quad(D, ta, tb, D + 0.3, Math.min(ta, ha) - 0.6, Math.min(tb, hb) - 0.6, 1);
    }
    if (!o) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.slice(0, o), 3)); g.setAttribute('aE', new THREE.BufferAttribute(e.slice(0, q), 2)); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
  };
  return { mat, cells: [...by].map(([k, l]) => ({ x: ((k % 100) + 0.5) * cell - w.halfX, y: (Math.floor(k / 100) + 0.5) * cell - w.halfY, make: () => make(l) })) };
}

/** Boulders heaped along steep natural shores, as instance matrices made cell by cell when first needed. */
export function boulders(w: World, edges: Edge[], R: () => number, dens: number, cell = 900): { x: number; y: number; make: () => number[] }[] {
  const by = new Map<number, Edge[]>(); for (const g of edges) if (g.kind === 1 || w.structDist((g.ax + g.bx) / 2, (g.ay + g.by) / 2, 8) < 4) { const k = Math.floor((g.ay + w.halfY) / cell) * 100 + Math.floor((g.ax + w.halfX) / cell), l = by.get(k); if (l) l.push(g); else by.set(k, [g]); }
  const make = (l: Edge[]) => { const e: number[] = []; for (const g of l) { const len = Math.hypot(g.bx - g.ax, g.by - g.ay);
    for (let n = Math.floor((len / (g.kind === 1 ? 2.1 : 0.9)) * dens + R()); n > 0; n--) { const u = R(), v = R(), d = 0.2 + v * v * 6.5, x = g.ax + (g.bx - g.ax) * u + (g.anx + (g.bnx - g.anx) * u) * d, y = g.ay + (g.by - g.ay) * u + (g.any + (g.bny - g.any) * u) * d, z = w.height(x, y); if (z < 0 || w.structDist(x, y, 9) < 1.3) continue; const s = 0.45 + R() * R() * 1.5, a = R() * 6.28, ca = Math.cos(a), sa = Math.sin(a), sx = s * (0.8 + R() * 0.7), sz = s * (0.8 + R() * 0.5), sy = s * (0.55 + R() * 0.5); e.push(ca * sx, 0, -sa * sx, 0, (R() - 0.5) * 0.5 * sy, sy, (R() - 0.5) * 0.5 * sy, 0, sa * sz, 0, ca * sz, 0, x, z + s * 0.08, -y, 1); } } return e; };
  return [...by].map(([k, l]) => ({ x: ((k % 100) + 0.5) * cell - w.halfX, y: (Math.floor(k / 100) + 0.5) * cell - w.halfY, make: () => make(l) }));
}
