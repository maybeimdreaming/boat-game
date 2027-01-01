// What the Skipjack 30 is drawn from (B-01): the lines of her hull, her outboards and the words on her side. centreconsole.ts puts her
// together. Bow toward -Z, starboard +X, waterline at y = 0. The bottom, the chine, the side decks amidships, the seats and the way
// aboard are where they always were, so the sea, the ropes, the riders and collisions need not know.
import * as THREE from 'three';
import { at, box as rounded, cyl, limb, lines, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { drawing, light } from '../level.ts';
import { Fused } from './finish.ts';
import type { Palette } from './yacht-kit.ts';

/** Rounded only where an edge is big enough to catch the light: a rounded box costs 25 plain ones. */
const box = (w: number, h: number, l: number, r = 0.04) => rounded(w, h, l, Math.min(w, h, l) < (drawing.level === 'full' ? 0.03 : 0.07) ? 0 : r);
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One level of a moulding: height, half width, half length, middle, and how square it is (2 is an ellipse). */
export type Slice = readonly [y: number, w: number, l: number, z: number, n: number];
const slice = (s: readonly Slice[], v: number, smooth: boolean): Slice => {
  const q = v * (s.length - 1), i = Math.min(s.length - 2, Math.floor(q)), t = q - i, a = s[Math.max(0, i - 1)], b = s[i], c = s[i + 1], d = s[Math.min(s.length - 1, i + 2)];
  return b.map((_, j) => smooth ? 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t) : b[j] + (c[j] - b[j]) * t) as unknown as Slice;
};
/** A moulding stacked up from slices, with a lid. `crown` domes the lid. */
export function moulding(s: readonly Slice[], round: number, up: number, smooth = false, x = 0, crown = 0): THREE.BufferGeometry[] {
  const rim = (a: number, q: Slice, k = 1): P3 => { const t = a * Math.PI * 2, c = Math.cos(t), z = Math.sin(t), e = 2 / q[4]; return [x + Math.sign(c) * Math.pow(Math.abs(c), e) * q[1] * k, q[0], q[3] + Math.sign(z) * Math.pow(Math.abs(z), e) * q[2] * k]; };
  const top = s[s.length - 1];
  return [surf(round, up, (a, v) => rim(a, slice(s, v, smooth)), true), surf(round, crown ? 4 : 1, (a, v) => { const p = rim(a, top, 1 - v); return [p[0], p[1] + crown * (1 - (1 - v) * (1 - v)), p[2]]; }, true)];
}

/** Her lines: today's bottom and chine, with topsides that hollow and spread toward a taller bow. */
export function skipjackLines() {
  const old = lines({ len: 9.1, beam: 3.1, draft: 0.58, deck: 1.02, sheer: 0.30, full: 0.47, flare: 0.84, chine: 0.04, rake: 0.85, stern: 0.88 });
  const deck = (u: number) => old.deck(u) + 0.19 * Math.pow(u, 5), z = old.z;
  const half = (u: number) => u <= 0.47 ? old.half(u) : 1.55 * Math.pow(Math.max(0, 1 - Math.pow((u - 0.47) / 0.53, 2.7)), 0.70);
  const cw = (u: number) => old.side(u, 0)[0], cy = (u: number) => old.side(u, 0)[1], aft = (u: number, y: number) => z(u) + 0.85 * Math.pow(u, 6) * Math.max(0, 1 - (y + 0.58) / (deck(u) + 0.58));
  const out = (u: number, v: number) => { const a = 0.35 - 0.27 * u; return cw(u) + (half(u) - cw(u)) * (a * v + (1 - a) * Math.pow(v, 1 + 2.3 * Math.pow(u, 1.4))); };
  const side = (u: number, v: number, off = 0): P3 => { const y = cy(u) + (deck(u) - cy(u)) * v; return [Math.max(0, out(u, v) + off), y, aft(u, y)]; };
  const bottom = (u: number, v: number): P3 => { const k = -0.58 + (0.58 + cy(u) * 0.55) * Math.pow(u, 5), y = k + (cy(u) - k) * Math.pow(v, 1.15); return [cw(u) * v, y, aft(u, y)]; };
  /** Half her width at a height, abreast of where the deck is at `u`, for keeping what is inside her inside. Her stem leans, so low down that is further forward. */
  const wide = (u: number, y: number) => { let q = u; for (let i = 0; i < 6; i++) q = Math.min(1, Math.max(0, u + (aft(q, y) - z(q)) / 9.1)); return out(q, Math.min(1, Math.max(0, (y - cy(q)) / (deck(q) - cy(q))))); };
  return { half, deck, side, bottom, z, wide };
}

