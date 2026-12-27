// Life rafts and floating debris, drawn in both views from sim/flotsam.ts: one draw call for each sort of thing, and none when there is nothing about.
// Bow toward -Z, y up from the water, metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BITS, MOST, sunkBy } from '../sim/flotsam.ts';
import type { Bit, BitKind } from '../sim/flotsam.ts';
import { light } from './level.ts';
import { at, box, cyl, limb, surf } from './real/shapes.ts';

const C = { wood: 0x9b7348, pale: 0xb8926a, white: 0xeceeee, navy: 0x1b3a63, blue: 0x2463a8, orange: 0xef5a12, black: 0x16191d, red: 0xb3271c, cream: 0xe4dccb, tape: 0xdfe6ea, skin: 0xc08d68, dark: 0x7d5238, hair: 0x2b1d14, yellow: 0xf0b820, teal: 0x1f7f86 };
/** Everything in one shape, each part in its own colour. */
function painted(...parts: [number, ...THREE.BufferGeometry[]][]): THREE.BufferGeometry {
  const all: THREE.BufferGeometry[] = []; for (const [c, ...gs] of parts) for (const g of gs) { const q = g.index ? g.toNonIndexed() : g, k = new THREE.Color(c), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); for (const name of Object.keys(q.attributes)) if (name !== 'position' && name !== 'normal') q.deleteAttribute(name); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); all.push(q); }
  return mergeGeometries(all);
}
const hoop = (r: number, t: number, y: number, n = 28) => at(new THREE.TorusGeometry(r, t, light() ? 5 : 9, light() ? 12 : n), 0, y, 0, Math.PI / 2);
/** Someone sitting on the side of the raft in a life jacket, looking out over it. */
const sitter = (x: number, z: number, a: number, skin: number, trousers: number): [number, ...THREE.BufferGeometry[]][] => {
  const M = new THREE.Matrix4().makeRotationY(a).setPosition(x, 0.5, z), on = (g: THREE.BufferGeometry) => g.applyMatrix4(M), ball = (r: number, y: number, dz = 0) => at(new THREE.SphereGeometry(r, light() ? 7 : 14, light() ? 5 : 10), 0, y, dz);
  return [[C.orange, on(at(box(0.42, 0.46, 0.28, 0.09), 0, 0.36, 0))], [C.tape, on(at(box(0.43, 0.05, 0.29, 0.02), 0, 0.42, 0))], [C.navy, on(limb([[-0.21, 0.5, 0], [-0.27, 0.14, -0.2]], [0.055, 0.045], 1, 7, 7))], [skin, on(at(cyl(0.05, 0.055, 0.12, 8), 0, 0.62, 0)), on(ball(0.115, 0.76)), on(at(new THREE.SphereGeometry(0.05, 7, 5), -0.27, 0.12, -0.22))], [C.hair, on(ball(0.12, 0.785, 0.022))], [trousers, on(limb([[-0.1, 0.12, 0], [-0.12, 0.1, -0.42]], [0.08, 0.065], 1, 7, 7)), on(limb([[0.1, 0.12, 0], [0.12, 0.1, -0.42]], [0.08, 0.065], 1, 7, 7)), on(limb([[-0.12, 0.1, -0.42], [-0.12, -0.24, -0.46]], [0.065, 0.05], 1, 7, 7)), on(limb([[0.12, 0.1, -0.42], [0.12, -0.24, -0.46]], [0.065, 0.05], 1, 7, 7))]];
};
/** Where the waving arm starts on the raft, for each of the two aboard. */
const SHOULDERS: [number, number, number][] = [[0.63, 0.98, 0.2], [-0.21, 0.98, 0.2]];
const MAKE: Record<BitKind | 'arm', () => THREE.BufferGeometry> = {
  plank: () => painted([C.wood, at(box(0.24, 0.07, 2.1, 0.015), 0, 0.03, 0)], [C.pale, at(box(0.2, 0.06, 0.9, 0.015), 0.14, 0.08, 0.5, 0, 0.5)]),
  panel: () => { const f = (off: number) => (u: number, v: number): [number, number, number] => [(u - 0.5) * 1.5 + 0.09 * Math.sin(v * 9), 0.05 + 0.14 * Math.sin(u * Math.PI) + off, (v - 0.5) * 1.1 + 0.12 * Math.sin(u * 13)]; return painted([C.white, surf(9, 7, f(0.03), false), surf(9, 7, f(0), true)], [C.navy, surf(9, 2, (u, v) => { const p = f(0.036)(u, 0.18 + v * 0.16); return p; }, false)]); },
  drum: () => painted([C.blue, at(cyl(0.27, 0.27, 0.82, 16), 0, 0.06, 0, Math.PI / 2)], [C.navy, at(cyl(0.285, 0.285, 0.04, 16), 0, 0.06, -0.18, Math.PI / 2), at(cyl(0.285, 0.285, 0.04, 16), 0, 0.06, 0.18, Math.PI / 2)]),
  ring: () => painted([C.orange, hoop(0.3, 0.085, 0.04, 22)], [C.white, ...[0, 1, 2, 3].map((i) => { const a = (i / 4) * 6.283 + 0.4; return at(cyl(0.093, 0.093, 0.13, 10), Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3, Math.PI / 2, 0, a); })]),
  cushion: () => painted([C.cream, at(box(0.62, 0.15, 0.55, 0.07), 0, 0.05, 0)], [C.teal, at(box(0.635, 0.03, 0.565, 0.015), 0, 0.05, 0)]),
  cooler: () => painted([C.red, at(box(0.62, 0.3, 0.4, 0.04), 0, 0.03, 0)], [C.white, at(box(0.65, 0.09, 0.43, 0.03), 0, 0.21, 0)]),
  jacket: () => painted([C.orange, at(box(0.17, 0.1, 0.56, 0.05), -0.13, 0.04, 0), at(box(0.17, 0.1, 0.56, 0.05), 0.13, 0.04, 0), at(box(0.4, 0.11, 0.18, 0.05), 0, 0.05, 0.27)], [C.tape, at(box(0.44, 0.03, 0.05, 0.01), 0, 0.09, -0.08)]),
  raft: () => {
    // Two tubes, one on the other, a third across for a seat, and a tent over the back half. The front is open, with two of them looking out.
    const tent = (off: number) => (u: number, v: number): [number, number, number] => { const a = u * Math.PI, e = v * Math.PI * 0.5, r = 1.27 + off; return [Math.cos(a) * r * Math.cos(e), 0.5 + (1.05 + off) * Math.sin(e), 0.3 + Math.sin(a) * (r - 0.32) * Math.cos(e)]; };
    const arch = (y: number): THREE.BufferGeometry[] => [at(new THREE.TorusGeometry(1.25, 0.075, light() ? 5 : 8, light() ? 9 : 20, Math.PI), 0, y, 0.3)];
    return painted([C.black, hoop(1.32, 0.23, 0.05)], [C.orange, hoop(1.3, 0.2, 0.36), surf(18, 8, tent(0), true)], [C.yellow, surf(18, 8, tent(-0.03), false), ...arch(0.46)], [C.navy, at(cyl(1.2, 1.2, 0.04, 20), 0, 0.16, 0)], [C.black, at(cyl(0.18, 0.18, 2.2, 12), 0, 0.36, 0.24, 0, 0, Math.PI / 2)], [C.tape, ...[-0.7, 0, 0.7].map((a) => at(box(0.34, 0.06, 0.03, 0.01), Math.sin(a) * 1.495, 0.36, -Math.cos(a) * 1.495, 0, -a))], ...sitter(0.42, 0.2, 0, C.skin, C.navy), ...sitter(-0.42, 0.2, 0, C.dark, C.black));
  },
  arm: () => painted([C.navy, limb([[0, 0, 0], [0.05, 0.34, 0]], [0.055, 0.042], 1, 7, 7)], [C.skin, at(new THREE.SphereGeometry(0.055, 8, 6), 0.055, 0.38, 0)]),
};

