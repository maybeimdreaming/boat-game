// Trees: four species with trunks close by, one light crown shape far away, all sharing a material that breaks crowns into leaves.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { air } from './atmosphere.ts';
import { light } from '../level.ts';

type Blob4 = [number, number, number, number, number]; // x, y, z, radius, height ratio
const tag = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number, ny: number) => [number, number]) => { const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) a.set(f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)), i * 2); g.setAttribute('aL', new THREE.BufferAttribute(a, 2)); return g; };
function crown([x, y, z, r, ky]: Blob4, detail: number, seed: number, y0: number, y1: number): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, detail); ico.deleteAttribute('uv'); ico.deleteAttribute('normal'); const g = mergeVertices(ico), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = r * (1 + 0.22 * Math.sin(a * 5 + b * 7.3 + seed) * Math.cos(c * 6.1 - b * 3 + seed * 2)); p.setXYZ(i, x + a * k, y + (b < 0 ? b * 0.7 : b) * k * ky, z + c * k); }
  g.computeVertexNormals(); return tag(g, (_, q, __, ny) => [1, 0.46 + 0.30 * Math.max(0, Math.min(1, (q - y0) / (y1 - y0))) + 0.24 * Math.max(0, ny)]);
}
const limb = (a: [number, number, number], b: [number, number, number], r0: number, r1: number) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), 5, 1, true); g.deleteAttribute('uv'); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return tag(g, () => [0, 1]); };
const tree = (blobs: Blob4[], limbs: THREE.BufferGeometry[], detail: number) => { const y0 = Math.min(...blobs.map((b) => b[1] - b[3] * b[4])), y1 = Math.max(...blobs.map((b) => b[1] + b[3] * b[4])); return mergeGeometries([...blobs.map((b, i) => crown(b, detail, i * 2.7, y0, y1)), ...limbs].map((g) => (g.index ? g.toNonIndexed() : g))); };

