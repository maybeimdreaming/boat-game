// Clean, matte models for the simple view. Convention: bow toward -Z, y up, waterline at 0, metres.
import * as THREE from 'three';
import { CAMERAS } from '../sim/cameras.ts';
import type { Kind } from '../sim/traffic.ts';
import { Kit, at, both, box, cyl, limb, lines, pair, surf } from './real/shapes.ts';
import type { HullSpec } from './real/shapes.ts';
import { HAZARDS, buildHazard } from './hazards.ts';

type M = THREE.Material;
/** Soft studio shading: light falls off toward the water, edges catch a little rim light. */
export function clay(o: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...o }); m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <opaque_fragment>', `{ vec3 N = normalize(normal), V = normalize(vViewPosition); float rim = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 3.5); outgoingLight *= mix(0.55, 1.0, smoothstep(-0.4, 2.2, vH)); outgoingLight += diffuseColor.rgb * rim * 0.28;
      #if NUM_DIR_LIGHTS > 0
      outgoingLight += vec3(0.16) * pow(max(dot(N, normalize(V + directionalLights[0].direction)), 0.0), 38.0) * smoothstep(0.02, 0.2, max(diffuseColor.r, diffuseColor.g));
      #endif
      }\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'clay'; return m;
}
let blob: THREE.MeshBasicMaterial | null = null; const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/** The soft dark patch a hull leaves on the water, which is what makes it look afloat. */
function contact(len: number, beam: number): THREE.Mesh {
  if (!blob) { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!, im = g.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = Math.abs(x - 31.5) / 31.5, v = Math.abs(y - 63.5) / 63.5, d = Math.pow(Math.pow(u, 2.6) + Math.pow(v, 3.4), 1 / 3), a = Math.max(0, Math.min(1, (1 - d) / 0.5)); im.data[(y * 64 + x) * 4 + 3] = 255 * 0.44 * a * a * (3 - 2 * a); } g.putImageData(im, 0, 0); blob = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }); }
  const m = new THREE.Mesh(quad, blob); m.scale.set(beam * 1.75, 1, len * 1.22); m.position.y = 0.22; m.renderOrder = 0.5; return m;
}
const hull = (k: Kit, s: HullSpec, m: M, deck: M, dx = 0, n = 30) => { const H = lines(s), mv = (g: THREE.BufferGeometry[]) => (dx ? g.map((q) => at(q, dx)) : g); k.add(m, mv(both(n, 4, H.bottom)), mv(both(n, 5, H.side)), mv([surf(8, 3, (a, v) => { const p = H.side(0, v); return [p[0] * (a * 2 - 1), p[1], p[2]]; })])); k.add(deck, mv([surf(n, 4, (u, v) => { const w = H.half(u), x = v * 2 - 1; return [w * x, H.deck(u) + 0.02 * s.beam * (1 - x * x) * Math.min(1, w), H.z(u)]; })])); return H; };
/** Cabin block: rounded, leaning in, with a raked front. */
const block = (w: number, h: number, l: number, rake: number, r = 0.3, aft = 0) => { const g = box(w, h, l, r), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h + 0.5, z = p.getZ(i); p.setZ(i, z + (z < 0 ? rake : -aft) * t); p.setX(i, p.getX(i) * (1 - 0.10 * t)); } g.computeVertexNormals(); return g; };

