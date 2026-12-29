// People out for a walk in the streets near the boat. They keep to the pavement, turn round where a street ends, and run for the wall when a
// boat on wheels comes at them, so nobody is ever hit. Nothing here draws or touches the page, so tests can run it.
import { chance } from '../sim/city.ts';
import { old } from './look.ts';
import type { City } from '../sim/city.ts';

interface Motion { remaining: number; duration: number; kind: number; visits: number }
export interface Walker { pose?: number; motion?: Motion; x: number; y: number; /** The ground underfoot. */ z: number; /** The way they face, as a compass bearing. */ a: number; /** 0 to 1, for their clothes. */ look: number; /** Metres walked, which moves the legs. */ gait: number; /** 0 strolling to 1 running, arms up. */ fright: number; lane: number; s: number; dir: 1 | -1; side: 1 | -1; out: number; v: number }
/** What they look out for. `h` is a compass bearing, `on` false while she is afloat. */
export interface Danger { x: number; y: number; h: number; vx: number; vy: number; len: number; beam: number; on: boolean }
const WALK = 1.75, WALL = 2.3;
export class Walkers {
  private readonly animate = !old();
  readonly list: Walker[] = []; private city: City; private most: number; private reach: number; private n = 0; private wait = 0;
  constructor(city: City, most: number, reach: number) { this.city = city; this.most = most; this.reach = reach; }
  private put(x: number, y: number, inner: number) {
    let pick = null as { lane: number; s: number; kind: number } | null, seen = 0; for (const q of this.city.pieces(x, y, this.reach)) { const d = Math.hypot(q.ax - x, q.ay - y); if (q.lane < 0 || d < inner || d > this.reach || (q.kind === 0 && chance(q.lane, q.s) > 0.12)) continue; seen++; if (chance(this.n, seen, 3) < 1 / seen) pick = q; }
    if (!pick) return; const [lo, hi] = this.city.walk(pick.lane); if (hi - lo < 8) return; const k = this.n++, c = (i: number) => chance(k, i, 7); this.list.push({ x: 0, y: 0, z: 0, a: 0, look: c(1), gait: c(2) * 9, fright: 0, lane: pick.lane, s: Math.max(lo, Math.min(hi, pick.s + c(3) * 10)), dir: c(4) < 0.5 ? 1 : -1, side: c(5) < 0.5 ? 1 : -1, out: pick.kind === 1 ? WALK + (c(6) - 0.5) * 0.7 : 0.95 + (c(6) - 0.5) * 0.6, /* the pavement is narrower among gardens */ v: 1.1 + c(7) * 0.6 });
  }
  step(dt: number, x: number, y: number, boat: Danger) {
    for (let i = this.list.length - 1; i >= 0; i--) if (Math.hypot(this.list[i].x - x, this.list[i].y - y) > this.reach + 40 && this.list[i].x) this.list.splice(i, 1);
    if ((this.wait -= dt) <= 0) { this.wait = 0.25; const few = this.list.length < this.most / 3; for (let k = few ? 24 : 2; k > 0 && this.list.length < this.most; k--) this.put(x, y, few ? 12 : this.reach * 0.6); }
    for (const p of this.list) {
      // How soon she would be here, and whether she is coming this way.
      let scare = 0; if (boat.on) { const dx = p.x - boat.x, dy = p.y - boat.y, d = Math.hypot(dx, dy) || 1, sp = Math.hypot(boat.vx, boat.vy), to = (boat.vx * dx + boat.vy * dy) / d; if (d < boat.len * 0.5 + 5 || (d < 14 + sp * 1.6 && to > 0.6 * sp && sp > 1)) scare = 1; }
      p.fright += (scare - p.fright) * Math.min(1, dt * (scare ? 9 : 0.7)); const L = this.city.long(p.lane), [lo, hi] = this.city.walk(p.lane), v = p.v * (1 + 2.4 * p.fright);
      if (scare) { const [ax, ay] = this.city.at(p.lane, Math.max(0, p.s - 1)), [bx, by] = this.city.at(p.lane, Math.min(L, p.s + 1)); p.dir = (bx - ax) * (p.x - boat.x) + (by - ay) * (p.y - boat.y) > 0 ? 1 : -1; }
      const oldX = p.x, oldY = p.y, oldA = p.a;
      if (this.animate) advance(p, dt, v, lo, hi, !!scare);
      else {
        p.s += p.dir * v * dt; p.gait += v * dt;
        if (p.s < lo || p.s > hi) { p.s = Math.max(lo, Math.min(hi, p.s)); p.dir = p.dir > 0 ? -1 : 1; }
      }
      const [mx, my] = this.city.at(p.lane, p.s), [ax, ay] = this.city.at(p.lane, Math.max(0, p.s - 1.5)), [bx, by] = this.city.at(p.lane, Math.min(L, p.s + 1.5)), l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l, o = this.city.width(p.lane) + p.out + (WALL - p.out) * p.fright; let X = mx + ty * p.side * o, Y = my - tx * p.side * o;
      // Whatever happens, never under her.
      if (boat.on) { const s = Math.sin(boat.h), c = Math.cos(boat.h), dx = X - boat.x, dy = Y - boat.y, f = dx * s + dy * c, r = dx * c - dy * s, hw = boat.beam / 2 + 0.9; if (Math.abs(f) < boat.len / 2 + 0.9 && Math.abs(r) < hw) { const m = (r < 0 ? -hw : hw) - r; X += c * m; Y -= s * m; } }
      const first = !p.x && !p.y, nx = first ? X : p.x + (X - p.x) * Math.min(1, dt * 7), ny = first ? Y : p.y + (Y - p.y) * Math.min(1, dt * 7); p.x = nx; p.y = ny; if (!this.animate || first) p.z = this.city.world.height(nx, ny); p.a = Math.atan2(tx * p.dir, ty * p.dir);
      if (boat.on) { const s = Math.sin(boat.h), c = Math.cos(boat.h), dx = p.x - boat.x, dy = p.y - boat.y, f = dx * s + dy * c, r = dx * c - dy * s, hw = boat.beam / 2 + 0.5; if (Math.abs(f) < boat.len / 2 + 0.5 && Math.abs(r) < hw) { const m = (r < 0 ? -hw : hw) - r; p.x += c * m; p.y -= s * m; } }
      if (this.animate && !first) {
        // Measure after pavement smoothing and the last collision correction.
        p.gait += Math.hypot(p.x - oldX, p.y - oldY);
        p.z = this.city.world.height(p.x, p.y);
        const delta = Math.atan2(Math.sin(p.a - oldA), Math.cos(p.a - oldA));
        const bound = dt * (scare ? 12 : 5.5);
        p.a = oldA + Math.max(-bound, Math.min(bound, delta));
      }
    }
  }
}

