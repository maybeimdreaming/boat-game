import assert from 'node:assert/strict';
import { test } from 'node:test';
import { harborMatrix } from './harbor-matrix.ts';

test('Hurry exits and re-enters covered slips on every hull while honoring patrol radar', () => {
  const rounds = Number(process.env.SOAK ?? 0);
  const rows = [...harborMatrix(rounds)];
  assert.equal(rows.length, 8 * (rounds + 1));
  assert.deepEqual(rows.filter(row => !row.ok), []);
});

import { BOATS } from '../src/sim/boats.ts';

test('Twinfin clears the covered slips on Flamingo Coast and the Great Leaks', () => {
  const rows = [...harborMatrix(0, [['flamingo', 'Flamingo Marina'], ['great-leaks', 'Beacon Quay']],
    BOATS.filter(b => b.id === 'catamaran'))];
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.filter(row => !row.ok), []);
});
