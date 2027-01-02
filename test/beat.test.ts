// An even beat on every screen, and a record of what made a picture late.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Metronome, PARTS, Stutters } from '../src/ui/pace.ts';

/** How long each picture lasts on a screen of `hz`, after it has settled. */
const run = (hz: number, want: number, jitter = 0, n = 400) => { const m = new Metronome(), at: number[] = []; for (let i = 0; i < n; i++) { const now = (i * 1000) / hz + (i % 3 ? jitter : -jitter); if (m.due(now, want)) at.push(now); } return at.slice(-60).map((t, i, a) => (i ? t - a[i - 1] : 0)).slice(1); };
test('a picture lasts a whole number of turns, and as many each time', () => {
  for (const [hz, turns] of [[60, 1], [75, 1], [90, 2], [120, 2], [144, 2], [165, 3], [240, 4]]) { const g = run(hz, 1000 / 60); for (const q of g) assert.ok(Math.abs(q - (turns * 1000) / hz) < 0.01, `${hz} Hz: ${q.toFixed(1)} ms`); }
  for (const hz of [60, 90, 120, 144, 165]) { const g = run(hz, 1000 / 30); assert.ok(Math.max(...g) - Math.min(...g) < 0.01, `${hz} Hz at 30`); assert.ok(Math.abs(g[0] - 33.3) < 6, `${hz} Hz at 30: ${g[0].toFixed(1)}`); }
  assert.ok(run(120, 0).every((q) => Math.abs(q - 1000 / 120) < 0.01), 'no limit'); assert.ok(run(60, 1000 / 120).every((q) => Math.abs(q - 1000 / 60) < 0.01), 'a limit the screen cannot reach');
});
test('a clock that is a millisecond out does not make it skip', () => { for (const hz of [60, 90, 120]) { const g = run(hz, 1000 / 60, 0.9), mid = g.reduce((a, b) => a + b) / g.length; assert.ok(g.every((q) => Math.abs(q - mid) < 2.5), `${hz} Hz`); } });
test('a picture that comes late costs one, and not the next as well', () => { const m = new Metronome(), at: number[] = []; for (let t = 0, i = 0; i < 200; i++, t += i === 150 ? 31 : 1000 / 60) if (m.due(t, 1000 / 60)) at.push(t); assert.equal(at.length, 200); });

test('each late picture is put down to what the time went on', () => {
  const s = new Stutters(); let now = 0; const go = (ms: number, o: Partial<Record<keyof typeof PARTS, number>> = {}, programs = 5, shapes = 100) => { for (const [k, v] of Object.entries(o)) s.took(k as keyof typeof PARTS, v); now += ms; s.picture(now, 1000 / 60, programs, shapes); };
  for (let i = 0; i < 400; i++) go(16.7, { sim: 1, view: 3 }); assert.equal(s.list.length, 0); assert.match(s.brief(), /No stutters/);
  go(60, { sim: 2, think: 45, view: 4 }); go(16.7); go(70, { view: 5, build: 40 }); go(16.7); go(90, { view: 60, sim: 3 }, 6); go(16.7, {}, 6); go(50, { view: 4 }, 6); go(16.7, {}, 6); go(40, { view: 3 }, 6, 140); go(20, {}, 6, 140);
  assert.deepEqual(s.list.map((q) => q.cause), ['think', 'build', 'shader', 'outside', 'upload']); assert.equal(s.late, 5); assert.match(s.brief(), /5 late pictures/); assert.match(s.report('a test'), /90 ms/);
  s.pause(); now += 5000; go(16.7); assert.equal(s.list.length, 5, 'time away is not a stutter');
});
test('a device that is slow all the time is not one long list', () => { const s = new Stutters(); let now = 0; for (let i = 0; i < 900; i++) { now += 41 + (i % 2); s.picture(now, 1000 / 60, 1, 1); } assert.ok(s.list.length < 200 && !s.list.some((q) => q.at > 20), `${s.list.length}`); });
