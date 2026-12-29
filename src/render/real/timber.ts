// Weathered timber and concrete for everything that stands in the water beside her: grain that follows each piece, a dark wet
// line, weed and barnacles, and sunlight thrown up by the water. Shapes come from `Pieces`, which measures them in metres.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { dress, sheet } from './surfaces.ts';
import type { SurfaceName, Wear } from './surfaces.ts';
import { bare, plated } from './steelwork.ts';

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };

/** How a face is laid on: one sawn piece, boards side by side, a round pole, or a deck plank with its nails. */
export const LAY = { piece: 0, boards: 1, pole: 2, plank: 3 } as const;
/** Where real planks lie on the decks: x, z and how far out. The slab under them goes dark there. `DECK` marks such a slab. */
export const uPlanks = { value: new THREE.Vector3(0, 0, -1) }, DECK = 0.1;
type V3 = readonly [number, number, number];
/** Collects boxes and prisms into one shape. Texture coordinates are metres from the middle of each face, v along the grain. `aT` holds half the width and length of the face, a number of its own, and its `LAY`. */
export class Pieces {
  private p: number[] = []; private n: number[] = []; private u: number[] = []; private t: number[] = [];
  get empty() { return !this.p.length; }
  /** Four corners in turn, anticlockwise from outside. The first edge runs across the grain. */
  quad(a: V3, b: V3, c: V3, d: V3, seed = 0, lay: number = LAY.piece, shift: readonly [number, number] = [0, 0]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], W = Math.hypot(ux, uy, uz) / 2, H = Math.hypot(vx, vy, vz) / 2; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const [q, s, k] of [[a, -1, -1], [b, 1, -1], [c, 1, 1], [a, -1, -1], [c, 1, 1], [d, -1, 1]] as const) { this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.u.push(s * W + shift[0], k * H + shift[1]); this.t.push(W, H, seed, lay); } return this;
  }
  /** A beam from a to b, `w` wide and `h` deep, its top level unless it stands upright. `open` leaves out the ends, `top` its upper face, `bottom` its lower one. */
  beam(a: V3, b: V3, w: number, h: number, seed = 0, o: { ends?: boolean; top?: boolean; bottom?: boolean } = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1, X = dx / L, Y = dy / L, Z = dz / L, up = Math.abs(Y) > 0.98, k = Math.hypot(X, Z) || 1;
    // s: to its right, t: up
    const s: V3 = up ? [1, 0, 0] : [-Z / k, 0, X / k], t: V3 = [s[1] * Z - s[2] * Y, s[2] * X - s[0] * Z, s[0] * Y - s[1] * X], S = t[1] < 0 && !up ? -1 : 1, at = (e: V3, i: number, j: number): V3 => [e[0] + (s[0] * i * w + t[0] * j * h * S) / 2, e[1] + (s[1] * i * w + t[1] * j * h * S) / 2, e[2] + (s[2] * i * w + t[2] * j * h * S) / 2];
    const face = (p: V3, q: V3, r: V3, z: V3, d: number) => this.quad(p, q, r, z, seed + d * 0.137);
    // Which way round depends on the hand of the frame, so each face is turned to look away from the middle.
    const M: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], out = (p: V3, q: V3, r: V3, z: V3, d: number) => { const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = z[0] - p[0], vy = z[1] - p[1], vz = z[2] - p[2], c = (uy * vz - uz * vy) * (p[0] + r[0] - 2 * M[0]) + (uz * vx - ux * vz) * (p[1] + r[1] - 2 * M[1]) + (ux * vy - uy * vx) * (p[2] + r[2] - 2 * M[2]); if (c >= 0) face(p, q, r, z, d); else face(q, p, z, r, d); };
    if (o.top !== false) out(at(a, -1, 1), at(a, 1, 1), at(b, 1, 1), at(b, -1, 1), 0); if (o.bottom !== false) out(at(a, -1, -1), at(a, 1, -1), at(b, 1, -1), at(b, -1, -1), 1); out(at(a, 1, -1), at(a, 1, 1), at(b, 1, 1), at(b, 1, -1), 2); out(at(a, -1, -1), at(a, -1, 1), at(b, -1, 1), at(b, -1, -1), 3);
    if (o.ends !== false) { out(at(a, -1, -1), at(a, 1, -1), at(a, 1, 1), at(a, -1, 1), 4); out(at(b, -1, -1), at(b, 1, -1), at(b, 1, 1), at(b, -1, 1), 5); } return this;
  }
  /** A level outline, anticlockwise, in the world's x and y, with boards laid across the direction given. */
  flat(o: THREE.Vector2[], h: number, tx: number, ty: number, seed = 0.4) { for (const f of THREE.ShapeUtils.triangulateShape(o, [])) for (const i of f) { const { x, y } = o[i]; this.p.push(x, h, -y); this.n.push(0, 1, 0); this.u.push(x * tx + y * ty, x * ty - y * tx); this.t.push(99, 99, seed, LAY.boards); } return this; }
  geometry(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['aT', this.t, 4]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g; }
}
/** Gives a round shape the coordinates that timber wants: metres round it and along it. */
export function pole(g: THREE.BufferGeometry, r: number, long: number): THREE.BufferGeometry { const uv = g.attributes.uv, n = uv.count, t = new Float32Array(n * 4), C = 2 * Math.PI * r; for (let i = 0; i < n; i++) { uv.setXY(i, uv.getX(i) * C, (uv.getY(i) - 0.5) * long); t.set([C / 2, long / 2, 0, LAY.pole], i * 4); } g.setAttribute('aT', new THREE.BufferAttribute(t, 4)); return g; }

