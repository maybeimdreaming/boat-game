// The boat's own screen: the camera's way in to it, how the page is laid on the glass, and that nothing you need was lost when the
// driving view was cleared.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BOATS } from '../src/sim/boats.ts';
import { corners as edges, dive, fillAt, inTheWay, layOn } from '../src/render/dive.ts';
import type { Glass, Shot } from '../src/render/dive.ts';
import { corners, freeArea, labelsFit, spotsOn } from '../src/ui/screen.ts';

const GLASS: Glass = { x: 0.36, y: 1.32, z: -1.4, tilt: -0.22, w: 0.62, h: 0.36 }, OUT: Shot = { at: [4, 7, 24], look: [0, 1.5, -12], fov: 50 }, ids = BOATS.map((b) => b.id);
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), has = (id: string) => assert.ok(html.includes(`id="${id}"`), `#${id}`);

test('the camera flies in on every boat without a jump, and ends with the glass filling the picture', () => {
  for (const id of ids) for (const aspect of [16 / 9, 390 / 844, 844 / 390]) {
    let was = dive(id, GLASS, aspect, OUT, 0); assert.ok(Math.hypot(...was.at.map((v, i) => v - OUT.at[i])) < 0.01, `${id} sets out from where the camera was`); assert.ok(Math.abs(was.fov - OUT.fov) < 0.01);
    for (let i = 1; i <= 200; i++) { const s = dive(id, GLASS, aspect, OUT, i / 200), step = Math.hypot(...s.at.map((v, j) => v - was.at[j])); assert.ok(step < 0.6, `${id} jumps ${step.toFixed(2)} m at ${i / 200}`); assert.ok([...s.at, ...s.look, s.fov].every(Number.isFinite)); assert.ok(s.at[1] > 1, `${id} stays above the deck`); was = s; }
    const far = Math.hypot(was.at[0] - GLASS.x, was.at[1] - GLASS.y, was.at[2] - GLASS.z); assert.ok(Math.abs(far - fillAt(GLASS, aspect) * 0.97) < 1e-6, id); assert.deepEqual(was.look.map((v) => +v.toFixed(6)), [GLASS.x, GLASS.y, GLASS.z]);
  }
});
test('from the helm the camera goes straight to the glass', () => {
  const helm: Shot = { at: [0.3, 1.9, -0.3], look: [0.3, 1.6, -10], fov: 60 }; for (let i = 0, z = 9; i <= 20; i++) { const s = dive('yacht', GLASS, 1.78, helm, i / 20); assert.ok(s.at[2] <= z + 1e-9); z = s.at[2]; }
});
test('the page ends up exactly over the window, and starts out on the glass', () => {
  const q = [[300, 200], [520, 210], [515, 330], [305, 320]] as const, W = 1280, H = 720, at = (m: string, x: number, y: number) => { const v = m.slice(9, -1).split(',').map(Number), w = v[3] * x + v[7] * y + v[15]; return [(v[0] * x + v[4] * y + v[12]) / w, (v[1] * x + v[5] * y + v[13]) / w]; };
  const done = layOn(q, GLASS, W, H, 1); for (const [x, y] of [[0, 0], [W, 0], [W, H], [0, H], [640, 360]]) { const [a, b] = at(done, x, y); assert.ok(Math.abs(a - x) < 0.5 && Math.abs(b - y) < 0.5, `${x}, ${y} lands on ${a}, ${b}`); }
  const start = layOn(q, GLASS, W, H, 0.5); for (const [x, y] of [[0, 0], [W, 0], [W, H], [0, H]]) { const [a, b] = at(start, x, y); assert.ok(a > 295 && a < 525 && b > 195 && b < 335); }
  assert.equal(edges(GLASS).length, 4);
});
test('the boat has room on the screen at every size, with or without a page or a ride offer', () => {
  for (const [w, h] of [[1920, 1080], [1280, 720], [820, 1180], [390, 844], [375, 667], [844, 390], [667, 331]]) for (const page of [false, true]) for (const card of [0, 170]) {
    const [x, y, a, b] = freeArea(w, h, page, card); assert.ok(x >= 0 && y >= 0 && x + a <= 1 && y + b <= 1); assert.ok(a >= 0.3 && b >= 0.2, `${w} by ${h}`);
  }
  // Phones, with the bar along the bottom taken off: clear of the speed and Start, of the cards, and of the notch.
  for (const [w, h, st, sr, sl] of [[390, 610, 0, 0, 0], [390, 756, 47, 0, 0], [844, 323, 0, 47, 47], [667, 285, 0, 0, 0]]) { const [x, y, a, b] = freeArea(w, h, false, 0, [st, sr, sl]), up = h > w; assert.ok(labelsFit(w, h, 0, st)); assert.ok(y * h >= st + (up ? 180 : 46) - 1e-6); assert.ok((y + b) * h <= h - (up ? 284 : 112) + 1e-6); assert.ok(x * w >= sl + 9 && (x + a) * w <= w - sr - 7); }
  assert.ok(!labelsFit(375, 499) && !labelsFit(390, 610, 72), 'too little room for them'); assert.ok(labelsFit(1280, 720, 200)); assert.ok(!labelsFit(866, 488) && labelsFit(1024, 700), 'an unfolded phone has no room for them, a tablet does');
});
test('each label gets a corner to itself, and points at its own part of the boat', () => {
  const slots = [[0, 0], [100, 0], [0, 100], [100, 100]] as const; assert.deepEqual(corners([[90, 10], [10, 10], [90, 90], [10, 90]], slots), [1, 0, 3, 2]); assert.equal(new Set(corners([[50, 50], [50, 50], [50, 50], [50, 50]], slots)).size, 4);
  for (const id of ids) { const l = spotsOn(BOATS.find((b) => b.id === id)!); assert.equal(l.length, 4); assert.ok(l[0][2] < 0 && l[3][2] > 0, 'the anchor is forward and the motors aft'); }
});
test('only what stands between you and the boat is taken out of the view round her', () => {
  const c = { x: 0, y: 8, z: 25 }, b = { x: 0, y: 0, z: 0 }, at = (x: number, z: number, len = 10, tall = 4) => inTheWay(c, b, 9, { x, y: 0, z }, len, tall);
  assert.ok(at(0, 10), 'a boat right in front of her'); assert.ok(!at(0, -12), 'one behind her'); assert.ok(!at(16, 10), 'one off to the side'); assert.ok(!at(0, 60), 'one behind the camera'); assert.ok(!at(0, 12, 3, 0.5), 'something low enough to look over'); assert.ok(at(2, 24, 60, 40), 'a ship the camera is inside');
});
test('everything that left the driving view is on the screen, and there is a way there and back', () => {
  for (const id of ['menu', 'take', 'drive', 'points', 'panchor', 'pcam', 'phorn', 'phull', 'rattle', 'held', 'bound', 'bar', 'bmap', 'bsch', 'bboat', 'bcam', 'bhorn', 'bmenu', 'now', 'trip', 'start', 'alert', 'touch']) has(id);
  const css = readFileSync(new URL('../src/ui/screen.css', import.meta.url), 'utf8').replace(/@media \(max-width: 700px\) and \(max-height: 620px\)[^]*?\n}/, '') /* the shortest phones put Start away while an offer waits */.replace(/:has\((?:[^()]|\([^()]*\))*\)/g, ''); for (const id of ['#alert', '#start', '#mode', '#speed', '#ride']) assert.ok(!new RegExp(`\\[data-screen='off'\\][^{}]*${id}[^{}]*\\{[^}]*display: none`).test(css), `${id} stays on the driving view`);
});
test('the rattle is a word on the boat, not a notice', () => {
  const hunt = readFileSync(new URL('../src/ui/hunt.ts', import.meta.url), 'utf8'); assert.ok(hunt.includes('rattle()')); assert.ok(!/alerts?\.show\([^)]*rattles/i.test(hunt)); assert.ok(!hunt.includes('Something rattles'));
});

test('a page waits for the flight to the screen to end', () => {
  const css = readFileSync(new URL('../src/ui/screen.css', import.meta.url), 'utf8'), rule = css.split('\n').find((l) => l.includes(':is(#controls, #schlooper, #nav) { visibility: hidden; }'));
  for (const s of ['off', 'go', 'lay']) assert.ok(rule?.includes(`[data-screen='${s}']`), `no page shows during ${s}`); assert.ok(!rule?.includes("[data-screen='on']"));
});
