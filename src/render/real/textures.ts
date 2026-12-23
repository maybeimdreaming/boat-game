// Tileable textures computed once at startup, so nothing extra has to be downloaded.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';

const N = 256;
const finish = (d: Uint8Array, aniso: number, n = N) => { const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };

/** Foam as a height to dissolve through: at full cover everything shows, and as cover drops holes open and widen until only
 * a lace of bubble walls is left. R is spread evenly from 0 to 1 so cover means the same thing at every level; G is fine froth. */
export function foamTexture(aniso: number): THREE.DataTexture {
  const n = 512, R = rng(23), v = new Float32Array(n * n), fine = new Float32Array(n * n);
  const lump = (f: number) => { const g = Float32Array.from({ length: f * f }, () => R()), o = new Float32Array(n * n); for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const u = (x / n) * f, w = (y / n) * f, a = u | 0, b = w | 0; let p = u - a, q = w - b; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const a1 = (a + 1) % f, b1 = (b + 1) % f; o[i] = (g[b * f + a] * (1 - p) + g[b * f + a1] * p) * (1 - q) + (g[b1 * f + a] * (1 - p) + g[b1 * f + a1] * p) * q; } return o; };
  const wx = lump(9), wy = lump(9), wx2 = lump(30), wy2 = lump(30), big = lump(6), mid = lump(18);
  const walls = (cells: number, warp: number, out: Float32Array, k: number) => { const pt = Float32Array.from({ length: cells * cells * 2 }, () => R()); for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const u = (x / n) * cells + (wx[i] - 0.5) * warp + (wx2[i] - 0.5) * warp * 0.35 + cells, w = (y / n) * cells + (wy[i] - 0.5) * warp + (wy2[i] - 0.5) * warp * 0.35 + cells, a = Math.floor(u), b = Math.floor(w); let m1 = 9, m2 = 9; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const c = (((b + q) % cells) * cells + ((a + p) % cells)) * 2, dx = a + p + pt[c] - u, dy = b + q + pt[c + 1] - w, e = dx * dx + dy * dy; if (e < m1) { m2 = m1; m1 = e; } else if (e < m2) m2 = e; }
    out[i] += k * Math.exp(-(Math.sqrt(m2) - Math.sqrt(m1)) * 3.2); } };
  walls(11, 1.5, v, 0.42); walls(27, 1.9, v, 0.32); walls(61, 2.2, v, 0.20); walls(61, 2.2, fine, 0.6); walls(120, 2.6, fine, 0.4); for (let i = 0; i < v.length; i++) v[i] += big[i] * 0.34 + mid[i] * 0.16;
  // Rank every pixel to flatten the histogram.
  const bins = new Uint32Array(4096); let lo = 9, hi = -9; for (const q of v) { lo = Math.min(lo, q); hi = Math.max(hi, q); } const at = (q: number) => Math.min(4095, ((q - lo) / (hi - lo)) * 4095) | 0; for (const q of v) bins[at(q)]++; let c = 0; const rank = Float32Array.from(bins, (b) => (c += b) / v.length);
  const d = new Uint8Array(n * n * 4); for (let i = 0; i < v.length; i++) { d[i * 4] = rank[at(v[i])] * 255; d[i * 4 + 1] = Math.min(1, fine[i] * 1.1) * 255; d[i * 4 + 2] = big[i] * 255; d[i * 4 + 3] = 255; } return finish(d, aniso, n);
}

/** R: soft clouds. G: fine grain. B: foam cells. A: white noise. */
export function noiseTexture(): THREE.DataTexture {
  const R = rng(99), d = new Uint8Array(N * N * 4);
  const layer = (oct: number[], gain: number) => { const out = new Float32Array(N * N); let amp = 1, tot = 0; for (const f of oct) { const g = Float32Array.from({ length: f * f }, () => R()), st = N / f; tot += amp; for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const u = x / st, v = y / st, a = u | 0, b = v | 0; let p = u - a, q = v - b; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const a1 = (a + 1) % f, b1 = (b + 1) % f; out[i] += amp * ((g[b * f + a] * (1 - p) + g[b * f + a1] * p) * (1 - q) + (g[b1 * f + a] * (1 - p) + g[b1 * f + a1] * p) * q); } amp *= gain; } for (let i = 0; i < out.length; i++) out[i] /= tot; return out; };
  const c = layer([4, 8, 16, 32, 64, 128], 0.52), g = layer([32, 64, 128], 0.7), warp = layer([8, 16, 32], 0.6), cells = 14, pts = Array.from({ length: cells * cells }, () => [R(), R()]);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const u = (x / N) * cells + warp[i] * 1.6, v = (y / N) * cells + warp[(i + 9000) % (N * N)] * 1.6, a = Math.floor(u), b = Math.floor(v); let m1 = 9, m2 = 9;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const w = pts[((b + q + cells * 2) % cells) * cells + ((a + p + cells * 2) % cells)], e = Math.hypot(a + p + w[0] - u, b + q + w[1] - v); if (e < m1) { m2 = m1; m1 = e; } else if (e < m2) m2 = e; }
    const edge = Math.max(0, 1 - (m2 - m1) * 2.6); d[i * 4] = Math.min(255, Math.max(0, (c[i] - 0.5) * 2.1 + 0.5) * 255); d[i * 4 + 1] = g[i] * 255; d[i * 4 + 2] = Math.min(255, (edge * 0.75 + g[i] * 0.45) * 235); d[i * 4 + 3] = R() * 255;
  }
  return finish(d, 4);
}
