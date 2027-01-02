// The Great Leaks' streets (C-04d, behind ?look=next on Balanced & Full; skipped on Light and other maps):
// Lazily dresses lakeside harbor & town streets near the camera with three lightweight InstancedMeshes:
// 1. Corrugated steel twin grain silos & red-brick mill warehouses near industrial waterfront streets
// 2. Octagonal white-painted lakeside park gazebos & brick street planters in town squares and parks
// 3. Classic Great Lakes town street banners & double-globe cast-iron lamp posts with warm emissive globes at night
import { lotsOf } from './lots.ts';
import { turfed } from './turf.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PATCH, chance } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { U, air } from './atmosphere.ts';
import { dress } from './surfaces.ts';
import type { SurfaceName, Wear } from './surfaces.ts';

/** Upper bound on visible triangles across all three Great Leaks street pools. */
export const LEAKS_BUDGET = 12_000;

export interface LeaksStats {
  active: boolean;
  mills: number;
  gazebos: number;
  banners: number;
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
  mills: Placement[];
  gazebos: Placement[];
  banners: Placement[];
}

const BRICK_COLORS = [0x8c3c2e, 0x7a342a, 0x9b5438, 0x6d332c] as const;
const SHRUB_COLORS = [0x2f5a34, 0x3d6b38, 0x274c31, 0x4a7039] as const;
const BANNER_COLORS = [0x1f3f6e, 0x8c2930, 0x25573c, 0xb88628] as const;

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

/** Open-ended 4-sided column (8 tris) for lean gazebo posts & structural piers. */
const postPart = (r: number, h: number, x: number, y: number, z: number) =>
  new THREE.CylinderGeometry(r, r, h, 4, 1, true).rotateY(Math.PI / 4).translate(x, y, z);

/** Corrugated steel twin grain silos & red-brick mill warehouse with clerestory roof & glowing factory windows. */
export function leaksMillGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Twin corrugated galvanized-steel grain silos (open cylinders + conical steel caps)
    tagged(
      new THREE.CylinderGeometry(1.22, 1.24, 12.8, 10, 1, true).translate(-4.1, 5.6, 0),
      [0.54, 0.56, 0.58],
      0,
      0,
      2,
    ),
    tagged(
      new THREE.CylinderGeometry(1.22, 1.24, 12.8, 10, 1, true).translate(-1.5, 5.6, 0),
      [0.51, 0.54, 0.57],
      0,
      0,
      2,
    ),
    tagged(new THREE.ConeGeometry(1.32, 1.45, 10, 1, true).translate(-4.1, 12.72, 0), [0.46, 0.49, 0.52], 0, 0, 2),
    tagged(new THREE.ConeGeometry(1.32, 1.45, 10, 1, true).translate(-1.5, 12.72, 0), [0.46, 0.49, 0.52], 0, 0, 2),
    // Elevated steel headhouse & grain chute gallery bridging both silos
    tagged(boxPart(4.2, 1.45, 1.35, -2.8, 12.6, 0), [0.36, 0.39, 0.42], 0, 0, 2),
    // Red-brick mill warehouse (tinted per-instance in kiln brick reds via instanceColor)
    tagged(boxPart(6.4, 6.8, 5.2, 2.55, 2.6, 0), [0.95, 0.94, 0.92], 1, 0, 1),
    // Dark tar-and-tin roof deck + raised clerestory monitor ridge
    tagged(boxPart(6.7, 0.35, 5.5, 2.55, 6.15, 0), [0.16, 0.17, 0.19], 0, 0, 0),
    tagged(boxPart(4.8, 1.15, 2.1, 2.55, 6.85, 0), [0.22, 0.23, 0.25], 0, 0, 2),
    // Industrial loading dock awning & concrete apron
    tagged(boxPart(5.6, 0.22, 1.5, 2.55, 2.95, 3.2), [0.26, 0.27, 0.29], 0, 0, 0),
    // Warm glowing factory & clerestory windows
    tagged(new THREE.PlaneGeometry(4.8, 1.15).translate(2.55, 4.55, 2.63), [0.12, 0.15, 0.18], 0, 0.85, 3),
    tagged(new THREE.PlaneGeometry(4.2, 0.65).translate(2.55, 6.85, 1.08), [0.12, 0.15, 0.18], 0, 0.95, 3),
    tagged(
      new THREE.PlaneGeometry(3.4, 1.15).rotateY(Math.PI / 2).translate(5.78, 4.55, 0),
      [0.12, 0.15, 0.18],
      0,
      0.8,
      3,
    ),
    tagged(new THREE.PlaneGeometry(4.8, 1.15).rotateY(Math.PI).translate(2.55, 4.55, -2.63), [0.12, 0.15, 0.18], 0, 0.75, 3),
  ];
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

