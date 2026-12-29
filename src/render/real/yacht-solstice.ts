// The Solstice 41. Bow toward -Z, starboard +X, waterline at y = 0. Her size, seats and boarding paths are fixed in src/sim/boats.ts and BOAT_SEATS.
import * as THREE from 'three';
import { at, both, box, cyl, limb, lines, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { Fused, S, running } from './finish.ts';
import type { Finish } from './finish.ts';
import { CAMERAS } from '../../sim/cameras.ts';
import { Artifact } from './artifact.ts';
import { addCamPod, addCleats, addHelmSeat, hullRows, makeRadar, makeScreens, makeThrottles, makeWheel, planar, swapUV } from './yacht-kit.ts';
import type { BuildOut, Palette, Shell } from './yacht-kit.ts';

/** Original 12.5 m luxury electric day yacht ('yacht' / Solstice 41) — 100% faithful. */
export function buildYacht(h: Shell, k: Fused, P: Palette, uber: THREE.Material): BuildOut {
  const { gel, pearl, boot, foul, dark, glass, shell, steel, rubber, teak, plain, hide, tan, solar, led, warm, stone } = P;
  const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7), met = (g: THREE.BufferGeometry) => planar(g, 1, 1);

  const H = lines({ len: 12.3, beam: 4, draft: 0.72, deck: 1.32, sheer: 0.36, full: 0.52, flare: 0.86, chine: 0.02, rake: 0.55 }), D = H.deck, CO = 0.40, SOLE = 0.66;
  const edge = (u: number) => 0.80 - 0.05 * Math.sin(u * Math.PI) + 0.03 * u * u;
  k.add(foul, both(56, 6, H.bottom), both(56, 1, (u, v) => H.side(u, v * 0.10))); k.add(boot, both(56, 1, (u, v) => H.side(u, 0.10 + v * 0.045, 0.004)));
  k.add(gel, both(84, hullRows(12), (u, v) => { const q = 0.145 + v * (edge(u) - 0.145); return H.side(u, q, 0.035 * Math.exp(-Math.pow((q - 0.60 - 0.12 * u) * 9, 2)) * Math.min(1, u * 5) * (1 - Math.pow(u, 6))); }));
  k.add(steel, both(84, 1, (u, v) => H.side(u, edge(u) - 0.004 + v * 0.014, 0.010))); k.add(pearl, both(84, 5, (u, v) => { const q = edge(u) + 0.010 + v * (0.990 - edge(u)); return H.side(u, q, 0.012 * Math.sin(v * Math.PI)); }));
  k.add(led, both(64, 1, (u, v) => H.side(0.015 + u * 0.955, edge(0.015 + u * 0.955) - 0.034 + v * 0.018, 0.026))); k.add(steel, pair(tube(Array.from({ length: 30 }, (_, i): P3 => H.side(0.004 + (i / 29) * 0.985, 0.965, 0.012)), 0.020, 90)));
  for (const [v0, w, a, b] of [[0.1225, 0.075, 0.0, 0.99], [0.27, 0.045, 0.42, 0.97]] as const) k.add(v0 < 0.2 ? boot : gel, both(60, 2, (u, v) => { const q = a + (b - a) * u, t = Math.min(1, u * 8 + (a ? 0 : 1), (1 - u) * 5), p = H.side(q, v0 + (v - 0.5) * 0.035); return [p[0] + (v === 0.5 ? w * t : 0.002), p[1] - (v === 0.5 ? 0.012 : 0), p[2]]; }));
  const eye = (g0: number, off: number) => both(48, 3, (u, v) => { const q = 0.33 + u * 0.49, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6); return H.side(q, 0.50 + 0.05 * u + (v - 0.5) * (0.23 * e * (1 - u * 0.3) + g0), off); }); k.add(steel, eye(0.018, 0.030)); k.add(glass, eye(0, 0.036)); for (const u of [0.42, 0.52, 0.62, 0.71]) k.add(steel, both(2, 1, (a, v) => H.side(u + a * 0.0025 - v * 0.012, 0.415 + 0.05 * (u - 0.33) * 2 + v * 0.18, 0.039)));

  const st = (y: number) => H.side(0, y), R = 0.17, tran = (q: number, v: number, off = 0): P3 => { const p = st(v), s = Math.min(1, Math.abs(q)); return [p[0] * q, p[1], p[2] + R * Math.pow(1 - Math.pow(s, 5), 0.2) + off]; }, sweep = (a: number) => Math.sign(a - 0.5) * Math.pow(Math.abs(Math.sin((a - 0.5) * Math.PI)), 0.4);
  k.add(gel, surf(44, 6, (a, v) => tran(sweep(a), 0.10 + v * 0.70))); k.add(steel, surf(44, 1, (a, v) => tran(sweep(a), 0.796 + v * 0.014, 0.008))); k.add(pearl, surf(44, 3, (a, v) => tran(sweep(a), 0.81 + v * 0.19)));
  k.add(steel, surf(20, 1, (a, v) => tran((a * 2 - 1) * 0.575, 0.325 + v * 0.445, 0.006))); k.add(glass, surf(20, 2, (a, v) => tran((a * 2 - 1) * 0.562, 0.342 + v * 0.412, 0.014))); k.add(led, surf(20, 1, (a, v) => tran((a * 2 - 1) * 0.562, 0.296 + v * 0.014, 0.012)));

  const inner = (u: number) => Math.max(0, H.half(u) - 0.2 - 0.1 * u); k.add(pearl, both(64, 5, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.05 * Math.pow(Math.sin(v * Math.PI), 0.6), H.z(u)]; }, true));
  k.add(shell, both(24, 1, (u, v) => { const q = u * CO; return [inner(q) - 0.02 * v, D(q) + (SOLE - D(q)) * v, H.z(q)]; }, true)); k.add(warm, both(20, 1, (u, v) => { const q = 0.02 + u * (CO - 0.05); return [inner(q) - 0.03, SOLE + 0.08 + v * 0.016, H.z(q)]; }, true));
  k.add(tan, both(16, 2, (u, v) => { const q = 0.13 + u * (CO - 0.16); return [inner(q) - 0.025 - 0.035 * Math.sin(v * Math.PI), D(q) - 0.10 - v * 0.28, H.z(q)]; }, true));
  k.add(teak, teakUV(surf(16, 8, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w * (v * 2 - 1), SOLE, H.z(q)]; }))); k.add(plain, both(16, 1, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w - v * 0.09, SOLE + 0.003, H.z(q)]; }, true));
  for (const s of [1, -1]) k.add(teak, teakUV(surf(20, 2, (u, v) => { const q = CO - 0.01 + u * (0.67 - CO + 0.01), w = inner(q), x = 1.2 + (w - 1.2) * v; return [s * x, D(q) + 0.012, H.z(q)]; }, s < 0)));
  const camber = (q: number, x: number) => D(q) + 0.012 + 0.07 * (1 - x * x) * Math.min(1, inner(q)) * Math.min(1, (q - 0.665) / 0.32 * 6); k.add(teak, teakUV(surf(26, 12, (u, v) => { const q = 0.665 + u * 0.32, w = inner(q), x = v * 2 - 1; return [w * x, camber(q, x), H.z(q)]; }))); k.add(plain, both(40, 1, (u, v) => { const q = CO + u * (0.985 - CO), w = inner(q); return [Math.max(0, w - v * 0.085), D(q) + 0.018 + 0.01 * v, H.z(q)]; }, true));
  k.add(shell, ...[1, -1].map((s) => surf(2, 1, (a, v) => [s * (1.3 + (inner(CO) - 1.3) * a), SOLE + (D(CO) - SOLE) * v, H.z(CO)], s < 0)), ...[1, -1].map((s) => surf(1, 1, (a, v) => [s * 1.3, SOLE + (D(0.5) - SOLE) * v, H.z(CO) - a * 3.4], s > 0)), surf(8, 1, (a, v) => [inner(0) * (a * 2 - 1), SOLE + (D(0) + 0.02 - SOLE) * v, H.z(0) - 0.16], true));
  k.add(pearl, surf(44, 5, (a, v) => { const q = sweep(a), p = tran(q, 1); return [p[0] * (1 - 0.06 * v), p[1] + 0.05 * Math.pow(Math.sin(v * Math.PI), 0.6), p[2] + (H.z(0) - 0.2 - p[2]) * v]; }, true));

  const sz = H.z(0) + 0.52, slab = (w: number, l: number, y0: number, y1: number, cz = sz, n = 7) => { const f = (a: number, r: number): [number, number] => { const t = a * Math.PI * 2, c = Math.cos(t), q = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w * r, cz + Math.sign(q) * Math.pow(Math.abs(q), 2 / n) * l * r]; }; return [surf(56, 1, (a, v) => { const [x, z] = f(a, v); return [x, y1, z]; }), surf(56, 4, (a, v) => { const [x, z] = f(a, 1 + 0.012 * Math.sin(v * Math.PI)); return [x, y1 + (y0 - y1) * v, z]; }), surf(56, 1, (a, v) => { const [x, z] = f(a, 1 - v); return [x, y0, z]; })]; };
  k.add(pearl, slab(1.74, 0.56, 0.24, 0.415)); k.add(foul, slab(1.68, 0.54, -0.62, 0.24, sz - 0.02)); { const [t, e] = slab(1.63, 0.46, 0.40, 0.434, sz + 0.02); k.add(teak, teakUV(t)); k.add(plain, e); } k.add(led, surf(40, 1, (a, v) => { const x = (a * 2 - 1) * 1.62, z = 0.572 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / 1.76, 7)), 1 / 7); return [x, 0.292 + v * 0.018, sz + z + 0.004]; }));
  for (const s of [1, -1]) { k.add(steel, tube([[s * 1.42, 0.42, sz + 0.44], [s * 1.42, 0.86, sz + 0.42], [s * 1.42, 0.90, sz + 0.30], [s * 1.42, 0.86, sz + 0.18], [s * 1.42, 0.42, sz + 0.16]], 0.017, 26)); for (const [y, z, l] of [[0.60, sz - 0.235, 0.26], [0.88, sz - 0.31, 0.12]]) { k.add(pearl, at(box(0.62, 0.36, l, 0.05), s * 1.38, y - 0.12, z)); k.add(teak, teakUV(at(box(0.52, 0.02, l - 0.05, 0), s * 1.38, y + 0.068, z + 0.005))); k.add(warm, at(box(0.44, 0.012, 0.008, 0), s * 1.38, y + 0.022, z + l / 2 + 0.003)); } }

  const plan = (s: number, grow = 0): [number, number] => { const a = (s - 0.5) * 2, t = Math.abs(a), z0 = 1.28, z1 = -3.0; if (t > 0.45) { const q = (1 - t) / 0.55; return [Math.sign(a) * (1.46 + grow - 0.10 * q * q * q), z0 + (z1 + 1.35 - z0) * q]; } const q = t / 0.45, th = (1 - q) * Math.PI * 0.5; return [Math.sign(a) * (1.36 + grow) * Math.pow(Math.cos(th), 0.72), z1 + 1.35 - (1.35 + grow) * Math.pow(Math.sin(th), 0.9)]; };
  const house = (s: number, y: number, grow = 0): P3 => { const [x, z] = plan(s, grow), f = Math.max(0, Math.min(1, (0.4 - z) / 3.4)); return [x * (1 - y * 0.09), 0, z + y * (0.35 + 1.35 * f * f) * 1.05]; };
  const base = (z: number) => D(Math.min(1, Math.max(0, (6.15 - z) / 12.3))) - 0.02, lift = (s: number, y: number, grow = 0): P3 => { const p = house(s, y, grow), [, z] = plan(s, grow); return [p[0], base(z) + y * 1.36, p[2]]; };
  k.add(pearl, surf(90, 4, (s, v) => lift(s, v * 0.2, 0.05 * (1 - v) * (1 - v)), true)); k.add(led, surf(90, 1, (s, v) => lift(s, 0.205 + v * 0.010, 0.008), true)); k.add(dark, surf(90, 1, (s, v) => lift(s, 0.955 + v * 0.075, 0.010), true), surf(90, 1, (s, v) => lift(s, 0.955 + v * 0.075, 0.0)));
  const wind = new THREE.Mesh(surf(90, 8, (s, v) => lift(s, 0.215 + v * 0.80), true), h.pane);
  for (const s of [0.235, 0.365, 0.635, 0.765]) k.add(dark, surf(1, 8, (a, v) => lift(s + (a - 0.5) * 0.010, 0.2 + v * 0.83, 0.012), true), surf(1, 8, (a, v) => lift(s + (a - 0.5) * 0.010, 0.2 + v * 0.83, -0.008)));

  const topY = base(0) + 1.4, crownY = (x: number, z: number) => { const nose = Math.max(0, -(z - 1.0) / 2.2); return topY - nose * nose * 0.12 - x * x * 0.026 - Math.pow(Math.max(0, z - 1.6), 2) * 0.022; };
  const wing = (a: number, r: number, up: number): P3 => { const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n = 2 / 4.6, z = Math.sign(s) * Math.pow(Math.abs(s), n) * 2.55 * r + 1.18, nose = Math.max(0, -(z - 1.0) / 2.2), x = Math.sign(c) * Math.pow(Math.abs(c), n) * 1.62 * r * (1 - nose * nose * 0.10) * (1 - Math.pow(Math.max(0, z - 1.8) / 2, 2) * 0.12); return [x, crownY(x, z) + up, z]; };
  k.add(pearl, surf(88, 20, (a, v) => { if (v < 0.5) return wing(a, v * 1.86, 0.135); const p = (1 - (v - 0.5) * 2) * 1.35 - (v - 0.5) * 1.9, c = Math.cos(p), s = Math.sin(p); return wing(a, 0.93 + 0.07 * Math.pow(Math.max(0, c), 0.6), 0.035 + Math.sign(s) * Math.pow(Math.abs(s), 0.7) * (s > 0 ? 0.10 : 0.07)); })); k.add(shell, surf(72, 6, (a, v) => wing(a, 1 - v, -0.028))); k.add(warm, surf(88, 1, (a, v) => wing(a, 0.90 - v * 0.012, -0.034)));
  const panel = (x0: number, x1: number, z0: number, z1: number, up: number, nu = 10, nv = 8) => met(surf(nu, nv, (u, v) => { const x = x0 + (x1 - x0) * v, z = z1 + (z0 - z1) * u; return [x, crownY(x, z) + 0.135 + up, z]; }));
  k.add(dark, panel(-1.23, 1.23, -0.52, 3.30, 0.003, 16, 12)); for (const s of [1, -1]) k.add(glass, panel(Math.min(s * 0.03, s * 1.19), Math.max(s * 0.03, s * 1.19), -0.48, 0.72, 0.006)); for (let i = 0; i < 3; i++) for (const s of [1, -1]) k.add(solar, panel(Math.min(s * 0.03, s * 1.19), Math.max(s * 0.03, s * 1.19), 0.78 + i * 0.835, 0.78 + i * 0.835 + 0.805, 0.006, 6, 8));
  for (const s of [1, -1]) k.add(dark, surf(14, 16, (u, v) => { const w = 0.29 - 0.12 * Math.sin(u * Math.PI) + 0.10 * Math.pow(u, 6), a = v * Math.PI * 2, y0 = D(0.3) - 0.05; return [s * (1.60 - u * 0.17 + Math.cos(a) * 0.045), y0 + (topY - 0.02 - y0) * u, 2.62 + Math.sin(a) * w - u * 0.62]; }, s > 0));

  k.add(dark, at(box(1.7, 0.07, 0.17, 0.034), 0, topY + 0.115, -0.80, 0.12)); for (const x of [-0.76, -0.38, 0.38, 0.76]) k.add(steel, at(cyl(0.040, 0.040, 0.02, 14), x, topY + 0.115, -0.885, Math.PI / 2 + 0.12)), k.add(glass, at(new THREE.SphereGeometry(0.030, 12, 8), x, topY + 0.115, -0.890));
  k.add(dark, at(cyl(0.105, 0.15, 0.09, 28), 0, topY + 0.175, -0.74)); k.add(glass, at(cyl(0.10, 0.10, 0.085, 28), 0, topY + 0.265, -0.74)); k.add(led, at(cyl(0.103, 0.103, 0.010, 28), 0, topY + 0.226, -0.74)); k.add(pearl, at(cyl(0.085, 0.10, 0.025, 28), 0, topY + 0.32, -0.74));
  for (const c of CAMERAS.slice(2)) addCamPod(k, P, c.x, c.name.startsWith('Stern') ? topY + 0.56 : topY + 0.05, -c.y, c.a);
  const ay = topY + 0.52, az = 2.50; k.add(pearl, limb([[-0.98, topY + 0.02, az - 0.42], [-0.90, topY + 0.34, az - 0.12], [-0.70, ay, az], [0, ay + 0.045, az + 0.02], [0.70, ay, az], [0.90, topY + 0.34, az - 0.12], [0.98, topY + 0.02, az - 0.42]], [0.15, 0.13, 0.12, 0.13, 0.12, 0.13, 0.15], 0.36, 48, 14));
  for (const s of [1, -1]) k.add(pearl, at(cyl(0.15, 0.17, 0.10, 22), s * 0.60, ay + 0.095, az), at(new THREE.SphereGeometry(0.15, 22, 10, 0, 6.2832, 0, 1.571), s * 0.60, ay + 0.145, az)); k.add(dark, pair(at(cyl(0.171, 0.171, 0.012, 22), 0.60, ay + 0.052, az))); k.add(dark, at(cyl(0.075, 0.10, 0.13, 18), 0, ay + 0.12, az)); k.add(steel, at(cyl(0.007, 0.013, 1.7, 6), 0.84, topY + 1.15, az + 0.02, -0.16), at(cyl(0.007, 0.013, 1.3, 6), -0.84, topY + 0.95, az + 0.02, -0.16)); k.add(steel, at(cyl(0.013, 0.013, 0.36, 8), 0, ay + 0.32, az + 0.15)); k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.032, 10, 8), 0, ay + 0.51, az + 0.15), at(box(0.07, 0.04, 0.03, 0.012), 0, ay + 0.02, az - 0.13), at(box(0.10, 0.04, 0.03, 0.012), 0, D(0) - 0.055, H.z(0) + R + 0.012)); k.add(steel, pair(at(cyl(0.028, 0.055, 0.20, 14), 0.30, ay + 0.03, az - 0.20, Math.PI / 2)));
  const radar = makeRadar(P, uber, [0, ay + 0.235, az]);

  const fl = SOLE + 0.02, dy = D(0.5); k.add(teak, teakUV(surf(4, 6, (u, v) => [(v - 0.5) * 2.6, fl, 1.3 - u * 3.4]))); k.add(shell, surf(2, 1, (a, v) => [(a - 0.5) * 2.6, fl + (D(0.6) - fl) * v, -1.72])); k.add(tan, at(box(2.5, 0.46, 0.72, 0.12), 0, dy - 0.17, -1.12, 0.10)); k.add(dark, at(box(2.5, 0.05, 0.95, 0.02), 0, dy + 0.045, -1.28, 0.05), at(box(1.64, 0.46, 0.05, 0.022), 0.13, dy + 0.268, -0.825, -0.35), at(box(1.72, 0.03, 0.24, 0.014), 0.13, dy + 0.505, -0.86, -0.12)); k.add(led, at(box(2.4, 0.008, 0.008, 0), 0, dy + 0.02, -0.758));
  const screens = makeScreens(h, 0.55, -0.28, dy + 0.27, -0.785);
  k.add(dark, at(box(0.18, 0.05, 0.22, 0.02), 0.96, dy + 0.04, -0.68));
  const throttles = makeThrottles(P, uber, [0.96, dy + 0.05, -0.66], 0.16);
  addHelmSeat(k, P, 0.56, fl, 0.15); addHelmSeat(k, P, -0.48, fl, 0.15);
  const wheelPos: P3 = [0.56, dy + 0.16, -0.31];
  const wheel = makeWheel(P, uber, wheelPos);
  k.add(dark, limb([[0.56, dy + 0.15, -0.32], [0.56, dy + 0.03, -0.62]], [0.030, 0.042], 1, 4, 14));
  const artifact = new Artifact(dy);

  k.add(shell, at(box(1.15, 0.86, 0.56, 0.04), -0.70, fl + 0.43, 1.42)); k.add(stone, at(box(1.21, 0.04, 0.62, 0.015), -0.70, fl + 0.88, 1.42)); k.add(steel, at(box(0.34, 0.012, 0.36, 0.005), -1.0, fl + 0.903, 1.42), tube([[-0.98, fl + 0.9, 1.22], [-0.98, fl + 1.12, 1.22], [-0.98, fl + 1.14, 1.30], [-0.98, fl + 1.08, 1.34]], 0.012, 16)); k.add(glass, at(box(0.44, 0.012, 0.38, 0.005), -0.46, fl + 0.903, 1.42)); for (let i = 0; i < 3; i++) k.add(dark, at(box(0.34, 0.012, 0.012, 0.004), -1.06 + i * 0.37, fl + 0.74, 1.705)), k.add(steel, at(box(0.005, 0.76, 0.004, 0), -0.885 + i * 0.37, fl + 0.44, 1.702));
  const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, rz = 0, turn = false) => { const g = planar(at(box(w, h, l, Math.min(0.07, h * 0.45, l * 0.45)), 0, 0, 0), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z, rx, 0, rz)); };
  k.add(shell, at(box(3.0, 0.34, 0.72, 0.05), 0, fl + 0.17, 5.45), ...pair(at(box(0.6, 0.34, 1.7, 0.05), 1.28, fl + 0.17, 4.3))); k.add(warm, at(box(1.9, 0.010, 0.006, 0), 0, fl + 0.05, 5.088)); for (const x of [-0.98, 0, 0.98]) { cush(hide, 0.96, 0.15, 0.68, x, fl + 0.42, 5.42); cush(hide, 0.96, 0.40, 0.15, x, fl + 0.68, 5.76, 0.18); } for (const s of [1, -1]) { for (const z of [3.90, 4.72]) cush(hide, 0.58, 0.15, 0.80, s * 1.28, fl + 0.42, z, 0, 0, true); k.add(tan, at(planar(new THREE.CapsuleGeometry(0.085, 1.9, 6, 14), 1, 9), s * 1.55, fl + 0.64, 4.56, Math.PI / 2)); cush(s > 0 ? tan : { c: 0x24364e, r: 0.85 }, 0.40, 0.36, 0.13, s * 1.18, fl + 0.70, 5.56, 0.42, s * 0.18); } cush({ c: 0x24364e, r: 0.85 }, 0.38, 0.34, 0.12, 0.72, fl + 0.70, 5.60, 0.40, -0.2);
  k.add(teak, teakUV(at(box(1.05, 0.045, 0.85, 0.02), 0, fl + 0.70, 4.15))); k.add(plain, at(box(1.10, 0.030, 0.90, 0.014), 0, fl + 0.695, 4.15)); k.add(steel, at(cyl(0.045, 0.06, 0.66, 16), 0, fl + 0.34, 4.15), at(cyl(0.20, 0.22, 0.025, 24), 0, fl + 0.02, 4.15), at(cyl(0.085, 0.07, 0.17, 18), -0.12, fl + 0.81, 4.02)); k.add({ c: 0x12391f, r: 0.12, k: 1 }, limb([[-0.10, fl + 0.80, 4.02], [-0.04, fl + 1.03, 4.0]], [0.036, 0.016], 1, 8, 10)); for (const [x, z] of [[0.26, 4.32], [0.33, 4.02], [-0.33, 4.36]]) k.add({ c: 0xcfe0e6, r: 0.05, m: 0.3, k: 1 }, at(cyl(0.032, 0.026, 0.10, 12), x, fl + 0.775, z)); k.add({ c: 0xf3f1ea, r: 0.4, k: 0.6 }, at(cyl(0.13, 0.09, 0.025, 22), 0.02, fl + 0.737, 4.33)); k.add({ c: 0xc33d2a, r: 0.45 }, ...[[0, 4.33], [0.05, 4.30], [-0.03, 4.28], [0.02, 4.37]].map(([x, z]) => at(new THREE.SphereGeometry(0.032, 8, 6), x, fl + 0.77, z)));
  for (const s of [1, -1]) { cush(hide, 0.92, 0.17, 1.55, s * 0.50, D(0.8) + 0.13, -4.02, 0.02, 0, false); cush(hide, 0.90, 0.13, 0.62, s * 0.50, D(0.8) + 0.215, -3.12, 0.14); cush(tan, 0.52, 0.09, 0.20, s * 0.50, D(0.8) + 0.31, -2.98, 0.14); } k.add(pearl, at(box(2.06, 0.09, 2.42, 0.045), 0, D(0.8) + 0.055, -3.72, 0.02)); k.add(steel, at(box(0.60, 0.05, 0.60, 0.02), 0, D(0.9) + 0.075, H.z(0.895))); k.add(glass, at(box(0.53, 0.05, 0.53, 0.02), 0, D(0.9) + 0.084, H.z(0.895))); k.add(steel, at(cyl(0.075, 0.095, 0.13, 20), 0.0, D(0.955) + 0.12, H.z(0.955)), at(cyl(0.10, 0.10, 0.02, 20), 0.0, D(0.955) + 0.19, H.z(0.955)));

  const rail = (h: number): P3[] => Array.from({ length: 13 }, (_, i) => { const u = 0.5 + (i / 12) * 0.492; return [Math.max(0.05, inner(u) + 0.1), D(u) + h * Math.min(1, i / 1.5), H.z(u) + 0.05 - 0.06 * Math.pow(i / 12, 8)]; }); for (const h of [0.62, 0.42, 0.22]) k.add(steel, pair(tube(rail(h), h > 0.5 ? 0.018 : 0.005, 70))); for (let i = 1.5; i < 12.6; i += 1.55) { const u = 0.5 + (i / 12) * 0.492, x = Math.max(0.05, inner(u) + 0.1), z = H.z(u) + 0.05; k.add(steel, pair(at(cyl(0.012, 0.012, 0.62, 8), x, D(u) + 0.31, z)), pair(at(cyl(0.028, 0.032, 0.02, 12), x, D(u) + 0.05, z))); }
  const cleats = addCleats(k, P, H, [0.05, 0.47, 0.9]);
  const bz = H.z(1), by = D(1); k.add(steel, at(box(0.17, 0.035, 0.62, 0.015), 0, by + 0.055, bz + 0.02), ...pair(at(box(0.012, 0.10, 0.34, 0.004), 0.085, by + 0.07, bz - 0.20)), at(cyl(0.045, 0.045, 0.14, 16), 0, by + 0.045, bz - 0.29, 0, 0, Math.PI / 2));
  for (const [s, f] of [[-1, S.red], [1, S.green]] as const) { const x = s * (H.side(0.8, 0.90)[0] + 0.012), z = H.z(0.8); k.add(steel, at(box(0.05, 0.085, 0.26, 0.02), x, D(0.8) - 0.115, z, 0, -s * 0.42)); k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.05, 0.05, 0.18, 0.02), x + s * 0.016, D(0.8) - 0.115, z - 0.01, 0, -s * 0.42)); }
  for (const s of [0.43, 0.57]) { const d = s < 0.5 ? -1 : 1; k.add(rubber, tube([lift(s, 0.215, 0.05), lift(s + d * 0.018, 0.40, 0.034), lift(s + d * 0.034, 0.56, 0.030)], 0.006, 12), tube([lift(s + d * 0.012, 0.34, 0.020), lift(s + d * 0.034, 0.56, 0.020), lift(s + d * 0.056, 0.76, 0.020)], 0.0045, 14)); } for (const s of [1, -1]) k.add(steel, tube([[s * 1.40, crownY(1.4, 0.2) + 0.11, 0.2], [s * 1.42, crownY(1.4, 0.35) + 0.20, 0.35], [s * 1.42, crownY(1.4, 2.1) + 0.20, 2.0], [s * 1.40, crownY(1.4, 2.2) + 0.11, 2.15]], 0.013, 24)); for (let i = 0; i < 5; i++) k.add(dark, both(3, 1, (u, v) => { const p = 0.17 + i * 0.022 + v * 0.012 + u * 0.013; return H.side(p, 0.58 + v * 0.13, 0.036); }));

  const fendPts: { x: number; y: number; z: number; s: number }[] = [];
  for (const s of [1, -1]) for (const u of [0.16, 0.36, 0.56]) fendPts.push({ x: s * (H.half(u) + 0.17), y: D(u), z: H.z(u), s });

  return {
    wind, screens, radar, wheel, throttles, artifact,
    plateGeo: surf(10, 2, (a, v) => tran((a * 2 - 1) * 0.46, 0.40 + v * 0.31, 0.020)),
    flagBase: [1.52, D(0), H.z(0)],
    flagTop: [1.52, D(0) + 0.98, H.z(0) + 0.17],
    fendPts,
    cleats, bow: [0, by, bz], socket: [1.86, 1.12, 3.0],
    cabinPos: [0, topY - 0.25, 2.7],
    lamps: running(H.half(0.8) + 0.06, D(0.8) - 0.115, H.z(0.8), [0, ay + 0.51, az + 0.15], [0, D(0) - 0.055, H.z(0) + R + 0.06], 0.75),
    helmEye: [-0.1, 2.36, 0.5],
    platform: [0, 0.46, 6.72],
    wheelPos,
  };
}
