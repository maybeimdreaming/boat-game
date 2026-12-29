import { checkpoint } from './rewind.ts';
// The cameras the self-driving sees with. Each is fixed to the boat and looks one way, and the driver knows about another vessel
// only while one of them can make it out: in the frame, big enough to recognise at that distance, lit well enough, and not behind land or a ship.
// The chart tells her about shore, piers and depth, as a map does in a car. Everything that moves has to be seen.
import { Painter, UP, WIDE, across, upright } from './picture.ts';
import type { Picture } from './picture.ts';
import { Follower, markReader, readScene } from './reader.ts';
import type { Find } from './reader.ts';
import type { Kind, Vessel } from './traffic.ts';
import type { World } from './world.ts';
import { wrap } from './world.ts';

/** `x` metres to starboard and `y` ahead of her middle, `z` above the water; which way it looks from the bow, and how wide, in radians. A `fisheye` sees more than half way round, right down to the water alongside; `tilt` is how far down its glass points. */
export interface Camera { name: string; x: number; y: number; z: number; a: number; fov: number; fisheye?: boolean; tilt?: number }
const D = Math.PI / 180, NEED = 6, LOOK = 0.2, ROUND = 0.25, FAR = 6000;
/** Laid out as on a self-driving car: long lenses to see far, a pair looking back along each side, and four fisheyes that between them see all the water close to her. */
export const CAMERAS: readonly Camera[] = [
  { name: 'Bow, far', x: 0.38, y: 0.89, z: 2.95, a: 0, fov: 35 * D }, { name: 'Bow, fisheye', x: -0.38, y: 0.89, z: 2.95, a: 0, fov: 190 * D, fisheye: true, tilt: 8 * D },
  { name: 'Port, forward', x: -1.60, y: 0.3, z: 2.86, a: -56 * D, fov: 80 * D }, { name: 'Starboard, forward', x: 1.60, y: 0.3, z: 2.86, a: 56 * D, fov: 80 * D },
  { name: 'Port, aft', x: -1.58, y: -2.4, z: 2.86, a: -136 * D, fov: 92 * D }, { name: 'Starboard, aft', x: 1.58, y: -2.4, z: 2.86, a: 136 * D, fov: 92 * D },
  { name: 'Stern, fisheye', x: 0, y: -2.68, z: 3.42, a: Math.PI, fov: 190 * D, fisheye: true, tilt: 14 * D },
  { name: 'Port, fisheye', x: -1.62, y: -0.9, z: 2.84, a: -90 * D, fov: 190 * D, fisheye: true, tilt: 20 * D }, { name: 'Starboard, fisheye', x: 1.62, y: -0.9, z: 2.84, a: 90 * D, fov: 190 * D, fisheye: true, tilt: 20 * D },
];
/** Pixels on the sensor for a metre at a metre away. It is twice as fine as the pictures she reads. */
const focal = CAMERAS.map((c) => across(c) * 2);
/** The same in the pictures she reads, top to bottom. */
const PIX = CAMERAS.map(upright);
/** Whose turn it is. A fisheye only looks after what is close, where nothing moves far across the frame between looks, so it takes every other round and nine cameras cost what seven did. */
const TURNS = [0, 1].flatMap((r) => { let f = 0; return CAMERAS.map((c, i) => [c, i] as const).filter(([c]) => !c.fisheye || f++ % 2 === r).map(([, i]) => i); }), SLOTS = TURNS.length / 2;
/** Precomputed boat-relative bearing (and sin/cos) for each pixel column of each camera. */
const COL_ANG = CAMERAS.map((c) => {
  const f = across(c), ang = new Float32Array(WIDE), sn = new Float32Array(WIDE), cs = new Float32Array(WIDE);
  for (let x = 0; x < WIDE; x++) { const a = wrap(c.a + (x + 0.5 - WIDE / 2) / f); ang[x] = a; sn[x] = Math.sin(a); cs[x] = Math.cos(a); }
  return { ang, sn, cs };
});
/** How high each stands out of the water, and whether she carries lights after dark. */
const TALL: Record<Kind, number> = { ferry: 12, ship: 38, sailboat: 13, powerboat: 3, kayak: 1.3, whale: 1.1, log: 0.4, moored: 9, patrol: 3.6, swimmer: 0.45, pot: 0.6, container: 0.5, dredger: 16, tug: 11, barge: 3.5, towline: 0.3, jetski: 1.5, mark: 1.8 }, DARK: Partial<Record<Kind, true>> = { kayak: true, whale: true, log: true, swimmer: true, pot: true, container: true, mark: true };
/** How long something is remembered once it is out of sight: a while if it was lying still, not long if it was under way. */
const KEEP = (v: Vessel) => (v.spd < 0.3 ? 90 : 12);

