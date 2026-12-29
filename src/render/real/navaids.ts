// Buoys and beacons.
import * as THREE from 'three';
import { drawing, light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { Fused, vesselFinish } from './finish.ts';
import type { Finish } from './finish.ts';
import { at, box, cyl, limb, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { sheet } from './surfaces.ts';
import { F } from './vessel-kit.ts';

/** Surface tags packed into `aM.w` for the enhanced `?look=next` navaid material. */
const NK = { paint: 0, steel: 1, wood: 2, solar: 3, decal: 4, lens: 5, fur: 6, rubber: 7 } as const;

const aids = new Map<string, THREE.BufferGeometry>();
let navs = 0;

export function realNavaid(kind: string, buoy: boolean): THREE.Group {
  const hi = next() && !light();
  const lions = buoy && ++navs % 2 > 0;
  const key = `${hi ? 'n' : 'b'}:${drawing.level}:${kind}:${buoy ? 1 : 0}:${lions ? 1 : 0}`;
  const out = new THREE.Group();
  let g = aids.get(key);
  if (!g) {
    g = hi ? enhancedNavaidShape(kind, buoy, lions) : navaidShape(kind, buoy, lions);
    aids.set(key, g);
  }
  out.add(new THREE.Mesh(g, hi ? navaidFinish() : vesselFinish()));
  return out;
}

/** Legacy navaid geometry used when `?look=next` is off or graphics level is Light. */
function navaidShape(kind: string, buoy: boolean, lions: boolean): THREE.BufferGeometry {
  const k = new Fused(), c: Finish = kind === 'red' ? F.red : kind === 'green' ? F.green : kind === 'yellow' ? F.yellow : F.white;
  if (buoy) {
    // Heavy steel float drum, anti-fouling rim, lifting lugs, 4-leg X-braced lattice tower, crisp daymark boards, radar reflector & solar lantern cap.
    k.add(c, at(cyl(1.26, 1.36, 0.82, 24), 0, 0.30, 0), at(cyl(0.72, 1.26, 0.26, 24), 0, 0.82, 0));
    k.add(F.black, at(cyl(1.38, 1.38, 0.16, 24), 0, 0.12, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a), b = a + Math.PI / 2, sb = Math.sin(b), qb = Math.cos(b);
      k.add(c,
        tube([[s * 0.96, 0.80, q * 0.96], [s * 0.52, 2.40, q * 0.52], [s * 0.24, 3.74, q * 0.24]], 0.052, 6),
        // Double diagonal lattice X-bracing between adjacent legs.
        tube([[s * 0.88, 1.05, q * 0.88], [sb * 0.58, 2.22, qb * 0.58]], 0.025, 2),
        tube([[sb * 0.88, 1.05, qb * 0.88], [s * 0.58, 2.22, q * 0.58]], 0.025, 2),
        tube([[s * 0.54, 2.30, q * 0.54], [sb * 0.30, 3.48, qb * 0.30]], 0.022, 2),
        // Crisp daymark panel boards mounted around the upper lattice.
        at(box(0.76, 0.72, 0.035, 0), s * 0.44, 2.76, q * 0.44, 0, a),
      );
      k.add(F.white, at(box(0.52, 0.46, 0.042, 0), s * 0.44, 2.76, q * 0.44, 0, a));
      k.add(F.steel, at(new THREE.TorusGeometry(0.08, 0.022, 5, 10), s * 1.12, 0.78, q * 1.12, 0, a));
    }
    for (const [y, r] of [[1.18, 0.86], [2.25, 0.58], [3.50, 0.30]] as const) k.add(c, at(new THREE.TorusGeometry(r, 0.036, 6, 20), 0, y, 0, Math.PI / 2));
    k.add(F.steel, at(new THREE.OctahedronGeometry(0.28), 0, 3.36, 0), at(cyl(0.28, 0.28, 0.05, 14), 0, 3.74, 0));
    // Solar panel cap angled below the lantern dome + lantern housing & protective ring.
    k.add(F.solar, at(box(0.42, 0.025, 0.34, 0), 0.22, 3.78, 0, 0, 0, -0.35), at(box(0.42, 0.025, 0.34, 0), -0.22, 3.78, 0, 0, 0, 0.35));
    k.add(F.black, at(cyl(0.16, 0.21, 0.19, 12), 0, 3.86, 0));
    k.add(F.white, at(new THREE.SphereGeometry(0.125, 10, 6), 0, 3.98, 0));
    k.add(F.steel, at(new THREE.TorusGeometry(0.17, 0.014, 5, 14), 0, 4.02, 0, Math.PI / 2));
    // The bay's sea lions treat buoys as furniture.
    if (lions) addSeaLions(k, F.fur);
  } else {
    // Fixed beacon: piling with steel lattice upper frame, crisp bordered daymark boards, solar panel cap & lantern dome.
    k.add(F.wood, at(cyl(0.20, 0.26, 7.0, 12), 0, 1.4, 0));
    k.add(F.white, at(cyl(0.22, 0.23, 0.65, 12), 0, 4.72, 0));
    // Lattice steel head-frame & collar bands below the daymark.
    k.add(F.steel, at(cyl(0.36, 0.36, 0.08, 12), 0, 4.92, 0), at(cyl(0.28, 0.28, 0.08, 12), 0, 3.25, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a);
      k.add(F.steel, tube([[s * 0.24, 3.25, q * 0.24], [s * 0.30, 4.92, q * 0.30]], 0.022, 3));
    }
    const d = kind === 'red' ? Math.PI / 4 : 0;
    for (const z of [0.20, -0.20]) {
      k.add(F.white, at(box(1.58, 1.58, 0.035, 0), 0, 4.10, z * 0.82, 0, 0, d));
      k.add(c, at(box(1.42, 1.42, 0.055, 0), 0, 4.10, z, 0, 0, d));
      k.add(F.white, at(box(0.56, 0.48, 0.016, 0), 0, 4.10, z * 1.18, 0, 0, d));
    }
    // Solar panel cap on angled steel bracket + lantern housing, lens dome & bird-guard ring.
    k.add(F.steel, at(box(0.46, 0.04, 0.36, 0), 0.26, 4.98, 0, 0.42));
    k.add(F.solar, at(box(0.42, 0.025, 0.32, 0), 0.26, 5.01, 0, 0.42));
    k.add(F.black, at(cyl(0.13, 0.16, 0.32, 10), 0, 5.08, 0));
    k.add(F.white, at(new THREE.SphereGeometry(0.115, 10, 6), 0, 5.27, 0));
    k.add(F.steel, at(new THREE.TorusGeometry(0.16, 0.013, 5, 14), 0, 5.31, 0, Math.PI / 2));
  }
  return k.geometry();
}

function addSeaLions(k: Fused, fur: Finish) {
  for (const [a, h] of [[0.3, 0.55], [2.6, 0.25]] as const) {
    const r = 0.98, X = Math.sin(a), Z = Math.cos(a), T: P3 = [Z, 0, -X];
    const q = (t: number, y: number, o: number): P3 => [X * r + T[0] * t + X * o, 0.72 + y, Z * r + T[2] * t + Z * o];
    k.add(fur,
      limb([q(0.75, 0.10, -0.05), q(0.25, 0.20, 0.05), q(-0.25, 0.30, 0.05), q(-0.50, 0.42 + h, 0), q(-0.66, 0.50 + h, -0.02), q(-0.84, 0.50 + h, -0.02)], [0.05, 0.21, 0.25, 0.14, 0.11, 0.045], 1, 16, 9),
      limb([q(-0.35, 0.28, 0.1), q(-0.42, 0.04, 0.34)], [0.09, 0.05], 0.4, 5, 6),
      limb([q(0.72, 0.09, 0), q(0.98, 0.05, 0.10)], [0.06, 0.09], 0.35, 5, 6),
    );
  }
}

// ---- Enhanced `?look=next` maritime navaids (B-03e, stands up at 8 m, 1 draw call per navaid) ----

/** Returns UV bounds `[u0, v0, u1, v1]` for cell `(col, row)` in the 4x2 decal atlas. */
function cellUV(col: number, row: number): readonly [number, number, number, number] {
  const padU = 0.006, padV = 0.012;
  return [col / 4 + padU, 1 - (row + 1) / 2 + padV, (col + 1) / 4 - padU, 1 - row / 2 - padV];
}

/** Quad plate facing +Z with UVs mapped to an atlas cell. */
function decalQuad(w: number, h: number, col: number, row: number): THREE.BufferGeometry {
  const [u0, v0, u1, v1] = cellUV(col, row), hw = w / 2, hh = h / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** Equilateral triangular dayboard face (+Z) mapped to an atlas cell. */
function decalTri(w: number, h: number, col: number, row: number): THREE.BufferGeometry {
  const [u0, v0, u1, v1] = cellUV(col, row), hw = w / 2, yb = -h * 0.36, yt = h * 0.64;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-hw, yb, 0, hw, yb, 0, 0, yt, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, (u0 + u1) * 0.5, v1], 2));
  g.setIndex([0, 1, 2]);
  return g;
}

