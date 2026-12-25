// The opening story: what it says, how its pages turn, and where the camera goes behind them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { View } from '../src/render/view.ts';
import { PLACES } from '../src/places.ts';
import { CLUES } from '../src/sim/clues.ts';
import { START_CASH } from '../src/sim/stations.ts';
import { DAY_PRICE } from '../src/sim/subscription.ts';
import { Lens, PAGES, tellStory } from '../src/ui/story.ts';
import type { Page } from '../src/ui/story.ts';
import { loadWorld, makeSim } from './load.ts';

test('the pages are short, quote the real prices, and give nothing of the hunt away', () => {
  const all = PAGES.map((p) => `${p.head} ${p.text}`).join(' '), plain = all.toLowerCase(); assert.ok(PAGES.length <= 7); for (const p of PAGES) assert.ok(p.text.split(' ').length <= 45 && p.head.length < 60, p.head);
  assert.ok(all.includes(`$${DAY_PRICE} a day`) && all.includes(`$${START_CASH}`)); assert.ok(!/undefined|NaN/.test(all)); for (const c of CLUES) { assert.ok(!all.includes(c.digits)); for (const a of c.answers) assert.ok(!new RegExp(`\\b${a}\\b`, 'i').test(all), 'an answer is in the story'); }
  assert.ok(!/tablet|compartment|under the dash|cheat/.test(plain)); for (const p of PLACES) assert.ok(!all.includes(p.name), 'it has to be true wherever you start');
});
test('the notes are never two in the same place, as the story says', () => { const at = CLUES.flatMap((c) => c.leads.map((l) => `${c.id} ${JSON.stringify(l.at)}`)); assert.equal(new Set(at).size, at.length); });

/** Just enough of a page to turn the story's own. */
const stage = () => {
  const node = () => { const n = { textContent: '', className: '', hidden: false, kids: [] as unknown[], focused: 0, onclick: null as ((e: { target: unknown }) => void) | null, replaceChildren(...k: unknown[]) { n.kids = k; }, focus() { n.focused++; } }; return n; };
  const say = node(), back = node(), next = node(), skip = node(), dots = node(), box = { ...node(), hidden: true, querySelector: (q: string) => ({ div: say, '#sback': back, '#snext': next, '#sskip': skip, i: dots })[q] }, keys = new Set<(e: object) => void>(), g = globalThis as Record<string, unknown>;
  g.document = { createElement: node }; g.addEventListener = (_: string, f: (e: object) => void) => keys.add(f); g.removeEventListener = (_: string, f: (e: object) => void) => keys.delete(f);
  const seen: Page[] = [], log = { done: 0, firsts: 0 }; tellStory(box as unknown as HTMLElement, (p, first) => { seen.push(p); if (first) log.firsts++; }, () => log.done++);
  return { say, back, next, skip, dots, box, keys, seen, log, head: () => (say.kids[0] as { textContent: string }).textContent, press: (code: string, repeat = false) => { for (const f of [...keys]) f({ code, repeat }); }, tap: (target: unknown = box) => box.onclick?.({ target }) };
};
test('taps and Next turn the pages, Back rewinds, and the last one sets off', () => {
  const s = stage(); assert.equal(s.box.hidden, false); assert.equal(s.head(), PAGES[0].head); assert.equal(s.back.hidden, true); assert.equal(s.dots.kids.length, PAGES.length);
  s.tap(s.next); assert.equal(s.head(), PAGES[1].head); assert.equal(s.back.hidden, false);
  s.tap(s.back); assert.equal(s.head(), PAGES[0].head); assert.equal(s.back.hidden, true);
  PAGES.forEach((p, i) => { assert.equal(s.head(), p.head); assert.equal(s.back.hidden, i === 0); assert.equal(s.skip.hidden, i === PAGES.length - 1); assert.equal(s.next.textContent, i === PAGES.length - 1 ? 'Take the helm' : 'Next'); s.tap(i % 2 ? s.next : undefined); });
  assert.equal(s.log.done, 1); assert.deepEqual(s.seen, [PAGES[0], PAGES[1], ...PAGES]); assert.equal(s.log.firsts, 1); assert.equal(s.keys.size, 0); s.tap(); assert.equal(s.log.done, 1);
});
test('arrows go both ways, a held key does not race through, and Skip and Escape both leave', () => {
  const s = stage(); s.press('ArrowLeft'); assert.equal(s.head(), PAGES[0].head); s.press('ArrowRight'); s.press('ArrowRight'); for (let i = 0; i < 9; i++) s.press('ArrowRight', true); assert.equal(s.head(), PAGES[2].head); s.press('ArrowLeft'); assert.equal(s.head(), PAGES[1].head); assert.equal(s.log.done, 0); s.tap(s.skip); assert.equal(s.log.done, 1);
  const e = stage(); e.press('Escape'); e.press('Escape'); assert.equal(e.log.done, 1);
});

const camera = (portrait: boolean) => { const log: string[] = [], v = { zoom: 5, setCam: (m: string) => log.push(m), ...(portrait ? { portrait: (on: boolean, x = 0, y = 0) => log.push(on ? `meet ${x} ${y}` : 'leave') } : {}) }; return { log, v: v as unknown as View }; };
test('every page has its angle, and leaving from any of them puts the view back', () => {
  for (const real of [true, false]) for (let n = 0; n < PAGES.length; n++) {
    const { log, v } = camera(real), l = new Lens(() => v, () => ({ width: 1280, height: 800 })); for (const p of PAGES.slice(0, n + 1)) { l.aim(p.shot); assert.equal(v.zoom, p.shot.zoom); } l.aim(null); assert.equal(v.zoom, 1);
    assert.equal(log.filter((x) => x === 'leave').length, real ? 1 : 0); assert.equal(log.lastIndexOf('leave') > log.findLastIndex((x) => x.startsWith('meet')), real); const was = log.length; l.fit(); assert.equal(log.length, was);
  }
});
test('turning the phone moves him out of the way of the words', () => {
  const { log, v } = camera(true); let size = { width: 400, height: 860 }; const l = new Lens(() => v, () => size); l.aim(PAGES[0].shot); size = { width: 860, height: 400 }; l.fit(); const [a, b] = log.map((s) => s.split(' ').map(Number)); assert.ok(a[1] === 0 && a[2] < -0.15, 'above'); assert.ok(b[1] > 0.15 && Math.abs(b[2]) < 0.1, 'beside');
});
test('where a new game starts, the wide shots look in from open water', () => {
  for (const p of PLACES.filter((q) => q.ready)) { const w = loadWorld(p.id), sim = makeSim(w), m = sim.moored!, a = Math.atan2(m.ox, m.oy); assert.ok(m, p.id);
    for (const { shot } of PAGES) if (shot.cam === 'orbit') { let wet = 0, n = 0; for (let s = -1; s <= 1; s += 0.1, n++) { const t = a + s * 1.05, R = 27 * shot.zoom, x = m.x + Math.sin(t) * R, y = m.y + Math.cos(t) * R; if (w.height(x, y) <= 0) wet++; } assert.ok(wet / n > 0.6, `${p.id}, zoom ${shot.zoom}: ${wet} of ${n} over water`); } }
});
