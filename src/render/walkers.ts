// People out for a walk in the streets near the boat. They keep to the pavement, turn round where a street ends, and run for the wall when a
// boat on wheels comes at them, so nobody is ever hit. Nothing here draws or touches the page, so tests can run it.
import { chance } from '../sim/city.ts';
import { next } from './look.ts';
import type { City } from '../sim/city.ts';

interface Motion { remaining: number; duration: number; kind: number; visits: number }
export interface Walker { pose?: number; motion?: Motion; x: number; y: number; /** The ground underfoot. */ z: number; /** The way they face, as a compass bearing. */ a: number; /** 0 to 1, for their clothes. */ look: number; /** Metres walked, which moves the legs. */ gait: number; /** 0 strolling to 1 running, arms up. */ fright: number; lane: number; s: number; dir: 1 | -1; side: 1 | -1; out: number; v: number }
/** What they look out for. `h` is a compass bearing, `on` false while she is afloat. */
export interface Danger { x: number; y: number; h: number; vx: number; vy: number; len: number; beam: number; on: boolean }
const WALK = 1.75, WALL = 2.3;
export class Walkers {
  private readonly animate = next();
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

// Instance Y stores metres walked divided by the character's scale. The stance
// foot travels back exactly one metre per metre travelled, then swings through.
export const WALK_NORMAL = `
  float limbId = aP.y, isArm = step(2.5, limbId), isLeg = step(0.5, limbId) - isArm;
  float action = max(0.0, -aS.z), modeId = floor(action), progress = fract(action);
  float rest = smoothstep(0.0, 0.16, progress) * (1.0 - smoothstep(0.82, 1.0, progress));
  float phone = modeId == 3.0 ? rest : 0.0;
  float speak = modeId == 2.0 ? rest : 0.0;
  float run = max(aS.z, 0.0), sideSign = mod(limbId, 2.0);
  float phase = fract(aS.y / 1.36 + 0.5 * sideSign);
  float swingT = max(0.0, 2.0 * phase - 1.0);
  float stepZ = 0.34 - 1.36 * phase + 1.36 * smoothstep(0.0, 1.0, swingT);
  // Keep the planted foot in place when stopping. Bring only the raised one in.
  stepZ *= 1.0 - rest * max(step(0.5, phase), isArm);
  float arc = sin(3.14159265 * swingT);
  float lift = arc * arc * (0.11 + run * 0.16) * (1.0 - rest);
  float gesture = speak * (0.7 + 0.25 * sin(progress * 30.0 + limbId * 2.4));
  float reach = limbId == 3.0 ? phone : 0.0;
  float shoulder = mix(-stepZ * 0.94, -2.65 + 0.25 * sin(aS.y * 8.0 + limbId), run) - 0.51 * reach - 0.48 * gesture;
  float bend = -2.12 * reach - 1.25 * gesture - 0.14 * (1.0 - rest);
  float joint = isArm * (shoulder + (position.y < 1.15 ? bend : 0.0));
  mat2 armRotation = mat2(cos(joint), sin(joint), -sin(joint), cos(joint));
  objectNormal.yz = armRotation * objectNormal.yz;
`;

export const WALK_VERTEX = `
  vec3 transformed = dressedPosition;
  if (isLeg > 0.5) {
    float ankle = clamp((0.84 - transformed.y) / 0.76, 0.0, 1.0);
    transformed.z += ankle * stepZ;
    transformed.y += ankle * lift;
  } else {
    if (isArm > 0.5) {
      vec2 elbow = vec2(-0.23, 0.0);
      vec2 offset = vec2(1.38, 0.0);
      if (position.y < 1.15) {
        transformed.yz -= elbow;
        offset += mat2(cos(shoulder), sin(shoulder), -sin(shoulder), cos(shoulder)) * elbow;
      }
      transformed.yz = offset + armRotation * (transformed.yz - vec2(1.38, 0.0));
      transformed.x -= reach * smoothstep(0.0, 0.27, 1.15 - position.y) * 0.13;
    }
    float sway = sin(aS.y * 4.619989) * (1.0 - rest);
    float weight = smoothstep(0.80, 1.40, transformed.y);
    transformed.x += weight * (0.026 * sway + 0.049 * rest * sin(4.0 * progress + aS.x * 6.28));
    transformed.y += weight * (0.019 * sway * sway + 0.004 * rest * sin(progress * 13.0));
    transformed.z += weight * (0.095 * run + 0.026 * phone + 0.018 * gesture);
    float head = smoothstep(1.44, 1.54, dressedPosition.y);
    transformed.z += head * (0.03 * phone + 0.009 * speak * sin(24.0 * progress));
    transformed.y -= head * 0.014 * phone;
    if (aP.x == 5.0 && phone < 0.05) transformed = vec3(0.0, 1.0, 0.0);
  }
`;