/** Each view makes its own kind of material. */
export type FlotsamPaint = () => THREE.Material;
export class Floats {
  readonly group = new THREE.Group();
  private sorts = new Map<BitKind | 'arm', THREE.InstancedMesh>(); private n = new Map<THREE.InstancedMesh, number>(); private primed = false;
  private M = new THREE.Matrix4(); private A = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  constructor(paint: FlotsamPaint) {
    const m = paint(); m.side = THREE.DoubleSide;
    for (const k of [...BITS, 'arm'] as const) { const g = new THREE.InstancedMesh(MAKE[k](), m, k === 'raft' ? 24 : k === 'arm' ? 48 : MOST); g.count = 0; g.frustumCulled = false; g.castShadow = g.receiveShadow = true; g.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.sorts.set(k, g); this.group.add(g); }
  }
  /** `H` is the height of the sea at a place. */
  update(bits: readonly Bit[], x0: number, y0: number, clock: number, lead: number, H: (x: number, y: number) => number) {
    // Shown empty for the first picture, so that its shader is built while the game is loading and not when a boat goes down.
    if (!bits.length) { if (this.primed) this.group.visible = false; this.primed = true; return; }
    this.group.visible = true; const n = this.n; for (const g of this.sorts.values()) n.set(g, 0);
    const add = (k: BitKind | 'arm', M: THREE.Matrix4) => { const g = this.sorts.get(k)!, i = n.get(g)!; if (i < g.instanceMatrix.count) { g.setMatrixAt(i, M); n.set(g, i + 1); } };
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i], raft = b.k === 'raft'; if (b.t < 0 || Math.hypot(b.x - x0, b.y - y0) > (raft ? 1500 : 450)) continue;
      const x = b.x + b.vx * lead, y = b.y + b.vy * lead, w = raft ? 1.2 : 0.6, z = H(x, y), nx = (H(x + w, y) - H(x - w, y)) / (2 * w), ny = (H(x, y + w) - H(x, y - w)) / (2 * w), own = raft ? 0.03 : 0.1, ph = i * 2.4 + b.life;
      // Tipped with the slope of the water, whichever way it is turned.
      this.e.set(-ny + Math.sin(clock * 1.7 + ph) * own, 0, nx + Math.cos(clock * 1.3 + ph) * own); this.q.setFromEuler(this.e); this.A.makeRotationY(-b.h); this.M.compose(this.p.set(x, z - sunkBy(b) * (raft ? 2.4 : 0.9), -y), this.q, this.s.setScalar(b.size)).multiply(this.A); add(b.k, this.M);
      if (raft) SHOULDERS.forEach((at, j) => { this.A.makeRotationZ(j ? 0.25 + Math.sin(clock * 5.2 + ph) * 0.4 : -0.15 + Math.sin(clock * 6.4 + ph) * 0.5).setPosition(...at); add('arm', this.A.premultiply(this.M)); });
    }
    for (const [g, k] of n) { g.count = k; g.visible = k > 0; if (k) g.instanceMatrix.needsUpdate = true; }
  }
}
