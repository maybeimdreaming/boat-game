// The redwood grove (N-03a / N-03b, behind ?look=next on Balanced & Full; skipped on Light):
// Maps and dresses up to three of Foghorn Bay's densest coastal redwood stands—always including the
// densest coastal stand visited by the reference forest view—into atmospheric redwood cathedrals
// with fallen mossy nurse logs, sword-fern & sorrel trunk rings, mossy root/boulder mounds, and
// angled volumetric morning sun shafts cutting between the trunks.
import * as THREE from 'three';
import { clamp } from '../../sim/world.ts';
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing, light } from '../level.ts';
import { next } from '../look.ts';
import { U, air } from './atmosphere.ts';
import { limb } from './shapes.ts';
import { dress } from './surfaces.ts';

/** A mapped coastal redwood grove: world centre (x, y), ground elevation z, and dressing radius r (m). */
export interface GroveSpot {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** Minimal tree-stand input matching Land cells and Forest stands. */
export interface GroveStand {
  x: number;
  y: number;
  r: number;
  at: THREE.InstancedMesh;
}

/** Distance in metres beyond which an entire grove group is culled (0 draw calls from open water). */
export const GROVE_CULL_DIST = 240;
const GROVE_RADIUS = 78;
const MAX_GROVES = 3;
const MIN_GROVE_SEP = 520;

interface TreeSample {
  x: number;
  y: number;
  z: number;
  h: number;
}

interface PlacedLog {
  x: number;
  y: number;
  dx: number;
  dy: number;
  len: number;
  rad: number;
}

interface GroveCluster {
  spot: GroveSpot;
  group: THREE.Group;
}

/**
 * Volumetric sun-shaft intensity factor in [0, 1].
 * Fades in strongly during golden low morning/evening sun (covering 0.04 < sunY < 0.48,
 * including Foghorn Bay's hour = 8 morning sun at sunY ≈ 0.45) and vanishes at noon and night.
 */
export function sunShaftStrength(sunY: number, night: number, murk: number): number {
  const ss = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const lowSun = ss(0.03, 0.12, sunY) * ss(0.56, 0.44, sunY);
  return lowSun * clamp(1 - night, 0, 1) * clamp(1 - 0.82 * murk, 0, 1);
}

/**
 * Maps up to 3 of Foghorn Bay's densest coastal redwood/conifer forest stands.
 * Always picks the densest stand first using the exact local-density scan used by the
 * `forest` reference view (`tools/look/look.mjs`) so the primary grove wraps the exact
 * cathedral stand where the morning view stands. Returns [] on every other map.
 */
export function pickRedwoodGroves(
  w: World,
  stands: readonly GroveStand[],
): GroveSpot[] {
  if (w.meta.id !== 'foghorn' || stands.length === 0) return [];

  const ranked = stands
    .map((s) => ({ s, n: Math.min(s.at.count, s.at.instanceMatrix.count) }))
    .filter((e) => e.n > 0)
    .sort((a, b) => b.n - a.n);

  const spots: GroveSpot[] = [];

  for (const { s, n } of ranked) {
    if (spots.length >= MAX_GROVES) break;
    const M = s.at.instanceMatrix.array as Float32Array;
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      px[i] = M[i * 16 + 12];
      py[i] = -M[i * 16 + 14];
    }

    // Exact stride (29) on real stands matches tools/look/look.mjs's `forest` finder;
    // falls back to stride 1 on compact stands (< 60 trees).
    const step = n >= 60 ? 29 : 1;
    let hiClear = -1;
    let bx = 0;
    let by = 0;
    let hiAny = -1;
    let fx = 0;
    let fy = 0;

    for (let k = 0; k < n; k += step) {
      const cx = px[k] + 5;
      const cy = py[k];
      let count = 0;
      let close = 0;
      for (let i = 0; i < n; i++) {
        const dx = px[i] - cx;
        const dy = py[i] - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < 3600) {
          count++;
          if (d2 < 12.25) close++;
        }
      }
      if (count > hiClear && !close) {
        hiClear = count;
        bx = cx;
        by = cy;
      }
      if (count > hiAny) {
        hiAny = count;
        fx = cx;
        fy = cy;
      }
    }

    const gx = hiClear > 0 ? bx : fx;
    const gy = hiClear > 0 ? by : fy;
    if (hiClear <= 0 && hiAny <= 0) continue;

    const gz = w.height(gx, gy);
    if (gz < 1.5) continue;

    let tooClose = false;
    for (const prev of spots) {
      if (Math.hypot(prev.x - gx, prev.y - gy) < MIN_GROVE_SEP) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    spots.push({ x: gx, y: gy, z: gz, r: GROVE_RADIUS });
  }

  return spots;
}

/**
 * Sculpted gnarled fallen redwood nurse log (normalized length ~1 m along X, radius ~0.1 m).
 * Deep cinnamon-redwood bark underneath and along shaded flanks, transitioning organically into
 * lush velvet emerald coastal moss across the upper ridge via vertex colours.
 */
