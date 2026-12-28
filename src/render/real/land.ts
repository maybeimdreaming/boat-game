// The shore: the painted ground draped over its hills, with buildings, trees, piers and bridges.
import * as THREE from 'three';
import { World, clamp } from '../../sim/world.ts';
import type { Bridge } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { Terrain, batch, buildStructures } from '../terrain.ts';
import { spanDecks } from '../spans.ts';
import { U, air } from './atmosphere.ts';
import { drawing, light } from '../level.ts';
import { Kit, at, cyl } from './shapes.ts';
import { facade, houseGeometry } from './facade.ts';
import { Forest, leafyMaterial } from './forest.ts';
import { palm } from './treekit.ts';
import { next } from '../look.ts';
import { dotTree, farTree, palmTree, plainSpecies, species, treeMaterial, warmSpecies } from './trees.ts';
import { cutters } from '../cutter.ts';
import { sights } from '../sights.ts';
import { wharf } from './landmarks.ts';
import { Traffic, streets } from './streets.ts';
import { builtMap, coverTexture, groundMaterial, uCover } from './ground.ts';
import { WALL, boulders, seaWalls, trace } from './shore.ts';
import type { Edge } from './shore.ts';
import { Town } from './city.ts';
import { ROOM, findsOf } from '../../sim/finds.ts';
import type { City } from '../../sim/city.ts';
import type { Stem } from '../../sim/shore.ts';
import { opened, shoulders } from '../../sim/fixtures.ts';
import { next } from '../look.ts';
import { wear } from './art.ts';

export interface CityData { n: number; x: Int16Array; y: Int16Array; w: Uint8Array; l: Uint8Array; a: Uint8Array; h: Uint8Array; polys: Int16Array; cover: Uint8Array; cw: number; ch: number; /** Steps per metre in x, y and polys: coarser in places too big for the fine ones. */ k: number }
export function unpackCity(b: Uint8Array): CityData {
  const [n, np, wide, ch] = new Uint32Array(b.slice(0, 16).buffer), cw = wide & 0xffff, k = wide >> 16 ? 1.25 : 2.5; let o = 16; const u8 = (k: number) => b.subarray(o, (o += k)), i16 = () => { const d = u8(n * 2), v = new Int16Array(n); let p = 0; for (let i = 0; i < n; i++) { p = ((p + (d[i] | (d[n + i] << 8))) << 16) >> 16; v[i] = p; } return v; };
  const x = i16(), y = i16(), w = u8(n), l = u8(n), a = u8(n), h = u8(n), polys = new Int16Array(u8(np * 2).slice().buffer); return { n, x, y, w, l, a, h, polys, cover: u8(cw * ch), cw, ch, k };
}
export const uLand = { uPhoto: { value: null as THREE.Texture | null }, uSize: { value: new THREE.Vector2() } };

/** Layer for things too far off to show in the water: the reflection's camera leaves it out. */
export const FAR = 1;
/** Something she can knock over, and where it is drawn. */
interface Standing extends Stem { parts: () => [THREE.InstancedMesh, number][]; /** Its lamp: which lights it is one of, and its place there. */ light?: () => [THREE.BufferAttribute, number]; /** Anything else to do once it is down. */ gone?: () => void; down?: boolean }
const PLOT = 40, CELL = 1000, gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** Smallest height, extra height, width, hue, saturation and lightness of cypress, eucalyptus, broadleaf and pine. */
const TREE = [[7, 8, 1.1, 0.24, 0.24, 0.080], [14, 18, 0.95, 0.215, 0.19, 0.092], [5, 6, 1.05, 0.235, 0.29, 0.088], [10, 13, 0.95, 0.265, 0.24, 0.068]];
/** The new trees: a redwood stands where the eucalyptus did. */
const TREE_NEXT = [[7, 8, 1.1, 0.27, 0.26, 0.070], [14, 18, 0.95, 0.27, 0.30, 0.066], [5, 6, 1.05, 0.245, 0.32, 0.084], [10, 13, 0.95, 0.275, 0.28, 0.066]];
/** The same for a warm coast: palm, banyan, sea grape and mangrove. */
const WARM = [[8, 9, 0.95, 0.225, 0.42, 0.062], [9, 8, 1.35, 0.265, 0.36, 0.062], [5, 5, 1.15, 0.25, 0.38, 0.072], [4, 4, 1.5, 0.28, 0.40, 0.056]];
interface Cell { x: number; y: number; r: number; inst: THREE.InstancedMesh | null; n: number; extra: { visible: boolean; layers?: THREE.Layers }[]; trees: THREE.InstancedMesh | null; near: THREE.InstancedMesh[]; plant: (() => void) | null; nt: number; pts: THREE.Points | null; /** How many trees of each kind, and the step their order was shuffled with. */ kinds: number[]; step: number; /** So far off that a simpler tree will do. */ far?: boolean; /** Plain crowns in the same places, for the shade map: a flat picture throws no shade seen from above. */ cast?: THREE.InstancedMesh }
export class Land {
  readonly group = new THREE.Group(); dirty = true; private terrain: Terrain; private cells: Cell[] = []; private q: number; private palmy = false; /** How far off buildings and towers are drawn, in metres. */ private homes = 13_000; private towers = 15_000; private lamps: THREE.ShaderMaterial; private traffic: THREE.Points; readonly cars: Traffic; /** The streets close by, where the place has them. */ readonly town: Town | null = null; private bridges: THREE.Group; private crown = light() ? dotTree() : farTree(); private speck = dotTree(); private solid: THREE.Object3D[] = [];
  /** The new trees, where they are switched on. */ private forest: Forest | null = null; private swapped: Cell[] = []; private small: THREE.Object3D[] = [];
  /** Simplifies the shore while it is drawn in the water: plain trees for detailed ones, and nothing small when `few`. Call again with `on` false afterwards. */
  mirror(on: boolean, few: boolean) {
    this.forest?.mirror(on);
    if (on) { for (const c of this.cells) if (c.near[0]?.visible && c.trees) { this.swapped.push(c); c.trees.visible = true; c.trees.count = c.nt; c.trees.layers.set(0); for (const m of c.near) m.visible = false; } if (!this.forest) for (const c of this.cells) if (c.trees) c.trees.geometry = this.speck; if (few) for (const [m] of this.props) if (m.visible) { m.visible = false; this.small.push(m); } }
    else { for (const c of this.swapped) { c.trees!.visible = false; for (const m of c.near) m.visible = true; } for (const m of this.small) m.visible = true; this.swapped.length = this.small.length = 0; if (!this.forest) for (const c of this.cells) if (c.trees) c.trees.geometry = c.far ? this.speck : this.crown; }
  }
  /** Draws less in the distance from now on. */
  thin() { this.dirty = true; this.q = Math.min(this.q, light() ? 0.1 : 0.3); }
  /** Everything standing on the shore big enough to throw a shadow you would notice. */
  casters(): THREE.Object3D[] { const l = [this.terrain.group, ...this.solid]; for (const c of this.cells) { if (c.cast && c.trees) { c.cast.visible = c.trees.visible; c.cast.count = c.trees.count; } for (const o of [c.inst, c.cast ?? c.trees, ...c.near]) if (o) l.push(o); for (const e of c.extra) if (e instanceof THREE.Object3D) l.push(e); } return l.filter((o) => o.visible); }

