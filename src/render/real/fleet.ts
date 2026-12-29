// Draws any number of the cars in cars3d.ts: close ones in full, the rest in plainer shapes with the same paintwork.
// Whoever has cars to show calls start(), add() for each, then finish(). Traffic and parked cars both do.
import * as THREE from 'three';
import { drawing } from '../level.ts';
import { CAR_SHADE, carShade } from './carshade.ts';
import { carBody, CARS, kindOf } from './cars3d.ts';
import { coachwork } from './coachwork.ts';
import { contacts } from './contact.ts';
import { inView } from './inview.ts';

/** How far off each shape gives way to the next one down, nearest first. */
const REACH: Record<string, { detail: 0 | 1 | 2; to: number }[]> = { full: [{ detail: 2, to: 34 }, { detail: 1, to: 95 }, { detail: 0, to: Infinity }], balanced: [{ detail: 1, to: 26 }, { detail: 0, to: Infinity }] };
interface Batch { mesh: THREE.InstancedMesh; look: THREE.InstancedBufferAttribute; drive: THREE.InstancedBufferAttribute }

export class Fleet {
  readonly group = new THREE.Group(); private batches: Batch[][]; private under: THREE.InstancedMesh; private steps = REACH[drawing.level] ?? REACH.balanced; private x = 0; private y = 0; private most: number; private taxis: number;
  /** `taxis` is the share of saloons that are taxis, and `sun` whether each throws its own soft shadow. */
  constructor(most: number, taxis: number, sun: boolean) {
    this.most = most; this.taxis = taxis; const dyn = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.batches = this.steps.map(({ detail }) => CARS.map((_, kind) => {
      const g = carBody(kind, detail), look = dyn(1), drive = dyn(3); g.setAttribute('aS', look); g.setAttribute('aDrive', drive);
      const mesh = new THREE.InstancedMesh(g, coachwork(kind, detail === 0), most); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; this.group.add(mesh); return { mesh, look, drive };
    }));
    this.under = contacts(most, [0.93, 2.3, 1.5], dyn(16), sun); this.group.add(this.under);
  }
  /** Those near the camera, seen or not, for the shade they throw in lamplight: see carshade.ts. */ readonly near: [number, number, number, number, number, number][] = [];
  start(x: number, y: number) { this.x = x; this.y = y; this.near.length = 0; this.under.count = 0; for (const l of this.batches) for (const b of l) b.mesh.count = 0; }
  /** The matrix at `o` in `m`, a number from 0 to 1 that says which car it is, then how far its wheels have turned, whether it brakes, and its speed, or less than 0 with nobody in it. */
  add(m: ArrayLike<number>, o: number, look: number, spin: number, brake: number, speed: number) {
    if (carShade() && Math.hypot(m[o + 12] - this.x, -m[o + 14] - this.y) < CAR_SHADE + 4) { const l = Math.hypot(m[o + 8], m[o + 10]) || 1; this.near.push([m[o + 12], m[o + 14], m[o + 13], m[o + 8] / l, m[o + 10] / l, kindOf(look)]); }
    if (this.under.count >= this.most || !inView(m[o + 12], -m[o + 14], 7)) return; const kind = kindOf(look), r = Math.hypot(m[o + 12] - this.x, -m[o + 14] - this.y), b = this.batches[this.steps.findIndex((s) => r < s.to)][kind], i = b.mesh.count++, u = this.under.count++;
    const own = (look * 97.31) % 1, to = b.mesh.instanceMatrix.array as Float32Array, flat = this.under.instanceMatrix.array as Float32Array; for (let k = 0; k < 16; k++) to[i * 16 + k] = flat[u * 16 + k] = m[o + k];
    b.look.setX(i, kind === 1 && (look * 211.7) % 1 < this.taxis ? 1 + own * 0.999 : own * 0.999); b.drive.setXYZ(i, spin, brake, speed);
  }
  finish() { for (const l of this.batches) for (const b of l) { b.mesh.visible = b.mesh.count > 0; if (b.mesh.count) b.mesh.instanceMatrix.needsUpdate = b.look.needsUpdate = b.drive.needsUpdate = true; } this.under.visible = this.under.count > 0; this.under.instanceMatrix.needsUpdate = true; }
  /** How many cars there are and where, for tests. */
  get shown(): number { return this.batches.flat().reduce((n, b) => n + b.mesh.count, 0); }
}
/** Taxis are everywhere in the harbor city and rare in the rest. */
export const taxiShare = (harbor: boolean, parked = false): number => (harbor ? (parked ? 0.36 : 0.68) : parked ? 0 : 0.08);
