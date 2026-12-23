// Downloads the raw NOAA data for a region into data-raw/ (not committed).
// Elevation: NCEI coastal DEMs. Chart features: NOAA ENC Direct to GIS.
import fs from 'node:fs/promises';

const BBOX = [-122.55, 37.74, -122.3, 37.92];
const OUT = new URL('../data-raw/', import.meta.url);
const DEM = 'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer/exportImage';
const ENC = 'https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_harbour/MapServer';

// Layer ids in ENC Direct's harbour-scale service.
const LAYERS: Record<string, number> = {
  beacon: 1, buoyLateral: 6, buoySafe: 7, buoySpecial: 8, obstruction: 33, rock: 34, wreck: 36,
  shoreLine: 85, shoreArea: 138, bridgeArea: 141, pylonArea: 149, anchorage: 186,
  depthArea: 227, dredged: 228, land: 233, landRegion: 234, seaArea: 237,
};

type Job = () => Promise<void>;
const jobs: Job[] = [];
await fs.mkdir(OUT, { recursive: true });

async function get(url: string, tries = 3): Promise<Response> {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(100_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r;
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${e}`);
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function query(layer: number, b: number[]): Promise<any[]> {
  const q = new URLSearchParams({
    where: '1=1', geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', outFields: '*', f: 'geojson',
  });
  const d: any = await (await get(`${ENC}/${layer}/query?${q}`)).json();
  if (d.error) throw new Error(JSON.stringify(d.error));
  if (d.features.length < 1000 && !d.exceededTransferLimit) return d.features;
  // The service caps results at 1000 and does not page every layer, so split the area instead.
  const mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
  const parts = await Promise.all([[b[0], b[1], mx, my], [mx, b[1], b[2], my], [b[0], my, mx, b[3]], [mx, my, b[2], b[3]]].map((x) => query(layer, x)));
  const seen = new Map<string, any>();
  for (const f of parts.flat()) seen.set(JSON.stringify(f.geometry), f);
  return [...seen.values()];
}

jobs.push(async () => {
  const q = new URLSearchParams({
    bbox: BBOX.join(','), bboxSR: '4326', imageSR: '4326', size: '2200,2000', format: 'tiff',
    pixelType: 'F32', interpolation: 'RSP_BilinearInterpolation', f: 'image',
    adjustAspectRatio: 'false', // otherwise the service silently widens the area to keep pixels square
  });
  const buf = Buffer.from(await (await get(`${DEM}?${q}`)).arrayBuffer());
  await fs.writeFile(new URL('dem.tif', OUT), buf);
  console.log('dem', buf.length);
});
const only = process.argv.slice(2); // optional layer names to refresh, e.g. `dem`
for (const [name, id] of Object.entries(LAYERS)) jobs.push(async () => {
  const f = await query(id, BBOX);
  await fs.writeFile(new URL(`${name}.json`, OUT), JSON.stringify(f));
  console.log(name, f.length);
});

const todo = only.length ? jobs.filter((_, i) => only.includes(['dem', ...Object.keys(LAYERS)][i])) : jobs;
await Promise.all(Array.from({ length: 5 }, async () => { for (let j; (j = todo.shift()); ) await j(); }));
