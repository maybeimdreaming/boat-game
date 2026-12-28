// What the square's streets are made of (C-03 in docs/GRAPHICS-PLAN.md): worn tarmac with patches, drains and stop lines, raised
// pavements with real kerbs that drop at the crossings, and all of it wet when it rains. L-03d can put true reflections where `gWet` is.
import * as THREE from 'three';
import { air } from './atmosphere.ts';

/** How wet the streets are, 0 to 1. */ export const uWet = { value: 0 };
/** Rain wets a street in under a minute, and it takes about four to dry. `dt` in seconds. */
export function soak(rain: number, dt: number) { const to = Math.min(1, rain * 3); uWet.value += (to - uWet.value) * (1 - Math.exp(-dt / (to > uWet.value ? 14 : 80))); }
/** For a first picture that should already be wet. */ export const drench = (rain: number) => { uWet.value = Math.min(1, rain * 3); };

/** Heights over the ground: the tarmac of a street in town, the pavement, and how far kerbs drop at a crossing. */
const TARMAC = 0.13, PAVEMENT = 0.27, DROP = 0.115;
/** How much higher things stand on these pavements than on the ordinary ones, which are 0.07 over the ground. */ export const RISE = PAVEMENT - 0.07;
export interface Rect { x0: number; y0: number; x1: number; y1: number }

const WET = /* glsl */ `
  uniform float uWet; float gRough, gWet; vec3 gGlow, gTilt;
  float k1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // Rings spreading from drops, as a slope.
  vec2 rings(vec2 p) { vec2 o = vec2(0.0); for (int i = 0; i < 2; i++) { vec2 q = p * (i == 0 ? 3.1 : 4.7) + float(i) * 7.3, c = floor(q), f = fract(q) - 0.5; float a = k1(c + 3.0), t = fract(uT * 0.9 + a), r = length(f) + 1e-4; o += f / r * sin((r - t * 0.5) * 42.0) * smoothstep(0.09, 0.0, abs(r - t * 0.5)) * (1.0 - t); } return o; }
  // Water lying on the ground: how much, how smooth it makes it, and what it mirrors. L points across the street, u metres from the middle, wall metres to the fronts.
  void soaked(inout vec3 c, float low, float dry, vec3 L, float x, float along, float wall, float px) {
    float w = uWet, pool = smoothstep(0.46, 0.55, texture2D(uNoise, vWp.xz / 13.0).r * 0.75 + texture2D(uNoise, vWp.xz / 3.7).g * 0.25 + low - (1.0 - w) * 0.45) * smoothstep(0.02, 0.3, w); gWet = max(pool, w * 0.55); c *= mix(1.0, 0.36, max(w * 0.85, pool)); gRough = mix(mix(dry, 0.34, w), 0.045, pool);
    vec3 v = vWp - cameraPosition; float far_ = length(v); v /= far_; float grit = (1.0 - pool) * 0.055 + 0.012; vec2 n = (texture2D(uNoise, vWp.xz * 0.9).rg - 0.5) * grit + rings(vWp.xz) * 0.10 * pool * smoothstep(0.6, 1.0, w) * smoothstep(0.05, 0.01, px); gTilt = vec3(n.x, 0.0, n.y);
    if (w < 0.01) { gGlow = vec3(0.0); return; }
    vec3 N = normalize(vec3(n.x, 1.0, n.y)), r = reflect(v, N); r.y = max(r.y, 0.004); float across = dot(r, L), run = dot(r.xz, vec2(-L.z, L.x)), t = ((across > 0.0 ? wall : -wall) - x) / (abs(across) < 0.02 ? (across < 0.0 ? -0.02 : 0.02) : across), h = r.y * t; float fres = min(0.42, 0.02 + 0.98 * pow(1.0 - max(dot(N, -v), 0.0), 5.0));
    // The fronts across the street, as light in windows and shops. Rough ground smears it upwards.
    t = clamp(t, 0.0, 900.0); float s = along + run * t; vec2 cell = vec2(s / 2.7, h / 3.7), id = floor(cell) + (across > 0.0 ? 31.0 : 0.0); vec2 f = abs(fract(cell) - 0.5); float a = k1(id), lit = step(0.66, a) * smoothstep(0.42, 0.30, f.x) * mix(1.0, smoothstep(0.42, 0.30, f.y), pool); vec3 lamp = mix(vec3(1.0, 0.66, 0.34), vec3(0.75, 0.88, 1.0), step(0.88, a)); float sid = floor(s / 6.4) + (across > 0.0 ? 57.0 : 0.0), b = k1(vec2(sid, 3.0)); float edge = mix(0.30, 0.06, pool), bay = 0.5 - abs(fract(s / 6.4) - 0.5); vec3 hue_ = 0.5 + 0.5 * cos(6.2832 * (b + vec3(0.0, 0.33, 0.67))), warm = mix(vec3(1.0, 0.70, 0.42), vec3(0.86, 0.92, 1.0), step(0.7, fract(b * 7.0))), shop = (warm * smoothstep(3.6 + edge, 3.4 - edge * 2.0, h) * smoothstep(0.25 - edge, 0.5 + edge, h) * (0.55 + 0.45 * step(0.3, fract(s / 1.6))) + mix(vec3(0.5), hue_, 0.6) * 0.35 * smoothstep(3.6 - edge, 3.8, h)) * step(0.25, b) * smoothstep(0.02, 0.06 + edge, bay);
    float blur = smoothstep(0.7, 3.0, fwidth(s)); shop = mix(shop, vec3(0.62, 0.50, 0.38) * smoothstep(4.0, 2.0, h), blur * 0.8); lit = mix(lit, 0.16, blur); vec3 seen = h < 4.9 ? shop * smoothstep(0.0, 0.5, h) * 0.75 : lamp * lit * 0.42; float open_ = smoothstep(45.0, 130.0, h); gGlow = seen * uNight * (1.0 - open_) * exp(-t / 160.0) * smoothstep(17.0, 9.0, abs(x)) * fres * 0.8 * mix(0.55, 1.0, pool) * w; }`;
