// Clean, matte models for the simple view. Convention: bow toward -Z, y up, waterline at 0, metres.
import * as THREE from 'three';
import { CAMERAS } from '../sim/cameras.ts';
import type { BoatId } from '../sim/boats.ts';
import type { Kind } from '../sim/traffic.ts';
import { Kit, at, both, box, cyl, limb, lines, pair, surf, tube } from './real/shapes.ts';
import type { HullSpec, P3 } from './real/shapes.ts';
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
  const m = new THREE.Mesh(quad, blob); m.scale.set(beam * 1.75, 1, len * 1.22); m.position.y = 0.22; m.renderOrder = 0.5; m.userData.shared = true; return m;
}
const hull = (k: Kit, s: HullSpec, m: M, deck: M, dx = 0, n = 30) => { const H = lines(s), mv = (g: THREE.BufferGeometry[]) => (dx ? g.map((q) => at(q, dx)) : g); k.add(m, mv(both(n, 4, H.bottom)), mv(both(n, 5, H.side)), mv([surf(8, 3, (a, v) => { const p = H.side(0, v); return [p[0] * (a * 2 - 1), p[1], p[2]]; })])); k.add(deck, mv([surf(n, 4, (u, v) => { const w = H.half(u), x = v * 2 - 1; return [w * x, H.deck(u) + 0.02 * s.beam * (1 - x * x) * Math.min(1, w), H.z(u)]; })])); return H; };
/** Cabin block: rounded, leaning in, with a raked front (negative rake leans forward like a workboat pilothouse). */
const block = (w: number, h: number, l: number, rake: number, r = 0.3, aft = 0) => { const g = box(w, h, l, r), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h + 0.5, z = p.getZ(i); p.setZ(i, z + (z < 0 ? rake : -aft) * t); p.setX(i, p.getX(i) * (1 - 0.10 * t)); } g.computeVertexNormals(); return g; };

/** Tag merged Kit child meshes so SimpleView can swap main/dark materials in place without rebuilding geometry. */
function tagRoles(g: THREE.Group, m: M, dark: M) {
  for (const c of g.children) {
    if (c instanceof THREE.Mesh && !c.userData.shared) {
      c.userData.role = c.material === dark && dark !== m ? 'dark' : 'main';
    }
  }
}

/** Sensor pod helper for boat models whose roof/arch layout differs from the default yacht. */
const pod = (x: number, y: number, z: number, ry = 0) => at(box(0.15, 0.13, 0.22, 0.05), x, y, z, 0, ry);

