// Shared sailing protocol. No career, input or navigation commands cross this boundary.
import { chatError, nameError, type ChatLine } from './crew.ts';
import { BOATS, type BoatId } from './sim/boats.ts';

export const LIMIT = 8, STEP_MS = 100;
export const validRoom = (s: string) => /^[a-zA-Z0-9_-]{8,48}$/.test(s);
export interface Position { boat: BoatId; x: number; y: number; z: number; h: number }
export interface Captain extends Position { id: number; name: string }

export function position(value: unknown): Position | null {
  if (!value || typeof value !== 'object') return null;
  const { boat, x, y, z, h } = value as Position;
  if (!BOATS.some(b => b.id === boat) || ![x, y, z, h].every(Number.isFinite)
    || Math.abs(x) > 32768 || Math.abs(y) > 32768 || Math.abs(z) > 4096 || Math.abs(h) > 2 * Math.PI) return null;
  return { boat, x, y, z, h };
}

export function interpolate(a: Captain, b: Captain, fraction: number): Captain {
  if (a.name !== b.name || a.boat !== b.boat || Math.hypot(b.x - a.x, b.y - a.y) > 80) return b;
  const t = Math.min(1, Math.max(0, fraction)), dh = b.h - a.h;
  return { id: b.id, name: b.name, boat: b.boat, x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y),
    z: a.z + t * (b.z - a.z), h: a.h + t * Math.atan2(Math.sin(dh), Math.cos(dh)) };
}

export const colors = ['#00caba', '#ff9450', '#63a3ff', '#eb62b2', '#ffd545', '#a591ff', '#99db52', '#ff6363'];

export class Fleet {
  private socket?: WebSocket;
  private next = 0;
  private retry = 0;
  private delay = 1000;
  private received = 0;
  private before = new Map<number, Captain>();
  private latest: Captain[] = [];
  private address: string;
  private notice: (message: string) => void;
  private dial: (url: string) => WebSocket;
  name = '';
  onChat: (line: ChatLine) => void = () => {};
  onError: (message: string) => void = () => {};
  onName: (message: string) => void = () => {};
  id = 0;
  status = 'Connecting';
  players: Captain[] = [];

  constructor(url: URL, notice: (message: string) => void, dial = (address: string) => new WebSocket(address)) {
    this.address = url.href;
    this.notice = notice;
    this.dial = dial;
  }

  say(text: string) {
    const error = chatError(text);
    if (error) return error;
    if (!this.id || this.socket?.readyState !== 1) return 'Waiting for the server.';
    this.socket.send(JSON.stringify({ chat: text }));
    return '';
  }

  private connect(now: number) {
    let ws: WebSocket;
    try { ws = this.dial(this.address); }
    catch { this.status = 'Unavailable'; this.retry = Infinity; return; }
    this.socket = ws;
    this.received = now;
    ws.onopen = () => { if (this.socket === ws) ws.send(JSON.stringify({ join: this.name })); };
    ws.onmessage = event => {
      if (this.socket !== ws) return;
      let data;
      try { data = JSON.parse(event.data); } catch { ws.close(); return; }
      if (Number.isInteger(data?.welcome) && data.welcome >= 1 && data.welcome <= LIMIT) {
        this.id = data.welcome;
        this.delay = 1000;
        this.status = 'Connected';
        this.notice('You are boat ' + this.id + ' · Invite friends from Trips');
        return;
      }
      if (typeof data?.error === 'string') { this.onError(data.error); return; }
      if (data?.chat && !nameError(data.chat.name) && !chatError(data.chat.text)) {
        this.onChat(data.chat);
        return;
      }
      if (!this.id || !Array.isArray(data?.players) || data.players.length > LIMIT) return;
      const next: Captain[] = [];
      for (const row of data.players) {
        const p = position(row);
        if (p && !nameError(row.name) && Number.isInteger(row.id) && row.id > 0 && row.id <= LIMIT && row.id !== this.id)
          next.push({ ...p, id: row.id, name: row.name });
      }
      if (next.length !== this.latest.length) this.notice(next.length ? (next.length + 1) + ' boats in session' : 'You’re sailing alone');
      this.before = new Map(this.latest.map(p => [p.id, p]));
      this.latest = next;
      this.received = performance.now();
    };
    ws.onclose = event => {
      if (ws !== this.socket) return;
      const full = event.code === 4001;
      this.reset();
      if (event.code === 4002) {
        this.name = '';
        this.onName(event.reason);
        return;
      }
      this.status = full ? 'Session full' : 'Reconnecting';
      this.notice(this.status + ' · Solo play continues');
      this.retry = full ? Infinity : performance.now() + this.delay;
      this.delay = Math.min(30000, this.delay * 2);
    };
  }

  private reset() {
    this.socket = undefined;
    this.id = 0;
    this.latest = [];
    this.before.clear();
    this.players = [];
  }

  leave() {
    const ws = this.socket;
    this.reset();
    this.retry = Infinity;
    this.status = 'Disconnected';
    ws?.close();
  }

  tick(now: number, pose: Position) {
    if (!this.name) return;
    if (!this.socket && now >= this.retry) this.connect(now);
    const ws = this.socket;
    if (!ws) return;
    if (now - this.received > 10000) { ws.close(); return; }
    if (!this.id) return;
    if (now >= this.next && ws.readyState === 1 && ws.bufferedAmount < 4096) {
      this.next = now + STEP_MS;
      const p = position(pose);
      if (p) ws.send(JSON.stringify(p));
    }
    this.players = this.latest.map(p => interpolate(this.before.get(p.id) ?? p, p, (now - this.received) / STEP_MS));
  }
}