const SHINE = '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1.0 - 0.6 * gWet;';
const LEAN = '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * gTilt);';

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };
/** Goes over the ordinary street shader of `city.ts`, once that has worked out its colour `c`. */
export function wear(s: Shader) {
  s.uniforms.uWet = uWet; s.fragmentShader = s.fragmentShader.replace('void main() {', `${WET}\nvoid main() {`).replace('diffuseColor.rgb = c;', `
      gTilt = vec3(0.0); gGlow = vec3(0.0); gWet = 0.0; gRough = 0.92; if (kind < 1.5) {
        vec3 ax = dFdx(vWp), ay = dFdy(vWp); vec2 g = vec2(dFdx(vR.x), dFdy(vR.x)); vec3 L = normalize(cross(ay, vec3(0.0, 1.0, 0.0)) * g.x + cross(vec3(0.0, 1.0, 0.0), ax) * g.y + 1e-6); L *= dot(ax, L) * g.x + dot(ay, L) * g.y < 0.0 ? -1.0 : 1.0; if (abs(L.x) > 0.98) L = vec3(sign(L.x), 0.0, 0.0); else if (abs(L.z) > 0.98) L = vec3(0.0, 0.0, sign(L.z)); float close_ = smoothstep(0.045, 0.008, max(fu, fs)), low = -0.10;
        if (pave < 0.5) {
          vec3 tar = vec3(0.062, 0.063, 0.067); float paint_ = smoothstep(0.20, 0.26, dot(c, vec3(0.333))), stone = k1(floor(vWp.xz * 55.0)), fine = texture2D(uNoise, vWp.xz * 2.3).g;
          c = mix(c * 0.86, tar * (0.8 + 0.5 * m), 0.35 * (1.0 - paint_)); // wheels polish two tracks in each lane, and drips darken the middle of it
          float lane = abs(u - (half_ > 5.9 ? 2.35 : half_ * 0.5)), track = smoothstep(0.42, 0.12, abs(lane - 0.82)); c *= 1.0 + 0.16 * track * town; c *= 1.0 - 0.20 * smoothstep(0.55, 0.1, lane) * town * (0.6 + 0.8 * m);
          vec2 q = vec2(vR.x / 3.1, vR.y / 8.3), qc = floor(q + 0.5 * k1(floor(q.yy)) ), qf = abs(fract(q + 0.5 * k1(floor(q.yy))) - 0.5); float cut = step(0.84, k1(qc + 11.0)); vec2 qd = (vec2(0.34, 0.30) - qf) * vec2(3.1, 8.3); float in_ = min(qd.x, qd.y); c = mix(c, tar * (0.55 + 0.5 * k1(qc)) * (0.8 + 0.4 * n), cut * smoothstep(0.0, fu, in_) * 0.9 * (1.0 - paint_)); c *= 1.0 - 0.55 * cut * smoothstep(0.06 + fu, 0.02, abs(in_)); // where the road was dug up
          float vein = abs(texture2D(uNoise, vWp.xz / 17.0).g + 0.12 * texture2D(uNoise, vWp.xz / 2.1).r - 0.56); c *= 1.0 - 0.42 * smoothstep(0.010 + 0.05 * fu, 0.002, vein) * step(0.5, m) * smoothstep(0.12, 0.02, fu); // cracks filled with tar
          // A line to stop behind, on the side that is driving towards the crossing.
          float to = dFdx(vR.w) * dFdx(vR.y) + dFdy(vR.w) * dFdy(vR.y), stop_ = town * step(0.0, -vR.x * to) * smoothstep(4.55 - fs, 4.55 + fs, j) * smoothstep(5.0 + fs, 5.0 - fs, j) * step(0.35, u) * step(u, half_ - 2.4); c = mix(c, vec3(0.60, 0.59, 0.55), stop_ * 0.9); paint_ = max(paint_, stop_);
          c = mix(c, tar * 1.25, paint_ * smoothstep(0.50, 0.68, fine * 0.6 + n * 0.4 + 0.10 * track) * 0.85); // paint wears off
          c *= mix(1.0, 0.84 + 0.32 * stone, close_ * (1.0 - 0.6 * paint_)); c += 0.05 * step(0.965, stone) * close_;
          // Grates in the gutter.
          vec2 dr = vec2(half_ - 0.32 - u, (fract(vR.y / 34.0 + 0.4) - 0.5) * 34.0); float grate = step(abs(dr.x), 0.24) * step(abs(dr.y), 0.42) * step(6.0, j) * smoothstep(0.2, 0.05, fu); c = mix(c, vec3(0.05) * step(0.42, fract(dr.y * 9.0)) + 0.004, grate); low = 0.13 * smoothstep(half_ - 1.3, half_ - 0.2, u) + 0.05 * track + 0.10 * cut * smoothstep(0.0, 0.5, in_) - 0.04; }
        soaked(c, low, 0.90, L, vR.x, vR.y, half_ + 3.6, max(fu, fs)); gGlow *= mix(0.35, 1.0, smoothstep(-2.0, 5.0, j)); }
      diffuseColor.rgb = c;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', LEAN).replace('#include <lights_fragment_end>', SHINE).replace('totalEmissiveRadiance += uNight', 'totalEmissiveRadiance += gGlow + (1.0 - 0.6 * gWet) * uNight');
}

/** The pavements and yards of whole blocks. aP: metres in from the kerb, and 1 where the kerb drops. */
export function paveMaterial(plaza: Rect): THREE.MeshStandardMaterial {
  const v = (n: number) => n.toFixed(2); return air(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'block-pave', (s) => {
    s.uniforms.uWet = uWet; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aP; varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = aP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('void main() {', `${WET}\nvoid main() {`).replace('#include <color_fragment>', `#include <color_fragment>
      vec2 P = vec2(vWp.x, -vWp.z); float e = max(max(fwidth(P.x), fwidth(P.y)), 1e-3), n = texture2D(uNoise, vWp.xz / 6.0).g, m = texture2D(uNoise, vWp.xz / 47.0).r, fine = texture2D(uNoise, vWp.xz * 1.9).g, near_ = smoothstep(0.06, 0.01, e); vec3 c; vec4 R = vec4(${v(plaza.x0)}, ${v(plaza.y0)}, ${v(plaza.x1)}, ${v(plaza.y1)}); bool open_ = P.x > R.x && P.y > R.y && P.x < R.z && P.y < R.w; float low = -0.05;
      #define SEAM(p, size, wide) ((1.0 - smoothstep(wide, wide + e, min((0.5 - abs(fract((p).x / (size).x) - 0.5)) * (size).x, (0.5 - abs(fract((p).y / (size).y) - 0.5)) * (size).y))) * smoothstep(0.35, 0.08, e))
      if (vP.x < 0.17) { float a = P.x + P.y; c = mix(vec3(0.37, 0.36, 0.34), vec3(0.28, 0.275, 0.27), m) * (0.8 + 0.4 * n); c *= 1.0 - 0.5 * smoothstep(0.012 + e, 0.006, abs(fract(a / 1.8) - 0.5) * 1.8) * near_; c *= 1.0 - 0.35 * smoothstep(0.10, 0.17, vP.x); } // granite kerb
      else if (open_) { // the open corner: big granite slabs in two greys, dark bands, and a brass compass
        vec2 q = P - R.xy, mid = (R.zw - R.xy) * 0.5, o = q - mid; vec2 size = vec2(1.2, 0.6), sq = q; sq.x += 0.6 * step(0.5, fract(q.y / 1.2)); vec2 id = floor(sq / size); c = mix(vec3(0.27, 0.265, 0.26), vec3(0.35, 0.335, 0.31), k1(id)) * (0.86 + 0.25 * fine); c *= 1.0 - 0.5 * SEAM(sq, size, 0.006); vec2 b = abs(fract(q / 7.2 + 0.5) - 0.5) * 7.2; c = mix(c, vec3(0.085, 0.085, 0.09) * (0.85 + 0.3 * fine), smoothstep(0.30 + e, 0.30, min(b.x, b.y)));
        float r = length(o), a = atan(o.x, o.y), k = abs(fract(a / 1.5708 + 0.5) - 0.5) * 1.5708, k2 = abs(fract(a / 1.5708) - 0.5) * 1.5708, star = max(step(r * sin(k) * 5.2 + r * cos(k), 6.0), step(r * sin(k2) * 5.2 + r * cos(k2), 4.2)), half2 = step(0.0, sin(a * 4.0)); if (r < 7.4) { c = mix(c, vec3(0.10, 0.10, 0.105), smoothstep(7.2 + e, 7.2, r)); c = mix(c, mix(vec3(0.44, 0.42, 0.38), vec3(0.24, 0.10, 0.075), half2) * (0.9 + 0.2 * fine), star); c = mix(c, vec3(0.42, 0.29, 0.10), smoothstep(0.05 + e, 0.05, min(abs(r - 6.5), abs(r - 7.0)))); } low = -0.02; }
      else if (vP.x < 4.6) { // poured slabs, each a little off the next, with stains and gum
        vec2 size = vec2(1.52), id = floor(P / size); c = mix(vec3(0.285, 0.28, 0.265), vec3(0.355, 0.345, 0.32), m) * (0.84 + 0.30 * n) * (0.90 + 0.18 * k1(id)); c *= 1.0 - 0.45 * SEAM(P, size, 0.009); c *= mix(1.0, 0.90 + 0.22 * fine, near_); vec2 gq = P / 0.37, gc = floor(gq), gf = fract(gq) - 0.5 - 0.3 * (vec2(k1(gc), k1(gc + 9.0)) - 0.5); c *= 1.0 - 0.45 * step(0.90, k1(gc + 4.0)) * smoothstep(0.075, 0.05, length(gf)) * near_; c *= 1.0 - 0.25 * smoothstep(0.55, 0.75, n * 0.5 + fine * 0.5);
        vec2 hq = vec2(P.x / 23.0, P.y / 19.0), hf = (fract(hq) - 0.5) * vec2(23.0, 19.0); float hatch = step(abs(hf.x), 0.75) * step(abs(hf.y), 0.55) * step(1.0, vP.x); c = mix(c, vec3(0.10, 0.105, 0.11) * (0.8 + 0.5 * step(0.5, fract((hf.x + hf.y) * 11.0)) * near_), hatch * smoothstep(0.4, 0.1, e)); // cellar doors
        if (vP.y > 0.5 && vP.x > 0.3 && vP.x < 1.15) { vec2 d = fract(P / 0.075) - 0.5; c = mix(vec3(0.50, 0.33, 0.035), vec3(0.62, 0.43, 0.06), smoothstep(0.34, 0.24, length(d)) * near_) * (0.75 + 0.4 * n); } } // yellow studs where the kerb drops
      else { c = mix(vec3(0.16, 0.16, 0.155), vec3(0.24, 0.235, 0.22), m) * (0.75 + 0.5 * n); c *= 1.0 - 0.35 * SEAM(P, vec2(3.6), 0.012); c = mix(c, vec3(0.055), 0.6 * smoothstep(0.56, 0.70, n * 0.6 + fine * 0.4)); low = 0.03; } // yards behind the houses
      vec2 K = vec2(${v(plaza.x0 - 9.85)}, ${v(plaza.y0 - 9.85)}), D = P - K; bool up = abs(fract(D.x / 96.0 + 0.5) - 0.5) * 96.0 < abs(fract(D.y / 120.0 + 0.5) - 0.5) * 120.0; float x = up ? (fract(D.x / 96.0 + 0.5) - 0.5) * 96.0 : (fract(D.y / 120.0 + 0.5) - 0.5) * 120.0; soaked(c, low, 0.86, up ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, -1.0), x, up ? P.y : P.x, max(abs(x) + 0.4, 10.6), e); diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', LEAN).replace('#include <lights_fragment_end>', SHINE).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow + uNight * vec3(1.0, 0.62, 0.32) * diffuseColor.rgb * (0.20 + 0.55 * smoothstep(6.0, 1.0, vP.x));');
  });
}

