// Small life along a busy waterfront.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import { Kit, at, cyl, limb } from './shapes.ts';
import { dress } from './surfaces.ts';
import type { Paint } from '../sights.ts';

/** Photo-dressed architectural materials for coastal landmarks (C-04f, behind ?look=next on Balanced & Full). */
export function landmarkPaint(): Paint {
  const stucco = (color: number, key: string, roughness = 0.78) =>
    dress(air(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 }), key), 'stucco', {
      tint: 0.92,
      size: 2.2,
      vary: true,
    });
  const painted = (color: number, key: string, roughness = 0.54, metalness = 0.22) =>
    dress(air(new THREE.MeshStandardMaterial({ color, roughness, metalness }), key), 'paint', {
      tint: 0.9,
      size: 2.0,
    });
  return {
    white: stucco(0xece6db, 'lm-stucco', 0.8),
    dark: air(new THREE.MeshStandardMaterial({ color: 0x16202a, roughness: 0.14, metalness: 0.38 }), 'lm-glass'),
    red: painted(0xa43a26, 'lm-red', 0.6, 0.12),
    steel: painted(0x4a7294, 'lm-steel', 0.5, 0.42),
    wood: dress(air(new THREE.MeshStandardMaterial({ color: 0xa68961, roughness: 0.82 }), 'lm-wood'), 'decking', {
      tint: 0.75,
      size: 1.8,
    }),
    blue: painted(0x1b4b99, 'lm-blue', 0.46, 0.14),
    teal: dress(air(new THREE.MeshStandardMaterial({ color: 0x459f96, roughness: 0.52, metalness: 0.22 }), 'lm-teal'), 'zinc', {
      tint: 0.86,
      size: 2.0,
    }),
    pink: stucco(0xe88a95, 'lm-pink', 0.76),
    yellow: air(
      new THREE.MeshStandardMaterial({
        color: 0xf6d05e,
        roughness: 0.24,
        metalness: 0.35,
        emissive: 0x6b4d10,
        emissiveIntensity: 0.32,
      }),
      'lm-brass',
    ),
  };
}

/** Flags streaming from masts, and sea lions hauled out on the floats: the `flags` and `lions` in a map's sights. */
export function wharf(w: World, R: () => number): THREE.Mesh[] {
  const pole: THREE.BufferGeometry[] = [], P: number[] = [], C: number[] = [], A: number[] = [], pal = [[0.75, 0.06, 0.06], [0.05, 0.16, 0.5], [0.85, 0.62, 0.05], [0.04, 0.36, 0.18], [0.85, 0.85, 0.82], [0.78, 0.28, 0.03]];
  const flag = (x: number, y: number, h: number) => { const z = Math.max(2, w.height(x, y)); pole.push(at(cyl(0.05, 0.10, h, 6), x, z + h / 2, -y)); const c = pal[Math.floor(R() * pal.length)], ph = R() * 9, L = 3.3, H = 2; for (let i = 0; i < 8; i++) { const a = i / 8, b = (i + 1) / 8; for (const [u, v] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]]) { P.push(x, z + h - H + v * H, -y); C.push(...c); A.push(u * L, ph); } } };
  const spots = w.meta.sights ?? [], herds = spots.filter((s) => s.k === 'lions'); for (const s of spots) if (s.k === 'flags') { const c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0); for (let i = -4; i <= 4; i++) flag(s.x - q * i * 15, s.y + c * i * 15, 15 + (i & 1) * 3); }
  if (!P.length && !herds.length) return [];
  const out: THREE.Mesh[] = [];
  if (P.length && pole.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(A, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 0 : 0.7)), 3)); g.computeBoundingSphere(); g.boundingSphere!.radius += 6;
    const fm = air(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), 'flag', (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aF; uniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float u = aF.x, w = sin(uT * 5.5 - u * 2.3 + aF.y) * 0.16 * u; transformed += vec3(0.92 * u - 0.38 * w, -0.05 * u * u + 0.05 * w, 0.38 * u + 0.92 * w); }'); });
    const kit = new Kit(); kit.add(air(new THREE.MeshStandardMaterial({ color: 0xd8d8d4, roughness: 0.5 }), 'plain'), pole); out.push(kit.build(false).children[0] as THREE.Mesh, new THREE.Mesh(g, fm));
  }
  if (!herds.length) return out;
  // Sea lions: heavy at the shoulder, tapering to the hind flippers. Some sit up and bark, most lie about in huddles.
  const lion = (up: number) => [
    limb([[0.05, 0.09, 1.02], [0.02, 0.17, 0.62], [0, 0.27, 0.12], [0, 0.31 + up * 0.10, -0.34], [0, 0.34 + up * 0.42, -0.62], [0, 0.31 + up * 0.62, -0.82], [0.01, 0.27 + up * 0.66, -1.04]], [0.045, 0.17, 0.29, 0.31, 0.21, 0.135, 0.05], 0.92, 20, 12),
    ...[1, -1].flatMap((q) => [limb([[q * 0.22, 0.26, -0.36], [q * 0.40, 0.09, -0.42], [q * 0.66, 0.035, -0.24]], [0.11, 0.10, 0.03], 0.34, 7, 7), limb([[q * 0.05, 0.10, 0.92], [q * 0.12, 0.05, 1.10], [q * 0.25, 0.035, 1.30]], [0.055, 0.075, 0.03], 0.36, 6, 6)]),
  ];
  const hide = air(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }), 'plain'), geo = [0, 1].map((up) => { const K = new Kit(); K.add(hide, lion(up)); return (K.build(false).children[0] as THREE.Mesh).geometry; }), M: THREE.Matrix4[][] = [[], []], UP = new THREE.Vector3(0, 1, 0);
  for (const q of w.segs) {
    if (q.s.k !== 'pier' || !herds.some((h) => Math.hypot((q.ax + q.bx) / 2 - h.x, (q.ay + q.by) / 2 - h.y) < 32)) continue; const l = Math.hypot(q.bx - q.ax, q.by - q.ay); if (l < 9) continue; const ux = (q.bx - q.ax) / l, uy = (q.by - q.ay) / l;
    for (let d = 3 + R() * 4; d < l - 4; d += 11 + R() * 9) { const face = R() * 6.28, n = 2 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const a = d + (i - n / 2) * 0.95, o = (R() - 0.5) * 0.7, s = 0.82 + R() * 0.4; if (a < 1.5 || a > l - 1.5) continue; M[R() < 0.3 ? 1 : 0].push(new THREE.Matrix4().compose(new THREE.Vector3(q.ax + ux * a - uy * o, q.s.h, -(q.ay + uy * a + ux * o)), new THREE.Quaternion().setFromAxisAngle(UP, face + (R() - 0.5) * 0.9 + (R() < 0.2 ? 3.1 : 0)), new THREE.Vector3(s, s, s))); } }
  }
  const c = new THREE.Color(); M.forEach((list, up) => { if (!list.length) return; const im = new THREE.InstancedMesh(geo[up], hide, list.length); list.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, c.setHSL(0.06 + R() * 0.025, 0.38, 0.045 + R() * 0.10)); }); im.computeBoundingSphere(); im.castShadow = true; out.push(im); });
  return out;
}