/** The player's yacht, reduced to its essential shapes. */
export function ownBoat(body: M, glass: M, deck: M, shadow = true): THREE.Group {
  const k = new Kit(), H = lines({ len: 12.3, beam: 4, draft: 0.72, deck: 1.32, sheer: 0.36, full: 0.52, flare: 0.86, chine: 0.02, rake: 0.55 }), D = H.deck, inner = (u: number) => Math.max(0, H.half(u) - 0.22 - 0.1 * u);
  k.add(body, both(48, 5, H.bottom), both(60, 8, H.side), surf(12, 6, (a, v) => { const p = H.side(0, v), x = a * 2 - 1; return [p[0] * x, p[1], p[2] + 0.14 * Math.pow(1 - Math.pow(Math.abs(x), 5), 0.2)]; }), both(60, 4, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.06 * Math.sin(v * Math.PI), H.z(u)]; }), both(20, 1, (u, v) => [inner(u * 0.41), D(u * 0.41) - 0.62 * v, H.z(u * 0.41)]), at(box(3.7, 0.12, 0.3, 0.05), 0, D(0), 6.05));
  k.add(glass, both(40, 2, (u, v) => { const q = 0.33 + u * 0.49, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6); return H.side(q, 0.52 + 0.05 * u + (v - 0.5) * 0.25 * e * (1 - u * 0.3), 0.015); }), surf(12, 1, (a, v) => { const p = H.side(0, 0.36 + v * 0.40), x = a * 2 - 1; return [1.12 * x, p[1], p[2] + 0.155]; }));
  k.add(deck, surf(16, 4, (u, v) => { const q = u * 0.42; return [inner(q) * (v * 2 - 1), 0.70, H.z(q)]; }), surf(30, 6, (u, v) => { const q = 0.40 + u * 0.58, x = v * 2 - 1; return [inner(q) * x, D(q) + 0.02 + 0.05 * (1 - x * x), H.z(q)]; }), at(box(3.1, 0.04, 0.95, 0.018), 0, 0.42, 6.68)); k.add(body, at(box(3.42, 0.22, 1.12, 0.10), 0, 0.30, 6.68), at(box(2.9, 0.62, 0.72, 0.12), 0, 1.0, 5.45), ...pair(at(box(0.6, 0.5, 1.7, 0.12), 1.27, 0.95, 4.3)), ...pair(at(box(0.92, 0.18, 1.9, 0.07), 0.5, D(0.8) + 0.13, -3.9)), at(box(1.0, 0.06, 0.8, 0.025), 0, 1.35, 4.15), ...pair(at(box(0.52, 0.95, 0.42, 0.10), 0.5, 1.5, 0.35)));
  const g0 = block(2.92, 1.22, 4.75, 1.75, 0.35); k.add(glass, at(g0, 0, D(0.5) + 0.62, -0.85)); k.add(body, at(block(3.05, 0.34, 5.05, 0.5, 0.15), 0, D(0.5) + 0.12, -1.0));
  const wing = (a: number, r: number, up: number): [number, number, number] => { const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), z = Math.sign(s) * Math.pow(Math.abs(s), 0.43) * 2.55 * r + 1.18, x = Math.sign(c) * Math.pow(Math.abs(c), 0.43) * 1.62 * r, nose = Math.max(0, -(z - 1) / 2.2); return [x * (1 - nose * nose * 0.1), 2.80 + up - nose * nose * 0.12 - x * x * 0.026, z]; };
  k.add(body, surf(64, 14, (a, v) => (v < 0.5 ? wing(a, v * 1.88, 0.13) : wing(a, 0.94 + 0.06 * Math.sin((v - 0.5) * Math.PI * 2), 0.13 - (v - 0.5) * 0.34)))); k.add(glass, surf(12, 8, (u, v) => { const x = (v - 0.5) * 2.3, z = -0.45 + u * 3.6, n = Math.max(0, -(z - 1) / 2.2); return [x, 2.945 - n * n * 0.12 - x * x * 0.026, z]; }), ...pair(at(box(0.09, 1.35, 0.5, 0.04), 1.50, 2.1, 2.35, -0.32)));
  k.add(body, limb([[-0.95, 2.85, 2.1], [-0.86, 3.15, 2.4], [-0.62, 3.32, 2.5], [0, 3.36, 2.52], [0.62, 3.32, 2.5], [0.86, 3.15, 2.4], [0.95, 2.85, 2.1]], [0.13, 0.12, 0.11, 0.12, 0.11, 0.12, 0.13], 0.4, 30, 10), at(cyl(0.13, 0.16, 0.16, 18), 0, 3.08, -0.7), ...pair(at(new THREE.SphereGeometry(0.17, 16, 10), 0.6, 3.46, 2.5)));
  k.add(glass, ...CAMERAS.map((c) => at(box(0.15, 0.13, 0.22, 0.05), c.x, c.z + 0.02, -c.y, 0, -c.a))); // the self-driving's cameras
  const g = k.build(false); if (shadow) g.add(contact(12.5, 4)); return g;
}

