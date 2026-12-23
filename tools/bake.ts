// Turns data-raw/ into the two compact files the game loads: public/data/sfbay.json + sfbay.bin (gzip).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { CUR_SCALE, World, segDist, unpack } from '../src/sim/world.ts';
import type { Bridge, Hazard, Label, Meta, Navaid, Place, Structure, TrafficRoute } from '../src/sim/world.ts';
import { Planner } from '../src/sim/planner.ts';

const raw = new URL('../data-raw/', import.meta.url), out = new URL('../public/data/', import.meta.url);
const BB = [-122.55, 37.74, -122.3, 37.92], W = 2200, H = 2000, TIDE = 1.0; // water surface: ~mean sea level above NAVD88
const lon0 = (BB[0] + BB[2]) / 2, lat0 = (BB[1] + BB[3]) / 2, mLat = 110_990, mLon = 111_320 * Math.cos((lat0 * Math.PI) / 180) * 1.0011;
const dx = ((BB[2] - BB[0]) * mLon) / W, dy = ((BB[3] - BB[1]) * mLat) / H;
const X = (lon: number) => (lon - lon0) * mLon, Y = (lat: number) => (lat - lat0) * mLat;
const r1 = (v: number) => Math.round(v * 10) / 10;
const load = (n: string): any[] => JSON.parse(fs.readFileSync(new URL(`${n}.json`, raw), 'utf8'));
const polys = (g: any): number[][][][] => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const lines = (g: any): number[][][] => (!g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);

// ---- elevation -------------------------------------------------------------------------------
function readTiff(b: Buffer): Float32Array {
  const ifd = b.readUInt32LE(4), n = b.readUInt16LE(ifd), size: Record<number, number> = { 3: 2, 4: 4 }, tag: Record<number, number[]> = {};
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12, id = b.readUInt16LE(o), ty = b.readUInt16LE(o + 2), cnt = b.readUInt32LE(o + 4), s = size[ty]; if (!s) continue;
    let p = cnt * s <= 4 ? o + 8 : b.readUInt32LE(o + 8); tag[id] = [];
    for (let k = 0; k < cnt; k++, p += s) tag[id].push(s === 2 ? b.readUInt16LE(p) : b.readUInt32LE(p));
  }
  const w = tag[256][0], h = tag[257][0], tw = tag[322][0], th = tag[323][0], off = tag[324], across = Math.ceil(w / tw);
  if (w !== W || h !== H || tag[259][0] !== 1) throw new Error('unexpected TIFF layout');
  // Trust the file's own georeferencing over what was asked for.
  const dbl = (id: number) => { for (let i = 0; i < n; i++) { const o = ifd + 2 + i * 12; if (b.readUInt16LE(o) === id) { const p = b.readUInt32LE(o + 8); return Array.from({ length: b.readUInt32LE(o + 4) }, (_, k) => b.readDoubleLE(p + k * 8)); } } throw new Error('not georeferenced'); };
  const sc = dbl(33550), tie = dbl(33922), near = (a: number, c: number) => Math.abs(a - c) < 2e-5;
  if (!near(tie[3], BB[0]) || !near(tie[4], BB[3]) || !near(sc[0] * w, BB[2] - BB[0]) || !near(sc[1] * h, BB[3] - BB[1])) throw new Error(`DEM covers a different area: ${tie} ${sc}`);
  const z = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) z[y * w + x] = b.readFloatLE(off[((y / th) | 0) * across + ((x / tw) | 0)] + ((y % th) * tw + (x % tw)) * 4);
  return z;
}
const dem = readTiff(fs.readFileSync(new URL('dem.tif', raw)));

