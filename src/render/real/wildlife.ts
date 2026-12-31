// Coastal atmosphere & marine life (GFX-03 & N-05):
// 1. Sweeping volumetric Fresnel lighthouse beams at dusk, night, and fog (additive soft cones, 0 extra lights).
// 2. Coastal gulls: legacy 4-tri birds by default; sculpted cambered-wing gulls with two-stage flapping behind ?look=next.
// 3. Wave-synced jumping dolphin pods (upgraded countershaded wet-sheen geometry behind ?look=next).
// 4. Coastal harbor seals basking on shorelines and bottling in calm coves behind ?look=next.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';
import type { World } from '../../sim/world.ts';
import { next } from '../look.ts';
import { air, U } from './atmosphere.ts';
import { at, both, box, limb, surf } from './shapes.ts';

export const LIGHTHOUSE_BEAM_DIST = 4800;
export const DOLPHIN_CULL_DIST = 680;
export const DOLPHIN_SPLASH_DIST = 280;
export const SEAL_CULL_DIST = 340;

interface LighthouseBeamEntry {
  x: number;
  y: number;
  pivot: THREE.Group;
  phase: number;
  speed: number;
}

interface DolphinMember {
  idx: number;
  offsetAlong: number;
  offsetSide: number;
  phase: number;
  period: number;
  wasOut: boolean;
}

export interface DolphinPod {
  cx: number;
  cy: number;
  radius: number;
  omega: number;
  phase: number;
  members: DolphinMember[];
}

export interface SealHabitat {
  x: number;
  y: number;
  h: number;
  waterX: number;
  waterY: number;
  facing: number;
}

interface SealMember {
  idx: number;
  x: number;
  y: number;
  h: number;
  facing: number;
  phase: number;
  scale: number;
  mode: 'bask' | 'swim';
}

export interface SealColony {
  cx: number;
  cy: number;
  members: SealMember[];
}

/** Merges non-indexed geometry parts, assigning optional per-vertex RGB colors and preserving UVs. */
function mergeColored(
  parts: { geo: THREE.BufferGeometry; color: (x: number, y: number, z: number) => [number, number, number] }[],
): THREE.BufferGeometry {
  const unpacked = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    return { g, color: p.color };
  });
  let totalVerts = 0;
  for (const p of unpacked) totalVerts += p.g.attributes.position.count;
  const pos = new Float32Array(totalVerts * 3);
  const nor = new Float32Array(totalVerts * 3);
  const col = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  let off = 0;
  let uvOff = 0;
  for (const p of unpacked) {
    const pArr = p.g.attributes.position.array as Float32Array;
    const nArr = p.g.attributes.normal.array as Float32Array;
    const uAttr = p.g.attributes.uv;
    const n = p.g.attributes.position.count;
    pos.set(pArr, off);
    nor.set(nArr, off);
    if (uAttr) {
      uv.set(uAttr.array as Float32Array, uvOff);
    } else {
      for (let i = 0; i < n; i++) {
        uv[uvOff + i * 2] = pArr[i * 3] * 0.5 + 0.5;
        uv[uvOff + i * 2 + 1] = pArr[i * 3 + 2] * 0.5 + 0.5;
      }
    }
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const [r, g, b] = p.color(pArr[k], pArr[k + 1], pArr[k + 2]);
      col[off + k] = r;
      col[off + k + 1] = g;
      col[off + k + 2] = b;
    }
    off += n * 3;
    uvOff += n * 2;
    p.g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.computeBoundingSphere();
  return merged;
}

