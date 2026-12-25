import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { NEW_HATS, OUTFITS, PLAIN, SOCK_BOY, WEAR, dress, player, readLook, stranger, surprise, wearOf } from '../src/sim/look.ts';
import type { Look, Wear } from '../src/sim/look.ts';
import { Person } from '../src/render/real/people.ts';

test('you start out as Sock Boy, with a sock for a head', () => { for (const s of [null, '', 'nonsense', '[]', 'null', '7']) assert.deepEqual(readLook(s), SOCK_BOY); assert.equal(SOCK_BOY.head, 'sock'); });
test('a saved character comes back, less anything unreadable', () => { const l = { ...SOCK_BOY, head: 'person' as const, hat: 'beanie' as const, top: 0x123456 }; assert.deepEqual(readLook(JSON.stringify(l)), l); const bad = readLook('{"top":"red","beard":1,"hat":"fez","head":"cabbage","style":"mullet","legs":255,"extra":2}'); assert.deepEqual(bad, { ...SOCK_BOY, legs: 255 }); });
test('strangers have ordinary heads and vary', () => { let n = 7; const R = () => (n = (n * 16807) % 2147483647) / 2147483647, all = Array.from({ length: 60 }, () => stranger(R)); assert.ok(all.every((l) => l.head === 'person')); assert.ok(new Set(all.map((l) => JSON.stringify(l))).size > 55); });
test('the wardrobe is saved, and anything unreadable in it goes back to plain', () => {
  const l: Look = { ...SOCK_BOY, hat: 'pirate', wear: { ...PLAIN, specs: 'patch', hatc: 0xc2402f, blush: true } }; assert.deepEqual(readLook(JSON.stringify(l)), l); assert.equal(readLook('{"top":255}').wear, undefined, 'an older save has none');
  assert.deepEqual(readLook('{"wear":{"specs":"laser","top2":-4,"eyec":1.5,"neckc":99999999,"blush":"yes","hatc":-1,"toe":"up","extra":1}}').wear, { ...PLAIN, toe: 'up' }); assert.equal(readLook('{"wear":7}').wear, undefined);
});
test('the player always has the sock on, and what was chosen for an ordinary head is kept', () => { const p = player('{"head":"person","style":"bun","beard":true}'); assert.deepEqual([p.head, p.style, p.beard], ['sock', 'bun', true]); assert.equal(readLook('{"head":"person"}').head, 'person', 'everybody else keeps theirs'); assert.doesNotMatch(readFileSync(new URL('../src/ui/character.ts', import.meta.url), 'utf8').replace(/^\/\/.*$/gm, ''), /person/); });
test('outfits change the clothes and leave his face and sock alone', () => { for (const o of OUTFITS) { const l = dress({ ...SOCK_BOY, sock: 0x123456, wear: { ...PLAIN, mouth: 'grin', toe: 'up', specs: 'hearts' } }, o), w = wearOf(l); assert.deepEqual([l.sock, w.mouth, w.toe], [0x123456, 'grin', 'up'], o[0]); assert.deepEqual(readLook(JSON.stringify(l)), l, o[0]); if (!o[2].specs) assert.equal(w.specs, 'none'); } });
test('every item changes the figure, bends with him, and clears a cabin roof', () => {
  const size = (l: Look) => { const p = new Person(l), g = p.mesh.geometry, a = g.attributes.position; let top = 0, sum = 0; for (let i = 0; i < a.count; i++) { const v = a.getX(i) * 3.1 + a.getY(i) * 7.7 + a.getZ(i) * 1.3 + g.attributes.color.getX(i); assert.ok(Number.isFinite(v)); sum += v; top = Math.max(top, a.getY(i)); } assert.equal(g.attributes.skinIndex.count, a.count); p.stance = 'steer'; p.update(1); p.dispose(); return { sum: sum.toFixed(3), top, tris: g.index!.count / 3 }; };
  const base = { ...SOCK_BOY, wear: { ...PLAIN, top: 'tee' as const, shoes: 'none' as const } };
  let most = 0;
  for (const [k, list] of Object.entries(WEAR)) { const own = new Set<string>(); for (const v of list) { const s = size({ ...base, wear: { ...base.wear, [k]: v } as Wear }); own.add(s.sum); assert.ok(s.top < 2.03, `${k} ${v} ${s.top}`); most = Math.max(most, s.tris); } assert.equal(own.size, list.length, `every ${k} looks different`); }
  const hats = new Set<string>(); for (const hat of ['none', 'captain', 'beanie', 'sun', ...NEW_HATS] as const) { const s = size({ ...base, hat }); hats.add(s.sum); assert.ok(s.top < 2.03, `${hat} ${s.top}`); assert.notEqual(size({ ...base, hat, wear: { ...base.wear, hatc: 0x2f6b4f } }).sum === s.sum, hat !== 'none', `${hat} takes a colour`); } assert.equal(hats.size, NEW_HATS.length + 4);
  let n = 11; const R = () => (n = (n * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 25; i++) { const l = surprise({ ...SOCK_BOY }, R); assert.deepEqual(readLook(JSON.stringify(l)), l); most = Math.max(most, size(l).tris); } assert.ok(most < 60_000, `${most} triangles`);
});
