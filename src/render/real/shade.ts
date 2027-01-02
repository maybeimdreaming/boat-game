// Long shadows over the whole neighbourhood. The land, buildings and trees around the boat are drawn once from straight above
// as a map of heights. That map is then swept toward the sun, which leaves at every point the height the shade reaches there,
// so a street, a wall, the sea or a passing boat finds out whether it is in the sun with one look-up. Both jobs are spread
// thinly over many frames, and it all follows the sun and then the moon.
import * as THREE from 'three';
import { thrifty } from '../level.ts';
import { CLOSE, REACH, SUNMAPS_GLSL, uSunMaps } from './sunmaps.ts';

const SOFT = 0.022; // how blurred the sun's edge is, in radians either way
const NONE = new THREE.DataTexture(new Uint8Array(4), 1, 1); NONE.needsUpdate = true;
/** uShadeO: middle of the map (x, z), one over its width, and one over its cells across, or 0 until there is a map. */
export const uShade = { uShade: { value: NONE as THREE.Texture }, uTop: { value: NONE as THREE.Texture }, uShadeO: { value: new THREE.Vector4(0, 0, 1, 0) }, ...uSunMaps };

export const SHADE_GLSL = /* glsl */ `
uniform sampler2D uShade, uTop; uniform vec4 uShadeO;
${SUNMAPS_GLSL}
vec2 shadeUv(vec2 p) { return vec2(p.x - uShadeO.x, uShadeO.y - p.y) * uShadeO.z + 0.5; }
// 1 in the sun, 0 in the shade of the land or something on it. The point looked up stands a little off the surface, so walls don't shade themselves.
// In y: how many metres it is from there to what throws the shade, by how soft the shade's edge is.
vec2 landShade2(vec3 p, vec3 n, float lift) {
  if (uShadeO.w <= 0.0) return vec2(1.0, 0.0); vec2 u = shadeUv(p.xz + n.xz * 1.6 * uShadeO.w / uShadeO.z), e = abs(u - 0.5); float edge = smoothstep(0.5, 0.44, max(e.x, e.y)); if (edge <= 0.0) return vec2(1.0, 0.0);
  vec2 s = textureLod(uShade, u, 0.0).rg; return vec2(mix(1.0, smoothstep(s.r - 0.6, max(s.g, s.r + 0.4) + 0.6, p.y + lift), edge), (s.g - s.r) / ${(2 * SOFT).toFixed(3)});
}
float landShade(vec3 p, vec3 n, float lift) { return landShade2(p, n, lift).x; }
// The same with sharp shadows, where they are drawn. Only what stands close to a spot throws them. The rest of the shade has the soft edge
// it has in life, which the map above knows, and that map also has a say just outside a sharp one from far off, where the soft edge reaches out.
#ifdef SUNMAPS
float landSun(vec3 p, vec3 n, float lift) {
  vec3 m = sunMap(p, n); vec2 s = landShade2(p, n, lift); if (m.y <= 0.0) return s.x;
  float high = uSunM[0][1].z * ${REACH.toFixed(1)}, away = smoothstep(${(CLOSE * 0.6).toFixed(1)}, ${CLOSE.toFixed(1)}, s.y * sqrt(max(1.0 - high * high, 0.0)));
  return mix(s.x, m.x * mix(1.0, s.x, away) + (1.0 - m.z) * s.x, m.y);
}
#else
float landSun(vec3 p, vec3 n, float lift) { return landShade(p, n, lift); }
#endif
// How much of the sky a point sees past what stands around it: streets and courtyards are dimmer than rooftops.
float skyOpen(vec3 p, vec3 n) {
  if (uShadeO.w <= 0.0) return 1.0; vec2 a = shadeUv(p.xz + n.xz * 13.0), b = shadeUv(p.xz + n.xz * 62.0), e = abs(a - 0.5); float edge = smoothstep(0.5, 0.44, max(e.x, e.y)), l = log2(uShadeO.z / uShadeO.w); // both looked for far enough out to miss the wall itself
  float h1 = textureLod(uTop, a, max(0.0, l + 3.3)).r, h2 = textureLod(uTop, b, max(0.0, l + 5.3)).r; return 1.0 - edge * (0.32 * clamp((h1 - p.y) / 10.0, 0.0, 1.0) + 0.24 * clamp((h2 - p.y - 2.0) / 40.0, 0.0, 1.0));
}
`;
/** Lets a lit material feel the shade: `sun` is GLSL for how much direct sun gets through, `open` for how much sky. */
export function shaded(fragmentShader: string, sun: string, open: string): string {
  // Unlit materials (e.g. LineBasicMaterial / MeshBasicMaterial using ShaderLib.basic) include
  // <aomap_fragment> without <lights_fragment_begin>, so skip shade injection when unlit.
  if (!fragmentShader.includes('#include <lights_fragment_begin>')) return fragmentShader;
  return fragmentShader.replace('#include <lights_fragment_begin>', `float sunK = ${sun}, skyK = ${open};\n${THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunK;')}`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= skyK; reflectedLight.indirectSpecular *= skyK;');
}

const TILES = 4; // tiles to a side when drawing from above
export class Shade {
  readonly size: number; readonly n: number; private tops: THREE.WebGLRenderTarget[]; private maps: THREE.WebGLRenderTarget[]; private at = [new THREE.Vector2(1e9, 0), new THREE.Vector2(1e9, 0)]; private tile = -1; private step = -1; private steps: number; private fresh = false;
  private cam: THREE.OrthographicCamera; private scene = new THREE.Scene(); private quad: THREE.Mesh; private flat = new THREE.Scene(); private lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private sweep: THREE.ShaderMaterial; private dir = new THREE.Vector2(); private tan = new THREE.Vector2(); private done = new THREE.Vector3(0, -1, 0); /* where the sun was at the last sweep */ private sea = new THREE.Color(-6, 0, 0); /* well under the waves, so the open sea never shades itself */

  constructor(low: boolean) {
    this.size = low ? 6144 : 8192; this.n = low ? thrifty(1024) : 2048; this.steps = Math.log2(this.n); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
    this.tops = [0, 1].map(() => { const t = new THREE.WebGLRenderTarget(this.n, this.n, { ...o, format: THREE.RedFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); t.texture.mipmapsAutoUpdate = false; return t; });
    this.maps = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(this.n, this.n, { ...o, format: THREE.RGFormat, depthBuffer: false }));
    const h = this.size / 2; this.cam = new THREE.OrthographicCamera(-h, h, h, -h, 1, 1100); this.cam.up.set(0, 0, -1); this.cam.layers.enableAll();
    this.scene.matrixWorldAutoUpdate = false; this.scene.overrideMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: '#include <common>\n#include <batching_pars_vertex>\nvarying float vH; void main() {\n#include <batching_vertex>\n#include <begin_vertex>\n#include <project_vertex>\nvH = 1000.0 + mvPosition.z; }', fragmentShader: 'varying float vH; void main() { gl_FragColor = vec4(vH < 0.1 ? -6.0 : vH, 0.0, 0.0, 1.0); }' });
    // Each pass looks twice as far toward the sun as the last, so a few of them cover the whole map. R: where full shade ends. G: where full sun begins.
    this.sweep = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, go: { value: new THREE.Vector2() }, drop: { value: new THREE.Vector2() }, last: { value: 0 }, first: { value: 0 }, px: { value: 1 / this.n } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 go, drop; uniform float last, first, px; vec2 s(vec2 u) { vec2 c = textureLod(t, u, 0.0).rg; if (first > 0.5) c.g = c.r; vec2 e = abs(u - 0.5); return max(e.x, e.y) > 0.5 ? vec2(-50.0) : c; } vec2 far(vec2 u) { return max(s(u), s(u + go) - drop); }
        void main() { vec2 c = last > 0.5 ? (far(vUv + px * vec2(0.35, 0.75)) + far(vUv + px * vec2(-0.75, 0.35)) + far(vUv + px * vec2(-0.35, -0.75)) + far(vUv + px * vec2(0.75, -0.35))) * 0.25 : far(vUv); gl_FragColor = vec4(c, 0.0, 1.0); }` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sweep); this.quad.frustumCulled = false; this.flat.add(this.quad);
  }
  /** After the graphics card has lost everything: starts again from nothing. */
  renew() { for (const p of this.at) p.set(1e9, 0); this.tile = this.step = -1; this.fresh = false; this.done.set(0, -1, 0); }
  /** Does the next small piece of work, or all of it when `all` is set. `sun` points to the light. */
  update(r: THREE.WebGLRenderer, casters: () => THREE.Object3D[], x: number, z: number, sun: THREE.Vector3, all: boolean) {
    const prev = r.getRenderTarget(); if (this.tile < 0 && this.step < 0 && !this.fresh && (all || Math.hypot(x - this.at[0].x, z - this.at[0].y) > this.size * 0.06)) { const q = (this.size / this.n) * 8; this.at[1].set(Math.round(x / q) * q, Math.round(z / q) * q); this.tile = 0; }
    do {
      if (this.tile >= 0) this.above(r, casters()); else this.pass(r, sun);
    } while (all && (this.tile >= 0 || this.step >= 0 || this.fresh)); r.setRenderTarget(prev);
  }
  private above(r: THREE.WebGLRenderer, casters: THREE.Object3D[]) {
    const c = this.cam, t = this.tops[1], w = this.n / TILES, i = this.tile++, a = i % TILES, b = Math.floor(i / TILES); c.position.set(this.at[1].x, 1000, this.at[1].y); c.lookAt(this.at[1].x, 0, this.at[1].y); c.setViewOffset(this.n, this.n, a * w, (TILES - 1 - b) * w, w, w); c.updateMatrixWorld();
    this.scene.children = casters; t.viewport.set(a * w, b * w, w, w); t.scissor.set(a * w, b * w, w, w); t.scissorTest = true; const last = this.tile === TILES * TILES; t.texture.mipmapsAutoUpdate = last; const col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); r.setClearColor(this.sea, 1); r.setRenderTarget(t); r.clear(); r.render(this.scene, c); r.setClearColor(col, al); this.scene.children = [];
    if (last) { this.tile = -1; this.fresh = true; }
  }
  private pass(r: THREE.WebGLRenderer, sun: THREE.Vector3) {
    const u = this.sweep.uniforms; if (this.step < 0) { if (!this.fresh && sun.angleTo(this.done) < 0.004) return; /* nothing has moved: a quarter of a degree of sun is about a minute */ this.done.copy(sun); this.step = 0; const l = Math.hypot(sun.x, sun.z) || 1, a = Math.atan2(Math.max(sun.y, 0.02), l); this.dir.set(sun.x / l, -sun.z / l); this.tan.set(Math.tan(a + SOFT), Math.tan(Math.max(0.012, a - SOFT))); u.t.value = this.tops[this.fresh ? 1 : 0].texture; }
    const k = 2 ** this.step, cell = this.size / this.n; u.first.value = this.step ? 0 : 1; u.last.value = this.step === this.steps - 1 ? 1 : 0; (u.go.value as THREE.Vector2).copy(this.dir).multiplyScalar(k / this.n); (u.drop.value as THREE.Vector2).copy(this.tan).multiplyScalar(k * cell);
    const [live, a, b] = this.maps; r.setRenderTarget(a); r.render(this.flat, this.lens); u.t.value = a.texture; this.maps = [live, b, a];
    if (++this.step < this.steps) return; this.step = -1; this.maps = [a, live, b]; if (this.fresh) { this.fresh = false; this.tops.reverse(); this.at.reverse(); }
    uShade.uShade.value = a.texture; uShade.uTop.value = this.tops[0].texture; uShade.uShadeO.value.set(this.at[0].x, this.at[0].y, 1 / this.size, 1 / this.n);
  }
}
