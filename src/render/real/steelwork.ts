// Painted steel for bridges and boatyards: plates with rows of rivets along their edges, seams across, rust that starts there and
// runs down, and soot on what faces the ground. Shapes come from `Steel`, which tells the shader how big each face is.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { sheet } from './surfaces.ts';
import { drawing } from '../level.ts';
import type { BridgeSkin } from '../drawbridge.ts';
import { standing, timber } from './timber.ts';

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };
/** What a part looks like: 0 plain (rods, cables, castings), 1 riveted plate, 2 smooth welded plate, 3 a wire rope or main cable with bands. */
export const SKIN = { plain: 0, riveted: 1, welded: 2, cable: 3 } as const;

/** Gives any shape what the steel needs: metres across and along each flat face, and half its size. Faces are found by their direction, so this suits boxes; round shapes get `SKIN.plain`. */
export function plated(g0: THREE.BufferGeometry, skin: number = SKIN.riveted): THREE.BufferGeometry {
  const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, N = p.count, uv = new Float32Array(N * 2), a = new Float32Array(N * 3), faces = new Map<string, number[]>();
  for (let i = 0; i < N; i += 3) { const k = [0, 1, 2].map((c) => Math.round((n.getComponent(i, c) + n.getComponent(i + 1, c) + n.getComponent(i + 2, c)) * 8)).join(); let l = faces.get(k); if (!l) faces.set(k, (l = [])); l.push(i); }
  const flat = skin !== SKIN.plain && faces.size <= 12, v = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  for (const l of faces.values()) {
    Z.fromBufferAttribute(n, l[0]);
    // v runs along the longest edge of the face, so rivets follow the piece however it is turned.
    let best = 0; if (flat) { const c = [0, 1, 2].map((e) => new THREE.Vector3().fromBufferAttribute(p, l[0] + e)), e = c.map((q, k) => c[(k + 1) % 3].clone().sub(q)).sort((q, r) => q.length() - r.length()); /* the longest is only where two triangles meet */ best = e[1].length(); Y.copy(e[1]).normalize(); }
    if (!best) { if (Math.abs(Z.y) > 0.9) Y.set(0, 0, 1); else Y.set(0, 1, 0).addScaledVector(Z, -Z.y).normalize(); }
    X.crossVectors(Y, Z).normalize(); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const i of l) for (let k = i; k < i + 3; k++) { v.fromBufferAttribute(p, k); const s = v.dot(X), t = v.dot(Y); uv[2 * k] = s; uv[2 * k + 1] = t; u0 = Math.min(u0, s); u1 = Math.max(u1, s); v0 = Math.min(v0, t); v1 = Math.max(v1, t); }
    for (const i of l) for (let k = i; k < i + 3; k++) { uv[2 * k] -= (u0 + u1) / 2; uv[2 * k + 1] -= (v0 + v1) / 2; a[3 * k] = (u1 - u0) / 2; a[3 * k + 1] = (v1 - v0) / 2; a[3 * k + 2] = flat ? skin : SKIN.plain; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aP', new THREE.BufferAttribute(a, 3)); return g;
}

/** Sets what a shape's surface is, where it isn't riveted plate. */
export const skinned = <T extends THREE.BufferGeometry>(g: T, skin: number): T => { g.userData.skin = skin; return g; };
/** Leaves only what these materials read, so that parts can be joined. */
export const bare = (g: THREE.BufferGeometry, ...keep: string[]) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', ...keep].includes(k)) g.deleteAttribute(k); return g; };
/** Texture coordinates in metres for a material dressed `by: 'uv'`, so that its surface goes along when the shape moves. */
export const measured = <T extends THREE.Material>(m: T): T => { m.userData.shape = (g: THREE.BufferGeometry) => bare(plated(g)); return m; };

/** One coat of paint for a whole bridge or roof. `age` 0 to 1: how far the rust has got. `wet`: it stands in the sea. */
export function steel(color: number, o: { age?: number; key?: string; glow?: string; rough?: number; metal?: number; /** Each part brings its own colour. */ tints?: boolean; both?: boolean } = {}): THREE.MeshStandardMaterial {
  const pics = sheet('rust'), age = (o.age ?? 0.5).toFixed(2);
  const m = air(new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.5, metalness: o.metal ?? 0.08, vertexColors: !!o.tints, side: o.both ? THREE.DoubleSide : THREE.FrontSide }), `steel${age}${o.key ?? ''}`, (q) => {
    const s = q as unknown as Shader; s.uniforms.uStC = pics.map; s.uniforms.uStK = pics.have;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aP; flat varying vec3 vSt; varying vec2 vSu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt = aP; vSu = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying vec3 vSt; varying vec2 vSu; uniform sampler2D uStC; uniform float uStK;
vec3 stSlope(vec3 n, vec3 p, float h) { vec3 X = dFdx(p), Y = dFdy(p), a = cross(Y, n), b = cross(n, X); float d = dot(X, a); if (abs(d) < 1e-14) return n; vec3 g = sign(d) * (dFdx(h) * a + dFdy(h) * b); return normalize(abs(d) * n - g); }
float stDome(vec2 p, float r) { return sqrt(max(0.0, 1.0 - dot(p, p) / (r * r))); }`)
      .replace('#include <emissivemap_fragment>', `{ vec3 N = inverseTransformDirection(normal, viewMatrix); vec2 half_ = vSt.xy, u = vSu, d = half_ - abs(u); float px = max(length(fwidth(vSu)) * 0.7, 1e-4), h = 0.0, seam = 0.0, riv = 0.0, kind = vSt.z;
  float big = texture2D(uNoise, vWp.xz * 0.021 + vWp.y * 0.017).r, mid = texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y * 0.25) * 0.11).g, run = texture2D(uNoise, vec2((vWp.x + vWp.z) * 0.9, vWp.y * 0.035)).g, wall = 1.0 - abs(N.y);
  if (kind > 0.5 && kind < 2.5) { float small = min(half_.x, half_.y);
    // Big faces are made of plates; each has its own shade, and laps over the next.
    vec2 plate = vec2(small > 1.2 ? half_.x * 2.0 / max(1.0, floor(half_.x * 2.0 / 2.1 + 0.5)) : half_.x * 2.0, kind > 1.5 ? 6.0 : 3.6), c = (u + half_) / plate, e = min(fract(c), 1.0 - fract(c)) * plate; float id = fract(sin(dot(floor(c), vec2(12.99, 78.23)) + half_.y) * 4375.5);
    float line = min(e.x, e.y), lap = min(line, min(d.x, d.y)); seam = (1.0 - smoothstep(0.004, 0.004 + 2.0 * px, line)) * min(1.0, 0.008 / px); diffuseColor.rgb *= 0.90 + 0.18 * id; h -= 0.004 * smoothstep(0.012, 0.0, line);
    if (kind < 1.5 && small > 0.03) { float r = clamp(small * 0.085, 0.009, 0.022), inset = clamp(small * 0.32, 0.026, 0.075), step_ = max(0.09, r * 5.5); vec2 a = vec2(lap - inset, 0.0); // rows of rivets along every edge and seam
      vec2 A = vec2(min(e.x, d.x) - inset, (fract(u.y / step_) - 0.5) * step_), B = vec2((fract(u.x / step_) - 0.5) * step_, min(e.y, d.y) - inset); if (min(e.y, d.y) < inset * 0.7) A.x = 9.0; if (min(e.x, d.x) < inset * 0.7) B.x = 9.0; float near = 1.0 - smoothstep(r * 0.35, r * 1.1, px); riv = max(stDome(A, r), stDome(B, r)); h += riv * r * 0.55 * near; float ring = max(smoothstep(r * 1.7, r, length(A)), smoothstep(r * 1.7, r, length(B))) - step(0.01, riv); diffuseColor.rgb *= 1.0 - 0.35 * max(ring, 0.0) * near - 0.10 * (1.0 - near) * step(min(abs(A.x), abs(B.y)), r); }
  } else if (kind > 2.5) { float k = fract(u.y / 6.0), t = abs(k - 0.5) * 6.0; h += 0.03 * smoothstep(0.34, 0.30, t); diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.05, 0.0, abs(t - 0.33)); h += 0.004 * sin(u.y * 160.0) * (1.0 - smoothstep(0.004, 0.02, px)); }
  float edge = kind > 0.5 && kind < 2.5 ? 1.0 - smoothstep(0.0, 0.10, min(d.x, d.y)) : 0.35, rust = ${age} * (0.55 * edge + 0.55 * seam + 0.35) ; rust = smoothstep(0.62, 0.74, mid * 0.45 + run * 0.32 * wall + big * 0.30 + rust * 0.42 - 0.05);
  float weep = ${age} * wall * smoothstep(0.52, 0.80, run) * smoothstep(0.35, 0.65, big); vec3 coat = diffuseColor.rgb * (0.80 + 0.34 * big) * mix(vec3(1.0), vec3(1.05, 1.02, 0.96), mid), iron = mix(vec3(0.16, 0.062, 0.026), texture2D(uStC, vSu * 1.6).rgb, uStK);
  coat = mix(coat, vec3(dot(coat, vec3(0.3, 0.5, 0.2))) * 1.12, 0.22 * smoothstep(0.4, 0.8, big)); coat = mix(coat, coat * vec3(0.72, 0.46, 0.30), weep * 0.75); coat *= mix(1.0, 0.66 + 0.3 * mid, max(-N.y, 0.0)); /* soot and damp underneath */ coat = mix(coat, coat * 0.62 + vec3(0.02), 0.5 * smoothstep(0.55, 0.8, texture2D(uNoise, vSu * 0.35).g) * max(N.y, 0.0));
  diffuseColor.rgb = mix(coat, mix(vec3(0.085, 0.042, 0.024), iron, 0.25 + 0.55 * run) * (0.6 + 0.6 * mid), rust * 0.92); diffuseColor.rgb *= 1.0 - 0.55 * seam; roughnessFactor = mix(roughnessFactor + 0.25 * (mid - 0.4), 0.92, rust); h -= 0.0015 * rust;
  float y = vWp.y + (run - 0.5) * 0.7; if (y < 1.6) { float weed = 1.0 - smoothstep(0.35, 1.0, y); diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - smoothstep(0.7, 1.5, y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.036, 0.046, 0.017), weed * 0.85); roughnessFactor = mix(roughnessFactor, 0.4, weed); }
  N = stSlope(N, vWp, h); normal = normalize((viewMatrix * vec4(N, 0.0)).xyz); }
