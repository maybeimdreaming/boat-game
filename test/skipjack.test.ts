// The remodelled Skipjack 30, which replaced the old one (still there with ?look=old): she must fit where the old one did, on every graphics level.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LEVELS, drawing } from '../src/render/level.ts';
import { Yacht } from '../src/render/real/yacht.ts';

const env = globalThis as unknown as Record<string, unknown>;
const ctx: unknown = new Proxy(() => {}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' || k === 'getImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : ctx, apply: () => ctx });
const inLook = (look: string, f: () => void) => {
  const doc = env.document, loc = env.location, level = drawing.level; env.document = { createElement: () => ({ getContext: () => ctx }) }; Object.defineProperty(env, 'location', { value: { search: look }, configurable: true, writable: true });
  try { f(); } finally { drawing.level = level; env.document = doc; if (doc === undefined) delete env.document; env.location = loc; if (loc === undefined) delete env.location; }
};
const parts = (y: Yacht) => { const l: THREE.Mesh[] = []; y.group.updateMatrixWorld(true); y.group.traverse((o) => { if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) l.push(o); }); return l; };
const uber = (y: Yacht) => (y as unknown as { uber: THREE.Material }).uber;

test('the new Skipjack fits the old one\'s size, seats and fittings, within a budget for each level', () => {
  for (const level of LEVELS) {
    let old!: Yacht, now!: Yacht; inLook('?look=old', () => { drawing.level = level; old = new Yacht('runabout'); }); inLook('', () => { drawing.level = level; now = new Yacht('runabout', { hullColor: 0x2f988c, name: 'Knit Happens', port: '', accentColor: null, ensign: 'sock' }); });
    assert.deepEqual([now.seats, now.helmEye, now.platform, now.socket], [old.seats, old.helmEye, old.platform, old.socket]);
    now.cleats.slice(0, 3).forEach((c, i) => c.forEach((v, j) => assert.ok(Math.abs(v - old.cleats[i][j]) < 0.03, `${level} cleat ${i}`)));
    const box = new THREE.Box3(), v = new THREE.Vector3(), hull = new THREE.Color(0x2f988c); let tris = 0, painted = 0;
    for (const m of parts(now)) {
      if (m.material !== uber(now) || m === now.skipper.mesh) continue; const p = m.geometry.attributes.position, c = m.geometry.attributes.color; tris += m.geometry.index!.count / 3; assert.ok(p.array.every(Number.isFinite), level); assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite), level);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); box.expandByPoint(v); if (Math.abs(c.getX(i) - hull.r) + Math.abs(c.getY(i) - hull.g) + Math.abs(c.getZ(i) - hull.b) < 1e-4) painted++;
        assert.ok(!(Math.abs(v.z - 1.05) < 0.14 && Math.abs(v.x) < 1.45 && v.y > 1.16 && v.y < 2.5), `${level}: the way aboard is clear at ${v.toArray().map((q) => q.toFixed(2))}`);
      }
    }
    assert.ok(box.max.x < 1.64 && box.min.x > -1.64 && box.max.z < 5.4 && box.min.z > -4.95 && box.max.y < 3.9 && box.min.y > -0.75, `${level} ${JSON.stringify(box)}`);
    assert.ok(painted > 100, 'takes the hull colour'); assert.ok(tris < { light: 19_000, balanced: 60_000, full: 90_000 }[level], `${level} ${tris}`);
    for (let i = 0; i < 40; i++) now.update(i, 0.05, 0, new THREE.Color(), 1, 0.5); assert.ok(now.group.children.some((o) => o.type === 'Group' && Math.abs(o.rotation.y - 0.42) < 0.02), 'the engines turn with the wheel');
    old.dispose(); now.dispose();
  }
});

test('?look=old is the boat she was', () => { inLook('?look=old', () => { drawing.level = 'full'; const y = new Yacht('runabout'); assert.equal(parts(y).filter((m) => m.material === uber(y)).length, 5); y.dispose(); }); });
