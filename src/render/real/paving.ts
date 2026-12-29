// The raised pavements of the square on Midtown Island (C-01 in docs/GRAPHICS-PLAN.md), with real kerbs that drop at the crossings,
// and the paving of its open corner. The streets between them are `city.ts` with `wetstreet.ts`, and where rain
// wets those (`?look=next`) it wets these too.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { roadRain } from './wetstreet.ts';
import { next } from '../look.ts';

/** Heights over the ground: the tarmac of a street in town, the pavement, and how far kerbs drop at a crossing. */
const TARMAC = 0.13, PAVEMENT = 0.27, DROP = 0.115;
/** How much higher things stand on these pavements than on the ordinary ones, which are 0.07 over the ground. */ export const RISE = PAVEMENT - 0.07;
export interface Rect { x0: number; y0: number; x1: number; y1: number }

/** The pavements and yards of whole blocks. aP: metres in from the kerb, and 1 where the kerb drops. */
export function paveMaterial(plaza: Rect): THREE.MeshStandardMaterial {
  const v = (n: number) => n.toFixed(2); return air(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'block-pave', (s) => {
    s.uniforms.uRoadRain = next() ? roadRain : { value: 0 }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aP; varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = aP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; uniform float uRoadRain; float gWet;\nfloat k1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 P = vec2(vWp.x, -vWp.z); float e = max(max(fwidth(P.x), fwidth(P.y)), 1e-3), n = texture2D(uNoise, vWp.xz / 6.0).g, m = texture2D(uNoise, vWp.xz / 47.0).r, fine = texture2D(uNoise, vWp.xz * 1.9).g, near_ = smoothstep(0.06, 0.01, e); vec3 c; vec4 R = vec4(${v(plaza.x0)}, ${v(plaza.y0)}, ${v(plaza.x1)}, ${v(plaza.y1)}); bool open_ = P.x > R.x && P.y > R.y && P.x < R.z && P.y < R.w;
      #define SEAM(p, size, wide) ((1.0 - smoothstep(wide, wide + e, min((0.5 - abs(fract((p).x / (size).x) - 0.5)) * (size).x, (0.5 - abs(fract((p).y / (size).y) - 0.5)) * (size).y))) * smoothstep(0.35, 0.08, e))
      if (vP.x < 0.17) { float a = P.x + P.y; c = mix(vec3(0.37, 0.36, 0.34), vec3(0.28, 0.275, 0.27), m) * (0.8 + 0.4 * n); c *= 1.0 - 0.5 * smoothstep(0.012 + e, 0.006, abs(fract(a / 1.8) - 0.5) * 1.8) * near_; c *= 1.0 - 0.35 * smoothstep(0.10, 0.17, vP.x); } // granite kerb
      else if (open_) { // the open corner: big granite slabs in two greys, dark bands, and a brass compass
        vec2 q = P - R.xy, mid = (R.zw - R.xy) * 0.5, o = q - mid; vec2 size = vec2(1.2, 0.6), sq = q; sq.x += 0.6 * step(0.5, fract(q.y / 1.2)); vec2 id = floor(sq / size); c = mix(vec3(0.27, 0.265, 0.26), vec3(0.35, 0.335, 0.31), k1(id)) * (0.86 + 0.25 * fine); c *= 1.0 - 0.5 * SEAM(sq, size, 0.006); vec2 b = abs(fract(q / 7.2 + 0.5) - 0.5) * 7.2; c = mix(c, vec3(0.085, 0.085, 0.09) * (0.85 + 0.3 * fine), smoothstep(0.30 + e, 0.30, min(b.x, b.y)));
        float r = length(o), a = atan(o.x, o.y), k = abs(fract(a / 1.5708 + 0.5) - 0.5) * 1.5708, k2 = abs(fract(a / 1.5708) - 0.5) * 1.5708, star = max(step(r * sin(k) * 5.2 + r * cos(k), 6.0), step(r * sin(k2) * 5.2 + r * cos(k2), 4.2)), half2 = step(0.0, sin(a * 4.0)); if (r < 7.4) { c = mix(c, vec3(0.10, 0.10, 0.105), smoothstep(7.2 + e, 7.2, r)); c = mix(c, mix(vec3(0.44, 0.42, 0.38), vec3(0.24, 0.10, 0.075), half2) * (0.9 + 0.2 * fine), star); c = mix(c, vec3(0.42, 0.29, 0.10), smoothstep(0.05 + e, 0.05, min(abs(r - 6.5), abs(r - 7.0)))); } }
      else if (vP.x < 4.6) { // poured slabs, each a little off the next, with stains and gum
        vec2 size = vec2(1.52), id = floor(P / size); c = mix(vec3(0.285, 0.28, 0.265), vec3(0.355, 0.345, 0.32), m) * (0.84 + 0.30 * n) * (0.90 + 0.18 * k1(id)); c *= 1.0 - 0.45 * SEAM(P, size, 0.009); c *= mix(1.0, 0.90 + 0.22 * fine, near_); vec2 gq = P / 0.37, gc = floor(gq), gf = fract(gq) - 0.5 - 0.3 * (vec2(k1(gc), k1(gc + 9.0)) - 0.5); c *= 1.0 - 0.45 * step(0.90, k1(gc + 4.0)) * smoothstep(0.075, 0.05, length(gf)) * near_; c *= 1.0 - 0.25 * smoothstep(0.55, 0.75, n * 0.5 + fine * 0.5);
        vec2 hq = vec2(P.x / 23.0, P.y / 19.0), hf = (fract(hq) - 0.5) * vec2(23.0, 19.0); float hatch = step(abs(hf.x), 0.75) * step(abs(hf.y), 0.55) * step(1.0, vP.x); c = mix(c, vec3(0.10, 0.105, 0.11) * (0.8 + 0.5 * step(0.5, fract((hf.x + hf.y) * 11.0)) * near_), hatch * smoothstep(0.4, 0.1, e)); // cellar doors
        if (vP.y > 0.5 && vP.x > 0.3 && vP.x < 1.15) { vec2 d = fract(P / 0.075) - 0.5; c = mix(vec3(0.50, 0.33, 0.035), vec3(0.62, 0.43, 0.06), smoothstep(0.34, 0.24, length(d)) * near_) * (0.75 + 0.4 * n); } } // yellow studs where the kerb drops
      else { c = mix(vec3(0.16, 0.16, 0.155), vec3(0.24, 0.235, 0.22), m) * (0.75 + 0.5 * n); c *= 1.0 - 0.35 * SEAM(P, vec2(3.6), 0.012); c = mix(c, vec3(0.055), 0.6 * smoothstep(0.56, 0.70, n * 0.6 + fine * 0.4)); } // yards behind the houses
      gWet = smoothstep(0.002, 0.14, uRoadRain) * 0.52; c *= 1.0 - gWet * 0.28; diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.86, 0.48, gWet);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * vec3(1.0, 0.62, 0.32) * diffuseColor.rgb * (0.20 + 0.55 * smoothstep(6.0, 1.0, vP.x));');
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
