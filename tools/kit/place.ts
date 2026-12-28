// Turns a finished drawing into the files the game loads, and checks that a boat can use it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { findBerths } from '../../src/sim/berths.ts';
import { Planner } from '../../src/sim/planner.ts';
import { CUR_SCALE, SAFE_DEPTH, World, segDist, unpack } from '../../src/sim/world.ts';
import type { Label, Meta, Place, TrafficRoute } from '../../src/sim/world.ts';
import { CELL } from './shape.ts';
import type { Pt } from './shape.ts';
import type { Builder, Building } from './build.ts';
import { landDocks } from './docks.ts';
import { lanesOf, packLanes } from './lanes.ts';
import { Net } from './net.ts';

export interface PlaceDef {
  id: string; /** What it is called in the game. */ name: string; /** One line for the menu. */ about: string; /** The harbour a new trip starts from, and the ones offered first. */ start: string; favourites: string[];
  /** False keeps it out of the menu; `?place=<id>` still opens it. */ ready: boolean; /** Who to thank for the data. */ credit: string;
  /** Middle of the place in one shared frame, metres east and north, in whole tiles of 640 m. Places must not overlap. */ at: [number, number];
  look: Meta['look']; fogbank?: Meta['fogbank']; /** What the weather is usually like. Leave a part out for the usual. */ climate?: Meta['climate']; /** Swimmers, crab pots, jet skis and the rest: how many, or exactly where. */ wild?: Meta['wild']; /** Boats under way, in place of the usual crowd. */ busy?: Meta['busy'];
  draw(): { b: Builder; places: Place[]; labels: Label[]; /** Ferries and ships: points to pass through, joined by a safe route. */ routes: { k: TrafficRoute['k']; n: string; via: Pt[]; clear?: number }[]; /** Where the tide comes in: water cells here follow the sea. */ sea(x: number, y: number): boolean; /** Strongest current, m/s. */ tide: number };
}
export interface Baked { meta: Meta; world: World; bin: Uint8Array; b: Builder; /** Ferry routes that found no water. */ lost: string[] }

