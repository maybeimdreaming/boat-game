// Deck cargo drawn in both views: Deckster's closed garbage bags (by the cockpit steps and overboard)
// and strapped Harbor Express parcel crates while a parcel run is aboard.
import * as THREE from 'three';
import type { BoatId } from '../sim/boats.ts';
import type { Rides } from '../sim/rides.ts';

const KEEP = 6, FALL = 0.7, SINK = 13, STAY = 75;
/** Per-hull cockpit sole elevation and bag resting positions, clear of seats and walkways. */
export const BAG_STOW: Record<BoatId, { sole: number; pile: readonly (readonly [number, number, number])[] }> = {
  yacht:     { sole: 0.66, pile: [[-0.62, 2.18, 0.4], [0.02, 2.12, 2.1], [-0.30, 2.62, 1.2], [0.42, 2.26, 3.5], [-0.28, 2.2, 5.1]] },
  runabout:  { sole: 0.56, pile: [[-0.36, 1.12, 0.5], [0.22, 1.08, 2.0], [-0.08, 1.46, 1.3], [0.42, 1.36, 3.4], [-0.38, 1.48, 5.0]] },
  catamaran: { sole: 1.47, pile: [[-0.56, 0.15, 0.4], [0.08, 0.05, 2.2], [-0.24, 0.52, 1.1], [0.46, 0.28, 3.6], [-0.42, 0.62, 4.9]] },
  launch:    { sole: 0.92, pile: [[-0.52, 1.85, 0.4], [0.12, 1.78, 2.1], [-0.20, 2.28, 1.2], [0.48, 1.98, 3.5], [-0.36, 2.38, 5.1]] },
};
/** Per-hull Harbor Express parcel crate stow [x, z, yaw], resting cleanly on `BAG_STOW[boatId].sole`. */
export const PARCEL_STOW: Record<BoatId, readonly [number, number, number]> = {
  yacht:     [-0.14, 2.42, 0.12],
  runabout:  [-0.02, 1.18, -0.06],
  catamaran: [0.0, 0.45, 0.06],
  launch:    [-0.08, 2.12, -0.10],
};
/** Full, creased, and tied at the neck. */
function bag(): THREE.BufferGeometry {
  const p = [[0, 0], [0.20, 0.01], [0.285, 0.10], [0.30, 0.21], [0.255, 0.34], [0.15, 0.44], [0.045, 0.485], [0.032, 0.505], [0.075, 0.56], [0.10, 0.60], [0.03, 0.575], [0, 0.565]].map(([r, h]) => new THREE.Vector2(r, h)), g = new THREE.LatheGeometry(p, 26), q = g.attributes.position;
  for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), up = Math.min(1, y / 0.5), k = 1 + 0.055 * Math.sin(a * 5 + y * 9) + 0.035 * Math.sin(a * 9 - y * 17) + 0.10 * up * Math.sin(a * 7) * (y > 0.3 ? 1 : 0); q.setXYZ(i, Math.cos(a) * r * k, y * (1 + 0.03 * Math.sin(a * 3)), Math.sin(a) * r * k); }
  g.computeVertexNormals(); return g;
}