/** Octagonal white-painted lakeside park gazebo with hanging lantern & flanking red-brick street planter. */
export function leaksGazeboGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Raised octagonal limestone & timber deck plinth (sunk -0.55 m into ground)
    tagged(new THREE.CylinderGeometry(2.15, 2.25, 1.05, 8).translate(0, -0.04, 0), [0.52, 0.50, 0.46], 0, 0, 0),
    // Four crisp white-painted corner gazebo posts
    tagged(postPart(0.09, 2.55, -1.32, 1.72, -1.32), [0.84, 0.83, 0.80], 0, 0, 0),
    tagged(postPart(0.09, 2.55, 1.32, 1.72, -1.32), [0.84, 0.83, 0.80], 0, 0, 0),
    tagged(postPart(0.09, 2.55, -1.32, 1.72, 1.32), [0.84, 0.83, 0.80], 0, 0, 0),
    tagged(postPart(0.09, 2.55, 1.32, 1.72, 1.32), [0.84, 0.83, 0.80], 0, 0, 0),
    // White octagonal balustrade spindle railing
    tagged(new THREE.CylinderGeometry(1.92, 1.92, 0.72, 8, 1, true).translate(0, 0.86, 0), [0.82, 0.81, 0.78], 0, 0, 4),
    // Octagonal pitched slate-shingle gazebo roof & white cupola finial
    tagged(new THREE.ConeGeometry(2.58, 1.48, 8, 1, true).translate(0, 3.72, 0), [0.19, 0.23, 0.26], 0, 0, 0),
    tagged(new THREE.ConeGeometry(0.28, 0.48, 4, 1, true).translate(0, 4.58, 0), [0.86, 0.85, 0.82], 0, 0, 0),
    // Warm amber lantern suspended under gazebo eaves
    tagged(new THREE.OctahedronGeometry(0.18, 0).translate(0, 2.74, 0), [0.76, 0.56, 0.26], 0, 1.15, 0),
    // Flanking red-brick street planter box + evergreen park shrub (shrub tinted via instanceColor)
    tagged(boxPart(1.38, 1.05, 1.38, 3.1, 0.17, 0.35), [0.46, 0.18, 0.14], 0, 0, 1),
    tagged(
      new THREE.IcosahedronGeometry(0.68, 0).scale(1.12, 0.92, 1.12).translate(3.1, 0.92, 0.35),
      [0.95, 0.95, 0.95],
      1,
      0,
      5,
    ),
  ];
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

/** Classic Great Lakes cast-iron double-globe lamp post with hanging town street banner. */
export function leaksBannerLampGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Cast-iron fluted pedestal & tapered lamp post
    tagged(new THREE.CylinderGeometry(0.13, 0.22, 1.25, 6, 1, true).translate(0, 0.27, 0), [0.06, 0.08, 0.08], 0, 0, 0),
    tagged(new THREE.CylinderGeometry(0.055, 0.09, 4.35, 6, 1, true).translate(0, 2.72, 0), [0.07, 0.09, 0.09], 0, 0, 0),
    // Classic cast-iron crossbar arm supporting twin frosted globes
    tagged(boxPart(1.32, 0.08, 0.08, 0, 4.86, 0), [0.06, 0.08, 0.08], 0, 0, 0),
    // Twin frosted warm-emissive lamp globes (glow warmly at night via uNight)
    tagged(new THREE.IcosahedronGeometry(0.21, 0).translate(-0.58, 5.08, 0), [0.88, 0.80, 0.62], 0, 1.35, 0),
    tagged(new THREE.IcosahedronGeometry(0.21, 0).translate(0.58, 5.08, 0), [0.88, 0.80, 0.62], 0, 1.35, 0),
    // Banner steel bracket arm + double-sided Great Lakes town street banner (tinted via instanceColor)
    tagged(boxPart(0.76, 0.045, 0.045, 0.41, 3.92, 0), [0.08, 0.10, 0.10], 0, 0, 0),
    tagged(new THREE.PlaneGeometry(0.64, 1.34).translate(0.44, 3.24, 0.01), [0.95, 0.95, 0.95], 1, 0, 6),
    tagged(
      new THREE.PlaneGeometry(0.64, 1.34).rotateY(Math.PI).translate(0.44, 3.24, -0.01),
      [0.95, 0.95, 0.95],
      1,
      0,
      6,
    ),
  ];
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