/** Unit trees, 1 high. 0 Monterey cypress (flat, wind-shorn), 1 eucalyptus (tall, open), 2 broadleaf, 3 Monterey pine. */
export function species(low: boolean): THREE.BufferGeometry[] {
  const d = low ? 0 : 1; return [
    tree([[0.04, 0.74, 0, 0.42, 0.52], [-0.28, 0.58, 0.14, 0.32, 0.56], [0.36, 0.60, -0.12, 0.31, 0.54], [0.10, 0.50, 0.32, 0.28, 0.58], [-0.04, 0.52, -0.30, 0.29, 0.56]], [limb([0, -0.05, 0], [0.03, 0.42, 0], 0.050, 0.036), limb([0.03, 0.30, 0], [0.30, 0.56, -0.08], 0.030, 0.014)], d),
    tree([[0.02, 0.83, 0, 0.19, 0.92], [-0.13, 0.64, 0.08, 0.20, 0.98], [0.15, 0.59, -0.07, 0.20, 0.95], [0.0, 0.42, 0.10, 0.17, 0.95]], [limb([0, -0.05, 0], [0.01, 0.80, 0], 0.028, 0.012)], d),
    tree([[0, 0.63, 0, 0.40, 0.90], [-0.22, 0.47, 0.17, 0.29, 0.90], [0.24, 0.49, -0.14, 0.30, 0.90]], [limb([0, -0.05, 0], [0, 0.42, 0], 0.034, 0.026)], d),
    tree([[0, 0.86, 0, 0.19, 0.85], [0.05, 0.66, 0.05, 0.28, 0.70], [-0.10, 0.49, -0.05, 0.32, 0.62], [0.13, 0.36, -0.06, 0.30, 0.58]], [limb([0, -0.05, 0], [0.01, 0.84, 0], 0.036, 0.014)], d)];
}
/** The same for a warm coast. 0 palm, 1 banyan (broad, on many trunks), 2 sea grape (low and round), 3 mangrove (a thicket on stilts). */
export function warmSpecies(low: boolean): THREE.BufferGeometry[] {
  const d = low ? 0 : 1, stilts = Array.from({ length: 6 }, (_, i) => { const a = i * 1.05 + 0.3; return limb([Math.cos(a) * 0.34, -0.12, Math.sin(a) * 0.34], [Math.cos(a) * 0.06, 0.34, Math.sin(a) * 0.06], 0.014, 0.018); }); return [
    palmTree(),
    tree([[0, 0.72, 0, 0.36, 0.72], [-0.34, 0.62, 0.12, 0.32, 0.66], [0.36, 0.62, -0.10, 0.32, 0.66], [0.08, 0.60, 0.36, 0.30, 0.66], [-0.06, 0.60, -0.36, 0.30, 0.66]], [limb([0, -0.05, 0], [0, 0.55, 0], 0.075, 0.05), limb([0.16, -0.05, 0.10], [0.20, 0.52, 0.10], 0.022, 0.018), limb([-0.18, -0.05, -0.06], [-0.2, 0.52, -0.02], 0.024, 0.018)], d),
    tree([[0, 0.56, 0, 0.42, 0.95], [-0.24, 0.40, 0.18, 0.31, 0.95], [0.26, 0.42, -0.14, 0.31, 0.95]], [limb([0, -0.05, 0], [0, 0.36, 0], 0.036, 0.028)], d),
    tree([[0, 0.62, 0, 0.40, 0.85], [-0.28, 0.48, 0.16, 0.33, 0.85], [0.29, 0.50, -0.14, 0.33, 0.85], [0.02, 0.44, 0.30, 0.28, 0.85]], stilts, d)];
}
/** The light level's trees: a crown or two on a trunk, about fifty triangles. */
export const plainSpecies = (warm: boolean): THREE.BufferGeometry[] => { const t = (...b: Blob4[]) => tree(b, [limb([0, -0.05, 0], [0, 0.5, 0], 0.036, 0.024)], 0); return warm ? [palmTree(), t([0, 0.66, 0, 0.46, 0.66], [0.26, 0.60, 0.12, 0.34, 0.66]), t([0, 0.54, 0, 0.44, 0.95]), t([0, 0.56, 0, 0.44, 0.85])] : [t([0.05, 0.68, 0, 0.44, 0.56], [-0.24, 0.55, 0.1, 0.33, 0.56]), t([0.02, 0.78, 0, 0.21, 1], [-0.04, 0.52, 0.05, 0.22, 1]), t([0, 0.60, 0, 0.42, 0.90]), t([0, 0.80, 0, 0.24, 0.85], [0, 0.48, 0, 0.35, 0.75])]; };
export const farTree = () => tree([[0, 0.64, 0, 0.36, 0.95]], [], 1);
/** The same crown with a quarter of the triangles, for when a tree is a few pixels high. */
export const dotTree = () => tree([[0, 0.64, 0, 0.385, 0.95]], [], 0);
export function palmTree(): THREE.BufferGeometry {
  const parts = [limb([0, -0.03, 0], [0.012, 0.5, 0], 0.030, 0.022), limb([0.012, 0.5, 0], [0, 0.90, 0], 0.022, 0.020)], p: number[] = []; const N = light() ? 5 : 17;
  for (let i = 0; i < N * 2; i++) { const a = (i / N) * Math.PI * 2 + (i >= N ? 0.24 : 0), up = i >= N ? 0.15 + 0.05 * Math.sin(i * 2.3) : 0.035 + 0.05 * Math.sin(i * 1.7), L = i >= N ? 0.25 : 0.29, ca = Math.cos(a), sa = Math.sin(a); let q0: number[] | null = null; const K = light() ? 2 : 3; for (let k = 0; k <= K; k++) { const u = k / K, r = u * L, y = 0.90 + up * Math.sin(u * 2.2) - 0.20 * u * u, wd = (light() ? 0.075 : 0.036) * Math.sin(0.35 + u * 2.6), c = [r * ca - wd * sa, y - wd * 0.35, r * sa + wd * ca], d = [r * ca + wd * sa, y - wd * 0.35, r * sa - wd * ca], m = [r * ca, y + 0.012, r * sa], q = [...c, ...m, ...d]; if (q0) for (const o of [0, 3]) p.push(...q0.slice(o, o + 3), ...q.slice(o, o + 3), ...q0.slice(o + 3, o + 6), ...q0.slice(o + 3, o + 6), ...q.slice(o, o + 3), ...q.slice(o + 3, o + 6)); q0 = q; } }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); f.computeVertexNormals(); { const n = f.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); } { let q = 0; const mid = [0, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 0]; /* which corners lie on the rib, in the order they were laid */ parts.push(tag(f, (x, y, z) => [mid[q++ % 12] ? 2 : 3, 0.55 + 1.4 * Math.hypot(x, z) + (y - 0.8) * 0.6])); } return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

// Reuse the crown normal samples. Small veins and clusters of new growth appear as the camera nears the canopy.
const LEAVES = /* glsl */ `
        float shoots = smoothstep(0.43, 0.78, 0.52 * a.r + 0.48 * b.r) * smoothstep(0.54, 0.92, vL.y);
        float vein = by * smoothstep(0.46, 0.78, b.b) * smoothstep(0.45, 0.72, lf);
        vec3 tint = mix(vec3(0.89, 0.98, 1.05), vec3(1.50, 1.24, 0.77), shoots);
        diffuseColor.rgb *= mix(vec3(1.0), tint + vec3(0.28, 0.21, 0.09) * vein, k);`;

