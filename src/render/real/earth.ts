// The ground made of real materials: turf, dry grass, forest floor, soil, rock, sand, gravel and concrete, from photographs.
// Every spot is one or two of them, picked by what grows there, how steep it is and how near the water. Each has the colour that
// the place has from afar, and the photograph only says how that varies. So the closer it is the more there is to see, and there is no line where near ground ends and far ground begins.
import * as THREE from 'three';
import { SURFACES, stack } from './surfaces.ts';
import type { SurfaceName } from './surfaces.ts';
import { next } from '../look.ts';
import { WETSAND_BODY, WETSAND_HEAD, uWetSand } from './wetsand.ts';
import { FOREST_FLOOR_GLSL } from './forest-floor.ts';
import { TURF_GLSL, turfed, uTurf, uTurfAt } from './turf.ts';

/** In the order the shader knows them by. */
export const EARTH = ['lawn', 'dryturf', 'forest', 'soil', 'rock', 'lichen', 'sand', 'gravel', 'concrete'] as const satisfies readonly SurfaceName[];
const N = EARTH.length, list = (f: (n: SurfaceName) => string, kind: string) => `${kind}[${N}](${EARTH.map(f).join(', ')})`;

/** Where the picture from above has a lawn, though a dull one: between houses and streets its green is mixed with their grey. Then what is left of it is that
 * there is far less blue than green. Paving has nearly as much, and in sand and bare earth red comes first. */
const LAWNISH = 'float lawnish(vec3 ph, float more) { float g = max(ph.g, 0.01); return smoothstep(0.17, 0.30, (ph.g - ph.b) / g + more) * smoothstep(0.07, 0.01, (ph.r - ph.g) / g); }';

/** What it needs before main(). */
export const EARTH_HEAD = /* glsl */ `
${LAWNISH}
uniform sampler2D uPhoto, uCover; uniform vec2 uSize; varying vec3 vGn; uniform sampler2DArray uEarthC, uEarthD; uniform float uEarthK;
const float eSize[${N}] = ${list((n) => (1 / SURFACES[n].m[0]).toFixed(4), 'float')};
const vec3 eMean[${N}] = ${list((n) => `vec3(${SURFACES[n].mean.map((v) => v.toFixed(4)).join(', ')})`, 'vec3')};
vec3 eX, eY, eBump, eN; float eVary, eRough, gWet;
// One reading of layer L at p, in metres. Read at two places and mixed where neither is brighter, so the picture never shows as a pattern.
void eTap(int L, vec2 p, vec2 dx, vec2 dy, out vec4 c, out vec2 n) {
#ifdef EARTH_FINE
  float i = floor(eVary), g = fract(eVary); vec2 a = p + sin(vec2(3.0, 7.0) * i), b = p + sin(vec2(3.0, 7.0) * (i + 1.0)); vec4 c1 = textureGrad(uEarthC, vec3(a, L), dx, dy), c2 = textureGrad(uEarthC, vec3(b, L), dx, dy);
  float m = smoothstep(0.2, 0.8, g - 0.5 * dot(c1.rgb - c2.rgb, vec3(1.0))); c = mix(c1, c2, m); n = mix(textureGrad(uEarthD, vec3(a, L), dx, dy).xy, textureGrad(uEarthD, vec3(b, L), dx, dy).xy, m) * 2.0 - 1.0;
#else
  c = textureGrad(uEarthC, vec3(p, L), dx, dy); n = textureGrad(uEarthD, vec3(p, L), dx, dy).xy * 2.0 - 1.0;
#endif
}
// Layer L laid on the ground, or for rock on whichever sides it has, big times larger than life. How bright each spot is against the average, how rough, and which way it leans.
vec4 eLay(int L, float big, out vec3 lean) {
  float s = eSize[L] / big; vec4 c = vec4(0.0), q; vec2 n; lean = vec3(0.0); mat2 R = big > 2.0 ? mat2(0.80, 0.60, -0.60, 0.80) : mat2(1.0);
  if (L == 4 || L == 5) {
    vec3 a = pow(abs(eN), vec3(5.0)); a /= a.x + a.y + a.z; a = max(a - 0.06, 0.0); a /= a.x + a.y + a.z;
    if (a.y > 0.0) { eTap(L, vWp.xz * s, eX.xz * s, eY.xz * s, q, n); c += q * a.y; lean += vec3(n.x, 0.0, n.y) * a.y; }
    if (a.x > 0.0) { eTap(L, vWp.zy * vec2(s, -s), eX.zy * vec2(s, -s), eY.zy * vec2(s, -s), q, n); c += q * a.x; lean += vec3(0.0, -n.y, n.x) * a.x; }
    if (a.z > 0.0) { eTap(L, vWp.xy * vec2(s, -s), eX.xy * vec2(s, -s), eY.xy * vec2(s, -s), q, n); c += q * a.z; lean += vec3(n.x, -n.y, 0.0) * a.z; }
  } else { eTap(L, R * vWp.xz * s, R * eX.xz * s, R * eY.xz * s, c, n); n = n * R; lean = vec3(n.x, 0.0, n.y); }
  return vec4(c.rgb / eMean[L], c.a);
}`;

