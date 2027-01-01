// One material for every building in a place. Storeys, windows, bays, shops, roofs and lit rooms are worked out from
// position in the shader, so 100,000 buildings cost one program and no textures.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { rooms } from './rooms.ts';
import { FACADE_NEXT_EMISSIVE_GLSL, FACADE_NEXT_WINDOW_GLSL } from './facade-next.ts';
import { SURFACES, stack } from './surfaces.ts';
import type { SurfaceName } from './surfaces.ts';

/** A unit box whose top can fold up into a gable: normals of the two roof halves lean outwards so the shader knows them. */
export function houseGeometry(): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], ix: number[] = [], face = (v: number[][], N: number[]) => { const b = p.length / 3; for (const q of v) { p.push(...q); n.push(...N); } for (let i = 2; i < v.length; i++) ix.push(b, b + i - 1, b + i); }, h = 0.5;
  face([[h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h]], [1, 0, 0]); face([[-h, 0, -h], [-h, 0, h], [-h, 1, h], [-h, 1, -h]], [-1, 0, 0]);
  face([[-h, 0, h], [h, 0, h], [h, 1, h], [0, 1, h], [-h, 1, h]], [0, 0, 1]); face([[h, 0, -h], [-h, 0, -h], [-h, 1, -h], [0, 1, -h], [h, 1, -h]], [0, 0, -1]);
  face([[h, 1, h], [h, 1, -h], [0, 1, -h], [0, 1, h]], [0.1, 1, 0]); face([[0, 1, h], [0, 1, -h], [-h, 1, -h], [-h, 1, h]], [-0.1, 1, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g;
}

const HEAD = /* glsl */ `
  uniform sampler2D uPhoto; uniform vec2 uSize; varying vec3 vB; varying vec4 vFace; varying vec3 vTn;
  float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 landUv(vec2 p) { return vec2(p.x / (2.0 * uSize.x) + 0.5, 0.5 - p.y / (2.0 * uSize.y)); }
  vec3 paint(float k, float look) { if (look > 0.5) return k < 0.36 ? vec3(0.84, 0.83, 0.80) : k < 0.50 ? vec3(0.82, 0.76, 0.62) : k < 0.59 ? vec3(0.82, 0.60, 0.47) : k < 0.67 ? vec3(0.55, 0.74, 0.66) : k < 0.75 ? vec3(0.52, 0.69, 0.78) : k < 0.84 ? vec3(0.83, 0.58, 0.57) : k < 0.92 ? vec3(0.84, 0.72, 0.42) : vec3(0.66, 0.62, 0.58); // white and cream, with art-deco pastels
    // Stucco and clapboard: mostly white and cream, then pastels, then brick
    return k < 0.20 ? vec3(0.80, 0.78, 0.72) : k < 0.36 ? vec3(0.79, 0.72, 0.57) : k < 0.46 ? vec3(0.77, 0.61, 0.34) : k < 0.52 ? vec3(0.42, 0.53, 0.56) : k < 0.59 ? vec3(0.50, 0.58, 0.44) : k < 0.70 ? vec3(0.78, 0.53, 0.40) : k < 0.79 ? vec3(0.74, 0.62, 0.50) : k < 0.88 ? vec3(0.46, 0.21, 0.135) : k < 0.94 ? vec3(0.34, 0.37, 0.40) : vec3(0.60, 0.53, 0.43); }
  vec3 cladding(float k, float look) { if (look > 0.5) return k < 0.46 ? vec3(0.80, 0.79, 0.77) : k < 0.62 ? vec3(0.70, 0.66, 0.58) : k < 0.80 ? vec3(0.30, 0.42, 0.50) : k < 0.92 ? vec3(0.42, 0.52, 0.56) : vec3(0.76, 0.62, 0.52);
    // towers: glass, granite, bronze, white concrete
    return k < 0.20 ? vec3(0.24, 0.30, 0.35) : k < 0.42 ? vec3(0.60, 0.55, 0.46) : k < 0.50 ? vec3(0.34, 0.245, 0.185) : k < 0.70 ? vec3(0.70, 0.68, 0.62) : k < 0.80 ? vec3(0.22, 0.32, 0.33) : k < 0.92 ? vec3(0.54, 0.42, 0.31) : vec3(0.36, 0.37, 0.39); }
`;

/** What a wall is comes to each pixel a hair off, which put some walls between two sets of windows, in speckles. Rounded off it is the same all over. */ const SAME = 'vec4 vI = floor(vFace * 4096.0 + 0.5) / 4096.0;';
/** The light level's fronts: the same colours, storeys and lit rooms, with plain windows and nothing round them. */
const PLAIN = /* glsl */ `#include <color_fragment>
      ${SAME}
      float H = vI.y, id = vI.z, tall = smoothstep(28.0, 60.0, H), lit = 0.0, pane = 0.0; vec3 glow = vec3(0.0);
      if (vB.z > 0.5) { float k = fract(id * 31.7); diffuseColor.rgb = vI.w < -1.3 ? (k < 0.30 ? vec3(0.40, 0.165, 0.09) : k < 0.55 ? vec3(0.17, 0.165, 0.165) : k < 0.75 ? vec3(0.27, 0.215, 0.17) : vec3(0.25, 0.28, 0.26)) : vec3(0.20 + 0.16 * k); }
      else {
        float bx = vB.x, ww = vI.w; if (tall < 0.5 && (ww > 27.0 || ww <= 0.0)) { float sw = 11.0 + 9.0 * fract(id * 7.3), sn = floor(bx / sw); if (ww > 0.0) { sw = ww / floor(ww / sw + 0.5); sn = floor(bx / sw); } bx -= sn * sw; ww = sw; id = fract(id + sn * 0.3779 + 0.013 * sn * sn); }
        float k = fract(id * 3.7), k2 = fract(id * 11.3), curtain = step(0.45, fract(id * 13.0)) * tall, sty = mix(3.2, 3.9, tall), bay = mix(2.4 + 1.2 * k2, 1.7 + 1.6 * k2, tall); if (ww > 0.0) bay = ww / max(1.0, floor(ww / bay));
        vec2 g = vec2(bx / bay, vB.y / sty), f = fract(g), c = floor(g), fw = fwidth(vec2(vB.x / bay, vB.y / sty)) + 1e-4, lo = mix(vec2(0.25, 0.27), vec2(0.06, 0.16), curtain), hi = mix(vec2(0.75, 0.80), vec2(0.94, 0.95), curtain), b = clamp((f - lo) / fw + 0.5, 0.0, 1.0) * clamp((hi - f) / fw + 0.5, 0.0, 1.0);
        float fade = clamp(1.5 - max(fw.x, fw.y) * 1.8, 0.0, 1.0), top = H - vB.y, r = h1(c + floor(id * 900.0)), occ = mix(0.05 + 0.30 * k2, 0.06 + 0.42 * k2, tall); pane = mix((hi.x - lo.x) * (hi.y - lo.y), b.x * b.y, fade) * step(1.1, top);
        vec3 wall = mix(paint(k, uLook), cladding(k, uLook), tall) * 1.06; wall *= 0.88 + 0.12 * step(0.10, f.y); wall *= top < 0.75 ? 1.08 : 1.0; vec3 glass = mix(vec3(0.075, 0.095, 0.115), mix(vec3(0.16, 0.22, 0.26), wall * 0.30, 0.3), curtain) + uAmb * (0.10 + 0.10 * r);
        diffuseColor.rgb = mix(wall, glass, pane) * (0.72 + 0.28 * smoothstep(0.0, 7.0, vB.y)); lit = mix(occ * 0.8, step(1.0 - occ, r), fade); glow = mix(vec3(1.0, 0.60, 0.26), vec3(1.0, 0.82, 0.60), tall) * (0.35 + 0.8 * fract(r * 17.0)); }`;

// Trace the view through the window into a virtual box one bay wide and a storey high.
// Work in metres along the ray so office and shop bays keep their own proportions.
// Reuse the pixel footprint computed outside the branch, including at grazing angles.
const INTERIOR = /* glsl */ `
        float roomLight = 1.0;
        float visibleRoom = (1.0 - smoothstep(55.0, 175.0, pd)) * (1.0 - smoothstep(0.025, 0.12, max(fw.x, fw.y)));
        if (visibleRoom > 0.0 && pane > 0.0 && door < 0.5 && shutter < 0.5) {
          vec2 rayXY = vec2(dot(vv, vTn), vv.y) / vec2(bay, sty);
          float rayZ = max(abs(dot(wn, vv)), 0.001) / (2.7 + 1.8 * hw);
          vec2 edge = mix(f, 1.0 - f, step(vec2(0.0), rayXY));
          vec2 hit = edge / max(abs(rayXY), vec2(0.00001));
          float travel = min(min(hit.x, hit.y), 1.0 / rayZ);
          vec3 insideRoom = vec3(f + rayXY * travel, rayZ * travel);
          float aa = clamp(1.4 * max(fw.x, fw.y), 0.008, 0.12);
          float back = smoothstep(1.0 - aa, 1.0, insideRoom.z);
          float horizontal = 1.0 - smoothstep(0.0, aa, min(insideRoom.y, 1.0 - insideRoom.y));
          float ceiling = horizontal * step(0.5, insideRoom.y);
          float floorCover = horizontal - ceiling;
          float roomShade = (0.83 - 0.47 * floorCover + 0.45 * ceiling + 0.24 * back) * (1.0 - 0.33 * insideRoom.z);
          // A darker framed print on selected back walls, ceiling lights and a counter behind shop glass.
          vec2 art = abs(insideRoom.xy - vec2(0.36 + 0.24 * hw, 0.59)) - vec2(0.17, 0.12);
          roomShade *= 1.0 - 0.64 * back * step(0.4, hw) * (1.0 - smoothstep(-aa, aa, max(art.x, art.y)));
          vec2 lamp = abs(insideRoom.xz - vec2(0.5, 0.4)) - vec2(0.16, 0.08);
          float lightPanel = ceiling * (1.0 - smoothstep(-aa, aa, max(lamp.x, lamp.y)));
          float counter = shop * (1.0 - smoothstep(0.31 - aa, 0.31 + aa, insideRoom.y));
          roomShade = mix(roomShade, 0.24, counter);
          roomLight = mix(1.0, roomShade + 2.1 * lightPanel, visibleRoom);
          gl *= mix(1.0, roomShade * 1.38, visibleRoom);
        }`;

// Measure the footprint before offsetting alternate courses, so row boundaries do not inflate it.
const MASONRY = /* glsl */ `
          float detail = br * (1.0 - smoothstep(0.25, 0.85, max(bw2.x, bw2.y)));
          if (detail > 0.0) {
            vec2 tile = fract(bk) - 0.5;
            vec2 inset = vec2(0.47, 0.43) - abs(tile);
            vec2 cover = clamp(0.5 + inset / max(bw2, vec2(0.001)), 0.0, 1.0);
            float face = cover.x * cover.y;
            float fired = h1(floor(bk) + floor(id * 281.0)) - 0.5;
            vec3 clay = wall * (1.0 + vec3(0.25, 0.36, 0.42) * fired);
            wall = mix(wall, mix(vec3(0.40, 0.36, 0.31), clay, face), detail);
            vec2 bevel = 1.0 - smoothstep(vec2(0.0), vec2(0.038, 0.115) + bw2, inset);
            brickSlope = sign(tile) * bevel * (0.34 * face * detail * (1.0 - outer));
          }`;

/** Photographed walls, close by: render, concrete, and boards. */
const SKINS = ['stucco', 'concrete', 'boardwall'] as const satisfies readonly SurfaceName[];
const means = SKINS.map((n) => { const m = SURFACES[n].mean; return `vec3(${m.map((v) => v.toFixed(3)).join(', ')})`; });
/** The photographs say how the wall varies and which way it is rough. Its colour stays its own. */
const SKIN = /* glsl */ `if (uSkinK > 0.0 && br < 0.5) {
            float sk = exp(-pd / 60.0) * uSkinK; if (sk > 0.02) { float lay = tall > 0.5 ? 1.0 : uLook > 0.5 ? 0.0 : step(0.72, k.y) * 2.0; vec2 su = (vB.xy + vec2(id * 31.0, 0.0)) / (lay < 0.5 ? ${SURFACES.stucco.m[0].toFixed(2)} : lay < 1.5 ? ${SURFACES.concrete.m[0].toFixed(2)} : ${SURFACES.boardwall.m[0].toFixed(2)}) * vec2(1.0, -1.0);
              vec3 sc = texture(uSkinC, vec3(su, lay)).rgb / (lay < 0.5 ? ${means[0]} : lay < 1.5 ? ${means[1]} : ${means[2]}); vec2 sn = texture(uSkinD, vec3(su, lay)).xy * 2.0 - 1.0; wall *= mix(vec3(1.0), clamp(sc, 0.5, 1.6), sk * 0.85); brickSlope += vec2(sn.x, -sn.y) * sk * 0.85; skinR = (0.5 - dot(sc, vec3(0.16))) * 0.3 * sk; }
          }`;
/** Windows sit back in the wall: what is seen through the opening slides behind its edge as she goes by. */
const RECESS = /* glsl */ `{ float full0 = step(1.3, H - vB.y); vec3 v0 = normalize(vWp - cameraPosition), w0 = vec3(vTn.z, 0.0, -vTn.x); float into = max(abs(dot(v0, w0)), 0.10), dep = mix(mix(0.17, 0.30, max(shop, door)), 0.10, curtain) * smoothstep(150.0, 60.0, pd); vec2 fp = f + vec2(dot(v0, vTn), v0.y) / into * dep / vec2(bay, sty); if (dep > 0.0 && all(greaterThan(f, lo)) && all(lessThan(f, hi))) { vec2 a0 = step(fp, lo), a1 = step(hi, fp); reveal = max(max(a0.x, a0.y), max(a1.x, a1.y)) * full0; if (reveal > 0.5) { vec2 over = max(lo - fp, fp - hi) * vec2(bay, sty); revealTop = over.y > over.x ? (a1.y > 0.5 ? -1.0 : 1.0) : 0.0; } f = clamp(fp, lo + 1e-4, hi - 1e-4); } }`;
/** By day a pane shows the street as well as the room: the sky high up, the house across the way lower down. At a slant it shows little else. */
const REFLECTED = /* glsl */ `{ float fc = 1.0 - clamp(abs(dot(wn, vv)), 0.0, 1.0); vec3 rd = normalize(rr); float az = atan(rd.x, rd.z) * 5.0, hill = 0.10 + 0.34 * h1(vec2(floor(az), floor(id * 77.0))), ed = 0.02 + fwidth(rd.y) * 2.0, sk = smoothstep(hill - ed, hill + ed, rd.y); vec3 across = (uAmb * 0.13 + uSunC * 0.010) * mix(vec3(0.95, 0.90, 0.82), vec3(0.72, 0.76, 0.80), h1(vec2(floor(az), 3.0))) * (rd.y < 0.0 ? 0.55 : 1.0);
          mirrored = mix(across, skyBase(normalize(vec3(rd.x, max(rd.y, 0.03), rd.z))) * 0.9, sk) * (0.085 + 0.72 * fc * fc * fc * fc) * (1.0 - mirror) * (1.0 - door) * (1.0 - shutter * 0.5); }`;
/** A painted shop front looks into a furnished shop, and the foot of a tower into its lobby. */
const SHOPPED = /* glsl */ `if (lobby.w > 0.01 && pd < 150.0) {
          float sd = h1(vec2(floor(bx / lobby.z / 2.0), floor(id * 331.0))), ge = max(fw.x * bay, fw.y * sty) + 0.002; vec3 dd = vec3(dot(vv, vTn), vv.y, max(abs(dot(vv, wn)), 0.05)), r = room(lobby.xy, dd, vec3(lobby.z, 4.0, 8.0), sd, step(0.55, sd), ge); r = r / (1.0 + r * 0.38); r = mix(vec3(dot(r, vec3(0.34))), r, 0.62); shopped = lobby.w * smoothstep(150.0, 110.0, pd); inShop = r * (uAmb * 0.15 + uSunC * 0.006) * 1.15 + uNight * r * mix(vec3(1.0, 0.74, 0.46), vec3(1.0, 0.90, 0.74), sd) * 0.44; }
        else if (shop > 0.5 && pane > 0.01 && pd < 130.0) {
          vec3 dd = vec3(dot(vv, vTn), vv.y, max(abs(dot(vv, wn)), 0.05)); float sd = fract(id * 91.7 + 0.13 * floor(c.x / 2.0)), ge = max(fw.x * bay, fw.y * sty) + 0.002; vec2 q = vec2((mod(c.x, 2.0) + f.x) * bay, f.y * sty);
          shopped = pane * smoothstep(130.0, 90.0, pd); vec3 r = room(q, dd, vec3(bay * 2.0, sty * 0.98, 6.0), sd, 1.0, ge); r = r / (1.0 + r * 0.38); vec2 p = q - vec2(0.0, 0.14 * sty) + dd.xy * 0.6 / dd.z; if (p.y > 0.0 && p.x > 0.05 && p.x < bay * 2.0 - 0.05) { r = display(p, sd, fract(sd * 7.0), ge, r); r = mix(vec3(dot(r, vec3(0.34))), r, 0.62); }
          // How it looks from outside by day is mostly shade: the eye has the bright street to compare it with.
          inShop = r * (uAmb * 0.15 + uSunC * 0.006) * 1.15 + uNight * r * mix(vec3(1.0, 0.74, 0.46), vec3(0.95, 0.96, 1.0), step(0.6, fract(sd * 7.0))) * (0.012 + 0.60 * step(0.35, fract(id * 77.0))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.027, 0.034), shopped); }`;
const REVEALED = 'if (reveal > 0.0) { vec3 edge_ = mix(trim, wall, 0.35) * (revealTop < -0.5 ? 0.42 : revealTop > 0.5 ? 0.95 : 0.66) * (0.9 + 0.2 * grime); diffuseColor.rgb = mix(diffuseColor.rgb, edge_, reveal); pane *= 1.0 - reveal; }';

export function facade(uLand: Record<string, THREE.IUniform>, low: boolean): THREE.MeshStandardMaterial {
  const fresh = next(), deep = fresh && !low && !light(), skins = fresh && !light() ? stack(SKINS) : null;
  return air(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 }), 'facade' + low + (fresh ? '-next' : ''), (s) => {
    Object.assign(s.uniforms, uLand); if (skins) Object.assign(s.uniforms, { uSkinC: skins.map, uSkinD: skins.detail, uSkinK: skins.have });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aB; varying vec3 vB; varying vec4 vFace; varying vec3 vTn;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        #ifdef USE_INSTANCING
        if (normal.y > 0.5) objectNormal = normalize(vec3(sign(normal.x) * 2.0 * aB.w / (aB.y + 1.5), 1.0, 0.0));
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        if (position.y > 0.5 && abs(position.x) < 0.1) transformed.y += aB.w / (aB.y + 1.5);
        #endif`)
      .replace('vWp = (modelMatrix * wA).xyz;', `vWp = (modelMatrix * wA).xyz;
      vec4 vI = aB; vB = vec3(0.0, vWp.y - aB.x, 0.0); vTn = vec3(0.0);
      { vec3 no = objectNormal; mat3 im = mat3(1.0);
      #ifdef USE_INSTANCING
      im = mat3(instanceMatrix); no = normalize(im * (objectNormal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]))));
      #endif
      vec2 tg = normalize(vec2(-no.z, no.x) + 1e-5); vTn = vec3(tg.x, 0.0, tg.y); vB.x = dot(vWp.xz, tg); vB.z = no.y; vI.w = 0.0;
      #ifdef USE_INSTANCING
      { bool sx = abs(normal.x) > 0.5; vI.w = sx ? length(im[2]) : length(im[0]); vB.x = ((sx ? position.z : position.x) + 0.5) * vI.w; vTn = normalize(sx ? im[2] : im[0]); if (normal.y > 0.5) vI.w = -1.0 - aB.w; } // walls are measured from the corner, so window rows end cleanly
      #endif
      vFace = floor(vI * 4096.0 + 0.5) / 4096.0; }`);
    if (light()) { s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <color_fragment>', PLAIN).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\ngloss = pane * (0.2 + 0.4 * tall);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uNight * (glow * lit * pane * 1.2 + diffuseColor.rgb * vec3(1.0, 0.56, 0.22) * exp(-vB.y * 0.20) * 0.38);'); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}${deep ? rooms(false) : ''}${skins ? 'uniform mediump sampler2DArray uSkinC, uSkinD; uniform float uSkinK;' : ''}`).replace('#include <color_fragment>', `#include <color_fragment>
      ${skins ? 'float skinR = 0.0, reveal = 0.0, revealTop = 0.0, shopped = 0.0; vec3 mirrored = vec3(0.0), inShop = vec3(0.0); vec4 lobby = vec4(0.0);' : ''}
      ${SAME}
      float H = vI.y, id = vI.z, tall = smoothstep(28.0, 60.0, H), roof = step(0.5, vB.z), low_ = 1.0 - tall; float lit = 0.0, pane = 0.0, bayTilt = 0.0, mirror = 0.0; vec2 brickSlope = vec2(0.0); vec3 glow = vec3(0.0); float pd = length(vWp - cameraPosition), near = exp(-pd / 520.0), quay = step(abs(vI.x - 2.1), 0.01) * low_;
      if (roof > 0.5) {
        vec3 sky = texture2D(uPhoto, landUv(vec2(vWp.x, -vWp.z))).rgb; float slope = step(vI.w, -1.3), g = texture2D(uNoise, vWp.xz / 9.0).g, k = fract(id * 31.7);
        vec3 flat_ = mix(sky * 0.72, vec3(0.20, 0.20, 0.21), 0.35 + tall * 0.3) * (0.80 + 0.4 * g); vec2 rq = vWp.xz / 5.5, rc = floor(rq), rf = abs(fract(rq) - 0.5); float unitt = step(0.80, h1(rc + floor(id * 91.0))) * step(max(rf.x, rf.y), 0.20) * exp(-pd / 900.0); flat_ = mix(flat_, vec3(0.50, 0.51, 0.52), unitt);
        vec3 tile = k < 0.30 ? vec3(0.40, 0.165, 0.09) : k < 0.55 ? vec3(0.17, 0.165, 0.165) : k < 0.75 ? vec3(0.27, 0.215, 0.17) : k < 0.88 ? vec3(0.30, 0.31, 0.30) : vec3(0.20, 0.245, 0.22); tile = mix(tile, vec3(0.33, 0.35, 0.34), quay); tile *= (0.70 + 0.6 * g) * mix(1.0, 0.80 + 0.2 * step(0.18, fract(vWp.y * 3.2)), exp(-pd / 110.0)); diffuseColor.rgb = mix(flat_, tile, slope);
      } else {
        // A long low block is really a row of buildings sharing walls: give each its own colour, windows and floor heights.
        float bx = vB.x, ww = vI.w, row = low_ * (1.0 - quay) * step(27.0, max(ww, step(ww, 0.0) * 40.0)); if (row > 0.5) { float sw = ww > 0.0 ? ww / floor(ww / (9.0 + 9.0 * fract(id * 7.3)) + 0.5) : 11.0 + 10.0 * fract(id * 7.3), sn = floor(bx / sw); bx -= sn * sw; ww = sw; id = fract(id + sn * 0.3779 + 0.013 * sn * sn); }
        vec3 k = vec3(fract(id * 3.7), fract(id * 11.3), fract(id * 23.9)); float curtain = step(0.45, fract(id * 13.0)) * tall, ribbon = step(0.86, fract(id * 17.0)) * low_, slim = step(0.35, fract(id * 29.0)) * low_;
        float sty = mix(2.9 + 0.6 * k.y, 3.9, tall), bay = mix(mix(3.1, 2.0, slim) + 0.9 * k.x + ribbon * 2.2, 1.7 + 1.6 * fract(id * 7.0), tall); bay = mix(bay, 6.5, quay); sty = mix(sty, max(3.4, H / floor(max(1.0, H / 4.6))), quay); if (ww > 0.0) bay = ww / max(1.0, floor(ww / bay));
        vec2 g = vec2(bx / bay, vB.y / sty), f = fract(g), c = floor(g), fw = fwidth(vec2(vB.x / bay, vB.y / sty)); float fade = clamp(1.6 - max(fw.x, fw.y) * 1.9, 0.0, 1.0), shop = step(c.y, 0.5) * step(0.45, k.z) * low_ * step(7.0, H) * (1.0 - quay);
        vec2 lo = mix(mix(vec2(0.24, 0.27), vec2(0.07, 0.34), ribbon), vec2(0.06, 0.16), curtain), hi = mix(mix(vec2(0.76, 0.82), vec2(0.93, 0.80), ribbon), vec2(0.94, 0.95), curtain); lo = mix(lo, vec2(0.07, 0.12), shop); hi = mix(hi, vec2(0.93, 0.76), shop); float door = quay * step(c.y, 0.5) * step(0.4, h1(c + 3.0)); lo = mix(lo, vec2(0.16, 0.0), door); hi = mix(hi, vec2(0.84, 0.80), door); vec2 e = fw * 0.8 + 0.008;
        #define BOX(m) smoothstep(lo.x + m.x - e.x, lo.x + m.x + e.x, f.x) * smoothstep(hi.x - m.x + e.x, hi.x - m.x - e.x, f.x) * smoothstep(lo.y + m.y - e.y, lo.y + m.y + e.y, f.y) * smoothstep(hi.y - m.y + e.y, hi.y - m.y - e.y, f.y)
        ${deep ? RECESS : ''}
        vec2 fr = vec2(0.10 / bay, 0.10 / sty) * (1.0 - curtain * 0.6); vec2 fo = -fr, fi = fr * 0.4; float top = H - vB.y, outer = BOX(fo), full = step(1.2, top); pane = BOX(fi);
        { vec2 m = abs((f - lo) / (hi - lo) - vec2(0.5, 0.62)); float bars = max(smoothstep(0.035 / bay * 3.0, 0.0, m.x - 0.004), smoothstep(0.03, 0.0, m.y - 0.004) * (1.0 - curtain)); pane *= 1.0 - bars * fade * near * (1.0 - shop); }
        // Towers: heavier piers every few bays and louvred plant floors part-way up give them a scale you can read from the water.
        float piers = 0.0, plant = 0.0; if (tall > 0.01) { float pn = 3.0 + floor(fract(id * 61.0) * 4.0), pf = fract(g.x / pn), pw = 0.5 / pn * (1.0 - 0.45 * curtain), pe = fw.x / pn + 0.01; piers = tall * step(0.25, fract(id * 19.0)) * mix(pw, clamp((pw * 0.5 - abs(pf - 0.5)) / pe + 0.5, 0.0, 1.0), clamp(1.5 - pe * 2.0, 0.0, 1.0)); float pt = fract((vB.y / H + 0.02) * (H > 120.0 ? 3.0 : 2.0)); plant = tall * smoothstep(0.022, 0.018, abs(pt - 0.97) + fw.y * 0.002) * step(0.2, vB.y / H); }
        float mean = (hi.x - lo.x) * (hi.y - lo.y); pane = mix(mean, pane, fade) * full * (1.0 - piers) * (1.0 - plant); outer = mix(mean, outer, fade) * full;
        vec3 wall = paint(k.x, uLook); wall = mix(wall, vec3(dot(wall, vec3(0.33))), 0.04 + 0.16 * k.y); wall = mix(wall, cladding(k.x, uLook), tall * 0.94); wall *= 1.0 + 0.28 * piers - 0.45 * plant; wall = mix(wall, mix(vec3(0.74, 0.70, 0.60), vec3(0.52, 0.60, 0.58), step(0.6, k.y)), quay); vec3 trim = mix(vec3(0.84, 0.82, 0.77), wall * 0.52, step(0.70, k.y));
        wall *= mix(vec3(1.06, 1.0, 0.89), vec3(1.0), tall); float grime = texture2D(uNoise, vec2(vB.x / 6.0 + id * 9.0, vB.y / 23.0)).g; wall *= 0.80 + 0.36 * grime; wall *= mix(1.0, 0.80 + 0.2 * smoothstep(0.03, 0.10, abs(fract(vB.y * 3.4) - 0.5)), exp(-pd / 60.0) * step(0.5, k.y) * low_);
        // Bay windows: alternate bays lean out, so their cheeks catch the light differently.
        float bw = (1.0 - uLook) * step(0.42, fract(id * 41.3)) * low_ * (1.0 - shop) * (1.0 - quay) * step(1.0, c.y) * step(0.5, fract(c.x * 0.5 + 0.25)) * step(H, 22.0) * fade; bayTilt = bw * (smoothstep(0.84, 0.88, f.x) - smoothstep(0.16, 0.12, f.x)); wall *= 1.0 - 0.10 * bw * step(0.02, abs(bayTilt)); wall *= 1.0 - 0.30 * low_ * step(1.0, c.y) * (1.0 - step(1.5, c.y)) * bw * smoothstep(0.12, 0.0, f.y);
        // Floor lines, a cornice along the top, and the shadow it throws.
        wall = mix(wall, trim * 0.92, low_ * (step(top, 0.75) * step(-0.15, top) + step(0.6, k.z) * smoothstep(0.05, 0.03, f.y) * 0.7 * fade)); wall *= 1.0 - 0.38 * low_ * smoothstep(0.75, 0.8, top) * smoothstep(1.6, 0.8, top); wall = mix(wall, wall * 0.62, tall * step(top, 2.2)); if (row > 0.5) wall *= 1.0 - 0.45 * smoothstep(0.16 + fw.x * bay, 0.0, min(bx, ww - bx));
        // Glass: a room behind it, some blinds down, and the sky sliding across it.
        float hw = h1(c * 1.3 + floor(id * 530.0)), up = clamp((f.y - lo.y) / (hi.y - lo.y), 0.0, 1.0); vec3 gl = mix(vec3(0.060, 0.075, 0.090), mix(vec3(0.05, 0.085, 0.11), wall * 0.30, 0.45), curtain), blind = mix(vec3(0.50, 0.48, 0.43), vec3(0.62, 0.62, 0.60), hw) * 0.62; float shutter = step(0.52, hw) * step(1.0 - (hw - 0.4) * 1.3, up) * low_ * fade * (1.0 - shop) * (1.0 - quay); gl = mix(gl, blind, shutter); gl = mix(gl, mix(vec3(0.10, 0.20, 0.20), vec3(0.23, 0.10, 0.07), step(0.5, k.z)) * (0.8 + 0.2 * step(0.5, fract(f.y * 7.0))), door);
        vec3 vv = normalize(vWp - cameraPosition), wn = ${fresh ? 'normalize(vec3(vTn.z, 0.0, -vTn.x) + vec3(0.0, 1e-5, 0.0))' : 'normalize(cross(dFdx(vWp), dFdy(vWp)))'}, rr = reflect(vv, wn);
        ${low ? '' : INTERIOR}
        ${skins ? REFLECTED : ''}
        float skyv = smoothstep(-0.05, 0.5, rr.y); gl += (uAmb * 0.16 + uSunC * 0.012) * (0.25 + 0.75 * skyv) * (0.55 + 0.45 * hw) * (1.0 - door * 0.8); gl += uSunC * tall * pow(max(dot(rr, uSun), 0.0), 40.0) * 0.55 * (0.4 + 0.6 * hw); mirror = curtain * tall * pane * step(0.30, fract(id * 37.0)); gl = mix(gl, mix(vec3(0.34, 0.43, 0.48), vec3(0.30, 0.42, 0.42), step(0.5, k.y)) * (0.80 + 0.35 * hw) * mix(0.75, 1.1, smoothstep(0.0, 0.9, vB.y / H)), mirror); gl *= 1.0 - 0.45 * smoothstep(0.80, 1.0, up) * low_ * fade; // reveal shadow
        // Windows sit back in the wall, so the sun throws the edge of the opening across them, and sills stand out and shade the wall below.
        wn *= sign(dot(wn, -vv)); float Ln = dot(uKey, wn), sunny = smoothstep(0.02, 0.15, Ln) * fade * (1.0 - uNight); vec2 so = clamp(vec2(dot(uKey, vTn), uKey.y) / max(Ln, 0.12), -4.0, 4.0) * mix(0.24, 0.14, curtain) / vec2(bay, sty), sq = f + so, ins = smoothstep(lo - e, lo + e, sq) * smoothstep(hi + e, hi - e, sq); gl *= 1.0 - 0.55 * sunny * (1.0 - ins.x * ins.y) * (1.0 - mirror * 0.6);
        float sill = low_ * (1.0 - shop) * (1.0 - quay) * full * smoothstep(lo.x - fr.x * 2.2 - e.x, lo.x - fr.x * 2.2 + e.x, f.x) * smoothstep(hi.x + fr.x * 2.2 + e.x, hi.x + fr.x * 2.2 - e.x, f.x), sd = (lo.y - fr.y - f.y) * sty; wall = mix(wall, trim * 1.08, sill * smoothstep(-0.02, 0.0, sd) * smoothstep(0.14, 0.12, sd) * fade); wall *= 1.0 - 0.42 * sill * sunny * smoothstep(0.12, 0.14, sd) * smoothstep(0.20 + so.y * sty * 0.7, 0.14, sd);
        // Render, brick courses and hairline joints, close enough to see them.
        { float cl = exp(-pd / 85.0) * (1.0 - tall * 0.6), br = step(0.79, k.x) * step(k.x, 0.88) * low_ * (1.0 - uLook); vec2 wp = vB.xy; float gr = texture2D(uNoise, wp * 0.62 + id).g * 0.6 + texture2D(uNoise, wp * 0.17 + id * 3.0).r * 0.4; wall *= 1.0 + (gr - 0.5) * 0.42 * cl; vec2 bk = wp / vec2(0.23, 0.076), bw2 = fwidth(bk);
          bk.x += 0.5 * step(0.5, fract(bk.y * 0.5));
          ${low ? `vec2 bf = fract(bk); float mort = max(step(0.94, bf.x), step(0.86, bf.y)) * clamp(1.4 - max(bw2.x, bw2.y) * 2.0, 0.0, 1.0); wall = mix(wall, vec3(0.50, 0.46, 0.41), mort * br * 0.7);` : MASONRY}
          ${skins ? SKIN : ''}
        }
        vec3 awn = mix(vec3(0.42, 0.10, 0.09), mix(vec3(0.08, 0.24, 0.20), vec3(0.10, 0.17, 0.32), step(0.5, k.y)), step(0.4, k.x)); float aw = shop * step(0.78, f.y) * step(f.y, 0.94) * fade;
        diffuseColor.rgb = mix(mix(wall * (0.90 + 0.10 * smoothstep(0.0, 0.12, f.y)), trim, clamp(outer - pane, 0.0, 1.0) * low_), gl, pane); diffuseColor.rgb = mix(diffuseColor.rgb, awn * (0.8 + 0.2 * step(0.5, fract(vB.x * 1.6))), aw); diffuseColor.rgb *= 0.70 + 0.30 * smoothstep(0.0, 7.0, vB.y);
        // Balconies: a pale slab at every floor, with the flat behind it in shade.
        if (uLook > 0.5) { float bal = smoothstep(16.0, 26.0, H) * step(fract(id * 53.0), 0.78) * full, run = mix(1.0, step(0.16, fract(g.x / 3.0)), step(0.5, fract(id * 5.7))), sl = smoothstep(0.16 + fw.y, 0.16, f.y) * run; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.79, 0.77) * (0.86 + 0.2 * grime), bal * mix(0.16, sl, fade) * 0.92); diffuseColor.rgb *= 1.0 - bal * 0.34 * run * smoothstep(0.62, 0.98, f.y) * fade; }
        ${deep ? REVEALED : ''}
        // Who is home: whole floors go dark, some buildings are busy and some asleep, and every room has its own lamp.
        float floor_ = h1(vec2(c.y, floor(id * 311.0))), r = h1(c + floor(id * 900.0)), occ = clamp(mix(0.20 * (0.25 + 1.5 * fract(id * 57.0)), 0.34 * (0.15 + 1.3 * fract(id * 57.0)) * (0.35 + 1.3 * floor_), tall), 0.0, 0.52), on = step(1.0 - occ, r); on = max(on, tall * step(0.965, floor_)); on = max(on, shop * step(0.35, fract(id * 77.0))); lit = mix(occ * 0.8, on, fade) * (1.0 - door)${low ? '' : ' * roomLight'};
        float tone = h1(c * 1.7 + floor(id * 770.0)); glow = mix(mix(vec3(1.0, 0.50, 0.17), vec3(1.0, 0.72, 0.42), tone), mix(vec3(1.0, 0.76, 0.46), vec3(0.80, 0.91, 1.0), step(0.72, k.z)), tall * 0.85) * (0.30 + 0.95 * tone) * (1.0 - 0.45 * abs(f.x - 0.5) * near);
        ${fresh ? FACADE_NEXT_WINDOW_GLSL : ''}
        ${deep ? SHOPPED : ''}
      }`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec3 tilt = vTn * (bayTilt * 0.95 + brickSlope.x) + vec3(0.0, brickSlope.y, 0.0); if (dot(tilt, tilt) > 0.0) normal = normalize(normal + mat3(viewMatrix) * tilt);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.85, 0.10 + 0.06 * fract(id * 5.0), pane * (1.0 - roof)); if (tall > 0.5 && roof < 0.5) roughnessFactor = mix(0.45, 0.07, pane);' + (skins ? ' roughnessFactor = clamp(roughnessFactor + skinR * (1.0 - pane), 0.04, 1.0);' : '')).replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.72 * mirror;').replace('#include <emissivemap_fragment>', `
      totalEmissiveRadiance += glow * lit * pane * uNight * mix(1.05, 1.5, tall) * (1.0 - roof)${skins ? ' * (1.0 - shopped)' : ''};${skins ? '\n      totalEmissiveRadiance += (1.0 - roof) * (inShop * shopped + mirrored * pane * (1.0 - uNight));' : ''}
      if (uLook > 0.5 && H < 24.0 && H > 7.5) { float nk = fract(id * 47.0), on = step(0.62, fract(id * 71.0)) * exp(-pd / 2600.0); vec3 nc = nk < 0.3 ? vec3(1.0, 0.12, 0.45) : nk < 0.55 ? vec3(0.10, 0.75, 1.0) : nk < 0.75 ? vec3(0.55, 0.20, 1.0) : nk < 0.9 ? vec3(1.0, 0.45, 0.10) : vec3(0.15, 1.0, 0.55); float q = min(abs(H - vB.y - 0.6), abs(H - vB.y - 3.9)); totalEmissiveRadiance += (1.0 - roof) * uNight * on * nc * (1.9 * smoothstep(0.16 + fwidth(vB.y), 0.10, q) + 0.10 * exp(-q * 0.8)); } // neon along the parapets
      totalEmissiveRadiance += (1.0 - roof) * STREETLIT * diffuseColor.rgb * vec3(1.0, 0.56, 0.22) * exp(-vB.y * 0.20) * 0.38;
      if (tall > 0.9 && roof < 0.5) totalEmissiveRadiance += smoothstep(3.5, 0.0, abs(H - vB.y - 3.0)) * uNight * step(0.80, fract(id * 41.0)) * mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.72, 0.42), step(0.5, fract(id * 83.0))) * 1.2;
      ${fresh ? FACADE_NEXT_EMISSIVE_GLSL : ''}`);
  });
}
