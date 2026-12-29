// Everybody out in the streets, drawn in two shapes: the modelled body of human.ts close by, and a plainer one with the
// same clothes and the same walk further off. Each is one draw, however many people there are.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chance } from '../../sim/city.ts';
import { drawing } from '../level.ts';
import { WALK_GLSL } from '../walkers.ts';
import type { Walker } from '../walkers.ts';
import { air } from './atmosphere.ts';
import { CLOTHES_FRAGMENT, CLOTHES_HEAD, CLOTHES_VERTEX, Wardrobe } from './clothes.ts';
import { contacts } from './contact.ts';
import { inView } from './inview.ts';
import { HEAD_Y, collar, faceFrom, headField, lookout, outward, piece, sculpt } from './human.ts';
import type { Piece } from './human.ts';
import { limb, surf } from './shapes.ts';
import type { P3 } from './shapes.ts';

/** What a corner belongs to (aP.x). aP.y is how much it goes with the arm, and aP.z which haircut it is for, or -1. */
const P = { skin: 0, top: 1, legs: 2, hair: 3, shoe: 4, phone: 5, head: 6 } as const;
/** Metres between corners close by, and how far off the plainer shape takes over. */
const NEAR = { full: { body: 0.042, small: 0.034, to: 24 }, balanced: { body: 0.055, small: 0.044, to: 11 }, light: { body: 0.06, small: 0.05, to: 0 } };
const frame = { build: 0.95, curve: 0.5 }, TAU = Math.PI * 2;

