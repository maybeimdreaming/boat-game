// Street dressing is derived from the same centre lines as the traffic and the road mesh.
import { Shore } from '../../src/sim/shore.ts';
import type { Site, Kind } from '../../src/sim/city.ts';
import { unpackCity } from '../../src/render/real/land.ts';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import type { World } from '../../src/sim/world.ts';
import { segDist } from '../../src/sim/world.ts';
import type { Road } from '../../src/sim/world.ts';

interface Segment { road: Road; ax: number; ay: number; bx: number; by: number }
const kinds: Kind[] = ['car', 'pair', 'bench', 'car', 'stop', 'pair', 'stall'];
const radius = { car: 2.75, stall: 3.4, pair: 1.2, stop: 2.1, bench: 1.6, crossing: 0 };

/** Keep the whole footprint clear, including the corners of oblique buildings. */
export function clear(shore: Shore, roads: Segment[], x: number, y: number, z: number, r: number) {
  if (z < 1 || shore.inside(x, y, -Infinity)) return false;
  for (const a of roads) if (segDist(x, y, a.ax, a.ay, a.bx, a.by) < a.road.half + r + 0.8) return false;
  for (const { p } of shore.near(x, y, r)) {
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
      if (segDist(x, y, p[i], p[i + 1], p[j], p[j + 1]) < r) return false;
  }
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    if (Math.abs(shore.world.height(x + r * Math.cos(a), y + r * Math.sin(a)) - z) > 0.28) return false;
  }
  return true;
}

/** Index road segments by the 64 m squares their shoulders touch. */
const cell = (x: number, y: number) => Math.floor(x / 64) * 10000 + Math.floor(y / 64);
export function streetSites(shore: Shore): Site[] {
  const w = shore.world, roads = w.meta.roads ?? [], grid = new Map<number, Segment[]>(), result: Site[] = [];
  const built = new Set(shore.blocks.map(b => cell(b.x, b.y)));
  const occupied = new Map<number, Site[]>();
  function room(x: number, y: number, r: number) {
    let town = false;
    for (const dx of [-64, 0, 64]) for (const dy of [-64, 0, 64]) {
      const key = cell(x + dx, y + dy);
      town ||= built.has(key);
      for (const q of occupied.get(key) ?? [])
        if ((q.x - x) ** 2 + (q.y - y) ** 2 < (q.radius + r + 1) ** 2) return false;
    }
    return town;
  }
  const arms = new Map<number, number>();
  for (const road of roads) {
    for (const k of road.e ?? []) arms.set(k, (arms.get(k) ?? 0) + 1);
    const p = road.p, pad = road.half + 5;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const a = { road, ax: p[i], ay: p[i + 1], bx: p[i + 2], by: p[i + 3] };
      for (let x = Math.floor((Math.min(a.ax, a.bx) - pad) / 64); x <= Math.floor((Math.max(a.ax, a.bx) + pad) / 64); x++)
        for (let y = Math.floor((Math.min(a.ay, a.by) - pad) / 64); y <= Math.floor((Math.max(a.ay, a.by) + pad) / 64); y++) {
          const key = x * 10000 + y, l = grid.get(key);
          if (l) l.push(a);
          else grid.set(key, [a]);
        }
    }
  }
  for (const [id, road] of roads.entries()) {
    if (road.own || road.gate !== undefined) continue;
    const { p, half, h, e } = road;
    let length = 0;
    for (let i = 2; i < p.length; i += 2) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    // Crossings go just past the junction cap. Reserve the approaches on both sides.
    const slots: number[] = [];
    if (e && length > 55 && half <= 10) {
      if ((arms.get(e[0]) ?? 0) >= 3) slots.push(21);
      if ((arms.get(e[1]) ?? 0) >= 3) slots.push(length - 21);
    }
    const crossings = slots.length;
    for (let d = 34; d < length - 28; d += 22) slots.push(d);
    let i = 0, start = 0;
    for (const [index, d] of slots.entries()) {
      if (d < start) { i = 0; start = 0; }
      let len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      while (start + len < d && i + 4 < p.length) {
        start += len; i += 2;
        len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      }
      if (!len) continue;
      const dx = (p[i + 2] - p[i]) / len, dy = (p[i + 3] - p[i + 1]) / len;
      const cx = p[i] + dx * (d - start), cy = p[i + 1] + dy * (d - start);
      const a = h?.[i / 2] ?? 2, b = h?.[i / 2 + 1] ?? 2;
      const top = a + (b - a) * (d - start) / len + 0.14, angle = Math.atan2(dy, dx);
      if (Math.abs(w.height(cx, cy) - top) > 1.6) continue;
      const seed = (id * 37 + index * 13) >>> 0;
      if (index < crossings) {
        if (Math.abs(b - a) / len < 0.025)
          result.push({ kind: 'crossing', x: cx, y: cy, z: top, angle, half, radius: 0, seed });
        continue;
      }
      const kind = kinds[seed % kinds.length], r = radius[kind], side = seed % 2 ? 1 : -1;
      const offset = side * (half + r + 1.5), sx = cx - dy * offset, sy = cy + dx * offset;
      const z = w.height(sx, sy);
      const key = cell(sx, sy);
      if (!room(sx, sy, r) || !clear(shore, grid.get(key) ?? [], sx, sy, z, r)) continue;
      result.push({ kind, x: sx, y: sy, z, angle: angle + (side < 0 ? Math.PI : 0), half, radius: r, seed });
      if (!occupied.has(key)) occupied.set(key, []);
      occupied.get(key)!.push(result[result.length - 1]);
    }
  }
  return result;
}

export function writeStreets(world: World) {
  const path = (suffix: string) => new URL('../../public/data/' + world.meta.id + suffix, import.meta.url);
  const town = unpackCity(gunzipSync(readFileSync(path('-city.bin'))));
  const sites = streetSites(new Shore(world, town));
  const json = JSON.stringify(sites, (_, v) => typeof v === 'number' ? +v.toFixed(4) : v);
  writeFileSync(path('-streets.bin'), gzipSync(json, { level: 9 }));
  return sites;
}