/** Turns a height in metres into a slope, from how it changes across the screen. */
const SLOPE = /* glsl */ `
vec3 tiSlope(vec3 n, vec3 p, float h) { vec3 X = dFdx(p), Y = dFdy(p), a = cross(Y, n), b = cross(n, X); float d = dot(X, a); if (abs(d) < 1e-14) return n; vec3 g = sign(d) * (dFdx(h) * a + dFdy(h) * b); return normalize(abs(d) * n - g); }
float tiRand(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;
/** What the sea does to anything that stands in it. Works on `diffuseColor`, `roughnessFactor`, `N` (the world's normal) and `tiH` (height of the relief). `tiP` is a place on the surface in metres. */
const SEA = /* glsl */ `
{ float y = vWp.y, a = texture2D(uNoise, tiP * vec2(0.45, 0.11)).g, b = texture2D(uNoise, tiP * 1.9 + 0.3).r, side = 1.0 - smoothstep(0.55, 0.9, N.y), e = y + (a - 0.5) * 0.7 + (b - 0.5) * 0.25;
  float damp = side * (1.0 - smoothstep(0.75, 1.5, e)), weed = side * (1.0 - smoothstep(0.45, 0.95, e)), black = side * (1.0 - smoothstep(0.02, 0.42, e));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.52, 0.50, 0.44), damp); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.034, 0.046, 0.016), vec3(0.070, 0.082, 0.026), b) * (0.7 + 0.6 * a), weed * 0.86); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.016, 0.017, 0.013), black * 0.8); roughnessFactor = mix(roughnessFactor, 0.34, max(black, weed * 0.55));
  float px = length(fwidth(tiP)), close = 1.0 - smoothstep(0.004, 0.02, px); if (close > 0.0 && y < 1.0 && side > 0.0) { // barnacles, close by
    vec2 g = (tiP + 0.006 * vec2(a, b)) / 0.023, c = floor(g); float best = 9.0, id = 0.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = c + vec2(i, j); float r = tiRand(o); vec2 d = (o + 0.5 + 0.36 * vec2(sin(r * 40.0), cos(r * 57.0)) - g) * vec2(1.0, 0.8 + 0.5 * r); float l = dot(d, d) / (0.4 + 0.8 * r); if (l < best) { best = l; id = r; } }
    float crowd = smoothstep(0.42, 0.62, b * 0.55 + a * 0.5 + 0.10 * (0.5 - y)), there = step(1.0 - 0.85 * crowd, id) * smoothstep(-0.25, 0.05, y) * (1.0 - smoothstep(0.25, 0.7, e)) * close, r = sqrt(best), cone = there * smoothstep(0.56, 0.20, r), hole = there * smoothstep(0.17, 0.09, r); tiH += 0.008 * cone - 0.006 * hole; diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.20, 0.20, 0.15), vec3(0.43, 0.41, 0.35), id) * (0.75 + 0.5 * cone), cone * (1.0 - 0.75 * hole) * 0.9); roughnessFactor = mix(roughnessFactor, 0.85, cone); } }`;
/** Sunlight off the water, moving on whatever faces it or hangs over it. */
const GLINT = /* glsl */ `{ float up = max(vWp.y, 0.0), low = clamp(0.75 - tiN.y, 0.0, 1.0) * exp(-up * 0.55) * smoothstep(0.02, 0.3, uKey.y); if (low > 0.01) { vec2 p = vWp.xz * 0.13 + vWp.y * 0.09; float a = texture2D(uNoise, p + uT * vec2(0.011, 0.007)).r, b = texture2D(uNoise, p * 1.27 - uT * vec2(0.008, 0.012) + 0.37).r, c = texture2D(uNoise, p * 2.3 + uT * vec2(-0.017, 0.012)).r, d = texture2D(uNoise, p * 2.9 + uT * vec2(0.013, -0.015) + 0.6).r; outgoingLight += diffuseColor.rgb * uSunC * low * (0.05 + 0.16 * pow(clamp(1.0 - abs(a - b) * 4.0, 0.0, 1.0), 2.0) + 0.16 * pow(clamp(1.0 - abs(c - d) * 4.5, 0.0, 1.0), 2.0)); } }`;

/** Makes sawn timber of any box, grain along its longest side, and a pole of anything round. */
export function grained(g0: THREE.BufferGeometry): THREE.BufferGeometry { const g = plated(g0), a = g.attributes.aP, p = g.attributes.position, t = new Float32Array(a.count * 4), id = Math.abs(p.getX(0) * 3.17 + p.getY(0) * 5.31 + p.getZ(0) * 7.77) % 1; for (let i = 0; i < a.count; i++) t.set([a.getX(i), a.getY(i), id, a.getZ(i) ? LAY.piece : LAY.pole], i * 4); g.setAttribute('aT', new THREE.BufferAttribute(t, 4)); return bare(g, 'aT'); }
/** One material for all the wood in the water and over it. `tone` tints it: 1 is silver-grey, 0 the brown of a treated pile. */
export function timber(tone = 1): THREE.MeshStandardMaterial {
  const pics = sheet('deck'), brown = (1 - tone).toFixed(2), m = air(new THREE.MeshStandardMaterial({ color: tone > 0.5 ? 0x857c6f : 0x6b5a47, roughness: 0.92 }), `timber${brown}`, (q) => {
    const s = q as unknown as Shader; s.uniforms.uTiC = pics.map; s.uniforms.uTiD = pics.detail; s.uniforms.uTiK = pics.have; s.uniforms.uPlanks = uPlanks;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aT; flat varying vec4 vTm; varying vec2 vTu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTm = aT; vTu = uv;\n#ifdef USE_INSTANCING\nvTm.z += fract(dot(instanceMatrix[3].xz, vec2(0.7313, 0.4177))); vTm.xy *= vec2(length(instanceMatrix[0].xyz), aT.w > 1.5 ? length(instanceMatrix[1].xyz) : length(instanceMatrix[2].xyz)); vTu *= vTm.xy / max(aT.xy, vec2(1e-4));\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying vec4 vTm; varying vec2 vTu; uniform sampler2D uTiC, uTiD; uniform float uTiK; uniform vec3 uPlanks;${SLOPE}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec3 tiN = inverseTransformDirection(normal, viewMatrix); { vec3 N = tiN, X = dFdx(vWp), Y = dFdy(vWp); vec2 ux = dFdx(vTu), uy = dFdy(vTu), q, dx = ux * vec2(0.862, 1.724), dy = uy * vec2(0.862, 1.724), tiP = vTu; float seed = vTm.z, own = tiRand(vec2(seed * 91.7, 3.0)), dark = 1.0, tiH = 0.0, w = max(length(vec2(ux.x, uy.x)), 1e-4);
  if (vTm.w < 0.5 || vTm.w > 2.5) { float k = 0.42 / max(vTm.x, 0.05) * 0.125; q = vec2((floor(own * 8.0) + 0.5) * 0.125 + vTu.x * k, vTu.y * 1.724 + own * 17.0); dx.x = ux.x * k; dy.x = uy.x * k; float e = min(vTm.x - abs(vTu.x), vTm.y - abs(vTu.y)); dark = mix(0.62, 1.0, smoothstep(0.0, 0.006 + w, e));
    if (vTm.w > 2.5 && N.y > 0.5) { float v = vTm.y - abs(vTu.y); vec2 n = vec2(abs(abs(vTu.x) - 0.036), min(abs(v - 0.13 - 0.02 * own), abs(vTm.y - v))); float r = length(n); dark *= mix(1.0, 0.35 + 0.5 * step(w, 0.0016), smoothstep(0.0055 + w, 0.0045, r)) * (1.0 - 0.35 * smoothstep(0.03, 0.0, n.x) * smoothstep(0.09, 0.0, n.y)); } }
  else if (vTm.w < 1.5) { vec2 p = vTu * vec2(0.862, 1.724); float b = floor(p.x * 8.0), y = p.y * 0.25 + tiRand(vec2(b, 7.0 + floor(seed * 9.0))), e = floor(y); q = p + vec2(floor(tiRand(vec2(b, e)) * 8.0) * 0.125, tiRand(vec2(e, b))); own = tiRand(vec2(b, e + 11.0)); if (abs(seed - 0.1) < 0.001 && N.y > 0.5) dark = mix(1.0, 0.16, step(distance(vWp.xz, uPlanks.xy), uPlanks.z)); }
  else { float t = vTu.x / 0.27, f = abs(fract(t * 0.5) * 2.0 - 1.0); q = vec2((floor(own * 8.0) + 0.09 + 0.82 * f) * 0.125, vTu.y * 0.9 + own * 13.0); dx = ux * vec2(0.38, 0.9); dy = uy * vec2(0.38, 0.9); }
  vec4 c = textureGrad(uTiC, q, dx, dy); vec3 d = textureGrad(uTiD, q, dx, dy).xyz;
  // A long beam is several pictures end to end, each from another board and faded into the next, so its knots do not march along it.
  if (vTm.w < 0.5 && vTm.y > 0.5) { float m = vTu.y / 0.83 + own * 9.0, i = floor(m), f = smoothstep(0.55, 1.0, m - i); vec2 a = vec2(floor(tiRand(vec2(i, own * 31.0)) * 8.0) * 0.125, tiRand(vec2(own * 17.0, i))), b = vec2(floor(tiRand(vec2(i + 1.0, own * 31.0)) * 8.0) * 0.125, tiRand(vec2(own * 17.0, i + 1.0))); c = mix(textureGrad(uTiC, q + a, dx, dy), textureGrad(uTiC, q + b, dx, dy), f); d = mix(textureGrad(uTiD, q + a, dx, dy).xyz, textureGrad(uTiD, q + b, dx, dy).xyz, f); }
  vec2 l = (d.xy * 2.0 - 1.0) * 1.25;
  vec3 col = c.rgb * (0.74 + 0.5 * own) * mix(vec3(1.0), vec3(0.80, 0.62, 0.45), ${brown} * (0.75 + 0.25 * own)); col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(1.04, 1.0, 0.95), 0.35 * fract(own * 7.0)); diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.4 * own), col, uTiK) * dark; roughnessFactor = mix(roughnessFactor, d.z, uTiK);
  { vec3 q0 = cross(Y, N), q1 = cross(N, X), A = q0 * ux.x + q1 * uy.x, B = q0 * ux.y + q1 * uy.y; float iv = inversesqrt(max(max(dot(A, A), dot(B, B)), 1e-20)) * sign(dot(cross(X, Y), N)); N = normalize(N * sqrt(max(1.0 - dot(l, l), 0.05)) + (A * l.x + B * l.y) * iv * uTiK); }
  ${SEA}
  tiN = tiSlope(N, vWp, tiH); normal = normalize((viewMatrix * vec4(tiN, 0.0)).xyz); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = mix(1.0, 0.12, smoothstep(0.45, 0.85, roughnessFactor));').replace('#include <opaque_fragment>', `${GLINT}\n#include <opaque_fragment>`);
  }); m.userData.shape = grained; return m;
}

/** Stone, concrete or iron that stands in the water: a surface from surfaces.ts, with the sea's marks on it. */
export function standing(name: SurfaceName | null, wear: Wear = {}, o: THREE.MeshStandardMaterialParameters = {}, extra = '', key = ''): THREE.MeshStandardMaterial {
  const raw = air(new THREE.MeshStandardMaterial({ roughness: 0.92, ...o }), `standing${key}`), m = name ? dress(raw, name, wear) : raw, before = m.onBeforeCompile;
  m.onBeforeCompile = (q, r) => { before.call(m, q, r); const s = q as unknown as Shader;
    // After the surface has been laid on, so this comes last of all that hangs on that line.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SLOPE}`).replace('#include <emissivemap_fragment>', `vec3 tiN = inverseTransformDirection(normal, viewMatrix); { vec3 N = tiN; float tiH = 0.0; vec2 tiP = abs(N.x) > abs(N.z) ? vWp.zy : vWp.xy; ${extra} ${SEA} tiN = tiSlope(N, vWp, tiH); normal = normalize((viewMatrix * vec4(tiN, 0.0)).xyz); }\n#include <emissivemap_fragment>`).replace('#include <opaque_fragment>', `${GLINT}\n#include <opaque_fragment>`); };
  return m;
}
