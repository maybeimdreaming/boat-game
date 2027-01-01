// City transit buses and urban box delivery trucks (C-05b), matching cars3d.ts coordinates:
// front at +Z, ground at y = 0, width along X. Behind `?look=next` on Balanced and Full only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { drawing, light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { inView } from './inview.ts';
import { at, box, cyl } from './shapes.ts';
import { U } from './skyglsl.ts';

export type HeavyKind = 'bus' | 'truck';
export type HeavyRegion = 'empire' | 'flamingo' | 'foghorn';

export interface HeavySpec {
  readonly kind: HeavyKind;
  readonly length: number;
  readonly width: number;
  readonly height: number;
  readonly wheelRadius: number;
  readonly axles: readonly [rear: number, front: number];
  readonly cullRadius: number;
}

/** Physical dimensions (metres) for heavy street traffic. Front at +Z, ground at y = 0. */
export const HEAVY_SPECS: Readonly<Record<HeavyKind, HeavySpec>> = {
  bus: {
    kind: 'bus',
    length: 10.2,
    width: 2.45,
    height: 3.05,
    wheelRadius: 0.48,
    axles: [-2.85, 2.95],
    cullRadius: 9,
  },
  truck: {
    kind: 'truck',
    length: 7.6,
    width: 2.35,
    height: 3.15,
    wheelRadius: 0.46,
    axles: [-1.95, 2.15],
    cullRadius: 8,
  },
};

/** Per-vertex material part ID stored in `aPart` (Float32BufferAttribute, itemSize 1). */
export const HEAVY_PART = {
  /** Livery-tinted body panels (multiplied by `instanceColor`). */
  body: 0,
  /** Untinted trim: white roof, metallic rails, bumpers, grille, hubs, HVAC pods, chassis. */
  trim: 1,
  /** Dark tinted reflective glass (bus panoramic side glass gets warm cabin glow at night). */
  glass: 2,
  /** Matte rubber tyres. */
  wheel: 3,
  /** White/warm-white headlights (+Z), emissive scaled by `uNight`. */
  headlight: 4,
  /** Red tail/brake lamps (-Z), emissive scaled by `uNight`. */
  taillight: 5,
  /** Warm amber LED route display (bus) & amber turn/clearance markers. */
  amber: 6,
  /** Red rear roof clearance markers. */
  markerRed: 7,
} as const;

/**
 * Deterministically classifies a traffic vehicle's `look` (`0..1`) as a transit bus (~6%),
 * urban box delivery truck (~7%), or regular vehicle (`null`, ~87%).
 * Uses a decorrelated fractional projection so all regular car classes in `cars3d.ts` keep balanced shares.
 */
export function isHeavyVehicle(look: number): HeavyKind | null {
  if (!Number.isFinite(look)) return null;
  const x = look * 173.37 + 0.19;
  const h = x - Math.floor(x);
  if (h < 0.06) return 'bus';
  if (h < 0.13) return 'truck';
  return null;
}

/** True only when C-05b heavy traffic is active (`?look=next` and not on the Light tier). */
export const heavyEnabled = (): boolean => next() && !light();

/** Normalizes a sub-part geometry and stamps uniform vertex color and `aPart` ID. */
function stamp(raw: THREE.BufferGeometry, hex: number, part: number): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw;
  g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const c = new THREE.Color(hex);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  const p = new Float32Array(n).fill(part);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(p, 1));
  return g;
}

