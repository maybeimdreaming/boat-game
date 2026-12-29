import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Wardrobe, OUTFITS } from '../src/render/real/clothes.ts';
import { TOWN, personGeometry, personMaterial } from '../src/render/real/city.ts';
import { Crowd, crowdMaterial, pedestrian } from '../src/render/real/crowd.ts';
import { passenger, readyPeople } from '../src/render/real/passenger.ts';
import { sculpted } from '../src/render/real/human.ts';
import { B } from '../src/render/real/figure.ts';
import { HAIRS, SKINS, SOCK_BOY, stranger } from '../src/sim/look.ts';
import type { Look } from '../src/sim/look.ts';
import { LOOK as HIM } from '../src/sim/deckster.ts';
import { sizeOf } from '../src/render/real/crowd.ts';
import { DockLife } from '../src/render/real/docklife.ts';
import { lookFrom } from '../src/render/real/inview.ts';
import { STAYS } from '../src/render/walkers.ts';
import { loadWorld } from './load.ts';
import { drawing } from '../src/render/level.ts';

test('a full pavement gets distinct outfits even with identical seeds and keeps them as people leave', () => {
  const people = Array.from({ length: TOWN.full.people }, () => ({ look: 0.62 }));
  const kit = new Wardrobe(people.length);
  kit.update(people);
  const first = Array.from(kit.style.array);
  assert.equal(new Set(first).size, people.length);
  assert.ok(first.every(i => i >= 0 && i < OUTFITS));
  assert.equal(new Set(first.slice(0,12).map(i => i % 12)).size, 12);
  assert.equal(new Set(first.slice(0,12).map(i => Math.floor(i / 60))).size, 4);
  const version = kit.style.version;
  kit.update(people);
  assert.equal(kit.style.version, version);
  kit.update([{ look: 0.62 }, ...people.slice(0,-1)]);
  assert.deepEqual(Array.from(kit.style.array).slice(1), first.slice(0,-1));
  assert.equal(new Set(kit.style.array).size, people.length);
});

const shaderOf = (m: THREE.Material) => { const s = { ...THREE.ShaderLib.standard, uniforms: {} }; m.onBeforeCompile(s as never, {} as THREE.WebGLRenderer); return s; };
const HER: Look = { ...SOCK_BOY, head: 'person' };

test('the old body stays for the old look, and the modelled ones wear the wardrobe in one draw each', t => {
  const original = drawing.level;
  t.after(() => { drawing.level = original; });
  assert.equal(TOWN.light.people, 0);
  for (const level of ['full', 'balanced'] as const) {
    drawing.level = level;
    const old = personGeometry(), plain = personMaterial(); assert.ok(old.attributes.position.count <= 540 * 3); assert.ok(!shaderOf(plain).vertexShader.includes('aDress')); assert.equal(new Set(Array.from({ length: old.attributes.aP.count }, (_, i) => old.attributes.aP.getX(i))).size, 5);
    const m = crowdMaterial(), s = shaderOf(m); assert.match(s.vertexShader, /attribute float aDress/); assert.notEqual(m.customProgramCacheKey(), plain.customProgramCacheKey());
    for (const close of [true, false]) {
      const g = pedestrian(close), { position, normal, aP } = g.attributes; assert.equal(g.groups.length, 0); assert.ok(g.index!.count / 3 <= (close ? (level === 'full' ? 6500 : 4200) : 900)); assert.equal(aP.count, position.count);
      for (const a of [position, normal]) assert.ok(a.array.every(Number.isFinite)); g.computeBoundingBox(); assert.ok(g.boundingBox!.min.y > -0.02 && g.boundingBox!.min.y < 0.03 && g.boundingBox!.max.y > 1.68 && g.boundingBox!.max.y < 1.85);
      const parts = new Set<number>(), cuts = new Set<number>(); for (let i = 0; i < aP.count; i++) { parts.add(aP.getX(i)); cuts.add(aP.getZ(i)); if (aP.getX(i) !== 3) assert.equal(aP.getZ(i), -1, 'only hair belongs to a haircut'); } assert.deepEqual([...parts].sort(), [0, 1, 2, 3, 4, 5, 6]); assert.deepEqual([...cuts].sort((a, b) => a - b), [-1, 0, 1, 2, 3]);
    }
  }
});

test('everybody near is drawn in full, everybody else plainly, and nobody twice', t => {
  const original = drawing.level; drawing.level = 'full'; t.after(() => { drawing.level = original; });
  const c = new Crowd(10, () => 0), list = [2, 10, 23, 25, 60].map((y, i) => ({ x: 0, y, z: 0, a: 0, look: i / 5, gait: 0, fright: 0 })), bodies = c.group.children.filter((o) => (o as THREE.InstancedMesh).geometry.attributes.aP) as THREE.InstancedMesh[];
  c.update(list as never, 0, 0, 0); assert.deepEqual(bodies.map((b) => b.count), [3, 2]);
});

