// Beaches and coastal dunes (N-04c, behind ?look=next on Balanced & Full; skipped on Light):
// Weathered bleached driftwood logs, swaying coastal sea-oat / marram dune grass tufts, and tidal kelp wrack
// scattered lazily in coastal cells along gentle natural sandy shorelines.
import * as THREE from 'three';
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { air, U } from './atmosphere.ts';
import { limb } from './shapes.ts';
import { dress } from './surfaces.ts';

export interface BeachCell {
  x: number;
  y: number;
  make: () => { drift: Float32Array; tufts: Float32Array; wrack: Float32Array };
}

/** Sun-bleached gnarled coastal driftwood log (~2.2 m long, half-buried along the wrack line). */
export function driftwoodShape(): THREE.BufferGeometry {
  const g = limb(
    [
      [-1.15, 0.05, 0.08],
      [-0.55, 0.13, -0.05],
      [0.05, 0.16, 0.04],
      [0.62, 0.11, 0.09],
      [1.12, 0.04, -0.06],
    ],
    [0.06, 0.14, 0.16, 0.12, 0.045],
    0.85,
    8,
    6,
  );
  g.computeBoundingSphere();
  return g;
}

/** Swaying clump of 7 arched coastal sea-oat / marram dune grass blades (~0.75 m tall) with vertex color gradient. */
export function duneGrassShape(): THREE.BufferGeometry {
  const blades = 7;
  const segs = 3;
  const vertsPerBlade = segs * 6; // 2 tris per segment
  const pos = new Float32Array(blades * vertsPerBlade * 3);
  const nor = new Float32Array(blades * vertsPerBlade * 3);
  const col = new Float32Array(blades * vertsPerBlade * 3);
  let o = 0;

  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (b % 2) * 0.35;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const tx = -sa;
    const tz = ca;
    const height = 0.56 + ((b * 37) % 10) * 0.042;
    const lean = 0.28 + ((b * 19) % 7) * 0.045;
    const ox = ca * 0.07;
    const oz = sa * 0.07;

    const pt = (t: number, side: number): [number, number, number] => {
      const w = (1 - t * 0.85) * 0.048;
      const r = t * t * lean;
      const y = t * height - t * t * t * 0.11;
      return [ox + ca * r + tx * side * w, y, oz + sa * r + tz * side * w];
    };
    const tint = (t: number): [number, number, number] => [
      // Sage-olive base fading to warm sun-dried golden marram grass tips
      THREE.MathUtils.lerp(0.24, 0.64, t),
      THREE.MathUtils.lerp(0.32, 0.57, t),
      THREE.MathUtils.lerp(0.14, 0.31, t),
    ];

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const a = pt(t0, -1);
      const b0 = pt(t0, 1);
      const c = pt(t1, -1);
      const d = pt(t1, 1);
      const ca0 = tint(t0);
      const ca1 = tint(t1);
      const tris: [[number, number, number], [number, number, number]][] = [
        [a, ca0],
        [b0, ca0],
        [c, ca1],
        [b0, ca0],
        [d, ca1],
        [c, ca1],
      ];
      for (const [p, cl] of tris) {
        pos[o] = p[0];
        pos[o + 1] = p[1];
        pos[o + 2] = p[2];
        nor[o] = ca * 0.35;
        nor[o + 1] = 0.92;
        nor[o + 2] = sa * 0.35;
        col[o] = cl[0];
        col[o + 1] = cl[1];
        col[o + 2] = cl[2];
        o += 3;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** Low organic coastal kelp wrack & pebble mound (~1.2 m across) along the high-tide mark. */
export function wrackShape(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.55, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const wob = 0.82 + 0.28 * Math.sin(x * 7.1 + z * 5.3) * Math.cos(z * 6.4 - x * 4.2);
    p.setXYZ(i, x * 1.65 * wob, Math.max(-0.06, y * 0.24 * wob + 0.04), z * 0.72 * wob);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Photo-dressed sun-bleached driftwood material. */
export function driftwoodMaterial(): THREE.MeshStandardMaterial {
  const m = air(
    new THREE.MeshStandardMaterial({ color: 0xb6aba0, roughness: 0.92, metalness: 0 }),
    'beach-drift',
  );
  return dress(m, 'bark', { tint: 0.85, size: 1.5 });
}

/** Wind-swaying coastal sea-oat / dune grass material. */
export function duneGrassMaterial(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    'beach-dune',
    (s) => {
      s.uniforms.uT = U.uT;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float bend = clamp(position.y / 0.75, 0.0, 1.0);
            float ph = float(gl_InstanceID) * 1.37;
            float sway = sin(uT * 1.85 + ph) * 0.095 + sin(uT * 3.4 + ph * 2.1) * 0.032;
            transformed.x += sway * bend * bend;
            transformed.z += sway * 0.45 * bend * bend;
          }`,
        );
    },
  );
}

/** Photo-dressed dried kelp wrack & coastal beach debris material. */
export function wrackMaterial(): THREE.MeshStandardMaterial {
  const m = air(
    new THREE.MeshStandardMaterial({ color: 0x554d36, roughness: 0.94, metalness: 0 }),
    'beach-wrack',
  );
  return dress(m, 'moss', { tint: 0.75, size: 1.2 });
}

/**
 * Scans gentle natural sandy shorelines and groups driftwood, dune grass tufts, and tidal wrack
 * into 900 m lazy cells (matching rocks.ts `outcrops` architecture).
 */
export function beachClutter(
  w: World,
  wild: (x: number, y: number) => boolean,
  dens: number,
  cell = 900,
): BeachCell[] {
  const nx = Math.ceil((2 * w.halfX) / cell);
  const by = new Map<number, number[]>();
  const W = w.w;
  const z = w.z;

  for (let r = 2; r < w.h - 2; r += 2) {
    for (let c = 2; c < W - 2; c += 2) {
      const i = r * W + c;
      // Height in decimetres: 0.65 m to 4.2 m above waterline (sandy beach berm & upper dunes)
      const hDm = z[i];
      if (hDm < 6 || hDm > 42) continue;
      const gx = (z[i + 1] - z[i - 1]) / (20 * w.dx);
      const gy = (z[i - W] - z[i + W]) / (20 * w.dy);
      const slope2 = gx * gx + gy * gy;
      // Gentle sandy beaches & dunes only (skip cliffs and vertical seawalls)
      if (slope2 < 0.0001 || slope2 > 0.025) continue;
      const x = w.cx(c);
      const y = w.cy(r);
      if (!wild(x, y)) continue;
      if (w.structDist(x, y, 22) < 16) continue;
      const k = Math.floor((y + w.halfY) / cell) * nx + Math.floor((x + w.halfX) / cell);
      let l = by.get(k);
      if (!l) {
        l = [];
        by.set(k, l);
      }
      l.push(x, y, hDm * 0.1, Math.atan2(-gx, gy));
    }
  }

  const make = (l: number[], seed: number) => {
    const R = rng(seed);
    const drift: number[] = [];
    const tufts: number[] = [];
    const wrack: number[] = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const at = new THREE.Vector3();
    const sc = new THREE.Vector3();

    const maxDrift = Math.round(70 * dens);
    const maxTufts = Math.round(280 * dens);
    const maxWrack = Math.round(90 * dens);
    const count = l.length / 4;
    const step = Math.max(1, Math.floor(count / Math.max(1, maxTufts * 1.4)));

    for (let i = 0; i < l.length; i += 4 * step) {
      const x0 = l[i];
      const y0 = l[i + 1];
      const h0 = l[i + 2];
      const along = l[i + 3];

      // 1. Tidal kelp wrack & beach stones along low-to-mid beach (0.6..1.5 m)
      if (h0 >= 0.6 && h0 <= 1.5 && wrack.length < maxWrack * 16 && R() < 0.32 * dens) {
        const x = x0 + (R() - 0.5) * 8;
        const y = y0 + (R() - 0.5) * 8;
        const h = w.height(x, y);
        if (h >= 0.55 && h <= 1.65) {
          const s = 0.75 + R() * 0.95;
          at.set(x, h - 0.04, -y);
          q.setFromEuler(e.set((R() - 0.5) * 0.16, along + (R() - 0.5) * 0.6, (R() - 0.5) * 0.16));
          m4.compose(at, q, sc.set(s * (0.9 + R() * 0.7), s, s * (0.8 + R() * 0.5)));
          wrack.push(...m4.elements);
        }
      }

      // 2. Bleached weathered driftwood logs along the high-tide berm (0.85..2.3 m)
      if (h0 >= 0.85 && h0 <= 2.35 && drift.length < maxDrift * 16 && R() < 0.22 * dens) {
        const x = x0 + (R() - 0.5) * 10;
        const y = y0 + (R() - 0.5) * 10;
        const h = w.height(x, y);
        if (h >= 0.75 && h <= 2.45) {
          const s = 0.85 + R() * 1.25;
          at.set(x, h - 0.05, -y);
          q.setFromEuler(e.set((R() - 0.5) * 0.14, along + (R() - 0.5) * 0.55, (R() - 0.5) * 0.14));
          m4.compose(at, q, sc.set(s * (0.9 + R() * 0.6), s * (0.7 + R() * 0.45), s * (0.8 + R() * 0.4)));
          drift.push(...m4.elements);
        }
      }

      // 3. Coastal sea-oat / marram dune grass clusters along upper dunes (1.35..4.1 m)
      if (h0 >= 1.35 && h0 <= 4.1 && tufts.length < maxTufts * 16 && R() < 0.65 * dens) {
        const cluster = 2 + Math.floor(R() * 4);
        for (let k = 0; k < cluster && tufts.length < maxTufts * 16; k++) {
          const a = R() * Math.PI * 2;
          const r = 0.4 + R() * 3.8;
          const x = x0 + Math.cos(a) * r;
          const y = y0 + Math.sin(a) * r;
          const h = w.height(x, y);
          if (h < 1.25 || h > 4.4) continue;
          const s = 0.8 + R() * 0.85;
          at.set(x, h - 0.04, -y);
          q.setFromEuler(e.set((R() - 0.5) * 0.12, R() * Math.PI * 2, (R() - 0.5) * 0.12));
          m4.compose(at, q, sc.set(s, s * (0.85 + R() * 0.55), s));
          tufts.push(...m4.elements);
        }
      }
    }

    return {
      drift: new Float32Array(drift),
      tufts: new Float32Array(tufts),
      wrack: new Float32Array(wrack),
    };
  };

  return [...by].map(([k, l]) => ({
    x: ((k % nx) + 0.5) * cell - w.halfX,
    y: (Math.floor(k / nx) + 0.5) * cell - w.halfY,
    make: () => make(l, k + 71),
  }));
}
