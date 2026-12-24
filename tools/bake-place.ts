// Bakes a hand-drawn place into public/data/ and lists it in src/places.json:  node tools/bake-place.ts flamingo
// Drawings are in tools/places/, one file each. `--check` only checks; `--preview file.png` also writes a picture of it.
import { execFileSync } from 'node:child_process';
import { bake, check, ship } from './kit/place.ts';
import type { PlaceDef } from './kit/place.ts';

const id = process.argv[2], arg = (k: string) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1] ?? ''; };
const def = ((await import(`./places/${id}.ts`)) as { default: PlaceDef }).default, t = performance.now(), out = bake(def), { world: w, meta, b } = out;
console.log({ seconds: +((performance.now() - t) / 1000).toFixed(1), km: [(2 * w.halfX) / 1000, (2 * w.halfY) / 1000], structures: meta.structures.length, segments: w.segs.length, buildings: b.buildings.length, tall: b.buildings.filter((q) => q.h > 60).length, marks: meta.navaids.length, hazards: meta.hazards.length, drawbridges: meta.drawbridges?.length, spans: meta.spans?.length });
const png = arg('--preview'); if (png) { // the picture of the ground with depths, structures and marks drawn over it
  const S = b.pic.s, N = b.pic.t, img = Uint8Array.from(b.pic.rgb); for (let j = 0; j < N; j++) for (let i = 0; i < S; i++) { const x = ((i + 0.5) / S) * 2 * w.halfX - w.halfX, y = w.halfY - ((j + 0.5) / N) * 2 * w.halfY, d = w.depth(x, y); if (d <= 0) continue; const o = (j * S + i) * 3, k = Math.min(1, d / 14), ok = w.reachable(x, y); const c = d < 1.9 ? [190, 214, 190] : !ok ? [214, 150, 170] : [120 - 90 * k, 200 - 120 * k, 205 - 70 * k]; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; }
  const put = (x: number, y: number, c: number[], r = 0) => { const i0 = Math.floor(b.pic.px(x)), j0 = Math.floor(b.pic.py(y)); for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) if (i >= 0 && j >= 0 && i < S && j < N) { const o = (j * S + i) * 3; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; } };
  for (const g of w.segs) { const L = Math.hypot(g.bx - g.ax, g.by - g.ay), n = Math.ceil(L / 3) + 1; for (let k = 0; k <= n; k++) put(g.ax + ((g.bx - g.ax) * k) / n, g.ay + ((g.by - g.ay) * k) / n, g.s.k === 'pier' ? [60, 40, 20] : [30, 30, 30]); }
  for (const d of meta.drawbridges ?? []) for (let k = 0; k <= 20; k++) put(d.a[0] + ((d.b[0] - d.a[0]) * k) / 20, d.a[1] + ((d.b[1] - d.a[1]) * k) / 20, [255, 0, 200], 2); for (const s of meta.spans ?? []) for (let k = 3; k < s.p.length; k += 3) for (let q = 0; q <= 8; q++) put(s.p[k - 3] + ((s.p[k] - s.p[k - 3]) * q) / 8, s.p[k - 2] + ((s.p[k + 1] - s.p[k - 2]) * q) / 8, [70, 70, 80], 1);
  for (const a of meta.navaids) put(a.x, a.y, a.k === 'red' ? [220, 20, 20] : a.k === 'green' ? [0, 150, 60] : [240, 200, 0], 2); for (const h of meta.hazards) put(h.x, h.y, [120, 0, 160], 1); for (const p of meta.places) put(p.x, p.y, p.mode === 'dock' ? [255, 90, 0] : [0, 40, 255], 6); for (const r of meta.routes) for (let k = 0; k < r.p.length; k += 2) put(r.p[k], r.p[k + 1], [255, 255, 255]);
  execFileSync('convert', ['-size', `${S}x${N}`, '-depth', '8', 'rgb:-', png], { input: img, maxBuffer: 1e9 });
}
const bad = [...out.lost, ...check(out, def.start)]; for (const s of bad) console.log('PROBLEM', s); if (process.argv.includes('--check') || (bad.length && def.ready)) { if (bad.length) process.exitCode = 1; } else console.log('MB', ship(def, out));
