// People: one skinned mesh each, with joints, so the same figure can sit, stand, walk, steer and wave. Sock Boy is one of them.
// In her own frame a figure stands at the origin, feet at y = 0, facing -Z.
import * as THREE from 'three';
import { Fused, S, vesselFinish } from './finish.ts';
import type { Finish } from './finish.ts';
import { at, box, cyl, limb, surf } from './shapes.ts';
import type { P3 } from './shapes.ts';
import type { Look } from '../../sim/look.ts';

const HIP = 0.90, KNEE = 0.47, SHOULDER = 1.40, ELBOW = 1.13, WAIST = 1.04, NECK = 1.47, SX = 0.178, LX = 0.088;
const B = { hips: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, thighL: 7, shinL: 8, thighR: 9, shinR: 10 } as const; type Bone = keyof typeof B;
const PIVOT: [Bone, Bone | null, P3][] = [['hips', null, [0, HIP, 0]], ['chest', 'hips', [0, WAIST, 0]], ['head', 'chest', [0, NECK, 0.005]], ['armL', 'chest', [-SX, SHOULDER, 0]], ['foreL', 'armL', [-SX - 0.03, ELBOW, 0]], ['armR', 'chest', [SX, SHOULDER, 0]], ['foreR', 'armR', [SX + 0.03, ELBOW, 0]], ['thighL', 'hips', [-LX, HIP - 0.02, 0]], ['shinL', 'thighL', [-LX - 0.006, KNEE, 0]], ['thighR', 'hips', [LX, HIP - 0.02, 0]], ['shinR', 'thighR', [LX + 0.006, KNEE, 0]]];
const ease = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

/** Collects parts with the bones that move them: `low` takes over from `high` around the height `y`, over `soft` metres. */
class Body {
  private f = new Fused(); private si: number[] = []; private sw: number[] = [];
  add(f: Finish, g: THREE.BufferGeometry | THREE.BufferGeometry[], high: Bone, low: Bone = high, y = 0, soft = 0.05) { for (const q of Array.isArray(g) ? g : [g]) { this.f.add(f, q); const p = q.attributes.position; for (let i = 0; i < p.count; i++) { const k = high === low ? 0 : 1 - ease((p.getY(i) - y) / (2 * soft) + 0.5); this.si.push(B[high], B[low], 0, 0); this.sw.push(1 - k, k, 0, 0); } } return this; }
  geometry() { const g = this.f.geometry(); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); return g; }
}
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex(), ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, n = 12) => { const g = new THREE.SphereGeometry(r, n, Math.round(n * 0.7)); g.scale(sx, sy, sz); return at(g, x, y, z); };

