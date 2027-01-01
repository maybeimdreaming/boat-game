// Paint, glass, lamps and trim for the cars in cars3d.ts. Everything finer than the shape of the metal is drawn here
// for each pixel, from the sizes in CARS: gaps round the doors, handles, lamps, grilles, plates, the windows, and the
// seats and driver seen through them. Nothing here is a real badge, and every number plate is made up.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { CARS } from './cars3d.ts';
import { roadRain } from './wetstreet.ts';

const TAXI = 'vec3(0.78, 0.37, 0.012)';
/** Body colour from the car's own number, 0 to 1, and how much metal flake is in it. A whole one more makes it a taxi. */
export const paint = /* glsl */ `
vec4 carPaint(float n) {
  if (n >= 1.0) return vec4(${TAXI}, 0.0); float r = fract(n * 7.13);
  return r < 0.23 ? vec4(0.70, 0.71, 0.70, 0.0) : r < 0.42 ? vec4(0.012, 0.012, 0.014, 0.4) : r < 0.57 ? vec4(0.085, 0.09, 0.096, 0.9) : r < 0.71 ? vec4(0.42, 0.43, 0.44, 1.0)
    : r < 0.80 ? vec4(0.018, 0.045, 0.125, 0.8) : r < 0.88 ? vec4(0.26, 0.012, 0.014, 0.5) : r < 0.92 ? vec4(0.018, 0.05, 0.034, 0.7) : r < 0.96 ? vec4(0.21, 0.165, 0.115, 0.9) : vec4(0.10, 0.20, 0.27, 0.8);
}`;

const v4 = (l: number[]) => new THREE.Vector4(l[0], l[1], l[2], l[3]);
const GLSL = /* glsl */ `
#define SAT(x) clamp(x, 0.0, 1.0)
float ch1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float edge(float d, float w) { return SAT(0.5 - d / max(w, 1e-4)); }
float boxy(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * SAT(dot(q, d) / dot(d, d))); }
// Letters and digits, three by five dots each.
const int GLYPH[20] = int[20](31599, 11415, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695, 31725, 15083, 14699, 18727, 24429, 27501, 23533, 23213, 29351, 23407);
float glyph(int k, vec2 p) { if (p.x < 0.0 || p.y < 0.0 || p.x >= 1.0 || p.y >= 1.0) return 0.0; int b = 14 - int(p.y * 5.0) * 3 - int(p.x * 3.0); return float((GLYPH[k] >> b) & 1); }
// TAXI, one high and about three wide.
float taxi(vec2 p) { float d = min(seg(p, vec2(0.0, 1.0), vec2(0.6, 1.0)), seg(p, vec2(0.3, 1.0), vec2(0.3, 0.0))); d = min(d, min(seg(p, vec2(0.85, 0.0), vec2(1.17, 1.0)), min(seg(p, vec2(1.17, 1.0), vec2(1.49, 0.0)), seg(p, vec2(0.98, 0.33), vec2(1.36, 0.33))))); return min(min(d, seg(p, vec2(2.7, 0.0), vec2(2.7, 1.0))), min(seg(p, vec2(1.75, 0.0), vec2(2.35, 1.0)), seg(p, vec2(2.35, 0.0), vec2(1.75, 1.0)))); }
// Where a line of sight enters a box or an egg, or far away.
float hitBox(vec3 o, vec3 i, vec3 c, vec3 h) { vec3 n = i * (c - o), k = abs(i) * h, a = n - k, b = n + k; float t = max(max(a.x, a.y), a.z), u = min(min(b.x, b.y), b.z); return t < u && u > 0.0 ? max(t, 0.0) : 1e3; }
float hitEgg(vec3 o, vec3 d, vec3 c, vec3 r) { vec3 q = (o - c) / r, e = d / r; float a = dot(e, e), b = dot(q, e), h = b * b - a * (dot(q, q) - 1.0); return h < 0.0 ? 1e3 : (-b - sqrt(h)) / a; }`;

const VERT = /* glsl */ `
attribute float aK, aS; attribute vec2 aWheel; attribute vec4 aT; attribute vec3 aDrive; uniform vec4 uSize;
varying vec3 vLocal, vEye, vSpin, vNo, vUp; varying vec4 vT; flat varying vec4 vPaint; flat varying vec3 vDrive; flat varying float vK, vS;
${GLSL.slice(0, GLSL.indexOf('float edge'))}${paint}`;

