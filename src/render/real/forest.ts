// Draws the new trees. The ones close by are built of bark and leaves, those further off have fewer leaves, and the rest are
// flat pictures that turn to face the camera: two triangles each. One hands over to the next in a screen of dots, not with a jump.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { foliage, portraits, sheetTexture } from './leafart.ts';
import { grow, reach } from './treekit.ts';
import type { Fine } from './treekit.ts';
import { drawing, light } from '../level.ts';
import { next, old } from '../look.ts';
import { SURFACES, sheet } from './surfaces.ts';

/** Where the detail lies: around which point (x, z), and how far out all of it goes. 0 out there while the shore is drawn in the water, where every tree is a picture. */
const uMid = { value: new THREE.Vector4(0, 0, 1, 0) };
/** Metres to which each finer tree is drawn, closest first. */
const RINGS: Record<typeof drawing.level, [Fine, number][]> = { full: [[2, 85], [1, 260]], balanced: [[1, 110]], light: [[0, 75]] };
/** Extended full-detail rings for `?look=next` so detailed 3D crowns reach much further before handing over to billboards. */
const RINGS_FULL_NEXT: [Fine, number][] = [[2, 155], [1, 440]];
const BAND = 0.16, STEP = 10; // the share of a ring in which it hands over, and how far she goes before they are sorted again

const SEE = /* glsl */ `
      // A tree between the camera and the boat on land thins out to a screen of dots, and is gone where it matters most.
      float dots = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (uSee.w > 0.0) { vec3 sa = uSee.xyz - cameraPosition, sv = vWp - cameraPosition; float st = dot(sv, sa) / max(dot(sa, sa), 1.0); if (st < 0.97 && smoothstep(uSee.w * 0.55, uSee.w, length(sv - sa * max(st, 0.0))) <= dots) discard; }`;
const SKIN = /* glsl */ `
vec3 leafColour(vec3 c, float shade, float lum, float young) { return c * shade * 1.55 * (0.20 + 1.25 * lum) * mix(vec3(1.0), vec3(1.42, 1.22, 0.72), young * 0.55); }
vec3 barkColour(float red, float grain) { return mix(mix(vec3(0.085, 0.066, 0.050), vec3(0.30, 0.265, 0.22), grain), mix(vec3(0.060, 0.026, 0.018), vec3(0.27, 0.150, 0.100), grain), red); }`;
/** Leaves and bark don't shine. Without this their edges pick up the bright sky near the sun and turn cream. */
const MATT = '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.35; material.specularColorBlended *= 0.35; material.specularF90 = 0.12;';
/** Sunlight glowing through the leaves. */
const GLOW = 'totalEmissiveRadiance += leaf * diffuseColor.rgb * uSunC * vec3(1.0, 1.0, 0.30) * 0.075 * pow(max(dot(normalize(vWp - cameraPosition), uSun), 0.0), 4.0) * smoothstep(0.0, 0.15, uSun.y);';

