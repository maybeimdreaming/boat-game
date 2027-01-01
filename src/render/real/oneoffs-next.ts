// Photo-dressed PBR surface upgrades for one-off street sights (C-04e, behind ?look=next on Balanced & Full).
// Uses shared CC0 photographed textures via surfaces.ts + air() so close-up street sights gain genuine stone,
// painted metal, brick, and weathered wood micro-detail with zero extra draw calls and strict no-op on Light / !next().
import * as THREE from 'three';
import { drawing, light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { dress } from './surfaces.ts';
import type { SurfaceName, Wear } from './surfaces.ts';
import { kitMaterial } from './townkit.ts';

/** Curated photographed PBR materials for one-off street sights. */
export interface OneOffSurfaces {
  readonly stone: THREE.MeshStandardMaterial;
  readonly brick: THREE.MeshStandardMaterial;
  readonly wood: THREE.MeshStandardMaterial;
  readonly metal: THREE.MeshStandardMaterial;
  readonly bronze: THREE.MeshStandardMaterial;
}

const SURFACE_CACHE = new Map<string, OneOffSurfaces>();
const active = () => next() && !light();

/** Adds zero-sampler world-space micro-grain & upward-facing weathering after dress(). */
function addMicroGrain<T extends THREE.MeshStandardMaterial>(mat: T, guardVG: boolean, tag: string): T {
  const before = mat.onBeforeCompile;
  const baseKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    if (guardVG) {
      shader.fragmentShader = shader.fragmentShader.replace(
        'if (uSfK > 0.0) {',
        'if (uSfK > 0.0 && vG < 2.5) {',
      );
    }
    const cond = guardVG ? 'if (vG < 2.5) ' : '';
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clearcoat_normal_fragment_maps>',
      `#include <clearcoat_normal_fragment_maps>
${cond}{ vec3 ooN = inverseTransformDirection(normal, viewMatrix); float ooG = sfNoise(vSfP.xz * 2.4 + vSfP.y * 1.7), ooF = sfNoise(vSfP.xy * 7.5 + vSfP.z * 6.3), ooUp = smoothstep(0.35, 0.95, ooN.y); float ooTint = (ooG - 0.5) * 0.08 + (ooF - 0.5) * 0.05; diffuseColor.rgb *= clamp(1.0 + ooTint - ooUp * 0.035, 0.84, 1.12); roughnessFactor = clamp(roughnessFactor + (ooG - 0.5) * 0.12 + ooUp * 0.07, 0.24, 0.96); }`,
    );
  };
  mat.customProgramCacheKey = () => `${baseKey}|${tag}`;
  mat.needsUpdate = true;
  return mat;
}

/**
 * Shared vertex-coloured PBR kit material for one-off street sights.
 * Preserves all townkit shader modes (lamps, night panels, animated screens, water, wool)
 * while adding triplanar photographed surface relief, roughness variation, and close-up micro-grain
 * with zero extra draw calls when ?look=next is enabled on Balanced or Full.
 */
export function oneOffKitMaterial(): THREE.MeshStandardMaterial {
  const base = kitMaterial();
  if (!active()) return base;
  dress(base, 'stucco', { tint: 0.94, size: 1.5, bump: 0.85, vary: true });
  addMicroGrain(base, true, 'oneoff-kit');
  base.userData.oneOffDressed = true;
  return base;
}

/**
 * Cached curated set of photographed PBR materials (`stone`, `brick`, `wood`, `metal`, `bronze`)
 * built via `air()` and `dress()` for reuse across one-off street sights.
 * Falls back to plain `air()` materials when `!next()` or on Light.
 */
