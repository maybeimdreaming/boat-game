// Picks where the things worth finding in each city go, and writes src/sim/finds.json. Run it after changing a place: node tools/finds.ts
import fs from 'node:fs';
import zlib from 'node:zlib';
import { loadWorld } from '../test/load.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { City, PATCH, unpackStreets } from '../src/sim/city.ts';
import { EVERYWHERE, ROOM, wanted } from '../src/sim/finds.ts';
import type { Find, FindKind } from '../src/sim/finds.ts';
import { PLACES } from '../src/places.ts';

const NOW = new URL('../src/sim/finds.json', import.meta.url), was = JSON.parse(fs.readFileSync(NOW, 'utf8')) as Record<string, Find[]>;
const out: Record<string, Find[]> = {}, open = (f: string) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url))));
for (const p of PLACES) {
  if (!p.streets) continue; const w = loadWorld(p.id), c = new City(w, unpackStreets(open(p.streets)), unpackCity(open(p.city))), docks = w.meta.places.filter((q) => q.mode === 'dock'), found: Find[] = [];
  // Patches near a dock with shops about, the liveliest and nearest first.
  const all: { x: number; y: number; s: number; shops: number; d: number }[] = []; for (let i = Math.floor(-w.halfX / PATCH); i <= w.halfX / PATCH; i++) for (let j = Math.floor(-w.halfY / PATCH); j <= w.halfY / PATCH; j++) { const x = (i + 0.5) * PATCH, y = (j + 0.5) * PATCH, d = Math.min(...docks.map((q) => Math.hypot(q.x - x, q.y - y))); if (d > 3600) continue; const shops = c.shops(i, j).length; all.push({ x, y, shops, d, s: Math.min(shops, 40) / 40 - d / 2600 }); }
  all.sort((a, b) => b.s - a.s);
  /** Whether there is room for it, on level ground beside a street, clear of houses, docks and landmarks. */
  const fits = (kind: FindKind, x: number, y: number) => {
    const R = ROOM[kind]; if (w.height(x, y) < 1.2 || c.housed(x, y, R)) return false; const k = c.kerb(x, y, R + 16); if (k < R + 3 || k > R + 14) return false;
    let lo = 1e9, hi = -1e9; for (let a = 0; a < 12; a++) for (const r of [R * 0.5, R]) { const h = w.height(x + r * Math.cos(a / 1.91), y + r * Math.sin(a / 1.91)); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (lo < 1 || hi - lo > (kind === 'yarn' ? 0.5 : 1.2)) return false;
    return !(w.meta.sights ?? []).some((s) => Math.hypot(s.x - x, s.y - y) < R + 60) && w.structDist(x, y, R + 12) >= R + 10;
  };
  // Whatever still fits where it is stays there. Players may know it by now.
  for (const f of was[p.id] ?? []) if (wanted(p.id).includes(f.kind) && fits(f.kind, f.x, f.y)) found.push(f); const kept = found.length;
  // What every city has goes first, so that adding something to one city moves nothing.
  const big = (l: readonly FindKind[]) => [...l].sort((a, b) => ROOM[b] - ROOM[a]), only = wanted(p.id).slice(EVERYWHERE.length);
  for (const kind of [...big(EVERYWHERE), ...big(only)]) {
    if (found.some((f) => f.kind === kind)) continue;
    const R = ROOM[kind], own = only.includes(kind); let done = false;
    for (const apart of own ? [900, 600, 400, 250] : [1200, 700, 350]) { if (done) break; for (const q of all) {
      if (done) break; if (!own && q.d > 2600) continue; if (kind !== 'drivein' && kind !== 'court' && q.shops < 4) continue; for (let u = -90; u <= 90 && !done; u += 15) for (let v = -90; v <= 90; v += 15) {
        const x = q.x + u, y = q.y + v; if (found.some((f) => Math.hypot(f.x - x, f.y - y) < apart)) continue; if (!fits(kind, x, y)) continue;
        let a = 0, m = 1e9; for (let t = 0; t < 32; t++) { const b = (t / 32) * 2 * Math.PI, e = c.kerb(x + Math.sin(b) * (R + 1), y + Math.cos(b) * (R + 1), 30); if (e < m) { m = e; a = b; } }
        found.push({ kind, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, a: Math.round(a * 1000) / 1000 }); done = true; break;
      } } }
    if (!done) console.log(`${p.id}: no room for ${kind}`);
  }
  const place = wanted(p.id); found.sort((a, b) => place.indexOf(a.kind) - place.indexOf(b.kind)); out[p.id] = found; console.log(p.id, `${kept} of ${found.length} stayed:`, found.map((f) => `${f.kind} ${f.x},${f.y}`).join(' | '));
}
fs.writeFileSync(NOW, JSON.stringify(out).replace(/\},\{/g, '},\n{').replace(/\],"/g, '],\n"') + '\n');
