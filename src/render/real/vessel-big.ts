// Ferries and container ships.
import * as THREE from 'three';
import { drawing, light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { LAMP, panes, running } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { at, both, box, cyl, limb, lines, pair, surf } from './shapes.ts';
import type { HullSpec } from './shapes.ts';
import { sheet } from './surfaces.ts';
import { F, containers, crew, house, hull, lampsOf, railing } from './vessel-kit.ts';
import type { Make } from './vessel-kit.ts';
import type { Work } from '../chores.ts';

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };

/** Collects indexed vertex-colored geometry for a single weathered steel hull draw call. */
class SteelParts {
  private parts: { c: number; g: THREE.BufferGeometry }[] = [];
  add(c: number, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) {
    for (const q of g.flat()) this.parts.push({ c, g: q });
    return this;
  }
  *build(m: THREE.Material): Work<THREE.Mesh> {
    let nv = 0, ni = 0;
    for (const { g } of this.parts) {
      const c = g.attributes.position.count;
      nv += c; ni += g.index ? g.index.count : c;
    }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
    const ix = nv <= 0xffff ? new Uint16Array(ni) : new Uint32Array(ni);
    const clr = new THREE.Color();
    let v = 0, i = 0, rest = 0; yield;
    for (const { c, g } of this.parts) {
      if (v - rest > 6000) { rest = v; yield; }
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array, v * 3);
      nor.set(g.attributes.normal.array, v * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, v * 2);
      clr.set(c);
      for (let j = v; j < v + n; j++) { col[j * 3] = clr.r; col[j * 3 + 1] = clr.g; col[j * 3 + 2] = clr.b; }
      if (g.index) { const a = g.index.array; for (let j = 0; j < a.length; j++) ix[i++] = a[j] + v; }
      else for (let j = 0; j < n; j++) ix[i++] = v + j;
      v += n;
    }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    q.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    q.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    q.setAttribute('color', new THREE.BufferAttribute(col, 3));
    q.setIndex(new THREE.BufferAttribute(ix, 1));
    const mesh = new THREE.Mesh(q, m);
    mesh.castShadow = mesh.receiveShadow = false;
    return mesh;
  }
}