export function nurseLogShape(): THREE.BufferGeometry {
  const g = limb(
    [
      [-0.50, -0.015, 0.018],
      [-0.32, 0.018, -0.014],
      [-0.12, 0.028, 0.012],
      [0.08, 0.024, 0.016],
      [0.28, 0.012, -0.010],
      [0.44, 0.002, 0.008],
      [0.50, -0.012, 0.000],
    ],
    [0.125, 0.112, 0.104, 0.110, 0.096, 0.082, 0.062],
    0.88,
    16,
    10,
  );

  // Add longitudinal redwood bark fluting and gnarly knots, then recompute normals.
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, y);
    const flute =
      1.0 +
      0.075 * Math.sin(ang * 9.0 + x * 6.5) +
      0.045 * Math.cos(ang * 5.0 - x * 11.0) +
      0.035 * Math.sin(x * 19.0 + ang * 3.0);
    pos.setXYZ(i, x, y * flute, z * flute);
  }
  g.computeVertexNormals();

  // Vertex colours: rich cinnamon-redwood bark on lower/side faces, lush emerald moss on top.
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const ny = nor.getY(i);
    const nz = nor.getZ(i);
    const grain = 0.5 + 0.5 * Math.sin(x * 23.0 + nz * 14.0) * Math.cos(x * 13.0 - ny * 9.0);
    const mossNoise = 0.5 + 0.5 * Math.sin(x * 15.0 + nz * 7.0) * Math.cos(x * 8.0 + nz * 11.0);
    const moss = clamp((ny + 0.12 + (mossNoise - 0.5) * 0.36 - 0.28) / 0.38, 0, 1);
    const mossSmooth = moss * moss * (3 - 2 * moss);

    // Dark damp ground-contact shading underneath
    const belly = clamp((ny + 0.65) / 0.75, 0.42, 1.0);

    // Cinnamon redwood bark (linear RGB)
    const br = (0.14 + 0.10 * grain) * belly;
    const bg = (0.058 + 0.045 * grain) * belly;
    const bb = (0.034 + 0.025 * grain) * belly;

    // Lush emerald coastal moss (linear RGB)
    const mr = 0.052 + 0.055 * mossNoise;
    const mg = 0.138 + 0.072 * mossNoise;
    const mb = 0.024 + 0.020 * mossNoise;

    col[i * 3] = br + (mr - br) * mossSmooth;
    col[i * 3 + 1] = bg + (mg - bg) * mossSmooth;
    col[i * 3 + 2] = bb + (mb - bb) * mossSmooth;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/**
 * Lush multi-frond coastal sword-fern & redwood sorrel rosette cluster (~1.4 m diameter, ~0.95 m tall).
 * Built with V-folded arching fronds so every frond holds volume from all angles and catches
 * morning rim light; UV.x runs 0 (rachis) -> 1 (pinna tip) and UV.y runs 0 (base) -> 1 (frond tip).
 */
