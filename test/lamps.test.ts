// The city's own light at night: which lamps are listed where, the glow of a whole map, and that none of it shows without the switch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { City, unpackStreets } from '../src/sim/city.ts';
import { placeInfo } from '../src/places.ts';
import { drawing } from '../src/render/level.ts';
import { air } from '../src/render/real/air.ts';
import { bakeGlow, streetLamps } from '../src/render/real/glow.ts';
import { HUES, Lamps, REACH, globe, hueOf, shopLamp, streetLamp, uLamps } from '../src/render/real/lamps.ts';
import type { Lamp } from '../src/render/real/lamps.ts';
import { roadMaterial } from '../src/render/real/streets.ts';
import { loadWorld } from './load.ts';

const g = globalThis as unknown as Record<string, unknown>;
/** Runs something as the game would with this link and these graphics. */
const as = (look: string, level: typeof drawing.level, f: () => void) => { const was = [g.location, drawing.level] as const; g.location = { search: look }; drawing.level = level; try { f(); } finally { g.location = was[0]; drawing.level = was[1]; } };
/** The lamps listed for a spot, read back the way the shader does. */
function listed(x: number, y: number): number[] {
  const t = uLamps.uLampT.value.image as { data: Float32Array; width: number }, O = uLamps.uLampO.value, i = Math.floor((x - O.x) * O.z), j = Math.floor((-y - O.y) * O.z), out: number[] = [];
  for (let k = 0; k < 12; k++) { const n = t.data[(t.width * (3 + j) + i * 3) * 4 + k]; if (n < 0) break; out.push(n); } return out;
}
const at = (n: number) => { const t = uLamps.uLampT.value.image as { data: Float32Array }; return { x: t.data[n * 4], y: -t.data[n * 4 + 2], r: t.data[n * 4 + 3] }; };

test('every lamp that reaches a spot is on its list, wherever on the map it is', () => as('?look=next', 'full', () => {
  for (const [X, Y] of [[1909, 3213], [-11446, -5230], [0, 0]]) {
    const L = new Lamps(), lamps: Lamp[] = []; for (let i = 0; i < 60; i++) lamps.push(streetLamp(X + ((i * 37) % 300) - 150, Y + ((i * 61) % 300) - 150, 5, i, 0.5)); lamps.forEach((l, i) => { if (i % 2) L.add(l); });
    L.update(X, Y, 1, 1, () => lamps.filter((_, i) => !(i % 2))); assert.equal(L.count, 60);
    for (let i = 0; i < 40; i++) { const x = X + ((i * 53) % 280) - 140, y = Y + ((i * 71) % 280) - 140, near = lamps.filter((l) => Math.hypot(l.x - x, l.y - y) < l.r), got = listed(x, y).map(at); if (near.length > 12) continue; for (const l of near) assert.ok(got.some((q) => Math.hypot(q.x - l.x, q.y - l.y) < 0.01), `a lamp ${Math.hypot(l.x - x, l.y - y).toFixed(0)} m off is missing at ${X}, ${Y}`); }
    L.dispose();
  }
}));
test('where too many reach, the strongest stay, and a lamp knocked over goes out', () => as('?look=next', 'full', () => {
  const L = new Lamps(), l = globe(3, 4, 5, 0), many = Array.from({ length: 40 }, (_, i) => globe(20 * Math.cos(i), 20 * Math.sin(i), 5, 1)); L.add(l); L.update(0, 0, 1, 1, () => many);
  const got = listed(3, 4); assert.equal(got.length, 12); assert.deepEqual([at(got[0]).x, at(got[0]).y], [3, 4]);
  l.z = -1e4; L.update(0, 0, 1, 2, () => []); assert.equal(L.count, 0); assert.equal(listed(3, 4).length, 0); L.dispose();
}));
test('a shop lights the pavement before it, not the rooms behind', () => as('?look=next', 'full', () => {
  const L = new Lamps(), s = shopLamp({ x: 0, y: 0, z: 0, a: 0, w: 6, look: 0.5 }, [0.3, 0.3, 0.3]); L.update(0, 0, 1, 1, () => [s]); assert.equal(listed(0, 6).length, 1); assert.equal(listed(0, -13).length, 0); L.dispose();
}));
test('by day nothing is listed', () => as('?look=next', 'full', () => { const L = new Lamps(); L.add(globe(0, 0, 5, 0)); L.update(0, 0, 0, 1, () => []); assert.equal(L.count, 0); assert.equal(uLamps.uLampO.value.w, 0); L.dispose(); }));
test('neighbourhoods keep to one hue, and all three are about', () => {
  const n = [0, 0, 0]; for (let x = 0; x < 20_000; x += 520) for (let y = 0; y < 20_000; y += 520) n[hueOf(x + 5, y + 5)]++; const all = n[0] + n[1] + n[2]; assert.ok(n[0] > all * 0.5 && n[1] > all * 0.05 && n[2] > all * 0.05, n.join()); assert.equal(hueOf(10, 10), hueOf(500, 500)); assert.equal(HUES.length, 3);
});