/** Solstice 41: refined 12.5 m electric day yacht with sweeping hardtop, cockpit lounge, bow rails & 7 sensor pods. */
function buildYacht(k: Kit, body: M, glass: M, deck: M): [number, number] {
  const H = lines({ len: 12.3, beam: 4, draft: 0.72, deck: 1.32, sheer: 0.36, full: 0.52, flare: 0.86, chine: 0.02, rake: 0.55 }), D = H.deck, inner = (u: number) => Math.max(0, H.half(u) - 0.22 - 0.1 * u);
  k.add(body, both(48, 5, H.bottom), both(60, 8, H.side), surf(12, 6, (a, v) => { const p = H.side(0, v), x = a * 2 - 1; return [p[0] * x, p[1], p[2] + 0.14 * Math.pow(1 - Math.pow(Math.abs(x), 5), 0.2)]; }), both(60, 4, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.06 * Math.sin(v * Math.PI), H.z(u)]; }), both(20, 1, (u, v) => [inner(u * 0.41), D(u * 0.41) - 0.62 * v, H.z(u * 0.41)]), at(box(3.7, 0.12, 0.3, 0.05), 0, D(0), 6.05));
  k.add(glass, both(40, 2, (u, v) => { const q = 0.33 + u * 0.49, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6); return H.side(q, 0.52 + 0.05 * u + (v - 0.5) * 0.25 * e * (1 - u * 0.3), 0.015); }), surf(12, 1, (a, v) => { const p = H.side(0, 0.36 + v * 0.40), x = a * 2 - 1; return [1.12 * x, p[1], p[2] + 0.155]; }));
  k.add(deck, surf(16, 4, (u, v) => { const q = u * 0.42; return [inner(q) * (v * 2 - 1), 0.70, H.z(q)]; }), surf(30, 6, (u, v) => { const q = 0.40 + u * 0.58, x = v * 2 - 1; return [inner(q) * x, D(q) + 0.02 + 0.05 * (1 - x * x), H.z(q)]; }), at(box(3.1, 0.04, 0.95, 0.018), 0, 0.42, 6.68), at(box(1.02, 0.05, 0.82, 0.025), 0, 1.37, 4.15));
  k.add(body, at(box(3.42, 0.22, 1.12, 0.10), 0, 0.30, 6.68), at(box(2.9, 0.62, 0.72, 0.12), 0, 1.0, 5.45), ...pair(at(box(0.6, 0.5, 1.7, 0.12), 1.27, 0.95, 4.3)), ...pair(at(box(0.92, 0.18, 1.9, 0.07), 0.5, D(0.8) + 0.13, -3.9)), at(cyl(0.06, 0.08, 0.65, 10), 0, 1.02, 4.15), ...pair(at(box(0.52, 0.95, 0.42, 0.10), 0.52, 1.5, 0.35)), at(box(1.5, 0.48, 0.6, 0.12), 0, 1.48, -0.45));
  // Foredeck bow railings & stanchions
  const railPts: P3[] = [0.46, 0.60, 0.74, 0.87, 0.96].map((u) => [H.half(u) - 0.14, D(u) + 0.44, H.z(u)] as P3);
  k.add(body, ...pair(tube(railPts, 0.028, 20)));
  for (const u of [0.48, 0.66, 0.84, 0.95]) k.add(body, ...pair(at(cyl(0.02, 0.022, 0.42, 8), H.half(u) - 0.14, D(u) + 0.22, H.z(u))));
  const g0 = block(2.92, 1.22, 4.75, 1.75, 0.35); k.add(glass, at(g0, 0, D(0.5) + 0.62, -0.85)); k.add(body, at(block(3.05, 0.34, 5.05, 0.5, 0.15), 0, D(0.5) + 0.12, -1.0));
  const wing = (a: number, r: number, up: number): [number, number, number] => { const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), z = Math.sign(s) * Math.pow(Math.abs(s), 0.43) * 2.55 * r + 1.18, x = Math.sign(c) * Math.pow(Math.abs(c), 0.43) * 1.62 * r, nose = Math.max(0, -(z - 1) / 2.2); return [x * (1 - nose * nose * 0.1), 2.80 + up - nose * nose * 0.12 - x * x * 0.026, z]; };
  k.add(body, surf(64, 14, (a, v) => (v < 0.5 ? wing(a, v * 1.88, 0.13) : wing(a, 0.94 + 0.06 * Math.sin((v - 0.5) * Math.PI * 2), 0.13 - (v - 0.5) * 0.34))));
  k.add(glass, surf(12, 8, (u, v) => { const x = (v - 0.5) * 2.3, z = -0.45 + u * 3.6, n = Math.max(0, -(z - 1) / 2.2); return [x, 2.945 - n * n * 0.12 - x * x * 0.026, z]; }), ...pair(at(box(0.09, 1.35, 0.5, 0.04), 1.50, 2.1, 2.35, -0.32)));
  k.add(body, limb([[-0.95, 2.85, 2.1], [-0.86, 3.15, 2.4], [-0.62, 3.32, 2.5], [0, 3.36, 2.52], [0.62, 3.32, 2.5], [0.86, 3.15, 2.4], [0.95, 2.85, 2.1]], [0.13, 0.12, 0.11, 0.12, 0.11, 0.12, 0.13], 0.4, 30, 10), at(cyl(0.28, 0.32, 0.18, 18), 0, 3.48, 2.45), at(cyl(0.03, 0.04, 0.85, 8), 0, 3.92, 2.52), ...pair(at(new THREE.SphereGeometry(0.17, 16, 10), 0.6, 3.46, 2.5)));
  k.add(glass, ...CAMERAS.map((c) => pod(c.x, c.z + 0.02, -c.y, -c.a)));
  return [12.5, 4.0];
}

