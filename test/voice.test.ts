// Voices in a room: the packing, how distance sounds, what leaves the microphone, how pieces are played, and who the server passes them to.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { duplexPair } from 'node:stream';
import type { Socket } from 'node:net';
import { createServer, type Server } from 'node:http';
import { WebSocket } from 'ws';
import { sailing } from '../server/sailing.ts';
import { Breath } from '../server/voice.ts';
import { Fleet } from '../src/fleet.ts';
import { HEAR, LAST, MORE, PIECE, RATE, SIZE, edge, isPiece, loudness, pack, packer, side, unpack } from '../src/voice.ts';
import { Capture, Playback, Resampler } from '../src/voicework.ts';
import { Voice, type Mic } from '../src/ui/voice.ts';

/** Something like a voice: a low note with harmonics, in syllables. */
const speech = (i: number, rate: number, loud = 0.3) => { const t = i / rate; let v = 0; for (let k = 1; k < 12; k++) v += Math.sin(2 * Math.PI * 140 * k * t + k) / k; return loud * 0.5 * v * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)); };
const rms = (a: ArrayLike<number>, from = 0, to = a.length) => { let s = 0; for (let i = from; i < to; i++) s += a[i] ** 2; return Math.sqrt(s / (to - from)); };
const make = (n: number, f: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => f(i));
/** How much of one pitch there is. */
const level = (a: ArrayLike<number>, hz: number, rate: number, from = 0) => { let s = 0, c = 0; for (let i = from; i < a.length; i++) { s += a[i] * Math.sin((2 * Math.PI * hz * i) / rate); c += a[i] * Math.cos((2 * Math.PI * hz * i) / rate); } return (2 * Math.hypot(s, c)) / (a.length - from); };

test('speech survives the packing, and any piece can be read without the one before it', () => {
  const s = packer(); let err = 0, sum = 0;
  for (let n = 0; n < 50; n++) {
    const pcm = make(PIECE, (i) => speech(i + n * PIECE, RATE)), b = pack(pcm, s, n === 49), back = unpack(b);
    assert.equal(b.length, SIZE); assert.ok(isPiece(b)); assert.equal(b[0], n === 49 ? LAST : MORE); assert.equal(b[1], n);
    if (n) for (let i = 0; i < PIECE; i++) { err += (back[i] - pcm[i]) ** 2; sum += pcm[i] ** 2; }
  }
  assert.ok(10 * Math.log10(sum / err) > 22, `${10 * Math.log10(sum / err)} dB`);
  assert.ok(unpack(pack(make(PIECE, (i) => (i % 2 ? 9 : NaN)), packer())).every((v) => v >= -1 && v <= 1));
  for (const bad of [new Uint8Array(0), new Uint8Array(SIZE), new Uint8Array(SIZE + 1).fill(1), Uint8Array.from({ length: SIZE }, () => 255)]) assert.equal(isPiece(bad), false);
});

test('changing the number of samples keeps the voice and lets nothing false in', () => {
  for (const rate of [24_000, 44_100, 48_000]) {
    const run = (hz: number) => { const r = new Resampler(rate, RATE), out: number[] = []; let t = 0; for (let i = 0; i < rate; i++) { r.push(Math.sin((2 * Math.PI * hz * i) / rate)); t++; while (t >= rate / RATE) { t -= rate / RATE; out.push(r.at(1 - t)); } } return out; };
    const low = run(1000); assert.ok(Math.abs(low.length - RATE) < 3); assert.ok(Math.abs(level(low, 1000, RATE, 400) - 1) < 0.02, String(rate));
    assert.ok(rms(run(11_000), 400) < 0.02, `a whistle too high to carry must not come back as another at ${rate}`);
  }
});

test('voices fade with distance, lose their edge, and come from the right side', () => {
  assert.equal(loudness(0), 1); assert.ok(loudness(25) > 0.98); assert.equal(loudness(HEAR), 0); assert.equal(loudness(NaN), 0); assert.ok(loudness(HEAR - 1) < 0.01);
  for (let d = 30; d < HEAR; d += 10) { assert.ok(loudness(d) < loudness(d - 10)); assert.ok(edge(d) < edge(d - 10)); }
  assert.ok(loudness(50) > 0.4 && loudness(200) > 0.08 && loudness(200) < 0.2);
  // heading is clockwise from north
  assert.ok(side(100, 0, 0) > 0.8, 'east of a boat going north is starboard'); assert.ok(side(100, 0, Math.PI) < -0.8); assert.ok(Math.abs(side(0, 100, 0)) < 1e-9); assert.ok(side(0, 100, Math.PI / 2) < -0.8, 'north of a boat going east is port');
  assert.equal(side(0, 0, 1), 0); assert.ok(Math.abs(side(2, 0, 0)) < 0.2, 'right beside you it does not jump from ear to ear');
});

