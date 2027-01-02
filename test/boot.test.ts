// Starting the game where it can go wrong: a phone that closes the page for want of memory, parts that don't arrive, and what loading asks of memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { easier, gaveUp, reason } from '../src/boot.ts';
import type { Boot } from '../src/boot.ts';
import { PIXELS, crispLight, drawing, pixels, readSaved, thrifty } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { isApple, sole, soleShape, spare } from '../src/render/spare.ts';
import { knit } from '../src/ui/knit.ts';
import { Planner } from '../src/sim/planner.ts';
import { MAX_CLEAR, gunzip } from '../src/sim/world.ts';
import { PLACES } from '../src/places.ts';
import { loadWorld } from './load.ts';

const read = (f: string) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), code = read('public/boot.js');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/146.0 Mobile/15E148 Safari/605.1.15';
/** A page that opens with what the last one left in `kept`. */
function open(kept: Map<string, string>, o: { build?: string; lacks?: string[]; storage?: boolean } = {}) {
  const on = new Map<string, ((e: object) => void)[]>(), listen = (k: string, f: (e: object) => void) => { (on.get(k) ?? on.set(k, []).get(k)!).push(f); }, timers: [() => void, number][] = []; let now = 1e12, tick = () => {}, reloads = 0;
  const els = Object.fromEntries(['load', 'lmsg', 'lnote', 'ldetail', 'lretry'].map((id) => [id, { textContent: '', hidden: true, classes: new Set<string>(), classList: { add(c: string) { els[id].classes.add(c); } }, focus() {}, onclick: null as null | (() => void) }])) as Record<string, { textContent: string; hidden: boolean; classes: Set<string>; classList: object; focus(): void; onclick: null | (() => void) }>;
  const document = { hidden: false, addEventListener: listen, getElementById: (id: string) => els[id], querySelector: () => ({ src: `https://example.com/assets/index-${o.build ?? 'AAAA'}.js` }) };
  const g: Record<string, unknown> = { document, navigator: { userAgent: UA }, innerWidth: 390, innerHeight: 664, addEventListener: listen, location: { reload() { for (const f of on.get('pagehide') ?? []) f({}); reloads++; } }, setTimeout: (f: () => void, ms: number) => timers.push([f, ms]), setInterval: (f: () => void) => { tick = f; }, Worker: class {}, DecompressionStream: class {}, Date: { now: () => now }, JSON, Math, String,
    localStorage: o.storage === false ? { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } } : { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } };
  for (const k of o.lacks ?? []) delete g[k]; g.window = g; vm.runInNewContext(code, g); const fire = (k: string, e: object = {}) => { for (const f of on.get(k) ?? []) f(e); }; fire('readystatechange');
  return { boot: g.boot as Boot, els, fire, document, timers, get reloads() { return reloads; }, wait(ms: number) { for (let t = 0; t < ms; t += 5000) { now += 5000; tick(); } } };
}

