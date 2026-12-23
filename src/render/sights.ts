// Things worth steering for that a place can put anywhere on its shore: a lighthouse, harbour cranes, lifeguard huts, a police station. Drawn in both views.
import * as THREE from 'three';
import type { World } from '../sim/world.ts';
import { Kit, at, cyl } from './real/shapes.ts';

export type Paint = Record<'white' | 'dark' | 'red' | 'steel' | 'wood' | 'blue' | 'teal' | 'pink' | 'yellow', THREE.Material>;
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z), dome = (r: number) => new THREE.SphereGeometry(r, 18, 9, 0, 6.2832, 0, 1.5708);

/** `a` turns a thing to face that way, radians from east; it is built facing east. `lights` holds lamps lit at night. */
export function sights(w: World, m: Paint): { group: THREE.Group; lights: number[] } {
  const K = new Kit(), lights: number[] = []; let n = 0;
  for (const s of w.meta.sights ?? []) {
    const h = Math.max(1.2, w.height(s.x, s.y)), c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0), put = (mat: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0) => K.add(mat, at(at(g, x, y, z, rx, 0, rz), s.x, h, -s.y, 0, s.a ?? 0)), lamp = (x: number, y: number, z: number) => lights.push(s.x + x * c + z * q, h + y, -s.y - x * q + z * c);
    if (s.k === 'lighthouse') {
      put(m.white, cyl(2.5, 4.3, 27, 24), 0, 13, 0); put(m.dark, cyl(3.7, 3.1, 0.9, 24), 0, 26.8, 0); for (let i = 0; i < 12; i++) { const t = (i / 12) * 6.2832; put(m.dark, cyl(0.05, 0.05, 1.1, 5), Math.cos(t) * 3.5, 27.8, Math.sin(t) * 3.5); } put(m.dark, new THREE.TorusGeometry(3.5, 0.06, 6, 30).rotateX(1.5708), 0, 28.3, 0);
      put(m.yellow, cyl(1.7, 1.7, 2.8, 12), 0, 28.6, 0); for (let i = 0; i < 6; i++) { const t = (i / 6) * 6.2832; put(m.dark, cyl(0.09, 0.09, 2.9, 5), Math.cos(t) * 1.8, 28.6, Math.sin(t) * 1.8); } put(m.dark, dome(2.1), 0, 30, 0); put(m.dark, cyl(0.06, 0.12, 2.4, 6), 0, 33, 0); for (let i = 0; i < 4; i++) put(m.dark, box(0.3, 1.5, 0.9), 4.0 - i * 0.42, 5 + i * 6, 0);
      put(m.white, box(8, 3.4, 13), -13, 1.6, 0); put(m.red, new THREE.CylinderGeometry(0.1, 6.4, 2.6, 4).rotateY(0.7854).scale(1, 1, 1.5), -13, 4.6, 0); lamp(0, 28.7, 0);
    } else if (s.k === 'crane') {
      // The boom reaches out over the water, over whatever ship lies below.
      for (const x of [-9, 9]) for (const z of [-9, 9]) put(m.steel, box(1.7, 38, 1.7), x, 19, z); for (const z of [-9, 9]) { put(m.steel, box(18, 1.6, 1.6), 0, 13, z); put(m.steel, box(1.1, 30, 1.1), 0, 25.5, z, 0, 0.62); } for (const x of [-9, 9]) { put(m.steel, box(1.6, 1.6, 18), x, 13, 0); put(m.steel, box(1.6, 1.6, 18), x, 37, 0); }
      for (const z of [-3.4, 3.4]) put(m.steel, box(86, 1.7, 1.2), 17, 39, z); for (let x = -25; x < 60; x += 7) put(m.steel, box(0.7, 0.7, 6.8), x, 39, 0); for (const z of [-9, 9]) put(m.steel, box(1.2, 21, 1.2), 9, 48, z * 0.55, z > 0 ? -0.13 : 0.13);
      for (const z of [-3.4, 3.4]) { const L = Math.hypot(44, 18); put(m.dark, box(L, 0.35, 0.35), 31, 49, z, 0, -Math.atan2(18, 44)); put(m.dark, box(Math.hypot(30, 18), 0.35, 0.35), -6, 49, z, 0, Math.atan2(18, 30)); } put(m.white, box(9, 5, 7), -17, 42.5, 0); put(m.white, box(3, 3, 3), 22, 36, 0); put(m.dark, box(0.2, 14, 3), 25, 29, 0); put(m.yellow, box(2.6, 0.5, 12), 25, 21.8, 0); lamp(59, 40.5, 0); lamp(9, 59, 0);
    } else if (s.k === 'police') {
      // Two storeys behind a glass front, a blue band all the way round, a mast, and a lamp on each side of the door.
      put(m.white, box(20, 7.6, 34), -6, 3.8, 0); put(m.blue, box(20.3, 1.1, 34.3), -6, 6.9, 0); put(m.dark, box(0.3, 2.2, 28), 4.05, 5, 0); put(m.dark, box(0.3, 2.6, 22), 4.05, 1.7, 0); put(m.white, box(8, 11.5, 8), -9, 5.75, -9); put(m.blue, box(8.3, 1.4, 8.3), -9, 10.6, -9); put(m.steel, box(6, 0.35, 9), 7, 3.5, 0); for (const z of [-4, 4]) put(m.steel, cyl(0.14, 0.14, 3.4, 8), 9.6, 1.7, z);
      for (const z of [-6, 6]) { put(m.dark, cyl(0.1, 0.12, 3, 8), 6, 1.5, z); put(m.blue, new THREE.SphereGeometry(0.42, 12, 9), 6, 3.3, z); lamp(6, 3.3, z); } put(m.dark, cyl(0.16, 0.28, 17, 8), -9, 19.5, -9); for (const y of [21, 24]) put(m.dark, box(0.12, 0.12, 4.4), -9, y, -9); put(m.white, cyl(0.07, 0.09, 11, 8), 10, 5.5, 13); put(m.blue, box(0.05, 1.8, 3), 10, 9.9, 14.5); lamp(-9, 28, -9);
      // The name over the door, cut from blocks so that it reads from the water in both views.
      put(m.blue, box(0.3, 2.7, 17), 4, 9.03, 0); const L: Record<string, string> = { P: '111101111100100', O: '111101101101111', L: '100100100100111', I: '111010010010111', C: '111100100100111', E: '111100111100111' }; [...'POLICE'].forEach((ch, i) => [...L[ch]].forEach((on, k) => { if (on === '1') put(m.white, box(0.25, 0.37, 0.6), 4.2, 9.75 - Math.floor(k / 3) * 0.36, 7.2 - i * 2.6 - (k % 3) * 0.6); }));
    } else {
      const wall = [m.teal, m.pink, m.yellow][n++ % 3], trim = [m.pink, m.yellow, m.teal][n % 3]; for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) put(m.white, box(0.22, 2.4, 0.22), x, 0.9, z); put(m.wood, box(5, 0.16, 5), 0, 2.1, 0); put(wall, box(2.9, 2.3, 3.1), -0.7, 3.3, 0); put(m.dark, box(0.08, 1, 2.2), 0.77, 3.6, 0); put(trim, box(4.9, 0.18, 4.1), 0, 4.65, 0, 0, 0.09); put(m.white, box(5.4, 0.12, 1.1), -4.8, 1, 0, 0, 0.4);
      for (const z of [-2.4, 2.4]) put(trim, box(5, 0.1, 0.08), 0, 3.05, z); put(trim, box(0.08, 0.1, 4.9), 2.45, 3.05, 0); for (const z of [-2.4, 0, 2.4]) put(m.white, box(0.1, 0.95, 0.1), 2.45, 2.6, z); put(m.white, cyl(0.04, 0.04, 3, 5), 1.6, 6, 1.6); put(m.red, box(0.04, 0.6, 0.95), 1.6, 7.1, 1.1);
    }
  }
  return { group: K.build(), lights };
}