/** Whether something found in a picture is where the chart has a pier, a wall, a bridge or the shore, give or take how well its distance is known.
 *  Haze and darkness hide the line where a thing meets the water, which makes a pier look further off than it is and a shore nearer. */
function charted(w: World, q: Find): boolean {
  if (w.depth(q.x, q.y) < 0.3) return true; const dim = q.along < 2 ? 0 : 1 - (q.plain ?? 1), land = q.along > 4 ? q.d * 0.25 : 0, low = q.tall < 0.9, wide = q.along > 4 ? 4 + q.across : low ? 3.2 : 0.9, slack = q.along > 4 ? q.along * 2.4 : low ? 3 + q.along : 1.2, from = Math.max(-0.7 * q.d, -Math.min(160, slack) - q.d * 0.6 * dim), to = Math.min(160, slack) + q.d * 0.6 * dim;
  if (w.clearance(q.x, q.y) > to + land + wide + 25) return false; const s = Math.sin(q.dir), c = Math.cos(q.dir), n = Math.ceil((to + land - from) / 6);
  for (let k = 0; k <= n; k++) { const e = from + ((to + land - from) * k) / n, x = q.x + s * e, y = q.y + c * e; if (w.clearance(x, y) < 25 && (w.depth(x, y) < 0.3 || (e <= to && w.structDist(x, y, wide + 0.5) < wide))) return true; } return false;
}

/** Something seen, as the driver believes it to be. */
export interface Track { as: Vessel; /** The camera with the best view, how many pixels across, and how far off. */ cam: number; px: number; d: number; /** Seconds since any camera had it, 0 while one does. */ gone: number; /** Looks in a row, before it counts as real. */ looks: number; /** Where it is in that camera's picture. */ box?: [number, number, number, number] }
export class Eyes {
  readonly tracks = new Map<number, Track>(); /** What the driver steers by. */ list: Vessel[] = []; /** 1 by day, down to 0 on a dark night. */ light = 1; /** Metres anyone can see through the rain and fog. The weather sets it. */ sight = Infinity; private t = 0;
  /** Latest per-column visual shore/structure distance (metres, 0 = open water) from each camera's picture. */
  readonly shoreDist: (Float32Array | null)[] = Array(CAMERAS.length).fill(null);
  /** Closest visually detected shore or structure ahead of the bow (within ±30°), in metres, or Infinity when open. */
  shoreAhead = Infinity;
  /** Find other vessels by reading pictures. Off works out what each camera could see instead, which costs far less: phones, fast time and practice use that. */
  pictures = false; /** Vessels big enough that they must broadcast by radio who they are, where, how long and which way they are going. She takes that for the ones in view, since a hull that fills a whole picture cannot be measured from it. */ private static readonly radio = new Set<Kind>(['ship', 'ferry', 'tug', 'dredger']); private painter: Painter | null = null; private follower: Follower | null = null; private turn = 0; private was = false;
  /** The latest picture from each camera, while pictures are on. */
  get pics(): readonly Picture[] { return this.was && this.painter ? this.painter.pics : []; }

  /** Closest visually detected shore, pier, seawall or shut bridge around the boat (or within `halfArc` of `bearing` relative to the bow). */
  shoreClearance(_o?: { x: number; y: number; h: number }, bearing = 0, halfArc = Math.PI): number {
    let best = Infinity;
    for (let i = 0; i < CAMERAS.length; i++) {
      const s = this.shoreDist[i]; if (!s) continue;
      const cam = CAMERAS[i], { ang, sn, cs } = COL_ANG[i];
      for (let x = 1; x < WIDE; x++) {
        const d = s[x]; if (!(d > 0) || !(s[x - 1] > 0)) continue;
        if (halfArc < Math.PI && Math.abs(wrap(ang[x] - bearing)) > halfArc) continue;
        const dist = Math.hypot(cam.x + sn[x] * d, cam.y + cs[x] * d);
        if (dist < best) best = dist;
      }
    }
    return best;
  }