test('the glow of Empire Harbor follows its streets', () => {
  const w = loadWorld('empire-harbor'), here = placeInfo('empire-harbor'), city = new City(w, unpackStreets(new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/${here.streets}`, import.meta.url)))))), rows = streetLamps(w, city), G = bakeGlow(w, rows, [], 512);
  assert.ok(rows.length / 4 > 40_000, `${rows.length / 4} lamps`); const look = (x: number, y: number) => { const i = Math.floor(((x + w.halfX) / (2 * w.halfX)) * 512), j = Math.floor(((w.halfY - y) / (2 * w.halfY)) * 512); return [...G.data.subarray((j * 512 + i) * 4, (j * 512 + i) * 4 + 4)]; };
  const town = look(1909, 3213), sea = look(-800, 3000); assert.ok(town[0] > 90 && town[0] < 255, `Midtown ${town}`); assert.deepEqual(sea.slice(0, 3), [0, 0, 0]); assert.ok(Math.abs(town[3] - w.height(1909, 3213)) < 3, 'and it knows how high the ground is');
  for (let i = 0; i < rows.length; i += 4000) assert.ok(look(rows[i], rows[i + 1])[0] > 10, 'every lamp shows');
});

/** The shader a material ends up with. */
const shader = (m: THREE.Material) => { const s = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, THREE.IUniform> }; m.onBeforeCompile(s as never, null as never); return s; };
test('lamps are in the shaders with the switch on, and nowhere without it', () => {
  const plain = () => air(new THREE.MeshStandardMaterial(), 'plain');
  for (const look of ['', '?look=old']) for (const level of ['full', 'balanced', 'light'] as const) as(look, level, () => { for (const m of [plain(), roadMaterial()]) { const s = shader(m); assert.ok(!('uLampT' in s.uniforms) && !s.fragmentShader.includes('uLampT'), `${look} ${level}`); assert.ok(!m.customProgramCacheKey().includes('lamps')); } });
  as('?look=next', 'light', () => assert.ok(!shader(plain()).fragmentShader.includes('uLampT')));
  as('?look=next', 'full', () => { const s = shader(plain()).fragmentShader; assert.ok(s.includes('RE_Direct(directLight, geometryPosition') && s.includes('#define STREETLIT 0.0') && s.includes('texelFetch(uLampT')); assert.ok(shader(roadMaterial()).fragmentShader.includes('1.0 - lampNear(vWp)'), 'main roads keep their own pools far off'); });
  as('?look=next', 'balanced', () => { const s = shader(plain()).fragmentShader; assert.ok(s.includes('vec3 pool = texture2D(uLampT') && !s.includes('texelFetch(uLampT')); });
  assert.ok(REACH > 200);
});