export function swordFernClusterShape(): THREE.BufferGeometry {
  const R = rng(307);
  const fronds = 14;
  const sorrel = 6;
  const segsF = 4;
  const segsS = 2;
  const totalTris = fronds * segsF * 4 + sorrel * segsS * 4;
  const pos = new Float32Array(totalTris * 9);
  const nor = new Float32Array(totalTris * 9);
  const uv = new Float32Array(totalTris * 6);
  const col = new Float32Array(totalTris * 9);
  let vo = 0;
  let uo = 0;

  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    n0: [number, number, number],
    u0: [number, number],
    u1: [number, number],
    u2: [number, number],
    c0: [number, number, number],
    c1: [number, number, number],
    c2: [number, number, number],
  ) => {
    const pts = [p0, p1, p2];
    const uvs = [u0, u1, u2];
    const cls = [c0, c1, c2];
    for (let k = 0; k < 3; k++) {
      pos[vo] = pts[k][0];
      pos[vo + 1] = pts[k][1];
      pos[vo + 2] = pts[k][2];
      nor[vo] = n0[0];
      nor[vo + 1] = n0[1];
      nor[vo + 2] = n0[2];
      col[vo] = cls[k][0];
      col[vo + 1] = cls[k][1];
      col[vo + 2] = cls[k][2];
      uv[uo] = uvs[k][0];
      uv[uo + 1] = uvs[k][1];
      vo += 3;
      uo += 2;
    }
  };

  const addFrond = (
    ang: number,
    reach: number,
    rise: number,
    maxW: number,
    segs: number,
    bright: number,
    droop: number,
    baseOff: number,
  ) => {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const tx = -sa;
    const tz = ca;

    const spine = (t: number): [number, number, number] => {
      const r = baseOff + reach * (t * 0.92 + 0.08 * t * t);
      const y = rise * (Math.sin(t * Math.PI * 0.68) * 1.06 - droop * t * t * t);
      return [ca * r, Math.max(0.01, y), sa * r];
    };
    const halfW = (t: number) => maxW * Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.28 + 0.72 * (1 - t * 0.25));
    const tint = (t: number, edge: number): [number, number, number] => {
      const lift = t * 0.85 + edge * 0.15;
      return [
        THREE.MathUtils.lerp(0.026, 0.108 + bright * 0.032, lift),
        THREE.MathUtils.lerp(0.062, 0.205 + bright * 0.045, lift),
        THREE.MathUtils.lerp(0.015, 0.036 + bright * 0.012, lift),
      ];
    };

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const c0 = spine(t0);
      const c1 = spine(t1);
      const w0 = halfW(t0);
      const w1 = halfW(t1);
      // Slight V-fold lift along the leaflet blades for 3D grazing light & volume
      const cup0 = w0 * 0.24;
      const cup1 = w1 * 0.24;

      const l0: [number, number, number] = [c0[0] - tx * w0, c0[1] + cup0, c0[2] - tz * w0];
      const r0: [number, number, number] = [c0[0] + tx * w0, c0[1] + cup0, c0[2] + tz * w0];
      const l1: [number, number, number] = [c1[0] - tx * w1, c1[1] + cup1, c1[2] - tz * w1];
      const r1: [number, number, number] = [c1[0] + tx * w1, c1[1] + cup1, c1[2] + tz * w1];

      const colC0 = tint(t0, 0);
      const colC1 = tint(t1, 0);
      const colE0 = tint(t0, 1);
      const colE1 = tint(t1, 1);

      const nL: [number, number, number] = [ca * 0.28 - tx * 0.24, 0.92, sa * 0.28 - tz * 0.24];
      const nR: [number, number, number] = [ca * 0.28 + tx * 0.24, 0.92, sa * 0.28 + tz * 0.24];

      // Left leaflet half
      pushTri(c0, l0, c1, nL, [0, t0], [1, t0], [0, t1], colC0, colE0, colC1);
      pushTri(l0, l1, c1, nL, [1, t0], [1, t1], [0, t1], colE0, colE1, colC1);
      // Right leaflet half
      pushTri(c0, c1, r0, nR, [0, t0], [0, t1], [1, t0], colC0, colC1, colE0);
      pushTri(r0, c1, r1, nR, [1, t0], [0, t1], [1, t1], colE0, colC1, colE1);
    }
  };

  // Outer & inner whorls of arching sword-fern fronds
  for (let i = 0; i < fronds; i++) {
    const inner = i >= fronds - 4;
    const ang = i * 2.39996 + (R() - 0.5) * 0.26;
    const reach = inner ? 0.52 + R() * 0.24 : 0.78 + R() * 0.42;
    const rise = inner ? 0.72 + R() * 0.34 : 0.52 + R() * 0.38;
    const maxW = 0.14 + R() * 0.055;
    addFrond(ang, reach, rise, maxW, segsF, inner ? 0.85 : R() * 0.5, inner ? 0.16 : 0.34 + R() * 0.18, 0.04);
  }

  // Low bright woodland sorrel / skirt sprigs hugging the root crown
  for (let i = 0; i < sorrel; i++) {
    const ang = (i / sorrel) * Math.PI * 2 + R() * 0.45;
    addFrond(ang, 0.36 + R() * 0.22, 0.22 + R() * 0.16, 0.15 + R() * 0.05, segsS, 0.95, 0.25, 0.10);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/**
 * Low organic mossy coastal boulder / redwood root-buttress & bark-litter mound.
 * Flattened underneath to bed cleanly into sloped ground without floating.
 */
export function mossyMoundShape(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const lobe =
      0.86 +
      0.22 * Math.sin(x * 3.7 + z * 2.9) * Math.cos(z * 4.1 - y * 2.3) +
      0.11 * Math.sin(x * 7.3 - z * 6.1 + y * 4.2);
    const ySquash = y < 0 ? y * 0.36 : y * 0.64;
    pos.setXYZ(i, x * 1.28 * lobe, Math.max(-0.34, ySquash * lobe + 0.06), z * 1.05 * lobe);
  }
  g.computeVertexNormals();

  const nor = g.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = nor.getY(i);
    const n = 0.5 + 0.5 * Math.sin(x * 5.2 + z * 4.7) * Math.cos(z * 6.3 - y * 5.1);
    const moss = clamp((ny + (n - 0.5) * 0.34 - 0.28) / 0.36, 0, 1);
    const m = moss * moss * (3 - 2 * moss);

    // Dark coastal stone / damp redwood humus flanks (linear RGB)
    const sr = 0.088 + 0.052 * n;
    const sg = 0.072 + 0.036 * n;
    const sb = 0.056 + 0.028 * n;

    // Thick emerald-olive woodland moss cap (linear RGB)
    const mr = 0.048 + 0.048 * n;
    const mg = 0.128 + 0.062 * n;
    const mb = 0.022 + 0.018 * n;

    col[i * 3] = sr + (mr - sr) * m;
    col[i * 3 + 1] = sg + (mg - sg) * m;
    col[i * 3 + 2] = sb + (mb - sb) * m;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** Unit vertical quad for one volumetric sun-shaft sheet (x in [-0.5, 0.5], y in [0, 1]). */
export function sunShaftShape(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0],
      3,
    ),
  );
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return g;
}

