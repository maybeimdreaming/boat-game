// The Skipjack 30 in the finish of the other three (B-02d), shown with ?look=next. Her lines, engines, lettering, seats, way
// aboard, helm and screens are those of skipjack.ts, which everybody else still gets. What is new is all that is fitted to
// them: stitched upholstery, a carbon dash, laid teak, real glass and shade in every corner. Bow toward -Z, waterline at y = 0.
import * as THREE from 'three';
import { at, both, cyl, limb, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { light } from '../level.ts';
import { Fused, S, running } from './finish.ts';
import type { Finish } from './finish.ts';
import { Artifact } from './artifact.ts';
import { Grounded, M, boatGlass } from './boatfinish.ts';
import { AXIS, ENGINE_X, SOLE, lettering, moulding, outboard, skipjackLines } from './skipjack.ts';
import { LINE, NAVY, backrest, bevel, cleats, coil, cushion, dash, eye, finishes, full, hatch, helmSeat, long, planks, rail, rope, seam, sheet, slab, small, smooth, trim, wire } from './yacht-parts.ts';
import type { HullLines, Remodel } from './yacht-parts.ts';
import { makeRadar, makeScreens, makeThrottles, makeWheel } from './yacht-kit.ts';
import type { Palette, Shell } from './yacht-kit.ts';

export function buildSkipjack30(h: Shell, k: Fused, base: Palette, uber: THREE.Material): Remodel {
  const F = finishes(base), P: Palette = { ...base, gel: F.gel, pearl: F.white, shell: F.shell }, { gel, boot, foul, dark, glass, steel, teak, led, warm, solar } = P, { white, shell, metal, rubber, carbon, wood, gap } = F;
  const grip: Finish = { c: 0xb9bfc1, r: 0.82, s: S.deck }, hide: Finish = { c: 0xe9e4d9, r: 0.58, s: S.hide }, slate: Finish = { c: 0x39424b, r: 0.55, s: S.hide }, pipe: Finish = { ...white, r: 0.24 };
  const H = skipjackLines(), D = H.deck, z = H.z, lines = H as unknown as HullLines, inner = (u: number) => Math.max(0, H.half(u) - 0.18 - 0.07 * u), floor = (u: number, y: number) => Math.max(0, Math.min(inner(u) - 0.05, H.wide(u, y) - 0.07));
  /** Lays the ribs of upholstery along a strip `l` metres long. */ const stitch = (g: THREE.BufferGeometry, l: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 1.7 + uv.getX(i) * Math.round(l / 0.17) * 0.17, 6.2 + uv.getY(i) * 0.62); return g; };

  // ---- hull ----
  const knee = (u: number) => 0.66 + 0.07 * u, jut = (u: number) => 0.028 * Math.min(1, u * 6 + 0.25) * (1 - Math.pow(u, 5)), hull = (u: number, v: number, off = 0): P3 => { const q = knee(u); return H.side(u, v, off + (v > q ? jut(u) * (1 - 0.75 * smooth(q, 1, v)) : 0)); };
  k.add(foul, both(40, 5, H.bottom), both(44, 1, (u, v) => H.side(u, v * 0.12))); k.add(boot, both(48, 1, (u, v) => H.side(u, 0.122 + v * 0.036, 0.004))); k.add({ ...foul, c: 0x0c1118 }, both(48, 1, (u, v) => H.side(u, 0.112 + v * 0.060, 0.001)));
  k.add(boot, both(48, 2, (u, v) => { const t = Math.min(1, (1 - u) * 5), p = H.side(u * 0.985, Math.max(0, 0.02 + (v - 0.5) * 0.05)); return [p[0] + (v === 0.5 ? 0.055 * t : 0.002), p[1] - (v === 0.5 ? 0.014 : 0), p[2]]; })); if (small()) for (const w of [0.36, 0.68]) k.add(foul, both(32, 2, (u, v) => { const q = u * 0.90, p = H.bottom(q, w + (v - 0.5) * 0.05), t = Math.min(1, (1 - u) * 6); return [p[0] + (v === 0.5 ? 0.030 * t : 0), p[1] - (v === 0.5 ? 0.020 * t : 0), p[2]]; }));
  k.add(gel, both(64, 7, (u, v) => H.side(u, 0.17 + v * (knee(u) - 0.17))), both(64, 1, (u, v) => H.side(u, knee(u) + v * 0.012, v * jut(u))), both(64, 4, (u, v) => { const q = knee(u) + 0.012; return hull(u, q + v * (0.952 - q)); })); k.add(led, both(48, 1, (u, v) => hull(0.02 + u * 0.95, 0.905 + v * 0.013, 0.004)));
  const rub = (off: number) => (u: number, up: number, o: number): P3 => { const p = hull(0.002 + u * 0.995, 0.964, off + o); return [p[0], p[1] + up, p[2]]; }; k.add(rubber, ...trim(rub(0), 0.032, 0.026, 60)); k.add(steel, ...trim(rub(0.028), 0.012, 0.0095, 60));
  if (small()) {
    // Louvres with a polished frame, drains, and the door in her side where people step aboard.
    for (let i = 0; i < 5; i++) k.add(gap, both(1, 3, (a, v) => hull(0.482 + i * 0.0125 + a * 0.0078 + v * 0.012, 0.42 + v * 0.17, 0.003))); k.add(steel, both(1, 1, (a, v) => hull(0.478 + a * 0.076, 0.404 + v * 0.008, 0.004)));
    for (const [u, v] of [[0.05, 0.27], [0.24, 0.27], [0.43, 0.27], [0.45, 0.27]]) { const p = H.side(u, v, 0.003); k.add(steel, pair(at(cyl(0.026, 0.026, 0.010, 14), ...p, 0, 0, Math.PI / 2))); k.add(gap, pair(at(cyl(0.015, 0.015, 0.014, 10), ...p, 0, 0, Math.PI / 2))); }
    for (const s of [1, -1]) { seam(gap, k, [[0.333, 0.95], [0.333, 0.38], [0.338, 0.36], [0.440, 0.36], [0.445, 0.38], [0.445, 0.95]].map(([u, v]): P3 => { const p = hull(u, v, 0.001); return [s * p[0], p[1], p[2]]; }), 0.0028); k.add(steel, ...[0.50, 0.80].map((v) => { const p = hull(0.333, v, 0.004); return at(bevel(0.012, 0.055, 0.05, 0.003), s * p[0], p[1], p[2]); })); }
  }

  // ---- transom, platforms and engine brackets ----
  const tran = (q: number, v: number, off = 0): P3 => { const p = H.side(0, v), e = Math.pow(Math.abs(q), 9); return [p[0] * q, p[1], p[2] + 0.03 * (1 - e) + off]; }; k.add(gel, surf(26, 4, (a, v) => tran(a * 2 - 1, 0.10 + v * 0.85))); k.add(foul, surf(12, 1, (a, v) => tran(a * 2 - 1, v * 0.10)), surf(16, 3, (a, v) => { const p = H.bottom(0, Math.abs(a * 2 - 1)), y = H.side(0, 0.02)[1]; return [Math.sign(a - 0.5) * p[0], p[1] + (y - p[1]) * v, p[2] + 0.03]; })); k.add(rubber, surf(26, 2, (a, v) => tran(a * 2 - 1, 0.945 + v * 0.035, 0.024 * Math.sin(v * Math.PI))));
  for (const s of [1, -1]) {
    k.add(white, ...moulding([[0.19, 0.27, 0.22, 4.77, 5], [0.225, 0.305, 0.245, 4.80, 6], [0.30, 0.315, 0.255, 4.80, 6], [0.325, 0.305, 0.245, 4.80, 6], [0.333, 0.285, 0.225, 4.80, 6]], 28, 4, false, s * 0.98)); k.add(teak, planks(at(bevel(0.50, 0.014, 0.39, 0.004), s * 0.98, 0.339, 4.81))); if (small()) k.add(wood, ...[-1, 1].map((e) => long(at(bevel(0.545, 0.013, 0.030, 0.004), s * 0.98, 0.339, 4.81 + e * 0.208), 1, 0.1)));
    k.add(metal, at(bevel(0.24, 0.34, 0.13, 0.02), s * ENGINE_X, 0.78, 4.63), at(bevel(0.17, 0.30, 0.16, 0.02), s * ENGINE_X, 0.56, 4.67), at(bevel(0.30, 0.010, 0.20, 0.003), s * 0.84, -0.17, 4.70, 0.10)); k.add(steel, at(cyl(0.022, 0.022, 0.34, 10), s * ENGINE_X, 0.90, 4.65, 0, 0, Math.PI / 2));
    if (small()) k.add(steel, ...[-0.075, 0.075].map((x) => at(cyl(0.016, 0.016, 0.20, 8), s * ENGINE_X + x, 0.42, 4.69, 0.25)), ...[0.66, 0.90].flatMap((y) => [-0.09, 0.09].map((x) => at(cyl(0.014, 0.014, 0.012, 6), s * ENGINE_X + x, y, 4.70, Math.PI / 2))));
    rail(k, steel, [[s * 1.22, 0.335, 4.95], [s * 1.23, 0.74, 4.92], [s * 1.23, 0.86, 4.84], [s * 1.22, 1.06, 4.62], [s * 1.21, 1.08, 4.50]], () => null, 0.0145, 26);
  }
  if (small()) k.add(steel, ...[0, 1].map((i) => at(bevel(0.26, 0.012, 0.030, 0.003), -0.98, 0.20 - i * 0.24, 5.05)), ...[-0.12, 0.12].map((x) => at(cyl(0.010, 0.010, 0.62, 6), x - 0.98, 0.03, 5.05)));

  // ---- side decks: a rolled edge, grip and flush fittings ----
  const cap = (u: number, v: number, up = 0): P3 => { const w = hull(u, 1)[0], i = inner(u); return [w + (i - w) * v, D(u) + 0.042 * Math.pow(Math.sin(v * Math.PI), 0.45) + up, z(u)]; };
  k.add(white, both(58, 6, (u, v) => cap(u, v)), both(58, 1, (u, v) => hull(u, 0.976 + 0.024 * v)), surf(24, 4, (a, v) => { const w = H.side(0, 1)[0]; return [w * (a * 2 - 1), D(0) + 0.042 * Math.pow(Math.sin(v * Math.PI), 0.45), 4.575 - v * 0.20]; }));
  for (const [a, b] of [[0.10, 0.31], [0.33, 0.45], [0.51, 0.70], [0.72, 0.86]]) k.add(grip, both(12, 4, (u, v) => cap(a + (b - a) * u, 0.20 + 0.58 * v, 0.004)));
  if (small()) for (const s of [1, -1]) {
    const set = (u: number, v: number): P3 => { const p = cap(u, v); return [s * p[0], p[1] + 0.003, p[2]]; };
    for (const u of [0.085, 0.32, 0.50]) { const p = set(u, 0.5); k.add(steel, at(cyl(0.040, 0.043, 0.010, 18), ...p, 0.05)); k.add(gap, at(cyl(0.027, 0.027, 0.012, 14), p[0], p[1] + 0.002, p[2])); } for (const u of [0.46, 0.71]) { const p = set(u, 0.55); k.add(steel, at(cyl(0.046, 0.046, 0.008, 18), ...p)); k.add(gap, at(cyl(0.039, 0.039, 0.010, 14), p[0], p[1] + 0.001, p[2])); }
  }

  // ---- inside: moulded sides, a laid sole, one step up to the bow ----
  const BREAK = 0.64, UP = 0.68, TIP = 0.875, wall = (q: number, y0: number, v: number): P3 => { const w = inner(q), f = floor(q, y0), y = D(q) + (y0 - D(q)) * v; return [Math.min(w - 0.02 * Math.min(1, v * 4) + (f - w + 0.02) * v * v, H.wide(q, y) - 0.05), y, z(q)]; };
  k.add(shell, both(24, 4, (u, v) => wall(u * BREAK, SOLE, v)), both(14, 4, (u, v) => wall(BREAK + u * (TIP - BREAK), UP, v)));
  for (const [a, b, y] of [[0, BREAK, SOLE], [BREAK, TIP, UP]] as const) { k.add(teak, planks(surf(16, 6, (u, v) => { const q = a + u * (b - a); return [Math.max(0, floor(q, y) - 0.075) * (v * 2 - 1), y, z(q)]; }))); k.add(wood, ...both(16, 1, (u, v) => { const q = a + u * (b - a), w = floor(q, y); return [Math.max(0, w - v * 0.080), y + 0.001, z(q)]; }).map((g) => long(g, 4, 0.08))); if (small()) k.add(gap, both(16, 1, (u, v) => { const q = a + u * (b - a), w = floor(q, y); return [Math.max(0, w - 0.076 - v * 0.007), y + 0.0025, z(q)]; })); }
  k.add(shell, surf(8, 1, (a, v) => [floor(BREAK, SOLE) * (a * 2 - 1), SOLE + (UP - SOLE) * v, z(BREAK)])); k.add(steel, at(bevel(floor(BREAK, SOLE) * 2, 0.014, 0.030, 0.004), 0, UP, z(BREAK) + 0.005)); k.add(warm, both(18, 1, (u, v) => { const q = 0.03 + u * 0.55; return [floor(q, SOLE) - 0.004, SOLE + 0.07 + v * 0.010, z(q)]; }), at(bevel(1.7, 0.008, 0.006, 0), 0, UP - 0.03, z(BREAK) + 0.014));
  // Padded sides to lean on, a gaff and two rods stowed below them.
  k.add(slate, ...both(22, 5, (u, v) => { const q = 0.09 + u * 0.52, p = Math.sin(v * Math.PI); return [inner(q) - 0.010 - 0.058 * Math.pow(p, 0.55) * Math.pow(1 - Math.pow(Math.abs(u * 2 - 1), 20), 0.5), D(q) - 0.030 - v * 0.20, z(q)]; }).map((g) => stitch(g, 4.76)));
  if (small()) for (const s of [1, -1]) { for (const y of [0.76, 0.70]) k.add(y > 0.72 ? dark : carbon, wire([[s * 1.215, y, 1.15], [s * 1.225, y + 0.02, 2.2], [s * 1.18, y + 0.03, 3.3]], 0.009, 12)); k.add(rubber, ...[1.35, 3.1].map((q) => at(bevel(0.03, 0.13, 0.03, 0.006), s * 1.225, 0.74, q))); }

  // ---- bow: cushioned benches, a casting deck, the anchor locker and low rails ----
  const sit = (u: number) => D(u) - 0.27, seatIn = (u: number) => Math.max(0.10, inner(u) - 0.46);
  k.add(shell, both(14, 2, (u, v) => { const q = 0.70 + u * (TIP - 0.70); return [seatIn(q) + 0.02 - 0.035 * smooth(0.25, 0, v), UP + (sit(q) - UP) * v, z(q)]; }), pair(surf(4, 2, (a, v) => { const y = UP + (sit(0.70) - UP) * v, w = seatIn(0.70) + 0.02; return [w + (Math.min(inner(0.70), H.wide(0.70, y) - 0.05) - w) * a, y, z(0.70)]; }))); k.add(warm, both(12, 1, (u, v) => { const q = 0.705 + u * (TIP - 0.71); return [seatIn(q) + 0.012, sit(q) - 0.045 + v * 0.009, z(q)]; }));
  for (const [a, b] of [[0.700, 0.786], [0.788, TIP - 0.003]]) {
    const edge = (u: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 12)), 0.4), pad = (u: number, t: number): P3 => { const q = a + u * (b - a), i = seatIn(q) - 0.012, o = Math.min(inner(q), H.wide(q, sit(q)) - 0.05) - 0.030, c = Math.cos(t); return [i + (o - i) * (0.5 - 0.5 * Math.sign(c) * Math.pow(Math.abs(c), 0.42)), sit(q) + 0.125 * edge(u) * Math.pow(Math.max(0, Math.sin(t)), 0.34), z(q)]; };
    k.add(hide, ...both(16, 10, (u, v) => pad(u, v * Math.PI)).map((g) => stitch(g, (b - a) * 9.1))); if (small()) k.add({ ...slate, s: 0 }, pair(wire(Array.from({ length: 12 }, (_, i) => { const p = pad(0.03 + (i / 11) * 0.94, 0.42); return [p[0] - 0.003, p[1], p[2]] as P3; }), 0.006, 20)));
    k.add(slate, ...both(14, 5, (u, v) => { const q = a + u * (b - a), p = Math.pow(Math.sin(v * Math.PI), 0.55) * edge(u); return [Math.max(0.02, inner(q) - 0.008 - 0.062 * p), D(q) - 0.020 - v * 0.135, z(q)]; }).map((g) => stitch(g, (b - a) * 9.1)));
  }
  const deckY = D(TIP) - 0.09, plat = (q: number) => deckY + (D(q) - 0.02 - deckY) * ((q - TIP) / (0.985 - TIP)); k.add(white, both(12, 1, (u, v) => { const q = TIP + u * (0.99 - TIP); return [inner(q), D(q) + 0.01 + (plat(q) - 0.02 - D(q)) * v, z(q)]; }), surf(14, 8, (u, v) => { const q = TIP + u * (0.985 - TIP); return [(inner(q) + 0.005) * (v * 2 - 1), plat(q), z(q)]; }), surf(8, 3, (a, v) => { const y = UP + (deckY - UP) * v; return [Math.min(inner(TIP), H.wide(TIP, y) - 0.04) * (a * 2 - 1), y, z(TIP)]; }));
  k.add(grip, surf(8, 6, (u, v) => { const q = TIP + 0.006 + u * 0.030; return [(inner(q) - 0.06) * (v * 2 - 1), plat(q) + 0.004, z(q)]; })); hatch(k, P, 0.42, 0.32, 0, plat(0.945) + 0.014, z(0.945), 0.06); if (small()) { coil(NAVY, k, 0.42, plat(0.922) + 0.008, z(0.922), 0.125, 4); k.add(metal, ...Array.from({ length: 8 }, (_, i) => { const g = new THREE.TorusGeometry(0.014, 0.0045, 4, 8); g.scale(1.4, 1, 1); return at(g, 0, D(0.985) + 0.042 + i * 0.001, z(0.976) - i * 0.030, i % 2 ? Math.PI / 2 : 0, Math.PI / 2); })); }
  const low: P3[] = Array.from({ length: 11 }, (_, i) => { const u = 0.60 + (i / 10) * 0.375, p = cap(u, 0.62); return [Math.max(0.05, p[0]), p[1] + 0.13 * Math.min(1, i / 0.8, (10 - i) / 0.6), p[2]]; }); for (const s of [1, -1]) rail(k, steel, low.map(([x, y, q]): P3 => [s * x, y, q]), (p, i) => i > 1 && i < 10 && i % 2 === 0 ? [p[0], cap(0.60 + (i / 10) * 0.375, 0.62)[1], p[2]] : null, 0.0135, 36);

  // ---- console: a moulded pod with a door, the dash, and a lounge on the front of it ----
  const dy = D(0.55);
  k.add(white, ...moulding([[SOLE, 0.76, 0.54, -1.10, 7], [0.60, 0.78, 0.56, -1.10, 7], [0.68, 0.80, 0.60, -1.10, 7], [0.80, 0.86, 0.645, -1.11, 8], [1.06, 0.92, 0.665, -1.11, 9], [dy + 0.035, 0.925, 0.665, -1.11, 9]], 48, 10), ...moulding([[dy + 0.02, 0.88, 0.55, -1.16, 5], [dy + 0.12, 0.83, 0.47, -1.09, 5], [dy + 0.28, 0.79, 0.30, -0.93, 5], [dy + 0.42, 0.74, 0.15, -0.79, 4]], 40, 8, true, 0, 0.012));
  dash(k, P, F, slate, dark, { y: dy - 0.02, z: -0.492, x: 0.12, w: 1.86, deep: 0.14, more: small(), pod: 1.42, out: 0.125 }); const screens = makeScreens(h, 0.46, -0.22, dy + 0.24, -0.490, -0.35, 0.58, 0.34);
  k.add(carbon, ...slab(0.20, 0.060, 0.26, 0.80, dy + 0.050, -0.40, { n: 5, r: 0.02, round: 22 })); const throttles = makeThrottles(P, uber, [0.82, dy + 0.065, -0.38], 0.15);
  if (small()) {
    for (const x of [0.02, 0.86]) { k.add(dark, at(cyl(0.075, 0.075, 0.012, 20), x * 0.94, 0.80, -0.462, Math.PI / 2)); k.add(steel, at(new THREE.TorusGeometry(0.076, 0.006, 5, 22), x * 0.94, 0.80, -0.455), at(cyl(0.022, 0.026, 0.016, 12), x * 0.94, 0.80, -0.452, Math.PI / 2)); }
    k.add(gap, at(bevel(0.010, 0.40, 0.56, 0.003), -0.900, 0.845, -1.12, 0, 0, 0.10)); k.add(white, at(bevel(0.016, 0.38, 0.54, 0.005), -0.902, 0.845, -1.12, 0, 0, 0.10)); k.add(steel, at(bevel(0.020, 0.06, 0.03, 0.005), -0.915, 0.86, -0.90, 0, 0, 0.10)); k.add(glass, at(bevel(0.010, 0.13, 0.42, 0.004), 0.905, 0.93, -1.14, 0, 0, -0.05)); k.add(steel, at(bevel(0.008, 0.155, 0.445, 0.003), 0.902, 0.93, -1.14, 0, 0, -0.05));
    // An extinguisher by the skipper's knee.
    k.add({ c: 0xb3211b, r: 0.3, k: 1 }, ...moulding([[SOLE + 0.06, 0.050, 0.050, -0.41, 2], [SOLE + 0.32, 0.050, 0.050, -0.41, 2], [SOLE + 0.37, 0.022, 0.022, -0.41, 2]], 14, 4, false, -0.66)); k.add(dark, at(bevel(0.035, 0.04, 0.08, 0.008), -0.66, SOLE + 0.39, -0.41));
  }
  helmSeat(k, P, 0.54, SOLE - 0.12, 0.40, hide, slate, 0.12); helmSeat(k, P, -0.54, SOLE - 0.12, 0.40, hide, slate, 0.12);
  const wheelPos: P3 = [0.54, dy + 0.14, -0.06], wheel = makeWheel(P, uber, wheelPos); k.add(dark, limb([[0.54, dy + 0.13, -0.07], [0.54, dy + 0.02, -0.42]], [0.028, 0.045], 1, 4, 14)); const artifact = new Artifact(dy); artifact.group.position.set(0.21, dy - 0.16, -0.775);
  k.add(shell, ...moulding([[UP - 0.12, 0.42, 0.26, -2.02, 6], [0.72, 0.44, 0.28, -2.02, 6], [0.95, 0.47, 0.31, -2.02, 6]], 32, 2)); for (const s of [1, -1]) { cushion(k, hide, 0.465, 0.135, 0.62, s * 0.235, 0.945, -2.05); backrest(k, slate, 0.44, 0.36, 0.10, s * 0.225, 1.245, -1.755, 0.24); }

  // ---- a clear screen in a carbon frame ----
  const screen = (a: number, v: number, g = 0): P3 => { const t = Math.min(1, Math.max(0, a)) * Math.PI, c = Math.cos(t), s = Math.max(0, Math.sin(t)), w = 0.865 - 0.10 * v + g, l = 1.02 - 0.46 * v + g; return [Math.sign(c) * Math.pow(Math.abs(c), 0.55) * w, dy + 0.05 + v * 0.86, -0.60 + 0.06 * v - Math.pow(s, 0.62) * l]; };
  const wind = new THREE.Mesh(surf(56, 8, (a, v) => screen(a, 0.03 + v * 0.95), true), boatGlass(h.pane)); h.pane.color.setHex(0x18252d); h.pane.opacity = 0.30;
  const line = (v: number, g = 0) => Array.from({ length: 25 }, (_, i): P3 => screen(i / 24, v, g)); k.add(carbon, tube(line(1), 0.014, 48)); k.add(rubber, tube(line(0.02), 0.016, 48)); for (const a of [0.004, 0.30, 0.70, 0.996]) k.add(carbon, sheet(3, 5, (u, v) => { const p = screen(a + (u - 0.5) * 0.014, v, 0.004 + 0.012 * Math.sin(u * Math.PI)); return p; })); if (small()) for (const a of [0.42, 0.58]) { k.add(dark, wire([screen(a, 0.03, 0.03), screen(a + (a < 0.5 ? -0.03 : 0.03), 0.4, 0.02), screen(a + (a < 0.5 ? -0.05 : 0.05), 0.62, 0.016)], 0.006, 8)); }

  // ---- T-top ----
  const leg = (p: P3[], r = 0.026, n = 26) => k.add(pipe, pair(tube(p, r, n)));
  leg([[0.90, SOLE, -1.42], [0.955, 1.10, -1.36], [0.945, 1.90, -1.20], [0.84, 2.60, -1.02]]); leg([[0.93, SOLE, -0.52], [0.975, 1.15, -0.46], [0.965, 1.90, -0.10], [0.90, 2.40, 0.46], [0.82, 2.60, 0.86]]); leg([[0.957, 1.62, -1.27], [0.975, 1.66, -0.75], [0.972, 1.66, -0.24]], 0.018, 12); leg([[0.955, 1.68, -1.26], [0.945, 2.10, -0.60], [0.905, 2.38, 0.42]], 0.018, 16);
  if (small()) { for (const q of [-1.42, -0.52]) k.add(metal, pair(at(cyl(0.055, 0.060, 0.014, 16), q < -1 ? 0.90 : 0.93, SOLE + 0.008, q))); k.add(slate, pair(stitch(tube([[0.962, 1.22, -1.345], [0.952, 1.5, -1.29], [0.947, 1.78, -1.226]], 0.034, 10), 0.6))); }
  const RZ = -0.12, crown = (x: number, q: number) => 2.715 - 0.045 * x * x - 0.022 * (q - RZ) * (q - RZ), roof = (a: number, r: number, up: number): P3 => { const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n = 2 / 5, q = RZ + Math.sign(s) * Math.pow(Math.abs(s), n) * 1.44 * r, x = Math.sign(c) * Math.pow(Math.abs(c), n) * 1.03 * r * (1 - 0.07 * Math.max(0, -(q - RZ) / 1.44)); return [x, crown(x, q) + up, q]; };
  const EDGE: readonly (readonly [number, number])[] = [[0, 0], [0.5, 0], [0.86, 0], [0.885, 0.014], [0.93, 0.014], [0.97, 0.004], [0.994, -0.018], [1, -0.044], [0.992, -0.070], [0.965, -0.086]], E = EDGE.length - 1; k.add(white, sheet(full() ? 64 : small() ? 48 : 24, E, (a, v) => { const t = v * E, i = Math.min(E - 1, Math.floor(t)), e = t - i; return roof(a, EDGE[i][0] + (EDGE[i + 1][0] - EDGE[i][0]) * e, EDGE[i][1] + (EDGE[i + 1][1] - EDGE[i][1]) * e); }));
  k.add(carbon, sheet(small() ? 48 : 20, 1, (a, v) => roof(a, 0.968 - v * 0.09, -0.087))); k.add(warm, surf(56, 1, (a, v) => roof(a, 0.876 - v * 0.010, -0.088))); k.add({ c: 0xcfd3d3, r: 0.8, s: M.cloth }, sheet(small() ? 40 : 16, 3, (a, v) => roof(a, 0.868 * (1 - v), -0.090))); if (small()) k.add({ c: 0x8d9497, r: 0.9 }, ...[-0.45, 0, 0.45].map((x) => surf(10, 1, (u, v) => { const q = RZ - 1.18 + u * 2.36, xx = x + (v - 0.5) * 0.012; return [xx, crown(xx, q) - 0.093, q]; })));
  k.add(pipe, tube(Array.from({ length: 41 }, (_, i): P3 => roof(i / 40, 0.93, -0.112)), 0.019, 56)); k.add(warm, ...[[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.8], [0.45, 0.8]].map(([x, q]) => at(cyl(0.040, 0.040, 0.008, 14), x, crown(x, q) - 0.095, q)));
  k.add(carbon, ...slab(1.04, 0.10, 0.30, 0, 2.565, -0.86, { n: 7, r: 0.03, round: 28 }).map((g) => at(at(g, 0, -2.565, 0.86), 0, 2.565, -0.86, 0.06))); if (small()) { k.add(steel, ...[-0.36, -0.12, 0.12, 0.36].map((x) => at(cyl(0.026, 0.026, 0.012, 14), x, 2.565, -0.706, Math.PI / 2))); k.add(gap, ...[-0.24, 0.24].map((x) => at(bevel(0.19, 0.004, 0.006, 0), x, 2.53, -0.708))); }
  for (const s of [1, -1]) { const g = surf(8, 5, (u, v) => { const x = s * (0.035 + v * 0.78), q = 1.10 - u * 1.30; return [x, crown(x, q) + 0.006, q]; }), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + 3, p.getZ(i) + 9); k.add(solar, g); } k.add({ ...steel, c: 0xaeb4b8, r: 0.35 }, surf(10, 10, (u, v) => { const x = (v - 0.5) * 1.68, q = 1.125 - u * 1.35; return [x, crown(x, q) + 0.003, q]; }));
  const ring = (y: number, w: number, l: number): P3[] => Array.from({ length: 33 }, (_, i) => { const t = (i / 32) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 0.6) * w, y, 0.42 + Math.sign(s) * Math.pow(Math.abs(s), 0.6) * l]; });
  k.add(pipe, tube(ring(3.07, 0.60, 0.46), 0.019, 52)); k.add(slate, stitch(tube(ring(3.07, 0.60, 0.46).slice(1, 16), 0.040, 30), 1.7)); for (const q of [0.02, 0.82]) k.add(pipe, pair(tube([[0.80, 2.67, q + (q < 0.4 ? -0.14 : 0.14)], [0.70, 2.90, q], [0.57, 3.07, q]], 0.017, 12)));
  k.add(dark, ...moulding([[2.69, 0.13, 0.17, -0.72, 3], [2.80, 0.075, 0.10, -0.70, 2.4], [2.85, 0.07, 0.09, -0.70, 2.2]], 20, 5, true)); const radar = makeRadar(P, uber, [0, 2.905, -0.70], 0.46);
  k.add(steel, at(cyl(0.010, 0.013, 0.30, 8), 0, 3.20, 0.88), tube([[-0.34, 3.07, 0.88], [0, 3.075, 0.885], [0.34, 3.07, 0.88]], 0.014, 10)); k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.030, 10, 8), 0, 3.35, 0.88), at(bevel(0.09, 0.036, 0.025, 0), 0, D(0) - 0.12, 4.60));
  k.add(white, ...moulding([[2.70, 0.085, 0.085, -0.75, 2], [2.76, 0.095, 0.095, -0.75, 2], [2.81, 0.075, 0.075, -0.75, 2], [2.835, 0.03, 0.03, -0.75, 2]], 16, 6, true, 0.42), ...moulding([[2.70, 0.055, 0.055, -0.75, 2], [2.77, 0.05, 0.05, -0.75, 2], [2.79, 0.03, 0.03, -0.75, 2]], 14, 4, true, -0.42)); for (const s of [1, -1]) k.add(white, at(cyl(0.004, 0.011, 1.05, 6), s * 0.93, 3.17, -0.30, 0.16, 0, -s * 0.05)), k.add(steel, at(cyl(0.018, 0.022, 0.12, 8), s * 0.915, 2.70, -0.38, 0.16));

  // ---- rods in their launchers, and the long poles that spread the lines ----
  const TILT = 0.52, cs = Math.cos(TILT), sn = Math.sin(TILT), bait: Finish = { c: 0xc9a13a, r: 0.22, m: 0.9 };
  for (let i = 0; i < 6; i++) {
    const x = -0.75 + i * 0.30, o: P3 = [x, 2.52, 1.33], go = (t: number, back = 0): P3 => [x, o[1] + cs * t - sn * back, o[2] + sn * t + cs * back]; k.add(steel, at(cyl(0.027, 0.025, 0.28, 10), ...go(0.14), TILT)); k.add(rubber, at(cyl(0.030, 0.030, 0.018, 10), ...go(0.28), TILT)); if (light() || i === 2 || (!full() && i === 3)) continue;
    k.add({ c: 0x8a6a47, r: 0.9 }, at(cyl(0.017, 0.015, 0.34, 8), ...go(0.42), TILT)); k.add(i % 2 ? metal : bait, at(cyl(0.042, 0.042, 0.075, 14), ...go(0.50, -0.062), 0, 0, Math.PI / 2)); k.add(dark, at(cyl(0.050, 0.050, 0.010, 14), x + 0.040, go(0.50, -0.062)[1], go(0.50, -0.062)[2], 0, 0, Math.PI / 2), limb([go(0.55), go(1.0, 0.01), go(1.50, 0.06)], [0.010, 0.007, 0.003], 1, 6, 5)); k.add(steel, at(bevel(0.012, 0.075, 0.014, 0), x + 0.056, go(0.50, -0.062)[1] - 0.02, go(0.50, -0.062)[2], 0.5));
    if (full()) k.add(steel, ...[0.75, 1.0, 1.25, 1.45].map((t) => at(new THREE.TorusGeometry(0.014 - t * 0.005, 0.0025, 3, 8), ...go(t, -0.018), TILT + Math.PI / 2)));
  }
  k.add(pipe, ...[2.55, 2.70].map((y) => at(cyl(0.013, 0.013, 1.62, 8), 0, y, 1.33 + (y - 2.52) * Math.tan(TILT) - 0.03, 0, 0, Math.PI / 2))); if (small()) for (const s of [1, -1]) { k.add(steel, at(cyl(0.030, 0.034, 0.10, 10), s * 0.96, 2.70, 0.30)); k.add(carbon, limb([[s * 0.96, 2.74, 0.30], [s * 1.12, 3.05, 1.30], [s * 1.32, 3.32, 2.55]], [0.019, 0.013, 0.005], 1, 10, 6)); }
  for (const [x, y, q, a] of [[0.24, 2.64, -1.56, 0], [-0.24, 2.64, -1.56, 0], [-1.04, 2.62, 0.62, -Math.PI / 3], [1.04, 2.62, 0.62, Math.PI / 3], [0, 2.60, 1.33, Math.PI]] as const) eye(k, P, x, y, q, a);

  // ---- cockpit: benches, and behind them the bait station ----
  for (const s of [1, -1]) { k.add(shell, ...moulding([[SOLE, 0.185, 0.565, 1.92, 7], [0.62, 0.19, 0.57, 1.92, 7], [0.66, 0.215, 0.60, 1.92, 7], [0.90, 0.235, 0.62, 1.92, 8]], 28, 3, false, s * 0.955)); for (const q of [1.605, 2.235]) cushion(k, hide, 0.465, 0.135, 0.62, s * 0.955, 0.885, q, { turn: true }); k.add(warm, at(bevel(0.006, 0.008, 1.0, 0), s * (0.955 - 0.222), 0.868, 1.92)); if (small()) k.add(steel, at(bevel(0.008, 0.03, 0.07, 0.002), s * (0.955 - 0.226), 0.80, 1.92)); }
  k.add(shell, ...moulding([[SOLE, 1.00, 0.26, 2.90, 9], [0.64, 1.02, 0.28, 2.90, 9], [0.90, 1.16, 0.32, 2.88, 9]], 36, 2)); for (const s of [1, -1]) { cushion(k, hide, 1.13, 0.145, 0.62, s * 0.575, 0.895, 2.85); backrest(k, slate, 1.10, 0.29, 0.13, s * 0.575, 1.165, 3.205, 0.16); if (small()) k.add(steel, ...[-0.36, 0.36].map((x) => at(bevel(0.05, 0.16, 0.012, 0.003), s * 0.575 + x, 1.10, 3.232, 0.16))); }
  k.add(white, ...moulding([[SOLE, 1.00, 0.42, 3.76, 9], [1.02, 1.10, 0.47, 3.76, 10], [1.085, 1.11, 0.475, 3.76, 10], [1.10, 1.09, 0.455, 3.76, 10]], 44, 5)); k.add(wood, at(bevel(0.80, 0.018, 0.46, 0.005), 0, 1.110, 3.90)); k.add(metal, at(bevel(0.40, 0.010, 0.17, 0.004), -0.12, 1.104, 3.52)); k.add({ ...metal, c: 0x4d5356 }, at(bevel(0.35, 0.008, 0.13, 0.003), -0.12, 1.107, 3.52));
  for (const s of [1, -1]) { k.add(rubber, at(bevel(0.48, 0.012, 0.58, 0.004), s * 0.75, 1.102, 3.78)); k.add(glass, at(bevel(0.44, 0.022, 0.54, 0.007), s * 0.75, 1.110, 3.78)); k.add(led, at(bevel(0.40, 0.005, 0.010, 0), s * 0.75, 1.122, 3.53)); if (small()) k.add(steel, at(bevel(0.05, 0.012, 0.05, 0.003), s * 0.75, 1.124, 4.00), ...[-0.14, 0.14].map((x) => at(bevel(0.05, 0.010, 0.03, 0.003), s * 0.75 + x, 1.120, 3.505))); }
  if (small()) {
    k.add(steel, tube([[0.10, 1.10, 3.46], [0.10, 1.25, 3.46], [0.08, 1.30, 3.49], [0.04, 1.29, 3.53]], 0.009, 14)); k.add({ ...steel, r: 0.2 }, at(bevel(0.17, 0.0025, 0.026, 0), 0.10, 1.1215, 3.86, 0, 0.5)); k.add(dark, at(bevel(0.10, 0.016, 0.022, 0.005), 0.215, 1.126, 3.795, 0, 0.5));
    for (const x of [-0.62, 0, 0.62]) { k.add(gap, at(bevel(0.50, 0.17, 0.008, 0), x, 0.90, 4.232, -0.06)); k.add(white, at(bevel(0.48, 0.15, 0.014, 0.004), x, 0.90, 4.232, -0.06)); k.add(steel, at(bevel(0.09, 0.018, 0.018, 0.005), x, 0.94, 4.240)); }
    // A line made up on the port quarter.
    coil(LINE, k, -0.80, SOLE + 0.004, 0.98, 0.15, 4); k.add(LINE, rope([[-1.30, D(0.06) + 0.10, 3.98], [-1.22, D(0.08) + 0.055, 3.84], [-1.20, D(0.1) + 0.05, 3.68], [-1.25, D(0.11) + 0.05, 3.55]], 0.0105, 14));
  }
  k.add(steel, at(cyl(0.020, 0.026, 0.12, 12), 0, 1.06, 4.44), at(cyl(0.012, 0.012, 0.16, 10), 0, 1.095, 4.44, 0, 0, Math.PI / 2), at(bevel(0.014, 0.12, 0.16, 0.005), inner(0.26) - 0.02, 0.93, 2.2)); // the towing post, and the lid over the charging socket

  const ties = cleats(k, P, lines, [0.06, 0.48, 0.90]), bz = z(1), by = D(1); k.add(metal, at(bevel(0.13, 0.026, 0.46, 0.008), 0, by + 0.045, bz + 0.03), ...pair(at(bevel(0.010, 0.065, 0.20, 0.003), 0.066, by + 0.052, bz - 0.14, 0.08))); k.add(rubber, at(cyl(0.038, 0.038, 0.11, 14), 0, by + 0.045, bz - 0.19, 0, 0, Math.PI / 2)); if (small()) { const e = H.side(0.995, 0.42); k.add(steel, at(new THREE.TorusGeometry(0.042, 0.011, 7, 16), 0, e[1], e[2] - 0.02, 0, Math.PI / 2)); }
  const lamp = H.side(0.80, 0.86); for (const [s, f] of [[-1, S.red], [1, S.green]] as const) { k.add(steel, at(bevel(0.040, 0.06, 0.20, 0.010), s * (lamp[0] + 0.010), lamp[1], lamp[2], 0, -s * 0.62)); k.add({ c: 0x111111, r: 0.2, s: f }, at(bevel(0.040, 0.034, 0.14, 0.008), s * (lamp[0] + 0.022), lamp[1], lamp[2] - 0.008, 0, -s * 0.62)); }

  // ---- engines, which turn with the wheel ----
  const words = lettering(H), block = outboard(P, new Grounded()), motors = [1, -1].map((s) => { const g = new THREE.Group(), m = new THREE.Mesh(block, uber); m.castShadow = m.receiveShadow = true; g.add(m, new THREE.Mesh(words.engine, words.mat)); g.position.set(s * ENGINE_X, 0, AXIS); return g; });
  const fendPts = [1, -1].flatMap((s) => [0.16, 0.42, 0.66].map((u) => ({ x: s * (H.half(u) + 0.16), y: D(u), z: z(u), s })));
  return {
    wind, screens, radar, wheel, throttles, artifact, fendPts, cleats: ties, bow: [0, by, bz], socket: [1.42, 0.96, 2.2], cabinPos: [0, 2.3, 0.6], wheelPos,
    plateGeo: surf(10, 2, (a, v) => tran(0.52 + a * 0.40, 0.42 + v * 0.34, 0.006)), flagBase: [1.14, D(0) + 0.02, 4.47], flagTop: [1.14, D(0) + 1.00, 4.64],
    lamps: running(lamp[0] + 0.03, lamp[1], lamp[2], [0, 3.35, 0.88], [0, D(0) - 0.12, 4.64], 0.72), helmEye: [-0.08, 2.02, 0.72], platform: [0, 1.12, 3.62],
    motors, extra: [words.mesh], repaint: words.paint, discard: () => { words.mat.map?.dispose(); },
  };
}