export const ENGINE_X = 0.37, AXIS = 4.68, SOLE = 0.56;
const COWL: readonly Slice[] = [[0.93, 0.180, 0.305, 0.25, 3.2], [1.02, 0.208, 0.345, 0.255, 3.6], [1.18, 0.212, 0.36, 0.265, 3.6], [1.36, 0.205, 0.352, 0.27, 3.4], [1.52, 0.180, 0.31, 0.26, 3.0], [1.59, 0.135, 0.235, 0.24, 2.6]];
/** The lid of an outboard falls away toward the stern. */
const slant = (g: THREE.BufferGeometry) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.16 * step(1.05, 1.6, p.getY(i)) * (p.getZ(i) - 0.2)); g.computeVertexNormals(); return g; };
const cowlAt = (y: number, dz: number, off: number): P3 => { let v = 0; while (v < 1 && slice(COWL, v, true)[0] < y) v += 0.01; const [, w, l, z, n] = slice(COWL, Math.min(1, v), true); return [w * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(dz) / l, n)), 1 / n) + off, y - 0.16 * step(1.05, 1.6, y) * (z + dz - 0.2), z + dz]; };

/** One outboard, standing on its steering axis: the lid, the leg, the plate that keeps air from the propeller, and the propeller. */
export function outboard(P: Palette, k = new Fused()): THREE.BufferGeometry {
  const { pearl, dark, steel, rubber, gel } = P, small = !light();
  k.add(pearl, ...moulding(COWL, 44, 18, true, 0, 0.045).map(slant));
  k.add(dark, ...moulding([[0.70, 0.10, 0.17, 0.19, 2.6], [0.80, 0.165, 0.28, 0.235, 3], [0.94, 0.188, 0.315, 0.25, 3.3]], 32, 4, true));
  k.add(gel, surf(44, 2, (a, v) => { const [y, w, l, z, n] = slice(COWL, 0.215 + v * 0.055, true), t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / n; return [Math.sign(c) * Math.pow(Math.abs(c), e) * (w + 0.003), y, z + Math.sign(s) * Math.pow(Math.abs(s), e) * (l + 0.003)]; }, true));
  // The leg, the gear case and the skeg.
  k.add(dark, ...moulding([[-0.36, 0.028, 0.13, 0.27, 2], [-0.18, 0.045, 0.165, 0.27, 2.2], [0.05, 0.066, 0.18, 0.24, 2.4], [0.45, 0.085, 0.17, 0.20, 2.8], [0.74, 0.115, 0.18, 0.19, 3]], 24, 10, true));
  k.add(dark, ...moulding([[-0.185, 0.13, 0.27, 0.36, 2.6], [-0.170, 0.13, 0.27, 0.36, 2.6]], 22, 1), limb([[0, -0.40, -0.02], [0, -0.40, 0.2], [0, -0.40, 0.52]], [0.030, 0.078, 0.058], 1, 14, 14));
  k.add(dark, ...moulding([[-0.66, 0.008, 0.07, 0.34, 2], [-0.44, 0.022, 0.15, 0.27, 2]], 14, 2));
  k.add(steel, at(cyl(0.044, 0.056, 0.12, 16), 0, -0.40, 0.57, Math.PI / 2));
  for (let b = 0; b < 3; b++) k.add(steel, at(surf(6, 5, (u, v) => { const r = 0.045 + 0.125 * u, w = (v - 0.5) * 0.17 * Math.sin(Math.PI * (0.22 + 0.68 * u)); return [w * 0.8, r, 0.57 + w * 0.62 * (1 - 0.35 * u)]; }), 0, -0.40, 0, 0, 0, (b * Math.PI * 2) / 3));
  if (small) {
    // Vents, the lid's latch and seam, the tilt switch, and the hose that feeds her.
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) { const p = cowlAt(1.40 - i * 0.026, 0.235, 0.001); k.add(dark, at(box(0.012, 0.011, 0.10 - i * 0.012, 0.004), s * p[0], p[1], p[2], 0.12, s * -0.20)); }
    k.add(dark, at(box(0.17, 0.026, 0.05, 0.01), 0, 1.525, 0.52, 0.5), at(box(0.09, 0.05, 0.02, 0.008), 0, 1.0, 0.606));
    k.add(steel, at(box(0.06, 0.022, 0.012, 0.004), 0, 1.0, 0.618), ...[1, -1].map((s) => at(cyl(0.012, 0.012, 0.008, 10), s * 0.070, 0.30, 0.13, 0, 0, Math.PI / 2)));
    k.add(rubber, tube([[0.05, 0.92, -0.05], [0.10, 1.00, -0.18], [0.13, 1.06, -0.32], [0.14, 1.03, -0.46]], 0.026, 16), tube([[-0.05, 0.92, -0.05], [-0.09, 1.02, -0.18], [-0.12, 1.07, -0.32], [-0.13, 1.03, -0.46]], 0.018, 16));
  }
  return k.geometry();
}

