import assert from 'node:assert/strict';
import test from 'node:test';
import { SOCK_BOY, readLook, stranger } from '../src/sim/look.ts';

test('you start out as Sock Boy, with a sock for a head', () => { for (const s of [null, '', 'nonsense', '[]', 'null', '7']) assert.deepEqual(readLook(s), SOCK_BOY); assert.equal(SOCK_BOY.head, 'sock'); });
test('a saved character comes back, less anything unreadable', () => { const l = { ...SOCK_BOY, head: 'person' as const, hat: 'beanie' as const, top: 0x123456 }; assert.deepEqual(readLook(JSON.stringify(l)), l); const bad = readLook('{"top":"red","beard":1,"hat":"fez","head":"cabbage","style":"mullet","legs":255,"extra":2}'); assert.deepEqual(bad, { ...SOCK_BOY, legs: 255 }); });
test('strangers have ordinary heads and vary', () => { let n = 7; const R = () => (n = (n * 16807) % 2147483647) / 2147483647, all = Array.from({ length: 60 }, () => stranger(R)); assert.ok(all.every((l) => l.head === 'person')); assert.ok(new Set(all.map((l) => JSON.stringify(l))).size > 55); });
