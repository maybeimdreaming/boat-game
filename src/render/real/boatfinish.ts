// What the remodelled boats (B-02) are finished in. One material does the lot, as before, but every surface now has a grain of
// its own that catches the light: leather, grip, caulked teak, rope, rubber, tread plate. Paint mirrors the waves beside it, and
// each corner of the model knows how much open sky it sees and what colour is thrown back at it, worked out once when she is built.
import * as THREE from 'three';
import { U, byWater } from './atmosphere.ts';
import { Fused, yachtFinish } from './finish.ts';
import { drawing, light } from '../level.ts';

/** Surfaces beyond those in finish.ts. `S.plain` to `S.spare`, teak, hide, solar and gel mean what they do there. */
export const M = { white: 15, rope: 16, rubber: 17, tread: 18, wood: 19, metal: 20, carbon: 21, cloth: 22 } as const;

const HEAD_V = '#include <common>\nattribute vec4 aM; varying vec4 vM; varying vec2 vT; varying vec3 vB, vBn; flat varying float vKd;';
const HEAD_F = `#include <common>
varying vec4 vM; varying vec2 vT; varying vec3 vB, vBn; flat varying float vKd; uniform vec3 uGlow[7], uHor, uAmb; uniform float uNight; uniform sampler2D uTeak; uniform mat3 normalMatrix;
float seen(float pitch, float px) { return 1.0 - smoothstep(0.22, 0.60, px / pitch); }`;
// `hgt` is how far the surface stands out, in metres; it bends the light further down.
const BODY = /* glsl */ `#include <metalnessmap_fragment>
  roughnessFactor = vM.x; metalnessFactor = vM.y; float shut = clamp(vM.w, 0.0, 1.0), open = 1.0 - shut; int kind = int(vKd);
  float hgt = 0.0, px = max(length(dFdx(vB)), length(dFdy(vB))); vec3 an = abs(vBn);
  vec2 lie = an.y > 0.68 ? vB.xz : vec2(vB.z + vB.x, vB.y); vec4 big = texture2D(uNoise, lie * 0.31), fine = texture2D(uNoise, lie * 3.7);
  if (kind > 0 && kind < 7) totalEmissiveRadiance += uGlow[kind];
  else if (kind == 8) {
    vec4 plank = texture2D(uTeak, vT); float worn = big.r * 0.65 + fine.r * 0.35, l = dot(plank.rgb, vec3(0.3, 0.5, 0.2)), seam = smoothstep(0.76, 0.82, plank.a);
    vec3 silver = l * vec3(1.13, 1.0, 0.84); diffuseColor.rgb = mix(plank.rgb, silver * 1.12, (0.26 + 0.34 * worn) * (1.0 - seam)) * vColor.rgb;
    diffuseColor.rgb *= 1.0 - 0.30 * shut * (0.4 + fine.r); roughnessFactor = mix(plank.a, 0.62, 0.4) + 0.12 * worn; hgt = -0.0011 * seam * seen(0.007, px) + (l - 0.2) * 0.0010 * seen(0.006, px);
  }
  else if (kind == 9) {
    vec2 q = vT / vec2(0.17, 0.62), f = abs(fract(q) - 0.5) * 2.0; float near = seen(0.17, px), rib = sqrt(max(0.0, 1.0 - pow(f.x, 2.4))), end = smoothstep(1.0, 0.955, f.y);
    float thread = step(abs(f.x - 0.90), 0.012) * step(0.42, fract(vT.y * 150.0)) * seen(0.006, px);
    hgt = (0.0085 * rib - 0.004 * (1.0 - end)) * near + ((fine.g - 0.5) * 0.0011 + (texture2D(uNoise, lie * 17.0).g - 0.5) * 0.00045 * seen(0.004, px)) * near;
    diffuseColor.rgb *= (1.0 - 0.36 * pow(f.x, 14.0) * near) * mix(0.93, 1.05, big.r) * (1.0 - 0.25 * shut * shut); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + 0.35, thread * 0.8); roughnessFactor = clamp(roughnessFactor + (fine.r - 0.5) * 0.14, 0.2, 1.0);
  }
  else if (kind == 10) { vec2 q = vT / 0.156, f = abs(fract(q) - 0.5) * 2.0, e = fwidth(q) * 2.0, c = floor(q); float cut = step(1.72, f.x + f.y), l = max(smoothstep(0.985 - e.x * 1.5, 0.985, f.x), smoothstep(0.985 - e.y * 1.5, 0.985, f.y)), bus = smoothstep(0.03 + e.y, 0.03, abs(f.y - 0.45)), wire = smoothstep(0.5, 0.2, abs(fract(vT.x * 115.0) - 0.5)) * seen(0.0087, px), fade = 1.0 - smoothstep(0.3, 1.0, max(e.x, e.y));
    diffuseColor.rgb *= 0.75 + 0.6 * fract(sin(dot(c, vec2(12.9, 78.2))) * 43758.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.23, 0.27), max(max(l, cut) * 0.6, max(bus * 0.35, wire * 0.10)) * fade); }
  else if (kind == 11) {
    // Paint: a little settled salt above the wet, drips from the rail, and dirt that gathers low down.
    float n0 = big.r, wet = 1.0 - smoothstep(0.06 + 0.22 * n0, 0.14 + 0.40 * n0, vWat.y), run = texture2D(uNoise, vec2(lie.x * 1.7, vB.y * 0.10)).g, salt = (1.0 - wet) * (1.0 - smoothstep(0.25, 0.95, vB.y)) * smoothstep(0.45, 0.85, fine.r * 0.5 + run * 0.6);
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.62, wet), vec3(0.72, 0.75, 0.76), 0.055 * salt); roughnessFactor = mix(roughnessFactor + 0.12 * salt, 0.10, wet);
  }
  else if (kind == 13) { vec2 q = (vB.xz * mat2(0.7071, 0.7071, -0.7071, 0.7071)) / 0.0125, f = abs(fract(q) - 0.5) * 2.0; float k = seen(0.0125, px); hgt = 0.0011 * (1.0 - max(f.x, f.y)) * k; diffuseColor.rgb *= mix(1.0, 0.93 + 0.10 * (1.0 - max(f.x, f.y)), k) * (0.95 + 0.09 * big.r) * (1.0 - 0.22 * shut * (0.5 + fine.r)); }
  else if (kind == 15) { diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.77, 0.71), shut * (0.35 + 0.55 * fine.r)) * (0.985 + 0.03 * big.r); roughnessFactor += 0.10 * (fine.r - 0.5); }
  else if (kind == 16) { float s = fract(vT.x * 42.0 + vT.y * 3.0), k = seen(0.02, px); hgt = 0.0022 * sin(s * 3.1416) * k; diffuseColor.rgb *= mix(1.0, 0.58 + 0.5 * sin(s * 3.1416), k) * (0.88 + 0.24 * fine.g); }
  else if (kind == 17) { float scuff = smoothstep(0.60, 0.88, fine.r * 0.55 + texture2D(uNoise, vec2(lie.x * 0.9, lie.y * 7.0)).r * 0.6); diffuseColor.rgb = mix(diffuseColor.rgb * (0.85 + 0.4 * big.r), vec3(0.22, 0.22, 0.21), scuff * 0.45); hgt = (fine.g - 0.5) * 0.0012 * seen(0.008, px); roughnessFactor -= 0.10 * big.g; }
  else if (kind == 18) {
    vec2 q = vB.xz / 0.055, c = floor(q), f = fract(q) - 0.5; float odd = mod(c.x + c.y, 2.0); f = odd > 0.5 ? vec2(f.x + f.y, f.x - f.y) * 0.7071 : vec2(f.x - f.y, f.x + f.y) * 0.7071; float bar = 1.0 - smoothstep(0.70, 1.0, length(f / vec2(0.46, 0.13))), k = seen(0.055, px);
    hgt = 0.0022 * bar * k; float foot = smoothstep(0.35, 0.75, big.r * 0.7 + fine.r * 0.3); diffuseColor.rgb *= mix(0.72, 1.08, foot) * mix(1.0, 0.86 + 0.34 * bar, k) * (1.0 - 0.35 * shut); roughnessFactor = mix(roughnessFactor + 0.14, roughnessFactor - 0.10, max(bar * k, foot * 0.5));
  }
  else if (kind == 19) { float g = texture2D(uNoise, vec2(vT.x * 0.9, vT.y * 7.0)).r, p = texture2D(uNoise, vec2(vT.x * 3.0, vT.y * 31.0)).g; diffuseColor.rgb *= 0.62 + 0.52 * g + 0.30 * (p - 0.5) * seen(0.01, px); }
  else if (kind == 20) { float g = texture2D(uNoise, vec2(lie.x * 0.8, lie.y * 23.0)).g, s = fine.r; diffuseColor.rgb *= 0.84 + 0.22 * s; roughnessFactor = clamp(roughnessFactor + 0.22 * (g - 0.5) + 0.16 * (big.r - 0.5), 0.12, 1.0); hgt = (g - 0.5) * 0.00025 * seen(0.01, px); }
  else if (kind == 21) { vec2 q = lie / 0.0052; float t = mod(floor(q.x) + floor(q.y), 4.0), k = seen(0.012, px); diffuseColor.rgb *= mix(1.0, t < 1.5 ? 1.9 : 0.55, k); }
  else if (kind == 22) { vec2 q = vT * 420.0; float k = seen(0.005, px); hgt = 0.0005 * (sin(q.x) * sin(q.y)) * k + (fine.r - 0.5) * 0.006; diffuseColor.rgb *= 0.90 + 0.2 * fine.r; }
  else if (metalnessFactor > 0.8) { roughnessFactor = clamp(roughnessFactor + 0.10 * (fine.r - 0.35), 0.05, 1.0); diffuseColor.rgb *= 0.94 + 0.08 * fine.r; }`;
