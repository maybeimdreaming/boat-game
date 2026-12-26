// The changelog on the About page: in order, dated, matching the version of the game, and giving nothing away.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { CHANGELOG, dayOf } from '../src/changelog.ts';
import { CLUES } from '../src/sim/clues.ts';

const num = (v: string) => { const [a, b, c = 0] = v.split('.').map(Number); return a * 1e6 + b * 1e3 + c; };
test('the newest version is the version of the game', () => {
  for (const f of ['package.json', 'package-lock.json']) { const v = (JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')) as { version: string }).version; assert.equal(num(v), num(CHANGELOG[0].v), f); }
});
test('versions and dates run from newest to oldest, and each says what changed', () => {
  CHANGELOG.forEach((r, i) => {
    assert.match(r.v, /^\d+\.\d+(\.\d+)?$/); assert.match(r.date, /^\d{4}-\d\d-\d\d$/); assert.equal(new Date(`${r.date}T00:00:00Z`).toISOString().slice(0, 10), r.date); assert.ok(r.name && r.changes.length, r.v);
    const next = CHANGELOG[i + 1]; if (next) { assert.ok(num(r.v) > num(next.v), r.v); assert.ok(r.date >= next.date, r.v); }
  });
  assert.equal(dayOf('2026-12-22'), 'Dec 22, 2026');
});
test('nothing in it spoils the game', () => {
  const all = CHANGELOG.flatMap((r) => [r.name, ...r.changes]).join(' '); assert.doesNotMatch(all, /cheat|ahsok|hidden|secret|tablet|compartment|sketchy|deckster|gold/i);
  // Some answers are everyday words on the water, so they only matter in a line about the hunt.
  const hunt = CHANGELOG.flatMap((r) => r.changes).filter((s) => /hunt|artifact|riddle|clue/i.test(s)).join(' '); for (const c of CLUES) { assert.ok(!all.includes(c.digits)); for (const a of c.answers) assert.ok(!new RegExp(`\\b${a}\\b`, 'i').test(hunt), 'an answer is in the changelog'); }
});