/** Thin 3D triangular backing plate for red starboard beacon dayboards. */
function triPrism(w: number, h: number, d: number): THREE.BufferGeometry {
  const hw = w / 2, yb = -h * 0.36, yt = h * 0.64, hz = d / 2;
  const pts: [number, number][] = [[-hw, yb], [hw, yb], [0, yt]];
  const pos: number[] = [];
  const push = (a: P3, b: P3, c: P3) => { pos.push(...a, ...b, ...c); };
  push([pts[0][0], pts[0][1], hz], [pts[1][0], pts[1][1], hz], [pts[2][0], pts[2][1], hz]);
  push([pts[0][0], pts[0][1], -hz], [pts[2][0], pts[2][1], -hz], [pts[1][0], pts[1][1], -hz]);
  for (let i = 0; i < 3; i++) {
    const a = pts[i], b = pts[(i + 1) % 3];
    push([a[0], a[1], -hz], [b[0], b[1], -hz], [b[0], b[1], hz]);
    push([a[0], a[1], -hz], [b[0], b[1], hz], [a[0], a[1], hz]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

/** Open cylinder band with UVs remapped to the retroreflective tape cell in the atlas. */
function tapeBand(r0: number, r1: number, h: number, segs: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r0, r1, h, segs, 1, true);
  const [u0, v0, u1, v1] = cellUV(3, 1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  return g;
}

/** Three intersecting diamond plates forming an authentic octahedral maritime radar reflector. */
function radarReflector(r: number, y: number): THREE.BufferGeometry[] {
  const t = 0.016, d = r * 1.42;
  return [
    at(box(d, d, t, 0), 0, y, 0, 0, 0, Math.PI / 4),
    at(box(t, d, d, 0), 0, y, 0, Math.PI / 4, 0, 0),
    at(box(d, t, d, 0), 0, y, 0, 0, Math.PI / 4, 0),
  ];
}

/** Detailed Fresnel/LED lantern head: pedestal, ribbed lens housing, guard cage, weather cap & bird spikes. */
function addLantern(k: Fused, yBase: number, lensFin: Finish, steel: Finish, black: Finish) {
  // Cast-aluminum flanged base pedestal & cooling fins.
  k.add(black,
    at(cyl(0.20, 0.22, 0.04, 12), 0, yBase + 0.02, 0),
    at(cyl(0.145, 0.175, 0.15, 12), 0, yBase + 0.11, 0),
    at(cyl(0.16, 0.16, 0.025, 12), 0, yBase + 0.19, 0),
  );
  // Ribbed Fresnel lens barrel (lens center at yBase + 0.30).
  const yLens = yBase + 0.30;
  k.add(lensFin,
    at(cyl(0.125, 0.132, 0.19, 14), 0, yLens, 0),
    at(new THREE.SphereGeometry(0.122, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, yLens + 0.09, 0),
  );
  // Weather-cap hood & photocell nub on top of the Fresnel lens.
  k.add(black,
    at(cyl(0.08, 0.14, 0.045, 12), 0, yLens + 0.145, 0),
    at(cyl(0.024, 0.028, 0.032, 8), 0.04, yLens + 0.175, 0),
  );
  // 4 stainless lens-guard rods, upper protective ring & 6 angled bird-deterrent spikes.
  k.add(steel, at(new THREE.TorusGeometry(0.168, 0.011, 5, 14), 0, yLens + 0.10, 0, Math.PI / 2));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4, s = Math.sin(a), q = Math.cos(a);
    k.add(steel, at(cyl(0.009, 0.009, 0.28, 5), s * 0.168, yLens - 0.01, q * 0.168));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, s = Math.sin(a), q = Math.cos(a);
    k.add(steel, at(cyl(0.003, 0.006, 0.13, 4), s * 0.09, yLens + 0.20, q * 0.09, q * 0.42, 0, -s * 0.42));
  }
}

/** High-detail navaid geometry for `?look=next` (all parts fused into 1 draw call). */
function enhancedNavaidShape(kind: string, buoy: boolean, lions: boolean): THREE.BufferGeometry {
  const k = new Fused();
  const isRed = kind === 'red', isGreen = kind === 'green', isYellow = kind === 'yellow';
  const paintColor = isRed ? 0xa9271e : isGreen ? 0x156d3b : isYellow ? 0xe4ad14 : 0xebede9;
  const paint: Finish = { c: paintColor, r: 0.48, m: 0.12, k: 0.15, s: NK.paint };
  const paintWear: Finish = { c: paintColor, r: 0.54, m: 0.16, k: 0.42, s: NK.paint };
  const redStripe: Finish = { c: 0xb2281f, r: 0.48, m: 0.12, k: 0.15, s: NK.paint };
  const whitePaint: Finish = { c: 0xebede9, r: 0.46, m: 0.08, k: 0.12, s: NK.paint };
  const steel: Finish = { c: 0xbcc4c8, r: 0.34, m: 0.82, k: 0.22, s: NK.steel };
  const darkSteel: Finish = { c: 0x22272c, r: 0.44, m: 0.65, k: 0.25, s: NK.steel };
  const rubber: Finish = { c: 0x14171a, r: 0.68, m: 0.04, k: 0.1, s: NK.rubber };
  const wood: Finish = { c: 0x6b5239, r: 0.82, m: 0.0, k: 0.1, s: NK.wood };
  const solar: Finish = { c: 0x0b182c, r: 0.14, m: 0.35, k: 0.0, s: NK.solar };
  const decal: Finish = { c: 0xffffff, r: 0.36, m: 0.04, k: 0.0, s: NK.decal };
  const fur: Finish = { c: 0x3a2a1e, r: 0.56, m: 0.0, k: 0.0, s: NK.fur };
  const lensColor = isRed ? 0xff2818 : isGreen ? 0x16f268 : isYellow ? 0xffb81c : 0xfff6e2;
  const lens: Finish = { c: lensColor, r: 0.06, m: 0.12, k: 0.0, s: NK.lens };

  if (buoy) {
    // 1. Submerged counterweight skirt + tapered steel float body + welded chine & rubber fender rub-rail.
    k.add(darkSteel, at(cyl(1.18, 0.92, 0.42, 18), 0, -0.18, 0));
    k.add(rubber, at(cyl(1.39, 1.40, 0.18, 22), 0, 0.12, 0));
    if (!isRed && !isGreen && !isYellow) {
      // Safe-water / mid-channel mark: vertical red & white sectors around the float drum.
      const segs = 24, step = (Math.PI * 2) / 8;
      for (let i = 0; i < 8; i++) {
        const f = i % 2 === 0 ? redStripe : whitePaint;
        k.add(f, at(new THREE.CylinderGeometry(1.25, 1.36, 0.64, segs / 8, 1, false, i * step, step), 0, 0.50, 0));
      }
      k.add(whitePaint, at(cyl(0.76, 1.25, 0.24, 22), 0, 0.94, 0));
    } else {
      k.add(paint, at(cyl(1.25, 1.36, 0.64, 22), 0, 0.50, 0), at(cyl(0.76, 1.25, 0.24, 22), 0, 0.94, 0));
    }
    // Welded seam beads & retroreflective shoulder tape band.
    k.add(paintWear,
      at(new THREE.TorusGeometry(1.31, 0.018, 5, 22), 0, 0.48, 0, Math.PI / 2),
      at(new THREE.TorusGeometry(1.25, 0.022, 5, 22), 0, 0.82, 0, Math.PI / 2),
    );
    k.add(decal, at(tapeBand(1.275, 1.298, 0.11, 20), 0, 0.72, 0));

    // Bolted deck battery/access hatch off-center on the float crown.
    k.add(darkSteel, at(cyl(0.22, 0.24, 0.07, 10), 0, 1.04, 0.48, 0.18));
    k.add(steel, at(new THREE.TorusGeometry(0.18, 0.012, 4, 10), 0, 1.07, 0.48, Math.PI / 2 + 0.18));

    // 2. 4-leg X-braced lattice tower, welded foot gussets, lifting lugs/padeyes & numbered dayboards.
    const dayCol = isRed ? 0 : isGreen ? 1 : isYellow ? 2 : 3;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a);
      const b = a + Math.PI / 2, sb = Math.sin(b), qb = Math.cos(b);
      // Tapered corner leg + base gusset foot pad.
      k.add(paint,
        tube([[s * 0.92, 0.86, q * 0.92], [s * 0.50, 2.36, q * 0.50], [s * 0.25, 3.72, q * 0.25]], 0.048, 5),
        // Double diagonal X-bracing bays.
        tube([[s * 0.86, 1.08, q * 0.86], [sb * 0.56, 2.24, qb * 0.56]], 0.024, 2),
        tube([[sb * 0.86, 1.08, qb * 0.86], [s * 0.56, 2.24, q * 0.56]], 0.024, 2),
        tube([[s * 0.52, 2.32, q * 0.52], [sb * 0.30, 3.46, qb * 0.30]], 0.021, 2),
        tube([[sb * 0.52, 2.32, qb * 0.52], [s * 0.30, 3.46, q * 0.30]], 0.021, 2),
      );
      k.add(paintWear, at(box(0.18, 0.14, 0.04, 0), s * 0.98, 0.89, q * 0.98, 0, a));
      // Welded lifting padeye + forged shackle ring on the float deck edge.
      k.add(steel,
        at(box(0.12, 0.14, 0.03, 0), s * 1.12, 0.84, q * 1.12, 0, a),
        at(new THREE.TorusGeometry(0.085, 0.022, 5, 10), s * 1.16, 0.87, q * 1.16, 0, a),
      );
      // Numbered dayboard backing + readable UV-mapped decal plate on all 4 lattice faces.
      const faceA = a + Math.PI / 4, fs = Math.sin(faceA), fq = Math.cos(faceA);
      k.add(paint, at(box(0.76, 0.72, 0.032, 0), fs * 0.43, 2.74, fq * 0.43, 0, faceA));
      k.add(decal, at(decalQuad(0.72, 0.68, dayCol, 0), fs * 0.452, 2.74, fq * 0.452, 0, faceA));
    }
    // 3 horizontal circular stiffener rings.
    for (const [y, r] of [[1.18, 0.85], [2.28, 0.55], [3.46, 0.31]] as const) {
      k.add(paintWear, at(new THREE.TorusGeometry(r, 0.034, 6, 18), 0, y, 0, Math.PI / 2));
    }

    // 3. Octahedral radar reflector + distinctive maritime topmark silhouette per kind.
    k.add(steel, radarReflector(0.28, 3.24));
    if (isRed) {
      // Starboard nun: conical topmark silhouette below lantern platform.
      k.add(paint, at(cyl(0.02, 0.24, 0.34, 14), 0, 3.55, 0));
    } else if (isGreen) {
      // Port can: crisp flat-topped cylindrical can silhouette.
      k.add(paint, at(cyl(0.22, 0.22, 0.32, 14), 0, 3.54, 0));
    } else if (isYellow) {
      // Special mark: St. Andrew's X-cross topmark on the upper cage.
      k.add(paint,
        at(box(0.56, 0.07, 0.05, 0), 0, 3.56, 0, 0, 0, Math.PI / 4),
        at(box(0.56, 0.07, 0.05, 0), 0, 3.56, 0, 0, 0, -Math.PI / 4),
      );
    } else {
      // Safe-water mark: crisp red spherical topmark.
      k.add(redStripe, at(new THREE.SphereGeometry(0.19, 12, 8), 0, 3.54, 0));
    }

    // 4. Lantern platform deck, dual angled solar panel wings & detailed Fresnel lantern (lens center y = 4.02).
    k.add(steel,
      at(cyl(0.34, 0.34, 0.045, 16), 0, 3.72, 0),
      at(new THREE.TorusGeometry(0.34, 0.014, 5, 16), 0, 3.745, 0, Math.PI / 2),
      at(box(0.46, 0.02, 0.36, 0), 0.28, 3.77, 0, 0, 0, -0.36),
      at(box(0.46, 0.02, 0.36, 0), -0.28, 3.77, 0, 0, 0, 0.36),
    );
    k.add(solar,
      at(box(0.42, 0.018, 0.32, 0), 0.285, 3.788, 0, 0, 0, -0.36),
      at(box(0.42, 0.018, 0.32, 0), -0.285, 3.788, 0, 0, 0, 0.36),
    );
    addLantern(k, 3.72, lens, steel, darkSteel);

    if (lions) addSeaLions(k, fur);
  } else {
    // Fixed beacon: weathered timber piling, iron cinch bands, steel lattice head-frame, authentic dayboards & Fresnel lantern.
    k.add(wood, at(cyl(0.20, 0.27, 7.0, 14), 0, 1.4, 0));
    // White weathered piling cap + reflective safety collar band.
    k.add(whitePaint, at(cyl(0.215, 0.225, 0.56, 14), 0, 4.66, 0));
    k.add(decal, at(tapeBand(0.222, 0.226, 0.14, 14), 0, 4.78, 0));
    // Galvanized iron cinch bands & head-frame collar plates.
    k.add(steel,
      at(cyl(0.28, 0.28, 0.07, 14), 0, 2.95, 0),
      at(cyl(0.29, 0.29, 0.08, 14), 0, 3.25, 0),
      at(cyl(0.38, 0.38, 0.065, 14), 0, 4.94, 0),
      at(new THREE.TorusGeometry(0.38, 0.014, 5, 16), 0, 4.97, 0, Math.PI / 2),
    );
    // 4-leg tapered steel lattice head-frame with diagonal bracing.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a);
      const b = a + Math.PI / 2, sb = Math.sin(b), qb = Math.cos(b);
      k.add(steel,
        tube([[s * 0.24, 3.25, q * 0.24], [s * 0.32, 4.94, q * 0.32]], 0.022, 3),
        tube([[s * 0.25, 3.35, q * 0.25], [sb * 0.30, 4.82, qb * 0.30]], 0.014, 2),
      );
    }
    // Weatherproof battery/junction box strapped under the lantern platform.
    k.add(darkSteel, at(box(0.24, 0.28, 0.16, 0.015), -0.26, 4.72, 0));

    // Authentic USCG front & back dayboards with readable numbers & retroreflective borders.
    for (const sgn of [1, -1] as const) {
      const z = sgn * 0.22, ry = sgn > 0 ? 0 : Math.PI;
      if (isRed) {
        // Red starboard triangular dayboard ("4").
        k.add(whitePaint, at(triPrism(1.66, 1.54, 0.045), 0, 4.08, z, 0, ry));
        k.add(decal, at(decalTri(1.62, 1.50, 0, 1), 0, 4.08, z + sgn * 0.028, 0, ry));
      } else if (isGreen) {
        // Green port square dayboard ("3").
        k.add(whitePaint, at(box(1.52, 1.52, 0.048, 0), 0, 4.10, z, 0, ry));
        k.add(decal, at(decalQuad(1.48, 1.48, 1, 1), 0, 4.10, z + sgn * 0.028, 0, ry));
      } else {
        // Yellow caution square ("A") or white/orange regulatory diamond ("RW") dayboard.
        const rot = isYellow ? 0 : Math.PI / 4;
        k.add(whitePaint, at(box(1.44, 1.44, 0.048, 0), 0, 4.10, z, 0, ry, rot));
        k.add(decal, at(decalQuad(1.38, 1.38, 2, isYellow ? 0 : 1), 0, 4.10, z + sgn * 0.028, 0, ry, rot));
      }
    }

    // Angled solar panel wing on braced steel bracket + Fresnel lantern assembly (lens center y = 5.33).
    k.add(steel,
      at(box(0.48, 0.032, 0.36, 0), 0.30, 5.00, 0, 0, 0, -0.42),
      tube([[0.18, 4.86, 0], [0.34, 4.98, 0]], 0.016, 2),
    );
    k.add(solar, at(box(0.44, 0.022, 0.32, 0), 0.305, 5.025, 0, 0, 0, -0.42));
    addLantern(k, 5.03, lens, steel, darkSteel);
  }
  return k.geometry();
}

