// The showpiece square on Midtown Island (C-01, C-02b and C-03 in docs/GRAPHICS-PLAN.md): the crossing with the open corner,
// the blocks you see from it, and the glowing brand screens on its towers. With `?look=old` the plain buildings are back.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NAMES } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import type { Front } from './wetstreet.ts';
import type { World } from '../../sim/world.ts';
import { light } from '../level.ts';
import { next, old } from '../look.ts';
import { U, air } from './atmosphere.ts';
import { Block, partMaterial, sides, wallMaterial } from './blockkit.ts';
import type { Plot, Side } from './blockkit.ts';
import type { Lamp } from './lamps.ts';
import { RISE, blockGeometry, paveMaterial } from './paving.ts';
import type { Rect } from './paving.ts';
import { brands, signs as makeSigns } from './signs.ts';

/** Where it is, how far its buildings go, and the open corner. */
export const SQUARE = { place: 'empire-harbor', x: 1909.75, y: 3213.25, reach: 270, plaza: { x0: 1919.6, y0: 3223.1, x1: 1962.6, y1: 3262.5 } } as const;
/** Whether a place has the square in this game. */
export const hasSquare = (id: string) => !old() && !light() && id === SQUARE.place;
/** The four blocks that meet there, up to the edge of the tarmac. */
export const BLOCKS: Rect[] = [[-89, -7], [7, 89]].flatMap(([x0, x1]) => [[-113, -7], [7, 113]].map(([y0, y1]) => ({ x0: SQUARE.x + x0, x1: SQUARE.x + x1, y0: SQUARE.y + y0, y1: SQUARE.y + y1 })));
/** Middles of the groups of buildings are this far apart, and this is how far off their small and their larger parts are drawn, in metres. Balanced has fewer small parts, and plain buildings again from `REACH_LOW` on. */
const CELL = 130, SMALL = 240, PARTS = 1500, SMALL_LOW = 75, REACH_LOW = 200;
/** Brand order across the 14 panels: covers all 12 brands and gives contrasting hues on stacked pairs. */
const BRAND_ORDER = [0, 1, 2, 3, 5, 7, 8, 6, 10, 9, 11, 4, 5, 7] as const;

/** The buildings round the square, as the kit wants them. */
export function plots(w: World, city: City, reach: number = SQUARE.reach): Plot[] {
  const out: Plot[] = [], { plaza } = SQUARE; for (const h of city.homes(SQUARE.x, SQUARE.y, reach)) {
    if (Math.hypot(h.x - SQUARE.x, h.y - SQUARE.y) > reach) continue; const foot: [number, number][] = []; for (let i = 0; i < h.p.length; i += 2) foot.push([h.p[i], h.p[i + 1]]);
    const open = (s: Side) => { const x = s.x + (s.tx * s.l) / 2 + s.nx * 4, y = s.y + (s.ty * s.l) / 2 + s.ny * 4; return (city.kerb(x, y, 6) < 4.5 || (x > plaza.x0 && x < plaza.x1 && y > plaza.y0 && y < plaza.y1)) && !city.housed(x, y); };
    out.push({ id: h.id, foot, h: h.h, z: w.height(h.x, h.y), ground: (x, y) => w.height(x, y), open, names: NAMES.length });
  } return out;
}

interface Mount { s: Side; u: number; w: number; h: number; elev: number }

