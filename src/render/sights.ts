// Things worth steering for that a place can put anywhere on its shore: a lighthouse, harbour cranes, lifeguard huts, a police station, a fog station, a market hall with a clock, a big wheel. Drawn in both views.
import * as THREE from 'three';
import type { World } from '../sim/world.ts';
import { Kit, at, cyl } from './real/shapes.ts';

export type Paint = Record<'white' | 'dark' | 'red' | 'steel' | 'wood' | 'blue' | 'teal' | 'pink' | 'yellow', THREE.Material>;
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z), dome = (r: number) => new THREE.SphereGeometry(r, 20, 10, 0, 6.2832, 0, 1.5708);

/** `a` turns a thing to face that way, radians from east; it is built facing east. `lights` holds lamps lit at night. */
export function sights(w: World, m: Paint): { group: THREE.Group; lights: number[] } {
  // One set of meshes for each mile or so, so that those out of view cost nothing.
  const kits = new Map<string, Kit>(), lights: number[] = []; let n = 0;
  for (const s of w.meta.sights ?? []) {
    if (s.k === 'lions' || s.k === 'flags' || s.k === 'cutter') continue; // real/landmarks.ts and cutter.ts have these
    const key = `${Math.floor(s.x / 1600)},${Math.floor(s.y / 1600)}`, K = kits.get(key) ?? new Kit(); kits.set(key, K);
    const h = Math.max(1.2, w.height(s.x, s.y)), c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0);
    const put = (mat: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0) => K.add(mat, at(at(g, x, y, z, rx, ry, rz), s.x, h, -s.y, 0, s.a ?? 0));
    const lamp = (x: number, y: number, z: number) => lights.push(s.x + x * c + z * q, h + y, -s.y - x * q + z * c);

    if (s.k === 'lighthouse') {
      // Tapered tower with plinth, daymark band rings, cantilevered corbelled gallery, glazed lantern room, cupola & finial.
      const radAt = (y: number) => 4.35 + (2.45 - 4.35) * ((y - 1.5) / 25);
      put(m.white, cyl(4.65, 4.95, 1.8, 16), 0, 0.9, 0);
      put(m.dark, cyl(4.5, 4.7, 0.35, 24), 0, 1.9, 0);
      put(m.white, cyl(2.45, 4.35, 25, 28), 0, 14.0, 0);
      // Red mid-tower daymark band & raised architectural ring moldings.
      put(m.red, cyl(radAt(18.0) + 0.06, radAt(12.2) + 0.06, 5.8, 28), 0, 15.1, 0);
      for (const y of [8.2, 12.2, 18.0, 22.8]) put(m.white, new THREE.TorusGeometry(radAt(y) + 0.05, 0.11, 6, 28).rotateX(1.5708), 0, y, 0);
      // Cantilevered gallery walkway with corbel brackets and double-tier railing.
      put(m.dark, cyl(3.85, 2.55, 1.1, 24), 0, 26.45, 0);
      put(m.white, cyl(4.0, 3.92, 0.34, 28), 0, 27.12, 0);
      for (let i = 0; i < 12; i++) {
        const t = (i / 12) * 6.2832;
        put(m.dark, box(1.25, 0.32, 0.24), Math.cos(t) * 3.1, 26.45, Math.sin(t) * 3.1, 0, 0.45, -t);
      }
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * 6.2832;
        put(m.dark, cyl(0.05, 0.05, 1.15, 5), Math.cos(t) * 3.82, 27.85, Math.sin(t) * 3.82);
      }
      put(m.dark, new THREE.TorusGeometry(3.82, 0.065, 6, 32).rotateX(1.5708), 0, 28.42, 0);
      put(m.dark, new THREE.TorusGeometry(3.82, 0.045, 5, 32).rotateX(1.5708), 0, 27.88, 0);
      // Glazed lantern room: steel murette wall, glowing Fresnel optic core with lens rings, astragal mullions, cupola & finial.
      put(m.dark, cyl(2.05, 2.12, 1.1, 20), 0, 27.8, 0);
      put(m.yellow, cyl(1.48, 1.48, 2.35, 18), 0, 29.45, 0);
      for (const y of [28.9, 29.45, 30.0]) put(m.white, new THREE.TorusGeometry(1.56, 0.07, 6, 20).rotateX(1.5708), 0, y, 0);
      for (let i = 0; i < 8; i++) {
        const t = (i / 8) * 6.2832;
        put(m.dark, cyl(0.08, 0.08, 2.65, 5), Math.cos(t) * 1.98, 29.55, Math.sin(t) * 1.98, 0.14 * Math.cos(t), -0.14 * Math.sin(t));
      }
      put(m.dark, cyl(2.38, 2.08, 0.32, 24), 0, 30.9, 0);
      put(m.red, dome(2.12), 0, 31.02, 0);
      put(m.dark, new THREE.SphereGeometry(0.42, 12, 8), 0, 33.25, 0);
      put(m.dark, cyl(0.05, 0.12, 2.5, 6), 0, 34.4, 0);
      // Recessed staircase windows with sills & entry doorway at the base.
      for (let i = 0; i < 4; i++) {
        const wy = 5.8 + i * 5.2, wr = radAt(wy);
        put(m.dark, box(0.32, 1.55, 0.92), wr, wy, 0);
        put(m.white, box(0.45, 0.16, 1.15), wr + 0.04, wy - 0.82, 0);
        put(m.white, box(0.45, 0.14, 1.15), wr + 0.04, wy + 0.82, 0);
      }
      put(m.white, box(1.2, 2.8, 2.1), 4.25, 2.1, 0);
      put(m.dark, box(0.3, 2.2, 1.25), 4.82, 1.95, 0);
      put(m.red, box(1.45, 0.25, 2.4), 4.35, 3.6, 0, 0, -0.15);
      // Keeper's cottage with pitched gable roof, chimney, porch & windows.
      put(m.white, box(8.2, 3.6, 13.2), -13, 1.8, 0);
      put(m.red, new THREE.CylinderGeometry(0.1, 6.6, 2.8, 4).rotateY(0.7854).scale(1, 1, 1.52), -13, 4.95, 0);
      put(m.white, box(1.1, 2.8, 1.1), -14.6, 5.4, -3.6);
      put(m.dark, box(1.3, 0.22, 1.3), -14.6, 6.85, -3.6);
      for (const z of [-4, 0, 4]) { put(m.dark, box(0.22, 1.4, 1.2), -8.85, 2.1, z); put(m.white, box(0.32, 0.14, 1.4), -8.82, 1.35, z); }
      put(m.red, box(2.2, 0.2, 4.4), -8.1, 3.3, 0, 0, -0.18);
      for (const z of [-1.8, 1.8]) put(m.white, cyl(0.1, 0.1, 3.2, 6), -7.2, 1.6, z);
      lamp(0, 29.45, 0);
    } else if (s.k === 'crane') {
      // Container gantry crane: rail bogies, X-braced portal legs, lattice jib boom, machinery cab, trolley cab & spreader.
      for (const x of [-9, 9]) for (const z of [-9, 9]) {
        // Wheeled rail bogie truck at leg base & main portal leg.
        put(m.dark, box(1.9, 1.2, 5.2), x, 0.8, z);
        put(m.yellow, box(2.0, 0.55, 0.45), x, 0.7, z + 2.7);
        put(m.yellow, box(2.0, 0.55, 0.45), x, 0.7, z - 2.7);
        put(m.steel, box(1.65, 37, 1.65), x, 19.8, z);
      }
      // Portal horizontal cross-girders, inspection deck & full diagonal X-bracing.
      for (const z of [-9, 9]) {
        put(m.steel, box(18.8, 1.5, 1.5), 0, 13.5, z);
        put(m.steel, box(18.8, 1.5, 1.5), 0, 37.2, z);
        const diag = Math.hypot(17.2, 23.2), ang = Math.atan2(17.2, 23.2);
        put(m.steel, box(0.85, diag, 0.85), 0, 25.4, z, 0, ang);
        put(m.steel, box(0.85, diag, 0.85), 0, 25.4, z, 0, -ang);
      }
      for (const x of [-9, 9]) {
        put(m.steel, box(1.5, 1.5, 18.8), x, 13.5, 0);
        put(m.steel, box(1.5, 1.5, 18.8), x, 37.2, 0);
        const diag = Math.hypot(17.2, 23.2), ang = Math.atan2(17.2, 23.2);
        put(m.steel, box(0.75, diag, 0.75), x, 25.4, 0, ang);
        put(m.steel, box(0.75, diag, 0.75), x, 25.4, 0, -ang);
      }
      // Lattice jib boom extending out over the water with upper truss chords & zigzag diagonals.
      for (const z of [-3.4, 3.4]) {
        put(m.steel, box(86, 1.5, 1.1), 17, 39.0, z);
        put(m.steel, box(84, 0.65, 0.65), 17, 41.2, z);
      }
      for (let x = -25; x < 59; x += 6) {
        put(m.steel, box(0.55, 0.65, 6.8), x, 39.0, 0);
        put(m.steel, box(0.45, 0.45, 6.8), x, 41.2, 0);
        for (const z of [-3.4, 3.4]) {
          put(m.steel, box(0.42, 2.2, 0.42), x, 40.1, z);
          if (x + 6 < 59) put(m.steel, box(0.32, Math.hypot(6, 2.2), 0.32), x + 3, 40.1, z, 0, 1.22 * (Math.round(x / 6) % 2 ? 1 : -1));
        }
      }
      // A-frame apex tower & dual tension forestay/backstay cables.
      for (const z of [-9, 9]) put(m.steel, box(1.2, 21.5, 1.2), 9, 48.2, z * 0.55, z > 0 ? -0.14 : 0.14);
      put(m.steel, box(1.5, 1.4, 9.6), 9, 58.6, 0);
      put(m.steel, box(0.8, 0.8, 11.4), 9, 49.5, 0);
      for (const z of [-3.4, 3.4]) {
        put(m.dark, box(Math.hypot(46, 17.5), 0.32, 0.32), 32, 49.8, z, 0, -Math.atan2(17.5, 46));
        put(m.dark, box(Math.hypot(24, 17.5), 0.28, 0.28), 21, 49.8, z, 0, -Math.atan2(17.5, 24));
        put(m.dark, box(Math.hypot(31, 17.5), 0.32, 0.32), -6.5, 49.8, z, 0, Math.atan2(17.5, 31));
      }
      // Machinery house, rear counterweight ballast, trolley, glass operator cab & 4-wire spreader.
      put(m.white, box(11, 5.4, 7.6), -17, 43.2, 0);
      put(m.dark, box(11.2, 1.1, 7.8), -17, 44.2, 0);
      put(m.dark, box(5.5, 2.4, 8.2), -23.5, 37.2, 0);
      put(m.steel, box(5.2, 1.1, 7.4), 24, 37.8, 0);
      put(m.white, box(3.4, 3.2, 3.2), 23.2, 35.4, 0);
      put(m.dark, box(1.6, 2.2, 2.8), 24.4, 35.1, 0, 0, 0.22);
      for (const cx of [22.8, 25.2]) for (const cz of [-1.4, 1.4]) put(m.dark, cyl(0.08, 0.08, 15.6, 5), cx, 29.8, cz);
      put(m.yellow, box(2.8, 0.65, 12.6), 24, 21.8, 0);
      put(m.dark, box(3.0, 0.45, 3.2), 24, 22.35, 0);
      for (const cz of [-6.0, 6.0]) put(m.dark, box(2.9, 0.9, 0.5), 24, 21.55, cz);
      lamp(59, 41.8, 0); lamp(9, 59.5, 0);
    } else if (s.k === 'police') {
      // Crisp harbor precinct facade, entry canopy, roof antenna & blue beacon globe, pier-side sign board.
      put(m.steel, box(21.4, 0.8, 35.6), -6, 0.4, 0);
      put(m.white, box(20, 7.8, 34), -6, 4.5, 0);
      put(m.white, box(20.6, 0.65, 34.6), -6, 8.55, 0);
      put(m.blue, box(20.4, 1.25, 34.4), -6, 7.3, 0);
      put(m.white, box(20.5, 0.16, 34.5), -6, 6.55, 0);
      // Recessed upper & lower glazed facade bands divided by vertical architectural pilasters.
      put(m.dark, box(0.32, 2.15, 29.5), 4.04, 5.15, 0);
      put(m.dark, box(0.32, 2.55, 24.5), 4.04, 2.1, 0);
      for (let z = -14; z <= 14; z += 4) put(m.white, box(0.55, 7.4, 0.55), 4.02, 4.4, z);
      // Watch / communications corner tower with upper glazing, radar dome, radio mast & blue beacon globe.
      put(m.white, box(8.4, 12.2, 8.4), -9, 6.5, -9);
      put(m.blue, box(8.7, 1.35, 8.7), -9, 11.2, -9);
      put(m.dark, box(8.55, 1.8, 8.55), -9, 9.6, -9);
      put(m.white, box(9.1, 0.45, 9.1), -9, 12.75, -9);
      put(m.dark, cyl(0.14, 0.28, 16, 8), -9, 20.6, -9);
      for (const y of [21.5, 24.5]) put(m.dark, box(0.14, 0.14, 4.6), -9, y, -9);
      put(m.white, new THREE.SphereGeometry(0.68, 12, 8), -9, 14.2, -6.5);
      put(m.blue, new THREE.SphereGeometry(0.62, 14, 10), -9, 28.8, -9);
      // Cantilevered steel entry canopy with double glass doors & blue entrance beacon bollards.
      put(m.steel, box(6.6, 0.36, 10.6), 7.2, 4.0, 0);
      put(m.blue, box(6.75, 0.16, 10.8), 7.2, 4.22, 0);
      for (const z of [-4.6, 4.6]) put(m.steel, cyl(0.15, 0.17, 3.8, 8), 9.9, 2.1, z);
      put(m.steel, box(2.4, 0.45, 7.6), 5.2, 0.25, 0);
      for (const z of [-6.4, 6.4]) {
        put(m.dark, cyl(0.12, 0.15, 3.1, 8), 6.2, 1.75, z);
        put(m.blue, new THREE.SphereGeometry(0.46, 12, 9), 6.2, 3.55, z);
        lamp(6.2, 3.55, z);
      }
      // Flagpole and pier-side precinct sign board.
      put(m.white, cyl(0.07, 0.10, 11.5, 8), 10, 5.75, 13);
      put(m.blue, box(0.06, 1.8, 3.1), 10, 10.2, 14.55);
      for (const z of [-12.5, -8.5]) put(m.dark, cyl(0.09, 0.09, 3.6, 6), 8.8, 1.8, z);
      put(m.blue, box(0.28, 1.65, 4.8), 8.8, 3.2, -10.5);
      put(m.white, box(0.32, 0.14, 5.0), 8.8, 4.08, -10.5);
      put(m.white, box(0.32, 0.14, 5.0), 8.8, 2.32, -10.5);
      put(m.white, box(0.32, 0.28, 3.4), 8.82, 3.35, -10.5);
      put(m.white, box(0.32, 0.18, 2.4), 8.82, 2.85, -10.5);
      lamp(-9, 28.8, -9);
      // The name over the door, framed and cut from blocks so that it reads from the water in both views.
      put(m.blue, box(0.35, 2.9, 17.6), 4.02, 9.65, 0);
      put(m.white, box(0.42, 0.18, 18.0), 4.06, 11.15, 0);
      put(m.white, box(0.42, 0.18, 18.0), 4.06, 8.15, 0);
      const L: Record<string, string> = { P: '111101111100100', O: '111101101101111', L: '100100100100111', I: '111010010010111', C: '111100100100111', E: '111100111100111' };
      [...'POLICE'].forEach((ch, i) => [...L[ch]].forEach((on, k) => { if (on === '1') put(m.white, box(0.26, 0.37, 0.6), 4.24, 10.35 - Math.floor(k / 3) * 0.36, 7.2 - i * 2.6 - (k % 3) * 0.6); }));
    } else if (s.k === 'horn') {
      // The old fog station: a low coastal house, giant flared foghorn on a braced cradle, air tanks, and fog-light tower.
      put(m.white, box(17.4, 6.2, 24.4), -3, 3.1, 0);
      put(m.red, box(18.6, 0.85, 25.6), -3, 6.55, 0);
      put(m.white, box(18.9, 0.25, 25.9), -3, 6.1, 0);
      for (const z of [-8, -3.2, 3.2, 8]) {
        put(m.dark, box(0.3, 2.6, 1.55), 5.72, 3.3, z);
        put(m.white, box(0.4, 0.18, 1.8), 5.75, 1.95, z);
      }
      put(m.dark, box(0.3, 3.6, 2.2), 5.72, 1.85, 0);
      put(m.red, box(1.2, 0.2, 2.8), 6.2, 3.85, 0, 0, -0.2);
      const bell = Array.from({ length: 16 }, (_, i) => { const t = i / 15; return new THREE.Vector2(0.75 + 1.1 * t + 4.4 * t ** 6, t * 19); });
      const horn = new THREE.LatheGeometry(bell, 28), inner = new THREE.LatheGeometry(bell.map((v) => new THREE.Vector2(Math.max(0.1, v.x - 0.22), v.y)).reverse(), 28);
      put(m.red, horn, -8, 11, 0, 0, -1.45);
      put(m.dark, inner, -8, 11, 0, 0, -1.45);
      put(m.yellow, new THREE.TorusGeometry(6.2, 0.24, 8, 36).rotateY(1.5708), 10.8, 13.3, 0, 0, 0.12);
      for (const [hx, hy, hr] of [[-2, 11.7, 1.15], [4, 12.4, 1.55]] as const) put(m.dark, new THREE.TorusGeometry(hr, 0.14, 6, 20).rotateY(1.5708), hx, hy, 0, 0, 0.12);
      for (const x of [-5, 3]) {
        for (const z of [-1.7, 1.7]) put(m.dark, box(0.45, 5.5, 0.45), x, 8.9, z);
        put(m.dark, box(0.35, 0.35, 3.6), x, 8.8, 0);
      }
      put(m.steel, cyl(2.2, 2.2, 5.2, 18), -10, 9.3, 0);
      for (const z of [-6.5, 6.5]) { put(m.steel, cyl(1.7, 1.7, 7.2, 16), -10, 10.1, z); put(m.dark, cyl(0.3, 0.3, 4.4, 8), -10, 10.5, z * 0.5, 1.5708); }
      // Adjacent fog-light tower with gallery railing & lantern astragals.
      put(m.white, cyl(1.7, 2.55, 21, 20), -15, 10.5, 9);
      put(m.red, cyl(2.02, 2.24, 3.2, 20), -15, 13.5, 9);
      put(m.dark, cyl(2.65, 2.1, 0.75, 20), -15, 21.3, 9);
      put(m.dark, new THREE.TorusGeometry(2.52, 0.06, 5, 22).rotateX(1.5708), -15, 22.35, 9);
      for (let i = 0; i < 8; i++) { const t = (i / 8) * 6.2832; put(m.dark, cyl(0.05, 0.05, 0.9, 5), -15 + Math.cos(t) * 2.52, 21.9, 9 + Math.sin(t) * 2.52); }
      put(m.yellow, cyl(1.2, 1.2, 2.2, 14), -15, 22.8, 9);
      put(m.dark, dome(1.62), -15, 23.9, 9);
      put(m.dark, cyl(0.05, 0.1, 1.8, 6), -15, 26.2, 9);
      lamp(-15, 22.8, 9); lamp(6.4, 4.8, 0);
    } else if (s.k === 'clock') {
      // Grand waterfront market hall: gabled roof ridge, arched waterfront windows, prominent clock tower with clock face & hands.
      put(m.wood, box(41.2, 0.9, 117.2), 0, 0.45, 0);
      put(m.white, box(40, 10.8, 116), 0, 6.0, 0);
      put(m.wood, box(41.8, 1.05, 117.8), 0, 11.75, 0);
      // Clerestory monitor gallery & pitched gabled teal roof with ridge cresting.
      put(m.white, box(18, 5.2, 102), 0, 14.4, 0);
      put(m.dark, box(18.35, 2.3, 98), 0, 14.6, 0);
      for (let z = -48; z <= 48; z += 8) put(m.white, box(18.5, 2.5, 0.55), 0, 14.6, z);
      put(m.teal, new THREE.CylinderGeometry(10.8, 10.8, 106, 3, 1).rotateX(1.5708).scale(1.18, 0.42, 1), 0, 18.6, 0);
      put(m.white, box(0.75, 0.85, 107), 0, 21.25, 0);
      for (const z of [-53.1, 53.1]) put(m.wood, box(20.6, 0.7, 0.65), 0, 16.9, z);
      // Arched waterfront windows, pilaster piers & sloped awnings along both facades.
      for (let i = 0; i < 13; i++) {
        const z = -52 + i * 8.66;
        if (Math.abs(z) < 8) continue;
        for (const x of [-20.08, 20.08]) {
          const sx = Math.sign(x);
          put(m.dark, box(0.42, 5.4, 5.0), x, 3.2, z);
          put(m.dark, cyl(2.5, 2.5, 0.42, 18).rotateZ(1.5708), x, 5.9, z);
          // Arch mullion cross & white arch surround ring.
          put(m.white, box(0.48, 5.5, 0.24), x + sx * 0.04, 3.2, z);
          put(m.white, box(0.48, 0.24, 5.2), x + sx * 0.04, 5.85, z);
          put(m.white, new THREE.TorusGeometry(2.56, 0.16, 6, 16, Math.PI).rotateY(1.5708), x + sx * 0.1, 5.9, z);
          // Pilaster between bays & teal waterfront market awning with diagonal steel tie-rods.
          put(m.white, box(0.75, 10.6, 0.85), x, 6.0, z + 4.33);
          put(m.teal, box(3.2, 0.24, 6.2), x + sx * 1.65, 8.6, z, 0, -sx * 0.26);
          put(m.dark, box(2.5, 0.08, 0.08), x + sx * 1.25, 9.5, z - 2.6, 0, sx * 0.45);
          put(m.dark, box(2.5, 0.08, 0.08), x + sx * 1.25, 9.5, z + 2.6, 0, sx * 0.45);
        }
      }
      // Prominent clock tower with stepped cornices, belfry arcade, pyramidal spire & 4 detailed clock faces.
      put(m.white, box(13.2, 44.5, 13.2), 17, 22.25, 0);
      put(m.wood, box(14.6, 1.0, 14.6), 17, 12.2, 0);
      put(m.wood, box(14.8, 1.25, 14.8), 17, 31.0, 0);
      put(m.wood, box(15.0, 1.45, 15.0), 17, 44.5, 0);
      for (const u of [-4.6, 4.6]) for (const v of [-4.6, 4.6]) put(m.white, box(2.1, 8.2, 2.1), 17 + u, 49.1, v);
      put(m.dark, box(7.2, 7.6, 7.2), 17, 48.9, 0);
      put(m.wood, box(13.8, 1.1, 13.8), 17, 53.5, 0);
      put(m.teal, new THREE.CylinderGeometry(0.3, 8.6, 15.6, 4).rotateY(0.7854), 17, 61.6, 0);
      put(m.yellow, cyl(0.08, 0.22, 6.2, 6), 17, 71.4, 0);
      put(m.yellow, new THREE.SphereGeometry(0.85, 12, 8), 17, 69.8, 0);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.5708;
        const face = (mat: THREE.Material, g: THREE.BufferGeometry, d: number, y: number) => put(mat, at(g, d, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(a)), 17, y, 0);
        // Ornate clock bezel, crisp dial, 12 hour markers, center boss & distinct hands.
        face(m.dark, cyl(4.85, 4.85, 0.34, 32).rotateZ(1.5708), 6.62, 38);
        face(m.yellow, new THREE.TorusGeometry(4.65, 0.16, 6, 32).rotateY(1.5708), 6.76, 38);
        face(m.white, cyl(4.35, 4.35, 0.3, 32).rotateZ(1.5708), 6.76, 38);
        for (let hIdx = 0; hIdx < 12; hIdx++) {
          const ha = (hIdx / 12) * 6.2832, major = hIdx % 3 === 0;
          face(m.dark, at(box(0.14, major ? 0.65 : 0.38, major ? 0.24 : 0.14), 0, Math.cos(ha) * 3.65, Math.sin(ha) * 3.65, ha), 6.95, 38);
        }
        face(m.dark, cyl(0.34, 0.34, 0.28, 12).rotateZ(1.5708), 6.98, 38);
        face(m.dark, at(box(0.16, 3.25, 0.36), 0, 1.35, 0), 7.02, 38);
        face(m.dark, at(box(0.16, 0.44, 2.35), 0, 0, 0.95), 7.04, 38);
        for (const z of [-3, 0, 3]) face(m.dark, at(box(0.3, 8.2, 1.25), 0, 0, z), 6.65, 22.8);
      }
      lamp(17, 49, 0); lamp(17, 73.5, 0);
    } else if (s.k === 'wheel') {
      // Big observation wheel: rim truss, radial spokes, braced A-frame support legs, suspended passenger gondolas.
      const N = 24, Rr = 34, Ri = Rr * 0.87, cy = 40;
      for (const x of [-2.8, 2.8]) {
        put(m.white, new THREE.TorusGeometry(Rr, 0.46, 7, 72).rotateY(1.5708), x, cy, 0);
        put(m.white, new THREE.TorusGeometry(Ri, 0.28, 6, 60).rotateY(1.5708), x, cy, 0);
      }
      for (let i = 0; i < N; i++) {
        const t = (i / N) * 6.2832, tNext = ((i + 1) / N) * 6.2832, cz = Math.cos(t), sy = Math.sin(t);
        // Radial tension spokes & transverse rim cross-bars.
        for (const x of [-2.8, 2.8]) {
          put(m.white, at(cyl(0.13, 0.13, Rr, 5), 0, Rr / 2, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(t)), x, cy, 0);
          // Diagonal rim truss bracing between inner and outer rings.
          const y0 = cy + Math.sin(t) * Ri, z0 = Math.cos(t) * Ri, y1 = cy + Math.sin(tNext) * Rr, z1 = Math.cos(tNext) * Rr;
          const dy = y1 - y0, dz = z1 - z0, dLen = Math.hypot(dy, dz);
          put(m.steel, cyl(0.11, 0.11, dLen, 5), x, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(dz, dy));
        }
        put(m.steel, cyl(0.12, 0.12, 5.6, 5).rotateZ(1.5708), 0, cy + sy * Ri, cz * Ri);
        put(m.steel, cyl(0.14, 0.14, 5.8, 6).rotateZ(1.5708), 0, cy + sy * Rr, cz * Rr);
        // Suspended passenger gondola hanging vertically from the outer rim pivot.
        const gy = cy + sy * Rr, gz = cz * Rr, cab = [m.red, m.yellow, m.teal, m.pink][i % 4];
        for (const hx of [-1.45, 1.45]) put(m.steel, cyl(0.08, 0.08, 1.35, 5), hx, gy - 0.65, gz);
        put(m.white, box(3.5, 0.32, 2.5), 0, gy - 1.25, gz);
        put(m.dark, box(3.2, 1.15, 2.25), 0, gy - 1.95, gz);
        put(cab, box(3.45, 1.25, 2.45), 0, gy - 3.05, gz);
        if (i % 2) lamp(0, cy + sy * Rr, cz * Rr);
      }
      // Hub drum & braced A-frame support legs on timber boarding pier with ticket booth.
      put(m.dark, cyl(1.9, 1.9, 9.2, 18).rotateZ(1.5708), 0, cy, 0);
      put(m.white, cyl(2.35, 2.35, 1.1, 18).rotateZ(1.5708), 0, cy, 0);
      for (const x of [-5.2, 5.2]) {
        for (const z of [-16, 16]) {
          const L = Math.hypot(16, cy);
          put(m.steel, box(1.35, L, 1.35), x, cy / 2, z / 2, z > 0 ? -Math.atan2(16, cy) : Math.atan2(16, cy));
        }
        // Horizontal tie beams bracing each A-frame leg pair.
        put(m.steel, box(0.95, 0.95, 22.5), x, 12.5, 0);
        put(m.steel, box(0.85, 0.85, 13.5), x, 24.0, 0);
      }
      put(m.wood, box(19, 1.4, 46), 0, 0.7, 0);
      for (const z of [-22.6, 22.6]) put(m.white, box(18.6, 0.14, 0.14), 0, 2.35, z);
      put(m.red, box(5.4, 3.4, 8.4), 6.2, 3.0, -17);
      put(m.white, box(6.2, 0.35, 9.2), 6.2, 4.85, -17);
      put(m.dark, box(0.25, 1.3, 4.6), 3.45, 3.3, -17);
    } else {
      // Beach lifeguard hut: cross-braced stilts, planked deck, access ramp/stairs, overhanging pitched roof, rescue buoy & flagstaff.
      const wall = [m.teal, m.pink, m.yellow][n++ % 3], trim = [m.pink, m.yellow, m.teal][n % 3];
      for (const x of [-1.7, 1.7]) for (const z of [-1.7, 1.7]) put(m.white, box(0.22, 2.5, 0.22), x, 1.0, z);
      // Diagonal X-bracing between the stilt pilings.
      for (const z of [-1.7, 1.7]) { put(m.white, box(0.10, 3.8, 0.10), 0, 1.0, z, 0, 1.0); put(m.white, box(0.10, 3.8, 0.10), 0, 1.0, z, 0, -1.0); }
      for (const x of [-1.7, 1.7]) { put(m.white, box(0.10, 3.8, 0.10), x, 1.0, 0, 1.0); put(m.white, box(0.10, 3.8, 0.10), x, 1.0, 0, -1.0); }
      // Stilted timber deck & wraparound safety railings.
      put(m.wood, box(5.2, 0.18, 5.2), 0, 2.18, 0);
      for (const z of [-2.48, 2.48]) { put(trim, box(5.1, 0.1, 0.08), 0, 3.12, z); put(m.white, box(5.1, 0.06, 0.06), 0, 2.68, z); }
      put(trim, box(0.08, 0.1, 5.05), 2.48, 3.12, 0);
      put(m.white, box(0.06, 0.06, 5.05), 2.48, 2.68, 0);
      for (const z of [-2.48, 0, 2.48]) put(m.white, box(0.1, 0.96, 0.1), 2.48, 2.68, z);
      for (const x of [-2.48, 0]) for (const z of [-2.48, 2.48]) put(m.white, box(0.1, 0.96, 0.1), x, 2.68, z);
      // Access ramp with step cleats & side handrail descending from the rear deck.
      put(m.wood, box(5.4, 0.14, 1.25), -4.85, 1.08, 0, 0, 0.39);
      for (let i = 0; i < 6; i++) put(m.white, box(0.12, 0.08, 1.22), -2.75 - i * 0.82, 1.98 - i * 0.34, 0);
      for (const z of [-0.6, 0.6]) put(trim, box(5.4, 0.08, 0.08), -4.85, 1.92, z, 0, 0.39);
      // Cabin with wraparound observation windows, propped sun-shutter awnings & overhanging pitched roof.
      put(wall, box(3.0, 2.35, 3.2), -0.65, 3.42, 0);
      put(m.dark, box(0.10, 1.05, 2.45), 0.86, 3.75, 0);
      for (const z of [-1.62, 1.62]) put(m.dark, box(1.85, 0.95, 0.10), -0.35, 3.75, z);
      put(trim, box(1.1, 0.08, 2.65), 1.32, 4.32, 0, 0, -0.36);
      // Overhanging pitched roof with ridge cap.
      put(trim, box(2.75, 0.16, 4.35), 0.72, 4.92, 0, 0, -0.22);
      put(trim, box(2.75, 0.16, 4.35), -1.65, 4.92, 0, 0, 0.22);
      put(m.white, box(0.26, 0.22, 4.42), -0.46, 5.24, 0);
      // Rescue torpedo buoy on the railing, life ring, and tall beach warning flagstaff.
      put(m.red, cyl(0.14, 0.10, 0.95, 8), 2.55, 2.8, -1.2, 0.55);
      put(m.red, new THREE.TorusGeometry(0.32, 0.08, 6, 14).rotateY(1.5708), 2.56, 2.75, 1.15);
      put(m.white, cyl(0.04, 0.05, 3.5, 6), 1.75, 6.45, 1.75);
      put(m.red, box(0.04, 0.65, 1.15), 1.75, 7.75, 1.15);
    }
  }
  const group = new THREE.Group(); for (const K of kits.values()) group.add(...K.build().children);
  return { group, lights };
}

