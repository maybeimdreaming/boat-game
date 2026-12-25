// A locked compartment in the port end of the dash, and what was in it all along.
import * as THREE from 'three';
import { at, box, cyl } from './shapes.ts';
import { paintTablet } from '../../ui/tablet.ts';

const OPEN_S = 0.8, RISE_S = 1.5, WIDE = 0.23, TALL = WIDE * (820 / 600);
export class Artifact {
  readonly group = new THREE.Group(); private door = new THREE.Group(); private slab = new THREE.Group(); private t = -1;
  private from = new THREE.Vector3(-0.86, -0.05, -0.02); private to: THREE.Vector3; private c = document.createElement('canvas'); private tex: THREE.CanvasTexture; private painted = -9;
  /** `dy` is the height of the top of the dash. */
  constructor(dy: number) {
    const face = new THREE.Group(), std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), hide = std(0x8a5432, 0.6), steel = std(0xcfd5d8, 0.25, 0.9), dark = std(0x0b0d0f, 0.9), add = (g: THREE.Object3D, m: THREE.Material, ...q: THREE.BufferGeometry[]) => { for (const v of q) { const e = new THREE.Mesh(v, m); e.receiveShadow = true; g.add(e); } };
    this.group.position.set(0, dy - 0.17, -1.12); this.group.rotation.x = 0.10; face.position.z = 0.362; this.group.add(face); // the after face of the dash
    add(face, dark, at(box(0.44, 0.25, 0.012, 0.004), -0.86, -0.04, 0)); this.door.position.set(-0.86, -0.165, 0.008); face.add(this.door); // hinged along its lower edge
    add(this.door, hide, at(box(0.45, 0.26, 0.018, 0.008), 0, 0.125, 0.006)); add(this.door, steel, at(box(0.085, 0.115, 0.010, 0.004), 0.14, 0.14, 0.018), at(box(0.10, 0.016, 0.022, 0.006), -0.11, 0.215, 0.022)); add(this.door, dark, ...Array.from({ length: 12 }, (_, i) => at(cyl(0.008, 0.008, 0.006, 10), 0.114 + (i % 3) * 0.026, 0.18 - Math.floor(i / 3) * 0.026, 0.025, Math.PI / 2)));
    // The tablet: a thin dark slab with a picture on it.
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.paint(0); const lit = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, TALL), new THREE.MeshBasicMaterial({ map: this.tex })); lit.position.z = 0.0068; add(this.slab, std(0x2b3035, 0.35, 0.7), box(WIDE + 0.022, TALL + 0.022, 0.012, 0.005)); this.slab.add(lit); this.slab.visible = false;
    this.to = new THREE.Vector3(-0.88, 0.215 + TALL / 2, 0.30); face.add(this.slab); this.to.z -= face.position.z;
  }
  private paint(t: number) { paintTablet(this.c, 512, t); this.tex.needsUpdate = true; this.painted = t; }
  /** True while the compartment open/rise reveal cutscene is actively playing. */
  get revealing() { return this.t >= 0 && this.t < 90; }
  /** Shut, standing on the dash, or on its way from one to the other. */
  set(found: boolean, now = false) { this.t = !found ? -1 : now ? 99 : this.t < 0 ? 0 : this.t; }
  update(clock: number, dt: number) {
    if (this.t < 0) { this.slab.visible = false; this.door.rotation.x = 0; return; } this.t += dt; const ease = (x: number) => { const q = Math.min(1, Math.max(0, x)); return q * q * (3 - 2 * q); }, a = ease(this.t / OPEN_S), b = ease((this.t - OPEN_S * 0.8) / RISE_S);
    this.door.rotation.x = 1.75 * a * (this.t > 90 ? 0 : 1); /* shut again once it is empty */ this.slab.visible = a > 0.5; this.slab.position.lerpVectors(this.from, this.to, b); this.slab.position.z += Math.sin(b * Math.PI) * 0.26; this.slab.rotation.x = -0.40 * b; this.slab.scale.setScalar(0.62 + 0.38 * b); if (Math.abs(clock - this.painted) > 0.25) this.paint(clock);
  }
}