/** Picks prominent street- and plaza-facing facades around the crossing for animated brand screens. */
function pickSignMounts(feet: readonly Plot[]): Mount[] {
  const pcx = (SQUARE.plaza.x0 + SQUARE.plaza.x1) / 2, pcy = (SQUARE.plaza.y0 + SQUARE.plaza.y1) / 2;
  const cands: { p: Plot; s: Side; score: number }[] = [];
  for (const p of feet) {
    if (p.h < 24) continue;
    for (const s of sides(p.foot)) {
      if (s.l < 11 || !p.open(s)) continue;
      const mx = s.x + s.tx * s.l * 0.5, my = s.y + s.ty * s.l * 0.5;
      const dc = Math.hypot(mx - SQUARE.x, my - SQUARE.y), dp = Math.hypot(mx - pcx, my - pcy);
      if (Math.min(dc, dp) > 85) continue;
      const toC = ((SQUARE.x - mx) * s.nx + (SQUARE.y - my) * s.ny) / (dc || 1);
      const toP = ((pcx - mx) * s.nx + (pcy - my) * s.ny) / (dp || 1);
      if (Math.max(toC, toP) < 0.16) continue;
      cands.push({ p, s, score: Math.min(dc, dp * 1.05) - Math.max(toC, toP) * 18 });
    }
  }
  cands.sort((a, b) => a.score - b.score);
  const picked = cands.slice(0, 10), out: Mount[] = [], lowers: { p: Plot; s: Side; top: number }[] = [];
  for (const { p, s } of picked) {
    const tower = p.h > 95, ceil = p.z + (tower ? 23.6 : p.h - 2.5);
    const w = Math.min(16, Math.max(8, Math.floor((s.l - 3.5) / 2) * 2)), h = w * 0.5;
    const base = p.z + (tower ? 9.0 : 8.5), elev = base + h * 0.5;
    if (elev + h * 0.5 > ceil) continue;
    out.push({ s, u: s.l * 0.5, w, h, elev });
    lowers.push({ p, s, top: elev + h * 0.5 });
  }
  // Stacked second tier on the four prime crossing/plaza facades.
  for (let i = 0; i < lowers.length && out.length < 14; i++) {
    const { p, s, top } = lowers[i];
    if (s.l < 18 || p.h < 38) continue;
    const tower = p.h > 95, ceil = p.z + (tower ? 23.6 : p.h - 2.5), avail = ceil - (top + 1.2);
    if (avail < 4) continue;
    const h = Math.min(7, Math.floor(Math.min(avail, (s.l - 5) * 0.5))), w = h * 2;
    if (w < 8) continue;
    out.push({ s, u: s.l * 0.5, w, h, elev: top + 1.2 + h * 0.5 });
  }
  return out;
}