function fill(mask: Uint8Array, v: number, feats: any[]) {
  for (const f of feats) for (const rings of polys(f.geometry)) {
    const R = rings.map((r) => r.map(([a, b]) => [(X(a) / dx) + W / 2 - 0.5, H / 2 - Y(b) / dy - 0.5]));
    let y0 = H, y1 = 0; for (const p of R[0]) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(H - 1, Math.floor(y1)); y++) {
      const xs: number[] = [];
      for (const r of R) for (let i = 0; i < r.length - 1; i++) {
        const [ax, ay] = r[i], [bx, by] = r[i + 1];
        if (ay <= y !== by <= y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, Math.floor(xs[k + 1])); x++) mask[y * W + x] = v;
    }
  }
}
// The chart decides what is land and what is water; the DEM decides how high or deep it is.
const mask = new Uint8Array(W * H);
fill(mask, 2, load('depthArea')); fill(mask, 2, load('dredged')); fill(mask, 1, load('land'));
const z = new Int16Array(W * H); let agree = 0, charted = 0, landC = 0;
for (let i = 0; i < z.length; i++) {
  let v = dem[i] - TIDE;
  if (mask[i]) { charted++; if ((mask[i] === 1) === v > 0) agree++; }
  if (mask[i] === 1) { v = Math.max(v, 0.8); landC++; } else if (mask[i] === 2) v = Math.min(v, -0.4);
  z[i] = Math.abs(v) < 12 ? Math.round(v * 10) : Math.round(v * 2) * 5;
}
console.log(`charted ${(charted / z.length * 100).toFixed(1)}%  land ${(landC / z.length * 100).toFixed(1)}%  chart/DEM shoreline agreement ${(agree / charted * 100).toFixed(2)}%`);

// ---- structures ------------------------------------------------------------------------------
const structures: Structure[] = [];
const kind = (p: any): Structure['k'] | null => {
  const c = p.CATSLC, wl = p.WATLEV;
  if (wl === 3 || wl === 4) return ['pier', 'wharf', 'breakwater', ' '].includes(c) ? 'ruin' : null;
  return c === 'pier' || c === 'wharf' ? 'pier' : c === 'breakwater' || c === 'groin' || c === 'fender' ? 'wall' : null;
};
const HT = { pier: 2.2, wall: 2.6, ruin: 0.4, pylon: 8, lowbridge: 5 };
const seenS = new Set<string>();
function add(k: Structure['k'], pts: number[][], closed: boolean, rad?: number) {
  let p = pts.map(([a, b]) => [X(a), Y(b)]);
  const same = p.length > 3 && Math.hypot(p[0][0] - p.at(-1)![0], p[0][1] - p.at(-1)![1]) < 0.5;
  if (same) { p = p.slice(0, -1); closed = true; }
  p = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.3);
  if (p.length < 2 || !p.some(([x, y]) => Math.abs(x) < W * dx / 2 && Math.abs(y) < H * dy / 2)) return;
  const flat = p.flat().map(r1), key = flat.slice(0, 6).join(); if (seenS.has(key)) return; seenS.add(key);
  structures.push({ k, r: rad ?? (closed ? 0.6 : k === 'wall' ? 2.5 : 1.5), h: HT[k], c: closed ? 1 : 0, p: flat });
}
for (const f of load('shoreLine')) { const k = kind(f.properties); if (k) for (const l of lines(f.geometry)) add(k, l, false); }
for (const f of load('shoreArea')) { const k = kind(f.properties); if (k) for (const p of polys(f.geometry)) add(k, p[0], true); }
for (const f of load('pylonArea')) for (const p of polys(f.geometry)) add('pylon', p[0], true, 1);
for (const f of load('bridgeArea')) {
  const p = f.properties, clr = p.VERCLR ?? p.VERCCL ?? null;
  if (/Bay Bridge|Golden Gate/.test(p.OBJNAM ?? '')) continue; // the big ones are modelled below
  if (clr === null || clr < 6) for (const q of polys(f.geometry)) add('lowbridge', q[0], true, 0.6);
}

