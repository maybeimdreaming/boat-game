// The moving bridges, for both views: piers, the span in whatever way it opens, lamps for boats, and barriers for the road.
import * as THREE from 'three';
import type { Draw } from '../sim/bridges.ts';
import { air } from './real/atmosphere.ts';
import { Kit, at, box, cyl } from './real/shapes.ts';

export interface BridgeSkin { steel: THREE.Material; road: THREE.Material; stone: THREE.Material; glass: THREE.Material; stripe: THREE.Material }
interface LampSet { red: THREE.Material; green: THREE.Material; amber: THREE.Material; off: THREE.Material }
const makeLamps = (useAir: boolean): LampSet => {
  const m = (c: THREE.ColorRepresentation, key: string) => {
    const mat = new THREE.MeshBasicMaterial({ color: c });
    return useAir ? air(mat, `bridge-${key}`) : mat;
  };
  return useAir
    ? { red: m(new THREE.Color(4.6, 0.34, 0.14), 'red'), green: m(new THREE.Color(0.2, 4.0, 1.2), 'grn'), amber: m(new THREE.Color(4.5, 2.2, 0.22), 'amb'), off: m(0x1e2328, 'off') }
    : { red: m(0xff3b2a, 'red'), green: m(0x28f07c, 'grn'), amber: m(0xffb824, 'amb'), off: m(0x23282d, 'off') };
};
let plainLamps: LampSet | null = null, airLamps: LampSet | null = null;
const lampsFor = (useAir: boolean) => (useAir ? (airLamps ??= makeLamps(true)) : (plainLamps ??= makeLamps(false)));
const ball = new THREE.SphereGeometry(0.44, 10, 7);
const HIGH = 26, TILT = 1.36, THICK = 1.2;

/** One leaf, `L` long, lying along +x from its hinge at the origin, its underside at y = 0. */
function leaf(k: Kit, s: BridgeSkin, L: number, w: number, bascule: boolean) {
  k.add(s.road, at(box(L, 0.22, w * 0.84, 0), L / 2, THICK - 0.1, 0));
  k.add(s.steel, at(box(L, 0.30, w * 0.94, 0), L / 2, THICK - 0.38, 0));
  // Raised concrete/steel curbs & pedestrian walkways along both edges.
  for (const z of [-1, 1]) {
    const ez = (z * (w - 0.45)) / 2;
    k.add(s.stone, at(box(L, 0.20, 0.55, 0), L / 2, THICK + 0.06, ez));
  }
  // Longitudinal main girders, cross-floor beams, and diagonal web truss bracing.
  for (const z of [-1, -0.34, 0.34, 1]) k.add(s.steel, at(box(L, 0.85, 0.36, 0), L / 2, 0.43, (z * (w - 0.6)) / 2));
  const n = Math.max(4, Math.round(L / 4.2)), bay = (L - 0.4) / n;
  for (let i = 0; i <= n; i++) {
    const x = 0.2 + bay * i;
    k.add(s.steel, at(box(0.28, 0.65, w - 0.65, 0), x, 0.46, 0));
    if (i < n) {
      const mx = x + bay * 0.5, diag = Math.hypot(bay, 0.68), ang = Math.atan2(0.68, bay) * (i % 2 ? -1 : 1);
      for (const z of [-1, 1]) k.add(s.steel, at(box(diag, 0.16, 0.16, 0), mx, 0.46, (z * (w - 0.56)) / 2, 0, 0, ang));
    }
  }
  // Side truss parapets & pedestrian safety handrails (with slightly taller truss haunch near the hinge on bascule leaves).
  for (const z of [-1, 1]) {
    const yz = (z * (w - 0.22)) / 2;
    k.add(s.steel, at(box(L, 0.12, 0.12, 0), L / 2, THICK + 1.12, yz), at(box(L, 0.07, 0.07, 0), L / 2, THICK + 0.60, yz));
    for (let i = 0; i <= n * 2; i++) k.add(s.steel, at(box(0.08, 1.12, 0.08, 0), 0.1 + ((L - 0.2) * i) / (n * 2), THICK + 0.56, yz));
    if (bascule) {
      const tLen = Math.min(L * 0.42, 8.5), tH = 2.6;
      k.add(s.steel, at(box(Math.hypot(tLen, tH - 1.12), 0.26, 0.24, 0), tLen * 0.5, THICK + (tH + 1.12) * 0.5, yz, 0, 0, -Math.atan2(tH - 1.12, tLen)));
      k.add(s.steel, at(box(0.32, tH, 0.30, 0), 0.25, THICK + tH * 0.5, yz), at(cyl(0.42, 0.42, 0.34, 14), 0.1, 0.45, yz, Math.PI / 2));
    }
  }
  // Center dashed lane markings & continuous edge lines.
  for (let x = 1.6; x < L - 1.4; x += 4.2) k.add(s.stripe, at(box(1.9, 0.03, 0.16, 0), x + 0.9, THICK + 0.03, 0));
  for (const z of [-1, 1]) k.add(s.stripe, at(box(L - 0.4, 0.03, 0.11, 0), L / 2, THICK + 0.03, z * (w * 0.38)));
}

