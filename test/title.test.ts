// The title film: when it plays, which cut a screen gets, that it lets go afterwards, and that it stays small and out of the offline download.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { StartScreen, clipFor, filmPlan, shapeOf } from '../src/ui/start.ts';

const root = new URL('..', import.meta.url), read = (f: string) => fs.readFileSync(new URL(f, root), 'utf8');

test('the film keeps still for those who ask, and waits its turn on phones, slow lines and small machines', () => {
  const o = { still: false, saveData: false, slow: false, phone: false, level: 'full' } as const;
  assert.equal(filmPlan(o), 'now'); assert.equal(filmPlan({ ...o, still: true }), 'never'); assert.equal(filmPlan({ ...o, saveData: true, phone: true }), 'never');
  assert.equal(filmPlan({ ...o, phone: true }), 'later'); assert.equal(filmPlan({ ...o, slow: true }), 'later'); assert.equal(filmPlan({ ...o, level: 'light' }), 'later');
  assert.equal(shapeOf(1920, 1080), 'wide'); assert.equal(shapeOf(390, 844), 'tall');
});

const swap = (k: string, value: unknown) => { const old = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); return () => { if (old) Object.defineProperty(globalThis, k, old); else delete (globalThis as Record<string, unknown>)[k]; }; };

test('the fine cut goes only to machines that decode it with ease', async () => {
  const can = (a: object | Error) => swap('navigator', { mediaCapabilities: { decodingInfo: async () => { if (a instanceof Error) throw a; return a; } } });
  for (const [a, level, want] of [
    [{ supported: true, powerEfficient: true, smooth: true }, 'balanced', './title/tall.webm'], [{ supported: true, powerEfficient: false, smooth: true }, 'full', './title/tall.webm'],
    [{ supported: true, powerEfficient: false, smooth: true }, 'balanced', './title/tall.mp4'], [{ supported: false, powerEfficient: false, smooth: false }, 'full', './title/tall.mp4'],
    [{ supported: true, powerEfficient: true, smooth: true }, 'light', './title/tall.mp4'], [new Error('no'), 'full', './title/tall.mp4'],
  ] as const) { const back = can(a); try { assert.equal(await clipFor('tall', level), want); } finally { back(); } }
});

test('the start screen plays, holds, sits out a hidden page, and lets the film go', async () => {
  const el = () => ({ style: { setProperty() {} }, dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, replaceChildren() {}, append() {}, focus() {}, hidden: false, textContent: '', querySelectorAll: () => [], contains: () => false });
  const on = new Map<string, Set<() => void>>(), bus = { addEventListener: (k: string, f: () => void) => { (on.get(k) ?? on.set(k, new Set()).get(k)!).add(f); }, removeEventListener: (k: string, f: () => void) => { on.get(k)?.delete(f); } };
  const doc = { ...bus, createElement: el, hidden: false, activeElement: null }, back = [swap('document', doc), swap('window', { ...bus, innerWidth: 1280, innerHeight: 720 }), swap('navigator', {})];
  const film = { ...el(), ...bus, paused: true, muted: false, src: '', load() {}, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, removeAttribute(k: string) { if (k === 'src') this.src = ''; } };
  const settle = () => new Promise((ok) => setTimeout(ok, 5));
  try {
    const s = new StartScreen(film as unknown as HTMLVideoElement); assert.ok(film.muted, 'phones refuse to start a film that has sound');
    assert.equal(film.src, '', 'nothing is fetched before it starts'); s.start(); await settle(); assert.equal(film.src, './title/wide.mp4'); assert.ok(!film.paused);
    doc.hidden = true; on.get('visibilitychange')!.forEach((f) => f()); assert.ok(film.paused); doc.hidden = false; on.get('visibilitychange')!.forEach((f) => f()); assert.ok(!film.paused);
    assert.equal(s.hold(), true); assert.ok(film.paused); assert.equal(s.hold(), false); assert.ok(!film.paused); s.stop(); assert.ok(film.paused); s.start(); assert.ok(!film.paused);
    s.dispose(); assert.ok(film.paused); assert.equal(film.src, ''); assert.equal([...on.values()].reduce((n, l) => n + l.size, 0), 0, 'nothing left listening'); s.dispose(); s.start(); assert.ok(film.paused);
  } finally { back.forEach((f) => f()); }
});

test('the films are small, start without the whole file, and are never kept offline', () => {
  for (const shape of ['wide', 'tall']) {
    const size = (x: string) => fs.statSync(new URL(`public/title/${shape}.${x}`, root)).size / 1e6;
    assert.ok(size('webm') < 14, `${shape}.webm is ${size('webm').toFixed(1)} MB`); assert.ok(size('mp4') < 14, `${shape}.mp4 is ${size('mp4').toFixed(1)} MB`); assert.ok(size('webp') < 0.35, `${shape}.webp is ${size('webp').toFixed(2)} MB`);
    const mp4 = fs.readFileSync(new URL(`public/title/${shape}.mp4`, root)); assert.ok(mp4.indexOf('moov') < mp4.indexOf('mdat'), 'the index comes first, so it plays while it downloads');
  }
  assert.ok(read('vite.config.ts').includes('!film.includes(f)'), 'the offline list leaves the films out'); assert.match(read('index.html'), /<video id="film" muted loop playsinline[^>]*preload="none"/);
});

test('the title shows no boats: what you sail is told on the Load Game page', () => {
  const html = read('index.html'), main = read('src/main.ts'); assert.ok(!/boatpick|tfleet|Your Vessel/.test(html + main + read('src/ui/start.ts') + read('src/style.css')));
  assert.ok(!main.match(/text\('tcont-sub'[^\n]*/)![0].includes('boatName')); assert.ok(read('src/ui/pause.ts').includes('spec.traits'));
  assert.ok(!/tkicker|tregion/.test(html + main), 'nor does it name a place'); assert.match(main, /if \(!titled\) \{ \$\('lmsg'\)\.textContent = `Loading \$\{here\.name\}`/);
});
