// Foghorn Bay's streets (C-04c, behind ?look=next on Balanced & Full; skipped on Light and other maps):
// Lazily dresses roadside yards & waterfront blocks near the camera with three lightweight InstancedMeshes:
// 1. Weathered timber wharf cottages & boatyard sheds (clapboard siding in coastal palettes + warm night windows)
// 2. Cedar picket fences & coastal Monterey cypress garden hedges framing hillside lots along roads
// 3. Warm amber harbor bollard lanterns & wooden crab-trap / boat-rack yard stacks along waterfront streets
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PATCH, chance } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { dress } from './surfaces.ts';
import { leafyMaterial } from './forest.ts';
import { hedgeShape } from './hedges.ts';
import type { SurfaceName, Wear } from './surfaces.ts';

/** Upper bound on visible triangles across all three Foghorn Bay street pools. */
export const FOGHORN_BUDGET = 12_000;
/** On Full, where the cypress hedges are made of leaves. */
export const FOGHORN_BUDGET_FULL = 22_000;

export interface FoghornStats {
  active: boolean;
  cottages: number;
  hedges: number;
  bollards: number;
  visibleTris: number;
  patches: number;
}

interface Placement {
  x: number;
  y: number;
  z: number;
  a: number;
  sx: number;
  sy: number;
  sz: number;
  color: number;
}

interface PatchData {
  cottages: Placement[];
  hedges: Placement[];
  bollards: Placement[];
}

const COTTAGE_COLORS = [0x6e8575, 0xd8cfb9, 0x8f3a2e, 0x385069, 0x6b7c87] as const;
const CYPRESS_COLORS = [0x2d4a31, 0x3b583d, 0x485c38, 0x294235] as const;
const BOLLARD_ACCENTS = [0xb54b2c, 0x5d8d87, 0xc28f34, 0xb8ae99] as const;

const KEEP_PATCHES = 64;
const MOVE_THRESHOLD = 22;

/** Matches rendered terrain triangles in city.ts without introducing a circular import. */
function drawnGround(w: World, x: number, y: number): number {
  const n = light() ? 2 : 1;
  const fx = Math.max(0, Math.min(w.w - 1 - n, (x + w.halfX) / w.dx - 0.5)) / n;
  const fy = Math.max(0, Math.min(w.h - 1 - n, (w.halfY - y) / w.dy - 0.5)) / n;
  const c = Math.floor(fx) * n;
  const r = Math.floor(fy) * n;
  const u = fx - Math.floor(fx);
  const v = fy - Math.floor(fy);
  const i = r * w.w + c;
  const z = w.z;
  const b = z[i + n];
  const d = z[i + n * w.w];
  return (
    (u + v < 1
      ? z[i] + u * (b - z[i]) + v * (d - z[i])
      : z[i + n * w.w + n] + (1 - u) * (d - z[i + n * w.w + n]) + (1 - v) * (b - z[i + n * w.w + n])) / 10
  );
}

/** Normalizes a geometry piece with flat linear vertex color and shader tags: [instanceTint, nightGlow, pattern]. */
function tagged(
  g: THREE.BufferGeometry,
  rgb: readonly [number, number, number],
  tint = 0,
  glow = 0,
  pattern = 0,
): THREE.BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g.clone();
  if (!q.attributes.normal) q.computeVertexNormals();
  q.deleteAttribute('uv');
  const n = q.attributes.position.count;
  const col = new Float32Array(n * 3);
  const tag = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = rgb[0];
    col[i * 3 + 1] = rgb[1];
    col[i * 3 + 2] = rgb[2];
    tag[i * 3] = tint;
    tag[i * 3 + 1] = glow;
    tag[i * 3 + 2] = pattern;
  }
  q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  q.setAttribute('aTag', new THREE.BufferAttribute(tag, 3));
  if (q !== g) g.dispose();
  return q;
}

const boxPart = (w: number, h: number, l: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, l).translate(x, y, z);

