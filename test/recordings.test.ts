import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Recordings, TAKES, seamless } from '../src/ui/recordings.ts';

const names = Object.entries(TAKES).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}-${i + 1}.mp3`));
const settle = () => new Promise((done) => setImmediate(done));
/** Audio that turns every file into a buffer of its own, too short to be joined up. */
const audio = () => { const clock = { currentTime: 1, decodeAudioData: async () => ({ sampleRate: 100, length: 1, numberOfChannels: 1 }) }; return { clock, c: clock as unknown as BaseAudioContext }; };

test('a sound that could not be fetched is asked for again later, and never twice at once', async (t) => {
  const r = new Recordings(), { clock, c } = audio(); let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { if (++calls === 1) throw new Error('offline'); return new Response(new Uint8Array([1])); });
  assert.equal(r.get(c, 'rain'), undefined); await settle(); assert.equal(r.get(c, 'rain'), undefined); assert.equal(calls, 1);
  clock.currentTime += 61; assert.equal(r.get(c, 'rain'), undefined); assert.equal(r.get(c, 'rain'), undefined); await settle();
  assert.ok(r.get(c, 'rain')); assert.equal(calls, 2);
});

test('no strike is heard twice running, but a foghorn always has the same voice', async (t) => {
  const r = new Recordings(), { c } = audio(); t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array([1])));
  r.want(c, 'thunder-near'); r.want(c, 'foghorn'); await settle(); await settle();
  const heard = new Set<AudioBuffer>(); let last: AudioBuffer | undefined; for (let i = 0; i < 60; i++) { const b = r.get(c, 'thunder-near'); assert.ok(b && b !== last); heard.add(b); last = b; } assert.equal(heard.size, 3);
  const voice = r.get(c, 'foghorn', 4); assert.ok(voice); for (let i = 0; i < 9; i++) assert.ok(r.get(c, 'foghorn', 4) === voice); assert.ok(r.get(c, 'foghorn', 5) !== voice);
});

test('a recording nobody has asked for in a while leaves the memory', async (t) => {
  const r = new Recordings(), { clock, c } = audio(); let calls = 0; t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response(new Uint8Array([1])); });
  r.want(c, 'rain'); await settle(); clock.currentTime += 300; r.want(c, 'wind'); await settle(); assert.ok(r.get(c, 'wind')); assert.equal(r.get(c, 'rain'), undefined); await settle(); assert.ok(r.get(c, 'rain')); assert.equal(calls, 3);
});

test('a loop has no jump where it starts over', () => {
  const sr = 1000, make = (n: number) => { const d = new Float32Array(n); return { sampleRate: sr, length: n, numberOfChannels: 1, getChannelData: () => d }; }, b = make(8000), d = b.getChannelData(); for (let i = 0; i < d.length; i++) d[i] = i < 40 || i > 7960 ? 0 : Math.sin(i / 60);
  const out = seamless({ createBuffer: (_: number, n: number) => make(n) } as unknown as BaseAudioContext, b as unknown as AudioBuffer), o = out.getChannelData(0); assert.ok(o.length < d.length); assert.ok(Math.abs(o[0] - o[o.length - 1]) < 0.03, 'the end runs on into the start'); assert.ok(o.every(Number.isFinite));
});

test('every recording is free to use, says where it came from, and stays small', () => {
  const dir = new URL('../public/sounds/', import.meta.url), notes = fs.readFileSync(new URL('SOURCES.txt', dir), 'utf8').split('\n\n'); let all = 0;
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort(), names.slice().sort());
  for (const f of names) {
    const size = fs.statSync(new URL(f, dir)).size; all += size; assert.ok(size > 10_000 && size < 270_000, `${f} is ${size} bytes`);
    const entry = notes.find((p) => p.startsWith(`${f} - `)); assert.ok(entry && / - (CC0 1\.0|Public domain)\n.+, by .+\nhttps:\/\//.test(entry), `${f} has no source`);
  }
  assert.ok(all < 4_500_000, `${all} bytes together`);
});
