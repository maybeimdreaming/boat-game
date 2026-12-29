// What the covered marina berths are made of and what stands about there: painted steel, a corrugated roof, piles, a fuel pump with
// its hose, a harbor hut, lockers and a life ring. Only the look; the canopy's own shape is in marina3d.ts.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import type { Station } from '../../sim/stations.ts';
import { drawing } from '../level.ts';
import { air } from './atmosphere.ts';
import { Fused } from './finish.ts';
import type { Finish } from './finish.ts';
import { Kit, at, box, cyl, tube } from './shapes.ts';
import { SKIN, measured, skinned, steel } from './steelwork.ts';
import { standing, timber } from './timber.ts';

/** A finish that says which of the real materials it stands for. Without one it stays plain colour. */
export type YardFinish = Finish & { w?: 'steel' | 'cast' | 'wood' | 'boards' };
/** The materials, shared by every marina of a place. */
export interface YardSet { steel: THREE.Material; cast: THREE.Material; wood: THREE.Material; boards: THREE.Material; plain: THREE.Material; glass: THREE.Material; hose: THREE.Material }
export function yardSet(plain: THREE.Material): YardSet {
  return { plain, steel: steel(0xffffff, { age: 0.26, key: 'yard', tints: true, both: true, rough: 0.5 }), cast: measured(standing('castwall', { by: 'uv', metres: [1, 1] }, { color: 0x8b929a }, 'diffuseColor.rgb *= 0.75 + 0.5 * texture2D(uNoise, vec2((vWp.x + vWp.z) / 4.0, vWp.y / 21.0)).g;', 'worn')), wood: timber(0.25), boards: timber(1),
    glass: air(new THREE.MeshStandardMaterial({ color: 0x0f1820, roughness: 0.08, metalness: 0.4 }), 'plain'), hose: air(new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.6 }), 'plain') };
}

/** Takes parts like `Fused` does and sorts them by material. */
export class Yard {
  private kit = new Kit(); private rest = new Fused(); private any = false; private set: YardSet;
  constructor(set: YardSet) { this.set = set; }
  add(f: YardFinish, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) {
    for (const q of g.flat()) { if (!f.w || (f.w !== 'steel' && drawing.level !== 'full')) { /* fewer draws on Balanced */ this.rest.add(f, q); this.any = true; continue; } if (f.w === 'steel') { const c = new THREE.Color(f.c), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); } this.kit.add(this.set[f.w], q); } return this;
  }
  /** Something in a material of its own. */
  put(m: 'glass' | 'hose', ...g: THREE.BufferGeometry[]) { if (drawing.level !== 'full') return this.add({ c: m === 'glass' ? 0x0f1820 : 0x17191b, r: m === 'glass' ? 0.12 : 0.6 }, ...g); this.kit.add(this.set[m], ...g); return this; }
  meshes(): THREE.Mesh[] { const l = this.kit.build().children as THREE.Mesh[]; if (this.any) { const m = new THREE.Mesh(this.rest.geometry(), this.set.plain); m.castShadow = m.receiveShadow = true; l.push(m); } return [...l]; }
}

