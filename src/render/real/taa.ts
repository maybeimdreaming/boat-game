// Temporal Anti-Aliasing with sub-pixel Halton jitter and upscaling support (G-05a, sharpened in G-05c).
// Behind ?look=next: reprojects history via scene depth, clips in 3x3 YCoCg variance space,
// and coordinates with MotionGuard (G-05b) so rain, ropes, spray, and camera flight never smear.
import * as THREE from 'three';

import { next } from '../look.ts';
import { BASE_FEEDBACK, MotionGuard, cameraCutDetected } from './motion.ts';

/**
 * 8-sample Halton(2, 3) sub-pixel jitter sequence centered to exact zero mean within [-0.5, 0.5].
 * Derived from 1-indexed Halton(2, 3) samples with exact mean removal (mean_x = 57/128, mean_y = 1/2)
 * so stationary geometry exhibits zero sub-pixel drift over the 8-frame cycle.
 */
export const HALTON_23: readonly (readonly [number, number])[] = [
  [1 / 2 - 57 / 128, 1 / 3 - 0.5],
  [1 / 4 - 57 / 128, 2 / 3 - 0.5],
  [3 / 4 - 57 / 128, 1 / 9 - 0.5],
  [1 / 8 - 57 / 128, 4 / 9 - 0.5],
  [5 / 8 - 57 / 128, 7 / 9 - 0.5],
  [3 / 8 - 57 / 128, 2 / 9 - 0.5],
  [7 / 8 - 57 / 128, 5 / 9 - 0.5],
  [1 / 16 - 57 / 128, 8 / 9 - 0.5],
];

/** Recommended internal render-scale multiplier when temporal upscaling is paired with TAA. */
export const TAA_RENDER_SCALE = 0.85;

/**
 * Returns the NDC sub-pixel jitter `[jx, jy]` for `frame` at render dimensions `(width, height)`.
 * Adding `[jx, jy]` to `cam.projectionMatrix.elements[8]` and `[9]` shifts samples by at most half a pixel.
 */
export function haltonJitter(frame: number, width: number, height: number): [number, number] {
  const n = HALTON_23.length;
  const idx = ((Math.trunc(frame) % n) + n) % n;
  const [ox, oy] = HALTON_23[idx];
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return [(ox * 2) / w, (oy * 2) / h];
}

const TAA_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** How much sharpness is put back into history read from between pixels. Its neighbours bound it, so it cannot ring. */
export const SHARP_HISTORY = 0.08;

export const TAA_FS = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uCur;
uniform sampler2D uHist;
uniform sampler2D uDepth;
uniform float uHasDepth;
uniform mat4 uBack;
uniform mat4 uAboard;
uniform mat4 uAboardBack;
uniform vec3 uCraftHalf;
uniform vec2 uTexel;
uniform vec2 uHistTexel;
uniform vec2 uJitterUv;
uniform float uFeedback;
uniform float uGamma;
uniform float uExposure;

vec3 safeColor(vec3 c) {
  c = vec3(c.r == c.r ? c.r : 0.0, c.g == c.g ? c.g : 0.0, c.b == c.b ? c.b : 0.0);
  return clamp(c, vec3(0.0), vec3(60.0));
}

// Blending happens on colours about as bright as the screen will show them. In raw light a bright sky swamps a dark roof, and
// an edge that is half of each comes out all sky: a stair step again.
vec3 tonemap(vec3 c) {
  c *= uExposure;
  return c / (1.0 + max(c.r, max(c.g, c.b)));
}

vec3 untonemap(vec3 c) {
  return c / (max(1.0 - max(c.r, max(c.g, c.b)), 1e-4) * uExposure);
}

vec3 rgb2ycocg(vec3 c) {
  float y  =  0.25 * c.r + 0.5 * c.g + 0.25 * c.b;
  float co =  0.5  * c.r             - 0.5  * c.b;
  float cg = -0.25 * c.r + 0.5 * c.g - 0.25 * c.b;
  return vec3(y, co, cg);
}