/** One block between four streets: kerb, pavement and everything behind it, laid over the ground. */
export function blockGeometry(b: Rect, ground: (x: number, y: number) => number): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], a: number[] = [], ix: number[] = [], R = 2.4, IN = 4.6, r: Rect = { x0: b.x0 + IN, y0: b.y0 + IN, x1: b.x1 - IN, y1: b.y1 - IN }, put = (x: number, y: number, z: number, d: number, drop: number, N: readonly number[]) => { p.push(x, z, -y); n.push(...N); a.push(d, drop); return p.length / 3 - 1; }, UP = [0, 1, 0];
  const cuts = (u0: number, u1: number) => { const L = u1 - u0 - 2 * IN, m = Math.max(1, Math.round(L / 4)), l = [R, 2.7, 3.0, 3.9, IN]; for (let i = 1; i < m; i++) l.push(IN + (L * i) / m); return [...l, ...[IN, 3.9, 3.0, 2.7, R].map((v) => u1 - u0 - v)].map((v) => u0 + v); }, X = cuts(b.x0, b.x1), Y = cuts(b.y0, b.y1);
  // The edge, the way round that has the street on its right. A crossing meets each side about 1 to 4 m from its corner.
  const rim: [x: number, y: number, low: number][] = [], bend = (cx: number, cy: number, from: number) => { for (let i = 1; i < 6; i++) { const t = from + (i / 6) * (Math.PI / 2); rim.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R, 1]); } }, dip = (v: number, u0: number, u1: number) => { const d = Math.min(v - u0, u1 - v); return d < 3.5 ? 1 : d < 4 ? 0.5 : 0; };
  for (const x of X) rim.push([x, b.y0, dip(x, b.x0, b.x1)]); bend(b.x1 - R, b.y0 + R, -Math.PI / 2); for (const y of Y) rim.push([b.x1, y, dip(y, b.y0, b.y1)]); bend(b.x1 - R, b.y1 - R, 0); for (const x of [...X].reverse()) rim.push([x, b.y1, dip(x, b.x0, b.x1)]); bend(b.x0 + R, b.y1 - R, Math.PI / 2); for (const y of [...Y].reverse()) rim.push([b.x0, y, dip(y, b.y0, b.y1)]); bend(b.x0 + R, b.y0 + R, Math.PI);
  const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v)), rings: [number, number][] = [[0, 1], [0.18, 1], [0.35, 1], [1.5, 0], [IN, 0]], row = rim.map(([x, y, low]) => { const ex = cl(x, r.x0, r.x1), ey = cl(y, r.y0, r.y1), l = Math.hypot(ex - x, ey - y); return rings.map(([d, k]) => { const t = d === IN ? 1 : Math.min(1, d / l), u = x + (ex - x) * t, v = y + (ey - y) * t; return put(u, v, ground(u, v) + PAVEMENT - DROP * low * k, d, low, UP); }); });
  for (let i = 0; i < rim.length; i++) {
    const k = (i + 1) % rim.length; for (let j = 0; j + 1 < rings.length; j++) { const A = row[i][j], B = row[k][j], C = row[k][j + 1], D = row[i][j + 1]; ix.push(A, B, C, A, C, D); }
    const [x0, y0, l0] = rim[i], [x1, y1, l1] = rim[k], l = Math.hypot(x1 - x0, y1 - y0) || 1, N = [(y1 - y0) / l, 0, (x1 - x0) / l], g0 = ground(x0, y0), g1 = ground(x1, y1), A = put(x0, y0, g0 + TARMAC - 0.4, 0, 0, N), B = put(x1, y1, g1 + TARMAC - 0.4, 0, 0, N), C = put(x1, y1, g1 + PAVEMENT - DROP * l1, 0, 0, N), D = put(x0, y0, g0 + PAVEMENT - DROP * l0, 0, 0, N); ix.push(A, B, C, A, C, D);
  }
  const gx = X.filter((x) => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6), gy = Y.filter((y) => y >= r.y0 - 1e-6 && y <= r.y1 + 1e-6), at = gy.map((y) => gx.map((x) => put(x, y, ground(x, y) + PAVEMENT, 9, 0, UP))); for (let j = 0; j + 1 < gy.length; j++) for (let i = 0; i + 1 < gx.length; i++) ix.push(at[j][i], at[j][i + 1], at[j + 1][i + 1], at[j][i], at[j + 1][i + 1], at[j + 1][i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(a, 2)); g.setIndex(ix); g.computeBoundingSphere(); return g;
}
