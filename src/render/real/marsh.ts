// Marsh and reeds (N-04d, behind ?look=next on Balanced & Full; skipped on Light):
// Sculpted coastal red mangroves with arched stilt prop-roots on tropical shorelines,
// wind-swaying reed & cattail clumps in temperate/estuary marshes, and glossy tidal mudflat hummocks
// placed lazily in 600 m coastal cells along sheltered, shallow natural shorelines.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { air, U } from './atmosphere.ts';
import { limb, surf } from './shapes.ts';
import type { P3 } from './shapes.ts';

export interface MarshCell {
  x: number;
  y: number;
  make: () => { mangroves: Float32Array; reeds: Float32Array; mud: Float32Array };
}

/** Normalises a sub-geometry to non-indexed (position, normal, uv, color) ready for merging. */
function paintPart(
  src: THREE.BufferGeometry,
  colorAt: (x: number, y: number, z: number) => [number, number, number],
): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  src.dispose();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') g.deleteAttribute(key);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, gr, b] = colorAt(pos.getX(i), pos.getY(i), pos.getZ(i));
    col[i * 3] = r;
    col[i * 3 + 1] = gr;
    col[i * 3 + 2] = b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Sculpted coastal red mangrove cluster (~224 tris) for tropical shorelines:
 * 4 arched stilt prop-roots dipping into shallow tidal water in dark wet tannin-brown bark
 * topped with 4 layered glossy deep-green mangrove foliage domes.
 */
