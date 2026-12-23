// The waterfront roads you see from a boat - the Embarcadero, Marina Boulevard and Bridgeway - with traffic that keeps moving day and night.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Road { name: string; half: number; lanes: number[]; p: [number, number][] /* in aerial-photo pixels, 4096 across */; m?: THREE.Vector3[] /* or in metres, with a height where the road is off the ground */; high?: boolean }
const px = (s: number, ox: number, oy: number, l: number[]) => { const o: [number, number][] = []; for (let i = 0; i < l.length; i += 2) o.push([l[i] / s + ox, l[i + 1] / s + oy]); return o; };
const ROADS: Road[] = [
  { name: 'Embarcadero', half: 13, lanes: [4.6, 8.0, -4.6, -8.0], p: px(3, 2150, 2430, [190, 297, 330, 303, 450, 321, 530, 355, 610, 415, 675, 456, 740, 522, 800, 587, 850, 668, 895, 745, 945, 825, 1000, 900, 1070, 985, 1150, 1100, 1220, 1215, 1290, 1320, 1350, 1410]) },
  { name: 'Marina Boulevard', half: 10, lanes: [2.6, 6.0, -2.6, -6.0], p: px(4, 1530, 2540, [0, 405, 170, 372, 340, 335, 540, 300, 640, 275, 760, 258, 930, 235, 1100, 205, 1320, 165]) },
  { name: 'Bridgeway', half: 6, lanes: [2.2, -2.2], p: px(4, 1080, 1300, [0, 330, 80, 395, 180, 480, 270, 575, 338, 690, 340, 850, 345, 1020, 300, 1130, 282, 1200, 280, 1310]) },
];
const STEP = 10, GAP = 4; // metres between road samples; samples between cars