/** One body with every haircut on it; the shader puts away those that aren't wanted. `close` is the modelled one. */
export function pedestrian(close: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], N = NEAR[drawing.level], put = (g: THREE.BufferGeometry, part: number, arm: (i: number) => number = () => 0, cut = -1) => { const q = g.clone(), n = q.attributes.position.count; q.deleteAttribute('uv'); const t = new Float32Array(n * 3); for (let i = 0; i < n; i++) t.set([part, arm(i), cut], i * 3); q.setAttribute('aP', new THREE.BufferAttribute(t, 3)); parts.push(q); };
  const q = faceFrom(3, 0.5), field = headField(q), reach = (dx: number, dy: number, dz: number) => outward(field, dx, dy, dz), at = (dx: number, dy: number, dz: number, more = 0): P3 => { const t = reach(dx, dy, dz) + more; return [dx * t, dy * t - 0.008 + HEAD_Y, dz * t - 0.006]; };
  const nu = close ? (drawing.level === 'full' ? 22 : 16) : 7, nv = close ? (drawing.level === 'full' ? 26 : 18) : 8, grid = (a: number, b: number, f: (u: number, v: number) => P3, flip = true) => { const pos: number[] = [], ix: number[] = []; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) pos.push(...f(i / a, j / b)); for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const c = i * (b + 1) + j, d = c + b + 1; if (flip) ix.push(c, c + 1, d, c + 1, d + 1, d); else ix.push(c, d, c + 1, c + 1, d, d + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  put(grid(nu, nv, (u, v) => { const [x, y, z] = lookout(u, v); return at(x, y, z); }), P.head);
  // Short, long, under a cap, and tied up.
  const hu = close ? 7 : 4, hv = close ? 16 : 8; for (const cut of [0, 1, 2, 3]) put(grid(cut === 1 ? hu + 3 : hu, hv, (u, v) => {
    const a = (v * 2 - 1) * Math.PI, k = Math.abs(a), long = cut === 1, w = long ? Math.min(1, u / 0.6) : u, smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); }, top = cut === 2 ? 1.02 : 0.80, end = top + (1.56 - top) * smooth((k - 0.95) / 0.42) + 0.44 * smooth((k - 1.75) / 0.5), t = w * end, thick = (cut === 2 ? 0.014 : cut === 0 ? 0.017 : 0.011) * Math.sin(Math.min(1, (1 - w) * 4 + 0.12) * 1.57) + (cut === 0 ? 0.006 * Math.exp(-(((t - 0.6) / 0.3) ** 2)) : 0), p = at(Math.sin(a) * Math.sin(t), Math.cos(t), -Math.cos(a) * Math.sin(t), thick);
    if (long && u > 0.6) { const d = (u - 0.6) / 0.4, h = smooth((k - 1.0) / 0.4); p[1] -= 0.22 * d * h; p[2] += 0.035 * d * h * Math.max(0, -Math.cos(a)); } return p; }), P.hair, undefined, cut);
  put(grid(2, close ? 10 : 5, (u, v) => { const a = (v - 0.5) * 2.3, r = 0.094 + 0.062 * u * Math.cos(a * 0.62); return [Math.sin(a) * r * 0.86, HEAD_Y + 0.052 - 0.016 * u - 0.012 * (1 - Math.cos(a)), -Math.cos(a) * r]; }), P.hair, undefined, 2); put(new THREE.SphereGeometry(0.036, close ? 8 : 5, close ? 6 : 4).translate(0, HEAD_Y + 0.07, 0.108), P.hair, undefined, 3);
  if (close) {
    const s = (p: Piece, step: number, part: number) => { const m = sculpt(p, frame, step), arms = p === 'long' || p === 'arms'; put(piece(m), part, arms ? (i) => m.arm[2 * i] : undefined); }; s('long', N.body, P.top); s('legs', N.body, P.legs); s('neck', N.small, P.skin); s('shoe', N.small, P.shoe); const e = collar('long', frame); put(surf(12, 5, (u, v) => { const [x, y, z] = e(u * TAU), a = v * TAU; return [x + Math.cos(u * TAU) * Math.cos(a) * 0.010, y + Math.sin(a) * 0.014, z + Math.sin(u * TAU) * Math.cos(a) * 0.010]; }), P.top);
    for (const o of [-1, 1]) { const x = o * 0.214; for (const g of [limb([[x, 0.955, -0.004], [x, 0.90, -0.008], [x, 0.85, -0.012], [x - o * 0.004, 0.79, -0.016], [x - o * 0.012, 0.74, -0.016], [x - o * 0.022, 0.70, -0.014]], [0.024, 0.0255, 0.030, 0.033, 0.029, 0.016], 0.72, 8, 7).translate(-x, 0, 0.012).rotateY(Math.PI / 2).translate(x, 0, -0.012), limb([[x, 0.85, -0.030], [x - o * 0.008, 0.82, -0.050], [x - o * 0.014, 0.785, -0.056]], [0.013, 0.011, 0.007], 1, 4, 5)]) put(g, P.skin, () => o); }
  } else {
    // Rings from the hem up, from the hip down and along each arm.
    const tube = (rows: [x: number, y: number, z: number, rx: number, rz: number][], n: number) => grid(rows.length - 1, n, (u, v) => { const [x, y, z, rx, rz] = rows[Math.round(u * (rows.length - 1))], a = v * TAU; return [x + Math.cos(a) * rx, y, z + Math.sin(a) * rz]; }, rows[0][1] > rows[rows.length - 1][1]);
    put(tube([[0, 1.50, 0.01, 0.052, 0.056], [0, 1.455, 0.006, 0.138, 0.070], [0, 1.38, 0.004, 0.182, 0.098], [0, 1.24, 0.002, 0.160, 0.116], [0, 1.02, 0.002, 0.152, 0.112], [0, 0.88, 0.004, 0.166, 0.118]], 8), P.top); put(tube([[0, 1.57, 0, 0.05, 0.05], [0, 1.44, 0.012, 0.055, 0.055]], 5), P.skin); put(tube([[0, 0.96, 0.004, 0.148, 0.108], [0, 0.86, 0.006, 0.152, 0.112], [0, 0.80, 0.006, 0.06, 0.09]], 7), P.legs);
    for (const o of [-1, 1]) { put(tube([[o * 0.080, 0.88, 0.004, 0.078, 0.092], [o * 0.090, 0.68, 0, 0.070, 0.074], [o * 0.094, 0.47, -0.002, 0.058, 0.062], [o * 0.098, 0.28, 0.010, 0.056, 0.060], [o * 0.100, 0.055, 0.010, 0.052, 0.056]], 5), P.legs); put(tube([[o * 0.150, 1.450, 0.003, 0.030, 0.045], [o * 0.180, 1.395, 0.003, 0.055, 0.056], [o * 0.197, 1.25, 0.003, 0.050, 0.052], [o * 0.208, 1.13, 0.004, 0.044, 0.046], [o * 0.214, 0.88, -0.008, 0.034, 0.036]], 5), P.top, () => o); put(new THREE.SphereGeometry(1, 5, 4).scale(0.022, 0.085, 0.040).translate(o * 0.210, 0.80, -0.014), P.skin, () => o); put(new THREE.SphereGeometry(1, 6, 4).scale(0.043, 0.050, 0.130).translate(o * 0.102, 0.046, -0.050), P.shoe); }
  }
  put(new THREE.BoxGeometry(0.070, 0.145, 0.009).translate(-0.196, 0.755, -0.036), P.phone, () => -1);
  // Modelled facing -Z, but the streets have people facing +Z.
  const g = mergeGeometries(parts.map((p) => (p.index ? p : p)))!.rotateY(Math.PI), t = g.attributes.aP; for (let i = 0; i < t.count; i++) t.setY(i, -t.getY(i)); return g;
}