/** A tube sock for a head: ribbed cuff and stripes at the neck, a face on the front, the heel behind, and the toe flopped over on top. */
function sockHead(b: Body, o: Look) {
  const c = new THREE.CatmullRomCurve3([[0, 1.43, 0.004], [0, 1.52, 0.004], [0, 1.62, -0.004], [0, 1.715, 0.002], [0.012, 1.795, 0.030], [0.052, 1.832, 0.082], [0.094, 1.782, 0.128], [0.108, 1.715, 0.140]].map((p) => new THREE.Vector3(...p))), P = new THREE.Vector3(), T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), R = [0.052, 0.062, 0.092, 0.101, 0.086, 0.064, 0.056, 0.052], len = c.getLength(), FRONT = -Math.PI / 2;
  const skin = (t: number, a: number, puff = 0): P3 => {
    c.getPointAt(t, P); c.getTangentAt(t, T); X.set(1, 0, 0).addScaledVector(T, -T.x).normalize(); Y.crossVectors(X, T); const w = c.getUtoTmapping(t, 0) * (R.length - 1), j = Math.min(R.length - 2, Math.floor(w)); let r = R[j] + (R[j + 1] - R[j]) * ease(w - j); if (t > 0.88) r *= Math.sqrt(Math.max(0, 1 - ((t - 0.88) / 0.12) ** 2));
    r += puff + (t < 0.19 ? 0.0024 * Math.cos(a * 24) : 0) + 0.017 * Math.exp(-(((t - 0.40) / 0.10) ** 2)) * Math.max(0, Math.sin(a)) + 0.004 * Math.sin(t * 34 + a) * Math.exp(-(((t - 0.62) / 0.08) ** 2)); // ribs, the heel, and creases where it folds
    return [P.x + (X.x * Math.cos(a) + Y.x * Math.sin(a)) * r, P.y + (X.y * Math.cos(a) + Y.y * Math.sin(a)) * r, P.z + (X.z * Math.cos(a) + Y.z * Math.sin(a)) * r];
  };
  const patch = (t0: number, t1: number, a0: number, a1: number, col: number, n: number, m: number, puff = 0) => { const g = surf(n, m, (u, v) => skin(t0 + (t1 - t0) * u, a0 + (a1 - a0) * v, puff), true), uv = g.attributes.uv; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) uv.setXY(i * (m + 1) + j, ((t0 + ((t1 - t0) * i) / n) * len) / 0.0125, ((a0 + ((a1 - a0) * j) / m) / 6.28318) * 44); b.add({ c: col, r: 0.98, s: S.knit }, g, 'head'); };
  for (const [a, z, col, n] of [[0, 0.045, o.sock, 3], [0.045, 0.085, o.stripe, 3], [0.085, 0.11, o.sock, 2], [0.11, 0.15, o.stripe2, 3], [0.15, 0.885, o.sock, 38], [0.885, 1, o.stripe, 10]] as const) patch(a, z, 0, Math.PI * 2, col, n, 44, col === o.sock ? 0 : 0.0008); patch(0.315, 0.485, Math.PI / 2 - 0.85, Math.PI / 2 + 0.85, o.stripe, 9, 14, 0.0012);
  // Button eyes, sewn on with a cross of thread, and a stitched smile.
  for (const s of [1, -1]) { const p = skin(0.435, FRONT + s * 0.40, 0.003), e = new THREE.Vector3(...p), n = e.clone().sub(c.getPointAt(0.435)).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), on = (g: THREE.BufferGeometry, up: number) => { g.translate(0, up, 0); g.applyQuaternion(q); g.translate(e.x, e.y, e.z); return g; }; b.add({ c: 0x14161b, r: 0.18, k: 1 }, [on(cyl(0.0185, 0.0185, 0.007, 22), 0.001), on(new THREE.TorusGeometry(0.0165, 0.0036, 7, 22).rotateX(Math.PI / 2), 0.0045)], 'head'); b.add({ c: 0xf3efe4, r: 0.9 }, [on(box(0.013, 0.0024, 0.0024, 0).rotateY(0.78), 0.0052), on(box(0.013, 0.0024, 0.0024, 0).rotateY(-0.78), 0.0052)], 'head'); }
  const grin: P3[] = Array.from({ length: 11 }, (_, i) => { const k = i / 5 - 1; return skin(0.327 + 0.036 * k * k, FRONT + k * 0.55, 0.0015); }); b.add({ c: 0x2a2320, r: 0.9 }, limb(grin, [0.0024, 0.0034, 0.0024], 1, 26, 6), 'head'); for (const k of [-0.75, -0.38, 0, 0.38, 0.75]) b.add({ c: 0x2a2320, r: 0.9 }, limb([skin(0.317 + 0.036 * k * k, FRONT + k * 0.55, 0.002), skin(0.337 + 0.036 * k * k, FRONT + k * 0.55, 0.002)], [0.0018, 0.0018], 1, 3, 5), 'head');
}