const steelCache = new Map<string, THREE.MeshStandardMaterial>();
/** Weathered painted marine steel with A-01 hull plating, welded strakes, rust streaks, wet boot-top & draft marks. */
function marineSteelMat(kind: 'ship' | 'ferry'): THREE.MeshStandardMaterial {
  const key = `${drawing.level}:${kind}`;
  const cached = steelCache.get(key);
  if (cached) return cached;
  const pics = sheet('hull');
  const isShip = kind === 'ship';
  const age = isShip ? '0.68' : '0.20';
  const plateY = isShip ? '2.40' : '1.35';
  const plateZ = isShip ? '8.50' : '4.20';
  const wl = isShip ? '1.35' : '0.72';
  const draftBlock = isShip ? `
    // Painted white metric draft marks near bow, midships and stern on steep hull sides.
    float dmZone = max(max(smoothstep(8.0, 2.0, abs(vLp.z + 128.0)), smoothstep(8.0, 2.0, abs(vLp.z - 126.0))), smoothstep(8.0, 2.0, abs(vLp.z)));
    if (dmZone > 0.05 && wall > 0.72 && vLp.y > 0.4 && vLp.y < 11.2) {
      float colX = smoothstep(0.45, 0.20, abs(fract((vLp.z + 0.5) * 0.25) - 0.5));
      float tick = smoothstep(0.32, 0.14, abs(fract(vLp.y * 1.0) - 0.5));
      float dm = dmZone * colX * tick * (1.0 - smoothstep(0.25, 0.8, fwidth(vLp.y)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.87, 0.85), dm * 0.75);
    }` : '';

  const m = air(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: isShip ? 0.54 : 0.40, metalness: isShip ? 0.14 : 0.10 }), `big-steel-${kind}`, (q) => {
    const s = q as unknown as Shader;
    s.uniforms.uHullC = pics.map;
    s.uniforms.uHullD = pics.detail;
    s.uniforms.uHullK = pics.have;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position; vLn = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vLp; varying vec3 vLn;
uniform sampler2D uHullC, uHullD; uniform float uHullK;
vec3 msBump(vec3 n, vec3 vp, float h) {
  vec3 dx = dFdx(vp), dy = dFdy(vp), r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  if (abs(det) < 1e-14) return n;
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 ln = normalize(vLn);
  float wall = 1.0 - abs(ln.y);
  // Local triplanar hull plate sampling (no swimming as vessel sails).
  vec3 aw = pow(abs(ln), vec3(4.0));
  aw /= max(aw.x + aw.y + aw.z, 1e-4);
  vec2 uvSide = vec2(vLp.z, -vLp.y) / 2.4;
  vec2 uvDeck = vLp.xz / 2.4;
  vec2 uvEnd = vec2(vLp.x, -vLp.y) / 2.4;
  vec3 hc = vec3(0.123, 0.110, 0.102);
  vec3 hd = vec3(0.5, 0.5, 0.55);
  if (uHullK > 0.5) {
    hc = texture2D(uHullC, uvSide).rgb * aw.x + texture2D(uHullC, uvDeck).rgb * aw.y + texture2D(uHullC, uvEnd).rgb * aw.z;
    hd = texture2D(uHullD, uvSide).xyz * aw.x + texture2D(uHullD, uvDeck).xyz * aw.y + texture2D(uHullD, uvEnd).xyz * aw.z;
  }
  vec3 texTint = mix(vec3(1.0), clamp(hc / vec3(0.123, 0.110, 0.102), 0.58, 1.50), uHullK * 0.60);
  diffuseColor.rgb *= texTint;
  roughnessFactor = mix(roughnessFactor, mix(roughnessFactor, hd.z, 0.62), uHullK);

  // Welded steel strakes and staggered vertical butt seams.
  float row = floor(vLp.y / ${plateY});
  float zOff = vLp.z + mod(row, 2.0) * (${plateZ} * 0.5);
  vec2 pCoord = vec2(zOff / ${plateZ}, vLp.y / ${plateY});
  vec2 pFrac = min(fract(pCoord), 1.0 - fract(pCoord)) * vec2(${plateZ}, ${plateY});
  float px = max(length(fwidth(vLp)) * 0.75, 0.008);
  float seamLine = min(pFrac.x, pFrac.y);
  float seam = (1.0 - smoothstep(0.012, 0.012 + px * 2.2, seamLine)) * min(1.0, 0.04 / px) * wall;
  float plateId = fract(sin(dot(floor(pCoord), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= 0.94 + 0.11 * plateId;
  diffuseColor.rgb *= 1.0 - 0.28 * seam;

  // Multi-scale local weathering & gravity-driven rust streaks from sheer/scuppers and welds.
  float big = texture2D(uNoise, vec2(vLp.z * 0.014 + vLp.x * 0.019, vLp.y * 0.025)).r;
  float mid = texture2D(uNoise, vec2((vLp.z + vLp.x) * 0.09, vLp.y * 0.09)).g;
  float run = texture2D(uNoise, vec2((vLp.z + vLp.x) * 0.38, vLp.y * 0.022)).g;
  float streak = smoothstep(0.56, 0.84, run) * smoothstep(0.32, 0.68, big) * wall * ${age};
  float rustPatch = smoothstep(0.60, 0.76, mid * 0.44 + run * 0.30 * wall + big * 0.28 + seam * 0.35 + ${age} * 0.22 - 0.16) * ${age};
  vec3 rustCol = mix(vec3(0.20, 0.075, 0.032), vec3(0.34, 0.125, 0.045), mid) * (0.72 + 0.48 * big);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.50, 0.34), streak * 0.68);
  diffuseColor.rgb = mix(diffuseColor.rgb, rustCol, rustPatch * 0.88);
  roughnessFactor = mix(roughnessFactor, 0.90, max(rustPatch * 0.85, streak * 0.4));

  // Sun-bleached topside salt film & dark deck grime.
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.74 + vec3(0.018), smoothstep(0.55, 0.85, mid) * max(ln.y, 0.0) * 0.55);
  ${draftBlock}

  // Wet wave-washed waterline & subtle marine algae fouling.
  float wave = (texture2D(uNoise, vec2(vLp.z * 0.08 + uT * 0.04, 0.25)).r - 0.5) * 0.42;
  float wy = vLp.y + wave;
  float wet = 1.0 - smoothstep(0.15, ${wl}, wy);
  float foul = (1.0 - smoothstep(-0.35, 0.42, wy)) * wall;
  diffuseColor.rgb *= 1.0 - 0.32 * wet;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.058, 0.024), foul * 0.72);
  roughnessFactor = mix(roughnessFactor, 0.16, wet * 0.75);

  // Subtle view-space derivative bump for strake seams, rust texture and A-01 hull micro-relief.
  float h = -0.008 * seam - 0.005 * rustPatch + (hd.x - 0.5) * 0.012 * uHullK + (mid - 0.5) * 0.004;
  normal = msBump(normal, -vViewPosition, h);
}`);
  });
  steelCache.set(key, m);
  return m;
}

const nextContCache = new Map<string, THREE.MeshStandardMaterial>();
/** Corrugated, weathered intermodal containers with 3D rib normal bump, corner castings, end doors & reefer grilles. */
function nextContainersMat(): THREE.MeshStandardMaterial {
  const key = drawing.level;
  const cached = nextContCache.get(key);
  if (cached) return cached;
  const m = air(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.14 }), 'container-next', (q) => {
    const s = q as unknown as Shader;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vB; varying vec3 vBn; varying float vId;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = position; vBn = normal; vId = float(gl_InstanceID);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vB; varying vec3 vBn; varying float vId;
vec3 ctBump(vec3 n, vec3 vp, float h) {
  vec3 dx = dFdx(vp), dy = dFdy(vp), r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  if (abs(det) < 1e-14) return n;
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float hId = fract(sin(floor(vId + 0.5) * 91.73) * 43758.5453);
  float hId2 = fract(sin(floor(vId + 0.5) * 37.19 + 1.7) * 29183.31);
  bool isSide = abs(vBn.x) > 0.5;
  bool isTop = abs(vBn.y) > 0.5;
  bool isEnd = abs(vBn.z) > 0.5;

  // Trapezoidal corrugation ribs along sides and roof, plus recessed end-door bars.
  float axis = isSide ? vB.z : isTop ? vB.z : vB.x;
  float freq = isSide ? 4.2 : isTop ? 3.8 : 4.6;
  float fw = fwidth(axis) * freq;
  float fade = 1.0 - smoothstep(0.28, 1.15, fw);
  float wave = abs(fract(axis * freq) - 0.5) * 2.0;
  float ribH = smoothstep(0.22, 0.78, wave) * fade;
  float h = 0.0;

  if (isSide || isTop) {
    diffuseColor.rgb *= 1.0 - 0.30 * ribH;
    h += (ribH - 0.5) * (isSide ? 0.032 : 0.022);
  } else if (isEnd) {
    // End doors with center split & four vertical steel locking bars (or reefer cooling unit on light boxes).
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
    if (lum > 0.58 && vBn.z < -0.5) {
      // Reefer refrigeration unit grille & dark compressor bay.
      float panel = step(abs(vB.x), 0.92) * step(abs(vB.y), 0.96);
      float vent = step(abs(vB.x), 0.78) * step(0.15, vB.y) * step(vB.y, 0.84) * step(0.45, fract(vB.y * 14.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.24, 0.26), panel * 0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.08, 0.09), vent * 0.85);
      h -= panel * 0.018;
    } else {
      float bars = max(smoothstep(0.045, 0.015, abs(abs(vB.x) - 0.34)), smoothstep(0.045, 0.015, abs(abs(vB.x) - 0.76)));
      float split = smoothstep(0.025, 0.008, abs(vB.x));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.60, 0.62), bars * 0.65 * fade);
      diffuseColor.rgb *= 1.0 - 0.45 * split * fade;
      h += bars * 0.016 * fade - split * 0.012 * fade;
    }
  }

  // Steel top/bottom side rails & heavy corner castings at all 8 corners.
  float ey = abs(vB.y) / 1.25;
  float ez = abs(vB.z) / 6.05;
  float ex = abs(vB.x) / 1.19;
  float frame = isSide ? max(ey, ez) : isTop ? max(ex, ez) : max(ex, ey);
  float rail = smoothstep(0.89, 0.955, frame);
  float corner = smoothstep(0.87, 0.94, ey) * smoothstep(0.92, 0.965, ez) * smoothstep(0.76, 0.90, ex);
  diffuseColor.rgb *= 1.0 - 0.38 * rail;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.17, 0.18), corner * 0.75);
  roughnessFactor = mix(roughnessFactor, 0.78, max(rail * 0.5, corner));
  h += rail * 0.012;

  // Stenciled shipping-line brand wordmark & serial code on flanks.
  if (isSide && hId > 0.28 && rail < 0.3) {
    vec2 q = vec2(vB.z * sign(-vBn.x) + (hId - 0.62) * 3.8, vB.y - 0.22);
    float letters = step(abs(q.x), 1.85 + hId2 * 1.1) * step(abs(q.y), 0.36) * step(0.28, fract(q.x * 1.55 + hId * 7.0));
    float stripe = step(abs(vB.y + 0.56), 0.11) * step(0.58, hId2);
    vec3 ink = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) > 0.45 ? vec3(0.12, 0.16, 0.22) : vec3(0.90, 0.91, 0.89);
    diffuseColor.rgb = mix(diffuseColor.rgb, ink, max(letters * 0.82, stripe * 0.55));
  }

  // Weathered roof grime, bottom-rail rust & vertical AO.
  float grime = texture2D(uNoise, vec2(vB.z * 0.22 + hId * 13.0, vB.y * 0.4 + hId2 * 7.0)).g;
  float rust = smoothstep(0.58, 0.82, grime) * (isTop ? 0.55 : smoothstep(-0.3, -1.15, vB.y) * 0.85) * (0.35 + 0.65 * hId2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.10, 0.045), rust * 0.72);
  roughnessFactor = mix(roughnessFactor, 0.90, rust * 0.7);
  diffuseColor.rgb *= 0.76 + 0.24 * smoothstep(-1.22, 0.55, vB.y);
  if (isTop) diffuseColor.rgb *= 0.84 + 0.16 * grime;

  normal = ctBump(normal, -vViewPosition, h);
}`);
  });
  nextContCache.set(key, m);
  return m;
}