/** Things that are only worth drawing close by. */
const NEAR = /* glsl */ `
vec3 cabinLook(vec3 o, vec3 d, vec3 day) {
  if (uKind == 2 && o.z < 0.0) return vec3(0.016) * day * (1.0 + 2.0 * step(o.y + d.y * 1.2, uShape.x + 0.12)); // a load space with a wall behind the seats
  // Two front seats, a bench behind and whoever drives, as boxes and eggs in the dark.
  vec3 i = 1.0 / (d + vec3(1e-5)); float base = uShape.x - 0.42, zs = uDoors.x - 0.02, t = 1e3, t1; vec3 c = vec3(0.0);
  t1 = min(hitBox(o, i, vec3(0.38, base + 0.32, zs - 0.08), vec3(0.23, 0.36, 0.07)), hitBox(o, i, vec3(-0.38, base + 0.32, zs - 0.08), vec3(0.23, 0.36, 0.07))); t1 = min(t1, min(hitBox(o, i, vec3(0.38, base + 0.79, zs - 0.10), vec3(0.12, 0.08, 0.045)), hitBox(o, i, vec3(-0.38, base + 0.79, zs - 0.10), vec3(0.12, 0.08, 0.045))));
  if (t1 < t) { t = t1; vec3 p = o + d * t; c = vec3(0.075, 0.068, 0.062) * (0.4 + SAT((p.y - base) * 0.9)); }
  if (uKind != 2) { t1 = min(hitBox(o, i, vec3(0.0, base + 0.30, zs - 0.98), vec3(0.62, 0.34, 0.09)), min(hitBox(o, i, vec3(0.34, base + 0.72, zs - 1.03), vec3(0.11, 0.07, 0.04)), hitBox(o, i, vec3(-0.34, base + 0.72, zs - 1.03), vec3(0.11, 0.07, 0.04)))); if (t1 < t) { t = t1; vec3 p = o + d * t; c = vec3(0.07, 0.064, 0.058) * (0.3 + SAT((p.y - base) * 0.8)); } }
  t1 = hitBox(o, i, vec3(0.0, base + 0.26, zs + 0.92), vec3(0.70, 0.17, 0.22)); if (t1 < t) { t = t1; c = vec3(0.035); }
  if (vDrive.z > -0.5) { // somebody is at the wheel, on the left
    float who = ch1(vS * 3.7); vec3 skin = mix(vec3(0.50, 0.28, 0.18), vec3(0.09, 0.045, 0.028), ch1(vS * 9.1)), shirt = 0.06 + 0.30 * vec3(ch1(vS * 5.0), ch1(vS * 6.0), ch1(vS * 7.0));
    vec3 h = vec3(0.38, base + 0.80 + 0.05 * who, zs + 0.09); t1 = hitEgg(o, d, h, vec3(0.076, 0.112, 0.094)); if (t1 < t) { t = t1; vec3 p = o + d * t - h; c = mix(skin, vec3(0.02, 0.014, 0.01) + 0.10 * step(0.7, who), step(0.0, p.y * 0.8 - p.z * 0.75 - 0.018)) * (0.5 + 0.5 * SAT(0.6 + p.y * 5.0)); }
    t1 = min(hitEgg(o, d, vec3(0.38, base + 0.38, zs + 0.09), vec3(0.215, 0.31, 0.125)), min(hitEgg(o, d, vec3(0.20, base + 0.40, zs + 0.30), vec3(0.055, 0.08, 0.24)), hitEgg(o, d, vec3(0.56, base + 0.40, zs + 0.30), vec3(0.055, 0.08, 0.24)))); if (t1 < t) { t = t1; vec3 p = o + d * t; c = shirt * (0.3 + SAT((p.y - base) * 0.9)); }
  }
  vec3 w = o + d * min(t, 9.0); if (t < 90.0) return c * day;
  // Straight through and out of the other side: the street beyond, or the inside of the roof and doors.
  float side = 0.70, tx = ((d.x > 0.0 ? side : -side) - o.x) * i.x, tz = ((d.z > 0.0 ? uDoors.z + 0.2 : uPillar.x) - o.z) * i.z, tt = min(tx, tz); w = o + d * tt;
  float open = smoothstep(uShape.x + 0.02, uShape.x + 0.07, w.y) * smoothstep(uShape.y - 0.09, uShape.y - 0.14, w.y); if (tx < tz) { open *= smoothstep(0.045, 0.06, abs(w.z - uDoors.x)) * step(uPillar.x, w.z); if (uKind == 2) open *= step(uDoors.y, w.z); } else if (uKind == 2 && d.z < 0.0) open = 0.0;
  return mix(vec3(0.02, 0.019, 0.018), mix(vec3(0.09), vec3(0.34, 0.37, 0.38), smoothstep(-0.12, 0.10, d.y)), open) * day;
}
float grille(vec2 p, vec2 h, float f) { // dark bars, each kind of face with its own
  if (uKind == 1) return smoothstep(0.35, 0.65, abs(fract(p.y / 0.036) - 0.5) * 2.0 + f * 9.0) * 0.55;
  if (uKind == 3) { vec2 q = vec2(p.x + p.y * 0.6, p.x - p.y * 0.6) / 0.055; q = abs(fract(q) - 0.5); return smoothstep(0.38, 0.46, max(q.x, q.y)) * 0.6; }
  if (uKind == 2) return smoothstep(0.7, 0.9, abs(fract(p.y / 0.062) - 0.5) * 2.0) * 0.5; vec2 q = abs(fract(p / vec2(0.05, 0.028)) - 0.5); return smoothstep(0.30, 0.44, max(q.x, q.y)) * 0.25; }`;