export function treeMaterial(far: boolean, low: boolean): THREE.MeshStandardMaterial {
  const close = !far && !low;
  return air(new THREE.MeshStandardMaterial({ roughness: 0.95, side: far ? THREE.FrontSide : THREE.DoubleSide }), 'tree' + far + low, (s) => {
    if (light()) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aL; varying vec2 vL; uniform vec4 uSee;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vL = aL; if (uSee.w > 0.0) { vec2 sa = uSee.xz - cameraPosition.xz, sv = instanceMatrix[3].xz - cameraPosition.xz; float st = clamp(dot(sv, sa) / max(dot(sa, sa), 1.0), 0.0, 1.0), wide = 0.4 * length(instanceMatrix[0].xyz); if (dot(sv, sa) < dot(sa, sa)) transformed *= smoothstep(wide, wide + 2.5, length(sv - sa * st)); }`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vL;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat leaf = step(0.5, vL.x); diffuseColor.rgb = leaf > 0.5 ? diffuseColor.rgb * vL.y * 1.55 * (0.55 + 0.95 * texture2D(uNoise, vWp.xz * 0.09 + vWp.y * 0.11).g) : vec3(0.25, 0.21, 0.17);'); return; }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aL; varying vec2 vL; varying float vR; uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vL = aL; vR = length(position.xz); { vec3 ip = instanceMatrix[3].xyz; float sway = position.y * position.y, ph = uT * 1.1 + ip.x * 0.05 + ip.z * 0.04; transformed.x += sway * 0.012 * (sin(ph) + 0.6 * sin(ph * 2.3 + position.z * 4.0)); transformed.z += sway * 0.010 * sin(ph * 1.3 + position.x * 3.0); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vL; varying float vR; uniform vec4 uSee;').replace('#include <color_fragment>', `#include <color_fragment>
      // A tree between the camera and the boat on land thins out to a screen of dots, and is gone where it matters most.
      if (uSee.w > 0.0) { vec3 sa = uSee.xyz - cameraPosition, sv = vWp - cameraPosition; float st = dot(sv, sa) / max(dot(sa, sa), 1.0); if (st < 0.97 && smoothstep(uSee.w * 0.55, uSee.w, length(sv - sa * max(st, 0.0))) <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard; }
      float leaf = step(0.5, vL.x); if (vL.x > 1.99) { float ac = vL.x - 2.0, u = (vR - ac * 0.045) * 46.0, fw = fwidth(u); if (fw < 0.9 ? ac > 0.13 && abs(fract(u) - 0.5) * 2.0 > 0.72 - ac * 0.30 : ac > 0.60) discard; diffuseColor.rgb *= 1.0 + 0.30 * smoothstep(0.16, 0.05, ac); } /* each frond is a rib with leaflets either side */
      vec3 bark = texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y * 0.2) * 0.4).rgb;
      diffuseColor.rgb = mix(mix(vec3(0.16, 0.125, 0.095), vec3(0.33, 0.29, 0.24), bark.g), diffuseColor.rgb * vL.y * 1.55 * (0.62 + 0.8 * texture2D(uNoise, vWp.xz * 0.11 + vWp.y * 0.07).g), leaf);`)
      // Leafy edges and broken-up shading close by; plain and cheap far away.
      .replace('#include <normal_fragment_begin>', far ? '#include <normal_fragment_begin>' : `#include <normal_fragment_begin>
      { float td = length(vWp - cameraPosition), k = smoothstep(1100.0, 300.0, td) * leaf * step(vL.x, 1.5); ${close ? `
      if (leaf < 0.5) {
        float groove = (1.0 - smoothstep(18.0, 75.0, td)) * smoothstep(0.36, 0.76, bark.b);
        diffuseColor.rgb *= 1.0 - 0.53 * groove;
      }` : ''}
      if (k > 0.0) { vec3 a = texture2D(uNoise, vWp.xy * 0.045 + vWp.z * 0.03).rgb, b = texture2D(uNoise, vWp.zy * 0.13 + vWp.x * 0.05).rgb; float by = smoothstep(80.0, 20.0, td); if (by > 0.0) { a = mix(a, texture2D(uNoise, vWp.xy * 0.31 + vWp.z * 0.23).rgb, by); b = mix(b, texture2D(uNoise, vWp.zy * 0.47 + vWp.x * 0.37).rgb, by); } /* single leaves, from the street */ float lf = a.g * 0.45 + b.g * 0.55; if (abs(dot(normal, normalize(vViewPosition))) < (lf - 0.24) * 1.45 * k) discard; normal = normalize(normal + (vec3(a.g, b.g, a.r) - 0.5) * 1.7 * k); diffuseColor.rgb *= mix(1.0, 0.48 + 1.0 * smoothstep(0.32, 0.68, lf), k);${close ? LEAVES : ''}
      } }`)
      // Sunlight glowing through the leaves.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += leaf * diffuseColor.rgb * uSunC * vec3(0.9, 1.0, 0.35) * 0.035 * pow(max(dot(normalize(vWp - cameraPosition), uSun), 0.0), 3.0) * smoothstep(0.0, 0.15, uSun.y);');
  }, 3);
}