  private show: Painter | null = null; private next = 0; private ears = 0; private heard = new Map<number, Track>(); private shown = -1e9;
  /** Every camera's picture for somebody to look at, whether or not she steers by them, and also while time is stopped. Call it every frame with the clock in milliseconds: it takes `most` at a time or fewer, and gets round them all a few times a second. */
  look(w: World, o: { x: number; y: number; h: number }, others: readonly Vessel[], now: number, most = 2): readonly Picture[] {
    const air = { light: this.light, clear: Math.min(9000, this.sight / 2.2) };
    if (this.was && this.painter) {
      const P = this.painter;
      for (let i = 0; i < CAMERAS.length; i++) if (P.pics[i].n === 0) P.take(i, w, o, others, air);
      return P.pics;
    }
    const P = (this.show ??= new Painter(CAMERAS)); if (now - this.shown > 1500) for (let i = 0; i < CAMERAS.length; i++) P.take(i, w, o, others, air); else if (now - this.shown < 34) return P.pics; else for (let n = Math.min(most, Math.floor((now - this.shown) / 34)); n > 0; n--) P.take(this.next++ % CAMERAS.length, w, o, others, air); this.shown = now; return P.pics;
  }
  private glanced = -1e9;
  /** One camera's picture for somebody to look at now, whoever is steering and however. `now` is the clock in milliseconds, and it takes no more than `most` a second. */
  glance(i: number, w: World, o: { x: number; y: number; h: number }, others: readonly Vessel[], now: number, most = 15): Picture {
    const P = this.painter ?? (this.show ??= new Painter(CAMERAS)), p = P.pics[i]; if (p.n && now - this.glanced < 1000 / most) return p; this.glanced = now; return P.take(i, w, o, others, { light: this.light, clear: Math.min(9000, this.sight / 2.2) });
  }
  /** Where something is in the picture of the camera that has it: left, top, right and bottom, or nothing when it is out of the frame. */
  frame(k: Track, o: { x: number; y: number; h: number }): [number, number, number, number] | null {
    if (k.box) return k.box; const c = CAMERAS[k.cam], v = k.as, f = across(c), fy = upright(c), sh = Math.sin(o.h), ch = Math.cos(o.h), dx = v.x - o.x - c.x * ch - c.y * sh, dy = v.y - o.y + c.x * sh - c.y * ch, z = Math.hypot(dx, dy), a = Math.atan2(dx, dy); if (z < 2) return null;
    const m = WIDE / 2 + wrap(a - o.h - c.a) * f, half = ((v.len * Math.abs(Math.sin(v.h - a)) + v.beam * Math.abs(Math.cos(v.h - a))) / 2 / z) * f, foot = UP + (c.z * fy) / z; return m + half < 0 || m - half > WIDE ? null : [Math.max(0, m - half), Math.max(0, foot - (TALL[v.kind] * fy) / z), Math.min(WIDE, m + half), foot];
  }

