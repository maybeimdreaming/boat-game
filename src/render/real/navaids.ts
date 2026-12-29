// Buoys and beacons.
import * as THREE from 'three';
import { Fused, vesselFinish } from './finish.ts';
import type { Finish } from './finish.ts';
import { at, box, cyl, limb, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { F } from './vessel-kit.ts';

const aids = new Map<string, THREE.BufferGeometry>();
export function realNavaid(kind: string, buoy: boolean): THREE.Group {
  const key = `${kind}${buoy}${buoy && ++navs % 2}`, out = new THREE.Group();
  let g = aids.get(key);
  if (!g) { g = navaidShape(kind, buoy, navs % 2 > 0); aids.set(key, g); }
  out.add(new THREE.Mesh(g, vesselFinish()));
  return out;
}

function navaidShape(kind: string, buoy: boolean, lions: boolean): THREE.BufferGeometry {
  const k = new Fused(), c: Finish = kind === 'red' ? F.red : kind === 'green' ? F.green : kind === 'yellow' ? F.yellow : F.white;
  if (buoy) {
    // Heavy steel float drum, anti-fouling rim, lifting lugs, 4-leg X-braced lattice tower, crisp daymark boards, radar reflector & solar lantern cap.
    k.add(c, at(cyl(1.26, 1.36, 0.82, 24), 0, 0.30, 0), at(cyl(0.72, 1.26, 0.26, 24), 0, 0.82, 0));
    k.add(F.black, at(cyl(1.38, 1.38, 0.16, 24), 0, 0.12, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a), b = a + Math.PI / 2, sb = Math.sin(b), qb = Math.cos(b);
      k.add(c,
        tube([[s * 0.96, 0.80, q * 0.96], [s * 0.52, 2.40, q * 0.52], [s * 0.24, 3.74, q * 0.24]], 0.052, 6),
        // Double diagonal lattice X-bracing between adjacent legs.
        tube([[s * 0.88, 1.05, q * 0.88], [sb * 0.58, 2.22, qb * 0.58]], 0.025, 2),
        tube([[sb * 0.88, 1.05, qb * 0.88], [s * 0.58, 2.22, q * 0.58]], 0.025, 2),
        tube([[s * 0.54, 2.30, q * 0.54], [sb * 0.30, 3.48, qb * 0.30]], 0.022, 2),
        // Crisp daymark panel boards mounted around the upper lattice.
        at(box(0.76, 0.72, 0.035, 0), s * 0.44, 2.76, q * 0.44, 0, a),
      );
      k.add(F.white, at(box(0.52, 0.46, 0.042, 0), s * 0.44, 2.76, q * 0.44, 0, a));
      k.add(F.steel, at(new THREE.TorusGeometry(0.08, 0.022, 5, 10), s * 1.12, 0.78, q * 1.12, 0, a));
    }
    for (const [y, r] of [[1.18, 0.86], [2.25, 0.58], [3.50, 0.30]] as const) k.add(c, at(new THREE.TorusGeometry(r, 0.036, 6, 20), 0, y, 0, Math.PI / 2));
    k.add(F.steel, at(new THREE.OctahedronGeometry(0.28), 0, 3.36, 0), at(cyl(0.28, 0.28, 0.05, 14), 0, 3.74, 0));
    // Solar panel cap angled below the lantern dome + lantern housing & protective ring.
    k.add(F.solar, at(box(0.42, 0.025, 0.34, 0), 0.22, 3.78, 0, 0, 0, -0.35), at(box(0.42, 0.025, 0.34, 0), -0.22, 3.78, 0, 0, 0, 0.35));
    k.add(F.black, at(cyl(0.16, 0.21, 0.19, 12), 0, 3.86, 0));
    k.add(F.white, at(new THREE.SphereGeometry(0.125, 10, 6), 0, 3.98, 0));
    k.add(F.steel, at(new THREE.TorusGeometry(0.17, 0.014, 5, 14), 0, 4.02, 0, Math.PI / 2));
    // The bay's sea lions treat buoys as furniture.
    if (lions) for (const [a, h] of [[0.3, 0.55], [2.6, 0.25]]) {
      const r = 0.98, X = Math.sin(a), Z = Math.cos(a), T: P3 = [Z, 0, -X];
      const q = (t: number, y: number, o: number): P3 => [X * r + T[0] * t + X * o, 0.72 + y, Z * r + T[2] * t + Z * o];
      k.add(F.fur,
        limb([q(0.75, 0.10, -0.05), q(0.25, 0.20, 0.05), q(-0.25, 0.30, 0.05), q(-0.50, 0.42 + h, 0), q(-0.66, 0.50 + h, -0.02), q(-0.84, 0.50 + h, -0.02)], [0.05, 0.21, 0.25, 0.14, 0.11, 0.045], 1, 16, 9),
        limb([q(-0.35, 0.28, 0.1), q(-0.42, 0.04, 0.34)], [0.09, 0.05], 0.4, 5, 6),
        limb([q(0.72, 0.09, 0), q(0.98, 0.05, 0.10)], [0.06, 0.09], 0.35, 5, 6),
      );
    }
  } else {
    // Fixed beacon: piling with steel lattice upper frame, crisp bordered daymark boards, solar panel cap & lantern dome.
    k.add(F.wood, at(cyl(0.20, 0.26, 7.0, 12), 0, 1.4, 0));
    k.add(F.white, at(cyl(0.22, 0.23, 0.65, 12), 0, 4.72, 0));
    // Lattice steel head-frame & collar bands below the daymark.
    k.add(F.steel, at(cyl(0.36, 0.36, 0.08, 12), 0, 4.92, 0), at(cyl(0.28, 0.28, 0.08, 12), 0, 3.25, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a);
      k.add(F.steel, tube([[s * 0.24, 3.25, q * 0.24], [s * 0.30, 4.92, q * 0.30]], 0.022, 3));
    }
    const d = kind === 'red' ? Math.PI / 4 : 0;
    for (const z of [0.20, -0.20]) {
      k.add(F.white, at(box(1.58, 1.58, 0.035, 0), 0, 4.10, z * 0.82, 0, 0, d));
      k.add(c, at(box(1.42, 1.42, 0.055, 0), 0, 4.10, z, 0, 0, d));
      k.add(F.white, at(box(0.56, 0.48, 0.016, 0), 0, 4.10, z * 1.18, 0, 0, d));
    }
    // Solar panel cap on angled steel bracket + lantern housing, lens dome & bird-guard ring.
    k.add(F.steel, at(box(0.46, 0.04, 0.36, 0), 0.26, 4.98, 0, 0.42));
    k.add(F.solar, at(box(0.42, 0.025, 0.32, 0), 0.26, 5.01, 0, 0.42));
    k.add(F.black, at(cyl(0.13, 0.16, 0.32, 10), 0, 5.08, 0));
    k.add(F.white, at(new THREE.SphereGeometry(0.115, 10, 6), 0, 5.27, 0));
    k.add(F.steel, at(new THREE.TorusGeometry(0.16, 0.013, 5, 14), 0, 5.31, 0, Math.PI / 2));
  }
  return k.geometry();
}
let navs = 0;

