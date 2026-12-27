// The four big wheels she drives on ashore. They swing out from her sides, roll, steer and ride over bumps.
import * as THREE from 'three';
import type { BoatSpec } from '../sim/boats.ts';
import { rideOf, wheelAt } from '../sim/shore.ts';
import type { Wheels } from '../sim/shore.ts';
import { Kit, at, box, cyl } from './real/shapes.ts';

/** How big each wheel is, in metres from the middle to the ground, and how wide. */
export const TYRE = 0.92, WIDE = 0.66;
type Paint = (color: number, roughness: number, metalness: number) => THREE.Material;

export class WheelSet {
  readonly group = new THREE.Group(); readonly id: BoatSpec['id']; private spec: BoatSpec; private legs: { hub: THREE.Group; spin: THREE.Group; arm: THREE.Mesh; side: number }[] = []; private mats: THREE.Material[]; private shade: THREE.Mesh | null = null;
  /** `paint` makes a material the way the view it is for likes them. */
  constructor(spec: BoatSpec, paint: Paint, shadow = true) {
    this.id = spec.id; this.spec = spec; const rubber = paint(0x17181a, 0.92, 0), metal = paint(0xb9bec4, 0.32, 0.75), dark = paint(0x2a2e33, 0.5, 0.5), trim = paint(spec.accentColor, 0.4, 0.1); this.mats = [rubber, metal, dark, trim];
    const K = new Kit(), R = TYRE, W = WIDE, h = Math.PI / 2;
    // A fat tyre with rounded shoulders, and chunky blocks staggered left and right.
    K.add(rubber, at(new THREE.LatheGeometry([[0.52, -W / 2 + 0.03], [0.72, -W / 2], [0.84, -W / 2 + 0.05], [0.88, -W / 2 + 0.14], [0.88, W / 2 - 0.14], [0.84, W / 2 - 0.05], [0.72, W / 2], [0.52, W / 2 - 0.03]].map(([r, y]) => new THREE.Vector2(r * R / 0.92, y)), 30), 0, 0, 0, 0, 0, h));
    for (let i = 0; i < 18; i++) for (const s of [-1, 1]) { const g = box(W * 0.46, 0.09, 0.17, 0.02); at(g, s * W * 0.25, R - 0.045, 0, 0, s * 0.35, 0); K.add(rubber, at(g, 0, 0, 0, ((i + (s > 0 ? 0.5 : 0)) / 18) * Math.PI * 2)); }
    K.add(dark, at(cyl(0.53, 0.53, W * 0.62, 22), 0, 0, 0, 0, 0, h)); for (const s of [-1, 1]) { K.add(metal, at(new THREE.TorusGeometry(0.5, 0.045, 8, 26), s * W * 0.42, 0, 0, 0, h), at(cyl(0.16, 0.16, 0.12, 14), s * W * 0.38, 0, 0, 0, 0, h)); K.add(trim, at(cyl(0.09, 0.09, 0.16, 12), s * W * 0.4, 0, 0, 0, 0, h)); for (let i = 0; i < 6; i++) { const g = box(0.06, 0.42, 0.11, 0.02); at(g, s * W * 0.36, 0.3, 0); K.add(metal, at(g, 0, 0, 0, (i / 6) * Math.PI * 2)); } }
    if (!shadow) { this.shade = this.blot(spec); this.group.add(this.shade); } const wheel = K.build(shadow); const strut = at(cyl(0.1, 0.12, 1, 10), 0, 0.5, 0); // stretched between hull and hub
    for (const [x] of wheelAt(spec)) { const hub = new THREE.Group(), spin = wheel.clone(), arm = new THREE.Mesh(strut, dark); arm.castShadow = shadow; hub.add(spin); this.group.add(hub, arm); this.legs.push({ hub, spin, arm, side: Math.sign(x) }); }
  }
  /** A soft dark patch on the ground, for views without shadows. */
  private blot(s: BoatSpec): THREE.Mesh {
    const p: number[] = [], c: number[] = [], N = 28, y = -rideOf(s) + 0.1, at = (i: number, k: number, a: number) => { const t = (i / N) * Math.PI * 2; p.push(Math.sin(t) * (s.beam / 2 + 0.5) * k, y, Math.cos(t) * (s.length / 2) * k); c.push(0, 0, 0, a); };
    for (let i = 0; i < N; i++) { p.push(0, y, 0); c.push(0, 0, 0, 0.55); at(i, 0.75, 0.5); at(i + 1, 0.75, 0.5); at(i, 0.75, 0.5); at(i, 1.25, 0); at(i + 1, 1.25, 0); at(i, 0.75, 0.5); at(i + 1, 1.25, 0); at(i + 1, 0.75, 0.5); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false }); this.mats.push(m); const q = new THREE.Mesh(g, m); q.renderOrder = 22; return q;
  }
  private up = new THREE.Vector3(0, 1, 0); private d = new THREE.Vector3(); private a = new THREE.Vector3();
  update(w: Wheels, _dt: number) {
    const t = w.down, k = t * t * (3 - 2 * t), ride = rideOf(this.spec); this.group.visible = t > 0; if (this.shade) this.shade.visible = w.on && !w.air;
    wheelAt(this.spec).forEach(([x, f], i) => {
      const l = this.legs[i], out = l.side * (Math.abs(x) - (1 - k) * 1.1), y = -ride + TYRE + w.give[i] * k + (1 - k) * 1.5; l.hub.position.set(out, y, -f); l.hub.scale.setScalar(0.25 + 0.75 * k); l.hub.rotation.y = -w.steer * (i < 2 ? 1 : -1) * k; l.spin.rotation.x = -w.rolled / TYRE;
      this.a.set(l.side * this.spec.beam * 0.36, 0.35, -f); this.d.copy(l.hub.position).sub(this.a); const L = this.d.length(); l.arm.position.copy(this.a); l.arm.scale.set(1, L, 1); l.arm.quaternion.setFromUnitVectors(this.up, this.d.multiplyScalar(1 / (L || 1)));
    });
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); for (const m of this.mats) m.dispose(); }
}
