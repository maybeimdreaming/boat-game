// Long, sharp sun shadows from trees, buildings, piers and bridges, out to about 300 m. Two layers follow the camera, one fine and
// close, one wider, side by side in a single depth picture. What stands on the shore doesn't move, so a layer is only drawn again
// when the camera or the sun has moved on. The sun is no point, so a shadow is sharp only near what throws it: the shade of
// something far off, like a tower across the bay, gets its soft edge from shade.ts. Further out, and wherever this is off, all shade comes from there. The boat
// and the people on the docks round her keep their own, finer, shadow map.
import * as THREE from 'three';
import { drawing } from '../level.ts';
import { old } from '../look.ts';

/** Whether these are drawn at all: Full only, and not with `?look=old`. */
export const sunMaps = () => drawing.level === 'full' && !old();
const LAYERS = [{ half: 42, ahead: 26 }, { half: 175, ahead: 125 }] as const, SIZE = 2048, BACK = 1400; // metres from the middle to an edge, and how far ahead of the camera the middle lies
/** How deep a layer is, and how far from what throws it a shadow stays sharp, in metres. */
export const REACH = BACK + 500, CLOSE = 75;

/** uSunM turns a place in the world into one on a layer. uSunOn is 0 until both are drawn, and falls to 0 as the light goes. */
export const uSunMaps = { uSunMap: { value: null as THREE.Texture | null }, uSunM: { value: LAYERS.map(() => new THREE.Matrix4()) }, uSunOn: { value: 0 } };

export const SUNMAPS_GLSL = /* glsl */ `
#ifdef SUNMAPS
uniform highp sampler2DShadow uSunMap; uniform mat4 uSunM[2]; uniform float uSunOn;
// 1 in the sun, 0 in shade, and in y how far to believe it. In z the same as in x for what stands far off alone, more than some ${CLOSE} m.
vec3 sunMap(vec3 p, vec3 n) {
  if (uSunOn <= 0.0) return vec3(1.0, 0.0, 1.0);
  vec3 a = (uSunM[0] * vec4(p + n * 0.07, 1.0)).xyz, b = (uSunM[1] * vec4(p + n * 0.24, 1.0)).xyz; vec2 ea = abs(a.xy - 0.5), eb = abs(b.xy - 0.5);
  float ka = smoothstep(0.495, 0.44, max(ea.x, ea.y)), kb = smoothstep(0.495, 0.40, max(eb.x, eb.y)); if (kb <= 0.0 && ka <= 0.0) return vec3(1.0, 0.0, 1.0);
  float t = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832; bool fine = ka > t / 6.2832; vec3 q = fine ? a : b; // the two are mixed grain by grain where they meet
  vec2 u = vec2((q.x + (fine ? 0.0 : 1.0)) * 0.5, q.y), r = vec2(0.5, 1.0) * (fine ? 1.7 : 1.3) / ${SIZE}.0; float s = 0.0;
  for (int i = 0; i < 6; i++) { float g = t + float(i) * 2.39996, d = sqrt((float(i) + 0.5) / 6.0); s += texture(uSunMap, vec3(u + vec2(cos(g), sin(g)) * r * d, q.z)); }
  // In shade: asked again from places nearer the sun, which leaves out what is close by. Each asks from a different one, so that near turns into far bit by bit.
  float o = 6.0; if (s < 5.99) { o = 0.0; for (int i = 0; i < 6; i++) { float z = q.z - (0.5 + (float(i) + fract(t * 1.618)) / 6.0) * ${(CLOSE / REACH).toFixed(5)}; float g = t + float(i) * 2.39996, d = sqrt((float(i) + 0.5) / 6.0); o += texture(uSunMap, vec3(u + vec2(cos(g), sin(g)) * r * d, z)); } }
  return vec3(s / 6.0, uSunOn * (fine ? 1.0 : kb), o / 6.0);
}
#endif
`;

/** Whether something is one of the new trees or palms, made of bark and leaf cards. */
const leaves = (o: THREE.Object3D) => ((o as THREE.Mesh).geometry ?? (o.children[0] as THREE.Mesh | undefined)?.geometry)?.attributes.aL?.itemSize === 4;