function personHead(b: Body, o: Look) {
  const cy = 1.615, sk: Finish = { c: o.skin, r: 0.52, k: 0.12 }, hr: Finish = { c: o.hair, r: 0.72 }, bump = (x: number, y: number, cx: number, py: number, w: number, h: number) => Math.exp(-(((x - cx) / w) ** 2) - (((y - py) / h) ** 2));
  const face = (u: number, a: number, out = 0): P3 => { // u from crown to chin, a round the head with 0 at the nose
    const f = u * Math.PI, y = Math.cos(f), q = Math.sin(f), x = Math.sin(a) * q, z = -Math.cos(a) * q, low = Math.max(0, -y), front = Math.max(0, -z); let rx = 0.0755 * (1 - 0.30 * Math.pow(low, 1.7)), rz = 0.096 * (1 - 0.13 * low), ry = 0.118; if (z > 0) rz *= 1 - 0.22 * low; rx += out; rz += out; ry += out;
    let push = 0; if (front > 0.3 && !out) { push += 0.024 * bump(x, y, 0, -0.16, 0.15, 0.13) + 0.010 * bump(x, y, 0, 0.04, 0.10, 0.18) - 0.0075 * (bump(x, y, 0.40, 0.09, 0.19, 0.11) + bump(x, y, -0.40, 0.09, 0.19, 0.11)) + 0.005 * bump(x, y, 0, -0.47, 0.24, 0.07) + 0.007 * bump(x, y, 0, -0.80, 0.24, 0.14) + 0.0035 * (bump(x, y, 0.55, -0.22, 0.25, 0.2) + bump(x, y, -0.55, -0.22, 0.25, 0.2)); } return [x * rx, cy + y * ry, z * rz - push];
  };
  b.add(sk, surf(34, 40, (u, v) => face(u, v * Math.PI * 2 + Math.PI), true), 'head'); b.add(sk, [1, -1].map((s) => { const g = new THREE.SphereGeometry(0.02, 10, 8); g.scale(0.38, 1.25, 0.8); return at(g, s * 0.076, cy - 0.008, 0.008, 0, s * 0.35); }), 'head');
  for (const s of [1, -1]) { b.add({ c: 0xf4f1ec, r: 0.15, k: 1 }, ball(0.0135, s * 0.0295, cy + 0.010, -0.0775, 1.15, 0.78, 0.8), 'head'); b.add({ c: o.eyes, r: 0.1, k: 1 }, ball(0.0066, s * 0.0290, cy + 0.010, -0.0862, 1, 1, 0.5, 10), 'head'); b.add({ c: 0x08080a, r: 0.05, k: 1 }, ball(0.0034, s * 0.0288, cy + 0.010, -0.0888, 1, 1, 0.4, 8), 'head'); b.add({ c: shade(o.skin, 0.82), r: 0.6 }, limb([[s * 0.014, cy + 0.017, -0.0875], [s * 0.030, cy + 0.0235, -0.0885], [s * 0.046, cy + 0.016, -0.079]], [0.0022, 0.0034, 0.0022], 1, 6, 5), 'head'); b.add(hr, limb([[s * 0.013, cy + 0.034, -0.0925], [s * 0.031, cy + 0.041, -0.0895], [s * 0.050, cy + 0.034, -0.077]], [0.0028, 0.0042, 0.0018], 0.8, 7, 5), 'head'); }
  b.add({ c: new THREE.Color(o.skin).lerp(new THREE.Color(0xa03a3a), 0.38).getHex(), r: 0.45, k: 0.3 }, limb([[-0.021, cy - 0.0525, -0.0865], [0, cy - 0.0555, -0.0955], [0.021, cy - 0.0525, -0.0865]], [0.0022, 0.0052, 0.0022], 0.9, 10, 6), 'head');
  const hat = o.hat !== 'none'; if (o.style !== 'bald') {
    const curl = o.style === 'curly', thick = hat ? 0.006 : curl ? 0.030 : 0.013; b.add(hr, surf(curl ? 26 : 16, 44, (u, v) => { const a = v * Math.PI * 2 + Math.PI, back = 0.5 - 0.5 * Math.cos(a), side = Math.abs(Math.sin(a)), end = 0.33 + 0.34 * ease(back * 1.7) + 0.05 * side + (o.style === 'long' || o.style === 'bun' ? 0.03 : 0), q = u * end, p = face(q, a, thick * (0.35 + 0.65 * Math.sin(Math.min(1, (1 - u) * 5) * 1.57)) + (curl ? 0.006 * Math.sin(q * 60 + a * 3) * Math.sin(a * 11) * (1 - u) : 0.0016 * Math.sin(a * 23) * Math.min(1, u * 3))); return p; }, true), 'head');
    if (o.style === 'long') b.add(hr, [limb([[0, cy + 0.03, 0.062], [0, cy - 0.09, 0.090], [0, cy - 0.23, 0.092], [0, cy - 0.31, 0.080]], [0.074, 0.088, 0.082, 0.030], 0.46, 14, 16), ...[1, -1].map((s) => limb([[s * 0.070, cy + 0.035, 0.018], [s * 0.084, cy - 0.06, 0.030], [s * 0.082, cy - 0.19, 0.034]], [0.024, 0.026, 0.010], 0.75, 9, 9))], 'head'); if (o.style === 'bun') b.add(hr, ball(0.046, 0, cy + 0.085, 0.082, 1, 0.92, 0.95, 16), 'head');
    if (o.beard) b.add(hr, surf(10, 30, (u, v) => { const a = (v - 0.5) * 3.3, p = face(0.60 + u * 0.40 - 0.06 * Math.abs(a) + (Math.abs(a) < 0.34 ? 0.065 * (1 - u) : 0), a, 0.007 * Math.sin(Math.min(1, u * 4) * 1.57)); return p; }, false), 'head');
  }
  if (o.glasses) b.add({ c: 0x0a0b0d, r: 0.08, k: 1 }, [...[1, -1].map((s) => at(box(0.047, 0.032, 0.006, 0.0029), s * 0.0295, cy + 0.011, -0.0975, 0, s * -0.16)), limb([[-0.012, cy + 0.016, -0.1005], [0, cy + 0.019, -0.102], [0.012, cy + 0.016, -0.1005]], [0.002, 0.002], 1, 4, 5), ...[1, -1].map((s) => limb([[s * 0.052, cy + 0.017, -0.093], [s * 0.078, cy + 0.015, -0.03], [s * 0.077, cy + 0.006, 0.015]], [0.0022, 0.0022, 0.0022], 1, 6, 5))], 'head');
}
/** A hood pulled up round the head, open at the front, with a rolled edge, and the rest of what makes a hoodie: long sleeves with cuffs, a pocket, a hem and two cords. */
function hoodie(b: Body, o: Look) {
  const f: Finish = { c: o.top, r: 0.94 }, band: Finish = { c: shade(o.top, 0.80), r: 0.96 }, pale: Finish = { c: 0xd8d6cf, r: 0.9 }, w = o.build, cy = 1.626;
  const skin = (u: number, v: number, puff = 0): P3 => { // u from the edge of the opening to the back of the head, v round it
    const a = v * 6.28318, up = Math.sin(a), side = Math.cos(a), from = 0.98 + 0.10 * up, t = from + (Math.PI - from) * u, q = Math.sin(t), low = Math.max(0, -up), k = 1 + puff, fold = 0.0035 * Math.sin(u * 13 + side * 4) * Math.sin(u * 3.1);
    return [side * q * (0.113 + fold) * k * (1 - 0.10 * Math.max(0, up)), Math.max(1.442 + 0.018 * u, cy + up * q * (0.158 + 0.045 * low + fold) * k + 0.012 * u * Math.max(0, up)), 0.012 - Math.cos(t) * 0.132 * k - 0.020 * Math.max(0, up) * (1 - u) ** 2 + 0.012 * u * Math.max(0, up)];
  };
  b.add(f, surf(22, 44, (u, v) => skin(u, v), true), 'head', 'chest', 1.475, 0.035); b.add(band, surf(6, 44, (u, v) => { const p = skin(0.02, v), a = u * 6.28318, d = skin(0.10, v), r = 0.0075; return [p[0] * (1 + Math.cos(a) * r * 9), p[1] + (p[1] - cy) * Math.cos(a) * r * 8, p[2] + Math.sin(a) * r + (d[2] - p[2]) * 0.05]; }, true), 'head', 'chest', 1.475, 0.035);
  b.add(f, at(new THREE.TorusGeometry(0.090, 0.026, 9, 30).rotateX(Math.PI / 2).scale(1.12, 0.9, 0.94), 0, 1.442, 0.010, 0.10), 'chest');
  for (const s of [1, -1]) { const arm = s > 0 ? 'armR' : 'armL', fore = s > 0 ? 'foreR' : 'foreL', x = s * SX, e = s * (SX + 0.03), h = s * (SX + 0.036); b.add(f, limb([[x - s * 0.030, 1.412, 0.003], [x + s * 0.004, 1.372, 0.003], [x + s * 0.019, ELBOW + 0.13, 0.003], [e, ELBOW, 0.004], [h, 0.99, -0.004], [h, 0.885, -0.010]], [0.040, 0.060, 0.057, 0.052, 0.048, 0.043], 1, 26, 16), arm, fore, ELBOW, 0.05); b.add(band, limb([[h, 0.912, -0.008], [h, 0.888, -0.010], [h, 0.862, -0.011]], [0.040, 0.041, 0.037], 1, 6, 14), fore); b.add(pale, limb([[s * 0.030, 1.442, -0.082], [s * 0.034, 1.38, -0.112], [s * 0.036, 1.30, -0.122]], [0.0034, 0.0034, 0.0044], 1, 10, 6), 'chest'); }
  b.add(band, surf(5, 34, (u, v) => { const a = v * 6.28318, r = 1.035 + 0.02 * Math.sin(u * Math.PI); return [Math.cos(a) * 0.170 * w * r, 0.880 + u * 0.050, Math.sin(a) * 0.126 * w * r + 0.004]; }, true), 'hips'); b.add(band, at(box(0.200 * w, 0.120, 0.012, 0.005), 0, 1.018, -0.1045 * w - 0.003, 0.035), 'chest', 'hips', WAIST, 0.08);
}
/** Hats fit over either kind of head. */
function hat(b: Body, o: Look) {
  if (o.hat === 'none') return; if (o.hat === 'hood') { hoodie(b, o); return; } const sock = o.head === 'sock', y = sock ? 1.728 : 1.668, z = sock ? 0.004 : 0.006, tilt = sock ? 0.05 : 0, k = sock ? 1.08 : 1, on = (g: THREE.BufferGeometry, up = 0, fwd = 0) => { g.scale(k, k, k); return at(g, 0, y + up, z + fwd, tilt); }, dome = (r: number, h: number) => { const g = new THREE.SphereGeometry(r, 26, 12, 0, 6.2832, 0, 1.57); g.scale(0.90, h / r, 1.05); return g; };
  if (o.hat === 'captain') { const crown = new THREE.LatheGeometry([[0, 0.078], [0.07, 0.080], [0.118, 0.068], [0.121, 0.058], [0.095, 0.034], [0.091, 0.030]].map(([r, h]) => new THREE.Vector2(r, h)), 32); crown.scale(0.93, 1, 1.06); const wall = new THREE.CylinderGeometry(0.091, 0.0905, 0.036, 32, 1, true); wall.scale(0.93, 1, 1.06); b.add({ c: 0xf6f4ee, r: 0.8 }, on(crown), 'head'); b.add({ c: 0x141c2e, r: 0.75 }, on(wall, 0.013), 'head'); const peak = surf(6, 18, (u, v) => { const a = (v - 0.5) * 2.2, r = 0.092 + u * 0.040 * Math.cos(a * 0.62); return [Math.sin(a) * r * 0.93, -0.003 - u * 0.018, -Math.cos(a) * r * 1.06]; }); b.add({ c: 0x0c0f16, r: 0.12, k: 1 }, on(peak), 'head'); b.add({ c: 0xd9a93a, r: 0.25, m: 1 }, [on(ball(0.0125, 0, 0.040, -0.104, 1, 1.15, 0.4)), on(limb([[-0.078, 0.004, -0.060], [0, 0.002, -0.101], [0.078, 0.004, -0.060]], [0.0035, 0.0035, 0.0035], 1, 16, 6))], 'head'); }
  else if (o.hat === 'beanie') { b.add({ c: o.stripe, r: 0.98, s: S.knit }, (() => { const g = on(dome(0.094, 0.112), -0.006), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 13, uv.getX(i) * 46); return g; })(), 'head'); b.add({ c: shade(o.stripe, 0.82), r: 0.98 }, on((() => { const g = new THREE.TorusGeometry(0.092, 0.013, 8, 32).rotateX(Math.PI / 2); g.scale(0.92, 1.7, 1.06); return g; })(), -0.002), 'head'); b.add({ c: 0xf1e8d6, r: 1 }, on(ball(0.027, 0, 0.118, 0, 1, 1, 1, 14)), 'head'); }
  else { const straw: Finish = { c: 0xd9bd84, r: 0.95 }; b.add(straw, on(dome(0.095, 0.094), 0), 'head'); b.add(straw, on(surf(6, 40, (u, v) => { const a = v * 6.2832, r = 0.088 + u * 0.105; return [Math.cos(a) * r, 0.002 - u * u * 0.018 + 0.006 * Math.sin(a * 2) * u, Math.sin(a) * r]; })), 'head'); b.add({ c: o.stripe, r: 0.8 }, on((() => { const g = new THREE.CylinderGeometry(0.0925, 0.0955, 0.024, 32, 1, true); g.scale(0.905, 1, 1.055); return g; })(), 0.014), 'head'); }
}

