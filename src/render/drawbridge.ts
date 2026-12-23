// The moving bridges, for both views: piers, the span in whatever way it opens, lamps for boats, and barriers for the road.
import * as THREE from 'three';
import type { Draw } from '../sim/bridges.ts';
import { Kit, at, box, cyl } from './real/shapes.ts';

export interface BridgeSkin { steel: THREE.Material; road: THREE.Material; stone: THREE.Material; glass: THREE.Material; stripe: THREE.Material }
const lamp = (c: number) => new THREE.MeshBasicMaterial({ color: c }), RED = lamp(0xff3b2a), GREEN = lamp(0x2fe07a), AMBER = lamp(0xffb02e), OFF = lamp(0x2b2f33), ball = new THREE.SphereGeometry(0.42, 12, 8);
const HIGH = 26, TILT = 1.36, THICK = 1.2;

/** One leaf, `L` long, lying along +x from its hinge at the origin, its underside at y = 0. */
function leaf(k: Kit, s: BridgeSkin, L: number, w: number) {
  k.add(s.road, at(box(L, 0.22, w * 0.86, 0), L / 2, THICK - 0.1, 0)); k.add(s.steel, at(box(L, 0.35, w * 0.9, 0), L / 2, THICK - 0.42, 0));
  for (const z of [-1, -0.34, 0.34, 1]) k.add(s.steel, at(box(L, 0.85, 0.4, 0), L / 2, 0.43, (z * (w - 0.6)) / 2)); const n = Math.max(3, Math.round(L / 5)); for (let i = 0; i <= n; i++) k.add(s.steel, at(box(0.3, 0.6, w - 0.7, 0), 0.2 + ((L - 0.4) * i) / n, 0.5, 0));
  for (const z of [-1, 1]) { const y = (z * (w - 0.3)) / 2; k.add(s.steel, at(box(L, 0.1, 0.1, 0), L / 2, THICK + 1.05, y), at(box(L, 0.07, 0.07, 0), L / 2, THICK + 0.55, y)); for (let i = 0; i <= n * 2; i++) k.add(s.steel, at(box(0.08, 1.05, 0.08, 0), 0.1 + ((L - 0.2) * i) / (n * 2), THICK + 0.52, y)); }
  for (let x = 2; x < L - 1.5; x += 4.5) k.add(s.stripe, at(box(1.9, 0.03, 0.16, 0), x + 0.9, THICK + 0.03, 0));
}

export class BridgeModel {
  readonly group = new THREE.Group(); private b: Draw; private moving: THREE.Group[] = []; private arms: THREE.Group[] = []; private lamps: { m: THREE.Mesh; c: 'red' | 'green' | 'amber' }[] = []; private weight: THREE.Group | null = null;
  constructor(b: Draw, s: BridgeSkin) {
    this.b = b; const { d } = b, L = b.half * 2, g = this.group, k = new Kit(), w = d.w, [ax, ay] = d.a, dir = Math.atan2(d.b[1] - ay, d.b[0] - ax); g.position.set(ax, 0, -ay); g.rotation.y = dir; // +x runs from a to b
    const pier = (x: number, side: number) => { k.add(s.stone, at(box(4.4, d.clear + THICK + 3, w + 3, 0.2), x + side * 2.6, (d.clear + THICK - 3) / 2, 0), at(box(5.4, 0.7, w + 4, 0.15), x + side * 2.6, 0.9, 0)); for (const z of [-1, 1]) k.add(s.stripe, at(box(0.5, 2.4, 0.5, 0.08), x + side * 0.2, 1, (z * (w + 3.4)) / 2)); };
    pier(0, -1); pier(L, 1);
    const span = (len: number, x: number, turn: number) => { const q = new Kit(); leaf(q, s, len, w); const m = q.build(); m.position.set(x, d.clear, 0); m.rotation.y = turn; g.add(m); this.moving.push(m); };
    if (d.k === 'double') { span(L / 2 - 0.1, 0, 0); span(L / 2 - 0.1, L, Math.PI); } else span(L, 0, 0);
    if (d.k === 'lift') { for (const x of [-2.4, L + 2.4]) { for (const z of [-1, 1]) { const y = (z * (w - 0.6)) / 2; k.add(s.steel, at(box(1.1, HIGH + d.clear + 7, 1.1, 0.06), x, (HIGH + d.clear + 7) / 2, y)); } for (let y = d.clear + 5; y < HIGH + d.clear + 7; y += 6.2) k.add(s.steel, at(box(0.7, 0.8, w, 0.05), x, y, 0)); k.add(s.steel, at(box(2.4, 1.6, w + 1.4, 0.1), x, HIGH + d.clear + 7.4, 0)); }
      const q = new Kit(); for (const x of [-2.4, L + 2.4]) q.add(s.stone, at(box(1.6, 5, w * 0.6, 0.1), x, 0, 0)); this.weight = q.build(); g.add(this.weight); }
    // The keeper's cabin, on the near pier.
    const hz = w / 2 + 3.2, hy = d.clear + THICK; k.add(s.stone, at(box(3.4, hy + 3, 3.4, 0.1), -3.4, (hy + 3) / 2 - 1, hz)); k.add(s.glass, at(box(3.6, 1.5, 3.6, 0.1), -3.4, hy + 2.7, hz)); k.add(s.steel, at(box(4.4, 0.3, 4.4, 0.08), -3.4, hy + 3.6, hz), at(cyl(0.05, 0.05, 2.6, 6), -3.4, hy + 5, hz)); g.add(k.build());
    for (const [x, turn] of [[-5.5, 0], [L + 5.5, Math.PI]] as const) { const q = new Kit(); q.add(s.stripe, at(box(0.16, 0.2, w * 0.86, 0.03), 0, 0, w * 0.43)); const arm = q.build(); arm.position.set(x, hy + 1, -w * 0.43); arm.userData.turn = turn; g.add(arm); this.arms.push(arm); }
    // Lamps for boats on both faces of both piers.
    for (const x of [-0.6, L + 0.6]) for (const z of [-1, 1]) (['red', 'amber', 'green'] as const).forEach((c, i) => { const m = new THREE.Mesh(ball, OFF); m.position.set(x, d.clear + THICK + 3.2 - i, (z * (w + 3)) / 2 + z * 0.3); g.add(m); this.lamps.push({ m, c }); });
  }
  update(t: number) {
    const { b } = this, u = b.up * b.up * (3 - 2 * b.up), { d } = b; this.moving.forEach((m, i) => { if (d.k === 'lift') m.position.y = d.clear + u * HIGH; else if (d.k === 'swing') m.rotation.y = u * 1.5; else m.rotation.z = u * TILT; if (i) m.rotation.y = Math.PI; }); if (this.weight) this.weight.position.y = d.clear + 5 + (1 - u) * (HIGH - 2);
    const shut = b.state === 'shut', arm = shut ? 1 : b.state === 'warning' ? Math.max(0, 1 - Math.max(0, b.t - 3) / 4) : 0; for (const a of this.arms) a.rotation.x = -arm * 1.45; const on = b.state === 'open' ? 'green' : shut ? 'red' : 'amber', blink = on !== 'amber' || (t * 1.6) % 1 < 0.6;
    for (const l of this.lamps) l.m.material = l.c === on && blink ? (on === 'red' ? RED : on === 'green' ? GREEN : AMBER) : OFF; this.group.updateMatrixWorld();
  }
}
