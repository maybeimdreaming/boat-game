// Flamingo Coast roadside lot dressing (C-04b, behind ?look=next on Balanced & Full; untouched on Light):
// Fills empty roadside lawns with pastel Art Deco motels/pavilions, clipped tropical hibiscus & bougainvillea
// hedges, Florida coral-stone garden walls & white stucco patio decks, and striped resort umbrellas in just
// 4 lazily populated InstancedMesh draw calls.
import { lotsOf } from './lots.ts';
import { turfed } from './turf.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EDGE, PAVED, chance } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import { ROOM, findsOf } from '../../sim/finds.ts';
import type { World } from '../../sim/world.ts';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { dress } from './surfaces.ts';
import { leafyMaterial } from './forest.ts';
import { hedgeShape } from './hedges.ts';

/** Spatial patch size in metres for lazy street-side lot population. */
const CELL = 240;
/** Minimum camera move in metres before repacking visible instances. */
const MOVE_STEP = 14;
/** Maximum cached 240 m patches kept in memory. */
const MAX_CELLS = 48;

/** Authentic Miami Art Deco pastel stucco palette (sRGB hex converted to linear RGB). */
const PASTELS = ['#f29ca3', '#8ed6c6', '#f4dc8c', '#f3ede0', '#8ecae6'].map((h) => new THREE.Color(h));
/** Tropical hibiscus & bougainvillea blossom hues. */
const BLOSSOMS = ['#ec3686', '#ff5b49', '#d82d9b', '#ff738f', '#f7b236'].map((h) => new THREE.Color(h));
/** What a hedge made of leaves is tinted with, for each of the blossoms: most are simply green, one in five is bougainvillea. */
const HEDGE_LEAF = [[0.066, 0.105, 0.026], [0.052, 0.094, 0.030], [0.150, 0.034, 0.068], [0.076, 0.108, 0.024], [0.060, 0.098, 0.032]].map(([r, g, b]) => new THREE.Color(r, g, b));
/** Warm Florida coral-stone / stucco patio variations. */
const STONES = ['#f4efe6', '#efe5d4', '#f7f3eb', '#eadcc7'].map((h) => new THREE.Color(h));
/** Resort umbrella stripe hues (alternated with crisp white). */
const STRIPES = ['#1ec6c8', '#f26b6b', '#f6c744', '#ee6e9e', '#32b698'].map((h) => new THREE.Color(h));

type RGB = readonly [number, number, number];
const rgb = (hex: string): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

const TRIM_WHITE = rgb('#f7f4ec');
const PLINTH_STONE = rgb('#e5dccb');
const TINTED_GLASS = rgb('#1b4958');
const NEON_BASE = rgb('#fff3e4');
const CORAL_WALL = rgb('#dccbb0');
const PATIO_WHITE = rgb('#f5f1e8');
const POLE_SILVER = rgb('#d9dfe2');

/** Active only on Flamingo Coast when ?look=next is enabled and graphics level is not Light. */
export const hasFlamingoStreets = (w: World): boolean => w.meta.id === 'flamingo' && next() && !light();

/** Counts triangles in a BufferGeometry (indexed or non-indexed). */
export function geometryTris(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.attributes.position.count) / 3;
}

