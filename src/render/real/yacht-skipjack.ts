// The Skipjack 30. Bow toward -Z, starboard +X, waterline at y = 0. Her size, seats and boarding paths are fixed in src/sim/boats.ts and BOAT_SEATS.
import * as THREE from 'three';
import { at, both, box, cyl, limb, lines, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { Fused, S, running } from './finish.ts';
import type { Finish } from './finish.ts';
import { Artifact } from './artifact.ts';
import { addCamPod, addCleats, addHelmSeat, hullRows, makeRadar, makeScreens, makeThrottles, makeWheel, planar, slopedBlock, swapUV } from './yacht-kit.ts';
import type { BuildOut, Palette, Shell } from './yacht-kit.ts';

/** Skipjack 30 ('runabout'): sleek 9.4 m open express cruiser with swept windscreen, radar arch, aft sunpad & twin outboards. */
export function buildRunabout(h: Shell, k: Fused, P: Palette, uber: THREE.Material): BuildOut {
  const { gel, pearl, boot, foul, dark, glass, shell, steel, teak, hide, tan, led, warm } = P;
  const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7);
  const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, turn = false) => { const g = planar(box(w, h, l, Math.min(0.06, h * 0.45, l * 0.45)), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z, rx)); };

  const H = lines({ len: 9.1, beam: 3.1, draft: 0.58, deck: 1.02, sheer: 0.30, full: 0.47, flare: 0.84, chine: 0.04, rake: 0.85, stern: 0.88 });
  const D = H.deck, CO = 0.54, SOLE = 0.56, inner = (u: number) => Math.max(0, H.half(u) - 0.18 - 0.07 * u);
  const edge = (u: number) => 0.78 - 0.04 * Math.sin(u * Math.PI) + 0.04 * u * u;

  // Sporty hull shell, bright boot stripe, sculpted red gelcoat, pearl upper moulding & LED strip
  k.add(foul, both(44, 5, H.bottom), both(44, 1, (u, v) => H.side(u, v * 0.12)));
  k.add(boot, both(44, 1, (u, v) => H.side(u, 0.12 + v * 0.05, 0.004)));
  k.add(gel, both(64, hullRows(10), (u, v) => { const q = 0.17 + v * (edge(u) - 0.17); return H.side(u, q, 0.028 * Math.exp(-Math.pow((q - 0.58 - 0.10 * u) * 9, 2)) * Math.min(1, u * 5) * (1 - Math.pow(u, 6))); }));
  k.add(steel, both(64, 1, (u, v) => H.side(u, edge(u) - 0.004 + v * 0.015, 0.010)));
  k.add(pearl, both(64, 4, (u, v) => { const q = edge(u) + 0.010 + v * (0.990 - edge(u)); return H.side(u, q, 0.010 * Math.sin(v * Math.PI)); }));
  k.add(led, both(48, 1, (u, v) => H.side(0.03 + u * 0.93, edge(0.03 + u * 0.93) - 0.032 + v * 0.018, 0.022)));
  k.add(steel, pair(tube(Array.from({ length: 24 }, (_, i): P3 => H.side(0.006 + (i / 23) * 0.985, 0.968, 0.012)), 0.018, 64)));
  // Sleek cuddy side windows
  const cuddyEye = (g0: number, off: number) => both(32, 2, (u, v) => { const q = 0.52 + u * 0.36, e = 1 - Math.pow(Math.abs(u * 2 - 1), 5); return H.side(q, 0.56 + 0.05 * u + (v - 0.5) * (0.19 * e + g0), off); });
  k.add(steel, cuddyEye(0.015, 0.024)); k.add(glass, cuddyEye(0, 0.030));

  // Transom & twin swim steps + twin sporty outboards
  const tran = (q: number, v: number, off = 0): P3 => { const p = H.side(0, v); return [p[0] * q, p[1], p[2] + 0.10 * (1 - q * q) + off]; };
  k.add(gel, surf(30, 5, (a, v) => tran(a * 2 - 1, 0.12 + v * 0.66)));
  k.add(steel, surf(30, 1, (a, v) => tran(a * 2 - 1, 0.78 + v * 0.015, 0.008)));
  k.add(pearl, surf(30, 3, (a, v) => tran(a * 2 - 1, 0.795 + v * 0.205)));
  for (const s of [1, -1]) {
    k.add(pearl, at(box(0.82, 0.18, 0.72, 0.06), s * 0.92, 0.28, 4.76));
    k.add(teak, teakUV(at(box(0.72, 0.03, 0.62, 0.015), s * 0.92, 0.38, 4.76)));
    // Sculpted outboard cowls & lower units
    k.add(gel, at(slopedBlock(0.40, 0.72, 0.76, 0.16, 0.14, 0.10), s * 0.36, 1.04, 4.86));
    k.add(dark, at(box(0.42, 0.13, 0.54, 0.04), s * 0.36, 1.18, 4.90), at(box(0.16, 0.80, 0.32, 0.05), s * 0.36, 0.38, 4.76), at(cyl(0.085, 0.065, 0.54, 10), s * 0.36, -0.02, 4.84, Math.PI / 2));
    k.add(steel, at(cyl(0.05, 0.03, 0.10, 10), s * 0.36, -0.02, 5.13, Math.PI / 2));
  }

  // Gunwale cap, cockpit sole, sculpted foredeck & low bow handrails
  k.add(pearl, both(48, 4, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.04 * Math.sin(v * Math.PI), H.z(u)]; }, true));
  k.add(shell, both(20, 1, (u, v) => { const q = u * CO; return [inner(q) - 0.015 * v, D(q) + (SOLE - D(q)) * v, H.z(q)]; }, true));
  k.add(warm, both(16, 1, (u, v) => { const q = 0.04 + u * (CO - 0.08); return [inner(q) - 0.025, SOLE + 0.07 + v * 0.014, H.z(q)]; }, true));
  k.add(teak, teakUV(surf(16, 6, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w * (v * 2 - 1), SOLE, H.z(q)]; })));
  k.add(teak, teakUV(surf(24, 8, (u, v) => { const q = CO + u * (0.98 - CO), w = inner(q), x = v * 2 - 1; return [w * x, D(q) + 0.02 + 0.08 * (1 - x * x) * Math.min(1, w), H.z(q)]; })));
  k.add(glass, at(box(0.84, 0.04, 0.92, 0.025), 0, D(0.75) + 0.11, -2.30, 0.05));
  k.add(steel, at(box(0.90, 0.035, 0.98, 0.02), 0, D(0.75) + 0.095, -2.30, 0.05));
  const railPts: P3[] = Array.from({ length: 9 }, (_, i) => { const u = 0.56 + (i / 8) * 0.42; return [Math.max(0.05, H.half(u) - 0.11), D(u) + 0.28 * Math.min(1, i / 1.5), H.z(u)]; });
  k.add(steel, pair(tube(railPts, 0.016, 36)));
  for (const u of [0.62, 0.76, 0.90]) k.add(steel, pair(at(cyl(0.011, 0.011, 0.28, 8), H.half(u) - 0.11, D(u) + 0.14, H.z(u))));

  // Swept open wraparound windscreen (no hardtop — open express cruiser!)
  const wsPlan = (s: number, grow = 0): [number, number] => {
    const a = (s - 0.5) * 2, t = Math.abs(a), z0 = 0.72, z1 = -1.62;
    if (t > 0.45) { const q = (1 - t) / 0.55; return [Math.sign(a) * (1.20 + grow - 0.06 * q), z0 + (z1 + 0.85 - z0) * q]; }
    const q = t / 0.45, th = (1 - q) * Math.PI * 0.5;
    return [Math.sign(a) * (1.14 + grow) * Math.pow(Math.cos(th), 0.72), z1 + 0.85 - (0.85 + grow) * Math.pow(Math.sin(th), 0.9)];
  };
  const wsPt = (s: number, y: number, grow = 0): P3 => {
    const [x, z] = wsPlan(s, grow), f = Math.max(0, Math.min(1, (0.2 - z) / 2.2));
    return [x * (1 - y * 0.09), D(0.55) + 0.04 + y * 0.80, z + y * (0.28 + 0.82 * f * f)];
  };
  k.add(pearl, surf(64, 3, (s, v) => wsPt(s, v * 0.18, 0.04 * (1 - v)), true));
  k.add(dark, surf(64, 1, (s, v) => wsPt(s, 0.92 + v * 0.08, 0.008), true), surf(64, 1, (s, v) => wsPt(s, 0.92 + v * 0.08, -0.006)));
  for (const s of [0.22, 0.5, 0.78]) k.add(dark, surf(1, 6, (a, v) => wsPt(s + (a - 0.5) * 0.012, 0.18 + v * 0.82, 0.010), true));
  const wind = new THREE.Mesh(surf(64, 6, (s, v) => wsPt(s, 0.18 + v * 0.76), true), h.pane);

  // Swept sporty radar arch + radar + nav mast + sensor pods
  const archY = 2.48, archZ = 2.28;
  k.add(pearl, limb([[-1.24, 1.04, 1.40], [-1.18, 1.88, 1.94], [-0.84, 2.38, 2.22], [0, archY, archZ], [0.84, 2.38, 2.22], [1.18, 1.88, 1.94], [1.24, 1.04, 1.40]], [0.15, 0.13, 0.11, 0.13, 0.11, 0.13, 0.15], 0.44, 36, 12));
  k.add(led, limb([[-0.82, 2.33, 2.18], [0, archY - 0.06, archZ - 0.04], [0.82, 2.33, 2.18]], [0.016, 0.016, 0.016], 1, 14, 6));
  k.add(dark, at(cyl(0.065, 0.085, 0.12, 16), 0, archY + 0.11, archZ));
  k.add(steel, at(cyl(0.012, 0.014, 0.55, 8), 0, archY + 0.36, archZ + 0.12), at(cyl(0.007, 0.011, 1.15, 6), 0.76, archY + 0.45, archZ, -0.18));
  k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.030, 10, 8), 0, archY + 0.65, archZ + 0.12), at(box(0.09, 0.036, 0.025, 0.01), 0, D(0) - 0.05, H.z(0) + 0.11));
  const radar = makeRadar(P, uber, [0, archY + 0.22, archZ], 0.46);
  addCamPod(k, P, 0.24, D(0.55) + 0.89, -0.58, 0);
  addCamPod(k, P, -0.24, D(0.55) + 0.89, -0.58, 0);
  addCamPod(k, P, -1.02, 2.24, 2.08, -Math.PI / 3);
  addCamPod(k, P, 1.02, 2.24, 2.08, Math.PI / 3);
  addCamPod(k, P, -1.30, 1.84, 1.92, -Math.PI / 2);
  addCamPod(k, P, 1.30, 1.84, 1.92, Math.PI / 2);
  addCamPod(k, P, 0, archY + 0.12, archZ + 0.18, Math.PI);

  // Helm dash, twin screens, wheel, artifact, twin bucket seats
  const fl = SOLE + 0.02, dy = D(0.55);
  k.add(tan, at(box(2.14, 0.42, 0.68, 0.10), 0, dy - 0.16, -0.78, 0.08));
  k.add(dark, at(box(2.14, 0.045, 0.84, 0.02), 0, dy + 0.04, -0.92, 0.04), at(box(1.36, 0.40, 0.05, 0.02), 0.12, dy + 0.24, -0.52, -0.35));
  k.add(led, at(box(2.04, 0.008, 0.008, 0), 0, dy + 0.02, -0.45));
  const screens = makeScreens(h, 0.46, -0.22, dy + 0.24, -0.485, -0.35, 0.58, 0.34);
  k.add(dark, at(box(0.16, 0.045, 0.20, 0.02), 0.89, dy + 0.04, -0.40));
  const throttles = makeThrottles(P, uber, [0.89, dy + 0.05, -0.38], 0.15);
  addHelmSeat(k, P, 0.54, fl - 0.14, 0.40); addHelmSeat(k, P, -0.54, fl - 0.14, 0.40);
  const wheelPos: P3 = [0.54, dy + 0.14, -0.06];
  const wheel = makeWheel(P, uber, wheelPos);
  k.add(dark, limb([[0.54, dy + 0.13, -0.07], [0.54, dy + 0.02, -0.36]], [0.028, 0.040], 1, 4, 14));
  const artifact = new Artifact(dy);
  artifact.group.position.set(0.10, dy - 0.16, -0.78);

  // Cockpit seating & generous aft sunpad
  k.add(shell, ...pair(at(box(0.48, 0.30, 1.45, 0.05), 0.96, fl + 0.15, 2.00)), at(box(2.38, 0.36, 1.48, 0.06), 0, fl + 0.18, 3.48));
  for (const s of [1, -1]) cush(hide, 0.46, 0.13, 1.40, s * 0.96, fl + 0.37, 2.00, 0, true);
  cush(hide, 2.34, 0.14, 0.62, 0, fl + 0.39, 2.86);
  cush(hide, 2.34, 0.16, 1.05, 0, fl + 0.46, 3.70, 0.04);
  cush(tan, 1.65, 0.12, 0.24, 0, fl + 0.56, 3.22, 0.22);
  k.add(teak, teakUV(at(box(0.76, 0.04, 0.62, 0.02), 0, fl + 0.62, 1.98)));
  k.add(steel, at(cyl(0.038, 0.05, 0.58, 14), 0, fl + 0.30, 1.98));

  // Cleats, bow roller, sidelights
  const cleats = addCleats(k, P, H, [0.06, 0.48, 0.90]);
  const bz = H.z(1), by = D(1);
  k.add(steel, at(box(0.15, 0.032, 0.52, 0.012), 0, by + 0.045, bz + 0.02), at(cyl(0.04, 0.04, 0.12, 14), 0, by + 0.04, bz - 0.24, 0, 0, Math.PI / 2));
  for (const [s, f] of [[-1, S.red], [1, S.green]] as const) {
    const x = s * (H.side(0.78, 0.88)[0] + 0.010), z = H.z(0.78);
    k.add(steel, at(box(0.045, 0.07, 0.22, 0.018), x, D(0.78) - 0.095, z, 0, -s * 0.42));
    k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.045, 0.04, 0.15, 0.016), x + s * 0.014, D(0.78) - 0.095, z - 0.01, 0, -s * 0.42));
  }

  const fendPts: { x: number; y: number; z: number; s: number }[] = [];
  for (const s of [1, -1]) for (const u of [0.16, 0.42, 0.66]) fendPts.push({ x: s * (H.half(u) + 0.16), y: D(u), z: H.z(u), s });

  return {
    wind, screens, radar, wheel, throttles, artifact,
    // Place transom lettering cleanly on the flat starboard quarter beside the twin outboards.
    plateGeo: surf(10, 2, (a, v) => tran(0.50 + a * 0.42, 0.42 + v * 0.34, 0.032)),
    flagBase: [1.14, D(0), H.z(0)],
    flagTop: [1.14, D(0) + 0.98, H.z(0) + 0.17],
    fendPts,
    cleats, bow: [0, by, bz], socket: [1.42, 0.96, 2.2],
    cabinPos: [0, 1.95, 1.65],
    lamps: running(H.half(0.78) + 0.06, D(0.78) - 0.095, H.z(0.78), [0, archY + 0.65, archZ + 0.12], [0, D(0) - 0.05, H.z(0) + 0.15], 0.72),
    helmEye: [-0.08, 2.02, 0.72],
    platform: [0, 1.12, 3.62],
    wheelPos,
  };
}
