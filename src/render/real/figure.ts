// The joints of a figure, and how shapes are fixed to them. Shared by people.ts and wardrobe.ts.
import * as THREE from 'three';
import { Fused } from './finish.ts';
import type { Finish } from './finish.ts';
import { at } from './shapes.ts';
import type { P3 } from './shapes.ts';

export const HIP = 0.90, KNEE = 0.47, SHOULDER = 1.40, ELBOW = 1.13, WAIST = 1.04, NECK = 1.47, SX = 0.178, LX = 0.088;
export const B = { hips: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, thighL: 7, shinL: 8, thighR: 9, shinR: 10 } as const; export type Bone = keyof typeof B;
export const PIVOT: [Bone, Bone | null, P3][] = [['hips', null, [0, HIP, 0]], ['chest', 'hips', [0, WAIST, 0]], ['head', 'chest', [0, NECK, 0.005]], ['armL', 'chest', [-SX, SHOULDER, 0]], ['foreL', 'armL', [-SX - 0.03, ELBOW, 0]], ['armR', 'chest', [SX, SHOULDER, 0]], ['foreR', 'armR', [SX + 0.03, ELBOW, 0]], ['thighL', 'hips', [-LX, HIP - 0.02, 0]], ['shinL', 'thighL', [-LX - 0.006, KNEE, 0]], ['thighR', 'hips', [LX, HIP - 0.02, 0]], ['shinR', 'thighR', [LX + 0.006, KNEE, 0]]];
export const ease = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

/** Collects parts with the bones that move them: `low` takes over from `high` around the height `y`, over `soft` metres. */
export class Body {
  private f = new Fused(); private si: number[] = []; private sw: number[] = [];
  add(f: Finish, g: THREE.BufferGeometry | THREE.BufferGeometry[], high: Bone, low: Bone = high, y = 0, soft = 0.05) { for (const q of Array.isArray(g) ? g : [g]) { this.f.add(f, q); const p = q.attributes.position; for (let i = 0; i < p.count; i++) { const k = high === low ? 0 : 1 - ease((p.getY(i) - y) / (2 * soft) + 0.5); this.si.push(B[high], B[low], 0, 0); this.sw.push(1 - k, k, 0, 0); } } return this; }
  geometry() { const g = this.f.geometry(); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); return g; }
}
export const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex(), ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, n = 12) => { const g = new THREE.SphereGeometry(r, n, Math.round(n * 0.7)); g.scale(sx, sy, sz); return at(g, x, y, z); };