/** Builds a non-indexed box with constant vertex color and part tag, optionally omitting the hidden bottom face. */
function makeSlab(
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number,
  col: RGB,
  partId: number,
  skipBottom = true,
): THREE.BufferGeometry {
  const hx = w * 0.5;
  const hy = h * 0.5;
  const hz = d * 0.5;
  const faces: { n: RGB; p: [number, number, number][] }[] = [
    // +Z front
    { n: [0, 0, 1], p: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    // -Z back
    { n: [0, 0, -1], p: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    // +X right
    { n: [1, 0, 0], p: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    // -X left
    { n: [-1, 0, 0], p: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    // +Y top
    { n: [0, 1, 0], p: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
  ];
  if (!skipBottom) {
    faces.push({ n: [0, -1, 0], p: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] });
  }
  const verts = faces.length * 6;
  const pos = new Float32Array(verts * 3);
  const nor = new Float32Array(verts * 3);
  const clr = new Float32Array(verts * 3);
  const prt = new Float32Array(verts);
  let o = 0;
  let k = 0;
  for (const f of faces) {
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) {
      pos[o] = f.p[i][0] + cx;
      pos[o + 1] = f.p[i][1] + cy;
      pos[o + 2] = f.p[i][2] + cz;
      nor[o] = f.n[0];
      nor[o + 1] = f.n[1];
      nor[o + 2] = f.n[2];
      clr[o] = col[0];
      clr[o + 1] = col[1];
      clr[o + 2] = col[2];
      prt[k++] = partId;
      o += 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(clr, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(prt, 1));
  return g;
}

/** Builds a 2-triangle outward-facing architectural panel (for recessed windows & neon bands). */
function makePanel(
  w: number,
  h: number,
  cx: number,
  cy: number,
  cz: number,
  facing: '+z' | '-z' | '+x' | '-x',
  col: RGB,
  partId: number,
): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  let n: RGB;
  let p: [number, number, number][];
  if (facing === '+z') {
    n = [0, 0, 1];
    p = [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]];
  } else if (facing === '-z') {
    n = [0, 0, -1];
    p = [[hw, -hh, 0], [-hw, -hh, 0], [-hw, hh, 0], [hw, hh, 0]];
  } else if (facing === '+x') {
    n = [1, 0, 0];
    p = [[0, -hh, hw], [0, -hh, -hw], [0, hh, -hw], [0, hh, hw]];
  } else {
    n = [-1, 0, 0];
    p = [[0, -hh, -hw], [0, -hh, hw], [0, hh, hw], [0, hh, -hw]];
  }
  const pos = new Float32Array(18);
  const nor = new Float32Array(18);
  const clr = new Float32Array(18);
  const prt = new Float32Array(6).fill(partId);
  let o = 0;
  for (const i of [0, 1, 2, 0, 2, 3]) {
    pos[o] = p[i][0] + cx;
    pos[o + 1] = p[i][1] + cy;
    pos[o + 2] = p[i][2] + cz;
    nor[o] = n[0];
    nor[o + 1] = n[1];
    nor[o + 2] = n[2];
    clr[o] = col[0];
    clr[o + 1] = col[1];
    clr[o + 2] = col[2];
    o += 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(clr, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(prt, 1));
  return g;
}

/**
 * Pastel Art Deco roadside pavilion / motel cabana (~6.5 x 4.2 x 4.0 m, 168 tris):
 * stepped parapet cornice, eyebrow sunshades, recessed tinted windows, corner pilasters,
 * pastel stucco body (instance-colored with vertical stucco stripes), and night neon accent strips.
 */
export function pavilionGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Sunk limestone plinth so nothing ever floats on coastal slopes
    makeSlab(6.72, 0.72, 4.44, 0, -0.09, 0, PLINTH_STONE, 1, true),
    // Main pastel stucco body (tinted by instanceColor + shader vertical stripes)
    makeSlab(6.40, 3.64, 4.10, 0, 2.09, 0, [1, 1, 1], 0, true),
    // Stepped Art Deco parapet cornice & central crest
    makeSlab(6.68, 0.26, 4.34, 0, 4.02, 0, TRIM_WHITE, 1, false),
    makeSlab(3.36, 0.36, 4.18, 0, 4.33, 0, [1, 1, 1], 0, true),
    makeSlab(1.92, 0.20, 4.24, 0, 4.60, 0, TRIM_WHITE, 1, true),
    // Four vertical Art Deco corner pilasters
    makeSlab(0.38, 3.70, 0.38, -3.16, 2.09, 2.00, TRIM_WHITE, 1, true),
    makeSlab(0.38, 3.70, 0.38, 3.16, 2.09, 2.00, TRIM_WHITE, 1, true),
    makeSlab(0.38, 3.70, 0.38, -3.16, 2.09, -2.00, TRIM_WHITE, 1, true),
    makeSlab(0.38, 3.70, 0.38, 3.16, 2.09, -2.00, TRIM_WHITE, 1, true),
    // Signature horizontal Art Deco eyebrow sunshades (front + upper speedline + sides)
    makeSlab(6.78, 0.16, 0.92, 0, 2.86, 2.40, TRIM_WHITE, 1, false),
    makeSlab(6.68, 0.09, 0.38, 0, 3.44, 2.18, TRIM_WHITE, 1, false),
    makeSlab(0.60, 0.14, 2.85, -3.42, 2.86, 0, TRIM_WHITE, 1, false),
    makeSlab(0.60, 0.14, 2.85, 3.42, 2.86, 0, TRIM_WHITE, 1, false),
    // Recessed tinted windows & glazed cabana entrance
    makePanel(1.58, 1.32, -1.86, 1.92, 2.075, '+z', TINTED_GLASS, 2),
    makePanel(1.58, 1.32, 1.86, 1.92, 2.075, '+z', TINTED_GLASS, 2),
    makePanel(1.12, 2.18, 0, 1.38, 2.075, '+z', TINTED_GLASS, 2),
    makePanel(1.76, 1.28, -3.225, 1.92, 0, '-x', TINTED_GLASS, 2),
    makePanel(1.76, 1.28, 3.225, 1.92, 0, '+x', TINTED_GLASS, 2),
    makePanel(2.20, 1.28, 0, 1.92, -2.075, '-z', TINTED_GLASS, 2),
    // Subtle Art Deco neon parapet bands & vertical crest fin (glowing warmly at night)
    makePanel(6.28, 0.10, 0, 3.74, 2.08, '+z', NEON_BASE, 3),
    makePanel(3.86, 0.10, -3.23, 3.74, 0, '-x', NEON_BASE, 3),
    makePanel(3.86, 0.10, 3.23, 3.74, 0, '+x', NEON_BASE, 3),
    makeSlab(0.14, 0.72, 0.16, 0, 4.28, 2.12, NEON_BASE, 3, true),
  ];
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/**
 * Clipped tropical hibiscus & bougainvillea hedgerow (~3.4 x 1.1 x 0.85 m, 76 tris):
 * organic rounded foliage cushion with vertex color shading plus vibrant magenta/coral blossom clusters.
 */
export function hedgeGeometry(): THREE.BufferGeometry {
  const segsX = 5;
  const profile: readonly [z: number, y: number, col: RGB][] = [
    [-0.41, -0.22, rgb('#153b1b')],
    [-0.44, 0.48, rgb('#255c25')],
    [-0.26, 1.04, rgb('#3f7f31')],
    [0.26, 1.04, rgb('#498d37')],
    [0.44, 0.48, rgb('#296328')],
    [0.41, -0.22, rgb('#153b1b')],
  ];
  const ringPts = profile.length;
  const pos: number[] = [];
  const clr: number[] = [];
  const prt: number[] = [];

  const pt = (ix: number, ip: number): [number, number, number] => {
    const u = ix / segsX;
    const x = (u - 0.5) * 3.4;
    const endTaper = ix === 0 || ix === segsX ? 0.84 : 1.0;
    const [pz, py] = profile[ip];
    const wob = 0.045 * Math.sin(x * 3.4 + ip * 1.9);
    const yWob = py > 0 ? 0.055 * Math.cos(x * 2.7 + ip * 1.3) : 0;
    return [x, py * (ix === 0 || ix === segsX ? 0.94 : 1) + yWob, pz * endTaper + wob];
  };

  const pushTri = (
    a: [number, number, number],
    ca: RGB,
    b: [number, number, number],
    cb: RGB,
    c: [number, number, number],
    cc: RGB,
    partId: number,
  ) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    clr.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    prt.push(partId, partId, partId);
  };

  // Side & crown quads along X
  for (let ix = 0; ix < segsX; ix++) {
    for (let ip = 0; ip < ringPts - 1; ip++) {
      const p00 = pt(ix, ip);
      const p10 = pt(ix + 1, ip);
      const p11 = pt(ix + 1, ip + 1);
      const p01 = pt(ix, ip + 1);
      const c0 = profile[ip][2];
      const c1 = profile[ip + 1][2];
      pushTri(p00, c0, p01, c1, p11, c1, 0);
      pushTri(p00, c0, p11, c1, p10, c0, 0);
    }
  }

  // Rounded end caps (5 tris per end)
  for (const [ix, sign] of [[0, -1], [segsX, 1]] as const) {
    const cx = sign * 1.78;
    const center: [number, number, number] = [cx, 0.48, 0];
    const cc = rgb('#2b6629');
    for (let ip = 0; ip < ringPts - 1; ip++) {
      const a = pt(ix, ip);
      const b = pt(ix, ip + 1);
      const ca = profile[ip][2];
      const cb = profile[ip + 1][2];
      if (sign < 0) pushTri(center, cc, b, cb, a, ca, 0);
      else pushTri(center, cc, a, ca, b, cb, 0);
    }
  }

  // Six vibrant hibiscus / bougainvillea blossom clusters (3 tris each = 18 tris, aPart = 1)
  const blooms: readonly [x: number, y: number, z: number, r: number][] = [
    [-1.18, 0.88, 0.36, 0.22],
    [-0.45, 1.05, 0.14, 0.24],
    [0.24, 0.82, 0.41, 0.23],
    [0.92, 1.04, -0.08, 0.24],
    [1.28, 0.78, 0.34, 0.21],
    [-0.78, 0.86, -0.35, 0.22],
  ];
  const bloomTip: RGB = [1, 1, 1];
  const bloomCore: RGB = [0.82, 0.78, 0.72];
  for (let b = 0; b < blooms.length; b++) {
    const [bx, by, bz, r] = blooms[b];
    const apex: [number, number, number] = [bx, by + r * 0.65, bz + (bz >= 0 ? r * 0.35 : -r * 0.35)];
    const ring: [number, number, number][] = [];
    for (let k = 0; k < 3; k++) {
      const ang = b * 1.1 + (k * Math.PI * 2) / 3;
      ring.push([bx + Math.cos(ang) * r, by - r * 0.12, bz + Math.sin(ang) * r * 0.85]);
    }
    for (let k = 0; k < 3; k++) {
      pushTri(apex, bloomTip, ring[k], bloomCore, ring[(k + 1) % 3], bloomTip, 1);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(prt, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Coral-stone garden wall & white stucco/terrazzo patio deck (~5.6 x 3.6 m, 100 tris):
 * sunlit pale patio slab breaking up empty lawns, fronted by a warm Florida coral-stone courtyard
 * wall with an inviting central walkway opening, twin gate piers, and crisp white stucco coping.
 */
export function patioWallGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Sunlit white stucco / terrazzo patio deck (sunk skirt to -0.40 m)
    makeSlab(5.60, 0.56, 3.60, 0, -0.12, 0, PATIO_WHITE, 0, true),
    // Front coral-stone low garden walls flanking central entry opening
    makeSlab(1.96, 1.12, 0.34, -1.80, 0.34, 1.64, CORAL_WALL, 1, true),
    makeSlab(1.96, 1.12, 0.34, 1.80, 0.34, 1.64, CORAL_WALL, 1, true),
    // White stucco coping caps along the front wall
    makeSlab(2.04, 0.09, 0.42, -1.80, 0.94, 1.64, TRIM_WHITE, 2, true),
    makeSlab(2.04, 0.09, 0.42, 1.80, 0.94, 1.64, TRIM_WHITE, 2, true),
    // Twin coral-stone entry gate piers & white cap slabs
    makeSlab(0.54, 1.32, 0.54, -0.84, 0.44, 1.64, CORAL_WALL, 1, true),
    makeSlab(0.54, 1.32, 0.54, 0.84, 0.44, 1.64, CORAL_WALL, 1, true),
    makeSlab(0.64, 0.11, 0.64, -0.84, 1.15, 1.64, TRIM_WHITE, 2, true),
    makeSlab(0.64, 0.11, 0.64, 0.84, 1.15, 1.64, TRIM_WHITE, 2, true),
    // Short coral-stone side return wall
    makeSlab(0.34, 1.10, 1.95, -2.63, 0.33, 0.55, CORAL_WALL, 1, true),
  ];
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/**
 * Striped resort umbrella & lounge table (~2.75 m wide, 2.66 m tall, 64 tris):
 * alternating turquoise/white or coral/white octagonal canopy on a slender pole,
 * round white café table, and twin striped sling lounge seats.
 */
export function umbrellaGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const clr: number[] = [];
  const prt: number[] = [];
  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    col: RGB,
    partId: number,
  ) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    clr.push(col[0], col[1], col[2], col[0], col[1], col[2], col[0], col[1], col[2]);
    prt.push(partId, partId, partId);
  };

  // 1. Octagonal striped canopy (8 roof tris + 8 valance skirt quads = 24 tris)
  const R = 1.38;
  const eaveY = 2.06;
  const apexY = 2.66;
  const skirtY = 1.90;
  const apex: [number, number, number] = [0, apexY, 0];
  for (let i = 0; i < 8; i++) {
    const a0 = (i * Math.PI * 2) / 8;
    const a1 = ((i + 1) * Math.PI * 2) / 8;
    const p0: [number, number, number] = [Math.cos(a0) * R, eaveY, Math.sin(a0) * R];
    const p1: [number, number, number] = [Math.cos(a1) * R, eaveY, Math.sin(a1) * R];
    const s0: [number, number, number] = [p0[0], skirtY, p0[2]];
    const s1: [number, number, number] = [p1[0], skirtY, p1[2]];
    const colored = (i & 1) === 0;
    const col: RGB = colored ? [1, 1, 1] : TRIM_WHITE;
    const pid = colored ? 0 : 1;
    pushTri(apex, p1, p0, col, pid);
    pushTri(p0, p1, s1, col, pid);
    pushTri(p0, s1, s0, col, pid);
  }

  // 2. Slender 4-sided pole (8 tris)
  const pr = 0.042;
  const poleY0 = -0.25;
  const poleY1 = 2.60;
  for (let i = 0; i < 4; i++) {
    const a0 = (i * Math.PI) / 2;
    const a1 = ((i + 1) * Math.PI) / 2;
    const b0: [number, number, number] = [Math.cos(a0) * pr, poleY0, Math.sin(a0) * pr];
    const b1: [number, number, number] = [Math.cos(a1) * pr, poleY0, Math.sin(a1) * pr];
    const t0: [number, number, number] = [b0[0], poleY1, b0[2]];
    const t1: [number, number, number] = [b1[0], poleY1, b1[2]];
    pushTri(b0, t1, b1, POLE_SILVER, 2);
    pushTri(b0, t0, t1, POLE_SILVER, 2);
  }

  // 3. Round 8-sided resort café table (top 8 tris + edge band 16 tris = 24 tris)
  const tr = 0.56;
  const ty = 0.76;
  const tyBot = 0.69;
  const tc: [number, number, number] = [0, ty, 0];
  for (let i = 0; i < 8; i++) {
    const a0 = (i * Math.PI * 2) / 8;
    const a1 = ((i + 1) * Math.PI * 2) / 8;
    const u0: [number, number, number] = [Math.cos(a0) * tr, ty, Math.sin(a0) * tr];
    const u1: [number, number, number] = [Math.cos(a1) * tr, ty, Math.sin(a1) * tr];
    const d0: [number, number, number] = [u0[0], tyBot, u0[2]];
    const d1: [number, number, number] = [u1[0], tyBot, u1[2]];
    pushTri(tc, u1, u0, TRIM_WHITE, 1);
    pushTri(u0, u1, d1, POLE_SILVER, 2);
    pushTri(u0, d1, d0, POLE_SILVER, 2);
  }

  // 4. Twin striped sling lounge chairs flanking the table (2 x 4 = 8 tris)
  for (const side of [-1, 1] as const) {
    const xIn = side * 0.68;
    const xOut = side * 1.16;
    const xBack = side * 1.32;
    const hz = 0.25;
    // Seat quad
    pushTri([xIn, 0.42, -hz], [xIn, 0.42, hz], [xOut, 0.36, hz], [1, 1, 1], 0);
    pushTri([xIn, 0.42, -hz], [xOut, 0.36, hz], [xOut, 0.36, -hz], [1, 1, 1], 0);
    // Reclined backrest quad
    pushTri([xOut, 0.36, -hz], [xOut, 0.36, hz], [xBack, 0.88, hz], [1, 1, 1], 0);
    pushTri([xOut, 0.36, -hz], [xBack, 0.88, hz], [xBack, 0.88, -hz], [1, 1, 1], 0);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(prt, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Restricts a `dress()` PBR texture lookup to matching sub-parts (e.g., stucco/foliage only, never glass/neon/petals). */
function guardDress<T extends THREE.Material>(mat: T, cond: string, tag: string): T {
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('if (uSfK > 0.0) {', `if (uSfK > 0.0 && (${cond})) {`);
  };
  mat.customProgramCacheKey = () => `${key}|${tag}`;
  mat.needsUpdate = true;
  return mat;
}

/** Pastel Art Deco pavilion material: photographed stucco PBR, grounded plinth AO, Fresnel recessed tinted glass & night neon. */
function pavilionMaterial(): THREE.MeshStandardMaterial {
  const mat = air(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 }),
    'flamingo-pavilion',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aPart;\nvarying float vPart;\nvarying vec3 vLocal;\nvarying vec3 vInst;',
        )
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          vPart = aPart;
          vLocal = position;
          #ifdef USE_INSTANCING_COLOR
            vInst = instanceColor.rgb;
            #ifdef USE_COLOR
              if (aPart > 0.5) vColor.rgb = color;
            #endif
          #else
            vInst = vec3(0.90, 0.40, 0.44);
          #endif`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vPart;\nvarying vec3 vLocal;\nvarying vec3 vInst;',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float pavBaseAo = mix(0.58, 1.0, smoothstep(-0.05, 0.55, vLocal.y));
          if (vPart < 0.5) {
            float stripe = smoothstep(0.32, 0.68, abs(fract(vLocal.x * 0.85) - 0.5) * 2.0);
            float grain = texture2D(uNoise, vWp.xz * 0.42 + vec2(vWp.y * 0.35)).g;
            float dado = smoothstep(0.0, 0.14, abs(vLocal.y - 1.02));
            float eaveAo = 1.0 - 0.24 * smoothstep(2.44, 2.78, vLocal.y) * smoothstep(2.86, 2.79, vLocal.y);
            float corniceAo = 1.0 - 0.22 * smoothstep(3.68, 3.92, vLocal.y) * smoothstep(4.02, 3.94, vLocal.y);
            diffuseColor.rgb *= (0.93 + 0.10 * stripe) * (0.94 + 0.12 * grain) * pavBaseAo * eaveAo * corniceAo;
            diffuseColor.rgb = mix(diffuseColor.rgb * 0.86, diffuseColor.rgb, dado);
            diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.34))), diffuseColor.rgb, 0.52) * vec3(0.96, 0.94, 0.90); // sun-bleached paint
          } else if (vPart < 1.5) {
            float bevel = 0.90 + 0.10 * smoothstep(0.0, 0.18, fract(vLocal.y * 2.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, vInst * 0.95 + 0.10, 0.08) * pavBaseAo * bevel;
          } else if (vPart < 2.5) {
            float blinds = smoothstep(0.22, 0.78, fract(vLocal.y * 10.5));
            float curtain = 0.78 + 0.22 * sin(vLocal.x * 22.0 + vLocal.z * 18.0);
            float mullion = step(0.92, abs(fract(vLocal.x * 1.4) - 0.5) * 2.0);
            float recess = 0.65 + 0.35 * smoothstep(0.0, 0.28, fract(vLocal.y * 0.85));
            diffuseColor.rgb = mix((vec3(0.045, 0.060, 0.066) + vec3(0.16, 0.15, 0.13) * blinds * curtain * step(0.45, fract(vLocal.y * 0.85))) * recess, vec3(0.86, 0.84, 0.80), mullion * 0.75);
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vPart > 1.5 && vPart < 2.5) roughnessFactor = 0.09;`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          if (vPart > 1.5 && vPart < 2.5) metalnessFactor = 0.22;`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          if (vPart > 1.5 && vPart < 2.5) {
            vec3 gV = normalize(vWp - cameraPosition);
            vec3 gN = normalize(inverseTransformDirection(normal, viewMatrix));
            float gFres = pow(1.0 - clamp(dot(gN, -gV), 0.0, 1.0), 3.6);
            vec3 gRef = reflect(gV, gN);
            vec3 skyRef = skyBase(normalize(vec3(gRef.x, max(gRef.y, 0.04) + 0.06, gRef.z)));
            reflectedLight.indirectSpecular += skyRef * mix(0.09, 0.80, gFres) * mix(0.85, 0.55, uNight);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (vPart > 2.5) {
            vec3 neon = mix(vec3(1.0, 0.38, 0.50), vec3(0.24, 0.96, 0.90), step(0.08, vInst.g - vInst.r * 0.75));
            totalEmissiveRadiance += uNight * neon * 2.1;
          } else if (vPart > 1.5) {
            float blinds = 0.42 + 0.58 * smoothstep(0.28, 0.72, fract(vLocal.y * 10.5));
            float dusk = clamp(uNight + 0.32 * (1.0 - smoothstep(0.04, 0.32, uKey.y)), 0.0, 1.0);
            totalEmissiveRadiance += dusk * vec3(1.0, 0.72, 0.38) * 0.58 * blinds;
          }`,
        );
    },
  );
  dress(mat, 'stucco', { tint: 1, bump: 0.85, vary: true });
  return guardDress(mat, 'vPart < 1.5', 'pav-stucco');
}

/** Tropical hibiscus & bougainvillea hedge material: photographed foliage PBR, sunlit translucency, root AO & layered blooms. */
function hedgeMaterial(): THREE.MeshStandardMaterial {
  const mat = air(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
    'flamingo-hedge',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aPart;\nvarying float vPart;\nvarying vec3 vInst;\nvarying float vUp;',
        )
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          vPart = aPart;
          vUp = clamp((position.y + 0.1) / 1.2, 0.0, 1.0);
          #ifdef USE_INSTANCING_COLOR
            vInst = instanceColor.rgb;
            #ifdef USE_COLOR
              if (aPart < 0.5) vColor.rgb = color;
            #endif
          #else
            vInst = vec3(0.92, 0.18, 0.48);
          #endif`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPart;\nvarying vec3 vInst;\nvarying float vUp;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float rootAo = mix(0.46, 1.0, smoothstep(0.0, 0.46, vUp));
          if (vPart < 0.5) {
            float leaf = texture2D(uNoise, vWp.xz * 1.45 + vec2(vWp.y * 1.1)).g;
            float petalNoise = texture2D(uNoise, vWp.xz * 2.3 + vec2(vWp.y * 1.8)).r;
            float petal = smoothstep(0.80, 0.88, petalNoise) * smoothstep(0.32, 0.82, vUp);
            float stamen = smoothstep(0.92, 0.97, petalNoise) * petal;
            diffuseColor.rgb *= (0.82 + 0.36 * leaf) * rootAo;
            vec3 bloomCol = mix(vInst * 1.08, vec3(1.0, 0.86, 0.24), stamen * 0.8);
            diffuseColor.rgb = mix(diffuseColor.rgb, bloomCol, petal * 0.90);
          } else {
            diffuseColor.rgb *= 0.88 + 0.20 * vUp;
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (vPart < 0.5) {
            vec3 hV = normalize(vWp - cameraPosition);
            float sunUp = smoothstep(0.02, 0.26, uKey.y) * (1.0 - uNight);
            float sss = pow(clamp(dot(hV, uKey) * 0.5 + 0.5, 0.0, 1.0), 2.4) * smoothstep(0.18, 0.90, vUp);
            totalEmissiveRadiance += uSunC * vec3(0.055, 0.115, 0.022) * sunUp * sss;
          }`,
        );
    },
  );
  dress(mat, 'hedge', { tint: 0.75, bump: 1.15, vary: true });
  return guardDress(mat, 'vPart < 0.5', 'hedge-leaf');
}

/** Coral-stone garden wall & white stucco patio deck material: photographed sandstone PBR, ashlar courses & grounded AO skirt. */
function patioWallMaterial(): THREE.MeshStandardMaterial {
  const mat = air(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }),
    'flamingo-patio',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPart;\nvarying float vPart;\nvarying vec3 vLocal;')
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          vPart = aPart;
          vLocal = position;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPart;\nvarying vec3 vLocal;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float n = texture2D(uNoise, vWp.xz * 0.72 + vec2(vWp.y * 0.65)).g;
          float groundAo = mix(0.62, 1.0, smoothstep(-0.08, 0.48, vLocal.y));
          if (vPart < 0.5) {
            vec2 tile = abs(fract(vLocal.xz / 0.90) - 0.5);
            float grout = step(0.465, max(tile.x, tile.y));
            float edgeAo = 1.0 - 0.16 * smoothstep(2.35, 2.80, abs(vLocal.x)) - 0.16 * smoothstep(1.45, 1.80, abs(vLocal.z));
            diffuseColor.rgb *= (0.93 + 0.12 * n) * (1.0 - 0.14 * grout) * max(edgeAo, 0.72);
          } else if (vPart < 1.5) {
            float course = step(0.92, fract(vLocal.y * 3.4));
            float pit = smoothstep(0.68, 0.92, texture2D(uNoise, vWp.xz * 2.1 + vec2(vWp.y * 2.4)).r);
            diffuseColor.rgb *= (0.86 + 0.24 * n) * (1.0 - 0.16 * course) * (1.0 - 0.18 * pit) * groundAo;
          } else {
            diffuseColor.rgb *= (0.95 + 0.08 * n) * groundAo;
          }`,
        );
    },
  );
  return dress(mat, 'sandstone', { tint: 0.85, bump: 1.0, vary: true });
}

