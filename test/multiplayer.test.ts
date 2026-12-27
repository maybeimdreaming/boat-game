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
import { FleetView } from '../src/render/fleet.ts';
import { Fleet, blow, interpolate, LIMIT, position } from '../src/fleet.ts';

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
  for (let i = 0; i < 40; i++) players[0].send(JSON.stringify(pose));
  assert.equal((await closed)[0], 1008);
});

test('poses interpolate along the short turn and snap across a respawn', () => {
  const a = { ...pose, id: 1, name: 'Boat1' }, b = { ...a, h: -3.1, x: 14 };
  const mid = interpolate(a, b, 0.5);
  assert.equal(mid.x, 12);
  assert.ok(Math.abs(mid.h - Math.PI) < 0.001);
  assert.equal(interpolate(a, { ...b, x: 500 }, 0.1).x, 500);
  assert.equal(position({ ...a, z: NaN }), null);
  assert.equal(position({ ...a, h: 6.2 })?.h, 6.2);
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

test('a hit reaches the player it names, unless they are docked, far off or it makes no sense', async t => {
  const { join, rooms, broadcast } = fleet(t);
  const connect = () => new Fleet(new URL(path, origin), () => {}, url =>
    join(new URL(url).pathname + new URL(url).search, origin, '') as unknown as globalThis.WebSocket);
  const a = connect(), b = connect(), hit = { j: 90000, px: 1000, py: -20, ahead: 2, across: -1, kn: 11 };
  let where = { ...pose, x: 30 }; const got: unknown[] = [];
  a.name = 'Nori';
  b.name = 'Rae';
  b.onHit = (from, blow) => got.push([from, blow]);
  const settle = async (n = 40) => { for (let k = 0; k < n; k++) { a.tick(performance.now(), pose); b.tick(performance.now(), where); broadcast(); await new Promise(done => setTimeout(done, 5)); } };
  await settle();
  assert.equal(a.rate, 1);
  assert.equal([...rooms.values()][0].size, 2);
  a.hit(b.id, hit);
  await settle();
  assert.deepEqual(got, [[a.id, hit]]);
  for (const next of [{ ...where, tied: true }, { ...where, x: 900 }, { ...where, lost: true }]) {
    where = next;
    await settle();
    a.hit(b.id, hit);
    await settle();
  }
  assert.equal(got.length, 1);
  assert.equal(blow({ ...hit, j: -1 }), null);
  assert.equal(blow({ ...hit, px: Infinity }), null);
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
