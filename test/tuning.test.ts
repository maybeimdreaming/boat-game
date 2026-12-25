// The graphics choices: what is remembered, what each does to the pace and size of the picture, and that Automatic changes nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ROWS, fixedScale, frameGap, plain, readTuning } from '../src/render/tuning.ts';
import { Sharpness } from '../src/render/view.ts';
import { CAREER_GLOBAL_KEYS } from '../src/sim/slots.ts';
import { TRANSFER_KEYS } from '../src/sim/progress.ts';

test('every choice starts out automatic, is remembered, and nonsense is ignored', () => {
  for (const r of ROWS) { assert.equal(r.opts[0][0], 'auto', r.name); for (const [v] of r.opts) { const t = { ...plain(), [r.key]: v }; assert.deepEqual(readTuning(JSON.stringify(t)), t); } }
  for (const s of [null, '', '{', 'null', '3', JSON.stringify({ sharp: '900', shadows: 4096, fps: null })]) assert.deepEqual(readTuning(s), plain());
});
test('the frame limit holds, and leaves the level alone when automatic', () => {
  assert.equal(frameGap(plain(), 0), 0); assert.equal(frameGap(plain(), 1000 / 60), 1000 / 60); assert.equal(frameGap({ ...plain(), fps: '30' }, 0), 1000 / 30); assert.equal(frameGap({ ...plain(), fps: 'max' }, 1000 / 60), 0);
});
test('a chosen sharpness follows the screen and stops short of absurd', () => {
  assert.equal(fixedScale(plain(), 2, 1280, 720), null); assert.equal(fixedScale({ ...plain(), sharp: '50' }, 2, 1280, 720), 1); const k = fixedScale({ ...plain(), sharp: '150' }, 3, 2560, 1440)!; assert.ok(2560 * 1440 * k * k <= 16e6 + 1);
});
test('a 30 a second limit is not mistaken for a slow machine', () => {
  const changes = (beat: 1 | 2) => { const s = new Sharpness(2, 2, 0.75); s.every(beat); let n = 0; for (let i = 0; i < 2000; i++) if (s.tick(1 / 30)) n++; return n; }; assert.equal(changes(2), 0); assert.ok(changes(1) > 0, 'without being told it tries a smaller picture');
});
test('the light level is only offered what it can do, and choices stay on this device', () => {
  assert.deepEqual(ROWS.filter((r) => r.on.includes('light')).map((r) => r.key), ['sharp', 'fps']); for (const k of ['tuning', 'pad', 'graphics']) assert.ok(!(CAREER_GLOBAL_KEYS as readonly string[]).includes(k) && !(TRANSFER_KEYS as readonly string[]).includes(k), k);
});
test('the title and the pause menu both reach Graphics and Save and Quit', () => {
  const html = readFileSync('index.html', 'utf8'), pause = readFileSync('src/ui/pause.ts', 'utf8'); assert.match(html, /id="tquit"/); assert.match(html, /id="bye"[^>]*hidden/); assert.match(pause, /Save and Quit/); assert.equal(pause.match(/into\('graphics'\)/g)?.length, 2);
});
