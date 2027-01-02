// F-02b phone graphics classification, memory-safe sharpness caps, and cool/battery frame pacing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { drawing, pickLevel, pixelCap } from '../src/render/level.ts';
import type { Machine } from '../src/render/level.ts';
import { ROWS, fixedScale, frameGap, plain } from '../src/render/tuning.ts';

const phone: Machine = { gpu: '', touch: true, cores: 8, memory: 6, tex: 8192, ms: 4 };

test('F-02b: older and low-RAM phones start Light while modern phones stay Balanced', () => {
  for (const gpu of ['Apple A11 GPU', 'Adreno (TM) 620', 'Adreno (TM) 710', 'Mali-G510 MC2', 'Mali-G610 MC2']) {
    assert.equal(pickLevel({ ...phone, gpu }), 'light', gpu);
  }
  assert.equal(pickLevel({ ...phone, gpu: 'Apple GPU', memory: 3 }), 'light', '3 GB phone starts Light');
  for (const gpu of ['Apple GPU', 'Adreno (TM) 740', 'Adreno (TM) 830', 'Mali-G715', 'Xclipse 940']) {
    assert.equal(pickLevel({ ...phone, gpu }), 'balanced', gpu);
  }
});

test('F-02b: manual 150% Sharpness cannot blow WebGL pixel budgets on thrifty phones or Light', () => {
  const was = { ...drawing };
  try {
    Object.assign(drawing, { level: 'balanced', thrift: 1, crisp: false });
    const k1 = fixedScale({ ...plain(), sharp: '150' }, 3, 430, 932)!;
    assert.ok(430 * 932 * k1 * k1 <= pixelCap() + 1);
    assert.ok(pixelCap() <= 2.4e6);

    Object.assign(drawing, { level: 'balanced', thrift: 2, crisp: false });
    const k2 = fixedScale({ ...plain(), sharp: '150' }, 3, 430, 932)!;
    assert.ok(430 * 932 * k2 * k2 <= 1.5e6 + 1);

    Object.assign(drawing, { level: 'light', thrift: 0, crisp: false });
    const k3 = fixedScale({ ...plain(), sharp: '150' }, 3, 430, 932)!;
    assert.ok(430 * 932 * k3 * k3 <= 2.0e6 + 1);

    Object.assign(drawing, { level: 'full', thrift: 0, crisp: false });
    assert.equal(pixelCap(), 16e6);
  } finally {
    Object.assign(drawing, was);
  }
});

test('F-02b: Frame limit exposes battery/heat guidance and cool mode caps auto to 30 fps', () => {
  const fpsRow = ROWS.find((r) => r.key === 'fps')!;
  assert.match(fpsRow.note, /battery|cool/i);
  assert.equal(frameGap(plain(), 1000 / 60, false), 1000 / 60);
  assert.equal(frameGap(plain(), 1000 / 60, true), 1000 / 30);
  assert.equal(frameGap({ ...plain(), fps: '60' }, 1000 / 60, true), 1000 / 60, 'explicit user choice overrides cool mode');
});