/** Generates a 256×256 tileable mottled harbor-seal coat texture (leopard-ring dappling + fine wet fur grain). */
function makeSealCoatTextures(): { map: THREE.DataTexture; bump: THREE.DataTexture } {
  const N = 256;
  const R = rng(517);
  const cData = new Uint8Array(N * N * 4);
  const bData = new Uint8Array(N * N * 4);
  // Pre-seed organic irregular harbor seal spots/rings
  const spots: [number, number, number, number, boolean][] = [];
  for (let i = 0; i < 190; i++) {
    spots.push([R() * N, R() * N, 3.5 + R() * 8.5, 0.55 + R() * 0.45, R() < 0.35]);
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const idx = (y * N + x) * 4;
      // Fine sleek wet-fur bristle grain running longitudinally along body
      const grain =
        Math.sin(x * 0.72 + Math.sin(y * 0.19) * 2.4) * 0.5 +
        Math.sin(x * 1.9 + y * 0.45) * 0.3 +
        (R() - 0.5) * 0.4;
      let dark = 0;
      let ring = 0;
      for (let s = 0; s < spots.length; s++) {
        const [sx, sy, sr, strength, isRing] = spots[s];
        let dx = Math.abs(x - sx);
        let dy = Math.abs(y - sy);
        if (dx > N * 0.5) dx = N - dx;
        if (dy > N * 0.5) dy = N - dy;
        const d = Math.hypot(dx, dy * 1.25) / sr;
        if (d < 1.3) {
          if (isRing) {
            ring = Math.max(ring, Math.exp(-Math.pow((d - 0.78) * 3.2, 2)) * strength);
            dark = Math.max(dark, Math.exp(-d * d * 2.2) * strength * 0.45);
          } else {
            dark = Math.max(dark, Math.exp(-d * d * 2.4) * strength);
          }
        }
      }
      // Multiply with vertex countershading: pale base ~0.95, dark charcoal spots ~0.34, pale rings ~1.06
      const shade = THREE.MathUtils.clamp(0.94 - dark * 0.56 + ring * 0.16 + grain * 0.055, 0.28, 1.0);
      cData[idx] = Math.round(shade * 246);
      cData[idx + 1] = Math.round(shade * 243);
      cData[idx + 2] = Math.round(shade * 234);
      cData[idx + 3] = 255;
      const bv = Math.round(THREE.MathUtils.clamp(128 + grain * 42 - dark * 22, 0, 255));
      bData[idx] = bv;
      bData[idx + 1] = bv;
      bData[idx + 2] = bv;
      bData[idx + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(cData, N, N, THREE.RGBAFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  const bump = new THREE.DataTexture(bData, N, N, THREE.RGBAFormat);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.minFilter = THREE.LinearMipmapLinearFilter;
  bump.generateMipmaps = true;
  bump.needsUpdate = true;
  return { map, bump };
}

/** Generates a 128×128 tileable glossy dolphin skin micro-texture (fine water sheen & subtle natural rake scars). */
function makeDolphinSkinTexture(): THREE.DataTexture {
  const N = 128;
  const R = rng(733);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const idx = (y * N + x) * 4;
      const wave = Math.sin(x * 0.35 + Math.sin(y * 0.14) * 2.0) * 0.35 + Math.sin(y * 0.55 - x * 0.18) * 0.25;
      const v = Math.round(THREE.MathUtils.clamp(132 + wave * 28 + (R() - 0.5) * 16, 0, 255));
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Legacy 4-triangle gull geometry preserved verbatim when ?look=next is off. */
function buildLegacyGullGeometry(): THREE.BufferGeometry {
  const gg = new THREE.BufferGeometry();
  gg.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0, -0.32, 0.62, 0.1, 0, 0, 0, 0.22,
        0.62, 0.1, 0, 1.15, 0, 0.18, 0, 0, 0.22,
        0, 0, -0.32, 0, 0, 0.22, -0.62, 0.1, 0,
        -0.62, 0.1, 0, 0, 0, 0.22, -1.15, 0, 0.18,
      ],
      3,
    ),
  );
  gg.computeVertexNormals();
  return gg;
}

/** Sculpted coastal herring gull (~1.38 m wingspan, nose toward -Z) designed to hold up cleanly at 10 m. */
export function buildSculptedGullGeometry(): THREE.BufferGeometry {
  // Streamlined body from tail base (+Z) through chest to head (-Z)
  const body = limb(
    [
      [0, 0.01, 0.30],
      [0, 0.0, 0.14],
      [0, -0.015, -0.02],
      [0, 0.02, -0.17],
      [0, 0.065, -0.27],
      [0, 0.072, -0.34],
    ],
    [0.028, 0.056, 0.076, 0.064, 0.044, 0.036],
    0.88,
    10,
    8,
  );
  // Hooked golden-yellow gull bill
  const bill = limb(
    [
      [0, 0.070, -0.34],
      [0, 0.064, -0.41],
      [0, 0.050, -0.455],
    ],
    [0.018, 0.012, 0.004],
    1.1,
    5,
    6,
  );
  // White feathered fan tail
  const tail = surf(
    4,
    3,
    (u, v) => {
      const side = (u - 0.5) * (0.07 + 0.14 * v);
      const z = 0.24 + v * 0.22;
      const y = 0.015 + Math.cos((u - 0.5) * Math.PI) * 0.012 - v * 0.012;
      return [side, y, z];
    },
    false,
  );
  // Cambered swept gull wings (both sides): slight upward arch to wrist, graceful swept primary tip
  const wings = both(
    7,
    3,
    (u, v) => {
      // u = 0 at shoulder, 0.48 at wrist, 1.0 at primary tip; v = 0 leading edge, 1 trailing edge
      const span = 0.05 + u * 0.65;
      const chord = u < 0.48 ? 0.24 - u * 0.08 : 0.20 * Math.pow(1 - (u - 0.48) / 0.52, 0.72) + 0.025;
      const leadZ = u < 0.48 ? -0.14 - u * 0.09 : -0.183 + Math.pow((u - 0.48) / 0.52, 1.25) * 0.30;
      const z = leadZ + v * chord;
      const arch = u < 0.48 ? Math.sin((u / 0.48) * Math.PI * 0.5) * 0.095 : 0.095 - ((u - 0.48) / 0.52) * 0.075;
      const camber = Math.sin(v * Math.PI) * 0.028 * (1 - u * 0.55);
      return [span, 0.025 + arch + camber, z];
    },
    false,
  );

  // Tiny dark glossy eyes on each side of the gull head & tucked orange feet under tail
  const eyeL = at(new THREE.SphereGeometry(0.011, 6, 5), -0.032, 0.080, -0.315);
  const eyeR = at(new THREE.SphereGeometry(0.011, 6, 5), 0.032, 0.080, -0.315);
  const footL = at(box(0.025, 0.012, 0.075, 0.004), -0.022, -0.032, 0.16);
  const footR = at(box(0.025, 0.012, 0.075, 0.004), 0.022, -0.032, 0.16);

  return mergeColored([
    {
      geo: body,
      color: (_x, y, z) => {
        if (z < -0.22 && y > 0.04) return [0.96, 0.96, 0.95]; // clean white head
        return y < -0.02 ? [0.84, 0.86, 0.89] : [0.95, 0.95, 0.93];
      },
    },
    {
      geo: bill,
      color: (_x, _y, z) => (z < -0.415 ? [0.86, 0.24, 0.12] : [0.95, 0.75, 0.14]),
    },
    { geo: eyeL, color: () => [0.04, 0.04, 0.05] },
    { geo: eyeR, color: () => [0.04, 0.04, 0.05] },
    { geo: footL, color: () => [0.88, 0.56, 0.16] },
    { geo: footR, color: () => [0.88, 0.56, 0.16] },
    {
      geo: tail,
      color: () => [0.97, 0.97, 0.95],
    },
    ...wings.map((w) => ({
      geo: w,
      color: (x: number, _y: number, z: number): [number, number, number] => {
        const ax = Math.abs(x);
        // Classic coastal gull plumage: pearl-grey mantle, crisp black primary wingtips with trailing white edge
        if (ax > 0.50) return z > 0.13 && ax < 0.61 ? [0.92, 0.92, 0.92] : [0.12, 0.14, 0.17];
        if (ax > 0.43) return [0.36, 0.40, 0.45];
        return z > 0.05 ? [0.88, 0.90, 0.92] : [0.54, 0.59, 0.64];
      },
    })),
  ]);
}

/** Builds a sleek, stylized curved bottle-nose dolphin geometry (nose toward -Z, dorsal fin up). */
export function buildDolphinGeometry(detailed = false): THREE.BufferGeometry {
  if (!detailed) {
    // Legacy dolphin geometry preserved verbatim when ?look=next is off
    const body = limb(
      [
        [0, -0.02, 1.15],
        [0, 0.04, 0.65],
        [0, 0.08, 0.10],
        [0, 0.06, -0.45],
        [0, -0.02, -0.92],
        [0, -0.05, -1.22],
      ],
      [0.05, 0.14, 0.25, 0.24, 0.12, 0.045],
      1.15,
      18,
      10,
    );
    const dorsal = at(box(0.05, 0.34, 0.36, 0.02), 0, 0.34, 0.10, -0.42);
    const pecL = at(box(0.42, 0.04, 0.22, 0.015), -0.28, -0.08, -0.26, 0.08, 0.32, 0.28);
    const pecR = at(box(0.42, 0.04, 0.22, 0.015), 0.28, -0.08, -0.26, 0.08, -0.32, -0.28);
    const flukeL = at(box(0.36, 0.035, 0.20, 0.015), -0.18, -0.02, 1.22, 0, -0.35, 0.05);
    const flukeR = at(box(0.36, 0.035, 0.20, 0.015), 0.18, -0.02, 1.22, 0, 0.35, -0.05);

    const parts = [body, dorsal, pecL, pecR, flukeL, flukeR].map((g) => (g.index ? g.toNonIndexed() : g));
    let totalVerts = 0;
    for (const p of parts) totalVerts += p.attributes.position.count;
    const pos = new Float32Array(totalVerts * 3);
    const nor = new Float32Array(totalVerts * 3);
    let off = 0;
    for (const p of parts) {
      if (!p.attributes.normal) p.computeVertexNormals();
      pos.set(p.attributes.position.array as Float32Array, off);
      nor.set(p.attributes.normal.array as Float32Array, off);
      off += p.attributes.position.count * 3;
      p.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.computeBoundingSphere();
    return merged;
  }

  // Sculpted countershaded bottlenose dolphin (N-05): naturally arched leaping spine, rounded melon, slim rostrum, eyes, solid 3D fins
  const body = limb(
    [
      [0, -0.14, 1.24],
      [0, 0.01, 0.72],
      [0, 0.14, 0.14],
      [0, 0.12, -0.42],
      [0, 0.04, -0.84],
      [0, -0.05, -1.06],
      [0, -0.11, -1.36],
    ],
    [0.042, 0.135, 0.275, 0.268, 0.195, 0.080, 0.036],
    1.12,
    16,
    11,
  );
  // Solid 3D curved falcate dorsal fin (visible from every angle, zero backface culling)
  const dorsal = limb(
    [
      [0, 0.27, -0.02],
      [0, 0.44, 0.09],
      [0, 0.60, 0.26],
      [0, 0.65, 0.36],
    ],
    [0.16, 0.11, 0.055, 0.018],
    0.26,
    8,
    7,
  );
  // Solid 3D swept pectoral flippers (left & right)
  const pecL = limb(
    [
      [-0.17, -0.03, -0.34],
      [-0.36, -0.13, -0.22],
      [-0.52, -0.23, -0.05],
    ],
    [0.10, 0.075, 0.024],
    0.30,
    6,
    7,
  );
  const pecR = limb(
    [
      [0.17, -0.03, -0.34],
      [0.36, -0.13, -0.22],
      [0.52, -0.23, -0.05],
    ],
    [0.10, 0.075, 0.024],
    0.30,
    6,
    7,
  );
  // Solid 3D horizontal crescent tail flukes (left & right)
  const flukeL = limb(
    [
      [-0.02, -0.14, 1.18],
      [-0.21, -0.15, 1.28],
      [-0.42, -0.17, 1.42],
    ],
    [0.09, 0.075, 0.022],
    0.28,
    6,
    7,
  );
  const flukeR = limb(
    [
      [0.02, -0.14, 1.18],
      [0.21, -0.15, 1.28],
      [0.42, -0.17, 1.42],
    ],
    [0.09, 0.075, 0.022],
    0.28,
    6,
    7,
  );
  // Glossy dark dolphin eyes seated cleanly behind the rostrum melon crease
  const eyeL = at(new THREE.SphereGeometry(0.022, 7, 6), -0.135, 0.02, -0.90);
  const eyeR = at(new THREE.SphereGeometry(0.022, 7, 6), 0.135, 0.02, -0.90);

  const dorsalCol = (): [number, number, number] => [0.10, 0.17, 0.25];
  return mergeColored([
    {
      geo: body,
      color: (_x, y, z) => {
        // Rich pelagic bottlenose countershading following the arched spine: dark ocean slate cape, soft grey flank, pale cream belly
        const archY = y - (0.14 - 0.19 * Math.min(1, (z * z) / 1.55));
        if (z < -1.06) return [0.15, 0.21, 0.29];
        const k = THREE.MathUtils.smoothstep(archY, -0.17, 0.02);
        const flankBlaze = Math.exp(-Math.pow((archY + 0.04) * 14, 2)) * Math.exp(-Math.pow((z + 0.15) * 1.4, 2)) * 0.12;
        const r = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.84, 0.11, k) + flankBlaze, 0.08, 0.92);
        const g = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.87, 0.18, k) + flankBlaze, 0.12, 0.94);
        const b = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.89, 0.27, k) + flankBlaze, 0.16, 0.96);
        return [r, g, b];
      },
    },
    { geo: dorsal, color: dorsalCol },
    { geo: pecL, color: () => [0.14, 0.21, 0.30] },
    { geo: pecR, color: () => [0.14, 0.21, 0.30] },
    { geo: flukeL, color: dorsalCol },
    { geo: flukeR, color: dorsalCol },
    { geo: eyeL, color: () => [0.03, 0.03, 0.04] },
    { geo: eyeR, color: () => [0.03, 0.03, 0.04] },
  ]);
}