/** Skipjack 30: sleek 9.4 m open express cruiser with swept wraparound windscreen, radar arch, sunpad & twin outboards. */
function buildRunabout(k: Kit, body: M, glass: M, deck: M): [number, number] {
  const H = lines({ len: 9.1, beam: 3.1, draft: 0.58, deck: 1.02, sheer: 0.30, full: 0.47, flare: 0.84, chine: 0.04, rake: 0.85, stern: 0.88 }), D = H.deck, inner = (u: number) => Math.max(0, H.half(u) - 0.18 - 0.07 * u);
  k.add(body, both(40, 5, H.bottom), both(48, 7, H.side), surf(10, 5, (a, v) => { const p = H.side(0, v), x = a * 2 - 1; return [p[0] * x, p[1], p[2] + 0.08 * (1 - x * x)]; }), both(48, 3, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.045 * Math.sin(v * Math.PI), H.z(u)]; }), both(18, 1, (u, v) => [inner(u * 0.55), D(u * 0.55) - 0.46 * v, H.z(u * 0.55)]));
  // Sleek cuddy side accent windows & foredeck flush hatch
  k.add(glass, both(28, 2, (u, v) => { const q = 0.52 + u * 0.36, e = 1 - Math.pow(Math.abs(u * 2 - 1), 5); return H.side(q, 0.58 + 0.06 * u + (v - 0.5) * 0.19 * e, 0.015); }), at(box(0.86, 0.05, 0.95, 0.03), 0, D(0.75) + 0.12, -2.35, 0.05));
  // Cockpit sole, sculpted foredeck, twin stern swim steps
  k.add(deck, surf(16, 4, (u, v) => { const q = u * 0.56; return [inner(q) * (v * 2 - 1), 0.58, H.z(q)]; }), surf(26, 5, (u, v) => { const q = 0.54 + u * 0.44, x = v * 2 - 1; return [inner(q) * x, D(q) + 0.03 + 0.09 * (1 - x * x), H.z(q)]; }), ...pair(at(box(0.74, 0.05, 0.65, 0.02), 0.92, 0.36, 4.74)));
  // Low sleek bow handrails
  const railPts: P3[] = [0.58, 0.72, 0.85, 0.95].map((u) => [H.half(u) - 0.11, D(u) + 0.25, H.z(u)] as P3);
  k.add(body, ...pair(tube(railPts, 0.022, 16)));
  // Helm console, sporty bucket seats, stern U-lounge & aft sunpad
  k.add(body, at(block(2.26, 0.42, 1.35, 0.62, 0.16), 0, 1.15, -0.78), ...pair(at(box(0.54, 0.76, 0.52, 0.12), 0.56, 1.04, 0.42)), at(box(2.38, 0.46, 1.35, 0.14), 0, 0.96, 3.18), ...pair(at(box(0.42, 0.46, 1.5, 0.12), 0.98, 0.90, 2.02)), ...pair(at(box(0.84, 0.16, 0.72, 0.06), 0.92, 0.28, 4.74)));
  // Swept wraparound windscreen
  k.add(glass, at(block(2.34, 0.72, 1.65, 1.35, 0.22, 0.35), 0, 1.56, -0.35), at(box(1.1, 0.18, 0.35, 0.05), 0, 1.36, -0.45, -0.25));
  // Swept-back sporty radar arch + radar dome + nav mast
  k.add(body, limb([[-1.26, 1.05, 1.45], [-1.22, 1.88, 2.02], [-0.88, 2.38, 2.34], [0, 2.46, 2.42], [0.88, 2.38, 2.34], [1.22, 1.88, 2.02], [1.26, 1.05, 1.45]], [0.16, 0.14, 0.12, 0.14, 0.12, 0.14, 0.16], 0.48, 32, 10), at(cyl(0.24, 0.27, 0.15, 16), 0, 2.60, 2.42), at(cyl(0.025, 0.032, 0.62, 8), 0, 2.94, 2.44));
  // Twin sculpted outboard motors at the transom
  k.add(body, ...pair(at(block(0.40, 0.72, 0.78, 0.18, 0.14, 0.12), 0.36, 1.02, 4.86)));
  k.add(glass, ...pair(at(box(0.42, 0.14, 0.56, 0.04), 0.36, 1.18, 4.90)), ...pair(at(box(0.18, 0.78, 0.34, 0.05), 0.36, 0.38, 4.76)), ...pair(at(cyl(0.09, 0.07, 0.56, 10), 0.36, -0.02, 4.84, Math.PI / 2)));
  // 7 compact sensor pods along windscreen brow & radar arch
  k.add(glass, pod(0.26, 1.94, -0.20, 0), pod(-0.26, 1.94, -0.20, 0), pod(-1.08, 2.22, 2.15, Math.PI / 3), pod(1.08, 2.22, 2.15, -Math.PI / 3), pod(-1.05, 2.28, 2.38, 2.25), pod(1.05, 2.28, 2.38, -2.25), pod(0, 2.62, 2.58, Math.PI));
  return [9.4, 3.1];
}

