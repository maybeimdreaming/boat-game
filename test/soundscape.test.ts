// What can be heard where, and that the sound of it starts, stops and stays within bounds.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { Earshot, QUIET } from '../src/sim/earshot.ts';
import type { Heard } from '../src/sim/earshot.ts';
import { Sim } from '../src/sim/sim.ts';
import { unpack } from '../src/sim/world.ts';
import type { World } from '../src/sim/world.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { Soundscape, bustle, drops, strikes } from '../src/ui/soundscape.ts';

const file = (f: string) => fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)), worlds = new Map<string, { w: World; e: Earshot }>();
const place = (id: string) => { let p = worlds.get(id); if (!p) { const w = unpack(JSON.parse(file(`${id}.json`).toString()), new Uint8Array(zlib.gunzipSync(file(`${id}.bin`)))), e = new Earshot(w); e.town(unpackCity(new Uint8Array(zlib.gunzipSync(file(`${id}-city.bin`))))); worlds.set(id, (p = { w, e })); } return p; };
/** What is heard at a named place, or at a spot. */
const listen = (id: string, at: string | [number, number], o: { hour?: number; day?: number; weather?: 'fair' | 'rain' | 'fog' | 'squalls'; set?: (s: Sim) => void } = {}): Heard => {
  const { w, e } = place(id), s = new Sim(w, { seed: 5, weather: true, hazards: 0, plan: () => null }), p = typeof at === 'string' ? w.meta.places.find((q) => q.n === at)! : { x: at[0], y: at[1] }; s.boat.x = p.x; s.boat.y = p.y; s.weather!.ask(o.weather ?? 'fair', p.x, p.y, true); o.set?.(s); s.step(); return e.hear(s, o.hour ?? 12, o.day ?? 1);
};

// ---- a stand-in for the browser's audio, which counts what is running ----
class Param { value = 0; private ok(v: number) { assert.ok(Number.isFinite(v), 'a setting that is not a number'); this.value = v; return this; } setValueAtTime(v: number, t: number) { assert.ok(t >= 0); return this.ok(v); } linearRampToValueAtTime(v: number) { return this.ok(v); } exponentialRampToValueAtTime(v: number) { assert.ok(v > 0); return this.ok(v); } setTargetAtTime(v: number, _t: number, tau: number) { assert.ok(tau > 0); return this.ok(v); } }
class Fake {
  currentTime = 0; sampleRate = 8000; running: { end: number }[] = []; bufs = 0;
  private node(more: object = {}) { return { connect: (d: unknown) => d, disconnect() {}, ...more }; }
  private source(more: object) { const s = { end: Infinity }; return this.node({ start: () => { this.running.push(s); }, stop: (t: number) => { s.end = t; }, ...more }); }
  createGain() { return this.node({ gain: new Param() }); } createBiquadFilter() { return this.node({ type: '', frequency: new Param(), Q: new Param() }); } createStereoPanner() { return this.node({ pan: new Param() }); }
  createOscillator() { return this.source({ type: '', frequency: new Param(), detune: new Param() }); } createBufferSource() { return this.source({ buffer: null, loop: false, playbackRate: new Param() }); }
  createBuffer(n: number, len: number, _rate?: number) { this.bufs++; const d = Array.from({ length: n }, () => new Float32Array(len)); return { getChannelData: (i: number) => d[i], length: len }; }
  get alive() { return this.running.filter((s) => s.end > this.currentTime).length; }
}
const start = (plain = false) => { let a = 9; const random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, c = new Fake(), ctx = c as unknown as AudioContext, n = ctx.createBuffer(1, 8000, 8000), s = new Soundscape(ctx, ctx.createGain(), { white: n, pink: n, brown: n }, { plain, random }); return { c, s, run: (h: Heard, secs: number, sky = true, life = true) => { let most = 0; for (let i = 0; i < secs * 10; i++) { c.currentTime += 0.1; s.set(h, c.currentTime, sky, life); most = Math.max(most, c.alive); } return most; } }; };

