// Where a town's lights are, taken all together: what makes the haze over it glow at night, and lights the clouds from below (S-01c).
import type { CityData } from './land.ts';

export interface Glow { /** Its middle, in map metres. */ x: number; y: number; /** How far it reaches, in metres. */ r: number; /** 0 for hardly a village to 1 for a great city. */ k: number }

/** Looks for where the most floors stand close together, and measures the town round it. */
export function townGlow(c: CityData): Glow {
  const S = 1500, at = new Map<string, [number, number, number]>(); let all = 0;
  const add = (x: number, y: number, a: number) => { const k = `${Math.floor(x / S)},${Math.floor(y / S)}`, q = at.get(k) ?? [0, 0, 0]; q[0] += a; q[1] += x * a; q[2] += y * a; at.set(k, q); all += a; };
  for (let i = 0; i < c.n; i++) add(c.x[i] / c.k, c.y[i] / c.k, ((c.w[i] * c.l[i]) / 4) * Math.max(1, c.h[i] / 2 / 3.4));
  for (let i = 0; i < c.polys.length;) { const n = c.polys[i++], h = c.polys[i++] / 10; let x = 0, y = 0, a = 0; for (let j = 0; j < n; j++) { const x0 = c.polys[i + j * 2] / c.k, y0 = c.polys[i + j * 2 + 1] / c.k, q = ((j + 1) % n) * 2, x1 = c.polys[i + q] / c.k, y1 = c.polys[i + q + 1] / c.k; x += x0 / n; y += y0 / n; a += (x0 * y1 - x1 * y0) / 2; } i += n * 2; if (n) add(x, y, Math.abs(a) * Math.max(1, h / 3.4)); }
  if (!all) return { x: 0, y: 0, r: 1000, k: 0 };
  const near = (x: number, y: number, r: number) => { let a = 0, X = 0, Y = 0, far = 0; for (const [m, mx, my] of at.values()) { const px = mx / m, py = my / m, d = Math.hypot(px - x, py - y); if (d > r) continue; a += m; X += mx; Y += my; far += m * d * d; } return { a, x: X / a, y: Y / a, r: Math.sqrt(far / a) }; };
  let best = near(0, 0, 1); best.a = -1; for (const [m, mx, my] of at.values()) { const q = near(mx / m, my / m, 4500); if (q.a > best.a) best = q; }
  const q = near(best.x, best.y, 7000); return { x: q.x, y: q.y, r: Math.min(6000, Math.max(1400, q.r * 1.25)), k: Math.min(1, Math.sqrt(q.a / 6e7)) };
}