/** Builds a sculpted coastal harbor seal geometry (nose toward -Z, resting belly at y = 0, solid 3D flippers & glossy eyes). */
export function buildSealGeometry(): THREE.BufferGeometry {
  // Classic banana-arched basking harbor seal: plump torpedo body, lifted neck, rounded head, dark whiskered snout
  const body = limb(
    [
      [0, 0.16, 0.86],
      [0, 0.18, 0.44],
      [0, 0.23, 0.02],
      [0, 0.27, -0.34],
      [0, 0.44, -0.58],
      [0, 0.56, -0.72],
      [0, 0.55, -0.86],
      [0, 0.50, -0.96],
    ],
    [0.08, 0.18, 0.26, 0.25, 0.16, 0.145, 0.105, 0.055],
    0.88,
    14,
    10,
  );
  // Solid 3D side fore-flippers braced against the sand
  const foreL = limb(
    [
      [-0.18, 0.18, -0.32],
      [-0.32, 0.11, -0.24],
      [-0.40, 0.05, -0.10],
    ],
    [0.085, 0.07, 0.028],
    0.38,
    5,
    6,
  );
  const foreR = limb(
    [
      [0.18, 0.18, -0.32],
      [0.32, 0.11, -0.24],
      [0.40, 0.05, -0.10],
    ],
    [0.085, 0.07, 0.028],
    0.38,
    5,
    6,
  );
  // Solid 3D paired rear flippers fanned up slightly behind the tail
  const hindL = limb(
    [
      [-0.04, 0.16, 0.82],
      [-0.15, 0.20, 1.00],
      [-0.24, 0.24, 1.16],
    ],
    [0.075, 0.085, 0.032],
    0.32,
    5,
    6,
  );
  const hindR = limb(
    [
      [0.04, 0.16, 0.82],
      [0.15, 0.20, 1.00],
      [0.24, 0.24, 1.16],
    ],
    [0.075, 0.085, 0.032],
    0.32,
    5,
    6,
  );
  // Expressive glossy dark harbor-seal eyes tucked cleanly into head sockets + dark wet nose pad
  const eyeL = at(new THREE.SphereGeometry(0.022, 7, 6), -0.080, 0.572, -0.815);
  const eyeR = at(new THREE.SphereGeometry(0.022, 7, 6), 0.080, 0.572, -0.815);
  const nose = at(new THREE.SphereGeometry(0.028, 7, 6), 0, 0.512, -0.950);

  return mergeColored([
    {
      geo: body,
      color: (x, y, z) => {
        if (z < -0.86) return [0.16, 0.16, 0.15]; // dark whiskered muzzle
        // Warm taupe-silver harbor seal countershading (texture provides the fine leopard-ring dappling!)
        const k = THREE.MathUtils.clamp((y - 0.10) / 0.36, 0, 1);
        const bellyShadow = THREE.MathUtils.smoothstep(y, 0.04, 0.16);
        const spot = Math.sin(x * 22 + z * 19) * Math.cos(y * 20 - z * 14);
        const dapple = spot > 0.34 ? -0.09 : spot < -0.40 ? 0.06 : 0;
        const r = THREE.MathUtils.clamp((THREE.MathUtils.lerp(0.68, 0.34, k) + dapple) * (0.65 + 0.35 * bellyShadow), 0.12, 0.82);
        const g = THREE.MathUtils.clamp((THREE.MathUtils.lerp(0.65, 0.33, k) + dapple) * (0.65 + 0.35 * bellyShadow), 0.12, 0.80);
        const b = THREE.MathUtils.clamp((THREE.MathUtils.lerp(0.58, 0.30, k) + dapple) * (0.65 + 0.35 * bellyShadow), 0.11, 0.74);
        return [r, g, b];
      },
    },
    { geo: foreL, color: () => [0.22, 0.22, 0.21] },
    { geo: foreR, color: () => [0.22, 0.22, 0.21] },
    { geo: hindL, color: () => [0.20, 0.20, 0.20] },
    { geo: hindR, color: () => [0.20, 0.20, 0.20] },
    { geo: eyeL, color: () => [0.02, 0.02, 0.025] },
    { geo: eyeR, color: () => [0.02, 0.02, 0.025] },
    { geo: nose, color: () => [0.05, 0.05, 0.055] },
  ]);
}

