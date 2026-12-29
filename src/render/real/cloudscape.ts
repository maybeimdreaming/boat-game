// The cloud shapes waiting for the owner's yes (S-01a, ?look=next): heaped cumulus with flat bases, billowing tops, torn edges and
// sunlight that comes through them. clouds.ts marches them into the map of the sky that the dome, the water and the haze share.
import { COVER_GLSL } from './cover.ts';

const HASH = `vec3 rnd(ivec3 p, int m) { p = ((p % m) + m) % m; uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u); uint n = (q.x ^ q.y ^ q.z) * 1597334673u; return vec3(uvec3(n, n * 16807u, n * 48271u) >> 8u) / 16777216.0; }
  float worley(vec3 p, int m) { p *= float(m); ivec3 b = ivec3(floor(p)); vec3 f = fract(p); float d = 1.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { ivec3 g = ivec3(x, y, z); vec3 v = vec3(g) + rnd(b + g, m) - f; d = min(d, dot(v, v)); } return 1.0 - sqrt(d); }
  float perlin(vec3 p, int m) { p *= float(m); ivec3 b = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float s = 0.0; for (int i = 0; i < 8; i++) { ivec3 g = ivec3(i & 1, (i >> 1) & 1, i >> 2); vec3 w = mix(1.0 - u, u, vec3(g)); s += w.x * w.y * w.z * dot(normalize(rnd(b + g + 31, m) - 0.5), f - vec3(g)); } return s; }`;

/** One slice of the noise that clouds are cut from. R: heaped lumps. G: cauliflower. B: broad swells. A: fine curls that tear the edges. */
export const LUMPS = `precision highp float; in vec2 vUv; out vec4 o; uniform float uZ; ${HASH}
  void main() { vec3 p = vec3(vUv, uZ); float a = perlin(p, 3) + perlin(p, 6) * 0.5 + perlin(p, 12) * 0.25 + perlin(p, 24) * 0.12, w = worley(p, 4) * 0.60 + worley(p, 8) * 0.27 + worley(p, 16) * 0.13, v = clamp(a * 0.62 + 0.5, 0.0, 1.0);
    o = vec4(clamp((v - (w - 1.0)) / (2.0 - w) * 0.55 + w * 0.45, 0.0, 1.0), worley(p, 5) * 0.55 + worley(p, 11) * 0.30 + worley(p, 22) * 0.15, clamp(perlin(p + 0.37, 2) * 0.75 + perlin(p + 0.37, 5) * 0.35 + 0.5, 0.0, 1.0), worley(p, 9) * 0.50 + worley(p, 19) * 0.32 + worley(p, 34) * 0.18); }`;