/** Road ribbons and cars, plus where the median lamps and palms go: x, y up, z, repeated. */
export function streets(w: World): { meshes: THREE.Mesh[]; lamps: number[]; palms: number[] } {
  const meshes: THREE.Mesh[] = [], lamps: number[] = [], palms: number[] = [], road = roadMaterial(), car = carMaterial(), body = carGeometry();
  const own = w.meta.roads?.map((r): Road => ({ name: r.n, half: r.half, lanes: r.lanes, p: [], high: !!r.h, m: Array.from({ length: r.p.length / 2 }, (_, i) => new THREE.Vector3(r.p[2 * i], r.h?.[i] ?? 0, -r.p[2 * i + 1])) }));
  for (const r of own ?? (w.meta.id ? [] : ROADS)) {
    const c = new THREE.CatmullRomCurve3(r.m ?? r.p.map(([x, y]) => new THREE.Vector3((x / 4096 - 0.5) * 2 * w.halfX, 0, (y / 4096 - 0.5) * 2 * w.halfY)), false, 'centripetal'), n = Math.round(c.getLength() / STEP), P = c.getSpacedPoints(n), T = P.map((_, i) => P[Math.min(n, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize());
    const raw = P.map((q, i) => { let h = 1.6; for (const s of [-1, -0.5, 0, 0.5, 1]) h = Math.max(h, w.height(q.x - T[i].z * s * r.half, -(q.z + T[i].x * s * r.half))); return h; }); if (r.high) for (const q of P) q.y += 0.14; else P.forEach((q, i) => { let h = 0; for (let k = -3; k <= 3; k++) h = Math.max(h, raw[Math.min(n, Math.max(0, i + k))] - Math.abs(k) * 0.25); q.y = h + 0.14; });
    const at = (i: number, s: number, y = 0): [number, number, number] => [P[i].x - T[i].z * s, P[i].y + y, P[i].z + T[i].x * s], pos: number[] = [], lat: number[] = [], ix: number[] = [], prof: [number, number][] = [[-r.half - 0.6, -1.6], [-r.half, 0.0], [r.half, 0.0], [r.half + 0.6, -1.6]];
    for (let i = 0; i <= n; i++) for (const [s, y] of prof) { pos.push(...at(i, s, y)); lat.push(s, i * STEP, r.half); } for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = i * 4 + k; ix.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(lat, 3)); g.setIndex(ix); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, road); m.receiveShadow = true; meshes.push(m);
    for (let i = 1; i < n; i++) { if (i % 3 === 0) lamps.push(...at(i, r.half > 7 ? 0 : r.half + 1)); else if (r.half > 11 && i % 3 === 1) palms.push(...at(i, (i % 2) * 0.8 - 0.4)); }
    // Each car crosses one stretch, then hands over to the next stretch's car, which takes on its colour: an endless stream with no path lookups.
    // Split along the road, so only the stretch in view is drawn.
    const M = Math.floor(n / GAP), LONG = 40; for (let k0 = 0; k0 < M; k0 += LONG) {
      const A: number[] = [], B: number[] = [], S: number[] = [], k1 = Math.min(M, k0 + LONG); r.lanes.forEach((s, l) => { for (let k = k0; k < k1; k++) { const a = at(k * GAP, s), b = at((k + 1) * GAP, s), fwd = s > 0; A.push(...(fwd ? a : b)); B.push(...(fwd ? b : a)); S.push(fwd ? k : M - k, (l * 0.377) % 1, 10.5 + l * 0.9 + (r.half > 11 ? 2 : 0), (STEP * GAP)); } });
      const cg = new THREE.InstancedBufferGeometry(); for (const k of Object.keys(body.attributes)) cg.setAttribute(k, body.attributes[k]); cg.index = body.index; cg.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 3)); cg.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 3)); cg.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); cg.instanceCount = S.length / 4; cg.boundingSphere = new THREE.Sphere().setFromPoints(P.slice(k0 * GAP, k1 * GAP + 1)); cg.boundingSphere.radius += r.half + 4; meshes.push(new THREE.Mesh(cg, car));
    }
  }
  return { meshes, lamps, palms };
}
export function roadMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'road', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aR; varying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aR;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <map_fragment>', `
      float u = abs(vR.x), fw = max(fwidth(vR.x), 0.02), n = texture2D(uNoise, vWp.xz / 6.0).g, m = texture2D(uNoise, vWp.xz / 61.0).r, dash = step(0.62, fract(vR.y / 12.0)); vec3 c = mix(vec3(0.070, 0.072, 0.078), vec3(0.125, 0.123, 0.120), m) * (0.75 + 0.5 * n);
      #define LINE(p, wd) clamp((wd - abs(u - p)) / fw + 0.5, 0.0, 1.0) * min(1.0, wd * 2.0 / fw)
      float wide = step(11.0, vR.z), mid = step(7.0, vR.z), lane = wide > 0.5 ? 6.3 : 4.3; c = mix(c, vec3(0.62, 0.61, 0.57), LINE(lane, 0.08) * dash * mid); c = mix(c, vec3(0.62, 0.61, 0.57), LINE((vR.z - 3.2), 0.08)); c = mix(c, vec3(0.66, 0.47, 0.08), LINE(mix(0.15, 1.0, mid), 0.07) * (1.0 - wide));
      c = mix(c, mix(vec3(0.27, 0.15, 0.10), vec3(0.075, 0.11, 0.035), step(u, 1.7) * step(0.3, fract(vR.y / 24.0))) * (0.7 + 0.6 * n), wide * smoothstep(2.6 + fw, 2.6 - fw, u)); c = mix(c, vec3(0.36, 0.345, 0.315) * (0.8 + 0.35 * n), smoothstep(vR.z - 2.6 - fw, vR.z - 2.6 + fw, u)); diffuseColor.rgb = c;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uNight * vec3(1.0, 0.60, 0.28) * diffuseColor.rgb * (0.25 + 1.1 * pow(0.5 + 0.5 * cos(vR.y * 6.28318 / 30.0), 2.0));'); });
}
/** A car seen from the water: body, glasshouse, lamps. aK: 0 paint, 1 glass, 2 headlamp, 3 tail lamp, 4 tyre. Faces +z. */
function carGeometry(): THREE.BufferGeometry {
  const part = (g: THREE.BufferGeometry, k: number) => { g.deleteAttribute('uv'); g.setAttribute('aK', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; }, B = (w: number, h: number, l: number, y: number, z: number, x = 0) => new THREE.BoxGeometry(w, h, l).translate(x, y, z), cab = new THREE.CylinderGeometry(0.88, 1.28, 0.62, 4, 1).rotateY(Math.PI / 4).scale(0.88, 1, 1.5).translate(0, 1.18, -0.25);
  return mergeGeometries([part(B(1.8, 0.62, 4.5, 0.60, 0), 0), part(cab, 1), part(B(1.2, 0.05, 1.7, 1.50, -0.25), 0), part(B(1.6, 0.16, 0.06, 0.68, 2.26), 2), part(B(1.6, 0.14, 0.06, 0.74, -2.26), 3), part(B(1.84, 0.5, 0.62, 0.30, 1.4), 4), part(B(1.84, 0.5, 0.62, 0.30, -1.4), 4)])!;
}
export function carMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }), 'car', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aA, aB; attribute vec4 aS; attribute float aK; varying float vK; varying vec3 vPaint; uniform float uT; float ch(float n) { return fract(sin(n * 12.9898) * 43758.5453); }`)
      .replace('#include <beginnormal_vertex>', `float go = aS.y + uT * aS.z / aS.w, who = aS.x - floor(go) + aS.y * 71.0, r1 = ch(who), r2 = ch(who + 0.37); vec3 dir = normalize(aB - aA); mat3 rot = mat3(vec3(dir.z, 0.0, -dir.x), vec3(0.0, 1.0, 0.0), vec3(dir.x, 0.0, dir.z)); vec3 objectNormal = rot * normal;`)
      .replace('#include <begin_vertex>', `float van = step(0.86, r2); vec3 q = position * vec3(1.0 + 0.1 * van, 1.0 + (0.75 + 0.35 * r1) * van * step(0.7, position.y), 1.0 + 0.22 * van) * step(0.42, r1); vec3 transformed = mix(aA, aB, fract(go)) + rot * q; vK = aK; if (van > 0.5 && aK > 0.5 && aK < 1.5) vK = 1.0;
        vPaint = r2 < 0.26 ? vec3(0.62) : r2 < 0.44 ? vec3(0.035) : r2 < 0.60 ? vec3(0.27, 0.28, 0.29) : r2 < 0.70 ? vec3(0.34, 0.03, 0.03) : r2 < 0.80 ? vec3(0.04, 0.10, 0.26) : r2 < 0.86 ? vec3(0.62, 0.42, 0.05) : vec3(0.60, 0.60, 0.57);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK; varying vec3 vPaint;').replace('#include <color_fragment>', 'diffuseColor.rgb = vK < 0.5 ? vPaint : vK < 1.5 ? vec3(0.03, 0.035, 0.04) : vK < 2.5 ? vec3(0.8) : vK < 3.5 ? vec3(0.35, 0.02, 0.02) : vec3(0.02);')
      .replace('#include <emissivemap_fragment>', 'if (vK > 1.5 && vK < 3.5) totalEmissiveRadiance += (vK < 2.5 ? vec3(1.0, 0.92, 0.76) * 9.0 : vec3(1.0, 0.04, 0.02) * 4.5) * (0.04 + uNight);'); });
}