/** Photo-dressed cinnamon-redwood & emerald-moss nurse log material. */
export function nurseLogMaterial(): THREE.MeshStandardMaterial {
  const m = air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.90,
      metalness: 0,
    }),
    'grove-log',
  );
  return dress(m, 'bark', { tint: 0.92, size: 1.35, bump: 1.15 });
}

/**
 * Forest-floor sword-fern & sorrel ring material with gentle breeze sway, procedural serrated
 * pinnae edges (0 extra texture samplers), and warm golden-green morning backlit translucency.
 */
export function fernRingMaterial(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    'grove-fern',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uT;\nvarying float vTip;\nvarying vec2 vFrondUv;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTip = clamp(position.y / 0.95, 0.0, 1.0);
          vFrondUv = uv;
          {
            vec3 ip = vec3(0.0);
            #ifdef USE_INSTANCING
              ip = instanceMatrix[3].xyz;
            #endif
            float ph = uT * 1.45 + ip.x * 0.17 + ip.z * 0.13;
            float bend = vTip * vTip;
            transformed.x += bend * 0.048 * (sin(ph) + 0.45 * sin(ph * 2.3 + position.z * 3.0));
            transformed.z += bend * 0.036 * cos(ph * 0.9 + position.x * 3.0);
          }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vTip;\nvarying vec2 vFrondUv;',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            // Serrated sword-fern pinnae silhouette & central rachis vein (0 texture samplers)
            float rib = sin(vFrondUv.y * 54.0 - vFrondUv.x * 3.2);
            float notch = 0.74 + 0.26 * rib;
            if (vFrondUv.y > 0.06 && vFrondUv.y < 0.96 && vFrondUv.x > notch) discard;
            float vein = smoothstep(0.02, 0.18, vFrondUv.x);
            diffuseColor.rgb *= mix(0.76, 1.06 + 0.08 * rib, vein);
          }`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\nnormal *= faceDirection;',
        )
        .replace(
          '#include <lights_physical_fragment>',
          '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.35; material.specularColorBlended *= 0.35; material.specularF90 = 0.10;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 viewDir = normalize(vWp - cameraPosition);
            float backLit = pow(max(dot(viewDir, uSun), 0.0), 3.0) * smoothstep(0.02, 0.15, uSun.y) * (1.0 - 0.75 * uMurk);
            totalEmissiveRadiance += diffuseColor.rgb * uSunC * vec3(1.15, 1.04, 0.34) * (0.15 * (0.30 + 0.70 * vTip)) * backLit;
          }`,
        );
    },
    0.6,
  );
}

/** Photo-dressed mossy forest boulder & redwood root-mound material. */
export function mossyMoundMaterial(): THREE.MeshStandardMaterial {
  const m = air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0,
    }),
    'grove-mound',
  );
  return dress(m, 'moss', { tint: 0.88, size: 1.4, bump: 1.1 });
}

/**
 * Custom additive volumetric morning sun-shaft ShaderMaterial (0 texture samplers).
 * Cylindrically billboards each sheet around the live sun axis (`uShaftDir`, synced to `U.uSun`),
 * with soft Fresnel, vertical, and radial Gaussian falloff so there are never hard card edges.
 */
