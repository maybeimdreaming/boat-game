// The remodelled Skipjack 30 (B-01), the one everybody has since 0.21.0: a centre console with a flared bow, a T-top and real outboards.
// Bow toward -Z, starboard +X, waterline at y = 0. The bottom, the chine, the side decks amidships, the seats and the way
// aboard are where they always were, so the sea, the ropes, the riders and collisions need not know.
import * as THREE from 'three';
import { at, both, box as rounded, cyl, limb, lines, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { drawing, light } from '../level.ts';
import { Fused, S, running } from './finish.ts';
import type { Finish } from './finish.ts';
import { Artifact } from './artifact.ts';
import type { BuildOut, Palette } from './yacht-kit.ts';

/** The fittings every boat shares, lent by the yacht that is being built. */
export interface Fittings {
  wheel(P: Palette, at: P3): THREE.Mesh;
  throttles(P: Palette, at: P3, height: number): THREE.Mesh;
  screens(xR: number, xL: number, y: number, z: number, tilt: number, w: number, h: number): THREE.Group;
  radar(P: Palette, at: P3, span: number): THREE.Mesh;
  seat(P: Palette, x: number, floor: number, z: number): void;
  cleats(P: Palette, H: ReturnType<typeof lines>, us: number[]): P3[];
  camera(P: Palette, x: number, y: number, z: number, a: number): void;
}

const planar = (g: THREE.BufferGeometry, sx: number, sz = sx) => { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / sx; uv[i * 2 + 1] = p.getZ(i) / sz; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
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

/** A gloss that is wet and dark where the sea has just been, with dried salt above it. */
export function wetHull(m: THREE.MeshPhysicalMaterial) {
  if (light()) return m; const base = m.onBeforeCompile;
  m.onBeforeCompile = (q, r) => { base.call(m, q, r); q.fragmentShader = q.fragmentShader.replace('  else if (kind == 12)', `  else if (kind == 11) {
    float along = vWat.x + vWat.z, n0 = texture2D(uNoise, vec2(along * 0.23, vWat.y * 0.35)).r, n1 = texture2D(uNoise, vec2(along * 1.9, vWat.y * 0.55)).r;
    float wet = 1.0 - smoothstep(0.10 + 0.34 * n0, 0.20 + 0.50 * n0, vWat.y), salt = (1.0 - wet) * (1.0 - smoothstep(0.35, 1.05, vWat.y)) * smoothstep(0.42, 0.85, n1 * 0.6 + n0 * 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.70, wet), vec3(0.78, 0.80, 0.80), 0.16 * salt); roughnessFactor = mix(roughnessFactor + 0.25 * salt, 0.10, wet);
  }
  else if (kind == 12)`); };
  m.customProgramCacheKey = () => 'yacht-finish-wet'; return m;
}

export interface Skipjack extends BuildOut { motors: THREE.Object3D[]; extra: THREE.Object3D[]; repaint: () => void; discard: () => void }

export function buildSkipjack(k: Fused, base: Palette, uber: THREE.Material, fit: Fittings, pane: THREE.MeshPhysicalMaterial): Skipjack {
  const P: Palette = { ...base, gel: { ...base.gel, m: 0.10, r: 0.22 }, pearl: { ...base.pearl, r: 0.30, k: 0.9 }, tan: { ...base.tan, c: 0x3b4148 }, hide: { ...base.hide, c: 0xefece4 } };
  const { gel, pearl, boot, foul, dark, glass, shell, steel, rubber, teak, hide, tan, led, warm, solar } = P;
  const grip: Finish = { c: 0xd3d6d4, r: 0.82, s: S.deck }, hole: Finish = { c: 0x050607, r: 0.7 }, foam: Finish = { c: 0x9aa3a8, r: 0.85, s: S.deck }, white: Finish = { c: 0xeef0ef, r: 0.28, k: 0.8 };
  const small = !light(), full = drawing.level === 'full', H = skipjackLines(), D = H.deck, rug = (g: THREE.BufferGeometry) => planar(g, 0.32);
  const inner = (u: number) => Math.max(0, H.half(u) - 0.18 - 0.07 * u), floor = (u: number, y: number) => Math.max(0, Math.min(inner(u) - 0.05, H.wide(u, y) - 0.07));
  const pad = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0) => k.add(f, at(planar(box(w, h, l, Math.min(0.055, h * 0.45, l * 0.45)), 1, 1), x, y, z, rx));

  // Hull: dark bottom, a flat along the chine that throws spray down, a white boot stripe, and gloss to the rub rail with one crisp knuckle in it.
  k.add(foul, both(44, 6, H.bottom), both(44, 1, (u, v) => H.side(u, v * 0.12)));
  k.add(boot, both(52, 1, (u, v) => H.side(u, 0.12 + v * 0.05, 0.004)));
  k.add(white, both(56, 2, (u, v) => { const t = Math.min(1, (1 - u) * 5), p = H.side(u * 0.985, Math.max(0, 0.02 + (v - 0.5) * 0.05)); return [p[0] + (v === 0.5 ? 0.055 * t : 0.002), p[1] - (v === 0.5 ? 0.014 : 0), p[2]]; }));
  if (small) for (const w of [0.36, 0.68]) k.add(foul, both(40, 2, (u, v) => { const q = u * 0.90, p = H.bottom(q, w + (v - 0.5) * 0.05), t = Math.min(1, (1 - u) * 6); return [p[0] + (v === 0.5 ? 0.030 * t : 0), p[1] - (v === 0.5 ? 0.020 * t : 0), p[2]]; }));
  const knee = (u: number) => 0.66 + 0.07 * u, jut = (u: number) => 0.024 * Math.min(1, u * 6 + 0.25) * (1 - Math.pow(u, 5));
  k.add(gel, both(72, 11, (u, v) => H.side(u, 0.17 + v * (knee(u) - 0.17))), both(72, 1, (u, v) => H.side(u, knee(u) + v * 0.012, v * jut(u))), both(72, 6, (u, v) => { const q = knee(u) + 0.012 + v * (0.950 - knee(u) - 0.012); return H.side(u, q, jut(u) * (1 - 0.75 * v)); }));
  k.add(led, both(52, 1, (u, v) => H.side(0.02 + u * 0.95, 0.912 + v * 0.013, 0.012)));
  const rail = (v: number, off: number) => Array.from({ length: 26 }, (_, i): P3 => H.side(0.002 + (i / 25) * 0.997, v, off));
  k.add(rubber, pair(tube(rail(0.962, 0.010), 0.027, 72))); k.add(steel, pair(tube(rail(0.962, 0.034), 0.009, 72)));

  // Transom, flat so that the engines can hang on it, with a platform either side of them and a ladder.
  const tran = (q: number, v: number, off = 0): P3 => { const p = H.side(0, v), e = Math.pow(Math.abs(q), 9); return [p[0] * q, p[1], p[2] + 0.03 * (1 - e) + off]; };
  k.add(gel, surf(30, 5, (a, v) => tran(a * 2 - 1, 0.10 + v * 0.85))); k.add(foul, surf(12, 1, (a, v) => tran(a * 2 - 1, v * 0.10)), surf(16, 4, (a, v) => { const p = H.bottom(0, Math.abs(a * 2 - 1)), y = H.side(0, 0.02)[1]; return [Math.sign(a - 0.5) * p[0], p[1] + (y - p[1]) * v, p[2] + 0.03]; }));
  k.add(rubber, surf(30, 1, (a, v) => tran(a * 2 - 1, 0.945 + v * 0.035, 0.014)));
  for (const s of [1, -1]) {
    k.add(pearl, ...moulding([[0.19, 0.27, 0.22, 4.77, 5], [0.24, 0.31, 0.25, 4.80, 6], [0.33, 0.315, 0.255, 4.80, 6]], 30, 4, false, s * 0.98));
    k.add(foam, rug(at(box(0.54, 0.014, 0.42, 0.005), s * 0.98, 0.338, 4.81)));
    k.add(dark, at(box(0.24, 0.34, 0.13, 0.03), s * ENGINE_X, 0.78, 4.63), at(box(0.17, 0.30, 0.16, 0.03), s * ENGINE_X, 0.56, 4.67)); k.add(steel, at(cyl(0.022, 0.022, 0.34, 12), s * ENGINE_X, 0.90, 4.65, 0, 0, Math.PI / 2), at(box(0.30, 0.010, 0.20, 0.003), s * 0.84, -0.17, 4.70, 0.10));
    if (small) k.add(steel, ...[-0.075, 0.075].map((x) => at(cyl(0.016, 0.016, 0.20, 10), s * ENGINE_X + x, 0.42, 4.69, 0.25)), ...[0.66, 0.90].flatMap((y) => [-0.09, 0.09].map((x) => at(cyl(0.014, 0.014, 0.012, 6), s * ENGINE_X + x, y, 4.70, Math.PI / 2))));
  }
  k.add(steel, ...[-0.13, 0.13].map((x) => tube([[x - 0.98, 0.355, 4.62], [x - 0.98, 0.74, 4.63], [x - 0.98, 0.80, 4.72], [x - 0.98, 0.72, 4.79], [x - 0.98, 0.355, 4.80]], 0.013, 18)));
  if (small) k.add(steel, ...[0, 1].map((i) => at(box(0.26, 0.012, 0.030, 0.004), -0.98, 0.20 - i * 0.24, 5.05)), ...[-0.12, 0.12].map((x) => at(cyl(0.010, 0.010, 0.62, 8), x - 0.98, 0.03, 5.05)));

  // Side decks: a rolled edge, grippy panels, and flush fittings set into them.
  const cap = (u: number, v: number, up = 0): P3 => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.042 * Math.pow(Math.sin(v * Math.PI), 0.65) + up, H.z(u)]; };
  k.add(pearl, both(64, 6, (u, v) => cap(u, v), true), both(64, 2, (u, v) => { const p = H.side(u, 0.965 + 0.035 * v); return [p[0], p[1], p[2]]; }), surf(24, 3, (a, v) => { const w = H.side(0, 1)[0]; return [w * (a * 2 - 1), D(0) + 0.042 * Math.pow(Math.sin(v * Math.PI), 0.65), 4.575 - v * 0.20]; }));
  for (const [a, b] of [[0.10, 0.31], [0.33, 0.45], [0.51, 0.70], [0.72, 0.86]]) k.add(grip, both(14, 2, (u, v) => cap(a + (b - a) * u, 0.24 + 0.52 * v, 0.004), true).map(rug));
  const set = (u: number, v: number, s: number): P3 => { const p = cap(u, v); return [s * p[0], p[1] + 0.003, p[2]]; };
  if (small) for (const s of [1, -1]) {
    for (const u of [0.085, 0.32, 0.50]) { const p = set(u, 0.5, s); k.add(steel, at(cyl(0.040, 0.043, 0.010, 20), ...p, 0.05)); k.add(hole, at(cyl(0.027, 0.027, 0.012, 16), p[0], p[1] + 0.002, p[2])); }
    for (const u of [0.46, 0.71]) { const p = set(u, 0.55, s); k.add(steel, at(cyl(0.046, 0.046, 0.008, 20), ...p)); k.add(hole, at(cyl(0.039, 0.039, 0.010, 16), p[0], p[1] + 0.001, p[2])); }
    // Topsides: louvres that let the engine-room breathe, and drains with polished rims.
    for (let i = 0; i < 4; i++) { const v0 = 0.40 + i * 0.045, slot = (hi: number, off: number) => surf(6, 1, (a, v) => { const p = H.side(0.475 + a * 0.055 + i * 0.003, v0 + v * hi, off); return [s * p[0], p[1], p[2]]; }); k.add(steel, slot(0.032, 0.004)); k.add(hole, slot(0.022, 0.007)); }
    for (const [u, v] of [[0.05, 0.27], [0.24, 0.27], [0.43, 0.27], [0.45, 0.27]]) { const p = H.side(u, v, 0.003); k.add(steel, at(cyl(0.026, 0.026, 0.010, 16), s * p[0], p[1], p[2], 0, 0, Math.PI / 2)); k.add(hole, at(cyl(0.015, 0.015, 0.014, 12), s * p[0], p[1], p[2], 0, 0, Math.PI / 2)); }
    // The door in her side, where people step aboard.
    const [d0, d1] = [0.348, 0.432].map((u) => u), seam = (u: number, v: number): P3 => { const p = H.side(u, v, 0.0025 + (v > knee(u) + 0.01 ? jut(u) * (1 - 0.75 * (v - knee(u)) / 0.28) : 0)); return [s * p[0], p[1], p[2]]; };
    for (const u of [d0 - 0.015, d1 + 0.013]) k.add(hole, surf(1, 10, (a, v) => seam(u + a * 0.0010, 0.36 + v * 0.555))); k.add(hole, surf(12, 1, (a, v) => seam(d0 - 0.015 + a * (d1 - d0 + 0.028), 0.355 + v * 0.008)));
  }

  // Inside: moulded sides, a teak sole, one step up to the bow.
  const BREAK = 0.64, UP = 0.68, TIP = 0.875, z = H.z;
  k.add(shell, both(26, 4, (u, v) => { const q = u * BREAK, w = inner(q), f = floor(q, SOLE), y = D(q) + (SOLE - D(q)) * v; return [Math.min(w - 0.02 * Math.min(1, v * 4) + (f - w + 0.02) * v * v, H.wide(q, y) - 0.05), y, z(q)]; }, true), both(16, 4, (u, v) => { const q = BREAK + u * (TIP - BREAK), w = inner(q), f = floor(q, UP), y = D(q) + (UP - D(q)) * v; return [Math.min(w - 0.02 * Math.min(1, v * 4) + (f - w + 0.02) * v * v, H.wide(q, y) - 0.05), y, z(q)]; }, true));
  k.add(teak, planar(surf(18, 6, (u, v) => { const q = u * BREAK; return [floor(q, SOLE) * (v * 2 - 1), SOLE, z(q)]; }), 0.42, 1.7), planar(surf(12, 6, (u, v) => { const q = BREAK + u * (TIP - BREAK); return [floor(q, UP) * (v * 2 - 1), UP, z(q)]; }), 0.42, 1.7));
  k.add(shell, surf(8, 1, (a, v) => [floor(BREAK, SOLE) * (a * 2 - 1), SOLE + (UP - SOLE) * v, z(BREAK)])); k.add(steel, at(box(floor(BREAK, SOLE) * 2, 0.014, 0.030, 0.004), 0, UP, z(BREAK) + 0.005));
  k.add(warm, both(22, 1, (u, v) => { const q = 0.03 + u * 0.55; return [floor(q, SOLE) - 0.004, SOLE + 0.07 + v * 0.012, z(q)]; }, true));
  // Padded sides to lean on, and rods stowed under the side decks.
  k.add(hide, both(26, 4, (u, v) => { const q = 0.09 + u * 0.52, p = Math.sin(v * Math.PI); return [inner(q) - 0.012 - 0.055 * Math.pow(p, 0.6), D(q) - 0.035 - v * 0.19, z(q)]; }, true));
  if (small) for (const s of [1, -1]) for (const y of [0.76, 0.70]) k.add(dark, tube([[s * 1.215, y, 1.15], [s * 1.225, y + 0.02, 2.2], [s * 1.18, y + 0.03, 3.3]], 0.009, 12));

  // The bow: a cushioned bench down each side, a platform to cast from, the anchor locker, and low rails.
  const sit = (u: number) => D(u) - 0.27, seatIn = (u: number) => Math.max(0.10, inner(u) - 0.46);
  k.add(shell, both(14, 1, (u, v) => { const q = 0.70 + u * (TIP - 0.70); return [seatIn(q) + 0.02, UP + (sit(q) - UP) * v, z(q)]; }, true), ...pair(surf(4, 2, (a, v) => { const y = UP + (sit(0.70) - UP) * v, w = seatIn(0.70) + 0.02; return [w + (Math.min(inner(0.70), H.wide(0.70, y) - 0.05) - w) * a, y, z(0.70)]; })));
  k.add(hide, both(20, 9, (u, v) => { const q = 0.70 + u * (TIP - 0.704), a = seatIn(q), b = Math.min(inner(q), H.wide(q, sit(q)) - 0.05) - 0.025, t = v * Math.PI, end = Math.pow(1 - Math.pow(Math.abs(u * 2 - 1), 12), 0.4); return [a + (b - a) * (0.5 - 0.5 * Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.55)), sit(q) + 0.10 * end * Math.pow(Math.max(0, Math.sin(t)), 0.45), z(q)]; }).map((g) => planar(g, 1, 1)));
  k.add(tan, both(18, 4, (u, v) => { const q = 0.70 + u * (TIP - 0.71), p = Math.pow(Math.sin(v * Math.PI), 0.6); return [Math.max(0.02, inner(q) - 0.010 - 0.055 * p), D(q) - 0.025 - v * 0.13, z(q)]; }, true));
  const deckY = D(TIP) - 0.09, plat = (q: number) => deckY + (D(q) - 0.02 - deckY) * ((q - TIP) / (0.985 - TIP)); k.add(pearl, both(12, 1, (u, v) => { const q = TIP + u * (0.99 - TIP); return [inner(q), D(q) + 0.01 + (plat(q) - 0.02 - D(q)) * v, z(q)]; }, true), surf(14, 8, (u, v) => { const q = TIP + u * (0.985 - TIP), w = inner(q) + 0.005; return [w * (v * 2 - 1), deckY + (D(q) - 0.02 - deckY) * u, z(q)]; }), surf(8, 3, (a, v) => { const y = UP + (deckY - UP) * v; return [Math.min(inner(TIP), H.wide(TIP, y) - 0.04) * (a * 2 - 1), y, z(TIP)]; }));
  k.add(grip, rug(surf(8, 6, (u, v) => { const q = TIP + 0.008 + u * 0.028, w = inner(q) - 0.07; return [w * (v * 2 - 1), deckY + (D(q) - 0.02 - deckY) * ((q - TIP) / (0.985 - TIP)) + 0.004, z(q)]; })));
  k.add(hole, at(box(0.46, 0.010, 0.36, 0.004), 0, deckY + 0.045, z(0.945), 0.10)); k.add(pearl, at(box(0.44, 0.022, 0.34, 0.01), 0, deckY + 0.052, z(0.945), 0.10)); k.add(steel, at(box(0.07, 0.008, 0.045, 0.003), 0, deckY + 0.060, z(0.945) + 0.12, 0.10));
  const low: P3[] = Array.from({ length: 11 }, (_, i) => { const u = 0.60 + (i / 10) * 0.375, p = cap(u, 0.62); return [Math.max(0.05, p[0]), p[1] + 0.13 * Math.min(1, i / 0.8, (10 - i) / 0.6), p[2]]; }); k.add(steel, pair(tube(low, 0.013, 40)));
  for (const u of [0.68, 0.77, 0.86, 0.93]) { const p = cap(u, 0.62); k.add(steel, pair(at(cyl(0.009, 0.009, 0.13, 8), p[0], p[1] + 0.065, p[2]))); }

  // The console: a moulded pod with a door, the dash, and a lounge on the front of it.
  const dy = D(0.55);
  k.add(pearl, ...moulding([[SOLE, 0.78, 0.56, -1.10, 7], [0.68, 0.80, 0.60, -1.10, 7], [0.80, 0.86, 0.645, -1.11, 8], [1.06, 0.92, 0.665, -1.11, 9], [dy + 0.035, 0.925, 0.665, -1.11, 9]], 52, 10));
  k.add(pearl, ...moulding([[dy + 0.02, 0.88, 0.55, -1.16, 5], [dy + 0.12, 0.83, 0.47, -1.09, 5], [dy + 0.28, 0.79, 0.30, -0.93, 5], [dy + 0.42, 0.74, 0.15, -0.79, 4]], 44, 8, true, 0, 0.012));
  k.add(tan, at(box(1.78, 0.31, 0.05, 0.02), 0, dy - 0.165, -0.460, 0.10)); k.add(dark, at(box(1.84, 0.035, 0.32, 0.015), 0, dy + 0.045, -0.50, 0.04), at(box(1.42, 0.42, 0.07, 0.03), 0.12, dy + 0.245, -0.535, -0.35));
  k.add(steel, at(box(1.46, 0.014, 0.05, 0.005), 0.12, dy + 0.452, -0.605, -0.35)); k.add(led, at(box(1.70, 0.008, 0.008, 0), 0, dy + 0.02, -0.420));
  const screens = fit.screens(0.46, -0.22, dy + 0.24, -0.490, -0.35, 0.58, 0.34);
  k.add(dark, at(box(0.17, 0.045, 0.20, 0.02), 0.82, dy + 0.055, -0.40)); const throttles = fit.throttles(P, [0.82, dy + 0.065, -0.38], 0.15);
  if (small) {
    for (let i = 0; i < 6; i++) k.add(steel, at(cyl(0.011, 0.011, 0.014, 12), 0.36 + i * 0.045, dy - 0.10, -0.436, Math.PI / 2 + 0.10)); k.add(dark, at(box(0.30, 0.045, 0.012, 0.004), 0.473, dy - 0.10, -0.440, 0.10));
    for (const x of [0.02, 0.86]) { k.add(dark, at(cyl(0.075, 0.075, 0.012, 24), x * 0.94, 0.80, -0.462, Math.PI / 2)); k.add(steel, at(new THREE.TorusGeometry(0.076, 0.006, 6, 28), x * 0.94, 0.80, -0.455), at(cyl(0.022, 0.026, 0.016, 14), x * 0.94, 0.80, -0.452, Math.PI / 2)); }
    // The door to the space below, on the port side, and a rail to hold on to.
    k.add(hole, at(box(0.010, 0.40, 0.56, 0.004), -0.900, 0.845, -1.12, 0, 0, 0.10)); k.add(pearl, at(box(0.016, 0.38, 0.54, 0.006), -0.902, 0.845, -1.12, 0, 0, 0.10)); k.add(steel, at(box(0.020, 0.06, 0.03, 0.005), -0.915, 0.86, -0.90, 0, 0, 0.10));
    k.add(glass, at(box(0.010, 0.13, 0.42, 0.005), 0.905, 0.93, -1.14, 0, 0, -0.05)); k.add(steel, at(box(0.008, 0.155, 0.445, 0.006), 0.902, 0.93, -1.14, 0, 0, -0.05));
  }
  fit.seat(P, 0.54, SOLE - 0.12, 0.40); fit.seat(P, -0.54, SOLE - 0.12, 0.40);
  const wheelPos: P3 = [0.54, dy + 0.14, -0.06], wheel = fit.wheel(P, wheelPos); k.add(dark, limb([[0.54, dy + 0.13, -0.07], [0.54, dy + 0.02, -0.40]], [0.028, 0.045], 1, 4, 14));
  const artifact = new Artifact(dy); artifact.group.position.set(0.21, dy - 0.16, -0.775);
  k.add(shell, ...moulding([[UP - 0.12, 0.44, 0.28, -2.02, 6], [0.95, 0.47, 0.31, -2.02, 6]], 36, 2)); pad(hide, 0.92, 0.12, 0.60, 0, 1.01, -2.03); pad(tan, 0.86, 0.36, 0.09, 0, 1.24, -1.735, 0.22);

  // A clear wraparound screen, open above so the helm stays airy.
  const screen = (a: number, v: number, g = 0): P3 => { const t = a * Math.PI, c = Math.cos(t), s = Math.sin(t), y = v * 0.86, w = 0.865 - 0.10 * v + g, l = 1.02 - 0.46 * v + g; return [Math.sign(c) * Math.pow(Math.abs(c), 0.55) * w, dy + 0.05 + y, -0.60 + 0.06 * v - Math.pow(s, 0.62) * l]; };
  const wind = new THREE.Mesh(surf(56, 8, (a, v) => screen(a, 0.03 + v * 0.95), true), pane); pane.color.setHex(0x20303a); pane.opacity = 0.30;
  const line = (v: number) => Array.from({ length: 25 }, (_, i): P3 => screen(i / 24, v)); k.add(dark, tube(line(1), 0.013, 56), tube(line(0.02), 0.014, 56)); for (const a of [0, 0.30, 0.70, 1]) k.add(dark, tube(Array.from({ length: 5 }, (_, i): P3 => screen(a, i / 4, 0.004)), 0.011, 12));

  // T-top: white tube legs from the console, a thin crowned roof, and what stands on it.
  const leg = (p: P3[], r = 0.026, n = 30) => k.add(white, pair(tube(p, r, n)));
  leg([[0.90, SOLE, -1.42], [0.955, 1.10, -1.36], [0.945, 1.90, -1.20], [0.84, 2.60, -1.02]]); leg([[0.93, SOLE, -0.52], [0.975, 1.15, -0.46], [0.965, 1.90, -0.10], [0.90, 2.40, 0.46], [0.82, 2.60, 0.86]]);
  leg([[0.957, 1.62, -1.27], [0.975, 1.66, -0.75], [0.972, 1.66, -0.24]], 0.018, 14); leg([[0.955, 1.68, -1.26], [0.945, 2.10, -0.60], [0.905, 2.38, 0.42]], 0.018, 18);
  if (small) for (const zz of [-1.42, -0.52]) k.add(steel, pair(at(cyl(0.055, 0.060, 0.014, 18), zz < -1 ? 0.90 : 0.93, SOLE + 0.008, zz)));
  const RZ = -0.12, crown = (x: number, zz: number) => 2.715 - 0.045 * x * x - 0.022 * (zz - RZ) * (zz - RZ);
  const roof = (a: number, r: number, up: number): P3 => { const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n = 2 / 5, zz = RZ + Math.sign(s) * Math.pow(Math.abs(s), n) * 1.44 * r, x = Math.sign(c) * Math.pow(Math.abs(c), n) * 1.03 * r * (1 - 0.07 * Math.max(0, -(zz - RZ) / 1.44)); return [x, crown(x, zz) + up, zz]; };
  k.add(pearl, surf(64, 12, (a, v) => { if (v < 0.5) return roof(a, v * 1.94, 0); const q = (v - 0.5) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); return roof(a, 0.97 + 0.03 * s, -0.045 + 0.045 * c); })); k.add(shell, surf(48, 4, (a, v) => roof(a, 0.97 * (1 - v), -0.090)));
  k.add(white, tube(Array.from({ length: 41 }, (_, i): P3 => roof(i / 40, 0.90, -0.108)), 0.020, 70)); k.add(warm, ...[[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.8], [0.45, 0.8]].map(([x, zz]) => at(cyl(0.045, 0.045, 0.008, 18), x, crown(x, zz) - 0.094, zz)));
  k.add(dark, at(box(1.04, 0.10, 0.30, 0.03), 0, 2.565, -0.86, 0.06)); if (small) k.add(steel, ...[-0.36, -0.12, 0.12, 0.36].map((x) => at(cyl(0.026, 0.026, 0.012, 16), x, 2.565, -0.706, Math.PI / 2)));
  const plateY = (x: number, zz: number) => crown(x, zz) + 0.004;
  for (const s of [1, -1]) k.add(solar, planar(surf(8, 5, (u, v) => { const x = s * (0.04 + v * 0.78), zz = 1.10 - u * 1.30; return [x, plateY(x, zz), zz]; }, s < 0), 1, 1));
  // A padded ring up top to hold on to, over the radar.
  const ring = (y: number, w: number, l: number): P3[] => Array.from({ length: 33 }, (_, i) => { const t = (i / 32) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 0.6) * w, y, 0.42 + Math.sign(s) * Math.pow(Math.abs(s), 0.6) * l]; });
  k.add(white, tube(ring(3.07, 0.60, 0.46), 0.019, 64)); k.add(tan, tube(ring(3.07, 0.60, 0.46).slice(1, 16), 0.040, 34)); for (const zz of [0.02, 0.82]) k.add(white, pair(tube([[0.80, 2.67, zz + (zz < 0.4 ? -0.14 : 0.14)], [0.70, 2.90, zz], [0.57, 3.07, zz]], 0.017, 14)));
  k.add(pearl, ...moulding([[2.69, 0.13, 0.17, -0.72, 3], [2.80, 0.075, 0.10, -0.70, 2.4], [2.85, 0.07, 0.09, -0.70, 2.2]], 24, 5, true)); const radar = fit.radar(P, [0, 2.905, -0.70], 0.46);
  k.add(steel, at(cyl(0.010, 0.013, 0.30, 8), 0, 3.20, 0.88), tube([[-0.34, 3.07, 0.88], [0, 3.075, 0.885], [0.34, 3.07, 0.88]], 0.014, 10)); k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.030, 10, 8), 0, 3.35, 0.88), at(box(0.09, 0.036, 0.025, 0.01), 0, D(0) - 0.12, 4.60));
  k.add(dark, at(cyl(0.055, 0.075, 0.09, 18), 0.42, 2.75, -0.75), at(cyl(0.05, 0.06, 0.07, 18), -0.42, 2.74, -0.75));
  for (const s of [1, -1]) k.add(white, at(cyl(0.004, 0.011, 1.05, 6), s * 0.93, 3.17, -0.30, 0.16, 0, -s * 0.05)), k.add(steel, at(cyl(0.018, 0.022, 0.12, 10), s * 0.915, 2.70, -0.38, 0.16));

  // Rods in the launchers across the back of the roof, and the long poles that spread the lines.
  const TILT = 0.52, cs = Math.cos(TILT), sn = Math.sin(TILT), bait: Finish = { c: 0xc9a13a, r: 0.22, m: 0.9 };
  for (let i = 0; i < 6; i++) {
    const x = -0.75 + i * 0.30, o: P3 = [x, 2.52, 1.33], go = (t: number, back = 0): P3 => [x, o[1] + cs * t - sn * back, o[2] + sn * t + cs * back];
    k.add(white, at(cyl(0.027, 0.025, 0.28, 12), ...go(0.14), TILT)); if (light() || i === 2 || (!full && i === 3)) continue;
    k.add(rubber, at(cyl(0.017, 0.015, 0.34, 8), ...go(0.42), TILT)); k.add(i % 2 ? dark : bait, at(cyl(0.042, 0.042, 0.075, 16), ...go(0.50, -0.062), 0, 0, Math.PI / 2)); k.add(dark, at(cyl(0.050, 0.050, 0.010, 16), go(0.50)[0] + 0.040, ...go(0.50, -0.062).slice(1) as [number, number], 0, 0, Math.PI / 2), limb([go(0.55), go(1.0, 0.01), go(1.50, 0.06)], [0.010, 0.007, 0.003], 1, 8, 6));
    if (full) k.add(steel, ...[0.75, 1.0, 1.25, 1.45].map((t) => at(new THREE.TorusGeometry(0.014 - t * 0.005, 0.0025, 4, 10), ...go(t, -0.018), TILT + Math.PI / 2)));
  }
  k.add(white, ...[2.55, 2.70].map((y) => at(cyl(0.013, 0.013, 1.62, 8), 0, y, 1.33 + (y - 2.52) * Math.tan(TILT) - 0.03, 0, 0, Math.PI / 2)));
  if (small) for (const s of [1, -1]) { k.add(steel, at(cyl(0.030, 0.034, 0.10, 12), s * 0.96, 2.70, 0.30)); k.add(dark, limb([[s * 0.96, 2.74, 0.30], [s * 1.12, 3.05, 1.30], [s * 1.32, 3.32, 2.55]], [0.019, 0.013, 0.005], 1, 12, 8)); }
  fit.camera(P, 0.24, 2.64, -1.56, 0); fit.camera(P, -0.24, 2.64, -1.56, 0); fit.camera(P, -1.04, 2.62, 0.62, Math.PI / 3); fit.camera(P, 1.04, 2.62, 0.62, -Math.PI / 3); fit.camera(P, 0, 2.60, 1.33, Math.PI);

  // Cockpit seats, and behind them the bait station: wells with clear lids, drawers and a board to cut on.
  for (const s of [1, -1]) { k.add(shell, ...moulding([[SOLE, 0.20, 0.58, 1.92, 7], [0.64, 0.205, 0.60, 1.92, 7], [0.90, 0.235, 0.62, 1.92, 8]], 30, 3, false, s * 0.955)); pad(hide, 0.47, 0.13, 1.26, s * 0.955, SOLE + 0.39, 1.92); }
  k.add(shell, ...moulding([[SOLE, 1.02, 0.28, 2.90, 9], [0.90, 1.16, 0.32, 2.88, 9]], 40, 2)); pad(hide, 1.14, 0.14, 0.62, 0.575, SOLE + 0.41, 2.86); pad(hide, 1.14, 0.14, 0.62, -0.575, SOLE + 0.41, 2.86); pad(tan, 1.10, 0.27, 0.12, 0.575, 1.16, 3.235, -0.16); pad(tan, 1.10, 0.27, 0.12, -0.575, 1.16, 3.235, -0.16);
  k.add(pearl, ...moulding([[SOLE, 1.02, 0.44, 3.76, 9], [1.02, 1.10, 0.47, 3.76, 10], [1.085, 1.11, 0.475, 3.76, 10], [1.10, 1.09, 0.455, 3.76, 10]], 48, 5)); k.add(grip, rug(at(box(0.86, 0.008, 0.70, 0.003), 0, 1.104, 3.78)));
  for (const s of [1, -1]) { k.add(rubber, at(box(0.48, 0.012, 0.58, 0.02), s * 0.75, 1.102, 3.78)); k.add(glass, at(box(0.44, 0.022, 0.54, 0.012), s * 0.75, 1.110, 3.78)); k.add(led, at(box(0.40, 0.005, 0.010, 0), s * 0.75, 1.122, 3.53)); if (small) k.add(steel, at(box(0.05, 0.012, 0.05, 0.004), s * 0.75, 1.124, 4.00), ...[-0.14, 0.14].map((x) => at(box(0.05, 0.010, 0.03, 0.003), s * 0.75 + x, 1.120, 3.505))); }
  if (small) for (const x of [-0.62, 0, 0.62]) { k.add(hole, at(box(0.50, 0.17, 0.008, 0.004), x, 0.90, 4.232, -0.06)); k.add(white, at(box(0.48, 0.15, 0.014, 0.006), x, 0.90, 4.232, -0.06)); k.add(steel, at(box(0.09, 0.018, 0.018, 0.005), x, 0.94, 4.240)); }
  k.add(steel, at(cyl(0.020, 0.026, 0.12, 12), 0, 1.06, 4.44), at(cyl(0.012, 0.012, 0.16, 10), 0, 1.095, 4.44, 0, 0, Math.PI / 2)); // the towing post
  k.add(steel, at(box(0.014, 0.12, 0.16, 0.006), inner(0.26) - 0.02, 0.93, 2.2));

  const cleats = fit.cleats(P, H as unknown as ReturnType<typeof lines>, [0.06, 0.48, 0.90]), bz = H.z(1), by = D(1);
  k.add(steel, at(box(0.10, 0.026, 0.40, 0.012), 0, by + 0.045, bz + 0.02), at(cyl(0.04, 0.04, 0.10, 14), 0, by + 0.04, bz - 0.19, 0, 0, Math.PI / 2)); if (small) { const e = H.side(0.995, 0.42); k.add(steel, at(new THREE.TorusGeometry(0.042, 0.011, 8, 18), 0, e[1], e[2] - 0.02, 0, Math.PI / 2)); }
  for (const [s, f] of [[-1, S.red], [1, S.green]] as const) { const p = H.side(0.80, 0.86); k.add(steel, at(box(0.040, 0.06, 0.20, 0.016), s * (p[0] + 0.006), p[1], p[2], 0, -s * 0.62)); k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.040, 0.034, 0.14, 0.014), s * (p[0] + 0.018), p[1], p[2] - 0.008, 0, -s * 0.62)); }

  // The engines turn with the wheel, so each stands on its own.
  const words = lettering(H), block = outboard(P), motors = [1, -1].map((s) => { const g = new THREE.Group(), m = new THREE.Mesh(block, uber); m.castShadow = m.receiveShadow = true; g.add(m, new THREE.Mesh(words.engine, words.mat)); g.position.set(s * ENGINE_X, 0, AXIS); return g; });
  const fendPts = [1, -1].flatMap((s) => [0.16, 0.42, 0.66].map((u) => ({ x: s * (H.half(u) + 0.16), y: D(u), z: H.z(u), s }))), lamp = H.side(0.80, 0.86);
  return {
    wind, screens, radar, wheel, throttles, artifact, fendPts, cleats, bow: [0, by, bz], socket: [1.42, 0.96, 2.2], cabinPos: [0, 2.3, 0.6], wheelPos,
    plateGeo: surf(10, 2, (a, v) => tran(0.52 + a * 0.40, 0.42 + v * 0.34, 0.006)),
    flagBase: [1.14, D(0) + 0.02, 4.47], flagTop: [1.14, D(0) + 1.00, 4.64],
    lamps: running(lamp[0] + 0.03, lamp[1], lamp[2], [0, 3.35, 0.88], [0, D(0) - 0.12, 4.64], 0.72),
    helmEye: [-0.08, 2.02, 0.72], platform: [0, 1.12, 3.62],
    motors, extra: [words.mesh], repaint: words.paint, discard: () => { words.mat.map?.dispose(); },
  };
}