// ---- navaids and hazards ---------------------------------------------------------------------
const zAt = (x: number, y: number) => { const c = Math.floor(x / dx + W / 2), r = Math.floor(H / 2 - y / dy); return c < 0 || r < 0 || c >= W || r >= H ? 99 : z[r * W + c] / 10; };
const navaids: Navaid[] = [], hazards: Hazard[] = [];
for (const [n, b] of [['buoyLateral', 1], ['buoySafe', 1], ['buoySpecial', 1], ['beacon', 0]] as const) for (const f of load(n)) {
  const [lo, la] = f.geometry.coordinates, x = X(lo), y = Y(la), c = String(f.properties.COLOUR ?? '');
  if (zAt(x, y) > -0.2 || navaids.some((q) => Math.hypot(q.x - x, q.y - y) < 8)) continue;
  navaids.push({ k: c === '3' ? 'red' : c === '4' ? 'green' : c.startsWith('6') ? 'yellow' : c === '1' ? 'white' : 'mixed', b, x: r1(x), y: r1(y), n: String(f.properties.OBJNAM ?? '').trim() });
}
for (const [n, r] of [['wreck', 10], ['rock', 5], ['obstruction', 6]] as const) for (const f of load(n)) {
  const [lo, la] = f.geometry.coordinates, x = X(lo), y = Y(la), p = f.properties;
  if (zAt(x, y) > -0.3 || (p.VALSOU ?? 0) > 3.5 || hazards.some((q) => Math.hypot(q.x - x, q.y - y) < 12)) continue;
  hazards.push({ k: n as Hazard['k'], x: r1(x), y: r1(y), r, awash: p.WATLEV === 4 || p.WATLEV === 5 ? 1 : 0 });
}

// ---- bridges (positions from the charted tower footprints, heights from published clearances) --
const P = (la: number, lo: number, h: number) => [r1(X(lo)), r1(Y(la)), h];
const bridges: Bridge[] = [
  { n: 'Golden Gate Bridge', w: 27, deck: [P(37.8073, -122.4752, 60), P(37.8108, -122.4767, 66), P(37.814, -122.4778, 70), P(37.8198, -122.4786, 74), P(37.8256, -122.4794, 70), P(37.829, -122.48, 66), P(37.8325, -122.4808, 62)], towers: [P(37.814, -122.4778, 227), P(37.8256, -122.4794, 227)] },
  { n: 'Bay Bridge', w: 22, deck: [P(37.7868, -122.39, 55), P(37.7906, -122.3859, 64), P(37.7956, -122.3806, 67), P(37.7982, -122.3778, 67), P(37.8008, -122.3751, 67), P(37.8056, -122.3699, 64), P(37.8082, -122.3672, 60), P(37.8094, -122.3657, 58)], towers: [P(37.7906, -122.3859, 160), P(37.7956, -122.3806, 160), P(37.8008, -122.3751, 160), P(37.8056, -122.3699, 160)] },
  { n: 'Bay Bridge East Span', w: 50, deck: [P(37.8126, -122.3633, 52), P(37.8154, -122.3584, 50), P(37.8173, -122.3549, 46), P(37.8188, -122.3501, 40), P(37.8197, -122.3447, 32), P(37.8207, -122.338, 20), P(37.8213, -122.333, 10)], towers: [P(37.8154, -122.3584, 160)] },
];

// ---- places, labels, anchorages --------------------------------------------------------------
const pl = (n: string, la: number, lo: number, mode: Place['mode'], sub: string): Place => ({ n, x: r1(X(lo)), y: r1(Y(la)), mode, sub });
const places: Place[] = [
  pl('Sausalito', 37.8563, -122.4775, 'dock', 'Marin'), pl('Pier 39', 37.8103, -122.4103, 'dock', 'San Francisco'),
  pl('Ferry Building', 37.7957, -122.3917, 'dock', 'San Francisco'), pl('Tiburon', 37.8727, -122.4552, 'dock', 'Marin'),
  pl('Ayala Cove', 37.8683, -122.4352, 'dock', 'Angel Island'), pl('South Beach Harbor', 37.7795, -122.3865, 'dock', 'San Francisco'),
  pl('Alcatraz Landing', 37.8272, -122.4208, 'dock', 'Alcatraz Island'), pl('Fort Baker', 37.8327, -122.4757, 'dock', 'Horseshoe Bay'),
  pl('Brickyard Cove', 37.9082, -122.3801, 'dock', 'Richmond'), pl('Berkeley Marina', 37.8658, -122.3185, 'dock', 'East Bay'),
  pl('Richardson Bay', 37.8655, -122.476, 'anchor', 'Anchorage'), pl('Clipper Cove', 37.8155, -122.3675, 'anchor', 'Treasure Island'),
  pl('Paradise Cove', 37.8965, -122.456, 'anchor', 'Tiburon Peninsula'), pl('Aquatic Park', 37.8085, -122.4245, 'anchor', 'San Francisco'),
  pl('Kirby Cove', 37.8262, -122.4893, 'anchor', 'Marin Headlands'),
];
const labels: Label[] = [];
const centre = (r: number[][]) => { let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { const k = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += k; cx += (r[i][0] + r[i + 1][0]) * k; cy += (r[i][1] + r[i + 1][1]) * k; } return [cx / (3 * a), cy / (3 * a), Math.abs(a)]; };
const best = new Map<string, [number, number, number, Label['k']]>();
for (const [n, k] of [['seaArea', 'water'], ['landRegion', 'land'], ['land', 'land']] as const) for (const f of load(n)) {
  const name = String(f.properties.OBJNAM ?? '').trim(); if (!name || /^Pier |Tower|Anchorage|Reservation|Recreation|Presidio of/.test(name)) continue;
  for (const p of polys(f.geometry)) { const c = centre(p[0].map(([a, b]) => [X(a), Y(b)])); if (Number.isFinite(c[0]) && c[2] > (best.get(name)?.[2] ?? 0)) best.set(name, [c[0], c[1], c[2], k]); }
}
for (const [n, [x, y, , k]] of best) if (Math.abs(x) < W * dx / 2 - 300 && Math.abs(y) < H * dy / 2 - 300) labels.push({ n, x: Math.round(x), y: Math.round(y), k });
const anchorages = load('anchorage').flatMap((f) => polys(f.geometry).map((p) => ({ n: String(f.properties.OBJNAM ?? '').replace('San Francisco Bay, ', ''), p: p[0].filter((_, i, a) => a.length < 60 || i % 3 === 0).flatMap(([a, b]) => [Math.round(X(a)), Math.round(Y(b))]) })));