/** Works out the colour, and leaves the relief in eBump, how rough it is in eRough and how wet in gWet. */
export const EARTH_BODY = /* glsl */ `
      vec2 gp = vec2(vWp.x, -vWp.z), guv = vec2(gp.x / (2.0 * uSize.x) + 0.5, 0.5 - gp.y / (2.0 * uSize.y)); eX = dFdx(vWp); eY = dFdy(vWp); eN = normalize(vGn); eBump = vec3(0.0); eRough = 0.95;
      float gd = length(vWp - cameraPosition), near = exp(-gd / 420.0), mid = exp(-gd / 1500.0), hgt = vWp.y, slope = 1.0 - eN.y;
      vec3 ph = texture2D(uPhoto, guv).rgb; vec4 t1 = texture2D(uNoise, gp / 31.0), t2 = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * gp / 11.3); float n1 = t1.g, n2 = t2.r, n3 = texture2D(uNoise, gp / 260.0).r, n4 = texture2D(uNoise, gp / 90.0).r;
      // Edges between two kinds of ground are ragged, down to the width of a hand.
      float rag = (texture2D(uNoise, mat2(0.6, 0.8, -0.8, 0.6) * gp / 3.7).g - 0.5) * smoothstep(160.0, 40.0, gd) + (n2 - 0.5) * 0.5; eVary = texture2D(uNoise, gp / 23.0 + 0.4).r * 7.0;
      vec4 cv = texture2D(uCover, guv + (vec2(t1.r, n4) - 0.5) * 0.0011); float lum = dot(ph, vec3(0.30, 0.55, 0.15)), sat = (max(ph.r, max(ph.g, ph.b)) - min(ph.r, min(ph.g, ph.b))) / (lum + 0.02), wild = clamp(1.0 - cv.b * 1.25, 0.0, 1.0);
      // Streets and yards. What is green in the picture from above is a lawn; the rest is paved, in slabs and patches of different ages, with joints and parking bays.
      vec3 town = mix(vec3(lum), ph, mix(0.75, 1.25, smoothstep(0.02, 0.12, ph.g - ph.b))) * vec3(0.95, 0.965, 0.90) * mix(0.34, 0.66, smoothstep(0.10, 0.62, lum)); float yard = max(smoothstep(0.004, 0.028, ph.g - max(ph.r, ph.b) + rag * 0.012), lawnish(ph, rag * 0.10));
      if (cv.b > 0.02 && gd < 1800.0) {
        vec2 bq = gp / vec2(23.0, 17.0) + (n4 - 0.5) * 0.35, bc = floor(bq); float age = texture2D(uNoise, (bc + 0.5) * vec2(0.137, 0.271)).a; vec3 lot = mix(vec3(0.075, 0.077, 0.082), vec3(0.205, 0.195, 0.175), smoothstep(0.25, 0.95, age)) * (0.80 + 0.40 * n2) * (0.85 + 0.30 * n1);
        vec2 fw = fwidth(gp), j = abs(fract(gp / 5.8) - 0.5) * 5.8; float joint = max(smoothstep(2.9 - 0.02 - fw.x, 2.9, j.x), smoothstep(2.9 - 0.02 - fw.y, 2.9, j.y)) * smoothstep(0.6, 0.1, max(fw.x, fw.y)); lot *= 1.0 - 0.45 * joint * step(0.45, age);
        vec2 pk = fract(gp / vec2(2.75, 13.0)); float bays = step(slope, 0.012) * step(age, 0.42) * step(0.16, age) * step(0.10, pk.y) * step(pk.y, 0.48) * smoothstep(0.022 + fw.x / 2.75, 0.022, abs(pk.x - 0.5)) * smoothstep(0.5, 0.1, fw.x); lot = mix(lot, vec3(0.52, 0.51, 0.47), bays * 0.7 * (0.5 + n2 * 0.6));
        town = mix(town, lot * mix(vec3(1.0), town / max(dot(town, vec3(0.33)), 0.02), 0.25), 0.30 * mid + 0.55 * near); }
      // What the wild ground is made of. The painted picture knows the golden hills from the green ones, and the salt pans from both.
      float gold = smoothstep(-0.012, 0.055, ph.r - ph.g + (n3 - 0.5) * 0.05 + (n1 - 0.5) * 0.05 + rag * 0.05), salt = smoothstep(0.42, 0.62, ph.b / (ph.r + 0.02)) * smoothstep(0.10, 0.2, lum) * wild * (1.0 - cv.r), wood = smoothstep(0.15, 0.75, cv.r + rag * 0.35) * wild;
      float held = n1 * 0.30 + n2 * 0.22 + n4 * 0.26 + n3 * 0.22 + rag * 0.25, cliff = smoothstep(0.250, 0.305, slope + (0.5 - held) * 0.62), scree = smoothstep(0.12, 0.24, slope + (0.5 - held) * 0.40) * smoothstep(2.0, 6.0, hgt), brush = smoothstep(0.05, 0.16, slope) * smoothstep(0.45, 0.56, n4 * 0.45 + n1 * 0.35 + n2 * 0.2 + rag * 0.25) * smoothstep(3.0, 8.0, hgt) * (1.0 - uLook), bare = smoothstep(0.60, 0.80, n1 * 0.5 + n2 * 0.5 + rag * 0.35);
      // Where the land meets the water: rubble along built and steep shores, sand on gentle natural ones.
      float beach = (1.0 - smoothstep(0.02, 0.07, slope)) * smoothstep(0.25, 0.7, wild), shore = smoothstep(2.1, 1.3, hgt + (n1 - 0.5) * 1.4 + rag * 1.2); if (uLook > 0.5) { float pale = smoothstep(0.40, 0.56, lum + rag * 0.06); shore = max(pale * wild, smoothstep(0.55, 0.15, hgt + (n1 - 0.5) * 0.3)); beach = mix(beach * pale, pale, wild); }
      float dry = (1.0 - shore) * (1.0 - cliff), open = dry * wild * (1.0 - wood) * (1.0 - salt), paved = dry * (1.0 - wild); float w[${N}];
      gold *= 1.0 - brush; w[0] = open * (1.0 - gold) * (1.0 - 0.5 * scree) + paved * yard + dry * wood * smoothstep(0.50, 0.72, n1 * 0.6 + n4 * 0.4 + rag * 0.5) * 0.9; w[1] = open * gold * (1.0 - 0.45 * scree); w[2] = dry * wood; w[3] = open * (0.70 * bare + 0.26 * scree * (1.0 - brush)) + dry * salt; w[4] = cliff * (1.0 - shore); w[5] = shore * (1.0 - beach) * 0.8; w[6] = shore * beach; w[7] = shore * (1.0 - beach) * smoothstep(0.35, 0.65, n2 + rag * 0.6); w[8] = paved * (1.0 - yard);
      // The two that count most here. What the third weighs is taken off both, so that nothing jumps where second and third change places.
      int A = 0, B = 0; float wa = -1.0, wb = -1.0, wc = 0.0; for (int i = 0; i < ${N}; i++) { float v = w[i]; if (v > wa) { wc = wb; wb = wa; B = A; wa = v; A = i; } else if (v > wb) { wc = wb; wb = v; B = i; } else wc = max(wc, v); } wc = max(wc, 0.0); wa = wa - wc + 1e-4; wb = max(wb - wc, 0.0); float share = wa / (wa + wb);
      vec3 seen = ph * vec3(0.92, 0.95, 0.80), T[${N}];
      T[0] = mix(mix(vec3(0.052, 0.088, 0.024), vec3(0.108, 0.150, 0.046), smoothstep(0.3, 0.7, n4 * 0.6 + n1 * 0.4)), seen, 0.35 * (1.0 - wood)); T[1] = mix(mix(vec3(0.185, 0.150, 0.074), vec3(0.310, 0.245, 0.118), smoothstep(0.3, 0.7, n3 * 0.5 + n4 * 0.5)), seen, 0.40); T[0] = mix(T[0], vec3(0.066, 0.078, 0.032), brush * 0.8); T[2] = mix(vec3(0.082, 0.054, 0.033), vec3(0.046, 0.052, 0.024), 0.75 * smoothstep(60.0, 260.0, gd)) * (0.75 + 0.5 * n1); T[3] = mix(vec3(0.175, 0.135, 0.092) * (0.8 + 0.4 * n1), ph, max(0.25, salt * 0.9));
      T[5] = mix(vec3(0.115, 0.105, 0.092), vec3(0.225, 0.205, 0.175), n1); T[6] = mix(mix(vec3(0.40, 0.33, 0.225), vec3(0.50, 0.43, 0.31), n4), mix(vec3(0.60, 0.54, 0.42), vec3(0.70, 0.64, 0.51), n4), uLook); T[7] = vec3(0.20, 0.188, 0.165) * (0.7 + 0.5 * n1); T[8] = town;
      // Rock lies in beds: some hard, that stand out as ledges, some soft and worn back beneath them.
      float face = gp.x + gp.y, bed = (hgt + 9.0 * (texture2D(uNoise, vec2(hgt / 61.0, 0.37)).r - 0.5) + 6.0 * (n4 - 0.5) + 1.2 * (n1 - 0.5) + 0.06 * gp.x + rag * 0.12) / 3.6, bw = fwidth(bed), bf = fract(bed), hard = texture2D(uNoise, vec2(floor(bed) * 0.137 + 0.05, 0.31)).a, hard1 = texture2D(uNoise, vec2((floor(bed) + 1.0) * 0.137 + 0.05, 0.31)).a, sharp = smoothstep(0.55, 0.12, bw); float tone = mix(hard, hard1, smoothstep(1.0 - 0.10 - bw, 1.0, bf)), st = texture2D(uNoise, vec2(face / 70.0, hgt / 11.0)).g;
      // Rain has run down it in gullies, and whole faces of it differ in colour.
      float gully = texture2D(uNoise, vec2(face / 52.0 + 0.10 * (n4 - 0.5), hgt / 240.0)).r;
      T[4] = mix(vec3(0.135, 0.108, 0.080), vec3(0.320, 0.258, 0.180), clamp(mix(0.5, tone, 0.65 * sharp) * 0.6 + st * 0.4, 0.0, 1.0)); T[4] = mix(T[4], vec3(dot(T[4], vec3(0.36))) * vec3(0.98, 1.0, 0.98), smoothstep(0.35, 0.65, n3 * 0.5 + n4 * 0.5) * 0.75) * (0.80 + 0.4 * n1) * (0.74 + 0.42 * smoothstep(0.22, 0.68, gully));
      vec3 ra = vec3(1.0), rb = vec3(1.0), la = vec3(0.0), lb = vec3(0.0); float qa = 0.95, qb = 0.95;
      if (uEarthK > 0.0) { vec3 l; vec4 c; float fine = smoothstep(150.0, 70.0, gd), broad = smoothstep(1500.0, 700.0, gd);
        // The same picture again, larger than life: clumps and hollows that still show from the water, long after the blades have blurred together.
        if (broad > 0.0) { c = eLay(A, 8.7, l); float k = (A == 8 ? 0.25 : A == 4 || A == 5 ? 0.85 : 0.62) * broad; ra *= mix(vec3(1.0), c.rgb, k); la += l * k * (A == 4 || A == 5 ? 1.0 : 0.7);
          if (wb > 0.03) { c = eLay(B, 8.7, l); k = (B == 8 ? 0.25 : B == 4 || B == 5 ? 0.85 : 0.62) * broad; rb *= mix(vec3(1.0), c.rgb, k); lb += l * k * (B == 4 || B == 5 ? 1.0 : 0.7); } }
        if (A == 4 && gd > 40.0) { c = eLay(A, 41.0, l); float k = smoothstep(40.0, 200.0, gd); ra *= mix(vec3(1.0), c.rgb, 0.55 * k); la += l * 0.8 * k; }
        if (fine > 0.0) { c = eLay(A, 1.0, l); ra *= mix(vec3(1.0), c.rgb, fine); la += l * fine; qa = mix(qa, c.a, fine); if (wb > 0.03) { c = eLay(B, 1.0, l); rb *= mix(vec3(1.0), c.rgb, fine); lb += l * fine; qb = mix(qb, c.a, fine); } }
        // Whichever stands taller wins where they meet: pebbles poke out of sand, blades out of soil.
        float ha = dot(ra, vec3(0.33)), hb = dot(rb, vec3(0.33)); share = mix(share, smoothstep(0.36, 0.64, share + (ha - hb) * 0.26 + rag * 0.10), max(fine, broad * 0.8)); }
      vec3 col = mix(T[B] * rb, T[A] * ra, share); eBump = mix(lb, la, share); eRough = mix(qb, qa, share); float rocky = (A == 4 ? share : 0.0) + (B == 4 ? 1.0 - share : 0.0);
      if (rocky > 0.0 && sharp > 0.0) { // the ledges, which come and go along the face
        float k = rocky * sharp * smoothstep(0.35, 0.75, hard) * smoothstep(0.25, 0.48, texture2D(uNoise, vec2((gp.x - gp.y) / 210.0 + floor(bed) * 0.013, (gp.x + gp.y) / 290.0 + floor(bed) * 0.031)).r) * smoothstep(0.10, 0.22, slope), top = smoothstep(0.0, 0.05 + bw, bf) * smoothstep(0.34, 0.24, bf), under = smoothstep(0.55, 0.98, bf); vec3 out1 = normalize(vec3(eN.x, 0.0, eN.z) + 1e-5);
        eBump += k * (top * vec3(0.0, 0.85, 0.0) + (1.0 - top) * (0.55 * out1 - vec3(0.0, 0.45 * under, 0.0))); col *= mix(1.0, (1.0 - 0.46 * under * under) * (1.0 + 0.14 * top), k); }
      col *= 0.92 + 0.16 * n3; gWet = 1.0 - smoothstep(0.05, 0.85, hgt + (n1 - 0.5) * 0.5 + rag * 0.25);
#ifdef EARTH_FINE
      { float sd = shore * (1.0 - smoothstep(60.0, 175.0, gd)); if (sd > 0.0) { // ripples in sand, weed and dried salt on stone
        float phase = dot(gp, vec2(7.8, 13.7)) + 6.0 * t1.r + 1.3 * n1 + 2.0 * n2, crest = sd * beach * (1.0 - smoothstep(0.60, 2.7, length(vec2(length(eX.xz), length(eY.xz))) * 15.8)) * smoothstep(0.35, 0.65, n4 * 0.5 + n2 * 0.5); eBump += vec3(0.495, 0.0, -0.869) * -0.16 * crest * cos(phase); col *= 1.0 + 0.05 * crest * sin(phase);
        float tide = hgt + 0.36 * (t1.r - 0.5) + 0.5 * rag, stone = sd * (1.0 - beach); col = col * mix(vec3(1.0), vec3(0.34, 0.58, 0.28), stone * (1.0 - smoothstep(0.26, 0.75, tide))) + vec3(0.07, 0.068, 0.058) * stone * (1.0 - smoothstep(0.02, 0.22, abs(tide - 0.85))) * n2; gWet = mix(gWet, 1.0 - smoothstep(0.06, 0.75, tide), sd); } }
#endif
      col *= mix(vec3(1.0), vec3(0.42, 0.45, 0.42), gWet); diffuseColor.rgb = max(col, 0.0);`;

