// Reading and using the game without a mouse, on a slow line, or with no line at all.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { stepTo } from '../src/ui/a11y.ts';
import { isSaved } from '../src/ui/offline.ts';
import { PLACES } from '../src/places.ts';

const css = fs.readFileSync('src/style.css', 'utf8'), html = fs.readFileSync('index.html', 'utf8');
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const token = (rule: string, name: string) => { const m = new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(css.slice(css.indexOf(rule)))!; assert.ok(m, `${rule} --${name}`); return m[1]; };

test('text colours stand out from what is behind them, by day and by night', () => {
  for (const n of ['ink', 'dim', 'blue', 'green', 'red']) { const day = token("[data-theme='day'] {", n), night = token(':root {', n); assert.ok(contrast(day, '#e6eaed') >= 4.5, `day ${n} ${contrast(day, '#e6eaed')}`); assert.ok(contrast(night, '#1a1b20') >= 4.5, `night ${n} ${contrast(night, '#1a1b20')}`); }
  assert.ok(contrast('#ffffff', token(':root {', 'go')) >= 4.5); const off = /#bvol\.off \{ color: (#[0-9a-f]{6})/.exec(css)![1]; assert.ok(contrast(off, '#000000') >= 4.5);
  const star = /\.sstar \{ color: (#[0-9a-f]{6})/.exec(fs.readFileSync('src/ui/schlooper.css', 'utf8'))![1]; for (const paper of ['#fbf5e8', '#fff0c2', '#ffffff']) assert.ok(contrast(star, paper) >= 4.5, paper);
});
test('the arrow keys go round a group, and other keys are left alone', () => {
  assert.equal(stepTo(0, 4, 'ArrowRight'), 1); assert.equal(stepTo(3, 4, 'ArrowDown'), 0); assert.equal(stepTo(0, 4, 'ArrowLeft'), 3); assert.equal(stepTo(2, 4, 'Home'), 0); assert.equal(stepTo(0, 4, 'End'), 3); assert.equal(stepTo(1, 4, 'Enter'), -1); assert.equal(stepTo(-1, 4, 'ArrowRight'), -1); assert.equal(stepTo(0, 0, 'End'), -1);
});
test('a place counts as saved only when all of it is', () => {
  const p = PLACES[0], at = (f: string) => `https://example.com/game/data/${f}?v=abc123`, chart = [p.map, p.bin].map(at);
  assert.equal(isSaved(p, [], false), false); assert.equal(isSaved(p, chart.slice(1), false), false); assert.ok(isSaved(p, chart, false)); assert.equal(isSaved(p, chart, true), false, 'the real view needs the land too'); assert.ok(isSaved(p, [...chart, at(p.city), at(p.landSmall)], true)); assert.ok(isSaved(p, [...chart, at(p.city), at(p.land)], true)); assert.equal(isSaved(PLACES[1], chart, false), false);
});
test('the page can be zoomed, and installs with an icon that survives being cut to a circle', () => {
  assert.ok(!/user-scalable|maximum-scale/.test(html)); assert.match(html, /apple-mobile-web-app-capable/); assert.match(html, /role="progressbar"/);
  const icons = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8')).icons as { src: string; purpose?: string }[]; for (const i of icons) assert.ok(fs.existsSync(`public/${i.src}`), i.src); assert.ok(icons.some((i) => i.purpose === 'maskable' && i.src.endsWith('.png'))); assert.ok(icons.some((i) => !i.purpose));
});