/** Single front/back gable triangle closing the pitched roof wall cleanly. */
function gableTri(halfW: number, y0: number, y1: number, z: number, flip = false): THREE.BufferGeometry {
  const pos = flip
    ? new Float32Array([-halfW, y0, z, 0, y1, z, halfW, y0, z])
    : new Float32Array([-halfW, y0, z, halfW, y0, z, 0, y1, z]);
  const nz = flip ? -1 : 1;
  const nor = new Float32Array([0, 0, nz, 0, 0, nz, 0, 0, nz]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** Weathered timber wharf cottage / boatyard shed facing +Z, with clapboard walls, shingle roof, porch awning & lit windows. */
export function foghornCottageGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Sunk timber-and-stone wharf foundation plinth so hillside lots never expose gaps
    tagged(boxPart(6.1, 1.1, 4.3, 0, -0.35, 0), [0.18, 0.16, 0.14], 0, 0, 0),
    // Main clapboard walls (tinted via instanceColor in sage/cream/barn-red/navy)
    tagged(boxPart(6.0, 3.1, 4.2, 0, 1.75, 0), [0.95, 0.94, 0.92], 1, 0, 1),
    // Front & rear clapboard gable peaks
    tagged(gableTri(3.0, 3.3, 4.75, 2.1, false), [0.95, 0.94, 0.92], 1, 0, 1),
    tagged(gableTri(3.0, 3.3, 4.75, -2.1, true), [0.95, 0.94, 0.92], 1, 0, 1),
    // Pitched weathered cedar-shingle roof slabs with crisp coastal eaves overhang
    tagged(
      new THREE.BoxGeometry(3.65, 0.16, 4.9).rotateZ(0.455).translate(-1.62, 4.02, 0),
      [0.21, 0.18, 0.16],
      0,
      0,
      2,
    ),
    tagged(
      new THREE.BoxGeometry(3.65, 0.16, 4.9).rotateZ(-0.455).translate(1.62, 4.02, 0),
      [0.21, 0.18, 0.16],
      0,
      0,
      2,
    ),
    // Timber front porch deck, sloped porch awning & corner posts
    tagged(boxPart(4.5, 0.24, 1.35, 0, 0.22, 2.75), [0.27, 0.19, 0.13], 0, 0, 1),
    tagged(
      new THREE.BoxGeometry(4.7, 0.12, 1.5).rotateX(0.24).translate(0, 2.48, 2.74),
      [0.23, 0.20, 0.18],
      0,
      0,
      2,
    ),
    tagged(boxPart(0.14, 2.24, 0.14, -2.02, 1.34, 3.3), [0.68, 0.65, 0.59], 0, 0, 0),
    tagged(boxPart(0.14, 2.24, 0.14, 2.02, 1.34, 3.3), [0.68, 0.65, 0.59], 0, 0, 0),
    // Weathered brick stove chimney
    tagged(boxPart(0.56, 1.35, 0.56, 1.65, 4.45, -0.55), [0.36, 0.16, 0.12], 0, 0, 2),
    // Front timber plank door
    tagged(new THREE.PlaneGeometry(0.95, 2.0).translate(0, 1.24, 2.13), [0.22, 0.14, 0.09], 0, 0, 1),
    // Warm glowing windowpanes (dark coastal glass by day, warm amber panes at dusk/night)
    tagged(new THREE.PlaneGeometry(1.05, 1.05).translate(-1.55, 1.65, 2.13), [0.10, 0.14, 0.17], 0, 0.9, 3),
    tagged(new THREE.PlaneGeometry(1.05, 1.05).translate(1.55, 1.65, 2.13), [0.10, 0.14, 0.17], 0, 0.9, 3),
    tagged(
      new THREE.PlaneGeometry(1.15, 1.0).rotateY(Math.PI / 2).translate(3.03, 1.7, 0.2),
      [0.10, 0.14, 0.17],
      0,
      0.85,
      3,
    ),
    tagged(
      new THREE.PlaneGeometry(1.15, 1.0).rotateY(-Math.PI / 2).translate(-3.03, 1.7, 0.2),
      [0.10, 0.14, 0.17],
      0,
      0.85,
      3,
    ),
  ];
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

/** Cedar picket fence segment backed by wind-sculpted coastal Monterey cypress garden hedges. */
export function foghornHedgeGeometry(bare = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Three weathered cedar posts embedded -0.45 m for hillside slopes
    tagged(boxPart(0.14, 1.62, 0.14, -2.4, 0.36, 0.32), [0.38, 0.26, 0.17], 0, 0, 0),
    tagged(boxPart(0.14, 1.62, 0.14, 0, 0.36, 0.32), [0.38, 0.26, 0.17], 0, 0, 0),
    tagged(boxPart(0.14, 1.62, 0.14, 2.4, 0.36, 0.32), [0.38, 0.26, 0.17], 0, 0, 0),
    // Top cedar stringer rail + slatted cedar picket board
    tagged(boxPart(5.0, 0.09, 0.09, 0, 1.02, 0.32), [0.43, 0.30, 0.20], 0, 0, 0),
    tagged(boxPart(4.85, 0.96, 0.06, 0, 0.48, 0.35), [0.46, 0.33, 0.22], 0, 0, 4),
    // Two organic coastal Monterey cypress garden hedges tucked behind the fence (tinted via instanceColor)
    tagged(
      new THREE.IcosahedronGeometry(0.95, 0).scale(1.65, 1.15, 0.82).translate(-1.18, 0.72, -0.35),
      [0.95, 0.95, 0.95],
      1,
      0,
      5,
    ),
    tagged(
      new THREE.IcosahedronGeometry(0.88, 0).scale(1.55, 1.32, 0.85).translate(1.22, 0.82, -0.38),
      [0.88, 0.92, 0.86],
      1,
      0,
      5,
    ),
  ];
  if (bare) parts.length -= 2; // the hedge is made of leaves, in a mesh of its own
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

/** Warm amber harbor bollard lantern beside stacked wooden crab traps and a timber boat-rack trestle. */
export function foghornBollardGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Heavy weathered timber harbor bollard post
    tagged(boxPart(0.28, 1.35, 0.28, -0.88, 0.27, 0.06), [0.22, 0.16, 0.11], 0, 0, 1),
    // Warm amber harbor lantern globe (glows warmly at dusk/night via uNight)
    tagged(boxPart(0.22, 0.26, 0.22, -0.88, 1.06, 0.06), [0.74, 0.50, 0.22], 0, 1.25, 0),
    // Patinated bronze rain cap
    tagged(
      new THREE.ConeGeometry(0.24, 0.16, 4, 1, true).rotateY(Math.PI / 4).translate(-0.88, 1.26, 0.06),
      [0.14, 0.20, 0.18],
      0,
      0,
      0,
    ),
    // Two stacked wooden slatted crab traps
    tagged(boxPart(0.88, 0.44, 0.66, 0.18, 0.22, 0.04), [0.34, 0.24, 0.15], 0, 0, 4),
    tagged(
      new THREE.BoxGeometry(0.84, 0.42, 0.62).rotateY(0.22).translate(0.24, 0.65, -0.02),
      [0.31, 0.22, 0.14],
      0,
      0,
      4,
    ),
    // Painted crab-trap float buoy resting atop the stack (tinted via instanceColor)
    tagged(boxPart(0.20, 0.24, 0.20, 0.36, 0.96, 0.05), [0.95, 0.95, 0.95], 1, 0, 0),
    // Wooden skiff/oar boat-rack frame with weathered painted hull plank
    tagged(boxPart(0.12, 0.92, 0.72, 1.08, 0.36, -0.05), [0.29, 0.20, 0.13], 0, 0, 0),
    tagged(
      new THREE.BoxGeometry(1.15, 0.14, 0.48).rotateZ(-0.18).translate(1.18, 0.84, -0.05),
      [0.92, 0.92, 0.90],
      1,
      0,
      1,
    ),
  ];
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