/** Builds a hull into `SteelParts` (1 weathered steel draw call) and returns its lines helper. */
function steelHull(sp: SteelParts, s: HullSpec, side: number, bottom: number, deck: number, stripe?: number, dx = 0, n = 34) {
  const H = lines(s), mv = (g: THREE.BufferGeometry[]) => (dx ? g.map((q) => at(q, dx)) : g);
  sp.add(bottom, mv(both(n, 4, H.bottom)), mv(both(n, 1, (u, v) => H.side(u, v * 0.14))));
  sp.add(side, mv(both(n, 6, (u, v) => H.side(u, 0.14 + v * 0.86))));
  if (stripe !== undefined) sp.add(stripe, mv(both(n, 1, (u, v) => H.side(u, 0.74 + v * 0.1, 0.014 + s.beam * 0.001))));
  sp.add(side, mv([surf(8, 4, (a, v) => { const p = H.side(0, v); return [p[0] * (a * 2 - 1), p[1], p[2]]; })]));
  sp.add(deck, mv([surf(n, 4, (u, v) => { const w = H.half(u), x = v * 2 - 1; return [w * x, H.deck(u) - 0.02 + 0.03 * s.beam * 0.3 * (1 - x * x) * Math.min(1, w), H.z(u)]; })]));
  return H;
}

