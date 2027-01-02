// Grass close to the camera, in tufts that stand where the ground says turf or hay, lean in the wind and lie down round the boat.
// The processor only deals out places, a patch at a time; what grows on each, how high and in which colour the graphics card works out from the same maps as the ground.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { drawnGround } from './city.ts';
import { leafSheet } from './forest.ts';
import { GROWS } from './earth.ts';
import { uLand } from './land-piers.ts';
import { uCover } from './ground.ts';
import { CARDS, plant } from './surfaces.ts';
import { uTurf, uTurfAt } from './turf.ts';

/** Where the camera is (x, z), and where the boat is with how far round her the grass lies flat. */
export const uHere = { value: new THREE.Vector2(1e9, 0) }, uTread = { value: new THREE.Vector3(1e9, 0, 0) };
const PATCH = 9, FLOATS = 10; // metres to a side of a patch; numbers to a plant: place and turn, size, chance, rank and spare, slope
/** How far out plants stand, in metres, and how many to a square metre close by. */
export interface Spread { far: number; dense: number }

/** Everything of one kind that grows round the camera, in one draw call. It thins out evenly with distance, each plant shrinking into the ground at a distance of its own. */
export class Growth {
  readonly mesh: THREE.Mesh; private geo = new THREE.InstancedBufferGeometry(); private buf: THREE.InstancedInterleavedBuffer; private patches = new Map<number, Float32Array>(); private x = 1e9; private y = 1e9; private short = false;
  private w: World; private free: (x: number, y: number) => boolean; private s: Spread; private seed: number;
  constructor(w: World, free: (x: number, y: number) => boolean, shape: THREE.BufferGeometry, mat: THREE.Material, s: Spread, seed: number) {
    this.w = w; this.free = free; this.s = s; this.seed = seed; const g = this.geo, most = Math.ceil(s.far * s.far * Math.PI * s.dense * 0.62) + 64; this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(most * FLOATS), FLOATS); this.buf.setUsage(THREE.DynamicDrawUsage);
    g.index = shape.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, shape.attributes[k]); [['aAt', 4, 0], ['aHow', 4, 4], ['aLean', 2, 8]].forEach(([k, n, o]) => g.setAttribute(k as string, new THREE.InterleavedBufferAttribute(this.buf, n as number, o as number))); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.receiveShadow = false; this.mesh.renderOrder = 15;
  }
  /** Deals out one patch: the same places every time it is asked. */
  private sow(i: number, j: number): Float32Array {
    const w = this.w, x0 = i * PATCH, y0 = j * PATCH, h = drawnGround(w, x0 + PATCH / 2, y0 + PATCH / 2); if (h < 0.3 || h > 900) return NONE;
    const R = rng(((i * 73856093) ^ (j * 19349663) ^ this.seed) >>> 0), n = Math.round(PATCH * PATCH * this.s.dense), o = new Float32Array(n * FLOATS); let k = 0;
    for (let q = 0; q < n; q++) { const x = x0 + R() * PATCH, y = y0 + R() * PATCH, turn = R() * 6.283, size = R(), luck = R(), rank = R(); if (!this.free(x, y)) continue; const z = drawnGround(w, x, y); if (z < 0.4) continue; o[k] = x; o[k + 1] = z; o[k + 2] = -y; o[k + 3] = turn; o[k + 4] = size; o[k + 5] = luck; o[k + 6] = rank; o[k + 7] = R(); o[k + 8] = (drawnGround(w, x + 2, y) - drawnGround(w, x - 2, y)) / 4; o[k + 9] = (drawnGround(w, x, y + 2) - drawnGround(w, x, y - 2)) / 4; k += FLOATS; }
    return k ? o.slice(0, k) : NONE;
  }
  /** Follows the camera. New patches are dealt out a few at a time, nearest first. */
  update(x: number, y: number, budget: number) {
    if (!this.short && Math.hypot(x - this.x, y - this.y) < 2.5) return; this.x = x; this.y = y; const far = this.s.far, ci = Math.floor(x / PATCH), cj = Math.floor(y / PATCH), r = Math.ceil(far / PATCH), A = this.buf.array as Float32Array, most = A.length - FLOATS; let n = 0; this.short = false; const lack: [number, number, number][] = [];
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { const d = Math.hypot((i + 0.5) * PATCH - x, (j + 0.5) * PATCH - y) - PATCH * 0.71; if (d < far && !this.patches.has(i * 1e5 + j)) lack.push([d, i, j]); }
    if (lack.length) { lack.sort((a, b) => a[0] - b[0]); for (const [, i, j] of lack.slice(0, budget)) this.patches.set(i * 1e5 + j, this.sow(i, j)); this.short = lack.length > budget; }
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { const p = this.patches.get(i * 1e5 + j); if (!p?.length) continue; const d = Math.hypot((i + 0.5) * PATCH - x, (j + 0.5) * PATCH - y) - PATCH * 0.71 - 3; if (d >= far) continue;
      for (let k = 0; k < p.length && n <= most; k += FLOATS) { const reach = far * (KEEP + (1 - KEEP) * p[k + 6]) + 3, dx = p[k] - x, dz = p[k + 2] + y; if (dx * dx + dz * dz > reach * reach) continue; for (let e = 0; e < FLOATS; e++) A[n + e] = p[k + e]; n += FLOATS; } }
    const cacheLimit = Math.max(1200, Math.ceil((r + 6) * (r + 6) * Math.PI));
    if (this.patches.size > cacheLimit) for (const k of this.patches.keys()) { const i = Math.round(k / 1e5), j = k - i * 1e5; if (Math.hypot(i - ci, j - cj) > r + 4) this.patches.delete(k); }
    this.geo.instanceCount = n / FLOATS; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n); this.buf.needsUpdate = true;
  }
  /** How many are drawn. */ get count() { return this.geo.instanceCount; }
}
const NONE = new Float32Array(0);
/** The share of the way out to which every plant stands. From there on they grow fewer. */
const KEEP = 0.3;