test('a page that is closed while loading is noticed on the next start, with where it was', () => {
  const kept = new Map<string, string>(), a = open(kept); assert.equal(a.boot.deaths, 0); assert.ok(a.els.lnote.hidden); a.boot.level = 'balanced'; a.boot.armed(); a.boot.begin('map'); a.boot.at(70); a.boot.end('map'); a.boot.begin('unpack'); a.boot.begin('graphics');
  const b = open(kept); assert.equal(b.boot.deaths, 1); assert.deepEqual([...b.boot.last!.on], ['unpack', 'graphics']); assert.match(b.els.lnote.textContent, /closed by itself while starting the graphics/); assert.match(b.boot.detail(), /^Build AAAA\. Firefox 146, iOS 18\.5, 390 by 664\./); assert.match(b.boot.detail(), /closed at unpack and graphics, 70%, balanced graphics, 1 time/);
  assert.equal(open(kept).boot.deaths, 2, 'and it counts on'); assert.equal(open(kept, { build: 'BBBB' }).boot.deaths, 3, 'a new build goes on from there'); kept.set('boot', JSON.stringify({ ...JSON.parse(kept.get('boot')!), s: 0 })); assert.equal(open(kept).boot.deaths, 0, 'until the steps themselves change');
});
test('leaving, reloading, or putting the phone away is not a crash', () => {
  for (const go of [(p: ReturnType<typeof open>) => p.fire('pagehide'), (p: ReturnType<typeof open>) => { p.document.hidden = true; p.fire('visibilitychange'); }]) { const kept = new Map<string, string>(), a = open(kept); a.boot.begin('map'); go(a); assert.equal(open(kept).boot.deaths, 0); }
  const kept = new Map<string, string>(), a = open(kept); a.document.hidden = true; a.fire('visibilitychange'); a.document.hidden = false; a.fire('visibilitychange'); assert.equal(open(kept).boot.deaths, 1, 'back again, it counts');
});
test('the moment after the title counts as loading, and what worked is kept', () => {
  const kept = new Map<string, string>(); let p = open(kept); p.boot.done(); p = open(kept); assert.equal(p.boot.deaths, 1, 'closed just after the title came up'); assert.match(p.els.lnote.textContent, /closed by itself just after loading/); p.boot.done('Lighter now.'); assert.ok(p.els.load.classes.has('eased') && p.els.lnote.textContent === 'Lighter now.' && !p.els.ldetail.hidden, 'and it stays on the title to be read out');
  p = open(kept); assert.equal(p.boot.deaths, 2); p.boot.done(); p.timers.at(-1)![0](); p = open(kept); assert.equal(p.boot.deaths, 2, 'the lighter start that worked is used again'); assert.equal(p.boot.last, null); p.boot.forget(); assert.equal(kept.size, 0);
  const fine = new Map<string, string>(), q = open(fine); q.boot.done(); q.timers.at(-1)![0](); assert.equal(fine.size, 0, 'nothing is left behind by a good start');
});
test('a phone gives up a little at a time, an iPhone the first of it unasked, a computer only after the second time, and nobody goes round for ever', () => {
  const down = (level: Level, touch: boolean, apple = false) => [0, 1, 2, 3, 4].map((n) => { const e = easier(level, n, touch, apple); return e.stop ? 'stop' : e.plain ? 'plain' : `${e.level}${e.thrift || ''}`; });
  assert.deepEqual(down('balanced', true, true), ['balanced1', 'balanced2', 'light', 'plain', 'stop']); assert.deepEqual(down('balanced', true), ['balanced', 'balanced2', 'light', 'plain', 'stop']);
  assert.deepEqual(down('light', true, true), ['light', 'light', 'plain', 'plain', 'stop']); assert.deepEqual(down('full', false), ['full', 'full', 'balanced', 'plain', 'stop']); assert.deepEqual(down('balanced', false), ['balanced', 'balanced', 'light', 'plain', 'stop']);
  assert.match(gaveUp(easier('balanced', 1, true, true), 'balanced'), /uses less memory\./); assert.match(gaveUp(easier('balanced', 2, true), 'balanced'), /lighter graphics/); assert.match(gaveUp(easier('balanced', 3, true), 'balanced'), /simple view/); assert.match(gaveUp(easier('full', 1, false), 'full'), /the same graphics/);
  const kept = new Map<string, string>(); open(kept); open(kept); open(kept); open(kept); const p = open(kept); assert.equal(p.boot.deaths, 4); p.boot.wait(); assert.match(p.els.lmsg.textContent, /closed by itself 4 times, last while starting the game/); assert.ok(!p.els.lretry.hidden); p.els.lretry.onclick!(); assert.equal(p.reloads, 1); assert.equal(open(kept).boot.deaths, 3, 'asked to, it tries the simplest way once more');
});
test('Balanced in less room halves the maps, and Light is only sharp where the machine can draw it', () => {
  const was = { ...drawing }; try {
    for (const [level, thrift, map, best] of [['balanced', 0, 512, 1.6], ['balanced', 1, 256, 1.6], ['balanced', 2, 256, 1], ['full', 1, 512, 99]] as const) { Object.assign(drawing, { level, thrift, crisp: false }); assert.equal(thrifty(512), map); assert.equal(pixels().best, best); }
    Object.assign(drawing, { level: 'light', crisp: true }); assert.equal(pixels(), PIXELS.balanced); drawing.crisp = false; assert.equal(pixels(), PIXELS.light);
  } finally { Object.assign(drawing, was); }
  const on = (gpu: string) => () => ({ gpu, touch: true, cores: 6, memory: 0 }), auto = readSaved(null), hand = readSaved('{"choice":"light"}');
  assert.ok(crispLight('light', 'balanced', auto, on('Apple GPU')), 'short of room, not of speed'); assert.ok(!crispLight('light', 'light', auto, on('Apple GPU')), 'the test picture was slow'); assert.ok(crispLight('light', 'light', hand, on('Apple GPU'))); assert.ok(!crispLight('light', 'light', hand, on('Adreno (TM) 506')));
  assert.ok(!crispLight('light', 'light', readSaved('{"choice":"auto","found":"light","gpu":"Apple GPU"}'), on('Apple GPU')), 'found too slow while sailing'); assert.ok(!crispLight('balanced', 'balanced', auto, on('Apple GPU')));
});
test('on an iPhone the page keeps no second copy of what the graphics card has', () => {
  for (const [ua, touches, is] of [[UA, 5, true], ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, true], ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, false], ['Mozilla/5.0 (Linux; Android 15)', 5, false]] as const) assert.equal(isApple({ userAgent: ua, maxTouchPoints: touches }), is, ua);
  const made = () => { let closed = 0; const t = new THREE.Texture({ width: 4, height: 2, close() { closed++; } } as never); return { t, get closed() { return closed; } }; }, send = (t: THREE.Texture) => t.onUpdate?.(t);
  const was = { ...spare }; try {
    spare.on = false; const a = made(); sole(a.t); send(a.t); assert.equal(a.closed, 0, 'others keep it, to send again'); spare.on = true; spare.gone = false; const b = made(); sole(b.t); assert.equal(b.closed, 0, 'not before the card has it'); send(b.t); assert.equal(b.closed, 1); assert.ok(spare.gone); assert.equal((b.t.image as { width: number }).width, 4, 'its size is still known');
    const d = new THREE.DataTexture(new Uint8Array(16), 2, 2); sole(d); send(d); assert.equal(d.image.data, null);
    const g = new THREE.BoxGeometry(2, 2, 2), n = g.attributes.position.count; g.boundingSphere = null; soleShape(g); for (const q of [...Object.values(g.attributes), g.index!] as THREE.BufferAttribute[]) q.onUploadCallback(); assert.equal(g.attributes.position.array.length, 0); assert.equal(g.attributes.position.count, n, 'how much to draw is still known'); assert.ok(g.boundingSphere!.radius > 1.7);
  } finally { Object.assign(spare, was); }
});
test('a reload of its own is told apart from a crash', () => {
  const kept = new Map<string, string>(), a = open(kept); a.boot.done(); a.boot.reloading('reloaded itself for a new version'); a.fire('pagehide'); const b = open(kept, { build: 'BBBB' }); assert.equal(b.boot.deaths, 0); assert.match(b.boot.detail(), /reloaded itself for a new version/);
});
test('a failed start says which step, keeps the first reason, and never counts as closed', () => {
  const kept = new Map<string, string>(), p = open(kept); p.boot.armed(); p.boot.begin('unpack'); p.boot.fail('unpack', new Error('Extra bytes past the end')); p.boot.fail('boat', 'later'); assert.equal(p.els.lmsg.textContent, 'Loading stopped while opening the map.'); assert.match(p.els.ldetail.textContent, /Extra bytes past the end/); assert.ok(!p.els.ldetail.hidden && !p.els.lretry.hidden && p.els.load.classes.has('err')); assert.equal(open(kept).boot.deaths, 0);
  const g = open(new Map()); g.boot.fail('graphics', 'context lost', undefined, true); g.els.lretry.onclick!(); assert.equal(g.reloads, 1);
  const early = open(new Map()); early.fire('error', { target: {}, message: 'SyntaxError: Unexpected token', filename: 'https://example.com/assets/index-AAAA.js', lineno: 3 }); assert.match(early.els.ldetail.textContent, /Unexpected token at index-AAAA\.js:3/); assert.ok(early.boot.failed);
  const theirs = open(new Map()); theirs.fire('error', { target: {}, message: 'undefined is not an object', filename: 'user-script:7', lineno: 1 }); assert.ok(!theirs.boot.failed, 'a script the browser put there');
  const late = open(new Map()); late.boot.armed(); late.fire('error', { target: {}, message: 'oops' }); assert.ok(!late.boot.failed, 'once it runs, one error is not the end');
  const gone = open(new Map()); gone.fire('error', { target: { tagName: 'SCRIPT', src: 'https://example.com/assets/three-x.js' } }); assert.match(gone.els.ldetail.textContent, /could not load three-x\.js/);
});
test('an old browser is told so, and no storage is no trouble', () => {
  assert.match(open(new Map(), { lacks: ['DecompressionStream'] }).els.lmsg.textContent, /iOS 16\.4 or newer/); const p = open(new Map(), { storage: false }); p.boot.begin('map'); p.boot.done(); assert.equal(p.boot.deaths, 0);
});
test('a start that hangs says so after a while and offers another try', () => {
  const p = open(new Map()); p.boot.armed(); p.boot.begin('graphics'); p.wait(25_000); assert.ok(p.els.lnote.hidden); p.wait(10_000); assert.match(p.els.lnote.textContent, /Still starting the graphics/); assert.ok(p.els.lretry.hidden && !p.els.ldetail.hidden); p.wait(70_000); assert.ok(!p.els.lretry.hidden); p.boot.done(); assert.ok(p.els.lnote.hidden);
});
test('only a download that failed is blamed on the connection', () => {
  assert.match(reason(new Error('map 404'), true, 'X').text!, /connection/); assert.match(reason(new TypeError('Load failed'), true, 'X').text!, /connection/); assert.match(reason(new Error('no'), false, 'Foghorn Bay').text!, /offline, and Foghorn Bay/); assert.ok(reason(new Error('Error creating WebGL context.'), true, 'X').lighter); assert.deepEqual(reason(new RangeError('Out of memory'), true, 'X'), {});
});
test('the page reads the watcher first, the game reports to it, and the title survives a window with no width yet', () => {
  const html = read('index.html'), main = read('src/main.ts'); assert.ok(html.indexOf('./boot.js') > 0 && html.indexOf('./boot.js') < html.indexOf('/src/main.ts')); for (const id of ['lnote', 'ldetail']) assert.ok(html.includes(`id="${id}"`)); assert.match(main, /\nboot\.armed\(\);\n$/); assert.ok(!/[\u2013\u2014]/.test(code + read('src/boot.ts')));
  assert.doesNotThrow(() => knit({} as HTMLCanvasElement, [{ text: 'A', rows: 17 }], -32));
});
test('the service worker leaves requests for part of a file alone, and the page reloads itself once at most', () => {
  const sw = read('vite.config.ts'), main = read('src/main.ts'); assert.match(sw, /headers\.has\('range'\)/); assert.match(main, /&& mayReload\(\)\) \{ switching = true/);
});