/** A microphone at 48 kHz, in the blocks browsers use. */
function microphone() {
  const out: Uint8Array[] = [], c = new Capture(48_000, (p) => out.push(p)); let i = 0;
  return { c, out, hear: (secs: number, f: (i: number) => number) => { for (const end = i + secs * 48_000; i < end; i += 128) c.hear(make(128, (k) => f(i + k))); } };
}
const hiss = () => (Math.random() - 0.5) * 0.004, talk = (i: number) => speech(i, 48_000);

test('nothing leaves the microphone until asked, and a held button sends only what is said while it is held', () => {
  const m = microphone(); m.hear(2, talk); assert.equal(m.out.length, 0);
  m.c.want = 'all'; m.hear(1, talk); assert.ok(Math.abs(m.out.length - 25) <= 1); assert.ok(m.out.every((p) => p[0] === MORE));
  m.c.want = 'nothing'; m.hear(1, talk); const n = m.out.length; assert.ok(n <= 31, 'a moment more for the last word'); assert.equal(m.out.at(-1)![0], LAST);
  m.hear(2, talk); assert.equal(m.out.length, n);
});

test('an open microphone sends speech and not the noise between, with the start of the first word', () => {
  const m = microphone(); m.c.want = 'speech'; m.hear(3, hiss); assert.equal(m.out.length, 0);
  m.hear(1, talk); const n = m.out.length; assert.ok(n >= 25 && n <= 28, String(n));
  m.hear(3, hiss); assert.ok(m.out.length - n <= 16, 'it closes within about half a second'); assert.equal(m.out.at(-1)![0], LAST); assert.equal(m.out.filter((p) => p[0] === LAST).length, 1);
  const k = m.out.length; m.hear(20, talk); assert.ok(m.out.length - k > 480, 'somebody who talks on and on is not taken for noise');
  // somebody else's voice coming back out of a phone's speaker
  const e = microphone(); e.c.want = 'speech'; e.c.echo = true; e.hear(2, (i) => speech(i, 48_000, 0.03)); assert.equal(e.out.length, 0); e.hear(1, talk); assert.ok(e.out.length > 20, 'speaking up still gets through');
});

/** Plays pieces that arrive at the given times, in ms, and gives what came out at 48 kHz. */
function played(pieces: Uint8Array[], times: number[], secs: number) {
  const p = new Playback(48_000), out = new Float32Array(Math.ceil((secs * 48_000) / 128) * 128); let k = 0, most = 0;
  for (let i = 0; i < out.length; i += 128) { while (k < pieces.length && times[k] <= (i / 48_000) * 1000) p.add(pieces[k++]); p.play(out.subarray(i, i + 128)); most = Math.max(most, p.keep); }
  return { out, keep: most, p };
}
const phrase = (n: number) => { const s = packer(); return Array.from({ length: n }, (_, k) => pack(make(PIECE, (i) => speech(i + k * PIECE, RATE)), s, k === n - 1)); };
const gaps = (a: Float32Array, from: number, to: number) => { let n = 0; for (let i = from * 48_000; i < to * 48_000; i += 480) if (rms(a, i, i + 480) < 0.01) n++; return n; };
const jump = (a: Float32Array) => { let m = 0; for (let i = 1; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1])); return m; };

test('pieces that come unevenly play without holes, soon, and end in silence', () => {
  let seed = 5; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, n = 75, { out, p } = played(phrase(n), Array.from({ length: n }, (_, k) => k * 40 + R() * 35), 4);
  assert.ok(rms(out, 0, 0.03 * 48_000) < 1e-3); assert.ok(rms(out, 0.15 * 48_000, 0.25 * 48_000) > 0.03, 'heard within 150 ms of the first piece');
  assert.equal(gaps(out, 0.15, 2.95), 0); assert.ok(rms(out, 3.4 * 48_000) < 1e-5); assert.equal(p.busy, false); assert.ok(jump(out) < 0.12);
});

