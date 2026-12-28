// Surfaces worked out here instead of photographed. Each returns pixels for a square of `n`: colour (sRGB), slope, roughness and corner shade.
// Everything wraps round at the edges.
const rand = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
/** Smooth noise that wraps, `fx` by `fy` lumps across. */
function lumps(n, fx, fy, seed) {
  const R = rand(seed), g = Float32Array.from({ length: fx * fy }, R), o = new Float32Array(n * n), e = (t) => t * t * (3 - 2 * t);
  for (let y = 0, i = 0; y < n; y++) { const v = (y / n) * fy, b = v | 0, q = e(v - b), b1 = (b + 1) % fy; for (let x = 0; x < n; x++, i++) { const u = (x / n) * fx, a = u | 0, p = e(u - a), a1 = (a + 1) % fx; o[i] = (g[b * fx + a] * (1 - p) + g[b * fx + a1] * p) * (1 - q) + (g[b1 * fx + a] * (1 - p) + g[b1 * fx + a1] * p) * q; } }
  return o;
}
/** Slope out of heights. `depth` is how high 1 is, in pictures' widths. */
function finish(n, h, colour, rough, shade, depth) {
  const c = Buffer.alloc(n * n * 4), s = Buffer.alloc(n * n * 4), at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * 0.5 * n * depth, dy = (at(x, y + 1) - at(x, y - 1)) * 0.5 * n * depth, l = Math.hypot(dx, dy, 1), k = colour(i);
    for (let j = 0; j < 3; j++) c[4 * i + j] = Math.max(0, Math.min(255, k[j])); c[4 * i + 3] = 255; s[4 * i] = 127.5 + (127.5 * dx) / l; s[4 * i + 1] = 127.5 + (127.5 * dy) / l; s[4 * i + 2] = 255 * rough(i); s[4 * i + 3] = 255 * shade(i);
  }
  return { c, s };
}
export const own = {
  /** Twelve weathered pier planks side by side across, each cut at a different place, grey on top with brown in the grain. */
  planks(n) {
    const N = 12, fine = lumps(n, 256, 5, 3), mid = lumps(n, 96, 3, 5), long = lumps(n, 40, 2, 8), blot = lumps(n, 9, 7, 11), pit = lumps(n, 256, 64, 13), R = rand(17), cut = Array.from({ length: N }, R), tone = Array.from({ length: 2 * N }, R), h = new Float32Array(n * n), gap = new Float32Array(n * n), which = new Uint8Array(n * n), nail = new Uint8Array(n * n), split = new Float32Array(n * n);
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const u = (x / n) * N, p = u | 0, e = Math.min(u - p, 1 - u + p), v = (y / n - cut[p] + 1) % 1, end = Math.min(v, 1 - v) * N, half = p * 2 + (y / n > cut[p] ? 1 : 0), g = Math.min(1, Math.max(0, (Math.min(e, end * 1.4) - 0.022) / 0.03)), grain = fine[i] * 0.45 + mid[i] * 0.35 + long[i] * 0.2;
      split[i] = Math.max(0, mid[i] - 0.8) * 4; const off = Math.abs(u - p - 0.5) - 0.27; nail[i] = Math.hypot(off, end - 0.26) < 0.034 || Math.hypot(off, (v - 0.5) * N) < 0.034 ? 1 : 0;
      which[i] = half; gap[i] = g; h[i] = g * (0.72 + 0.18 * grain + 0.06 * tone[half] - 0.12 * split[i]) - 0.05 * nail[i];
    }
    return finish(n, h, (i) => { const t = tone[which[i]], gr = fine[i] * 0.4 + mid[i] * 0.35 + long[i] * 0.25, w = Math.min(1, Math.max(0, 0.9 * blot[i] + 0.3 * t - 0.1)), k = (0.62 + 0.5 * gr) * (0.84 + 0.3 * t) * (0.18 + 0.82 * gap[i]) * (0.94 + 0.12 * pit[i]) * (1 - 0.45 * split[i]) * (nail[i] ? 0.45 : 1); return [(146 + 22 * w) * k, (122 + 36 * w) * k, (96 + 52 * w) * k]; }, (i) => 0.78 + 0.18 * fine[i], (i) => 0.25 + 0.75 * gap[i], 0.011);
  },
};
