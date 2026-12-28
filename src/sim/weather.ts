// Weather that changes while you are out in it. A slow pattern covers the whole place (fair, breezy, grey, rain, fog), and smaller cells drift across it
// on the wind: squalls that hit hard and pass, and banks of fog. Everything is felt where the boat is: wind on the hull, the height of the sea, and how far
// anyone can see, cameras included.
import { rng } from './traffic.ts';
import { clamp, wrap } from './world.ts';
import type { World } from './world.ts';

/** What the weather is like in a place. Wind in m/s; `dir` is where it blows toward, in compass radians. The last three say how often to expect each, 1 being usual. */
export interface Climate { wind: [number, number]; dir: number; squalls: number; fog: number; rain: number }
export const MILD: Climate = { wind: [3.5, 9], dir: 1.4, squalls: 1, fog: 1, rain: 1 };
export type Pattern = 'fair' | 'breezy' | 'grey' | 'rain' | 'fog';
/** What a player can ask for instead of letting it change by itself. */
export type Wish = 'changing' | 'fair' | 'rain' | 'fog' | 'squalls';
export const WISHES: readonly Wish[] = ['changing', 'fair', 'rain', 'fog', 'squalls'];
/** Wind as a share of the climate's range, turn of the wind, cloud, rain and fog, each 0 to 1. */
interface Mix { wind: number; turn: number; cloud: number; rain: number; fog: number }
const PATTERNS: Record<Pattern, Mix & { odds: number }> = {
  fair: { wind: 0.3, turn: 0, cloud: 0.1, rain: 0, fog: 0, odds: 4 }, breezy: { wind: 0.85, turn: 0.15, cloud: 0.3, rain: 0, fog: 0, odds: 3 }, grey: { wind: 0.55, turn: -0.3, cloud: 0.8, rain: 0.06, fog: 0.03, odds: 2 },
  rain: { wind: 0.9, turn: -0.6, cloud: 1, rain: 0.6, fog: 0.05, odds: 1.4 }, fog: { wind: 0.05, turn: 0.2, cloud: 0.65, rain: 0, fog: 0.85, odds: 1 },
};
/** A squall or a fog bank: a round patch that drifts, comes on over its first minute and fades over its last. */
export interface Cell { k: 'squall' | 'fog'; x: number; y: number; r: number; vx: number; vy: number; age: number; life: number }
/** The whole of the weather, as it goes from the server to every game in a room: pattern, how far it has come on, seconds left of it, sea, what it was before, and the cells. */
export interface Sky { p: Pattern; k: number; l: number; s: number; m: number[]; c: number[][] }
/** The weather at one point. */
export interface Local { wx: number; wy: number; /** Wave height, 1 being a brisk day in open water. */ sea: number; rain: number; fog: number; cloud: number; /** Metres anyone can see. */ sight: number; /** 0..1, how far into a squall this is. */ squall: number }

const CLEAR = 14_000, BLEND = 110, TOP = 17.5, ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** How far you can see through so much rain and fog. */
export const sightIn = (rain: number, fog: number) => 1 / (1 / CLEAR + rain / 900 + (fog * fog) / 210);
/** The most a careful driver does in it, in steps so that the pace does not hunt. */
export function skyKn(l: Local): number { const see = l.sight > 520 ? 99 : l.sight > 330 ? 16 : l.sight > 230 ? 12 : 8, rough = l.sea > 1.65 ? 14 : l.sea > 1.45 ? 18 : 99; return Math.min(see, rough); }