test('a hold-up is heard once and then caught up with, without a click or a growing delay', () => {
  const n = 250, { out, keep } = played(phrase(n), Array.from({ length: n }, (_, k) => (k >= 50 && k < 75 ? 75 * 40 : k * 40)), 11);
  assert.ok(gaps(out, 2, 3.2) > 50, 'a second without news is a second of silence'); assert.equal(gaps(out, 3.3, 9.5), 0); assert.ok(keep >= 3 && keep <= 8); assert.ok(jump(out) < 0.2);
  assert.ok(rms(out, 10.5 * 48_000) < 1e-5, 'it has not fallen half a second behind');
  const lost = phrase(20); lost.splice(8, 2); assert.ok(jump(played(lost, lost.map((_, k) => k * 40), 2).out) < 0.12, 'a missing piece does not click');
});

test('playing eight voices takes next to no time', () => {
  const all = Array.from({ length: 7 }, () => new Playback(48_000)), ps = phrase(50), o = new Float32Array(128); let k = 0; const t = performance.now();
  for (let i = 0; i < 2 * 48_000; i += 128) { if (i >= k * 1920 && k < 50) { for (const p of all) p.add(ps[k]); k++; } for (const p of all) p.play(o); }
  assert.ok(performance.now() - t < 700, `${performance.now() - t} ms for two seconds of seven voices`);
});

// ---- the real server ----
const origin = 'http://harbor.test', path = '/sail?room=boatclub&place=foghorn', pose = { x: 10, y: -20, z: 0, h: 0, vx: 0, vy: 0, tied: false, lost: false, boat: 'launch' as const };
function link(server: Server) { const [client, socket] = duplexPair(); client.once('close', () => socket.destroy()); socket.once('close', () => client.destroy()); server.emit('connection', socket); return client as Socket; }
function rig(t: TestContext) {
  const server = createServer(), hub = sailing(server, undefined, () => null), open: WebSocket[] = []; t.after(() => { for (const ws of open) ws.terminate(); hub.stop(); });
  const options = { origin, closeTimeout: 150, createConnection: () => link(server) }, dial = (url: string) => { const ws = new WebSocket(origin.replace('http:', 'ws:') + url, options); ws.on('error', () => {}); open.push(ws); return ws; };
  const captain = (name: string, x: number, url = path) => { const f = new Fleet(new URL(url, origin), () => {}, (u) => dial(new URL(u).pathname + new URL(u).search) as unknown as globalThis.WebSocket), at = { ...pose, x }; f.name = name; return { f, at }; };
  const raw = async (join: object, x: number) => { const ws = dial(path), got: Uint8Array[] = []; ws.on('message', (d, binary) => { if (binary) got.push(d as Uint8Array); }); await once(ws, 'open'); ws.send(JSON.stringify(join)); await once(ws, 'message'); ws.send(JSON.stringify({ ...pose, x })); return { ws, got }; };
  return { ...hub, captain, raw, dial };
}
type Cap = ReturnType<ReturnType<typeof rig>['captain']>;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
async function sail(hub: { broadcast(): void }, all: Cap[], until: () => boolean) { for (let k = 0; k < 200 && !until(); k++) { for (const c of all) c.f.tick(performance.now(), c.at); hub.broadcast(); await wait(5); } assert.ok(until()); }

