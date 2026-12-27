import { WebSocket, WebSocketServer } from 'ws';
import type { Server } from 'node:http';
import { PLACES } from '../src/places.ts';
import { LIMIT, STEP_MS, position, validRoom, type Captain } from '../src/fleet.ts';

export const playable = (id: string) => PLACES.some(p => p.ready && p.id === id);
type Peer = { socket: WebSocket; last: number; pose?: Captain };
type Room = Map<number, Peer>;

// The server owns membership, seat numbers and publication cadence. Each skipper owns their pose.
export function sailing(server: Server, origin?: string) {
  const options = { noServer: true, maxPayload: 512, perMessageDeflate: false, closeTimeout: 2000 };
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
      let tokens = 20, at = peer.last;
      ws.on('message', (raw, binary) => {
        const now = performance.now();
        tokens = Math.min(20, tokens + (now - at) * 0.02) - 1;
        at = now;
        if (binary || tokens < 0) return ws.close(1008, 'Invalid traffic');
        let next;
        try { next = position(JSON.parse(raw.toString())); } catch { next = null; }
        if (!next) return ws.close(1008, 'Invalid position');
        peer.last = now;
        peer.pose = { ...next, id };
      });
      ws.once('close', () => {
        members.delete(id);
        if (!members.size) rooms.delete(key);
      });
      ws.send(JSON.stringify({ welcome: id }));
    });
  });

  function broadcast() {
    const now = performance.now();
    for (const members of rooms.values()) {
      const players: Captain[] = [];
      for (const peer of members.values()) {
        if (now - peer.last > 15000) peer.socket.terminate();
        else if (peer.pose && peer.socket.readyState === WebSocket.OPEN) players.push(peer.pose);
      }
      const snapshot = JSON.stringify({ players });
      for (const { socket } of members.values())
        if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 16384) socket.send(snapshot);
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
