import assert from 'node:assert/strict';
import { test } from 'node:test';
import { harborMatrix } from './harbor-matrix.ts';

test('Hurry exits and re-enters covered slips on every hull while honoring patrol radar', () => {
  const rounds = Number(process.env.SOAK ?? 0);
  const rows = [...harborMatrix(rounds)];
  assert.equal(rows.length, 8 * (rounds + 1));
  assert.deepEqual(rows.filter(row => !row.ok), []);
});
