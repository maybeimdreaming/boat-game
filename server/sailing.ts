import { WebSocket, WebSocketServer } from 'ws';
import type { Server } from 'node:http';
import { chatError, nameError } from '../src/crew.ts';
import { PLACES } from '../src/places.ts';
import { ROOM_RATE } from '../src/sim/mates.ts';
import { loadWorld } from './world.ts';
import { Breath, speak } from './voice.ts';
import { Ear, OneWorld } from '../src/sim/oneworld.ts';
import { act } from '../src/sim/wire.ts';
import type { World } from '../src/sim/world.ts';
import { LIMIT, STEP_MS, blow, freeDock, position, validRoom, type Captain } from '../src/fleet.ts';

export const playable = (id: string) => PLACES.some(p => p.ready && p.id === id);
type Peer = { socket: WebSocket; last: number; name?: string; pose?: Captain; ear: Ear; /** Where they were told to start, until they say where they are. */ dock?: { x: number; y: number }; /** Their game can play voices. */ hears?: boolean };
/** Metres between two boats' last known middles at which a crash is still believable, with game time running fast and news arriving late. */
const NEAR = 80;
type Room = Map<number, Peer>;
/** A room's world. It waits as it was for a while after the last player leaves, so a dropped connection or a reload does not start another. */
type Sea = { world: OneWorld; empty: number };
const WAIT = 120_000;
/** The same link always gives the same sea to begin with. */
const seedOf = (key: string) => { let h = 7; for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return Math.abs(h) % 1_000_000 + 1; };

// The server owns membership, seat numbers and publication cadence. Each skipper owns their pose.
export function sailing(server: Server, origin?: string, worldOf: (place: string) => World | null = loadWorld) {
  const options = { noServer: true, maxPayload: 4096, perMessageDeflate: false, closeTimeout: 2000 };
  const sockets = new WebSocketServer(options);
  const rooms = new Map<string, Room>(), seas = new Map<string, Sea>();
  server.on('upgrade', (request, socket, head) => {
    const url = URL.parse(request.url ?? '', 'http://localhost');
    const room = url?.searchParams.get('room') ?? '', place = url?.searchParams.get('place') ?? '';
    if (request.headers.origin !== (origin ?? 'http://' + request.headers.host) ||
      url?.pathname !== '/sail' || !validRoom(room) || !playable(place)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, ws => board(ws, place, room));
  });
  /** Somebody has connected. Tests come in here too, with a line of their own making. */
  function board(ws: WebSocket, place: string, room: string) {
    ws.on('error', () => ws.terminate());
    const key = place + ':' + room;
    const members: Room = rooms.get(key) ?? new Map();
    if (members.size >= LIMIT || sockets.clients.size > 128) return ws.close(4001, 'Full');
    rooms.set(key, members);
    let id = 1;
    while (members.has(id)) id++;
    const peer: Peer = { socket: ws, last: performance.now(), ear: new Ear() };
    members.set(id, peer);
    let tokens = 20, at = peer.last, chatted = -Infinity, hits = 10;
    const breath = new Breath();
    ws.on('message', (raw, binary) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      if (binary) { // speech, which has an allowance of its own
        const may = peer.name ? breath.take(now) : 'never';
        if (may === 'never' || (may === 'yes' && !speak(members, id, raw as Uint8Array))) ws.close(1008, 'Invalid traffic');
        return;
      }
      tokens = Math.min(20, tokens + (now - at) * 0.02) - 1;
      hits = Math.min(10, hits + (now - at) * 0.005);
      at = now;
      if (tokens < 0) return ws.close(1008, 'Invalid traffic');
      let data;
      try { data = JSON.parse(raw.toString()); } catch { return ws.close(1008, 'Invalid message'); }
      if (!peer.name) {
        const name = data?.join;
        const error = nameError(name);
        if (error) return ws.close(4002, error);
        if ([...members.values()].some(p => p.name?.toLowerCase() === name.toLowerCase()))
          return ws.close(4002, 'That username is taken in this room.');
        peer.name = name;
        peer.hears = data.voice === 1;
        const w = worldOf(place);
        if (!seas.has(key)) { if (w) seas.set(key, { world: new OneWorld(w, seedOf(key)), empty: 0 }); }
        // Nobody starts where somebody else is, or is about to be.
        const taken = [...members.values()].flatMap(p => p.pose ?? p.dock ?? []);
        const dock = w ? freeDock(w.meta.places.filter(p => p.mode === 'dock'), taken) : undefined;
        peer.dock = dock;
        ws.send(JSON.stringify({ welcome: id, rate: ROOM_RATE, dock: dock?.n, voice: 1 }));
        return;
      }
      if (data && typeof data === 'object' && 'chat' in data) {
        const error = chatError(data.chat) || (now - chatted < 1000 ? 'Wait a second before sending again.' : '');
        if (error) return ws.send(JSON.stringify({ error }));
        chatted = now;
        const line = JSON.stringify({ chat: { id, name: peer.name, text: data.chat.trim() } });
        for (const p of members.values()) if (p.name && p.socket.readyState === WebSocket.OPEN && p.socket.bufferedAmount < 16384) p.socket.send(line);
        return;
      }
      if (data && typeof data === 'object' && 'hit' in data) {
        // Only somebody close by, out on the water, can be hit. Anything else is dropped without a fuss: they may just have left.
        const b = blow(data.hit), to = members.get(data.hit?.to);
        if (!b) return ws.close(1008, 'Invalid hit');
        if (hits < 1 || !to?.pose || to === peer || !peer.pose || peer.pose.lost || to.pose.lost || to.pose.tied
          || Math.hypot(to.pose.x - peer.pose.x, to.pose.y - peer.pose.y) > NEAR) return;
        hits--;
        if (to.socket.readyState === WebSocket.OPEN && to.socket.bufferedAmount < 16384) to.socket.send(JSON.stringify({ hit: { from: id, ...b } }));
        return;
      }
      const next = position(data), did = data?.act === undefined ? null : act(data.act);
      if (!next || (data.act !== undefined && !did)) return ws.close(1008, 'Invalid position');
      peer.last = now;
      peer.pose = { ...next, id, name: peer.name };
      seas.get(key)?.world.pose(id, peer.pose, did);
    });
    ws.once('close', () => {
      members.delete(id);
      seas.get(key)?.world.leave(id);
      if (!members.size) rooms.delete(key);
    });
  }

  let before = performance.now();
  function broadcast() {
    const now = performance.now(), real = (now - before) / 1000;
    before = now;
    for (const [key, sea] of seas) if (rooms.has(key)) sea.empty = 0; else { sea.empty ||= now; if (now - sea.empty > WAIT) seas.delete(key); }
    for (const [key, members] of rooms) {
      const players: Captain[] = [];
      for (const peer of members.values()) {
        if (now - peer.last > (peer.name ? 15000 : 5000)) peer.socket.terminate();
        else if (peer.pose && peer.socket.readyState === WebSocket.OPEN) players.push(peer.pose);
      }
      const snapshot = JSON.stringify({ players });
      for (const { socket, name } of members.values())
        if (name && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 16384) socket.send(snapshot);
      const world = seas.get(key)?.world;
      if (!world) continue;
      world.advance(real);
      for (const [id, { socket, name, ear }] of members)
        if (name && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 16384) socket.send(JSON.stringify({ world: world.news(ear, id) }));
    }
  }
  const timer = setInterval(broadcast, STEP_MS);
  timer.unref();
  function stop() {
    clearInterval(timer);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  }
  server.once('close', stop);
  return { board, broadcast, rooms, seas, stop };
}
