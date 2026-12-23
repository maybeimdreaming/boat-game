// Trees: four species with trunks close by, one light crown shape far away, all sharing a material that breaks crowns into leaves.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { air } from './atmosphere.ts';

type Blob4 = [number, number, number, number, number]; // x, y, z, radius, height ratio
const tag = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number, ny: number) => [number, number]) => { const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) a.set(f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)), i * 2); g.setAttribute('aL', new THREE.BufferAttribute(a, 2)); return g; };
function crown([x, y, z, r, ky]: Blob4, detail: number, seed: number, y0: number, y1: number): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, detail); ico.deleteAttribute('uv'); ico.deleteAttribute('normal'); const g = mergeVertices(ico), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = r * (1 + 0.22 * Math.sin(a * 5 + b * 7.3 + seed) * Math.cos(c * 6.1 - b * 3 + seed * 2)); p.setXYZ(i, x + a * k, y + (b < 0 ? b * 0.7 : b) * k * ky, z + c * k); }
  g.computeVertexNormals(); return tag(g, (_, q, __, ny) => [1, 0.34 + 0.38 * Math.max(0, Math.min(1, (q - y0) / (y1 - y0))) + 0.28 * Math.max(0, ny)]);
}
const limb = (a: [number, number, number], b: [number, number, number], r0: number, r1: number) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), 5, 1, true); g.deleteAttribute('uv'); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return tag(g, () => [0, 1]); };
const tree = (blobs: Blob4[], limbs: THREE.BufferGeometry[], detail: number) => { const y0 = Math.min(...blobs.map((b) => b[1] - b[3] * b[4])), y1 = Math.max(...blobs.map((b) => b[1] + b[3] * b[4])); return mergeGeometries([...blobs.map((b, i) => crown(b, detail, i * 2.7, y0, y1)), ...limbs].map((g) => (g.index ? g.toNonIndexed() : g))); };

/** Unit trees, 1 high. 0 Monterey cypress (flat, wind-shorn), 1 eucalyptus (tall, open), 2 broadleaf, 3 Monterey pine. */
export function species(low: boolean): THREE.BufferGeometry[] {
  const d = low ? 0 : 1; return [
    tree([[0.05, 0.80, 0, 0.36, 0.42], [-0.26, 0.66, 0.12, 0.27, 0.42], [0.34, 0.68, -0.10, 0.27, 0.40], [0.08, 0.60, 0.30, 0.22, 0.42]], [limb([0, -0.05, 0], [0.03, 0.42, 0], 0.050, 0.036), limb([0.03, 0.40, 0], [0.30, 0.66, -0.08], 0.030, 0.014), limb([0.02, 0.36, 0], [-0.24, 0.64, 0.10], 0.028, 0.012)], d),
    tree([[0.02, 0.86, 0, 0.17, 0.80], [-0.13, 0.68, 0.07, 0.16, 0.85], [0.15, 0.62, -0.06, 0.17, 0.80], [0.0, 0.47, 0.12, 0.13, 0.8]], [limb([0, -0.05, 0], [0.01, 0.80, 0], 0.030, 0.012), limb([0, 0.38, 0], [0.14, 0.60, -0.05], 0.014, 0.008)], d),
    tree([[0, 0.66, 0, 0.36, 0.86], [-0.20, 0.52, 0.16, 0.25, 0.85], [0.22, 0.54, -0.13, 0.26, 0.85]], [limb([0, -0.05, 0], [0, 0.42, 0], 0.036, 0.026)], d),
    tree([[0, 0.88, 0, 0.17, 0.75], [0.07, 0.68, 0.06, 0.26, 0.58], [-0.13, 0.55, -0.05, 0.27, 0.52], [0.15, 0.45, -0.10, 0.24, 0.5]], [limb([0, -0.05, 0], [0.01, 0.84, 0], 0.040, 0.014)], d)];
}
export const farTree = () => tree([[0, 0.64, 0, 0.36, 0.95]], [], 1);
export function palmTree(): THREE.BufferGeometry {
  const parts = [limb([0, -0.03, 0], [0.012, 0.5, 0], 0.030, 0.022), limb([0.012, 0.5, 0], [0, 0.90, 0], 0.022, 0.020)], p: number[] = []; const N = 13;
  for (let i = 0; i < N * 2; i++) { const a = (i / N) * Math.PI * 2 + (i >= N ? 0.24 : 0), up = i >= N ? 0.11 : 0.02, L = i >= N ? 0.25 : 0.29, ca = Math.cos(a), sa = Math.sin(a); let q0: number[] | null = null; for (let k = 0; k <= 3; k++) { const u = k / 3, r = u * L, y = 0.90 + up * Math.sin(u * 2.2) - 0.20 * u * u, wd = 0.034 * Math.sin(0.35 + u * 2.6), c = [r * ca - wd * sa, y - wd * 0.35, r * sa + wd * ca], d = [r * ca + wd * sa, y - wd * 0.35, r * sa - wd * ca], m = [r * ca, y + 0.012, r * sa], q = [...c, ...m, ...d]; if (q0) for (const o of [0, 3]) p.push(...q0.slice(o, o + 3), ...q.slice(o, o + 3), ...q0.slice(o + 3, o + 6), ...q0.slice(o + 3, o + 6), ...q.slice(o, o + 3), ...q.slice(o + 3, o + 6)); q0 = q; } }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); f.computeVertexNormals(); { const n = f.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); } parts.push(tag(f, (x, y, z) => [2, 0.55 + 1.4 * Math.hypot(x, z) + (y - 0.8) * 0.6])); return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