export function mangroveShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 4 arched stilt prop-roots dipping from the gnarled trunk hub down below the waterline
  const roots: [number, number, number][] = [
    [0.18, 1.05, 0.62],
    [1.72, 1.22, 0.56],
    [3.35, 0.96, 0.68],
    [4.92, 1.14, 0.58],
  ];
  for (const [ang, reach, knee] of roots) {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const pts: P3[] = [
      [ca * 0.06, 1.26, sa * 0.06],
      [ca * 0.24, 0.94, sa * 0.24],
      [ca * (reach * 0.62), knee, sa * (reach * 0.62)],
      [ca * (reach * 0.94), 0.14, sa * (reach * 0.94)],
      [ca * reach, -0.36, sa * reach],
    ];
    const g = limb(pts, [0.064, 0.074, 0.06, 0.05, 0.042], 0.92, 4, 4);
    parts.push(
      paintPart(g, (x, y, z) => {
        // Dark wet tannin-brown near the tide mark warming slightly up the arched prop-root
        const dry = THREE.MathUtils.clamp((y + 0.1) / 0.72, 0, 1);
        const grain = 0.92 + 0.14 * Math.sin(x * 11 + z * 9 + y * 5);
        return [
          THREE.MathUtils.lerp(0.11, 0.25, dry) * grain,
          THREE.MathUtils.lerp(0.065, 0.145, dry) * grain,
          THREE.MathUtils.lerp(0.04, 0.09, dry) * grain,
        ];
      }),
    );
  }

  // 4 layered glossy deep-green mangrove canopy cushions (surf with outward normals)
  const domes: [number, number, number, number, number, number, number][] = [
    [0.0, 1.54, 0.0, 1.18, 0.66, 1.08, 0.4],
    [0.68, 1.24, 0.34, 0.78, 0.45, 0.74, 1.9],
    [-0.64, 1.32, -0.38, 0.82, 0.48, 0.76, 3.5],
    [-0.1, 1.92, 0.2, 0.72, 0.44, 0.68, 5.1],
  ];
  for (const [cx, cy, cz, rx, ry, rz, phase] of domes) {
    const g = surf(
      4,
      3,
      (u, v) => {
        const phi = u * Math.PI * 2;
        const th = (v - 0.5) * Math.PI;
        const cth = Math.cos(th);
        const sth = Math.sin(th);
        const wob = 0.88 + 0.15 * Math.sin(phi * 3 + phase) * Math.cos(th * 2 + phase);
        const yScale = sth < 0 ? 0.64 : 1.0;
        return [
          cx + Math.cos(phi) * cth * rx * wob,
          cy + sth * ry * yScale * wob,
          cz + Math.sin(phi) * cth * rz * wob,
        ];
      },
      true,
    );
    parts.push(
      paintPart(g, (x, y, z) => {
        const lit = THREE.MathUtils.clamp((y - (cy - ry * 0.65)) / (ry * 1.65), 0, 1);
        const mottle = 0.9 + 0.16 * Math.sin(x * 3.7 + z * 4.3 + phase);
        return [
          THREE.MathUtils.lerp(0.045, 0.145, lit) * mottle,
          THREE.MathUtils.lerp(0.115, 0.34, lit) * mottle,
          THREE.MathUtils.lerp(0.038, 0.095, lit) * mottle,
        ];
      }),
    );
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Swaying coastal reed & cattail clump (~136 tris) for temperate & estuarine marshes:
 * 9 tapered reed blades in olive-green-to-tan vertex colors plus 2 distinct dark-brown
 * cylindrical cattail seed heads on slender stalks.
 */
export function reedClumpShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 9 tapered reed blades (4 quad segments each = 72 tris)
  const blades = 9;
  const segs = 4;
  const vertsPerBlade = segs * 6;
  const pos = new Float32Array(blades * vertsPerBlade * 3);
  const nor = new Float32Array(blades * vertsPerBlade * 3);
  const uv = new Float32Array(blades * vertsPerBlade * 2);
  const col = new Float32Array(blades * vertsPerBlade * 3);
  let o = 0;
  let uo = 0;

  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (b % 3) * 0.24;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const tx = -sa;
    const tz = ca;
    const height = 0.92 + ((b * 41) % 11) * 0.056;
    const lean = 0.24 + ((b * 23) % 8) * 0.036;
    const ox = ca * (0.05 + (b % 3) * 0.035);
    const oz = sa * (0.05 + (b % 3) * 0.035);

    const pt = (t: number, side: number): [number, number, number] => {
      const w = (1 - t * 0.91) * 0.044;
      const r = t * t * lean;
      const y = -0.06 + t * height - t * t * t * 0.14;
      return [ox + ca * r + tx * side * w, y, oz + sa * r + tz * side * w];
    };
    const tint = (t: number): [number, number, number] => [
      // Wet marsh olive-green base transitioning to warm sun-cured tan tips
      THREE.MathUtils.lerp(0.14, 0.56, t * t * 0.85 + t * 0.15),
      THREE.MathUtils.lerp(0.24, 0.49, t),
      THREE.MathUtils.lerp(0.08, 0.26, t * t),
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
      const tris: [[number, number, number], [number, number, number], [number, number]][] = [
        [a, ca0, [0, t0]],
        [b0, ca0, [1, t0]],
        [c, ca1, [0, t1]],
        [b0, ca0, [1, t0]],
        [d, ca1, [1, t1]],
        [c, ca1, [0, t1]],
      ];
      for (const [p, cl, tc] of tris) {
        pos[o] = p[0];
        pos[o + 1] = p[1];
        pos[o + 2] = p[2];
        nor[o] = ca * 0.42;
        nor[o + 1] = 0.91;
        nor[o + 2] = sa * 0.42;
        col[o] = cl[0];
        col[o + 1] = cl[1];
        col[o + 2] = cl[2];
        uv[uo++] = tc[0];
        uv[uo++] = tc[1];
        o += 3;
      }
    }
  }
  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  bladeGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  bladeGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  bladeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  parts.push(bladeGeo);

  // 2 distinct cylindrical dark-brown cattail seed heads on slender stalks (64 tris total)
  const cattails: {
    x: number;
    z: number;
    h: number;
    headY: number;
    headH: number;
    headR: number;
    rx: number;
    rz: number;
  }[] = [
    { x: 0.05, z: 0.04, h: 1.44, headY: 1.18, headH: 0.23, headR: 0.035, rx: 0.07, rz: -0.06 },
    { x: -0.07, z: -0.05, h: 1.28, headY: 1.04, headH: 0.21, headR: 0.033, rx: -0.09, rz: 0.08 },
  ];
  const tilt = new THREE.Matrix4();
  const euler = new THREE.Euler();

  for (const ct of cattails) {
    tilt.makeRotationFromEuler(euler.set(ct.rx, 0, ct.rz));
    tilt.setPosition(ct.x, -0.05, ct.z);

    const stalk = new THREE.CylinderGeometry(0.011, 0.015, ct.h, 4, 1, true);
    stalk.translate(0, ct.h * 0.5, 0);
    stalk.applyMatrix4(tilt);
    parts.push(
      paintPart(stalk, (_x, y) => {
        const k = THREE.MathUtils.clamp(y / ct.h, 0, 1);
        return [
          THREE.MathUtils.lerp(0.15, 0.28, k),
          THREE.MathUtils.lerp(0.24, 0.34, k),
          THREE.MathUtils.lerp(0.08, 0.13, k),
        ];
      }),
    );

    const head = new THREE.CylinderGeometry(ct.headR * 0.94, ct.headR, ct.headH, 6, 1);
    head.translate(0, ct.headY, 0);
    head.applyMatrix4(tilt);
    parts.push(
      paintPart(head, (_x, y) => {
        const k = THREE.MathUtils.clamp((y - (ct.headY - ct.headH * 0.5)) / ct.headH, 0, 1);
        // Velvety dark-brown cattail cylinder
        return [
          THREE.MathUtils.lerp(0.2, 0.29, k),
          THREE.MathUtils.lerp(0.095, 0.145, k),
          THREE.MathUtils.lerp(0.042, 0.068, k),
        ];
      }),
    );
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Low subtle irregular tidal mudflat hummock (exact 24 tris) sitting right at the waterline
 * in sheltered marsh coves.
 */
export function mudPatchShape(): THREE.BufferGeometry {
  const slices = 8;
  const ringVert = (ring: number, i: number): [number, number, number] => {
    const ang = (i / slices) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const wob = 0.84 + 0.22 * Math.sin(ang * 3 + 0.7) * Math.cos(ang * 2 - 0.4);
    const rx = (ring === 1 ? 0.68 : 1.32) * wob;
    const rz = (ring === 1 ? 0.52 : 0.96) * wob;
    const y = ring === 1 ? 0.075 + 0.025 * Math.sin(ang * 2 + 0.5) : -0.05;
    return [ca * rx, y, sa * rz];
  };

  const center: [number, number, number] = [0.02, 0.125, -0.02];
  const inner: [number, number, number][] = [];
  const outer: [number, number, number][] = [];
  for (let i = 0; i < slices; i++) {
    inner.push(ringVert(1, i));
    outer.push(ringVert(2, i));
  }

  // 8 center cap tris + 16 outer slope tris = 24 triangles
  const triCount = slices * 3;
  const pos = new Float32Array(triCount * 9);
  const uv = new Float32Array(triCount * 6);
  const col = new Float32Array(triCount * 9);
  let o = 0;
  let uo = 0;

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
  ) => {
    for (const p of [a, b, c]) {
      pos[o] = p[0];
      pos[o + 1] = p[1];
      pos[o + 2] = p[2];
      // Subtle waterline darkening around the wet perimeter
      const lift = THREE.MathUtils.clamp((p[1] + 0.05) / 0.18, 0, 1);
      const shade = THREE.MathUtils.lerp(0.72, 1.04, lift);
      col[o] = shade;
      col[o + 1] = shade * 0.98;
      col[o + 2] = shade * 0.9;
      uv[uo++] = p[0] * 0.35 + 0.5;
      uv[uo++] = p[2] * 0.35 + 0.5;
      o += 3;
    }
  };

  for (let i = 0; i < slices; i++) {
    const j = (i + 1) % slices;
    // Counter-clockwise viewed from +Y for upward-facing normals
    pushTri(center, inner[j], inner[i]);
    pushTri(inner[i], inner[j], outer[i]);
    pushTri(inner[j], outer[j], outer[i]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Red mangrove material (vertex-colored bark & glossy canopy) with gentle crown wind sway. */
export function mangroveMaterial(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.54,
      metalness: 0,
    }),
    'marsh-mangrove',
    (s) => {
      s.uniforms.uT = U.uT;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float crown = smoothstep(0.85, 2.2, position.y);
            float ph = float(gl_InstanceID) * 1.73;
            float sway = sin(uT * 1.25 + ph) * 0.045 + sin(uT * 2.3 + ph * 1.9) * 0.015;
            transformed.x += sway * crown;
            transformed.z += sway * 0.55 * crown;
          }`,
        );
    },
  );
}

/** Wind-swaying coastal reed & cattail material routed through atmosphere haze/shade. */
export function reedMaterial(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    'marsh-reed',
    (s) => {
      s.uniforms.uT = U.uT;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float bend = clamp(position.y / 1.35, 0.0, 1.0);
            float ph = float(gl_InstanceID) * 1.49;
            float sway = sin(uT * 1.65 + ph) * 0.11 + sin(uT * 3.1 + ph * 2.3) * 0.036;
            transformed.x += sway * bend * bend;
            transformed.z += sway * 0.5 * bend * bend;
          }`,
        );
    },
  );
}

