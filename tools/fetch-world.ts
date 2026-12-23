// Downloads the raw data behind the realistic view into data-raw/ (not committed):
// aerial photos (USGS NAIP), land cover (NLCD) and buildings (OpenStreetMap).
import fs from 'node:fs/promises';

const BB = [-122.55, 37.74, -122.3, 37.92], OUT = new URL('../data-raw/world/', import.meta.url), UA = 'boat-game-map-bake/1.0', only = process.argv.slice(2);
await fs.mkdir(OUT, { recursive: true });
const want = (n: string) => !only.length || only.includes(n);
async function get(url: string, init: RequestInit = {}, tries = 7): Promise<Buffer> {
  for (let i = 1; ; i++) try {
    const r = await fetch(url, { ...init, headers: { 'user-agent': UA, ...init.headers }, signal: AbortSignal.timeout(110_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer());
  } catch (e) { if (i >= tries) throw e; await new Promise((ok) => setTimeout(ok, 4000 * i)); }
}
const pool = (n: number, jobs: (() => Promise<void>)[]) => Promise.all(Array.from({ length: n }, async () => { for (let j; (j = jobs.shift()); ) await j().catch((e) => { console.error('FAILED, run again to resume:', String(e)); process.exitCode = 1; }); }));
const have = (f: string) => fs.access(new URL(f, OUT)).then(() => true, () => false);
const all: Promise<unknown>[] = [];

if (want('photo')) { // 5 x 5 tiles of 1000 x 1000 px, about 4.4 m per pixel
  const N = 5, jobs: (() => Promise<void>)[] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) jobs.push(async () => {
    const f = `photo_${r}_${c}.jpg`; if (await have(f)) return; const w = (BB[2] - BB[0]) / N, h = (BB[3] - BB[1]) / N, b = [BB[0] + c * w, BB[3] - (r + 1) * h, BB[0] + (c + 1) * w, BB[3] - r * h];
    const q = new URLSearchParams({ bbox: b.join(','), bboxSR: '4326', imageSR: '4326', size: '1000,1000', format: 'jpg', compressionQuality: '92', adjustAspectRatio: 'false', f: 'image' });
    const d = await get(`https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?${q}`); if (d[0] !== 0xff) throw new Error(`not an image: ${d.subarray(0, 120)}`); await fs.writeFile(new URL(f, OUT), d); console.log(f, d.length);
  });
  all.push(pool(3, jobs));
}
if (want('cover')) all.push((async () => { const d = await get(`https://www.mrlc.gov/geoserver/mrlc_display/NLCD_2021_Land_Cover_L48/wms?service=WMS&version=1.1.1&request=GetMap&layers=NLCD_2021_Land_Cover_L48&styles=&bbox=${BB}&width=1100&height=1000&srs=EPSG:4326&format=image/png`); await fs.writeFile(new URL('cover.png', OUT), d); console.log('cover', d.length); })());
if (want('buildings')) { // one at a time: Overpass is a shared free service
  const jobs: (() => Promise<void>)[] = [], N = 4;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) jobs.push(async () => {
    const f = `bld4_${r}_${c}.json`; if (await have(f)) return; const w = (BB[2] - BB[0]) / N, h = (BB[3] - BB[1]) / N, b = [BB[1] + r * h, BB[0] + c * w, BB[1] + (r + 1) * h, BB[0] + (c + 1) * w];
    const d = await get('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:100];way["building"](${b});out tags geom qt;` }) }); const n = JSON.parse(d.toString()).elements.length; await fs.writeFile(new URL(f, OUT), d); console.log(f, n, d.length);
  });
  all.push(pool(1, jobs));
}
const res = await Promise.allSettled(all); for (const r of res) if (r.status === 'rejected') { console.error('FAILED', r.reason); process.exitCode = 1; }
