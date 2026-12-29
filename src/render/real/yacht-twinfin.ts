// The Twinfin 44. Bow toward -Z, starboard +X, waterline at y = 0. Her size, seats and boarding paths are fixed in src/sim/boats.ts and BOAT_SEATS.
import * as THREE from 'three';
import { at, both, box, cyl, limb, lines, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { Fused, S, running } from './finish.ts';
import type { Finish } from './finish.ts';
import { Artifact } from './artifact.ts';
import { addCamPod, addCleats, addHelmSeat, hullRows, makeRadar, makeScreens, makeThrottles, makeWheel, planar, swapUV } from './yacht-kit.ts';
import type { BuildOut, Palette, Shell } from './yacht-kit.ts';

/** Twinfin 44 ('catamaran'): 13.4 m twin-hull water taxi with dual sculpted pontoons, broad bridgedeck lounge (8 seats!) & solar canopy. */
export function buildCatamaran(h: Shell, k: Fused, P: Palette, uber: THREE.Material): BuildOut {
  const { gel, pearl, boot, foul, dark, glass, shell, steel, teak, plain, hide, tan, solar, led, warm } = P;
  const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7), met = (g: THREE.BufferGeometry) => planar(g, 1, 1);
  const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, turn = false) => { const g = planar(box(w, h, l, Math.min(0.06, h * 0.45, l * 0.45)), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z, rx)); };

  const sep = 1.96;
  const H = lines({ len: 13.2, beam: 1.28, draft: 0.76, deck: 1.38, sheer: 0.24, full: 0.56, flare: 0.90, chine: 0.03, rake: 0.35, stern: 0.92 });
  const D = H.deck, SOLE = 1.45;
  const edge = (u: number) => 0.78 + 0.03 * u;

  // Dual sculpted pontoons port & starboard
  for (const side of [1, -1]) {
    const dx = side * sep;
    const sh = (g: THREE.BufferGeometry[]) => g.map((q) => at(q, dx));
    k.add(foul, sh(both(48, 5, H.bottom)), sh(both(48, 1, (u, v) => H.side(u, v * 0.12))));
    k.add(boot, sh(both(48, 1, (u, v) => H.side(u, 0.12 + v * 0.045, 0.004))));
    k.add(gel, sh(both(60, hullRows(8), (u, v) => { const q = 0.165 + v * (edge(u) - 0.165); return H.side(u, q); })));
    k.add(steel, sh(both(60, 1, (u, v) => H.side(u, edge(u) - 0.004 + v * 0.015, 0.010))));
    k.add(pearl, sh(both(60, 4, (u, v) => { const q = edge(u) + 0.010 + v * (0.990 - edge(u)); return H.side(u, q); })));
    // Transom & twin boarding swim steps per pontoon
    k.add(gel, at(surf(14, 4, (a, v) => { const p = H.side(0, 0.12 + v * 0.66); return [p[0] * (a * 2 - 1), p[1], p[2]]; }), dx));
    k.add(pearl, at(surf(14, 3, (a, v) => { const p = H.side(0, 0.78 + v * 0.22); return [p[0] * (a * 2 - 1), p[1], p[2]]; }), dx));
    k.add(pearl, at(box(1.14, 0.26, 0.88, 0.08), dx, 0.50, 6.72));
    k.add(teak, teakUV(at(box(0.98, 0.035, 0.74, 0.015), dx, 0.65, 6.72)));
    k.add(steel, tube([[dx + side * 0.45, 0.66, 7.05], [dx + side * 0.45, 1.38, 6.50], [dx + side * 0.45, 1.46, 5.85]], 0.016, 16));
    // Pontoon foredeck tops & outer hull glazing + accent LED
    k.add(teak, teakUV(at(surf(36, 4, (u, v) => { const w = H.half(u), x = v * 2 - 1; return [w * x, D(u) + 0.02, H.z(u)]; }), dx)));
    k.add(glass, surf(32, 2, (u, v) => { const q = 0.26 + u * 0.54, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6), p = H.side(q, 0.54 + (v - 0.5) * 0.22 * e, 0.022); return [dx + side * p[0], p[1], p[2]]; }, side < 0));
    k.add(led, surf(44, 1, (u, v) => { const q = 0.04 + u * 0.90, p = H.side(q, edge(q) - 0.030 + v * 0.018, 0.022); return [dx + side * p[0], p[1], p[2]]; }, side < 0));
    k.add(steel, tube(Array.from({ length: 24 }, (_, i): P3 => { const p = H.side(0.01 + (i / 23) * 0.97, 0.968, 0.014); return [dx + side * p[0], p[1], p[2]]; }), 0.020, 60));
  }

  // Structural bridgedeck tunnel, wide teak main deck, forward bow lounge & perimeter bulwarks
  k.add(pearl, at(box(4.78, 0.36, 9.75, 0.12), 0, 1.24, 0.75), at(box(4.15, 0.22, 0.68, 0.08), 0, 1.34, -5.25));
  k.add(foul, at(box(3.45, 0.06, 9.2, 0.02), 0, 1.05, 0.75));
  k.add(teak, teakUV(at(box(4.56, 0.04, 9.48, 0.015), 0, SOLE, 0.75)));
  k.add(plain, at(box(4.62, 0.03, 9.54, 0.015), 0, SOLE - 0.005, 0.75));
  // Forward trampoline / slatted deck lounge between bows + bow sunpad cushions
  k.add(dark, at(box(3.26, 0.04, 1.98, 0.02), 0, 1.37, -4.35));
  for (const s of [1, -1]) cush(hide, 1.32, 0.14, 1.50, s * 0.74, 1.46, -4.32);
  // Leave a boarding gate on either side ahead of the first bench.
  k.add(pearl, pair(at(box(0.24, 0.60, 2.48, 0.08), 2.38, 1.72, -0.71)),
    pair(at(box(0.24, 0.60, 4.44, 0.08), 2.38, 1.72, 3.43)),
    at(box(3.50, 0.56, 0.22, 0.06), 0, 1.70, 5.52));
  k.add(pearl, at(box(2.66, 0.20, 0.92, 0.06), 0, 1.15, 5.99));
  k.add(teak, teakUV(at(box(2.52, 0.03, 0.80, 0.015), 0, 1.265, 5.99)));
  k.add(led, at(box(3.10, 0.022, 0.02, 0.005), 0, 1.42, 5.64));
  // Stainless forward bow railings
  const catRail: P3[] = [[2.38, 2.02, -1.75], [2.36, 2.04, -3.70], [2.16, 2.08, -5.65], [1.45, 2.06, -5.92], [0.40, 2.04, -5.58]];
  k.add(steel, pair(tube(catRail, 0.018, 36)), pair(tube(catRail.map(([x, y, z]): P3 => [x, y - 0.28, z]), 0.007, 28)));
  for (const [x, z] of [[2.37, -2.6], [2.32, -4.2], [2.14, -5.55], [1.35, -5.85]]) k.add(steel, pair(at(cyl(0.013, 0.013, 0.62, 8), x, 1.72, z)));

  // Panoramic bridgedeck glasshouse forward
  const cPlan = (s: number, grow = 0): [number, number] => {
    const a = (s - 0.5) * 2, t = Math.abs(a), z0 = 0.65, z1 = -3.30;
    if (t > 0.42) { const q = (1 - t) / 0.58; return [Math.sign(a) * (2.02 + grow - 0.08 * q), z0 + (z1 + 1.05 - z0) * q]; }
    const q = t / 0.42, th = (1 - q) * Math.PI * 0.5;
    return [Math.sign(a) * (1.94 + grow) * Math.pow(Math.cos(th), 0.68), z1 + 1.05 - (1.05 + grow) * Math.pow(Math.sin(th), 0.9)];
  };
  const topY = 3.60, posts = topY - SOLE;
  const cPt = (s: number, y: number, grow = 0): P3 => {
    const [x, z] = cPlan(s, grow), f = Math.max(0, Math.min(1, (-0.8 - z) / 2.6));
    return [x * (1 - y * 0.07), SOLE + 0.02 + y * (posts - 0.06), z + y * (0.20 + 0.95 * f * f)];
  };
  k.add(pearl, surf(76, 4, (s, v) => cPt(s, v * 0.22, 0.05 * (1 - v)), true));
  k.add(led, surf(76, 1, (s, v) => cPt(s, 0.225 + v * 0.012, 0.010), true));
  k.add(dark, surf(76, 1, (s, v) => cPt(s, 0.95 + v * 0.06, 0.010), true), surf(76, 1, (s, v) => cPt(s, 0.95 + v * 0.06, -0.008)));
  for (const s of [0.22, 0.38, 0.62, 0.78]) k.add(dark, surf(1, 6, (a, v) => cPt(s + (a - 0.5) * 0.010, 0.22 + v * 0.78, 0.012), true));
  const wind = new THREE.Mesh(surf(76, 7, (s, v) => cPt(s, 0.23 + v * 0.74), true), h.pane);

  // Full-width cantilevered solar hardtop + swept aft & mid pillars + 6 solar panels
  k.add(pearl, at(box(4.42, 0.18, 7.80, 0.11), 0, topY, 0.85));
  k.add(warm, at(box(4.06, 0.015, 7.36, 0.008), 0, topY - 0.095, 0.85));
  k.add(dark, at(box(3.86, 0.03, 6.45, 0.02), 0, topY + 0.095, 0.90));
  for (const z of [-1.20, 0.90, 3.00]) {
    for (const s of [1, -1]) k.add(solar, met(at(box(1.76, 0.035, 1.88, 0.015), s * 0.96, topY + 0.105, z)));
  }
  for (const s of [1, -1]) {
    k.add(dark, at(box(0.11, posts, 0.36, 0.04), s * 2.04, SOLE + posts / 2, 4.22, -0.18), at(box(0.11, posts, 0.28, 0.04), s * 2.04, SOLE + posts / 2, 1.95, -0.08));
    k.add(steel, tube([[s * 2.02, topY + 0.12, -2.5], [s * 2.02, topY + 0.24, -2.35], [s * 2.02, topY + 0.24, 4.15], [s * 2.02, topY + 0.12, 4.30]], 0.015, 22));
  }
  // Roof radar mast, nav lights & 7 perimeter sensor pods
  k.add(dark, at(cyl(0.08, 0.11, 0.18, 18), 0, topY + 0.18, -1.85));
  k.add(steel, at(cyl(0.014, 0.016, 0.72, 8), 0, topY + 0.56, -1.96), at(cyl(0.008, 0.012, 1.35, 6), 1.45, topY + 0.75, -1.70, -0.14));
  k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.034, 10, 8), 0, topY + 0.94, -1.96), at(box(0.11, 0.04, 0.03, 0.012), 0, 1.92, 5.65));
  const radar = makeRadar(P, uber, [0, topY + 0.31, -1.85], 0.66);
  addCamPod(k, P, 0.45, topY + 0.14, -3.02, 0);
  addCamPod(k, P, -0.45, topY + 0.14, -3.02, 0);
  addCamPod(k, P, -2.20, topY + 0.02, -0.95, -Math.PI / 3);
  addCamPod(k, P, 2.20, topY + 0.02, -0.95, Math.PI / 3);
  addCamPod(k, P, -2.20, topY + 0.02, 3.65, -2.25);
  addCamPod(k, P, 2.20, topY + 0.02, 3.65, 2.25);
  addCamPod(k, P, -2.20, topY + 0.02, 1.35, -Math.PI / 2);
  addCamPod(k, P, 2.20, topY + 0.02, 1.35, Math.PI / 2);
  addCamPod(k, P, 0, topY + 0.12, 4.76, Math.PI);

  // Wide helm dash, twin screens, wheel, artifact, twin helm chairs
  const fl = SOLE + 0.02, dy = SOLE + 0.62;
  k.add(tan, at(box(3.40, 0.46, 0.74, 0.12), 0, dy - 0.16, -2.85, 0.08));
  k.add(dark, at(box(3.40, 0.05, 0.96, 0.02), 0, dy + 0.05, -3.00, 0.04), at(box(1.76, 0.46, 0.05, 0.022), 0.18, dy + 0.27, -2.56, -0.35), at(box(1.84, 0.03, 0.24, 0.014), 0.18, dy + 0.50, -2.60, -0.12));
  k.add(led, at(box(3.25, 0.008, 0.008, 0), 0, dy + 0.025, -2.48));
  const screens = makeScreens(h, 0.62, -0.24, dy + 0.27, -2.52);
  k.add(dark, at(box(0.18, 0.05, 0.22, 0.02), 1.07, dy + 0.04, -2.40));
  const throttles = makeThrottles(P, uber, [1.07, dy + 0.05, -2.38], 0.16);
  addHelmSeat(k, P, 0.65, fl - 0.16, -1.65); addHelmSeat(k, P, -0.65, fl - 0.16, -1.65);
  const wheelPos: P3 = [0.65, dy + 0.16, -2.10];
  const wheel = makeWheel(P, uber, wheelPos);
  k.add(dark, limb([[0.65, dy + 0.15, -2.11], [0.65, dy + 0.03, -2.40]], [0.030, 0.042], 1, 4, 14));
  const artifact = new Artifact(dy);
  artifact.group.position.set(-0.22, dy - 0.16, -2.85);

  // Spacious 8-seat bridgedeck lounge (port & starboard rows + aft bench + twin cocktail tables)
  for (const s of [1, -1]) {
    for (const z of [1.65, 3.10, 4.48]) {
      k.add(shell, at(box(0.94, 0.34, 1.16, 0.05), s * 1.56, fl + 0.17, z));
      cush(hide, 0.88, 0.14, 1.12, s * 1.54, fl + 0.40, z, 0, true);
      cush(tan, 0.14, 0.36, 1.10, s * 1.98, fl + 0.64, z, 0, true);
    }
    k.add(teak, teakUV(at(box(0.76, 0.045, 1.32, 0.02), s * 0.72, fl + 0.68, 2.38)));
    k.add(steel, at(cyl(0.04, 0.055, 0.64, 14), s * 0.72, fl + 0.33, 2.38));
  }
  k.add(shell, at(box(2.10, 0.34, 0.74, 0.05), 0, fl + 0.17, 4.92));
  cush(hide, 2.04, 0.14, 0.68, 0, fl + 0.40, 4.90);
  cush(hide, 2.04, 0.38, 0.14, 0, fl + 0.66, 5.26, 0.15);

  // Outer hull cleats, center crossbeam bow roller, sidelights
  const cleats = addCleats(k, P, H, [0.06, 0.48, 0.90], sep);
  const bow: P3 = [0, 1.46, -5.56];
  k.add(steel, at(box(0.18, 0.036, 0.62, 0.015), 0, bow[1] + 0.05, bow[2] + 0.02), at(cyl(0.045, 0.045, 0.14, 16), 0, bow[1] + 0.04, bow[2] - 0.28, 0, 0, Math.PI / 2));
  for (const [s, f] of [[-1, S.red], [1, S.green]] as const) {
    const x = s * (sep + H.half(0.78) + 0.02), z = H.z(0.78);
    k.add(steel, at(box(0.05, 0.085, 0.26, 0.02), x, D(0.78) - 0.10, z, 0, -s * 0.30));
    k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.05, 0.05, 0.18, 0.02), x + s * 0.016, D(0.78) - 0.10, z - 0.01, 0, -s * 0.30));
  }

  const fendPts: { x: number; y: number; z: number; s: number }[] = [];
  for (const s of [1, -1]) for (const u of [0.16, 0.42, 0.68]) fendPts.push({ x: s * (sep + H.half(u) + 0.16), y: D(u), z: H.z(u), s });

  return {
    wind, screens, radar, wheel, throttles, artifact,
    plateGeo: at(new THREE.PlaneGeometry(2.15, 0.48), 0, 1.72, 5.645),
    flagBase: [2.26, 1.98, 5.52],
    flagTop: [2.26, 2.96, 5.69],
    fendPts,
    cleats, bow, socket: [2.54, 1.48, 2.6],
    cabinPos: [0, topY - 0.24, 2.25],
    lamps: running(sep + H.half(0.78) + 0.08, D(0.78) - 0.10, H.z(0.78), [0, topY + 0.94, -1.96], [0, 1.92, 5.70], 0.78),
    helmEye: [0.0, 2.86, -1.25],
    platform: [0, 1.28, 5.99],
    wheelPos,
  };
}