function build(o: Look): THREE.BufferGeometry {
  const b = new Body(), sk: Finish = { c: o.skin, r: 0.55 }, tp: Finish = { c: o.top, r: 0.88 }, lg: Finish = { c: o.legs, r: 0.9 }, w = o.build;
  // Shirt and trousers, with a hem that hangs over the belt.
  const prof: [number, number, number][] = [[0.895, 0.168 * w, 0.124 * w], [0.95, 0.158 * w, 0.116 * w], [1.05, 0.145 * w, 0.105 * w], [1.17, 0.152 * w, 0.110 * w], [1.27, 0.170 * w, 0.115], [1.345, 0.184, 0.108], [1.395, 0.178, 0.094], [1.432, 0.128, 0.078], [1.458, 0.080, 0.066], [1.474, 0.063, 0.062]], line = new THREE.CatmullRomCurve3(prof.map((q) => new THREE.Vector3(...q))), v3 = new THREE.Vector3();
  b.add(tp, surf(40, 34, (u, v) => { line.getPoint(u, v3); const a = v * 6.28318, cs = Math.cos(a), sn = Math.sin(a), k = Math.pow(Math.abs(cs) ** 2.3 + Math.abs(sn) ** 2.3, -1 / 2.3), chest = sn < 0 ? 0.008 * Math.exp(-(((v3.x - 1.30) / 0.09) ** 2)) * -sn : 0, fold = 0.0022 * Math.sin(a * 5 + v3.x * 24) * Math.exp(-(((v3.x - 0.98) / 0.09) ** 2)); return [cs * k * (v3.y + fold), v3.x, sn * k * (v3.z + chest + fold) + 0.004]; }, true), 'chest', 'hips', WAIST, 0.08);
  b.add({ c: shade(o.top, 0.8), r: 0.9 }, at(new THREE.TorusGeometry(0.0615, 0.0065, 7, 28).rotateX(Math.PI / 2), 0, 1.474, 0.004, 0.10), 'chest');
  b.add(lg, limb([[0, 0.985, 0.002], [0, 0.90, 0.002], [0, 0.82, 0.002]], [0.126 * w, 0.140 * w, 0.088], 0.72, 10, 20), 'hips'); if (o.head !== 'sock') b.add(sk, limb([[0, 1.43, 0.006], [0, 1.50, 0.002], [0, 1.56, -0.002]], [0.054, 0.048, 0.050], 1, 7, 14), 'head', 'chest', NECK, 0.03);
  for (const s of [1, -1]) {
    const arm = s > 0 ? 'armR' : 'armL', fore = s > 0 ? 'foreR' : 'foreL', thigh = s > 0 ? 'thighR' : 'thighL', shin = s > 0 ? 'shinR' : 'shinL', x = s * SX, e = s * (SX + 0.03), h = s * (SX + 0.036);
    if (o.hat !== 'hood') b.add(tp, surf(16, 18, (u, v) => { const a = v * 6.28318, cap = u < 0.3 ? Math.sin((u / 0.3) * 1.5708) : 1, r = 0.0525 * cap + 0.0035 * u, top = SHOULDER + 0.022, y = top - 0.052 * (1 - Math.sqrt(Math.max(0, 1 - cap * cap))) * (u < 0.3 ? 1 : 1) - Math.max(0, u - 0.3) * 0.235, lean = s * (0.022 * (top - y) / 0.22); return [x - s * 0.012 + lean + Math.cos(a) * r, y, Math.sin(a) * r * 1.02 + 0.003]; }, true), arm); if (o.hat !== 'hood') b.add({ c: shade(o.top, 0.86), r: 0.9 }, at(new THREE.TorusGeometry(0.0545, 0.0032, 6, 22).rotateX(Math.PI / 2), x + s * 0.0085, SHOULDER - 0.1925, 0.003), arm); b.add(sk, limb([[x + s * 0.016, ELBOW + 0.13, 0.002], [e, ELBOW, 0.004], [h, 0.99, -0.004], [h, 0.868, -0.010]], [0.042, 0.039, 0.036, 0.025], 1, 16, 12), arm, fore, ELBOW, 0.045);
    b.add(sk, [limb([[h, 0.885, -0.010], [h, 0.835, -0.014], [h, 0.785, -0.014]], [0.026, 0.040, 0.034], 0.46, 8, 12), limb([[h - s * 0.004, 0.845, -0.040], [h - s * 0.010, 0.805, -0.062], [h - s * 0.012, 0.775, -0.064]], [0.013, 0.012, 0.009], 1, 6, 7)].concat([-0.030, -0.011, 0.008, 0.026].map((z, i) => limb([[h, 0.795, z - 0.012], [h - s * 0.004, 0.755, z - 0.015], [h - s * 0.012, 0.717 + (i === 0 || i === 3 ? 0.012 : 0), z - 0.015]], [0.0105, 0.0098, 0.0075], 1, 5, 7))), fore);
    b.add(lg, limb([[s * LX * 0.92, HIP + 0.03, 0.004], [s * LX, 0.70, 0.002], [s * (LX + 0.006), KNEE, 0], [s * (LX + 0.008), 0.27, 0.006], [s * (LX + 0.008), 0.085, 0.008]], [0.074 * w, 0.078 * w, 0.060, 0.056, 0.050], 1, 26, 16), thigh, shin, KNEE, 0.055);
    const f = s * (LX + 0.010); b.add({ c: 0xf2efe8, r: 0.7 }, limb([[f, 0.052, 0.060], [f, 0.060, 0.0], [f, 0.050, -0.085], [f + s * 0.004, 0.040, -0.165]], [0.038, 0.046, 0.043, 0.030], 0.9, 14, 12), shin); b.add({ c: 0x2a2d33, r: 0.85 }, at(box(0.090, 0.022, 0.262, 0.010), f, 0.012, -0.052), shin);
  }
  if (o.head === 'sock') sockHead(b, o); else personHead(b, o); hat(b, o); return b.geometry();
}

