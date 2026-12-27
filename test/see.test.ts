// What stays on the driving view, and the small live picture in its corner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BOATS } from '../src/sim/boats.ts';
import { beat, depthTone } from '../src/ui/see.ts';
import { freeArea, roomForMap } from '../src/ui/screen.ts';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), html = read('index.html'), screen = read('src/ui/screen.css'), driving = read('src/ui/driving.css');

test('what a trip needs is on the driving view, not only on the boat\u2019s screen', () => {
  const gone = [...`${screen}\n${driving}`.matchAll(/^:is\(\[data-screen='off'\], \[data-screen='go'\]\) :is\(([^)]*)\) \{ display: none !important; \}/gm)].map((m) => m[1]).join(', '); assert.ok(gone.includes('#zone'));
  for (const id of ['row', 'thumb', 'ctl', 'pause', 'fast', 'quick', 'menu', 'ride', 'trip', 'now']) { assert.ok(html.includes(`id="${id}"`), `#${id}`); assert.ok(!new RegExp(`#${id}\\b`).test(gone), `#${id} is put away`); }
  for (const id of ['qanchor', 'qcam', 'qhorn', 'flip']) assert.match(html, new RegExp(`id="${id}"[^>]* aria-label="`), `#${id} says what it does`);
});
test('phones and weaker machines draw the small picture less often', () => {
  assert.ok(beat(false, false) < beat(false, true) && beat(false, true) < beat(true, true)); assert.ok(beat(true, true) <= 0.1);
});
test('the depth warns before any boat touches', () => {
  for (const b of BOATS) { assert.equal(depthTone(b.draft + 0.2, b.draft), 'red'); assert.equal(depthTone(b.draft + 1.8, b.draft), 'amber'); assert.equal(depthTone(20, b.draft), 'plain'); }
});
test('beside the map the boat keeps to her own half, and an offer doesn\u2019t squeeze her', () => {
  for (const [w, h] of [[1280, 666], [1920, 1026]]) { assert.ok(roomForMap(w, h)); const f = freeArea(w, h, false, 180); assert.ok(f[0] + f[2] <= 0.5); assert.deepEqual(f, freeArea(w, h, false, 0)); }
  assert.ok(!roomForMap(844, 390) && !roomForMap(390, 844));
});