export class Weather {
  readonly climate: Climate; pattern: Pattern = 'fair'; readonly cells: Cell[] = []; wish: Wish = 'changing'; /** Counts up at every flash; `strike` says how near it was, 0 to 1. */ flashes = 0; strike = 0;
  private from: Mix; private k = 1; private left: number; private sea: number; private next = 60; private bolt = 9; private R: () => number; private w: World; private told = ''; private toldAt = -999; private t = 0;
  here: Local;
  constructor(w: World, seed: number) {
    this.w = w; this.climate = { ...MILD, ...w.meta.climate }; this.R = rng(seed * 31 + 11); const R = this.R; this.pattern = R() < 0.55 ? 'fair' : R() < 0.6 ? 'breezy' : 'grey'; this.from = { ...PATTERNS[this.pattern] }; this.left = 150 + R() * 240; this.sea = this.swell(this.from.wind); this.here = this.at(0, 0);
  }
  private speed(k: number) { const [a, b] = this.climate.wind; return a + (b - a) * k; }
  private swell(k: number) { return clamp(this.speed(k) / 8, 0.3, 1.4); }
  /** The pattern as it stands, part way from the last one to the next. */
  private get mix(): Mix { const a = this.from, b = PATTERNS[this.pattern], k = ease(this.k), m = (q: keyof Mix) => a[q] + (b[q] - a[q]) * k; return { wind: m('wind'), turn: m('turn'), cloud: m('cloud'), rain: m('rain'), fog: m('fog') }; }

