// Boulders split along flat faces, worn round at the edges, sunk into the ground they lie on; and outcrops of the same rock on the steepest hillsides.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing } from '../level.ts';
import { air } from './atmosphere.ts';
import { dress } from './surfaces.ts';

/** A rock about 1 in radius: a ball cut by a dozen planes, then roughened. */
export function rockShape(seed: number, detail = drawing.level === 'full' ? 2 : 1): THREE.BufferGeometry {
  const R = rng(seed), cuts = Array.from({ length: 13 }, () => { const u = R() * 2 - 1, a = R() * 6.283, k = Math.sqrt(1 - u * u); return [k * Math.cos(a), u * 0.9, k * Math.sin(a), 0.62 + R() * 0.26]; });
  const ico = new THREE.IcosahedronGeometry(1, detail); ico.deleteAttribute('uv'); ico.deleteAttribute('normal'); const g = mergeVertices(ico), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let r = 1.05; for (const [a, b, c, d] of cuts) { const q = a * x + b * y + c * z; if (q > 0.05) r = Math.min(r, d / q); }
    r *= 1 + 0.035 * Math.sin(x * 9 + seed) * Math.cos(z * 8 - y * 7) + 0.02 * Math.sin(y * 17 + x * 13 + seed * 2); p.setXYZ(i, x * r, y * r, z * r);
  }
  g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

/** Bare rock with lichen on it, wet and weedy at the waterline. */
export function rockMaterial(): THREE.MeshStandardMaterial {
  const m = air(new THREE.MeshStandardMaterial({ roughness: 0.92 }), 'rocks', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float bm = texture2D(uNoise, vWp.xz * 0.013).r, bn = texture2D(uNoise, vWp.xz * 0.11 + vWp.y * 0.07).g; diffuseColor.rgb = mix(vec3(0.120, 0.104, 0.084), vec3(0.270, 0.228, 0.172), clamp(bm * 0.8 + bn * 0.5 - 0.1, 0.0, 1.0)) * mix(1.0, 1.45, smoothstep(3.0, 9.0, vWp.y));')
      .replace('#include <lights_physical_fragment>', `{ float tide = vWp.y + bn * 0.7 - 0.35, wet = 1.0 - smoothstep(0.05, 0.60, tide), face = inverseTransformDirection(normal, viewMatrix).y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.088, 0.034), smoothstep(0.55, 0.9, face) * smoothstep(0.48, 0.62, bn) * 0.7 * step(1.6, vWp.y)); // moss on top
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.36, 0.44, 0.28), wet); roughnessFactor = mix(roughnessFactor, 0.35, wet * wet); diffuseColor.rgb *= 0.70 + 0.30 * smoothstep(-0.7, 0.1, face); }
#include <lights_physical_fragment>`);
  });
  return dress(m, 'lichen', { tint: 0.8, size: 1.6 });
}

/** Takes the places of the shore's boulders and beds them in: turned every way, no two alike in height, and deeper the bigger they are. */
export function bed(a: number[], seed: number): Float32Array {
  const R = rng(seed), o = new Float32Array(a.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), k = new THREE.Vector3();
  for (let i = 0; i < a.length; i += 16) { const s = Math.hypot(a[i], a[i + 2]), h = Math.abs(a[i + 5]); at.set(a[i + 12], a[i + 13] - h * 0.22, a[i + 14]); m.compose(at, q.setFromEuler(e.set((R() - 0.5) * 0.7, R() * 6.283, (R() - 0.5) * 0.7)), k.set(s, h * 1.15, Math.hypot(a[i + 8], a[i + 10]))).toArray(o, i); }
  return o;
}

/** Outcrops: ledges and blocks that stand out of hillsides too steep to drive on, so the outline of a cliff is broken and it has something to throw a shadow. */
export function outcrops(w: World, wild: (x: number, y: number) => boolean, dens: number, cell = 900): { x: number; y: number; make: () => Float32Array }[] {
  const nx = Math.ceil((2 * w.halfX) / cell), by = new Map<number, number[]>(), W = w.w, z = w.z;
  for (let r = 2; r < w.h - 2; r += 2) for (let c = 2; c < W - 2; c += 2) { const i = r * W + c; if (z[i] < 45) continue; const gx = (z[i + 1] - z[i - 1]) / (20 * w.dx), gy = (z[i - W] - z[i + W]) / (20 * w.dy); if (gx * gx + gy * gy < STEEP * STEEP) continue; const x = w.cx(c), y = w.cy(r); if (!wild(x, y)) continue; const k = Math.floor((y + w.halfY) / cell) * nx + Math.floor((x + w.halfX) / cell), l = by.get(k); if (l) l.push(x, y, gx, gy); else by.set(k, [x, y, gx, gy]); }
  const make = (l: number[], seed: number) => {
    const R = rng(seed), out: number[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), k = new THREE.Vector3(), most = Math.round(900 * dens), n = l.length / 4, chance = Math.min(0.30 * dens, most / (n * 2.5));
    for (let i = 0; i < l.length && out.length < most * 16; i += 4) { if (R() > chance) continue; const [x0, y0, gx, gy] = l.slice(i, i + 4), g = Math.hypot(gx, gy), tilt = new THREE.Quaternion(), lean = new THREE.Vector3(), along = Math.atan2(-gx, gy), big = 1.1 + 3.2 * R() * R();
      // One large block and a few that broke off it, lying along the face and leaning into it.
      for (let j = 1 + Math.floor(R() * 4); j > 0; j--) { const s = j === 1 ? big : big * (0.22 + 0.4 * R()), d = j === 1 ? 0 : big * (0.8 + R() * 1.4), t = R() * 6.283, x = x0 + (R() - 0.5) * 9 + Math.cos(t) * d, y = y0 + (R() - 0.5) * 9 + Math.sin(t) * d, h = w.height(x, y); if (h < 3) continue; const f = (s * 0.12) / Math.hypot(1, g); at.set(x + gx * f, h - f, -(y + gy * f));
        m.compose(at, q.setFromEuler(e.set((R() - 0.5) * 0.5, along + (R() - 0.5) * 0.7, (R() - 0.5) * 0.5, 'YXZ')).premultiply(tilt.setFromUnitVectors(UP, lean.set(-gx, 1.6, gy).normalize())), k.set(s * (1.1 + R() * 0.9), s * (0.55 + R() * 0.45), s * (0.75 + R() * 0.4))); out.push(...m.elements); } }
    return new Float32Array(out);
  };
  return [...by].map(([k, l]) => ({ x: ((k % nx) + 0.5) * cell - w.halfX, y: (Math.floor(k / nx) + 0.5) * cell - w.halfY, make: () => make(l, k + 1) }));
}
const UP = new THREE.Vector3(0, 1, 0);
/** Metres up for each metre along, from which outcrops stand: about 37 degrees. */
export const STEEP = 0.75;