#include <emissivemap_fragment>${o.glow ? `\n${o.glow}` : ''}`);
  });
  m.userData.shape = (g: THREE.BufferGeometry) => bare(plated(g, g.userData.skin), 'aP', ...(o.tints ? ['color'] : [])); return m;
}

/** What the drawbridges are made of. All of it is laid on by the shapes' own measure, because half of it moves. */
export function bridgeSkin(): BridgeSkin {
  const by = 'uv' as const, one: [number, number] = [1, 1], worn = 'diffuseColor.rgb *= 0.72 + 0.55 * texture2D(uNoise, vec2((vWp.x + vWp.z) / 4.0, vWp.y / 21.0)).g;', on = (name: Parameters<typeof standing>[0], o: THREE.MeshStandardMaterialParameters = {}, extra = '', key = '') => measured(standing(name, { by, metres: one }, o, extra, key));
  const skin = { steel: steel(0x5a7a86, { age: 0.55, key: 'draw' }), road: on('tarmac', { color: 0x3a3d40 }), stone: on('castwall', { color: 0x9b9a92 }, worn, 'worn'), glass: air(new THREE.MeshStandardMaterial({ color: 0x0d141a, roughness: 0.08, metalness: 0.4 }), 'plain'), stripe: steel(0xe2ddcc, { age: 0.3, key: 'draw' }) };
  // Each material is one more thing to draw for every bridge in sight, so Balanced makes do with the first five.
  if (drawing.level !== 'full') return { ...skin, fine: { wood: skin.steel, brick: skin.stone, tread: skin.road, dark: skin.glass } };
  return { ...skin, fine: { wood: timber(0.25), brick: on('brick', { color: 0x8a5a48 }, worn, 'worn'), tread: on('tread', { color: 0x8f8f8c, roughness: 0.55, metalness: 0.5 }), dark: air(new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.85 }), 'plain') } };
}