vec3 ycocg2rgb(vec3 c) {
  float t = c.x - c.z;
  return max(vec3(0.0), vec3(t + c.y, c.x + c.z, t - c.y));
}

// Pulls what was there before toward what is there now, until it fits among its neighbours, so moving things leave no ghost.
vec3 clipAABB(vec3 boxMin, vec3 boxMax, vec3 q) {
  vec3 center = 0.5 * (boxMax + boxMin);
  vec3 extent = max(0.5 * (boxMax - boxMin), vec3(1e-4));
  vec3 vClip = q - center;
  vec3 aUnit = abs(vClip / extent);
  float maUnit = max(aUnit.x, max(aUnit.y, aUnit.z));
  return maUnit > 1.0 ? center + vClip / maUnit : q;
}

// 5-tap Catmull-Rom history fetch: keeps fine rails and lettering sharp when the picture moves by part of a pixel.
vec3 sampleHistoryCatmullRom(sampler2D tex, vec2 uv, vec2 texel) {
  vec2 texSize = 1.0 / max(texel, vec2(1e-6));
  vec2 samplePos = uv * texSize;
  vec2 tc1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - tc1;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  vec2 w0 = f2 - 0.5 * (f3 + f);
  vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
  vec2 w3 = 0.5 * (f3 - f2);
  vec2 w2 = 1.0 - w0 - w1 - w3;

  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(w12, vec2(1e-5));

  vec2 tc0 = (tc1 - 1.0) * texel;
  vec2 tc3 = (tc1 + 2.0) * texel;
  vec2 tc12 = (tc1 + offset12) * texel;

  vec3 up = safeColor(texture2D(tex, vec2(tc12.x, tc0.y)).rgb), down = safeColor(texture2D(tex, vec2(tc12.x, tc3.y)).rgb);
  vec3 left = safeColor(texture2D(tex, vec2(tc0.x, tc12.y)).rgb), right = safeColor(texture2D(tex, vec2(tc3.x, tc12.y)).rgb);
  vec3 mid = safeColor(texture2D(tex, tc12).rgb);
  vec3 result = up * (w12.x * w0.y) + left * (w0.x * w12.y) + mid * (w12.x * w12.y) + right * (w3.x * w12.y) + down * (w12.x * w3.y);
  float weightSum = (w12.x * w0.y) + (w0.x * w12.y) + (w12.x * w12.y) + (w3.x * w12.y) + (w12.x * w3.y);
  result /= max(weightSum, 1e-4);
  // Each fetch between pixels still loses a little, and a moving picture is fetched again every frame, so put that much back.
  vec2 between = f * (1.0 - f) * 4.0;
  result += (mid - (up + down + left + right) * 0.25) * (between.x + between.y) * ${SHARP_HISTORY};
  return max(vec3(0.0), result);
}

