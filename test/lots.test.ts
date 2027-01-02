// Lawns and the lots between the buildings (src/render/real/turf.ts and lots.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { City, PATCH, unpackStreets } from '../src/sim/city.ts';
import { placeInfo } from '../src/places.ts';
import { loadWorld } from './load.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { drawnGround } from '../src/render/real/city.ts';
import { KINDS, Lots, SQUARE, layOut } from '../src/render/real/lots.ts';
import type { Lot, LotKind } from '../src/render/real/lots.ts';
import { Pieces } from '../src/render/real/pieces.ts';
import { PLANT } from '../src/render/real/yards.ts';
import { SIDE, CELL, Turf, bladeShape, lawn, turfed, uTurf } from '../src/render/real/turf.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';

const read = (f: string) => { const b = fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)); return new Uint8Array(b[0] === 0x1f ? zlib.gunzipSync(b) : b); };
const town = (id: string) => { const w = loadWorld(id), info = placeInfo(id); return { w, city: new City(w, unpackStreets(read(info.streets!)), unpackCity(read(info.city!))) }; };
function withEnv(look: string, level: Level, fn: () => void) { const g = globalThis as unknown as Record<string, unknown>, loc = g.location, was = drawing.level; g.location = { search: look }; drawing.level = level; try { fn(); } finally { g.location = loc; drawing.level = was; } }
/** Somewhere on each map with streets and gardens. */
const SPOTS = { 'empire-harbor': [5821, 5460], flamingo: [-6277, 19856], foghorn: [0, 0], 'great-leaks': [-5864, 7816] } as const;
const around = (id: keyof typeof SPOTS, city: City): readonly [number, number] => { if (id !== 'foghorn') return SPOTS[id]; const s = city.streets, k = s.from[Math.floor(s.n / 2)]; return [s.x[k], s.y[k]]; };