/** Marches the sky. Goes in long strides through clear air, and turns back to go in short ones where it meets cloud. */
export const marcher = (low: boolean) => `precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o; uniform sampler2D uNoise; uniform sampler3D uVol; uniform float uT; uniform vec3 uKey; uniform vec2 uAt; ${COVER_GLSL}
  const float B = 900.0, H = 1900.0;
  float lin(float x, float a, float b) { return clamp((x - a) / (b - a), 0.0, 1.0); }
  // Each size of lump is turned its own way: along the grain of the noise its cells would show as fine lines in the sky.
  const mat3 R1 = mat3(0.799, 0.312, 0.514, -0.415, 0.905, 0.095, -0.436, -0.289, 0.852), R2 = mat3(0.546, -0.373, 0.750, 0.523, 0.852, 0.043, -0.655, 0.369, 0.660);
  // How much water hangs at a point. The first look, without the fine curls, is all that clear air needs.
  float dens(vec3 p, bool fine) { float h = (p.y - B) / H; if (h < 0.0 || h > 1.0) return 0.0; float c = cloudCover(p.xz); if (c < 0.02) return 0.0;
    vec3 q = p + vec3(uT * 7.0, -uT * 0.6, uT * 1.2); vec4 n = textureLod(uVol, q / vec3(5200.0, 4300.0, 5200.0), 0.0); float swell = lin(n.b, 0.22, 0.78), m = uMurk;
    float top = mix(0.20 + 0.80 * sqrt(c) * swell, 0.55, m * 0.8), shape = smoothstep(0.0, 0.035, h) * (1.0 - smoothstep(top * 0.55, top, h));
    float body = n.r * 0.66 + textureLod(uVol, R1 * q / 1900.0, 0.0).g * 0.34, want = mix(0.80, 0.30, min(1.0, sqrt(c) * (0.35 + 0.75 * swell) + m * 0.5)), d = lin(body * mix(0.55, 1.0, shape), want, want + 0.34) * shape; if (d <= 0.0) return 0.0;
    if (fine) { vec4 k = textureLod(uVol, R2 * q / 760.0 + vec3(0.0, uT * 0.0006, 0.0), 0.0); float tear = mix(k.a, 1.0 - k.a, smoothstep(0.02, 0.20, h)) * 0.72 + (1.0 - textureLod(uVol, R1 * q / 290.0, 0.0).a) * 0.28; d = lin(d, tear * 0.42 * (1.0 - d * 0.6), 1.0); }
    return d * mix(0.55, 1.0, smoothstep(0.0, 0.35, h)); }
  float lobe(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
  void main() { float az = (vUv.x - 0.5) * 6.2831853, y = max(vUv.y * vUv.y, 0.0004), hz = sqrt(1.0 - y * y); vec3 d = vec3(sin(az) * hz, y, cos(az) * hz); float el = sqrt(y * y + 0.0011), t0 = B / el, t1 = (B + H) / el, n0 = textureLod(uNoise, gl_FragCoord.xy / 256.0, 0.0).a;
    vec3 L = normalize(vec3(uKey.x, max(uKey.y, 0.09), uKey.z)); vec2 hd = d.xz / max(hz, 1e-3); float cs = dot(d, normalize(uKey));
    float far = (t1 - t0) / ${low ? '22.0' : '30.0'}, near = max(far * 0.17, 26.0 + t0 * 0.0022), t = t0 + far * n0, T = 1.0, Ls = 0.0, La = 0.0, seen = 0.0, w = 0.0, met = 0.0, back = t0; /* how far has been looked at closely, or seen to be clear */ int clear = 99;
    // Light that has bounced about more goes on in every direction, and gets deeper into the cloud.
    float p0 = mix(lobe(cs, -0.18), lobe(cs, 0.62), 0.50), p1 = mix(lobe(cs, -0.09), lobe(cs, 0.31), 0.50);
    for (int i = 0; i < ${low ? 44 : 72}; i++) { if (t > t1 || T < 0.006) break; vec3 p = vec3(uAt.x + hd.x * t * hz, el * t, uAt.y + hd.y * t * hz);
      if (clear > 2 && t >= met) { if (dens(p, false) > 0.0) { met = t; t = max(back, t - far + near * n0); clear = 0; } else { back = t; t += far; continue; } p = vec3(uAt.x + hd.x * t * hz, el * t, uAt.y + hd.y * t * hz); }
      float k = dens(p, true); if (k <= 0.0) { clear++; t += near; back = t; continue; } clear = 0;
      float od = 0.0, st = 46.0; vec3 q = p; for (int j = 0; j < ${low ? 4 : 5}; j++) { q += L * st; od += dens(q, j < 2) * st; st *= 1.9; } od *= 0.036;
      float h = (p.y - B) / H, e = exp(-k * 0.042 * near), a = T * (1.0 - e);
      Ls += a * (exp(-od) * p0 * 0.62 + exp(-od * 0.34) * p1 * 0.34 + exp(-od * 0.09) * 0.20) * mix(1.0, 1.0 - exp(-k * 7.0), 0.45);
      La += a * (0.34 + 0.66 * smoothstep(0.0, 0.55, h)) * mix(1.12, 0.74, k); seen += a * t; w += a; T *= e; t += near; back = t; }
    if (T < 0.012) T = 0.0; float haze = exp(-(w > 0.0 ? seen / w : t0) / 46000.0); float a = (1.0 - T) * haze; Ls *= haze; La *= haze;
    // Ice far above: thin combed streaks with hooked ends, here and there.
    vec2 c = d.xz / (y + 0.12); c += (textureLod(uNoise, c * 0.021 + 0.3, 1.0).rg - 0.5) * 0.9; vec2 s = mat2(0.86, 0.5, -0.5, 0.86) * c + uT * vec2(0.00022, 0.0); s.y += (textureLod(uNoise, s * vec2(0.05, 0.09), 1.5).g - 0.5) * 0.35;
    float ci = textureLod(uNoise, s * vec2(0.018, 0.16), 0.0).r * 0.42 + textureLod(uNoise, s * vec2(0.05, 0.55), 0.0).r * 0.34 + textureLod(uNoise, s * vec2(0.13, 1.7), 0.0).g * 0.24, patch_ = smoothstep(0.42, 0.72, textureLod(uNoise, c * 0.017 + 0.7, 1.0).r);
    ci = smoothstep(0.34, 0.86, ci) * patch_ * 0.55 * smoothstep(0.01, 0.20, y);
    Ls += (1.0 - a) * ci * 0.62 * mix(p1, 1.0, 0.5); La += (1.0 - a) * ci * 0.30; a += (1.0 - a) * ci; o = vec4(Ls, La, a, 1.0); }`;