/** Builds twin opposing volumetric light cones for a rotating lighthouse Fresnel optic. */
function buildTwinBeamGeometry(length = 270, farRadius = 26): THREE.BufferGeometry {
  const makeHalf = (dir: 1 | -1) => {
    const g = new THREE.CylinderGeometry(1.1, farRadius, length, 20, 1, true);
    g.translate(0, -length * 0.5, 0);
    g.rotateX(dir > 0 ? Math.PI * 0.5 + 0.055 : -(Math.PI * 0.5 + 0.055));
    return g.toNonIndexed();
  };
  const a = makeHalf(1);
  const b = makeHalf(-1);
  const nA = a.attributes.position.count;
  const nB = b.attributes.position.count;
  const pos = new Float32Array((nA + nB) * 3);
  const nor = new Float32Array((nA + nB) * 3);
  const uv = new Float32Array((nA + nB) * 2);
  pos.set(a.attributes.position.array as Float32Array, 0);
  pos.set(b.attributes.position.array as Float32Array, nA * 3);
  nor.set(a.attributes.normal.array as Float32Array, 0);
  nor.set(b.attributes.normal.array as Float32Array, nA * 3);
  uv.set(a.attributes.uv.array as Float32Array, 0);
  uv.set(b.attributes.uv.array as Float32Array, nA * 2);
  a.dispose();
  b.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/** Deterministically selects safe coastal/open-water dolphin pod habitats clear of piers and shallows. */
export function pickDolphinHabitats(world: World, maxPods = 6): { x: number; y: number; radius: number }[] {
  const R = rng(Math.round(world.halfX * 1.3 + world.halfY * 0.7 + world.meta.places.length * 97));
  const out: { x: number; y: number; radius: number }[] = [];
  const anchors = world.meta.places.slice(0, 14);
  for (let attempt = 0; attempt < 180 && out.length < maxPods; attempt++) {
    let x: number;
    let y: number;
    if (attempt < anchors.length * 4 && anchors.length > 0) {
      const p = anchors[attempt % anchors.length];
      const ang = R() * Math.PI * 2;
      const dist = 260 + R() * 900;
      x = p.x + Math.cos(ang) * dist;
      y = p.y + Math.sin(ang) * dist;
    } else {
      x = (R() * 2 - 1) * world.halfX * 0.72;
      y = (R() * 2 - 1) * world.halfY * 0.72;
    }
    if (!world.inside(x, y)) continue;
    if (world.depth(x, y) < 5.5) continue;
    if (world.clearance(x, y) < 60) continue;
    if (world.structDist(x, y, 70) < 65) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 850)) continue;
    const rad = 26 + R() * 18;
    let ok = true;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const sx = x + Math.cos(a) * rad;
      const sy = y + Math.sin(a) * rad;
      if (!world.inside(sx, sy) || world.depth(sx, sy) < 4.0 || world.clearance(sx, sy) < 35) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    out.push({ x, y, radius: rad });
  }
  return out;
}

