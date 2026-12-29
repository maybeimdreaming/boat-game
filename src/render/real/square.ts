// The showpiece square on Midtown Island (C-01 and C-03 in docs/GRAPHICS-PLAN.md): the crossing with the open corner, and the blocks
// you see from it. Its buildings come from the kit instead of `facade.ts`. With `?look=old` the plain ones are back.
import * as THREE from 'three';
import { NAMES } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import type { Front } from './wetstreet.ts';
import type { World } from '../../sim/world.ts';
import { light } from '../level.ts';
import { old } from '../look.ts';
import { Block, partMaterial, wallMaterial } from './blockkit.ts';
import type { Plot, Side } from './blockkit.ts';
import { RISE, blockGeometry, paveMaterial } from './paving.ts';
import type { Rect } from './paving.ts';

/** Where it is, how far its buildings go, and the open corner. */
export const SQUARE = { place: 'empire-harbor', x: 1909.75, y: 3213.25, reach: 270, plaza: { x0: 1919.6, y0: 3223.1, x1: 1962.6, y1: 3262.5 } } as const;
/** Whether a place has the square in this game. */
export const hasSquare = (id: string) => !old() && !light() && id === SQUARE.place;
/** The four blocks that meet there, up to the edge of the tarmac. */
export const BLOCKS: Rect[] = [[-89, -7], [7, 89]].flatMap(([x0, x1]) => [[-113, -7], [7, 113]].map(([y0, y1]) => ({ x0: SQUARE.x + x0, x1: SQUARE.x + x1, y0: SQUARE.y + y0, y1: SQUARE.y + y1 })));
/** Middles of the groups of buildings are this far apart, and this is how far off their small and their larger parts are drawn, in metres. Balanced has fewer small parts, and plain buildings again from `REACH_LOW` on. */
const CELL = 130, SMALL = 240, PARTS = 1500, SMALL_LOW = 75, REACH_LOW = 200;

/** The buildings round the square, as the kit wants them. */
export function plots(w: World, city: City, reach: number = SQUARE.reach): Plot[] {
  const out: Plot[] = [], { plaza } = SQUARE; for (const h of city.homes(SQUARE.x, SQUARE.y, reach)) {
    if (Math.hypot(h.x - SQUARE.x, h.y - SQUARE.y) > reach) continue; const foot: [number, number][] = []; for (let i = 0; i < h.p.length; i += 2) foot.push([h.p[i], h.p[i + 1]]);
    const open = (s: Side) => { const x = s.x + (s.tx * s.l) / 2 + s.nx * 4, y = s.y + (s.ty * s.l) / 2 + s.ny * 4; return (city.kerb(x, y, 6) < 4.5 || (x > plaza.x0 && x < plaza.x1 && y > plaza.y0 && y < plaza.y1)) && !city.housed(x, y); };
    out.push({ id: h.id, foot, h: h.h, z: w.height(h.x, h.y), ground: (x, y) => w.height(x, y), open, names: NAMES.length });
  } return out;
}

export class Square {
  readonly group = new THREE.Group(); /** The buildings it stands in for, by their number in the city. */ readonly ids = new Set<number>(); /** Its shop signs, for the wet streets to mirror. */ readonly fronts: Front[] = []; private near: { x: number; y: number; parts: THREE.Object3D[]; small: THREE.Object3D[]; floor?: THREE.Object3D }[] = []; private feet: Plot[]; private small: number;
  constructor(w: World, city: City, signs: THREE.Texture, low: boolean, ground: (x: number, y: number) => number) {
    this.small = low ? SMALL_LOW : SMALL; const wall = wallMaterial(signs, low), part = partMaterial(low), blocks = new Map<string, Block>(); this.feet = plots(w, city, low ? REACH_LOW : SQUARE.reach);
    for (const p of this.feet) { this.ids.add(p.id); const k = `${Math.floor((p.foot[0][0] - SQUARE.x) / CELL)},${Math.floor((p.foot[0][1] - SQUARE.y) / CELL)}`; let b = blocks.get(k); if (!b) blocks.set(k, (b = new Block(low))); b.add(p); }
    const pave = paveMaterial(SQUARE.plaza); for (const b of BLOCKS) { const o = new THREE.Mesh(blockGeometry(b, ground), pave); o.receiveShadow = true; o.matrixAutoUpdate = false; o.renderOrder = 2; this.group.add(o); this.near.push({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, parts: [], small: [], floor: o }); }
    for (const b of blocks.values()) {
      for (const f of b.fronts) this.fronts.push(f);
      const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.matrixAutoUpdate = false; o.renderOrder = 1; this.group.add(o); return o; }, walls = add(b.walls.make(), wall), c = walls.geometry.boundingSphere!.center;
      this.near.push({ x: c.x, y: -c.z, parts: b.parts.empty ? [] : [add(b.parts.make(), part)], small: b.small.empty ? [] : [add(b.small.make(), part)] });
    }
  }
  /** How much higher the pavement is here than an ordinary one. */
  rise(x: number, y: number): number { return BLOCKS.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) ? RISE : 0; }
  /** Whether a spot on a wall belongs to one of its buildings. */
  owns(x: number, y: number): boolean { return this.feet.some((p) => { if (Math.abs(p.foot[0][0] - x) > 90 || Math.abs(p.foot[0][1] - y) > 90) return false; for (let i = 0; i < p.foot.length; i++) { const [ax, ay] = p.foot[i], [bx, by] = p.foot[(i + 1) % p.foot.length], l = Math.hypot(bx - ax, by - ay) || 1; if (((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / l > 0.3) return false; } return true; }); }
  /** `x`, `y` is where the camera is. */
  update(x: number, y: number) { for (const c of this.near) { const d = Math.hypot(c.x - x, c.y - y); for (const o of c.parts) o.visible = d < PARTS; for (const o of c.small) o.visible = d < this.small; if (c.floor) c.floor.visible = d < 700; } }
}