/** Striped resort umbrella & lounge table material: woven canvas micro-bump, sunlit fabric translucency & brushed aluminum pole. */
function umbrellaMaterial(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05, side: THREE.DoubleSide }),
    'flamingo-umbrella',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPart;\nvarying float vPart;\nvarying vec3 vLocal;')
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          vPart = aPart;
          vLocal = position;
          #ifdef USE_INSTANCING_COLOR
            #ifdef USE_COLOR
              if (aPart > 0.5) vColor.rgb = color;
            #endif
          #endif`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPart;\nvarying vec3 vLocal;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          if (vPart < 1.5) {
            float weave = sin(vWp.x * 62.0) * sin(vWp.z * 62.0);
            float seam = 1.0 - 0.10 * smoothstep(0.90, 0.98, abs(fract(atan(vLocal.z, vLocal.x) * 1.2732) - 0.5) * 2.0);
            diffuseColor.rgb *= (0.96 + 0.05 * weave) * seam;
          } else {
            diffuseColor.rgb *= mix(0.68, 1.0, smoothstep(-0.05, 0.38, vLocal.y));
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vPart > 1.5) roughnessFactor = 0.26;`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          if (vPart > 1.5) metalnessFactor = 0.78;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (vPart < 1.5) {
            vec2 wb = vec2(cos(vWp.x * 62.0) * sin(vWp.z * 62.0), sin(vWp.x * 62.0) * cos(vWp.z * 62.0)) * 0.045;
            normal = normalize(normal + vec3(wb.x, wb.y, 0.0));
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (vPart < 1.5) {
            float sunUp = smoothstep(0.05, 0.30, uKey.y) * (1.0 - uNight);
            float canopy = smoothstep(1.85, 2.25, vLocal.y);
            totalEmissiveRadiance += diffuseColor.rgb * uSunC * 0.055 * sunUp * canopy;
          }`,
        );
    },
  );
}