test('five captains on the real server hear whoever is near them, by name, and nobody else', async (t) => {
  const hub = rig(t), ann = hub.captain('Ann', 0), ben = hub.captain('Ben', 60), cat = hub.captain('Cat', 300), dan = hub.captain('Dan', 900), eve = hub.captain('Eve', 0, path.replace('boatclub', 'otherclub')), all = [ann, ben, cat, dan, eve];
  const heard = new Map<string, [number, Uint8Array][]>(); for (const c of all) { heard.set(c.f.name, []); c.f.onVoice = (from, p) => heard.get(c.f.name)!.push([from, p.slice()]); }
  await sail(hub, all, () => [ann, ben, cat, dan].every((c) => c.f.players.length === 3) && !!eve.f.id); assert.ok(all.every((c) => c.f.voices));
  const said = phrase(5); for (const p of said) assert.ok(ann.f.speak(p)); await wait(40);
  assert.deepEqual(heard.get('Ben'), said.map((p) => [ann.f.id, p])); assert.equal(heard.get('Cat')!.length, 5); for (const n of ['Ann', 'Dan', 'Eve']) assert.equal(heard.get(n)!.length, 0, n);
  dan.at.x = 340; await sail(hub, all, () => hub.rooms.get('foghorn:boatclub')!.get(dan.f.id)!.pose!.x === 340); dan.f.speak(said[0]); await wait(40);
  assert.equal(heard.get('Ann')!.length, 1); assert.equal(heard.get('Ann')![0][0], dan.f.id, 'sailing closer brings them into hearing');
  for (const c of all) { assert.ok(c.f.id, 'everybody is still aboard'); c.f.leave(); } assert.equal(ann.f.speak(said[0]), false);
});

test('speech goes from one microphone through the server to another captain in one piece', async (t) => {
  const hub = rig(t), ann = hub.captain('Ann', 0), ben = hub.captain('Ben', 30), ear = new Playback(48_000); ben.f.onVoice = (_, p) => ear.add(p);
  await sail(hub, [ann, ben], () => ann.f.players.length === 1 && ben.f.players.length === 1);
  const mic = new Capture(44_100, (p) => assert.ok(ann.f.speak(p))), out: number[] = [], block = new Float32Array(128); mic.want = 'all';
  for (let i = 0; i < 44_100; i += 128) { mic.hear(make(128, (k) => 0.4 * Math.sin((2 * Math.PI * 600 * (i + k)) / 44_100))); if (i % 1792 === 0) await wait(1); ear.play(block); out.push(...block); }
  await wait(30); for (let k = 0; k < 200; k++) { ear.play(block); out.push(...block); }
  const mid = Float32Array.from(out.slice(12_000, 36_000)); assert.ok(Math.abs(rms(mid) - 0.283) < 0.04, String(rms(mid))); let turns = 0; for (let i = 1; i < mid.length; i++) if (mid[i - 1] < 0 && mid[i] >= 0) turns++; assert.ok(Math.abs(turns / 0.5 - 600) < 40, `${turns / 0.5} Hz`);
  ann.f.leave(); ben.f.leave();
});

test('games from before voices are left alone, and nobody speaks as somebody else, too much, or without a name', async (t) => {
  const hub = rig(t), old = await hub.raw({ join: 'Oldie' }, 0), now = await hub.raw({ join: 'Newbie', voice: 1 }, 20), loud = await hub.raw({ join: 'Loud', voice: 1 }, 40); await wait(20);
  const p = phrase(1)[0]; loud.ws.send(p); await wait(20); assert.equal(old.got.length, 0); assert.deepEqual([...now.got[0]], [3, ...p], 'the server says who it was');
  for (let k = 0; k < 200; k++) loud.ws.send(p); await wait(40); assert.ok(now.got.length < 60, 'more than anybody can say is left out'); assert.equal(loud.ws.readyState, WebSocket.OPEN);
  for (let k = 0; k < 500; k++) loud.ws.send(p); assert.equal((await once(loud.ws, 'close'))[0], 1008);
  const shy = hub.dial(path); await once(shy, 'open'); shy.send(p); assert.equal((await once(shy, 'close'))[0], 1008, 'a name first');
  now.ws.send(new Uint8Array(40)); assert.equal((await once(now.ws, 'close'))[0], 1008);
});

test('a listener who has fallen behind gets positions first, and speech has an allowance of its own', async (t) => {
  const hub = rig(t), a = await hub.raw({ join: 'Ann', voice: 1 }, 0), b = await hub.raw({ join: 'Ben', voice: 1 }, 10); await wait(20);
  const ben = hub.rooms.get('foghorn:boatclub')!.get(2)!; Object.defineProperty(ben.socket, 'bufferedAmount', { value: 9000, configurable: true }); a.ws.send(phrase(1)[0]); await wait(20); assert.equal(b.got.length, 0);
  const seen = once(b.ws, 'message'); hub.broadcast(); assert.ok(JSON.parse(String((await seen)[0])).players);
  for (let s = 0; s < 3; s++) for (let k = 0; k < 15; k++) { a.ws.send(phrase(1)[0]); if (k % 3 === 0) a.ws.send(JSON.stringify(pose)); if (k % 5 === 4) await wait(60); } await wait(300); a.ws.send(JSON.stringify(pose)); await wait(10); assert.equal(a.ws.readyState, WebSocket.OPEN, 'talking does not use up what positions may send');
  const br = new Breath(); let yes = 0; for (let k = 0; k < 2500; k++) if (br.take(1 + k * 40) === 'yes') yes++; assert.equal(yes, 2500, 'talking for 100 seconds is fine');
});

