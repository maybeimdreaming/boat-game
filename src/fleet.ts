// Shared sailing protocol. No career, input or navigation commands cross this boundary.
import { chatError, nameError, type ChatLine } from './crew.ts';
import { BOATS } from './sim/boats.ts';
import { jinxed, socked } from './sim/jinx.ts';
import { ROOM_RATE, type Blow, type MateState } from './sim/mates.ts';
import type { Act, News } from './sim/wire.ts';
import { SIZE, isPiece } from './voice.ts';

export const LIMIT = 8, STEP_MS = 100;
export const validRoom = (s: string) => /^[a-zA-Z0-9_-]{8,48}$/.test(s);
/** Speeds are in game metres a second, never worked out from positions, since game time can run faster than the clock. */
export type Position = Omit<MateState, 'id' | 'name'>;
export type Captain = MateState;
/** Faster than any boat goes, knocked about or not. */
const FASTEST = 40;

export function position(value: unknown): Position | null {
  if (!value || typeof value !== 'object') return null;
  const { boat, x, y, z, h, vx, vy, tied, lost } = value as Position;
  if (!BOATS.some(b => b.id === boat) || ![x, y, z, h, vx, vy].every(Number.isFinite) || typeof tied !== 'boolean' || typeof lost !== 'boolean' || Math.hypot(vx, vy) > FASTEST
    || Math.abs(x) > 32768 || Math.abs(y) > 32768 || Math.abs(z) > 4096 || Math.abs(h) > 2 * Math.PI) return null;
  return { boat, x, y, z, h, vx, vy, tied, lost };
}
/** The other half of a crash, checked before it is passed on and again before it hurts anyone. */
export function blow(value: unknown): Blow | null {
  if (!value || typeof value !== 'object') return null;
  const { j, px, py, ahead, across, kn } = value as Blow;
  if (![j, px, py, ahead, across, kn].every(Number.isFinite) || j <= 0 || j > 2e7 || Math.hypot(px, py) > 2e6
    || Math.abs(ahead) > 20 || Math.abs(across) > 20 || kn < 0 || kn > 160) return null;
  return { j, px, py, ahead, across, kn };
}

export function interpolate(a: Captain, b: Captain, fraction: number): Captain {
  if (a.name !== b.name || a.boat !== b.boat || Math.hypot(b.x - a.x, b.y - a.y) > 80) return b;
  const t = Math.min(1, Math.max(0, fraction)), dh = b.h - a.h;
  return { ...b, x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y),
    z: a.z + t * (b.z - a.z), h: a.h + t * Math.atan2(Math.sin(dh), Math.cos(dh)) };
}

/** How near a harbor another player may be before nobody else is started there, in metres. Harbors are more than a kilometre apart, and a berth up to 300 m from the middle of one. */
export const APART = 700;
/** A dock for somebody who joins: any that nobody is at, picked at random, or the one furthest from everybody if they are all taken. */
export function freeDock<T extends { x: number; y: number }>(docks: readonly T[], taken: readonly { x: number; y: number }[], random = Math.random): T | undefined {
  const room = (d: T) => Math.min(Infinity, ...taken.map(o => Math.hypot(o.x - d.x, o.y - d.y)));
  const free = docks.filter(d => room(d) > APART);
  if (free.length) return free[Math.floor(random() * free.length)];
  return [...docks].sort((a, b) => room(b) - room(a))[0];
}

export const colors = ['#00caba', '#ff9450', '#63a3ff', '#eb62b2', '#ffd545', '#a591ff', '#99db52', '#ff6363'];

