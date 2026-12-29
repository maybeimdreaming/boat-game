// Pictures for the new trees, painted in code: one sheet of foliage for close by, and for far away a sheet with every tree seen
// from eight sides. Both are drawn by the processor, so they need no download and no graphics card to test.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';

/** Red: how bright. Green: how much young growth. Blue: 1 for leaves, 0 for bark. Alpha: whether there is anything. */
export interface Sheet { w: number; h: number; levels: { data: Uint8Array; width: number; height: number }[] }
/** The four quarters of the foliage sheet. */
export const SPRAY = 0, NEEDLES = 1, LEAVES = 2, FROND = 3;
export const VIEWS = 8;

/** Smaller copies down to `last` pixels. Each keeps as much covered as the first, or trees would thin out with distance, and clear pixels take the colour beside them. */
function shrink(base: Uint8Array, w: number, h: number, last: number): Sheet {
  const cover = (d: Uint8Array, k: number) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k > 127) n++; return (n * 4) / d.length; }, want = cover(base, 1), levels = [{ data: base, width: w, height: h }];
  while (Math.min(w, h) > last) {
    const a = levels.at(-1)!.data, W = w >> 1, H = h >> 1, d = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0, s = 0; for (const o of [(y * 2 * w + x * 2) * 4, (y * 2 * w + x * 2 + 1) * 4, ((y * 2 + 1) * w + x * 2) * 4, ((y * 2 + 1) * w + x * 2 + 1) * 4]) { const k = a[o + 3] + 0.01; r += a[o] * k; g += a[o + 1] * k; b += a[o + 2] * k; s += k; } const i = (y * W + x) * 4; d[i] = r / s; d[i + 1] = g / s; d[i + 2] = b / s; d[i + 3] = s / 4; }
    levels.push({ data: d, width: W, height: H }); w = W; h = H;
  }
  for (let l = levels.length - 2; l >= 0; l--) { const { data: d, width } = levels[l], up = levels[l + 1]; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { const x = (i / 4) % width, y = (i / 4 / width) | 0, o = (Math.min(up.height - 1, y >> 1) * up.width + Math.min(up.width - 1, x >> 1)) * 4; d[i] = up.data[o]; d[i + 1] = up.data[o + 1]; d[i + 2] = up.data[o + 2]; } }
  for (const l of levels.slice(1)) { let lo = 0.5, hi = 6; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (cover(l.data, m) < want) lo = m; else hi = m; } for (let i = 3; i < l.data.length; i += 4) l.data[i] = Math.min(255, l.data[i] * hi); }
  return { w: levels[0].width, h: levels[0].height, levels };
}
export function sheetTexture(s: Sheet, aniso: number): THREE.DataTexture {
  const t = new THREE.DataTexture(s.levels[0].data, s.w, s.h, THREE.RGBAFormat); t.mipmaps = s.levels as never; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

/** Foliage, four kinds on one sheet, each `n` pixels square. */
export function foliage(n: number): Sheet {
  const W = n * 2, d = new Uint8Array(W * W * 4), R = rng(41);
  /** One leaf from x, y (0 to 1 in its quarter) along `a`. */
  const leaf = (cell: number, x: number, y: number, a: number, len: number, wide: number, tone: number, young = 0, wood = false) => {
    const ox = (cell & 1) * n, oy = (cell >> 1) * n, c = Math.cos(a), s = Math.sin(a), x1 = x + c * len, y1 = y + s * len, m = wide + 1 / n, half = Math.max(wide, 0.55 / n);
    for (let j = Math.max(1, Math.floor((Math.min(y, y1) - m) * n)); j <= Math.min(n - 2, Math.ceil((Math.max(y, y1) + m) * n)); j++) for (let i = Math.max(1, Math.floor((Math.min(x, x1) - m) * n)); i <= Math.min(n - 2, Math.ceil((Math.max(x, x1) + m) * n)); i++) {
      const u = (i + 0.5) / n - x, v = (j + 0.5) / n - y, t = (u * c + v * s) / len, q = v * c - u * s; if (t < 0 || t > 1 || q > half || q < -half) continue; const w = wood ? half * (1 - 0.6 * t) : half * Math.pow(Math.sin(Math.PI * Math.pow(t * 0.96 + 0.03, 0.75)), 0.8); if (Math.abs(q) > w) continue;
      const o = ((j + oy) * W + i + ox) * 4, rib = wide * n > 2 ? 0.16 * Math.exp(-Math.pow((q * n) / 1.1, 2)) : 0; d[o] = Math.max(0, Math.min(255, 255 * (tone * (0.86 + 0.20 * (q > 0 ? 1 : 0) + 0.10 * t) + rib))); d[o + 1] = 255 * young * t; d[o + 2] = wood ? 60 : 255; d[o + 3] = 255;
    }
  };
  // A flat spray: a stem with side twigs, all lined with short needles.
  const twig = (x: number, y: number, a: number, len: number, tone: number, depth: number) => { const N = Math.round(len * (depth ? 46 : 62)); for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, px = x + Math.cos(a) * len * t, py = y + Math.sin(a) * len * t; for (const s of [-1, 1]) leaf(SPRAY, px, py, a + s * (0.85 - 0.3 * t + R() * 0.25), 0.052 * (1.1 - 0.45 * t), 0.0078, tone * (0.72 + 0.42 * R()), t > 0.7 ? 0.7 : 0.15); } leaf(SPRAY, x, y, a, len, 0.004, 0.34, 0, true); };
  for (let i = 0; i < 17; i++) { const t = i / 16, x = 0.03 + 0.80 * t, len = 0.40 * Math.pow(1 - t, 0.55) * (0.75 + 0.35 * R()) + 0.05; for (const s of [-1, 1]) if (R() < 0.94) twig(x, 0.5, s * (0.95 - 0.35 * t + R() * 0.2), len, 0.55 + 0.3 * R(), 1); } twig(0.02, 0.5, 0, 0.94, 0.8, 0); leaf(SPRAY, 0, 0.5, 0, 0.8, 0.009, 0.3, 0, true);
  // Pine: a bough whose twigs end in brushes of long needles, all sweeping toward the tip.
  const brush = (x: number, y: number, a: number, len: number, tone: number) => { leaf(NEEDLES, x, y, a, len, 0.005, 0.3, 0, true); const N = Math.round(len * 250); for (let i = 0; i < N; i++) { const t = 0.08 + (0.92 * i) / N, b = a + (R() - 0.5) * (1.9 - 0.8 * t); leaf(NEEDLES, x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, b, 0.042 + 0.034 * R(), 0.0042, tone * (0.66 + 0.30 * t + 0.34 * R()), 0.5 * t * R()); } };
  leaf(NEEDLES, 0, 0.5, 0, 0.8, 0.008, 0.3, 0, true); for (let i = 0; i < 25; i++) { const t = i / 24, s = i % 2 ? 1 : -1; brush(0.04 + 0.66 * t, 0.5, s * (0.95 - 0.45 * t + R() * 0.25), 0.42 * (1 - 0.55 * t) * (0.6 + 0.5 * R()), 0.52 + 0.28 * R()); } brush(0.50, 0.5, 0, 0.36, 0.8);
  // Broad leaves in a loose bunch, the lower ones darker.
  for (let i = 0; i < 12; i++) leaf(LEAVES, 0.5, 0.5, i * 0.55 + R() * 0.3, 0.3 + 0.1 * R(), 0.006, 0.3, 0, true);
  for (let i = 0; i < 330; i++) { const k = i / 330, a = R() * 6.283, r = Math.sqrt(R()) * 0.42 * (1 - 0.35 * k), x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r; leaf(LEAVES, x, y, a + (R() - 0.5) * 2.2, 0.055 + 0.034 * R(), 0.0145 + 0.007 * R(), (0.40 + 0.46 * k) * (0.8 + 0.36 * R()), R() < 0.2 ? 1 : 0.2 * R()); }
  // A palm frond: long leaflets off a rib, shorter toward both ends.
  for (let i = 0; i < 46; i++) { const t = i / 45, x = 0.06 + 0.86 * t, len = 0.47 * Math.pow(Math.sin(Math.PI * (0.14 + 0.80 * t)), 0.6); for (const s of [-1, 1]) leaf(FROND, x, 0.5, s * (1.12 - 0.62 * t + (R() - 0.5) * 0.12), Math.min(len * (0.85 + 0.2 * R()), 0.48, (0.985 - x) / Math.cos(1.0 - 0.62 * t)), 0.0075, 0.5 + 0.36 * R(), t > 0.8 ? 0.6 : 0.1); } leaf(FROND, 0, 0.5, 0, 0.97, 0.013, 0.95, 0.6);
  return shrink(d, W, W, 8);
}