/** A card takes 16 pictures in one material, and the map of the lawns would be the 17th. So the ground reckons how a rough surface shines, which three.js looks up in a picture. */
function reckoned(glsl: string): string {
  for (const k of ['lights_physical_pars_fragment', 'lights_fragment_begin'] as const) glsl = glsl.replace(`#include <${k}>`, () => THREE.ShaderChunk[k]);
  return glsl.replace('uniform sampler2D dfgLUT;', 'vec2 shine(vec2 k) { vec4 q = k.x * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); return vec2(-1.04, 1.04) * (min(q.x * q.x, exp2(-9.28 * k.y)) * q.x + q.y) + q.zw; }').replace(/textureLod\( dfgLUT, (vec2\( [^;]*? \)), 0\.0 \)\.rg/g, 'shine($1)');
}
/** The same with the lawns of turf.ts laid over what grows there, and a bed of dark soil along the walls. */
const LAID = EARTH_BODY.replace('      // The two that count most here.', `      vec4 tf = gd < 200.0 ? turfAt(gp) : vec4(9.0, 8.0, 0.0, 0.0); float firm = uLook > 0.5 ? dry : max(dry, (1.0 - cliff) * smoothstep(0.8, 1.15, hgt)), laid = tf.z > 0.0 ? firm * max(smoothstep(0.55, 0.9, tf.z), yard * smoothstep(0.2, 0.45, tf.z)) : 0.0, mulch = laid * smoothstep(0.55, 0.9, tf.z) * smoothstep(0.98, 0.82, tf.y + rag * 0.25); if (laid > 0.0) { for (int i = 0; i < ${N}; i++) w[i] *= 1.0 - laid; w[0] += laid * (1.0 - mulch); w[3] += laid * mulch; }
      // The two that count most here.`).replace('      T[5] = ', `      if (laid > 0.0) { T[0] = mix(T[0], turfColour(n1, n4, seen) * (1.0 + 0.13 * turfStripe(tf.x) * smoothstep(70.0, 20.0, gd)), laid); T[3] = mix(T[3], vec3(0.060, 0.042, 0.030) * (0.7 + 0.6 * n2), mulch); }
      T[5] = `);

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };
/** Turns the ground's shader into this one. The lamps' glow on the streets at night stays as it was. */
export function earth(s: Shader, low: boolean, glow: string, fresh = next()) {
  const e = stack(EARTH); s.uniforms.uEarthC = e.map; s.uniforms.uEarthD = e.detail; s.uniforms.uEarthK = e.have;
  const turf = fresh && turfed(); if (turf) { Object.assign(s.uniforms, { uTurf, uTurfAt }); s.fragmentShader = reckoned(s.fragmentShader); }
  if (fresh) Object.assign(s.uniforms, uWetSand);
  const body = fresh
    ? (turf ? LAID : EARTH_BODY).replace(
        'col *= mix(vec3(1.0), vec3(0.42, 0.45, 0.42), gWet); diffuseColor.rgb = max(col, 0.0);',
        `${WETSAND_BODY}
      ${FOREST_FLOOR_GLSL}
      col *= mix(vec3(1.0), vec3(0.42, 0.45, 0.42), gWet);
      col *= mix(vec3(1.0), vec3(0.76, 0.78, 0.80), wsSand);
      col = mix(col, vec3(0.86, 0.90, 0.93), wsFoam);
      diffuseColor.rgb = max(col, 0.0);`,
      )
    : EARTH_BODY;
  s.fragmentShader = s.fragmentShader.replace('varying vec3 vWp;', `varying vec3 vWp;${low ? '' : '\n#define EARTH_FINE'}${EARTH_HEAD}${fresh ? WETSAND_HEAD : ''}${turf ? TURF_GLSL : ''}`).replace('#include <map_fragment>', body)
    .replace('#include <roughnessmap_fragment>', fresh ? 'float roughnessFactor = mix(mix(eRough, mix(0.38, 0.065, wsSand), gWet), 0.78, wsFoam);' : 'float roughnessFactor = mix(eRough, 0.38, gWet);')
    .replace('#include <normal_fragment_maps>', fresh ? 'normal = normalize(normal + mat3(viewMatrix) * eBump * mix(1.0, mix(0.55, 0.18, wsSand), gWet));' : 'normal = normalize(normal + mat3(viewMatrix) * eBump * mix(1.0, 0.55, gWet));')
    // Blades and pebbles hide each other when seen along the ground, so it doesn't mirror the sky unless it is wet.
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = mix(0.12, 1.0, gWet);')
    .replace('#include <emissivemap_fragment>', glow);
}