/** Fast catamaran with recessed deck glazing bands, bulwarks, benches, life-raft canisters, radar mast & funnels. */
export function* ferry({ k, R, pick, out, len, beam }: Make): Work<Lamp[]> {
  const enhanced = next() && !light();
  let L: Lamp[] = [];
  const [a, b] = pick<[Finish, Finish]>([F.navy, F.teal], [F.sky, F.gold], [F.navy, F.red]), l = len, w = beam;
  const side = (y0: number, y1: number, z0: number, z1: number, x: number, f: Finish, slant = 0) => k.add(f, both(2, 1, (u, v) => [x, y0 + (y1 - y0) * v, z0 + (z1 - z0) * u + slant * v], true));

  if (enhanced) {
    // Weathered painted marine steel twin hulls + bridging wet-deck fascia in 1 shared PBR draw call.
    const sp = new SteelParts();
    const hSpec: HullSpec = { len: l, beam: w * 0.29, draft: 1.3, deck: 2.75, sheer: 0.55, full: 0.52, flare: 0.93, chine: 0.1, rake: 2.2 };
    for (const s of [1, -1]) {
      const H = steelHull(sp, hSpec, F.white.c, a.c, F.deck.c, a.c, s * w * 0.355, 38);
      // Flared bow spray rail & boot-top anti-fouling stripe.
      yield; sp.add(F.rust.c, both(28, 1, (u, v) => { const p = H.side(u, 0.11 + v * 0.055, 0.018); return [p[0] + s * w * 0.355, p[1], p[2]]; }));
      // Heavy rubber D-fenders with galvanized steel mounting brackets & transom corner guards.
      yield; k.add(F.black, at(box(0.50, 0.28, l * 0.89, 0.10), s * (w * 0.495), 2.55, 0.8));
      yield; k.add(F.black, at(box(0.42, 0.22, 1.8, 0.06), s * (w * 0.42), 2.55, l * 0.485));
      // Stern waterjet transom guard cage.
      yield; k.add(F.steel, at(box(w * 0.22, 0.10, 0.95, 0.02), s * w * 0.355, 1.25, l * 0.51));
      yield; k.add(F.steel, ...[-0.08, 0.08].map((ox) => at(box(0.08, 1.15, 0.08, 0), s * w * 0.355 + ox * w, 1.85, l * 0.51)));
      // Bow hawsepipe & anchor pocket on outer demi-hull bow.
      yield; k.add(F.charcoal, at(cyl(0.24, 0.24, 0.42, 10), s * (w * 0.465), 2.58, -l * 0.40, 0, 0, s * 1.15));
      yield; k.add(F.black, at(box(0.22, 0.58, 0.42, 0.06), s * (w * 0.478), 2.28, -l * 0.40));
    }
    yield; sp.add(F.white.c, at(house(w, 1.0, l * 0.92, 2.8, 0.35), 0, 3.05, 0.6), at(box(w * 0.42, 0.9, l * 0.8, 0.2), 0, 2.1, 0.6));
    yield; out.add(yield* sp.build(marineSteelMat('ferry')));

    // Recessed car-deck & passenger boarding portals with hazard coaming & overhead warm deckhead lights.
    yield; k.add(F.charcoal, ...pair(at(box(0.55, 1.75, 4.4, 0), w * 0.465, 4.35, l * 0.19)));
    yield; k.add(F.yellow, ...pair(at(box(0.18, 0.12, 4.5, 0), w * 0.492, 3.48, l * 0.19)), at(box(w * 0.52, 0.12, 0.45, 0), 0, 3.54, l * 0.465));
    yield; k.add(F.steel, at(box(w * 0.50, 0.14, 1.35, 0.02), 0, 3.56, l * 0.455));
    yield; k.add(F.lit, ...pair(at(box(0.10, 0.06, 3.6, 0), w * 0.458, 5.18, l * 0.19)));
  } else {
    for (const s of [1, -1]) {
      yield; hull(k, { len: l, beam: w * 0.29, draft: 1.3, deck: 2.75, sheer: 0.55, full: 0.52, flare: 0.93, chine: 0.1, rake: 2.2 }, F.white, a, F.deck, a, s * w * 0.355);
      yield; k.add(F.black, at(box(0.48, 0.26, l * 0.88, 0.1), s * (w * 0.495), 2.55, 0.8));
    }
    // Bridging wet-deck & main hull fascia.
    yield; k.add(F.white, at(house(w, 1.0, l * 0.92, 2.8, 0.35), 0, 3.05, 0.6), at(box(w * 0.42, 0.9, l * 0.8, 0.2), 0, 2.1, 0.6));
  }

  // Lower cabin deck: recessed dark glazing band inset behind white overhang fascia & angled structural mullions.
  yield; k.add(F.win, panes(at(house(w * 0.92, 2.20, l * 0.73, 2.55, 0.28), 0, 4.60, 1.8), 1.55, 2.2, 3.5));
  yield; k.add(F.white, at(house(w * 0.99, 0.30, l * 0.81, 1.25, 0.12), 0, 5.78, 1.5), at(house(w * 0.985, 0.22, l * 0.77, 0.8, 0.08), 0, 3.55, 1.7));
  yield; for (const mz of [-l * 0.17, -l * 0.04, l * 0.09, l * 0.22]) k.add(F.white, ...pair(at(box(0.24, 2.18, 0.42, 0), w * 0.47, 4.62, mz, 0.14)));
  if (enhanced) {
    // Recessed window sill shadow lip & dark rubber glazing gaskets between cabin panes.
    yield; k.add(F.charcoal, ...pair(at(box(0.08, 0.10, l * 0.72, 0), w * 0.478, 3.68, 1.8)), ...pair(at(box(0.08, 0.10, l * 0.74, 0), w * 0.478, 5.60, 1.65)));
    yield; k.add(F.lit, ...pair(at(box(0.06, 0.05, l * 0.56, 0), w * 0.455, 5.56, 1.2)));
  }
  yield; side(3.55, 5.62, l * 0.40, l * 0.23, w * 0.482, F.white);
  yield; side(3.0, 5.65, l * 0.20, l * 0.09, w * 0.486, a, -2.4);
  yield; side(3.0, 5.65, l * 0.07, l * 0.045, w * 0.486, b, -2.4);

  // Upper saloon deck: recessed glazing band with crisp cantilevered roof fascia & livery accent slash.
  yield; k.add(F.win, panes(at(house(w * 0.77, 1.98, l * 0.41, 2.35, 0.28), 0, 6.90, -0.4), 1.45, 2.0, 5.92));
  yield; k.add(F.white, at(house(w * 0.87, 0.28, l * 0.51, 1.15, 0.12), 0, 8.02, -0.2));
  yield; for (const mz of [-l * 0.12, l * 0.04]) k.add(F.white, ...pair(at(box(0.20, 1.95, 0.38, 0), w * 0.395, 6.90, mz, 0.15)));
  yield; if (enhanced) k.add(F.charcoal, ...pair(at(box(0.07, 0.09, l * 0.40, 0), w * 0.398, 6.02, -0.4)));
  yield; side(6.0, 7.9, l * 0.16, l * 0.10, w * 0.398, a, -1.6);

  // Wheelhouse with recessed bridge glazing, cantilevered brow visor & wing consoles.
  yield; k.add(F.win, panes(at(house(w * 0.42, 1.52, 4.5, 1.45, 0.24), 0, 8.90, -l * 0.115), 0.95, 1.52, 8.15));
  yield; k.add(F.white, at(house(w * 0.52, 0.24, 5.6, 0.55, 0.1), 0, 9.80, -l * 0.115), ...pair(at(box(0.75, 0.95, 1.2, 0.12), w * 0.25, 8.65, -l * 0.115 - 0.6)));
  yield; k.add(F.black, at(box(w * 0.44, 0.07, 0.55, 0), 0, 9.56, -l * 0.115 - 1.85));
  if (enhanced) {
    // Extended bridge wing docking pods, wing-tip searchlights & roof compass railing.
    yield; k.add(F.white, ...pair(at(box(1.15, 0.18, 1.65, 0.04), w * 0.33, 8.20, -l * 0.115 - 0.5)));
    yield; k.add(F.win, ...pair(at(box(0.85, 0.72, 1.25, 0.04), w * 0.33, 8.75, -l * 0.115 - 0.55)));
    yield; k.add(F.steel, ...pair(at(cyl(0.11, 0.13, 0.26, 8), w * 0.36, 9.35, -l * 0.115 - 0.9, Math.PI / 2)));
    yield; k.add(F.lit, ...pair(at(cyl(0.08, 0.08, 0.04, 8), w * 0.36, 9.35, -l * 0.115 - 1.04, Math.PI / 2)));
  }

  // Open aft sun deck with solid waist-high side bulwarks, railings, framed deck benches & passengers.
  yield; k.add(F.deck, at(box(w * 0.94, 0.06, l * 0.27, 0), 0, 5.95, l * 0.31));
  const e = w * 0.455, z0 = l * 0.19, z1 = l * 0.435;
  yield; k.add(F.white, ...pair(at(box(0.14, 0.56, z1 - z0, 0), e, 6.24, (z0 + z1) / 2)), at(box(w * 0.92, 0.56, 0.14, 0), 0, 6.24, z1));
  yield; railing(k, [[e, 6.45, z0], [e, 6.45, z1], [-e, 6.45, z1], [-e, 6.45, z0]], 0.58, 0.032, 1.6);
  if (enhanced) {
    // Exterior aft companionway stairs connecting main deck to upper sun deck.
    yield; k.add(F.steel, ...pair(at(box(0.85, 0.10, 3.4, 0), w * 0.36, 4.78, l * 0.39, 0.68)));
    yield; k.add(F.steel, ...pair(at(box(0.05, 0.85, 3.4, 0), w * 0.405, 5.18, l * 0.39, 0.68)));
  }
  for (let r = 0; r < 4; r++) for (const s of [1, -1]) {
    const bx = s * w * 0.23, bz = l * 0.24 + r * 1.9;
    yield; k.add(b, at(box(w * 0.28, 0.07, 0.44, 0), bx, 6.40, bz), at(box(w * 0.28, 0.40, 0.06, 0), bx, 6.64, bz + 0.22, -0.14));
    yield; k.add(F.steel, ...[-1, 1].map((u) => at(box(0.06, 0.42, 0.36, 0), bx + u * w * 0.11, 6.18, bz)));
    yield; for (let i = 0; i < 4; i++) if (R() < 0.55) crew(k, R, bx + (i - 1.5) * 0.72, 6.5, bz);
  }
  yield; for (let i = 0; i < 4; i++) crew(k, R, (R() - 0.5) * w * 0.7, 5.98, l * 0.41, Math.PI * (0.8 + R() * 0.4), true);

  // Foredeck bulwarks, railings & mooring bollards.
  const fz = -l * 0.335;
  yield; k.add(F.white, ...pair(at(box(0.14, 0.46, l * 0.14, 0), w * 0.38, 3.76, -l * 0.35)));
  yield; railing(k, [[w * 0.40, 3.55, fz + 2.5], [w * 0.36, 3.55, -l * 0.43], [-w * 0.36, 3.55, -l * 0.43], [-w * 0.40, 3.55, fz + 2.5]], 1.0, 0.035, 1.8);
  yield; k.add(F.black, ...pair(at(cyl(0.11, 0.11, 0.38, 8), w * 0.28, 3.74, -l * 0.40)));
  if (enhanced) {
    // Foredeck twin bitts, anchor windlass drum & deck access hatch.
    yield; k.add(F.black, ...pair(at(cyl(0.10, 0.10, 0.36, 8), w * 0.28, 3.73, -l * 0.375)), at(cyl(0.30, 0.30, 0.85, 10), 0, 3.88, -l * 0.405, 0, 0, Math.PI / 2));
    yield; k.add(F.grey, ...pair(at(box(0.36, 0.08, 0.82, 0), w * 0.28, 3.57, -l * 0.388)), at(box(1.15, 0.22, 1.15, 0.04), 0, 3.66, -l * 0.365));
  }
  yield; crew(k, R, w * 0.2, 3.56, fz - 1.6, 0.2, true); crew(k, R, w * 0.12, 3.56, fz - 1.9, -0.2, true);

  // Sculpted twin funnels with louvered vents, livery stripes & twin exhaust uptakes, plus SOLAS life-raft canisters & lifebuoys.
  yield; k.add(a, ...pair(at(house(1.38, 2.25, 3.35, 0.95, 0.26), w * 0.33, 9.05, l * 0.16)));
  yield; k.add(b, ...pair(at(house(1.42, 0.38, 3.1, 0.5, 0.1), w * 0.33, 9.42, l * 0.165)));
  yield; k.add(F.charcoal, ...pair(at(box(1.42, 0.7, 1.4, 0), w * 0.33, 8.7, l * 0.16)));
  yield; k.add(F.black, ...pair(at(cyl(0.20, 0.24, 0.85, 10), w * 0.33, 10.35, l * 0.14)), ...pair(at(cyl(0.16, 0.19, 0.75, 10), w * 0.33, 10.30, l * 0.20)));
  if (enhanced) {
    // Soot-darkened funnel exhaust crowns & compact SOLAS MOB fast-rescue tender in aft davit cradle.
    yield; k.add(F.charcoal, ...pair(at(box(1.26, 0.16, 2.3, 0.06), w * 0.33, 10.18, l * 0.16)));
    yield; k.add(F.orange, at(limb([[0, 8.55, l * 0.07], [0, 8.55, l * 0.125], [0, 8.55, l * 0.18]], [0.58, 0.72, 0.52], 0.85, 8, 8)));
    yield; k.add(F.steel, ...[-1, 1].map((s) => at(box(0.12, 1.05, 0.16, 0), s * 0.88, 8.45, l * 0.125, 0, 0, s * 0.22)));
  }
  for (const i of [0, 1, 2]) {
    const lz = 1.0 + i * 1.55;
    yield; k.add(F.white, ...pair(at(cyl(0.34, 0.34, 1.2, 12), w * 0.39, 8.52, lz, Math.PI / 2)));
    yield; k.add(F.steel, ...pair(at(box(0.55, 0.38, 0.85, 0), w * 0.39, 8.22, lz)));
    yield; k.add(F.black, ...pair(at(new THREE.TorusGeometry(0.35, 0.03, 5, 12), w * 0.39, 8.52, lz - 0.32)), ...pair(at(new THREE.TorusGeometry(0.35, 0.03, 5, 12), w * 0.39, 8.52, lz + 0.32)));
    yield; k.add(F.orange, ...pair(at(new THREE.TorusGeometry(0.33, 0.075, 6, 14), w * 0.48, 6.62, l * 0.22 + i * 3, 0, Math.PI / 2)));
  }

  // Raked mast with dual radar scanner bars, twin satcom domes & whip antennas.
  yield; k.add(F.white, limb([[0, 9.8, -2.2], [0, 11.7, -1.7], [0, 13.4, -1.5]], [0.32, 0.17, 0.07], 0.8, 8, 8), at(box(2.8, 0.11, 0.24, 0), 0, 11.7, -1.75), at(box(2.1, 0.15, 0.20, 0), 0, 10.75, -2.5), at(box(1.75, 0.12, 0.18, 0), 0, 12.6, -1.6), ...pair(at(new THREE.SphereGeometry(0.32, 12, 8), 0.82, 12.02, -1.7)));
  yield; k.add(F.steel, ...pair(at(cyl(0.02, 0.03, 2.5, 5), 1.25, 12.8, -1.7)));
  L = running(w * 0.29, 8.6, -l * 0.10, [0, 13.6, -1.5], [0, 5.4, l * 0.46], 1.5); lampsOf(k, L, 0.14);
  yield; k.add(F.lit, at(box(w * 0.8, 0.03, 0.05, 0), 0, 5.60, l * 0.42));
  return L;
}