function lookGlsl(fresh: boolean): string {
  return /* glsl */ `
  float gloss = 0.5, metal = 0.0${fresh ? ', coatK = 0.0, underAO = 1.0' : ''}; vec3 lamp = vec3(0.0), inside = vec3(0.0); vec3 look = normalize(vLocal - vEye), nl = normalize(vNo); float px = max(length(fwidth(vLocal)), 0.0008), wet = SAT(uRain * 1.5);
  float close_ = 1.0 - smoothstep(0.018, 0.05, px); vec2 face2 = vec2(abs(vLocal.x) + max(0.0, uShape.z - abs(vLocal.z)) * 0.9, vLocal.y); vec3 day = uAmb * 0.95 + uSunC * 0.045;
  vec3 coat = vPaint.rgb; { float facing = SAT(dot(-look, nl)); coat *= mix(1.0, mix(0.42, 1.35, facing * facing), vPaint.a); }
  // Road dirt low down, and more of it behind the wheels.
  float grime = (1.0 - smoothstep(0.12, 0.62, vLocal.y)) * (0.25 + 0.5 * ch1(vS * 4.3)) * (0.6 + 0.8 * texture2D(uNoise, vLocal.zy * vec2(0.35, 0.9) + vS).g) * (1.0 - 0.6 * wet);
  if (vK < 0.5) {
    vec3 c = coat; float r = ${fresh ? '0.09' : '0.13'}, q = vT.z, seam = 0.0, black = 0.0, shine = 1.0; float z = vLocal.z, y = vLocal.y, S = vT.x, s = sign(vLocal.x);
    vec2 a0 = vec2(z - uAxle.x, y - uAxle.z), a1 = vec2(z - uAxle.y, y - uAxle.z); float wheelAt = min(length(a0), length(a1));
    if (abs(q) < 0.75 && S > 0.0) { // ---- along the side ----
      float slant = 0.10 * (y - 0.6), front_ = z - uDoors.z - slant + 0.10 * SAT((0.45 - y) * 2.0), post = z - uDoors.x + slant * 0.6, rear = z - uDoors.y - 0.35 * SAT((y - 0.62) * 1.6) * step(uDoors.y, uDoors.x - 0.1), floor_ = y - uSize.w - 0.09;
      float inDoors = step(0.0, floor_) * step(uDoors.y - 0.002, z) * step(front_, 0.004); seam = max(seam, edge(abs(front_) - 0.0035, px) * step(0.0, floor_)); seam = max(seam, edge(abs(post) - 0.0035, px) * step(0.0, floor_)); seam = max(seam, edge(abs(rear) - 0.0035, px) * step(max(0.0, wheelAt - uAxle.w), 90.0) * step(0.0, floor_)); seam = max(seam, edge(abs(floor_) - 0.0035, px) * inDoors);
      // The van's sliding door and its rail.
      if (uKind == 2) seam = max(seam, max(edge(abs(z + 0.92) - 0.0035, px) * step(0.0, floor_), edge(abs(y - 0.86) - 0.010, px) * step(z, 0.2) * step(-1.95, z)));
      // Handles stand proud of a hollow in the door.
      for (int i = 0; i < 2; i++) { float at = i == 0 ? uDoors.x + 0.17 : uDoors.y + 0.20; if (i == 1 && uDoors.y > uDoors.x - 0.1) break; vec2 h = vec2(z - at, y - (y + S - 0.115)); float d = boxy(h, vec2(0.095, 0.017), 0.015), cup = boxy(h + vec2(-0.02, 0.012), vec2(0.05, 0.028), 0.025); c = mix(c, coat * 0.35, edge(cup, px) * 0.8 * close_); c = mix(c, coat * (0.75 + 0.5 * smoothstep(-0.017, 0.017, h.y)), edge(d, px)); seam *= 1.0 - edge(d, px); }
      if (s < 0.0 && uKind != 2) seam = max(seam, edge(abs(boxy(vec2(z - uAxle.x - 0.02, S - 0.10), vec2(0.075, 0.062), 0.03)) - 0.003, px)); // filler cap
      if (uKind >= 2) { black = max(black, edge(wheelAt - uAxle.w - 0.055, px)); black = max(black, edge(y - uSize.w - (uKind == 2 ? 0.20 : 0.13), px)); } else black = edge(y - uSize.w - 0.055, px);
      c *= 1.0 - ${fresh ? '0.68' : '0.45'} * smoothstep(0.035, 0.0, wheelAt - uAxle.w) * step(0.0, wheelAt - uAxle.w + 0.05); // the lip of the opening
      float line_ = S - 0.052; c *= 1.0 - 0.10 * smoothstep(0.02, 0.0, abs(line_ + 0.006)) + 0.10 * smoothstep(0.012, 0.0, abs(line_ - 0.008)); // a pressed line under the windows
      if (vPaint.w < 0.0) { float check = step(0.5, fract((floor(z / 0.055) + floor((S - 0.25) / 0.055)) * 0.5)); vec2 e = vec2(z * s, S - 0.25); c = mix(c, vec3(0.012), check * step(0.0, e.y) * step(e.y, 0.11) * step(-1.0, z) * step(z, 0.86) * close_); float word = taxi((vec2(-s * (z - 0.36), 0.0 - S + 0.225) + vec2(0.17, 0.0)) / 0.125); c = mix(c, vec3(0.012), edge((word - 0.12) * 0.125, px)); }
      vec2 rep = vec2(z - uAxle.y + uAxle.w + 0.10, S - 0.17); if (uKind == 2) { float d = boxy(rep, vec2(0.045, 0.014), 0.012); c = mix(c, vec3(0.55, 0.16, 0.01), edge(d, px)); }
    } else if (abs(q) < 0.75) { // ---- bonnet, boot and what is under the glass ----
      float w = abs(vT.w), hood = uDoors.z + 0.30; if (z > 0.0) { seam = max(seam, edge(abs(w - 0.80 + 0.06 * smoothstep(1.2, 2.2, z)) - 0.0035, px) * step(hood - 0.1, z)); c *= 1.0 - 0.10 * smoothstep(0.022, 0.0, abs(w - 0.50 + 0.10 * z)) * smoothstep(hood, hood + 0.5, z); black = edge(z - hood - 0.02 + 0.17 * w * w, px); } else seam = max(seam, edge(abs(w - 0.84) - 0.0035, px) * step(z, uPillar.x - 0.3));
    } else if (z > 0.0) { // ---- the face ----
      vec2 p = face2; float f = SAT((p.x - uLamp.x) / (uLamp.y - uLamp.x)), h = uLamp.w * (0.62 + 0.38 * smoothstep(0.0, 0.5, f)); vec2 g = vec2((p.x - (uLamp.x + uLamp.y) * 0.5), p.y - uLamp.z - 0.035 * (f - 0.5)); float hl = (uLamp.y - uLamp.x) * 0.5, L = boxy(g + vec2(g.y * -0.5, 0.0), vec2(hl, h), h * 0.75);
      vec2 G = vec2(p.x, y - (uGrille.y + uGrille.z) * 0.5); float gh = (uGrille.z - uGrille.y) * 0.5, gw = uGrille.x * (uKind == 0 ? 1.0 - 0.35 * SAT(-G.y / gh * 0.5 + 0.5) : 0.86 + 0.14 * (G.y / gh)), gd = boxy(G, vec2(gw, gh), 0.045);
      seam = edge(abs(y - uLamp.z + uLamp.w + 0.055 + 0.03 * p.x) - 0.003, px) * step(gw + 0.05, p.x) * step(p.x, 1.2); seam = max(seam, edge(abs(vT.x + 0.03) - 0.003, px));
      // Air intakes and a dark lip low down.
      float low_ = boxy(vec2(p.x, y - uSize.w - 0.11), vec2(uKind == 2 ? 1.3 : 0.60, uKind == 2 ? 0.15 : 0.052), 0.04); black = max(edge(low_, px), edge(y - uSize.w - 0.045, px)); vec2 fog = vec2(p.x - 0.86, y - uSize.w - 0.16); black = max(black, edge(boxy(fog, vec2(0.12, 0.055), 0.03), px)); lamp += vec3(0.8, 0.85, 0.9) * 0.04 * edge(length(fog) - 0.032, px);
      float ge = edge(gd, px); if (ge > 0.0) { float bar = grille(G, vec2(gw, gh), abs(G.x) * 0.0) * close_ + 0.12 * (1.0 - close_); c = mix(c, vec3(0.008) + vec3(0.30, 0.31, 0.32) * bar * (uKind == 1 || uKind == 3 ? 0.55 : 0.16), ge); r = mix(r, 0.35, ge); shine = mix(shine, 0.6, ge); seam *= 1.0 - ge; } float chrome = edge(abs(gd - 0.006) - 0.008, px) * (uKind == 1 ? 1.0 : 0.0); c = mix(c, vec3(0.62, 0.63, 0.65), chrome); metal = max(metal, chrome); black *= 1.0 - chrome;
      float badge = edge(length(vec2(vLocal.x, y - uGrille.z - (uKind == 1 ? 0.045 : uKind == 0 ? 0.20 : -0.13))) - 0.034, px); c = mix(c, vec3(0.5, 0.51, 0.53), badge); metal = max(metal, badge); // a plain disc
      float le = edge(L, px); if (le > 0.0) { // a clear cover over a dark housing with two bright lenses and a running light
        vec3 b = vec3(0.022, 0.023, 0.026); float rr = min(h * 0.80, 0.045); vec2 e1 = g - vec2(hl * 0.22, 0.0), e2 = g + vec2(hl * 0.42, 0.0); float d1 = length(e1), d2 = length(e2), ring = max(edge(abs(d1 - rr) - 0.004, px), edge(abs(d2 - rr) - 0.004, px)), lens = max(edge(d1 - rr * 0.8, px), edge(d2 - rr * 0.8, px));
        b = mix(b, vec3(0.45, 0.47, 0.50), ring * 0.8); b = mix(b, vec3(0.16, 0.18, 0.21) + 0.45 * SAT(1.0 - length(e1 + vec2(0.010, -0.012)) / 0.016) + 0.45 * SAT(1.0 - length(e2 + vec2(0.010, -0.012)) / 0.016), lens); b += 0.10 * smoothstep(0.75, 1.0, abs(fract(g.x / 0.018) - 0.5) * 2.0) * step(hl * 0.62, g.x) * close_; float run = uKind == 3 ? edge(abs(g.y - h * 0.62) - 0.007, px) : edge(abs(g.y + h * 0.70) - 0.006, px); run *= step(-hl * 0.92, g.x) * step(g.x, hl * 0.86);
        float on = vDrive.z > -0.5 ? 1.0 : 0.0; c = mix(c, b, le); r = mix(r, 0.05, le); black *= 1.0 - le; seam *= 1.0 - le; ${fresh
          ? 'float dusk = smoothstep(0.02, 0.40, uNight), ledR2 = max(rr * rr * 1.4, px * px * 1.6), ledCore = max(exp(-d1 * d1 / ledR2), exp(-d2 * d2 / ledR2)); lamp += le * on * (vec3(0.94, 0.97, 1.0) * run * (1.8 + 5.2 * dusk) + vec3(1.0, 0.96, 0.86) * (lens * 34.0 + ledCore * 13.0 + 2.2) * dusk) + le * (1.0 - on) * vec3(0.85, 0.90, 1.0) * ring * 0.08 * dusk;'
          : 'lamp += le * on * (vec3(0.93, 0.97, 1.0) * run * (1.5 + 3.0 * uNight) + vec3(1.0, 0.93, 0.80) * (lens * 26.0 + 1.2) * uNight);'} metal *= 1.0 - le; }
      vec2 P = vec2(vLocal.x, y - uSize.w - (uKind == 2 ? 0.32 : 0.225)); float pl = edge(boxy(P, vec2(0.155, 0.077), 0.012), px); if (pl > 0.0) { vec3 b = mix(vec3(0.62, 0.62, 0.58), vec3(0.05, 0.12, 0.30), step(0.052, P.y)); vec2 u = vec2((P.x + 0.132) / 0.044, (P.y + 0.040) / 0.075); int n = int(floor(u.x)); if (n >= 0 && n < 6 && close_ > 0.0) b = mix(b, vec3(0.04, 0.06, 0.12), glyph(int(ch1(vS * 31.0 + float(n) * 1.7) * 19.99), vec2(fract(u.x) * 1.35, 1.0 - u.y)) * close_); c = mix(c, b, pl); black *= 1.0 - pl; metal *= 1.0 - pl; r = mix(r, 0.4, pl); }
    } else { // ---- the tail ----
      vec2 p = face2; float hl = (uTail.y - uTail.x) * 0.5; vec2 g = vec2(p.x - (uTail.x + uTail.y) * 0.5, y - uTail.z); if (uKind == 0) g.y += 0.03 * SAT(1.0 - p.x); float L = boxy(g, vec2(hl, uTail.w * (uKind == 1 ? 0.75 + 0.25 * SAT(g.x / hl) : 1.0)), 0.026), le = edge(L, px);
      seam = max(edge(abs(boxy(vec2(vLocal.x, y - 0.80), vec2(0.60, uKind == 0 ? 0.15 : 0.26), 0.07)) - 0.0035, px), edge(abs(y - 0.55) - 0.0035, px)); if (uKind == 2) seam = max(edge(abs(vLocal.x) - 0.004, px) * step(0.5, y), edge(abs(y - 0.5) - 0.004, px)); black = edge(y - uSize.w - (uKind >= 2 ? 0.24 : 0.12), px);
      vec2 P = vec2(vLocal.x, y - (uKind == 0 ? 0.50 : 0.72)); float pl = edge(boxy(P, vec2(0.155, 0.077), 0.012), px), well = edge(boxy(P, vec2(0.21, 0.10), 0.03), px); c = mix(c, c * 0.45, well); if (pl > 0.0) { vec2 u = vec2((P.x * -1.0 + 0.132) / 0.044, (P.y + 0.040) / 0.075); int n = int(floor(u.x)); vec3 b = mix(vec3(0.62, 0.62, 0.58), vec3(0.05, 0.12, 0.30), step(0.052, P.y)); if (n >= 0 && n < 6) b = mix(b, vec3(0.04, 0.06, 0.12), glyph(int(ch1(vS * 31.0 + float(n) * 1.7) * 19.99), vec2(fract(u.x) * 1.35, 1.0 - u.y)) * close_); c = mix(c, b, pl); lamp += pl * vec3(0.5, 0.45, 0.38) * 0.25 * uNight; black *= 1.0 - pl; r = mix(r, 0.4, pl); }
      if (le > 0.0) { float on = vDrive.z > -0.5 ? 1.0 : 0.0, bar = edge(abs(g.y - uTail.w * 0.35) - 0.010, px), inner = uKind == 2 ? step(g.y, -0.07) : step(g.x, -hl * 0.55) * step(0.5, uTail.x * 9.0); float rib = 0.75 + 0.25 * smoothstep(0.3, 0.9, abs(fract(g.x / 0.022) - 0.5) * 2.0) * close_; vec3 b = mix(vec3(0.17, 0.004, 0.006) * rib, vec3(0.42, 0.40, 0.40) * rib, inner); b *= 0.55 + 0.45 * smoothstep(0.0, 0.02, -L); c = mix(c, b, le); r = mix(r, 0.05, le); black *= 1.0 - le; seam *= 1.0 - le; ${fresh
        ? 'float dusk = smoothstep(0.02, 0.40, uNight), barW = edge(abs(g.y - uTail.w * 0.35) - max(0.011, px * 0.65), px), rubyEdge = 0.62 + 0.38 * smoothstep(0.0, 0.028, -L); vec3 ruby = mix(vec3(0.95, 0.012, 0.010), vec3(1.0, 0.065, 0.024), barW); lamp += le * ruby * (barW * (0.16 + 4.4 * dusk) * on + (1.0 - inner) * rubyEdge * (5.2 * vDrive.y + 1.85 * dusk) * on) + le * (1.0 - on) * (1.0 - inner) * vec3(0.65, 0.012, 0.010) * 0.14 * dusk;'
        : 'lamp += le * vec3(1.0, 0.022, 0.010) * (bar * (0.10 + 2.6 * uNight) * on + (1.0 - inner) * (2.8 * vDrive.y + 0.35 * uNight) * on);'} }
      float high_ = uKind == 0 ? 0.0 : edge(boxy(vec2(vLocal.x, y - 0.0), vec2(0.0), 0.0), px); c += high_ * 0.0;
    }
    ${'' /* wheels painted on, for the far shapes */}
    if (uFar > 0.5 && S > 0.0 && abs(q) < 0.9) { float R = uAxle.z, e = edge(wheelAt - uAxle.w, px); c = mix(c, vec3(0.006), e); black = max(black * (1.0 - e), 0.0); c = mix(c, vec3(0.016), edge(wheelAt - R, px)); c = mix(c, vec3(0.20), edge(wheelAt - R * 0.66, px) * 0.8); r = mix(r, 0.7, e); shine *= 1.0 - e; }
    c = mix(c, vec3(0.014, 0.0145, 0.016), black); r = mix(r, 0.55, black); shine *= 1.0 - 0.7 * black; c = mix(c, vec3(0.003), seam * (0.35 + 0.6 * close_)); r = mix(r, 0.8, seam); metal *= 1.0 - seam;
    c = mix(c, vec3(0.115, 0.098, 0.078), grime); r += grime * 0.9; diffuseColor.rgb = c; gloss = r;${fresh ? ' coatK = shine * (1.0 - seam) * (1.0 - SAT(grime * 1.35));' : ''}
  } else if (vK < 1.5) { // ---- glass, posts and roof ----
    float rise = vT.x, under_ = vT.y, row = vT.z, over = vT.w, d = 1.0, y = vLocal.y, z = vLocal.z; vec3 c = coat; float r = ${fresh ? '0.09' : '0.12'}, seam = 0.0, trim = 0.0;
    if (over < 0.02) { float back = uPillar.x + uPillar.y * (y - uShape.x) - z; d = max(max(0.030 - rise, 0.058 - under_), back); vec2 k = max(vec2(max(0.030 - rise, 0.058 - under_), back) + 0.045, 0.0); d = min(max(d + 0.045, 0.0), 0.0) + (k.x > 0.0 && k.y > 0.0 ? length(k) : max(k.x, k.y) > 0.0 ? max(k.x, k.y) : d + 0.045) - 0.045; float post = abs(z - uDoors.x + 0.05 * (y - uShape.x)) - 0.036; trim = max(edge(d - 0.014, px) * (1.0 - edge(d, px)), edge(post, px) * edge(d - 0.01, px)); d = max(d, -post);
      if (uDoors.y < uDoors.x - 0.1 && uPillar.x < uDoors.y - 0.1) { float two = abs(z - uDoors.y - 0.05 - 0.25 * (y - uShape.x)) - 0.018; trim = max(trim, edge(two, px) * edge(d, px)); d = max(d, -two); } if (rise < 0.028) trim = max(trim, edge(rise - 0.022, px) * step(uPillar.x - 0.1, z)); }
    else { float w = abs(vLocal.x) / uShape.w, lip = 1.0 - 0.055 - 0.05 * SAT((row - uGlass.y) * 0.8), side = (w - lip) * uShape.w; float f = max(side, max(uGlass.y + 0.045 - row, 0.0) > 0.0 ? 1.0 : -1.0); float front_ = max(side, uGlass.y + 0.04 - row), rear_ = uKind == 2 ? max(max(abs(vLocal.x) - 0.62, 1.32 - y), y - 1.86) : max(side, row - uGlass.x + 0.05); if (uKind == 2 && z > 0.0) rear_ = 1.0; d = min(front_, max(rear_, row - uGlass.x + 0.02)); trim = edge(d - 0.02, px) * (1.0 - edge(d, px)); if (row > uGlass.y) trim = max(trim, 0.0);
      // A sunroof on some, rails on the tall ones.
      if (uKind != 2 && ch1(vS * 8.8) > 0.55 && vPaint.w >= 0.0) { float sr = boxy(vec2(vLocal.x, z - (uGlass.y - 0.42)), vec2(0.36, 0.27), 0.05); c = mix(c, vec3(0.006), edge(sr, px)); r = mix(r, 0.05, edge(sr, px)); } seam = edge(abs(w - 0.93) - 0.006, px) * step(uGlass.x, row) * step(row, uGlass.y); }
    if (uKind == 2 && over < 0.02) { seam = max(seam, edge(abs(z + 0.92) - 0.004, px)); seam = max(seam, edge(abs(z - uDoors.x) - 0.004, px)); }
    c = mix(c, vec3(0.010), max(trim, seam)); r = mix(r, 0.35, trim);
    float g = edge(d, px); if (g > 0.0) { r = mix(r, ${fresh ? '0.026' : '0.035'}, g); c = mix(c, vec3(0.0), g); if (uFar < 0.5) inside = cabinLook(vLocal, look, day) * g * (uPillar.z > 0.0 && over < 0.02 && z < uDoors.x - 0.05 ? 0.35 : 0.72); else inside = day * vec3(0.030, 0.034, 0.038) * g; }
    diffuseColor.rgb = c; gloss = r;${fresh ? ' coatK = mix(1.0 - max(trim, seam), 1.0, g);' : ''}
  } else if (vK < 2.5) { float R = length(vSpin.yz) / uAxle.z; diffuseColor.rgb = vec3(0.017, 0.0165, 0.016) * (0.8 + 0.5 * smoothstep(0.02, 0.0, abs(R - 0.86)) * 0.4) + vec3(0.03, 0.026, 0.02) * grime; if (R > 0.965) { float tread = smoothstep(0.55, 0.8, abs(fract(vLocal.x / 0.045) - 0.5) * 2.0); diffuseColor.rgb *= 1.0 - 0.6 * tread * close_; }${fresh ? ' diffuseColor.rgb *= 1.0 - 0.50 * smoothstep(0.22, 0.01, vLocal.y); underAO = mix(0.42, 1.0, smoothstep(0.02, 0.26, vLocal.y));' : ''} gloss = mix(0.82, 0.5, wet);
  } else if (vK < 3.5) { // ---- alloy wheels ----
    vec2 p = vSpin.zy / uAxle.z; float R = length(p), n = uKind == 2 ? 8.0 : uKind == 0 ? 10.0 : 5.0, a = atan(p.y, p.x) / 6.28318 * n, blur = SAT((abs(vDrive.z) - 3.0) / 9.0); float s = abs(fract(a) - 0.5) * 2.0 * R * 3.14159 / n, wide = uKind == 1 ? 0.052 + 0.03 * smoothstep(0.35, 0.62, R) - 0.026 * smoothstep(0.45, 0.2, R) : uKind == 3 ? 0.085 - 0.05 * R : 0.028; s = uKind == 1 ? abs(s - 0.030) - 0.012 : s - wide; float w = px / uAxle.z, spoke = edge(s, w), mean_ = SAT(2.0 * wide * n / (6.28318 * max(R, 0.15)));
    if (uKind == 2) { float hole = length(vec2((fract(a) - 0.5) * 6.28318 / n * R, R - 0.47)) - 0.062; spoke = edge(-hole, w); mean_ = 0.75; } spoke = mix(spoke, mean_, max(blur, smoothstep(0.06, 0.25, w))); spoke = max(spoke, max(edge(R - 0.17, w), edge(0.615 - R, w))); float disc = step(R, 0.52) * step(0.2, R);
    vec3 alloy = ch1(vS * 2.9) < 0.25 ? vec3(0.025) : vec3(0.40, 0.41, 0.42); vec3 back = mix(vec3(0.006), vec3(0.10, 0.098, 0.095), disc * 0.8); diffuseColor.rgb = mix(back, alloy * (0.72 + 0.28 * smoothstep(0.0, -0.02, s)), spoke); float cap = edge(abs(R - 0.075) - 0.006, w), nut = edge(length(vec2((fract(atan(p.y, p.x) / 6.28318 * 5.0) - 0.5) * 6.28318 / 5.0 * R, R - 0.125)) - 0.014, w) * close_; diffuseColor.rgb *= 1.0 - 0.7 * max(cap, nut * (1.0 - blur)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.043, 0.034), 0.35 * grime + 0.12);${fresh ? ' underAO = mix(0.48, 1.0, smoothstep(0.04, 0.28, vLocal.y));' : ''} gloss = mix(0.6, 0.30, spoke); metal = 0.75 * spoke;
  } else if (vK < 4.5) { diffuseColor.rgb = vec3(0.008);${fresh ? ' underAO = 0.30;' : ''} gloss = 0.9;
  } else if (vK < 5.5) { // mirrors: glass facing back
    float g = edge(vLocal.z - uMirror + 0.028, px); diffuseColor.rgb = mix(ch1(vS * 6.1) < 0.35 ? vec3(0.012) : coat, vec3(0.03), g); gloss = mix(0.15, 0.03, g); metal = g * 0.9;${fresh ? ' coatK = 0.85;' : ''}
  } else { vec2 p = vec2(vLocal.x * sign(vLocal.z + 0.25), vLocal.y - uShape.y - 0.045); float word = taxi((p + vec2(0.112, 0.0)) / vec2(0.083)); diffuseColor.rgb = mix(vec3(0.80, 0.72, 0.42), vec3(0.02), abs(nl.z) > 0.5 ? edge((word - 0.13) * 0.083, px) : 0.0); gloss = 0.35; lamp = diffuseColor.rgb * vec3(1.0, 0.86, 0.55) * (0.05 + 1.5 * uNight); }
  ${fresh
    ? 'float lowDark = smoothstep(0.44, 0.02, vLocal.y) * SAT(0.55 - nl.y); diffuseColor.rgb *= 1.0 - 0.62 * lowDark; underAO = min(underAO, mix(0.32, 1.0, SAT(smoothstep(0.04, 0.36, vLocal.y) + 0.45 * SAT(nl.y))));'
    : 'diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.45, 0.02, vLocal.y) * SAT(0.4 - nl.y); // the road takes light away from low panels'}`;
}