  /** What it is like at a point. */
  at(x: number, y: number): Local {
    const m = this.mix, dir = this.climate.dir + m.turn, v = this.speed(m.wind); let wx = Math.sin(dir) * v, wy = Math.cos(dir) * v, { rain, fog, cloud } = m, sea = this.sea, squall = 0;
    for (const c of this.cells) {
      const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy), on = ease(c.age / 60) * ease((c.life - c.age) / 60); if (d > c.r * 1.25) continue;
      if (c.k === 'fog') { fog = Math.max(fog, ease((1.15 - d / c.r) / 0.5) * on); continue; }
      // The wind goes round to the way the squall is moving and spills outward from its middle, hardest at the leading edge.
      const e = ease((1.2 - d / c.r) / 0.5) * on; if (e <= 0) continue; const s = Math.hypot(c.vx, c.vy) || 1, out = d > 1 ? 5 / d : 0; squall = Math.max(squall, e); wx += (((c.vx / s) * 12.5 + dx * out) - wx) * e; wy += (((c.vy / s) * 12.5 + dy * out) - wy) * e; rain = Math.max(rain, e); cloud = Math.max(cloud, 0.4 + 0.6 * e); sea += (Math.max(1.75, sea) - sea) * e;
    }
    return { wx, wy, sea, rain, fog, cloud, squall, sight: sightIn(rain, fog) };
  }

  /** Moves the weather on, once every fifth of a second or so. Returns something worth telling the player, if there is any. */
  step(dt: number, x: number, y: number, all: readonly { x: number; y: number }[] = [{ x, y }]): string | null {
    this.t += dt; const R = this.R; if (this.k < 1) this.k = Math.min(1, this.k + dt / BLEND); if ((this.left -= dt) <= 0 && !this.led) this.turnTo(this.pick()); const want = this.swell(this.mix.wind); this.sea += (want - this.sea) * (1 - Math.exp(-dt / 70)); // the sea takes its time to get up, and to go down
    for (const c of this.cells) { c.age += dt; c.x += c.vx * dt; c.y += c.vy * dt; } for (let i = this.cells.length - 1; i >= 0; i--) { const c = this.cells[i]; if (c.age > c.life || Math.abs(c.x) > this.w.halfX + 3000 || Math.abs(c.y) > this.w.halfY + 3000) this.cells.splice(i, 1); }
    if (!this.led && (this.next -= dt) <= 0) { const C = this.climate, busy = this.wish === 'squalls', sq = busy ? 3 : this.wish === 'changing' ? C.squalls * (this.pattern === 'fair' ? 0.5 : this.pattern === 'fog' ? 0 : 1) : 0, fg = this.wish === 'changing' ? C.fog * (this.pattern === 'breezy' || this.pattern === 'rain' ? 0.2 : 0.8) : 0; this.next = (busy ? 90 : 130) + R() * (busy ? 60 : 200); if (this.cells.length < 4) { const q = R() * 2.6; if (q < sq) this.send('squall', x, y); else if (q < sq + fg) this.send('fog', x, y); } }
    const l = (this.here = this.at(x, y)), near = this.led ? 0 : Math.max(0, ...all.map((q) => this.nearTo(q.x, q.y)));
    if (near > 0 && (this.bolt -= dt) <= 0) { this.bolt = 5 + R() * 16; this.strike = near; this.flashes++; }
    return this.tell(l, x, y);
  }
  /** How near the closest squall is, 0 to 1, for thunder. */
  private nearTo(x: number, y: number) { let near = 0; for (const c of this.cells) if (c.k === 'squall') near = Math.max(near, 1 - Math.max(0, Math.hypot(c.x - x, c.y - y) - c.r * 0.5) / 4500); return near; }
  /** In a room the server makes the weather, and every game only carries it on between one piece of news and the next. */
  led = false;
  /** Everything another game needs to have the same weather. */
  share(): Sky { const m = this.from, r = (v: number) => Math.round(v * 1000) / 1000; return { p: this.pattern, k: r(this.k), l: Math.round(this.left), s: r(this.sea), m: [m.wind, m.turn, m.cloud, m.rain, m.fog].map(r), c: this.cells.map((c) => [c.k === 'fog' ? 1 : 0, c.x, c.y, c.r, c.vx, c.vy, c.age, c.life].map(r)) }; }
  /** Takes on the weather that somebody else has. False if it makes no sense. */
  follow(q: Sky): boolean {
    const num = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every(Number.isFinite); if (!q || !Object.hasOwn(PATTERNS, q.p) || ![q.k, q.l, q.s].every(Number.isFinite) || !num(q.m, 5) || !Array.isArray(q.c) || q.c.length > 8 || !q.c.every((c) => num(c, 8))) return false;
    this.led = true; this.pattern = q.p; const [wind, turn, cloud, rain, fog] = q.m; this.from = { wind, turn, cloud, rain, fog }; this.k = clamp(q.k, 0, 1); this.left = q.l; this.sea = q.s; this.cells.length = 0; for (const c of q.c) this.cells.push({ k: c[0] ? 'fog' : 'squall', x: c[1], y: c[2], r: c[3], vx: c[4], vy: c[5], age: c[6], life: c[7] }); return true;
  }
  /** Lightning somewhere in the room, seen and heard from here if it is near enough. */
  flash(x: number, y: number) { const near = this.nearTo(x, y); if (near > 0) { this.strike = near; this.flashes++; } }
  /** Sends one drifting in from upwind, on a track that passes near a point. */
  send(k: Cell['k'], x: number, y: number) {
    const R = this.R, m = this.mix, dir = this.climate.dir + m.turn + (R() - 0.5) * 0.5, v = k === 'squall' ? 7 + R() * 3 : 1.6 + R() * 1.6, r = k === 'squall' ? 420 + R() * 380 : 650 + R() * 700, back = k === 'squall' ? 2300 + R() * 900 : 900 + R() * 700, side = (R() - 0.5) * r * 2.2;
    this.cells.push({ k, x: x - Math.sin(dir) * back + Math.cos(dir) * side, y: y - Math.cos(dir) * back - Math.sin(dir) * side, r, vx: Math.sin(dir) * v, vy: Math.cos(dir) * v, age: 0, life: k === 'squall' ? 520 + R() * 260 : 600 + R() * 500 });
  }
  private pick(): Pattern { const C = this.climate, all = (Object.keys(PATTERNS) as Pattern[]).filter((p) => p !== this.pattern), odds = (p: Pattern) => PATTERNS[p].odds * (p === 'fog' ? C.fog : p === 'rain' ? C.rain : 1); if (this.wish !== 'changing') return this.wish === 'squalls' ? 'breezy' : this.wish; let q = this.R() * all.reduce((s, p) => s + odds(p), 0); for (const p of all) if ((q -= odds(p)) <= 0) return p; return all[0]; }
  private turnTo(p: Pattern) { this.left = 200 + this.R() * 300; if (p === this.pattern) return; this.from = this.mix; this.pattern = p; this.k = 0; }
  /** Asks for a kind of weather. It comes on over the next minute or two, as weather does, unless `now`. */
  ask(w: Wish, x = 0, y = 0, now = false) { if (this.led) return; this.wish = w; if (w !== 'changing') { this.cells.length = 0; this.turnTo(this.pick()); if (now) { this.k = 1; this.sea = this.swell(PATTERNS[this.pattern].wind); } if (w === 'squalls') { this.send('squall', x, y); this.next = 90; } } this.here = this.at(x, y); }

  private tell(l: Local, x: number, y: number): string | null {
    let say = l.squall > 0.3 ? 'squall' : l.sight < 420 ? 'fog' : l.rain > 0.35 ? 'rain' : ''; if (say === 'squall' || say === 'fog' || say === 'rain') { if (say === this.told) return null; } else {
      const c = this.cells.find((q) => { if (q.k !== 'squall') return false; const dx = x - q.x, dy = y - q.y, on = (dx * q.vx + dy * q.vy) / Math.hypot(q.vx, q.vy), off = Math.abs(dx * q.vy - dy * q.vx) / Math.hypot(q.vx, q.vy); return on > 0 && on < 1500 + q.r && off < q.r * 1.1 && q.age > 30; }); if (c) say = 'coming'; else if (this.told && this.told !== 'coming' && l.sight > 1500 && l.squall === 0) say = ''; else { if (!c && this.told === 'coming') this.told = ''; /* it went by, so the next one is news again */ return null; } if (say === this.told) return null; }
    if (this.t - this.toldAt < 25 && say !== 'squall') return null; const was = this.told; this.told = say; this.toldAt = this.t; return say === 'squall' ? 'In the squall. Strong wind and heavy rain' : say === 'coming' ? 'Squall on the way' : say === 'fog' ? 'Fog. You can\u2019t see far' : say === 'rain' ? 'Rain setting in' : was ? 'Clearing up' : null;
  }
  /** A few words for the screen. */
  get name(): string { const l = this.here; return l.squall > 0.3 ? 'Squall' : l.fog > 0.6 ? 'Fog' : l.fog > 0.3 ? 'Misty' : l.rain > 0.35 ? 'Rain' : l.rain > 0.04 ? 'Drizzle' : l.cloud > 0.6 ? 'Overcast' : Math.hypot(l.wx, l.wy) > 7.5 ? 'Breezy' : 'Fair'; }

  save(): object { const r = (v: number) => Math.round(v * 100) / 100, m = this.mix; return { p: this.pattern, w: this.wish, k: r(this.k), l: Math.round(this.left), s: r(this.sea), n: Math.round(this.next), m: [m.wind, m.turn, m.cloud, m.rain, m.fog].map(r), c: this.cells.map((c) => [c.k === 'fog' ? 1 : 0, c.x, c.y, c.r, c.vx, c.vy, c.age, c.life].map(r)) }; }
  restore(s: unknown) {
    const q = s as { p: Pattern; w: Wish; k: number; l: number; s: number; n: number; m: number[]; c: number[][] } | undefined; if (!q || !PATTERNS[q.p] || !WISHES.includes(q.w) || ![q.k, q.l, q.s, q.n].every(Number.isFinite) || !Array.isArray(q.m) || q.m.length !== 5 || !q.m.every(Number.isFinite) || !Array.isArray(q.c) || !q.c.every((c) => Array.isArray(c) && c.length === 8 && c.every(Number.isFinite))) return;
    this.pattern = q.p; this.wish = q.w; const [wind, turn, cloud, rain, fog] = q.m.map((v, i) => clamp(v, i === 1 ? -3 : 0, i === 1 ? 3 : 1)); this.from = { wind, turn, cloud, rain, fog }; this.k = 0; this.left = clamp(q.l, 0, 600); this.sea = clamp(q.s, 0.3, 1.4); this.next = clamp(q.n, 5, 400); this.cells.length = 0; for (const c of q.c.slice(0, 4)) this.cells.push({ k: c[0] ? 'fog' : 'squall', x: c[1], y: c[2], r: clamp(c[3], 100, 2000), vx: c[4], vy: c[5], age: c[6], life: c[7] });
  }
}
/** Wind with its gusts, held to what the boat's thrusters can stand up to. `t` is the sim's own clock. */
export function gusty(wx: number, wy: number, t: number, squall = 0): [number, number] { const g = 1 + (0.18 + 0.05 * squall) * Math.sin(t * 0.31) + 0.1 * Math.sin(t * 0.83 + 1), v = Math.hypot(wx, wy) * g, k = v > TOP ? TOP / v : 1; return [wx * g * k, wy * g * k]; }
export const compass = (a: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((wrap(a) + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8];
