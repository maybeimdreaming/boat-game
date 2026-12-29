// What people in the streets wear. A single number selects the fabric, cut and hair, for the bodies in crowd.ts.
// Keep the same number through list reordering, and reuse it only after its owner leaves.
import * as THREE from 'three';

// Mostly what streets are full of, dark and pale and washed out, with a few bright ones among them.
const colours = [0x8e2f22, 0x26282d, 0xc9a35a, 0x25364f, 0x6b3a4c, 0xe6e0d2,
  0x5d6b4b, 0x55565b, 0xb8694a, 0x6f8fb5, 0x2e4a43, 0x9b9792];
export const OUTFITS = colours.length * 5 * 4;
type Model = { look: number };
export class Wardrobe {
  readonly style: THREE.InstancedBufferAttribute;
  private assigned = new WeakMap<Model, number>();
  private taken = new Uint8Array(OUTFITS);
  constructor(capacity: number) {
    if (capacity > OUTFITS) throw new RangeError('Too many walkers for this wardrobe');
    this.style = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  }
  update(people: readonly Model[]) {
    if (people.length > this.style.count) throw new RangeError('Walker pool exceeded');
    this.taken.fill(0);
    for (const p of people) {
      const current = this.assigned.get(p);
      if (current !== undefined) this.taken[current] = 1;
    }
    let changed = false;
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      let id = this.assigned.get(p);
      if (id === undefined) {
        id = Math.floor(p.look * OUTFITS) % OUTFITS;
        // 73 is coprime with 240. Even identical seeds visit every combination.
        while (this.taken[id]) id = (id + 73) % OUTFITS;
        this.taken[id] = 1;
        this.assigned.set(p, id);
      }
      if (this.style.getX(i) !== id) { this.style.setX(i, id); changed = true; }
    }
    if (changed) this.style.needsUpdate = true;
  }
}

const palette = colours.map(hex => {
  const rgb = new THREE.Color(hex).toArray().map(c => c.toFixed(4));
  return 'vec3(' + rgb.join(',') + ')';
});

export const CLOTHES_HEAD = /* glsl */ `
  attribute float aDress; varying vec3 vC, vC2; flat varying vec3 vSkin; flat varying vec4 vCut;
  const vec3 fabrics[12] = vec3[12](${palette.join(',')});`;

/** Dresses a corner before it walks. Haircuts that aren't wanted shrink to a point, so all of them share one draw. Leaves it in `dressed`. */
export const CLOTHES_VERTEX = /* glsl */ `
  float garment = mod(floor(aDress / 12.0), 5.0), haircut = floor(aDress / 60.0), who = aS.x, curve = step(0.5, haircut) * step(haircut, 3.5) * (abs(haircut - 2.0) < 0.5 ? step(0.5, ch(who * 19.0)) : 1.0), girth = 0.95 + 0.13 * ch(who * 23.0);
  vec3 cloth = fabrics[int(mod(aDress, 12.0))], locks = mix(vec3(0.010, 0.007, 0.006), vec3(0.34, 0.19, 0.075), pow(ch(who * 53.0), 2.5)); if (ch(who * 59.0) > 0.86) locks = vec3(0.32, 0.31, 0.30); vec3 dressed = position;
  if (aP.x == 3.0 && aP.z != haircut) dressed = vec3(0.0, 1.6, 0.0);
  // Broader or slighter, wider at the shoulders or at the hips.
  if (aP.x < 2.5) { float hips_ = smoothstep(1.15, 0.92, position.y) * smoothstep(0.45, 0.8, position.y); dressed.xz *= mix(1.0, girth, smoothstep(1.52, 1.38, position.y)); dressed.x *= 1.0 + curve * (0.05 * hips_ - 0.07 * smoothstep(1.2, 1.36, position.y) * smoothstep(1.50, 1.42, position.y)); dressed.z += curve * 0.022 * exp(-pow((position.y - 1.27) / 0.07, 2.0)) * smoothstep(0.02, 0.08, position.z) * step(abs(aP.y), 0.4); }
  if (aP.x == 1.0 && garment > 1.5 && garment < 3.5) dressed.xz *= 1.05;
  // A short sleeve leaves the arm below it bare: the cloth there draws in to the shape of a forearm.
  if (aP.x == 1.0 && garment < 1.5 && abs(aP.y) > 0.5 && position.y < 1.246) { float sd = sign(position.x), ax = 0.198 + 0.016 * smoothstep(1.25, 0.88, position.y); vec2 off = vec2(position.x - sd * ax, position.z - 0.002); float want = mix(0.0265, 0.0405, smoothstep(0.92, 1.13, position.y)) + 0.003 * smoothstep(1.13, 1.22, position.y); dressed.xz = vec2(sd * ax, 0.002) + off * mix(1.0, want / max(length(off), 1e-3), smoothstep(1.246, 1.226, position.y)); }
  float tone = pow(ch(who * 31.0), 1.3); vSkin = mix(vec3(0.60, 0.36, 0.25), vec3(0.075, 0.036, 0.022), tone);
  float legs_ = ch(who * 41.0); vec3 pants = legs_ < 0.42 ? vec3(0.045, 0.068, 0.115) : legs_ < 0.62 ? vec3(0.012, 0.012, 0.014) : legs_ < 0.80 ? vec3(0.26, 0.20, 0.13) : legs_ < 0.92 ? vec3(0.085, 0.087, 0.092) : vec3(0.13, 0.17, 0.22);
  vC = aP.x == 1.0 ? cloth : aP.x == 2.0 ? pants : aP.x == 3.0 ? (haircut == 2.0 && (position.y > 1.655 || position.z > 0.09) ? fabrics[int(mod(aDress * 5.0 + 3.0, 12.0))] * 0.7 : locks) : aP.x == 4.0 ? (ch(who * 67.0) < 0.45 ? vec3(0.62, 0.61, 0.58) : ch(who * 67.0) < 0.8 ? vec3(0.014) : vec3(0.085, 0.045, 0.024)) : aP.x == 5.0 ? vec3(0.01) : vSkin;
  vC2 = vec3(aP.x, garment + (aS.z < -6.5 ? 10.0 : 0.0), aP.y); vCut = vec4(haircut, who, curve, girth);`;