export function vessel(kind: Kind, len: number, beam: number, m: M, dark: M): THREE.Group {
  const k = new Kit(), rnd = (i: number) => { const s = Math.sin(i * 91.7 + 3.1) * 4375.5; return s - Math.floor(s); };
  if (HAZARDS.has(kind)) { buildHazard(kind, len, beam, Math.round(len * 10), (p, ...g) => { k.add(p.dark ? dark : m, ...g); }); const q = k.build(false); if (kind !== 'towline' && kind !== 'swimmer') q.add(contact(len, beam)); return q; }
  switch (kind) {
    case 'ferry': for (const s of [1, -1]) hull(k, { len, beam: beam * 0.29, draft: 1.2, deck: 2.8, sheer: 0.5, full: 0.52, flare: 0.93, chine: 0.1, rake: 2.2 }, m, m, s * beam * 0.355); k.add(m, at(block(beam, 1, len * 0.92, 2.6), 0, 3.05, 0.6), at(block(beam * 0.985, 0.36, len * 0.79, 1.1, 0.15), 0, 5.75, 1.5), at(block(beam * 0.87, 0.34, len * 0.5, 1, 0.15), 0, 8.0, -0.2), at(block(beam * 0.5, 0.26, 5.2, 0.4, 0.1), 0, 9.8, -len * 0.115), ...pair(at(block(1.3, 2.2, 3.2, 0.9), beam * 0.33, 7.2, len * 0.24)), at(cyl(0.1, 0.2, 3, 10), 0, 11.2, -1.8)); k.add(dark, at(block(beam * 0.95, 2.3, len * 0.74, 2.5), 0, 4.6, 1.8), at(block(beam * 0.81, 2.0, len * 0.43, 2.3), 0, 6.9, -0.4), at(block(beam * 0.44, 1.6, 4.6, 1.4, 0.25), 0, 8.95, -len * 0.115)); break;
    case 'ship': {
      hull(k, { len, beam, draft: 4, deck: 15, sheer: 3.4, full: 0.8, flare: 0.96, chine: 0.5, rake: 9 }, m, dark, 0, 44); let i = 0; for (let z = -len * 0.36; z < len * 0.42; z += 14.2) { if (z > len * 0.19 && z < len * 0.29) continue; for (let c = 0; c < 5; c++) { const h = 7.8 + Math.floor(rnd(++i) * 3.4) * 2.6; k.add(i % 3 ? m : dark, at(box(beam * 0.178, h, 12.9, 0.25), (c - 2) * beam * 0.185, 15.8 + h / 2, z)); } }
      k.add(m, at(box(beam * 0.9, 28, 12, 0.9), 0, 30, len * 0.245), at(box(beam * 1.05, 1.4, 8, 0.5), 0, 43.5, len * 0.243), at(box(beam * 0.74, 1, 9, 0.4), 0, 47.6, len * 0.243), at(box(9, 18, 9, 1.4), 0, 36, len * 0.335), at(cyl(0.35, 0.6, 14, 10), 0, 24, -len * 0.455)); k.add(dark, at(box(beam * 0.70, 3.2, 8.4, 0.5), 0, 45.7, len * 0.243), ...[22, 26, 30, 34, 38].map((y) => at(box(beam * 0.86, 1.3, 12.3, 0.2), 0, y, len * 0.245))); break;
    }
    case 'sailboat': case 'moored': {
      const H = hull(k, { len, beam, draft: 0.6, deck: 1.05, sheer: 0.32, full: 0.4, flare: 0.8, chine: 0.02, rake: 0.9, stern: 0.72 }, m, m), top = len * 1.28, mz = -len * 0.1; k.add(dark, at(block(beam * 0.54, 0.55, len * 0.36, 0.9, 0.2), 0, 1.35, -0.5), at(box(beam * 0.46, 0.08, len * 0.24, 0.03), 0, 1.14, len * 0.31)); k.add(m, at(cyl(0.05, 0.09, top - 1, 10), 0, (top + 1) / 2, mz), limb([[0, 2.0, mz], [0, 2.05, mz + len * 0.42]], kind === 'moored' ? [0.24, 0.13] : [0.08, 0.06], 1, 6, 8));
      if (kind === 'sailboat') { const b = (u: number, v: number) => Math.sin(Math.PI * Math.pow(u, 0.72)) * (0.15 + 0.1 * (1 - v)) * Math.sin(Math.PI * Math.min(1, v * 0.82 + 0.18)); k.add(m, surf(12, 18, (u, v) => { const ch = len * 0.41 * (0.14 + 0.86 * Math.pow(1 - v, 0.62)); return [b(u, v) * ch * 0.9 + u * 0.9 * (1 - v), 2.1 + v * (top - 2.4), mz + 0.1 + u * ch]; }), surf(12, 18, (u, v) => { const z0 = H.z(1) + 0.15 + (mz - H.z(1) - 0.2) * v, ch = len * 0.38 * (1 - v) + 0.03; return [b(u, v) * ch * 1.1 + u * 0.6 * (1 - v), 1.5 + v * (top * 0.9 - 1.5), z0 + u * ch]; })); } break;
    }
    case 'powerboat': case 'patrol': hull(k, { len, beam, draft: 0.45, deck: 1.05, sheer: 0.4, full: 0.46, flare: 0.82, chine: 0.03, rake: 1 }, m, m); k.add(dark, at(block(beam * 0.74, 0.8, len * 0.32, 1.3, 0.2), 0, 1.75, -0.5), at(box(beam * 0.74, 0.06, len * 0.30, 0.02), 0, 1.10, len * 0.30)); k.add(m, at(block(beam * 0.76, 0.12, len * 0.32, 0.4, 0.05), 0, 2.22, 0.2), at(block(beam * 0.78, 0.4, len * 0.42, 1.2, 0.15), 0, 1.32, -len * 0.09), at(box(beam * 0.7, 0.4, 0.6, 0.12), 0, 1.3, len * 0.36), ...pair(at(box(0.44, 0.75, 0.66, 0.18), 0.4, 1.0, len * 0.53))); break;
    case 'kayak': hull(k, { len, beam, draft: 0.1, deck: 0.24, sheer: 0.1, full: 0.45, flare: 0.8, chine: 0.02, rake: 0.35, stern: 0.05 }, m, m); k.add(dark, limb([[0, 0.2, 0.28], [0, 0.6, 0.3], [0, 0.82, 0.3]], [0.2, 0.22, 0.09], 0.75, 8, 12), at(new THREE.SphereGeometry(0.13, 14, 10), 0, 1.0, 0.28), at(cyl(0.02, 0.02, 2, 6), 0, 0.66, -0.14, 0, 0, Math.PI / 2 + 0.24)); k.add(m, at(box(0.42, 0.17, 0.03, 0.012), 1.05, 0.92, -0.14, 0, 0, 0.24), at(box(0.42, 0.17, 0.03, 0.012), -1.05, 0.40, -0.14, 0, 0, 0.24)); break;
    case 'whale': k.add(dark, surf(32, 18, (u, v) => { const a = v * Math.PI * 2, r = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.62))), 0.72) * (beam / 2) * (1 - 0.34 * u); return [Math.cos(a) * r, Math.sin(a) * r * 0.86 - 0.5 - u * u * 0.6, -len / 2 + u * len]; }), limb([[0, 0.4, len * 0.12], [0, 1.0, len * 0.19], [0, 0.55, len * 0.24]], [0.3, 0.14, 0.05], 0.5, 10, 8), ...pair(surf(8, 5, (u, v) => { const c = 1.25 * Math.sqrt(1 - u * 0.96); return [u * 2.3, -0.9 + Math.sin(u * 2.2) * 0.3, len / 2 - 0.35 + (v - 0.25) * c + u * u * 1.15]; }))); break;
    case 'log': k.add(m, limb([[0, 0.12, -len / 2], [0.1, 0.16, 0], [-0.04, 0.12, len / 2]], [beam / 2, beam / 2.15, beam / 2.5], 1, 12, 12)); break;
  }
  const g = k.build(false); if (kind !== 'whale') g.add(contact(len, beam)); return g;
}

export function navaid(buoy: boolean, m: M, base: M): THREE.Group {
  const k = new Kit();
  if (buoy) { k.add(m, at(cyl(1.15, 1.35, 0.9, 24), 0, 0.35, 0), at(cyl(0.22, 0.95, 2.9, 20), 0, 2.2, 0), at(new THREE.SphereGeometry(0.3, 16, 12), 0, 3.95, 0)); } else { k.add(base, at(cyl(0.18, 0.22, 6, 12), 0, 1.8, 0)); k.add(m, at(box(1.4, 1.4, 0.14, 0.05), 0, 4.6, 0)); }
  const g = k.build(false); if (buoy) g.add(contact(3.2, 1.9)); return g;
}