/** Flat pictures standing up: each a list of corners along its middle line, from the root to the tip, with how wide it is there. `along`: pictures that grow from left to right. */
export function cards(list: { line: [number, number, number][]; side: [number, number, number]; card: readonly number[]; along?: boolean }[]): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], u: number[] = [], ix: number[] = []; for (const { line, side, card: [cx, cy, cw, ch], along } of list) { const b = p.length / 3; line.forEach((q, i) => { const t = i / (line.length - 1); for (const s of [-1, 1]) { p.push(q[0] + side[0] * s, q[1] + side[1] * s, q[2] + side[2] * s); n.push(q[0], 0.6, q[2]); if (along) u.push(cx + cw * (0.01 + 0.98 * t), cy + ch * (s * 0.485 + 0.5)); else u.push(cx + cw * (s * 0.485 + 0.5), cy + ch * (0.995 - 0.99 * t)); } if (i) { const k = b + i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}
/** A material for plants dealt out by Growth. `pick` is GLSL that sets `want`, from 0 to 1 how likely this one is to stand here, `size` in metres, how `high` it is for its width and `tint`, from `g` (green, dry, wood, brush), `green`, `straw`, `yard` and the plant's own `aHow`. `round` above 0: it wears the painted foliage of the trees and is lit as a round thing. */
export function growing(key: string, far: number, sway: number, pick: string, round = 0, head = ''): THREE.MeshStandardMaterial {
  const fresh = next(), fullNext = fresh && drawing.level === 'full';
  const base = air(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'growing-' + key + (fullNext ? '-next-full' : fresh ? '-next' : ''), (s) => {
    Object.assign(s.uniforms, uLand, { uCover, uHere, uTread }); if (head) Object.assign(s.uniforms, { uTurf, uTurfAt }); if (round) s.uniforms.uLeaf = { value: leafSheet() };
    const fadeStart = fullNext ? '0.68' : '0.78';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aAt, aHow; attribute vec2 aLean; varying vec3 vTint; varying float vUp, vBloom; varying vec2 vPic; uniform vec2 uHere; uniform vec3 uTread; uniform float uT;\n${GROWS}${head}`)
      // Lit like the ground they stand on, with a little of the way they lean themselves.
      .replace('#include <beginnormal_vertex>', 'float tc = cos(aAt.w), ts = sin(aAt.w); vec3 objectNormal = normalize(vec3(-aLean.x, 1.0, aLean.y) + ' + (round || 0.45).toFixed(2) + ' * vec3(normal.x * tc - normal.z * ts, 0.0, normal.x * ts + normal.z * tc));')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(0.0, -1e4, 0.0); vTint = vec3(0.0); vBloom = 0.0; vUp = position.y; vPic = uv; { float out1 = ${far.toFixed(1)} * mix(${KEEP.toFixed(2)}, 1.0, aHow.z), d = distance(aAt.xz, uHere), grown = 1.0 - smoothstep(out1 * ${fadeStart}, out1, d); if (grown > 0.0) {
        vec3 green, straw, tint = vec3(0.0); float yard, want = 0.0, size = 0.0, high = 1.0; vec4 g = grows(vec2(aAt.x, -aAt.z), aAt.y, 1.0 - inversesqrt(1.0 + dot(aLean, aLean)), green, straw, yard); ${pick}
        if (aHow.y < want) { vec3 q = vec3(position.x * tc - position.z * ts, position.y, position.x * ts + position.z * tc) * size * grown; q.y *= high; float up = position.y * position.y * high, ph = uT * 1.7 + aAt.x * 0.13 + aAt.z * 0.09; q.xz += up * size * ${sway.toFixed(3)} * vec2(sin(ph) + 0.6 * sin(ph * 2.7 + aAt.w), cos(ph * 0.8) * 0.7);
          vec2 off = aAt.xz + q.xz - uTread.xy; float near = 1.0 - smoothstep(uTread.z * 0.7, uTread.z, length(off)); q.y *= 1.0 - 0.85 * near; q.xz += normalize(off + 1e-4) * near * q.y * 0.6; q.y -= dot(q.xz, vec2(-aLean.x, aLean.y)); transformed = aAt.xyz + q - vec3(0.0, 0.03, 0.0); vTint = tint; } } }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vUp, vBloom; varying vec2 vPic;' + (round ? ' uniform sampler2D uLeaf;' : ''))
      .replace('#include <map_fragment>', round ? `vec4 pic = texture2D(uLeaf, vPic); if (pic.a < 0.5) discard; diffuseColor.rgb = vTint * (0.18 + 1.45 * pic.r) * mix(vec3(1.0), vec3(1.42, 1.22, 0.72), pic.g * 0.45) * mix(vec3(0.8, 0.5, 0.45), vec3(1.0), smoothstep(0.35, 0.65, pic.b)) * ${fresh ? 'mix(0.48, 1.16, smoothstep(0.0, 0.65, vUp))' : 'mix(0.55, 1.1, smoothstep(0.0, 0.6, vUp))'};` : '#include <map_fragment>')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.35; material.specularColorBlended *= 0.35; material.specularF90 = 0.10;')
      .replace('#include <emissivemap_fragment>', fresh
        ? 'totalEmissiveRadiance += diffuseColor.rgb * uSunC * vec3(1.06, 1.0, 0.40) * (0.13 * pow(max(dot(normalize(vWp - cameraPosition), uSun), 0.0), 2.6) + 0.020 * max(uSun.y, 0.0)) * smoothstep(0.0, 0.9, vUp) * smoothstep(0.0, 0.15, uSun.y);'
        : 'totalEmissiveRadiance += diffuseColor.rgb * uSunC * vec3(1.0, 1.0, 0.45) * 0.055 * vUp * pow(max(dot(normalize(vWp - cameraPosition), uSun), 0.0), 3.0) * smoothstep(0.0, 0.15, uSun.y);');
  }, 0.6);
  // Real blades, not pictures of them: dark at the root, and paler where the light comes through the tip.
  if (head) { const before = base.onBeforeCompile; base.onBeforeCompile = (s, r) => { before.call(base, s, r); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb = vTint * mix(0.42, 1.30, smoothstep(0.0, 0.9, vUp)) * mix(vec3(1.0), vec3(1.12, 1.08, 0.80), smoothstep(0.6, 1.0, vUp));'); }; return base; }
  if (round) return base; const m = plant(base), before = m.onBeforeCompile;
  // The picture says how light each blade is, the place what colour. Petals keep their own.
  const aoGrad = fresh ? 'mix(0.48, 1.24, smoothstep(0.0, 0.82, vUp))' : 'mix(0.70, 1.18, smoothstep(0.0, 0.8, vUp))';
  const tipTint = fullNext ? ' * mix(vec3(0.92, 0.99, 0.90), vec3(1.13, 1.06, 0.82), smoothstep(0.35, 0.95, vUp))' : '';
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('diffuseColor.rgb *= texture2D(uSfC, vSfU).rgb;', `vec3 pic = texture2D(uSfC, vSfU).rgb; float petal = max(smoothstep(0.42, 0.60, pic.b / (pic.g + 0.02)), smoothstep(1.02, 1.25, pic.r / (pic.g + 0.02))) * step(0.5, vSfU.x) * step(vSfU.y, 0.8); if (petal * (1.0 - vBloom) > 0.3) discard; diffuseColor.rgb = mix(vTint${tipTint} * (0.40 + 0.60 * dot(pic, vec3(0.3, 0.6, 0.1)) / 0.12) * ${aoGrad}, pic, petal);`); };
  return m;
}

/** Turf: five pictures to a tuft, spread about so that one tuft grows into the next. One in fifteen is in flower. */
export function grass(w: World, free: (x: number, y: number) => boolean): Growth {
  const full = drawing.level === 'full', fresh = next(), fullNext = full && fresh, s: Spread = fullNext ? { far: 90, dense: 2.8 } : full ? { far: 62, dense: 2.3 } : { far: 32, dense: 1.0 }, R = rng(31);
  const blades = Array.from({ length: full ? 5 : 3 }, (_, i) => { const a = i * 2.2 + R() * 0.6, t = i * 1.257 + 0.4, o = i ? 0.30 + 0.35 * R() : 0, c = Math.cos(a), z = Math.sin(a), x0 = Math.cos(t) * o, z0 = Math.sin(t) * o, k = 0.5 + 0.22 * R(), lean = 0.10 + 0.22 * R(), h = 0.72 + 0.34 * R(); return { line: [[x0, -0.06, z0], [x0 + z * lean, h, z0 - c * lean]] as [number, number, number][], side: [c * k, 0, z * k] as [number, number, number], card: i % 3 === 1 ? CARDS.flowers : CARDS.grass }; });
  // Lawns are cut short, and meadows and hay stand knee high. Wide for its height, so that it reads as turf and not as pincushions.
  const pick = fresh
    ? `vec3 ph2 = textureLod(uPhoto, vec2(aAt.x / (2.0 * uSize.x) + 0.5, 0.5 + aAt.z / (2.0 * uSize.y)), 0.0).rgb; float yard2 = max(yard, smoothstep(0.45, 0.85, aAt.y) * (1.0 - smoothstep(0.24, 0.34, 1.0 - inversesqrt(1.0 + dot(aLean, aLean)))) * max(smoothstep(0.001, 0.018, ph2.g - max(ph2.r, ph2.b)), lawnish(ph2, 0.08))); float hay = g.y / max(g.x + g.y, 1e-3), cut = smoothstep(0.15, 0.5, yard2 / max(g.x + g.y + yard2, 1e-3)), lawn = max(yard2, g.x); want = max(max(g.x + g.y, yard2), g.z * 0.15); if (lawn > 0.08) want = clamp(max(want, smoothstep(0.08, 0.34, lawn) * 0.96), 0.0, 1.0);${fullNext ? ' vec2 cl = textureLod(uNoise, aAt.xz / 7.5, 0.0).rg; float clumpH = mix(mix(0.76, 1.32, smoothstep(0.18, 0.84, cl.r)), mix(0.88, 1.14, cl.r), cut); vec3 clumpC = mix(vec3(0.86, 0.97, 0.84), vec3(1.13, 1.05, 0.82), cl.g * 0.68 + aHow.w * 0.32);' : ''} size = (0.62 + 0.45 * aHow.x) * mix(1.0, 1.18, cut); high = mix(0.30 + 0.42 * aHow.w, 0.42 + 0.5 * aHow.w, hay) * mix(1.0, 0.48, cut)${fullNext ? ' * clumpH' : ''}; tint = mix(green * (1.0 + 0.22 * cut), straw * 1.12, hay) * (0.88 + 0.3 * aHow.x)${fullNext ? ' * clumpC' : ''}; vBloom = step(aHow.y, 0.07 * (1.0 - hay * 0.8) * (1.0 - cut * 0.65) * step(0.5, textureLod(uNoise, aAt.xz / 23.0, 0.0).r));`
    : 'float hay = g.y / max(g.x + g.y, 1e-3), cut = smoothstep(0.15, 0.5, yard / max(g.x + g.y + yard, 1e-3)); want = max(max(g.x + g.y, yard), g.z * 0.15); size = 0.62 + 0.45 * aHow.x; high = mix(0.30 + 0.42 * aHow.w, 0.42 + 0.5 * aHow.w, hay) * mix(1.0, 0.24, cut); tint = mix(green * (1.0 + 0.3 * cut), straw * 1.12, hay) * (0.88 + 0.3 * aHow.x); vBloom = step(aHow.y, 0.07 * (1.0 - hay * 0.8) * (1.0 - cut * 0.6) * step(0.5, textureLod(uNoise, aAt.xz / 23.0, 0.0).r));';
  const m = growing('grass', s.far, 0.075, pick);
  return new Growth(w, free, cards(blades), m, s, 71);
}