  constructor(w: World, c: CityData, photo: THREE.Texture, low: boolean, city: City | null = null) {
    this.q = light() ? 0.2 : low ? 0.45 : 1; if (light()) { this.homes = 4600; this.towers = 8000; } const warm = (this.palmy = w.meta.look === 'tropic'); uLand.uPhoto.value = photo; uLand.uSize.value.set(w.halfX, w.halfY);
    const built = builtMap(c); uCover.value = coverTexture(c, built); const ground = groundMaterial(uLand, low);
    this.terrain = new Terrain(w, ground, drawing.level); for (const o of this.terrain.group.children) o.renderOrder = 20; /* after what stands on it, so ground hidden behind houses costs nothing */ this.group.add(this.terrain.group);

    // ---- buildings ----
    const nx = Math.ceil((2 * w.halfX) / CELL), key = (x: number, y: number) => Math.floor((y + w.halfY) / CELL) * nx + Math.floor((x + w.halfX) / CELL), map = new Map<number, Cell>(), cell = (k: number) => { let e = map.get(k); if (!e) { e = { x: ((k % nx) + 0.5) * CELL - w.halfX, y: (Math.floor(k / nx) + 0.5) * CELL - w.halfY, r: CELL * 0.72, inst: null, n: 0, extra: [], trees: null, near: [], plant: null, nt: 0, pts: null, kinds: [], step: 1 }; map.set(k, e); this.cells.push(e); } return e; };
    const fmat = facade(uLand, low), unit = houseGeometry(), base = (x: number, y: number) => { const z = w.height(x, y); return z > 0.4 ? z : w.structDist(x, y, 20) < 15 ? QUAY : 0.15; }, R = rng(5), lampP = new Map<number, number[]>(), taken = new Uint8Array(w.w * w.h) /* 1: something stands here */, town = (x: number, y: number) => { const rr = clamp(Math.floor(((w.halfY - y) / (2 * w.halfY)) * c.ch), 0, c.ch - 1), qq = clamp(Math.floor(((x + w.halfX) / (2 * w.halfX)) * c.cw), 0, c.cw - 1); return c.cover[rr * c.cw + qq] === 1; };
    for (let i = 0; i < c.n; ) {
      const k = key(c.x[i] / c.k, c.y[i] / c.k); let j = i; while (j < c.n && key(c.x[j] / c.k, c.y[j] / c.k) === k) j++; const n = j - i, e = cell(k), g = new THREE.BufferGeometry(); g.index = unit.index; g.attributes.position = unit.attributes.position; g.attributes.normal = unit.attributes.normal; const im = new THREE.InstancedMesh(g, fmat, n), M = im.instanceMatrix.array as Float32Array, aB = new Float32Array(n * 4), lp = lampP.get(k) ?? []; lampP.set(k, lp);
      for (let p = 0; p < n; p++) {
        const o = i + p, x = c.x[o] / c.k, y = c.y[o] / c.k, h = c.h[o] / 2, z = base(x, y); let a = (c.a[o] / 255) * Math.PI, W = c.w[o] / 2, L = c.l[o] / 2; if (W > L) { const t = W; W = L; L = t; a += Math.PI / 2; } // the ridge runs the long way
        const ca = Math.cos(a), sa = Math.sin(a), id = R(), shed = z === QUAY && L > 34 && W > 9, pitched = shed || (h < 13 && W < 15 && L < 34 && R() < (warm ? 0.7 : town(x, y) ? 0.30 : 0.82)), t = p * 16, H = h + 1.5;
        M[t] = ca * W; M[t + 2] = -sa * W; M[t + 5] = H; M[t + 8] = sa * L; M[t + 10] = ca * L; M[t + 12] = x; M[t + 13] = z - 1.5; M[t + 14] = -y; M[t + 15] = 1; aB[p * 4] = z; aB[p * 4 + 1] = h; aB[p * 4 + 2] = id; aB[p * 4 + 3] = pitched ? W * (shed ? 0.13 : 0.24 + 0.16 * R()) : 0;
        for (let u = -W / 2; u <= W / 2 + 5; u += 10) for (let v = -L / 2; v <= L / 2 + 5; v += 10) { const rr = clamp(w.row(y + u * sa - v * ca), 0, w.h - 1), cc = clamp(w.col(x + u * ca + v * sa), 0, w.w - 1); taken[rr * w.w + cc] = 1; }
        if (p % 5 === 0) { const s = R() < 0.5 ? 1 : -1; lp.push(x + ca * (W / 2 + 4) * s, z + 6.5, -(y + sa * (W / 2 + 4) * s)); }
      }
      g.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 4)); bounded(im, 60); if (e.inst) e.extra.push(im); else { e.inst = im; e.n = n; } this.group.add(im); i = j;
    }
    const big = new Map<number, { p: number[]; b: number[]; n: number[] }>();
    for (let i = 0; i < c.polys.length; ) {
      const n = c.polys[i++], h = c.polys[i++] / 10, pts: THREE.Vector2[] = []; for (let k = 0; k < n; k++, i += 2) pts.push(new THREE.Vector2(c.polys[i] / c.k, c.polys[i + 1] / c.k)); let cx = 0, cy = 0; for (const p of pts) { cx += p.x / n; cy += p.y / n; }
      if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse(); const k = key(cx, cy), z = base(cx, cy), id = R(); let e = big.get(k); if (!e) big.set(k, (e = { p: [], b: [], n: [] })); let nx = 0, ny = 1, nz = 0; const put = (x: number, yy: number, y: number) => { e.p.push(x, yy, -y); e.b.push(z, h, id, 0); e.n.push(nx, ny, nz); };
      // Towers step in towards the top, and plant rooms break up the flat roofs.
      const tri = THREE.ShapeUtils.triangulateShape(pts, []), stage = (sc: number, y0: number, y1: number) => { const X = (v: number) => cx + (pts[v].x - cx) * sc, Yy = (v: number) => cy + (pts[v].y - cy) * sc; nx = nz = 0; ny = 1; for (const f of tri) for (const v of f) put(X(v), y1, Yy(v)); ny = 0; for (let q = 0; q < n; q++) { const r = (q + 1) % n, dx = pts[r].x - pts[q].x, dy = pts[r].y - pts[q].y, l = Math.hypot(dx, dy) || 1; nx = dy / l; nz = dx / l; put(X(q), y0, Yy(q)); put(X(r), y0, Yy(r)); put(X(r), y1, Yy(r)); put(X(q), y0, Yy(q)); put(X(r), y1, Yy(r)); put(X(q), y1, Yy(q)); } };
      for (const p of pts) { taken[clamp(w.row(p.y), 0, w.h - 1) * w.w + clamp(w.col(p.x), 0, w.w - 1)] = 1; } taken[clamp(w.row(cy), 0, w.h - 1) * w.w + clamp(w.col(cx), 0, w.w - 1)] = 1;
      if (h > 55 && id > 0.35) { const s1 = 0.80 + R() * 0.10, f1 = 0.72 + R() * 0.18; stage(1, z - 1.5, z + h * f1); stage(s1, z + h * f1, z + h); if (id > 0.7) stage(s1 * 0.66, z + h, z + h + 4 + R() * 7); } else { stage(1, z - 1.5, z + h); if (h > 22) stage(0.42 + R() * 0.2, z + h, z + h + 3 + R() * 3.5); }
    }
    const polys: THREE.BufferGeometry[] = [], slab = (i: number) => ({ set visible(v: boolean) { all.setVisibleAt(i, v); } }); for (const [k, b] of big) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(b.b, 4)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); cell(k).extra.push(slab(polys.length)); polys.push(g); } const all = batch(polys, fmat); all.sortObjects = true; all.renderOrder = 1; this.group.add(all); this.solid.push(all);

    // Nothing grows on a road.
    const lanes = city?.streets; if (lanes) for (const f of findsOf(w.meta.id)) { const r = ROOM[f.kind] + 4; for (let u = -r; u <= r; u += 6) for (let v = -r; v <= r; v += 6) if (Math.hypot(u, v) < r + 3) taken[clamp(w.row(f.y + v), 0, w.h - 1) * w.w + clamp(w.col(f.x + u), 0, w.w - 1)] = 1; }
    if (lanes) for (let i = 0; i < lanes.n; i++) for (let k = lanes.from[i]; k + 1 < lanes.from[i + 1]; k++) { const ax = lanes.x[k], ay = lanes.y[k], dx = lanes.x[k + 1] - ax, dy = lanes.y[k + 1] - ay, L = Math.hypot(dx, dy) || 1, H = lanes.half[i] + 1.5; for (let s = 0; s <= L; s += 6) for (const o of [-H, 0, H]) taken[clamp(w.row(ay + (dy * s) / L - (dx / L) * o), 0, w.h - 1) * w.w + clamp(w.col(ax + (dx * s) / L + (dy / L) * o), 0, w.w - 1)] = 1; }
    for (const r of w.meta.roads ?? []) for (let i = 0, n = r.p.length / 2; i + 1 < n; i++) { if ((r.h?.[i] ?? 0) - w.height(r.p[2 * i], r.p[2 * i + 1]) > 6) continue; const [ax, ay, bx, by] = r.p.slice(2 * i, 2 * i + 4), L = Math.hypot(bx - ax, by - ay) || 1, R = r.half + 4; for (let s = 0; s <= L; s += 6) for (let o = -R; o <= R; o += Math.min(6, R)) { const x = ax + ((bx - ax) * s) / L + ((by - ay) / L) * o, y = ay + ((by - ay) * s) / L - ((bx - ax) / L) * o; taken[clamp(w.row(y), 0, w.h - 1) * w.w + clamp(w.col(x), 0, w.w - 1)] = 1; } }
    // ---- trees: where the land-cover map says forest, thinner in parks and streets, scrub on slopes too steep to build on ----
    const kinds = light() ? plainSpecies(warm) : warm ? warmSpecies(low) : species(low), SIZES = warm ? WARM : next() ? TREE_NEXT : TREE, farG = this.crown, nearM = treeMaterial(false, low), farM = treeMaterial(true, low), byCell = new Map<number, number[][]>(), sx = (2 * w.halfX) / c.cw, sy = (2 * w.halfY) / c.ch, dens = low ? 0.35 : 1, col = new THREE.Color();
    for (let r = 0; r < c.ch; r++) for (let q = 0; q < c.cw; q++) {
      const v = c.cover[r * c.cw + q]; if (v === 0) continue; let want = (v === 2 ? 2.4 : v === 6 ? 1.8 : v === 5 ? 0.5 : v === 3 ? (warm ? 0.7 : 0.22) : v === 1 ? 0.24 : warm ? 0.10 : 0) * dens; if (v === 1 || v === 5) { const zr = clamp(Math.floor(((r + 0.5) * w.h) / c.ch), 1, w.h - 2), zc = clamp(Math.floor(((q + 0.5) * w.w) / c.cw), 1, w.w - 2), i = zr * w.w + zc, dx = w.z[i + 1] - w.z[i - 1], dy = w.z[i + w.w] - w.z[i - w.w]; if (dx * dx + dy * dy > 2700) want = 2.2 * dens; } // steeper than about 0.26
      for (let t = want; t > 0; t--) {
        if (R() > t) break; const x = (q + R()) * sx - w.halfX, y = w.halfY - (r + R()) * sy, z = w.height(x, y); if (z < (warm ? 0.2 : 1.9)) continue; if (taken[clamp(w.row(y), 0, w.h - 1) * w.w + clamp(w.col(x), 0, w.w - 1)]) continue; const k = key(x, y); let e = byCell.get(k); if (!e) byCell.set(k, (e = [[], [], [], []]));
        // Groves keep to one kind: cypress and pine by the coast, gums on the hills, broadleaf in town.
        const grove = Math.sin(x * 0.0061 + y * 0.0037) + Math.sin(y * 0.0083 - x * 0.0029) + (R() - 0.5) * 1.3, sp = warm ? (v === 2 ? (z < 1.6 || R() < 0.3 ? 3 : 2) : v === 3 ? (R() < 0.4 ? 0 : 2) : v === 6 ? (grove > 0.4 ? 1 : R() < 0.5 ? 0 : 2) : R() < 0.62 ? 0 : 2) : v === 1 || v === 5 ? (R() < 0.8 ? 2 : 0) : grove > 0.7 ? 1 : grove > -0.2 ? 3 : grove > -0.9 ? 0 : 2; e[sp].push(x, y, z); } }
    const forest = next() ? (this.forest = new Forest(warm)) : null; if (forest) { this.group.add(forest.group); for (const m of forest.materials) this.warm(m, true, true); } else this.warm(nearM, true, true); for (const [k, l] of byCell) {
      // Far away every kind shares one crown, in shuffled order so thinning them out is even; close by each has its own shape and trunk.
      const e = cell(k), n = l.reduce((a, t) => a + t.length / 3, 0), sorts = forest && new Uint8Array(n), far = new THREE.InstancedMesh(farG, farM, n), FM = far.instanceMatrix.array as Float32Array, FC = new Float32Array(n * 3); let st = Math.floor(n * 0.618) | 1, j = 0; while (gcd(st, n) > 1) st += 2;
      l.forEach((t, sp) => {
        const m = t.length / 3, [h0, h1, wide, hue, sat, lit] = SIZES[sp], tints = Array.from({ length: 24 }, () => { col.setHSL(hue + (R() - 0.5) * 0.07, sat + R() * 0.14, lit * (0.75 + R() * 0.6)); return [col.r, col.g, col.b]; });
        for (let i = 0; i < m; i++, j++) { const S = h0 + R() * (0.35 + 0.65 * R()) * h1, a = R() * 6.283, W = S * wide * (0.85 + R() * 0.4), ca = Math.cos(a) * W, sa = Math.sin(a) * W, q = (j * st) % n, f = q * 16, T = tints[(R() * 24) | 0]; FM[f] = ca; FM[f + 2] = -sa; FM[f + 5] = S; FM[f + 8] = sa; FM[f + 10] = ca; FM[f + 12] = t[i * 3]; FM[f + 13] = t[i * 3 + 2] - 0.3; FM[f + 14] = -t[i * 3 + 1]; FM[f + 15] = 1; FC[q * 3] = T[0]; FC[q * 3 + 1] = T[1]; FC[q * 3 + 2] = T[2]; if (sorts) sorts[q] = sp; } });
      // The detailed trees are copies of the far ones, made when the boat first comes close.
      const counts = l.map((t) => t.length / 3); if (!forest) e.plant = () => { let j = 0; counts.forEach((m, sp) => { if (!m) return; const im = new THREE.InstancedMesh(kinds[sp], nearM, m), M = im.instanceMatrix.array as Float32Array, C = new Float32Array(m * 3); for (let i = 0; i < m; i++, j++) { const q = (j * st) % n; M.set(FM.subarray(q * 16, q * 16 + 16), i * 16); C.set(FC.subarray(q * 3, q * 3 + 3), i * 3); } im.instanceColor = new THREE.InstancedBufferAttribute(C, 3); bounded(im); this.group.add(im); e.near.push(im); }); };
      far.instanceColor = new THREE.InstancedBufferAttribute(FC, 3); bounded(far, sorts ? 34 : 12); if (forest && sorts) { far.geometry = forest.cards(sorts); far.material = forest.picture; const s = far.boundingSphere!; forest.add({ x: s.center.x, y: -s.center.z, r: s.radius, at: far, kinds: sorts }); if (!light()) { e.cast = new THREE.InstancedMesh(this.speck, unseen, 0); e.cast.instanceMatrix = far.instanceMatrix; e.cast.boundingSphere = s; e.cast.matrixAutoUpdate = false; } } e.trees = far; e.nt = n; e.kinds = counts; e.step = st; this.group.add(far);
    }

    // ---- street lights ----
    this.lamps = new THREE.ShaderMaterial({ uniforms: { ...U, uPx: { value: 900 } }, vertexShader: 'uniform float uPx; attribute float aC; varying float vC; varying float vA; void main() { vC = aC; vec4 p = viewMatrix * modelMatrix * vec4(position, 1.0); float d = -p.z, s = 1.5 * uPx / max(d, 1.0); vA = clamp(s / 1.6, 0.05, 1.0); gl_PointSize = clamp(s, 1.6, 34.0); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float uNight; varying float vC; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, a = exp(-r * r * 5.0) * smoothstep(1.0, 0.7, r); vec3 c = vC < 0.72 ? vec3(1.0, 0.58, 0.24) : vC < 0.94 ? vec3(1.0, 0.86, 0.66) : vec3(0.7, 0.88, 1.0); gl_FragColor = vec4(c * a * uNight * 2.4 * sqrt(vA), 0.0); }', blending: THREE.AdditiveBlending, premultipliedAlpha: true, transparent: true, depthWrite: false });
    for (const [k, l] of lampP) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(Array.from({ length: l.length / 3 }, () => R()), 1)); const p = new THREE.Points(g, this.lamps); p.matrixAutoUpdate = false; p.renderOrder = 60; cell(k).pts = p; this.group.add(p); }

    // ---- piers ----
    const pier = pierMaterial();
    const stone = concrete(), deck = batch(spanDecks(w), stone); deck.receiveShadow = true; this.group.add(deck); { const c = buildStructures(w, stone, (s) => s.k === 'pylon'); c.traverse((o) => { o.receiveShadow = true; }); this.group.add(c); } const st = buildStructures(w, pier, (s) => s.k !== 'pylon'); st.traverse((o) => { o.receiveShadow = true; o.castShadow = true; }); this.group.add(st); this.solid.push(st, deck); this.group.add(this.furniture(w, R)); const dl: number[] = []; for (const g of w.segs) if (g.s.k === 'pier') { const L = Math.hypot(g.bx - g.ax, g.by - g.ay); if (L > 16) for (let s = 8; s < L; s += 24) dl.push(g.ax + ((g.bx - g.ax) * s) / L, g.s.h + 3.2, -(g.ay + ((g.by - g.ay) * s) / L)); } { const p = this.points(dl, () => R() * 0.93); this.pierLights = p.geometry.attributes.position as THREE.BufferAttribute; this.group.add(p); }

    this.shoreline(w, trace(w, c, built), R, low, city);
    if (w.meta.sights?.length) { const p = (color: number, roughness = 0.6) => air(new THREE.MeshStandardMaterial({ color, roughness }), 'plain'), l = sights(w, { white: p(0xeeeae0), dark: p(0x23282c, 0.4), red: p(0xa8402c), steel: p(0x3f78a8), wood: p(0xb59a72, 0.8), blue: p(0x1d4fa3, 0.45), teal: p(0x58c2b8), pink: p(0xf08a96), yellow: p(0xf6cf5c) }); this.group.add(l.group, this.points(l.lights, () => 0.99)); this.solid.push(l.group); for (const o of l.group.children) { const m = o as THREE.Mesh; m.matrixAutoUpdate = false; m.geometry.computeBoundingSphere(); this.marks.push(m); } }
    { const l = cutters(w, (o) => air(new THREE.MeshStandardMaterial({ roughness: 0.82, ...o }), 'plain')); this.group.add(l); this.solid.push(l); for (const m of l.children) this.marks.push(m as THREE.Mesh); }
    for (const m of wharf(w, R)) this.prop(m, 1500);
    this.bridges = new THREE.Group(); this.group.add(this.bridges); const road: number[] = []; for (const b of w.meta.bridges) this.bridge(w, b, road, R); const tg2 = new THREE.BufferGeometry(); tg2.setAttribute('position', new THREE.Float32BufferAttribute(road.length ? road.filter((_, i) => i % 8 < 3) : [0, 0, 0], 3)); tg2.setAttribute('aTo', new THREE.Float32BufferAttribute(road.filter((_, i) => i % 8 > 2 && i % 8 < 6), 3)); tg2.setAttribute('aS', new THREE.Float32BufferAttribute(road.filter((_, i) => i % 8 > 5), 2));
    if (city) { this.town = new Town(w, city, low); this.group.add(this.town.group); }
    this.cars = new Traffic(w); this.group.add(this.cars.mesh); /* far off, on the great bridges, lights stand in for the cars */ this.traffic = new THREE.Points(tg2, new THREE.ShaderMaterial({ uniforms: { ...U, uPx: this.lamps.uniforms.uPx, uNear: { value: light() ? 800 : low ? 1100 : 1500 } }, vertexShader: 'uniform float uT, uPx, uNear; attribute vec3 aTo; attribute vec2 aS; varying float vC; void main() { vec3 a = mix(position, aTo, fract(aS.x + uT * abs(aS.y))); if (distance(a.xz, cameraPosition.xz) < uNear) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec4 p = viewMatrix * vec4(a, 1.0); vC = step(0.0, dot(normalize(aTo - position), cameraPosition - a)); gl_PointSize = clamp(1.6 * uPx / max(-p.z, 1.0), 1.7, 14.0); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float uNight; varying float vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(vec3(1.0, 0.05, 0.03), vec3(1.0, 0.92, 0.78) * 1.3, vC) * exp(-r * r * 4.0) * (0.25 + uNight * 1.9), 0.0); }', blending: THREE.AdditiveBlending, premultipliedAlpha: true, transparent: true, depthWrite: false })); this.traffic.frustumCulled = false; this.traffic.renderOrder = 60; this.group.add(this.traffic);
  }
  private points(l: number[], c: () => number) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(Array.from({ length: l.length / 3 }, c), 1)); const p = new THREE.Points(g, this.lamps); p.frustumCulled = false; p.renderOrder = 60; return p; }

  /** Pilings, rubbing strips, bollards and lamp posts along the pier edges. */
  private furniture(w: World, R: () => number): THREE.Group {
    const G = new THREE.Group(), wood = air(new THREE.MeshStandardMaterial({ color: 0x5b4632, roughness: 0.95 }), 'plain'), iron = air(new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.5, metalness: 0.5 }), 'plain'), cap = air(new THREE.MeshStandardMaterial({ color: 0xc9ccca, roughness: 0.7 }), 'plain'), tyre = air(new THREE.MeshStandardMaterial({ color: 0x111315, roughness: 0.95 }), 'plain');
    type M16 = number[]; const P: M16[] = [], C: M16[] = [], B: M16[] = [], L: M16[] = [], F: M16[] = [], E: M16[] = [], T = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0): M16 => { const c = Math.cos(ry), s = Math.sin(ry); return [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1]; };
    for (const g of w.segs) { if (g.s.k !== 'pier') continue; const l = Math.hypot(g.bx - g.ax, g.by - g.ay); if (l < 4) continue; const tx = (g.bx - g.ax) / l, ty = (g.by - g.ay) / l, ry = Math.atan2(tx, -ty); for (const s of g.s.c ? [0] : [1, -1]) { const ox = ty * (g.r + 0.05) * s, oy = -tx * (g.r + 0.05) * s, n = Math.floor(l / 5.5); E.push(T((g.ax + g.bx) / 2 + ox, g.s.h + 0.1, -((g.ay + g.by) / 2 + oy), 0.24, 0.2, l, ry)); for (let i = 0; i <= n; i++) { const d = n ? (i / n) * l : l / 2, x = g.ax + tx * d + ox, y = g.ay + ty * d + oy, h = g.s.h + 0.75 + R() * 0.35; P.push(T(x, h / 2 - 1.2, -y, 1, h + 2.4, 1)); C.push(T(x, h + 0.02, -y)); if (i % 2 && w.depth(x, y) > 0.6) F.push(T(x, 1.15, -y, 1, 1, 1, ry)); if (i % 3 === 1) B.push(T(x + (g.s.c ? 0 : -ty * s * 0.5), g.s.h + 0.2, -(y + (g.s.c ? 0 : tx * s * 0.5)))); } } if (l > 16) for (let d = 8; d < l; d += 24) L.push(T(g.ax + tx * d, g.s.h, -(g.ay + ty * d))); }
    const lampAt = new Map<M16, [THREE.InstancedMesh, number][]>(), inst = (g: THREE.BufferGeometry, m: THREE.Material, l: M16[], r: number) => { const by = new Map<number, M16[]>(); for (const q of l) { const k = Math.floor(q[12] / 700) * 1000 + Math.floor(q[14] / 700), a = by.get(k); if (a) a.push(q); else by.set(k, [q]); } for (const a of by.values()) { const im = new THREE.InstancedMesh(g, m, a.length), M = im.instanceMatrix.array as Float32Array; for (let i = 0; i < a.length; i++) { M.set(a[i], i * 16); if (l === L) { const p = lampAt.get(a[i]); if (p) p.push([im, i]); else lampAt.set(a[i], [[im, i]]); } } bounded(im, 8); im.receiveShadow = true; this.props.push([im, r * (light() ? 0.55 : this.q < 1 ? 0.8 : 1)]); G.add(im); } if (!light()) this.post(g, l); };
    inst(cyl(0.19, 0.21, 1, light() ? 5 : 9), wood, P, 900); inst(cyl(0.02, 0.215, 0.16, light() ? 5 : 9), cap, C, 420); inst(new THREE.BoxGeometry(1, 1, 1), wood, E, 1300); inst((light() ? new THREE.TorusGeometry(0.33, 0.13, 3, 7) : new THREE.TorusGeometry(0.33, 0.13, this.q < 1 ? 5 : 7, this.q < 1 ? 10 : 14)).rotateY(Math.PI / 2).translate(0.2, 0, 0), tyre, F, 420); inst(cyl(0.17, 0.11, 0.42, 12), iron, B, 420); inst(new THREE.CylinderGeometry(0.045, 0.07, 3.3, 7).translate(0, 1.65, 0), iron, L, 700); inst(new THREE.CylinderGeometry(0.1, 0.24, 0.16, 10).translate(0, 3.34, 0), iron, L, 420);
    // They go over like any other lamp post, and their shadows with them. The lights on them were listed in the same order.
    const shades = light() ? [] : this.posts.slice(-2); L.forEach((q, i) => this.plantStem({ x: q[12], y: -q[14], base: q[13], r: 0.12, h: 3.4, what: 'a lamp post', fell: null, parts: () => lampAt.get(q)!, light: () => [this.pierLights!, i], gone: () => { for (const s of shades) s.at.fill(0, i * 16, i * 16 + 16); this.postX = NaN; } })); return G;
  }
  /** The shadow map covers a few metres round the boat, so of all these only the ones that near are drawn into it: a handful, copied out as she moves. */

  // ---- what she can drive into ----
  private stands = new Map<string, Standing[]>(); private listed = new Set<Cell>(); private falling: { s: Standing; t: number; from: THREE.Matrix4[] }[] = []; private lampLights: THREE.BufferAttribute | null = null; private pierLights: THREE.BufferAttribute | null = null;
  private plantStem(s: Standing) { const k = `${Math.floor(s.x / PLOT)},${Math.floor(s.y / PLOT)}`, l = this.stands.get(k); if (l) l.push(s); else this.stands.set(k, [s]); }
  /** Every tree and post within `rad` of a point. A patch of map's trees are listed the first time she comes near it. */
  readonly stems = (x: number, y: number, rad: number): Stem[] => {
    for (const c of this.cells) if (c.trees && !this.listed.has(c) && Math.abs(c.x - x) < CELL / 2 + rad && Math.abs(c.y - y) < CELL / 2 + rad) {
      this.listed.add(c); const M = c.trees.instanceMatrix.array; let j = 0; c.kinds.forEach((m, sp) => { for (let i = 0; i < m; i++, j++) {
        const q = (j * c.step) % c.nt, o = q * 16, S = M[o + 5], W = Math.hypot(M[o], M[o + 2]), before = c.kinds.slice(0, sp).filter(Boolean).length;
        this.plantStem({ x: M[o + 12], y: -M[o + 14], base: M[o + 13] + 0.3, r: Math.max(0.15, W * (this.palmy && sp === 1 ? 0.07 : 0.034)), h: S, what: 'a tree', fell: null, parts: () => (c.near[before] ? [[c.trees!, q], [c.near[before], i]] : [[c.trees!, q]]) });
      } });
    }
    const out: Stem[] = []; for (let j = Math.floor((y - rad - 1) / PLOT); j <= Math.floor((y + rad + 1) / PLOT); j++) for (let i = Math.floor((x - rad - 1) / PLOT); i <= Math.floor((x + rad + 1) / PLOT); i++) for (const s of this.stands.get(`${i},${j}`) ?? []) { if (s.fell && !s.down) this.fell(s); if (Math.hypot(s.x - x, s.y - y) < rad + s.r) out.push(s); } return out;
  };
  private fell(s: Standing) { s.down = true; this.falling.push({ s, t: 0, from: s.parts().map(([im, i]) => new THREE.Matrix4().fromArray(im.instanceMatrix.array, i * 16)) }); if (s.light) { const [at, i] = s.light(); at.setY(i, -1e4); at.needsUpdate = true; } s.gone?.(); }
  /** Whatever she has knocked over goes down the way she was going, and stays there. */
  topple(dt: number) {
    if (!dt || !this.falling.length) return; const m = this.fallM, T = this.fallT, ax = this.fallA; for (let k = this.falling.length - 1; k >= 0; k--) {
      const f = this.falling[k], { s } = f; f.t = Math.min(1, f.t + dt / (0.45 + s.h * 0.045)); m.makeRotationAxis(ax.set(-s.fell![1], 0, -s.fell![0]).normalize(), 1.5 * f.t * f.t); T.makeTranslation(s.x, s.base, -s.y).multiply(m).multiply(m.makeTranslation(-s.x, -s.base, s.y));
      s.parts().forEach(([im, i], n) => { const at = im.instanceMatrix; m.multiplyMatrices(T, f.from[n] ?? f.from[0]).toArray(at.array, i * 16); at.addUpdateRange(i * 16, 16); at.needsUpdate = true; }); if (f.t >= 1) { this.falling.splice(k, 1); this.dirty = true; }
    }
    this.forest?.sync();
  }
  private fallM = new THREE.Matrix4(); private fallT = new THREE.Matrix4(); private fallA = new THREE.Vector3();

  private posts: { im: THREE.InstancedMesh; at: Float32Array }[] = []; private sortX = NaN; private sortY = NaN; private wasNight = false; private postX = NaN; private postY = NaN;
  private post(g: THREE.BufferGeometry, l: number[][]) { const im = new THREE.InstancedMesh(g, unseen, 80); im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = true; im.matrixAutoUpdate = false; const at = new Float32Array(l.length * 16); l.forEach((m, i) => at.set(m, i * 16)); this.posts.push({ im, at }); this.group.add(im); }
  private stand(x: number, y: number) {
    if (Math.hypot(x - this.postX, y - this.postY) < 6) return; this.postX = x; this.postY = y;
    for (const { im, at } of this.posts) { let n = 0; for (let i = 0; i < at.length && n < 80; i += 16) { const dx = at[i + 12] - x, dz = at[i + 14] + y; if (dx * dx + dz * dz < (at[i + 10] ** 2 + at[i + 8] ** 2 > 9 ? 3600 : 900)) im.instanceMatrix.array.set(at.subarray(i, i + 16), n++ * 16); } im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; }
  }
  private props: [THREE.Mesh, number][] = []; private later: { x: number; y: number; r: number; make: () => void }[] = [];
  /** Lighthouses, cranes and the like. */ private marks: THREE.Mesh[] = [];
  private seenMat = new Set<THREE.Material>();
  private prop(m: THREE.Mesh, range: number) { const mt = m.material as THREE.Material, im = m as THREE.InstancedMesh; if (!this.frames && !this.seenMat.has(mt)) { this.seenMat.add(mt); this.warm(mt, !!im.isInstancedMesh, !!im.instanceColor); } m.matrixAutoUpdate = false; if (!(m as THREE.InstancedMesh).boundingSphere && !m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); this.props.push([m, range * (light() ? 0.5 : this.q < 1 ? 0.75 : 1)]); this.group.add(m); }

  private warming: THREE.Mesh[] = []; private frames = 0;
  /** Draws nothing for the first frames, so a shader that is first needed later is already compiled and the game doesn't hitch. */
  private warm(m: THREE.Material, instanced: boolean, tinted = false) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9).fill(0.5), 3)); const q = instanced ? new THREE.InstancedMesh(g, m, 1) : new THREE.Mesh(g, m); if (tinted) (q as THREE.InstancedMesh).instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); q.frustumCulled = false; this.warming.push(q); this.group.add(q); }

  /** Sea walls, promenade lamps and boulders. */
  private shoreline(w: World, edges: Edge[], R: () => number, low: boolean, city: City | null) {
    const walls = seaWalls(w, edges); this.warm(walls.mat, false); for (const c of walls.cells) this.later.push({ x: c.x, y: c.y, r: (low ? 2200 : 4200) + 1060, make: () => { const m = c.make(); if (m) this.prop(m, low ? 2200 : 4200); } });
    const rg = new THREE.IcosahedronGeometry(1, 1); { const p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.86 + 0.26 * Math.sin(x * 4.1 + y * 2.3) * Math.cos(z * 3.7 + x) + 0.1 * Math.sin(y * 7 + z * 5); p.setXYZ(i, x * k, Math.max(-0.7, Math.min(0.72, y * k)), z * k); } rg.computeVertexNormals(); }
    const rm = boulderMaterial();
    for (const c of boulders(w, edges, R, low ? 0.4 : 1)) this.later.push({ x: c.x, y: c.y, r: (low ? 500 : 1100) + 640, make: () => { const a = c.make(); if (!a.length) return; const im = new THREE.InstancedMesh(rg, rm, a.length / 16); (im.instanceMatrix.array as Float32Array).set(a); this.prop(bounded(im), low ? 500 : 1100); } });
    this.warm(rm, true);
    // Lamp posts and lights along the promenade.
    const palms: number[] = [], posts: number[] = [], lights: number[] = []; for (const g of edges) { if (g.kind !== 2) continue; const l = Math.hypot(g.bx - g.ax, g.by - g.ay), n = Math.ceil(g.s / 28) * 28; if (n >= g.s + l) continue; const u = (n - g.s) / l, x = g.ax + (g.bx - g.ax) * u + g.anx * 1.6, y = g.ay + (g.by - g.ay) * u + g.any * 1.6; if (w.structDist(x, y, 6) < 2) continue; if (this.palmy && R() < 0.5) { const s = 9 + R() * 5, a = R() * 6.28, ca = Math.cos(a) * s, sa = Math.sin(a) * s, px = x + g.anx * 5.4, py = y + g.any * 5.4; palms.push(ca, 0, -sa, 0, 0, s, 0, 0, sa, 0, ca, 0, px, Math.max(WALL, w.height(px, py)), -py, 1); } posts.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, WALL, -y, 1); lights.push(x, WALL + 4.6, -y); }
    // Waterfront roads bring their own lamps and a median of palms.
    const st = streets(w, city); for (const m of st.meshes) this.prop(m, 3200); const put = (to: number[], [x, y, z]: number[], s = 1, a = 0) => to.push(Math.cos(a) * s, 0, -Math.sin(a) * s, 0, 0, s, 0, 0, Math.sin(a) * s, 0, Math.cos(a) * s, 0, x, y, z, 1);
    for (let i = 0; i < st.lamps.length; i += 3) { const p = st.lamps.slice(i, i + 3); put(posts, p, 1.6); lights.push(p[0], p[1] + 7.4, p[2]); } for (let i = 0; i < st.palms.length; i += 3) put(palms, st.palms.slice(i, i + 3), 11 + R() * 4, R() * 6.28);
    const iron = air(new THREE.MeshStandardMaterial({ color: 0x1d2a27, roughness: 0.5, metalness: 0.4 }), 'plain'), K = new Kit(); if (light()) K.add(iron, at(cyl(0.07, 0.11, 4.8, 4), 0, 2.4)); else K.add(iron, at(cyl(0.05, 0.09, 4.4, 6), 0, 2.2), at(cyl(0.14, 0.18, 0.5, 6), 0, 0.25), at(cyl(0.2, 0.1, 0.42, 8), 0, 4.6)); const pg = (K.build(false).children[0] as THREE.Mesh).geometry, cells = new Map<string, number[]>();
    const spread = (g: THREE.BufferGeometry, m: THREE.Material, src: number[], range: number) => { cells.clear(); for (let i = 0; i < src.length; i += 16) { const k = `${Math.floor(src[i + 12] / 1100)},${Math.floor(src[i + 14] / 1100)}`; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(...src.slice(i, i + 16), i / 16); } for (const b of cells.values()) { const a = b.filter((_, i) => i % 17 < 16); const im = new THREE.InstancedMesh(g, m, a.length / 16); (im.instanceMatrix.array as Float32Array).set(a); for (let i = 0; i < a.length / 16; i++) { const o = i * 16, h = a[o + 5] * (src === palms ? 1 : 4.7); this.plantStem({ x: a[o + 12], y: -a[o + 14], base: a[o + 13], r: src === palms ? h * 0.028 : 0.18, h, what: src === palms ? 'a palm' : 'a lamp post', fell: null, parts: () => [[im, i]], ...(src !== palms && { light: (n = b[i * 17 + 16]) => [this.lampLights!, n] as [THREE.BufferAttribute, number] }) }); } if (src === palms) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(a.length / 16 * 3).map((_, i) => [0.055, 0.082, 0.024][i % 3] * (0.8 + R() * 0.5)), 3); this.prop(bounded(im), range); if (src === palms) this.solid.push(im); } };
    spread(pg, iron, posts, 900); spread(next() ? palm(light() ? 0 : 1) : palmTree(), next() ? leafyMaterial() : treeMaterial(false, low), palms, 1600);
    const lit = this.points(lights, () => 0.5 + R() * 0.45); this.lampLights = lit.geometry.attributes.position as THREE.BufferAttribute; this.group.add(lit);
  }

  private under = false;
  /** Lets her shadow fall on open ground and on the great bridges, which costs nothing until she can drive on them. */
  shaded(on: boolean) { if (on === this.under) return; this.under = on; for (const g of [this.terrain.group, this.bridges]) g.traverse((o) => { if (o instanceof THREE.Mesh) o.receiveShadow = on; }); }
  private bridge(w: World, br: Bridge, road: number[], R: () => number) {
    const harp = br.k === 'harp', d = br.deck, tint = br.tint ?? 0x9aa3a8, top = br.towers.length ? Math.max(...br.towers.map((t) => t[2])) : Math.max(60, ...d.map((p) => p[2]));
    const mat = air(new THREE.MeshStandardMaterial({ color: tint, roughness: 0.55, metalness: 0.1 }), `br${harp}-${Math.round(top)}`, (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.9, 0.78) * uNight * (0.08 + 0.42 * smoothstep(${(top + 10).toFixed(1)}, 60.0, vWp.y) * smoothstep(36.0, 70.0, vWp.y));`); }), asphalt = air(new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.9 }), 'plain'), stone = air(new THREE.MeshStandardMaterial({ color: 0x8f8b82, roughness: 0.95 }), 'plain'), K = new Kit(), V = (x: number, y: number, h: number) => new THREE.Vector3(x, h, -y);
    // Thousands of struts, so their triangles are written straight into one buffer per material.
    const soup = new Map<THREE.Material, { p: number[]; n: number[] }>(), into = (m: THREE.Material) => { let q = soup.get(m); if (!q) soup.set(m, (q = { p: [], n: [] })); return q; };
    const frame = (a: THREE.Vector3, b: THREE.Vector3) => { const l = a.distanceTo(b) || 1, zx = (b.x - a.x) / l, zy = (b.y - a.y) / l, zz = (b.z - a.z) / l, up = Math.abs(zy) > 0.95; let xx = up ? 0 : zz, xy = up ? -zz : 0, xz = up ? zy : -zx; const k = Math.hypot(xx, xy, xz) || 1; xx /= k; xy /= k; xz /= k; return [xx, xy, xz, zy * xz - zz * xy, zz * xx - zx * xz, zx * xy - zy * xx, zx, zy, zz]; };
    const bar = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, w2 = w) => {
      const { p, n } = into(m), F = frame(a, b), c = (s: number, t: number, e: number) => { const o = e ? b : a, X = (s * (e ? w2 : w)) / 2, Y = (t * h) / 2; p.push(o.x + F[0] * X + F[3] * Y, o.y + F[1] * X + F[4] * Y, o.z + F[2] * X + F[5] * Y); }, quad = (A: number[], B: number[], C: number[], D: number[], nx: number, ny: number, nz: number) => { for (const v of [A, B, C, A, C, D]) { c(v[0], v[1], v[2]); n.push(nx, ny, nz); } };
      quad([1, -1, 1], [1, -1, 0], [1, 1, 0], [1, 1, 1], F[0], F[1], F[2]); quad([-1, -1, 0], [-1, -1, 1], [-1, 1, 1], [-1, 1, 0], -F[0], -F[1], -F[2]); quad([-1, 1, 1], [1, 1, 1], [1, 1, 0], [-1, 1, 0], F[3], F[4], F[5]); quad([-1, -1, 0], [1, -1, 0], [1, -1, 1], [-1, -1, 1], -F[3], -F[4], -F[5]); quad([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], F[6], F[7], F[8]); quad([1, -1, 0], [-1, -1, 0], [-1, 1, 0], [1, 1, 0], -F[6], -F[7], -F[8]); };
    const rod = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number, k = 6) => { const { p, n } = into(m), F = frame(a, b), N = Array.from({ length: k + 1 }, (_, i) => { const c = Math.cos((i / k) * 2 * Math.PI), s = Math.sin((i / k) * 2 * Math.PI); return [F[0] * c + F[3] * s, F[1] * c + F[4] * s, F[2] * c + F[5] * s]; }), v = (o: THREE.Vector3, q: number[]) => { p.push(o.x + q[0] * r, o.y + q[1] * r, o.z + q[2] * r); n.push(q[0], q[1], q[2]); }; for (let i = 0; i < k; i++) { const A = N[i], B = N[i + 1]; v(a, A); v(a, B); v(b, B); v(a, A); v(b, B); v(b, A); } };
    // Resample the deck evenly, so everything that hangs from it or stands on it is spaced alike.
    const { p: dp, wide } = shoulders(br), dk = Array.from({ length: dp.length / 3 }, (_, i) => dp.slice(3 * i, 3 * i + 3)), S: [number, number, number, number, number, number][] = []; let L = 0; for (let i = 1; i < dk.length; i++) { const a = dk[i - 1], b = dk[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 15)), tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l; for (let k = i === 1 ? 0 : 1; k <= n; k++) S.push([a[0] + tx * l * (k / n), a[1] + ty * l * (k / n), a[2] + (b[2] - a[2]) * (k / n), tx, ty, wide(L + l * (k / n))]); L += l; }
    const o = br.w / 2, off = (p: typeof S[0], s: number, h: number) => V(p[0] + p[4] * s, p[1] - p[3] * s, p[2] + h), lampL: number[] = [], poles: [THREE.Vector3, number][] = [], nearest = (x: number, y: number) => { let b = S[0], m = 1e9; for (const p of S) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < m) { m = q; b = p; } } return b; }, line: number[] = [];
    const { p: rp, off: open } = opened(w, { n: br.n, w: br.w, p: dp }, wide), gap = (x: number, y: number, s: number) => { for (let i = 0; i + 1 < open.length; i++) if ((open[i] | open[i + 1]) & (s < 0 ? 1 : 2)) { const ax = rp[3 * i], ay = rp[3 * i + 1], dx = rp[3 * i + 3] - ax, dy = rp[3 * i + 4] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < 1) return true; } return false; };
    for (let i = 0, along = 0; i + 1 < open.length; i++) { const l = Math.hypot(rp[3 * i + 3] - rp[3 * i], rp[3 * i + 4] - rp[3 * i + 1]) || 1, wa = wide(along), wb = wide((along += l)), at0 = (k: number): typeof S[0] => [rp[3 * k], rp[3 * k + 1], rp[3 * k + 2], (rp[3 * i + 3] - rp[3 * i]) / l, (rp[3 * i + 4] - rp[3 * i + 1]) / l, 0]; for (const s of [1, -1]) if (!((open[i] | open[i + 1]) & (s < 0 ? 1 : 2))) bar(mat, off(at0(i), s * wa, 0.6), off(at0(i + 1), s * wb, 0.6), 0.4, 1.3); }
    // The deck: a slim box, deeper in the middle, with a rail and a lamp now and then. The piers under it are the map's own structures.
    for (let i = 1; i < S.length; i++) { const a = S[i - 1], b = S[i]; bar(asphalt, off(a, 0, 0), off(b, 0, 0), a[5] * 2, 0.9, b[5] * 2); bar(mat, off(a, 0, -1.6), off(b, 0, -1.6), a[5] * 1.88, 2.4, b[5] * 1.88); bar(mat, off(a, 0, -3.6), off(b, 0, -3.6), a[5], 2, b[5]); for (const s of [a[5], -a[5]]) { if (i % 3 === 0 && !gap(a[0], a[1], s)) { poles.push([off(a, s * 0.95, 0.45), lampL.length / 3]); lampL.push(...off(a, s * 0.95, 9).toArray()); } } }
    // Where the road turns off right at the end of the bridge, a wedge of tarmac fills the outside of the corner.
    for (const [e, sign] of [[S[0], -1], [S[S.length - 1], 1]] as const) for (const r of w.meta.roads ?? []) {
      if (r.own || !r.h) continue; const n = r.h.length - 1, k = Math.hypot(r.p[0] - e[0], r.p[1] - e[1]) < 2 ? 1 : Math.hypot(r.p[2 * n] - e[0], r.p[2 * n + 1] - e[1]) < 2 ? n - 1 : -1; if (k < 0) continue;
      const a0 = Math.atan2(e[4] * sign, e[3] * sign), a1 = Math.atan2(r.p[2 * k + 1] - e[1], r.p[2 * k] - e[0]), turn = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); if (Math.abs(turn) < 0.15 || Math.abs(turn) > 2) continue;
      const out = -Math.sign(turn) * (Math.PI / 2), { p, n: up } = into(asphalt), rim = (t: number, h: number) => V(e[0] + Math.cos(a0 + out + turn * t) * e[5], e[1] + Math.sin(a0 + out + turn * t) * e[5], e[2] + h), mid = V(e[0], e[1], e[2] + 0.38), tri = (A: THREE.Vector3, B: THREE.Vector3, C: THREE.Vector3) => { const q = B.clone().sub(A).cross(C.clone().sub(A)).normalize(); for (const v of [A, B, C]) { p.push(v.x, v.y, v.z); up.push(q.x, q.y, q.z); } };
      for (let i = 0; i < 6; i++) { let t0 = i / 6, t1 = (i + 1) / 6; if (turn < 0) [t0, t1] = [t1, t0]; const A = rim(t0, 0.38), B = rim(t1, 0.38), C = rim(t0, -2.8), D = rim(t1, -2.8); tri(mid, A, B); tri(A, C, B); tri(B, C, D); }
    }
    for (const s of [1, -1]) for (let k = 0; k < Math.min(90, L / 34); k++) { const i = Math.floor(R() * (d.length - 1)), a = d[i], b = d[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, q = s * (2.5 + Math.floor(R() * 3) * 3.4), A = [a[0] + ty * q, a[2] + 1.6, -(a[1] - tx * q)], B = [b[0] + ty * q, b[2] + 1.6, -(b[1] - tx * q)]; road.push(...(s > 0 ? [...A, ...B] : [...B, ...A]), R(), (21 + R() * 6) / l); }
    for (const [x, y, h] of br.towers) {
      const p = nearest(x, y), [, , dk, tx, ty] = p, at2 = (s: number, z: number) => V(x + ty * s, y - tx * s, z), foot = 0;
      { const g = new THREE.CylinderGeometry(1, 1.08, 9, 26); g.scale(o + 13, 1, 14); g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(tx, ty)).setPosition(x, 2.5, -y)); K.add(stone, g); }
      if (harp) { // two legs that lean together over the road and run up as one mast, with the stays fanned out from it
        const join = dk + (h - dk) * 0.42; for (const s of [1, -1]) { bar(mat, at2(s * (o + 3.5), foot), at2(s * (o + 3), dk), 5, 6.4); bar(mat, at2(s * (o + 3), dk - 1), at2(s * 1.6, join), 4.4, 5.8); } bar(mat, at2(o + 3, dk - 6), at2(-o - 3, dk - 6), 4.6, 4); bar(mat, at2(0, join - 4), at2(0, h), 5.4, 5); bar(mat, at2(0, h), at2(0, h + 7), 1, 1); lampL.push(...at2(0, h + 7).toArray());
        for (const e of [1, -1]) for (let k = 1; k <= 13; k++) { const r = 26 + k * 22.5, q = nearest(x + tx * r * e, y + ty * r * e); if (Math.hypot(q[0] - x, q[1] - y) < r * 0.8) continue; for (const s of [1, -1]) { const a = at2(s * 1.4, h - 4 - (13 - k) * 3.6), b = off(q, s * o * 0.92, 0.6); rod(mat, a, b, 0.17, 4); } }
      } else { // tapered legs drawn together at the top, joined by arches
        const w = o + 3, lean = (z: number) => w * (1 - 0.26 * Math.max(0, (z - dk) / (h - dk))), arch = (z: number, rise: number, t: number) => { let pr: THREE.Vector3 | null = null; for (let i = 0; i <= 10; i++) { const u = i / 5 - 1, q = at2(u * lean(z), z + rise * (1 - u * u)); if (pr) bar(mat, pr, q, 5.4, t); pr = q; } };
        for (const s of [1, -1]) { bar(mat, at2(s * w, foot), at2(s * w, dk), 8.6, 9.6); for (let i = 0; i < 6; i++) { const a = dk + ((h - dk) * i) / 6, b = dk + ((h - dk) * (i + 1)) / 6, t = 8 - i * 0.6; bar(mat, at2(s * lean(a), a), at2(s * lean(b), b + 0.3), t * 0.92, t); } K.add(mat, at(new THREE.SphereGeometry(3.4, 14, 9), ...at2(s * lean(h), h + 0.6).toArray())); lampL.push(...at2(s * lean(h), h + 5).toArray()); }
        bar(mat, at2(w, dk - 7), at2(-w, dk - 7), 7, 6); arch(dk + (h - dk) * 0.36, 9, 5); arch(dk + (h - dk) * 0.68, 7.5, 4.4); arch(h - 7, 6, 4.6);
      }
    }
    // Swept cables from shore to shore, and the hangers under them.
    if (!harp) { const pts: number[][] = [d[0], ...br.towers, d.at(-1)!]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, mid = i > 1 && i < pts.length - 1, n = Math.max(12, Math.round(l / 15)), sag = mid ? (a[2] + b[2]) / 2 - nearest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)[2] - 5 : l * 0.02, tie = (k: 0 | 1) => ((k ? i < pts.length - 1 : i > 1) ? (o + 3) * 0.74 : o); for (const s of [1, -1]) { let pr: THREE.Vector3 | null = null; for (let k = 0; k <= n; k++) { const u = k / n, q = tie(0) + (tie(1) - tie(0)) * u + (o + 0.6 - tie(0) + (tie(0) - tie(1)) * u) * Math.min(1, 4 * u * (1 - u)), x = a[0] + (b[0] - a[0]) * u + ty * q * s, y = a[1] + (b[1] - a[1]) * u - tx * q * s, h = a[2] + (b[2] - a[2]) * u - sag * 4 * u * (1 - u), p = V(x, y, h), dk = nearest(x, y)[2]; if (pr) rod(mat, pr, p, 0.6, 7); pr = p; if (h > dk + 2) line.push(p.x, p.y, p.z, p.x, dk, p.z); } } } }
    for (const [m, q] of soup) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); K.add(m, g); } this.bridges.add(K.build(false)); const lit = this.points(lampL, () => 0.8); this.bridges.add(lit);
    if (poles.length) { const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 8.55, 4).translate(0, 4.275, 0), mat, poles.length), M = new THREE.Matrix4(); poles.forEach(([v, n], i) => { im.setMatrixAt(i, M.makeTranslation(v.x, v.y, v.z)); this.plantStem({ x: v.x, y: -v.z, base: v.y, r: 0.16, h: 8.55, what: 'a lamp post', fell: null, parts: () => [[im, i]], light: () => [lit.geometry.attributes.position as THREE.BufferAttribute, n] }); }); this.bridges.add(bounded(im)); }
    if (line.length) {
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
      const lm = air(new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.6 }), 'line', (g) => {
        // Keep shared fog/haze from air(), and fade thin hanger lines with distance so they don't alias into a solid wall.
        g.vertexShader = g.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAway;').replace('#include <project_vertex>', '#include <project_vertex>\nvAway = -mvPosition.z;');
        g.fragmentShader = g.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAway;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.8 * uNight; diffuseColor.a *= clamp(420.0 / max(vAway, 1.0), 0.05, 1.0);');
      });
      this.bridges.add(new THREE.LineSegments(lg, lm));
    }
  }

  update(x: number, y: number, budget: number, px: number, bx = x, by = y) {
    this.stand(bx, by); this.terrain.update(x, y, budget, 15_000); this.lamps.uniforms.uPx.value = px; const night = U.uNight.value > 0.02;
    if (++this.frames === 3) {
      for (const m of this.warming.splice(0)) { this.group.remove(m); if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); m.geometry.dispose(); }
      this.dirty = true;
    }
    for (let i = 0, n = budget; i < this.later.length && n > 0; i++) { const l = this.later[i]; if (Math.hypot(l.x - x, l.y - y) < l.r) { l.make(); this.later.splice(i--, 1); n -= 4; this.dirty = true; } }
    this.forest?.update(x, y);
    // What is in range only changes as she gets about, so it is gone through every few metres and not with every picture.
    if (this.frames > 4 && !this.dirty && night === this.wasNight && Math.hypot(x - this.sortX, y - this.sortY) < 8) return; this.sortX = x; this.sortY = y; this.wasNight = night;
    for (const [m, r] of this.props) { const s = (m as THREE.InstancedMesh).boundingSphere ?? m.geometry.boundingSphere!; m.visible = Math.hypot(s.center.x - x, -s.center.z - y) - s.radius < r; }
    for (const m of this.marks) { const s = m.geometry.boundingSphere!; m.visible = Math.hypot(s.center.x - x, -s.center.z - y) - s.radius < (light() ? 5000 : 9000); }
    for (const c of this.cells) {
      const d = Math.max(0, Math.hypot(c.x - x, c.y - y) - c.r), f = clamp(1.25 - d / (light() ? 1700 : this.q < 1 ? 2900 : 6700), 0.1, 1) * (d > (light() ? this.homes : this.homes * Math.max(0.6, this.q)) ? 0 : 1);
      const near = 1 + d * 1e-4; /* nearest first, for the same reason */ if (c.inst) { c.inst.renderOrder = near; c.inst.visible = f > 0; c.inst.count = Math.ceil(c.n * f); c.inst.layers.set(d > 3800 ? FAR : 0); } for (const e of c.extra) { e.visible = d < this.towers; e.layers?.set(d > 3800 ? FAR : 0); }
      if (c.trees) { const g = clamp(1.2 - d / (3000 * this.q + 600), 0, 1), close = d < 380 * this.q + (light() ? 100 : 60); if (close && c.plant) { c.plant(); c.plant = null; this.dirty = true; } for (const m of c.near) m.visible = close; c.trees.renderOrder = 10 + near; c.trees.visible = (!close || !!this.forest) && g > 0.03 && d < 6500; c.trees.count = Math.ceil(c.nt * Math.max(0.12, g)); c.trees.layers.set(d > 2600 ? FAR : 0); c.far = d > (this.q < 1 ? 700 : 1300); if (!this.forest) c.trees.geometry = c.far ? this.speck : this.crown; } if (c.pts) c.pts.visible = night && d < 14_000;
    }
  }
}
/** For things that are only there to throw a shadow. */
const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
/** A bounding sphere from the instance positions alone, which is far quicker than three's own. */
function bounded(im: THREE.InstancedMesh, pad = 12): THREE.InstancedMesh { const a = im.instanceMatrix.array, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 12; i < a.length; i += 16) for (let k = 0; k < 3; k++) { const v = a[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } im.boundingSphere = new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + pad); im.matrixAutoUpdate = false; return im; }
const QUAY = 2.1;
/** Sets the look of the place before anything is drawn: its colours, and its fog bank if it has one. */
export function setLook(w: World) { U.uLook.value = w.meta.look === 'tropic' ? 1 : 0; const f = w.meta.fogbank; U.uFog.value = f ? 1 : 0; if (f) U.uBank.value.set(...f); }
/** Pale concrete, streaked and stained near the water. */
function concrete() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'concrete', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float cn = texture2D(uNoise, vec2((vWp.x + vWp.z) / 5.0, vWp.y / 21.0)).g, cm = texture2D(uNoise, vWp.xz / 53.0).r; diffuseColor.rgb = mix(vec3(0.44, 0.43, 0.40), vec3(0.60, 0.585, 0.55), cm) * (0.72 + 0.45 * cn); diffuseColor.rgb = mix(vec3(0.060, 0.075, 0.050), diffuseColor.rgb, smoothstep(0.2, 1.3, vWp.y + (cn - 0.5) * 0.8));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uNight * diffuseColor.rgb * vec3(1.0, 0.70, 0.42) * 0.10;'); });
}
export function boulderMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'boulder', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float bn = texture2D(uNoise, vWp.xz * 0.21 + vWp.y * 0.13).g, bm = texture2D(uNoise, vWp.xz * 0.013).r; diffuseColor.rgb = mix(vec3(0.13, 0.115, 0.098), vec3(0.32, 0.285, 0.235), bm * 0.7 + bn * 0.4) * (0.55 + 0.8 * bn); diffuseColor.rgb = mix(vec3(0.035, 0.042, 0.026), diffuseColor.rgb, smoothstep(0.15, 0.95, vWp.y + bn * 0.6 - 0.3));'); });
}
export function pierMaterial() {
  const real = next();
  return air(new THREE.MeshStandardMaterial({ roughness: 0.92 }), real ? 'pier-planks' : 'pier', (s) => { Object.assign(s.uniforms, uLand); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFn = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uPhoto; uniform vec2 uSize; varying vec3 vFn;').replace('#include <map_fragment>', `
      vec2 gp = vec2(vWp.x, -vWp.z); vec3 fn = normalize(vFn); float up = step(0.6, abs(fn.y)); vec3 ph = texture2D(uPhoto, vec2(gp.x / (2.0 * uSize.x) + 0.5, 0.5 - gp.y / (2.0 * uSize.y))).rgb; float n = texture2D(uNoise, gp / 9.0).g, pl = smoothstep(0.05, 0.12, abs(fract((gp.x + gp.y) * 1.4) - 0.5)); 
      float pd = length(vWp - cameraPosition), dn = exp(-pd / 80.0), wd = texture2D(uNoise, vec2((gp.x + gp.y) * 0.9, (gp.x - gp.y) * 0.045)).g; vec3 deck = mix(vec3(0.42, 0.355, 0.285) * (0.7 + 0.6 * wd), ph * vec3(1.05, 0.98, 0.9), 0.38) * (0.8 + 0.4 * n) * mix(1.0, 0.62 + 0.38 * pl, dn); float along = dot(gp, normalize(vec2(-fn.x, fn.z) + 1e-4).yx); float pile = smoothstep(0.35, 0.25, abs(fract(along / 3.0) - 0.5)); vec3 sideC = mix(vec3(0.05, 0.046, 0.042), vec3(0.20, 0.165, 0.13), max(pile * 0.7, step(1.35, vWp.y))) * (0.7 + 0.6 * n) * mix(1.0, 0.7 + 0.3 * smoothstep(0.03, 0.1, abs(fract(vWp.y * 2.6) - 0.5)), dn); sideC = mix(vec3(0.045, 0.055, 0.04), sideC, smoothstep(0.1, 1.2, vWp.y)); diffuseColor.rgb = mix(sideC, deck, up);`); if (real) { s.vertexShader = s.vertexShader.replace('varying vec3 vFn;', 'attribute vec2 aD; varying vec3 vFn; varying vec2 vD;').replace('vFn = normal;', 'vFn = normal; vD = aD;'); s.fragmentShader = s.fragmentShader.replace('varying vec3 vFn;', 'varying vec3 vFn; varying vec2 vD;'); wear(s as never, 'planks', { at: 'vec2(dot(gp, vD), dot(gp, vec2(-vD.y, vD.x)))', where: 'up' }); } });
}
