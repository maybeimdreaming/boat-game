// What the land is made of: the painted picture of it sets the colour from afar, and close up it gives way to grass, scrub, paving, rock and sand.
import * as THREE from 'three';
import { air } from './atmosphere.ts';
import { light } from '../level.ts';
import { old } from '../look.ts';
import { sole } from '../spare.ts';
import { earth } from './earth.ts';
import type { CityData } from './land.ts';

export const uCover = { value: null as THREE.Texture | null };
/** Built-up cells, grown a little into unclassified ground: the cover map stops short of quays and piers. */
export function builtMap(c: CityData): Uint8Array {
  const W = c.cw, H = c.ch, a = new Uint8Array(W * H), b = new Uint8Array(W * H), v = c.cover;
  for (let r = 0; r < H; r++) {
    const row = r * W;
    for (let q = 0; q < W; q++) if (v[row + q] === 1) {
      const q0 = Math.max(0, q - 3), q1 = Math.min(W - 1, q + 3);
      for (let j = q0; j <= q1; j++) if (v[row + j] === 0 || j === q) a[row + j] = 1;
    }
  }
  for (let r = 0; r < H; r++) {
    const r0 = Math.max(0, r - 3), r1 = Math.min(H - 1, r + 3);
    for (let q = 0; q < W; q++) if (a[r * W + q]) {
      for (let j = r0; j <= r1; j++) { const idx = j * W + q; if (v[idx] === 0 || j === r) b[idx] = 1; }
    }
  }
  return b;
}
/** Land cover as smooth masks: R trees, G grass and scrub, B built-up. */
export function coverTexture(c: CityData, built: Uint8Array): THREE.DataTexture {
  const d = new Uint8Array(c.cw * c.ch * 4); for (let i = 0, o = 0; i < c.cover.length; i++, o += 4) { const v = c.cover[i]; if (v === 2 || v === 6) d[o] = 255; else if (v === 3 || v === 4) d[o + 1] = 255; else if (v === 1) d[o + 2] = 255; else if (v === 5) { d[o + 1] = 150; d[o + 2] = 105; } if (built[i]) d[o + 2] = 255; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, c.cw, c.ch, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return sole(t);
}

/** The light level's ground: the aerial picture, tinted by what grows there, with rock on steep slopes and sand or rubble by the water. */
const PLAIN = /* glsl */ `
      vec2 gp = vec2(vWp.x, -vWp.z), guv = vec2(gp.x / (2.0 * uSize.x) + 0.5, 0.5 - gp.y / (2.0 * uSize.y)); vec3 ph = texture2D(uPhoto, guv).rgb; vec4 cv = texture2D(uCover, guv), t = texture2D(uNoise, gp / 47.0); float lum = dot(ph, vec3(0.30, 0.55, 0.15)), wild = clamp(1.0 - cv.b * 1.25, 0.0, 1.0), slope = 1.0 - normalize(vGn).y, hgt = vWp.y;
      vec3 town = mix(vec3(lum), ph, 0.9) * vec3(0.95, 0.965, 0.90) * mix(0.34, 0.66, smoothstep(0.10, 0.62, lum)), grass = mix(mix(vec3(0.075, 0.105, 0.034), vec3(0.24, 0.19, 0.08), smoothstep(0.35, 0.65, t.r)), mix(vec3(0.062, 0.112, 0.030), vec3(0.125, 0.165, 0.058), t.r), uLook), land = mix(mix(ph * vec3(0.95, 0.95, 0.80), grass, 0.45), vec3(0.040, 0.050, 0.023), cv.r * 0.5);
      vec3 col = mix(town, land, wild) * (0.72 + 0.56 * t.g); col = mix(col, mix(vec3(0.115, 0.095, 0.072), vec3(0.33, 0.265, 0.185), t.b), smoothstep(0.17, 0.36, slope));
      float beach = (1.0 - smoothstep(0.02, 0.07, slope)) * smoothstep(0.25, 0.7, wild), shore = smoothstep(2.6, 1.1, hgt + (t.g - 0.5) * 1.5); if (uLook > 0.5) { float pale = smoothstep(0.40, 0.56, lum); shore = max(pale * wild, smoothstep(0.55, 0.15, hgt)); beach = mix(beach * pale, pale, wild); }
      col = mix(col, mix(vec3(0.18, 0.165, 0.143) * (0.6 + 0.8 * t.b), mix(vec3(0.45, 0.38, 0.27), vec3(0.65, 0.59, 0.46), uLook), beach), shore); diffuseColor.rgb = col * mix(vec3(1.0), vec3(0.42, 0.45, 0.42), smoothstep(0.85, 0.05, hgt));`;

// The same ripple phase drives colour and slope. Fade by the projected period before the crests alias.
const TIDELINE = /* glsl */ `
      float sandSlope = 0.0;
      float shoreDetail = shore * (1.0 - smoothstep(60.0, 175.0, gd));
      float phase = dot(gp, vec2(7.8, 13.7)) + 6.0 * t1.r + 1.3 * n1;
      float footprint = fwidth(phase);
      // Keep gradients valid at the edge of the relief branch and match the mip level of t2.
      vec2 rockDx = dFdx(gp / 7.3), rockDy = dFdy(gp / 7.3);
      if (shoreDetail > 0.0) {
        float crest = shoreDetail * beach * (1.0 - smoothstep(0.60, 2.7, footprint));
        sandSlope = 0.115 * crest * cos(phase);
        col *= 1.0 + 0.075 * crest * sin(phase) + 0.30 * shoreDetail * (t2.a - 0.5);
        // Broken high-water mark on stone, with algae in the cracks and salt drying above.
        float tide = hgt + 0.36 * (t1.r - 0.5) + 0.22 * (n2 - 0.5);
        float exposed = shoreDetail * (1.0 - beach);
        float algae = exposed * (1.0 - smoothstep(0.26, 0.68, tide)) * (0.34 + 0.66 * gap);
        float salt = exposed * (1.0 - smoothstep(0.02, 0.16, abs(tide - 0.66))) * n2;
        col = col * mix(vec3(1.0), vec3(0.38, 0.66, 0.33), algae) + vec3(0.08, 0.078, 0.067) * salt;
        gWet = mix(gWet, 1.0 - smoothstep(0.06, 0.70, tide - gap * 0.12), shoreDetail);
      }`;

/** Lamps light the streets at night. */
const GLOW = `
      { float urb = smoothstep(0.35, 0.9, cv.b) * smoothstep(1.5, 3.0, hgt) * (1.0 - cliff); float pool = smoothstep(0.50, 0.80, n1 * 0.55 + n4 * 0.45); totalEmissiveRadiance += STREETLIT * urb * mix(vec3(1.0, 0.53, 0.20), vec3(1.0, 0.72, 0.42), n3) * (0.018 + 0.17 * pool * smoothstep(0.08, 0.5, lum)); }`;

export function groundMaterial(uLand: Record<string, THREE.IUniform>, low: boolean): THREE.MeshStandardMaterial {
  const real = !light() && !old();
  return air(new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 }), 'ground' + low + real, (s) => {
    Object.assign(s.uniforms, uLand, { uCover });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGn = normal;');
    if (light()) { s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uPhoto, uCover; uniform vec2 uSize; varying vec3 vGn;').replace('#include <map_fragment>', PLAIN).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uNight * cv.b * smoothstep(1.5, 3.0, vWp.y) * vec3(1.0, 0.60, 0.28) * (0.02 + 0.10 * smoothstep(0.45, 0.8, t.r) * lum);'); return; }
    if (real) { earth(s as never, low, GLOW); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uPhoto, uCover; uniform vec2 uSize; varying vec3 vGn; vec2 gRel; float gWet, gRub;').replace('#include <map_fragment>', `
      vec2 gp = vec2(vWp.x, -vWp.z), guv = vec2(gp.x / (2.0 * uSize.x) + 0.5, 0.5 - gp.y / (2.0 * uSize.y)); float gd = length(vWp - cameraPosition), near = exp(-gd / 420.0), mid = exp(-gd / 1500.0), hgt = vWp.y, slope = 1.0 - normalize(vGn).y;
      vec3 ph = texture2D(uPhoto, guv).rgb; vec4 t1 = texture2D(uNoise, gp / 31.0), t2 = texture2D(uNoise, gp / 7.3); float n1 = t1.g, n2 = t2.g, n3 = texture2D(uNoise, gp / 260.0).r, n4 = texture2D(uNoise, gp / 90.0).r;
      vec4 cv = texture2D(uCover, guv + (vec2(t1.r, n4) - 0.5) * 0.0011); float lum = dot(ph, vec3(0.30, 0.55, 0.15)), sat = (max(ph.r, max(ph.g, ph.b)) - min(ph.r, min(ph.g, ph.b))) / (lum + 0.02), wild = clamp(1.0 - cv.b * 1.25, 0.0, 1.0);
      // Paving: the painted ground is pale here, so deepen it, then patch and grain it close by.
      vec3 town = mix(vec3(lum), ph, mix(0.75, 1.25, smoothstep(0.02, 0.12, ph.g - ph.b))) * vec3(0.95, 0.965, 0.90) * mix(0.34, 0.66, smoothstep(0.10, 0.62, lum));
      if (cv.b > 0.02 && gd < 1800.0) { // slabs and patches of different ages, joints, parking bays and oil stains
        vec2 bq = gp / vec2(23.0, 17.0) + (n4 - 0.5) * 0.35, bc = floor(bq); float age = texture2D(uNoise, (bc + 0.5) * vec2(0.137, 0.271)).a; vec3 lot = mix(vec3(0.075, 0.077, 0.082), vec3(0.205, 0.195, 0.175), smoothstep(0.25, 0.95, age)) * (0.70 + 0.60 * n2) * (0.80 + 0.40 * n1);
        vec2 fw = fwidth(gp), j = abs(fract(gp / 5.8) - 0.5) * 5.8; float joint = max(smoothstep(2.9 - 0.10 - fw.x, 2.9, j.x), smoothstep(2.9 - 0.10 - fw.y, 2.9, j.y)) * smoothstep(0.6, 0.1, max(fw.x, fw.y)); lot *= 1.0 - 0.28 * joint * step(0.45, age);
        vec2 pk = fract(gp / vec2(2.75, 13.0)); float bays = step(slope, 0.012) * step(age, 0.42) * step(0.16, age) * step(0.10, pk.y) * step(pk.y, 0.48) * smoothstep(0.022 + fw.x / 2.75, 0.022, abs(pk.x - 0.5)) * smoothstep(0.5, 0.1, fw.x); lot = mix(lot, vec3(0.52, 0.51, 0.47), bays * 0.7);
        town = mix(town, lot * mix(vec3(1.0), town / max(dot(town, vec3(0.33)), 0.02), 0.25), 0.30 * mid + 0.55 * near); }
      // Grass and scrub: green in the hollows, gold on the open slopes, as the headlands are.
      float gold = smoothstep(0.38, 0.62, n3 * 0.55 + n4 * 0.45 + (cv.g - cv.r) * 0.12); vec3 grass = mix(vec3(0.070, 0.105, 0.032), vec3(0.265, 0.205, 0.085), gold); grass = mix(grass, vec3(0.045, 0.068, 0.026), smoothstep(0.52, 0.66, n1 * 0.62 + n4 * 0.38) * 0.85); if (uLook > 0.5) grass = mix(vec3(0.062, 0.112, 0.030), vec3(0.125, 0.165, 0.058), smoothstep(0.35, 0.65, n3 * 0.5 + n4 * 0.5)); grass *= 0.62 + 0.76 * n2;
      float bare = smoothstep(0.17, 0.42, lum) * smoothstep(0.0, 0.25, wild); vec3 land = mix(ph * mix(vec3(1.0), vec3(0.88, 1.0, 0.72), 0.6) * 0.95, grass, clamp(max(bare * 0.80, 0.62 * near + 0.22 * mid), 0.0, 0.92)); land = mix(land, vec3(0.036, 0.046, 0.021) * (0.6 + 0.9 * n2), cv.r * 0.55);
      vec3 col = mix(town, land, wild);
      // Steep ground is never paved: rock with strata showing through scrub.
      float st = texture2D(uNoise, vec2((gp.x + gp.y) / 70.0, hgt / 11.0)).g, st2 = texture2D(uNoise, vec2((gp.x - gp.y) / 19.0, hgt / 4.0)).g; vec3 rock = mix(vec3(0.115, 0.095, 0.072), vec3(0.33, 0.265, 0.185), smoothstep(0.30, 0.72, st * 0.6 + st2 * 0.4)) * (0.62 + 0.7 * n2);
      float steep = smoothstep(0.035, 0.12, slope + (n1 - 0.5) * 0.05) * smoothstep(3.0, 9.0, hgt), cliff = smoothstep(0.17, 0.36, slope + (n4 - 0.5) * 0.16 + (n1 - 0.5) * 0.10); col = mix(col, grass * 0.92, steep * (0.35 + 0.65 * smoothstep(0.30, 0.55, lum)) * 0.9); col = mix(col, rock, cliff);
      // Where the land meets the water: rubble along built and steep shores, sand on gentle natural ones.
      float beach = (1.0 - smoothstep(0.02, 0.07, slope)) * smoothstep(0.25, 0.7, wild), shore = smoothstep(2.6, 1.1, hgt + (n1 - 0.5) * 1.5); if (uLook > 0.5) { float pale = smoothstep(0.40, 0.56, lum); shore = max(pale * wild, smoothstep(0.55, 0.15, hgt + (n1 - 0.5) * 0.3)); beach = mix(beach * pale, pale, wild); } /* the picture knows which shores are beaches */ vec3 sand = mix(mix(vec3(0.40, 0.33, 0.225), vec3(0.50, 0.43, 0.31), n4), mix(vec3(0.60, 0.54, 0.42), vec3(0.70, 0.64, 0.51), n4), uLook) * (0.86 + 0.28 * n2); float gap = smoothstep(0.50, 0.80, t2.b), stone = texture2D(uNoise, floor(gp * 1.3) / 97.0).a; vec3 rubble = mix(vec3(0.115, 0.105, 0.092), vec3(0.245, 0.225, 0.195), mix(0.5, stone * 0.5 + n1 * 0.5, near)) * (0.62 + 0.70 * n2) * (1.0 - 0.55 * gap * near); gRub = shore * (1.0 - beach) * near;
      col = mix(col, mix(rubble, sand, beach), shore); gWet = 1.0 - smoothstep(0.05, 0.85, hgt + (n1 - 0.5) * 0.5);${low ? '' : TIDELINE}
      col *= mix(vec3(1.0), vec3(0.42, 0.45, 0.42), gWet); col *= 0.90 + 0.20 * n3; gRel = vec2(near, (1.0 - beach * shore) * (0.10 + 0.90 * max(cliff, wild))); diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.96, 0.42, gWet);')
      .replace('#include <normal_fragment_maps>', low ? '' : `
      if (gRel.x > 0.02) {
        // Sample each neighbour once. Both height fields already have their centre in t2.
        vec3 b = vec3(-0.495, 0.0, 0.869) * sandSlope;
        if (gRel.y > 0.0 || gRub > 0.02) {
          vec2 r = gp / 7.3;
          vec2 hx = textureGrad(uNoise, r + vec2(0.03, 0.0), rockDx, rockDy).gb - t2.gb;
          vec2 hy = textureGrad(uNoise, r + vec2(0.0, 0.03), rockDx, rockDy).gb - t2.gb;
          vec2 scale = vec2(-3.4 * gRel.x * gRel.y, 0.45 * gRub);
          b += vec3(dot(hx, scale), 0.0, -dot(hy, scale));
        }
        normal = normalize(normal + mat3(viewMatrix) * b);
      }`)
      .replace('#include <emissivemap_fragment>', GLOW);
  });
}
