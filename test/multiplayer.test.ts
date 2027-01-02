import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { duplexPair } from 'node:stream';
import type { Socket } from 'node:net';
import { createServer, type Server } from 'node:http';
import { WebSocket } from 'ws';
import { sailing } from '../server/sailing.ts';
import { gameServer } from '../server/main.ts';
import * as THREE from 'three';
import { chatError, nameError } from '../src/crew.ts';
import { loadWorld, makeSim } from './load.ts';
import { Follow } from '../src/sim/follow.ts';
import { DT } from '../src/sim/sim.ts';
import { PACE } from '../src/sim/wire.ts';
import { FleetView } from '../src/render/fleet.ts';
import { Fleet, blow, freeDock, LIMIT, position } from '../src/fleet.ts';

const origin = 'http://harbor.test';
const path = '/sail?room=boatclub&place=foghorn';
const pose = { x: 10, y: -20, z: 0, h: 3.1, vx: 0, vy: 0, tied: false, lost: false, boat: 'launch' as const };

// Use the real HTTP upgrade and masked WebSocket frames without opening a network port.
function link(server: Server) {
  const [client, socket] = duplexPair();
  client.once('close', () => socket.destroy());
  socket.once('close', () => client.destroy());
  server.emit('connection', socket);
  return client as Socket;
}

function fleet(t: TestContext) {
  const server = createServer(), hub = sailing(server);
  const clients: WebSocket[] = [];
  let serial = 0;
  const join = (url = path, from = origin, name = 'Boat' + (++serial)) => {
    const options = { origin: from, closeTimeout: 150, createConnection: () => link(server) };
    const ws = new WebSocket(origin.replace('http:', 'ws:') + url, options);
    clients.push(ws);
    if (name) ws.once('open', () => ws.send(JSON.stringify({ join: name })));
    ws.on('error', () => {});
    return ws;
  };
  t.after(() => { for (const ws of clients) ws.terminate(); hub.stop(); });
  return { ...hub, join };
}

test('invite redirects are fresh, map-specific and never cached', async () => {
  const server = gameServer('dist');
  async function get() {
    const s = link(server);
    let response = '';
    s.on('data', d => response += d);
    s.write('GET /crew?place=flamingo HTTP/1.1\r\nHost: harbor.test\r\nConnection: close\r\n\r\n');
    await once(s, 'end');
    assert.match(response, /Cache-Control: no-store/i);
    return response.match(/Location: (\/\?title=0&place=flamingo&room=[\w-]{22})/i)![1];
  }
  assert.notEqual(await get(), await get());
  server.emit('close');
});

test('two skippers share positions, isolated by room and map, and clean up on leave', async t => {
  const { join, rooms, broadcast } = fleet(t);
  const peers = [join(), join(), join(path.replace('boatclub','otherclub')), join(path.replace('foghorn','flamingo'))];
  const ids = await Promise.all(peers.map(async p => JSON.parse(String((await once(p, 'message'))[0])).welcome));
  assert.deepEqual(ids, [1, 2, 1, 1]);
  const members = rooms.get('foghorn:boatclub')!;
  const sent = once(members.get(1)!.socket, 'message');
  peers[0].send(JSON.stringify({ ...pose, id: 7, money: 999 }));
  await sent;
  const read = peers.map(p => once(p, 'message'));
  broadcast();
  const frames = (await Promise.all(read)).map(([m]) => JSON.parse(String(m)).players);
  assert.deepEqual(frames, [[{ ...pose, id: 1, name: 'Boat1' }], [{ ...pose, id: 1, name: 'Boat1' }], [], []]);
  const closed = once(members.get(1)!.socket, 'close');
  peers[0].close();
  await closed;
  assert.equal(members.size, 1);
  const removed = once(members.get(2)!.socket, 'close');
  members.get(2)!.last -= 16000;
  broadcast();
  await removed;
  assert.equal(rooms.has('foghorn:boatclub'), false);
});

test('origin, map, room and payload checks reject invalid clients', async t => {
  const { join } = fleet(t);
  for (const [url, from] of [[path, 'http://other.test'], ['/sail?room=tiny&place=foghorn', origin], [path.replace('foghorn','nope'), origin]]) {
    const denied = join(url, from);
    assert.match(String((await once(denied, 'error'))[0]), /403/);
  }
  for (const payload of ['{', JSON.stringify({ ...pose, x: 999999 }), JSON.stringify({ ...pose, boat: 'ship' })]) {
    const client = join();
    await once(client, 'message');
    client.send(payload);
    assert.equal((await once(client, 'close'))[0], 1008);
  }
});