// ---- the microphone in a browser that isn't there ----
function browser(t: TestContext, answer: () => Promise<unknown> | never) {
  const track = { enabled: true, stopped: false, onended: null as null | (() => void), stop() { this.stopped = true; } }, sent: unknown[] = [], said: string[] = [], nodes: { name: string; port: { onmessage?: (e: { data: Uint8Array }) => void; postMessage(m: unknown): void } }[] = []; let asked = 0;
  const param = () => ({ value: 0, setTargetAtTime(v: number) { this.value = v; } }), part = () => ({ gain: param(), frequency: param(), Q: param(), pan: param(), type: '', connect: (n: unknown) => n, disconnect() {} }), gains: ReturnType<typeof part>[] = [], pans: ReturnType<typeof part>[] = [];
  class Node { name: string; port: (typeof nodes)[number]['port']; constructor(_: unknown, name: string) { this.name = name; this.port = { postMessage: (m) => { sent.push(name === 'mate' ? [name, m] : m); } }; nodes.push(this); } connect(n: unknown) { return n; } disconnect() {} }
  const c = { state: 'running', currentTime: 0, destination: {}, audioWorklet: { addModule: async () => {} }, createMediaStreamSource: part, createBiquadFilter: part, createGain: () => { const g = part(); gains.push(g); return g; }, createStereoPanner: () => { const p = part(); pans.push(p); return p; }, resume: async () => {} };
  const doc = { hidden: false, l: [] as (() => void)[], addEventListener(_: string, f: () => void) { this.l.push(f); }, removeEventListener() { this.l = []; } };
  const old = { navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), document: Object.getOwnPropertyDescriptor(globalThis, 'document'), AudioWorkletNode: Object.getOwnPropertyDescriptor(globalThis, 'AudioWorkletNode'), isSecureContext: Object.getOwnPropertyDescriptor(globalThis, 'isSecureContext') };
  const put = (k: string, value: unknown) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  put('navigator', { mediaDevices: { getUserMedia: async () => { asked++; await answer(); return { getTracks: () => [track], getAudioTracks: () => [track] }; } } }); put('document', doc); put('AudioWorkletNode', Node); put('isSecureContext', true);
  t.after(() => { for (const [k, d] of Object.entries(old)) if (d) Object.defineProperty(globalThis, k, d); else delete (globalThis as Record<string, unknown>)[k]; });
  const spoken: Uint8Array[] = [], room = { id: 1, voices: true, together: true, players: [] as { id: number; name: string; x: number; y: number }[], onVoice: (_: number, __: Uint8Array) => {}, speak: (p: Uint8Array) => { spoken.push(p); return true; } }, muted = new Set<string>(), states: Mic[] = [], back: boolean[] = [];
  const v: Voice = new Voice(room as unknown as Fleet, 'hold', { way: () => ({ c: c as unknown as AudioContext, to: {} as AudioNode }), worklet: 'x', stepBack: (b) => back.push(b), say: (s) => said.push(s), muted: (n) => muted.has(n), keys: true, me: () => ({ x: 0, y: 0, h: 0 }), changed: () => states.push(v.mic) });
  return { v, room, track, sent, said, nodes, doc, spoken, muted, states, gains, pans, back, get asked() { return asked; } };
}

