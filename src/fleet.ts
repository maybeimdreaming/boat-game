// Shared sailing protocol. No career, input or navigation commands cross this boundary.
import { chatError, nameError, type ChatLine } from './crew.ts';
import { BOATS } from './sim/boats.ts';
import { jinxed, socked } from './sim/jinx.ts';
import type { Blow, MateState } from './sim/mates.ts';
import { ROOM_RATE } from './sim/pace.ts';
import { shot, type Burst, type Shot } from './sim/gun.ts';
import type { Act, News } from './sim/wire.ts';
import { SIZE, isPiece } from './voice.ts';

/** Milliseconds between one word of where a boat is and the next, and how near another has to be, in metres, for hers to go out at the quicker rate. */
export const LIMIT = 8, STEP_MS = 100, QUICK_MS = 50, CLOSE = 200;
export const validRoom = (s: string) => /^[a-zA-Z0-9_-]{8,48}$/.test(s);
/** Speeds are in game metres a second, never worked out from positions, since game time can run faster than the clock. */
export type Position = Omit<MateState, 'id' | 'name'>;
export type Captain = MateState;
/** Faster than any boat goes, knocked about or not. */
const FASTEST = 40;

export function position(value: unknown): Position | null {
  if (!value || typeof value !== 'object') return null;
  const { boat, x, y, z, h, vx, vy, tied, lost, t, turn, helm, prop, up } = value as Position;
  if (!BOATS.some(b => b.id === boat) || ![x, y, z, h, vx, vy].every(Number.isFinite) || typeof tied !== 'boolean' || typeof lost !== 'boolean' || Math.hypot(vx, vy) > FASTEST
    || Math.abs(x) > 32768 || Math.abs(y) > 32768 || Math.abs(z) > 4096 || Math.abs(h) > 2 * Math.PI) return null;
  // These help the others carry her on until they hear more.
  if ((t !== undefined && !Number.isFinite(t)) || (turn !== undefined && !(Math.abs(turn) < 5)) || (prop !== undefined && !(Math.abs(prop) < 7)) || (up !== undefined && !(Math.abs(up) < 60))
    || (helm !== undefined && !(Array.isArray(helm) && helm.length === 4 && helm.every(v => Math.abs(v) <= 2)))) return null;
  return { boat, x, y, z, h, vx, vy, tied, lost, ...(t !== undefined && { t }), ...(turn !== undefined && { turn }), ...(helm && { helm }), ...(prop !== undefined && { prop }), ...(up !== undefined && { up }) };
}
/** The same in as few letters as will do, for those close by, who hear it twenty times a second. Their name and boat they know already. In the air she has no helm, and how fast she rises stands alone at the end. */
export type Brief = [id: number, x: number, y: number, z: number, h: number, vx: number, vy: number, tied: number, t: number | null, turn: number | null, prop: number | null, ...helm: number[]];
export const brief = (c: Captain): Brief => [c.id, c.x, c.y, c.z, c.h, c.vx, c.vy, c.tied ? 1 : 0, c.t ?? null, c.turn ?? null, c.prop ?? null, ...(c.up !== undefined ? [c.up] : c.helm ?? [])];
/** And back, for somebody already known. */
export function unfold(q: unknown, known: readonly Captain[]): Captain | null {
  if (!Array.isArray(q)) return null;
  const [id, x, y, z, h, vx, vy, tied, t, turn, prop, ...helm] = q as Brief, was = known.find(p => p.id === id);
  const p = was && position({ boat: was.boat, lost: was.lost, x, y, z, h, vx, vy, tied: tied === 1, t: t ?? undefined, turn: turn ?? undefined, prop: prop ?? undefined, ...(helm.length === 1 ? { up: helm[0] } : { helm: helm.length ? helm : undefined }) });
  return p ? { ...p, id, name: was.name } : null;
}
/** One player's half of a crash, as the server settled it. */
export function blow(value: unknown): Blow | null {
  if (!value || typeof value !== 'object') return null;
  const { t, j, px, py, ahead, across, kn, ours } = value as Blow;
  if (![t, j, px, py, ahead, across, kn, ours].every(Number.isFinite) || j <= 0 || j > 2e7 || Math.hypot(px, py) > 2e6
    || Math.abs(ahead) > 20 || Math.abs(across) > 20 || kn < 0 || kn > 160) return null;
  return { t, j, px, py, ahead, across, kn, ours };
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

/** The later of two words from the same boat. */
const newer = (a: Captain, b: Captain) => a.t !== undefined && b.t !== undefined && a.name === b.name && b.t <= a.t && a.t - b.t < 60 ? a : b;

export class Fleet {
  private socket?: WebSocket;
  private next = 0;
  private retry = 0;
  private delay = 1000;
  /** Tries at a server that has never answered. */
  private tries = 0;
  private received = 0;
  private latest: Captain[] = [];
  private address: string;
  private notice: (message: string) => void;
  private dial: (url: string) => WebSocket;
  name = '';
  onChat: (line: ChatLine) => void = () => {};
  onError: (message: string) => void = () => {};
  onName: (message: string) => void = () => {};
  /** We and another player's boat have hit each other: our half of it. */
  onHit: (from: number, blow: Blow) => void = () => {};
  /** Somebody has fired a deck gun, perhaps us, as the server settled it. */
  onShot: (shot: Shot) => void = () => {};
  /** Whether this server settles shots. Older ones hang up on anybody who fires. */
  private armed = false;
  /** A piece of speech from another player. */
  onVoice: (from: number, piece: Uint8Array) => void = () => {};
  /** Whether this server passes voices on. Older ones hang up on anybody who tries. */
  voices = false;
  /** The room's time when the server sent something, and when it came, in milliseconds by this machine's clock. `first` is the first since connecting. */
  onTime: (t: number, now: number, first: boolean) => void = () => {};
  private untold = true;
  /** Where everybody is by now, from the last that was heard of them. */
  reckon: ((heard: Captain[]) => Captain[]) | null = null;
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

  /** Tells the server that we ran into another player, at `t` by the room's clock. Where we are now goes out right behind it. */
  hit(to: number, t: number) {
    if (this.id && this.socket?.readyState === 1) this.socket.send(JSON.stringify({ hit: { to, t } }));
    this.next = 0;
  }

  /** Tells the server what our deck gun fired at. */
  fire(b: Burst) { if (this.id && this.armed && this.socket?.readyState === 1) this.socket.send(JSON.stringify({ gun: b })); }

  private captain(row: Captain): Captain | null {
    const p = position(row);
    return p && !nameError(row.name) && Number.isInteger(row.id) && row.id > 0 && row.id <= LIMIT && row.id !== this.id ? { ...p, id: row.id, name: row.name } : null;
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
        this.armed = data.gun === 1;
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
      if (data?.gun) { const s = this.id ? shot(data.gun) : null; if (s) this.onShot(s); return; }
      if (data?.world) { if (this.id) this.onWorld(data.world, this.id, performance.now()); return; }
      if (data?.chat && !nameError(data.chat.name) && !chatError(data.chat.text)) {
        this.onChat(data.chat);
        return;
      }
      // Somebody near by, between one full account and the next.
      if (data?.near) {
        const p = this.id ? unfold(data.near, this.latest) : null;
        if (p) this.latest = this.latest.map(q => q.id === p.id ? newer(q, p) : q);
        return;
      }
      if (!this.id || !Array.isArray(data?.players) || data.players.length > LIMIT) return;
      const next: Captain[] = [];
      for (const row of data.players) {
        const p = this.captain(row), was = p && this.latest.find(q => q.id === p.id);
        if (p) next.push(was ? newer(was, p) : p);
      }
      if (next.length !== this.latest.length) this.notice(next.length ? (next.length + 1) + ' boats in session' : 'You’re sailing alone');
      this.latest = next;
      this.received = performance.now();
      if (Number.isFinite(data.t)) { this.onTime(data.t, this.received, this.untold); this.untold = false; }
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
      this.notice(full || nobody ? this.status : 'Reconnecting · You can sail on');
      this.retry = full || nobody ? Infinity : performance.now() + this.delay;
      this.delay = Math.min(30000, this.delay * 2);
    };
  }

  private reset() {
    this.socket = undefined;
    this.untold = true;
    this.id = 0;
    this.latest = [];
    this.players = [];
  }

  leave() {
    const ws = this.socket;
    this.reset();
    this.retry = Infinity;
    this.status = 'Disconnected';
    ws?.close();
  }

  /** Leaves the room for now, to come back as somebody who joins for the first time: with a name to give and a dock to start from. Says what the name was. */
  restart(): string {
    const ws = this.socket, was = this.name;
    this.reset();
    this.name = this.dock = '';
    this.landed = false;
    this.retry = this.tries = 0;
    this.delay = 1000;
    this.status = 'Connecting';
    ws?.close();
    return was;
  }

  /** `where` is only asked for when it is time to say so. */
  tick(now: number, where: Position | (() => Position)) {
    if (!this.name) return;
    if (!this.socket && now >= this.retry) this.connect(now);
    const ws = this.socket;
    if (!ws) return;
    if (now - this.received > 10000) { ws.close(); return; }
    if (!this.id) return;
    this.players = this.reckon ? this.reckon(this.latest) : this.latest;
    // Only on joining: after a dropped connection she is still where she was.
    // `where` is from before the move, so the first one goes out next time.
    if (!this.landed && this.dock && this.onDock) { this.landed = this.onDock(this.dock); return; }
    this.landed = true;
    if (now >= this.next && ws.readyState === 1 && ws.bufferedAmount < 4096) {
      const pose = typeof where === 'function' ? where() : where;
      this.next = now + (this.latest.some(o => Math.hypot(o.x - pose.x, o.y - pose.y) < CLOSE) ? QUICK_MS : STEP_MS) - 4; // a picture is never drawn just on time
      const p = position(pose);
      const act = p && this.act?.(this.id);
      if (p) ws.send(JSON.stringify(act ? { ...p, act } : p));
    }
  }
}
