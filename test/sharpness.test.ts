import test from 'node:test';
import assert from 'node:assert/strict';
import { Sharpness } from '../src/render/view.ts';

const run = (s: Sharpness, dt: number, n: number) => { for (let i = 0; i < n; i++) s.tick(dt); return s.scale; };
test('a fast phone works up to its full sharpness within half a minute', () => { const s = new Sharpness(2.25, 1.6); assert.equal(s.scale, 1.6); assert.equal(run(s, 1 / 60, 1800), 2.25); });
test('a slow one gives up sharpness instead of smoothness, and stops at a floor', () => { const s = new Sharpness(2.25, 1.6); let low = 9; for (let i = 0; i < 1500; i++) { s.tick(0.012 + 0.012 * s.scale * s.scale); low = Math.min(low, s.scale); } assert.ok(low < 1, String(low)); assert.ok(low >= 0.75); });
test('a screen that only shows 30 a second keeps its sharp picture', () => { const s = new Sharpness(2.25, 1.6); assert.ok(run(s, 1 / 30, 3000) >= 1.6); });
