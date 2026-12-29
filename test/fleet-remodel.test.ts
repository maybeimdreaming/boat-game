// The remodelled Solstice 41, Twinfin 44 and Ironclad 38 (B-02a to c), which replaced the old ones (still there with ?look=old), and the Skipjack 30 after them (B-02d, still ?look=next): each must fit where the old one did, on every graphics level.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ACCESS } from '../src/render/real/riders.ts';
import { LEVELS, drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { Yacht } from '../src/render/real/yacht.ts';

const env = globalThis as unknown as Record<string, unknown>;
const ctx: unknown = new Proxy(() => {}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' || k === 'getImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : ctx, apply: () => ctx });
const inLook = (look: string, level: Level, f: () => void) => {
  const doc = env.document, loc = env.location, was = drawing.level; env.document = { createElement: () => ({ getContext: () => ctx }) }; Object.defineProperty(env, 'location', { value: { search: look }, configurable: true, writable: true }); drawing.level = level;
  try { f(); } finally { drawing.level = was; env.document = doc; if (doc === undefined) delete env.document; env.location = loc; if (loc === undefined) delete env.location; }
};
const uber = (y: Yacht) => (y as unknown as { uber: THREE.Material }).uber;
const plates = (y: Yacht) => { const l: THREE.Mesh[] = []; y.group.updateMatrixWorld(true); y.group.traverse((o) => { if (o instanceof THREE.Mesh && o.material === uber(y)) l.push(o); }); return l; };
const bounds = (y: Yacht) => { const b = new THREE.Box3(), v = new THREE.Vector3(); for (const m of plates(y)) if (m !== y.skipper.mesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); } return b; };
/** How far along the deck the nearest thing in a boarding rider's way is, from the middle of the gate. */
const clear = (y: Yacht) => { const g = ACCESS[y.spec.id], v = new THREE.Vector3(); let d = 9; for (const m of plates(y)) if (m !== y.skipper.mesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const x = Math.abs(v.x); if (x > 0.6 && x < g.edge + 0.3 && v.y > (x < g.rail ? g.deck + 0.14 : g.step + 0.1) && v.y < g.deck + 1.6) d = Math.min(d, Math.abs(v.z - g.z)); } } return d; };
const near = (a: readonly number[], b: readonly number[], d: number, why: string) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= d, `${why}: ${a} for ${b}`));

for (const id of ['yacht', 'runabout', 'catamaran', 'launch'] as const) test(`the new ${id} fits the old one's size, seats and fittings, within a budget for each level`, () => {
  let last = 0;
  for (const level of LEVELS) {
    let old!: Yacht, now!: Yacht; inLook(id === 'runabout' ? '' : '?look=old', level, () => { old = new Yacht(id); }); inLook(id === 'runabout' ? '?look=next' : '', level, () => { now = new Yacht(id, { hullColor: 0x2f988c, name: 'Knit Happens', port: '', accentColor: null, ensign: 'sock' }); });
    assert.deepEqual([now.seats, now.helmEye, now.platform, now.socket], [old.seats, old.helmEye, old.platform, old.socket], `${level} seats, helm, step and charging socket`);
    assert.equal(now.cleats.length, old.cleats.length); now.cleats.forEach((c, i) => near(c, old.cleats[i], 0.12, `${level} cleat ${i}`));
    const a = bounds(old), b = bounds(now); near(b.min.toArray(), a.min.toArray(), 0.16, `${level} size`); near([b.max.x, b.max.z], [a.max.x, a.max.z], 0.16, `${level} size`); assert.ok(b.max.y < a.max.y + 0.6, `${level} height ${b.max.y} for ${a.max.y}`);
    const way = clear(now), was = clear(old); assert.ok(way >= Math.min(0.14, was - 0.005), `${level}: the way aboard is ${way} clear, it was ${was}`);
    const hull = new THREE.Color(0x2f988c); let tris = 0, painted = 0; const list = plates(now);
    for (const m of list) {
      const p = m.geometry.attributes.position, c = m.geometry.attributes.color, x = m.geometry.index!; tris += x.count / 3; for (const n of ['position', 'normal', 'uv', 'color']) assert.ok(m.geometry.attributes[n].array.every(Number.isFinite), `${level} ${n}`);
      if (m === now.skipper.mesh) continue;
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(c.getX(i) - hull.r) + Math.abs(c.getY(i) - hull.g) + Math.abs(c.getZ(i) - hull.b) < 1e-4) painted++;
      }
    }
    assert.ok(painted > 100, 'takes the hull colour'); assert.equal(list.length, id === 'runabout' ? 8 : 6, 'as many draws as before'); assert.ok(tris > last && tris <= { light: 21_100, balanced: 61_000, full: 80_000 }[level], `${level} ${tris}`); last = tris;
    for (let i = 0; i < 20; i++) now.update(i, 0.05, 0, new THREE.Color(), 1, 0.5);
    old.dispose(); now.dispose();
  }
});
