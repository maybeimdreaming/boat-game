import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Recordings, TAKES } from '../src/ui/recordings.ts';

test('a failed strike falls back, backs off and retries without duplicate downloads', async (t) => {
  const takes = new Recordings(), buffer = {} as AudioBuffer;
  const clock = { currentTime: 1, decodeAudioData: async () => buffer };
  const get = () => takes.get(clock as unknown as BaseAudioContext, 'thunder');
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) throw new Error('offline');
    return new Response(new Uint8Array([1]));
  });
  assert.equal(get(), undefined);
  await new Promise((done) => setImmediate(done));
  assert.equal(get(), undefined);
  assert.equal(calls, 1);
  clock.currentTime += 61;
  assert.equal(get(), undefined);
  assert.equal(get(), undefined);
  await new Promise((done) => setImmediate(done));
  assert.equal(get(), buffer);
  assert.equal(calls, 2);
});

test('every take fits its budget and has a source and license', () => {
  const dir = new URL('../public/sounds/', import.meta.url);
  const notes = fs.readFileSync(new URL('SOURCES.txt', dir), 'utf8');
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.mp3')).sort(), TAKES.map(k => k + '.mp3').sort());
  for (const key of TAKES) {
    const size = fs.statSync(new URL(key + '.mp3', dir)).size;
    assert.ok(size > 10000 && size < 100000);
    const entry = notes.split('\n\n').find(p => p.startsWith(key + '.mp3'));
    assert.ok(entry && /CC0|Public domain/.test(entry) && entry.includes('https://'));
  }
});