/** One placed roadside item in sim coordinates (x east, y north, z elevation, a compass bearing). */
export interface PlacedItem {
  x: number;
  y: number;
  z: number;
  a: number;
  sx: number;
  sy: number;
  sz: number;
  color: THREE.Color;
}

interface CellLotData {
  pavilions: PlacedItem[];
  hedges: PlacedItem[];
  patios: PlacedItem[];
  umbrellas: PlacedItem[];
}

interface PoolSpec {
  mesh: THREE.InstancedMesh;
  cap: number;
  tris: number;
  key: keyof CellLotData;
}

const cellKey = (cx: number, cy: number) => `${cx},${cy}`;

/**
 * Roadside Art Deco & tropical yard dresser for Flamingo Coast (`C-04b`).
 * Lazily scans 240 m spatial patches along `city.streets` around the camera and batches all
 * roadside pavilions, hibiscus hedges, coral-stone patios/walls, and striped umbrellas into
 * 4 lightweight InstancedMesh draw calls (<= 14k visible triangles).
 */
export class FlamingoStreets {
  readonly group = new THREE.Group();
  readonly active: boolean;
  readonly range: number;
  readonly maxTriangles: number;

  private w: World;
  private city: City;
  private pools: PoolSpec[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private streetIndex = new Map<string, number[]>();
  private roadIndex = new Map<string, number[]>();
  private cells = new Map<string, CellLotData>();
  private finds: { x: number; y: number; r: number }[] = [];
  private lx = NaN;
  private ly = NaN;
  private disposed = false;

  constructor(w: World, city: City, low: boolean) {
    this.w = w;
    this.city = city;
    this.range = low ? 260 : 360;
    this.active = hasFlamingoStreets(w);
    if (!this.active) {
      this.maxTriangles = 0;
      return;
    }

    // Instance caps chosen so worst-case visible triangles stay strictly <= 14,000
    // Full: 32*168 + 52*76 + 22*100 + 26*64 = 13,192 tris; Balanced: 20*168 + 32*76 + 14*100 + 16*64 = 8,216 tris
    const caps = low
      ? { pavilions: 20, hedges: 32, patios: 14, umbrellas: 16 }
      : { pavilions: 32, hedges: 52, patios: 22, umbrellas: 26 };

    const addPool = (
      key: keyof CellLotData,
      geo: THREE.BufferGeometry,
      mat: THREE.MeshStandardMaterial,
      cap: number,
      cast: boolean,
    ) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.geos.push(geo);
      this.mats.push(mat);
      this.pools.push({ mesh, cap, tris: geometryTris(geo), key });
    };

    addPool('pavilions', pavilionGeometry(), pavilionMaterial(), caps.pavilions, !low);
    // On Full the hedges are made of leaves (the leaf pictures of the trees): about 240 triangles each in place of 76.
    addPool('hedges', low ? hedgeGeometry() : hedgeShape(3.4, 1.08, 0.85, 115), low ? hedgeMaterial() : leafyMaterial(), caps.hedges, !low);
    addPool('patios', patioWallGeometry(), patioWallMaterial(), caps.patios, false);
    addPool('umbrellas', umbrellaGeometry(), umbrellaMaterial(), caps.umbrellas, !low);
    this.maxTriangles = this.pools.reduce((sum, p) => sum + p.cap * p.tris, 0);

    // Precompute find exclusion circles so nothing crowds a landmark/find plaza
    this.finds = findsOf(w.meta.id).map((f) => ({ x: f.x, y: f.y, r: ROOM[f.kind] + 8 }));

    // Bucket streets into 240 m spatial cells once for fast lazy patch generation
    const { n, kind, from, x, y } = city.streets;
    for (let i = 0; i < n; i++) {
      if (kind[i] === 2) continue;
      if (city.long(i) < 20) continue;
      const a = from[i];
      const b = from[i + 1];
      const seen = new Set<string>();
      const addCell = (px: number, py: number) => {
        const k = cellKey(Math.floor(px / CELL), Math.floor(py / CELL));
        if (seen.has(k)) return;
        seen.add(k);
        let list = this.streetIndex.get(k);
        if (!list) {
          list = [];
          this.streetIndex.set(k, list);
        }
        list.push(i);
      };
      for (let p = a; p < b; p++) {
        addCell(x[p], y[p]);
        if (p + 1 < b) {
          const seg = Math.hypot(x[p + 1] - x[p], y[p + 1] - y[p]);
          if (seg > 120) {
            const steps = Math.ceil(seg / 120);
            for (let t = 1; t < steps; t++) {
              addCell(x[p] + ((x[p + 1] - x[p]) * t) / steps, y[p] + ((y[p + 1] - y[p]) * t) / steps);
            }
          }
        }
      }
    }

    // Also bucket main coastal boulevards (w.meta.roads) so resort avenues have Art Deco & tropical yard dressing too
    const roads = w.meta.roads ?? [];
    for (let ri = 0; ri < roads.length; ri++) {
      const r = roads[ri];
      const pts = r.p.length / 2;
      if (pts < 2) continue;
      const seen = new Set<string>();
      const addRoadCell = (px: number, py: number) => {
        const k = cellKey(Math.floor(px / CELL), Math.floor(py / CELL));
        if (seen.has(k)) return;
        seen.add(k);
        let list = this.roadIndex.get(k);
        if (!list) {
          list = [];
          this.roadIndex.set(k, list);
        }
        list.push(ri);
      };
      for (let p = 0; p + 1 < pts; p++) {
        const ax = r.p[2 * p];
        const ay = r.p[2 * p + 1];
        const bx = r.p[2 * p + 2];
        const by = r.p[2 * p + 3];
        if (r.h && ((r.h[p] ?? 0) - w.height(ax, ay) > 4 || (r.h[p + 1] ?? 0) - w.height(bx, by) > 4)) continue;
        addRoadCell(ax, ay);
        addRoadCell(bx, by);
        const seg = Math.hypot(bx - ax, by - ay);
        if (seg > 120) {
          const steps = Math.ceil(seg / 120);
          for (let t = 1; t < steps; t++) {
            addRoadCell(ax + ((bx - ax) * t) / steps, ay + ((by - ay) * t) / steps);
          }
        }
      }
    }
  }

