// What the player's boats are put together from: colours, wheel, throttles, screens, radar, seats, cleats and camera pods.
import * as THREE from 'three';
import type { Glass } from '../dive.ts';
import { Kit, at, box, cyl, limb, lines, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { drawing, light } from '../level.ts';
import { Fused } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { Artifact } from './artifact.ts';

// More sections across the curved topsides on Full. Keep longitudes aligned with the chrome rail.
export const hullRows = (rows: number) => drawing.level === 'full' ? Math.round(rows * 1.5) : rows;
/** Planar texture coordinates in metres, for decks and cushions. */
export const planar = (g: THREE.BufferGeometry, sx: number, sz: number) => { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / sx; uv[i * 2 + 1] = p.getZ(i) / sz; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
export const swapUV = (g: THREE.BufferGeometry) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i)); return g; };

export interface Palette {
  gel: Finish; pearl: Finish; boot: Finish; foul: Finish; dark: Finish; glass: Finish;
  shell: Finish; steel: Finish; rubber: Finish; teak: Finish; plain: Finish;
  hide: Finish; tan: Finish; solar: Finish; led: Finish; warm: Finish; stone: Finish;
}

export interface BuildOut {
  wind: THREE.Mesh;
  screens: THREE.Group;
  radar: THREE.Mesh;
  wheel: THREE.Mesh;
  throttles: THREE.Mesh;
  artifact: Artifact;
  plateGeo: THREE.BufferGeometry;
  flagBase: P3;
  flagTop: P3;
  fendPts: { x: number; y: number; z: number; s: number }[];
  cleats: P3[];
  bow: P3;
  socket: P3;
  cabinPos: P3;
  lamps: Lamp[];
  helmEye: P3;
  platform: P3;
  wheelPos: P3;
}

/** Swept box block helper for angled pilothouse/windscreen/cowl forms. */
export function slopedBlock(w: number, h: number, l: number, rake: number, r = 0.12, aft = 0): THREE.BufferGeometry {
  const g = box(w, h, l, r);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5;
    const z = p.getZ(i);
    p.setZ(i, z + (z < 0 ? rake : -aft) * t);
    p.setX(i, p.getX(i) * (1 - 0.08 * t));
  }
  g.computeVertexNormals();
  return g;
}

/** What a boat's builder shares with the boat: the glass of her windows, the picture on her screens, and where the main one is. */
export interface Shell { pane: THREE.MeshPhysicalMaterial; screen: THREE.MeshBasicMaterial; glassAt: Glass | null }

export function makeWheel(P: Palette, uber: THREE.Material, pos: P3): THREE.Mesh {
  const full = drawing.level === 'full', sides = full ? 14 : light() ? 9 : 10;
  const grip = new THREE.TorusGeometry(0.19, 0.017, sides, full ? 72 : 36);
  // Run the leather seam around the inner lip. Two 62 cm panels close the loop at the spokes.
  const uv = grip.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) - 0.36) * 0.17, uv.getX(i) * 1.24);
  const rim = new Fused()
    .add(P.tan, grip)
    .add(P.steel, at(box(0.36, 0.030, 0.012, 0.005)), at(box(0.030, 0.19, 0.012, 0.005), 0, -0.09, 0))
    .add(P.dark, at(cyl(0.045, 0.045, 0.03, 18), 0, 0, 0, Math.PI / 2));
  // The index band turns with the wheel, so its angle can be read from the helm.
  rim.add(P.boot, new THREE.TorusGeometry(0.19, 0.0182, sides, 3, 0.11).rotateZ(Math.PI / 2 - 0.055));
  if (!light()) {
    // Machined centre boss with an inset enamel cap and six hex fasteners.
    rim.add(P.steel, at(cyl(0.043, 0.045, 0.006, 32), 0, 0, 0.017, Math.PI / 2));
    rim.add(P.gel, at(cyl(0.027, 0.029, 0.006, 32), 0, 0, 0.022, Math.PI / 2));
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * i / 3;
      rim.add(P.dark, at(cyl(0.0035, 0.0035, 0.003, 6), 0.036 * Math.cos(a), 0.036 * Math.sin(a), 0.021, Math.PI / 2));
    }
    // Rubber spoke inlays and an ivory compass needle.
    for (const side of [-1, 1]) rim.add(P.rubber, at(new THREE.BoxGeometry(0.082, 0.011, 0.004), side * 0.113, 0, 0.007));
    rim.add(P.boot, at(new THREE.ConeGeometry(0.008, 0.035, 4), 0, 0, 0.026));
  }
  const w = rim.build(uber);
  w.position.set(...pos);
  w.rotation.x = -0.5;
  return w;
}

/** Twin binnacle throttle levers pivoted at their base so Helm view shows live ahead/reverse thrust. */
export function makeThrottles(P: Palette, uber: THREE.Material, pos: P3, height = 0.16): THREE.Mesh {
  const levers = new Fused()
    .add(P.steel, at(cyl(0.012, 0.012, height, 8), -0.03, height * 0.5, 0), at(cyl(0.012, 0.012, height, 8), 0.03, height * 0.5, 0))
    .add(P.dark, at(new THREE.SphereGeometry(0.028, 10, 8), -0.03, height, 0), at(new THREE.SphereGeometry(0.028, 10, 8), 0.03, height, 0))
    .add(P.steel, at(cyl(0.014, 0.014, 0.09, 8), 0, height, 0, 0, 0, Math.PI / 2));
  if (!light()) for (const side of [-1, 1]) {
    levers.add(P.steel, at(cyl(0.014, 0.014, 0.006, 16), side * 0.056, height, 0, 0, 0, Math.PI / 2));
    levers.add(P.boot, at(new THREE.BoxGeometry(0.012, 0.005, 0.012), side * 0.03, height + 0.025, 0.007));
  }
  const t = levers.build(uber);
  t.position.set(...pos);
  return t;
}

