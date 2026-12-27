import * as THREE from 'three';
import { colors, type Captain } from '../fleet.ts';
import { ownBoat } from './models.ts';

// Remote skippers are visual only. They never enter traffic, collision or autopilot lists.
export class FleetView {
  private models = new Map<number, { boat: string; group: THREE.Group; materials: THREE.Material[] }>();

  update(scene: THREE.Scene, players: Captain[], x: number, y: number) {
    for (const [id, model] of this.models) {
      if (players.some(p => p.id === id && p.boat === model.boat)) continue;
      model.group.removeFromParent();
      model.group.traverse(o => { if (o instanceof THREE.Mesh && !o.userData.shared) o.geometry.dispose(); });
      model.materials.forEach(m => m.dispose());
      this.models.delete(id);
    }
    for (const p of players) {
      let model = this.models.get(p.id);
      const distance = Math.hypot(p.x - x, p.y - y);
      // Two people may start on the very same berth.
      if (distance > 1800 || distance < 4) {
        if (model) model.group.visible = false;
        continue;
      }
      if (!model) {
        const body = new THREE.MeshStandardMaterial({ color: colors[p.id - 1] });
        const glass = new THREE.MeshStandardMaterial({ color: 0x223549 });
        const deck = new THREE.MeshStandardMaterial({ color: 0xfff4da });
        const group = ownBoat(body, glass, deck, false, p.boat);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3), deck);
        mast.position.y = 3.5;
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 1.45), body);
        flag.position.set(0, 4.6, 0.72);
        group.add(mast, flag);
        scene.add(group);
        model = { boat: p.boat, group, materials: [body, glass, deck] };
        this.models.set(p.id, model);
      }
      model.group.visible = true;
      model.group.position.set(p.x, p.z + 0.05, -p.y);
      model.group.rotation.y = -p.h;
    }
  }
}

export class FleetViews {
  private views = new WeakMap<THREE.Scene, FleetView>();
  update(scene: THREE.Scene, players: Captain[], x: number, y: number) {
    let view = this.views.get(scene);
    if (!view) { view = new FleetView(); this.views.set(scene, view); }
    view.update(scene, players, x, y);
  }
}