/** Shared Great Leaks material: photographed brick/concrete/zinc PBR, ground-contact AO, metallic silos, Fresnel glass & night glow. */
function leaksMaterial(
  key: string,
  roughness: number,
  metalness: number,
  flutter: boolean,
  surface: SurfaceName,
  wear: Wear,
  guard: string,
): THREE.MeshStandardMaterial {
  const mat = air(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness }),
    key,
    (s) => {
      if (flutter) s.uniforms.uT = U.uT;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nattribute vec3 aTag;\nvarying vec3 vTag;\nvarying vec3 vLp;${flutter ? '\nuniform float uT;' : ''}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          ${
            flutter
              ? `if (aTag.z > 5.5) {
                  float drop = clamp((3.92 - position.y) / 1.34, 0.0, 1.0);
                  float phase = float(gl_InstanceID) * 1.7 + position.x * 2.4;
                  transformed.z += sin(uT * 3.1 + phase) * 0.075 * drop * drop;
                }`
              : ''
          }`,
        )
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
              // Great Lakes red-brick mill & planter running-bond courses
              float row = floor(vLp.y * 5.8);
              float bx = fract((vLp.x + vLp.z) * 2.4 + mod(row, 2.0) * 0.5);
              float by = fract(vLp.y * 5.8);
              float mortar = smoothstep(0.05, 0.13, bx) * smoothstep(0.08, 0.18, by);
              float tone = 0.88 + 0.22 * fract(sin(row * 17.3 + floor((vLp.x + vLp.z) * 2.4) * 31.7) * 437.5);
              diffuseColor.rgb = mix(vec3(0.42, 0.39, 0.35), diffuseColor.rgb * tone, mortar) * groundAo;
            } else if (pat >= 1.5 && pat < 2.5) {
              // Corrugated steel grain-silo vertical ribs & horizontal lap seams
              float ang = atan(vLp.z, vLp.x + 2.8);
              float rib = 0.84 + 0.24 * sin((vLp.x * 18.0 + vLp.z * 18.0) + ang * 16.0);
              float ring = smoothstep(0.02, 0.08, fract(vLp.y * 0.55));
              diffuseColor.rgb *= rib * mix(0.74, 1.0, ring) * groundAo;
            } else if (pat >= 2.5 && pat < 3.5) {
              // Industrial factory sash window mullions
              float gx = abs(fract(vLp.x * 1.4) - 0.5);
              float gy = abs(fract(vLp.y * 2.1) - 0.5);
              float sash = step(0.43, max(gx, gy));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.17, 0.18), sash);
            } else if (pat >= 3.5 && pat < 4.5) {
              // White gazebo vertical spindle balusters
              float sp = fract((vLp.x + vLp.z) * 4.8);
              diffuseColor.rgb *= mix(0.58, 1.04, smoothstep(0.14, 0.30, sp)) * groundAo;
            } else if (pat >= 4.5 && pat < 5.5) {
              // Planter evergreen foliage dappling
              float dapple = 0.82 + 0.30 * sin(vLp.x * 9.5 + vLp.y * 7.0) * cos(vLp.z * 8.5);
              diffuseColor.rgb *= dapple;
            } else if (pat >= 5.5) {
              // Great Lakes town banner cream border & gold heraldic center band
              float edge = step(0.24, abs(vLp.x - 0.44)) + step(0.56, abs(vLp.y - 3.24));
              float band = step(abs(vLp.y - 3.24), 0.14);
              float weave = 0.96 + 0.05 * sin(vLp.x * 58.0) * sin(vLp.y * 58.0);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.72, 0.34), band * 0.85);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.78), clamp(edge, 0.0, 1.0) * 0.78) * weave;
            } else if (vTag.y < 0.1) {
              diffuseColor.rgb *= groundAo;
            }
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vTag.z >= 1.5 && vTag.z < 2.5) roughnessFactor = 0.32;
          else if (vTag.z >= 2.5 && vTag.z < 3.5) roughnessFactor = 0.14;`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          if (vTag.z >= 1.5 && vTag.z < 2.5) metalnessFactor = 0.72;`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          if (vTag.z >= 2.5 && vTag.z < 3.5) {
            vec3 wV = normalize(vWp - cameraPosition);
            vec3 wN = normalize(inverseTransformDirection(normal, viewMatrix));
            float wFres = pow(1.0 - clamp(dot(wN, -wV), 0.0, 1.0), 3.4);
            vec3 wRef = reflect(wV, wN);
            reflectedLight.indirectSpecular += skyBase(normalize(vec3(wRef.x, max(wRef.y, 0.04) + 0.06, wRef.z))) * mix(0.20, 0.85, wFres);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `{
            float winMask = 1.0;
            if (vTag.z >= 2.5 && vTag.z < 3.5) {
              float gx = abs(fract(vLp.x * 1.4) - 0.5);
              float gy = abs(fract(vLp.y * 2.1) - 0.5);
              winMask = 1.0 - step(0.43, max(gx, gy));
            }
            if (vTag.z >= 5.5) {
              float sunUp = smoothstep(0.05, 0.30, uKey.y) * (1.0 - uNight);
              totalEmissiveRadiance += diffuseColor.rgb * uSunC * 0.05 * sunUp;
            }
            totalEmissiveRadiance += uNight * vTag.y * winMask * vec3(1.0, 0.74, 0.38) * 3.3;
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
  mat.customProgramCacheKey = () => `${cacheKey}|leaks-guard`;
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
 * The Great Leaks regional lakeside street & waterfront dressing (C-04d).
 * Active ONLY on `w.meta.id === 'great-leaks'` when `next() && !light()`.
 */
export class LeaksStreets {
  readonly group = new THREE.Group();
  readonly active: boolean;

  private readonly w: World;
  private readonly city: City;
  private readonly reach: number;
  private readonly millsMesh: THREE.InstancedMesh | null = null;
  private readonly gazebosMesh: THREE.InstancedMesh | null = null;
  private readonly bannersMesh: THREE.InstancedMesh | null = null;
  private readonly millTris: number = 0;
  private readonly gazeboTris: number = 0;
  private readonly bannerTris: number = 0;
  private readonly patches = new Map<string, PatchData>();
  private readonly tmpColor = new THREE.Color();
  private lastX = NaN;
  private lastY = NaN;
  private disposed = false;

  constructor(w: World, city: City, low = false) {
    this.w = w;
    this.city = city;
    this.active = w.meta.id === 'great-leaks' && next() && !light();
    this.reach = low ? 260 : 380;
    if (!this.active) return;

    const maxMills = low ? 15 : 22;
    const maxGazebos = low ? 18 : 28;
    const maxBanners = low ? 30 : 44;

    const mg = leaksMillGeometry();
    const gg = leaksGazeboGeometry();
    const bg = leaksBannerLampGeometry();
    this.millTris = mg.attributes.position.count / 3;
    this.gazeboTris = gg.attributes.position.count / 3;
    this.bannerTris = bg.attributes.position.count / 3;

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

    this.millsMesh = makePool(
      mg,
      leaksMaterial('leaks-mill', 0.62, 0.28, false, 'brick', { tint: 0.78, bump: 1.05, vary: true }, 'vTag.z > 0.5 && vTag.z < 1.5'),
      maxMills,
      true,
    );
    this.gazebosMesh = makePool(
      gg,
      leaksMaterial('leaks-gazebo', 0.78, 0.04, false, 'concrete', { tint: 0.90, bump: 0.85, vary: true }, 'vTag.y < 0.1 && vTag.z < 4.5'),
      maxGazebos,
      true,
    );
    this.bannersMesh = makePool(
      bg,
      leaksMaterial('leaks-banner', 0.40, 0.62, true, 'zinc', { tint: 0.78, bump: 0.75, vary: true }, 'vTag.y < 0.1 && vTag.z < 5.5'),
      maxBanners,
      false,
    );
  }

  /** Lazily generates deterministic Great Lakes harbor & town placements for one 200 m patch. */
  private buildPatch(pi: number, pj: number): PatchData {
    const key = `${pi},${pj}`;
    const cached = this.patches.get(key);
    if (cached) return cached;

    const mills: Placement[] = [];
    const gazebos: Placement[] = [];
    const banners: Placement[] = [];
    const cx = (pi + 0.5) * PATCH;
    const cy = (pj + 0.5) * PATCH;
    const kerbs = this.city.kerbs;

    const lots = turfed() ? lotsOf(this.w, this.city) : null, [few, from, to] = lots ? [0.09, 0.28, 0.38] : [0.22, 0.20, 0.50], clear = (x: number, y: number, r: number) => !lots?.taken(x, y, r); // on Full, fewer silos and bandstands, and none where lots.ts has laid something out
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
        const seedA = Math.round(mx * 3) + side * 23;
        const seedB = Math.round(my * 3) + segIdx * 37;
        const roll = chance(seedA, seedB, 41);
        const face = Math.atan2(-nx * side, -ny * side);

        // 1. Corrugated steel twin grain silos & red-brick mill warehouses near waterfront streets
        if (roll < few) {
          const off = q.half + 8.4 + chance(seedA, seedB, 42) * 3.4;
          const x = mx + nx * side * off;
          const y = my + ny * side * off;
          const h = this.w.height(x, y);
          if (
            h > 0.7 &&
            h < 14 &&
            kerbs.edge(x, y) > 4.2 &&
            !this.city.housed(x, y, 5.8) &&
            !this.city.paved(x, y) &&
            clear(x, y, 6) &&
            farEnough(mills, x, y, 40)
          ) {
            const hl = this.w.height(x - ny * 4.5, y + nx * 4.5);
            const hr = this.w.height(x + ny * 4.5, y - nx * 4.5);
            if (hl > 0.4 && hr > 0.4 && Math.abs(hl - hr) < 2.2) {
              const sc = 0.88 + chance(seedA, seedB, 43) * 0.24;
              mills.push({
                x,
                y,
                z: drawnGround(this.w, x, y),
                a: face,
                sx: sc,
                sy: 0.9 + chance(seedA, seedB, 44) * 0.26,
                sz: sc,
                color: BRICK_COLORS[Math.floor(chance(seedA, seedB, 45) * BRICK_COLORS.length)],
              });
              continue;
            }
          }
        }

        // 2. Octagonal white-painted lakeside park gazebos & brick street planters
        if (roll >= from && roll < to) {
          const off = q.half + 5.0 + chance(seedA, seedB, 51) * 2.8;
          const x = mx + nx * side * off;
          const y = my + ny * side * off;
          const h = this.w.height(x, y);
          if (
            h > 0.7 &&
            kerbs.edge(x, y) > 2.8 &&
            !this.city.housed(x, y, 3.4) &&
            !this.city.paved(x, y) &&
            clear(x, y, 3.4) &&
            farEnough(gazebos, x, y, 28) &&
            farEnough(mills, x, y, 14)
          ) {
            const sc = 0.9 + chance(seedA, seedB, 52) * 0.22;
            gazebos.push({
              x,
              y,
              z: drawnGround(this.w, x, y),
              a: face + (chance(seedA, seedB, 53) - 0.5) * 0.35,
              sx: sc,
              sy: sc,
              sz: sc,
              color: SHRUB_COLORS[Math.floor(chance(seedA, seedB, 54) * SHRUB_COLORS.length)],
            });
            continue;
          }
        }

        // 3. Classic Great Lakes town street banners & double-globe cast-iron lamp posts
        if (roll >= 0.48 && roll < 0.88) {
          const off = q.half + 2.55 + chance(seedA, seedB, 61) * 0.85;
          const x = mx + nx * side * off;
          const y = my + ny * side * off;
          const h = this.w.height(x, y);
          if (
            h > 0.65 &&
            kerbs.edge(x, y) > 2.25 &&
            !this.city.housed(x, y, 1.0) &&
            !this.city.paved(x, y) &&
            clear(x, y, 0.6) &&
            farEnough(banners, x, y, 17) &&
            farEnough(mills, x, y, 5.5) &&
            farEnough(gazebos, x, y, 3.4)
          ) {
            banners.push({
              x,
              y,
              z: drawnGround(this.w, x, y),
              a: face,
              sx: 1,
              sy: 0.95 + chance(seedA, seedB, 62) * 0.12,
              sz: 1,
              color: BANNER_COLORS[Math.floor(chance(seedA, seedB, 63) * BANNER_COLORS.length)],
            });
          }
        }
      }
    }

    if (this.patches.size >= KEEP_PATCHES) {
      const oldest = this.patches.keys().next().value;
      if (oldest !== undefined) this.patches.delete(oldest);
    }
    const data: PatchData = { mills, gazebos, banners };
    this.patches.set(key, data);
    return data;
  }

  /** Lazily updates visible Great Lakes waterfront & town props around `(camX, camY)`. */
  update(camX: number, camY: number): void {
    if (!this.active || this.disposed || !this.millsMesh || !this.gazebosMesh || !this.bannersMesh) return;
    if (!Number.isNaN(this.lastX) && Math.hypot(camX - this.lastX, camY - this.lastY) < MOVE_THRESHOLD) return;
    this.lastX = camX;
    this.lastY = camY;

    const R = this.reach;
    const R2 = R * R;
    const i0 = Math.floor((camX - R) / PATCH);
    const i1 = Math.floor((camX + R) / PATCH);
    const j0 = Math.floor((camY - R) / PATCH);
    const j1 = Math.floor((camY + R) / PATCH);

    const nearM: { p: Placement; d2: number }[] = [];
    const nearG: { p: Placement; d2: number }[] = [];
    const nearB: { p: Placement; d2: number }[] = [];

    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const pd = this.buildPatch(i, j);
        for (const p of pd.mills) {
          const d2 = (p.x - camX) ** 2 + (p.y - camY) ** 2;
          if (d2 < R2) nearM.push({ p, d2 });
        }
        for (const p of pd.gazebos) {
          const d2 = (p.x - camX) ** 2 + (p.y - camY) ** 2;
          if (d2 < R2) nearG.push({ p, d2 });
        }
        for (const p of pd.banners) {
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
        const shade = 0.92 + 0.16 * chance(Math.round(p.x), Math.round(p.y), 97);
        colArr[i * 3] = this.tmpColor.r * shade;
        colArr[i * 3 + 1] = this.tmpColor.g * shade;
        colArr[i * 3 + 2] = this.tmpColor.b * shade;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    };

    upload(this.millsMesh, nearM);
    upload(this.gazebosMesh, nearG);
    upload(this.bannersMesh, nearB);
  }

  /** Reports current active counts and visible triangle load for diagnostics & tests. */
  stats(): LeaksStats {
    const mills = this.millsMesh?.count ?? 0;
    const gazebos = this.gazebosMesh?.count ?? 0;
    const banners = this.bannersMesh?.count ?? 0;
    return {
      active: this.active && !this.disposed,
      mills,
      gazebos,
      banners,
      visibleTris: Math.round(mills * this.millTris + gazebos * this.gazeboTris + banners * this.bannerTris),
      patches: this.patches.size,
    };
  }

  /** Releases geometries, materials, instanced meshes, and cached patches cleanly. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of [this.millsMesh, this.gazebosMesh, this.bannersMesh]) {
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