test('lawns belong to the new look on Full', () => {
  withEnv('?look=next', 'full', () => assert.equal(turfed(), true)); withEnv('?look=next', 'balanced', () => assert.equal(turfed(), false)); withEnv('?look=next', 'light', () => assert.equal(turfed(), false)); withEnv('', 'full', () => assert.equal(turfed(), false));
});
for (const id of Object.keys(SPOTS) as (keyof typeof SPOTS)[]) test(`${id}: lots keep off roads, pavements, buildings and each other`, () => {
  const { w, city } = town(id), L = new Lots(w, city), [X, Y] = around(id, city), all: Lot[] = [], I = Math.floor(X / PATCH), J = Math.floor(Y / PATCH), K = city.kerbs; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) all.push(...L.of(I + a, J + b)); assert.ok(all.length > 8, `${all.length} lots`);
  const on = (l: Lot, u: number, v: number) => [l.x + l.tx * u + l.nx * v, l.y + l.ty * u + l.ny * v] as const;
  for (const l of all) {
    assert.ok(KINDS.includes(l.kind)); assert.ok(L.taken(l.mx, l.my)); for (let a = 0; a <= 8; a++) for (let b = 0; b <= 6; b++) { const [x, y] = on(l, (a / 8 - 0.5) * l.w, (b / 6) * l.d); assert.ok(K.edge(x, y) > K.wide(x, y), 'a lot on the pavement'); assert.ok(!city.housed(x, y, 0.5), 'a lot under a house'); assert.ok(w.height(x, y) > 0.5, 'a lot in the sea'); }
    for (const o of all) if (o !== l) assert.ok(Math.hypot(o.mx - l.mx, o.my - l.my) > o.r + l.r, 'two lots in one place');
  }
  // The same town every time, whichever way she comes.
  const again = new Lots(w, city), l = all[all.length - 1]; assert.deepEqual(again.lot(Math.floor(l.mx / SQUARE), Math.floor(l.my / SQUARE)), l);
  // What is set out on them stays clear of the road, above the ground, and within reason.
  for (const l of all.slice(0, 40)) {
    const P = new Pieces(); layOut(P, l, L.how, w); const n = P.kinds.reduce((a, k) => a + k.length / 20, 0); assert.ok(n > 8 && n < 900, `${l.kind}: ${n} pieces`);
    for (const k of P.kinds) for (let i = 0; i < k.length; i += 20) { for (let e = 0; e < 20; e++) assert.ok(Number.isFinite(k[i + e]), l.kind); const x = k[i + 12], y = -k[i + 14], top = k[i + 13] + (Math.abs(k[i + 1]) + Math.abs(k[i + 5]) + Math.abs(k[i + 9])) / 2; assert.ok(K.edge(x, y) > 0.3, `${l.kind} in the road`); assert.ok(top > l.lo - 0.5 && top < l.hi + 12, `${l.kind}: ${top}`); }
    for (let i = 0; i < P.plants.length; i += PLANT) assert.ok(K.edge(P.plants[i + 1], P.plants[i + 2]) > 0.3, `${l.kind}: a plant in the road`);
  }
});
test('every kind of lot can be laid out, big or small', () => {
  const { w, city } = town('flamingo'), L = new Lots(w, city), [X, Y] = SPOTS.flamingo; let base: Lot | undefined; for (let a = 0; !base && a < 9; a++) base = L.of(Math.floor(X / PATCH) + a, Math.floor(Y / PATCH))[0]; assert.ok(base);
  for (const kind of KINDS as readonly LotKind[]) for (const how of ['metro', 'deco', 'timber', 'mill'] as const) { const P = new Pieces(); layOut(P, { ...base, kind }, how, w); assert.ok(P.kinds.some((k) => k.length)); for (const k of P.kinds) assert.ok(k.every(Number.isFinite)); assert.ok(P.plants.every(Number.isFinite)); }
});
test('the map of the lawns follows the camera and agrees with the town', () => withEnv('?look=next', 'full', () => {
  const { w, city } = town('flamingo'), T = new Turf(w, city), [X, Y] = SPOTS.flamingo, data = () => (uTurf.value.image as unknown as { data: Uint8Array }).data; T.update(X, Y); assert.equal(data().length, SIDE * SIDE * 4);
  // Coming by steps or all at once leaves the same map.
  for (let s = 1; s <= 12; s++) T.update(X + s * 3.3, Y - s * 2.1); const steps = Uint8Array.from(data()), F = new Turf(w, city); F.update(X + 12 * 3.3, Y - 12 * 2.1); assert.deepEqual(Uint8Array.from(data()), steps);
  let lawns = 0; for (let i = 2; i < steps.length; i += 4) if (steps[i] > 200) lawns++; assert.ok(lawns > 1000, `${lawns} squares of lawn of ${CELL} m`);
  for (let i = 0; i < 200; i++) { const x = X + ((i * 37) % 160) - 80, y = Y + ((i * 53) % 160) - 80, e = city.kerbs.edge(x, y) - city.kerbs.wide(x, y); if (e < -1 && e > -2.5) assert.ok(F.read(x, y)[0] < 0.6, 'grass on the pavement'); }
  const g = lawn(w, F, () => false); assert.ok(g.mesh.geometry.attributes.position.count > 0); g.mesh.geometry.dispose(); T.dispose(); F.dispose(); assert.equal(uTurf.value.image.width, 1);
}));
test('a tuft of lawn is a few short blades', () => { const g = bladeShape(11), p = g.attributes.position; assert.equal(g.index!.count / 3, 22); let top = 0; for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i)); assert.ok(top > 0.6 && top <= 1); assert.ok(drawnGround(town('flamingo').w, 0, 0) > -100); });
test('lots ahead are worked out a little with every picture, and come out the same', () => {
  const { w, city } = town('flamingo'), [x, y] = SPOTS.flamingo, slow = new Lots(w, city), L = new Lots(w, city), a = Math.floor(x / SQUARE), b = Math.floor(y / SQUARE), housed = city.housed; let asked = 0, most = 0; city.housed = function (...q: Parameters<typeof housed>) { asked++; return housed.apply(this, q); };
  try { for (let i = 0; i < 6000; i++) { asked = 0; L.prepare(x, y, 0); most = Math.max(most, asked); } } finally { city.housed = housed; } assert.ok(most > 0 && most < 400, `${most} places looked at in one picture`);
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) assert.deepEqual(L.lot(a + i, b + j), slow.lot(a + i, b + j));
});