/** Shared Foghorn Bay architectural material: photographed timber/foliage PBR, ground-contact AO, Fresnel windows & warm night glow. */
function foghornMaterial(
  key: string,
  roughness: number,
  surface: SurfaceName,
  wear: Wear,
  guard: string,
): THREE.MeshStandardMaterial {
  const mat = air(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0.04 }),
    key,
    (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aTag;\nvarying vec3 vTag;\nvarying vec3 vLp;')
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          vTag = aTag;
          vLp = position;
          #ifdef USE_INSTANCING_COLOR
            vColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, aTag.x);
          #endif`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTag;\nvarying vec3 vLp;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            float pat = vTag.z;
            float groundAo = mix(0.58, 1.0, smoothstep(-0.05, 0.50, vLp.y));
            if (pat > 0.5 && pat < 1.5) {
              // Horizontal clapboard timber siding shadow lines
              float plank = fract(vLp.y * 5.2);
              float seam = smoothstep(0.0, 0.16, plank);
              float grain = 0.94 + 0.12 * sin(vLp.x * 11.0 + vLp.z * 9.0 + floor(vLp.y * 5.2) * 3.7);
              diffuseColor.rgb *= mix(0.76, 1.04, seam) * grain * groundAo;
            } else if (pat >= 1.5 && pat < 2.5) {
              // Weathered roof shingles & brick courses
              float row = floor(vLp.y * 4.5 + abs(vLp.x) * 2.2);
              float col = fract((vLp.z + vLp.x) * 2.8 + mod(row, 2.0) * 0.5);
              float tile = smoothstep(0.04, 0.12, col) * smoothstep(0.04, 0.14, fract(vLp.y * 4.5));
              diffuseColor.rgb *= mix(0.72, 1.06, tile);
            } else if (pat >= 2.5 && pat < 3.5) {
              // Warm mullioned cottage windowpanes
              float mx = abs(fract(vLp.x * 1.9) - 0.5);
              float my = abs(fract(vLp.y * 1.9) - 0.5);
              float bar = step(0.44, max(mx, my));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.52, 0.46), bar);
            } else if (pat >= 3.5 && pat < 4.5) {
              // Vertical cedar fence pickets & wooden crab-trap slats
              float slat = fract((vLp.x + vLp.z) * 5.4);
              diffuseColor.rgb *= mix(0.48, 1.06, smoothstep(0.10, 0.24, slat)) * groundAo;
            } else if (pat >= 4.5) {
              // Dappled Monterey cypress needle foliage
              float dapple = 0.80 + 0.34 * sin(vLp.x * 8.5 + vLp.y * 6.0) * cos(vLp.z * 9.2 - vLp.y * 5.0);
              diffuseColor.rgb *= dapple * groundAo;
            } else if (vTag.y < 0.1) {
              diffuseColor.rgb *= groundAo;
            }
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vTag.z >= 2.5 && vTag.z < 3.5) roughnessFactor = 0.12;`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          if (vTag.z >= 2.5 && vTag.z < 3.5) {
            vec3 wV = normalize(vWp - cameraPosition);
            vec3 wN = normalize(inverseTransformDirection(normal, viewMatrix));
            float wFres = pow(1.0 - clamp(dot(wN, -wV), 0.0, 1.0), 3.4);
            vec3 wRef = reflect(wV, wN);
            reflectedLight.indirectSpecular += skyBase(normalize(vec3(wRef.x, max(wRef.y, 0.04) + 0.06, wRef.z))) * mix(0.22, 0.88, wFres);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `{
            float winMask = 1.0;
            if (vTag.z >= 2.5 && vTag.z < 3.5) {
              float mx = abs(fract(vLp.x * 1.9) - 0.5);
              float my = abs(fract(vLp.y * 1.9) - 0.5);
              winMask = 1.0 - step(0.44, max(mx, my));
            }
            if (vTag.z >= 4.5) {
              float sunUp = smoothstep(0.02, 0.25, uKey.y) * (1.0 - uNight);
              vec3 hV = normalize(vWp - cameraPosition);
              float sss = pow(clamp(dot(hV, uKey) * 0.5 + 0.5, 0.0, 1.0), 2.5) * smoothstep(0.15, 0.85, vLp.y);
              totalEmissiveRadiance += uSunC * vec3(0.045, 0.095, 0.024) * sunUp * sss;
            }
            totalEmissiveRadiance += uNight * vTag.y * winMask * vec3(1.0, 0.68, 0.30) * 3.1;
            totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.60, 0.28) * 0.14;
          }`,
        );
    },
  );
  dress(mat, surface, wear);
  const before = mat.onBeforeCompile;
  const cacheKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('if (uSfK > 0.0) {', `if (uSfK > 0.0 && (${guard})) {`);
  };
  mat.customProgramCacheKey = () => `${cacheKey}|fog-guard`;
  mat.needsUpdate = true;
  return mat;
}

/** Places a single instance transform (matching city.ts bearing convention: local +Z faces world bearing `a`). */
function writeMatrix(arr: Float32Array, index: number, p: Placement) {
  const s = Math.sin(p.a);
  const c = Math.cos(p.a);
  const o = index * 16;
  arr[o] = -c * p.sx;
  arr[o + 1] = 0;
  arr[o + 2] = -s * p.sx;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = p.sy;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = s * p.sz;
  arr[o + 9] = 0;
  arr[o + 10] = -c * p.sz;
  arr[o + 11] = 0;
  arr[o + 12] = p.x;
  arr[o + 13] = p.z;
  arr[o + 14] = -p.y;
  arr[o + 15] = 1;
}

/**
 * Foghorn Bay regional roadside & waterfront dressing (C-04c).
 * Active ONLY on `w.meta.id === 'foghorn'` when `next() && !light()`.
 */
export class FoghornStreets {
  readonly group = new THREE.Group();
  readonly active: boolean;

  private readonly w: World;
  private readonly city: City;
  private readonly reach: number;
  private readonly cottagesMesh: THREE.InstancedMesh | null = null;
  private readonly hedgesMesh: THREE.InstancedMesh | null = null;
  /** The hedges behind the fences, on Full. */
  private readonly leafMesh: THREE.InstancedMesh | null = null;
  private readonly bollardsMesh: THREE.InstancedMesh | null = null;
  private readonly cottageTris: number = 0;
  private readonly hedgeTris: number = 0;
  private readonly bollardTris: number = 0;
  private readonly patches = new Map<string, PatchData>();
  private readonly tmpColor = new THREE.Color();
  private lastX = NaN;
  private lastY = NaN;
  private disposed = false;

  constructor(w: World, city: City, low = false) {
    this.w = w;
    this.city = city;
    this.active = w.meta.id === 'foghorn' && next() && !light();
    this.reach = low ? 260 : 380;
    if (!this.active) return;

    const maxCottages = low ? 20 : 32;
    const maxHedges = low ? 26 : 40;
    const maxBollards = low ? 24 : 36;

    const cg = foghornCottageGeometry();
    const hg = foghornHedgeGeometry(!low), leaf = low ? null : hedgeShape(4.5, 1.45, 1.0, 130, 7).translate(0, 0, -0.42);
    const bg = foghornBollardGeometry();
    this.cottageTris = cg.attributes.position.count / 3;
    this.hedgeTris = (hg.attributes.position.count + (leaf?.attributes.position.count ?? 0)) / 3;
    this.bollardTris = bg.attributes.position.count / 3;

    const makePool = (g: THREE.BufferGeometry, mat: THREE.Material, cap: number, cast: boolean) => {
      const m = new THREE.InstancedMesh(g, mat, cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.castShadow = cast && !low;
      this.group.add(m);
      return m;
    };

    this.cottagesMesh = makePool(
      cg,
      foghornMaterial('foghorn-cottage', 0.80, 'boardwall', { tint: 0.90, bump: 0.95, vary: true }, 'vTag.y < 0.1 && (vTag.z < 2.5 || vTag.z >= 3.5)'),
      maxCottages,
      true,
    );
    this.hedgesMesh = makePool(
      hg,
      foghornMaterial('foghorn-hedge', 0.88, 'hedge', { tint: 0.78, bump: 1.15, vary: true }, 'vTag.z >= 4.5'),
      maxHedges,
      false,
    );
    if (leaf) this.leafMesh = makePool(leaf, leafyMaterial(), maxHedges, true);
    this.bollardsMesh = makePool(
      bg,
      foghornMaterial('foghorn-bollard', 0.74, 'decking', { tint: 0.85, bump: 1.0 }, 'vTag.y < 0.1'),
      maxBollards,
      false,
    );
  }

  /** Lazily generates deterministic roadside yard & waterfront placements for one 200 m patch. */
  private buildPatch(pi: number, pj: number): PatchData {
    const key = `${pi},${pj}`;
    const cached = this.patches.get(key);
    if (cached) return cached;

    const cottages: Placement[] = [];
    const hedges: Placement[] = [];
    const bollards: Placement[] = [];
    const cx = (pi + 0.5) * PATCH;
    const cy = (pj + 0.5) * PATCH;
    const kerbs = this.city.kerbs;

    const farEnough = (list: Placement[], x: number, y: number, minD: number) => {
      const minD2 = minD * minD;
      for (const p of list) {
        const dx = p.x - x;
        const dy = p.y - y;
        if (dx * dx + dy * dy < minD2) return false;
      }
      return true;
    };

    let segIdx = 0;
    for (const q of this.city.pieces(cx, cy, PATCH * 0.55)) {
      const mx = (q.ax + q.bx) * 0.5;
      const my = (q.ay + q.by) * 0.5;
      if (Math.floor(mx / PATCH) !== pi || Math.floor(my / PATCH) !== pj) continue;
      if (q.kind === 2) continue;
      segIdx++;

      const dx = q.bx - q.ax;
      const dy = q.by - q.ay;
      const len = Math.hypot(dx, dy);
      if (len < 3) continue;
      const nx = dy / len;
      const ny = -dx / len;

      for (const side of [-1, 1] as const) {
        const seedA = Math.round(mx * 3) + side * 17;
        const seedB = Math.round(my * 3) + segIdx * 31;
        const roll = chance(seedA, seedB, 11);
        const face = Math.atan2(-nx * side, -ny * side);

        // 1. Weathered timber wharf cottages & boatyard sheds on open lots
        if (roll < 0.24) {
          const off = q.half + 5.6 + chance(seedA, seedB, 12) * 2.2;
          const x = mx + nx * side * off;
          const y = my + ny * side * off;
          const h = this.w.height(x, y);
          if (
            h > 0.75 &&
            kerbs.edge(x, y) > 3.2 &&
            !this.city.housed(x, y, 3.8) &&
            !this.city.paved(x, y) &&
            farEnough(cottages, x, y, 17)
          ) {
            const hf = this.w.height(x - nx * side * 2.4, y - ny * side * 2.4);
            const hb = this.w.height(x + nx * side * 2.4, y + ny * side * 2.4);
            if (hf > 0.4 && hb > 0.4 && Math.abs(hf - hb) < 2.8) {
              const sc = 0.88 + chance(seedA, seedB, 13) * 0.28;
              cottages.push({
                x,
                y,
                z: drawnGround(this.w, x, y),
                a: face + (chance(seedA, seedB, 14) - 0.5) * 0.14,
                sx: sc * (0.9 + chance(seedA, seedB, 15) * 0.22),
                sy: 0.92 + chance(seedA, seedB, 16) * 0.22,
                sz: sc,
                color: COTTAGE_COLORS[Math.floor(chance(seedA, seedB, 17) * COTTAGE_COLORS.length)],
              });
              continue;
            }
          }
        }

        // 2. Cedar picket fences & coastal Monterey cypress garden hedges framing yards along roads
        if (roll >= 0.22 && roll < 0.58) {
          const off = q.half + 3.0 + chance(seedA, seedB, 21) * 1.4;
          const x = mx + nx * side * off;
          const y = my + ny * side * off;
          const h = this.w.height(x, y);
          if (
            h > 0.65 &&
            kerbs.edge(x, y) > 2.3 &&
            !this.city.housed(x, y, 1.3) &&
            !this.city.paved(x, y) &&
            farEnough(hedges, x, y, 12.5) &&
            farEnough(cottages, x, y, 4.4)
          ) {
            hedges.push({
              x,
              y,
              z: drawnGround(this.w, x, y),
              a: face,
              sx: 0.9 + chance(seedA, seedB, 22) * 0.25,
              sy: 0.88 + chance(seedA, seedB, 23) * 0.28,
              sz: 0.9 + chance(seedA, seedB, 24) * 0.22,
              color: CYPRESS_COLORS[Math.floor(chance(seedA, seedB, 25) * CYPRESS_COLORS.length)],
            });
            continue;
          }
        }

        // 3. Warm amber harbor bollard lanterns & wooden crab-trap / boat-rack stacks along waterfront streets
        if (roll >= 0.54 && roll < 0.86) {
          const off = q.half + 2.7 + chance(seedA, seedB, 31) * 1.5;
          const x = mx + nx * side * off;
          const y = my + ny * side * off;
          const h = this.w.height(x, y);
          if (
            h > 0.6 &&
            h < 18 &&
            kerbs.edge(x, y) > 2.25 &&
            !this.city.housed(x, y, 1.4) &&
            !this.city.paved(x, y) &&
            farEnough(bollards, x, y, 14) &&
            farEnough(cottages, x, y, 3.8) &&
            farEnough(hedges, x, y, 3.2)
          ) {
            const sc = 0.9 + chance(seedA, seedB, 32) * 0.22;
            bollards.push({
              x,
              y,
              z: drawnGround(this.w, x, y),
              a: face + (chance(seedA, seedB, 33) - 0.5) * 0.35,
              sx: sc,
              sy: sc,
              sz: sc,
              color: BOLLARD_ACCENTS[Math.floor(chance(seedA, seedB, 34) * BOLLARD_ACCENTS.length)],
            });
          }
        }
      }
    }

    if (this.patches.size >= KEEP_PATCHES) {
      const oldest = this.patches.keys().next().value;
      if (oldest !== undefined) this.patches.delete(oldest);
    }
    const data: PatchData = { cottages, hedges, bollards };
    this.patches.set(key, data);
    return data;
  }

  /** Lazily updates visible roadside yards & waterfront props around `(camX, camY)`. */
  update(camX: number, camY: number): void {
    if (!this.active || this.disposed || !this.cottagesMesh || !this.hedgesMesh || !this.bollardsMesh) return;
    if (!Number.isNaN(this.lastX) && Math.hypot(camX - this.lastX, camY - this.lastY) < MOVE_THRESHOLD) return;
    this.lastX = camX;
    this.lastY = camY;

    const R = this.reach;
    const R2 = R * R;
    const i0 = Math.floor((camX - R) / PATCH);
    const i1 = Math.floor((camX + R) / PATCH);
    const j0 = Math.floor((camY - R) / PATCH);
    const j1 = Math.floor((camY + R) / PATCH);

    const nearC: { p: Placement; d2: number }[] = [];
    const nearH: { p: Placement; d2: number }[] = [];
    const nearB: { p: Placement; d2: number }[] = [];

    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const pd = this.buildPatch(i, j);
        for (const p of pd.cottages) {
          const d2 = (p.x - camX) ** 2 + (p.y - camY) ** 2;
          if (d2 < R2) nearC.push({ p, d2 });
        }
        for (const p of pd.hedges) {
          const d2 = (p.x - camX) ** 2 + (p.y - camY) ** 2;
          if (d2 < R2) nearH.push({ p, d2 });
        }
        for (const p of pd.bollards) {
          const d2 = (p.x - camX) ** 2 + (p.y - camY) ** 2;
          if (d2 < R2) nearB.push({ p, d2 });
        }
      }
    }

    const upload = (mesh: THREE.InstancedMesh, list: { p: Placement; d2: number }[]) => {
      list.sort((a, b) => a.d2 - b.d2);
      const cap = mesh.instanceMatrix.count;
      const count = Math.min(cap, list.length);
      const matArr = mesh.instanceMatrix.array as Float32Array;
      const colArr = mesh.instanceColor!.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const p = list[i].p;
        writeMatrix(matArr, i, p);
        this.tmpColor.setHex(p.color);
        if (mesh === this.leafMesh) this.tmpColor.multiplyScalar(0.9);
        const shade = 0.92 + 0.16 * chance(Math.round(p.x), Math.round(p.y), 99);
        colArr[i * 3] = this.tmpColor.r * shade;
        colArr[i * 3 + 1] = this.tmpColor.g * shade;
        colArr[i * 3 + 2] = this.tmpColor.b * shade;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    };

    upload(this.cottagesMesh, nearC);
    upload(this.hedgesMesh, nearH);
    if (this.leafMesh) upload(this.leafMesh, nearH);
    upload(this.bollardsMesh, nearB);
  }

  /** Reports current active counts and visible triangle load for diagnostics & tests. */
  stats(): FoghornStats {
    const cottages = this.cottagesMesh?.count ?? 0;
    const hedges = this.hedgesMesh?.count ?? 0;
    const bollards = this.bollardsMesh?.count ?? 0;
    return {
      active: this.active && !this.disposed,
      cottages,
      hedges,
      bollards,
      visibleTris: Math.round(cottages * this.cottageTris + hedges * this.hedgeTris + bollards * this.bollardTris),
      patches: this.patches.size,
    };
  }

  /** Releases geometries, materials, instanced meshes, and cached patches cleanly. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of [this.cottagesMesh, this.hedgesMesh, this.leafMesh, this.bollardsMesh]) {
      if (!m) continue;
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.group.clear();
    this.patches.clear();
    this.lastX = NaN;
    this.lastY = NaN;
  }
}