export class Square {
  readonly group = new THREE.Group(); /** The buildings it stands in for, by their number in the city. */ readonly ids = new Set<number>(); /** Its shop signs and glowing screens, for the wet streets to mirror. */ readonly fronts: Front[] = []; /** Coloured area lights cast by the Midtown brand screens (`L-04a`). */ readonly signLamps: Lamp[] = [];
  private near: { x: number; y: number; parts: THREE.Object3D[]; small: THREE.Object3D[]; floor?: THREE.Object3D }[] = []; private feet: Plot[]; private small: number;
  private billboards: ReturnType<typeof makeSigns> = null; private frames: THREE.Mesh | null = null;
  constructor(w: World, city: City, signs: THREE.Texture, low: boolean, ground: (x: number, y: number) => number) {
    this.small = low ? SMALL_LOW : SMALL; const wall = wallMaterial(signs, low), part = partMaterial(low), blocks = new Map<string, Block>(); this.feet = plots(w, city, low ? REACH_LOW : SQUARE.reach);
    for (const p of this.feet) { this.ids.add(p.id); const k = `${Math.floor((p.foot[0][0] - SQUARE.x) / CELL)},${Math.floor((p.foot[0][1] - SQUARE.y) / CELL)}`; let b = blocks.get(k); if (!b) blocks.set(k, (b = new Block(low))); b.add(p); }
    const pave = paveMaterial(SQUARE.plaza); for (const b of BLOCKS) { const o = new THREE.Mesh(blockGeometry(b, ground), pave); o.receiveShadow = true; o.matrixAutoUpdate = false; o.renderOrder = 2; this.group.add(o); this.near.push({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, parts: [], small: [], floor: o }); }
    for (const b of blocks.values()) {
      for (const f of b.fronts) this.fronts.push(f);
      const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.matrixAutoUpdate = false; o.renderOrder = 1; this.group.add(o); return o; }, walls = add(b.walls.make(), wall), c = walls.geometry.boundingSphere!.center;
      this.near.push({ x: c.x, y: -c.z, parts: b.parts.empty ? [] : [add(b.parts.make(), part)], small: b.small.empty ? [] : [add(b.small.make(), part)] });
    }
    if (next() && !light()) this.mountBillboards();
  }
  /** Hangs the animated brand screens on the square's towers and wires their street-colouring lights and reflections. */
  private mountBillboards() {
    const mounts = pickSignMounts(this.feet);
    if (!mounts.length) return;
    const panels: { brand: number; matrix: THREE.Matrix4 }[] = [], boxes: THREE.BufferGeometry[] = [], col = new THREE.Color();
    const out = 0.42, backDepth = 0.39;
    mounts.forEach(({ s, u, w, h, elev }, i) => {
      const brand = BRAND_ORDER[i % BRAND_ORDER.length];
      const bx = s.x + s.tx * u, by = s.y + s.ty * u;
      const matrix = new THREE.Matrix4().set(
        s.tx * w, 0, s.nx, bx + s.nx * out,
        0, h, 0, elev,
        -s.ty * w, 0, -s.ny, -(by + s.ny * out),
        0, 0, 0, 1,
      );
      panels.push({ brand, matrix });
      const fm = new THREE.Matrix4().set(
        s.tx * (w + 0.36), 0, s.nx * backDepth, bx + s.nx * (backDepth * 0.5),
        0, h + 0.36, 0, elev,
        -s.ty * (w + 0.36), 0, -s.ny * backDepth, -(by + s.ny * (backDepth * 0.5)),
        0, 0, 0, 1,
      );
      boxes.push(new THREE.BoxGeometry(1, 1, 1).applyMatrix4(fm));
      col.set(brands[brand][3]);
      const a = Math.atan2(s.nx, s.ny), area = w * h, power = 280 + area * 4.5, r = Math.min(72, 42 + w * 1.8);
      this.signLamps.push({ x: bx + s.nx * 1.2, y: by + s.ny * 1.2, z: elev, c: [col.r * power, col.g * power, col.b * power], r, sort: 2, a });
      this.fronts.push({ x: bx + s.nx * 0.32, y: by + s.ny * 0.32, z: elev - 3.62, a, w: w / 0.94, name: 0, look: 0.5, glow: [col.r * 2.2, col.g * 2.2, col.b * 2.2] });
    });
    const bb = makeSigns(panels);
    if (bb) {
      bb.mesh.instanceMatrix.needsUpdate = true;
      bb.mesh.computeBoundingSphere();
      bb.mesh.matrixAutoUpdate = false;
      bb.mesh.renderOrder = 1;
      this.group.add(bb.mesh);
      this.billboards = bb;
    }
    const frameGeo = mergeGeometries(boxes);
    for (const g of boxes) g.dispose();
    if (frameGeo) {
      frameGeo.computeBoundingSphere();
      const frameMat = air(new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.65, metalness: 0.55 }), 'square-frame');
      const fm = new THREE.Mesh(frameGeo, frameMat);
      fm.receiveShadow = true;
      fm.matrixAutoUpdate = false;
      fm.renderOrder = 1;
      this.group.add(fm);
      this.frames = fm;
    }
  }
  /** How much higher the pavement is here than an ordinary one. */
  rise(x: number, y: number): number { return BLOCKS.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) ? RISE : 0; }
  /** Whether a spot on a wall belongs to one of its buildings. */
  owns(x: number, y: number): boolean { return this.feet.some((p) => { if (Math.abs(p.foot[0][0] - x) > 90 || Math.abs(p.foot[0][1] - y) > 90) return false; for (let i = 0; i < p.foot.length; i++) { const [ax, ay] = p.foot[i], [bx, by] = p.foot[(i + 1) % p.foot.length], l = Math.hypot(bx - ax, by - ay) || 1; if (((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / l > 0.3) return false; } return true; }); }
  /** `x`, `y` is where the camera is, `t` elapsed seconds for animated signs. */
  update(x: number, y: number, t = U.uT.value) {
    for (const c of this.near) { const d = Math.hypot(c.x - x, c.y - y); for (const o of c.parts) o.visible = d < PARTS; for (const o of c.small) o.visible = d < this.small; if (c.floor) c.floor.visible = d < 700; }
    if (this.billboards) { const far = Math.hypot(SQUARE.x - x, SQUARE.y - y) < PARTS; this.billboards.mesh.visible = far; if (this.frames) this.frames.visible = far; if (far) this.billboards.update(t); }
  }
  dispose() {
    this.billboards?.dispose(); this.billboards = null;
    if (this.frames) { this.frames.geometry.dispose(); (this.frames.material as THREE.Material).dispose(); this.frames = null; }
  }
}