test('joining asks for nothing, the first press turns the microphone on, and holding sends', async (t) => {
  const b = browser(t, async () => {}); b.v.tick(); assert.equal(b.asked, 0); assert.equal(b.v.mic, 'off');
  b.v.press('key'); assert.equal(b.v.mic, 'asking'); await wait(1); assert.equal(b.v.mic, 'ready'); assert.deepEqual(b.sent.at(-1), { want: 'nothing' }, 'not until it is pressed again');
  b.v.release('key'); b.v.press('key'); assert.deepEqual(b.sent.at(-1), { want: 'all' }); const p = phrase(1)[0], more = p.slice(); more[0] = MORE;
  b.nodes[0].port.onmessage!({ data: more }); assert.equal(b.v.mic, 'talking'); assert.equal(b.spoken.length, 1); b.v.release('key'); assert.deepEqual(b.sent.at(-1), { want: 'nothing' }); b.nodes[0].port.onmessage!({ data: p }); assert.equal(b.v.mic, 'ready');
  b.v.setMode('open'); assert.deepEqual(b.sent.at(-1), { want: 'speech' }); assert.equal(b.v.mic, 'open'); b.v.press('touch'); assert.equal(b.v.mic, 'off'); assert.ok(b.track.stopped, 'the browser lets go of it');
  b.nodes[0].port.onmessage!({ data: more }); assert.equal(b.spoken.length, 2, 'nothing more goes out');
});

test('a refused microphone, an old server and a room that is gone leave everything else working', async (t) => {
  const b = browser(t, async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); }); b.v.press('key'); await wait(1); assert.equal(b.v.mic, 'off'); assert.match(b.said.at(-1)!, /not allowed/);
  b.room.players = [{ id: 2, name: 'Ben', x: 50, y: 0 }]; b.v.tick(); await wait(1); b.room.onVoice(2, Uint8Array.from([MORE, ...phrase(1)[0].slice(1)])); assert.deepEqual(b.v.talking().map((q) => q.name), ['Ben'], 'the others are still heard');
  b.v.release('key'); b.room.voices = false; b.v.press('key'); await wait(1); assert.equal(b.asked, 1); assert.match(b.said.at(-1)!, /No voice/);
  const c = browser(t, async () => {}); c.v.press('key'); await wait(1); c.room.together = false; c.v.tick(); assert.equal(c.v.mic, 'off'); assert.ok(c.track.stopped);
  const d = browser(t, () => wait(20)); d.v.press('key'); d.v.remove(); await wait(40); assert.ok(d.track.stopped, 'leaving while the browser asks does not leave it on'); assert.equal(d.v.mic, 'off');
  const e = browser(t, async () => {}); e.v.press('key'); await wait(1); e.doc.hidden = true; e.doc.l.forEach((f) => f()); assert.equal(e.track.enabled, false, 'out of sight, out of hearing'); e.doc.hidden = false; e.doc.l.forEach((f) => f()); assert.equal(e.track.enabled, true); e.track.onended!(); assert.equal(e.v.mic, 'off');
});

test('each captain is as loud as they are near, on their own side, and a muted one is silent', async (t) => {
  const b = browser(t, async () => {}), more = Uint8Array.from([MORE, ...phrase(1)[0].slice(1)]); b.room.players = [{ id: 2, name: 'Ben', x: 40, y: 0 }, { id: 3, name: 'Cat', x: -300, y: 0 }, { id: 4, name: 'Dan', x: 0, y: 900 }]; b.v.tick(); await wait(1); for (const id of [2, 3, 4, 7]) b.room.onVoice(id, more);
  assert.equal(b.nodes.length, 2); assert.ok(b.gains[0].gain.value > 4 * b.gains[1].gain.value); assert.ok(b.pans[0].pan.value > 0.5 && b.pans[1].pan.value < -0.5); b.v.tick(); assert.deepEqual(b.back, [true], 'the game steps back for a voice near by');
  b.room.players[0].x = -200; b.v.tick(); assert.ok(b.pans[0].pan.value < -0.5, 'it moves with the boat'); b.muted.add('Ben'); b.v.tick(); assert.equal(b.gains[0].gain.value, 0); const n = b.sent.length; b.room.onVoice(2, more); assert.equal(b.sent.length, n);
  b.room.players[1] = { id: 3, name: 'Fay', x: 20, y: 0 }; b.room.onVoice(3, more); assert.equal(b.nodes.length, 3, 'a seat taken over by somebody else starts afresh'); b.v.tick(performance.now() + 20_000); assert.equal(b.v.talking(performance.now() + 20_000).length, 0); assert.deepEqual(b.sent.slice(-2), [['mate', 'off'], ['mate', 'off']]);
});
