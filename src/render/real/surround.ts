// The all-round view on the boat's own screen. Five pictures are taken from the top of the boat, one way each and one straight
// down, and painted back onto the shapes around her: the water, the land, the piers and whoever else is about. Seen from outside
// the boat, only what the cameras could see has a picture; whatever was hidden from them is left dark.
import * as THREE from 'three';
import { BOW_GLSL, CUT_GLSL, HULL_GLSL } from './ocean.ts';

/** Which way each picture looks, with its right and up. North, east, south, west and down. */
const WAYS: readonly (readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3])[] = ([
  [[0, 0, -1], [1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 0, 1], [-1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
] as const).map((w) => w.map((v) => new THREE.Vector3(...v)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]);
/** Each picture is a little wider than a quarter turn, so neighbours overlap and can be blended. */
export const WIDER = 1.12;
const NEAR = 0.5, FAR = 30_000, COLS = 3, ROWS = 2;

/** Which picture shows something in this direction, and where in it: 0 to 1 across and up. */
export function pictureAt(x: number, y: number, z: number): { way: number; u: number; v: number } {
  const ax = Math.abs(x), az = Math.abs(z), way = -y > Math.max(ax, az) ? 4 : az >= ax ? (z < 0 ? 0 : 2) : x > 0 ? 1 : 3, d = new THREE.Vector3(x, y, z), [f, r, up] = WAYS[way], k = d.dot(f) * WIDER;
  return { way, u: d.dot(r) / k / 2 + 0.5, v: d.dot(up) / k / 2 + 0.5 };
}

/** `SEA` is defined for the water, which knows better what is hidden: anything seen that stands higher than the waves was in the way. */
const PAINT = /* glsl */ `
uniform sampler2D uPics, uDeep; uniform vec3 uEye[5], uDark; uniform float uTexel;
// Colour from one picture, and in w how much that picture can be trusted here.
vec4 pic(int i, vec3 p) {
  vec3 d = p - uEye[i], f = i == 0 ? vec3(0.0, 0.0, -1.0) : i == 1 ? vec3(1.0, 0.0, 0.0) : i == 2 ? vec3(0.0, 0.0, 1.0) : i == 3 ? vec3(-1.0, 0.0, 0.0) : vec3(0.0, -1.0, 0.0), r = i == 4 ? vec3(1.0, 0.0, 0.0) : cross(f, vec3(0.0, 1.0, 0.0)), u = i == 4 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
  float z = dot(d, f); if (z < 0.02) return vec4(0.0); vec2 q = vec2(dot(d, r), dot(d, u)) / (z * ${WIDER.toFixed(3)}); float e = max(abs(q.x), abs(q.y)); if (e > 1.0) return vec4(0.0);
  vec2 t = (clamp(q * 0.5 + 0.5, uTexel, 1.0 - uTexel) + vec2(float(i - (i / ${COLS}) * ${COLS}), float(i / ${COLS}))) / vec2(${COLS}.0, ${ROWS}.0);
  float s = textureLod(uDeep, t, 0.0).r, seen = ${(NEAR * FAR).toFixed(1)} / (${FAR.toFixed(1)} - s * ${(FAR - NEAR).toFixed(1)}); // how far off whatever the camera saw there was
#ifdef SEA
  float up = uEye[i].y * (1.0 - seen / z), hid = smoothstep(0.35, 0.8, up); vec3 c = textureLod(uPics, t, 0.0).rgb;
  if (hid > 0.0) { // what was in the way gives its place to open water from the same picture, as far off as this is, or failing that from under the boat
    vec4 a = vec4(0.0); for (int k = 0; k < 12; k++) { float o = (float(k / 2) + 1.0) * 0.045 * (k - (k / 2) * 2 == 0 ? 1.0 : -1.0), x = q.x * 0.5 + 0.5 + o; if (x < 0.02 || x > 0.98) continue; vec2 n = vec2(t.x + o / ${COLS}.0, t.y); float sn = textureLod(uDeep, n, 0.0).r, zn = ${(NEAR * FAR).toFixed(1)} / (${FAR.toFixed(1)} - sn * ${(FAR - NEAR).toFixed(1)}); float open = (1.0 - smoothstep(0.1, 0.35, uEye[i].y * (1.0 - zn / z))) / (1.0 + float(k / 2)) + 1e-5; a += vec4(textureLod(uPics, n, 0.0).rgb * open, open); }
    vec3 under = textureLod(uPics, vec2(1.5 / ${COLS}.0, 1.5 / ${ROWS}.0), 0.0).rgb; c = mix(c, mix(under, a.rgb / a.a, smoothstep(0.0, 0.12, a.a)), hid); }
  return vec4(c, smoothstep(1.0, ${(1 / WIDER).toFixed(4)}, e) + 1e-4); }
#else
  float hid = smoothstep(0.0, 1.0, (z - seen * 1.05 - 0.9) / (1.2 + z * 0.05)) * (1.0 - smoothstep(150.0, 500.0, z)); return vec4(mix(textureLod(uPics, t, 0.0).rgb, uDark, hid * 0.86), smoothstep(1.0, ${(1 / WIDER).toFixed(4)}, e) + 1e-4); }
#endif
vec3 painted(vec3 p) { vec4 a = vec4(0.0); for (int i = 0; i < 5; i++) { vec4 c = pic(i, p); a += vec4(c.rgb * c.a, c.a); } return a.a > 0.0 ? a.rgb / a.a : uDark; }
`;

export class Surround {
  /** Paints anything solid. */ readonly paint: THREE.ShaderMaterial; readonly water: THREE.Mesh; private pics: THREE.WebGLRenderTarget; private cam = new THREE.PerspectiveCamera((2 * Math.atan(WIDER) * 180) / Math.PI, 1, NEAR, FAR); private eyes = WAYS.map(() => new THREE.Vector3()); private next = 0; private size: number; private taken = 0; private m = new THREE.Matrix4(); private back = new THREE.Vector3();

  constructor(size: number, hull: Record<string, THREE.IUniform>) {
    this.size = size; this.pics = new THREE.WebGLRenderTarget(size * COLS, size * ROWS, { type: THREE.HalfFloatType }); this.pics.depthTexture = new THREE.DepthTexture(size * COLS, size * ROWS, THREE.UnsignedIntType); this.pics.scissorTest = true;
    const u = { uPics: { value: this.pics.texture }, uDeep: { value: this.pics.depthTexture }, uEye: { value: this.eyes }, uDark: { value: new THREE.Vector3(0.012, 0.018, 0.03) }, uTexel: { value: 1 / size }, uMid: { value: new THREE.Vector4() } };
    this.paint = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: `#include <common>\n#include <batching_pars_vertex>\nvarying vec3 vP; void main() {\n#include <batching_vertex>\nvec4 w = vec4(position, 1.0);\n#ifdef USE_BATCHING\nw = batchingMatrix * w;\n#endif\n#ifdef USE_INSTANCING\nw = instanceMatrix * w;\n#endif\nw = modelMatrix * w; vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: `varying vec3 vP; uniform vec4 uMid; ${PAINT} void main() {
      // Cut away whatever stands between you and the boat, or roofs her over.
      vec3 a = uMid.xyz - cameraPosition, q = vP - cameraPosition; float L = length(a), t = dot(q, a) / L; if (vP.y > 0.45 && (t < L - 1.5 && length(q - a * t / L) < uMid.w * (0.25 + 0.75 * t / L) || vP.y > uMid.y + 4.0 && length(vP.xz - uMid.xz) < uMid.w * 3.6)) discard;
      gl_FragColor = vec4(painted(vP), 1.0); }` });
    const pos: number[] = [0, 0, 0], idx: number[] = [], rings = 40, seg = 64; for (let i = 1; i <= rings; i++) for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, R = 30 * (i / rings) + 25_000 * Math.pow(i / rings, 8); pos.push(Math.cos(a) * R, 0, Math.sin(a) * R); }
    for (let k = 0; k < seg; k++) idx.push(0, 1 + ((k + 1) % seg), 1 + k); for (let i = 0; i < rings - 1; i++) for (let k = 0; k < seg; k++) { const a = 1 + i * seg + k, b = 1 + i * seg + ((k + 1) % seg); idx.push(a, b, a + seg, b, b + seg, a + seg); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    // The water she sits in is left out, as in the full view, or it would show inside the hull.
    this.water = new THREE.Mesh(g, new THREE.ShaderMaterial({ defines: { SEA: '' }, uniforms: { ...u, ...hull }, vertexShader: 'varying vec3 vP; varying vec2 vQ; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vQ = vec2(w.x, -w.z); vD = length(position.xz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vP; varying vec2 vQ; varying float vD; uniform vec4 uShip; uniform vec3 uAtt; ${BOW_GLSL} ${HULL_GLSL} ${PAINT} void main() { ${CUT_GLSL} gl_FragColor = vec4(painted(vP), 1.0); }` })); (this.water.material as THREE.Material).allowOverride = false; this.water.frustumCulled = false; this.water.visible = false;
  }
  /** Forgets the old pictures, so the first look is all new. */
  fresh() { this.taken = 0; }
  /** True once there is a picture every way. */
  get ready() { return this.taken >= WAYS.length; }
  /** Takes one picture, or with `all` as many as are still missing. `before` gets the sea ready for each one. */
  take(r: THREE.WebGLRenderer, x: number, y: number, z: number, before: (cam: THREE.PerspectiveCamera) => void, scene: THREE.Scene, all = true) {
    const n = this.ready || !all ? 1 : WAYS.length - this.taken, t = this.pics, s = this.size, c = this.cam;
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (i + 1) % WAYS.length; this.taken++; const [f, right, up] = WAYS[i]; this.eyes[i].set(x, y, z); c.position.set(x, y, z); c.quaternion.setFromRotationMatrix(this.m.makeBasis(right, up, this.back.copy(f).negate())); c.updateMatrixWorld();
      t.viewport.set((i % COLS) * s, Math.floor(i / COLS) * s, s, s); t.scissor.copy(t.viewport); before(c); r.setRenderTarget(t); r.clear(); r.render(scene, c);
    }
    r.setRenderTarget(null);
  }
  /** What the pictures cannot show is this dark, in the light of the scene. */
  dark(v: THREE.Vector3) { (this.paint.uniforms.uDark.value as THREE.Vector3).copy(v); }
  /** Where the boat is, and how far round her to keep clear. */
  middle(x: number, y: number, z: number, r: number) { (this.paint.uniforms.uMid.value as THREE.Vector4).set(x, y, z, r); }
  layers(l: THREE.Layers) { this.cam.layers.mask = l.mask; }
  dispose() { this.pics.depthTexture?.dispose(); this.pics.dispose(); this.paint.dispose(); this.water.geometry.dispose(); (this.water.material as THREE.Material).dispose(); }
}