/** Glossy wet dark estuarine mudflat material (`roughness: 0.24`, dark olive-brown). */
export function mudMaterial(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({
      color: 0x3b3524,
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.04,
    }),
    'marsh-mud',
  );
}

/**
 * Deterministically scans sheltered shallow natural shorelines and groups mangroves (tropical)
 * or reeds & cattails (temperate/estuarine) plus wet mudflat patches into lazy ~600 m cells.
 */
export function marshCells(
  w: World,
  wild: (x: number, y: number) => boolean,
  density = 1,
  cell = 600,
): MarshCell[] {
  const nx = Math.ceil((2 * w.halfX) / cell);
  const by = new Map<number, number[]>();
  const W = w.w;
  const z = w.z;
  const maxSlope2 = 0.09 * 0.09;

  for (let r = 2; r < w.h - 2; r += 2) {
    for (let c = 2; c < W - 2; c += 2) {
      const i = r * W + c;
      // Quick coarse decimetre gate before bilinear height lookup
      const hDm = z[i];
      if (hDm < -3 || hDm > 7) continue;
      const gx = (z[i + 1] - z[i - 1]) / (20 * w.dx);
      const gy = (z[i - W] - z[i + W]) / (20 * w.dy);
      if (gx * gx + gy * gy >= maxSlope2) continue;

      const x = w.cx(c);
      const y = w.cy(r);
      const h = w.height(x, y);
      if (h < -0.18 || h > 0.55) continue;
      if (w.shelter(x, y) >= 0.55) continue;
      if (!wild(x, y)) continue;
      if (w.structDist(x, y, 24) < 18) continue;

      const k = Math.floor((y + w.halfY) / cell) * nx + Math.floor((x + w.halfX) / cell);
      let l = by.get(k);
      if (!l) {
        l = [];
        by.set(k, l);
      }
      l.push(x, y, h, Math.atan2(-gx, gy));
    }
  }

  const tropic = w.meta.look === 'tropic';
  const d = Math.max(0, density);

  const make = (l: number[], seed: number) => {
    const R = rng(seed);
    const mangroves: number[] = [];
    const reeds: number[] = [];
    const mud: number[] = [];

    const maxMangroves = tropic ? Math.min(45, Math.round(28 * d)) : 0;
    const maxReeds = tropic ? 0 : Math.min(45, Math.round(42 * d));
    const maxMud = Math.min(45, Math.round(18 * d));
    const maxPrimary = tropic ? maxMangroves : maxReeds;

    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const at = new THREE.Vector3();
    const sc = new THREE.Vector3();

    const count = l.length / 4;
    const step = Math.max(1, Math.floor(count / Math.max(1, maxPrimary * 1.4)));

    const validSpot = (x: number, y: number, hMin: number, hMax: number): number | null => {
      const h = w.height(x, y);
      if (h < hMin || h > hMax) return null;
      if (!wild(x, y)) return null;
      if (w.shelter(x, y) >= 0.55) return null;
      if (w.structDist(x, y, 24) < 18) return null;
      return h;
    };

    for (let i = 0; i < l.length; i += 4 * step) {
      const x0 = l[i];
      const y0 = l[i + 1];
      const along = l[i + 3];

      // 1. Subtle glossy tidal mudflat hummock right along the shallow waterline
      if (mud.length < maxMud * 16 && R() < 0.34 * d) {
        const x = x0 + (R() - 0.5) * 6;
        const y = y0 + (R() - 0.5) * 6;
        const h = validSpot(x, y, -0.1, 0.26);
        if (h !== null) {
          const sx = 0.85 + R() * 1.15;
          const sz = 0.8 + R() * 0.95;
          const sy = 0.75 + R() * 0.55;
          at.set(x, h, -y);
          q.setFromEuler(e.set((R() - 0.5) * 0.08, along + (R() - 0.5) * 0.7, (R() - 0.5) * 0.08));
          m4.compose(at, q, sc.set(sx, sy, sz));
          mud.push(...m4.elements);
        }
      }

      // 2. Tropical red mangroves OR temperate/estuarine reed & cattail clumps
      if (tropic) {
        if (mangroves.length < maxMangroves * 16 && R() < 0.58 * d) {
          const x = x0 + (R() - 0.5) * 7;
          const y = y0 + (R() - 0.5) * 7;
          const h = validSpot(x, y, -0.18, 0.52);
          if (h !== null) {
            const s = 0.82 + R() * 0.68;
            at.set(x, h, -y);
            q.setFromEuler(e.set((R() - 0.5) * 0.1, R() * Math.PI * 2, (R() - 0.5) * 0.1));
            m4.compose(at, q, sc.set(s * (0.92 + R() * 0.22), s * (0.88 + R() * 0.3), s * (0.92 + R() * 0.22)));
            mangroves.push(...m4.elements);
          }
        }
      } else if (reeds.length < maxReeds * 16 && R() < 0.72 * d) {
        const cluster = 1 + Math.floor(R() * 3);
        for (let k = 0; k < cluster && reeds.length < maxReeds * 16; k++) {
          const a = R() * Math.PI * 2;
          const rad = 0.35 + R() * 3.2;
          const x = x0 + Math.cos(a) * rad;
          const y = y0 + Math.sin(a) * rad;
          const h = validSpot(x, y, -0.16, 0.55);
          if (h === null) continue;
          const s = 0.78 + R() * 0.62;
          at.set(x, h, -y);
          q.setFromEuler(e.set((R() - 0.5) * 0.1, R() * Math.PI * 2, (R() - 0.5) * 0.1));
          m4.compose(at, q, sc.set(s, s * (0.85 + R() * 0.45), s));
          reeds.push(...m4.elements);
        }
      }
    }

    return {
      mangroves: new Float32Array(mangroves),
      reeds: new Float32Array(reeds),
      mud: new Float32Array(mud),
    };
  };

  return [...by].map(([k, l]) => ({
    x: ((k % nx) + 0.5) * cell - w.halfX,
    y: (Math.floor(k / nx) + 0.5) * cell - w.halfY,
    make: () => make(l, k + 137),
  }));
}
