import { WebSocket, WebSocketServer } from 'ws';
import type { Server } from 'node:http';
import { chatError, nameError } from '../src/crew.ts';
import { PLACES } from '../src/places.ts';
import { ROOM_RATE } from '../src/sim/pace.ts';
import { loadWorld } from './world.ts';
import { Breath, speak } from './voice.ts';
import { Ear, OneWorld } from '../src/sim/oneworld.ts';
import { Referee } from '../src/sim/referee.ts';
import { burst } from '../src/sim/gun.ts';
import { Gunnery } from '../src/sim/gunnery.ts';
import { PACE, act } from '../src/sim/wire.ts';
import type { World } from '../src/sim/world.ts';
import { CLOSE, LIMIT, STEP_MS, brief, freeDock, position, validRoom, type Captain } from '../src/fleet.ts';

export const playable = (id: string) => PLACES.some(p => p.ready && p.id === id);
type Peer = { socket: WebSocket; last: number; name?: string; pose?: Captain; ear: Ear; /** Who was in the last full account they had. */ here?: string; /** Where they were told to start, until they say where they are. */ dock?: { x: number; y: number }; /** Their game can play voices. */ hears?: boolean };
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < CLOSE;
type Room = Map<number, Peer>;
/** Messages that somebody may send at once, and each millisecond. After a stall a few seconds' worth arrives together, and that is no reason to throw them out. */
const BURST = 120, RATE = 0.04;
/** A room's world. It waits as it was for a while after the last player leaves, so a dropped connection or a reload does not start another. */
type Sea = { world: OneWorld; empty: number };
const WAIT = 120_000;
/** The same link always gives the same sea to begin with. */
const seedOf = (key: string) => { let h = 7; for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return Math.abs(h) % 1_000_000 + 1; };

// The server owns membership, seat numbers and publication cadence. Each skipper owns their pose.
export function sailing(server: Server, origin?: string, worldOf: (place: string) => World | null = loadWorld) {
  const options = { noServer: true, maxPayload: 4096, perMessageDeflate: false, closeTimeout: 2000 };
  const sockets = new WebSocketServer(options);
  const send = ({ socket }: Peer, m: object | string) => { if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 16384) socket.send(typeof m === 'string' ? m : JSON.stringify(m)); };
  const rooms = new Map<string, Room>(), seas = new Map<string, Sea>(), referees = new Map<string, Referee>(), ranges = new Map<string, Gunnery>();
  let before = performance.now();
  /** The room's time just now, in seconds of the game. Without maps there is no world to keep it. */
  const timeOf = (key: string, now = performance.now()) => { const w = seas.get(key)?.world; return w ? w.now + Math.min(1, (now - before) / 1000) * PACE : (now / 1000) * PACE; };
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
    const referee = referees.get(key) ?? new Referee();
    referees.set(key, referee);
    const range = ranges.get(key) ?? new Gunnery(referee);
    ranges.set(key, range);
    let id = 1;
    while (members.has(id)) id++;
    const peer: Peer = { socket: ws, last: performance.now(), ear: new Ear() };
    members.set(id, peer);
    let tokens = BURST, at = peer.last, chatted = -Infinity, hits = 10;
    const breath = new Breath();
    ws.on('message', (raw, binary) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      if (binary) { // speech, which has an allowance of its own
        const may = peer.name ? breath.take(now) : 'never';
        if (may === 'never' || (may === 'yes' && !speak(members, id, raw as Uint8Array))) ws.close(1008, 'Invalid traffic');
        return;
      }
      tokens = Math.min(BURST, tokens + (now - at) * RATE) - 1;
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
        ws.send(JSON.stringify({ welcome: id, rate: ROOM_RATE, dock: dock?.n, voice: 1, gun: 1 }));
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
        // They only say that it happened. The referee works out the rest, and anything that can't be so is dropped without a fuss: the other may just have left.
        const other = data.hit?.to, to = members.get(other), t = data.hit?.t;
        if (!Number.isFinite(t) || !Number.isInteger(other)) return ws.close(1008, 'Invalid hit');
        if (hits < 1 || !to?.pose || !peer.pose) return;
        hits--;
        const halves = referee.claim(id, other, t, timeOf(key, now));
        if (!halves) return;
        send(peer, { hit: { from: other, ...halves[0] } });
        if (!to.pose.tied) send(to, { hit: { from: id, ...halves[1] } });
        return;
      }
      if (data && typeof data === 'object' && 'gun' in data) {
        const b = burst(data.gun);
        if (!b) return ws.close(1008, 'Invalid shot');
        const shot = range.settle(id, b, timeOf(key, now), seas.get(key)?.world ?? null);
        if (!shot) return;
        const line = JSON.stringify({ gun: shot });
        for (const p of members.values()) if (p.name) send(p, line);
        return;
      }
      const next = position(data), did = data?.act === undefined ? null : act(data.act);
      if (!next || (data.act !== undefined && !did)) return ws.close(1008, 'Invalid position');
      peer.last = now;
      peer.pose = { ...next, id, name: peer.name };
      const time = timeOf(key, now);
      referee.pose(id, peer.pose, time);
      range.pose(id, peer.pose, time);
      seas.get(key)?.world.pose(id, peer.pose, did);
      // Those close by are told at once, and the rest with the next full account.
      if (next.lost) return;
      let near = '';
      for (const p of members.values()) if (p !== peer && p.pose && close(p.pose, next)) send(p, near ||= JSON.stringify({ near: brief(peer.pose) }));
    });
    ws.once('close', () => {
      members.delete(id);
      seas.get(key)?.world.leave(id);
      referee.leave(id);
      range.leave(id);
      if (!members.size) { rooms.delete(key); referees.delete(key); ranges.delete(key); }
    });
  }

  /** Those who hear of everybody at once need the full account only now and then. */
  let round = 0;
  function broadcast() {
    round++;
    const now = performance.now(), real = (now - before) / 1000;
    before = now;
    for (const [key, sea] of seas) if (rooms.has(key)) sea.empty = 0; else { sea.empty ||= now; if (now - sea.empty > WAIT) seas.delete(key); }
    for (const [key, members] of rooms) {
      const world = seas.get(key)?.world;
      world?.advance(real);
      const players: Captain[] = [];
      for (const peer of members.values()) {
        if (now - peer.last > (peer.name ? 15000 : 5000)) peer.socket.terminate();
        else if (peer.pose && peer.socket.readyState === WebSocket.OPEN) players.push(peer.pose);
      }
      const snapshot = JSON.stringify({ t: Math.round(timeOf(key, now) * 1000) / 1000, players });
      const here = players.map(p => p.id + p.boat + p.lost).join();
      for (const peer of members.values()) {
        const { pose } = peer;
        if (!peer.name || (round % 5 && peer.here === here && pose && players.every(p => close(p, pose)))) continue;
        peer.here = here;
        send(peer, snapshot);
      }
      if (!world) continue;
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
