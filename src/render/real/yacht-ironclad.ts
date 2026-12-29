// The Ironclad 38. Bow toward -Z, starboard +X, waterline at y = 0. Her size, seats and boarding paths are fixed in src/sim/boats.ts and BOAT_SEATS.
import * as THREE from 'three';
import { at, both, box, cyl, limb, lines, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { Fused, S, running } from './finish.ts';
import type { Finish } from './finish.ts';
import { Artifact } from './artifact.ts';
import { addCamPod, addCleats, addHelmSeat, hullRows, makeRadar, makeScreens, makeThrottles, makeWheel, planar, swapUV } from './yacht-kit.ts';
import type { BuildOut, Palette, Shell } from './yacht-kit.ts';

/** Ironclad 38 ('launch'): rugged 11.6 m heavy-weather pilothouse launch with dark D-fender rub-rail, upright wheelhouse, working aft deck & A-frame mast. */
export function buildLaunch(h: Shell, k: Fused, P: Palette, uber: THREE.Material): BuildOut {
  const { gel, pearl, boot, foul, dark, shell, steel, rubber, teak, hide, tan, led, warm } = P;
  const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7);
  const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, turn = false) => { const g = planar(box(w, h, l, Math.min(0.05, h * 0.45, l * 0.45)), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z)); };

  const H = lines({ len: 11.4, beam: 4.3, draft: 0.86, deck: 1.48, sheer: 0.52, full: 0.60, flare: 0.90, chine: 0.06, rake: 0.62, stern: 0.95 });
  const D = H.deck, CO = 0.52, SOLE = 0.92, inner = (u: number) => Math.max(0, H.half(u) - 0.26 - 0.08 * u);
  const edge = (u: number) => 0.82 + 0.02 * u;

  // Rugged high-sheer workboat hull + heavy wraparound black rubber D-fender rub-rail & bow push-knee
  k.add(foul, both(48, 5, H.bottom), both(48, 1, (u, v) => H.side(u, v * 0.14)));
  k.add(boot, both(48, 1, (u, v) => H.side(u, 0.14 + v * 0.045, 0.004)));
  k.add(gel, both(64, hullRows(10), (u, v) => { const q = 0.185 + v * (edge(u) - 0.185); return H.side(u, q); }));
  k.add(pearl, both(64, 4, (u, v) => { const q = edge(u) + v * (0.990 - edge(u)); return H.side(u, q); }));
  // Heavy black D-fender collar along topside sheer + bow push-knee bumper
  k.add(rubber, both(56, 4, (u, v) => { const a = (v - 0.5) * Math.PI; return H.side(u, 0.85 + Math.sin(a) * 0.095, 0.135 * Math.cos(a) + 0.035); }));
  k.add(rubber, at(box(0.56, 1.38, 0.36, 0.09), 0, 1.24, -5.78, -0.14));
  k.add(led, both(44, 1, (u, v) => H.side(0.04 + u * 0.88, 0.72 + v * 0.018, 0.020)));

  // Heavy transom + boarding gate + working swim step
  const tran = (q: number, v: number, off = 0): P3 => { const p = H.side(0, v); return [p[0] * q, p[1], p[2] + 0.07 + off]; };
  k.add(gel, surf(28, 5, (a, v) => tran(a * 2 - 1, 0.14 + v * 0.68)));
  k.add(pearl, surf(28, 3, (a, v) => tran(a * 2 - 1, 0.82 + v * 0.18)));
  k.add(rubber, surf(28, 3, (a, v) => { const ang = (v - 0.5) * Math.PI; return tran(a * 2 - 1, 0.85 + Math.sin(ang) * 0.08, 0.11 * Math.cos(ang) + 0.02); }));
  k.add(pearl, at(box(3.30, 0.24, 0.78, 0.06), 0, 0.36, 6.14));
  k.add(teak, teakUV(at(box(3.12, 0.035, 0.66, 0.015), 0, 0.50, 6.14)));

  // Gunwale cap, spacious working aft deck, raised foredeck, towing bitt, side lockers & high bow safety rail
  k.add(pearl, both(52, 4, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.07 * Math.sin(v * Math.PI), H.z(u)]; }, true));
  k.add(shell, both(24, 1, (u, v) => { const q = u * CO; return [inner(q) - 0.02 * v, D(q) + (SOLE - D(q)) * v, H.z(q)]; }, true), at(box(3.85, 0.56, 0.24, 0.05), 0, SOLE + 0.28, 5.56));
  k.add(warm, both(18, 1, (u, v) => { const q = 0.03 + u * (CO - 0.06); return [inner(q) - 0.03, SOLE + 0.09 + v * 0.018, H.z(q)]; }, true));
  k.add(teak, teakUV(surf(18, 6, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w * (v * 2 - 1), SOLE, H.z(q)]; })));
  // The raised foredeck stops at the wheelhouse, with narrow walkways beside it.
  const front = 0.77;
  k.add(teak, teakUV(surf(16, 6, (u, v) => { const q = front + u * (0.98 - front), w = inner(q), x = v * 2 - 1; return [w * x, D(q) + 0.02 + 0.05 * (1 - x * x), H.z(q)]; })));
  k.add(teak, pair(teakUV(surf(12, 2, (u, v) => {
    const q = CO + u * (front - CO), w = inner(q);
    return [w - Math.max(0, w - 1.40) * v, D(q) + 0.02, H.z(q)];
  }))));
  k.add(teak, teakUV(at(box(2.84, 0.06, 3.16, 0.02), 0, SOLE - 0.03, -1.56)));
  // Heavy towing bitt + side gear locker benches on working aft deck
  k.add(steel, at(cyl(0.14, 0.16, 0.80, 14), 0, SOLE + 0.40, 3.65), at(box(0.70, 0.12, 0.14, 0.04), 0, SOLE + 0.66, 3.65), at(cyl(0.18, 0.22, 0.42, 14), 0, D(0.88) + 0.22, -4.35));
  for (const s of [1, -1]) {
    k.add(shell, at(box(0.62, 0.48, 2.35, 0.05), s * 1.48, SOLE + 0.24, 3.05));
    cush(hide, 0.56, 0.12, 2.26, s * 1.48, SOLE + 0.53, 3.05, true);
  }
  // Sturdy high bow safety railing
  const bowRail = (h: number): P3[] => Array.from({ length: 11 }, (_, i) => { const u = 0.52 + (i / 10) * 0.46; return [Math.max(0.08, H.half(u) - 0.18), D(u) + h * Math.min(1, i / 1.5), H.z(u)]; });
  for (const h of [0.68, 0.36]) k.add(steel, pair(tube(bowRail(h), h > 0.5 ? 0.024 : 0.012, 44)));
  for (const u of [0.58, 0.70, 0.82, 0.94]) k.add(steel, pair(at(cyl(0.016, 0.016, 0.68, 8), H.half(u) - 0.18, D(u) + 0.34, H.z(u))));

  // Upright forward-raked pilothouse wheelhouse + heavy overhanging brow visor
  const phY0 = 1.48, phY1 = 2.12, phY2 = 3.04;
  // Open aft entry and hollow sides keep the suspension seats and dash accessible.
  const wall = phY1 - SOLE, middle = SOLE + wall / 2;
  k.add(pearl, pair(at(box(0.12, wall, 4.15, 0.045), 1.42, middle, -1.08)),
    at(box(2.84, wall, 0.14, 0.04), 0, middle, -3.09));
  k.add(dark, pair(at(box(0.16, 0.06, 4.16, 0.02), 1.41, phY1, -1.08)),
    at(box(2.96, 0.06, 0.18, 0.02), 0, phY1, -3.0), at(box(2.96, 0.07, 4.16, 0.02), 0, phY2 - 0.03, -1.16));
  const wBox = surf(3, 1, (u, v) => {
    const x = u < 0.5 ? -1.38 : 1.38;
    return [x, phY1 + v * (phY2 - phY1), u === 0 || u === 1 ? 0.84 : -2.90 - v * 0.48];
  });
  const wind = new THREE.Mesh(wBox, h.pane);
  // Heavy window mullions around pilothouse
  for (const x of [-1.36, -0.45, 0.45, 1.36]) k.add(dark, at(box(0.07, 0.94, 0.07, 0.015), x, (phY1 + phY2) * 0.5, -3.14, -0.48));
  for (const z of [-2.40, -1.20, 0.05, 0.84]) k.add(dark, pair(at(box(0.07, 0.94, 0.08, 0.015), 1.38, (phY1 + phY2) * 0.5, z)));
  // Heavy overhanging visor roof + roof grab-rails + aft overhang stanchions
  const roofY = phY2 + 0.08;
  k.add(pearl, at(box(3.18, 0.22, 4.72, 0.09), 0, roofY, -1.14));
  k.add(warm, at(box(2.60, 0.016, 3.90, 0.008), 0, roofY - 0.115, -1.05));
  k.add(steel, pair(tube([[1.34, roofY + 0.14, -3.00], [1.34, roofY + 0.28, -2.88], [1.34, roofY + 0.28, 0.78], [1.34, roofY + 0.14, 0.92]], 0.020, 20)));
  k.add(dark, pair(at(box(0.10, 1.56, 0.18, 0.03), 1.36, 2.24, 1.02)));

  // Robust A-frame radar mast + spinning open-array radar + searchlight + nav lights + rugged camera pods
  const mastTop = roofY + 1.32, mastZ = -0.30;
  k.add(pearl, limb([[-0.92, roofY + 0.08, mastZ - 0.24], [-0.56, mastTop - 0.12, mastZ - 0.06], [0, mastTop, mastZ], [0.56, mastTop - 0.12, mastZ - 0.06], [0.92, roofY + 0.08, mastZ - 0.24]], [0.11, 0.09, 0.09, 0.09, 0.11], 0.78, 28, 12));
  k.add(pearl, limb([[-0.68, roofY + 0.72, mastZ - 0.12], [0.68, roofY + 0.72, mastZ - 0.12]], [0.065, 0.065], 1, 10, 8));
  k.add(dark, at(cyl(0.09, 0.12, 0.16, 18), 0, mastTop + 0.11, mastZ));
  k.add(steel, at(cyl(0.015, 0.018, 0.56, 8), 0, mastTop + 0.42, mastZ + 0.12), at(cyl(0.008, 0.014, 1.55, 6), 0.76, mastTop + 0.35, mastZ, -0.10), at(cyl(0.008, 0.014, 1.35, 6), -0.76, mastTop + 0.25, mastZ, -0.10));
  // Roof searchlight
  k.add(steel, at(cyl(0.11, 0.13, 0.22, 14), 0.74, roofY + 0.22, -3.12, Math.PI / 2));
  k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.036, 10, 8), 0, mastTop + 0.72, mastZ + 0.12), at(box(0.11, 0.04, 0.03, 0.012), 0, D(0) - 0.05, H.z(0) + 0.10), at(cyl(0.095, 0.095, 0.02, 12), 0.74, roofY + 0.22, -3.23, Math.PI / 2));
  const radar = makeRadar(P, uber, [0, mastTop + 0.24, mastZ], 0.68);
  addCamPod(k, P, 0.38, roofY + 0.12, -3.48, 0);
  addCamPod(k, P, -0.38, roofY + 0.12, -3.48, 0);
  addCamPod(k, P, -1.58, roofY + 0.02, -2.20, -Math.PI / 3);
  addCamPod(k, P, 1.58, roofY + 0.02, -2.20, Math.PI / 3);
  addCamPod(k, P, -1.56, roofY + 0.02, 0.95, -2.25);
  addCamPod(k, P, 1.56, roofY + 0.02, 0.95, 2.25);
  addCamPod(k, P, -1.57, roofY + 0.02, -0.62, -Math.PI / 2);
  addCamPod(k, P, 1.57, roofY + 0.02, -0.62, Math.PI / 2);
  addCamPod(k, P, 0, roofY + 0.12, 1.24, Math.PI);

  // Pilothouse helm dash, screens, wheel, artifact, twin suspension seats
  const fl = SOLE + 0.04, dy = phY0 + 0.24;
  k.add(tan, at(box(2.44, 0.48, 0.72, 0.08), 0, dy - 0.16, -2.50, 0.06));
  k.add(dark, at(box(2.44, 0.05, 0.92, 0.02), 0, dy + 0.05, -2.62, 0.04), at(box(1.64, 0.46, 0.05, 0.02), 0.12, dy + 0.27, -2.20, -0.32));
  k.add(led, at(box(2.34, 0.008, 0.008, 0), 0, dy + 0.02, -2.14));
  const screens = makeScreens(h, 0.54, -0.30, dy + 0.27, -2.16);
  k.add(dark, at(box(0.18, 0.05, 0.22, 0.02), 0.97, dy + 0.04, -2.06));
  const throttles = makeThrottles(P, uber, [0.97, dy + 0.05, -2.04], 0.17);
  addHelmSeat(k, P, 0.56, fl - 0.06, -1.25); addHelmSeat(k, P, -0.56, fl - 0.06, -1.25);
  const wheelPos: P3 = [0.56, dy + 0.16, -1.72];
  const wheel = makeWheel(P, uber, wheelPos);
  k.add(dark, limb([[0.56, dy + 0.15, -1.73], [0.56, dy + 0.03, -2.02]], [0.032, 0.044], 1, 4, 14));
  const artifact = new Artifact(dy);
  artifact.group.position.set(0, dy - 0.16, -2.50);

  // Cleats, bow roller, sidelights
  const cleats = addCleats(k, P, H, [0.06, 0.48, 0.90]);
  const bz = H.z(1), by = D(1);
  k.add(steel, at(box(0.19, 0.04, 0.64, 0.015), 0, by + 0.055, bz + 0.02), at(cyl(0.048, 0.048, 0.15, 16), 0, by + 0.045, bz - 0.29, 0, 0, Math.PI / 2));
  for (const [s, f] of [[-1, S.red], [1, S.green]] as const) {
    const x = s * 1.56, z = -2.45;
    k.add(steel, at(box(0.055, 0.09, 0.26, 0.02), x, roofY - 0.04, z));
    k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.055, 0.055, 0.18, 0.02), x + s * 0.016, roofY - 0.04, z - 0.01));
  }

  const fendPts: { x: number; y: number; z: number; s: number }[] = [];
  for (const s of [1, -1]) for (const u of [0.16, 0.40, 0.64]) fendPts.push({ x: s * (H.half(u) + 0.22), y: D(u), z: H.z(u), s });

  return {
    wind, screens, radar, wheel, throttles, artifact,
    plateGeo: surf(10, 2, (a, v) => tran((a * 2 - 1) * 0.48, 0.44 + v * 0.28, 0.022)),
    flagBase: [1.62, D(0), H.z(0)],
    flagTop: [1.62, D(0) + 0.98, H.z(0) + 0.17],
    fendPts,
    cleats, bow: [0, by, bz], socket: [2.04, 1.36, 2.8],
    cabinPos: [0, roofY - 0.24, -1.0],
    lamps: running(1.62, roofY - 0.04, -2.45, [0, mastTop + 0.72, mastZ + 0.12], [0, D(0) - 0.05, H.z(0) + 0.14], 0.78),
    helmEye: [0.0, 2.52, -0.88],
    platform: [0, 0.52, 6.14],
    wheelPos,
  };
}