/** Adds one wheel (tyre + alloy hub + optional centre lug cap) at `(x, radius, z)`. */
function addWheel(
  parts: THREE.BufferGeometry[],
  x: number,
  z: number,
  radius: number,
  width: number,
  detail: 0 | 1,
): void {
  const seg = detail ? 16 : 8;
  const hubSeg = detail ? 12 : 8;
  parts.push(
    stamp(at(cyl(radius, radius, width, seg), x, radius, z, 0, 0, Math.PI / 2), 0x191b1f, HEAVY_PART.wheel),
    stamp(at(cyl(radius * 0.56, radius * 0.56, width + 0.02, hubSeg), x, radius, z, 0, 0, Math.PI / 2), 0xb8c0ca, HEAVY_PART.trim),
  );
  if (detail) {
    parts.push(
      stamp(at(cyl(radius * 0.23, radius * 0.23, width + 0.04, 8), x, radius, z, 0, 0, Math.PI / 2), 0x454b54, HEAVY_PART.trim),
    );
  }
}

/**
 * Modern ~10.2 m × 2.45 m × 3.05 m city transit bus geometry.
 * Front at `+Z`, tyres resting on `y = 0`, width along `X`.
 */
export function busGeometry(detail: 0 | 1 = 1): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const R = HEAVY_SPECS.bus.wheelRadius;
  const [rearAxle, frontAxle] = HEAVY_SPECS.bus.axles;
  const push = (g: THREE.BufferGeometry, hex: number, part: number) => parts.push(stamp(g, hex, part));

  // Underbody chassis pan & dark recessed wheel-arch housings
  push(at(box(2.02, 0.28, 9.4, 0), 0, 0.46, 0), 0x1d2025, HEAVY_PART.trim);
  for (const z of [rearAxle, frontAxle]) {
    for (const s of [-1, 1]) {
      push(at(box(0.46, 0.72, 1.28, 0), s * 0.96, 0.58, z), 0x15181c, HEAVY_PART.trim);
      // Dark rubber fender eyebrows framing each recessed wheel arch
      push(at(box(0.05, 0.07, 1.30, 0), s * 1.21, 1.04, z), 0x252830, HEAVY_PART.trim);
    }
  }

  // Lower livery-tinted skirt split around front & rear wheel arches (y: 0.34 .. 1.08)
  push(at(box(2.45, 0.74, 1.46, 0), 0, 0.71, 4.31), 0xf0f2f5, HEAVY_PART.body);   // front overhang
  push(at(box(2.45, 0.74, 4.54, 0), 0, 0.71, 0.05), 0xf0f2f5, HEAVY_PART.body);   // mid wheelbase
  push(at(box(2.45, 0.74, 1.56, 0), 0, 0.71, -4.26), 0xf0f2f5, HEAVY_PART.body);  // rear overhang

  // Continuous waist belt & livery stripe bridging over wheel arches (y: 1.02 .. 1.36)
  push(at(box(2.45, 0.34, 10.08, 0), 0, 1.19, 0), 0xf5f7fa, HEAVY_PART.body);

  // Front & rear transit bumpers (total Z: -5.10 .. +5.10 -> 10.20 m)
  push(at(box(2.44, 0.28, 0.18, 0), 0, 0.44, 5.01), 0x2a2e35, HEAVY_PART.trim);
  push(at(box(2.44, 0.28, 0.18, 0), 0, 0.44, -5.01), 0x2a2e35, HEAVY_PART.trim);
  // Front intake grille & rear engine louver panel
  push(at(box(1.38, 0.24, 0.04, 0), 0, 0.72, 5.06), 0x191d22, HEAVY_PART.trim);
  push(at(box(1.74, 0.70, 0.04, 0), 0, 1.02, -5.06), 0x22262d, HEAVY_PART.trim);

  // Upper cabin structural core behind glass
  push(at(box(2.30, 1.36, 9.74, 0), 0, 1.98, -0.02), 0x1c2026, HEAVY_PART.trim);

  // Dark tinted panoramic side windows (left & right)
  for (const s of [-1, 1]) {
    push(at(box(0.05, 1.12, 9.20, 0), s * 1.21, 1.90, -0.05), 0x18232d, HEAVY_PART.glass);
  }
  // Front boarding-door lower glass drop on kerb side (+X)
  push(at(box(0.05, 0.62, 0.96, 0), 1.215, 1.02, 4.02), 0x18232d, HEAVY_PART.glass);

  // Window pillars / mullions (A-pillars, corner posts, and panoramic bay dividers)
  for (const s of [-1, 1]) {
    push(at(box(0.11, 1.44, 0.16, 0), s * 1.175, 1.88, 4.96), 0x232830, HEAVY_PART.trim);
    push(at(box(0.11, 1.44, 0.18, 0), s * 1.175, 1.88, -4.95), 0x232830, HEAVY_PART.trim);
  }
  const mullions = detail ? [-3.55, -2.10, -0.65, 0.80, 2.25, 3.52] : [-2.4, 0.0, 2.4];
  for (const z of mullions) {
    for (const s of [-1, 1]) {
      push(at(box(0.055, 1.14, 0.09, 0), s * 1.22, 1.90, z), 0x1b1f26, HEAVY_PART.trim);
    }
  }

  // Front panoramic windshield (+Z) & rear window (-Z)
  push(at(box(2.22, 1.28, 0.06, 0), 0, 1.72, 5.02, -0.05), 0x18232d, HEAVY_PART.glass);
  push(at(box(2.02, 0.78, 0.04, 0), 0, 2.00, -5.05), 0x18232d, HEAVY_PART.glass);

  // Crisp white transit roof cap & livery header accent strip (y: 2.46 .. 2.82)
  push(at(box(2.44, 0.36, 10.10, detail ? 0.12 : 0), 0, 2.64, 0), 0xeceff3, HEAVY_PART.trim);
  push(at(box(2.45, 0.10, 9.86, 0), 0, 2.50, 0), 0xf5f7fa, HEAVY_PART.body);

  // Front destination LED sign bezel + warm amber emissive display above windshield
  push(at(box(1.66, 0.24, 0.06, 0), 0, 2.56, 5.03), 0x15181d, HEAVY_PART.trim);
  push(at(box(1.50, 0.15, 0.04, 0), 0, 2.56, 5.055), 0xffaa22, HEAVY_PART.amber);
  if (detail) {
    // Side kerb route indicator LED above front boarding door
    push(at(box(0.03, 0.11, 0.56, 0), 1.225, 2.38, 4.02), 0xffaa22, HEAVY_PART.amber);
  }

  // Twin roof HVAC pods (top reaches y = 3.05 m)
  for (const z of [1.55, -1.85]) {
    push(at(box(1.56, 0.24, 2.32, detail ? 0.08 : 0), 0, 2.93, z), 0xd8dde3, HEAVY_PART.trim);
    if (detail) {
      push(at(box(1.08, 0.03, 1.66, 0), 0, 3.035, z), 0x2a2f36, HEAVY_PART.trim);
    }
  }

  // Side wing mirrors (detail 1)
  if (detail) {
    for (const s of [-1, 1]) {
      push(at(box(0.14, 0.04, 0.04, 0), s * 1.24, 2.12, 4.92), 0x22262d, HEAVY_PART.trim);
      push(at(box(0.06, 0.34, 0.08, 0), s * 1.27, 1.98, 4.95), 0x1d2128, HEAVY_PART.trim);
    }
  }

  // Bright white headlights (+Z) & amber front turn signals
  for (const s of [-1, 1]) {
    push(at(box(0.34, 0.16, 0.05, 0), s * 0.86, 0.72, 5.065), 0xfffdf6, HEAVY_PART.headlight);
    push(at(box(0.14, 0.16, 0.05, 0), s * 1.11, 0.72, 5.06), 0xffaa22, HEAVY_PART.amber);
  }

  // Rear vertical brake/taillight clusters (-Z) + high center stop lamp
  for (const s of [-1, 1]) {
    push(at(box(0.18, 0.52, 0.05, 0), s * 1.04, 0.94, -5.065), 0xd91c1c, HEAVY_PART.taillight);
  }
  push(at(box(0.56, 0.08, 0.04, 0), 0, 2.52, -5.065), 0xd91c1c, HEAVY_PART.taillight);

  // Roof clearance markers (3 amber front, 3 red rear)
  for (const x of [-0.96, 0, 0.96]) {
    push(at(box(0.11, 0.055, 0.04, 0), x, 2.76, 5.04), 0xffaa22, HEAVY_PART.amber);
    push(at(box(0.11, 0.055, 0.04, 0), x, 2.76, -5.04), 0xe02424, HEAVY_PART.markerRed);
  }

  // 4 transit wheels with alloy hubs (touching y = 0)
  for (const z of [rearAxle, frontAxle]) {
    for (const s of [-1, 1]) {
      addWheel(parts, s * 1.04, z, R, 0.32, detail);
    }
  }

  const merged = mergeGeometries(parts, false)!;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Urban ~7.6 m × 2.35 m × 3.15 m box delivery truck geometry.
 * Forward cab + tall corrugated cargo box, front at `+Z`, tyres resting on `y = 0`.
 */