  /** Number of visible instances per category (for diagnostics & tests). */
  counts(): { pavilions: number; hedges: number; patios: number; umbrellas: number; total: number; triangles: number } {
    const out = { pavilions: 0, hedges: 0, patios: 0, umbrellas: 0, total: 0, triangles: 0 };
    for (const p of this.pools) {
      out[p.key] = p.mesh.count;
      out.total += p.mesh.count;
      out.triangles += p.mesh.count * p.tris;
    }
    return out;
  }

  /** Snapshot of all currently built placements in loaded patches (for clearance tests). */
  loadedItems(): { pavilions: PlacedItem[]; hedges: PlacedItem[]; patios: PlacedItem[]; umbrellas: PlacedItem[] } {
    const out = { pavilions: [] as PlacedItem[], hedges: [] as PlacedItem[], patios: [] as PlacedItem[], umbrellas: [] as PlacedItem[] };
    for (const c of this.cells.values()) {
      out.pavilions.push(...c.pavilions);
      out.hedges.push(...c.hedges);
      out.patios.push(...c.patios);
      out.umbrellas.push(...c.umbrellas);
    }
    return out;
  }

  private inFind(x: number, y: number, pad: number): boolean {
    for (let i = 0; i < this.finds.length; i++) {
      const f = this.finds[i];
      if (Math.hypot(x - f.x, y - f.y) < f.r + pad) return true;
    }
    return false;
  }

