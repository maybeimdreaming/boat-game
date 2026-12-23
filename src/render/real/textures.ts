// Tileable textures computed once at startup, so nothing extra has to be downloaded.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';

const N = 256;
const finish = (d: Uint8Array, aniso: number) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };

/** RG: surface slopes from a wind-aligned wave spectrum. B: height. Repeats seamlessly. */
export function waveTexture(aniso: number): THREE.DataTexture {
  const R = rng(7), sin = new Float32Array(N), sx = new Float32Array(N * N), sy = new Float32Array(N * N), hh = new Float32Array(N * N); for (let i = 0; i < N; i++) sin[i] = Math.sin((i / N) * 2 * Math.PI);
  for (let w = 0; w < 90; w++) {
    const k = 2 + Math.pow(R(), 1.7) * 34, a = (R() - 0.5) * 2.5, kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k), K = Math.hypot(kx, ky); if (!K) continue; const amp = Math.pow(K, -1.45), ph = (R() * N) | 0;
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const p = (kx * x + ky * y + ph) & 255, c = sin[(p + 64) & 255] * amp; hh[i] += sin[p] * amp; sx[i] += c * kx; sy[i] += c * ky; }
  }
  let m = 0, mh = 0; for (let i = 0; i < N * N; i++) { m = Math.max(m, Math.abs(sx[i]), Math.abs(sy[i])); mh = Math.max(mh, Math.abs(hh[i])); }
  const d = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { d[i * 4] = 127.5 + (sx[i] / m) * 127; d[i * 4 + 1] = 127.5 + (sy[i] / m) * 127; d[i * 4 + 2] = 127.5 + (hh[i] / mh) * 127; d[i * 4 + 3] = 255; } return finish(d, aniso);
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
