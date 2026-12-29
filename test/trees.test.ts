// The trees everybody has since 0.22.0: what they cost, and that the solid trunk is the one that is drawn.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SPRAY, VIEWS, foliage, portraits } from '../src/render/real/leafart.ts';
import { grow, reach } from '../src/render/real/treekit.ts';
import type { Fine } from '../src/render/real/treekit.ts';

const MOST: Record<Fine, number> = { 0: 130, 1: 480, 2: 1700 };
for (const warm of [false, true]) test(`${warm ? 'warm' : 'cool'} trees stand 1 high on a trunk as thick as the solid one, within their share of triangles`, () => {
  for (const f of [0, 1, 2] as const) grow(warm, f).forEach((g, k) => {
    const p = g.attributes.position, l = g.attributes.aL; let top = 0, r = 0, n = 0; assert.ok(p.count / 3 <= MOST[f], `kind ${k} at ${f} has ${p.count / 3} triangles`);
    for (let i = 0; i < p.count; i++) { for (const v of [p.getX(i), p.getY(i), p.getZ(i), l.getY(i)]) assert.ok(Number.isFinite(v)); top = Math.max(top, p.getY(i)); if (l.getX(i) < 0.5 && Math.abs(p.getY(i) - 0.03) < 0.05 && Math.hypot(p.getX(i), p.getZ(i)) < 0.11) { r += Math.hypot(p.getX(i), p.getZ(i)); n++; } }
    assert.ok(top > 0.84 && top < 1.12, `kind ${k} at ${f} is ${top} high`); if (n) { const solid = warm && k === 1 ? 0.07 : 0.034; assert.ok(r / n > solid * 0.6 && r / n < solid * 1.7, `kind ${k} at ${f}: trunk ${r / n}, solid ${solid}`); }
  });
});
test('foliage and far pictures keep as much covered at every size, so trees do not thin out with distance', () => {
  const leaves = foliage(128), trees = grow(false, 1), far = portraits(trees, leaves, 64, trees.map(reach)); assert.equal(SPRAY, 0); assert.equal(far.w, 64 * VIEWS);
  for (const s of [leaves, far]) { const cover = s.levels.map((l) => { let n = 0; for (let i = 3; i < l.data.length; i += 4) if (l.data[i] > 127) n++; return (n * 4) / l.data.length; }); assert.ok(cover[0] > 0.1 && cover[0] < 0.8, String(cover[0])); for (const c of cover.slice(0, 4)) assert.ok(Math.abs(c - cover[0]) < 0.06, cover.join(' ')); }
  // Nothing touches the edge of its picture, or it would show in the next one.
  const d = far.levels[0].data; for (let y = 0; y < far.h; y++) for (let v = 0; v < VIEWS; v++) assert.equal(d[(y * far.w + v * 64) * 4 + 3], 0);
});