/**
 * Deterministically selects quiet natural shoreline haul-out spots for harbor seal colonies
 * (low gentle rocks/sand right beside navigable water, clear of piers and structures).
 * Walks radially from coastal places to locate exact waterline crossings cleanly on every map.
 */
export function pickSealHabitats(world: World, maxColonies = 4): SealHabitat[] {
  const R = rng(Math.round(world.halfX * 0.9 + world.halfY * 1.7 + world.meta.places.length * 131 + 19));
  const out: SealHabitat[] = [];
  const anchors = world.meta.places.slice(0, 16);

  const tryRay = (ox: number, oy: number, ang: number, maxDist: number) => {
    const dx = Math.sin(ang);
    const dy = Math.cos(ang);
    let prevX = ox;
    let prevY = oy;
    let prevH = world.height(ox, oy);
    for (let d = 16; d <= maxDist; d += 12) {
      const cx = ox + dx * d;
      const cy = oy + dy * d;
      if (!world.inside(cx, cy)) break;
      const ch = world.height(cx, cy);
      // Detect crossing from water (<= 0) to low land (> 0) or vice versa
      if ((prevH <= 0 && ch > 0) || (prevH > 0 && ch <= 0)) {
        // Binary search exact shoreline crossing, then step slightly onto the 0.14..0.95 m shelf
        let wx = prevH <= 0 ? prevX : cx;
        let wy = prevH <= 0 ? prevY : cy;
        let lx = prevH <= 0 ? cx : prevX;
        let ly = prevH <= 0 ? cy : prevY;
        for (let b = 0; b < 5; b++) {
          const mx = (wx + lx) * 0.5;
          const my = (wy + ly) * 0.5;
          if (world.height(mx, my) > 0.28) {
            lx = mx;
            ly = my;
          } else {
            wx = mx;
            wy = my;
          }
        }
        const h = world.height(lx, ly);
        if (h >= 0.14 && h <= 0.95 && world.structDist(lx, ly, 36) >= 26) {
          if (!out.some((o) => Math.hypot(o.x - lx, o.y - ly) < 380)) {
            const toSeaX = wx - lx;
            const toSeaY = wy - ly;
            const len = Math.hypot(toSeaX, toSeaY) || 1;
            const facing = Math.atan2(toSeaX / len, toSeaY / len);
            const swX = lx + (toSeaX / len) * 14;
            const swY = ly + (toSeaY / len) * 14;
            if (world.inside(swX, swY) && world.depth(swX, swY) >= 1.1 && world.structDist(swX, swY, 24) >= 16) {
              out.push({ x: lx, y: ly, h, waterX: swX, waterY: swY, facing });
              return true;
            }
          }
        }
      }
      prevX = cx;
      prevY = cy;
      prevH = ch;
    }
    return false;
  };

  for (let i = 0; i < anchors.length && out.length < maxColonies; i++) {
    const p = anchors[i];
    const baseAng = R() * Math.PI * 2;
    for (let k = 0; k < 10 && out.length < maxColonies; k++) {
      if (tryRay(p.x, p.y, baseAng + (k / 10) * Math.PI * 2, 720)) break;
    }
  }
  return out;
}

export class CoastalLife {
  readonly group = new THREE.Group();
  readonly beams: LighthouseBeamEntry[] = [];
  readonly pods: DolphinPod[] = [];
  readonly seals: SealColony[] = [];
  readonly gullCount: number;
  readonly detailed: boolean;

  private beamGeo: THREE.BufferGeometry | null = null;
  private beamMat: THREE.ShaderMaterial | null = null;
  private gulls: THREE.InstancedMesh;
  private gullGeo: THREE.BufferGeometry;
  private gullMat: THREE.Material;
  private dolphins: THREE.InstancedMesh | null = null;
  private dolphinGeo: THREE.BufferGeometry | null = null;
  private dolphinMat: THREE.Material | null = null;
  private dolphinTex: THREE.DataTexture | null = null;
  private sealMesh: THREE.InstancedMesh | null = null;
  private sealGeo: THREE.BufferGeometry | null = null;
  private sealMat: THREE.Material | null = null;
  private sealMap: THREE.DataTexture | null = null;
  private sealBump: THREE.DataTexture | null = null;
  private disposed = false;

