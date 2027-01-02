import * as THREE from 'three';
import { colors, type Captain } from '../fleet.ts';
import { jinxed } from '../sim/jinx.ts';
import { ownBoat } from './models.ts';
import type { OtherBoat, OtherBoats } from './real/otherboats.ts';

/** A sock as long as a man, hung from the mast by its cuff in place of the flag. The one who flies it does not see it. */
function sock(knit: THREE.Material, trim: THREE.Material) {
  const all = new THREE.Group(), put = (g: THREE.BufferGeometry, m: THREE.Material, y: number, z: number, lie = 0) => { const o = new THREE.Mesh(g, m); o.position.set(0, y, z); o.rotation.x = lie; all.add(o); };
  put(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 14), trim, 0, 0);
  put(new THREE.CylinderGeometry(0.31, 0.3, 1.3, 14), knit, -0.75, 0);
  put(new THREE.CylinderGeometry(0.325, 0.325, 0.16, 14), trim, -0.55, 0);
  put(new THREE.SphereGeometry(0.34, 14, 10), trim, -1.42, 0);
  put(new THREE.CylinderGeometry(0.3, 0.32, 0.8, 14), knit, -1.46, 0.42, Math.PI / 2);
  put(new THREE.SphereGeometry(0.31, 14, 10), trim, -1.46, 0.84);
  all.position.set(0, 4.85, 0.42);
  return all;
}

// Only how they look. What happens when they meet is in src/sim/mates.ts.
export class FleetView {
  private models = new Map<number, { boat: string; socked: boolean; group: THREE.Group; nose: number; fine: OtherBoat | null; materials: THREE.Material[] }>();

  /** `others`: the finer boats of the real view, once it has them. */
  update(scene: THREE.Scene, players: Captain[], x: number, y: number, others: OtherBoats | null = null) {
    for (const [id, model] of this.models) {
      if (players.some(p => p.id === id && p.boat === model.boat && jinxed(p.name) === model.socked) && (model.fine || !others?.ready)) continue;
      model.group.removeFromParent(); model.fine?.dispose();
      model.group.traverse(o => { if (o instanceof THREE.Mesh && !o.userData.shared) o.geometry.dispose(); });
      model.materials.forEach(m => m.dispose());
      this.models.delete(id);
    }
    for (const p of players) {
      let model = this.models.get(p.id);
      const distance = Math.hypot(p.x - x, p.y - y);
      // Two people may start on the very same berth.
      if (distance > 1800 || distance < 2) {
        if (model) model.group.visible = false;
        continue;
      }
      if (!model) {
        const body = new THREE.MeshStandardMaterial({ color: colors[p.id - 1] });
        const glass = new THREE.MeshStandardMaterial({ color: 0x223549 });
        const deck = new THREE.MeshStandardMaterial({ color: 0xfff4da });
        const fine = others?.make(p.boat, new THREE.Color(colors[p.id - 1]).getHex(), { lit: true }) ?? null, group = fine ? new THREE.Group().add(fine.group) : ownBoat(body, glass, deck, false, p.boat);
        // The pole stands on the roof, and its top is where it always was.
        const [foot, aft] = fine ? fine.entry.roof : [2, 0], mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 5 - foot), deck);
        mast.position.set(0, (5 + foot) / 2, aft);
        const socked = jinxed(p.name), flag = socked ? sock(deck, body) : new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 1.45), body);
        if (!socked) flag.position.set(0, 4.6, 0.72);
        flag.position.z += aft;
        group.add(mast, flag);
        scene.add(group);
        model = { boat: p.boat, socked, group, nose: 0, fine, materials: [body, glass, deck] };
        this.models.set(p.id, model);
      }
      model.group.visible = true; model.fine?.show(distance);
      model.group.position.set(p.x, p.z + 0.05, -p.y);
      // Up in the air her nose follows the way she is going.
      const nose = p.up === undefined ? 0 : Math.max(-0.2, Math.min(0.3, Math.atan2(p.up, Math.max(5, Math.hypot(p.vx, p.vy))) * 0.4));
      model.nose += (nose - model.nose) * 0.2;
      model.group.rotation.set(Math.abs(model.nose) < 1e-3 ? 0 : model.nose, -p.h, 0, 'YXZ');
    }
  }
}

export class FleetViews {
  private views = new WeakMap<THREE.Scene, FleetView>();
  update(scene: THREE.Scene, players: Captain[], x: number, y: number, others: OtherBoats | null = null) {
    let view = this.views.get(scene);
    if (!view) { view = new FleetView(); this.views.set(scene, view); }
    view.update(scene, players, x, y, others);
  }
}