/** Bark and leaves. `band`: where the trees made of it come in and go out, in metres; none for trees that are always drawn this way. */
export function leafyMaterial(band: THREE.Vector4 | null = null): THREE.MeshStandardMaterial {
  const real = !old() && !light(), fresh = next(), skin = real ? sheet('bark') : null;
  const m = air(new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.DoubleSide }), 'leafy' + !!band + real + (fresh ? '-next' : ''), (s) => {
    if (skin) Object.assign(s.uniforms, { uBarkC: skin.map, uBarkD: skin.detail, uBarkK: skin.have });
    Object.assign(s.uniforms, { uMid, uLeaf: { value: leaves().tex }, uBand: { value: band } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aL; varying vec4 vL; varying vec2 vT; varying float vFar;${fresh ? ' varying vec2 vH;' : ''} uniform float uT; uniform vec4 uMid;`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vL = aL; vT = uv; vec3 ip = instanceMatrix[3].xyz; vFar = distance(ip.xz, uMid.xy);${fresh ? ' vH = vec2(position.y * length(instanceMatrix[1].xyz), position.y);' : ''}
      { float sway = position.y * position.y, ph = uT * 1.1 + ip.x * 0.05 + ip.z * 0.04; transformed.x += sway * 0.010 * (sin(ph) + 0.5 * sin(ph * 2.3 + position.z * 4.0)); transformed.z += sway * 0.008 * sin(ph * 1.3 + position.x * 3.0);
        float fl = uT * 3.1 + dot(position, vec3(31.0, 23.0, 37.0)) + ip.x; transformed += aL.x * aL.w * 0.0022 * vec3(sin(fl), sin(fl * 1.3 + 1.0), cos(fl * 0.9)); }`);
    const barkRelief = fresh ? '1.15' : '0.9';
    const rootMoss = fresh ? ' float rootAo = mix(0.46, 1.0, smoothstep(0.0, 1.8, vH.x)), moss = (1.0 - smoothstep(0.35, 3.4, vH.x)) * smoothstep(0.36, 0.74, a * 0.55 + b * 0.45) * (0.55 + 0.45 * vL.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.072, 0.024) * vL.y, moss * 0.52) * rootAo;' : '';
    const glowChunk = (sunKExpr: string) => `{ float sunUp = smoothstep(0.0, 0.15, uSun.y); if (leaf > 0.5 && sunUp > 0.0) { vec3 vd = normalize(vWp - cameraPosition), wn = normalize(inverseTransformDirection(normal, viewMatrix)); float back = pow(max(dot(vd, uSun), 0.0), 3.0), sDot = dot(wn, uSun), rim = pow(1.0 - abs(dot(wn, -vd)), 1.6) * smoothstep(-0.25, 0.60, sDot), outer = smoothstep(0.42, 0.92, vL.y) * mix(0.68, 1.15, smoothstep(0.28, 0.90, vH.y)); totalEmissiveRadiance += diffuseColor.rgb * uSunC * (vec3(1.08, 0.98, 0.34) * (0.195 * back) * (0.24 + 0.76 * (${sunKExpr})) + vec3(1.05, 0.93, 0.40) * (0.055 * rim + 0.022 * smoothstep(-0.15, 0.75, sDot)) * outer * (${sunKExpr})) * sunUp; } if (leaf > 0.5) totalEmissiveRadiance += diffuseColor.rgb * (uAmb * (0.46 + 0.50 * (1.0 - ${sunKExpr})) + uSunC * vec3(0.95, 1.0, 0.45) * (0.036 + 0.044 * (1.0 - ${sunKExpr})) * sunUp + uNight * ${band ? 'vec3(0.50, 0.50, 0.56) * 0.13' : 'vec3(0.55, 0.42, 0.28) * 0.17 * exp(-max(vH.x, 0.0) * 0.10)'}); /* light that reaches the shady side through the crown, so that a tree against the sky is never a cut-out */ }`;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vL; varying vec2 vT; varying float vFar;${fresh ? ' varying vec2 vH;' : ''} uniform sampler2D uLeaf; uniform vec4 uSee; uniform vec4 uBand;\n${skin ? 'uniform sampler2D uBarkC, uBarkD; uniform float uBarkK; vec2 rough2 = vec2(0.0);\n' : ''}${SKIN}`).replace('#include <color_fragment>', `#include <color_fragment>${SEE}
      ${band ? 'if (smoothstep(uBand.x, uBand.y, vFar) <= dots && uBand.y > 0.0) discard; if (smoothstep(uBand.z, uBand.w, vFar) > dots) discard;' : ''}
      ${skin ? 'vec2 bk = vec2(vT.x * 4.0, -vWp.y / 0.95), bx = dFdx(bk), by = dFdy(bk);' : ''} float leaf = step(0.5, vL.x); vec3 flatN = normalize(cross(dFdx(vWp), dFdy(vWp))), eye = normalize(cameraPosition - vWp); vec4 pic = texture2D(uLeaf, vT);
      if (leaf > 0.5) { if (pic.a * smoothstep(0.02, 0.22, abs(dot(flatN, eye))) < 0.5) discard; /* a card seen from its edge is only a line */
        float wood = 1.0 - smoothstep(0.35, 0.65, pic.b); diffuseColor.rgb = mix(leafColour(diffuseColor.rgb, vL.y, pic.r, pic.g), vec3(0.10, 0.075, 0.055) * vL.y, wood); }
      else { float a = texture2D(uNoise, vec2(vT.x * 2.0, vWp.y * 0.035)).g, b = texture2D(uNoise, vec2(vT.x + 0.37, vWp.y * 0.012)).r, ridge = smoothstep(0.30, 0.72, a * 0.7 + b * 0.3); diffuseColor.rgb = barkColour(vL.z, ridge) * vL.y * (0.55 + 0.6 * ridge);${skin ? ` // the photograph says where it is cracked, the tree what colour it is
        if (uBarkK > 0.0) { vec3 pic2 = textureGrad(uBarkC, bk, bx, by).rgb / vec3(${SURFACES.bark.mean.join(', ')}); float l = dot(pic2, vec3(0.34)); diffuseColor.rgb = barkColour(vL.z, 0.30 + 0.35 * ridge) * vL.y * 0.95 * mix(vec3(l), pic2, 0.45 * vL.z); rough2 = textureGrad(uBarkD, bk, bx, by).xy * 2.0 - 1.0; }` : ''}${rootMoss} }`)
      // Leaves are lit as part of a round crown, whichever way their card happens to face.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (leaf > 0.5) { normal *= faceDirection; normal = normalize(normal + (vec3(pic.r, pic.g, 0.5) - 0.5) * 0.35); }' + (skin ? `\nelse { vec3 side = normalize(cross(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) + 1e-4); normal = normalize(normal - side * rough2.x * ${barkRelief} - (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * rough2.y * ${barkRelief}); }` : ''))
      .replace('#include <lights_physical_fragment>', MATT);
    if (fresh && !light()) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${glowChunk('sunK')}`);
    else s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', fresh ? glowChunk('1.0') : GLOW);
  }, 5); return m;
}
/** The flat pictures. `wide` is how far each kind's picture reaches. */
function pictureMaterial(pics: THREE.Texture, wide: number[], near: number): THREE.MeshStandardMaterial {
  const fresh = next();
  return air(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'tree-picture' + (fresh ? '-next' : ''), (s) => {
    Object.assign(s.uniforms, { uMid, uPics: { value: pics }, uWide: { value: wide }, uNear: { value: near } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind; varying vec2 vQ; varying vec3 vAt; varying float vFar; varying vec3 vRight; varying vec3 vToward; uniform float uWide[4]; uniform float uNear, uT; uniform vec4 uMid;').replace('#include <begin_vertex>', `
      // The camera seen from the tree, in its own turned and stretched space, picks the picture and which way the card faces.
      vec3 ip = instanceMatrix[3].xyz, d = cameraPosition - ip, c0 = instanceMatrix[0].xyz, c2 = instanceMatrix[2].xyz; vec2 q = normalize(vec2(dot(d, c0) / dot(c0, c0), dot(d, c2) / dot(c2, c2)) + 1e-6);
      vec3 transformed = vec3(q.y * position.x * uWide[int(aKind + 0.5)], position.y, -q.x * position.x * uWide[int(aKind + 0.5)]);
      vQ = vec2(position.x, position.y); vAt = vec3(atan(q.y, q.x) * 1.2732395, aKind, 0.0); vRight = normalize(c0 * q.y - c2 * q.x); vToward = normalize(c0 * q.x + c2 * q.y); vFar = mix(1e5, distance(ip.xz, uMid.xy), uMid.z);
      if (vFar < uNear * ${(1 - BAND).toFixed(2)}) transformed *= 0.0; else { float ph = uT * 1.1 + ip.x * 0.05 + ip.z * 0.04; transformed.x += position.y * position.y * 0.010 * sin(ph); }`);
    const picGlow = (sunKExpr: string) => `{ float sunUp = smoothstep(0.0, 0.15, uSun.y); if (leaf > 0.02 && sunUp > 0.0) { vec3 vd = normalize(vWp - cameraPosition), wn = normalize(inverseTransformDirection(normal, viewMatrix)); float back = pow(max(dot(vd, uSun), 0.0), 3.0), sDot = dot(wn, uSun), rim = pow(1.0 - abs(dot(wn, -vd)), 1.6) * smoothstep(-0.25, 0.60, sDot), outer = smoothstep(0.25, 0.90, vQ.y); totalEmissiveRadiance += leaf * diffuseColor.rgb * uSunC * (vec3(1.08, 0.98, 0.34) * (0.195 * back) * (0.24 + 0.76 * (${sunKExpr})) + vec3(1.05, 0.93, 0.40) * (0.048 * rim + 0.018 * smoothstep(-0.15, 0.75, sDot)) * outer * (${sunKExpr})) * sunUp; } if (leaf > 0.5) totalEmissiveRadiance += diffuseColor.rgb * (uAmb * 0.20 + uSunC * vec3(0.95, 1.0, 0.45) * 0.014 * sunUp); /* light that reaches the shady side through the crown, so that a tree against the sky is never a cut-out */ }`;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vQ; varying vec3 vAt; varying float vFar; varying vec3 vRight; varying vec3 vToward; uniform sampler2D uPics; uniform float uNear; uniform vec4 uSee;\n${SKIN}`).replace('#include <color_fragment>', `#include <color_fragment>${SEE}
      if (smoothstep(uNear * ${(1 - BAND).toFixed(2)}, uNear, vFar) <= dots) discard;
      // Between two of the eight pictures, some pixels take one and some the other.
      float side = mod(floor(vAt.x + fract(dots * 7.0 + 0.31)), 8.0); vec2 cell = vec2(vQ.x * 0.5 + 0.5, (vQ.y + 0.05) / 1.1), k = vec2(0.125, 0.25); vec4 pic = textureGrad(uPics, (clamp(cell, 0.01, 0.99) + vec2(side, floor(vAt.y + 0.5))) * k, dFdx(cell) * k, dFdy(cell) * k);
      if (pic.a < 0.5) discard; float leaf = smoothstep(0.35, 0.65, pic.b); diffuseColor.rgb = mix(barkColour(smoothstep(0.35, 0.7, pic.g), 0.40) * pic.r * 1.25, leafColour(diffuseColor.rgb, 1.0, pic.r * 1.275, pic.g), leaf);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n{ float up = (vQ.y - 0.5) * 1.5; normal = normalize((viewMatrix * vec4(vRight * vQ.x * 0.95 + vec3(0.0, up + 0.25, 0.0) + vToward * sqrt(max(0.06, 1.0 - vQ.x * vQ.x)) * 0.75, 0.0)).xyz + (pic.rgb - 0.5) * 0.25); }')
      .replace('#include <lights_physical_fragment>', MATT);
    if (fresh && !light()) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${picGlow('sunK')}`);
    else s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', fresh ? picGlow('1.0') : GLOW);
  }, 5);
}
/** The foliage, painted once for each size asked for. */
const painted = new Map<number, { art: ReturnType<typeof foliage>; tex: THREE.Texture }>();
const leaves = () => { const n = drawing.level === 'full' ? 512 : light() ? 128 : 256; let p = painted.get(n); if (!p) { const art = foliage(n); painted.set(n, (p = { art, tex: sheetTexture(art, light() ? 1 : 4) })); } return p; };

/** The painted foliage, for whoever draws the shadows of the trees. */
export const leafSheet = () => leaves().tex;

/** A patch of trees, as its owner keeps them: where each stands, its colour, and which of the four kinds it is. */
export interface Stand { x: number; y: number; r: number; at: THREE.InstancedMesh; kinds: Uint8Array }
interface Ring { from: number; to: number; pools: THREE.InstancedMesh[]; n: number[] }
export class Forest {
  readonly group = new THREE.Group(); private rings: Ring[] = []; private stands: Stand[] = []; private card = new THREE.BufferGeometry(); readonly picture: THREE.MeshStandardMaterial; readonly materials: THREE.Material[] = []; private sx = 1e9; private sy = 1e9;
  constructor(warm: boolean) {
    const fullNext = drawing.level === 'full' && next(), L = fullNext ? RINGS_FULL_NEXT : RINGS[drawing.level], best = grow(warm, light() ? 1 : 2), wide = best.map(reach), pics = sheetTexture(portraits(best, leaves().art, fullNext ? 256 : drawing.level === 'full' ? 192 : light() ? 64 : 128, wide), fullNext ? 4 : 2); let from = 0;
    L.forEach(([fine, to]) => { const m = leafyMaterial(new THREE.Vector4(from * (1 - BAND), from, to * (1 - BAND), to)); this.materials.push(m); this.rings.push({ from: from * (1 - BAND) - STEP, to: to + STEP, n: [0, 0, 0, 0], pools: (fine === 2 ? best : grow(warm, fine)).map((g) => this.pool(g, m, fullNext ? 128 : 64)) }); from = to; }); if (light()) best.forEach((g) => g.dispose());
    this.picture = pictureMaterial(pics, wide, from); this.picture.addEventListener('dispose', () => pics.dispose()); this.card.setAttribute('position', new THREE.Float32BufferAttribute([-1, -0.05, 0, 1, -0.05, 0, 1, 1.05, 0, -1, 1.05, 0], 3)); this.card.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); this.card.setIndex([0, 1, 2, 0, 2, 3]); this.picture.side = THREE.DoubleSide;
  }
  private pool(g: THREE.BufferGeometry, m: THREE.Material, n: number) { const im = new THREE.InstancedMesh(g, m, n); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); im.count = 0; im.visible = false; im.frustumCulled = false; im.matrixAutoUpdate = false; this.group.add(im); return im; }
  /** The shape for a patch's far mesh: one card, and the kind of each of its trees. */
  cards(kinds: Uint8Array): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', this.card.attributes.position); g.setAttribute('normal', this.card.attributes.normal); g.setIndex(this.card.index); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 1)); return g; }
  add(s: Stand) { this.stands.push(s); }
  /** Follows the boat. Trees are sorted into rings again every few metres, or at once when `now`, as when one is falling. */
  update(x: number, y: number, now = false) {
    uMid.value.set(x, -y, 1, 0); if (!now && Math.hypot(x - this.sx, y - this.sy) < STEP * 0.8) return; this.sx = x; this.sy = y; const out = this.rings.at(-1)!.to; for (const r of this.rings) r.n.fill(0);
    for (const s of this.stands) { if (Math.hypot(s.x - x, s.y - y) > s.r + out) continue; const M = s.at.instanceMatrix.array as Float32Array, C = s.at.instanceColor!.array as Float32Array;
      for (let i = 0, o = 0; i < s.kinds.length; i++, o += 16) { const dx = M[o + 12] - x, dy = -M[o + 14] - y, d2 = dx * dx + dy * dy; if (d2 > out * out) continue; const d = Math.sqrt(d2), k = s.kinds[i];
        for (const r of this.rings) if (d >= r.from && d <= r.to) { let p = r.pools[k]; const n = r.n[k]++; if (n >= p.instanceMatrix.count) { const q = this.pool(p.geometry, p.material as THREE.Material, p.instanceMatrix.count * 2); (q.instanceMatrix.array as Float32Array).set(p.instanceMatrix.array); (q.instanceColor!.array as Float32Array).set(p.instanceColor!.array); this.group.remove(p); p.dispose(); p = r.pools[k] = q; }
          const A = p.instanceMatrix.array as Float32Array, B = p.instanceColor!.array as Float32Array; for (let e = 0; e < 16; e++) A[n * 16 + e] = M[o + e]; B[n * 3] = C[i * 3]; B[n * 3 + 1] = C[i * 3 + 1]; B[n * 3 + 2] = C[i * 3 + 2]; } } }
    for (const r of this.rings) r.pools.forEach((p, k) => { const n = r.n[k]; p.count = n; p.visible = n > 0; if (!n) return; for (const [a, w] of [[p.instanceMatrix, 16], [p.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * w); a.needsUpdate = true; } });
  }
  /** After something that is close by has been moved. */
  sync() { this.update(uMid.value.x, -uMid.value.y, true); }
  /** In the water's reflection every tree is a flat picture. */
  mirror(on: boolean) { this.group.visible = !on; uMid.value.z = on ? 0 : 1; }
}