test('rooms are bounded and excessive updates disconnect the sender', async t => {
  const { join } = fleet(t);
  const players = Array.from({ length: LIMIT }, () => join());
  await Promise.all(players.map(p => once(p, 'open')));
  assert.equal((await once(join(), 'close'))[0], 4001);
  const closed = once(players[0], 'close');
  for (let i = 0; i < 160; i++) players[0].send(JSON.stringify(pose));
  assert.equal((await closed)[0], 1008);
});

test('a position is checked, and so is what is said along with it', () => {
  const a = { ...pose, id: 1, name: 'Boat1' }, full = { ...pose, t: 12.5, turn: -0.2, helm: [1, -1, 0, 0.5] };
  assert.equal(position({ ...a, z: NaN }), null);
  assert.equal(position({ ...a, h: 6.2 })?.h, 6.2);
  assert.deepEqual(position(full), full);
  for (const bad of [{ t: 'now' }, { turn: 40 }, { helm: [1] }, { helm: [1, 0, 0, NaN] }, { helm: [9, 0, 0, 0] }, { prop: 99 }]) assert.equal(position({ ...full, ...bad }), null);
});

test('two game clients exchange poses, exclude themselves and stop sharing on leave', async t => {
  const { join, rooms, broadcast } = fleet(t);
  const connect = () => new Fleet(new URL(path, origin), () => {}, url =>
    join(new URL(url).pathname + new URL(url).search, origin, '') as unknown as globalThis.WebSocket);
  const a = connect(), b = connect(), other = { ...pose, x: 150, h: 6.1 };
  a.name = 'Nori';
  b.name = 'Rae';
  const tick = () => {
    a.tick(performance.now(), pose);
    b.tick(performance.now(), other);
  };
  async function waitFor(check: () => boolean) {
    for (let k = 0; k < 100 && !check(); k++) {
      tick();
      await new Promise(done => setTimeout(done, 5));
    }
    assert.ok(check());
  }
  await waitFor(() => [...rooms.values()].some(r => r.size === 2 && [...r.values()].every(p => p.pose)));
  broadcast();
  await waitFor(() => a.players.length === 1 && b.players.length === 1);
  assert.deepEqual(a.players, [{ ...other, id: b.id, name: b.name }]);
  assert.equal(b.players[0].id, a.id);
  assert.equal(b.players[0].x, pose.x);
  a.leave();
  await waitFor(() => !b.players.length);
  assert.equal(a.status, 'Disconnected');
  assert.equal(a.players.length, 0);
  b.leave();
});

test('remote hulls change boats, hide at a shared berth and leave the scene', () => {
  const scene = new THREE.Scene(), view = new FleetView();
  const p = { ...pose, id: 2, name: 'Boat2' };
  for (const boat of ['launch', 'yacht', 'catamaran', 'runabout'] as const) {
    view.update(scene, [{ ...p, boat }], 0, 0);
    assert.equal(scene.children.length, 1);
    const model = scene.children[0];
    assert.deepEqual(model.position.toArray(), [p.x, 0.05, -p.y]);
    assert.equal(model.rotation.y, -p.h);
    view.update(scene, [{ ...p, boat }], p.x, p.y);
    assert.equal(model.visible, false);
  }
  view.update(scene, [], 0, 0);
  assert.equal(scene.children.length, 0);
});

test('the server requires a clean, unique username before accepting a position', async t => {
  const { join } = fleet(t);
  const a = join(path, origin, 'Skipper');
  await once(a, 'message');
  for (const name of ['skipper', 'ab', 'F_u_c_k99', 'Sh1tHead', 'Bad<script>', 'Admin']) {
    const denied = join(path, origin, name);
    assert.equal((await once(denied, 'close'))[0], 4002);
  }
  const guest = join(path, origin, '');
  await once(guest, 'open');
  guest.send(JSON.stringify(pose));
  assert.equal((await once(guest, 'close'))[0], 4002);
});

test('chat is attributed by the server, scoped to a room, moderated and throttled', async t => {
  const { join } = fleet(t);
  const a = join(), b = join(), outside = join(path.replace('boatclub', 'otherclub'));
  await Promise.all([a,b,outside].map(s => once(s, 'message')));
  const lines: string[] = [];
  outside.on('message', raw => { if (JSON.parse(String(raw)).chat) lines.push(String(raw)); });
  const read = (ws: WebSocket, field: string) => new Promise<unknown>(resolve => {
    function handler(raw: unknown) {
      const val = JSON.parse(String(raw))[field];
      if (val) { ws.off('message', handler); resolve(val); }
    }
    ws.on('message', handler);
  });
  const received = read(b, 'chat');
  a.send(JSON.stringify({ chat: 'See you at the pier!', name: 'Impostor', id: 45 }));
  assert.deepEqual(await received, { name: 'Boat1', id: 1, text: 'See you at the pier!' });
  for (const text of ['Too quick', 's h i t', 'x'.repeat(181)]) {
    const error = read(a, 'error');
    a.send(JSON.stringify({ chat: text }));
    assert.ok(await error);
  }
  assert.deepEqual(lines, []);
});