// ---- tidal current ---------------------------------------------------------------------------
// Steady depth-averaged potential flow, div(h grad phi) = 0, driven through the Golden Gate. Real
// bathymetry shapes it (fast in the strait, slack in coves); the peak is scaled to a typical strong ebb.
const cw = 220, ch = 200, dep = new Float32Array(cw * ch);
for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) { let s = 0; for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) s += Math.max(0, -z[(r * 10 + j) * W + c * 10 + i] / 10); dep[r * cw + c] = s / 100 < 0.5 ? 0 : s / 100; }
for (let r = 0; r < ch; r++) dep[r * cw + cw - 1] = 0; // closed eastern edge
const phi = new Float64Array(cw * ch), fixed = new Uint8Array(cw * ch);
for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) if (r === 0 || c === 0 || r === ch - 1) { fixed[r * cw + c] = 1; phi[r * cw + c] = c * 100 < 7500 && r > 60 ? 0 : 1; }
const cond = (i: number, j: number) => (dep[i] && dep[j] ? (2 * dep[i] * dep[j]) / (dep[i] + dep[j]) : 0);
for (let it = 0; it < 6000; it++) for (let i = 0; i < phi.length; i++) {
  if (fixed[i] || !dep[i]) continue; let a = 0, b = 0;
  for (const j of [i - 1, i + 1, i - cw, i + cw]) { const k = cond(i, j); a += k; b += k * phi[j]; }
  if (a) phi[i] += 1.85 * (b / a - phi[i]);
}
const vel = new Float32Array(cw * ch * 2); const mags: number[] = [];
for (let r = 1; r < ch - 1; r++) for (let c = 1; c < cw - 1; c++) {
  const i = r * cw + c; if (!dep[i]) continue; const g = (j: number, s: number) => (dep[j] ? s * (phi[i] - phi[j]) : 0);
  vel[2 * i] = (g(i + 1, 1) + g(i - 1, -1)) / 2; vel[2 * i + 1] = (g(i - cw, 1) + g(i + cw, -1)) / 2;
}
for (let la = 37.816; la < 37.826; la += 0.0005) { const c = Math.floor(X(-122.479) / 100 / (dx / 10) + cw / 2), r = Math.floor(ch / 2 - Y(la) / 100 / (dy / 10)); mags.push(Math.hypot(vel[2 * (r * cw + c)], vel[2 * (r * cw + c) + 1])); }
// Bottom friction slows the shallows.
for (let i = 0; i < dep.length; i++) { const f = Math.min(1, dep[i] / 5); vel[2 * i] *= f; vel[2 * i + 1] *= f; }
const kv = 2.2 / Math.max(...mags), cur = new Int8Array(vel.length);
for (let i = 0; i < vel.length; i++) cur[i] = Math.round(Math.max(-3, Math.min(3, vel[i] * kv)) * CUR_SCALE);