test('towns, ports, coves and open water each have their own things to hear', () => {
  const city = listen('empire-harbor', 'Fulton Wharf'), port = listen('empire-harbor', 'Ironworks Wharf'), park = listen('empire-harbor', 'Fort Park Landing'), sea = listen('foghorn', [-13000, 1500]), pier = listen('foghorn', 'Argyle Pier');
  assert.ok(city.town.near > 0.8 && city.road.near > 0.5, 'a city sounds like one'); assert.ok(park.town.near < 0.3 && park.green.near > 0.4, 'a park does not'); assert.ok(port.spots.some((s) => s.k === 'crane')); assert.ok(pier.spots.some((s) => s.k === 'lions'));
  assert.ok(sea.town.near < 0.05 && sea.road.near < 0.05 && sea.shore.near < 0.05 && sea.sea > city.sea, 'nothing of the land far out');
  const m = place('foghorn').w.meta.bridges[0].deck, mid = m[m.length >> 1]; assert.ok(listen('foghorn', [mid[0], mid[1]]).over > 0.8, 'traffic overhead under a bridge');
});
test('foghorns only sound in fog, and drawbridge bells only while it warns', () => {
  const at: [number, number] = [-9500, 0]; assert.ok(!listen('foghorn', at).spots.some((s) => s.k === 'foghorn')); assert.ok(listen('foghorn', at, { weather: 'fog' }).spots.some((s) => s.k === 'foghorn'));
  const { w } = place('flamingo'), g = w.gates[0].d, near: [number, number] = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2]; assert.ok(!listen('flamingo', near).spots.some((s) => s.k === 'drawbell')); assert.ok(listen('flamingo', near, { set: (s) => { s.bridges.list[0].state = 'warning'; s.bridges.list[0].t = 0; } }).spots.some((s) => s.k === 'drawbell'));
});
test('things are heard on the side they are on', () => {
  const { w } = place('foghorn'), l = w.meta.sights!.find((s) => s.k === 'lions')!, pan = (h: number) => listen('foghorn', [l.x - 200, l.y], { set: (s) => { s.boat.h = h; } }).spots.find((s) => s.k === 'lions')!.pan;
  assert.ok(pan(0) > 0.9, 'east of her while she heads north: starboard'); assert.ok(pan(Math.PI) < -0.9, 'and to port heading south');
});
test('it stands in for the city with roads until the buildings have loaded', () => {
  const { w } = place('empire-harbor'), s = new Sim(w, { seed: 1, weather: true, plan: () => null }), p = w.meta.places.find((q) => q.n === 'Fulton Wharf')!; s.boat.x = p.x; s.boat.y = p.y; assert.ok(new Earshot(w).hear(s, 12, 1).town.near > 0.2);
});
test('looking around is quick enough to do ten times a second', () => {
  const { w, e } = place('flamingo'), s = new Sim(w, { seed: 2, weather: true, hazards: 1, plan: () => null }); for (const p of w.meta.places) { s.boat.x = p.x; s.boat.y = p.y; e.hear(s, 12, 1); } const t = performance.now(); for (const p of w.meta.places) { s.boat.x = p.x; s.boat.y = p.y; e.hear(s, 12, 1); } assert.ok((performance.now() - t) / w.meta.places.length < 6);
});
test('steady sounds start when needed and are taken down once silent', () => {
  const { c, s, run } = start(); run(QUIET, 2); const idle = s.running; run({ ...QUIET, rain: 1, blow: 16, wind: 16, town: { near: 1, pan: 0 }, road: { near: 1, pan: 0 } }, 20); const storm = s.running; assert.ok(storm >= idle + 7, `${idle} then ${storm}`);
  const n = c.bufs; run({ ...QUIET, rain: 1 }, 60); assert.equal(c.bufs, n, 'the loops are made once'); run(QUIET, 30); assert.ok(s.running <= idle, 'back to nothing'); assert.ok(c.alive < 8);
});
test('each kind of night and day plays its own animals', () => {
  const cove: Heard = { ...QUIET, blow: 3, green: { near: 1, pan: 0 }, day: 0, hour: 23 }, count = (h: Heard) => { const { s, run } = start(); run(h, 15); return s.running; };
  assert.ok(count(cove) > count({ ...cove, day: 1, hour: 12 })); assert.ok(count({ ...cove, warm: true }) > count(cove)); assert.ok(count({ ...cove, lakes: true }) > count(cove)); const gale = { ...cove, rain: 1, blow: 17 }; assert.equal(count(gale), count({ ...gale, green: { near: 0, pan: 0 } }), 'nobody sings in a gale');
});
test('each of the two switches silences its own half, and a pause silences both', () => {
  const loud: Heard = { ...QUIET, rain: 1, blow: 15, wind: 15, sea: 1, town: { near: 1, pan: 0 }, road: { near: 1, pan: 0 }, over: 1, shore: { near: 1, pan: 0 }, engines: [{ id: 3, kind: 'ferry', near: 0.8, pan: 0.2, push: 1 }] };
  const both = start(), sky = start(), life = start(), none = start(); both.run(loud, 20); sky.run(loud, 20, true, false); life.run(loud, 20, false, true); assert.equal(none.run(loud, 20, false, false), 0); assert.ok(sky.s.running > 3 && life.s.running > 3); assert.equal(both.s.running, sky.s.running + life.s.running);
});
test('an engine fades out before it is handed to another boat, and at most three are heard', () => {
  const { s, run } = start(), e = (id: number) => ({ id, kind: 'powerboat' as const, near: 0.5, pan: 0, push: 1 }), h = (...ids: number[]): Heard => ({ ...QUIET, engines: ids.map(e) }); run(h(1, 2, 3), 1); const three = s.running; run(h(2, 3, 4), 0.3); assert.equal(s.running, three - 1, 'nobody yet in place of the first'); run(h(2, 3, 4), 3); assert.equal(s.running, three);
});
test('a busy hour never piles up sounds, and a weak machine gets fewer', () => {
  const busy: Heard = { ...QUIET, rain: 0.3, blow: 12, wind: 14, sea: 1.2, tied: true, fog: 0.8, surf: { near: 1, pan: 0 }, town: { near: 1, pan: 0 }, road: { near: 1, pan: 0 }, over: 1, green: { near: 1, pan: 0 }, shore: { near: 1, pan: 0 }, masts: { near: 1, pan: 0 }, day: 0.7, hour: 8, ship: { id: 1, near: 0.5, pan: 0 }, spots: (['buoy', 'foghorn', 'lions', 'wheel', 'clock', 'crane', 'flags', 'whale', 'drawbell', 'drawspan'] as const).map((k, i) => ({ k, id: i, near: 0.8, pan: 0 })), engines: [1, 2, 3].map((id) => ({ id, kind: 'ship' as const, near: 0.6, pan: 0, push: 1 })) };
  const full = start(), plain = start(true), most = full.run(busy, 240); plain.run(busy, 240); assert.ok(most < 150, `${most} at once`);
  // Counted over the whole time: the most at any one moment comes down to luck, and to how fast this machine works out the loops
  assert.ok(plain.c.running.length < full.c.running.length * 0.9, `${plain.c.running.length} started against ${full.c.running.length}`);
});
test('the town clock and the traffic keep the time of day', () => {
  assert.equal(strikes(11.99, 12.01), 4); assert.equal(strikes(2.99, 3), 1); assert.equal(strikes(12.98, 13.02), 0); assert.equal(strikes(23.99, 0.01), 4); assert.equal(strikes(6, 6.02), 0); assert.equal(strikes(8, 12), 0, 'moving the clock by hand does not ring it');
  assert.ok(bustle(3) < 0.3 && bustle(8) > 0.9 && bustle(17) > 0.9); assert.equal(bustle(24), bustle(0));
});
test('rain runs together instead of dripping or bubbling', () => {
  for (const low of [false, true]) {
    let a = 9; const R = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, c = Object.assign(new Fake(), { sampleRate: 32000 }), g = drops(c as unknown as AudioContext, R, low); let r = g.next(); while (!r.done) r = g.next();
    const d = r.value.getChannelData(0), win = 320, level: number[] = []; for (let i = 0; i + win <= d.length; i += win) { let s = 0; for (let j = i; j < i + win; j++) s += d[j] * d[j]; level.push(Math.sqrt(s / win)); } level.sort((x, y) => x - y);
    const out = level[Math.floor(level.length * 0.99)] / level[level.length >> 1]; assert.ok(out < 3.2, `${low ? 'roof' : 'open'}: the loudest moments stand ${out.toFixed(1)} times above the rest`);
  }
});

test('recordings wait for audible weather and wildlife, then reuse decoded clips', async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url);
    return new Response(new Uint8Array([1]));
  });
  const { c, run } = start();
  Object.assign(c, { decodeAudioData: async () => ({ duration: 15 }) });
  const close = { near: 1, pan: 0 };
  const h = { ...QUIET, day: 1, hour: 6, rain: 0.1, wind: 10, surf: close, green: close };
  run(h, 1, false, false);
  assert.deepEqual(calls, []);
  run(h, 1, true, false);
  assert.deepEqual(calls.slice().sort(), ['./sounds/ocean.mp3', './sounds/rain.mp3', './sounds/wind.mp3']);
  run(h, 1, false, true);
  assert.equal(calls.at(-1), './sounds/birds.mp3');
  await new Promise((done) => setImmediate(done));
  run(h, 2);
  assert.equal(calls.length, 4);
});