/** Steady flow over the seabed, driven by a tide that reaches the inner waters later: fast in the narrows, slack in the corners. */
function tides(z: Int16Array, w: number, h: number, sea: (x: number, y: number) => boolean, peak: number): { cur: Int8Array; cw: number; ch: number } {
  const K = 8, cw = w / K, ch = h / K, dep = new Float32Array(cw * ch), open = new Uint8Array(cw * ch), phi = new Float64Array(cw * ch), area = new Float32Array(cw * ch);
  for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) { let s = 0, n = 0; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const q = -z[(r * K + j) * w + c * K + i] / 10; if (q > 0) { s += q; n++; } } const i = r * cw + c, d = s / (K * K); dep[i] = d < 0.4 ? 0 : d; area[i] = n / (K * K); open[i] = sea((c + 0.5) * K * CELL - (w * CELL) / 2, (h * CELL) / 2 - (r + 0.5) * K * CELL) ? 1 : 0; }
  const g = (i: number, j: number) => { const a = Math.min(dep[i], 12), b = Math.min(dep[j], 12); return a && b ? (2 * a * b) / (a + b) : 0; }; // water runs out of the inner cells into the sea
  for (let it = 0; it < 2500; it++) for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) { const i = r * cw + c; if (open[i] || !dep[i]) continue; let a = 0, s = area[i] * 0.02; for (const j of [c ? i - 1 : -1, c < cw - 1 ? i + 1 : -1, r ? i - cw : -1, r < ch - 1 ? i + cw : -1]) if (j >= 0) { const k = g(i, j); a += k; s += k * phi[j]; } if (a) phi[i] += 1.8 * (s / a - phi[i]); }
  const v = new Float32Array(cw * ch * 2), all: number[] = [];
  for (let r = 1; r < ch - 1; r++) for (let c = 1; c < cw - 1; c++) { const i = r * cw + c; if (!dep[i]) continue; const d = (j: number, s: number) => (dep[j] ? s * (phi[i] - phi[j]) : 0); v[2 * i] = (d(i + 1, 1) + d(i - 1, -1)) / 2; v[2 * i + 1] = (d(i - cw, 1) + d(i + cw, -1)) / 2; const f = Math.min(1, dep[i] / 3); v[2 * i] *= f; v[2 * i + 1] *= f; const m = Math.hypot(v[2 * i], v[2 * i + 1]); if (m > 0) all.push(m); }
  all.sort((a, b) => a - b); const k = all.length ? peak / (all[Math.floor(all.length * 0.997)] || 1) : 0, cur = new Int8Array(v.length); for (let i = 0; i < v.length; i += 2) { const m = Math.hypot(v[i], v[i + 1]) * k, s = m > peak ? (peak / m) * k : k; cur[i] = Math.round(v[i] * s * CUR_SCALE); cur[i + 1] = Math.round(v[i + 1] * s * CUR_SCALE); }
  return { cur, cw, ch };
}
/** How much of the ocean's swell gets in: 255 out at sea, falling away behind the land. */
function exposure(z: Int16Array, w: number, h: number, sea: (x: number, y: number) => boolean): { open: Uint8Array; ow: number; oh: number } {
  const K = 16, ow = w / K, oh = h / K, wet = new Uint8Array(ow * oh), v = new Float32Array(ow * oh);
  for (let r = 0; r < oh; r++) for (let c = 0; c < ow; c++) { let n = 0; for (let j = 0; j < K; j += 2) for (let i = 0; i < K; i += 2) if (z[(r * K + j) * w + c * K + i] < -5) n++; const i = r * ow + c; wet[i] = n > 20 ? 1 : 0; v[i] = sea((c + 0.5) * K * CELL - (w * CELL) / 2, (h * CELL) / 2 - (r + 0.5) * K * CELL) ? 1 : 0; }
  const src = v.slice(); for (let it = 0; it < 60; it++) for (let r = 0; r < oh; r++) for (let c = 0; c < ow; c++) { const i = r * ow + c; if (src[i] || !wet[i]) continue; let m = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const C = c + a, R = r + b; if (C >= 0 && R >= 0 && C < ow && R < oh) m = Math.max(m, v[R * ow + C]); } v[i] = Math.max(v[i], m * 0.80); }
  // Land takes the value of the water beside it, so nothing jumps at the shore.
  for (let it = 0; it < 4; it++) { const o = v.slice(); for (let r = 0; r < oh; r++) for (let c = 0; c < ow; c++) { const i = r * ow + c; if (wet[i]) continue; let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const C = c + a, R = r + b; if (C >= 0 && R >= 0 && C < ow && R < oh && (wet[R * ow + C] || o[R * ow + C] > 0)) { s += o[R * ow + C]; n++; } } if (n) v[i] = s / n; } }
  return { open: Uint8Array.from(v, (q) => Math.round((0.34 + 0.66 * q) * 255)), ow, oh };
}

export function bake(def: PlaceDef): Baked {
  const { b, places, labels, routes, sea, tide } = def.draw(), c = b.c, cut = landDocks(b, places.filter((p) => p.mode === 'dock')), net = new Net(b).run(), z = c.heights(), { w, h } = c; net.grade(z); if (def.at.some((v) => v % 640)) throw new Error('`at` must be in whole tiles of 640 m');
  const { cur, cw, ch } = tides(z, w, h, sea, tide), { open, ow, oh } = exposure(z, w, h, sea);
  const meta: Meta = { id: def.id, name: def.name, at: def.at, look: def.look, fogbank: def.fogbank, climate: def.climate, wild: def.wild, busy: def.busy, w, h, dx: CELL, dy: CELL, curW: cw, curH: ch, openW: ow, openH: oh, structures: b.structures, navaids: b.navaids, hazards: b.hazards, bridges: b.bridges, spans: b.spans, drawbridges: b.drawbridges, roads: b.roads, sights: b.sights, places, labels, routes: [], attribution: def.credit };
  const n = w * h, bin = new Uint8Array(n * 2 + cur.length + open.length); for (let y = 0, i = 0; y < h; y++) for (let x = 0, p = 0; x < w; x++, i++) { const d = (z[i] - p) & 0xffff; p = z[i]; bin[i] = d & 255; bin[n + i] = d >> 8; } bin.set(new Uint8Array(cur.buffer), n * 2); bin.set(open, n * 2 + cur.length);
  const world = unpack(meta, bin), lost: string[] = [...net.loose, ...cut]; if (routes.length) { const planner = new Planner(world); for (const r of routes) { const p: number[] = []; for (let i = 0; i + 1 < r.via.length; i++) { const q = planner.plan(...r.via[i], ...r.via[i + 1], { minClear: r.clear ?? 30, comfort: 250 }); if (!q) { lost.push(`no water for ${r.n} between ${r.via[i]} and ${r.via[i + 1]}`); continue; } p.push(...q); } meta.routes.push({ k: r.k, n: r.n, p: p.map(Math.round).filter((_, i) => ((i / 2) | 0) % 3 === 0 || i >= p.length - 2) }); } }
  // Nothing may stand where the boat can go: the simulation would not know about it.
  const before = b.buildings.length, keep = b.buildings.filter((q) => { if (q.w > 40 || q.l > 40) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const X = q.x + (Math.cos(q.a) * q.w * u - Math.sin(q.a) * q.l * v) / 2, Y = q.y + (Math.sin(q.a) * q.w * u + Math.cos(q.a) * q.l * v) / 2; if (world.reachable(X, Y) && world.clearance(X, Y) > 14) return false; } return !(world.reachable(q.x, q.y) && world.clearance(q.x, q.y) > 14 && world.structDist(q.x, q.y, 12) > 6); }); b.buildings.length = 0; for (const q of keep) b.buildings.push(q); if (keep.length < before) console.log(`${before - keep.length} buildings stood in the water and were left out`);
  return { meta, world, bin, b, lost };
}