export function truckGeometry(detail: 0 | 1 = 1): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const R = HEAVY_SPECS.truck.wheelRadius;
  const [rearAxle, frontAxle] = HEAVY_SPECS.truck.axles;
  const push = (g: THREE.BufferGeometry, hex: number, part: number) => parts.push(stamp(g, hex, part));

  // Heavy steel chassis frame rails, fuel/air tanks, and rear mudflaps
  for (const s of [-1, 1]) {
    push(at(box(0.18, 0.24, 6.76, 0), s * 0.52, 0.58, -0.10), 0x1e2228, HEAVY_PART.trim);
    push(at(box(0.46, 0.44, 0.04, 0), s * 0.90, 0.34, -2.54), 0x1a1c20, HEAVY_PART.trim);
  }
  push(at(box(0.38, 0.34, 1.05, 0), 0.84, 0.54, 0.22), 0x767f8a, HEAVY_PART.trim);
  push(at(box(0.34, 0.30, 0.85, 0), -0.84, 0.54, 0.16), 0x262b32, HEAVY_PART.trim);

  // Forward cab (z: +1.48 .. +3.68) — livery-tinted body panels
  push(at(box(2.16, 0.94, 2.18, detail ? 0.09 : 0), 0, 1.04, 2.57), 0xf0f2f5, HEAVY_PART.body);
  push(at(box(2.10, 0.96, 1.98, detail ? 0.10 : 0), 0, 1.96, 2.48), 0xf0f2f5, HEAVY_PART.body);
  // Aerodynamic roof fairing sloping smoothly up to the cargo box
  push(at(box(1.98, 0.66, 0.14, 0), 0, 2.72, 1.95, -0.45), 0xeef1f5, HEAVY_PART.body);

  // Cab front windshield & side door windows
  push(at(box(1.94, 0.78, 0.06, 0), 0, 1.94, 3.49, -0.12), 0x18232d, HEAVY_PART.glass);
  for (const s of [-1, 1]) {
    push(at(box(0.05, 0.68, 1.16, 0), s * 1.055, 1.94, 2.66), 0x18232d, HEAVY_PART.glass);
  }

  // Front radiator grille, chrome/silver slats (detail 1), and steel front bumper (+Z to +3.80)
  push(at(box(1.46, 0.44, 0.05, 0), 0, 1.16, 3.66), 0x1b1f26, HEAVY_PART.trim);
  if (detail) {
    for (const y of [1.04, 1.16, 1.28]) {
      push(at(box(1.34, 0.035, 0.03, 0), 0, y, 3.685), 0xb4bcc6, HEAVY_PART.trim);
    }
  }
  push(at(box(2.22, 0.28, 0.20, 0), 0, 0.56, 3.70), 0x2b3038, HEAVY_PART.trim);

  // Cab wing mirrors (detail 1)
  if (detail) {
    for (const s of [-1, 1]) {
      push(at(box(0.16, 0.035, 0.035, 0), s * 1.12, 2.04, 3.18), 0x23272e, HEAVY_PART.trim);
      push(at(box(0.16, 0.035, 0.035, 0), s * 1.12, 1.72, 3.18), 0x23272e, HEAVY_PART.trim);
      push(at(box(0.06, 0.36, 0.07, 0), s * 1.18, 1.88, 3.20), 0x1d2128, HEAVY_PART.trim);
    }
  }

  // Cab headlights (+Z) & amber corner turn lamps
  for (const s of [-1, 1]) {
    push(at(box(0.32, 0.16, 0.05, 0), s * 0.80, 0.88, 3.665), 0xfffdf6, HEAVY_PART.headlight);
    push(at(box(0.12, 0.16, 0.06, 0), s * 1.01, 0.88, 3.65), 0xffaa22, HEAVY_PART.amber);
  }

  // Tall corrugated cargo box (z: -3.62 .. +1.38, w: 2.35, y: 0.94 .. 3.12)
  push(at(box(2.35, 2.18, 5.00, 0), 0, 2.03, -1.12), 0xf4f6f8, HEAVY_PART.body);

  // Brushed aluminum perimeter extrusions & translucent white roof panel (top reaches y = 3.15 m)
  push(at(box(2.26, 0.05, 4.94, 0), 0, 3.125, -1.12), 0xe6ebf0, HEAVY_PART.trim);
  for (const s of [-1, 1]) {
    push(at(box(0.06, 0.09, 5.04, 0), s * 1.16, 3.10, -1.12), 0xc4ccd6, HEAVY_PART.trim);
    push(at(box(0.06, 0.09, 5.04, 0), s * 1.16, 0.96, -1.12), 0xc4ccd6, HEAVY_PART.trim);
    push(at(box(0.08, 2.20, 0.08, 0), s * 1.15, 2.03, 1.36), 0xc4ccd6, HEAVY_PART.trim);
    push(at(box(0.08, 2.20, 0.08, 0), s * 1.15, 2.03, -3.60), 0xc4ccd6, HEAVY_PART.trim);
  }

  // Vertical corrugated stiffening ribs on cargo box sides (detail 1)
  if (detail) {
    for (let i = 0; i < 9; i++) {
      const z = -3.20 + i * 0.52;
      for (const s of [-1, 1]) {
        push(at(box(0.025, 1.98, 0.045, 0), s * 1.17, 2.03, z), 0xfafbfd, HEAVY_PART.body);
      }
    }
  }

  // Rear roll-up door face, horizontal slat seams, and bottom latch bar
  push(at(box(2.04, 1.94, 0.04, 0), 0, 2.04, -3.62), 0xdfe4ea, HEAVY_PART.trim);
  const seamYs = detail ? [1.32, 1.62, 1.92, 2.22, 2.52, 2.80] : [1.62, 2.22];
  for (const y of seamYs) {
    push(at(box(2.02, 0.022, 0.025, 0), 0, y, -3.642), 0x5c646e, HEAVY_PART.trim);
  }
  push(at(box(0.36, 0.06, 0.05, 0), 0, 1.14, -3.65), 0x363c44, HEAVY_PART.trim);

  // Rear steel step bumper / underride guard (-Z to -3.80)
  push(at(box(2.30, 0.16, 0.24, 0), 0, 0.56, -3.68), 0x454d56, HEAVY_PART.trim);
  for (const s of [-1, 1]) {
    push(at(box(0.10, 0.34, 0.10, 0), s * 0.78, 0.78, -3.58), 0x353b42, HEAVY_PART.trim);
  }

  // Rear brake/taillight clusters (-Z)
  for (const s of [-1, 1]) {
    push(at(box(0.36, 0.12, 0.05, 0), s * 0.92, 0.86, -3.64), 0xd91c1c, HEAVY_PART.taillight);
  }

  // DOT roof clearance marker lights (amber front, red rear)
  const markerXs = detail ? [-1.06, -0.22, 0, 0.22, 1.06] : [-1.06, 0, 1.06];
  for (const x of markerXs) {
    push(at(box(0.10, 0.055, 0.04, 0), x, 3.09, 1.40), 0xffaa22, HEAVY_PART.amber);
    push(at(box(0.10, 0.055, 0.04, 0), x, 3.09, -3.64), 0xe02424, HEAVY_PART.markerRed);
  }

  // 4 wheels: single-width front, wider dual-style rear (touching y = 0)
  for (const s of [-1, 1]) {
    addWheel(parts, s * 0.98, frontAxle, R, 0.30, detail);
    addWheel(parts, s * 0.92, rearAxle, R, 0.44, detail);
  }

  const merged = mergeGeometries(parts, false)!;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Shared `air()` PBR material for buses or delivery trucks:
 * - Multiplies `instanceColor` livery tint onto body panels (`aPart == 0`) only
 * - Per-part roughness/metalness (clearcoat paint, glossy tinted glass, matte rubber tyres)
 * - Nighttime emissive headlights, red taillights, amber LED route sign / clearance markers,
 *   and warm lit bus passenger cabin windows scaled by `uNight` (`U.uNight`).
 */