export class Fleet {
  private socket?: WebSocket;
  private next = 0;
  private retry = 0;
  private delay = 1000;
  /** Tries at a server that has never answered. */
  private tries = 0;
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
  /** Another player's boat has hit ours. */
  onHit: (from: number, blow: Blow) => void = () => {};
  /** A piece of speech from another player. */
  onVoice: (from: number, piece: Uint8Array) => void = () => {};
  /** Whether this server passes voices on. Older ones hang up on anybody who tries. */
  voices = false;
  /** News of the world that the room shares. Servers from before there was one never send any. */
  onWorld: (news: News, me: number, now: number) => void = () => {};
  /** What to say about that world along with our position, each time it is sent. */
  act: ((me: number) => Act | undefined) | null = null;
  /** Where the server wants us to start, asked again until it answers true. Nobody is told where we are before that. */
  onDock: ((dock: string) => boolean) | null = null;
  private dock = '';
  private landed = false;
  /** How fast time runs for everyone here. The server decides. */
  rate = ROOM_RATE;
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
    this.socket.send(JSON.stringify({ chat: jinxed(this.name) ? socked(text) : text }));
    return '';
  }

  /** In a room, or trying to get back into one. False once that has been given up. */
  get together() { return this.retry !== Infinity; }

  /** Tells another player their boat has been hit. */
  hit(to: number, b: Blow) {
    if (this.id && this.socket?.readyState === 1) this.socket.send(JSON.stringify({ hit: { to, ...b } }));
  }

  /** Sends a piece of speech, or drops it if the connection is behind, so that positions never wait for it. */
  speak(piece: Uint8Array): boolean {
    const ws = this.socket;
    if (!this.id || !this.voices || ws?.readyState !== 1 || ws.bufferedAmount > 6 * SIZE) return false;
    ws.send(piece as Uint8Array<ArrayBuffer>);
    return true;
  }

  private connect(now: number) {
    let ws: WebSocket;
    try { ws = this.dial(this.address); }
    catch { this.status = 'Unavailable'; this.retry = Infinity; return; }
    this.socket = ws;
    ws.binaryType = 'arraybuffer';
    this.received = now;
    ws.onopen = () => { if (this.socket === ws) ws.send(JSON.stringify({ join: this.name, voice: 1 })); };
    ws.onmessage = event => {
      if (this.socket !== ws) return;
      if (event.data instanceof ArrayBuffer) {
        const raw = new Uint8Array(event.data), piece = raw.subarray(1);
        if (this.id && raw[0] !== this.id && isPiece(piece)) this.onVoice(raw[0], piece);
        return;
      }
      let data;
      try { data = JSON.parse(event.data); } catch { ws.close(); return; }
      if (Number.isInteger(data?.welcome) && data.welcome >= 1 && data.welcome <= LIMIT) {
        this.id = data.welcome;
        this.voices = data.voice === 1;
        if (Number.isFinite(data.rate)) this.rate = Math.min(20, Math.max(1, data.rate));
        if (typeof data.dock === 'string') this.dock = data.dock;
        this.delay = 1000;
        this.tries = -Infinity;
        this.status = 'Connected';
        this.notice('You are boat ' + this.id + ' · Invite friends from Trips');
        return;
      }
      if (typeof data?.error === 'string') { this.onError(data.error); return; }
      if (data?.hit) {
        const b = blow(data.hit);
        if (b && Number.isInteger(data.hit.from)) this.onHit(data.hit.from, b);
        return;
      }
      if (data?.world) { if (this.id) this.onWorld(data.world, this.id, performance.now()); return; }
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
      const full = event.code === 4001, nobody = !full && event.code !== 4002 && ++this.tries >= 4;
      this.reset();
      if (event.code === 4002) {
        this.name = '';
        this.onName(event.reason);
        return;
      }
      this.status = full ? 'Session full' : nobody ? 'No server here' : 'Reconnecting';
      this.notice(this.status + ' · Solo play continues');
      this.retry = full || nobody ? Infinity : performance.now() + this.delay;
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
    this.players = this.latest.map(p => interpolate(this.before.get(p.id) ?? p, p, (now - this.received) / STEP_MS));
    // Only on joining: after a dropped connection she is still where she was.
    // `pose` is from before the move, so the first one goes out next time.
    if (!this.landed && this.dock && this.onDock) { this.landed = this.onDock(this.dock); return; }
    this.landed = true;
    if (now >= this.next && ws.readyState === 1 && ws.bufferedAmount < 4096) {
      this.next = now + STEP_MS;
      const p = position(pose);
      const act = p && this.act?.(this.id);
      if (p) ws.send(JSON.stringify(act ? { ...p, act } : p));
    }
  }
}