/** Automotive clearcoat Fresnel rim, sky/horizon reflection & nighttime streetlamp streaks (behind ?look=next). */
const CLEARCOAT_GLSL = /* glsl */ `
  reflectedLight.indirectDiffuse *= underAO;
  reflectedLight.indirectSpecular *= mix(0.45, 1.0, underAO);
  if (coatK > 0.01) {
    vec3 cN = normalize(geometryNormal), cV = normalize(geometryViewDir);
    vec3 cR = inverseTransformDirection(reflect(-cV, cN), viewMatrix);
    float cNdv = clamp(dot(cN, cV), 0.0, 1.0);
    float cFres = 0.045 + 0.955 * pow(1.0 - cNdv, 4.4);
    vec3 cSky = (mix(uHor, uZen, 1.0 - exp(-max(cR.y, 0.0) * 3.0)) + uHorS * pow(max(dot(cR, normalize(uKey)), 0.0), 10.0) * 0.25 * (1.0 - uNight)) * mix(0.35, 1.0, skyK);
    vec3 cGnd = uAmb * 0.055 + uNight * vec3(0.024, 0.014, 0.006);
    vec3 cEnv = mix(cGnd, cSky, smoothstep(-0.07, 0.09, cR.y));
    float cSun = pow(max(dot(cR, normalize(uKey)), 0.0), 110.0) * (1.0 - uNight) * (0.4 + 0.6 * smoothstep(-0.02, 0.15, cR.y));
    float cMoon = pow(max(dot(cR, normalize(uMoon)), 0.0), 56.0) * uNight * (0.45 + 0.55 * smoothstep(-0.05, 0.25, cR.y));
    cEnv += uSunC * cSun * 0.22 * sunK + vec3(0.42, 0.54, 0.78) * cMoon * 0.95;
    if (uNight > 0.02) {
      float cAz = atan(cR.x, cR.z) * 4.0 + dot(vWp.xz, vec2(0.055, -0.045));
      float cBand = smoothstep(0.04, 0.22, cR.y) * smoothstep(0.76, 0.30, cR.y);
      float cLampS = pow(0.5 + 0.5 * sin(cAz * 2.2) * cos(cAz * 1.3 + cR.y * 5.0), 4.0);
      vec3 cAmber = vec3(1.0, 0.66, 0.28) * cBand * (0.16 + 0.95 * cLampS);
      float cHorBand = exp(-pow((cR.y - 0.06) * 6.5, 2.0));
      float cWin = smoothstep(0.25, 0.85, sin(cAz * 3.7) * 0.5 + 0.5);
      vec3 cCityBar = mix(vec3(1.0, 0.70, 0.36), vec3(0.48, 0.76, 1.0), step(0.68, fract(cAz * 0.37))) * cHorBand * cWin * 0.55;
      float cCrown = pow(1.0 - cNdv, 3.0) * smoothstep(-0.15, 0.55, nl.y);
      vec3 cMoonRim = vec3(0.26, 0.36, 0.58) * (0.38 + 0.62 * cCrown);
      cEnv += (cAmber * 0.72 + cCityBar + cMoonRim) * uNight;
    }
    float cWeight = mix(0.24, 0.68, uNight) * (1.0 + 0.35 * wet) * mix(0.55, 1.0, underAO);
    reflectedLight.indirectSpecular += cEnv * cFres * coatK * cWeight;
  }`;