export function treeMaterial(far: boolean, low: boolean): THREE.MeshStandardMaterial {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.95, side: far ? THREE.FrontSide : THREE.DoubleSide }), 'tree' + far + low, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aL; varying vec2 vL; uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vL = aL; { vec3 ip = instanceMatrix[3].xyz; float sway = position.y * position.y, ph = uT * 1.1 + ip.x * 0.05 + ip.z * 0.04; transformed.x += sway * 0.012 * (sin(ph) + 0.6 * sin(ph * 2.3 + position.z * 4.0)); transformed.z += sway * 0.010 * sin(ph * 1.3 + position.x * 3.0); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vL;').replace('#include <color_fragment>', `#include <color_fragment>
      float leaf = step(0.5, vL.x); diffuseColor.rgb = mix(mix(vec3(0.16, 0.125, 0.095), vec3(0.33, 0.29, 0.24), texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y * 0.2) * 0.4).g), diffuseColor.rgb * vL.y * 1.55 * (0.62 + 0.8 * texture2D(uNoise, vWp.xz * 0.11 + vWp.y * 0.07).g), leaf);`)
      // Leafy edges and broken-up shading close by; plain and cheap far away.
      .replace('#include <normal_fragment_begin>', far ? '#include <normal_fragment_begin>' : `#include <normal_fragment_begin>
      { float td = length(vWp - cameraPosition), k = smoothstep(1100.0, 300.0, td) * leaf * step(vL.x, 1.5); if (k > 0.0) { vec3 a = texture2D(uNoise, vWp.xy * 0.045 + vWp.z * 0.03).rgb, b = texture2D(uNoise, vWp.zy * 0.13 + vWp.x * 0.05).rgb; float lf = a.g * 0.45 + b.g * 0.55; if (abs(dot(normal, normalize(vViewPosition))) < (lf - 0.24) * 1.45 * k) discard; normal = normalize(normal + (vec3(a.g, b.g, a.r) - 0.5) * 2.4 * k); diffuseColor.rgb *= mix(1.0, 0.42 + 1.2 * smoothstep(0.32, 0.68, lf), k); } }`)
      // Sunlight glowing through the leaves.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += leaf * diffuseColor.rgb * uSunC * vec3(0.9, 1.0, 0.35) * 0.07 * pow(max(dot(normalize(vWp - cameraPosition), uSun), 0.0), 3.0) * smoothstep(0.0, 0.15, uSun.y);');
  });
}