export class SunMaps {
  private map: THREE.WebGLRenderTarget; private cam = new THREE.OrthographicCamera(); private scene = new THREE.Scene(); private leafy = new THREE.Scene(); private sheet = { value: null as THREE.Texture | null }; private at = LAYERS.map(() => new THREE.Vector3(1e9, 0, 0)); private sun = LAYERS.map(() => new THREE.Vector3(0, -1, 0)); private age = [0, 0];
  private c = new THREE.Vector3(); private f = new THREE.Vector3(); private x = new THREE.Vector3(); private y = new THREE.Vector3(); private half = new THREE.Matrix4().makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5);
  private leafSheet: () => THREE.Texture | null;
  /** `leafSheet` hands over the painted leaves, asked for once there are any. */
  constructor(leafSheet: () => THREE.Texture | null = () => null) {
    this.leafSheet = leafSheet;
    const d = new THREE.DepthTexture(SIZE * 2, SIZE, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.map = new THREE.WebGLRenderTarget(SIZE * 2, SIZE, { depthTexture: d, format: THREE.RedFormat, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.map.scissorTest = true;
    this.scene.matrixWorldAutoUpdate = false; this.cam.layers.enableAll();
    const plain = { side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 4 } as const, vert = (more: string, at = '') => `#include <common>\n#include <batching_pars_vertex>\n${more}\nvoid main() {\n${at}\n#include <batching_vertex>\n#include <begin_vertex>\n#include <project_vertex>\ngl_Position.z = max(gl_Position.z, -gl_Position.w); }`;
    this.scene.overrideMaterial = new THREE.ShaderMaterial({ ...plain, vertexShader: vert(''), fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
    // Leaves are pictures on cards, so what is see-through has to let the sun by.
    this.leafy.matrixWorldAutoUpdate = false; this.leafy.overrideMaterial = new THREE.ShaderMaterial({ ...plain, uniforms: { uLeaf: this.sheet }, vertexShader: vert('attribute vec4 aL; varying vec2 vT; varying float vLeaf;', 'vT = uv; vLeaf = aL.x;'), fragmentShader: 'uniform sampler2D uLeaf; varying vec2 vT; varying float vLeaf; void main() { if (vLeaf > 0.5 && texture2D(uLeaf, vT).a < 0.45) discard; gl_FragColor = vec4(1.0); }' });
  }
  /** After the graphics card has lost everything: both layers are out of date. */
  renew() { for (const p of this.at) p.set(1e9, 0, 0); this.age.fill(0); }
  /** Draws whichever layer is out of date, one at a time unless `all`. `near` is what stands close by, `far` a plainer list for the wide layer. */
  update(r: THREE.WebGLRenderer, eye: THREE.PerspectiveCamera, sun: THREE.Vector3, near: () => THREE.Object3D[], far: () => THREE.Object3D[], all: boolean) {
    uSunMaps.uSunOn.value = this.age[0] && this.age[1] ? THREE.MathUtils.smoothstep(sun.y, 0.035, 0.09) : 0; if (sun.y < 0.03) return;
    eye.getWorldDirection(this.f).setY(0).normalize(); this.x.set(0, 1, 0).cross(sun).normalize(); this.y.crossVectors(sun, this.x).normalize(); let left = all ? 2 : 1;
    // The fine layer has things in it that move, so it is never more than a few pictures old.
    for (let i = 0; i < 2 && left; i++) {
      const L = LAYERS[i], c = this.c.copy(eye.position).addScaledVector(this.f, L.ahead); c.y = Math.min(c.y, 4); this.age[i]++;
      if (!all && this.at[i].distanceTo(c) < L.half * 0.07 && this.sun[i].angleTo(sun) < 0.0025 && this.age[i] < (i ? 90 : 4)) continue;
      left--; this.age[i] = 1; this.at[i].copy(c); this.sun[i].copy(sun); this.draw(r, i, sun, i ? far() : near());
    }
  }
  private draw(r: THREE.WebGLRenderer, i: number, sun: THREE.Vector3, what: THREE.Object3D[]) {
    // Moves in whole steps of its own grain, so edges don't crawl.
    const { half } = LAYERS[i], c = this.cam, g = (half * 2) / SIZE, p = this.at[i], a = Math.round(p.dot(this.x) / g) * g, b = Math.round(p.dot(this.y) / g) * g, e = c.matrixWorld;
    c.left = c.bottom = -half; c.right = c.top = half; c.near = 0; c.far = REACH; c.updateProjectionMatrix(); e.makeBasis(this.x, this.y, sun).setPosition(this.x.x * a + this.y.x * b + sun.x * (p.dot(sun) + BACK), this.x.y * a + this.y.y * b + sun.y * (p.dot(sun) + BACK), this.x.z * a + this.y.z * b + sun.z * (p.dot(sun) + BACK));
    c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; c.matrixWorldInverse.copy(e).invert(); uSunMaps.uSunM.value[i].multiplyMatrices(this.half, c.projectionMatrix).multiply(c.matrixWorldInverse);
    const was = r.getRenderTarget(), t = this.map, auto = r.shadowMap.autoUpdate, wipe = r.autoClear, cards = what.filter(leaves); r.shadowMap.autoUpdate = r.autoClear = false; t.viewport.set(i * SIZE, 0, SIZE, SIZE); t.scissor.copy(t.viewport); this.scene.children = what.filter((o) => !leaves(o)); r.setRenderTarget(t); r.clear(true, true, false); r.render(this.scene, c); this.scene.children = [];
    if (cards.length) { this.sheet.value ??= this.leafSheet(); this.leafy.children = cards; r.render(this.leafy, c); this.leafy.children = []; }
    r.setRenderTarget(was); r.shadowMap.autoUpdate = auto; r.autoClear = wipe; uSunMaps.uSunMap.value = t.depthTexture;
  }
}