export function makeScreens(shell: Shell, xR: number, xL: number, y: number, z: number, tilt = -0.35, w = 0.72, h = 0.4): THREE.Group {
  shell.glassAt = { x: xR, y, z, tilt, w, h };
  const a = new THREE.PlaneGeometry(w, h), b = a.clone();
  for (let i = 0; i < 4; i++) {
    a.attributes.uv.setX(i, a.attributes.uv.getX(i) / 2 + 0.5);
    b.attributes.uv.setX(i, b.attributes.uv.getX(i) / 2);
  }
  return new Kit().add(shell.screen, at(a, xR, y, z, tilt), at(b, xL, y, z, tilt)).build(false);
}

export function makeRadar(P: Palette, uber: THREE.Material, pos: P3, span = 0.62): THREE.Mesh {
  const r = new Fused()
    .add(P.pearl, limb([[-span, 0, 0], [0, 0, 0], [span, 0, 0]], [0.055, 0.07, 0.055], 0.7, 24, 10))
    .add(P.dark, at(box(span * 1.68, 0.03, 0.012, 0.005), 0, 0, -0.062))
    .build(uber);
  r.position.set(...pos);
  return r;
}

export function addHelmSeat(k: Fused, P: Palette, x: number, fl: number, z: number) {
  const met = (g: THREE.BufferGeometry) => planar(g, 1, 1);
  k.add(P.hide, met(at(box(0.54, 0.13, 0.52, 0.06), x, fl + 0.72, z)), at(box(0.44, 0.52, 0.10, 0.05), x, fl + 1.05, z + 0.29, -0.14), at(box(0.30, 0.15, 0.09, 0.04), x, fl + 1.41, z + 0.345, -0.14));
  k.add(P.tan, ...[1, -1].map((s) => at(box(0.09, 0.58, 0.17, 0.04), x + s * 0.255, fl + 1.02, z + 0.26, -0.14)), ...[1, -1].map((s) => at(box(0.08, 0.11, 0.5, 0.035), x + s * 0.27, fl + 0.80, z)));
  k.add(P.tan, at(box(0.50, 0.60, 0.07, 0.034), x, fl + 1.03, z + 0.345, -0.14));
  k.add(P.dark, at(box(0.50, 0.05, 0.46, 0.02), x, fl + 0.635, z));
  k.add(P.steel, at(cyl(0.05, 0.05, 0.6, 14), x, fl + 0.32, z), at(cyl(0.17, 0.19, 0.03, 20), x, fl + 0.02, z), tube([[x - 0.17, fl + 0.6, z - 0.2], [x - 0.17, fl + 0.32, z - 0.36], [x + 0.17, fl + 0.32, z - 0.36], [x + 0.17, fl + 0.6, z - 0.2]], 0.013, 24));
}

export function addCleats(k: Fused, P: Palette, H: ReturnType<typeof lines>, us: number[], xOff = 0): P3[] {
  const D = H.deck;
  for (const u of us) {
    for (const s of [1, -1]) {
      const x = s * (xOff + H.half(u) - 0.1), y = D(u) + 0.045, z = H.z(u);
      if (drawing.level === 'full') {
        k.add(P.rubber, at(new THREE.BoxGeometry(0.061, 0.006, 0.207), x, y - 0.006, z));
        for (const side of [-1, 1]) {
          k.add(P.dark, at(cyl(0.007, 0.007, 0.003, 8), x, y + 0.005, z + side * 0.077));
          k.add(P.steel, at(cyl(0.005, 0.005, 0.003, 6), x, y + 0.007, z + side * 0.077));
        }
      }
      k.add(P.steel, limb([[x, y + 0.065, z - 0.15], [x, y + 0.05, z], [x, y + 0.065, z + 0.15]], [0.010, 0.021, 0.010], 0.8, 12, 8), at(cyl(0.013, 0.018, 0.06, 10), x, y + 0.02, z - 0.045), at(cyl(0.013, 0.018, 0.06, 10), x, y + 0.02, z + 0.045), at(box(0.055, 0.008, 0.2, 0.003), x, y, z));
    }
  }
  return [us[0], us[1], us[1], us[2]].map((u): P3 => [xOff + H.half(u) - 0.1, D(u) + 0.11, H.z(u)]);
}

export function addCamPod(k: Fused, P: Palette, x: number, y: number, z: number, a: number) {
  const s = Math.sin(a), f = Math.cos(a), low = drawing.level !== 'full';
  k.add(P.dark, at(box(0.12, 0.10, 0.19, 0.042), x, y, z, 0, -a));
  k.add(P.steel, at(cyl(0.041, 0.041, 0.02, low ? 7 : 10), x + s * 0.095, y, z - f * 0.095, Math.PI / 2, 0, a));
  k.add(P.glass, at(new THREE.SphereGeometry(0.032, low ? 6 : 9, low ? 2 : 3, 0, 6.2832, 0, 1.571), x + s * 0.10, y, z - f * 0.10, -Math.PI / 2, 0, -a)); // only the half that shows
}