// Pack an idle action and its progress into the negative half of the existing
// fright channel. Positive values keep the original running and evasion signal.
function advance(p: Walker, dt: number, speed: number, lo: number, hi: number, scare: boolean) {
  const m = p.motion ??= { remaining: 2 + p.look * 13, duration: 0, kind: 0, visits: 0 };
  m.remaining -= dt;
  if (scare || p.fright > 0.05) {
    m.kind = 0;
    m.remaining = 5;
  } else if (m.remaining <= 0) {
    const seed = Math.floor(p.look * 1e6);
    if (m.kind) {
      m.kind = 0;
      m.remaining = 9 + 16 * chance(seed, m.visits, 1);
    } else {
      m.kind = 1 + Math.floor(chance(seed, ++m.visits, 2) * 3);
      m.duration = m.remaining = 2.4 + 3.6 * chance(seed, m.visits, 3);
    }
  }
  if (!m.kind) {
    p.s += p.dir * speed * dt;
    if (p.s < lo || p.s > hi) {
      p.s = Math.max(lo, Math.min(hi, p.s));
      p.dir = p.dir > 0 ? -1 : 1;
      if (!scare) {
        m.kind = 4;
        m.duration = m.remaining = 0.72;
      }
    }
  }
  p.pose = m.kind ? -(m.kind + Math.min(0.999, 1 - m.remaining / m.duration)) : p.fright;
}

/** Metres walked for one step with each foot, and how far a foot lands ahead of the hips. */
export const STRIDE = 1.26, REACH = STRIDE / 4;
/** Puts a body through its walk. aS.y is the metres walked divided by the person's scale, and aS.z above 0 how frightened they are, or below 0
 *  something they do while standing: its number, and how far through it they are. A foot on the ground goes back exactly as fast as the body goes
 *  forward, so it never slides, and the knees bend to whatever that asks of the leg. Bodies face +Z here. aP.y is how much a corner goes with
 *  the arm, less than 0 for the one at -X. Leaves the answer in walkAt and walkN. */