/** Twinfin 44: 13.4 m wide twin-hull water taxi with sculpted demi-hulls, bridgedeck cabin, 8-seat lounge & solar hardtop. */
function buildCatamaran(k: Kit, body: M, glass: M, deck: M): [number, number] {
  const demi: HullSpec = { len: 13.4, beam: 1.28, draft: 0.76, deck: 1.38, sheer: 0.24, full: 0.56, flare: 0.90, chine: 0.03, rake: 0.35, stern: 0.92 };
  const sep = 1.96;
  for (const s of [1, -1]) {
    const H = hull(k, demi, body, deck, s * sep, 38);
    // Hull side glazing on outer flanks
    k.add(glass, surf(26, 2, (u, v) => { const q = 0.28 + u * 0.52, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6), p = H.side(q, 0.56 + (v - 0.5) * 0.22 * e, 0.015); return [s * sep + s * p[0], p[1], p[2]]; }, s < 0));
  }
  // Structural bridgedeck tunnel, aft boarding steps & forward bow trampoline lounge
  k.add(body, at(box(4.65, 0.36, 9.6, 0.14), 0, 1.24, 0.72), at(box(4.2, 0.22, 0.65, 0.08), 0, 1.34, -5.25), ...pair(at(box(1.12, 0.28, 0.85, 0.08), sep, 0.52, 6.72)), ...pair(at(box(0.24, 0.58, 7.2, 0.08), 2.38, 1.70, 2.1)));
  k.add(deck, at(box(4.45, 0.05, 9.3, 0.02), 0, 1.44, 0.72), at(box(3.35, 0.04, 2.05, 0.02), 0, 1.38, -4.35), ...pair(at(box(0.96, 0.04, 0.72, 0.02), sep, 0.67, 6.72)));
  // Forward bow rails
  k.add(body, ...pair(tube([[2.34, 1.92, -1.6], [2.30, 1.96, -3.6], [2.05, 1.98, -5.6], [1.45, 1.96, -5.85]], 0.03, 18)));
  // Wide bridgedeck panoramic cabin + helm console + 8-seat aft passenger lounge benches
  k.add(body, at(block(4.05, 0.38, 4.4, 0.45, 0.16), 0, 1.60, -1.55), at(box(1.6, 0.55, 0.55, 0.12), 0, 1.82, -2.65));
  k.add(glass, at(block(3.88, 1.26, 4.15, 1.15, 0.28, 0.15), 0, 2.32, -1.48));
  // Generous 2-row passenger benches port & starboard with center boarding aisle
  for (const z of [1.65, 3.15, 4.55]) k.add(body, ...pair(at(box(1.38, 0.52, 0.72, 0.12), 1.42, 1.72, z)));
  // Full-width cantilevered solar hardtop + pillars + 2x3 recessed dark solar array
  k.add(body, at(box(4.36, 0.18, 7.65, 0.12), 0, 3.04, 0.88), ...pair(at(box(0.11, 1.46, 0.34, 0.04), 2.02, 2.26, 4.18, -0.18)), ...pair(at(box(0.11, 1.46, 0.28, 0.04), 2.02, 2.26, 1.92, -0.08)));
  for (const z of [-1.2, 0.85, 2.9]) k.add(glass, ...pair(at(box(1.72, 0.04, 1.72, 0.02), 0.98, 3.14, z)));
  k.add(body, at(cyl(0.28, 0.32, 0.18, 18), 0, 3.24, -1.85), at(cyl(0.035, 0.045, 0.92, 8), 0, 3.60, -1.95));
  // 7 sensor pods integrated around the hardtop perimeter
  k.add(glass, pod(0.45, 3.16, -2.92, 0), pod(-0.45, 3.16, -2.92, 0), pod(-2.16, 3.06, -0.95, Math.PI / 3), pod(2.16, 3.06, -0.95, -Math.PI / 3), pod(-2.16, 3.06, 3.65, 2.25), pod(2.16, 3.06, 3.65, -2.25), pod(0, 3.16, 4.70, Math.PI));
  return [13.4, 5.2];
}

