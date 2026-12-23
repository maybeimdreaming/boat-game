// A few closed garbage bags: by the cockpit steps, over the side, and in the water for a while. Drawn in both views.
import * as THREE from 'three';
import type { Rides } from '../sim/rides.ts';

const KEEP = 6, FALL = 0.7, SINK = 13, STAY = 75, SOLE = 0.66;
/** Where they wait on the cockpit floor, clear of the way to the seats, and how each is turned. */
const PILE = [[-0.62, 2.18, 0.4], [0.02, 2.12, 2.1], [-0.30, 2.62, 1.2], [0.42, 2.26, 3.5], [-0.28, 2.2, 5.1]] as const;
/** Full, creased, and tied at the neck. */
function bag(): THREE.BufferGeometry {
  const p = [[0, 0], [0.20, 0.01], [0.285, 0.10], [0.30, 0.21], [0.255, 0.34], [0.15, 0.44], [0.045, 0.485], [0.032, 0.505], [0.075, 0.56], [0.10, 0.60], [0.03, 0.575], [0, 0.565]].map(([r, h]) => new THREE.Vector2(r, h)), g = new THREE.LatheGeometry(p, 26), q = g.attributes.position;
  for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), up = Math.min(1, y / 0.5), k = 1 + 0.055 * Math.sin(a * 5 + y * 9) + 0.035 * Math.sin(a * 9 - y * 17) + 0.10 * up * Math.sin(a * 7) * (y > 0.3 ? 1 : 0); q.setXYZ(i, Math.cos(a) * r * k, y * (1 + 0.03 * Math.sin(a * 3)), Math.sin(a) * r * k); }
  g.computeVertexNormals(); return g;
}

export class Bags {
  readonly group = new THREE.Group(); private pile: THREE.Mesh[]; private wet: THREE.Mesh[]; private hit = new Set<number>();
  constructor(m: THREE.Material, boat: THREE.Object3D) {
    const g = bag(), one = (to: THREE.Object3D) => { const q = new THREE.Mesh(g, m); q.castShadow = true; q.visible = false; to.add(q); return q; }; this.pile = PILE.map(([x, z, a]) => { const q = one(boat); q.position.set(x, SOLE, z); q.rotation.y = a; return q; }); this.wet = Array.from({ length: KEEP }, () => one(this.group));
  }
  /** `t` is the sim's clock, `sea` the height of the water at a place, and `plop` is told where each one lands. */
  update(rides: Rides | null, t: number, sea: (x: number, y: number) => number, plop?: (x: number, y: number) => void) {
    const r = rides?.ride, o = r?.odd, aboard = !!o && r!.parties[0]?.on && !r!.parties[0].out, left = aboard ? o!.bags - o!.gone : 0; this.pile.forEach((q, i) => { q.visible = i < left; });
    const l = rides?.guest?.bags ?? []; this.wet.forEach((q, i) => {
      const b = l[l.length - 1 - i], age = b ? t - b.t : -1, still = b?.stay ? STAY : SINK; q.visible = age >= 0 && age < still + 9; if (!b || !q.visible) return; const k = Math.min(1, age / FALL), up = 1.75 * (1 - k * k) + 0.9 * k * (1 - k);
      if (k >= 1 && !this.hit.has(b.t)) { this.hit.add(b.t); if (age < 2) plop?.(b.x, b.y); } const down = Math.max(0, age - still) * 0.11, w = sea(b.x, b.y);
      q.position.set(b.fx + (b.x - b.fx) * k, k < 1 ? Math.max(w - 0.2, up) : w - 0.24 - down + 0.04 * Math.sin(age * 1.9 + i), -(b.fy + (b.y - b.fy) * k)); q.rotation.set(k < 1 ? k * 2.2 : 0.5 + 0.12 * Math.sin(age * 1.3 + i), b.t * 3 + age * 0.05, k < 1 ? k : 0.35 + 0.1 * Math.sin(age * 1.7));
    });
  }
}
