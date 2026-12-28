// Offline first-bounce irradiance for a unit white sky. Run after baking the map and city.
// node tools/kit/bounce.ts [place ...]   or add --check to compare with the committed data.
import fs from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { PLACES } from '../../src/places.ts';
import { unpack, type World } from '../../src/sim/world.ts';
import { unpackCity, type CityData } from '../../src/render/real/land.ts';

// Linear diffuse reflectance, indexed by map-kit cover. Last two entries are sand and water.
const surfaces = [
  [0.18, 0.15, 0.11], [0.17, 0.16, 0.15], [0.043, 0.078, 0.032],
  [0.12, 0.14, 0.05], [0.18, 0.19, 0.073], [0.15, 0.15, 0.10],
  [0.075, 0.105, 0.046], [0.46, 0.37, 0.25], [0.022, 0.068, 0.093],
];
const directions = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];

function bake(world: World, city: CityData): Buffer {
  const { halfX, halfY } = world;
  const step = Math.max(20, 2 * Math.max(halfX, halfY) / 768);
  const w = Math.ceil(2 * halfX / step), h = Math.ceil(2 * halfY / step);
  const dx = 2 * halfX / w, dy = 2 * halfY / h;
  const walls = new Float32Array(w * h), height = new Float32Array(w * h);
  const paint = new Float32Array(w * h * 3);
  function addWalls(x: number, y: number, area: number) {
    const col = Math.floor((x + halfX) / dx), row = Math.floor((halfY - y) / dy);
    if (col >= 0 && col < w && row >= 0 && row < h) walls[row * w + col] += area;
  }
  // Rectangular houses store half-metre dimensions. Polygon buildings store decimetre heights.
  for (let i = 0; i < city.n; i++) {
    addWalls(city.x[i] / city.k, city.y[i] / city.k, (city.w[i] + city.l[i]) * city.h[i] / 2);
  }
  const p = city.polys;
  for (let i = 0; i < p.length;) {
    const n = p[i++], z = p[i++] / 10;
    for (let j = 0; j < n; j++) {
      const a = i + 2 * j, b = i + 2 * ((j + 1) % n);
      const length = Math.hypot(p[a] - p[b], p[a+1] - p[b+1]) / city.k;
      addWalls((p[a] + p[b]) / (2 * city.k), (p[a+1] + p[b+1]) / (2 * city.k), length * z);
    }
    i += n * 2;
  }
  // Average four subcells to capture narrow strands and shorelines, then mix in visible facade area.
  for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i++) {
    for (let j = 0; j < 4; j++) {
      const u = (c + 0.25 + 0.5 * (j & 1)) / w, v = (r + 0.25 + 0.5 * (j >> 1)) / h;
      const z = world.height((2 * u - 1) * halfX, (1 - 2 * v) * halfY);
      const cover = city.cover[Math.floor(v * city.ch) * city.cw + Math.floor(u * city.cw)];
      const albedo = surfaces[z <= 0 ? 8 : !cover && z < 2.5 ? 7 : cover];
      height[i] += Math.max(0, z) * 0.25;
      for (let k = 0; k < 3; k++) paint[3*i+k] += 0.25 * albedo[k];
    }
    // More walls increase visible area but also restrict the sky lighting those walls.
    const density = walls[i] / (dx * dy);
    const fraction = density / (2 + density);
    for (let k = 0; k < 3; k++) {
      const facade = [0.48, 0.39, 0.30][k] / (1 + 0.9 * fraction);
      paint[3*i+k] += fraction * (facade - paint[3*i+k]);
    }
  }
  const data = Buffer.alloc(12 + paint.length);
  data.write('BNC1'); data.writeUInt32LE(w, 4); data.writeUInt32LE(h, 8);
  // Integrate local ground and the surrounding ring. Rising terrain and walls fill more
  // of the hemisphere. Divide by total weight so a uniform environment stays uniform.
  for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i++) {
    let red = 8 * paint[3*i], green = 8 * paint[3*i+1], blue = 8 * paint[3*i+2], sum = 8;
    for (const [x, y] of directions) {
      if (c+x < 0 || c+x >= w || r+y < 0 || r+y >= h) continue;
      const j = i + x + y*w;
      const rise = (height[j] - height[i]) / step + Math.min(1, walls[j] / (4 * dx * dy));
      const weight = (x && y ? 0.5 : 1) * Math.min(2, Math.max(0, 1 + rise));
      red += weight * paint[3*j]; green += weight * paint[3*j+1]; blue += weight * paint[3*j+2]; sum += weight;
    }
    const scale = 255 / sum;
    data[12+3*i] = Math.round(red * scale); data[13+3*i] = Math.round(green * scale); data[14+3*i] = Math.round(blue * scale);
  }
  return data;
}

const dir = new URL('../../public/data/', import.meta.url);
const read = (name: string) => fs.readFileSync(new URL(name, dir));
const unpackFile = (name: string) => new Uint8Array(gunzipSync(read(name)));
const check = process.argv.includes('--check');
const ids = process.argv.slice(2).filter(id => id !== '--check');
for (const id of ids.length ? ids : PLACES.map(p => p.id)) {
  const place = PLACES.find(p => p.id === id);
  if (!place) throw new Error('Unknown place ' + id);
  const start = performance.now();
  const world = unpack(JSON.parse(read(place.map).toString()), unpackFile(place.bin));
  const data = bake(world, unpackCity(unpackFile(place.city)));
  const name = id + '-bounce.bin';
  const packed = check ? read(name) : gzipSync(data, { level: 9 });
  if (packed.length >= 1_000_000 || !gunzipSync(packed).equals(data)) throw new Error('Oversize or stale ' + name);
  if (!check) fs.writeFileSync(new URL(name, dir), packed);
  console.log(id, data.readUInt32LE(4), data.readUInt32LE(8), packed.length, Math.round(performance.now() - start), 'ms');
}
