// The lighter boats at marinas and of other players (src/render/real/otherboats.ts), and the files they come from.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { FleetView } from '../src/render/fleet.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { MarinaStructures } from '../src/render/real/marina3d.ts';
import { OtherBoats, REACH, detailAt, unpacker } from '../src/render/real/otherboats.ts';
import { BOATS } from '../src/sim/boats.ts';
import { measure, pretend } from '../tools/bake-boats.ts';
import { loadWorld } from './load.ts';

await unpacker;
const read = (name: string) => new Uint8Array(fs.readFileSync(new URL(`../public/data/boats-${name}.bin`, import.meta.url)));
const at = (level: Level) => { drawing.level = level; const o = new OtherBoats(); o.take(read('far')); if (level !== 'light') o.take(read('near')); return o; };
const cost = (o: THREE.Object3D) => { let tris = 0, draws = 0; o.traverseVisible((q) => { if (q instanceof THREE.Mesh) { tris += (q.geometry.index?.count ?? q.geometry.attributes.position.count) / 3; draws++; } }); return { tris, draws }; };
test.afterEach(() => { drawing.level = 'full'; });

test('the lighter boats were made from the boats as they are now', async () => {
  const undo = pretend(); try { const o = new OtherBoats(); o.take(read('far')); for (const { id } of BOATS) { const { from, lamps } = await measure(id), was = o.entry(id)!; assert.deepEqual(was.from, from, `${id} has changed: run \`node tools/bake-boats.ts\``); assert.equal(was.lamps.length, (lamps as unknown[]).length); } o.dispose(); } finally { undo(); }
});

test('a boat is as long and as high whichever way she is drawn, and gets lighter further off', () => {
  const o = at('full'), box = new THREE.Box3();
  for (const spec of BOATS) {
    const b = o.make(spec.id, spec.hullColor, { side: 1 })!, seen: number[] = [], { low, high } = b.entry.from;
    for (const [d, most, stray] of [[10, 26_000, 0.03], [200, 7_400, 0.35], [900, 1_400, 0.9]] as const) {
      b.show(d); const c = cost(b.group); seen.push(c.tris); assert.ok(c.tris <= most, `${spec.id} at ${d} m: ${c.tris}`); assert.ok(c.draws <= 3); const hull = b.group.children[0] as THREE.Mesh; box.setFromBufferAttribute(hull.geometry.attributes.position as THREE.BufferAttribute);
      assert.ok(Math.abs(box.min.z - low[2]) < stray && Math.abs(box.max.z - high[2]) < stray && Math.abs(box.max.x - high[0]) < stray && Math.abs(box.min.x - low[0]) < stray, `${spec.id} at ${d} m keeps her shape: ${JSON.stringify(box)}`); for (const a of Object.values(hull.geometry.attributes)) for (const v of a.array) assert.ok(Number.isFinite(v));
    }
    assert.ok(seen[0] > seen[1] && seen[1] > seen[2]); b.dispose();
  }
  o.dispose();
});

test('each machine draws what it can take, and a boat on the edge does not flicker between two shapes', () => {
  assert.equal(detailAt(5, 'light'), 'mid'); assert.equal(detailAt(5, 'balanced'), 'near'); assert.equal(detailAt(3000, 'full'), 'far'); assert.ok(REACH.light.mid < REACH.balanced.mid && REACH.balanced.mid < REACH.full.mid);
  const o = at('balanced'), b = o.make('yacht', 0x112233)!, edge = REACH.balanced.near; b.show(edge - 1); assert.equal(b.detail, 'near'); b.show(edge + 1); assert.equal(b.detail, 'near'); b.show(edge * 1.2); assert.equal(b.detail, 'mid'); b.show(edge - 1); assert.equal(b.detail, 'near'); o.dispose();
  const l = at('light'), q = l.make('yacht', 0x112233)!; q.show(3); assert.equal(q.detail, 'mid'); l.dispose(); assert.equal(l.make('yacht', 0), null);
});

test('only the hull takes the colour asked for, and two boats share everything else', () => {
  const o = at('full'), a = o.make('launch', 0xff0000)!, b = o.make('launch', 0x0000ff)!; a.show(10); b.show(10); const ga = (a.group.children[0] as THREE.Mesh).geometry, gb = (b.group.children[0] as THREE.Mesh).geometry; assert.equal(ga.attributes.position, gb.attributes.position);
  const ca = ga.attributes.color, cb = gb.attributes.color; let red = 0, same = 0; for (let i = 0; i < ca.count; i++) { if (ca.getX(i) !== cb.getX(i)) { red++; assert.ok(ca.getX(i) > 0 && ca.getY(i) === 0 && cb.getX(i) === 0); } else same++; } assert.ok(red > 200 && same > red, `${red} of ${same}`);
  a.dispose(); assert.ok(gb.attributes.position && gb.index, 'the other keeps hers'); o.dispose();
});

test('marinas put the finer boats where the plain ones lay, and swap them as you do', () => {
  const o = at('balanced'), world = loadWorld('flamingo'), m = new MarinaStructures(world, 'yacht', 'real', o), first = m.marinas[0]; m.update(1, first.berth.x, first.berth.y, 0.2, 0);
  const near = m.nearby(first.berth.x, first.berth.y, 50).filter((b) => b.group.visible); assert.equal(near.length, 3); for (const b of near) { assert.ok(b.fine, b.spec.id); assert.equal(b.group.children.length, 1); const c = cost(b.group); assert.ok(c.draws <= 3 && c.tris < 26_000); }
  m.setActiveBoat('launch'); m.update(2, first.berth.x, first.berth.y, 0.2, 0); assert.ok(first.boats.get('yacht')!.fine); assert.equal(first.boats.get('launch')!.group.visible, false);
  let all = 0; for (const q of m.marinas) if (q !== first && q.group.visible) for (const b of q.boats.values()) if (b.group.visible) all = Math.max(all, cost(b.group).tris); assert.ok(all < 7_400, 'those far off are light'); m.dispose(); o.dispose();
});

test('other captains get the finer boat in their own colour, with their flag on its roof', () => {
  const o = at('balanced'), scene = new THREE.Scene(), view = new FleetView(), p = { id: 2, name: 'Boat2', boat: 'yacht', x: 30, y: 0, z: 0, h: 1, vx: 0, vy: 0 } as never as Parameters<FleetView['update']>[1][number];
  view.update(scene, [p], 0, 0); const plain = scene.children[0]; view.update(scene, [p], 0, 0, o); assert.equal(scene.children.length, 1); assert.notEqual(scene.children[0], plain, 'the plain one goes once the finer is there'); assert.deepEqual(scene.children[0].position.toArray(), [30, 0.05, -0]);
  const kept = scene.children[0]; view.update(scene, [p], 0, 0, o); assert.equal(scene.children[0], kept); assert.ok(cost(kept).draws <= 4); view.update(scene, [], 0, 0, o); assert.equal(scene.children.length, 0); o.dispose();
});
