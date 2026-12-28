// Tileable textures computed once at startup, so nothing extra has to be downloaded.
import * as THREE from 'three';
import type { Level } from '../level.ts';
import { rng } from '../../sim/traffic.ts';

const N = 256;
const finish = (d: Uint8Array, aniso: number, width = N, height = width) => { const t = new THREE.DataTexture(d, width, height, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };

/** Foam as a height to dissolve through: at full cover everything shows, and as cover drops holes open and widen until only
 * a lace of bubble walls is left. R is spread evenly from 0 to 1 so cover means the same thing at every level; G is fine froth. */
export function foamTexture(aniso: number): THREE.DataTexture {
  const n = 512, R = rng(23), v = new Float32Array(n * n), fine = new Float32Array(n * n);
  const lump = (f: number) => { const g = Float32Array.from({ length: f * f }, () => R()), o = new Float32Array(n * n); for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const u = (x / n) * f, w = (y / n) * f, a = u | 0, b = w | 0; let p = u - a, q = w - b; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const a1 = (a + 1) % f, b1 = (b + 1) % f; o[i] = (g[b * f + a] * (1 - p) + g[b * f + a1] * p) * (1 - q) + (g[b1 * f + a] * (1 - p) + g[b1 * f + a1] * p) * q; } return o; };
  const wx = lump(9), wy = lump(9), wx2 = lump(30), wy2 = lump(30), big = lump(6), mid = lump(18);
  const walls = (cells: number, warp: number, out: Float32Array, k: number) => { const pt = Float32Array.from({ length: cells * cells * 2 }, () => R()); for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const u = (x / n) * cells + (wx[i] - 0.5) * warp + (wx2[i] - 0.5) * warp * 0.35 + cells, w = (y / n) * cells + (wy[i] - 0.5) * warp + (wy2[i] - 0.5) * warp * 0.35 + cells, a = Math.floor(u), b = Math.floor(w); let m1 = 9, m2 = 9; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const c = (((b + q) % cells) * cells + ((a + p) % cells)) * 2, dx = a + p + pt[c] - u, dy = b + q + pt[c + 1] - w, e = dx * dx + dy * dy; if (e < m1) { m2 = m1; m1 = e; } else if (e < m2) m2 = e; }
    out[i] += k * Math.exp(-(Math.sqrt(m2) - Math.sqrt(m1)) * 4.2); } };
  walls(13, 1.3, v, 0.20); walls(33, 1.6, v, 0.34); walls(71, 1.8, v, 0.36); walls(61, 2.2, fine, 0.6); walls(120, 2.6, fine, 0.4); for (let i = 0; i < v.length; i++) v[i] += big[i] * 0.17 + mid[i] * 0.14;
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

/** Six 70 mm deck planks, 1.7 m long. RGB is sRGB wood and caulk, alpha is linear roughness.
 * Cache only the last CPU tile, so a boat swap reuses the grain but each boat can dispose its own GPU texture. */
let boards: Uint8Array | undefined;
export function teakTexture(level: Level) {
  const height = level === 'full' ? 2048 : level === 'balanced' ? 1024 : 512;
  const width = height / 4;
  if (boards?.length !== width * height * 4) boards = cutBoards(width, height);
  const tex = finish(boards, level === 'light' ? 2 : level === 'balanced' ? 4 : 8, width, height);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function cutBoards(width: number, height: number) {
  const rgba = new Uint8Array(width * height * 4);
  const rand = rng(207), grain = new Float32Array(256);
  const pitch = width / 6;
  for (let board = 0; board < 6; board++) {
    // Each strip is a different radial cut. Bend both the coarse bands and the fine pores with one periodic curve.
    const phase = board * 2.41, tone = 151 + (board * 13 % 23);
    for (let j = 0; j < grain.length; j++) {
      const wave = Math.sin(j * 0.13 + phase + Math.sin(j * 0.041));
      grain[j] = wave * 7 + Math.sin(j * 0.38 + phase) * 4 + rand() * 13 - 7;
    }
    const lo = Math.ceil(board * pitch - 0.5), hi = Math.ceil((board + 1) * pitch - 0.5);
    for (let y = 0; y < height; y++) {
      const v = (y + 0.5) / height, angle = v * 2 * Math.PI;
      const joint = Math.abs((v + board * 0.382) % 1 - 0.5) * 1700;
      const bend = 32 + 9 * Math.sin(angle + phase) + 1.7 * Math.sin(angle * 4 - phase);
      const scale = 2.4 + 0.1 * Math.cos(2 * angle - phase);
      for (let x = lo, i = (y * width + lo) * 4; x < hi; x++, i += 4) {
        const u = ((x + 0.5) / pitch - board) * 70;
        const edge = Math.min(u, 70 - u, joint), j = u * scale + bend, base = j | 0;
        const g = grain[base] + (grain[base + 1] - grain[base]) * (j - base);
        let l = tone + g + (rand() - 0.5) * 9;
        // End-grain plugs on both sides of each staggered butt joint.
        if (joint < 39) {
          const plug = (u - 35) ** 2 + (joint - 32) ** 2;
          if (plug < 34) l = plug < 22 ? tone - 14 + g * 0.3 : 90;
        }
        if (edge < 2.2) {
          rgba[i] = 37; rgba[i + 1] = 29; rgba[i + 2] = 24; rgba[i + 3] = 211;
        } else {
          const bevel = edge < 3.4;
          if (bevel) l += 16;
          rgba[i] = l; rgba[i + 1] = l * 0.72; rgba[i + 2] = l * 0.46;
          rgba[i + 3] = bevel ? 106 : 144 - g * 1.1;
        }
      }
    }
  }
  return rgba;
}

// A periodic wind sea for the low-cost renderer. Each harmonic contributes both
// derivatives of the same height field, so a crest turns the reflection coherently.
export function windTexture() {
  const rand = rng(811), cosine = Float32Array.from({ length: N }, (_, i) => Math.cos(i * Math.PI * 2 / N));
  const x = new Float32Array(N * N), y = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
  for (let j = 0; j < 64; j++) {
    const frequency = 4 * 2 ** (j / 16), angle = 1.08 + (rand() + rand() - 1) * 1.45;
    const k = Math.round(frequency * Math.cos(angle)), l = Math.round(frequency * Math.sin(angle));
    const gain = 8 / Math.hypot(k, l), phase = Math.floor(rand() * N);
    for (let v = 0, i = 0; v < N; v++) {
      for (let u = 0, p = phase + l * v; u < N; u++, i++, p += k) {
        const s = cosine[p & (N - 1)] * gain;
        x[i] += s * k; y[i] += s * l;
      }
    }
  }
  for (let i = 0; i < x.length; i++) {
    data[4 * i] = Math.max(0, Math.min(255, 128 + x[i]));
    data[4 * i + 1] = Math.max(0, Math.min(255, 128 + y[i]));
    data[4 * i + 2] = Math.min(255, Math.hypot(x[i], y[i]) * 3);
    data[4 * i + 3] = 255;
  }
  return finish(data, 4);
}
