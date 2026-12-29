// The ground of real materials, the rocks and what grows on it: that the shaders fit together, that nothing shows without the switch, and what it costs.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { LEVELS, drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { drawnGround } from '../src/render/real/city.ts';
import { EARTH, GROWS } from '../src/render/real/earth.ts';
import { grass } from '../src/render/real/grass.ts';
import { groundMaterial } from '../src/render/real/ground.ts';
import { STEEP, bed, outcrops, rockMaterial, rockShape } from '../src/render/real/rocks.ts';
import { dropSurfaces, stack } from '../src/render/real/surfaces.ts';
import { undergrowth } from '../src/render/real/undergrowth.ts';
import { loadWorld } from './load.ts';

const g = globalThis as unknown as { location?: { search: string } };
const as = <V>(level: Level, look: string, go: () => V): V => { const was = drawing.level, loc = g.location; drawing.level = level; g.location = { search: look }; try { return go(); } finally { drawing.level = was; g.location = loc; dropSurfaces(); } };
const built = (m: T.Material) => { const s = { vertexShader: T.ShaderLib.standard.vertexShader, fragmentShader: T.ShaderLib.standard.fragmentShader, uniforms: {} as Record<string, T.IUniform> }; m.onBeforeCompile(s as never, {} as T.WebGLRenderer); return s; };
const even = (s: string) => { for (const [a, b] of ['{}', '()', '[]']) assert.equal(s.split(a).length, s.split(b).length, a + b); assert.ok(!/undefined|NaN/.test(s)); };

test('the real ground is there unless ?look=old asks for the one before, and never on Light', () => {
  for (const level of LEVELS) { const plain = as(level, '?look=old', () => built(groundMaterial({}, level !== 'full')).fragmentShader), real = as(level, '', () => built(groundMaterial({}, level !== 'full')).fragmentShader); assert.ok(!plain.includes('uEarthC')); if (level === 'light') assert.equal(real, plain); else { assert.match(real, /uEarthC/); even(real); assert.equal(/#define EARTH_FINE/.test(real), level === 'full'); } }
});
test('the two rules for what grows where read the same maps with the same limits', () => {
  const s = as('full', '', () => built(groundMaterial({}, false)).fragmentShader); for (const t of ['smoothstep(3.0, 8.0, hgt)', 'float lawnish(vec3 ph, float more)', 'lawnish(ph, ', 'smoothstep(-0.012, 0.055, ph.r - ph.g + (n3 - 0.5) * 0.05 + (n1 - 0.5) * 0.05', 'n1 * 0.30 + n2 * 0.22 + n4 * 0.26 + n3 * 0.22', 'vec3(0.052, 0.088, 0.024), vec3(0.108, 0.150, 0.046)', 'vec3(0.185, 0.150, 0.074), vec3(0.310, 0.245, 0.118)']) { assert.ok(s.includes(t), `ground: ${t}`); assert.ok(GROWS.includes(t), `plants: ${t}`); }
});
test('nine kinds of ground go into one pair of pictures, fetched once, and none on Light', async (t) => {
  const doc = Reflect.get(globalThis, 'document'), asked: string[] = []; t.after(() => { Reflect.set(globalThis, 'document', doc); Reflect.deleteProperty(globalThis, 'createImageBitmap'); dropSurfaces(); });
  Object.assign(globalThis, { document: { baseURI: 'https://local.invalid/game/', createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(77) }) }) }) }, createImageBitmap: async () => ({}) }); t.mock.method(globalThis, 'fetch', async (u: URL) => { asked.push(String(u)); return new Response('x'); });
  const was = drawing.level; try { drawing.level = 'balanced'; const s = stack(EARTH); assert.equal(stack(EARTH), s); assert.equal(await s.ready, true); assert.equal(s.have.value, 1); assert.equal(asked.length, EARTH.length * 2); assert.equal(s.map.value.image.depth, EARTH.length); assert.equal(s.map.value.image.data!.length, 512 * 512 * 4 * EARTH.length); assert.equal(s.detail.value.image.data!.length, 512 * 512 * 2 * EARTH.length); asked.length = 0; drawing.level = 'light'; assert.equal(await stack(EARTH).ready, false); assert.equal(asked.length, 0); } finally { drawing.level = was; }
});
test('rocks are closed, about as big as asked, and outcrops keep to hillsides too steep to drive on', () => {
  for (const n of [11, 23, 37]) { const r = rockShape(n, 2), p = r.attributes.position; assert.ok(r.index!.count / 3 <= 320); for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)); assert.ok(d > 0.5 && d < 1.15, String(d)); } }
  const w = loadWorld('foghorn'), all = outcrops(w, () => true, 1); assert.ok(all.length > 5); let n = 0;
  for (const c of all.slice(0, 12)) { const a = c.make(); assert.deepEqual(a, c.make()); assert.ok(a.length / 16 <= 910); for (let i = 0; i < a.length; i += 16) { const x = a[i + 12], y = -a[i + 14]; n++; assert.ok(w.height(x, y) > 1.5, 'on land'); let most = 0; for (let v = -30; v <= 30; v += 10) for (let u = -30; u <= 30; u += 10) most = Math.max(most, Math.hypot(w.height(x + u + 10, y + v) - w.height(x + u - 10, y + v), w.height(x + u, y + v + 10) - w.height(x + u, y + v - 10)) / 20); assert.ok(most > STEEP * 0.8, `slope ${most}`); } } assert.ok(n > 50);
  const one = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 2, -7, 1], b = bed([...one], 3); assert.equal(b[12], 5); assert.equal(b[14], -7); assert.ok(b[13] < 2 && b[13] > 1.5, 'sunk in, not floating');
});
test('plants stand on the ground that is drawn, where nothing else stands, the same every time, and thin out within their share', () => {
  const w = loadWorld('foghorn'), x = -10253, y = -1700; for (const [level, most] of [['full', 330_000], ['balanced', 34_000]] as const) as(level, '', () => {
    const free = (u: number) => u < x + 20, make = () => [grass(w, free), ...undergrowth(w, free)], a = make(), b = make(); let tris = 0;
    a.forEach((q, i) => { q.update(x, y, 1e4); b[i].update(x + 90, y, 1e4); b[i].update(x, y, 1e4); const geo = q.mesh.geometry as T.InstancedBufferGeometry, at = geo.attributes.aAt; assert.equal(q.count, b[i].count); assert.ok(q.count > 20); tris += (q.count * geo.index!.count) / 3; for (let k = 0; k < q.count; k += 7) { const px = at.getX(k), pz = at.getZ(k); assert.ok(px < x + 20); assert.ok(Math.abs(at.getY(k) - drawnGround(w, px, -pz)) < 0.01); assert.ok(Math.hypot(px - x, pz + y) < 125); }
      const s = built(q.mesh.material as T.Material); even(s.vertexShader); even(s.fragmentShader); assert.match(s.fragmentShader, i ? /pic\.a < 0\.5\) discard/ : /vBloom\) > 0\.3\) discard/); });
    assert.ok(tris < most, `${level}: ${Math.round(tris)} triangles`); console.error(`${level}: ${a.map((q) => q.count).join(' + ')} plants, ${Math.round(tris / 1000)}k triangles`);
  });
  as('full', '', () => even(built(rockMaterial()).fragmentShader));
});