/** One material for a kind of body. All of them share a program. */
export function coachwork(kind = 1, far = false) {
  const fresh = next();
  const C = CARS[kind], mid = (l: readonly (readonly [number, number])[], z: number) => { let i = 0; while (i < l.length - 2 && z > l[i + 1][0]) i++; const t = (z - l[i][0]) / (l[i + 1][0] - l[i][0]); return l[i][1] + (l[i + 1][1] - l[i][1]) * t; };
  const u = {
    uKind: { value: kind }, uFar: { value: far ? 1 : 0 }, uSize: { value: new THREE.Vector4(C.end, C.half, C.wheel, C.low) }, uAxle: { value: new THREE.Vector4(C.axles[0], C.axles[1], C.wheel, C.wheel + 0.048) },
    uShape: { value: new THREE.Vector4(mid(C.shoulder, 0), Math.max(...C.roof.map((q) => q[1])), C.end, C.rail) }, uGlass: { value: new THREE.Vector2(...C.glass) }, uPillar: { value: new THREE.Vector3(C.pillar, C.slant, kind === 3 ? 1 : 0) }, uDoors: { value: new THREE.Vector3(...C.doors) },
    uLamp: { value: v4(C.lamp) }, uTail: { value: v4(C.tail) }, uGrille: { value: new THREE.Vector3(C.grille[0], C.grille[1], C.grille[2]) }, uMirror: { value: C.roof[C.roof.length - 1][0] - 0.44 - (kind === 2 ? 0.1 : 0) }, uRain: roadRain,
  };
  return air(new THREE.MeshStandardMaterial(), 'coachwork', (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float spin = aWheel.x > 0.0 ? aDrive.x : 0.0; mat2 turnWheel = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)); objectNormal.yz = turnWheel * objectNormal.yz; vNo = objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.yz = turnWheel * (position.yz - aWheel) + aWheel; vLocal = transformed; vSpin = vec3(position.x, position.yz - aWheel); vK = aK; vT = aT; vS = fract(aS); vDrive = aDrive;
        vPaint = carPaint(aS); if (aS >= 1.0) vPaint.w = -1.0; if (aK > 5.5 && aS < 1.0) transformed = vec3(0.0, 0.5, 0.0);
        #ifdef USE_INSTANCING
          mat3 carM = mat3(instanceMatrix); vUp = normalMatrix * carM[1]; vEye = transpose(carM) * ((inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - instanceMatrix[3].xyz);
        #else
          vUp = normalMatrix[1]; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform int uKind; uniform float uFar, uMirror, uRain; uniform vec4 uSize, uAxle, uShape, uLamp, uTail; uniform vec3 uPillar, uDoors, uGrille; uniform vec2 uGlass; varying vec3 vLocal, vEye, vSpin, vNo, vUp; varying vec4 vT; flat varying vec4 vPaint; flat varying vec3 vDrive; flat varying float vK, vS;`)
      .replace('void main() {', `${GLSL}\n${NEAR}\nvoid main() {`)
      .replace('#include <color_fragment>', lookGlsl(fresh))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gloss, 0.03, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += lamp + inside + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.60, 0.28) * 0.16;`);
    // Lines pressed into the metal: the panel leans up above each and down below it, so light breaks along the side.
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (vK < 0.5) { float S = vT.x, y = vLocal.y, k = 0.0; if (S > 0.0) { k = 0.34 * smoothstep(0.085, 0.070, S) - 0.20 * smoothstep(0.070, 0.085, S) * smoothstep(0.30, 0.09, S) + 0.15 * smoothstep(0.075, 0.0, abs(y - uSize.w - 0.20)) * step(y, uSize.w + 0.20) + 0.15 * smoothstep(0.16, 0.0, y - uSize.w - 0.20) * step(uSize.w + 0.20, y); k *= 1.0 - smoothstep(0.35, 0.95, abs(vT.z)); } normal = normalize(normal + normalize(vUp) * k); }`);
    if (!light()) {
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
      { // The mirrored sky knows nothing of the street: put the road under it, and roofs and lit windows round the horizon where walls stand near.
        vec3 R = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); float walls = SAT((1.0 - skyK) * 3.0), az = atan(R.x, R.z) * 5.0, lot = floor(az), up = (0.10 + 0.75 * walls) * (0.55 + 0.6 * ch1(lot + 3.0)) * step(0.02, walls), soft = 0.02 + roughnessFactor * 0.7;
        vec3 road = uAmb * 0.085 + uSunC * 0.012 * sunK + uNight * vec3(0.030, 0.017, 0.007), wall = (uAmb * 0.13 + uSunC * 0.010) * (0.6 + 0.8 * ch1(lot * 1.7)); vec2 w = vec2(fract(az) * 6.0, R.y * 22.0); float pane = step(0.35, fract(w.x)) * step(0.45, fract(w.y)); wall *= 1.0 - 0.45 * pane * walls; wall += uNight * walls * pane * step(0.62, ch1(dot(floor(w), vec2(1.3, 7.7)) + lot * 5.0)) * vec3(0.30, 0.19, 0.09);
        radiance = mix(radiance, wall, smoothstep(up + soft, up - soft, R.y)); radiance = mix(road, radiance, smoothstep(-soft, soft, R.y + 0.02)); }
      #endif`);
      if (fresh) {
        s.fragmentShader = s.fragmentShader.replace(
          'reflectedLight.indirectDiffuse *= skyK; reflectedLight.indirectSpecular *= skyK;',
          `reflectedLight.indirectDiffuse *= skyK; reflectedLight.indirectSpecular *= skyK;\n${CLEARCOAT_GLSL}`
        );
      }
    }
  });
}