// ---- Shared procedural 4x2 maritime dayboard & reflective-tape CanvasTexture atlas ----

let atlasTex: THREE.Texture | null = null;
function navaidAtlas(): THREE.Texture {
  if (atlasTex) return atlasTex;
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([220, 220, 220, 255]), 1, 1);
    t.needsUpdate = true;
    return (atlasTex = t);
  }
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  const S = 128;

  const rivets = (x0: number, y0: number, m = 10) => {
    g.fillStyle = '#3b4046';
    for (const [dx, dy] of [[m, m], [S - m, m], [m, S - m], [S - m, S - m]] as const) {
      g.beginPath(); g.arc(x0 + dx, y0 + dy, 2.6, 0, Math.PI * 2); g.fill();
    }
  };
  const speck = (x0: number, y0: number, seed: number) => {
    let s = seed;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 42; i++) {
      g.fillStyle = r() > 0.45 ? 'rgba(235,235,228,0.16)' : 'rgba(65,36,20,0.18)';
      g.fillRect(x0 + r() * S, y0 + r() * S, 1 + r() * 3.5, 1 + r() * 3.5);
    }
  };
  const squareBoard = (col: number, row: number, bg: string, border: string, label: string, fg: string, seed: number) => {
    const x0 = col * S, y0 = row * S;
    g.fillStyle = border; g.fillRect(x0, y0, S, S);
    g.fillStyle = bg; g.fillRect(x0 + 11, y0 + 11, S - 22, S - 22);
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2; g.strokeRect(x0 + 6, y0 + 6, S - 12, S - 12);
    g.fillStyle = fg; g.font = 'bold 74px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, x0 + S / 2, y0 + S / 2 + 4);
    rivets(x0, y0, 14);
    speck(x0, y0, seed);
  };

  // Row 0: Buoy dayboards (Red "2", Green "1", Yellow "A", Safe-Water "RW").
  squareBoard(0, 0, '#a8231b', '#f2f4f0', '2', '#f7f8f5', 11);
  squareBoard(1, 0, '#136b39', '#edf5ee', '1', '#f7f8f5', 23);
  squareBoard(2, 0, '#e3ad14', '#f4f2e8', 'A', '#181b1e', 37);
  {
    const x0 = 3 * S, y0 = 0;
    g.fillStyle = '#f2f3ee'; g.fillRect(x0, y0, S, S);
    g.fillStyle = '#b4251d';
    for (let i = 0; i < 4; i += 2) g.fillRect(x0 + 10 + i * 27, y0 + 10, 27, S - 20);
    g.strokeStyle = '#f5f6f2'; g.lineWidth = 10; g.strokeRect(x0 + 5, y0 + 5, S - 10, S - 10);
    g.fillStyle = '#f5f6f2'; g.fillRect(x0 + 22, y0 + 38, S - 44, 52);
    g.fillStyle = '#182028'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('RW', x0 + S / 2, y0 + S / 2 + 2);
    rivets(x0, y0, 14); speck(x0, y0, 53);
  }

  // Row 1, Col 0: Red triangular starboard beacon dayboard ("4").
  {
    const x0 = 0, y0 = S;
    g.fillStyle = '#a8231b'; g.fillRect(x0, y0, S, S);
    g.strokeStyle = '#f5f6f2'; g.lineWidth = 12;
    g.beginPath(); g.moveTo(x0 + S / 2, y0 + 10); g.lineTo(x0 + S - 8, y0 + S - 8); g.lineTo(x0 + 8, y0 + S - 8); g.closePath(); g.stroke();
    g.fillStyle = '#f7f8f5'; g.font = 'bold 58px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('4', x0 + S / 2, y0 + S * 0.66);
    speck(x0, y0, 71);
  }

  // Row 1, Col 1: Green square port beacon dayboard ("3").
  squareBoard(1, 1, '#126837', '#eef6ee', '3', '#f7f8f5', 89);

  // Row 1, Col 2: White/orange regulatory beacon diamond ("RW").
  squareBoard(2, 1, '#f1f2ed', '#df5a18', 'RW', '#182028', 101);

  // Row 1, Col 3: Horizontal retroreflective safety tape band with prismatic chevron cells.
  {
    const x0 = 3 * S, y0 = S;
    g.fillStyle = '#eef2f5'; g.fillRect(x0, y0, S, S);
    g.fillStyle = '#d4dce2';
    for (let x = 0; x < S; x += 16) for (let y = 0; y < S; y += 16) {
      if (((x + y) >> 4) & 1) g.fillRect(x0 + x, y0 + y, 16, 16);
    }
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x0, y0 + 6, S, 10); g.fillRect(x0, y0 + S - 16, S, 10);
    g.fillStyle = 'rgba(40,48,56,0.22)'; g.fillRect(x0, y0, S, 4); g.fillRect(x0, y0 + S - 4, S, 4);
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = drawing.level === 'full' ? 8 : 4;
  t.needsUpdate = true;
  return (atlasTex = t);
}