/** What a boat needs from a place. Returns what is wrong with it. */
export function check({ world: w, meta }: Pick<Baked, 'world' | 'meta'>, start: string): string[] {
  const bad: string[] = [], planner = new Planner(w), at: { n: string; x: number; y: number }[] = [];
  for (const p of meta.places) { if (p.mode === 'dock') { const b = findBerths(w, p.x, p.y, 450, 6); if (b.length < 3) bad.push(`${p.n}: only ${b.length} berths`); if (b[0]) at.push({ n: p.n, x: b[0].x + b[0].ox * b[0].off, y: b[0].y + b[0].oy * b[0].off }); } else { let ok = false; for (let R = 0; R <= 500 && !ok; R += 40) for (let a = 0; a < 6.28 && !ok; a += 0.5) { const x = p.x + Math.cos(a) * R, y = p.y + Math.sin(a) * R, d = w.depth(x, y); ok = d > 2.4 && d < 16 && w.reachable(x, y) && w.clearance(x, y) >= Math.min(110, 34 + d * 5); } if (!ok) bad.push(`${p.n}: nowhere to anchor`); at.push(p); } }
  if (!meta.places.some((p) => p.n === start && p.mode === 'dock')) bad.push(`no dock called ${start}`); const s = at.find((p) => p.n === start); if (s) for (const p of at) if (p !== s && !planner.plan(s.x, s.y, p.x, p.y)) bad.push(`no way from ${start} to ${p.n}`);
  for (const d of meta.drawbridges ?? []) { const solid = w.segs.filter((g) => Math.hypot(g.ax - d.a[0], g.ay - d.a[1]) < 400), room = (x: number, y: number) => solid.reduce((m, g) => Math.min(m, segDist(x, y, g.ax, g.ay, g.bx, g.by) - g.r), 99), mx = (d.a[0] + d.b[0]) / 2, my = (d.a[1] + d.b[1]) / 2, L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), nx = -(d.b[1] - d.a[1]) / L, ny = (d.b[0] - d.a[0]) / L; for (let s = -100; s <= 100; s += 10) if (w.depth(mx + nx * s, my + ny * s) < SAFE_DEPTH + 0.3 || room(mx + nx * s, my + ny * s) < 12) { bad.push(`${d.n} drawbridge: blocked ${s} m from the gap`); break; } if (!w.reachable(mx, my)) bad.push(`${d.n} drawbridge: cannot be reached`); }
  return bad;
}