export function oneOffSurfaceSet(): OneOffSurfaces {
  const enabled = active();
  const cacheKey = `${drawing.level}:${enabled ? 'next' : 'base'}`;
  const cached = SURFACE_CACHE.get(cacheKey);
  if (cached) return cached;

  const make = (
    params: THREE.MeshStandardMaterialParameters,
    airKey: string,
    surface: SurfaceName,
    wear: Wear,
    tag: string,
  ): THREE.MeshStandardMaterial => {
    const mat = air(new THREE.MeshStandardMaterial(params), airKey);
    if (!enabled) return mat;
    dress(mat, surface, wear);
    addMicroGrain(mat, false, tag);
    mat.userData.oneOffDressed = true;
    return mat;
  };

  const set: OneOffSurfaces = {
    stone: make(
      { color: 0xb8b2a6, roughness: 0.84, metalness: 0.02 },
      'oo-stone',
      'sandstone',
      { tint: 0.45, size: 1.4, bump: 0.95, vary: true },
      'oo-stone',
    ),
    brick: make(
      { color: 0x9e5848, roughness: 0.86, metalness: 0.02 },
      'oo-brick',
      'brick',
      { tint: 0.35, size: 1.2, bump: 1.0, vary: true },
      'oo-brick',
    ),
    wood: make(
      { color: 0x8f6b47, roughness: 0.8, metalness: 0.0 },
      'oo-wood',
      'decking',
      { tint: 0.45, size: 1.3, bump: 0.9 },
      'oo-wood',
    ),
    metal: make(
      { color: 0x8a9299, roughness: 0.46, metalness: 0.52 },
      'oo-metal',
      'zinc',
      { tint: 0.55, size: 1.2, bump: 0.8, vary: true },
      'oo-metal',
    ),
    bronze: make(
      { color: 0x6f7d6a, roughness: 0.42, metalness: 0.58 },
      'oo-bronze',
      'paint',
      { tint: 0.88, size: 1.4, bump: 0.85, vary: true },
      'oo-bronze',
    ),
  };

  SURFACE_CACHE.set(cacheKey, set);
  return set;
}

/** Disposes every cached one-off surface material and clears the cache. */
export function disposeOneOffs(): void {
  for (const set of SURFACE_CACHE.values()) {
    set.stone.dispose();
    set.brick.dispose();
    set.wood.dispose();
    set.metal.dispose();
    set.bronze.dispose();
  }
  SURFACE_CACHE.clear();
}

function upgradeMaterial(mat: THREE.Material): void {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return;
  if (mat.userData.oneOffDressed) return;
  if (mat.map || mat.normalMap || mat.roughnessMap) return;
  if (mat.transparent && mat.opacity < 0.95) return;

  const key = mat.customProgramCacheKey?.() ?? '';
  if (key.includes('town-street') || key.includes('town-wet')) return;

  const isKit = key.includes('town-kit');
  if (!key) air(mat, 'oo-child');

  let surface: SurfaceName;
  let wear: Wear;
  if (isKit || mat.vertexColors) {
    surface = 'stucco';
    wear = { tint: 0.94, size: 1.5, bump: 0.85, vary: true };
  } else if (mat.metalness >= 0.35) {
    surface = 'zinc';
    wear = { tint: 0.72, size: 1.3, bump: 0.75, vary: true };
  } else if (mat.roughness <= 0.45) {
    surface = 'paint';
    wear = { tint: 0.9, size: 1.6, bump: 0.7, vary: true };
  } else {
    surface = 'stucco';
    wear = { tint: 0.92, size: 1.4, bump: 0.85, vary: true };
  }

  dress(mat, surface, wear);
  addMicroGrain(mat, isKit, isKit ? 'oneoff-kit' : 'oo-child');
  mat.userData.oneOffDressed = true;
}

/**
 * Upgrades eligible flat `MeshStandardMaterial` children on a street-sight hierarchy with
 * photographed surface relief & micro-grain when `next() && !light()`.
 * Preserves vertex colors, emissive glows, transforms, animations, and street/mapped materials intact.
 * Strictly a no-op when `!next()` or on Light.
 */
export function dressFindMesh<T extends THREE.Object3D>(mesh: T): T {
  if (!active()) return mesh;
  mesh.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) {
      for (const m of obj.material) upgradeMaterial(m);
    } else if (obj.material) {
      upgradeMaterial(obj.material);
    }
  });
  return mesh;
}
