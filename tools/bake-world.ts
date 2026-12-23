// Turns data-raw/world/ into what the realistic view loads: city.bin (buildings and land cover) and the aerial photo of the shore.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { gunzip, unpack } from '../src/sim/world.ts';
import type { Meta } from '../src/sim/world.ts';

const raw = new URL('../data-raw/world/', import.meta.url), out = new URL('../public/data/', import.meta.url), path = (f: string) => new URL(f, raw).pathname;
const meta = JSON.parse(fs.readFileSync(new URL('sfbay.json', out), 'utf8')) as Meta, bin = fs.readFileSync(new URL('sfbay.bin', out));
const world = unpack(meta, await gunzip(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer));
const mLat = 110_990, mLon = 111_320 * Math.cos((meta.lat0 * Math.PI) / 180) * 1.0011, X = (lo: number) => (lo - meta.lon0) * mLon, Y = (la: number) => (la - meta.lat0) * mLat;

// ---- buildings: oriented boxes for most, true outlines for the tall and the large ---------------
interface Bld { x: number; y: number; w: number; l: number; a: number; h: number; p: number[][] | null }
const list: Bld[] = [], seen = new Set<number>(), HT: Record<string, number> = { houseboat: 6, house: 7, garage: 3, garages: 3, shed: 3, roof: 5, retail: 6, industrial: 9, warehouse: 9, commercial: 10, apartments: 12, church: 13, office: 16, hospital: 20, school: 9 };
let dropped = 0;
for (const f of fs.readdirSync(raw).filter((n) => n.startsWith('bld4_'))) for (const e of JSON.parse(fs.readFileSync(new URL(f, raw), 'utf8')).elements) {
  if (seen.has(e.id) || !e.geometry) continue; seen.add(e.id); const t = e.tags ?? {}; if (t.location === 'underground') continue;
  let p: number[][] = e.geometry.map((g: { lon: number; lat: number }) => [X(g.lon), Y(g.lat)]); if (p.length < 4) continue; p = p.slice(0, -1); p = p.filter((q, i) => { const o = p[(i + p.length - 1) % p.length]; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 0.4; }); if (p.length < 3) continue;
  let area = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; area += a[0] * b[1] - b[0] * a[1]; } area = Math.abs(area / 2); if (area < 30) continue;
  let best: [number, number, number, number, number, number] = [1e18, 0, 0, 0, 0, 0];
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], q = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(q), s = Math.sin(q); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, y] of p) { const u = x * c + y * s, v = y * c - x * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } const A = (u1 - u0) * (v1 - v0); if (A < best[0]) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = [A, u * c - v * s, u * s + v * c, u1 - u0, v1 - v0, q]; } }
  const [A, x, y, w, l, a] = best; if (Math.abs(x) > world.halfX - 30 || Math.abs(y) > world.halfY - 30) continue;
  const n = (s?: string) => { const v = parseFloat(s ?? ''); return Number.isFinite(v) && v > 0 ? v * (/ft|'/.test(s!) ? 0.3048 : 1) : 0; }; const h = Math.min(330, n(t.height) || n(t['building:levels']) * 3.3 + (t['building:levels'] ? 1 : 0) || HT[t.building] || (area > 1500 ? 9 : 6.5)); if (h < 2.5) continue;
  // Nothing may stand where the boat can go: the simulation would not know about it.
  if ([[x, y], ...p].some(([a, b]) => world.reachable(a, b) && world.clearance(a, b) > 14 && world.structDist(a, b, 12) > 6)) { dropped++; continue; }
  if (area < 70 && h < 6 && t.building !== 'houseboat') continue;
  const poly = h > 100 || w > 120 || l > 120 || ((h > 26 || area > 1100) && area / A < 0.93); let q: number[][] | null = null;
  if (poly) { q = p.filter((c, i) => { const o = p[(i + p.length - 1) % p.length], d = p[(i + 1) % p.length], L = Math.hypot(d[0] - o[0], d[1] - o[1]) || 1; return Math.abs((d[0] - o[0]) * (o[1] - c[1]) - (o[0] - c[0]) * (d[1] - o[1])) / L > 0.6; }); if (q.length < 3 || q.length > 200) q = p.length <= 200 ? p : null; }
  const k = q ? 1 : Math.sqrt(Math.max(0.55, area / A)); list.push({ x, y, w: w * k, l: l * k, a, h, p: q });
}
const CELL = 1000, key = (b: Bld) => Math.floor((b.y + world.halfY) / CELL) * 100 + Math.floor((b.x + world.halfX) / CELL), size = (b: Bld) => b.h * b.h * Math.sqrt(b.w * b.l);
const boxes = list.filter((b) => !b.p).sort((a, b) => key(a) - key(b) || size(b) - size(a)), polys = list.filter((b) => b.p).sort((a, b) => key(a) - key(b)), N = boxes.length;
const i16 = (f: (b: Bld) => number) => { const v = Int16Array.from(boxes, (b) => Math.round(f(b))); const o = new Uint8Array(N * 2); let p = 0; v.forEach((q, i) => { const d = (q - p) & 0xffff; p = q; o[i] = d & 255; o[N + i] = d >> 8; }); return o; }, u8 = (f: (b: Bld) => number) => Uint8Array.from(boxes, (b) => Math.max(1, Math.min(255, Math.round(f(b)))));
const pv: number[] = []; for (const b of polys) { pv.push(b.p!.length, Math.round(b.h * 10)); for (const [x, y] of b.p!) pv.push(Math.round(x * 2.5), Math.round(y * 2.5)); }

// ---- land cover: 0 other, 1 built-up, 2 forest, 3 shrub, 4 grass, 5 open developed, 6 wooded -----
const CW = 1100, CH = 1000, rgb = execFileSync('magick', [path('cover.png'), '-depth', '8', 'rgb:-'], { maxBuffer: 1e8 }), PAL: [number, number, number, number][] = [[104, 171, 95, 2], [28, 95, 44, 2], [181, 197, 143, 2], [204, 184, 121, 3], [223, 223, 194, 4], [222, 197, 197, 5], [217, 146, 130, 1], [235, 0, 0, 1], [171, 0, 0, 1], [179, 172, 159, 0], [184, 217, 235, 0], [108, 159, 184, 0], [70, 107, 159, 0]];
const cover = new Uint8Array(CW * CH); for (let i = 0; i < cover.length; i++) { let m = 1e9; for (const [r, g, b, k] of PAL) { const d = (rgb[i * 3] - r) ** 2 + (rgb[i * 3 + 1] - g) ** 2 + (rgb[i * 3 + 2] - b) ** 2; if (d < m) { m = d; cover[i] = k; } } }
const tiles = Array.from({ length: 25 }, (_, i) => path(`photo_${(i / 5) | 0}_${i % 5}.jpg`));
execFileSync('magick', ['montage', ...tiles, '-tile', '5x5', '-geometry', '+0+0', path('mosaic.miff')]);
// The land-cover map misses trees among houses, so anything dark and green in the photo counts as wooded too.
const ph = execFileSync('magick', [path('mosaic.miff'), '-resize', `${CW}x${CH}!`, '-depth', '8', 'rgb:-'], { maxBuffer: 1e8 }); let wooded = 0;
for (let i = 0; i < cover.length; i++) { const r = ph[i * 3], g = ph[i * 3 + 1], b = ph[i * 3 + 2], l = (r + g + b) / 3; if (l < 112 && g > r * 1.0 && g > b * 1.03 && l > 25 && cover[i] !== 2) { cover[i] = 6; wooded++; } } console.log('wooded cells from the photo:', wooded, 'forest', cover.filter((v) => v === 2).length);
const parts = [i16((b) => b.x * 2.5), i16((b) => b.y * 2.5), u8((b) => b.w * 2), u8((b) => b.l * 2), u8((b) => ((((b.a % Math.PI) + Math.PI) % Math.PI) / Math.PI) * 255), u8((b) => b.h * 2), new Uint8Array(Int16Array.from(pv).buffer), cover];
fs.writeFileSync(new URL('city.bin', out), zlib.gzipSync(Buffer.concat([new Uint8Array(Uint32Array.of(N, pv.length, CW, CH).buffer), ...parts]), { level: 9 }));

// ---- aerial photo: open water is painted flat, which costs almost nothing to download -----------
const { w: W, h: H } = world, keep = Buffer.alloc(W * H), near = new Float32Array(W * H).fill(99);
for (let i = 0; i < near.length; i++) if (world.z[i] > 0) near[i] = 0;
for (const g of world.segs) { const L = Math.hypot(g.bx - g.ax, g.by - g.ay), n = Math.ceil(L / 5) + 1; for (let k = 0; k <= n; k++) { const c = world.col(g.ax + ((g.bx - g.ax) * k) / n), r = world.row(g.ay + ((g.by - g.ay) * k) / n); if (c >= 0 && r >= 0 && c < W && r < H) near[r * W + c] = 0; } }
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const i = r * W + c; if (c) near[i] = Math.min(near[i], near[i - 1] + 1); if (r) near[i] = Math.min(near[i], near[i - W] + 1); }
for (let r = H - 1; r >= 0; r--) for (let c = W - 1; c >= 0; c--) { const i = r * W + c; if (c < W - 1) near[i] = Math.min(near[i], near[i + 1] + 1); if (r < H - 1) near[i] = Math.min(near[i], near[i + W] + 1); keep[i] = near[i] <= 5 ? 255 : 0; }
fs.writeFileSync(path('keep.pgm'), Buffer.concat([Buffer.from(`P5\n${W} ${H}\n255\n`), keep]));
for (const [n, s, q] of [['land.jpg', 4096, 74], ['land-small.jpg', 2048, 72]] as const) execFileSync('magick', ['-size', `${s}x${s}`, 'xc:rgb(58,84,82)', '(', path('mosaic.miff'), '-resize', `${s}x${s}!`, '-channel', 'B', '-level', '9%,97%', '-channel', 'G', '-level', '6%,96%', '-channel', 'R', '-level', '3%,93%', '+channel', '-modulate', '96,135', ')', '(', path('keep.pgm'), '-resize', `${s}x${s}!`, ')', '-composite', '-sampling-factor', '4:2:0', '-quality', String(q), new URL(n, out).pathname]);

const mb = (f: string) => `${(fs.statSync(new URL(f, out)).size / 1e6).toFixed(2)} MB`;
console.log({ boxes: N, outlines: polys.length, dropped, tall: list.filter((b) => b.h > 100).length, highest: list.reduce((m, b) => Math.max(m, b.h), 0), city: mb('city.bin'), land: mb('land.jpg'), small: mb('land-small.jpg') });