// ---- pack ------------------------------------------------------------------------------------
const meta: Meta = {
  name: 'San Francisco Bay', lon0, lat0, w: W, h: H, dx, dy, curW: cw, curH: ch, structures, navaids, hazards, bridges, places, labels, anchorages, routes: [],
  attribution: 'Elevation: NOAA NCEI coastal DEMs. Chart features: NOAA Office of Coast Survey ENC. Not for navigation.',
};
const n = W * H, bin = new Uint8Array(n * 2 + cur.length);
for (let y = 0, i = 0; y < H; y++) for (let x = 0, p = 0; x < W; x++, i++) { const d = (z[i] - p) & 0xffff; p = z[i]; bin[i] = d & 255; bin[n + i] = d >> 8; }
bin.set(new Uint8Array(cur.buffer), n * 2);

// ---- traffic routes, planned over the finished world with big-ship margins ----------------------
const world = new World(meta, z, cur), planner = new Planner(world), ll = (la: number, lo: number) => [X(lo), Y(la)] as const;
const FB = ll(37.7962, -122.3885);
const wants: [TrafficRoute['k'], string, readonly (readonly number[])[], number][] = [
  ['ferry', 'Sausalito Ferry', [FB, ll(37.8553, -122.476)], 30], ['ferry', 'Tiburon Ferry', [FB, ll(37.8715, -122.4555)], 30],
  ['ferry', 'Vallejo Ferry', [FB, ll(37.832, -122.402), ll(37.9185, -122.43)], 40], ['ferry', 'Alcatraz Ferry', [ll(37.8112, -122.404), ll(37.8255, -122.4185)], 30],
  ['ferry', 'Alameda Ferry', [FB, ll(37.7925, -122.345)], 40],
  ['ship', 'Inbound container ship', [ll(37.806, -122.54), ll(37.8175, -122.4785), ll(37.8335, -122.425), ll(37.812, -122.39), ll(37.7982, -122.373), ll(37.7985, -122.345)], 60],
  ['ship', 'Outbound tanker', [ll(37.916, -122.436), ll(37.845, -122.405), ll(37.8345, -122.43), ll(37.8215, -122.479), ll(37.814, -122.54)], 60],
];
for (const [k, name, via, minClear] of wants) {
  const p: number[] = [];
  for (let i = 0; i + 1 < via.length; i++) { const q = planner.plan(via[i][0], via[i][1], via[i + 1][0], via[i + 1][1], { minClear, comfort: 250 }); if (!q) { console.log('NO ROUTE', name, i); break; } p.push(...q); }
  meta.routes.push({ k, n: name, p: p.map(Math.round).filter((_, i) => ((i / 2) | 0) % 3 === 0 || i >= p.length - 2) });
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(new URL('sfbay.json', out), JSON.stringify(meta));
fs.writeFileSync(new URL('sfbay.bin', out), zlib.gzipSync(bin, { level: 9 }));

// ---- report ----------------------------------------------------------------------------------
const back = unpack(meta, new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL('sfbay.bin', out)))));
if (back.z.some((v, i) => v !== z[i])) throw new Error('round trip failed');
const cnt = structures.reduce<Record<string, number>>((a, s) => ((a[s.k] = (a[s.k] ?? 0) + 1), a), {});
console.log({ dx, dy, cnt, navaids: navaids.length, hazards: hazards.length, labels: labels.length, anchorages: anchorages.length, routes: meta.routes.map((r) => [r.n, r.p.length / 2]), segs: world.segs.length });
for (const p of places) {
  let d = 1e9; for (const g of world.segs) if (g.s.k === 'pier') d = Math.min(d, segDist(p.x, p.y, g.ax, g.ay, g.bx, g.by));
  console.log(p.n.padEnd(20), p.mode, 'depth', world.depth(p.x, p.y).toFixed(1), 'clear', world.clearance(p.x, p.y), 'reach', world.reachable(p.x, p.y), 'pier', d.toFixed(0) + 'm', 'cur', world.peakCurrent(p.x, p.y).map((v) => v.toFixed(2)).join());
}