  // Reusable scratch transforms so update() allocates zero objects per frame
  private _m4 = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _e = new THREE.Euler(0, 0, 0, 'YXZ');
  private _p = new THREE.Vector3();
  private _s = new THREE.Vector3();

  constructor(world: World, fresh = next()) {
    this.detailed = fresh;

    // 1. Rotating Fresnel lighthouse beams at every lighthouse sight
    const lights = (world.meta.sights ?? []).filter((s) => s.k === 'lighthouse');
    if (lights.length) {
      this.beamGeo = buildTwinBeamGeometry();
      this.beamMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uPower: { value: 0 },
          uColor: { value: new THREE.Color(1.0, 0.90, 0.64) },
        },
        vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `uniform float uPower; uniform vec3 uColor; varying vec2 vUv; varying vec3 vN, vV;
          void main() {
            float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.85) * smoothstep(1.0, 0.96, vUv.y);
            float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.75);
            float a = axial * rim * uPower * 0.42;
            if (a < 0.002) discard;
            gl_FragColor = vec4(uColor * a, a);
          }`,
      });
      lights.forEach((s, i) => {
        const h = Math.max(1.2, world.height(s.x, s.y)) + 29.45;
        const pivot = new THREE.Group();
        pivot.position.set(s.x, h, -s.y);
        const mesh = new THREE.Mesh(this.beamGeo!, this.beamMat!);
        mesh.frustumCulled = false;
        mesh.renderOrder = 62;
        pivot.add(mesh);
        pivot.visible = false;
        this.group.add(pivot);
        this.beams.push({
          x: s.x,
          y: s.y,
          pivot,
          phase: i * 1.9 + (s.a ?? 0),
          speed: 0.48 + (i % 3) * 0.09,
        });
      });
    }

    // 2. Coastal gulls (1 InstancedMesh, migrated out of real.ts into CoastalLife)
    if (fresh) {
      this.gullCount = 24;
      this.gullGeo = buildSculptedGullGeometry();
      this.gullMat = air(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.72,
          metalness: 0.02,
          side: THREE.DoubleSide,
        }),
        'gull-next',
        (s) => {
          s.uniforms.uT = U.uT;
          s.vertexShader = s.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uT;')
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
              {
                float ph = float(gl_InstanceID);
                float span = abs(position.x);
                if (span > 0.05) {
                  // Alternate between graceful thermal soaring and elastic two-stage wingbeats.
                  float flapCycle = smoothstep(-0.18, 0.48, sin(uT * (0.34 + mod(ph, 4.0) * 0.06) + ph * 2.13));
                  float beat = uT * (5.8 + mod(ph, 3.0) * 0.75) + ph * 1.7;
                  float inner = sin(beat);
                  float outer = sin(beat - 0.78);
                  float wOut = smoothstep(0.30, 0.68, span);
                  float stroke = mix(inner, outer, wOut) * flapCycle;
                  float glideDihedral = (1.0 - flapCycle) * (0.045 * span - 0.06 * wOut * span);
                  transformed.y += span * 0.44 * stroke + glideDihedral;
                  transformed.z += wOut * 0.045 * cos(beat - 0.4) * flapCycle;
                }
              }`,
            );
        },
      );
    } else {
      this.gullCount = 16;
      this.gullGeo = buildLegacyGullGeometry();
      const gm = new THREE.MeshLambertMaterial({ color: 0xf2f2f0, side: THREE.DoubleSide });
      gm.onBeforeCompile = (q) => {
        q.uniforms.uT = U.uT;
        q.vertexShader = q.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uT;')
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nfloat ph = float(gl_InstanceID); transformed.y += abs(position.x) * 0.5 * sin(uT * (6.0 + mod(ph, 3.0)) + ph) * smoothstep(-0.3, 0.5, sin(uT * 0.4 + ph * 2.0));',
          );
      };
      this.gullMat = gm;
    }
    this.gulls = new THREE.InstancedMesh(this.gullGeo, this.gullMat, this.gullCount);
    this.gulls.frustumCulled = false;
    this.group.add(this.gulls);

    // 3. Jumping coastal dolphin pods (all dolphins batched into 1 InstancedMesh)
    const habitats = pickDolphinHabitats(world, 6);
    if (habitats.length) {
      const total = habitats.length * 3;
      this.dolphinGeo = buildDolphinGeometry(fresh);
      if (fresh) this.dolphinTex = makeDolphinSkinTexture();
      this.dolphinMat = air(
        new THREE.MeshStandardMaterial(
          fresh
            ? {
                vertexColors: true,
                roughness: 0.13,
                metalness: 0.10,
                bumpMap: this.dolphinTex,
                bumpScale: 0.014,
              }
            : { color: 0x4b5c6e, roughness: 0.24, metalness: 0.14 },
        ),
        fresh ? 'dolphin-next' : 'plain',
      );
      this.dolphins = new THREE.InstancedMesh(this.dolphinGeo, this.dolphinMat, total);
      this.dolphins.frustumCulled = false;
      this.dolphins.visible = false;
      if (fresh) this.dolphins.castShadow = true;
      this.group.add(this.dolphins);

      let idx = 0;
      habitats.forEach((hab, pIdx) => {
        const dir = pIdx % 2 === 0 ? 1 : -1;
        const members: DolphinMember[] = [];
        for (let m = 0; m < 3; m++) {
          members.push({
            idx: idx++,
            offsetAlong: (m - 1) * 0.14,
            offsetSide: m === 1 ? 0 : m === 0 ? -3.4 : 3.4,
            phase: pIdx * 1.7 + m * 0.42,
            period: 5.2 + (pIdx % 3) * 0.7 + m * 0.25,
            wasOut: false,
          });
        }
        this.pods.push({
          cx: hab.x,
          cy: hab.y,
          radius: hab.radius,
          omega: dir * (0.14 + (pIdx % 3) * 0.025),
          phase: pIdx * 2.1,
          members,
        });
      });
    }

    // 4. Coastal harbor seals (behind ?look=next: basking shoreline haul-outs + bottling coves, 1 InstancedMesh)
    if (fresh) {
      const sealHabs = pickSealHabitats(world, 4);
      if (sealHabs.length) {
        const total = sealHabs.length * 3;
        this.sealGeo = buildSealGeometry();
        const coat = makeSealCoatTextures();
        this.sealMap = coat.map;
        this.sealBump = coat.bump;
        this.sealMat = air(
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: this.sealMap,
            bumpMap: this.sealBump,
            bumpScale: 0.025,
            roughness: 0.34,
            metalness: 0.04,
          }),
          'seal-next',
        );
        this.sealMesh = new THREE.InstancedMesh(this.sealGeo, this.sealMat, total);
        this.sealMesh.frustumCulled = false;
        this.sealMesh.visible = false;
        this.sealMesh.castShadow = true;
        this.sealMesh.receiveShadow = true;
        this.group.add(this.sealMesh);

        let idx = 0;
        sealHabs.forEach((hab, cIdx) => {
          const sideX = Math.cos(hab.facing);
          const sideY = -Math.sin(hab.facing);
          const members: SealMember[] = [];
          for (let m = 0; m < 3; m++) {
            const swim = m === 2;
            const lat = (m - 0.5) * 2.6;
            const mx = swim ? hab.waterX : hab.x + sideX * lat;
            const my = swim ? hab.waterY : hab.y + sideY * lat;
            const mh = swim ? 0 : Math.max(0.08, world.height(mx, my));
            members.push({
              idx: idx++,
              x: mx,
              y: my,
              h: mh,
              // Angle basking seals broadside/three-quarters along the shoreline so their silhouette reads clearly from the water
              facing: hab.facing + (m === 0 ? 1.05 : m === 1 ? -1.15 : 0),
              phase: cIdx * 2.3 + m * 1.4,
              scale: 1.05 + ((cIdx + m) % 3) * 0.12,
              mode: swim ? 'swim' : 'bask',
            });
          }
          this.seals.push({ cx: hab.x, cy: hab.y, members });
        });
      }
    }
  }

  /**
   * Updates rotating lighthouse beams, coastal gulls, leaping dolphin pods, and harbor seal colonies.
   * Uses `clock` (frozen when paused) and skips splash bursts when `dt === 0`.
   */
  update(
    clock: number,
    dt: number,
    px: number,
    py: number,
    night: number,
    murk: number,
    waveAt: (x: number, y: number) => number,
    splash?: (x: number, y: number, k: number) => void,
  ) {
    if (this.disposed) return;

    const m4 = this._m4;
    const q = this._q;
    const e = this._e;
    const p = this._p;
    const s = this._s;

    // 1. Lighthouse beams: fade in cleanly at dusk/night or heavy fog
    const beamPower =
      Math.max(
        THREE.MathUtils.smoothstep(night, 0.06, 0.45),
        THREE.MathUtils.smoothstep(murk, 0.45, 0.85) * 0.55,
      ) *
      (1 + murk * 0.55);

    if (this.beamMat) this.beamMat.uniforms.uPower.value = beamPower;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      const vis = beamPower > 0.01 && Math.hypot(b.x - px, b.y - py) < LIGHTHOUSE_BEAM_DIST;
      b.pivot.visible = vis;
      if (vis) b.pivot.rotation.y = b.phase + clock * b.speed;
    }

    // 2. Coastal gulls
    const showGulls = night < (this.detailed ? 0.65 : 0.6);
    this.gulls.visible = showGulls;
    if (showGulls) {
      if (this.detailed) {
        for (let i = 0; i < this.gullCount; i++) {
          const close = i >= 16;
          const dir = i % 2 === 0 ? 1 : -1;
          const omega = (close ? 0.24 + (i % 4) * 0.045 : 0.14 + (i % 5) * 0.028) * dir;
          const a = clock * omega + i * 2.17;
          const R = close ? 16 + (i - 16) * 4.2 : 24 + (i % 4) * 16;
          const cx = close
            ? px + Math.sin(clock * 0.06 + i * 1.3) * 14
            : Math.round(px / 260) * 260 + Math.sin(i * 7.1) * 145;
          const cy = close
            ? py + Math.cos(clock * 0.05 + i * 1.9) * 14
            : Math.round(py / 260) * 260 + Math.cos(i * 4.3) * 145;
          const gx = cx + Math.cos(a) * R;
          const gy = cy + Math.sin(a) * R;
          const alt = (close ? 8.5 + (i % 5) * 2.8 : 14 + (i % 7) * 5.2) + Math.sin(clock * 0.32 + i * 1.7) * 2.4;
          const pitch = Math.cos(clock * 0.32 + i * 1.7) * 0.09;
          const bank = -dir * (0.28 + Math.min(0.22, Math.abs(omega) * 0.9));
          // Nose points along -Z, so tangent (-sin(a)*dir, cos(a)*dir) in game (x,y) maps to yaw
          const heading = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir);
          p.set(gx, alt, -gy);
          e.set(pitch, -heading, bank, 'YXZ');
          q.setFromEuler(e);
          s.setScalar(0.92 + (i % 4) * 0.07);
          m4.compose(p, q, s);
          this.gulls.setMatrixAt(i, m4);
        }
      } else {
        for (let i = 0; i < 16; i++) {
          const cx = Math.round(px / 260) * 260 + Math.sin(i * 7.1) * 150;
          const cy = Math.round(py / 260) * 260 + Math.cos(i * 4.3) * 150;
          const a = clock * (0.16 + (i % 5) * 0.03) + i * 2.1;
          const R = 22 + (i % 4) * 14;
          m4.makeRotationFromEuler(e.set(0, -a - Math.PI / 2 + Math.PI, 0.35, 'YXZ')).setPosition(
            cx + Math.cos(a) * R,
            13 + (i % 7) * 5 + Math.sin(clock * 0.3 + i) * 3,
            cy * -1 + Math.sin(a) * R,
          );
          this.gulls.setMatrixAt(i, m4);
        }
      }
      this.gulls.instanceMatrix.needsUpdate = true;
    }

    // 3. Jumping dolphin pods
    if (this.dolphins) {
      let anyPod = false;
      for (let i = 0; i < this.pods.length; i++) {
        const pod = this.pods[i];
        const dist = Math.hypot(pod.cx - px, pod.cy - py);
        if (dist > DOLPHIN_CULL_DIST) {
          for (const m of pod.members) {
            m4.makeScale(0, 0, 0);
            this.dolphins.setMatrixAt(m.idx, m4);
            m.wasOut = false;
          }
          continue;
        }
        anyPod = true;
        const baseAng = pod.phase + clock * pod.omega;
        const dirSign = pod.omega >= 0 ? 1 : -1;

        for (const m of pod.members) {
          const a = baseAng + m.offsetAlong;
          const r = pod.radius + m.offsetSide;
          const wx = pod.cx + Math.cos(a) * r;
          const wy = pod.cy + Math.sin(a) * r;
          const tx = -Math.sin(a) * dirSign;
          const ty = Math.cos(a) * dirSign;
          const heading = Math.atan2(tx, ty);

          const cyc = (((clock + m.phase) % m.period) + m.period) % m.period;
          const leapDur = 1.45;
          const u = cyc / leapDur;
          const leaping = u >= 0 && u <= 1;
          const surfY = waveAt(wx, wy);

          if (leaping) {
            const arc = Math.sin(u * Math.PI);
            const height = -0.35 + arc * 2.15;
            const slope = Math.cos(u * Math.PI) * 0.72;
            const out = height > 0.05;
            if (dt > 0 && out !== m.wasOut && dist < DOLPHIN_SPLASH_DIST) {
              splash?.(wx, wy, out ? 0.10 : 0.16);
            }
            m.wasOut = out;
            p.set(wx, surfY + height, -wy);
            e.set(slope, -heading, Math.sin(u * Math.PI) * 0.14 * dirSign, 'YXZ');
            q.setFromEuler(e);
            s.setScalar(1.0);
            m4.compose(p, q, s);
            this.dolphins.setMatrixAt(m.idx, m4);
          } else {
            if (dt > 0 && m.wasOut && dist < DOLPHIN_SPLASH_DIST) {
              splash?.(wx, wy, 0.14);
            }
            m.wasOut = false;
            m4.makeScale(0, 0, 0);
            this.dolphins.setMatrixAt(m.idx, m4);
          }
        }
      }
      this.dolphins.visible = anyPod;
      if (anyPod) this.dolphins.instanceMatrix.needsUpdate = true;
    }

    // 4. Coastal harbor seals (behind ?look=next)
    if (this.sealMesh) {
      let anySeal = false;
      for (let i = 0; i < this.seals.length; i++) {
        const col = this.seals[i];
        const dist = Math.hypot(col.cx - px, col.cy - py);
        if (dist > SEAL_CULL_DIST) {
          for (const m of col.members) {
            m4.makeScale(0, 0, 0);
            this.sealMesh.setMatrixAt(m.idx, m4);
          }
          continue;
        }
        anySeal = true;
        for (const m of col.members) {
          if (m.mode === 'bask') {
            // Hauled-out basking seal: gentle idle breathing & curious head turn toward passing boats
            const sway = Math.sin(clock * 0.65 + m.phase) * 0.14;
            const tilt = Math.sin(clock * 1.1 + m.phase * 1.7) * 0.04;
            p.set(m.x, m.h - 0.03, -m.y);
            e.set(tilt, -m.facing + sway, Math.sin(m.phase) * 0.12, 'YXZ');
            q.setFromEuler(e);
            s.setScalar(m.scale);
          } else {
            // Swimming / bottling seal: bobs upright with snout above the swells looking toward the boat
            const bob = Math.sin(clock * 1.45 + m.phase) * 0.11;
            const surfY = waveAt(m.x, m.y);
            const lookAng = Math.atan2(px - m.x, py - m.y);
            p.set(m.x, surfY - 0.12 + bob, -m.y);
            e.set(0.68 + Math.sin(clock * 0.9 + m.phase) * 0.08, -lookAng, Math.sin(clock * 0.7 + m.phase) * 0.06, 'YXZ');
            q.setFromEuler(e);
            s.setScalar(m.scale);
          }
          m4.compose(p, q, s);
          this.sealMesh.setMatrixAt(m.idx, m4);
        }
      }
      this.sealMesh.visible = anySeal;
      if (anySeal) this.sealMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.beamGeo?.dispose();
    this.beamMat?.dispose();
    this.gullGeo.dispose();
    this.gullMat.dispose();
    this.gulls.dispose();
    this.dolphinGeo?.dispose();
    this.dolphinMat?.dispose();
    this.dolphinTex?.dispose();
    this.dolphins?.dispose();
    this.sealGeo?.dispose();
    this.sealMat?.dispose();
    this.sealMap?.dispose();
    this.sealBump?.dispose();
    this.sealMesh?.dispose();
    this.beams.length = 0;
    this.pods.length = 0;
    this.seals.length = 0;
    this.group.clear();
  }
}
