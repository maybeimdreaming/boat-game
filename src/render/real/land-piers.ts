// What piers, decks, quays and boulders are made of, and the painted photo of the ground that they pick their colour from.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { next } from '../look.ts';
import { light } from '../level.ts';
import { standing } from './timber.ts';

export const uLand = { uPhoto: { value: null as THREE.Texture | null }, uSize: { value: new THREE.Vector2() } };

/** Pale concrete, streaked and stained near the water. */
export function concrete() {
  // Cast in lifts, with rain stains running down from every ledge and salt in the pores.
  if (next() && !light()) return standing('castwall', { size: 1.7 }, { roughness: 0.92 }, `{ float cn = texture2D(uNoise, vec2((vWp.x + vWp.z) / 4.3, vWp.y / 27.0)).g, cm = texture2D(uNoise, vWp.xz / 61.0 + vWp.y / 40.0).r, wall = 1.0 - abs(N.y); diffuseColor.rgb *= (0.92 + 0.30 * cm) * mix(1.0, 0.60 + 0.62 * cn, wall * 0.85); diffuseColor.rgb *= mix(vec3(1.0), vec3(1.02, 0.86, 0.70), smoothstep(0.62, 0.80, cn) * wall * 0.7); diffuseColor.rgb *= mix(1.0, 0.70, max(-N.y, 0.0)); if (N.y > 0.7) diffuseColor.rgb *= 0.80 + 0.25 * cn; totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.70, 0.42) * 0.08; }`, 'cast');
  return air(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'concrete', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float cn = texture2D(uNoise, vec2((vWp.x + vWp.z) / 5.0, vWp.y / 21.0)).g, cm = texture2D(uNoise, vWp.xz / 53.0).r; diffuseColor.rgb = mix(vec3(0.44, 0.43, 0.40), vec3(0.60, 0.585, 0.55), cm) * (0.72 + 0.45 * cn); diffuseColor.rgb = mix(vec3(0.060, 0.075, 0.050), diffuseColor.rgb, smoothstep(0.2, 1.3, vWp.y + (cn - 0.5) * 0.8));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.70, 0.42) * 0.10;'); });
}
export function boulderMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'boulder', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float bn = texture2D(uNoise, vWp.xz * 0.21 + vWp.y * 0.13).g, bm = texture2D(uNoise, vWp.xz * 0.013).r; diffuseColor.rgb = mix(vec3(0.13, 0.115, 0.098), vec3(0.32, 0.285, 0.235), bm * 0.7 + bn * 0.4) * (0.55 + 0.8 * bn); diffuseColor.rgb = mix(vec3(0.035, 0.042, 0.026), diffuseColor.rgb, smoothstep(0.15, 0.95, vWp.y + bn * 0.6 - 0.3));'); });
}
export function pierMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.92 }), 'pier', (s) => { Object.assign(s.uniforms, uLand); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFn = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uPhoto; uniform vec2 uSize; varying vec3 vFn;').replace('#include <map_fragment>', `
      vec2 gp = vec2(vWp.x, -vWp.z); vec3 fn = normalize(vFn); float up = step(0.6, abs(fn.y)); vec3 ph = texture2D(uPhoto, vec2(gp.x / (2.0 * uSize.x) + 0.5, 0.5 - gp.y / (2.0 * uSize.y))).rgb; float n = texture2D(uNoise, gp / 9.0).g, pl = smoothstep(0.05, 0.12, abs(fract((gp.x + gp.y) * 1.4) - 0.5)); 
      float pd = length(vWp - cameraPosition), dn = exp(-pd / 80.0), wd = texture2D(uNoise, vec2((gp.x + gp.y) * 0.9, (gp.x - gp.y) * 0.045)).g; vec3 deck = mix(vec3(0.42, 0.355, 0.285) * (0.7 + 0.6 * wd), ph * vec3(1.05, 0.98, 0.9), 0.38) * (0.8 + 0.4 * n) * mix(1.0, 0.62 + 0.38 * pl, dn); float along = dot(gp, normalize(vec2(-fn.x, fn.z) + 1e-4).yx); float pile = smoothstep(0.35, 0.25, abs(fract(along / 3.0) - 0.5)); vec3 sideC = mix(vec3(0.05, 0.046, 0.042), vec3(0.20, 0.165, 0.13), max(pile * 0.7, step(1.35, vWp.y))) * (0.7 + 0.6 * n) * mix(1.0, 0.7 + 0.3 * smoothstep(0.03, 0.1, abs(fract(vWp.y * 2.6) - 0.5)), dn); sideC = mix(vec3(0.045, 0.055, 0.04), sideC, smoothstep(0.1, 1.2, vWp.y)); diffuseColor.rgb = mix(sideC, deck, up);`); });
}

/** A bounding sphere from the instance positions alone, which is far quicker than three's own. */
export function bounded(im: THREE.InstancedMesh, pad = 12): THREE.InstancedMesh { const a = im.instanceMatrix.array, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 12; i < a.length; i += 16) for (let k = 0; k < 3; k++) { const v = a[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } im.boundingSphere = new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + pad); im.matrixAutoUpdate = false; return im; }