/** Ironclad 38: rugged 11.6 m pilothouse utility launch with forward-raked wheelhouse, heavy rub-rail, working aft deck & mast. */
function buildLaunch(k: Kit, body: M, glass: M, deck: M): [number, number] {
  const H = lines({ len: 11.5, beam: 4.3, draft: 0.86, deck: 1.48, sheer: 0.52, full: 0.60, flare: 0.90, chine: 0.06, rake: 0.62, stern: 0.95 }), D = H.deck, inner = (u: number) => Math.max(0, H.half(u) - 0.26 - 0.08 * u);
  k.add(body, both(44, 5, H.bottom), both(52, 7, H.side), surf(10, 5, (a, v) => { const p = H.side(0, v), x = a * 2 - 1; return [p[0] * x, p[1], p[2] + 0.06]; }), both(52, 4, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.08 * Math.sin(v * Math.PI), H.z(u)]; }), both(24, 1, (u, v) => [inner(u * 0.52), D(u * 0.52) - 0.58 * v, H.z(u * 0.52)]), at(box(4.0, 0.56, 0.26, 0.06), 0, D(0) - 0.14, 5.64));
  // Heavy wraparound D-fender rub-rail & bow push-knee bumper (dark/glass material)
  k.add(glass, both(48, 3, (u, v) => { const a = (v - 0.5) * Math.PI; return H.side(u, 0.86 + Math.sin(a) * 0.09, 0.14 * Math.cos(a) + 0.04); }), at(box(0.56, 1.35, 0.34, 0.10), 0, 1.25, -5.82, -0.14));
  // Spacious working aft deck, raised foredeck & bow windlass bollard
  k.add(deck, surf(18, 4, (u, v) => { const q = u * 0.53; return [inner(q) * (v * 2 - 1), 0.92, H.z(q)]; }), surf(24, 5, (u, v) => { const q = 0.52 + u * 0.46, x = v * 2 - 1; return [inner(q) * x, D(q) + 0.02 + 0.04 * (1 - x * x), H.z(q)]; }));
  // Sturdy high bow safety railing & working aft deck gear (towing bitt, side locker boxes)
  const bowRail: P3[] = [0.52, 0.66, 0.80, 0.92, 0.98].map((u) => [H.half(u) - 0.18, D(u) + 0.62, H.z(u)] as P3);
  k.add(body, ...pair(tube(bowRail, 0.036, 18)), at(cyl(0.18, 0.22, 0.42, 12), 0, D(0.88) + 0.22, -4.35), at(cyl(0.14, 0.16, 0.78, 12), 0, 1.30, 3.55), at(box(0.68, 0.12, 0.14, 0.04), 0, 1.56, 3.55), ...pair(at(box(0.58, 0.56, 2.25, 0.08), 1.48, 1.20, 3.05)));
  // Forward-raked pilothouse (negative rake leans the windshield forward!)
  k.add(body, at(block(2.96, 1.15, 4.15, -0.12, 0.16, 0.05), 0, 1.62, -1.05));
  k.add(glass, at(block(2.74, 0.92, 3.72, -0.58, 0.14, 0.08), 0, 2.52, -1.02));
  // Heavy overhanging pilothouse visor roof + roof grab-rails + aft roof overhang
  k.add(body, at(box(3.16, 0.22, 4.65, 0.10), 0, 3.06, -1.10), ...pair(tube([[1.32, 3.24, -2.9], [1.32, 3.24, 0.7]], 0.03, 6)), ...pair(at(box(0.10, 0.85, 0.22, 0.03), 1.34, 2.58, 0.92)));
  // Heavy-duty A-frame radar mast + open-array radar bar + searchlight
  k.add(body, limb([[-0.88, 3.12, -0.45], [-0.52, 4.22, -0.25], [0, 4.38, -0.22], [0.52, 4.22, -0.25], [0.88, 3.12, -0.45]], [0.11, 0.09, 0.09, 0.09, 0.11], 0.8, 22, 10), at(box(1.36, 0.14, 0.24, 0.04), 0, 4.52, -0.22), at(cyl(0.12, 0.14, 0.22, 12), 0.72, 3.28, -2.95, Math.PI / 2), at(cyl(0.03, 0.04, 0.52, 8), 0, 4.78, -0.22));
  // 7 ruggedized camera pods on visor brow & mast
  k.add(glass, pod(0.36, 3.20, -3.32, 0), pod(-0.36, 3.20, -3.32, 0), pod(-1.54, 3.10, -2.20, Math.PI / 3), pod(1.54, 3.10, -2.20, -Math.PI / 3), pod(-1.52, 3.10, 0.95, 2.25), pod(1.52, 3.10, 0.95, -2.25), pod(0, 3.20, 1.18, Math.PI));
  return [11.6, 4.3];
}

