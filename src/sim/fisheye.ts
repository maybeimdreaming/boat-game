// What the glass of a fisheye itself shows, for somebody to look at. She reads her pictures straightened out, one bearing to a column, as a self-driving
// car does. This puts the curve back: the horizon bows, whatever is near bulges, the corners go dark, and her own deck comes in at the bottom.
import type { Camera } from './cameras.ts';
import { TALL, UP, WIDE } from './picture.ts';
import type { Picture } from './picture.ts';
import { clamp, wrap } from './world.ts';

/** The boat the camera is on, in metres. */
export interface Hull { length: number; beam: number }
/** The size the camera places in cameras.ts were taken from, and how high the deck is. */
const LONG = 12.5, WIDE_M = 4, DECK = 1.2;
/** Half her width, `y` metres ahead of her middle: straight sides, closing to the bow. */
const half = (h: Hull, y: number) => { const t = y / h.length + 0.5; if (t < 0 || t > 1) return 0; const k = Math.max(0, (t - 0.5) / 0.5); return (h.beam / 2) * Math.sqrt(Math.max(0, 1 - k ** 2.6)) * (t < 0.03 ? t / 0.03 : 1); };

/** Where on the lens a bearing (from the middle of the frame) and a slope (up is positive) land, in radians across and down from its middle. */
export function onGlass(cam: Camera, bearing: number, slope: number): [number, number] {
  const n = Math.hypot(1, slope), x = Math.sin(bearing) / n, z0 = Math.cos(bearing) / n, y0 = slope / n, c = Math.cos(cam.tilt ?? 0), s = Math.sin(cam.tilt ?? 0), z = z0 * c - y0 * s, y = y0 * c + z0 * s, off = Math.acos(clamp(z, -1, 1)), r = Math.hypot(x, y) || 1;
  return [(x / r) * off, (-y / r) * off];
}

/** One camera's picture as its glass shows it, `w` by `h`. Works out once where every pixel comes from. */
export class Lens {
  readonly w: number; readonly h: number; readonly cam: Camera; /** Pixels for each radian from the middle. */ readonly scale: number;
  private from: Float32Array; private down: Float32Array; private shade: Float32Array; private deck: Uint8Array;
  constructor(cam: Camera, w: number, h: number, hull: Hull = { length: LONG, beam: WIDE_M }) {
    this.cam = cam; this.w = w; this.h = h; this.scale = w / cam.fov; const n = w * h, edge = cam.fov / 2, f = WIDE / cam.fov, fy = f * (cam.fisheye ? 0.5 : 1), c = Math.cos(cam.tilt ?? 0), s = Math.sin(cam.tilt ?? 0), cx = (cam.x * hull.beam) / WIDE_M, cy = (cam.y * hull.length) / LONG;
    this.from = new Float32Array(n); this.down = new Float32Array(n); this.shade = new Float32Array(n); this.deck = new Uint8Array(n);
    for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) {
      const u = (k + 0.5 - w / 2) / this.scale, v = (h / 2 - j - 0.5) / this.scale, off = Math.hypot(u, v); if (off > edge) continue;
      const q = off ? Math.sin(off) / off : 1, x = u * q, y = v * q, z = Math.cos(off), level = z * c + y * s, rise = y * c - z * s, flat = Math.hypot(x, level), bearing = Math.atan2(x, level), slope = rise / Math.max(1e-6, flat);
      this.from[i] = clamp(WIDE / 2 + wrap(bearing) * f - 0.5, 0, WIDE - 1.001); const low = UP - slope * fy - 0.5; this.down[i] = clamp(low, 0, TALL - 1.001); if (low > TALL - 1) this.from[i] = clamp(this.from[i] + ((i * 7919) % 41) - 20, 0, WIDE - 1.001); /* closer than the picture goes: plain water */ this.shade[i] = Math.min(1, (edge - off) / 0.05) * (1 - 0.45 * (off / edge) ** 4);
      if (slope < -0.05) { const d = (cam.z - DECK) / -slope, a = cam.a + bearing, m = half(hull, cy + Math.cos(a) * d) - Math.abs(cx + Math.sin(a) * d); if (m > 0) this.deck[i] = m < 0.09 ? 2 : 1; }
    }
  }
  /** Draws it into `out`, four bytes to a pixel. `light` runs from 0 in the dark to 1 by day. */
  draw(p: Picture, out: Uint8ClampedArray, light = 1) {
    const { from, down, shade, deck } = this, px = p.px, lit = 0.12 + 0.88 * light;
    for (let i = 0, o = 0; i < shade.length; i++, o += 4) {
      const s = shade[i]; out[o + 3] = 255; if (s <= 0) { out[o] = out[o + 1] = out[o + 2] = 0; continue; }
      if (deck[i]) { const t = (deck[i] === 2 ? 0.55 : 1) * s * lit; out[o] = 224 * t; out[o + 1] = 226 * t; out[o + 2] = 222 * t; continue; }
      const x = from[i] | 0, y = down[i] | 0, a = from[i] - x, b = down[i] - y, q = (y * WIDE + x) * 3, e = q + WIDE * 3, k0 = (1 - a) * (1 - b), k1 = a * (1 - b), k2 = (1 - a) * b, k3 = a * b;
      out[o] = (px[q] * k0 + px[q + 3] * k1 + px[e] * k2 + px[e + 3] * k3) * s; out[o + 1] = (px[q + 1] * k0 + px[q + 4] * k1 + px[e + 1] * k2 + px[e + 4] * k3) * s; out[o + 2] = (px[q + 2] * k0 + px[q + 5] * k1 + px[e + 2] * k2 + px[e + 5] * k3) * s;
    }
  }
  /** Where a spot in the picture she reads comes out on the glass, in pixels. */
  spot(x: number, y: number): [number, number] { const c = this.cam, f = WIDE / c.fov, [u, v] = onGlass(c, (x - WIDE / 2) / f, (UP - y) / (f * (c.fisheye ? 0.5 : 1))); return [this.w / 2 + u * this.scale, this.h / 2 + v * this.scale]; }
  /** The outline of a box in the picture she reads, bent as the glass bends it. */
  outline([x0, y0, x1, y1]: readonly [number, number, number, number]): [number, number][] { const o: [number, number][] = [], n = Math.max(2, Math.ceil((x1 - x0) / 20)); for (let i = 0; i <= n; i++) o.push(this.spot(x0 + ((x1 - x0) * i) / n, y0)); for (let i = n; i >= 0; i--) o.push(this.spot(x0 + ((x1 - x0) * i) / n, y1)); return o; }
}