test('passengers are sound meshes on known joints, differ from each other, and come out the same each time', t => {
  const original = drawing.level; t.after(() => { drawing.level = original; });
  const shapes = new Set<string>(); for (const level of ['balanced', 'full'] as const) { drawing.level = level; for (const o of [HER, HIM, { ...HER, style: 'long' as const, build: 1.12, hair: HAIRS[5] }, { ...HER, style: 'curly' as const, beard: true, glasses: true }, { ...HER, style: 'bald' as const, build: 0.93 }, { ...HER, style: 'bun' as const, skin: SKINS[4] }]) {
    const g = passenger(o, null), { position, normal, uv, color, aM, skinIndex, skinWeight } = g.attributes, n = position.count; for (const a of [position, normal, uv, color, aM, skinIndex, skinWeight]) { assert.equal(a.count, n); assert.ok(a.array.every(Number.isFinite)); } assert.ok(g.index!.count / 3 < (level === 'full' ? 62_000 : 32_000), String(g.index!.count / 3));
    for (let i = 0; i < n; i++) { const w = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i); assert.ok(Math.abs(w - 1) < 1e-4, `weight ${w}`); } for (const v of skinIndex.array) assert.ok(v < Object.keys(B).length); let top = 0; for (const i of g.index!.array) if (i >= n) top++; assert.equal(top, 0);
    g.computeBoundingBox(); const b = g.boundingBox!; assert.ok(b.min.y > -0.02 && b.min.y < 0.03 && b.max.y > 1.68 && b.max.y < 1.86 && b.max.x < 0.36 && b.min.x > -0.36, JSON.stringify(b)); if (level === 'full') shapes.add(`${n}/${b.max.y.toFixed(4)}`);
    const again = passenger(o, null); assert.deepEqual(again.attributes.position.array, position.array);
  } } assert.ok(shapes.size >= 5);
});

test('somebody in a hoodie has a whole body, the hood up and dark glasses', t => {
  const original = drawing.level; drawing.level = 'full'; t.after(() => { drawing.level = original; });
  const g = passenger(HIM, null), { position: p, color } = g.attributes, top = new THREE.Color(HIM.top); let chest = 0, hood = 0, dark = 0; for (let i = 0; i < p.count; i++) { const mine = Math.abs(color.getX(i) - top.r) < 1e-3 && Math.abs(color.getY(i) - top.g) < 1e-3, y = p.getY(i); if (mine && y > 1.1 && y < 1.35 && Math.abs(p.getX(i)) < 0.1) chest++; if (mine && y > 1.68) hood++; if (color.getX(i) < 0.01 && y > 1.60 && y < 1.65 && p.getZ(i) < -0.09) dark++; }
  assert.ok(chest > 100, 'a chest'); assert.ok(hood > 200, 'a hood'); assert.ok(dark > 40, 'sunglasses');
});

test('every shape can be made ahead of time in small bites, and nobody then waits for one', t => {
  const original = drawing.level; drawing.level = 'balanced'; t.after(() => { drawing.level = original; });
  let bites = 0; while (!readyPeople(3)) assert.ok(++bites < 5000); const made = sculpted(); for (const style of ['short', 'long', 'bun', 'curly', 'bald'] as const) for (const build of [0.92, 1, 1.13]) passenger({ ...HER, style, build }, null); passenger(HIM, null); assert.equal(sculpted(), made); assert.ok(readyPeople(0));
});

test('fair hair goes with fair skin among strangers', () => { let q = 5; const R = () => (q = (q * 16807) % 2147483647) / 2147483647; const seen = new Set<string>(); for (let i = 0; i < 600; i++) { const o = stranger(R); seen.add(`${o.skin}/${o.hair}`); if (SKINS.indexOf(o.skin) > 2) assert.ok([0, 1, 2, 6].includes(HAIRS.indexOf(o.hair))); } assert.ok(seen.size > 20); });

test('people on the docks are part of the crowd, hold still where they fish and serve, and the old look keeps the old ones', t => {
  const original = drawing.level; t.after(() => { drawing.level = original; Reflect.deleteProperty(globalThis, 'location'); });
  const w = loadWorld('flamingo'), see = (level: 'full' | 'balanced' | 'light', search: string) => { drawing.level = level; Object.assign(globalThis, { location: { search } }); const life = new DockLife(w) as unknown as { crowd: Crowd | null; list: { x: number; y: number; z: number; a: number; pose?: number; gait: number; look: number }[]; docks: { x: number; y: number; strollers: { s: number }[]; anglers: { wx: number; wy: number; ry: number; deckY: number; seated: boolean; handY: number; look: { height: number } }[]; kiosks: unknown[]; batch: { instanceCount: number } | null }[]; update: DockLife['update'] }; const d = life.docks.find((q) => q.anglers.length > 1 && q.strollers.length && q.kiosks.length)!; const n = d.anglers.length + d.strollers.length + d.kiosks.length; lookFrom(); life.update(1, 1 / 30, d.x, d.y, 0); return { life, d, n }; };
  for (const level of ['full', 'balanced'] as const) for (const search of ['', '?look=next']) {
    const { life, d, n } = see(level, search); assert.ok(life.crowd && life.list.length >= n); assert.equal(d.batch!.instanceCount, d.anglers.length * 3, 'only rods, lines and floats are left in the batch');
    for (const a of d.anglers) { const who = life.list.find((q) => q.x === a.wx && q.y === a.wy)!; assert.equal(who.pose, a.seated ? STAYS.fishSitting : STAYS.fishStanding); assert.equal(who.z, a.deckY); assert.equal(who.a, -a.ry); assert.ok(Math.abs(a.handY / sizeOf(who.look) - (a.seated ? 0.79 : 1.17)) < 1e-6, 'the rod is where the shader puts the hands'); }
    assert.ok(life.list.some((q) => q.pose === STAYS.serve)); const walking = life.list.filter((q) => q.pose! > STAYS.sit), was = walking.map((q) => [q.x, q.y, q.gait]); life.update(1.1, 1 / 30, d.x, d.y, 0); walking.forEach((q, i) => { const went = Math.hypot(q.x - was[i][0], q.y - was[i][1]); assert.ok(Math.abs(went - (q.gait - was[i][2])) < 1e-6, 'feet go as far as they do'); });
  }
  for (const [level, search] of [['light', ''], ['full', '?look=old']] as const) { const { life, d } = see(level, search); assert.equal(life.crowd, null); assert.equal(d.batch!.instanceCount, d.anglers.length * 3 + d.strollers.length * 5); }
});