export function sunShaftMaterial(shaftDir: THREE.IUniform<THREE.Vector3>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSun: U.uSun,
      uSunC: U.uSunC,
      uNight: U.uNight,
      uMurk: U.uMurk,
      uT: U.uT,
      uShaftDir: shaftDir,
    },
    vertexShader: /* glsl */ `
      attribute vec4 aShaft;
      uniform vec3 uShaftDir;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      varying float vFresnel;
      varying float vDistFade;

      void main() {
        vUv = uv;
        vPhase = aShaft.z;
        vStrength = aShaft.w;

        vec4 localOrigin = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          localOrigin = instanceMatrix * localOrigin;
        #endif
        vec3 origin = (modelMatrix * localOrigin).xyz;
        vec3 axis = normalize(uShaftDir + vec3(0.0, 1e-5, 0.0));
        vec3 mid = origin + axis * (aShaft.y * 0.44);
        vec3 toCam = cameraPosition - mid;
        float camDist = length(toCam);
        vec3 viewDir = toCam / max(camDist, 1e-3);

        vec3 crossV = cross(axis, viewDir);
        float sinAngle = length(crossV);
        vec3 side = sinAngle > 1e-3 ? (crossV / sinAngle) : normalize(cross(axis, vec3(0.0, 1.0, 0.0)));

        // Subtle fan widening as the shaft descends through canopy gaps toward the ferns
        float widen = mix(1.24, 0.72, position.y);
        vec3 wp = origin + axis * (position.y * aShaft.y) + side * (position.x * aShaft.x * widen);

        vFresnel = mix(0.50, 1.0, smoothstep(0.04, 0.34, sinAngle));
        vDistFade = smoothstep(3.0, 10.0, camDist) * smoothstep(210.0, 115.0, camDist);

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun, uSunC;
      uniform float uNight, uMurk, uT;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      varying float vFresnel;
      varying float vDistFade;

      void main() {
        float lowSun = smoothstep(0.03, 0.12, uSun.y) * smoothstep(0.72, 0.42, uSun.y);
        float active = lowSun * (1.0 - uNight) * (1.0 - 0.82 * uMurk);
        if (active < 0.002) discard;

        // Soft radial Gaussian falloff across width (zero at left/right card edges)
        float u = vUv.x * 2.0 - 1.0;
        float radial = exp(-u * u * 2.4) * smoothstep(1.0, 0.10, abs(u));

        // Soft vertical falloff (dissolves gently at forest floor and high canopy)
        float vert = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.42, vUv.y);
        vert *= mix(0.86, 1.28, smoothstep(0.12, 0.72, vUv.y));

        // Delicate bough-split crepuscular sub-streaks & slow mist drift
        float streak1 = 0.72 + 0.28 * sin(u * 5.2 + vPhase * 6.28318 + sin(uT * 0.12 + vPhase * 3.0) * 0.35);
        float streak2 = 0.82 + 0.18 * sin(u * 11.4 - vUv.y * 1.4 + vPhase * 13.7);
        float drift = 0.90 + 0.10 * sin(vUv.y * 8.5 - uT * 0.20 + vPhase * 9.1 + u * 2.0);

        float density = radial * vert * streak1 * streak2 * drift * vFresnel * vDistFade * vStrength * active;

        vec3 sunNorm = uSunC / max(max(uSunC.r, max(uSunC.g, uSunC.b)), 0.001);
        vec3 gold = mix(vec3(1.0, 0.82, 0.42), sunNorm * vec3(1.10, 0.96, 0.70), 0.48);
        gl_FragColor = vec4(gold * density * 1.38, 0.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** Tests whether world point (x, y) is safely clear of all non-elevated roads on `w`. */
function clearOfRoads(w: World, x: number, y: number, pad = 3.5): boolean {
  for (const r of w.meta.roads ?? []) {
    const n = r.p.length / 2;
    const lim = r.half + pad;
    const lim2 = lim * lim;
    for (let i = 0; i + 1 < n; i++) {
      const ax = r.p[2 * i];
      const ay = r.p[2 * i + 1];
      if ((r.h?.[i] ?? 0) - w.height(ax, ay) > 6) continue;
      const bx = r.p[2 * i + 2];
      const by = r.p[2 * i + 3];
      const vx = bx - ax;
      const vy = by - ay;
      const l2 = vx * vx + vy * vy || 1;
      const t = clamp(((x - ax) * vx + (y - ay) * vy) / l2, 0, 1);
      const dx = x - (ax + vx * t);
      const dy = y - (ay + vy * t);
      if (dx * dx + dy * dy < lim2) return false;
    }
  }
  return true;
}

/**
 * Dresses up to 3 Foghorn Bay coastal redwood stands with fallen mossy nurse logs, sword-fern &
 * sorrel trunk rings, mossy root/boulder mounds, and angled volumetric morning sun shafts.
 * Built only for Foghorn Bay when `?look=next` is active on Balanced/Full; stays empty otherwise.
 */
export class RedwoodGrove {
  readonly group = new THREE.Group();
  readonly spots: readonly GroveSpot[];
  readonly shaftDir: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(0.85, 0.45, 0.15).normalize() };

  private readonly clusters: GroveCluster[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly meshes: THREE.InstancedMesh[] = [];

  constructor(
    w: World,
    stands: readonly GroveStand[],
    free?: (x: number, y: number) => boolean,
  ) {
    this.syncShaftDir();
    if (w.meta.id !== 'foghorn' || !next() || light()) {
      this.spots = [];
      return;
    }

    const picked = pickRedwoodGroves(w, stands);
    this.spots = picked;
    if (picked.length === 0) return;

    const full = drawing.level === 'full';
    const logGoal = full ? 18 : 12;
    const fernGoal = full ? 74 : 48;
    const moundGoal = full ? 26 : 18;
    const shaftGoal = full ? 14 : 10;

    // Shared sculpted geometries & materials across all Foghorn Bay groves
    const logGeo = nurseLogShape();
    const fernGeo = swordFernClusterShape();
    const moundGeo = mossyMoundShape();
    const logMat = nurseLogMaterial();
    const fernMat = fernRingMaterial();
    const moundMat = mossyMoundMaterial();
    const shaftMat = sunShaftMaterial(this.shaftDir);
    this.geos.push(logGeo, fernGeo, moundGeo);
    this.mats.push(logMat, fernMat, moundMat, shaftMat);

    const isClear = (x: number, y: number): boolean => {
      if (w.height(x, y) < 1.8) return false;
      if (free && !free(x, y)) return false;
      if (w.structDist(x, y, 16) < 8) return false;
      return clearOfRoads(w, x, y, 3.5);
    };

    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const axX = new THREE.Vector3();
    const axY = new THREE.Vector3();
    const axZ = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();

    picked.forEach((spot, gi) => {
      const R = rng(701 + gi * 97);
      const trees = this.collectTrees(stands, spot);
      // Sort grandest trunks first for preferential fern rings & buttressed root mounds
      const tallTrees = trees.slice().sort((a, b) => b.h - a.h);
      const nearTrunk = (x: number, y: number, minDist: number): boolean => {
        const d2 = minDist * minDist;
        for (const t of trees) {
          const dx = t.x - x;
          const dy = t.y - y;
          if (dx * dx + dy * dy < d2) return true;
        }
        return false;
      };

      const sub = new THREE.Group();
      sub.visible = false; // Distance-culled until update(camX, camY) sees dist < 240 m

      // 1. Fallen mossy nurse logs (~18 per grove), slope-aligned to terrain
      const logMats: number[] = [];
      const placedLogs: PlacedLog[] = [];
      for (let attempt = 0; attempt < logGoal * 14 && placedLogs.length < logGoal; attempt++) {
        // Place the first third in the prime foreground/midground ring (7..38 m), rest out to 66 m
        const inner = placedLogs.length < Math.ceil(logGoal * 0.42);
        const radDist = inner ? 7 + R() * 31 : 12 + Math.sqrt(R()) * (spot.r - 22);
        const ang = R() * Math.PI * 2;
        const cx = spot.x + Math.cos(ang) * radDist;
        const cy = spot.y + Math.sin(ang) * radDist;
        if (Math.hypot(cx - spot.x, cy - spot.y) < 4.8) continue;

        const len = 5.0 + R() * 4.0;
        const rad = 0.45 + R() * 0.40;
        const yaw = R() * Math.PI * 2;
        const dx = Math.cos(yaw);
        const dy = Math.sin(yaw);
        const hl = len * 0.5;
        const ax = cx - dx * hl;
        const ay = cy - dy * hl;
        const bx = cx + dx * hl;
        const by = cy + dy * hl;

        if (!isClear(cx, cy) || !isClear(ax, ay) || !isClear(bx, by)) continue;
        if (nearTrunk(cx, cy, 2.2) || nearTrunk(ax, ay, 1.8) || nearTrunk(bx, by, 1.8)) continue;

        // Avoid stacking logs on top of one another
        let overlap = false;
        for (const p of placedLogs) {
          if (Math.hypot(p.x - cx, p.y - cy) < (p.len + len) * 0.42) {
            overlap = true;
            break;
          }
        }
        if (overlap) continue;

        const za = w.height(ax, ay);
        const zb = w.height(bx, by);
        const zc = w.height(cx, cy);
        // Reject sharp convex crests where ends would float or cliffs too steep to hold a fallen log
        if (Math.abs((za + zb) * 0.5 - zc) > 0.65 || Math.abs(zb - za) / len > 0.45) continue;

        // Align log's X-axis cleanly along the ground slope from end A to end B, with mossy +Y facing skyward
        axX.set(bx - ax, zb - za, -(by - ay)).normalize();
        axY.copy(up).addScaledVector(axX, -axX.y).normalize();
        axZ.crossVectors(axX, axY).normalize();
        const rScale = rad / 0.1;
        m4.makeBasis(
          axX.multiplyScalar(len),
          axY.multiplyScalar(rScale),
          axZ.multiplyScalar(rScale),
        );
        m4.setPosition(cx, Math.min((za + zb) * 0.5, zc) + rad * 0.44, -cy);
        logMats.push(...m4.elements);
        placedLogs.push({ x: cx, y: cy, dx, dy, len, rad });
      }

      if (logMats.length > 0) {
        const count = logMats.length / 16;
        const im = new THREE.InstancedMesh(logGeo, logMat, count);
        (im.instanceMatrix.array as Float32Array).set(logMats);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = full;
        im.receiveShadow = true;
        im.matrixAutoUpdate = false;
        im.computeBoundingSphere();
        sub.add(im);
        this.meshes.push(im);
      }

      // 2. Buttressed moss-skirted roots & forest-floor sword-fern rings (~74 per grove)
      const fernMats: number[] = [];
      const fernCols: number[] = [];
      const pushFern = (x: number, y: number, scaleMin: number, scaleSpan: number) => {
        if (!isClear(x, y)) return false;
        const z = w.height(x, y);
        const gx = (w.height(x + 1.5, y) - w.height(x - 1.5, y)) / 3;
        const gy = (w.height(x, y + 1.5) - w.height(x, y - 1.5)) / 3;
        const sw = scaleMin + R() * scaleSpan;
        const sh = sw * (0.78 + R() * 0.48);
        pos.set(x, z - 0.06, -y);
        // Pitch slightly with ground slope so fern crowns hug the hillside
        q.setFromEuler(
          e.set(clamp(gy * 0.55, -0.35, 0.35), R() * Math.PI * 2, clamp(-gx * 0.55, -0.35, 0.35), 'YXZ'),
        );
        m4.compose(pos, q, sc.set(sw, sh, sw));
        fernMats.push(...m4.elements);
        col.setRGB(0.84 + R() * 0.34, 0.88 + R() * 0.28, 0.78 + R() * 0.28);
        fernCols.push(col.r, col.g, col.b);
        return true;
      };

      // 2a. Tight sword-fern rings encircling ancient trunk bases (~48% of budget)
      const trunkFernBudget = Math.round(fernGoal * 0.48);
      for (let ti = 0; ti < tallTrees.length && fernMats.length / 16 < trunkFernBudget; ti++) {
        const t = tallTrees[ti];
        const ringN = t.h > 14 ? 3 : 2;
        const baseAng = R() * Math.PI * 2;
        for (let k = 0; k < ringN && fernMats.length / 16 < trunkFernBudget; k++) {
          const a = baseAng + (k / ringN) * Math.PI * 2 + (R() - 0.5) * 0.5;
          const dist = 0.85 + R() * 1.45;
          pushFern(t.x + Math.cos(a) * dist, t.y + Math.sin(a) * dist, 0.95, 0.72);
        }
      }

      // 2b. Sword-fern beds hugging fallen mossy nurse logs (~32% of budget)
      const logFernBudget = Math.round(fernGoal * 0.80);
      for (const lg of placedLogs) {
        if (fernMats.length / 16 >= logFernBudget) break;
        const perLog = 2;
        for (let k = 0; k < perLog && fernMats.length / 16 < logFernBudget; k++) {
          const along = (R() - 0.5) * lg.len * 0.82;
          const sideSign = k % 2 === 0 ? 1 : -1;
          const sideOff = sideSign * (lg.rad + 0.45 + R() * 0.65);
          const fx = lg.x + lg.dx * along - lg.dy * sideOff;
          const fy = lg.y + lg.dy * along + lg.dx * sideOff;
          pushFern(fx, fy, 0.90, 0.75);
        }
      }

      // 2c. Lush understory fern pockets carpeting open glades between trunks (remaining budget)
      for (let attempt = 0; attempt < fernGoal * 6 && fernMats.length / 16 < fernGoal; attempt++) {
        const radDist = 4.2 + Math.sqrt(R()) * (spot.r - 12);
        const a = R() * Math.PI * 2;
        pushFern(spot.x + Math.cos(a) * radDist, spot.y + Math.sin(a) * radDist, 0.85, 0.80);
      }

      if (fernMats.length > 0) {
        const count = fernMats.length / 16;
        const im = new THREE.InstancedMesh(fernGeo, fernMat, count);
        (im.instanceMatrix.array as Float32Array).set(fernMats);
        im.instanceMatrix.needsUpdate = true;
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(fernCols), 3);
        im.receiveShadow = true;
        im.matrixAutoUpdate = false;
        im.computeBoundingSphere();
        sub.add(im);
        this.meshes.push(im);
      }

      // 3. Mossy forest boulders, buttressed root knees & bark-litter mounds (~26 per grove)
      const moundMats: number[] = [];
      const pushMound = (x: number, y: number, wMin: number, wSpan: number, hMin: number, hSpan: number) => {
        if (!isClear(x, y)) return false;
        const z = w.height(x, y);
        const sw = wMin + R() * wSpan;
        const sh = hMin + R() * hSpan;
        pos.set(x, z - 0.14, -y);
        q.setFromEuler(e.set((R() - 0.5) * 0.22, R() * Math.PI * 2, (R() - 0.5) * 0.22));
        m4.compose(pos, q, sc.set(sw, sh, sw * (0.76 + R() * 0.44)));
        moundMats.push(...m4.elements);
        return true;
      };

      // 3a. Flared mossy root-buttress mounds skirting the grandest trunks
      const rootBudget = Math.round(moundGoal * 0.54);
      for (let ti = 0; ti < tallTrees.length && moundMats.length / 16 < rootBudget; ti++) {
        const t = tallTrees[ti];
        const a = R() * Math.PI * 2;
        const off = 0.35 + R() * 0.85;
        pushMound(t.x + Math.cos(a) * off, t.y + Math.sin(a) * off, 0.85, 0.85, 0.45, 0.55);
      }

      // 3b. Organic mossy coastal boulders & bark-humus hummocks breaking up the flat forest floor
      for (let attempt = 0; attempt < moundGoal * 8 && moundMats.length / 16 < moundGoal; attempt++) {
        const radDist = 5.5 + Math.sqrt(R()) * (spot.r - 14);
        const a = R() * Math.PI * 2;
        const mx = spot.x + Math.cos(a) * radDist;
        const my = spot.y + Math.sin(a) * radDist;
        if (Math.hypot(mx - spot.x, my - spot.y) < 4.5) continue;
        pushMound(mx, my, 0.85, 1.35, 0.42, 0.72);
      }

      if (moundMats.length > 0) {
        const count = moundMats.length / 16;
        const im = new THREE.InstancedMesh(moundGeo, moundMat, count);
        (im.instanceMatrix.array as Float32Array).set(moundMats);
        im.instanceMatrix.needsUpdate = true;
        im.receiveShadow = true;
        im.matrixAutoUpdate = false;
        im.computeBoundingSphere();
        sub.add(im);
        this.meshes.push(im);
      }

      // 4. Volumetric morning sun shafts (14 angled translucent god-ray sheets slicing between trunks)
      const shaftMats: number[] = [];
      const shaftAttrs: number[] = [];
      for (let attempt = 0; attempt < shaftGoal * 10 && shaftAttrs.length / 4 < shaftGoal; attempt++) {
        const idx = shaftAttrs.length / 4;
        // Distribute half in the dramatic near-midground cathedral aisle (11..42 m), rest deeper in the grove
        const inner = idx < Math.ceil(shaftGoal * 0.55);
        const radDist = inner ? 11 + R() * 31 : 22 + R() * (spot.r - 30);
        const a = (idx / shaftGoal) * Math.PI * 2 + (R() - 0.5) * 0.55;
        const sx = spot.x + Math.cos(a) * radDist;
        const sy = spot.y + Math.sin(a) * radDist;
        if (!isClear(sx, sy)) continue;
        // Place shafts in gaps between trunks rather than directly inside a trunk core
        if (nearTrunk(sx, sy, 1.6)) continue;

        const sz = w.height(sx, sy) - 0.9;
        m4.makeTranslation(sx, sz, -sy);
        shaftMats.push(...m4.elements);
        shaftAttrs.push(
          3.4 + R() * 2.8, // width (m)
          22.0 + R() * 12.0, // length up into redwood canopy (m)
          R(), // crepuscular streak phase
          0.84 + R() * 0.42, // intensity weight
        );
      }

      if (shaftAttrs.length > 0) {
        const count = shaftAttrs.length / 4;
        const sGeo = sunShaftShape();
        sGeo.setAttribute('aShaft', new THREE.InstancedBufferAttribute(new Float32Array(shaftAttrs), 4));
        this.geos.push(sGeo);
        const im = new THREE.InstancedMesh(sGeo, shaftMat, count);
        (im.instanceMatrix.array as Float32Array).set(shaftMats);
        im.instanceMatrix.needsUpdate = true;
        im.renderOrder = 55;
        im.frustumCulled = false;
        im.matrixAutoUpdate = false;
        im.boundingSphere = new THREE.Sphere(
          new THREE.Vector3(spot.x, spot.z + 14, -spot.y),
          spot.r + 36,
        );
        sub.add(im);
        this.meshes.push(im);
      }

      this.group.add(sub);
      this.clusters.push({ spot, group: sub });
    });
  }

  /** Collects actual tree trunk positions & heights within `spot.r` of a chosen grove centre. */
  private collectTrees(stands: readonly GroveStand[], spot: GroveSpot): TreeSample[] {
    const out: TreeSample[] = [];
    const r2 = spot.r * spot.r;
    for (const s of stands) {
      if (Math.hypot(s.x - spot.x, s.y - spot.y) > s.r + spot.r) continue;
      const n = Math.min(s.at.count, s.at.instanceMatrix.count);
      const M = s.at.instanceMatrix.array as Float32Array;
      for (let i = 0, o = 0; i < n; i++, o += 16) {
        const tx = M[o + 12];
        const ty = -M[o + 14];
        const dx = tx - spot.x;
        const dy = ty - spot.y;
        if (dx * dx + dy * dy <= r2) {
          out.push({ x: tx, y: ty, z: M[o + 13] + 0.3, h: M[o + 5] });
        }
      }
    }
    return out;
  }

  /** Aligns the pre-allocated sun-shaft axis uniform along `U.uSun` without allocating. */
  private syncShaftDir() {
    const s = U.uSun.value;
    const d = this.shaftDir.value;
    d.set(s.x, Math.max(s.y, 0.16), s.z);
    if (d.lengthSq() < 1e-6) d.set(0.85, 0.45, 0.15);
    d.normalize();
  }

  /**
   * Distance-culls each grove (`visible = dist < 240 m`) and aligns volumetric sun shafts
   * along the live sun direction `U.uSun`. Performs zero allocations per frame.
   */
  update(camX: number, camY: number) {
    if (this.clusters.length === 0) return;
    const cull2 = GROVE_CULL_DIST * GROVE_CULL_DIST;
    let anyVisible = false;
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      const dx = c.spot.x - camX;
      const dy = c.spot.y - camY;
      const vis = dx * dx + dy * dy < cull2;
      c.group.visible = vis;
      if (vis) anyVisible = true;
    }
    if (anyVisible) this.syncShaftDir();
  }

  /** Cleanly frees all geometries, materials, and instanced meshes. */
  dispose() {
    for (const im of this.meshes) im.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.meshes.length = 0;
    this.geos.length = 0;
    this.mats.length = 0;
    this.clusters.length = 0;
    this.group.clear();
  }
}