/** Bends the normal by the slope of `hgt`, taken between neighbouring pixels. */
const BUMP = /* glsl */ `#include <normal_fragment_maps>
  { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec3 g = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2); if (abs(det) > 1e-12) normal = normalize(abs(det) * normal - g); }`;

/** The finish of a remodelled boat. Light graphics keep the plain one, which leaves out every grain. */
export function boatFinish(glow: THREE.Vector3[], teak: THREE.Texture): THREE.MeshPhysicalMaterial {
  if (light()) return yachtFinish(glow, teak);
  const m = byWater(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.025, side: THREE.DoubleSide, shadowSide: THREE.BackSide })), base = m.onBeforeCompile;
  m.onBeforeCompile = (q, r) => {
    base.call(m, q, r); Object.assign(q.uniforms, { uGlow: { value: glow }, uTeak: { value: teak }, uNight: U.uNight, uHor: U.uHor, uAmb: U.uAmb });
    q.vertexShader = q.vertexShader.replace('#include <common>', HEAD_V).replace('#include <begin_vertex>', '#include <begin_vertex>\nvKd = floor(aM.w + 0.5); vM = vec4(aM.xyz, (aM.w - vKd) / 0.44); vT = uv; vB = position; vBn = normal;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', HEAD_F).replace('#include <metalnessmap_fragment>', BODY).replace('#include <normal_fragment_maps>', BUMP)
      // Lacquer is never quite flat: long, shallow waves in it, more of them in paint than in a mould.
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n  { float a = texture2D(uNoise, lie * 0.55 + 0.3).r - 0.5, b = fine.r - 0.5; clearcoatNormal = normalize(clearcoatNormal + normalMatrix * vec3(0.35 * (a - b), 0.6 * a + 0.5 * b, 0.35 * b) * (kind == 11 ? 0.040 : 0.022)); }')
      .replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * vM.z;'))
      // Corners see less sky, and a mirror in one sees the boat, not the horizon.
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  { float mirror = mix(1.0, open, 0.35 + 0.65 * shut); reflectedLight.indirectDiffuse *= mix(vec3(open), vec3(1.0), 0.20 + 0.45 * diffuseColor.rgb); reflectedLight.indirectSpecular *= mirror; clearcoatSpecularIndirect *= mirror; }')
      // The hull's own smooth normal, not one from screen derivatives, which turn grainy far from the origin; and no water light on the furniture.
      .replace('vec3 _wc = cross(dFdx(vWat), dFdy(vWat)); float _wl = length(_wc); vec3 wn = _wl > 1e-6 ? _wc / _wl : vec3(0.0, 1.0, 0.0);', 'vec3 wn = inverseTransformDirection(normal, viewMatrix);').replace('float up = max(vWat.y, 0.0),', 'float up = max(vWat.y, 0.0) + (kind == 11 ? 0.0 : 2.0),')
      // Gloss that looks down sees the water beside her: glints and dark troughs that move.
      .replace('#include <opaque_fragment>', `if (vM.z > 0.3 && kind != 10) { vec3 e = normalize(cameraPosition - vWat), cn = inverseTransformDirection(clearcoatNormal, viewMatrix), m = reflect(-e, cn); if (m.y < 0.0 && vWat.y > 0.0) {
        float d = min(vWat.y / max(-m.y, 0.03), 60.0), soft = 1.0 / (1.0 + d * 0.05); vec2 h = vWat.xz + m.xz * d; float a = texture2D(uNoise, h * 0.045 + uT * vec2(0.013, 0.021)).r, b = texture2D(uNoise, h * 0.071 - uT * vec2(0.017, 0.011) + 0.4).r, c = texture2D(uNoise, h * 0.19 + uT * vec2(-0.03, 0.02)).r;
        float crest = pow(clamp(1.0 - abs(a - b) * 5.0, 0.0, 1.0), 3.0) * (0.4 + c), f = 0.04 + 0.96 * pow(1.0 - clamp(dot(e, cn), 0.0, 1.0), 5.0); outgoingLight += open * vM.z * f * soft * (uHor * (crest * 0.85 - 0.06) + uAmb * vec3(0.0, 0.05, 0.07)); outgoingLight = max(outgoingLight, vec3(0.0)); } }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'boat-finish'; return m;
}

/** Window glass: clear when looked through, a mirror at a slant, as glass is. `real.ts` sets the opacity from inside and out. */
export function boatGlass(m: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  if (light()) return m;
  m.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', `{ vec3 e = normalize(vViewPosition); float f = 0.05 + 0.95 * pow(1.0 - clamp(abs(dot(e, normal)), 0.0, 1.0), 5.0), a = clamp(opacity + (1.0 - opacity) * f * step(0.2, opacity) + max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) * 0.10 * step(0.2, opacity), 0.0, 0.96); diffuseColor.a = a; }
    #include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'boat-glass'; return m;
}