/** The same rules for whatever grows here, asked once for each plant: how much of the ground at `p` is green turf, dry grass, woodland and brush, and what colour its grass has. Coarser than the ground's own, and it must be kept in step with it. For vertex shaders. */
export const GROWS = /* glsl */ `
uniform sampler2D uPhoto, uCover, uNoise; uniform vec2 uSize; uniform float uLook;
${LAWNISH}
vec4 grows(vec2 p, float hgt, float slope, out vec3 green, out vec3 straw, out float yard) {
  vec2 u = vec2(p.x / (2.0 * uSize.x) + 0.5, 0.5 - p.y / (2.0 * uSize.y)); vec3 ph = textureLod(uPhoto, u, 0.0).rgb; vec4 t1 = textureLod(uNoise, p / 31.0, 0.0); float n1 = t1.g, n2 = textureLod(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * p / 11.3, 0.0).r, n3 = textureLod(uNoise, p / 260.0, 0.0).r, n4 = textureLod(uNoise, p / 90.0, 0.0).r;
  vec4 cv = textureLod(uCover, u + (vec2(t1.r, n4) - 0.5) * 0.0011, 0.0); float lum = dot(ph, vec3(0.30, 0.55, 0.15)), wild = clamp(1.0 - cv.b * 1.25, 0.0, 1.0), held = n1 * 0.30 + n2 * 0.22 + n4 * 0.26 + n3 * 0.22, cliff = smoothstep(0.235, 0.29, slope + (0.5 - held) * 0.62), wood = smoothstep(0.25, 0.65, cv.r) * wild, brush = smoothstep(0.05, 0.16, slope) * smoothstep(0.45, 0.56, n4 * 0.45 + n1 * 0.35 + n2 * 0.2) * smoothstep(3.0, 8.0, hgt) * (1.0 - uLook);
  float gold = smoothstep(-0.012, 0.055, ph.r - ph.g + (n3 - 0.5) * 0.05 + (n1 - 0.5) * 0.05) * (1.0 - brush), salt = smoothstep(0.42, 0.62, ph.b / (ph.r + 0.02)) * smoothstep(0.10, 0.2, lum) * wild * (1.0 - cv.r), sandy = uLook > 0.5 ? smoothstep(0.38, 0.46, lum) * wild : 0.0, dry = (1.0 - cliff) * (1.0 - smoothstep(0.0, 0.5, salt)) * (1.0 - smoothstep(0.24, 0.33, slope)) * (1.0 - sandy) * smoothstep(uLook > 0.5 ? 0.45 : 2.0, uLook > 0.5 ? 0.7 : 2.6, hgt), open = dry * wild * (1.0 - wood) * (1.0 - 0.8 * smoothstep(0.60, 0.80, (n1 + n2) * 0.5)); vec3 seen = ph * vec3(0.92, 0.95, 0.80);
  yard = dry * (1.0 - wild) * max(smoothstep(0.012, 0.030, ph.g - max(ph.r, ph.b)), lawnish(ph, -0.03));
  green = mix(mix(mix(vec3(0.052, 0.088, 0.024), vec3(0.108, 0.150, 0.046), smoothstep(0.3, 0.7, n4 * 0.6 + n1 * 0.4)), seen, 0.35 * (1.0 - wood)), vec3(0.066, 0.078, 0.032), brush * 0.8); straw = mix(mix(vec3(0.185, 0.150, 0.074), vec3(0.310, 0.245, 0.118), smoothstep(0.3, 0.7, n3 * 0.5 + n4 * 0.5)), seen, 0.40);
  return vec4(open * (1.0 - gold), open * gold, dry * wood, dry * brush * (1.0 - wood));
}`;