export type Stance = 'stand' | 'sit' | 'steer' | 'walk' | 'wave' | 'lean' | 'heave';
/** Joint angles for each stance: chest lean, head nod, then upper arm (forward, out), forearm, thigh (forward, out), shin. */
const REST: Record<Stance, number[]> = { heave: [0.34, 0.16, 1.25, 0.14, 0.30, 0.10, 0.06, -0.12], stand: [0, 0, 0.06, 0.10, 0.18, 0, 0.03, 0], walk: [0.04, 0, 0, 0.09, 0.35, 0, 0.02, 0], wave: [0, 0, 0.06, 0.10, 0.18, 0, 0.03, 0], sit: [-0.10, 0.06, 0.42, 0.10, 0.95, 1.50, 0.10, -1.46], lean: [-0.20, 0.08, 0.10, 1.05, 0.55, 1.50, 0.13, -1.40], steer: [0.07, -0.05, 0.86, 0.02, 0.72, 1.46, 0.10, -1.30] };
const UP = new THREE.Vector3(0.03, ELBOW - SHOULDER, 0), LOW = new THREE.Vector3(0.008, 0.80 - ELBOW, -0.012), UPY = new THREE.Vector3(0, 1, 0), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), v6 = new THREE.Vector3(), to = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
/** From the figure's own frame to its chest's. */
const chestwards = (p: THREE.Vector3, chest: THREE.Bone, hips: THREE.Bone) => p.sub(hips.position).sub(chest.position).applyQuaternion(q3.copy(chest.quaternion).invert());
const clamp = THREE.MathUtils.clamp;
export class Person {
  readonly mesh: THREE.SkinnedMesh; stance: Stance = 'stand'; /** Which way the head is turned, radians. */ gaze = 0; look: Look;
  private bones: THREE.Bone[]; private now = REST.stand.slice(); private stride = 0; private t = Math.random() * 20; private first = true;
  constructor(look: Look) {
    this.look = look; this.bones = PIVOT.map(() => new THREE.Bone()); PIVOT.forEach(([n, up, p], i) => { const o = up ? PIVOT[B[up]][2] : [0, 0, 0]; this.bones[i].position.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]); if (up) this.bones[B[up]].add(this.bones[i]); void n; });
    this.mesh = new THREE.SkinnedMesh(build(look), vesselFinish()); this.mesh.add(this.bones[0]); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones)); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.scale.setScalar(look.height);
  }
  /** New clothes, or a new head. */
  dress(look: Look) { this.look = look; this.mesh.geometry.dispose(); this.mesh.geometry = build(look); this.mesh.scale.setScalar(look.height); }
  /** Something to hold while steering: the left and right grips, in the frame the figure sits in. */
  grips: [THREE.Vector3, THREE.Vector3] | null = null; private hold = 0;
  /** Bends an arm so the hand reaches `to`, given in the chest's frame, and turns the palm by `roll`. */
  private reach(s: number, to: THREE.Vector3, roll: number, w: number) {
    const arm = this.bones[s > 0 ? B.armR : B.armL], fore = this.bones[s > 0 ? B.foreR : B.foreL], a = UP.length(), l = LOW.length(), t = v1.copy(to).sub(arm.position), d = Math.min(t.length(), (a + l) * 0.995); t.setLength(d);
    const dir = v2.copy(t).normalize(), pole = v3.set(s * 0.45, -1, 0.25).addScaledVector(dir, -v3.dot(dir)).normalize(), c = clamp((a * a + d * d - l * l) / (2 * a * d), -1, 1), e = v4.copy(dir).multiplyScalar(a * c).addScaledVector(pole, a * Math.sqrt(1 - c * c));
    q1.setFromUnitVectors(v5.set(UP.x * s, UP.y, UP.z).normalize(), v6.copy(e).normalize()); v5.set(LOW.x * s, LOW.y, LOW.z).normalize(); q2.setFromUnitVectors(v5, v6.copy(t).sub(e).normalize()).multiply(q3.setFromAxisAngle(v5, -s * roll)).premultiply(q3.copy(q1).invert()); arm.quaternion.slerp(q1, w); fore.quaternion.slerp(q2, w);
  }
  /** Puts the hips on a seat at this spot, facing `turn`. */
  seat(x: number, y: number, z: number, turn: number) { this.mesh.position.set(x, y + (0.075 - HIP) * this.look.height, z); this.mesh.rotation.y = turn; }
  /** Moves the joints on by `dt`; `speed` in m/s sets the pace of a walk, `steer` turns the wheel, `sway` leans against the sea. */
  update(dt: number, speed = 0, steer = 0, sway = 0) {
    this.t += dt; const g = REST[this.stance], k = this.first ? 1 : 1 - Math.exp(-dt * 6), n = this.now; this.hold += ((this.stance === 'sit' || (this.stance === 'steer' && this.grips) ? 1 : 0) - this.hold) * k; this.first = false; for (let i = 0; i < n.length; i++) n[i] += (g[i] - n[i]) * k; this.stride += (speed / 0.74) * Math.PI * dt;
    const walk = this.stance === 'walk' ? 1 : 0, sw = Math.sin(this.stride) * walk, br = Math.sin(this.t * 1.5) * 0.012, b = this.bones, seated = this.stance === 'sit' || this.stance === 'steer' || this.stance === 'lean';
    b[B.hips].position.y = HIP - walk * 0.018 * Math.cos(this.stride * 2) - (walk ? 0.012 : 0); b[B.chest].rotation.set(-n[0] + br, sw * 0.10, -sway * 0.6); b[B.head].rotation.set(-n[1] - br * 0.8, this.gaze + Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17) * 0.28, -sway * 0.3);
    for (const s of [1, -1]) {
      const arm = b[s > 0 ? B.armR : B.armL], fore = b[s > 0 ? B.foreR : B.foreL], th = b[s > 0 ? B.thighR : B.thighL], sh = b[s > 0 ? B.shinR : B.shinL], phase = this.stride + (s > 0 ? 0 : Math.PI), wave = this.stance === 'wave' && s > 0;
      arm.rotation.set(n[2] - sw * s * 0.42 + (this.stance === 'steer' ? steer * s * 0.22 : 0), 0, s * n[3]); fore.rotation.set(n[4] + Math.max(0, -sw * s) * 0.25, 0, this.stance === 'steer' ? -s * 0.12 : seated ? -s * 0.34 : 0); if (wave) { arm.rotation.set(0.25, 0, 2.55); fore.rotation.set(0.35, 0, 0.25 + Math.sin(this.t * 8) * 0.38); }
      if (this.hold > 0.01 && this.stance !== 'wave') { const grip = this.stance === 'steer' && this.grips ? this.grips[s > 0 ? 1 : 0] : null, h = this.look.height; if (grip) { to.copy(grip).sub(this.mesh.position).applyAxisAngle(UPY, -this.mesh.rotation.y).divideScalar(h); this.reach(s, chestwards(to, b[B.chest], b[B.hips]), 0.25, this.hold); } else if (this.stance === 'sit') { to.set(s * 0.085, 1.015 + (s > 0 ? 0.012 : 0), -0.26 + s * 0.02); this.reach(s, chestwards(to, b[B.chest], b[B.hips]), 1.25, this.hold); } }
      th.rotation.set(n[5] + walk * Math.sin(phase) * 0.46, 0, s * n[6]); sh.rotation.set(n[7] - walk * (0.12 + 0.72 * Math.max(0, Math.cos(phase)) ** 1.4), 0, 0);
    }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.skeleton.dispose(); }
}