/** Single-draw-call strapped wooden & waterproof Harbor Express parcel crate stack (base sits at y = 0). */
function parcelStack(): THREE.BufferGeometry {
  const parts: { g: THREE.BufferGeometry; c: number }[] = [];
  const put = (c: number, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    parts.push({ g, c });
  };
  const WOOD = 0xc59254, TRIM = 0x8f6332, BOX2 = 0xd6b078, CASE = 0xdf6420, STRAP = 0x1c222a, LABEL = 0xf4f1e8;
  // Main marine timber crate (0.72 x 0.42 x 0.54) with corner battens and a white shipping label.
  put(WOOD, 0.72, 0.40, 0.54, -0.14, 0.21, 0.02, 0.04);
  for (const sx of [-0.34, 0.34]) put(TRIM, 0.06, 0.43, 0.56, -0.14 + sx * 0.99, 0.215, 0.02 - sx * 0.04, 0.04);
  put(LABEL, 0.22, 0.14, 0.015, -0.14, 0.26, 0.295, 0.04);
  // Secondary cardboard parcel strapped alongside.
  put(BOX2, 0.42, 0.32, 0.44, 0.40, 0.16, -0.04, -0.16);
  put(LABEL, 0.16, 0.10, 0.015, 0.40, 0.20, 0.18, -0.16);
  // High-vis waterproof Express case stacked on top of the main crate.
  put(CASE, 0.48, 0.24, 0.36, -0.10, 0.53, 0.0, -0.12);
  put(LABEL, 0.18, 0.08, 0.015, -0.10, 0.54, 0.185, -0.12);
  // Dark nylon tie-down straps cinching the stack to the deck.
  put(STRAP, 0.045, 0.67, 0.58, -0.26, 0.335, 0.01, 0.04);
  put(STRAP, 0.045, 0.67, 0.58, 0.04, 0.335, 0.0, 0.04);
  put(STRAP, 0.44, 0.34, 0.04, 0.40, 0.17, -0.04, -0.16);

  let verts = 0;
  for (const p of parts) verts += p.g.attributes.position.count;
  const pos = new Float32Array(verts * 3), nrm = new Float32Array(verts * 3), col = new Float32Array(verts * 3);
  const tmp = new THREE.Color();
  let off = 0;
  for (const p of parts) {
    const gp = p.g.attributes.position, gn = p.g.attributes.normal, n = gp.count;
    tmp.setHex(p.c);
    for (let i = 0; i < n; i++) {
      const k = (off + i) * 3;
      pos[k] = gp.getX(i); pos[k + 1] = gp.getY(i); pos[k + 2] = gp.getZ(i);
      nrm[k] = gn.getX(i); nrm[k + 1] = gn.getY(i); nrm[k + 2] = gn.getZ(i);
      col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b;
    }
    off += n;
    p.g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

export class Bags {
  readonly group = new THREE.Group();
  readonly parcel: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private parcelGeo: THREE.BufferGeometry;
  private ownParcelMat: THREE.Material | null = null;
  private pile: THREE.Mesh[];
  private wet: THREE.Mesh[];
  private hit = new Set<number>();

  constructor(m: THREE.Material, boat: THREE.Object3D, boatId: BoatId = 'yacht', parcelMat?: THREE.Material) {
    const stow = BAG_STOW[boatId], g = (this.geo = bag()), one = (to: THREE.Object3D) => { const q = new THREE.Mesh(g, m); q.castShadow = true; q.visible = false; to.add(q); return q; };
    this.pile = stow.pile.map(([x, z, a]) => { const q = one(boat); q.position.set(x, stow.sole, z); q.rotation.y = a; return q; });
    this.wet = Array.from({ length: KEEP }, () => one(this.group));
    this.parcelGeo = parcelStack();
    const pm = parcelMat ?? (this.ownParcelMat = new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.parcel = new THREE.Mesh(this.parcelGeo, pm);
    const [px, pz, pyaw] = PARCEL_STOW[boatId];
    this.parcel.position.set(px, stow.sole, pz);
    this.parcel.rotation.y = pyaw;
    if (boatId === 'runabout') this.parcel.scale.setScalar(0.82);
    this.parcel.castShadow = this.parcel.receiveShadow = true;
    this.parcel.visible = false;
    boat.add(this.parcel);
  }
  dispose() {
    for (const q of this.pile) q.removeFromParent();
    for (const q of this.wet) q.removeFromParent();
    this.parcel.removeFromParent();
    this.geo.dispose();
    this.parcelGeo.dispose();
    this.ownParcelMat?.dispose();
  }
  /** `t` is the sim's clock, `sea` the height of the water at a place, and `plop` is told where each one lands. */
  update(rides: Rides | null, t: number, sea: (x: number, y: number) => number, plop?: (x: number, y: number) => void) {
    const r = rides?.ride, o = r?.odd, aboard = !!o && r!.parties[0]?.on && !r!.parties[0].out, left = aboard ? o!.bags - o!.gone : 0; this.pile.forEach((q, i) => { q.visible = i < left; });
    this.parcel.visible = !!r && !r.void && r.gig?.kind === 'parcel' && !!r.parties[0]?.on && !r.parties[0].out;
    const l = rides?.guest?.bags ?? []; this.wet.forEach((q, i) => {
      const b = l[l.length - 1 - i], age = b ? t - b.t : -1, still = b?.stay ? STAY : SINK; q.visible = age >= 0 && age < still + 9; if (!b || !q.visible) return; const k = Math.min(1, age / FALL), up = 1.75 * (1 - k * k) + 0.9 * k * (1 - k);
      if (k >= 1 && !this.hit.has(b.t)) { this.hit.add(b.t); if (age < 2) plop?.(b.x, b.y); } const down = Math.max(0, age - still) * 0.11, w = sea(b.x, b.y);
      q.position.set(b.fx + (b.x - b.fx) * k, k < 1 ? Math.max(w - 0.2, up) : w - 0.24 - down + 0.04 * Math.sin(age * 1.9 + i), -(b.fy + (b.y - b.fy) * k)); q.rotation.set(k < 1 ? k * 2.2 : 0.5 + 0.12 * Math.sin(age * 1.3 + i), b.t * 3 + age * 0.05, k < 1 ? k : 0.35 + 0.1 * Math.sin(age * 1.7));
    });
  }
}