export function crowdMaterial() {
  return air(new THREE.MeshStandardMaterial(), 'crowd', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aP, aS; varying vec3 vB; float ch(float n) { return fract(sin(n * 12.9898) * 43758.5453); }\n${CLOTHES_HEAD}\n${WALK_GLSL}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${CLOTHES_VERTEX}\nvec3 walkAt, walkN; walk(dressed, objectNormal, aP.x, aP.y, aS, walkAt, walkN); objectNormal = walkN; vB = position;`).replace('#include <begin_vertex>', 'vec3 transformed = walkAt;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB, vC, vC2; flat varying vec3 vSkin; flat varying vec4 vCut; float ch2(float n) { return fract(sin(n * 12.9898) * 43758.5453); }').replace('#include <color_fragment>', CLOTHES_FRAGMENT).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gloss;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float nl = dot(inverseTransformDirection(normal, viewMatrix), uKey), f = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); if (skin_ > 0.5) reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * sunK * vec3(0.030, 0.008, 0.004) * smoothstep(-0.38, 0.05, nl) * (1.0 - smoothstep(0.05, 0.75, nl)); else reflectedLight.indirectDiffuse += 0.45 * f * f * f * (diffuseColor.rgb * 0.8 + 0.012) * uAmb; }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.32) * 0.20 + uNight * screen_ * vec3(0.35, 0.55, 0.9);');
  });
}

/** How tall somebody is, 1 being ordinary, from their number. */
export const sizeOf = (look: number): number => 0.92 + 0.14 * chance(Math.floor(look * 1e6), 1);

interface Half { mesh: THREE.InstancedMesh; look: THREE.InstancedBufferAttribute; dress: THREE.InstancedBufferAttribute }
export class Crowd {
  readonly group = new THREE.Group(); private halves: Half[]; private under: THREE.InstancedMesh; private wardrobe: Wardrobe; private to = NEAR[drawing.level].to; private rise: (x: number, y: number) => number;
  /** `rise` is how much higher the drawn pavement is than the ground, and `further` how many times as far off the modelled shape is kept, where people are few. */
  constructor(most: number, rise: (x: number, y: number) => number, further = 1) { this.to *= further;
    this.rise = rise; this.wardrobe = new Wardrobe(most); const m = crowdMaterial(), dyn = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.halves = [true, false].map((close) => { const g = pedestrian(close), look = dyn(3), dress = dyn(1); g.setAttribute('aS', look); g.setAttribute('aDress', dress); const mesh = new THREE.InstancedMesh(g, m, most); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; this.group.add(mesh); return { mesh, look, dress }; });
    this.under = contacts(most, [0.20, 0.19, 1.6], dyn(16), true); this.group.add(this.under);
  }
  update(list: readonly Pick<Walker, 'x' | 'y' | 'z' | 'a' | 'look' | 'gait' | 'fright' | 'pose'>[], x: number, y: number, lift: number) {
    this.wardrobe.update(list); for (const h of this.halves) h.mesh.count = 0; this.under.count = 0;
    list.forEach((p, n) => {
      if (!inView(p.x, p.y, 4)) return;
      const h = this.halves[Math.hypot(p.x - x, p.y - y) < this.to ? 0 : 1], i = h.mesh.count++, k = sizeOf(p.look), s = Math.sin(p.a) * k, c = Math.cos(p.a) * k, m = [-c, 0, -s, 0, 0, k, 0, 0, s, 0, -c, 0, p.x, p.z + lift + this.rise(p.x, p.y), -p.y, 1];
      (h.mesh.instanceMatrix.array as Float32Array).set(m, i * 16); (this.under.instanceMatrix.array as Float32Array).set(m, this.under.count++ * 16); h.look.setXYZ(i, p.look, p.gait / k, p.pose ?? p.fright); h.dress.setX(i, this.wardrobe.style.getX(n));
    });
    for (const h of this.halves) { h.mesh.visible = h.mesh.count > 0; h.mesh.instanceMatrix.needsUpdate = h.look.needsUpdate = h.dress.needsUpdate = true; } this.under.visible = this.under.count > 0; this.under.instanceMatrix.needsUpdate = true;
  }
}