export function heavyMaterial(kind: HeavyKind): THREE.MeshStandardMaterial {
  const isBus = kind === 'bus';
  return air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.18,
    }),
    `heavy-${kind}`,
    (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aPart;\nvarying float vPart;\nvarying vec3 vLocalPos;\nvarying vec3 vLivery;',
        )
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
#if defined( USE_COLOR ) && defined( USE_INSTANCING_COLOR )
  vColor.rgb = color;
#endif
#ifdef USE_INSTANCING_COLOR
  vLivery = instanceColor.rgb;
#else
  vLivery = vec3(1.0);
#endif
vPart = aPart;
vLocalPos = position;`,
        );

      const boxCorrugation = isBus
        ? ''
        : `
  if (abs(vLocalPos.x) > 1.12 && vLocalPos.z < 1.32 && vLocalPos.y > 0.98 && vLocalPos.y < 3.06) {
    diffuseColor.rgb *= 0.965 + 0.035 * sin(vLocalPos.z * 38.0);
  }`;

      const glassNightGlow = isBus
        ? `
  if (abs(vLocalPos.x) > 1.15 && vLocalPos.z < 4.55) {
    float seatFade = smoothstep(1.30, 2.05, vLocalPos.y);
    float bay = 0.78 + 0.22 * cos(vLocalPos.z * 2.4);
    totalEmissiveRadiance += vec3(1.0, 0.78, 0.44) * (0.55 + 0.55 * seatFade) * bay * 0.95 * smoothstep(0.08, 0.75, uNight);
  } else if (vLocalPos.z > 4.60) {
    totalEmissiveRadiance += vec3(1.0, 0.80, 0.50) * 0.14 * smoothstep(0.15, 0.80, uNight);
  }`
        : `
  if (vLocalPos.z > 3.10) {
    totalEmissiveRadiance += vec3(0.45, 0.65, 0.85) * 0.06 * smoothstep(0.15, 0.80, uNight);
  }`;

      const amberEmissive = isBus
        ? 'vec3(1.0, 0.58, 0.08) * (0.65 + 2.8 * uNight)'
        : 'vec3(1.0, 0.52, 0.06) * (0.18 + 2.6 * uNight)';

      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vPart;\nvarying vec3 vLocalPos;\nvarying vec3 vLivery;',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
if (vPart < 0.5) {
  diffuseColor.rgb *= vLivery;${boxCorrugation}
}
if (vPart < 1.5) {
  float roadDust = smoothstep(0.68, 0.24, vLocalPos.y) * 0.18;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.095, 0.09), roadDust);
}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
if (vPart < 0.5) roughnessFactor = 0.28;
else if (vPart < 1.5) roughnessFactor = 0.46;
else if (vPart < 2.5) roughnessFactor = 0.08;
else if (vPart < 3.5) roughnessFactor = 0.88;
else roughnessFactor = 0.14;`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
if (vPart < 0.5) metalnessFactor = 0.24;
else if (vPart < 1.5) metalnessFactor = 0.30;
else if (vPart < 2.5) metalnessFactor = 0.22;
else if (vPart < 3.5) metalnessFactor = 0.02;
else metalnessFactor = 0.08;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
if (vPart > 1.5 && vPart < 2.5) {${glassNightGlow}
} else if (vPart > 3.5 && vPart < 4.5) {
  totalEmissiveRadiance += vec3(1.0, 0.94, 0.80) * (0.25 + 6.5 * uNight);
} else if (vPart > 4.5 && vPart < 5.5) {
  totalEmissiveRadiance += vec3(1.0, 0.06, 0.03) * (0.22 + 3.8 * uNight);
} else if (vPart > 5.5 && vPart < 6.5) {
  totalEmissiveRadiance += ${amberEmissive};
} else if (vPart > 6.5) {
  totalEmissiveRadiance += vec3(1.0, 0.08, 0.04) * (0.12 + 2.2 * uNight);
}`,
        );
    },
  );
}

/** Transit bus liveries by coastal region (multiplied onto white body panels). */
const BUS_LIVERIES: Readonly<Record<HeavyRegion, readonly number[]>> = {
  empire: [0x1a56a8, 0x2466bf, 0x1c4b8e, 0x2c6eb8],     // Empire Harbor blue/white transit
  flamingo: [0x19a3a8, 0x178b9c, 0x2bb5a4, 0x2299b0],   // Flamingo coastal aqua/white shuttles
  foghorn: [0x1f6e50, 0x287d5b, 0x1e5c55, 0x2c7862],    // Foghorn bay-green transit
};

/** Crisp urban freight liveries for box delivery trucks. */
const TRUCK_LIVERIES: readonly number[] = [
  0xf2f4f7, // crisp freight white
  0xd6dce3, // brushed silver-white
  0x244c80, // harbor freight blue
  0xedeff2, // clean logistics white
  0xb82d28, // express crimson
  0xc98424, // parcel amber-ochre
  0x275f40, // courier pine green
  0x2b6272, // coastal logistics teal
];

/** Deterministic livery hex color for a given vehicle kind, `look`, and optional region. */
export function heavyLivery(kind: HeavyKind, look: number, region?: HeavyRegion): number {
  const x = look * 431.17 + 0.37;
  const u = x - Math.floor(x);
  if (kind === 'bus') {
    const r: HeavyRegion = region ?? (U.uLook.value > 0.5 ? 'flamingo' : 'foghorn');
    const list = BUS_LIVERIES[r];
    return list[Math.floor(u * list.length) % list.length];
  }
  return TRUCK_LIVERIES[Math.floor(u * TRUCK_LIVERIES.length) % TRUCK_LIVERIES.length];
}

const tmpColor = new THREE.Color();

/**
 * Instanced batch renderer for city transit buses and box delivery trucks.
 * Matches `Fleet`'s `start(x, y)`, `add(m, o, look, speed)`, `finish()`, `dispose()` lifecycle
 * using at most 2 `InstancedMesh` draw calls total, capped at `maxEach` per kind,
 * and strictly gated behind `next() && !light()`.
 */
export class HeavyFleet {
  readonly group = new THREE.Group();
  readonly enabled: boolean;
  readonly maxEach: number;
  private readonly region: HeavyRegion | undefined;
  private busMesh: THREE.InstancedMesh | null = null;
  private truckMesh: THREE.InstancedMesh | null = null;
  private busGeo: THREE.BufferGeometry | null = null;
  private truckGeo: THREE.BufferGeometry | null = null;
  private busMat: THREE.MeshStandardMaterial | null = null;
  private truckMat: THREE.MeshStandardMaterial | null = null;
  private x = 0;
  private y = 0;

  constructor(maxEach = 32, region?: HeavyRegion) {
    this.maxEach = Math.max(1, maxEach | 0);
    this.region = region;
    this.enabled = heavyEnabled();
    if (!this.enabled) return;

    const detail: 0 | 1 = drawing.level === 'full' ? 1 : 0;
    this.busGeo = busGeometry(detail);
    this.truckGeo = truckGeometry(detail);
    this.busMat = heavyMaterial('bus');
    this.truckMat = heavyMaterial('truck');

    this.busMesh = this.makeMesh(this.busGeo, this.busMat);
    this.truckMesh = this.makeMesh(this.truckGeo, this.truckMat);
    this.group.add(this.busMesh, this.truckMesh);
  }

  private makeMesh(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, this.maxEach);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, tmpColor.setHex(0xffffff));
    if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.count = 0;
    return mesh;
  }

  /** Live `InstancedMesh` draw calls (0 when disabled/disposed, 2 when active). */
  get meshes(): readonly THREE.InstancedMesh[] {
    return this.busMesh && this.truckMesh ? [this.busMesh, this.truckMesh] : [];
  }

  get busCount(): number {
    return this.busMesh ? this.busMesh.count : 0;
  }

  get truckCount(): number {
    return this.truckMesh ? this.truckMesh.count : 0;
  }

  /** Total heavy vehicles submitted in the current frame. */
  get shown(): number {
    return this.busCount + this.truckCount;
  }

  start(x: number, y: number): void {
    this.x = x;
    this.y = y;
    if (this.busMesh) this.busMesh.count = 0;
    if (this.truckMesh) this.truckMesh.count = 0;
  }

  /**
   * Attempts to claim a vehicle transform at offset `o` in `m` (`look` in `0..1`, `speed` in m/s).
   * Returns `true` if the vehicle is classified as heavy (bus or truck) — whether drawn, culled,
   * or capped — so `Fleet` can skip it; returns `false` when disabled or for normal passenger cars.
   */
  add(m: ArrayLike<number>, o: number, look: number, speed = 0): boolean {
    if (!this.enabled || !this.busMesh || !this.truckMesh) return false;
    const kind = isHeavyVehicle(look);
    if (!kind) return false;

    const wx = m[o + 12];
    const wy = -m[o + 14];
    const spec = HEAVY_SPECS[kind];
    if (!inView(wx, wy, spec.cullRadius)) return true;

    // Keep distant off-range vehicles from consuming the tight heavy-vehicle cap
    if (Math.hypot(wx - this.x, wy - this.y) > 1600) return true;

    const mesh = kind === 'bus' ? this.busMesh : this.truckMesh;
    if (mesh.count >= this.maxEach) return true;

    const idx = mesh.count++;
    const dst = mesh.instanceMatrix.array as Float32Array;
    const base = idx * 16;
    for (let k = 0; k < 16; k++) dst[base + k] = m[o + k];

    tmpColor.setHex(heavyLivery(kind, look, this.region));
    mesh.setColorAt(idx, tmpColor);
    void speed;
    return true;
  }

  finish(): void {
    for (const mesh of [this.busMesh, this.truckMesh]) {
      if (!mesh) continue;
      mesh.visible = mesh.count > 0;
      if (mesh.count > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.busMesh?.removeFromParent();
    this.truckMesh?.removeFromParent();
    this.busGeo?.dispose();
    this.truckGeo?.dispose();
    this.busMat?.dispose();
    this.truckMat?.dispose();
    this.busMesh = null;
    this.truckMesh = null;
    this.busGeo = null;
    this.truckGeo = null;
    this.busMat = null;
    this.truckMat = null;
  }
}