/** One slope of a corrugated roof: `run` down the slope along x, `long` along z, its middle at the origin. */
export function corrugated(run: number, long: number): THREE.BufferGeometry {
  const pitch = drawing.level === 'full' ? 0.27 : 0.9, n = Math.round(long / pitch), step = long / n, h = 0.045, P: [number, number][] = []; for (let i = 0; i < n; i++) { const z = -long / 2 + i * step; P.push([z, 0], [z + step * 0.36, 0], [z + step * 0.5, h], [z + step * 0.86, h]); } P.push([long / 2, 0]);
  const p: number[] = [], nor: number[] = []; for (let i = 1; i < P.length; i++) { const [z0, y0] = P[i - 1], [z1, y1] = P[i], l = Math.hypot(z1 - z0, y1 - y0), ny = (z1 - z0) / l, nz = -(y1 - y0) / l, a = [-run / 2, y0, z0], b = [run / 2, y0, z0], c = [run / 2, y1, z1], d = [-run / 2, y1, z1]; for (const v of [a, c, b, a, d, c]) { p.push(...v); nor.push(0, ny, nz); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return skinned(g, SKIN.plain);
}

/** Something that stands on the dock behind the covered berth, in the berth's own frame: x out from the middle of the berth (the dock is on the side away from the water), z along it. */
export interface Fitting { kind: 'hut' | 'pump' | 'locker' | 'ring' | 'bin'; x: number; z: number; /** Room it takes, in metres round it. */ r: number }
/** Finds room for them on the far half of the dock, clear of the columns and of wherever another dock joins. */
export function fittings(w: World, st: Station, outSign: 1 | -1): Fitting[] {
  const b = st.berths[0], c = Math.cos(b.h), s = Math.sin(b.h), world = (x: number, z: number): [number, number] => [b.x + x * c - z * s, b.y - (x * s + z * c)]; let r = 0;
  for (const g of w.near(b.x - b.ox * 4.4, b.y - b.oy * 4.4, 1)) if (g.s.k === 'pier' && !g.s.c && Math.abs(((g.bx - g.ax) * Math.sin(b.h) + (g.by - g.ay) * Math.cos(b.h)) / Math.hypot(g.bx - g.ax, g.by - g.ay)) > 0.95) r = Math.max(r, g.r); if (r < 1.45) return [];
  // The dock's face is 2.6 m from the middle of the berth.
  const back = -outSign * (2.6 + 2 * r - 0.72), beyond = -outSign * (2.6 + 2 * r + 1.0), on = -outSign * (2.6 + r), open = (z: number, half: number) => { for (const d of [-half, 0, half]) { const [x, y] = world(beyond, z + d), [u, v] = world(on, z + d); if (w.structDist(x, y, 3) < 0.7 || w.structDist(u, v, 3) > 0.3) return false; } return [-8.3, -2.75, 2.75, 8.3].every((q) => Math.abs(q - z) > half + 0.45); };
  const out: Fitting[] = []; for (const [kind, half] of [['hut', 1.15], ['pump', 0.5], ['locker', 0.8], ['ring', 0.3], ['bin', 0.4]] as const) for (const z of [5.4, -5.4, 0, 4.4, -4.4, 1.3, -1.3, 6.8, -6.8, 6, -6]) if (open(z, half) && out.every((q) => Math.abs(q.z - z) > q.r + half + 0.25)) { out.push({ kind, x: back, z, r: half }); break; } return out;
}
/** The same spots on the map, for whoever else wants to stand there. The columns of the roof count too. */
export function taken(w: World, st: Station): { x: number; y: number; r: number }[] {
  const b = st.berths[0], c = Math.cos(b.h), s = Math.sin(b.h), outSign = b.ox * c - b.oy * s >= 0 ? 1 : -1, pierX = -outSign * 4.5; return [...fittings(w, st, outSign), ...[-8.3, -2.75, 2.75, 8.3].map((z) => ({ x: pierX, z, r: 0.35 }))].map((q) => ({ x: b.x + q.x * c - q.z * s, y: b.y - (q.x * s + q.z * c), r: q.r }));
}

const white: YardFinish = { c: 0xe6e3da, r: 0.5, w: 'steel' }, dark: YardFinish = { c: 0x26343f, r: 0.5, w: 'steel' }, red: YardFinish = { c: 0xb3261c, r: 0.45, w: 'steel' }, bright: YardFinish = { c: 0xb9bfc2, r: 0.35, w: 'steel' }, plank: YardFinish = { c: 0x8a7a66, r: 0.9, w: 'boards' }, post: YardFinish = { c: 0x6b5a47, r: 0.9, w: 'wood' };
/** Builds them on a deck at height `h`. `face` is the way to the berth along x. */
export function furnish(f: Yard, l: Fitting[], h: number, face: 1 | -1, light: YardFinish) {
  for (const q of l) { const X = (d: number) => q.x + face * d, { z } = q;
    if (q.kind === 'hut') { // weatherboard walls, a door, a window with a shelf, a tin roof and a lamp
      const D = 1.16, W = 2.1, H = 2.15; for (let i = 0; i < 14; i++) { const y = h + 0.12 + i * 0.152; for (const s of [-1, 1]) { f.add(plank, at(box(D, 0.165, 0.03, 0), q.x, y, z + (s * W) / 2, s * 0.09)); } f.add(plank, at(box(0.03, 0.165, W, 0), X(-D / 2), y, z, 0, 0, face * 0.09)); if (y < h + 0.95 || y > h + 1.86) f.add(plank, at(box(0.03, 0.165, W * 0.56, 0), X(D / 2), y, z + W * 0.22, 0, 0, -face * 0.09)); f.add(plank, at(box(0.03, 0.165, 0.14, 0), X(D / 2), y, z - W * 0.47, 0, 0, -face * 0.09)); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.add(white, at(skinned(box(0.09, H, 0.09, 0), SKIN.plain), q.x + (sx * D) / 2, h + H / 2, z + (sz * W) / 2));
      f.add(dark, at(skinned(box(0.05, 1.95, 0.72, 0), SKIN.plain), X(D / 2 - 0.01), h + 1.02, z - W * 0.25), at(box(0.06, 0.3, 0.5, 0), X(D / 2 + 0.015), h + 0.35, z - W * 0.25)); f.add(bright, at(cyl(0.02, 0.02, 0.12, 6), X(D / 2 + 0.05), h + 1.0, z - W * 0.13, Math.PI / 2)); f.put('glass', at(box(0.03, 0.42, 0.42, 0), X(D / 2 + 0.02), h + 1.55, z - W * 0.25), at(box(0.03, 0.86, W * 0.54, 0), X(D / 2 - 0.01), h + 1.42, z + W * 0.22));
      for (const y of [0.98, 1.87]) f.add(white, at(skinned(box(0.07, 0.07, W * 0.58, 0), SKIN.plain), X(D / 2 + 0.01), h + y, z + W * 0.22)); for (const d of [-0.05, 0.22, 0.49]) f.add(white, at(skinned(box(0.06, 0.92, 0.05, 0), SKIN.plain), X(D / 2 + 0.01), h + 1.42, z + W * d)); f.add(plank, at(box(0.26, 0.035, W * 0.56, 0), X(D / 2 + 0.13), h + 0.93, z + W * 0.22));
      const roof = corrugated(D + 0.55, W + 0.5); f.add(dark, at(roof, q.x, h + H + 0.16, z, 0, 0, face * -0.16)); f.add(white, at(skinned(box(D + 0.5, 0.1, 0.04, 0), SKIN.plain), q.x, h + H + 0.1, z + W / 2 + 0.2, 0, 0, face * -0.16), at(skinned(box(D + 0.5, 0.1, 0.04, 0), SKIN.plain), q.x, h + H + 0.1, z - W / 2 - 0.2, 0, 0, face * -0.16)); f.add(light, at(new THREE.SphereGeometry(0.06, 8, 6), X(D / 2 + 0.14), h + 2.02, z - W * 0.25)); f.add(dark, at(cyl(0.09, 0.05, 0.08, 10), X(D / 2 + 0.14), h + 2.09, z - W * 0.25));
    } else if (q.kind === 'pump') { // a two-sided fuel pump on a plinth, its hose looped to the nozzle
      f.add({ c: 0x8b929a, r: 0.9, w: 'cast' }, at(box(0.72, 0.12, 1.0, 0), q.x, h + 0.06, z)); f.add(white, at(skinned(box(0.44, 1.35, 0.62, 0), SKIN.welded), q.x, h + 0.8, z)); f.add(red, at(skinned(box(0.48, 0.3, 0.66, 0), SKIN.plain), q.x, h + 1.6, z), at(skinned(box(0.46, 0.14, 0.64, 0), SKIN.plain), q.x, h + 0.24, z)); f.put('glass', at(box(0.02, 0.26, 0.42, 0), X(0.23), h + 1.22, z)); f.add(dark, at(skinned(box(0.06, 0.3, 0.12, 0), SKIN.plain), X(0.24), h + 0.86, z + 0.2)); f.add(bright, at(cyl(0.022, 0.022, 0.24, 7), X(0.31), h + 0.92, z + 0.2, 0, 0, 0.7));
      f.put('hose', tube([[X(0.3), h + 0.82, z + 0.2], [X(0.36), h + 0.42, z + 0.3], [X(0.3), h + 0.16, z + 0.08], [X(0.38), h + 0.4, z - 0.2], [X(0.24), h + 1.0, z - 0.28], [X(0.1), h + 1.42, z - 0.34]], 0.024, 30));
    } else if (q.kind === 'locker') { f.add(white, at(skinned(box(0.62, 0.62, 1.5, 0), SKIN.welded), q.x, h + 0.36, z)); f.add(bright, at(skinned(box(0.7, 0.06, 1.56, 0), SKIN.plain), X(0.02), h + 0.71, z, 0, 0, face * -0.05)); for (const d of [-0.4, 0.4]) f.add(dark, at(skinned(box(0.03, 0.1, 0.07, 0), SKIN.plain), X(0.33), h + 0.62, z + d)); for (const d of [-0.6, 0.6]) f.add(post, at(box(0.6, 0.06, 0.1, 0), q.x, h + 0.03, z + d));
    } else if (q.kind === 'ring') { f.add(post, at(box(0.12, 1.7, 0.12, 0), q.x, h + 0.85, z)); f.add(white, at(skinned(box(0.05, 0.86, 0.8, 0), SKIN.plain), X(0.09), h + 1.25, z)); f.add({ c: 0xd8431f, r: 0.6 }, at(new THREE.TorusGeometry(0.27, 0.065, 10, 26), X(0.17), h + 1.22, z, 0, Math.PI / 2)); for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; f.add({ c: 0xf1efe8, r: 0.6 }, at(box(0.15, 0.1, 0.15, 0), X(0.17), h + 1.22 + Math.sin(a) * 0.27, z + Math.cos(a) * 0.27, -a)); } f.add(red, at(cyl(0.075, 0.075, 0.42, 12), X(0.12), h + 0.5, z)); f.add(dark, at(cyl(0.03, 0.05, 0.08, 8), X(0.12), h + 0.75, z));
    } else { f.add(dark, at(cyl(0.26, 0.22, 0.8, 16), q.x, h + 0.4, z)); f.add(bright, at(cyl(0.275, 0.275, 0.05, 16), q.x, h + 0.8, z), at(cyl(0.05, 0.27, 0.12, 16), q.x, h + 0.88, z)); }
  }
}
