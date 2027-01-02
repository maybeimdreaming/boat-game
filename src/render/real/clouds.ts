// Clouds with real depth. A slab of sky is marched through a little at a time into a map of the whole sky, which the dome,
// the water and the haze then share, so deep sunlit clouds cost no more to look at than a painted backdrop.
import * as THREE from 'three';
import { thrifty } from '../level.ts';
import { old } from '../look.ts';
import { LUMPS, marcher } from './cloudscape.ts';
import { COVER_GLSL } from './cover.ts';

export { COVER_GLSL } from './cover.ts';
const TX = 8, TY = 4;

/** How many cloud-map tiles to march in one frame: full sky only before the first frame is ready; jumps and high time-rates spread work smoothly across frames. */
export function cloudTilesPerFrame(all: boolean, ready: boolean, jump: boolean, rate: number, low: boolean, n = TX * TY): number {
  if (!ready) return n;
  if (all || jump) return low ? 2 : 4;
  if (rate > 2) return low ? 2 : 3;
  return 1;
}

const VS3 = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Clouds {
  private maps: THREE.WebGLRenderTarget[] = []; private job = 0; private mat: THREE.ShaderMaterial; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private at = new THREE.Vector2(1e9, 0); private U: Record<string, THREE.IUniform>; private w: number; private h: number; private sunWas = new THREE.Vector3(); private low: boolean; private fine = !old(); private rows = TY; private ready = false; private vol: THREE.WebGL3DRenderTarget; private quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2));

  constructor(r: THREE.WebGLRenderer, U: Record<string, THREE.IUniform>, low: boolean) {
    this.U = U; this.low = low; this.w = low ? thrifty(2048) : this.fine ? 4096 : 3072; this.h = low ? thrifty(512) : this.fine ? 1024 : 768; if (this.fine && !low) this.rows = 16; /* a finer map, in many more and smaller pieces, so that no picture has more to do than before */
    for (let i = 0; i < 3; i++) { const m = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false }); m.texture.mipmapsAutoUpdate = false; this.maps.push(m); }
    const N = low ? 48 : this.fine ? 96 : 64; this.vol = new THREE.WebGL3DRenderTarget(N, N, N, { depthBuffer: false, type: THREE.UnsignedByteType }); const vol = this.vol; vol.texture.wrapS = vol.texture.wrapT = vol.texture.wrapR = THREE.RepeatWrapping; vol.texture.minFilter = vol.texture.magFilter = THREE.LinearFilter; this.quad.frustumCulled = false; this.scene.add(this.quad); this.billow(r);
    const vs = VS3;
    // Map layout: x runs round the compass, y is the square root of the upward part of the direction, which favours the horizon.
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uNoise: U.uNoise, uT: U.uT, uMurk: U.uMurk, uKey: U.uKey, uVol: { value: vol.texture }, uAt: { value: this.at } }, vertexShader: vs, fragmentShader: this.fine ? marcher(low) : `precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o; uniform sampler2D uNoise; uniform sampler3D uVol; uniform float uT; uniform vec3 uKey; uniform vec2 uAt; ${COVER_GLSL}
      const float B = 950.0, H = 1500.0;
      float dens(vec3 p, bool fine) { float h = (p.y - B) / H; if (h < 0.0 || h > 1.0) return 0.0; float c = cloudCover(p.xz); if (c < 0.02) return 0.0; vec3 q = p + vec3(uT * 7.0, 0.0, uT * 1.2); float big = textureLod(uVol, q / vec3(4100.0, 3300.0, 4100.0) + 0.2, 0.0).b, top = 0.12 + 0.88 * c * smoothstep(0.25, 0.75, big), pr = smoothstep(0.0, 0.05 + 0.05 * big, h) * smoothstep(top, top * 0.25, h);
        float d = c * pr * 1.12 - (1.0 - textureLod(uVol, q / 1900.0, 0.0).r) * 0.80; if (d <= 0.0) return 0.0; if (fine) d -= (1.0 - textureLod(uVol, q / 620.0, 0.0).g) * 0.34 * (1.0 - d); return max(d, 0.0); }
      void main() { float az = (vUv.x - 0.5) * 6.2831853, y = max(vUv.y * vUv.y, 0.0004), hz = sqrt(1.0 - y * y); vec3 d = vec3(sin(az) * hz, y, cos(az) * hz); float el = sqrt(y * y + 0.0011), t0 = B / el, t1 = (B + H) / el, n0 = textureLod(uNoise, gl_FragCoord.xy / 256.0, 0.0).a;
        vec3 L = normalize(vec3(uKey.x, max(uKey.y, 0.07), uKey.z)); const int N = ${low ? 36 : 56}; float ds = (t1 - t0) / float(N), T = 1.0, Ls = 0.0, La = 0.0;
        vec2 hd = d.xz / max(hz, 1e-3);
        for (int i = 0; i < N; i++) { float t = t0 + ds * (float(i) + n0); vec3 p = vec3(uAt.x + hd.x * t * hz, el * t, uAt.y + hd.y * t * hz); float k = dens(p, true); if (k <= 0.0) continue; float od = 0.0, st = 70.0; vec3 q = p; for (int j = 0; j < ${low ? 3 : 5}; j++) { q += L * st; od += dens(q, j < 2) * st; st *= 1.75; }
          float h = (p.y - B) / H, e = exp(-k * 0.030 * ds), E = max(exp(-od * 0.022), 0.30 * exp(-od * 0.005)) * (0.45 + 0.55 * (1.0 - exp(-k * 9.0))); Ls += T * (1.0 - e) * E; La += T * (1.0 - e) * (0.40 + 0.75 * h); T *= e; if (T < 0.02) { T = 0.0; break; } }
        float far = exp(-t0 / 42000.0); float a = (1.0 - T) * far; Ls *= far; La *= far;
        // High ice clouds: long combed streaks behind everything else.
        vec2 c = d.xz / (y + 0.10); c += (textureLod(uNoise, c * 0.05 + 0.3, 0.0).rg - 0.5) * 1.6; vec2 s = mat2(0.86, 0.5, -0.5, 0.86) * c; float ci = textureLod(uNoise, vec2(s.x * 0.030, s.y * 0.135) + uT * 0.00006, 0.0).r * 0.55 + textureLod(uNoise, vec2(s.x * 0.075, s.y * 0.44), 0.0).r * 0.30 + textureLod(uNoise, vec2(s.x * 0.21, s.y * 1.05), 0.0).g * 0.15; ci = smoothstep(0.46, 0.92, ci * (0.72 + 0.6 * textureLod(uNoise, c * 0.021 + 0.7, 0.0).r)) * 0.62 * smoothstep(0.01, 0.16, y);
        Ls += (1.0 - a) * ci * 0.72; La += (1.0 - a) * ci * 0.35; a += (1.0 - a) * ci; o = vec4(Ls, La, a, 1.0); }` });
    this.quad.material = this.mat;
  }
  /** Billowy noise in three dimensions: R soft lumps, G finer curls. It is drawn once and then lives only on the graphics card. */
  private billow(r: THREE.WebGLRenderer) {
    const N = this.vol.width, was = this.quad.material, gen = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uZ: { value: 0 } }, vertexShader: VS3, fragmentShader: this.fine ? LUMPS : `precision highp float; in vec2 vUv; out vec4 o; uniform float uZ;
      vec3 rnd(ivec3 p, int m) { p = ((p % m) + m) % m; uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u); uint n = (q.x ^ q.y ^ q.z) * 1597334673u; return vec3(uvec3(n, n * 16807u, n * 48271u) >> 8u) / 16777216.0; }
      float worley(vec3 p, int m) { p *= float(m); ivec3 b = ivec3(floor(p)); vec3 f = fract(p); float d = 1.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { ivec3 g = ivec3(x, y, z); vec3 v = vec3(g) + rnd(b + g, m) - f; d = min(d, dot(v, v)); } return 1.0 - sqrt(d); }
      float val(vec3 p, int m) { p *= float(m); ivec3 b = ivec3(floor(p)); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f); float s = 0.0; for (int i = 0; i < 8; i++) { ivec3 g = ivec3(i & 1, (i >> 1) & 1, i >> 2); vec3 w = mix(1.0 - f, f, vec3(g)); s += w.x * w.y * w.z * rnd(b + g + 31, m).x; } return s; }
      void main() { vec3 p = vec3(vUv, uZ); float v = val(p, 4) * 0.5 + val(p, 8) * 0.3 + val(p, 16) * 0.2, w = worley(p, 4) * 0.6 + worley(p, 8) * 0.28 + worley(p, 16) * 0.12; o = vec4(clamp(w * 0.72 + v * 0.42 - 0.04, 0.0, 1.0), worley(p, 6) * 0.55 + worley(p, 12) * 0.30 + worley(p, 24) * 0.15, v, 1.0); }` });
    this.quad.material = gen; const prev = r.getRenderTarget(); for (let z = 0; z < N; z++) { gen.uniforms.uZ.value = (z + 0.5) / N; r.setRenderTarget(this.vol, z); r.render(this.scene, this.cam); } r.setRenderTarget(prev); this.quad.material = was; gen.dispose();
  }
  get lumps(): THREE.Texture { return this.vol.texture; }
  /** After the graphics card has lost everything: draws the noise again, and the whole sky with the next picture. */
  renew(r: THREE.WebGLRenderer) { this.billow(r); this.ready = false; this.job = 0; }
  /** Draws the next piece, spreading catch-up smoothly across frames during high time-rates or jumps so the GPU never stalls on a full 32-tile rebuild mid-play. */
  update(r: THREE.WebGLRenderer, x: number, z: number, all: boolean, rate = 1) {
    if (rate <= 0 && this.ready && !all) return;
    const n = TX * this.rows, U = this.U, k = U.uKey.value as THREE.Vector3;
    const dist = Math.hypot(x - this.at.x, z - this.at.y), sunDot = k.dot(this.sunWas);
    const jump = dist > 1500 || sunDot < 0.93;
    const first = !this.ready;
    if (this.job === 0) { this.at.set(x, z); this.sunWas.copy(k); }
    else if (first || (all && sunDot < 0.8 && this.job < n / 2)) { this.job = 0; this.at.set(x, z); this.sunWas.copy(k); }
    // One map fades into the next while the third is being drawn.
    const m = this.maps[2], tw = this.w / TX, th = this.h / this.rows, prev = r.getRenderTarget();
    const tiles = Math.min(cloudTilesPerFrame(all, this.ready, jump, rate, this.low, n), n - this.job);
    for (let c = tiles; c > 0; c--) { const j = this.job++; m.scissorTest = true; m.scissor.set((j % TX) * tw, Math.floor(j / TX) * th, tw, th); m.texture.mipmapsAutoUpdate = j === n - 1; r.setRenderTarget(m); r.render(this.scene, this.cam); }
    r.setRenderTarget(prev);
    if (this.job >= n) {
      this.job = 0; this.ready = true;
      const [a, b, c] = this.maps; this.maps = [b, c, a];
      U.uSkyA.value = (first ? c : b).texture; U.uSkyB.value = c.texture;
    }
    U.uSkyK.value = this.job / n;
  }
}