  /** Everything she was looking at has changed for something else. */
  forget() { this.was = !this.pictures; }
  sees(id: number) { const k = this.tracks.get(id); return !!k && k.looks > 1 && k.gone === 0; }
  /** What the driver has for a given vessel, if anything. For drawing only: with pictures on it has no idea which of the game's boats it is looking at, so this goes by where they are. */
  about(v: Vessel, o: { x: number; y: number }): Track | null { if (!this.was || Eyes.radio.has(v.kind)) return this.tracks.get(v.id) ?? null; let best: Track | null = null, m = Math.max(18, Math.hypot(v.x - o.x, v.y - o.y) * 0.12) + v.len / 2; for (const k of this.tracks.values()) { const d = Math.hypot(k.as.x - v.x, k.as.y - v.y); if (d < m) { m = d; best = k; } } return best; }
  /** Whether something the driver is minding is this one of the game's boats. For drawing only. */
  same(f: Vessel | null, v: Vessel, o: { x: number; y: number }) { return !!f && (this.was ? this.about(v, o)?.as.id === f.id : f.id === v.id); }
  step(w: World, o: { x: number; y: number; h: number }, others: readonly Vessel[], dt: number) {
    if (this.pictures !== this.was) { this.was = this.pictures; this.tracks.clear(); this.heard.clear(); this.list = []; this.follower = null; this.shoreDist.fill(null); this.shoreAhead = Infinity; } if (this.pictures) { this.watch(w, o, others, dt); return; }
    // Between looks everything is carried on the way it was going.
    for (const k of this.tracks.values()) { const v = k.as, turn = (v.turn ?? 0) * dt; v.x += v.vx * dt; v.y += v.vy * dt; if (turn && v.spd > 0.05) { const c = Math.cos(turn), s = Math.sin(turn), vx = v.vx; v.vx = vx * c + v.vy * s; v.vy = v.vy * c - vx * s; v.h = wrap(v.h + turn); } }
    if ((this.t -= dt) > 0) return; this.t = LOOK; const lit = 0.35 + 0.65 * this.light, live = new Set<number>(), big = others.filter((u) => u.kind === 'ship' || u.kind === 'ferry');
    for (const v of others) {
      const best = this.best(w, o, big, v, DARK[v.kind] ? lit : 1); if (!best) continue; live.add(v.id); const k = this.tracks.get(v.id), [cam, px, d] = best;
      if (k) { Object.assign(k.as, v); k.cam = cam; k.px = px; k.d = d; k.gone = 0; k.looks++; } else this.tracks.set(v.id, { as: { ...v }, cam, px, d, gone: 0, looks: 1 });
    }
    for (const [id, k] of this.tracks) if (!live.has(id)) { k.gone += LOOK; if (k.looks < 2 || k.gone > KEEP(k.as)) this.tracks.delete(id); }
    this.list = []; for (const k of this.tracks.values()) if (k.looks > 1) this.list.push(k.as);
  }
  /** One picture at a time, round all the cameras four times a second, each read as soon as it is taken. */
  private watch(w: World, o: { x: number; y: number; h: number }, others: readonly Vessel[], dt: number) {
    const F = (this.follower ??= new Follower()), P = (this.painter ??= this.show ?? new Painter(CAMERAS)); this.show = null; F.advance(dt); for (const k of F.leads.values()) { k.gone += dt; k.lost += dt; }
    if ((this.t -= dt) <= 0) {
      this.t += ROUND / SLOTS; if (this.t < -ROUND) this.t = 0;
      for (let n = 0; n < 2; n++) {
        const i = TURNS[this.turn++ % TURNS.length];
        const scene = readScene(P.take(i, w, o, others, { light: this.light, clear: Math.min(9000, this.sight / 2.2) }), i, o, CAMERAS);
        this.shoreDist[i] = scene.shoreAt;
        F.take(scene.finds, i, o, (q) => charted(w, q));
        if (this.t > 0) break; this.t += ROUND / SLOTS;
      }
      this.shoreAhead = this.shoreClearance(o, 0, Math.PI / 6);
    }
    const told: Vessel[] = []; if ((this.ears -= dt) <= 0) { this.ears = ROUND; const old = this.heard, big = others.filter((u) => u.kind === 'ship' || u.kind === 'ferry'); this.heard = new Map(); for (const v of others) { if (!Eyes.radio.has(v.kind)) continue; const at = this.best(w, o, big, v, 1), k = old.get(v.id); if (at) this.heard.set(v.id, { as: { ...v }, cam: at[0], px: at[1], d: at[2], gone: 0, looks: (k?.looks ?? 0) + 1 }); else if (k && k.gone < 12) { k.gone += ROUND; this.heard.set(v.id, k); } } }
    else for (const k of this.heard.values()) { const v = k.as, t = (v.turn ?? 0) * dt; v.x += v.vx * dt; v.y += v.vy * dt; if (t && v.spd > 0.05) { v.h = wrap(v.h + t); v.vx = Math.sin(v.h) * v.spd; v.vy = Math.cos(v.h) * v.spd; } }
    this.list = []; this.tracks.clear(); for (const [id, k] of this.heard) { this.tracks.set(id, k); if (k.looks > 1) { this.list.push(k.as); told.push(k.as); } }
    for (const [id, k] of F.leads) { if (k.gone > (k.looks < 5 ? (CAMERAS[k.cam].fisheye ? 0.9 : 0.5) : Math.min(5, KEEP(k.as)) * Math.min(1, k.looks / 40 + 0.2))) { F.leads.delete(id); continue; } const d = Math.hypot(k.s[0] - o.x, k.s[1] - o.y); if (k.looks < 5 || Math.sqrt(Math.max(0, Math.max(k.P[0], k.P[5]))) > Math.max(12, d * 0.13)) continue; /* not sure enough of it to steer by */ if ((0.4 * k.d * k.d) / (CAMERAS[k.cam].z * PIX[k.cam]) > Math.max(12, d * 0.18) || k.d > d * 1.6 + 20) continue; /* so near the horizon that half a pixel would put it somewhere else, however long she looks */ if (told.some((v) => this.hides(v, k.s[0], k.s[1], o))) continue; /* part of something that has said what it is */ this.list.push(k.as); this.tracks.set(id, { as: k.as, cam: k.cam, px: k.px, d: k.d, gone: k.gone < ROUND * (CAMERAS[k.cam].fisheye ? 3 : 2) ? 0 : k.gone, looks: k.looks, box: k.box }); }
  }
  /** Whether a place seen from the boat is on a big hull, or beyond it where it could not be seen. */
  private hides(v: Vessel, x: number, y: number, o: { x: number; y: number }) {
    const s = Math.sin(v.h), c = Math.cos(v.h), dx = x - v.x, dy = y - v.y, d = Math.hypot(x - o.x, y - o.y), slack = 12 + d * 0.08; if (Math.abs(dx * s + dy * c) < v.len / 2 + slack && Math.abs(dx * c - dy * s) < v.beam / 2 + slack) return true;
    // Where the line of sight to it crosses her middle.
    const ex = x - o.x, ey = y - o.y, n = ex * c - ey * s, u = Math.abs(n) < 1e-6 ? 9 : ((v.x - o.x) * c - (v.y - o.y) * s) / n; if (u < 0 || u > 1.15) return false; return Math.abs((o.x + ex * u - v.x) * s + (o.y + ey * u - v.y) * c) < v.len / 2 + 4;
  }
  /** The camera with the clearest view of her: which, how many pixels across, how far off. */
  private best(w: World, o: { x: number; y: number; h: number }, big: readonly Vessel[], v: Vessel, lit: number): [number, number, number] | null {
    const dx = v.x - o.x, dy = v.y - o.y, d = Math.max(1, Math.hypot(dx, dy)); if (d > Math.min(FAR, this.sight) + v.len) return null; const size = Math.sqrt(v.len * TALL[v.kind]); let cam = -1, px = NEED / (lit * Math.exp((-2.2 * d) / this.sight)); const at = wrap(Math.atan2(dx, dy) - o.h), wide = Math.atan(v.len / 2 / d);
    for (let i = 0; i < CAMERAS.length; i++) { const c = CAMERAS[i], p = (focal[i] * size) / d; if (p > px && Math.abs(wrap(at - c.a)) < c.fov / 2 + wide) { px = p; cam = i; } }
    if (cam < 0) return null; const eye = CAMERAS[cam].z, top = TALL[v.kind], near = Math.max(0, d - v.len / 2);
    // Land in between, or the side of a ship.
    if (d > 60) for (let s = 30; s < near; s += Math.max(20, d / 50)) if (w.height(o.x + (dx * s) / d, o.y + (dy * s) / d) > Math.max(1.5, eye + ((top - eye) * s) / d)) return null;
    for (const u of big) { if (u === v || TALL[u.kind] < top) continue; const ux = u.x - o.x, uy = u.y - o.y, L = Math.hypot(ux, uy); if (L > d || L < u.len / 2) continue; const su = Math.sin(u.h), cu = Math.cos(u.h), half = ((Math.abs(su * dy - cu * dx) * u.len + Math.abs(cu * dy + su * dx) * u.beam) / (2 * d)) * 0.9; if (ux * dx + uy * dy > 0 && Math.abs(ux * dy - uy * dx) / d < half) return null; }
    return [cam, px, d];
  }
  /** Remembers everything as it is, and gives back a way to return to it. For practice runs that live a moment twice. */
  mark(): () => void {
    const restore = checkpoint(this), reader = (this.painter ?? this.show)?.pics;
    const calibration = reader && markReader(reader);
    return () => { restore(); calibration?.(); };
  }
}