/** The player's boat, reduced to clean studio clay shapes for any playable BoatId. */
export function ownBoat(body: M, glass: M, deck: M, shadow = true, boatId: BoatId = 'yacht'): THREE.Group {
  const k = new Kit();
  let dims: [number, number];
  switch (boatId) {
    case 'runabout': dims = buildRunabout(k, body, glass, deck); break;
    case 'catamaran': dims = buildCatamaran(k, body, glass, deck); break;
    case 'launch': dims = buildLaunch(k, body, glass, deck); break;
    case 'yacht':
    default: dims = buildYacht(k, body, glass, deck); break;
  }
  const g = k.build(false);
  if (shadow) g.add(contact(dims[0], dims[1]));
  return g;
}

export function vessel(kind: Kind, len: number, beam: number, m: M, dark: M): THREE.Group {
  const k = new Kit(), rnd = (i: number) => { const s = Math.sin(i * 91.7 + 3.1) * 4375.5; return s - Math.floor(s); };
  if (HAZARDS.has(kind)) {
    buildHazard(kind, len, beam, Math.round(len * 10), (p, ...g) => { k.add(p.dark ? dark : m, ...g); });
    const q = k.build(false); tagRoles(q, m, dark);
    if (kind !== 'towline' && kind !== 'swimmer') q.add(contact(len, beam));
    return q;
  }
  switch (kind) {
    case 'ferry':
      for (const s of [1, -1]) hull(k, { len, beam: beam * 0.29, draft: 1.2, deck: 2.8, sheer: 0.5, full: 0.52, flare: 0.93, chine: 0.1, rake: 2.2 }, m, m, s * beam * 0.355);
      k.add(m, at(block(beam, 1.05, len * 0.92, 2.6), 0, 3.05, 0.6), at(box(beam * 0.62, 0.35, 1.8, 0.08), 0, 3.1, -len * 0.44), at(block(beam * 0.99, 0.38, len * 0.79, 1.1, 0.15), 0, 5.75, 1.5), at(block(beam * 0.87, 0.34, len * 0.52, 1, 0.15), 0, 8.0, -0.2), at(block(beam * 0.64, 0.28, 5.4, 0.4, 0.1), 0, 9.8, -len * 0.115), ...pair(at(box(beam * 0.18, 0.26, 2.2, 0.08), beam * 0.36, 9.1, -len * 0.14)), ...pair(at(block(1.3, 2.4, 3.3, 0.9), beam * 0.33, 7.2, len * 0.24)), at(cyl(0.1, 0.2, 3.4, 10), 0, 11.4, -1.8), at(box(2.2, 0.16, 0.32, 0.04), 0, 12.2, -1.8));
      k.add(dark, at(block(beam * 0.95, 2.3, len * 0.74, 2.5), 0, 4.6, 1.8), at(block(beam * 0.81, 2.0, len * 0.44, 2.3), 0, 6.9, -0.4), at(block(beam * 0.56, 1.6, 4.7, 1.4, 0.25), 0, 8.95, -len * 0.115), ...pair(at(cyl(0.45, 0.55, 0.7, 10), beam * 0.33, 8.55, len * 0.27)));
      break;
    case 'ship': {
      hull(k, { len, beam, draft: 4, deck: 15, sheer: 3.4, full: 0.8, flare: 0.96, chine: 0.5, rake: 9 }, m, dark, 0, 44);
      // Forecastle breakwater & bulbous bow cue
      k.add(m, at(block(beam * 0.56, 4.2, 8.5, 4.2, 0.5), 0, 19.6, -len * 0.42));
      let i = 0; for (let z = -len * 0.35; z < len * 0.42; z += 14.2) { if (z > len * 0.18 && z < len * 0.29) continue; for (let c = 0; c < 5; c++) { const h = 7.8 + Math.floor(rnd(++i) * 3.8) * 2.6; k.add(i % 3 ? m : dark, at(box(beam * 0.178, h, 12.9, 0.25), (c - 2) * beam * 0.185, 15.8 + h / 2, z)); } }
      k.add(m, at(box(beam * 0.9, 28, 12, 0.9), 0, 30, len * 0.245), at(box(beam * 1.18, 1.8, 5.2, 0.4), 0, 43.8, len * 0.238), at(box(beam * 0.74, 1.1, 9, 0.4), 0, 47.6, len * 0.243), at(block(9.5, 19, 10, 2.2, 1.4, 0.8), 0, 36.5, len * 0.338), at(cyl(0.35, 0.6, 15, 10), 0, 24.5, -len * 0.455), at(cyl(0.3, 0.55, 11, 10), 0, 52.8, len * 0.243));
      k.add(dark, at(box(beam * 0.74, 3.2, 8.4, 0.5), 0, 45.7, len * 0.243), at(box(9.8, 2.8, 9.6, 0.8), 0, 46.2, len * 0.342), ...[22, 26, 30, 34, 38].map((y) => at(box(beam * 0.86, 1.3, 12.3, 0.2), 0, y, len * 0.245)));
      break;
    }
    case 'sailboat': case 'moored': {
      const H = hull(k, { len, beam, draft: 0.6, deck: 1.05, sheer: 0.32, full: 0.4, flare: 0.8, chine: 0.02, rake: 0.9, stern: 0.72 }, m, m), top = len * 1.28, mz = -len * 0.1;
      k.add(dark, at(block(beam * 0.56, 0.58, len * 0.38, 0.95, 0.2), 0, 1.36, -0.5), at(box(beam * 0.46, 0.08, len * 0.24, 0.03), 0, 1.14, len * 0.31));
      // Mast, twin spreaders, boom, forestay & backstay
      k.add(m, at(cyl(0.055, 0.095, top - 1, 10), 0, (top + 1) / 2, mz), ...pair(at(cyl(0.025, 0.035, beam * 0.34, 6), beam * 0.17, top * 0.56, mz, 0, 0, Math.PI / 2)), ...pair(at(cyl(0.02, 0.028, beam * 0.24, 6), beam * 0.12, top * 0.78, mz, 0, 0, Math.PI / 2)), limb([[0, 2.0, mz], [0, 2.05, mz + len * 0.42]], kind === 'moored' ? [0.24, 0.13] : [0.08, 0.06], 1, 6, 8));
      k.add(dark, tube([[0, top * 0.96, mz], [0, H.deck(1) + 0.1, H.z(1) + 0.15]], 0.018, 4), tube([[0, top * 0.98, mz], [0, H.deck(0) + 0.1, H.z(0) - 0.1]], 0.018, 4));
      if (kind === 'sailboat') { const b = (u: number, v: number) => Math.sin(Math.PI * Math.pow(u, 0.72)) * (0.16 + 0.1 * (1 - v)) * Math.sin(Math.PI * Math.min(1, v * 0.82 + 0.18)); k.add(m, surf(12, 18, (u, v) => { const ch = len * 0.41 * (0.14 + 0.86 * Math.pow(1 - v, 0.62)); return [b(u, v) * ch * 0.9 + u * 0.9 * (1 - v), 2.1 + v * (top - 2.4), mz + 0.1 + u * ch]; }), surf(12, 18, (u, v) => { const z0 = H.z(1) + 0.15 + (mz - H.z(1) - 0.2) * v, ch = len * 0.38 * (1 - v) + 0.03; return [b(u, v) * ch * 1.1 + u * 0.6 * (1 - v), 1.5 + v * (top * 0.9 - 1.5), z0 + u * ch]; })); }
      break;
    }
    case 'powerboat':
      hull(k, { len, beam, draft: 0.45, deck: 1.05, sheer: 0.4, full: 0.46, flare: 0.82, chine: 0.03, rake: 1 }, m, m);
      k.add(dark, at(block(beam * 0.74, 0.82, len * 0.34, 1.35, 0.2), 0, 1.75, -0.5), at(box(beam * 0.74, 0.06, len * 0.30, 0.02), 0, 1.10, len * 0.30));
      k.add(m, at(block(beam * 0.76, 0.12, len * 0.34, 0.4, 0.05), 0, 2.24, 0.22), limb([[-beam * 0.38, 1.15, len * 0.12], [-beam * 0.36, 2.18, len * 0.22], [0, 2.38, len * 0.26], [beam * 0.36, 2.18, len * 0.22], [beam * 0.38, 1.15, len * 0.12]], [0.11, 0.09, 0.10, 0.09, 0.11], 0.5, 20, 8), at(block(beam * 0.78, 0.4, len * 0.42, 1.2, 0.15), 0, 1.32, -len * 0.09), at(box(beam * 0.7, 0.4, 0.6, 0.12), 0, 1.3, len * 0.36), ...pair(at(box(0.42, 0.76, 0.68, 0.16), 0.38, 1.0, len * 0.53)));
      break;
    case 'patrol': {
      // Distinct harbor patrol interceptor: RIB collar fender, forward-raked pilothouse, roof lightbar & radar arch.
      const H = hull(k, { len, beam, draft: 0.50, deck: 1.08, sheer: 0.42, full: 0.54, flare: 0.86, chine: 0.05, rake: 0.9 }, m, m);
      k.add(dark, both(34, 3, (u, v) => { const a = (v - 0.5) * Math.PI; return H.side(u, 0.80 + Math.sin(a) * 0.16, 0.20 * Math.cos(a) + 0.05); }));
      k.add(m, at(block(beam * 0.68, 0.72, len * 0.36, -0.1, 0.14), 0, 1.48, -0.45), at(box(beam * 0.72, 0.16, len * 0.40, 0.06), 0, 2.48, -0.52), ...pair(at(box(0.42, 0.78, 0.68, 0.16), 0.40, 1.02, len * 0.53)), limb([[-beam * 0.30, 2.52, len * 0.08], [-beam * 0.22, 3.25, len * 0.15], [0, 3.35, len * 0.16], [beam * 0.22, 3.25, len * 0.15], [beam * 0.30, 2.52, len * 0.08]], [0.08, 0.07, 0.07, 0.07, 0.08], 0.7, 16, 8));
      k.add(dark, at(block(beam * 0.62, 0.68, len * 0.32, -0.46, 0.12), 0, 2.08, -0.46), at(box(beam * 0.52, 0.16, 0.28, 0.06), 0, 2.66, -1.15), ...pair(at(cyl(0.12, 0.13, 0.20, 10), beam * 0.19, 2.74, -1.15)));
      break;
    }
    case 'kayak':
      hull(k, { len, beam, draft: 0.1, deck: 0.24, sheer: 0.1, full: 0.45, flare: 0.8, chine: 0.02, rake: 0.35, stern: 0.05 }, m, m);
      k.add(dark, at(new THREE.TorusGeometry(0.28, 0.04, 6, 16), 0, 0.28, 0.26, Math.PI / 2), limb([[0, 0.2, 0.28], [0, 0.6, 0.3], [0, 0.82, 0.3]], [0.22, 0.24, 0.10], 0.75, 8, 12), at(new THREE.SphereGeometry(0.13, 14, 10), 0, 1.0, 0.28), at(cyl(0.02, 0.02, 2.1, 6), 0, 0.66, -0.14, 0, 0, Math.PI / 2 + 0.24));
      k.add(m, at(box(0.44, 0.17, 0.03, 0.012), 1.08, 0.92, -0.14, 0, 0, 0.24), at(box(0.44, 0.17, 0.03, 0.012), -1.08, 0.40, -0.14, 0, 0, 0.24));
      break;
    case 'whale':
      k.add(dark, surf(32, 18, (u, v) => { const a = v * Math.PI * 2, r = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.62))), 0.72) * (beam / 2) * (1 - 0.34 * u); return [Math.cos(a) * r, Math.sin(a) * r * 0.86 - 0.5 - u * u * 0.6, -len / 2 + u * len]; }), limb([[0, 0.4, len * 0.12], [0, 1.0, len * 0.19], [0, 0.55, len * 0.24]], [0.3, 0.14, 0.05], 0.5, 10, 8), ...pair(surf(8, 5, (u, v) => { const c = 1.25 * Math.sqrt(1 - u * 0.96); return [u * 2.3, -0.9 + Math.sin(u * 2.2) * 0.3, len / 2 - 0.35 + (v - 0.25) * c + u * u * 1.15]; })));
      break;
    case 'log':
      k.add(m, limb([[0, 0.12, -len / 2], [0.1, 0.16, 0], [-0.04, 0.12, len / 2]], [beam / 2, beam / 2.15, beam / 2.5], 1, 12, 12));
      break;
  }
  const g = k.build(false); tagRoles(g, m, dark);
  if (kind !== 'whale') g.add(contact(len, beam));
  return g;
}

export function navaid(buoy: boolean, m: M, base: M): THREE.Group {
  const k = new Kit();
  if (buoy) { k.add(m, at(cyl(1.15, 1.35, 0.9, 24), 0, 0.35, 0), at(cyl(0.22, 0.95, 2.9, 20), 0, 2.2, 0), at(new THREE.SphereGeometry(0.3, 16, 12), 0, 3.95, 0)); } else { k.add(base, at(cyl(0.18, 0.22, 6, 12), 0, 1.8, 0)); k.add(m, at(box(1.4, 1.4, 0.14, 0.05), 0, 4.6, 0)); }
  const g = k.build(false); if (buoy) g.add(contact(3.2, 1.9)); return g;
}