// ---- how much open sky each corner sees ----
const CELL = 0.06, COARSE = 4, X = 104, Y = 124, Z = 260, OX = -X * CELL / 2, OY = -0.9, OZ = -Z * CELL / 2, cx = X / COARSE, cy = Y / COARSE, cz = Z / COARSE;
/** Directions spread over half a sphere about +Z, more of them near the middle, as light counts. */
const rays = (n: number) => Array.from({ length: n }, (_, i) => { const r = Math.sqrt((i + 0.5) / n), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)] as const; });
/** A collection of parts that, once joined, know their own nooks. It also turns round any part that was made inside out, so that shadows fall right. */
export class Grounded extends Fused {
  geometry() {
    const q = super.geometry(), P = q.attributes.position.array as Float32Array, N = q.attributes.normal.array as Float32Array, C = q.attributes.color.array as Float32Array, A = q.attributes.aM.array as Float32Array, I = q.index!.array;
    const solid = new Uint8Array(X * Y * Z), block = new Uint8Array(cx * cy * cz), dye: number[] = [0, 0, 0], put = (x: number, y: number, z: number, c: number) => { const i = Math.floor((x - OX) / CELL), j = Math.floor((y - OY) / CELL), k = Math.floor((z - OZ) / CELL); if (i < 0 || j < 0 || k < 0 || i >= X || j >= Y || k >= Z) return; solid[(k * Y + j) * X + i] = c; block[((k / COARSE | 0) * cy + (j / COARSE | 0)) * cx + (i / COARSE | 0)] = c; };
    const spans: [v0: number, v1: number, i0: number, i1: number][] = []; let v = 0, i = 0;
    this.parts.forEach(({ g }, n) => {
      const nv = g.attributes.position.count, ni = g.index ? g.index.count : nv, c = Math.min(255, n + 1); if (c === n + 1) dye.push(C[v * 3], C[v * 3 + 1], C[v * 3 + 2]); spans.push([v, v + nv, i, i + ni]);
      for (let t = i; t < i + ni; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[d] - P[a], wy = P[d + 1] - P[a + 1], wz = P[d + 2] - P[a + 2], m = Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz)) / (CELL * 0.8)) || 1; for (let e = 0; e <= m; e++) for (let f = 0; f <= m - e; f++) { const p = e / m, r = f / m; put(P[a] + ux * p + wx * r, P[a + 1] + uy * p + wy * r, P[a + 2] + uz * p + wz * r, c); } }
      v += nv; i += ni;
    });
    const R = rays(drawing.level === 'full' ? 11 : light() ? 5 : 8), hit = [0, 0, 0, 0];
    /** What stands over a point on the side that (nx, ny, nz) faces: how much of the view it takes up, and its colour. */
    const look = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      hit[0] = hit[1] = hit[2] = hit[3] = 0; const s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a, tx = 1 + s * nx * nx * a, ty = s * b, tz = -s * nx, bx = b, by = s + ny * ny * a, bz = -ny;
      for (const [p, q2, r] of R) {
        const dx = tx * p + bx * q2 + nx * r, dy = ty * p + by * q2 + ny * r, dz = tz * p + bz * q2 + nz * r; let w = 0, c = 0;
        for (let d = 0.10; d < 0.60; d += 0.080) { const i = Math.floor((x + dx * d + nx * 0.05 - OX) / CELL), j = Math.floor((y + dy * d + ny * 0.05 - OY) / CELL), k = Math.floor((z + dz * d + nz * 0.05 - OZ) / CELL); if (i < 0 || j < 0 || k < 0 || i >= X || j >= Y || k >= Z) break; c = solid[(k * Y + j) * X + i]; if (c) { w = 1 - d * 0.45; break; } }
        if (!c) for (let d = 0.72; d < 2.7; d += 0.26) { const i = Math.floor((x + dx * d - OX) / CELL / COARSE), j = Math.floor((y + dy * d - OY) / CELL / COARSE), k = Math.floor((z + dz * d - OZ) / CELL / COARSE); if (i < 0 || j < 0 || k < 0 || i >= cx || j >= cy || k >= cz) break; c = block[(k * cy + j) * cx + i]; if (c) { w = 0.74 - d * 0.18; break; } }
        if (c) { hit[0] += w; hit[1] += dye[c * 3] * w; hit[2] += dye[c * 3 + 1] * w; hit[3] += dye[c * 3 + 2] * w; }
      } for (let e = 0; e < 4; e++) hit[e] /= R.length; return hit[0];
    };
    spans.forEach(([v0, v1, i0, i1], n) => {
      // A part that bulges round its own middle is right side out when it holds a volume. Any other should face where there is more to see.
      const s = this.parts[n].f.s ?? 0; let front = 0, back = 0, mx = 0, my = 0, mz = 0, area = 0, vol = 0, all = 0, lo = 1e9, hi = -1e9; for (let p = v0; p < v1; p++) { mx += P[p * 3]; my += P[p * 3 + 1]; mz += P[p * 3 + 2]; const e = P[p * 3] + P[p * 3 + 1] * 1.3 + P[p * 3 + 2] * 0.8; lo = Math.min(lo, e); hi = Math.max(hi, e); } mx /= v1 - v0; my /= v1 - v0; mz /= v1 - v0;
      for (let t = i0; t < i1; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[d] - P[a], wy = P[d + 1] - P[a + 1], wz = P[d + 2] - P[a + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, e = (P[a] - mx) * nx + (P[a + 1] - my) * ny + (P[a + 2] - mz) * nz; area += Math.sqrt(nx * nx + ny * ny + nz * nz); vol += e; all += Math.abs(e); }
      if (Math.abs(vol) > all * 0.8 && all > area * (hi - lo) * 0.03) front = vol < 0 ? 9 : 0; else { const hop = Math.max(1, Math.floor((v1 - v0) / 14)); for (let p = v0; p < v1; p += hop) { const o = p * 3; front += look(P[o], P[o + 1], P[o + 2], N[o], N[o + 1], N[o + 2]); back += look(P[o], P[o + 1], P[o + 2], -N[o], -N[o + 1], -N[o + 2]); } }
      if (front > back * 1.15 + 0.2) { for (let p = v0 * 3; p < v1 * 3; p++) N[p] = -N[p]; for (let t = i0; t < i1; t += 3) { const a = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = a; } }
      if (s > 0 && s < 7) return;
      const speck = hi - lo < 0.17, one = speck ? Math.min(0.92, look(mx, my, mz, 0, 1, 0)) : 0; // a screw is as shaded as the place it is in
      for (let p = v0; p < v1; p++) { const o = p * 3; if (P[o + 1] < -0.12) continue; const w = speck ? one : Math.min(0.92, look(P[o], P[o + 1], P[o + 2], N[o], N[o + 1], N[o + 2]) * 1.08); if (w < 0.02) continue;
        if (light()) { const f = 1 - w * 0.6; for (let e = 0; e < 3; e++) C[o + e] *= f; continue; }
        A[p * 4 + 3] = s + 0.44 * w; const lum = (hit[1] + hit[2] + hit[3]) / 3 + 1e-4, k = Math.min(0.55, w * 0.7) * Math.min(1, lum * 5); for (let e = 0; e < 3; e++) C[o + e] *= 1 + k * (Math.min(2, hit[e + 1] / lum) - 1); }
    });
    return q;
  }
}