void main() {
  // This frame's own sample, as drawn. It must never be read between pixels to undo the jitter: that blurs every frame by a
  // different amount, and is what smeared signs. The jitter cancels out by itself as frames add up.
  vec3 cur = safeColor(texture2D(uCur, vUv).rgb);
  if (uFeedback <= 0.001) {
    gl_FragColor = vec4(cur, 1.0);
    return;
  }

  // Go by the nearest thing in 3x3, so thin masts and rails are not dragged along with what is behind them.
  vec2 bestUv = vUv + uJitterUv;
  float minDepth = 0.999;
  if (uHasDepth > 0.5) {
    minDepth = 1.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 at = vUv + vec2(float(x), float(y)) * uTexel;
        float d = texture2D(uDepth, clamp(at, uTexel * 0.5, 1.0 - uTexel * 0.5)).r;
        if (d < minDepth) { minDepth = d; bestUv = at + uJitterUv; }
      }
    }
  }

  // Where that point was in the last frame. The world stands still; the player's own boat carries what is aboard along with it.
  vec4 here = vec4(bestUv * 2.0 - 1.0, minDepth * 2.0 - 1.0, 1.0);
  vec4 prevClip = uBack * here;
  if (uCraftHalf.x > 0.0) {
    vec4 q = uAboard * here;
    vec3 aboard = q.xyz / (abs(q.w) > 1e-9 ? q.w : 1e-9);
    if (abs(aboard.x) < uCraftHalf.x && abs(aboard.z) < uCraftHalf.z && aboard.y > 0.12 && aboard.y < uCraftHalf.y) prevClip = uAboardBack * here;
  }
  prevClip *= sign(prevClip.w);
  vec2 bestPrevUv = (prevClip.xy / (abs(prevClip.w) > 1e-6 ? prevClip.w : 1e-6)) * 0.5 + 0.5;
  vec2 move = bestUv - bestPrevUv;
  vec2 velPx = move / max(uTexel, vec2(1e-5));
  float velMag = length(velPx);
  // Less than a fiftieth of a pixel is rounding. Left in, it would resample a still picture every frame.
  if (velMag < 0.02) { move = vec2(0.0); velMag = 0.0; }
  vec2 prevUv = vUv - move;

  bool inBounds = prevUv.x >= 0.0 && prevUv.x <= 1.0 && prevUv.y >= 0.0 && prevUv.y <= 1.0;
  if (!inBounds) {
    gl_FragColor = vec4(cur, 1.0);
    return;
  }

  // What the 3x3 pixels round it hold, each read at its centre.
  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  vec3 nbMin = vec3(1e5);
  vec3 nbMax = vec3(-1e5);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 nbUv = clamp(vUv + vec2(float(x), float(y)) * uTexel, uTexel * 0.5, 1.0 - uTexel * 0.5);
      vec3 s = rgb2ycocg(tonemap(safeColor(texture2D(uCur, nbUv).rgb)));
      m1 += s;
      m2 += s * s;
      nbMin = min(nbMin, s);
      nbMax = max(nbMax, s);
    }
  }
  vec3 mean = m1 / 9.0;
  vec3 stdDev = sqrt(max(vec3(0.0), m2 / 9.0 - mean * mean));
  vec3 boxMin = max(nbMin, mean - uGamma * stdDev);
  vec3 boxMax = min(nbMax, mean + uGamma * stdDev);

  vec3 hist = rgb2ycocg(tonemap(sampleHistoryCatmullRom(uHist, prevUv, uHistTexel)));
  vec3 kept = clipAABB(boxMin, boxMax, hist);

  // Trust the past less where it did not fit, and where the picture moves: there it has been read from between pixels again and
  // again, and with several samples a pixel to start with, four or five frames are enough.
  float alpha = uFeedback * mix(1.0, 0.75, smoothstep(0.02, 1.0, velMag));
  alpha *= mix(1.0, 0.6, smoothstep(0.03, 0.25, length(hist - kept)));

  vec3 now = rgb2ycocg(tonemap(cur));
  gl_FragColor = vec4(safeColor(untonemap(ycocg2rgb(mix(now, kept, clamp(alpha, 0.0, 0.95))))), 1.0);
}
`;

/**
 * Temporal Anti-Aliasing resolve pass with ping-pong HalfFloat history targets.
 * Completely inert (zero render target allocations, clean no-op) when `enabled` is false (i.e. `!next()`).
 */
export class TAA {
  readonly enabled: boolean;
  readonly material: THREE.ShaderMaterial;
  frame = 0;
  width = 0;
  height = 0;
  srcWidth = 0;
  srcHeight = 0;
  /**
   * How much of a pixel the jitter moves over. Multisampling has already spread its samples over the pixel, so a whole pixel of
   * jitter on top would widen every edge and blur lettering. Leaves are cut out of pictures once a pixel, which multisampling
   * does nothing for, so they still need more of it than the gaps between samples.
   */
  spread = 1;
  /** Frames blended since the last reset. The first few count evenly, so a picture settles in four or five. */
  private age = 0;

  private targets: [THREE.WebGLRenderTarget | null, THREE.WebGLRenderTarget | null] = [null, null];
  private writeIndex = 0;
  private dirty = true;
  private jittered = false;

  private scene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);

  private unjitteredProj = new THREE.Matrix4();
  private unjitteredProjInv = new THREE.Matrix4();
  private curViewProj = new THREE.Matrix4();
  private invViewProj = new THREE.Matrix4();
  private prevViewProj = new THREE.Matrix4();
  /** From the world onto the last picture. */
  private back = new THREE.Matrix4();
  private curPos = new THREE.Vector3();
  private prevPos = new THREE.Vector3();
  private curForward = new THREE.Vector3(0, 0, -1);
  private prevForward = new THREE.Vector3(0, 0, -1);
  private curJitterUv = new THREE.Vector2(0, 0);
  private hasPrev = false;
  private lastMotionStamp = -1;

  constructor(enabled = next()) {
    this.enabled = enabled;
    this.blank.needsUpdate = true;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uCur: { value: this.blank },
        uHist: { value: this.blank },
        uDepth: { value: this.blank },
        uHasDepth: { value: 0 },
        uBack: { value: new THREE.Matrix4() },
        uAboard: { value: new THREE.Matrix4() },
        uAboardBack: { value: new THREE.Matrix4() },
        uCraftHalf: { value: new THREE.Vector3() },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uHistTexel: { value: new THREE.Vector2(1, 1) },
        uJitterUv: { value: new THREE.Vector2(0, 0) },
        uFeedback: { value: 0 },
        uGamma: { value: 1.0 },
        uExposure: { value: 1.0 },
      },
      vertexShader: TAA_VS,
      fragmentShader: TAA_FS,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Returns the current unjittered projection matrix saved by `applyJitter`. */
  get savedProjection(): THREE.Matrix4 {
    return this.unjitteredProj;
  }

  /** Returns the most recently written history render target, or null if not yet allocated. */
  get historyTarget(): THREE.WebGLRenderTarget | null {
    return this.targets[1 - this.writeIndex];
  }

  /** True when jitter is currently applied to a camera projection matrix. */
  get isJittered(): boolean {
    return this.jittered;
  }

  /** UV-space jitter offset `[jx * 0.5, jy * 0.5]` applied to the current frame. */
  get jitterUv(): THREE.Vector2 {
    return this.curJitterUv;
  }

  /**
   * Lazily allocates or resizes the ping-pong HalfFloat history targets.
   * Supports optional `(outW, outH)` for temporal upscaling (rendering smaller, resolving larger).
   */
  resize(w: number, h: number, outW = w, outH = h) {
    if (!this.enabled) return;
    const SW = Math.max(2, Math.round(w));
    const SH = Math.max(2, Math.round(h));
    const W = Math.max(2, Math.round(outW));
    const H = Math.max(2, Math.round(outH));
    if (this.targets[0] && this.width === W && this.height === H && this.srcWidth === SW && this.srcHeight === SH) {
      return;
    }

    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    };

    if (!this.targets[0] || !this.targets[1]) {
      this.targets[0] = new THREE.WebGLRenderTarget(W, H, opts);
      this.targets[1] = new THREE.WebGLRenderTarget(W, H, opts);
    } else {
      this.targets[0].setSize(W, H);
      this.targets[1].setSize(W, H);
    }

    this.width = W;
    this.height = H;
    this.srcWidth = SW;
    this.srcHeight = SH;
    this.reset();
  }

  /** Sets `spread` for a picture that is drawn with `samples` a pixel. */
  setSamples(samples: number) {
    this.spread = Math.max(1, samples) ** -0.3;
  }

  /** Resets temporal history so the next resolved frame starts clean with zero feedback. */
  reset() {
    this.dirty = true;
    this.hasPrev = false;
    this.frame = 0;
    this.age = 0;
    this.lastMotionStamp = -1;
    this.curJitterUv.set(0, 0);
  }

  /** Pre-compiles the TAA resolve shader ahead of the first frame. */
  warm(r: THREE.WebGLRenderer) {
    if (!this.enabled) return;
    const prev = r.getRenderTarget();
    const u = this.material.uniforms;
    u.uCur.value = this.blank;
    u.uHist.value = this.blank;
    u.uDepth.value = this.blank;
    u.uHasDepth.value = 0;
    u.uJitterUv.value.set(0, 0);
    u.uFeedback.value = 0;
    r.setRenderTarget(this.targets[0]);
    r.compile(this.scene, this.quadCam);
    r.setRenderTarget(prev);
  }

  /**
   * Offsets `cam.projectionMatrix` elements `[8]` and `[9]` by the current frame's Halton sub-pixel jitter
   * scaled by `jitterScale` (`[0, 1]`), records the exact UV-space jitter offset for unjittering in `TAA_FS`,
   * and saves the exact unjittered projection + view-projection matrices for reprojection.
   */
  applyJitter(cam: THREE.PerspectiveCamera, width: number, height: number, jitterScale = 1) {
    if (!this.enabled) return;
    if (this.jittered) this.clearJitter(cam);

    cam.updateMatrixWorld();
    this.unjitteredProj.copy(cam.projectionMatrix);
    this.unjitteredProjInv.copy(cam.projectionMatrixInverse);
    this.curViewProj.multiplyMatrices(this.unjitteredProj, cam.matrixWorldInverse);
    this.invViewProj.copy(this.curViewProj).invert();

    const scale = Number.isFinite(jitterScale) ? Math.max(0, Math.min(1, jitterScale)) : 1;
    if (scale <= 1e-4) {
      this.curJitterUv.set(0, 0);
      this.jittered = false;
      return;
    }

    const [jx, jy] = haltonJitter(this.frame, width, height);
    const sjx = jx * scale * this.spread;
    const sjy = jy * scale * this.spread;
    cam.projectionMatrix.elements[8] += sjx;
    cam.projectionMatrix.elements[9] += sjy;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.curJitterUv.set(sjx * 0.5, sjy * 0.5);
    this.jittered = true;
  }

  /** Restores the exact unjittered `cam.projectionMatrix` saved by `applyJitter`. */
  clearJitter(cam: THREE.PerspectiveCamera) {
    if (!this.enabled || !this.jittered) return;
    cam.projectionMatrix.copy(this.unjitteredProj);
    cam.projectionMatrixInverse.copy(this.unjitteredProjInv);
    this.jittered = false;
  }

  /**
   * Resolves the current jittered HDR frame against reprojected history using 3x3 YCoCg variance clipping.
   * `exposure` is what the last pass multiplies light by, so that edges blend as bright as they are shown.
   * Returns `currentColor` untouched when disabled (`!next()`).
   */
  resolve(
    r: THREE.WebGLRenderer,
    cam: THREE.PerspectiveCamera,
    currentColor: THREE.Texture,
    depthTex: THREE.DepthTexture | null,
    motion?: MotionGuard,
    exposure = 1,
  ): THREE.Texture {
    if (!this.enabled) return currentColor;
    if (this.jittered) this.clearJitter(cam);

    if (!this.targets[0] || !this.targets[1]) {
      const img = currentColor.image as { width?: number; height?: number } | undefined;
      this.resize(img?.width || 4, img?.height || 4);
    }

    const write = this.targets[this.writeIndex]!;
    const read = this.targets[1 - this.writeIndex]!;

    let isCut = this.dirty;
    let feedback = BASE_FEEDBACK;
    let gamma = 1.0;

    if (motion) {
      if (motion.stamp === this.lastMotionStamp) {
        motion.update(cam);
      }
      this.lastMotionStamp = motion.stamp;
      this.curViewProj.copy(motion.curViewProj);
      this.invViewProj.copy(motion.invViewProj);
      isCut = isCut || motion.isCut;
      feedback = isCut ? 0 : motion.blendAlpha;
      gamma = motion.varianceGamma;
      this.back.copy(isCut ? motion.curViewProj : motion.prevViewProj);
    } else {
      cam.updateMatrixWorld();
      this.curViewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this.invViewProj.copy(this.curViewProj).invert();
      this.curPos.setFromMatrixPosition(cam.matrixWorld);
      const e = cam.matrixWorld.elements;
      this.curForward.set(-e[8], -e[9], -e[10]);
      if (this.curForward.lengthSq() > 1e-12) this.curForward.normalize();
      else this.curForward.set(0, 0, -1);

      const cut = cameraCutDetected(
        this.hasPrev ? this.prevPos : null,
        this.curPos,
        this.hasPrev ? this.prevForward : null,
        this.curForward,
      );
      isCut = isCut || cut;
      feedback = isCut ? 0 : BASE_FEEDBACK;
      this.back.copy(isCut ? this.curViewProj : this.prevViewProj);
      this.prevViewProj.copy(this.curViewProj);
      this.prevPos.copy(this.curPos);
      this.prevForward.copy(this.curForward);
      this.hasPrev = true;
    }

    this.age = isCut ? 0 : this.age + 1;
    feedback = Math.min(feedback, this.age / (this.age + 1));

    const u = this.material.uniforms;
    const craft = motion && !isCut ? motion.craftHalf : null;
    u.uCraftHalf.value.set(0, 0, 0);
    if (motion && craft && craft.x > 0) {
      u.uCraftHalf.value.copy(craft);
      u.uAboard.value.multiplyMatrices(motion.toCraft, this.invViewProj);
      u.uAboardBack.value.multiplyMatrices(this.back, motion.craftBack).multiply(this.invViewProj);
    }
    // Multiplied here and not on the card: kilometres from the middle of the map, its numbers are too coarse for part of a pixel.
    u.uBack.value.multiplyMatrices(this.back, this.invViewProj);
    u.uExposure.value = Number.isFinite(exposure) ? Math.max(1e-3, exposure) : 1;
    u.uCur.value = currentColor;
    u.uHist.value = isCut ? currentColor : read.texture;
    u.uDepth.value = depthTex ?? this.blank;
    u.uHasDepth.value = depthTex ? 1 : 0;
    u.uTexel.value.set(1 / Math.max(1, this.srcWidth), 1 / Math.max(1, this.srcHeight));
    u.uHistTexel.value.set(1 / Math.max(1, this.width), 1 / Math.max(1, this.height));
    u.uJitterUv.value.copy(this.curJitterUv);
    u.uFeedback.value = feedback;
    u.uGamma.value = gamma;

    const prevTarget = r.getRenderTarget();
    r.setRenderTarget(write);
    r.render(this.scene, this.quadCam);
    r.setRenderTarget(prevTarget);

    this.curJitterUv.set(0, 0);
    this.writeIndex = 1 - this.writeIndex;
    this.dirty = false;
    this.frame = (this.frame + 1) & 0x7fffffff;
    return write.texture;
  }

  /** Releases both ping-pong render targets, fullscreen geometry, shader material, and fallback texture. */
  dispose() {
    this.targets[0]?.dispose();
    this.targets[1]?.dispose();
    this.targets[0] = null;
    this.targets[1] = null;
    this.quad.geometry.dispose();
    this.material.dispose();
    this.blank.dispose();
    this.width = 0;
    this.height = 0;
    this.srcWidth = 0;
    this.srcHeight = 0;
    this.jittered = false;
    this.reset();
  }
}