/** Buildings and land cover as city.bin has them: boxes for most, outlines for the tall and the odd-shaped. */
export function packCity(list: Building[], halfX: number, halfY: number, cover: Uint8Array, CW: number, CH: number): Uint8Array {
  const CELLS = 1000, key = (b: Building) => Math.floor((b.y + halfY) / CELLS) * 100 + Math.floor((b.x + halfX) / CELLS), k = Math.max(halfX, halfY) < 13_000 ? 2.5 : 1.25, size = (b: Building) => b.h * b.h * Math.sqrt(b.w * b.l), boxes = list.filter((b) => !b.p).sort((a, b) => key(a) - key(b) || size(b) - size(a)), polys = list.filter((b) => b.p).sort((a, b) => key(a) - key(b)), N = boxes.length;
  const i16 = (f: (b: Building) => number) => { const v = Int16Array.from(boxes, (b) => Math.round(f(b))), o = new Uint8Array(N * 2); let p = 0; v.forEach((q, i) => { const d = (q - p) & 0xffff; p = q; o[i] = d & 255; o[N + i] = d >> 8; }); return o; }, u8 = (f: (b: Building) => number) => Uint8Array.from(boxes, (b) => Math.max(1, Math.min(255, Math.round(f(b)))));
  const pv: number[] = []; for (const b of polys) { pv.push(b.p!.length, Math.round(b.h * 10)); for (const [x, y] of b.p!) pv.push(Math.round(x * k), Math.round(y * k)); }
  return Buffer.concat([new Uint8Array(Uint32Array.of(N, pv.length, CW | ((k === 2.5 ? 0 : 1) << 16), CH).buffer), i16((b) => b.x * k), i16((b) => b.y * k), u8((b) => b.w * 2), u8((b) => b.l * 2), u8((b) => ((((b.a % Math.PI) + Math.PI) % Math.PI) / Math.PI) * 255), u8((b) => b.h * 2), new Uint8Array(Int16Array.from(pv).buffer), cover]);
}

const pub = new URL('../../public/data/', import.meta.url), list = new URL('../../src/places.json', import.meta.url);
/** Writes a place into the game's data folder and its entry into the list of places. */
export function ship(def: PlaceDef, { meta, bin, b, world }: Baked) {
  const f = (s: string) => new URL(`${def.id}${s}`, pub), S = b.pic.s, N = b.pic.t, lanes = lanesOf(b, world) /* before the buildings: some make way for them */; fs.writeFileSync(f('.json'), JSON.stringify(meta)); fs.writeFileSync(f('.bin'), zlib.gzipSync(bin, { level: 9 })); fs.writeFileSync(f('-city.bin'), zlib.gzipSync(packCity(b.buildings, b.c.halfX, b.c.halfY, b.cover, b.cw, b.ch), { level: 9 })); fs.writeFileSync(f('-streets.bin'), zlib.gzipSync(packLanes(lanes), { level: 9 }));
  const magick = ((): string => { for (const m of ['magick', 'convert']) try { execFileSync(m, ['-version'], { stdio: 'ignore' }); return m; } catch { /* try the next */ } throw new Error('ImageMagick is needed to write the picture of the ground'); })();
  for (const [n, s, q] of [['-land.jpg', 1, 80], ['-land-small.jpg', 2, 78]] as const) execFileSync(magick, ['-size', `${S}x${N}`, '-depth', '8', 'rgb:-', '-resize', `${S / s}x${N / s}!`, '-sampling-factor', '4:2:0', '-quality', String(q), f(n).pathname], { input: b.pic.rgb, maxBuffer: 1e9 });
  const all = JSON.parse(fs.readFileSync(list, 'utf8')) as { id: string }[], me = { id: def.id, name: def.name, about: def.about, start: def.start, favourites: def.favourites, ready: def.ready, credit: def.credit, map: `${def.id}.json`, bin: `${def.id}.bin`, city: `${def.id}-city.bin`, streets: `${def.id}-streets.bin`, land: `${def.id}-land.jpg`, landSmall: `${def.id}-land-small.jpg` }, i = all.findIndex((p) => p.id === def.id); if (i < 0) all.push(me); else all[i] = me; fs.writeFileSync(list, `[\n${all.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n]\n`);
  const mb = (s: string) => +(fs.statSync(f(s)).size / 1e6).toFixed(2); return { map: mb('.json') + mb('.bin'), city: mb('-city.bin'), streets: mb('-streets.bin'), land: mb('-land.jpg'), small: mb('-land-small.jpg') };
}