/** Every tree seen from eight sides: a row for each, `n` pixels to a picture. `wide` is how far a picture reaches to either side of the trunk. It spans heights from -0.05 to 1.05. */
export function portraits(trees: THREE.BufferGeometry[], leaves: Sheet, n: number, wide: number[]): Sheet {
  const W = n * VIEWS, H = n * trees.length, out = new Uint8Array(W * H * 4), S = n * 2, z = new Float32Array(S * S), px = new Uint8Array(S * S * 4);
  trees.forEach((g, row) => { const P = g.attributes.position.array, T = g.attributes.uv.array, L = g.attributes.aL.array, N = g.attributes.position.count, sx = new Float32Array(N), sy = new Float32Array(N), sz = new Float32Array(N); for (let v = 0; v < VIEWS; v++) {
    const a = (v / VIEWS) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); z.fill(-9); px.fill(0); for (let i = 0; i < N; i++) { sx[i] = (((P[i * 3] * s - P[i * 3 + 2] * c) / wide[row]) * 0.5 + 0.5) * S; sy[i] = ((P[i * 3 + 1] + 0.05) / 1.1) * S; sz[i] = P[i * 3] * c + P[i * 3 + 2] * s; }
    for (let i = 0; i < N; i += 3) {
      const j = i + 1, k = i + 2, area = (sx[j] - sx[i]) * (sy[k] - sy[i]) - (sx[k] - sx[i]) * (sy[j] - sy[i]); if (Math.abs(area) < 0.5) continue; const bark = L[i * 4] < 0.5;
      // The copy of the foliage whose pixels are about as big as these.
      const ta = Math.abs((T[j * 2] - T[i * 2]) * (T[k * 2 + 1] - T[i * 2 + 1]) - (T[k * 2] - T[i * 2]) * (T[j * 2 + 1] - T[i * 2 + 1])) * leaves.w * leaves.h, lv = leaves.levels[Math.max(0, Math.min(leaves.levels.length - 1, Math.round(0.5 * Math.log2(ta / Math.abs(area) + 1e-6) - 0.3)))];
      const y0 = Math.max(0, Math.floor(Math.min(sy[i], sy[j], sy[k]))), y1 = Math.min(S - 1, Math.ceil(Math.max(sy[i], sy[j], sy[k]))), x0 = Math.max(0, Math.floor(Math.min(sx[i], sx[j], sx[k]))), x1 = Math.min(S - 1, Math.ceil(Math.max(sx[i], sx[j], sx[k])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5, qy = y + 0.5, w1 = ((qx - sx[i]) * (sy[k] - sy[i]) - (sx[k] - sx[i]) * (qy - sy[i])) / area, w2 = ((sx[j] - sx[i]) * (qy - sy[i]) - (qx - sx[i]) * (sy[j] - sy[i])) / area, w0 = 1 - w1 - w2; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const o = y * S + x, d = w0 * sz[i] + w1 * sz[j] + w2 * sz[k]; if (d <= z[o]) continue; const shade = w0 * L[i * 4 + 1] + w1 * L[j * 4 + 1] + w2 * L[k * 4 + 1]; let r = 0.62, y_ = L[i * 4 + 2], b = 0;
        if (!bark) { const u = w0 * T[i * 2] + w1 * T[j * 2] + w2 * T[k * 2], t = w0 * T[i * 2 + 1] + w1 * T[j * 2 + 1] + w2 * T[k * 2 + 1], q = (Math.min(lv.height - 1, (t * lv.height) | 0) * lv.width + Math.min(lv.width - 1, (u * lv.width) | 0)) * 4; if (lv.data[q + 3] < 128) continue; r = lv.data[q] / 255; y_ = lv.data[q + 1] / 255; b = 1; }
        z[o] = d; px[o * 4] = Math.min(255, r * shade * 200); px[o * 4 + 1] = y_ * 255; px[o * 4 + 2] = b * 255; px[o * 4 + 3] = 255;
      }
    }
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { let r = 0, gr = 0, b = 0, q = 0; for (const o of [(y * 2 * S + x * 2) * 4, (y * 2 * S + x * 2 + 1) * 4, ((y * 2 + 1) * S + x * 2) * 4, ((y * 2 + 1) * S + x * 2 + 1) * 4]) if (px[o + 3]) { r += px[o]; gr += px[o + 1]; b += px[o + 2]; q++; } if (!q) continue; const o = ((row * n + y) * W + v * n + x) * 4; out[o] = r / q; out[o + 1] = gr / q; out[o + 2] = b / q; out[o + 3] = q * 63.75; }
  } });
  return shrink(out, W, H, Math.max(8 * trees.length, 8));
}