/** Container ship with sculpted forecastle, hawse pipes, strutted bridge wings, varied container bays, funnel & cranes. */
export function* ship({ k, R, pick, out, len, beam }: Make): Work<Lamp[]> {
  const enhanced = next() && !light();
  let L: Lamp[] = [];
  const c = pick<Finish>(F.navy, { c: 0x1c5a3c, r: 0.45 }, F.teal, F.black, { c: 0x1d4d74, r: 0.45 }, { c: 0x8f2f25, r: 0.5 });
  const hSpec: HullSpec = { len, beam, draft: 5, deck: 15, sheer: 3.4, full: 0.8, flare: 0.96, chine: 0.5, rake: 9 };
  const hz = len * 0.245;

  let H: ReturnType<typeof lines>;
  if (enhanced) {
    // Weathered marine steel hull, bulbous bow, boot-top waterline, rust streaks & draft marks in 1 PBR draw call.
    const sp = new SteelParts();
    H = steelHull(sp, hSpec, c.c, F.rust.c, 0x6f3a30, undefined, 0, 60);
    yield; sp.add(F.rust.c, at(limb([[0, -2.6, -len * 0.5 - 1.4], [0, -2.1, -len * 0.44], [0, -1.9, -len * 0.37]], [2.35, 2.75, 2.50], 1, 14, 12)));
    // Crisp white boot-top waterline stripe & sheer coaming rail.
    yield; sp.add(F.white.c, both(56, 1, (u, v) => H.side(0.03 + u * 0.94, 0.135 + v * 0.024, 0.05)));
    yield; sp.add(F.white.c, both(60, 1, (u, v) => H.side(0.02 + u * 0.96, 0.955 + v * 0.024, 0.06)));
    yield; out.add(yield* sp.build(marineSteelMat('ship')));
  } else {
    H = hull(k, hSpec, { ...c, r: 0.5 }, F.rust, { c: 0x6f3a30, r: 0.85 }, undefined, 0, 60);
    yield; k.add(F.rust, at(limb([[0, -2.6, -len * 0.5 - 1.2], [0, -2.2, -len * 0.44], [0, -2, -len * 0.38]], [2.2, 2.65, 2.45], 1, 14, 12)));
    yield; k.add(F.white, both(60, 1, (u, v) => H.side(0.02 + u * 0.96, 0.955 + v * 0.022, 0.06)));
  }

  // Sculpted forecastle wave-breaker shield with windlass winches and hawse-pipe anchors.
  yield; k.add(F.white, ...pair(at(box(beam * 0.32, 3.4, 0.65, 0.1), beam * 0.14, 19.6, -len * 0.43, -0.32, 0.28)));
  yield; k.add(F.grey, ...pair(at(box(2.2, 1.4, 2.6, 0.15), beam * 0.12, 18.8, -len * 0.46)));
  yield; k.add(F.black, ...pair(at(cyl(0.85, 0.85, 1.6, 10), H.side(0.93, 0.65)[0] - 0.15, 12.6, H.z(0.93), 0, 0, 1.2)), ...pair(at(box(0.65, 2.8, 1.9, 0.22), H.side(0.93, 0.58)[0] + 0.12, 11.2, H.z(0.93))));
  if (enhanced) {
    // Stockless bower anchor flukes tucked into hawse pockets, forecastle mooring bitts & poop-deck bollards.
    const ax = H.side(0.93, 0.56)[0] + 0.22, az = H.z(0.93);
    yield; k.add(F.charcoal,
      ...pair(at(box(0.45, 2.1, 0.55, 0.06), ax, 10.6, az + 0.62, 0.18)),
      ...pair(at(box(0.45, 2.1, 0.55, 0.06), ax, 10.6, az - 0.62, -0.18)),
      ...pair(at(box(0.50, 0.72, 2.2, 0.08), ax, 9.65, az)),
    );
    for (const mz of [-len * 0.475, -len * 0.445, len * 0.46, len * 0.48]) {
      const my = mz < 0 ? 18.3 : 15.4, mx = mz < 0 ? beam * 0.22 : beam * 0.36;
      yield; k.add(F.black, ...pair(at(cyl(0.32, 0.32, 1.05, 8), mx, my, mz)));
    }
  }

  // Stacked varied container bays with hatch coamings & steel lashing bridges.
  const g = new THREE.BoxGeometry(2.38, 2.5, 12.1);
  // Muted, weathered maritime fleet palette on `next` (no garish neon), exact existing palette otherwise.
  const pal = enhanced
    ? [0x7e2d26, 0x204769, 0x235943, 0xd4d7d4, 0xb85e24, 0x3b444c, 0x6b4e35, 0xa88b35, 0x296c7d, 0x4c5a64, 0x1e5c3a, 0x8a3a2e]
    : [0x8b2f27, 0x1e4d7a, 0x2a6d52, 0xd8dcdc, 0xd06a24, 0x37424d, 0x7a5a3a, 0xc9a83a, 0x23a0b8, 0xa8326a, 0x1f7a4c];
  const mats: THREE.Matrix4[] = []; let bay = 0;
  for (let z = -len * 0.36; z < len * 0.42; z += 13.4, bay++) {
    if (z > len * 0.2 && z < len * 0.285) continue;
    const t = z < -len * 0.3 ? 4 : z > len * 0.3 ? 5 : 6, across = z < -len * 0.3 ? 11 : 15;
    yield; k.add(F.grey, at(box(across * 2.5, 1.35, 12.4, 0), 0, 15.65, z));
    yield; if (enhanced) k.add(F.charcoal, at(box(across * 2.5 + 0.4, 0.24, 12.6, 0), 0, 16.36, z));
    yield; for (const y of [18, 21.5, 25]) k.add(F.steel, at(box(across * 2.5, 0.24, 0.65, 0), 0, y, z + 6.72));
    yield; for (let q = 0; q <= 5; q++) k.add(F.steel, at(box(0.32, 10.2, 0.52, 0), (q / 5 - 0.5) * across * 2.5, 20.5, z + 6.72));
    for (let x = 0; x < across; x++) {
      const hgt = t - Math.floor(R() * 2.6);
      for (let y = 0; y < hgt; y++) if (y === hgt - 1 || x === 0 || x === across - 1 || R() < 0.12) mats.push(new THREE.Matrix4().makeTranslation((x - (across - 1) / 2) * 2.5, 17.5 + y * 2.62, z));
    }
  }
  const im = new THREE.InstancedMesh(g, enhanced ? nextContainersMat() : containers(), mats.length), col = new THREE.Color();
  mats.forEach((q, i) => { im.setMatrixAt(i, q); im.setColorAt(i, col.set(pick(...pal)).multiplyScalar(enhanced ? 0.80 + R() * 0.28 : 0.82 + R() * 0.32)); });
  im.computeBoundingSphere(); out.add(im);

  // Accommodation block, cantilevered bridge wings with angled support struts, wing conning cabs & roof brow.
  yield; k.add(F.win, panes(at(box(beam * 0.88, 26, 11, 0.3), 0, 29, hz), 2.2, 3.1, 16));
  yield; for (let y = 16; y < 43; y += 3.1) k.add(F.white, at(box(beam * 0.93, 0.36, 12.2, 0.05), 0, y, hz));
  yield; k.add(F.white,
    at(box(beam * 1.14, 1.15, 5.8, 0.2), 0, 42.6, hz - 1.2),
    at(box(beam * 1.14, 0.85, 0.35, 0.06), 0, 43.55, hz - 4.0),
    ...pair(at(box(1.2, 1.2, 5.4, 0.15), beam * 0.55, 43.6, hz - 1.2)),
    ...pair(at(box(0.55, 10.5, 0.55, 0.05), beam * 0.47, 38.4, hz - 1.2, 0, 0, -0.46)),
  );
  yield; k.add(F.win, panes(at(house(beam * 0.74, 2.95, 7.6, 0.95, 0.2), 0, 44.55, hz), 1.7, 2.9, 43.1));
  yield; k.add(F.white, at(box(beam * 0.80, 0.65, 9.0, 0.2), 0, 46.25, hz - 0.3));
  if (enhanced) {
    // Exterior zig-zag steel accommodation stairways, anti-glare bridge brow, compass-deck rails & aft deck floodlights.
    for (let d = 0; d < 7; d++) {
      const sy = 17.6 + d * 3.1, dir = d % 2 === 0 ? 0.58 : -0.58;
      yield; k.add(F.steel, ...pair(at(box(0.72, 0.16, 4.4, 0), beam * 0.472, sy, hz + (d % 2 === 0 ? 0.8 : -0.8), dir)));
    }
    yield; k.add(F.charcoal, at(box(beam * 0.76, 0.22, 1.2, 0), 0, 45.95, hz - 4.35));
    yield; k.add(F.win, ...pair(at(box(0.95, 1.15, 3.8, 0.04), beam * 0.555, 44.45, hz - 1.2)));
    yield; k.add(F.lit, ...[-beam * 0.34, 0, beam * 0.34].map((fx) => at(box(1.4, 0.28, 0.22, 0), fx, 42.1, hz - 5.95)));
    yield; k.add(F.lit, ...[-beam * 0.28, beam * 0.28].map((fx) => at(box(1.4, 0.28, 0.22, 0), fx, 34.8, hz + 5.95)));
  }

  // Sculpted aft funnel with livery stripe, louvered vents, cowl & triple exhaust stacks.
  yield; k.add(c, at(house(9.2, 17.5, 9.4, 1.4, 0.85), 0, 36.2, len * 0.335));
  yield; k.add(F.white, at(box(9.35, 3.2, 9.3, 0.8), 0, 40.8, len * 0.335));
  yield; k.add(F.charcoal, at(box(9.3, 2.4, 5.2, 0.1), 0, 34.0, len * 0.335), at(box(8.4, 0.9, 8.4, 0.4), 0, 45.1, len * 0.335));
  yield; k.add(F.black, ...pair(at(cyl(1.15, 1.35, 5.2, 12), 1.85, 46.5, len * 0.335)), at(cyl(0.75, 0.85, 4.2, 10), 0, 46.1, len * 0.348));
  if (enhanced) {
    // Soot-darkened exhaust crown rim & funnel service ladder rails.
    yield; k.add(F.black, at(box(8.8, 0.35, 8.6, 0.2), 0, 45.55, len * 0.335));
    yield; k.add(F.steel, ...[-0.25, 0.25].map((ox) => at(box(0.08, 16.5, 0.08, 0), ox, 36.4, len * 0.335 + 4.85)));
  }

  // Davit lifeboats & aft provision cranes.
  yield; k.add(F.orange, ...pair(at(limb([[beam * 0.50, 25, hz + 3], [beam * 0.50, 25, hz + 7], [beam * 0.50, 25, hz + 11]], [1.3, 1.5, 1.3], 1, 10, 10))));
  yield; k.add(F.steel, ...pair(at(box(0.5, 4.2, 0.5, 0.05), beam * 0.46, 23.6, hz + 4.5)), ...pair(at(box(0.5, 4.2, 0.5, 0.05), beam * 0.46, 23.6, hz + 9.5)));
  if (enhanced) {
    // Enclosed SOLAS lifeboat white cabin canopies & gravity davit embarkation platforms.
    yield; k.add(F.white, ...pair(at(box(1.55, 0.85, 4.8, 0.18), beam * 0.50, 26.25, hz + 7)));
    yield; k.add(F.steel, ...pair(at(box(2.4, 0.22, 8.8, 0), beam * 0.46, 22.0, hz + 7)));
  }

  // Provision deck crane behind funnel & radar mast + foremast.
  yield; k.add(F.yellow, ...pair(at(cyl(0.75, 0.95, 7.5, 10), beam * 0.36, 20.5, len * 0.39)), ...pair(at(box(0.7, 0.7, 13.5, 0.08), beam * 0.36, 26.8, len * 0.39 + 5.2, 0.42)));
  if (enhanced) {
    // Provision crane operator cabs, hydraulic luffing rams & hoist wire.
    yield; k.add(F.yellow, ...pair(at(box(2.1, 2.2, 2.6, 0.12), beam * 0.36, 24.8, len * 0.39 - 0.3)));
    yield; k.add(F.win, ...pair(at(box(1.85, 0.95, 0.35, 0), beam * 0.36, 25.15, len * 0.39 + 0.95)));
    yield; k.add(F.steel, ...pair(at(cyl(0.18, 0.22, 6.2, 8), beam * 0.36, 25.6, len * 0.39 + 2.5, 0.78)), ...pair(at(cyl(0.06, 0.06, 6.5, 6), beam * 0.36, 26.2, len * 0.39 + 11.0)));
  }
  yield; k.add(F.white,
    at(cyl(0.32, 0.55, 13.5, 8), 0, 52.4, hz - 1),
    at(box(9.6, 0.32, 0.52, 0.05), 0, 54.4, hz - 1),
    at(box(5.4, 0.42, 0.42, 0.1), 0, 50.8, hz - 2),
    at(box(4.2, 0.35, 0.35, 0.08), 0, 57.0, hz - 1),
    ...pair(at(new THREE.SphereGeometry(0.95, 10, 8), 3.6, 48.0, hz - 1.5)),
    at(cyl(0.35, 0.62, 15.5, 8), 0, 25.2, -len * 0.455),
    at(cyl(1.15, 1.0, 1.2, 10), 0, 29.5, -len * 0.455),
  );
  if (enhanced) {
    // Bridge mast whip antennas, diagonal mast stay & foremast crow's-nest rail.
    yield; k.add(F.steel, ...pair(at(cyl(0.04, 0.07, 5.5, 5), 4.4, 57.0, hz - 1)), at(box(0.24, 9.5, 0.24, 0), 0, 50.5, hz + 1.1, -0.38));
    yield; k.add(F.steel, at(new THREE.TorusGeometry(1.22, 0.07, 6, 14), 0, 30.35, -len * 0.455, Math.PI / 2));
  }
  L = [...running(beam * 0.55, 43.4, hz - 1.2, [0, 33.2, -len * 0.455], [0, 17, len * 0.495], 4), { p: [0, 59.2, hz - 1], c: LAMP, face: 0, arc: 112.5, size: 4.6 }];
  yield; lampsOf(k, L, 0.6);
  return L;
}
