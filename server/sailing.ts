import { WebSocket, WebSocketServer } from 'ws';
import type { Server } from 'node:http';
import { chatError, nameError } from '../src/crew.ts';
import { PLACES } from '../src/places.ts';
import { ROOM_RATE } from '../src/sim/mates.ts';
import { LIMIT, STEP_MS, blow, position, validRoom, type Captain } from '../src/fleet.ts';

export const playable = (id: string) => PLACES.some(p => p.ready && p.id === id);
type Peer = { socket: WebSocket; last: number; name?: string; pose?: Captain };
/** Metres between two boats' last known middles at which a crash is still believable, with game time running fast and news arriving late. */
const NEAR = 80;
type Room = Map<number, Peer>;

// The server owns membership, seat numbers and publication cadence. Each skipper owns their pose.
export function sailing(server: Server, origin?: string) {
  const options = { noServer: true, maxPayload: 1024, perMessageDeflate: false, closeTimeout: 2000 };
  const sockets = new WebSocketServer(options);
  const rooms = new Map<string, Room>();
  server.on('upgrade', (request, socket, head) => {
    const url = URL.parse(request.url ?? '', 'http://localhost');
    const room = url?.searchParams.get('room') ?? '', place = url?.searchParams.get('place') ?? '';
    if (request.headers.origin !== (origin ?? 'http://' + request.headers.host) ||
      url?.pathname !== '/sail' || !validRoom(room) || !playable(place)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, ws => {
      ws.on('error', () => ws.terminate());
      const key = place + ':' + room;
      const members: Room = rooms.get(key) ?? new Map();
      if (members.size >= LIMIT || sockets.clients.size > 128) return ws.close(4001, 'Full');
      rooms.set(key, members);
      let id = 1;
      while (members.has(id)) id++;
      const peer: Peer = { socket: ws, last: performance.now() };
      members.set(id, peer);
      let tokens = 20, at = peer.last, chatted = -Infinity, hits = 10;
      ws.on('message', (raw, binary) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const now = performance.now();
        tokens = Math.min(20, tokens + (now - at) * 0.02) - 1;
        hits = Math.min(10, hits + (now - at) * 0.005);
        at = now;
        if (binary || tokens < 0) return ws.close(1008, 'Invalid traffic');
        let data;
        try { data = JSON.parse(raw.toString()); } catch { return ws.close(1008, 'Invalid message'); }
        if (!peer.name) {
          const name = data?.join;
          const error = nameError(name);
          if (error) return ws.close(4002, error);
          if ([...members.values()].some(p => p.name?.toLowerCase() === name.toLowerCase()))
            return ws.close(4002, 'That username is taken in this room.');
          peer.name = name;
          ws.send(JSON.stringify({ welcome: id, rate: ROOM_RATE }));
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
        const next = position(data);
        if (!next) return ws.close(1008, 'Invalid position');
        peer.last = now;
        peer.pose = { ...next, id, name: peer.name };
      });
      ws.once('close', () => {
        members.delete(id);
        if (!members.size) rooms.delete(key);
      });
    });
  });

  function broadcast() {
    const now = performance.now();
    for (const members of rooms.values()) {
      const players: Captain[] = [];
      for (const peer of members.values()) {
        if (now - peer.last > (peer.name ? 15000 : 5000)) peer.socket.terminate();
        else if (peer.pose && peer.socket.readyState === WebSocket.OPEN) players.push(peer.pose);
      }
      const snapshot = JSON.stringify({ players });
      for (const { socket, name } of members.values())
        if (name && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 16384) socket.send(snapshot);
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
  return { broadcast, rooms, stop };
}