// ---- Shared `?look=next` maritime navaid material (A-01 paint + rust, salt crust, waterline weed/barnacles, decals, Fresnel lens) ----

let navMat: THREE.MeshStandardMaterial | null = null;
function navaidFinish(): THREE.MeshStandardMaterial {
  if (navMat) return navMat;
  const paintS = sheet('paint'), rustS = sheet('rust'), atlas = navaidAtlas();
  return (navMat = air(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'navaid', (s) => {
    s.uniforms.uNavPC = paintS.map; s.uniforms.uNavPD = paintS.detail; s.uniforms.uNavPK = paintS.have;
    s.uniforms.uNavRC = rustS.map; s.uniforms.uNavRD = rustS.detail; s.uniforms.uNavRK = rustS.have;
    s.uniforms.uNavAtlas = { value: atlas };

    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aM; varying vec4 vM; varying vec2 vT; varying vec3 vNp; varying vec3 vNn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vT = uv; vNp = position; vNn = normal;');

    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vM; varying vec2 vT; varying vec3 vNp; varying vec3 vNn;
uniform sampler2D uNavPC, uNavPD, uNavRC, uNavRD, uNavAtlas;
uniform float uNavPK, uNavRK;
float navRand(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float navNoise(vec2 p) { vec2 i = floor(p), g = fract(p); g = g * g * (3.0 - 2.0 * g); return mix(mix(navRand(i), navRand(i + vec2(1.0, 0.0)), g.x), mix(navRand(i + vec2(0.0, 1.0)), navRand(i + 1.0), g.x), g.y); }
vec4 navTri(sampler2D t, vec3 p, vec3 n, float sc) {
  vec3 w = pow(abs(n), vec3(4.0)); w /= max(w.x + w.y + w.z, 1e-4);
  return texture2D(t, p.xz * sc) * w.y + texture2D(t, p.zy * sc) * w.x + texture2D(t, p.xy * sc) * w.z;
}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  roughnessFactor = vM.x; metalnessFactor = vM.y;
  int nk = int(vM.w + 0.5);
  vec3 nL = normalize(vNn);
  float ang = atan(vNp.z, vNp.x);
  float nLo = navNoise(vec2(ang * 3.2, vNp.y * 1.4));
  float nHi = navNoise(vNp.xz * 5.2 + vNp.y * 4.7);
  float streak = navNoise(vec2(ang * 14.0 + nLo * 1.5, vNp.y * 0.85));

  if (nk == 0 || nk == 1) {
    // A-01 painted steel micro-detail & weathered roughness.
    if (nk == 0 && uNavPK > 0.5) {
      vec4 pc = navTri(uNavPC, vNp, nL, 0.5);
      vec3 pd = navTri(uNavPD, vNp, nL, 0.5).xyz;
      float intact = clamp((pc.a - 0.25) / 0.75, 0.0, 1.0);
      diffuseColor.rgb = mix(pc.rgb, max(pc.rgb / vec3(0.696, 0.675, 0.665), 0.78) * diffuseColor.rgb, intact);
      roughnessFactor = mix(roughnessFactor, pd.z, 0.65);
    }
    // Weld seams, chipped corners, and vertical rust drips.
    float weld = exp(-pow((vNp.y - 0.82) * 14.0, 2.0)) + exp(-pow((vNp.y - 0.48) * 16.0, 2.0)) + exp(-pow((vNp.y - 1.18) * 14.0, 2.0)) + exp(-pow((vNp.y - 2.28) * 14.0, 2.0)) + exp(-pow((vNp.y - 3.46) * 14.0, 2.0));
    float rustMask = clamp((weld * 0.55 + vM.z * 0.55 + smoothstep(0.62, 0.90, streak) * 0.45 + smoothstep(0.60, 0.92, nL.y) * 0.28) * (0.45 + 0.75 * nHi) - 0.26, 0.0, 1.0);
    if (nk == 1) rustMask *= 0.48;
    vec3 rustCol = vec3(0.20, 0.075, 0.032) * (0.75 + 0.5 * nHi);
    if (uNavRK > 0.5) rustCol = navTri(uNavRC, vNp, nL, 1.65).rgb;
    diffuseColor.rgb = mix(diffuseColor.rgb, rustCol, rustMask * 0.82);
    roughnessFactor = mix(roughnessFactor, 0.88, rustMask * 0.8);
    metalnessFactor *= 1.0 - rustMask * 0.7;
    // Chalky salt crust in the splash zone and on horizontal ledges.
    float salt = smoothstep(0.32, 0.62, vNp.y) * (1.0 - smoothstep(1.15, 1.85, vNp.y)) * smoothstep(0.42, 0.82, nHi * 0.7 + nLo * 0.5) * (0.45 + 0.55 * max(nL.y, 0.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.77, 0.74), salt * 0.42);
    roughnessFactor = mix(roughnessFactor, 0.94, salt * 0.5);
  } else if (nk == 2) {
    // Weathered creosote timber piling on fixed beacons.
    float grain = navNoise(vec2(ang * 22.0, vNp.y * 1.1));
    diffuseColor.rgb *= (0.72 + 0.55 * grain) * mix(vec3(0.58, 0.52, 0.46), vec3(1.18, 1.12, 1.04), smoothstep(0.8, 3.2, vNp.y));
    roughnessFactor = mix(0.88, 0.76, grain);
  } else if (nk == 3) {
    // Photovoltaic solar cell grid + busbars.
    vec2 q = vNp.xz / 0.095, f = abs(fract(q) - 0.5) * 2.0, e = fwidth(q) * 2.0;
    float fade = 1.0 - smoothstep(0.3, 1.0, max(e.x, e.y));
    float grid = max(smoothstep(0.95 - e.x, 0.96, f.x), smoothstep(0.95 - e.y, 0.96, f.y));
    float bus = smoothstep(0.04 + e.y, 0.04, abs(f.y - 0.45));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.28, 0.34), max(grid * 0.65, bus * 0.30) * fade);
  } else if (nk == 4) {
    // Crisp dayboard channel numbers & retroreflective tape from the shared atlas.
    vec4 dc = texture2D(uNavAtlas, vT);
    diffuseColor.rgb = dc.rgb * (0.94 + 0.08 * nHi);
    float bright = smoothstep(0.68, 0.88, dot(dc.rgb, vec3(0.333)));
    float retro = pow(max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 4.0);
    totalEmissiveRadiance += dc.rgb * bright * (0.04 + 0.42 * retro * (0.25 + 0.75 * uNight));
    roughnessFactor = mix(0.42, 0.24, bright);
  } else if (nk == 5) {
    // Ribbed Fresnel glass lens housing + vivid emissive LED lamp core.
    float prism = 0.5 + 0.5 * sin(vNp.y * 195.0);
    float pFade = 1.0 - smoothstep(0.25, 0.85, fwidth(vNp.y * 31.0));
    float fres = mix(1.0, 0.76 + 0.34 * prism, pFade);
    totalEmissiveRadiance += diffuseColor.rgb * fres * (0.42 + 4.8 * uNight);
    diffuseColor.rgb *= 0.82 + 0.24 * prism * pFade;
    roughnessFactor = 0.06;
    metalnessFactor = 0.14;
  } else if (nk == 6) {
    // Sea lion wet-fur sheen.
    roughnessFactor = mix(0.38, 0.68, smoothstep(0.75, 1.35, vNp.y));
  }

  // Waterline wet sheen, green-brown seaweed & close-up Voronoi barnacle fouling collar.
  if (nk == 0 || nk == 1 || nk == 2 || nk == 7) {
    float topFoul = nk == 2 ? 0.72 : 0.44;
    float eY = vNp.y + (nLo - 0.5) * 0.22 + (nHi - 0.5) * 0.09;
    float wet = 1.0 - smoothstep(topFoul - 0.14, topFoul + 0.22, eY);
    float weed = (1.0 - smoothstep(-0.08, topFoul - 0.06, eY)) * (1.0 - smoothstep(0.65, 0.95, nL.y));
    diffuseColor.rgb *= mix(1.0, 0.54, wet);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.032, 0.054, 0.018), vec3(0.082, 0.072, 0.024), nHi) * (0.7 + 0.55 * nLo), weed * 0.86);
    roughnessFactor = mix(roughnessFactor, 0.24, max(wet * 0.75, weed * 0.5));
    // Close-up barnacles right along the waterline, fading cleanly by screen-space derivative.
    vec2 bp = vec2(ang * 1.15, vNp.y);
    float close = 1.0 - smoothstep(0.005, 0.026, length(fwidth(bp)));
    if (close > 0.0 && vNp.y < topFoul + 0.18 && vNp.y > -0.25) {
      vec2 bg = bp / 0.026, bc = floor(bg);
      float best = 9.0, bid = 0.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 o = bc + vec2(i, j); float r = navRand(o);
        vec2 d = (o + 0.5 + 0.34 * vec2(sin(r * 41.0), cos(r * 59.0)) - bg);
        float l = dot(d, d) / (0.45 + 0.75 * r);
        if (l < best) { best = l; bid = r; }
      }
      float crowd = smoothstep(0.35, 0.65, nHi * 0.55 + nLo * 0.45 + 0.18 * (0.35 - vNp.y));
      float there = step(1.0 - 0.82 * crowd, bid) * smoothstep(-0.22, 0.02, vNp.y) * (1.0 - smoothstep(topFoul - 0.12, topFoul + 0.12, eY)) * close;
      float rr = sqrt(best), cone = there * smoothstep(0.56, 0.20, rr), hole = there * smoothstep(0.16, 0.08, rr);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.32, 0.31, 0.25), vec3(0.60, 0.58, 0.50), bid) * (0.78 + 0.44 * cone), cone * (1.0 - 0.72 * hole) * 0.88);
      roughnessFactor = mix(roughnessFactor, 0.88, cone);
    }
  }`)
      .replace('#include <opaque_fragment>', `{
  if (nk != 5 && vNp.y < 2.2) {
    float up = max(vNp.y, 0.0), low = clamp(0.85 - nL.y, 0.0, 1.0) * exp(-up * 0.65) * smoothstep(0.02, 0.30, uKey.y);
    if (low > 0.01) {
      vec2 cp = vWp.xz * 0.12 + vNp.y * 0.08;
      float a = texture2D(uNoise, cp + uT * vec2(0.011, 0.007)).r;
      float b = texture2D(uNoise, cp * 1.27 - uT * vec2(0.008, 0.012) + 0.37).r;
      float caust = pow(clamp(1.0 - abs(a - b) * 4.0, 0.0, 1.0), 2.0);
      outgoingLight += diffuseColor.rgb * uSunC * low * (0.04 + 0.18 * caust);
    }
  }
}
#include <opaque_fragment>`);
  }));
}
