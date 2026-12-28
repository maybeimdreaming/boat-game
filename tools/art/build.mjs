// Makes public/art: surfaces as KTX2 in two sizes, src/render/real/art-list.ts and public/art/SOURCES.txt.
//   npm i --no-save ktx2-encoder sharp     (only this tool needs them, so the game doesn't list them)
//   node tools/art/build.mjs [name ...]    (only those surfaces; without names, whatever is missing. The lists are always written again)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';
import { SKINS } from './list.mjs';
import { own } from './own.mjs';

const ROOT = new URL('../../', import.meta.url).pathname, OUT = `${ROOT}public/art/`, CACHE = `${ROOT}.art/`, only = process.argv.slice(2), FULL = 1024;
for (const d of [`${OUT}skins`, `${OUT}models`, CACHE]) fs.mkdirSync(d, { recursive: true });
async function get(url) { const f = CACHE + createHash('sha256').update(url).digest('hex').slice(0, 16); if (!fs.existsSync(f)) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); } return fs.readFileSync(f); }
const raw = (b, n, k) => sharp(b).resize(n, n).removeAlpha().toColourspace(k === 1 ? 'b-w' : 'srgb').raw().toBuffer();
/** Colour and slope pictures of a photographed surface, packed as the game wants them. */
async function photographed(id, n) {
  const files = JSON.parse(await get(`https://api.polyhaven.com/files/${id}`)), at = (k) => files[k]?.['1k']?.jpg?.url ?? files[k]?.['1k']?.png?.url, pic = async (k, c) => (at(k) ? raw(await get(at(k)), n, c) : null);
  const d = await pic('Diffuse', 3), g = await pic('nor_gl', 3), r = await pic('Rough', 1), a = await pic('AO', 1), c = Buffer.alloc(n * n * 4), s = Buffer.alloc(n * n * 4); if (!d || !g) throw new Error(`${id} has no colour or slope`);
  for (let i = 0; i < n * n; i++) { for (let j = 0; j < 3; j++) c[4 * i + j] = d[3 * i + j]; c[4 * i + 3] = 255; s[4 * i] = g[3 * i]; s[4 * i + 1] = g[3 * i + 1]; s[4 * i + 2] = r ? r[i] : 230; s[4 * i + 3] = a ? a[i] : 255; } return { c, s };
}
const ktx = (px, n, colour) => encodeToKTX2(new Uint8Array(px), { imageDecoder: async (b) => ({ data: b, width: n, height: n }), generateMipmap: true, ...(colour ? { isUASTC: false, qualityLevel: 190, compressionLevel: 2, isSetKTX2SRGBTransferFunc: true, isPerceptual: true } : { isUASTC: true, needSupercompression: true, enableRDO: true, rdoQualityLevel: 1.5, isSetKTX2SRGBTransferFunc: false, isPerceptual: false }) });
const half = (px, n) => { const m = n / 2, o = Buffer.alloc(m * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let j = 0; j < 4; j++) { const a = (2 * y * n + 2 * x) * 4 + j; o[(y * m + x) * 4 + j] = (px[a] + px[a + 4] + px[a + 4 * n] + px[a + 4 * n + 4] + 2) >> 2; } return o; };

const meta = `${ROOT}tools/art/made.json`, made = fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta)) : { skins: {}, models: {} };
for (const [name, q] of Object.entries(SKINS)) {
  if (only.length ? !only.includes(name) : made.skins[name] && fs.existsSync(`${OUT}skins/${name}-c.ktx2`)) continue;
  const { c, s } = q.own ? own[q.own](FULL) : await photographed(q.poly, FULL), sum = [0, 0, 0]; for (let i = 0; i < c.length; i += 4) for (let j = 0; j < 3; j++) sum[j] += (c[i + j] / 255) ** 2.2;
  for (const [k, px] of [['c', c], ['n', s]]) { const a = await ktx(px, FULL, k === 'c'), b = await ktx(half(px, FULL), FULL / 2, k === 'c'); fs.writeFileSync(`${OUT}skins/${name}-${k}.ktx2`, a); fs.writeFileSync(`${OUT}skins/${name}-${k}-s.ktx2`, b); console.log(name, k, a.length, b.length); }
  const who = q.poly ? Object.keys(JSON.parse(await get(`https://api.polyhaven.com/info/${q.poly}`)).authors).join(', ') : null;
  made.skins[name] = { mean: sum.map((v) => +(v / (FULL * FULL)).toFixed(4)), ...(who ? { who } : {}) }; if (process.env.PEEK) await sharp(c, { raw: { width: FULL, height: FULL, channels: 4 } }).png().toFile(`${CACHE}${name}.png`);
}
for (const n of Object.keys(made.skins)) if (!SKINS[n]) { delete made.skins[n]; for (const k of ['c', 'c-s', 'n', 'n-s']) fs.rmSync(`${OUT}skins/${n}-${k}.ktx2`, { force: true }); }
fs.writeFileSync(meta, JSON.stringify(made, null, 1) + '\n'); const cap = (s) => s[0].toUpperCase() + s.slice(1);
fs.writeFileSync(`${ROOT}src/render/real/art-list.ts`, `// Written by tools/art/build.mjs. Change tools/art/list.mjs and run that instead.
/** Surfaces: metres one picture covers, and its average colour. */
export const SKINS = {\n${Object.entries(SKINS).map(([n, q]) => `  /** ${cap(q.what)}. */ ${n}: { metres: ${q.metres}, mean: [${made.skins[n].mean.join(', ')}] },\n`).join('')}};
/** Models: triangles at each level. */
export const MODELS = {\n${Object.entries(made.models).map(([n, q]) => `  /** ${cap(q.what)}. */ ${n}: { full: ${q.full}, balanced: ${q.balanced}, light: ${q.light} },\n`).join('')}};
`);
fs.writeFileSync(`${OUT}SOURCES.txt`, `Where the surfaces and models in this folder come from.
Written by tools/art/build.mjs. Change it there.

Every one was made for this game or was given away under CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/): free to use, with no
royalties and no credit required. They were resized and compressed.

${Object.entries(SKINS).map(([n, q]) => `skins/${n} - ${q.what}\n${q.poly ? `CC0 1.0, by ${made.skins[n].who}\nhttps://polyhaven.com/a/${q.poly}` : 'Made for this game, tools/art/own.mjs'}\n`).join('\n')}
${Object.entries(made.models).map(([n, q]) => `models/${n} - ${q.what}\n${q.from}\n`).join('\n')}`);