test('name checks allow ordinary maritime names and catch common disguises', () => {
  for (const name of ['Compass', 'BassBoat', 'Captain_47', 'Sailor', 'Gull']) assert.equal(nameError(name), '');
  for (const name of ['ASS123', 's_h_1_t', 'b1tch', 'Fuuuck', 'N1gg3r', 'bad name', '', null]) assert.ok(nameError(name));
  assert.equal(chatError('Meet at Water Street!'), '');
  assert.ok(chatError('hello\nworld'));
  assert.ok(chatError('x'.repeat(181)));
});

test('a crash is settled by the server for both, unless it can\u2019t have been', async t => {
  const { join, rooms, seas } = fleet(t);
  const connect = (name: string) => {
    const f = new Fleet(new URL(path, origin), () => {}, url => join(new URL(url).pathname + new URL(url).search, origin, '') as unknown as globalThis.WebSocket);
    f.name = name; f.onHit = (from, b) => got.push([f.id, from, b.j, b.ours]); return f;
  };
  const got: number[][] = [], a = connect('Nori'), b = connect('Rae'), now = () => seas.get('foghorn:boatclub')?.world.now ?? 0;
  let where = { ...pose, x: 400 };
  const settle = async (n = 30) => { for (let k = 0; k < n; k++) { a.tick(performance.now(), { ...pose, t: now() }); b.tick(performance.now(), { ...where, t: now() }); await new Promise(done => setTimeout(done, 8)); } };
  await settle();
  assert.equal(a.rate, 1);
  assert.equal([...rooms.values()][0].size, 2);
  a.hit(b.id, now());
  await settle();
  assert.equal(got.length, 0, 'nowhere near');
  // b comes at a from the side.
  const from = now(), run = () => { const d = 12 - (now() - from) * 8; where = { ...pose, x: pose.x + Math.max(d, 1.5), y: pose.y, h: 1.5 * Math.PI, vx: -8 }; };
  for (let k = 0; k < 40; k++) { run(); await settle(1); }
  b.hit(a.id, from + 1.1);
  await settle(10);
  assert.deepEqual(got.map(g => g.slice(0, 2)).sort(), [[1, 2], [2, 1]]);
  assert.equal(got[0][2], got[1][2]);
  assert.ok(got.find(g => g[0] === b.id)![3] > 0.9);
  const half = { t: 1, j: 90000, px: 1000, py: -20, ahead: 2, across: -1, kn: 11, ours: 0.4 };
  assert.deepEqual(blow(half), half);
  for (const bad of [{ j: -1 }, { px: Infinity }, { ours: NaN }, { ahead: 50 }]) assert.equal(blow({ ...half, ...bad }), null);
  assert.equal(position({ ...pose, vx: 90 }), null);
  a.leave();
  assert.equal(a.together, false);
  b.leave();
});

test('a room on a site without a server is given up, so solo play is not held to its rules', () => {
  let socket: { onclose?: (e: { code: number; reason: string }) => void } = {}, dials = 0;
  const f = new Fleet(new URL(path, origin), () => {}, () => { dials++; return (socket = {}) as unknown as globalThis.WebSocket; });
  f.name = 'Nori';
  for (let k = 0; k < 8; k++) { f.tick(performance.now() + 1e6, pose); socket.onclose?.({ code: 1006, reason: '' }); socket = {}; if (k < 2) assert.ok(f.together); }
  assert.equal(dials, 4);
  assert.equal(f.together, false);
});