export const CLOTHES_FRAGMENT = /* glsl */ `
  float part_ = floor(vC2.x + 0.5), cut = mod(floor(vC2.y + 0.5), 10.0), px = max(length(fwidth(vB)), 1e-4), gloss = 0.88, skin_ = 0.0, screen_ = 0.0, x_ = abs(vB.x), y = vB.y, z = vB.z; vec3 c = vC; float arm_ = abs(vC2.z);
  #define EDGE(d) clamp(0.5 - (d) / px, 0.0, 1.0)
  if (part_ == 1.0) {
    float around = arm_ > 0.5 ? z : atan(vB.x, z) * 0.15; vec3 inner = ch2(vCut.y * 3.0) < 0.5 ? vec3(0.55, 0.54, 0.50) : vec3(0.03, 0.032, 0.036);
    if (cut < 1.5) { float bare = EDGE(y - 1.235) * step(0.5, arm_); c = mix(c, vSkin, bare); skin_ = bare; c *= 1.0 - 0.3 * EDGE(abs(y - 1.242) - 0.004) * step(0.5, arm_); if (cut > 0.5) { float st = abs(fract(y / 0.056) - 0.5) * 2.0; c = mix(c, mix(vec3(0.58, 0.56, 0.51), c * 0.25, step(0.6, ch2(vCut.y * 5.0))), clamp(0.5 - (st - 0.42) / (px * 36.0), 0.0, 1.0) * (1.0 - bare) * smoothstep(0.03, 0.01, px)); } }
    else if (cut < 3.5) { float open_ = cut < 2.5 ? 0.0 : 0.020 + max(0.0, y - 0.88) * 0.10; if (z > 0.0 && arm_ < 0.4) { c = mix(c, inner, EDGE(x_ - open_)); c = mix(c, vec3(0.12), EDGE(abs(x_ - open_) - 0.004) * 0.7); float pk = EDGE(abs(y - 1.03 - 0.5 * (x_ - 0.12)) - 0.003) * step(0.085, x_) * step(x_, 0.145); c *= 1.0 - 0.5 * pk; } gloss = 0.74; c *= 1.0 - 0.25 * step(y, 0.90); }
    else { vec2 g = vec2(around, y) / 0.066, f = abs(fract(g) - 0.5) * 2.0; float seen = smoothstep(0.030, 0.012, px), plaid = step(0.45, ch2(vCut.y * 7.0)); c *= mix(1.0, 0.70, plaid * (1.0 - seen)) * mix(1.0, 1.0 - 0.28 * (step(0.5, f.x) + step(0.5, f.y)), plaid * seen); if (z > 0.0 && arm_ < 0.4) { c *= 1.0 - 0.35 * EDGE(abs(x_ - 0.016) - 0.0015); float by = (fract(y / 0.085) - 0.5) * 0.085; c = mix(c, vec3(0.5), EDGE(length(vec2(vB.x, by)) - 0.006)); } }
  } else if (part_ == 2.0) { float worn = 0.35 * exp(-pow((y - 0.62) / 0.14, 2.0)) * smoothstep(-0.02, 0.05, z) * step(0.03, vC.b - vC.r); c = mix(c, vec3(0.22, 0.27, 0.34), worn); c *= 1.0 - 0.4 * EDGE(abs(z + 0.004) - 0.0016) * step(0.085, x_); c = mix(c, vec3(0.02, 0.013, 0.009), step(0.962, y)); }
  else if (part_ == 3.0) { gloss = 0.55; vec2 q = vec2(atan(vB.x, -z), y); if (vCut.x != 2.0 || y < 1.655) { float s1 = texture2D(uNoise, vec2(q.x * 5.0, q.y * 1.4)).r; c *= mix(0.95, 0.55 + 0.85 * s1, smoothstep(0.02, 0.004, px)); } }
  else if (part_ == 4.0) { float white = step(y, 0.030) * step(0.3, vC.r); c = mix(c, vec3(0.5), white); c = mix(c, vec3(0.02), step(y, 0.012)); gloss = 0.6; }
  else if (part_ == 5.0) { gloss = 0.15; screen_ = step(z, 0.0318); }
  else if (part_ == 0.0) { skin_ = 1.0; gloss = 0.6; }
  else { // a face, painted on the modelled head
    skin_ = 1.0; gloss = 0.58; vec2 f = vec2(x_, y - 1.615); if (z > 0.02) { float seen = smoothstep(0.012, 0.004, px); vec3 lock_ = vec3(0.02, 0.013, 0.009);
      c *= 1.0 - 0.22 * exp(-(pow((f.x - 0.031) / 0.017, 2.0) + pow((f.y - 0.011) / 0.011, 2.0))); c = mix(c, c * vec3(1.12, 0.80, 0.77), 0.35 * exp(-dot(f - vec2(0.043, -0.026), f - vec2(0.043, -0.026)) / 0.0004));
      vec2 e = f - vec2(0.0312, 0.0085); float lidd = max(e.y - 0.0045 * sqrt(max(0.0, 1.0 - pow(e.x / 0.0135, 2.0))), -e.y - 0.0036 * sqrt(max(0.0, 1.0 - pow(e.x / 0.0135, 2.0)))); lidd = max(lidd, abs(e.x) - 0.0135); float eye = EDGE(lidd); c = mix(c, vec3(0.50, 0.47, 0.44), eye); c = mix(c, vec3(0.035, 0.022, 0.014), eye * EDGE(length(e - vec2(0.0, 0.0006)) - 0.0056)); c = mix(c, vec3(0.012, 0.008, 0.007), EDGE(abs(e.y - 0.0050 * sqrt(max(0.0, 1.0 - pow(e.x / 0.0145, 2.0)))) - 0.0009) * step(abs(e.x), 0.0140) * step(0.0, e.y)); gloss = mix(gloss, 0.12, eye);
      float bx = (f.x - 0.014) / 0.036, by = 0.0262 + 0.0068 * sin(clamp(bx, 0.0, 1.0) * 2.0) - 0.004 * bx * bx; c = mix(c, lock_, 0.75 * EDGE(abs(f.y - by) - mix(0.0034, 0.0012, clamp(bx, 0.0, 1.0)) * mix(1.0, 0.75, vCut.z)) * step(-0.05, bx) * step(bx, 1.0));
      float k = clamp(1.0 - f.x / 0.0238, 0.0, 1.0), lips = EDGE(max(f.y + 0.0606 - 0.0070 * pow(k, 0.62), -0.0606 - 0.0088 * pow(k, 0.55) - f.y)) * step(f.x, 0.0238); c = mix(c, mix(c, vec3(0.40, 0.11, 0.095), 0.45) * 0.88, lips); c *= 1.0 - 0.6 * EDGE(abs(f.y + 0.0606) - 0.0010) * step(f.x, 0.0235); c *= 1.0 - 0.45 * EDGE(length(vec2(f.x - 0.0066, (f.y + 0.0408) * 1.8)) - 0.0032);
      if (vCut.z < 0.5 && ch2(vCut.y * 13.0) < 0.45) c = mix(c, lock_, 0.24 * smoothstep(-0.036, -0.050, f.y + 0.35 * max(0.0, f.x - 0.045)) * (1.0 - lips)); } }
  if (vC2.y > 9.0 && z > 0.0 && (part_ == 2.0 || (part_ == 1.0 && arm_ < 0.4))) { // an apron, with its bib and its strings
    float bib = max(x_ - mix(0.155, 0.095, smoothstep(1.04, 1.12, y)), max(y - 1.30, 0.62 - y)), tie = min(abs(y - 1.06), max(abs(x_ - 0.085 - (1.30 - y) * 0.15), 1.29 - y)); vec3 linen = ch2(vCut.y * 11.0) < 0.5 ? vec3(0.50, 0.47, 0.40) : vec3(0.030, 0.050, 0.075); c = mix(c, linen * 0.8, EDGE(tie - 0.006)); c = mix(c, linen, EDGE(bib)); c *= 1.0 - 0.35 * EDGE(abs(bib) - 0.0025); gloss = 0.92; }
  diffuseColor.rgb = c;`;