export class BridgeModel {
  readonly group = new THREE.Group(); private b: Draw; private moving: THREE.Group[] = []; private arms: THREE.Group[] = []; private lamps: { m: THREE.Mesh; c: 'red' | 'green' | 'amber' }[] = []; private weight: THREE.Group | null = null; private lampSet: LampSet;
  constructor(b: Draw, s: BridgeSkin) {
    this.b = b; this.lampSet = lampsFor(/^(air|lean)-/.test(s.steel.customProgramCacheKey?.() ?? ''));
    const { d } = b, L = b.half * 2, g = this.group, k = new Kit(), w = d.w, [ax, ay] = d.a, dir = Math.atan2(d.b[1] - ay, d.b[0] - ax);
    g.position.set(ax, 0, -ay); g.rotation.y = dir; // +x runs from a to b
    const hy = d.clear + THICK;

    // Stepped stone piers with pointed cutwaters, cap cornices, and channel fender dolphins.
    const pier = (x: number, side: number) => {
      const px = x + side * 2.7;
      k.add(s.stone,
        at(box(4.6, hy + 2.8, w + 3.2, 0.22), px, (hy - 3.2) / 2, 0),
        at(box(5.6, 0.9, w + 4.4, 0.18), px, 0.75, 0),
        at(box(5.1, 0.45, w + 3.8, 0.1), px, d.clear - 0.15, 0),
      );
      // Cutwater noses facing upstream & downstream along the channel, plus protective fender face.
      const fx = x + side * 0.18;
      k.add(s.steel, at(box(0.55, 2.8, w + 4.2, 0), fx, 1.0, 0));
      for (const z of [-1, 1]) {
        k.add(s.stone, at(cyl(2.1, 2.3, hy + 1.4, 6), px, (hy - 2.4) / 2, z * (w * 0.5 + 1.5), 0, Math.PI / 6));
        // High-visibility corner stripes on the channel fender dolphins.
        k.add(s.stripe, at(box(0.60, 2.6, 0.60, 0), fx, 1.1, (z * (w + 3.6)) / 2));
      }
    };
    pier(0, -1); pier(L, 1);

    const isBascule = d.k === 'double' || d.k === 'bascule';
    const span = (len: number, x: number, turn: number) => {
      const q = new Kit(); leaf(q, s, len, w, isBascule);
      const m = q.build(); m.position.set(x, d.clear, 0); m.rotation.y = turn;
      g.add(m); this.moving.push(m);
    };
    if (d.k === 'double') { span(L / 2 - 0.1, 0, 0); span(L / 2 - 0.1, L, Math.PI); } else span(L, 0, 0);

    // Swing bridge pivot drum on the near pier.
    if (d.k === 'swing') {
      k.add(s.steel, at(cyl(w * 0.46, w * 0.48, 0.9, 20), 0, d.clear - 0.45, 0), at(cyl(w * 0.34, w * 0.34, 1.4, 16), 0, d.clear - 0.85, 0));
    }

    // Lift bridge steel truss towers, diagonal X-bracing, top sheave wheels, cables, and framed counterweights.
    if (d.k === 'lift') {
      const topY = HIGH + d.clear + 7.2;
      for (const x of [-2.4, L + 2.4]) {
        const sgn = x < 0 ? -1 : 1;
        for (const z of [-1, 1]) {
          const yz = (z * (w - 0.5)) / 2;
          // Front & back tower columns with diagonal side bracing.
          k.add(s.steel,
            at(box(1.05, topY, 1.05, 0), x, topY / 2, yz),
            at(box(0.75, topY - 1.5, 0.75, 0), x + sgn * 2.1, (topY - 1.5) / 2, yz),
          );
          for (let y = d.clear + 4; y < topY - 4; y += 6.2) {
            k.add(s.steel, at(box(2.2, 0.32, 0.32, 0), x + sgn * 1.05, y, yz));
            k.add(s.steel, at(box(Math.hypot(2.1, 6.2), 0.24, 0.24, 0), x + sgn * 1.05, y + 3.1, yz, 0, 0, sgn * Math.atan2(6.2, 2.1)));
          }
          // Sheave wheel & housing on top of each tower column.
          k.add(s.steel, at(cyl(1.45, 1.45, 0.42, 16), x + sgn * 0.3, topY + 1.1, yz, Math.PI / 2));
          // Vertical hoist cables running down to span & counterweight.
          k.add(s.steel, at(cyl(0.08, 0.08, topY - d.clear, 6), x - sgn * 1.05, (topY + d.clear) / 2, yz));
          k.add(s.steel, at(cyl(0.08, 0.08, topY - d.clear, 6), x + sgn * 1.6, (topY + d.clear) / 2, yz));
        }
        // Portal cross-girders and X-bracing across the roadway width.
        for (let y = d.clear + 6; y < topY; y += 6.2) {
          k.add(s.steel, at(box(0.65, 0.72, w, 0), x, y, 0));
          if (y + 6.2 < topY) {
            const dLen = Math.hypot(w - 0.8, 6.2), ang = Math.atan2(6.2, w - 0.8);
            k.add(s.steel, at(box(0.24, 0.26, dLen, 0), x, y + 3.1, 0, ang), at(box(0.24, 0.26, dLen, 0), x, y + 3.1, 0, -ang));
          }
        }
        k.add(s.steel, at(box(3.4, 1.3, w + 1.6, 0.08), x + sgn * 0.8, topY + 0.4, 0));
      }
      const q = new Kit();
      for (const x of [-2.4, L + 2.4]) {
        const cx = x + (x < 0 ? -1.4 : 1.4);
        q.add(s.stone, at(box(1.5, 5.2, w * 0.66, 0.1), cx, 0, 0));
        q.add(s.steel, at(box(1.75, 0.4, w * 0.72, 0), cx, 2.55, 0), at(box(1.75, 0.4, w * 0.72, 0), cx, -2.55, 0));
      }
      this.weight = q.build(); g.add(this.weight);
    }

    // The keeper's control house, on the near pier, with cantilevered observation deck, mullioned cab & mast.
    const hz = w / 2 + 3.3, hx = -3.4;
    k.add(s.stone,
      at(box(3.5, hy + 2.4, 3.5, 0.12), hx, (hy + 2.4) / 2 - 1, hz),
      at(box(4.6, 0.38, 4.6, 0.08), hx, hy + 1.55, hz),
    );
    k.add(s.glass, at(box(3.6, 1.65, 3.6, 0.1), hx, hy + 2.65, hz));
    // Corner cab mullions & cantilevered catwalk railing around the control house.
    for (const ux of [-1.76, 1.76]) for (const uz of [-1.76, 1.76]) k.add(s.steel, at(box(0.18, 1.72, 0.18, 0), hx + ux, hy + 2.65, hz + uz));
    for (const u of [-2.22, 2.22]) {
      k.add(s.steel, at(box(4.5, 0.07, 0.07, 0), hx, hy + 2.55, hz + u), at(box(0.07, 0.07, 4.5, 0), hx + u, hy + 2.55, hz));
    }
    for (const ux of [-2.22, 0, 2.22]) for (const uz of [-2.22, 2.22]) k.add(s.steel, at(box(0.07, 0.95, 0.07, 0), hx + ux, hy + 2.1, hz + uz));
    k.add(s.steel,
      at(box(4.6, 0.28, 4.6, 0.08), hx, hy + 3.62, hz),
      at(box(3.2, 0.32, 3.2, 0), hx, hy + 3.88, hz),
      at(cyl(0.06, 0.09, 3.0, 8), hx, hy + 5.4, hz),
      at(box(0.08, 0.08, 1.6, 0), hx, hy + 6.1, hz),
    );
    k.add(s.stripe, at(cyl(0.24, 0.24, 0.28, 10), hx, hy + 6.95, hz));

    // Opposing road barrier gate pedestals & pivoting striped barrier arms on opposite sides of the roadway.
    for (const [x, turn] of [[-5.5, 0], [L + 5.5, Math.PI]] as const) {
      const side = turn ? 1 : -1, pz = side * (w * 0.45);
      // Static gate pedestal housing on the roadside curb.
      k.add(s.steel, at(box(0.65, 1.35, 0.55, 0.05), x, hy + 0.65, pz + side * 0.35));
      k.add(s.stripe, at(box(0.70, 0.16, 0.60, 0), x, hy + 1.25, pz + side * 0.35));
      // Pivoting barrier arm: local +z extends across roadway, local -z holds counterweight stub.
      const q = new Kit(), armLen = w * 0.88, segs = 6, segL = armLen / segs;
      for (let i = 0; i < segs; i++) {
        q.add(i % 2 === 0 ? s.stripe : s.steel, at(box(0.14, 0.20, segL - 0.02, 0), 0, 0, (i + 0.5) * segL));
      }
      q.add(s.steel, at(box(0.22, 0.26, 0.85, 0), 0, 0, -0.35), at(cyl(0.16, 0.16, 0.36, 10), 0, 0, 0, 0, 0, Math.PI / 2));
      const arm = q.build();
      arm.position.set(x, hy + 1.08, pz);
      arm.rotation.order = 'YXZ';
      arm.rotation.y = turn;
      arm.userData.turn = turn;
      g.add(arm);
      this.arms.push(arm);
    }

    // Navigation signal housings with hoods & lamps on both faces of both piers.
    for (const x of [-0.6, L + 0.6]) for (const z of [-1, 1]) {
      const sz = (z * (w + 3)) / 2 + z * 0.28;
      k.add(s.steel, at(box(1.15, 3.45, 0.55, 0), x, hy + 2.2, sz - z * 0.18));
      (['red', 'amber', 'green'] as const).forEach((c, i) => {
        const ly = hy + 3.2 - i;
        k.add(s.steel, at(box(0.96, 0.12, 0.52, 0), x, ly + 0.44, sz + z * 0.16));
        const m = new THREE.Mesh(ball, this.lampSet.off);
        m.position.set(x, ly, sz + z * 0.05);
        g.add(m);
        this.lamps.push({ m, c });
      });
    }
    g.add(k.build());
  }
  /** `far` leaves out lamps that are off, which nobody could make out from there. */
  update(t: number, far = false) {
    const { b } = this, u = b.up * b.up * (3 - 2 * b.up), { d } = b;
    this.moving.forEach((m, i) => {
      if (d.k === 'lift') m.position.y = d.clear + u * HIGH;
      else if (d.k === 'swing') m.rotation.y = u * 1.5;
      else m.rotation.z = u * TILT;
      if (i) m.rotation.y = Math.PI;
    });
    if (this.weight) this.weight.position.y = d.clear + 5 + (1 - u) * (HIGH - 2);
    const shut = b.state === 'shut', arm = shut ? 1 : b.state === 'warning' ? Math.max(0, 1 - Math.max(0, b.t - 3) / 4) : 0;
    for (const a of this.arms) a.rotation.x = -arm * 1.45;
    const on = b.state === 'open' ? 'green' : shut ? 'red' : 'amber', blink = on !== 'amber' || (t * 1.6) % 1 < 0.6;
    const ls = this.lampSet;
    for (const l of this.lamps) { const lit = l.c === on && blink; l.m.material = lit ? ls[on] : ls.off; l.m.visible = lit || !far; }
    this.group.updateMatrixWorld();
  }
}

