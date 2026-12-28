// Rebuild with node tools/kit/show-texture.mjs (Node 24+).
// Original six-board teak tile. RGB is sRGB colour and alpha carries linear roughness.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { constants, zstdCompressSync } from 'node:zlib';
import { SRGBColorSpace } from 'three';
import { KTX2Exporter } from 'three/addons/exporters/KTX2Exporter.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { KHR_SUPERCOMPRESSION_ZSTD, read, write } from 'three/addons/libs/ktx-parse.module.js';
import { teakTexture } from '../../src/render/real/textures.ts';

const linear = Array.from({ length: 256 }, (_, i) => {
  const x = i / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
});
const srgb = (x) => Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));

// Average in linear light so dark seams keep the same contrast across mip levels.
// The last two levels are a single pixel wide.
function shrink({ data, width, height }) {
  const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1);
  const pixels = new Uint8Array(w * h * 4);
  const right = width > 1 ? 4 : 0, down = height > 1 ? width * 4 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * width + x) * 8, j = (y * w + x) * 4;
    for (let c = 0; c < 4; c++) {
      const a = data[i + c], b = data[i + c + right], d = data[i + c + down], e = data[i + c + right + down];
      pixels[j + c] = c === 3 ? Math.round((a + b + d + e) / 4)
        : srgb((linear[a] + linear[b] + linear[d] + linear[e]) / 4);
    }
  }
  return { data: pixels, width: w, height: h };
}

const source = teakTexture('balanced');
const container = read(await new KTX2Exporter().parse(source));
const levels = [source.image];
while (levels.at(-1).width > 1 || levels.at(-1).height > 1) levels.push(shrink(levels.at(-1)));
container.supercompressionScheme = KHR_SUPERCOMPRESSION_ZSTD;
container.levelCount = levels.length;
container.levels = levels.map(({ data }) => ({
  levelData: zstdCompressSync(data, { params: { [constants.ZSTD_c_compressionLevel]: 16 } }),
  uncompressedByteLength: data.byteLength,
}));
const bytes = write(container);

// Exercise the game's actual decoder with all optional GPU formats disabled.
const loader = new KTX2Loader().detectSupport({ extensions: { has: () => false } });
const decoded = await new Promise((resolve, reject) => loader.parse(bytes.buffer, resolve, reject));
assert.equal(decoded.colorSpace, SRGBColorSpace);
assert.equal(decoded.mipmaps.length, levels.length);
for (const [i, { data, width, height }] of levels.entries()) {
  assert.equal(decoded.mipmaps[i].width, width);
  assert.equal(decoded.mipmaps[i].height, height);
  assert.deepEqual(decoded.mipmaps[i].data, data);
}
decoded.dispose();
source.dispose();
loader.dispose();

const dir = new URL('../../public/models/', import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL('teak.ktx2', dir), bytes);
console.log('teak.ktx2', bytes.length, 'bytes, verified', levels.length, 'mip levels');