/** Lettering for her topsides and her engines, on one small picture. */
export function lettering(H: ReturnType<typeof skipjackLines>): { mesh: THREE.Mesh; engine: THREE.BufferGeometry; paint: () => void; mat: THREE.MeshStandardMaterial } {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const paint = () => { const g = c.getContext('2d'); if (!g) return; g.clearRect(0, 0, 1024, 256); g.textAlign = 'center'; g.fillStyle = '#eef1f3'; g.font = 'italic 600 104px "Inter Variable", sans-serif'; g.letterSpacing = '14px'; g.fillText('SKIPJACK 30', 512, 100); g.fillStyle = '#14181d'; g.font = 'italic 700 92px "Inter Variable", sans-serif'; g.letterSpacing = '6px'; g.fillText('SOCKEYE', 420, 226); g.fillStyle = '#a3262e'; g.font = 'italic 500 74px "Inter Variable", sans-serif'; g.fillText('e300', 800, 226); map.needsUpdate = true; };
  const cut = (g: THREE.BufferGeometry, low: boolean, turn: boolean) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, turn ? 1 - u.getX(i) : u.getX(i), u.getY(i) / 2 + (low ? 0 : 0.5)); return g; };
  const mat = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.22, metalness: 0.35, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const flat = (g: THREE.BufferGeometry[]) => { const k = new Fused(); k.add({ c: 0xffffff, r: 0.3 }, ...g); return k.geometry(); };
  const hull = [1, -1].map((s) => cut(surf(20, 3, (u, v) => { const p = H.side(0.085 + u * 0.215, 0.375 + v * 0.255, 0.004); return [s * p[0], p[1], p[2]]; }), false, s < 0));
  const engine = flat([1, -1].map((s) => cut(surf(12, 3, (u, v) => { const p = cowlAt(1.14 + v * 0.125, 0.25 - u * 0.50, 0.003); return [s * p[0], p[1], p[2]]; }), true, s < 0)));
  paint(); const mesh = new THREE.Mesh(flat(hull), mat); mesh.receiveShadow = true; return { mesh, engine, paint, mat };
}
