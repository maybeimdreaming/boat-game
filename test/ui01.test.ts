import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { RATES, filterPlaces, nextRate } from '../src/ui/hud.ts';
import { loadWorld } from './load.ts';

test('nextRate clamps on desktop and wraps back to 1x in portrait single-button mode', () => {
  assert.equal(nextRate(1, -1, false), 1);
  assert.equal(nextRate(20, 1, false), 20);
  let r = 1;
  const seen: number[] = [r];
  for (let i = 0; i < RATES.length; i++) {
    r = nextRate(r, 1, true);
    seen.push(r);
  }
  assert.deepEqual(seen, [1, 2, 5, 10, 20, 1]);
  assert.equal(nextRate(1, -1, true), 20);
});

test('filterPlaces narrows 52 Great Leaks destinations by name, subtitle, and mode chip', () => {
  const places = loadWorld('great-leaks').meta.places;
  assert.ok(places.length >= 50);
  const all = filterPlaces(places, '', 'all');
  assert.equal(all.length, places.length);

  const docks = filterPlaces(places, '', 'dock');
  const anchors = filterPlaces(places, '', 'anchor');
  assert.ok(docks.length > 0 && anchors.length > 0);
  assert.equal(docks.length + anchors.length, places.length);
  assert.ok(docks.every((p) => p.mode === 'dock'));
  assert.ok(anchors.every((p) => p.mode === 'anchor'));

  const rivet = filterPlaces(places, 'rivet', 'all');
  assert.ok(rivet.some((p) => p.n === 'Rivet Works'));
  const whistle = filterPlaces(places, 'whistle bowl', 'anchor');
  assert.equal(whistle.length, 1);
  assert.equal(whistle[0].n, 'Whistle Bowl');
  assert.equal(filterPlaces(places, 'whistle bowl', 'dock').length, 0);
  assert.equal(filterPlaces(places, 'zzzz-nowhere', 'all').length, 0);
});

test('mobile CSS preserves safe-area insets and >= 44px bottom-bar touch targets', () => {
  const style = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const schloop = fs.readFileSync(new URL('../src/ui/schlooper.css', import.meta.url), 'utf8');
  assert.ok(!schloop.includes('min-width: 38px'), 'schlooper.css must not shrink #bar buttons below 44px');
  assert.ok(!style.includes('#bar .step button:not(#bvol) { min-width: 30px; }'), 'portrait CSS must not shrink step buttons to 30px');
  assert.ok(style.includes('#search { top: calc(8px + var(--st)); }'), 'landscape #search must respect safe-area-inset-top');
  assert.ok(style.includes('#mapbtn { top: calc(34px + var(--st)); }'), 'landscape #mapbtn must respect safe-area-inset-top');
  assert.ok(style.includes('#pager { display: flex;'), 'portrait phone must keep #pager accessible');
});