test('unpacking takes the room it needs and no more, and refuses what is not gzip', async () => {
  const raw = new Uint8Array(3_000_000).map((_, i) => (i * 7919) >> 5), z = zlib.gzipSync(raw), ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, got = await gunzip(ab(z)); assert.deepEqual(got, raw); assert.equal(got.buffer.byteLength, raw.length, 'not grown into');
  assert.equal((await gunzip(ab(zlib.gzipSync(new Uint8Array(0))))).length, 0); await assert.rejects(gunzip(ab(new TextEncoder().encode('<!doctype html><title>Sign in</title>'.repeat(9)))));
});
test('what can be reached by water, and the routes, are as before', () => {
  for (const { id } of PLACES.filter((p) => p.ready)) {
    const w = loadWorld(id), { clear } = w, out = new Uint8Array(w.w * w.h), q = new Int32Array(w.w * w.h); let s = 0, best = -1; for (let r = w.h * 0.4 | 0; r < w.h * 0.6; r += 5) for (let c = w.w * 0.4 | 0; c < w.w * 0.65; c += 5) { const i = r * w.w + c; if (clear[i] > best) { best = clear[i]; s = i; } }
    let a = 0, b = 0; q[b++] = s; out[s] = 1; while (a < b) { const i = q[a++]; for (const j of [i - 1, i + 1, i - w.w, i + w.w]) if (!out[j] && clear[j] >= 10) { out[j] = 1; q[b++] = j; } } assert.ok(out.every((v, i) => w.reach.has(i) === (v === 1)), id);
  }
});
test('a planner takes no room until it is asked, and the hundredth route is the first', () => {
  const w = 90, h = 70, clear = new Uint8Array(w * h).map((_, i) => { const x = i % w, y = (i / w) | 0; return x < 1 || y < 1 || x > w - 2 || y > h - 2 || (x === 45 && y > 8) ? 0 : MAX_CLEAR; }), g = { w, h, dx: 10, dy: 10, clear }, p = new Planner(g); assert.equal(p['cost'].length, 0);
  const first = p.plan(-400, -300, 400, -300)!; assert.ok(first.length > 8); assert.equal(p['mark'].BYTES_PER_ELEMENT, 1); for (let i = 0; i < 300; i++) assert.deepEqual(p.plan(-400, -300, 400, -300), first);
});