test('two games on the real server follow one world, and the world waits for them after they go', async t => {
  const { join, seas, rooms } = fleet(t), world = loadWorld('foghorn');
  const player = (name: string, seed: number) => {
    const sim = makeSim(world, { seed, density: 0.2, weather: true }), follow = new Follow(sim);
    const f = new Fleet(new URL(path, origin), () => {}, url => join(new URL(url).pathname + new URL(url).search, origin, '') as unknown as globalThis.WebSocket);
    f.name = name; f.onWorld = (n, me, now) => follow.hear(n, me, now); f.act = me => follow.act(me); sim.pace = PACE;
    return { sim, follow, f };
  };
  const all = [player('Nori', 3), player('Rae', 8)];
  let last = performance.now(), acc = 0;
  for (const end = last + 2500; last < end;) {
    await new Promise(done => setTimeout(done, 16));
    const now = performance.now(); acc += (now - last) / 1000 * PACE; last = now;
    for (const p of all) { p.f.tick(now, { ...pose, x: p.sim.boat.x, y: p.sim.boat.y, h: p.sim.boat.h, tied: true }); if (p.follow.on) p.follow.aim(now); }
    while (acc >= DT) { acc -= DT; for (const p of all) p.sim.step(); }
  }
  const [a, b] = all, sea = seas.get('foghorn:boatclub')!;
  assert.ok(a.follow.on && b.follow.on);
  assert.ok(Math.abs(a.follow.t - b.follow.t) < 0.5);
  const theirs = new Map(b.sim.traffic.list.map(v => [v.id, v]));
  assert.equal(theirs.size, a.sim.traffic.list.length);
  for (const v of a.sim.traffic.list) { const q = theirs.get(v.id)!; assert.ok(Math.hypot(q.x - v.x, q.y - v.y) < 60, v.kind); }
  assert.equal(a.sim.weather!.pattern, b.sim.weather!.pattern);
  a.f.leave(); b.f.leave();
  for (let k = 0; k < 50 && rooms.size; k++) await new Promise(done => setTimeout(done, 10));
  assert.equal(rooms.size, 0);
  assert.equal(seas.get('foghorn:boatclub'), sea);
});

test('a server without the maps still lets people sail together', async t => {
  const server = createServer(), { stop, broadcast, seas } = sailing(server, undefined, () => null);
  t.after(stop);
  const ws = new WebSocket(origin.replace('http:', 'ws:') + path, { origin, createConnection: () => link(server) }), got: string[] = [];
  ws.on('message', raw => got.push(String(raw)));
  ws.once('open', () => ws.send(JSON.stringify({ join: 'Nori' })));
  await once(ws, 'message');
  broadcast();
  await once(ws, 'message');
  assert.equal(seas.size, 0);
  assert.ok(!got.some(m => m.includes('"world"')));
  ws.terminate();
});

test('everybody who joins is given a dock of their own, by the server', async t => {
  const { join, rooms } = fleet(t), world = loadWorld(), docks = world.meta.places.filter(p => p.mode === 'dock');
  const enter = async (p: WebSocket) => JSON.parse(String((await once(p, 'message'))[0])).dock as string;
  const given: string[] = [], players: WebSocket[] = [];
  for (let i = 0; i < LIMIT; i++) { players.push(join()); given.push(await enter(players[i])); }
  assert.equal(new Set(given).size, LIMIT);
  assert.ok(given.every(n => docks.some(p => p.n === n)));
  // Somebody who has sailed away to another harbor keeps it, and the one they were given is free again.
  const members = rooms.get('foghorn:boatclub')!, spot = docks.find(p => !given.includes(p.n))!, heard = once(members.get(1)!.socket, 'message');
  players[0].send(JSON.stringify({ ...pose, x: spot.x, y: spot.y }));
  await heard;
  for (let i = 0; i < 25; i++) {
    const left = once(members.get(LIMIT)!.socket, 'close');
    players.pop()!.close();
    await left;
    players.push(join());
    const dock = await enter(players.at(-1)!);
    assert.notEqual(dock, spot.n);
    assert.ok(!given.slice(1, LIMIT - 1).includes(dock));
  }
});

test('docks are picked at random, and shared only when there are no others', () => {
  const docks = [0, 5000, 10000].map(x => ({ x, y: 0 }));
  assert.deepEqual([0, 0.5, 0.99].map(r => freeDock(docks, [], () => r)!.x), [0, 5000, 10000]);
  assert.equal(freeDock(docks, [{ x: 200, y: 0 }], () => 0)!.x, 5000);
  assert.equal(freeDock(docks, [{ x: 0, y: 0 }, { x: 4900, y: 0 }, { x: 10400, y: 0 }], () => 0)!.x, 10000);
  assert.equal(freeDock([], []), undefined);
});

test('a game tells nobody where it is until it lies at the dock it was given', async t => {
  const { join, rooms } = fleet(t);
  const a = new Fleet(new URL(path, origin), () => {}, url => join(new URL(url).pathname + new URL(url).search, origin, '') as unknown as globalThis.WebSocket);
  let ready = false; const asked: string[] = [];
  a.name = 'Nori';
  a.onDock = dock => { asked.push(dock); return ready; };
  const run = async (n: number) => { for (let k = 0; k < n; k++) { a.tick(performance.now(), pose); await new Promise(done => setTimeout(done, 5)); } };
  await run(60);
  const seat = () => [...rooms.values()][0].get(1)!;
  assert.ok(asked.length && loadWorld().meta.places.some(p => p.n === asked[0]));
  assert.equal(seat().pose, undefined);
  ready = true;
  await run(60);
  assert.equal(seat().pose?.x, pose.x);
  const n = asked.length;
  await run(20);
  assert.equal(asked.length, n);
  a.leave();
});