  /** Verifies a single ground spot is dry, clear of roads (> 2.2 m kerb edge), structures, buildings, and finds. */
  private spotClear(x: number, y: number, housePad: number, kerbMin = 2.2): boolean {
    if (this.w.height(x, y) <= 0.6) return false;
    if (this.city.kerbs.edge(x, y) <= kerbMin) return false;
    if (this.w.structDist(x, y, 16) <= 8) return false;
    if (this.city.housed(x, y, housePad)) return false;
    if (this.inFind(x, y, housePad)) return false;
    return true;
  }

  /** Verifies center plus all 4 rotated footprint corners stay off roads, water, structures, and steep banks. */
  private boxClear(
    x: number,
    y: number,
    tx: number,
    ty: number,
    nx: number,
    ny: number,
    halfAlong: number,
    halfDeep: number,
    housePad: number,
  ): boolean {
    if (!this.spotClear(x, y, housePad, 2.2)) return false;
    const h0 = this.w.height(x, y);
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const cx = x + tx * su * halfAlong + nx * sv * halfDeep;
        const cy = y + ty * su * halfAlong + ny * sv * halfDeep;
        const hc = this.w.height(cx, cy);
        if (hc <= 0.6 || Math.abs(hc - h0) > 1.2) return false;
        if (this.city.kerbs.edge(cx, cy) <= 2.2) return false;
        if (this.w.structDist(cx, cy, 16) <= 8) return false;
      }
    }
    return true;
  }

  /** Lazily scans roadside lots for one 240 m cell. */
  private buildCell(cx: number, cy: number): CellLotData {
    const data: CellLotData = { pavilions: [], hedges: [], patios: [], umbrellas: [] };
    const key = cellKey(cx, cy);
    const streets = this.streetIndex.get(key);
    const roads = this.roadIndex.get(key);
    if (!streets?.length && !roads?.length) return data;

    // Keep track of occupied footprints in this cell so cross-street lots never collide
    const occupied: { x: number; y: number; r: number }[] = [];
    const lots = turfed() ? lotsOf(this.w, this.city) : null, grand = lots ? 0.30 : 0.62, sunny = lots ? 0.46 : 0.88; // on Full, fewer pavilions and patios, and none where lots.ts has laid something out
    const freeOfProps = (x: number, y: number, r: number) => {
      if (lots?.taken(x, y, r * 0.8)) return false;
      for (let i = 0; i < occupied.length; i++) {
        const o = occupied[i];
        if (Math.hypot(x - o.x, y - o.y) < o.r + r) return false;
      }
      return true;
    };

    const seedSide = (
      sx: number,
      sy: number,
      tx: number,
      ty: number,
      base: number,
      seedId: number,
      slotIdx: number,
    ) => {
      for (const side of [1, -1] as const) {
        const nx = ty * side;
        const ny = -tx * side;
        // Compass bearing facing back toward the street centerline
        const face = Math.atan2(-nx, -ny);
        const r0 = chance(seedId, slotIdx * 3 + 1, side + 7);
        const r1 = chance(seedId, slotIdx * 3 + 2, side + 19);
        const r2 = chance(seedId, slotIdx * 3 + 3, side + 31);
        const r3 = chance(seedId, slotIdx * 3 + 4, side + 43);

        let placedMain = false;

        // 1. Pastel Art Deco pavilion / motel cabana (set back 6.5..12.2 m past pavement)
        if (r0 < grand) {
          const off = base + 6.5 + r1 * 5.6;
          const px = sx + nx * off;
          const py = sy + ny * off;
          if (freeOfProps(px, py, 4.6) && this.boxClear(px, py, tx, ty, nx, ny, 3.35, 2.25, 3.6)) {
            const sc = 0.92 + r2 * 0.16;
            data.pavilions.push({
              x: px,
              y: py,
              z: this.w.facet(px, py),
              a: face,
              sx: sc,
              sy: 0.90 + r3 * 0.22,
              sz: sc,
              color: PASTELS[Math.floor(r2 * PASTELS.length) % PASTELS.length],
            });
            occupied.push({ x: px, y: py, r: 4.5 });
            placedMain = true;

            // Pair a sunny patio/wall or hibiscus hedge + resort umbrella in front of the pavilion
            const frontOff = base + 4.0 + r3 * 1.1;
            const fx = sx + nx * frontOff;
            const fy = sy + ny * frontOff;
            if (r3 < 0.52 && freeOfProps(fx, fy, 3.0) && this.boxClear(fx, fy, tx, ty, nx, ny, 2.8, 1.8, 2.4)) {
              data.patios.push({
                x: fx,
                y: fy,
                z: this.w.facet(fx, fy),
                a: face,
                sx: 0.92 + r1 * 0.16,
                sy: 1,
                sz: 0.92 + r2 * 0.14,
                color: STONES[Math.floor(r1 * STONES.length) % STONES.length],
              });
              occupied.push({ x: fx, y: fy, r: 2.9 });
            } else if (freeOfProps(fx, fy, 1.6) && this.boxClear(fx, fy, tx, ty, nx, ny, 1.7, 0.5, 1.2)) {
              data.hedges.push({
                x: fx,
                y: fy,
                z: this.w.facet(fx, fy),
                a: face,
                sx: 0.90 + r1 * 0.28,
                sy: 0.88 + r2 * 0.24,
                sz: 1,
                color: BLOSSOMS[Math.floor(r3 * BLOSSOMS.length) % BLOSSOMS.length],
              });
              occupied.push({ x: fx, y: fy, r: 1.7 });
            }

            const umbSide = r1 < 0.5 ? 1 : -1;
            const ux = sx + nx * (base + 4.8 + r2 * 2.4) + tx * umbSide * 4.5;
            const uy = sy + ny * (base + 4.8 + r2 * 2.4) + ty * umbSide * 4.5;
            if (freeOfProps(ux, uy, 1.7) && this.spotClear(ux, uy, 1.8, 2.4)) {
              data.umbrellas.push({
                x: ux,
                y: uy,
                z: this.w.facet(ux, uy),
                a: face + r2 * Math.PI,
                sx: 0.95 + r3 * 0.16,
                sy: 0.95 + r3 * 0.12,
                sz: 0.95 + r3 * 0.16,
                color: STRIPES[Math.floor(r0 * 11) % STRIPES.length],
              });
              occupied.push({ x: ux, y: uy, r: 1.7 });
            }
          }
        }

        // 2. Coral-stone courtyard wall & white stucco patio deck with resort umbrella
        if (!placedMain && r0 < sunny) {
          const off = base + 4.0 + r1 * 4.8;
          const px = sx + nx * off;
          const py = sy + ny * off;
          if (freeOfProps(px, py, 3.2) && this.boxClear(px, py, tx, ty, nx, ny, 2.85, 1.85, 2.6)) {
            data.patios.push({
              x: px,
              y: py,
              z: this.w.facet(px, py),
              a: face,
              sx: 0.90 + r2 * 0.22,
              sy: 1,
              sz: 0.90 + r3 * 0.18,
              color: STONES[Math.floor(r2 * STONES.length) % STONES.length],
            });
            occupied.push({ x: px, y: py, r: 3.1 });
            placedMain = true;

            // Place a striped resort umbrella & table right on the sunlit patio!
            const ux = px - nx * 0.35 + tx * (r1 < 0.5 ? 1.15 : -1.15);
            const uy = py - ny * 0.35 + ty * (r1 < 0.5 ? 1.15 : -1.15);
            if (this.spotClear(ux, uy, 1.6, 2.3)) {
              data.umbrellas.push({
                x: ux,
                y: uy,
                z: this.w.facet(ux, uy) + 0.15,
                a: face + r3 * Math.PI,
                sx: 0.94 + r2 * 0.15,
                sy: 0.95 + r2 * 0.12,
                sz: 0.94 + r2 * 0.15,
                color: STRIPES[Math.floor(r1 * STRIPES.length) % STRIPES.length],
              });
            }

            // Flank the patio with a tropical hibiscus hedge
            const hx = sx + nx * (base + 3.8 + r2 * 0.8) + tx * (r1 < 0.5 ? -3.6 : 3.6);
            const hy = sy + ny * (base + 3.8 + r2 * 0.8) + ty * (r1 < 0.5 ? -3.6 : 3.6);
            if (freeOfProps(hx, hy, 1.7) && this.boxClear(hx, hy, tx, ty, nx, ny, 1.7, 0.5, 1.2)) {
              data.hedges.push({
                x: hx,
                y: hy,
                z: this.w.facet(hx, hy),
                a: face,
                sx: 0.88 + r3 * 0.28,
                sy: 0.86 + r1 * 0.26,
                sz: 1,
                color: BLOSSOMS[Math.floor(r2 * BLOSSOMS.length) % BLOSSOMS.length],
              });
              occupied.push({ x: hx, y: hy, r: 1.7 });
            }
          }
        }

        // 3. Fallback / border dressing: clipped tropical hibiscus hedge + coastal umbrella
        if (!placedMain) {
          const off = base + 2.8 + r1 * 1.4;
          const hx = sx + nx * off;
          const hy = sy + ny * off;
          if (freeOfProps(hx, hy, 1.7) && this.boxClear(hx, hy, tx, ty, nx, ny, 1.75, 0.5, 1.1)) {
            data.hedges.push({
              x: hx,
              y: hy,
              z: this.w.facet(hx, hy),
              a: face,
              sx: 0.86 + r2 * 0.34,
              sy: 0.86 + r3 * 0.28,
              sz: 1,
              color: BLOSSOMS[Math.floor(r1 * BLOSSOMS.length) % BLOSSOMS.length],
            });
            occupied.push({ x: hx, y: hy, r: 1.7 });
          }

          if (r2 < 0.48) {
            const uOff = base + 6.2 + r3 * 6.8;
            const ux = sx + nx * uOff + tx * (r1 - 0.5) * 4.0;
            const uy = sy + ny * uOff + ty * (r1 - 0.5) * 4.0;
            if (freeOfProps(ux, uy, 1.8) && this.spotClear(ux, uy, 1.8, 2.3)) {
              data.umbrellas.push({
                x: ux,
                y: uy,
                z: this.w.facet(ux, uy),
                a: face + r2 * Math.PI * 2,
                sx: 0.94 + r1 * 0.18,
                sy: 0.95 + r1 * 0.14,
                sz: 0.94 + r1 * 0.18,
                color: STRIPES[Math.floor(r3 * STRIPES.length) % STRIPES.length],
              });
              occupied.push({ x: ux, y: uy, r: 1.8 });
            }
          }
        }
      }
    };

    const { kind, half } = this.city.streets;
    for (const id of streets ?? []) {
      const k = kind[id];
      const hw = half[id];
      const pave = k === 1 ? PAVED : EDGE;
      const base = hw + pave;
      const L = this.city.long(id);
      const step = k === 1 ? 19 : 22;

      for (let m = 0, s = 11; s < L - 11; s += step, m++) {
        const [sx, sy] = this.city.at(id, s);
        // Assign lot strictly to the cell containing its street sample to avoid duplicates
        if (Math.floor(sx / CELL) !== cx || Math.floor(sy / CELL) !== cy) continue;

        const [ax, ay] = this.city.at(id, Math.max(0, s - 2));
        const [bx, by] = this.city.at(id, Math.min(L, s + 2));
        const len = Math.hypot(bx - ax, by - ay) || 1;
        seedSide(sx, sy, (bx - ax) / len, (by - ay) / len, base, id, m);
      }
    }

    // Seed along main coastal boulevards (w.meta.roads) so wide avenues get resort fronts too
    const allRoads = this.w.meta.roads ?? [];
    for (const ri of roads ?? []) {
      const r = allRoads[ri];
      const pts = r.p.length / 2;
      const base = r.half + EDGE;
      let slot = 0;
      for (let p = 0; p + 1 < pts; p++) {
        const ax = r.p[2 * p];
        const ay = r.p[2 * p + 1];
        const bx = r.p[2 * p + 2];
        const by = r.p[2 * p + 3];
        if (r.h && ((r.h[p] ?? 0) - this.w.height(ax, ay) > 4 || (r.h[p + 1] ?? 0) - this.w.height(bx, by) > 4)) continue;
        const seg = Math.hypot(bx - ax, by - ay);
        if (seg < 14) continue;
        const tx = (bx - ax) / seg;
        const ty = (by - ay) / seg;
        for (let s = 4; s < seg - 6; s += 15, slot++) {
          const sx = ax + tx * s;
          const sy = ay + ty * s;
          if (Math.floor(sx / CELL) !== cx || Math.floor(sy / CELL) !== cy) continue;
          seedSide(sx, sy, tx, ty, base, 5000 + ri * 97 + p, slot);
        }
      }
    }

    return data;
  }

  private getCell(cx: number, cy: number): CellLotData {
    const key = cellKey(cx, cy);
    let data = this.cells.get(key);
    if (data) return data;
    data = this.buildCell(cx, cy);
    this.cells.set(key, data);
    if (this.cells.size > MAX_CELLS) {
      const oldest = this.cells.keys().next().value;
      if (oldest !== undefined) this.cells.delete(oldest);
    }
    return data;
  }

  /** Lazily populates 240 m patches around `(camX, camY)` and packs visible instances within `range`. */
  update(camX: number, camY: number) {
    if (!this.active || this.disposed) return;
    if (!Number.isNaN(this.lx) && Math.hypot(camX - this.lx, camY - this.ly) < MOVE_STEP) return;
    this.lx = camX;
    this.ly = camY;

    const R = this.range;
    const R2 = R * R;
    const c0x = Math.floor((camX - R - 20) / CELL);
    const c1x = Math.floor((camX + R + 20) / CELL);
    const c0y = Math.floor((camY - R - 20) / CELL);
    const c1y = Math.floor((camY + R + 20) / CELL);

    const activeCells: CellLotData[] = [];
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cy = c0y; cy <= c1y; cy++) {
        activeCells.push(this.getCell(cx, cy));
      }
    }

    for (const pool of this.pools) {
      const picked: { item: PlacedItem; d2: number }[] = [];
      for (let c = 0; c < activeCells.length; c++) {
        const list = activeCells[c][pool.key];
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const dx = item.x - camX;
          const dy = item.y - camY;
          const d2 = dx * dx + dy * dy;
          if (d2 <= R2) picked.push({ item, d2 });
        }
      }
      if (picked.length > pool.cap) {
        picked.sort((a, b) => a.d2 - b.d2);
        picked.length = pool.cap;
      }

      const matArr = pool.mesh.instanceMatrix.array as Float32Array;
      const colArr = pool.mesh.instanceColor!.array as Float32Array;
      for (let i = 0; i < picked.length; i++) {
        const it = picked[i].item;
        const s = Math.sin(it.a);
        const c = Math.cos(it.a);
        const o = i * 16;
        // Same right-handed city.ts basis: local +Z faces compass bearing `a` (0 = north)
        matArr[o] = -c * it.sx;
        matArr[o + 1] = 0;
        matArr[o + 2] = -s * it.sx;
        matArr[o + 3] = 0;
        matArr[o + 4] = 0;
        matArr[o + 5] = it.sy;
        matArr[o + 6] = 0;
        matArr[o + 7] = 0;
        matArr[o + 8] = s * it.sz;
        matArr[o + 9] = 0;
        matArr[o + 10] = -c * it.sz;
        matArr[o + 11] = 0;
        matArr[o + 12] = it.x;
        matArr[o + 13] = it.z;
        matArr[o + 14] = -it.y;
        matArr[o + 15] = 1;

        const co = i * 3;
        const tint = pool.key === 'hedges' && this.range > 260 ? HEDGE_LEAF[Math.max(0, BLOSSOMS.indexOf(it.color))] : it.color;
        colArr[co] = tint.r;
        colArr[co + 1] = tint.g;
        colArr[co + 2] = tint.b;
      }

      pool.mesh.count = picked.length;
      pool.mesh.visible = picked.length > 0;
      pool.mesh.instanceMatrix.needsUpdate = true;
      pool.mesh.instanceColor!.needsUpdate = true;
    }
  }

  /** Releases all GPU buffers, geometries, materials, and cached patch data. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const p of this.pools) {
      p.mesh.removeFromParent();
      p.mesh.dispose();
    }
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.pools.length = 0;
    this.geos.length = 0;
    this.mats.length = 0;
    this.cells.clear();
    this.streetIndex.clear();
    this.roadIndex.clear();
  }
}