/** What somebody does who stays where they are, as `pose` in place of a number under 4. aS.y is then the seconds gone by, for small movements. */
export const STAYS = { sit: -4, fishSitting: -5, fishStanding: -6, serve: -7 } as const;
export const WALK_GLSL = `
  vec3 turned(vec3 v, vec3 a, vec3 b) { vec3 w = cross(a, b); return v + cross(w, v) + cross(w, cross(w, v)) / (1.0 + max(dot(a, b), -0.98)); } // turns v by whatever takes a to b
  vec2 swung(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, p.y * c - p.x * s); } // p is up and forward; more a is further forward for what hangs down
  void walk(vec3 p, vec3 n, float part, float armShare, vec3 aS, out vec3 walkAt, out vec3 walkN) {
    float mode = floor(max(0.0, -aS.z)), through = fract(max(0.0, -aS.z)), rest = mode > 0.0 ? smoothstep(0.0, 0.16, through) * (1.0 - smoothstep(0.82, 1.0, through)) : 0.0, run = max(aS.z, 0.0), side = p.x < 0.0 ? 0.0 : 1.0, sgn = p.x < 0.0 ? -1.0 : 1.0;
    float cyc = aS.y / ${STRIDE}, phase = fract(cyc + 0.5 * side), u = max(0.0, 2.0 * phase - 1.0), z = ${REACH} - ${STRIDE} * phase + ${STRIDE} * smoothstep(0.0, 1.0, u), raised = step(0.5, phase); z *= 1.0 - rest * raised;
    float arc = sin(3.14159265 * u), up = arc * arc * (0.075 + 0.14 * run) * (1.0 - rest), roll = (phase < 0.5 ? smoothstep(0.30, 0.5, phase) * 0.62 - 0.26 * (1.0 - smoothstep(0.0, 0.09, phase)) : mix(0.62, -0.26, smoothstep(0.05, 0.75, u))) * (1.0 - rest * raised);
    float drop = mix(-0.031 - 0.027 * cos(12.5663706 * cyc), -0.003, rest), weight = 0.022 * sin(6.2831853 * cyc) * (1.0 - rest) + 0.030 * rest * (sin(4.0 * through + aS.x * 6.28)), twist = 0.10 * cos(6.2831853 * cyc) * (1.0 - rest);
    bool stays = mode > 3.5, sits = stays && mode < 5.5; if (stays) { rest = 1.0; roll = 0.0; twist = 0.0; run = 0.0; drop = mode < 4.5 ? -0.31 : mode < 5.5 ? -0.36 : -0.003; weight = sits ? 0.0 : 0.010 * sin(aS.y * 0.6 + aS.x * 40.0); up = 0.0; z = sits ? 0.40 - 0.05 * side * fract(aS.x * 7.0) : 0.05 - 0.09 * side; }
    vec2 hip = vec2(0.88 + drop, sgn * twist * -0.18), ankle = vec2(0.085 + up + 0.13 * sin(max(roll, 0.0)), z + 0.13 * (1.0 - cos(max(roll, 0.0)))), d = ankle - hip; float L1 = 0.41, L2 = 0.387, l = min(length(d), L1 + L2 - 0.002), aim = atan(d.y, -d.x), open_ = acos(clamp((L1 * L1 + l * l - L2 * L2) / (2.0 * L1 * l), -1.0, 1.0)), thigh = aim + open_; vec2 knee = hip + L1 * vec2(-cos(thigh), sin(thigh)); vec2 s2 = ankle - knee; float shin = atan(s2.y, -s2.x);
    vec3 q = p, m = n;
    if (part > 3.5 && part < 4.5) { q.yz = ankle + swung(p.yz - vec2(0.085, -0.012), -roll); m.yz = swung(n.yz, -roll); }
    else if (part > 1.5 && part < 2.5) {
      float low = 1.0 - smoothstep(0.40, 0.54, p.y), top = smoothstep(0.80, 0.95, p.y); vec2 a = hip + swung(p.yz - vec2(0.88, 0.0), thigh), b = knee + swung(p.yz - vec2(0.47, 0.0), shin), c = p.yz + vec2(drop, 0.0); q.yz = mix(mix(a, b, low), c, top); m.yz = swung(n.yz, mix(mix(thigh, shin, low), 0.0, top)); }
    else {
      float w = abs(armShare), hold = aS.x * 6.28; if (w > 0.0) {
        float swing = -(${REACH} - ${STRIDE} * phase + ${STRIDE} * smoothstep(0.0, 1.0, u)) * 1.25 * (1.0 - rest) + 0.02, phone = mode == 3.0 && sgn > 0.0 ? rest : 0.0, speak = mode == 2.0 ? rest * (sgn > 0.0 ? 1.0 : 0.55) : 0.0, bend = 0.28 + 0.45 * max(0.0, swing) + 1.75 * phone + speak * (1.05 + 0.40 * sin(through * 26.0 + sgn + hold)), lift = swing + 0.42 * phone + speak * (0.28 + 0.16 * sin(through * 19.0 + sgn * 2.0));
        lift = mix(lift, 2.55 + 0.25 * sin(aS.y * 8.0 + side * 2.0), run); bend = mix(bend, 0.5, run); float fore = 1.0 - smoothstep(1.07, 1.19, p.y); vec2 S = vec2(1.40, 0.0), E = S + swung(vec2(-0.27, 0.0), lift), a = S + swung(p.yz - S, lift), b = E + swung(p.yz - vec2(1.13, 0.0), lift + bend); vec2 r = mix(a, b, fore); q.yz = mix(p.yz, r, w); m.yz = swung(n.yz, w * (lift + bend * fore)); q.x -= sgn * w * fore * (0.10 * phone + 0.05 * speak); }
      if (stays && w > 0.0) { // hands on a table, a rod or a counter: each arm bends to where its hand should be
        vec3 T = mode < 4.5 ? vec3(sgn * (0.13 + 0.05 * side), 1.105, 0.33 - 0.05 * side) : mode < 6.5 ? vec3(-0.04 + sgn * 0.035, mode < 5.5 ? 1.15 : 1.17, 0.30 + 0.05 * side) : vec3(sgn * 0.17, 1.09 + 0.05 * side * sin(aS.y * 0.9), 0.29), S3 = vec3(sgn * 0.17, 1.40, 0.0), E3 = vec3(sgn * 0.20, 1.13, 0.0), to = T - S3; float far_ = min(length(to), 0.59); to = normalize(to);
        vec3 pole = vec3(sgn * 0.45, -1.0, -0.35); pole = normalize(pole - to * dot(pole, to)); float cs = clamp((0.0738 + far_ * far_ - 0.1089) / (2.0 * 0.2717 * far_), -1.0, 1.0); vec3 E = S3 + 0.2717 * (to * cs + pole * sqrt(1.0 - cs * cs)), u0 = normalize(E3 - S3), u1 = normalize(E - S3), f0 = normalize(vec3(sgn * 0.012, -0.33, 0.014)), f1 = normalize(S3 + to * far_ - E); float fore = 1.0 - smoothstep(1.07, 1.19, p.y);
        q = mix(p, mix(S3 + turned(p - S3, u0, u1), E + turned(p - E3, f0, f1), fore), w); m = mix(n, mix(turned(n, u0, u1), turned(n, f0, f1), fore), w); }
      if (part == 5.0 && (mode != 3.0 || rest < 0.05)) q = vec3(0.0, 1.1, 0.0);
      float high = smoothstep(0.88, 1.42, p.y), nod = stays ? (mode < 4.5 || mode > 6.5 ? 0.06 : 0.16) + 0.05 * sin(aS.y * 0.31 + hold) : mode == 3.0 ? 0.30 * rest : mode == 2.0 ? 0.07 * rest * sin(24.0 * through) : 0.0, turn = -twist * 0.9 * high; if (part > 5.5 || part == 3.0) { q.yz = vec2(1.49, 0.0) + swung(q.yz - vec2(1.49, 0.0), -nod); m.yz = swung(m.yz, -nod); turn = stays ? 0.45 * sin(aS.y * 0.23 + hold) * sin(aS.y * 0.11 + 2.0 * hold) : 0.25 * rest * sin(5.0 * through + hold) * step(mode, 2.5); }
      float ct = cos(turn), st = sin(turn); q.xz = vec2(q.x * ct + q.z * st, q.z * ct - q.x * st); m.xz = vec2(m.x * ct + m.z * st, m.z * ct - m.x * st); q.z += high * (0.085 * run + 0.012); q.y += drop; }
    q.x += weight * smoothstep(0.1, 0.95, p.y); walkAt = q; walkN = m;
  }
`;
