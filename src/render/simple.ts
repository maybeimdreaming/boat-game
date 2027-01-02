// The driving visualisation: a clear v14 schematic world with GPU waves, perception overlays, and planned path.
import * as THREE from 'three';
import { clamp, wrap } from '../sim/world.ts';
import { ROOM_FLEET } from '../sim/wire.ts';
import { waveHeight } from '../sim/physics.ts';
import type { Sim } from '../sim/sim.ts';
import { FOUND } from '../sim/reader.ts';
import { KN } from '../sim/autopilot.ts';
import { CAMERAS } from '../sim/cameras.ts';
import { boatById } from '../sim/boats.ts';
import type { BoatId, BoatSpec } from '../sim/boats.ts';
import type { BoatCosmetics } from '../sim/upgrades.ts';
import { isSmall, isThing, label } from '../sim/traffic.ts';
import type { Vessel } from '../sim/traffic.ts';
import { settle, under } from '../sim/wreck.ts';
import { DAY, themeAt } from './theme.ts';
import type { Theme } from './theme.ts';
import type { Seg } from '../sim/world.ts';
import { SIMPLE_WAVE_GLSL, SIMPLE_WAVE_HEAD, Water } from './simple-water.ts';
import type { WaveUniforms } from './simple-water.ts';
import { Terrain, batch, buildBridges, buildStructures } from './terrain.ts';
import { cutters } from './cutter.ts';
import { Floats } from './flotsam.ts';
import { sights } from './sights.ts';
import { spanDecks } from './spans.ts';
import type { CamMode, Pose, TowTarget, View } from './view.ts';
import { facing, sunAt } from './view.ts';
import { clay, navaid, ownBoat, vessel } from './models.ts';
import { round } from './real/shapes.ts';
import { MarinaStructures } from './real/marina3d.ts';
import { SimpleMoorings, SimplePeople } from './simple-extras.ts';
import { BridgeModel } from './drawbridge.ts';
import { Rain } from './rain.ts';
import { Bags } from './bags.ts';
import type { Rides } from '../sim/rides.ts';
import { REACH, RIDE } from './hazards.ts';
import { WheelSet } from './wheels.ts';

export interface SimpleTag {
  id: string;
  x: number;
  y: number;
  title: string;
  sub: string;
  kind: 'track' | 'focus' | 'goal' | 'spot';
}

const SPREAD = 1.9; // how much wider than the band its soft glow reaches
const DK = { Ring: 0, Track: 1, Berth: 2, Circle: 3, Ahead: 4, Glow: 5, Arrow: 6, Pin: 7 } as const;
const C_AMBER = new THREE.Color(0xff9a1f);
const C_RED = new THREE.Color(0xe83b2a);
const C_ICE = new THREE.Color(0x6eb5ff);

function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.shared) o.geometry.dispose();
  });
}

type StripMode = 'solid' | 'dashed' | 'wake';

/** GPU wave-displaced strip laid along the water surface: solid glowing trajectory, dashed far route, or feathered wake. */
class Strip {
  readonly mesh: THREE.Mesh;
  readonly color = new THREE.Color();
  readonly stopColor = new THREE.Color(0xe8941c);
  private mat: THREE.ShaderMaterial;
  private pos: Float32Array;
  private at: Float32Array;
  private x: Float32Array;
  private y: Float32Array;
  private max: number;
  private mode: StripMode;
  private g = new THREE.BufferGeometry();

  constructor(max: number, order: number, mode: StripMode, waveU: WaveUniforms, lift: number) {
    this.max = max; this.mode = mode;
    this.pos = new Float32Array(max * 15);
    this.at = new Float32Array(max * 20);
    this.x = new Float32Array(max);
    this.y = new Float32Array(max);
    const ix: number[] = [];
    for (let i = 0; i < max - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k; ix.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute('aA', new THREE.BufferAttribute(this.at, 4).setUsage(THREE.DynamicDrawUsage));
    this.g.setIndex(ix);

    const frag = mode === 'solid'
      ? `float x = abs(vA.x) * ${SPREAD.toFixed(2)}, e = max(fwidth(x), 0.02);
         float body = smoothstep(1.0 + e, 1.0 - e, x);
         float rim = smoothstep(0.50, 0.97, x) * body;
         float line = smoothstep(0.90 - e, 0.95, x) * body;
         float halo = pow(clamp((${SPREAD.toFixed(2)} - x) / ${(SPREAD - 1).toFixed(2)}, 0.0, 1.0), 2.4) * (1.0 - body);
         float pulse = 0.5 + 0.5 * sin((vA.y - uFlow - x * 3.0) * 0.24);
         float run = pow(max(0.0, pulse), 6.0) * (1.0 - 0.65 * vA.w);
         float brakePulse = 0.5 + 0.5 * sin(uTime * 4.2 - vA.y * 0.12);
         vec3 baseC = mix(uC, uStop, uYield);
         vec3 hotCruise = mix(vec3(0.38, 0.78, 1.0), vec3(0.56, 0.88, 1.0), vA.w);
         vec3 hotStop = mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.90, 0.62), brakePulse);
         vec3 hot = mix(hotCruise, hotStop, uYield);
         c = mix(baseC * (1.0 - 0.12 * vA.w), hot, clamp(rim * 0.28 + line * 0.52 + run * 0.40 * body + uYield * brakePulse * 0.14, 0.0, 1.0));
         a = vA.z * (body * (0.68 + 0.12 * rim + 0.22 * line + 0.16 * run) + halo * 0.36);`
      : mode === 'dashed'
      ? `float x = abs(vA.x), ex = max(fwidth(x) * 1.4, 0.08);
         float body = smoothstep(1.0 + ex, 1.0 - max(ex, 0.24), x);
         float phase = (vA.y - uFlow) / 18.0, y = fract(phase), ey = clamp(fwidth(phase) * 1.5, 0.02, 0.25);
         float dash = smoothstep(0.0, 0.06 + ey, y) * smoothstep(0.58 + ey, 0.50, y);
         c = mix(uC, vec3(0.45, 0.78, 1.0), 0.28 + 0.18 * (1.0 - x));
         a = vA.z * body * dash * 0.86;`
      : `float x = abs(vA.x);
         float arm = smoothstep(0.24, 0.0, abs(x - 0.72)) * 0.42;
         float core = pow(max(1.0 - x, 0.0), 1.45);
         a = vA.z * (core + arm * (1.0 - x * 0.3));`;

    const bias = mode === 'wake' ? 1.0 : 0.982;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...waveU, uC: { value: this.color }, uStop: { value: this.stopColor }, uFlow: { value: 0 }, uLift: { value: lift }, uYield: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `${SIMPLE_WAVE_HEAD} uniform vec2 uO; uniform float uLift; attribute vec4 aA; varying vec4 vA;
        void main() {
          vec2 q = vec2(position.x, -position.z); float dist = distance(q, uO), h = 0.0; vec2 n = vec2(0.0);
          ${SIMPLE_WAVE_GLSL}
          vA = aA;
          float y = h * clamp(1.25 - dist / 420.0, 0.0, 1.0) + uLift + dist * 0.0030;
          vec4 vp = viewMatrix * vec4(position.x, y, position.z, 1.0);
          vp.xyz *= ${bias.toFixed(3)};
          gl_Position = projectionMatrix * vp;
        }`,
      fragmentShader: `uniform vec3 uC, uStop; uniform float uFlow, uYield, uTime; varying vec4 vA;
        void main() { float a = 0.0; vec3 c = uC;
          ${frag}
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }

  /** pts: [x, y, halfWidth, alpha] per node. Wave height is computed on the GPU. */
  set(pts: number[][], s0 = 0, flow = 0, yieldK = 0, time = 0) {
    const n = Math.min(pts.length, this.max), Xs = this.x, Ys = this.y, solid = this.mode === 'solid';
    let s = s0;
    for (let i = 0; i < n; i++) { Xs[i] = pts[i][0]; Ys[i] = pts[i][1]; }
    round(Xs, Ys, n, solid ? 8 : this.mode === 'dashed' ? 3 : 2);
    for (let i = 0; i < n; i++) {
      const j = Math.max(0, i - 1), q = Math.min(n - 1, i + 1);
      const dx = Xs[q] - Xs[j], dy = Ys[q] - Ys[j], L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L;
      const ax = Xs[i] - Xs[j], ay = Ys[i] - Ys[j], bx = Xs[q] - Xs[i], by = Ys[q] - Ys[i];
      const turn = solid ? (ax * by - ay * bx) / ((Math.hypot(ax, ay) * Math.hypot(bx, by) || 1) * L * 0.5) : 0;
      if (i) s += Math.hypot(ax, ay);
      const w0 = pts[i][2] * (solid ? SPREAD : 1), end = solid ? Math.min(1, (n - 1 - i) / 12) : 1, bend = Math.min(1, Math.abs(turn) * 14);
      const alpha = pts[i][3] * end * end * (3 - 2 * end);
      for (let t = 0; t < 5; t++) {
        const v = t / 2 - 1, idx = i * 5 + t, o3 = idx * 3, o4 = idx * 4;
        const w = solid && v * turn < 0 ? Math.min(w0, 0.9 / Math.max(1e-6, Math.abs(turn))) : w0;
        this.pos[o3] = Xs[i] + nx * w * v; this.pos[o3 + 1] = 0; this.pos[o3 + 2] = -(Ys[i] + ny * w * v);
        this.at[o4] = v; this.at[o4 + 1] = s; this.at[o4 + 2] = alpha; this.at[o4 + 3] = bend;
      }
    }
    this.g.setDrawRange(0, Math.max(0, n - 1) * 24);
    this.g.attributes.position.needsUpdate = this.g.attributes.aA.needsUpdate = true;
    this.mesh.visible = n > 1;
    const u = this.mat.uniforms;
    u.uFlow.value = flow % 1122.05;
    u.uYield.value = yieldK;
    u.uTime.value = time;
  }
}

/** Instanced v14 water-plane overlays in 1 draw call: brackets, velocity chevrons, berth sweep, spots, pin, manual cone, stern glow, anchor circle. */
class SimpleDecals {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private max: number;
  private col: THREE.InstancedBufferAttribute;
  private inf: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p3 = new THREE.Vector3();
  private s3 = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(max: number, waveU: WaveUniforms) {
    this.max = max;
    const g = new THREE.PlaneGeometry(1, 1, 14, 14).rotateX(-Math.PI / 2);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.inf = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    g.setAttribute('aC', this.col); g.setAttribute('aI', this.inf);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...waveU, uTime: { value: 0 }, uNight: { value: 0 } },
      vertexShader: `${SIMPLE_WAVE_HEAD} uniform vec2 uO; attribute vec4 aC, aI; varying vec4 vC, vI; varying vec2 vU;
        void main() {
          vC = aC; vI = aI; vU = vec2(position.x, -position.z) * 2.0;
          vec4 w = instanceMatrix * vec4(position, 1.0);
          vec2 q = vec2(w.x, -w.z); float dist = distance(q, uO), h = 0.0; vec2 n = vec2(0.0);
          ${SIMPLE_WAVE_GLSL}
          w.y = h * clamp(1.25 - dist / 420.0, 0.0, 1.0) + 0.24 + dist * 0.0025;
          vec4 vp = viewMatrix * w; vp.xyz *= 0.985;
          gl_Position = projectionMatrix * vp;
        }`,
      fragmentShader: `uniform float uTime, uNight; varying vec4 vC, vI; varying vec2 vU;
        float rr(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        void main() {
          vec2 sz = vI.yz; float a = 0.0, k = vI.x; vec3 c = vC.rgb; vec2 p = vU * sz * 0.5;
          if (k < 0.5) { // Ring: crisp FSD v14 tracking corner brackets + subtle hairline + inward glow
            float d = rr(p, sz * 0.5 - 0.45, min(sz.x, sz.y) * 0.28), e = max(fwidth(d), 0.02), t = max(0.06, e * 0.85);
            vec2 c2 = sz * 0.5 - abs(p);
            float cn = smoothstep(1.0, 0.55, max(c2.x / (sz.x * 0.34), c2.y / (sz.y * 0.22)));
            float ln = smoothstep(t + e, t - e * 0.2, abs(d));
            float th = smoothstep(t * 2.3 + e, t * 1.7, abs(d + t * 0.8));
            a = max(ln * 0.45, th * cn * 0.96) + step(d, 0.0) * (0.05 + 0.20 * exp(d * 1.1));
          } else if (k < 1.5) { // Track: animated velocity prediction chevrons
            float y = vU.y * 0.5 + 0.5, x = abs(vU.x), pp = max(sz.x * 0.78, 3.2);
            float f = fract((p.y + abs(p.x) * 0.92) / pp - uTime * 0.78), ef = min(fwidth(p.y) / pp * 1.5, 0.28);
            float ch = smoothstep(0.0, 0.06 + ef, f) * smoothstep(0.42 + ef, 0.35, f);
            a = pow(max(1.0 - y, 0.0), 1.15) * smoothstep(0.0, 0.05, y) * (smoothstep(1.0, 0.78, x) * (0.16 + 0.58 * ch) + smoothstep(0.82, 0.94, x) * smoothstep(1.0, 0.96, x) * 0.28);
          } else if (k < 2.5) { // Berth: alignment hull outline, breathing corner brackets & inward sweep
            float tt = p.y / max(0.5, sz.y * 0.5 - 0.9);
            float w = max(0.3, sz.x * 0.5 - 0.8) * sqrt(max(0.0, 1.0 - pow(max(0.0, (tt - 0.02) / 0.98), 2.4)));
            float hd = max(abs(p.x) - w, (abs(tt) - 1.0) * 4.0), eh = max(fwidth(hd), 0.02), in_ = smoothstep(eh, -eh, hd);
            float y = vU.y * 0.5 + 0.5, sw = fract(uTime * 0.44), br = 0.5 + 0.5 * sin(uTime * 2.5);
            float d = rr(p, sz * 0.5 - 0.15 - 0.32 * br, 0.85), e = max(fwidth(d), 0.02);
            vec2 c2 = sz * 0.5 - 0.32 * br - abs(p);
            float cn = step(max(c2.x / (sz.x * 0.30), c2.y / (sz.y * 0.18)), 1.0);
            a = in_ * (0.14 + 0.24 * exp(hd * 1.5) + 0.44 * smoothstep(0.20, 0.0, abs(y - sw)) * (1.0 - sw)) + smoothstep(0.10 + eh, 0.06, abs(hd)) * 0.78 + smoothstep(0.18 + e, 0.10, abs(d)) * cn;
            c = mix(c, c + vec3(0.12, 0.26, 0.14), smoothstep(0.2, 0.0, abs(hd)));
          } else if (k < 3.5) { // Circle: crisp dashed anchor swing ring
            float r = length(vU), e = max(fwidth(r), 0.002), t = max(0.75 / max(sz.x, 1.0), e * 1.2);
            float dash = 0.35 + 0.65 * step(0.45, fract(atan(vU.y, vU.x) * 18.0 / 3.14159));
            a = smoothstep(t + e * 1.5, t * 0.25, abs(r - 0.985)) * dash + 0.045 * step(r, 0.985);
          } else if (k < 4.5) { // Ahead: manual-helm forward trajectory cone with subtle forward scan
            float y = vU.y * 0.5 + 0.5, w = mix(0.58, 1.0, y), x = abs(vU.x) / w;
            float rim = smoothstep(0.14, 0.0, abs(x - 0.92)) * 0.35;
            float scan = 0.82 + 0.18 * sin(p.y * 0.55 - uTime * 3.8);
            a = (pow(max(0.0, 1.0 - x * x), 1.55) * 0.65 + rim) * smoothstep(0.0, 0.20, y) * pow(max(1.0 - y, 0.0), 1.25) * scan;
          } else if (k < 5.5) { // Glow: stern braking/reverse aura
            a = pow(max(0.0, 1.0 - length(vU)), 1.65);
          } else if (k < 6.5) { // Arrow: open-berth bobbing chevron
            vec2 q = vU + vec2(0.0, 0.12 * sin(uTime * 2.6));
            float d = abs(q.y - 0.40 + abs(q.x) * 0.74), e = max(fwidth(d), 0.02);
            a = smoothstep(0.24 + e, 0.24 - e, d) * step(abs(q.x), 0.86);
            c *= 0.88 + 0.20 * smoothstep(-0.2, 0.2, q.x);
          } else { // Pin: tapped destination dot + expanding sonar pulse ring
            float r = length(vU), e = max(fwidth(r), 0.015), pr = fract(uTime * 0.72);
            a = smoothstep(0.28 + e, 0.26, r) + smoothstep(0.10 + e, 0.02, abs(r - (0.32 + 0.62 * pr))) * (1.0 - pr);
          }
          float boost = mix(1.0, 1.15, uNight);
          gl_FragColor = vec4(c * boost, clamp(a, 0.0, 1.0) * vC.a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  begin(time: number, night: number) {
    this.n = 0;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uNight.value = night;
  }
  put(kind: number, x: number, y: number, h: number, w: number, l: number, c: THREE.Color, a: number) {
    if (this.n >= this.max || a < 0.01) return;
    const i = this.n++;
    this.m4.compose(this.p3.set(x, 0, -y), this.q.setFromAxisAngle(this.up, -h), this.s3.set(w, 1, l));
    this.mesh.setMatrixAt(i, this.m4);
    this.col.setXYZW(i, c.r, c.g, c.b, a);
    this.inf.setXYZW(i, kind, w, l, 0);
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = this.col.needsUpdate = this.inf.needsUpdate = true;
    this.mesh.visible = this.n > 0;
  }
}

/** Close-range occupancy / LiDAR sensing points on nearby pier and wall faces. */
class SimpleDots {
  readonly pts: THREE.Points;
  readonly px = { value: 900 };
  private p: Float32Array;
  private c: Float32Array;
  private g = new THREE.BufferGeometry();
  private n = 0;
  private max: number;

  constructor(max: number) {
    this.max = max;
    this.p = new Float32Array(max * 4);
    this.c = new Float32Array(max * 4);
    this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    this.g.setAttribute('aP', new THREE.BufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uPx: this.px },
      vertexShader: `uniform float uPx; attribute vec4 aP, aC; varying vec4 vC;
        void main() { vec4 p = viewMatrix * vec4(aP.xyz, 1.0); vC = aC; gl_PointSize = clamp(aP.w * uPx / max(-p.z, 0.5), 1.5, 48.0); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec4 vC;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float m = smoothstep(1.0, 0.45, r); gl_FragColor = vec4(vC.rgb, vC.a * m);
          #include <colorspace_fragment>
        }`,
    });
    this.pts = new THREE.Points(this.g, mat);
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 6;
    this.pts.visible = false;
  }

  begin() { this.n = 0; }
  put(x: number, y: number, z: number, s: number, r: number, g: number, b: number, a: number) {
    if (this.n >= this.max) return;
    const i = this.n++ * 4;
    this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z; this.p[i + 3] = s;
    this.c[i] = r; this.c[i + 1] = g; this.c[i + 2] = b; this.c[i + 3] = a;
  }
  end() {
    this.g.setDrawRange(0, this.n);
    this.g.attributes.aP.needsUpdate = this.g.attributes.aC.needsUpdate = true;
    this.pts.visible = this.n > 0;
  }
}

/** Subtle perception envelope of all her cameras floating on the water around the own boat, matching `CAMERAS` FOVs. */
class PerceptionFan {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(waveU: WaveUniforms) {
    const R = 44;
    const g = new THREE.PlaneGeometry(R * 2, R * 2, 24, 24).rotateX(-Math.PI / 2);
    // Visual envelope radius per camera: narrow forward telephoto extends furthest, wide bow next, side/stern balanced.
    const camGLSL = CAMERAS.map((c, i) => {
      const reach = i === 0 ? 41.0 : c.fisheye ? 13.0 : 24.0;
      const half = (c.fov * 0.5).toFixed(4);
      const az = c.a.toFixed(4);
      return `{ float da = abs(atan(sin(ang - ${az}), cos(ang - ${az}))); float w = smoothstep(${half} + 0.035, ${half} - 0.025, da); float rim = smoothstep(0.026, 0.0, abs(da - ${half})) * step(r, ${reach.toFixed(1)}); float rFall = smoothstep(${reach.toFixed(1)}, ${reach.toFixed(1)} * 0.22, r); lobe = max(lobe, w * rFall * ${i === 0 ? '0.90' : '0.58'}); edge = max(edge, rim * rFall); }`;
    }).join('\n');

    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...waveU, uBoat: { value: new THREE.Vector3() }, uC: { value: new THREE.Color(0x2467f4) }, uTime: { value: 0 }, uNight: { value: 0 }, uAlpha: { value: 1 } },
      vertexShader: `${SIMPLE_WAVE_HEAD} uniform vec2 uO; uniform vec3 uBoat; varying vec2 vL;
        void main() {
          float sh = sin(uBoat.z), ch = cos(uBoat.z);
          // local position.x = starboard, -position.z = forward
          vec2 loc = vec2(position.x, -position.z); vL = loc;
          vec2 q = vec2(uBoat.x + loc.y * sh + loc.x * ch, uBoat.y + loc.y * ch - loc.x * sh);
          float dist = distance(q, uO), h = 0.0; vec2 n = vec2(0.0);
          ${SIMPLE_WAVE_GLSL}
          float y = h * clamp(1.25 - dist / 420.0, 0.0, 1.0) + 0.16 + dist * 0.002;
          vec4 vp = viewMatrix * vec4(q.x, y, -q.y, 1.0); vp.xyz *= 0.992;
          gl_Position = projectionMatrix * vp;
        }`,
      fragmentShader: `uniform vec3 uC; uniform float uTime, uNight, uAlpha; varying vec2 vL;
        void main() {
          float r = length(vL);
          if (r < 4.5 || r > 43.0) discard;
          float ang = atan(vL.x, vL.y); // 0 = bow, +PI/2 = starboard
          float lobe = 0.0, edge = 0.0;
          ${camGLSL}
          float inner = smoothstep(5.0, 8.8, r);
          float ring1 = smoothstep(0.22, 0.04, abs(r - 13.0)) * 0.42;
          float ring2 = smoothstep(0.24, 0.04, abs(r - 24.0)) * 0.30;
          float sweep = 0.88 + 0.12 * sin(r * 0.35 - uTime * 2.0);
          float baseA = (lobe * 0.20 * sweep + edge * 0.24 + (ring1 + ring2) * step(0.05, lobe)) * inner;
          float a = baseA * mix(0.68, 0.95, uNight) * uAlpha;
          vec3 c = mix(uC, vec3(0.55, 0.82, 1.0), 0.35 * uNight + 0.25 * edge);
          gl_FragColor = vec4(c, clamp(a, 0.0, 0.34));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  theme(t: Theme) {
    this.mat.uniforms.uC.value.set(t.path);
    this.mat.uniforms.uNight.value = t.night ?? (t.name === 'night' ? 1 : 0);
  }

  update(x: number, y: number, h: number, time: number, alpha: number) {
    this.mat.uniforms.uBoat.value.set(x, y, h);
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uAlpha.value = alpha;
    this.mesh.visible = alpha > 0.02;
  }
}

/** 3D animated directional turn chevron floating over the upcoming route turn. */
function makeTurnSign(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uA: { value: 0 }, uDir: { value: 1 }, uC: { value: new THREE.Color(0x2467f4) } },
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uC; uniform float uTime, uA, uDir; varying vec2 vU;
      void main() {
        float x = uDir > 0.0 ? vU.x : 1.0 - vU.x;
        float s = x * 4.6 - (1.0 - abs(vU.y * 2.0 - 1.0)) * 0.95, i = floor(s), f = fract(s), e = max(fwidth(s), 0.02);
        float on = step(0.0, s) * step(s, 3.65);
        float bar = smoothstep(0.0, e, f) * smoothstep(0.60 + e, 0.60, f) * on;
        float run = 0.45 + 0.55 * pow(max(0.0, cos((i / 4.0 - uTime * 0.9) * 6.2832)), 2.0);
        vec3 col = mix(uC, vec3(0.80, 0.92, 1.0), 0.72 * run);
        gl_FragColor = vec4(col, clamp(bar * uA * (0.58 + 0.42 * run), 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.42), mat);
  m.frustumCulled = false; m.renderOrder = 5; m.visible = false;
  return m;
}

/** Translucent destination beacon column tuned for both Day and Night themes. */
function makeBeacon(): THREE.Mesh {
  const g = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uC: { value: new THREE.Color(0x2467f4) }, uTime: { value: 0 }, uA: { value: 1 }, uNight: { value: 0 } },
    vertexShader: `varying float vY; varying vec3 vN, vV;
      void main() { vY = position.y; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(vec3(position.x, 0.0, position.z)); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uC; uniform float uTime, uA, uNight; varying float vY; varying vec3 vN, vV;
      void main() {
        float e = pow(abs(dot(normalize(vN), normalize(vec3(vV.x, 0.0, vV.z)))), 1.35);
        float scan = 0.40 + 0.10 * sin(vY * 36.0 - uTime * 3.0);
        float a = pow(max(1.0 - vY, 0.0), 2.0) * e * scan * mix(0.62, 0.85, uNight) * uA;
        vec3 col = mix(uC, vec3(0.68, 0.86, 1.0), 0.25 + 0.25 * (1.0 - vY));
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.85));
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.renderOrder = 5; m.visible = false;
  return m;
}

/** The clear, v14 schematic view: muted shapes, GPU waves, perception overlays, and the plan. */
export class SimpleView implements View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(46, 1, 1, 9000);
  spots: View['spots'] = [];
  pin: View['pin'] = null;
  tags: SimpleTag[] = [];
  show = { labels: true, sensing: true };
  turn: { x: number; y: number; h: number; d: number } | null = null;
  rides: Rides | null = null;
  orbit = 0;
  tilt = 0;
  zoom = 1;

  private sim: Sim;
  private water: Water;
  private terrain: Terrain;
  private boatId: BoatId;
  private spec: BoatSpec;
  private customHull: number | null = null;
  private legs: WheelSet | null = null; /** How far the camera has been carried up with her, ashore. */ private lift = 0;
  private own = new THREE.Group();
  private ownModel: THREE.Group;
  private ghost: THREE.Group;
  private pathNear: Strip;
  private pathFar: Strip;
  private wake: Strip;
  private decals: SimpleDecals;
  private lidar = new SimpleDots(1400);
  private fan: PerceptionFan;
  private beam = makeBeacon();
  private sign = makeTurnSign();
  private hemi = new THREE.HemisphereLight(0xffffff, 0x9aa4ad, 1.5);
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private m = {
    body: clay(), glass: clay({ color: 0x22272d }), deck: clay({ color: 0xb9aa94 }),
    ghost: clay(), ghostD: clay(), focus: clay(), focusD: clay(),
    pier: clay(), bridge: clay(), gate: clay(),
    red: clay({ color: 0xd33b32 }), green: clay({ color: 0x1f9a56 }), yellow: clay({ color: 0xe2b007 }),
    white: clay({ color: 0xf2f2f2 }), mixed: clay({ color: 0xb06a60 }), amber: clay(), rock: clay(),
  };
  private bridgeLine = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
  private gateLine = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
  private ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  private blueMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
  private hazardRingGeo = new THREE.RingGeometry(0.86, 1, 32).rotateX(-Math.PI / 2);
  private floats = new Floats(() => clay({ vertexColors: true }));
  private vessels = new Map<number, { g: THREE.Group; v: Vessel; focus: boolean; kind: Vessel['kind'] }>();
  private aids: { g: THREE.Object3D; x: number; y: number; b: boolean; r: number }[] = [];
  private dome: THREE.Mesh;
  private domeU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } };
  private moorings: SimpleMoorings;
  private people: SimplePeople;
  private spans: BridgeModel[];
  private rain = new Rain(true);
  private bags: Bags;
  private marinas: MarinaStructures;
  private murk = 0;
  private sight = 14_000;
  private grey = new THREE.Color();
  private trail: number[][] = [];
  private th: Theme = DAY;
  private cPath = new THREE.Color(DAY.path);
  private cTrack = new THREE.Color(DAY.focus);
  private cSpot = new THREE.Color(0xffffff);
  private lastTouch = -9;
  private yaw = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camRoll = 0;
  private blend = 1;
  private first = true;
  private pr: number;
  private size: [number, number] = [1, 1];
  private mode: CamMode = 'chase';
  private clock = 0;
  private yieldK = 0;
  private glow = 0;
  private wasSp = 0;
  private lidarT = 0;
  private shake = 0;
  private projV = new THREE.Vector3();
  private tmpTo = new THREE.Vector3();
  private tmpAt = new THREE.Vector3();
  private tmpV = new THREE.Vector3();
  private tmpC = new THREE.Color();
  private tmpS = new THREE.Vector2();
  private terrainMode: 'day' | 'night' | null = null;
  private lastHour = NaN;
  private nearBuf: number[][] = [];
  private farBuf: number[][] = [];
  private ptsBuf: number[][] = [];
  private wakeBuf: number[][] = [];
  private lidarSeen = new Set<Seg>();

  constructor(renderer: THREE.WebGLRenderer, sim: Sim, low: boolean, boatId: BoatId = 'yacht') {
    this.sim = sim; this.renderer = renderer; this.pr = Math.min(devicePixelRatio, low ? 1.5 : 2);
    this.boatId = boatId; this.spec = boatById(boatId);
    const w = sim.world;
    this.water = new Water(w, Math.min(renderer.capabilities.maxTextureSize, low ? 2048 : 4096));
    this.terrain = new Terrain(w);
    this.pathNear = new Strip(150, 3, 'solid', this.water.waveU, 0.42);
    this.pathFar = new Strip(150, 2, 'dashed', this.water.waveU, 0.34);
    this.wake = new Strip(92, 1, 'wake', this.water.waveU, 0.12);
    this.decals = new SimpleDecals(320, this.water.waveU);
    this.fan = new PerceptionFan(this.water.waveU);

    this.ownModel = ownBoat(this.m.body, this.m.glass, this.m.deck, true, boatId);
    this.own.add(this.ownModel);
    this.ghost = ownBoat(this.blueMat, this.blueMat, this.blueMat, false, boatId);
    this.ghost.visible = false;

    this.sun.position.set(-0.5, 0.75, -0.35);
    this.scene.fog = new THREE.Fog(0xffffff, 700, 5200);
    // A quiet studio backdrop: the horizon carries the light, the sky falls away above it.
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: this.domeU,
        vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww; }',
        fragmentShader: 'uniform vec3 a, b; varying vec3 vD; void main() { float h = max(normalize(vD).y, 0.0), n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor = vec4(mix(a, b, 1.0 - exp(-h * 5.5)), 1.0);\n#include <colorspace_fragment>\ngl_FragColor.rgb += (n - 0.5) / 180.0; }',
      }),
    );
    this.dome.frustumCulled = false; this.dome.renderOrder = -5; this.scene.add(this.dome);

    this.scene.add(
      this.water.mesh,
      this.terrain.group,
      buildStructures(w, this.m.pier),
      buildBridges(w, this.m.bridge, this.m.gate, this.bridgeLine, this.gateLine),
      batch(spanDecks(w), this.m.bridge),
      sights(w, { white: this.m.white, dark: this.m.glass, red: this.m.red, steel: this.m.bridge, wood: this.m.deck, blue: this.m.focus, teal: this.m.pier, pink: this.m.pier, yellow: this.m.yellow }).group,
      cutters(w, (o) => clay(o)),
      this.floats.group,
      this.own,
      this.ghost,
      this.fan.mesh,
      this.pathFar.mesh,
      this.pathNear.mesh,
      this.wake.mesh,
      this.decals.mesh,
      this.lidar.pts,
      this.beam,
      this.sign,
      this.hemi,
      this.sun,
      this.rain.mesh,
    );

    this.bags = new Bags(this.m.glass, this.own, boatId);
    this.scene.add(this.bags.group);
    this.marinas = new MarinaStructures(w, boatId, 'simple');
    this.scene.add(this.marinas.group);
    this.moorings = new SimpleMoorings(boatId);
    this.scene.add(this.moorings.group);
    this.people = new SimplePeople(this.own, boatId, w);
    this.scene.add(this.people.group);
    this.spans = sim.bridges.list.map((b) => new BridgeModel(b, { steel: this.m.bridge, road: this.m.focus, stone: this.m.pier, glass: this.m.glass, stripe: this.m.white }));
    for (const s of this.spans) this.scene.add(s.group);

    for (const a of w.meta.navaids) { const g = navaid(!!a.b, this.m[a.k], this.m.pier); this.aids.push({ g, x: a.x, y: a.y, b: !!a.b, r: 1800 }); }
    const rock = new THREE.DodecahedronGeometry(1, 0);
    const shoalDome = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const shoalPost = new THREE.ConeGeometry(0.45, 2.2, 6);
    const shoalMat = new THREE.MeshBasicMaterial({ color: 0xff9a1f, transparent: true, opacity: 0.28, depthWrite: false });
    for (const h of w.meta.hazards) {
      const g = new THREE.Group();
      if (h.awash) {
        const k = new THREE.Mesh(rock, this.m.rock);
        k.scale.set(h.r * 0.6, 1.5, h.r * 0.5);
        g.add(k);
      } else {
        // Submerged shoal / rock / wreck: translucent amber FSD dome + caution cone so EVERY charted obstacle is visible in 3D!
        const d = new THREE.Mesh(shoalDome, shoalMat);
        d.scale.set(Math.max(1.5, h.r * 0.72), 1.15, Math.max(1.5, h.r * 0.72));
        const p = new THREE.Mesh(shoalPost, this.m.amber);
        p.position.y = 1.25;
        g.add(d, p);
      }
      this.aids.push({ g, x: h.x, y: h.y, b: false, r: 520 });
    }
    for (const a of this.aids) { a.g.position.set(a.x, 0, -a.y); a.g.visible = false; this.scene.add(a.g); }

    this.theme(DAY);
  }

  /** Swaps the player's boat and docking ghost model cleanly while keeping bags, ropes, people, and scene state intact. */
  setBoat(id: BoatId) {
    this.marinas.setActiveBoat(id);
    this.moorings.setBoat(id);
    this.people.setBoat(id);
    if (id === this.boatId) return;
    this.boatId = id;
    this.spec = boatById(id);
    this.own.remove(this.ownModel);
    disposeGroup(this.ownModel);
    this.ownModel = ownBoat(this.m.body, this.m.glass, this.m.deck, true, id);
    this.own.add(this.ownModel);

    const wasGhost = this.ghost.visible;
    this.scene.remove(this.ghost);
    disposeGroup(this.ghost);
    this.ghost = ownBoat(this.blueMat, this.blueMat, this.blueMat, false, id);
    this.ghost.visible = wasGhost;
    this.scene.add(this.ghost);

    this.scene.remove(this.bags.group);
    this.bags.dispose();
    this.bags = new Bags(this.m.glass, this.own, id);
    this.scene.add(this.bags.group);
    this.applyBoatTint();
  }

  /** Applies boatyard hull paint override in Simple View. */
  setCosmetics(c?: BoatCosmetics | null) {
    this.customHull = c?.hullColor ?? null;
    this.applyBoatTint();
  }

  /** Blends a hull-color accent into Simple View's clay boat body so all four vessels (and custom paints) stay distinct. */
  private applyBoatTint() {
    const hex = this.customHull ?? this.spec.hullColor;
    this.m.body.color.set(this.th.own).lerp(this.tmpC.set(hex), this.customHull !== null ? 0.42 : 0.22);
  }

  theme(t: Theme) {
    this.th = t; const m = this.m; const night = t.night ?? (t.name === 'night' ? 1 : 0); const day = night < 0.55;
    this.domeU.a.value.set(t.sky); this.domeU.b.value.set(t.zen);
    (this.scene.fog as THREE.Fog).color.set(t.sky);
    this.water.theme(t); this.fan.theme(t);
    if (this.terrainMode !== t.name) { this.terrainMode = t.name; this.terrain.theme(t); this.first = true; }
    (this.terrain.mat as THREE.MeshLambertMaterial).color.set(t.landTint ?? 0xffffff);
    this.applyBoatTint(); m.ghost.color.set(t.ghost); m.ghostD.color.set(t.ghost).multiplyScalar(day ? 0.5 : 0.36);
    m.focus.color.set(t.focus); m.focusD.color.set(t.focus).multiplyScalar(0.45);
    m.pier.color.set(t.pier); m.bridge.color.set(t.bridge); m.gate.color.set(t.gate);
    this.bridgeLine.color.set(t.bridge); this.gateLine.color.set(t.gate);
    m.amber.color.set(t.amber); m.rock.color.set(t.pier).multiplyScalar(0.7);
    this.ringMat.color.set(t.amber); this.blueMat.color.set(t.path);
    this.cPath.set(t.path);
    this.cTrack.set(0x45586c).lerp(this.tmpC.set(0x9cb4cc), night);
    this.cSpot.set(0x2467f4).lerp(this.tmpC.set(0xffffff), night);
    this.pathNear.stopColor.set(t.amber);
    this.wake.color.set(0xffffff).lerp(this.tmpC.set(0x8fa3b2), night);
    (this.beam.material as THREE.ShaderMaterial).uniforms.uC.value.set(t.path);
    (this.beam.material as THREE.ShaderMaterial).uniforms.uNight.value = night;
    (this.sign.material as THREE.ShaderMaterial).uniforms.uC.value.set(t.path);
    this.moorings.setTheme(night > 0.5);
    this.hemi.intensity = t.amb; this.sun.intensity = t.sun;
  }

  setHour(h: number) {
    if (Number.isFinite(this.lastHour) && Math.abs(h - this.lastHour) < 0.02) return;
    this.lastHour = h;
    this.theme(themeAt(h, sunAt(h)[1]));
  }
  jolt(_x: number, _y: number, k: number) { this.shake = Math.max(this.shake, k); }
  artifact() { /* her cabin is solid here, so there is nothing to see */ }
  setTowTarget(target: TowTarget | null) { this.moorings.setTowTarget(target); }
  setCam(m: CamMode) { if (this.boxed) { this.boxed = false; this.marinas.seeThrough(false); this.zoom = 1; this.first = true; } if (m === this.mode) return; this.mode = m; this.orbit = this.tilt = 0; this.zoom = 1; this.blend = 0; }

  /** Drawing small, for a corner of the picture outside. */
  private boxed = false;
  /** Draws the view small onto `out`. It borrows a corner of the shared canvas, so whatever else belongs there has to be drawn after it. */
  inset(out: CanvasRenderingContext2D, pose: Pose, lead: number, dt: number, rate: number) {
    const r = this.renderer, el = r.domElement, pr = r.getPixelRatio(), W = Math.min(out.canvas.width, el.width), H = Math.min(out.canvas.height, el.height);
    if (!this.boxed) { this.free = null; this.setCam('chase'); this.boxed = true; this.marinas.seeThrough(true); this.orbit = this.tilt = 0; this.zoom = 0.74; this.first = true; }
    this.size = [W / pr, H / pr];
    this.cam.clearViewOffset(); this.cam.aspect = W / H; this.cam.fov = 44; this.cam.updateProjectionMatrix();
    this.lidar.px.value = H / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    this.render(pose, lead, dt, rate);
    out.drawImage(el, 0, el.height - H, W, H, 0, 0, out.canvas.width, out.canvas.height);
  }

  resize(w: number, h: number) {
    if (w < 1 || h < 1) return;
    this.size = [w, h];
    const W = Math.max(1, Math.floor(w * this.pr)), H = Math.max(1, Math.floor(h * this.pr));
    const el = this.renderer.domElement;
    if (el.width !== W || el.height !== H || Math.abs(this.renderer.getPixelRatio() - this.pr) > 1e-4) {
      this.renderer.setPixelRatio(this.pr);
      this.renderer.setSize(w, h, false);
    }
    this.cam.aspect = w / h;
    this.cam.fov = this.free ? 34 : w < h ? 58 : 46;
    const [x, y, fw, fh] = this.free ?? [0, 0, 1, 1];
    this.cam.setViewOffset(w, h, (0.5 - x - fw / 2) * w, this.free ? (0.5 - y - fh / 2) * h : Math.min(h * 0.03, 30), w, h); /* keeps the boat clear of whatever is over the picture */
    this.lidar.px.value = (h * this.pr) / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
  }

  /** For the boat's own screen: the part of the picture nothing covers, and which way round her it looks. */
  private free: readonly [number, number, number, number] | null = null;
  private turned = 0.62;
  private lean = 0.32;
  private near = 1;
  survey(free: readonly [number, number, number, number] | null) {
    if (free && !this.free) this.turned = facing(this.sim);
    if (!!free !== !!this.free) { const z = this.zoom; this.zoom = this.near; this.near = z; this.first = true; }
    this.free = free;
    this.resize(...this.size);
  }
  onBoard(x: number, y: number, z: number): [number, number] | null {
    const v = this.tmpV.set(x, y, z).applyMatrix4(this.own.matrixWorld).applyMatrix4(this.cam.matrixWorldInverse);
    if (v.z > -this.cam.near) return null;
    v.applyMatrix4(this.cam.projectionMatrix);
    return [((v.x + 1) / 2) * this.size[0], ((1 - v.y) / 2) * this.size[1]];
  }

  drag(dx: number, dy: number) {
    if (this.free) { this.turned = wrap(this.turned - dx * 0.006); this.lean = clamp(this.lean + dy * 0.004, 0.06, 1.35); return; }
    this.orbit = wrap(this.orbit - dx * 0.006);
    this.tilt = clamp(this.tilt + dy * 0.004, -0.35, 1.1);
    this.lastTouch = this.clock;
  }

  /** Greys the sky and draws the distance in, as far as the weather has. */
  private weather(dt: number, wx: number, wy: number) {
    const w = this.sim.weather; if (!w) return;
    const l = w.here, k = this.first ? 1 : 1 - Math.exp(-dt * 0.9), day = this.th.name === 'day';
    this.murk += (Math.max(l.cloud > 0.35 ? (l.cloud - 0.35) / 0.65 : 0, l.fog) - this.murk) * k;
    this.sight += (l.sight - this.sight) * k;
    const f = this.scene.fog as THREE.Fog, g = this.murk;
    this.grey.set(day ? 0xa9b3ba : 0x1b202b);
    f.color.set(this.th.sky).lerp(this.grey, g * 0.75);
    this.domeU.a.value.copy(f.color);
    this.domeU.b.value.set(this.th.zen).lerp(this.grey, g * 0.8);
    f.far = Math.min(5200, this.sight * 1.05);
    f.near = Math.min(700, f.far * 0.1);
    this.water.haze(f.color, f.far);
    this.hemi.intensity = this.th.amb * (1 - 0.18 * g);
    this.sun.intensity = this.th.sun * (1 - 0.55 * g);
    this.rain.update(dt, this.cam.position, l.rain, wx, wy, day ? 0.62 : 0.8);
  }

  private updateCamera(pose: Pose, dt: number, sp: number, H: (x: number, y: number) => number) {
    const { sim } = this, b = sim.boat, ap = sim.ap;
    const idle = this.clock - this.lastTouch > 6, k = 1 - Math.exp(-dt * 1.1);
    if (idle && this.mode !== 'orbit') { this.orbit *= 1 - k * 0.8; this.tilt *= 1 - k * 0.8; }

    const dockCam = ap.phase === 'align' || ap.phase === 'dock';
    const close = dockCam || ['undock', 'anchor-approach', 'anchor-set'].includes(ap.phase) || (sim.world.structDist(pose.x, pose.y, 20) < 14 && sp < 2.5);
    this.yaw = this.first ? pose.h : this.yaw + wrap(pose.h - this.yaw) * (1 - Math.exp(-dt * 2.0));
    const to = this.tmpTo, at = this.tmpAt, z = this.zoom;
    let rate = 2.6, roll = 0;

    if (this.free) {
      const t = Math.tan((this.cam.fov * Math.PI) / 360), L = this.spec.length, R = Math.max((L * 1.45) / (2 * t * this.cam.aspect * this.free[2]), (L * 0.95) / (2 * t * this.free[3])) * z, a = pose.h + Math.PI + this.turned, r = Math.cos(this.lean) * R;
      to.set(pose.x + Math.sin(a) * r, 1.2 + Math.sin(this.lean) * R, -(pose.y + Math.cos(a) * r));
      at.set(pose.x, 1.1, -pose.y);
      rate = 0;
    } else if (this.mode === 'helm') {
      this.own.updateMatrixWorld();
      const eyeY = Math.max(1.85, this.spec.airDraft * 0.48);
      to.set(0, eyeY, -this.spec.length * 0.04).applyMatrix4(this.own.matrixWorld);
      const a = pose.h + this.orbit;
      at.set(to.x + Math.sin(a) * 32, to.y + (-0.12 - this.tilt * 0.55 + pose.pitch * 0.45) * 32, to.z - Math.cos(a) * 32);
      rate = 0;
      roll = -pose.roll * 0.5;
    } else if (this.mode === 'top') {
      const a = this.yaw + this.orbit;
      const dist = 16 * z, hgt = 95 * z * (1 - this.tilt * 0.25);
      to.set(pose.x - Math.sin(a) * dist, Math.max(25, hgt), -(pose.y - Math.cos(a) * dist));
      at.set(pose.x + Math.sin(a) * 10 * z, 0, -(pose.y + Math.cos(a) * 10 * z));
    } else if (this.mode === 'orbit') {
      this.orbit = wrap(this.orbit + dt * 0.055);
      const m = sim.moored;
      const a = m && idle ? Math.atan2(m.ox, m.oy) + Math.PI + Math.sin(this.clock * 0.06 + 0.6) * 1.05 : this.yaw + this.orbit;
      const R = (28 + 5 * Math.sin(this.clock * 0.07)) * z;
      const hh = Math.max(3.5, (8.5 + 3.2 * Math.sin(this.clock * 0.11)) * z * (1 + this.tilt * 1.8));
      const rr = R * Math.cos(clamp(this.tilt, 0, 1.2));
      to.set(pose.x - Math.sin(a) * rr, hh, -(pose.y - Math.cos(a) * rr));
      at.set(pose.x, 1.8, -pose.y);
    } else {
      const a = this.yaw + this.orbit;
      const R = (dockCam ? 16 : close ? 22 : 25 + sp * 0.6) * z;
      const hh = Math.max(5, (dockCam ? 34 : close ? 24 : 11 + sp * 0.25) * z * (1 + this.tilt * 1.6));
      const rr = R * Math.cos(clamp(this.tilt, 0, 1.2));
      const f = (dockCam ? 2 : close ? 3 : 15 + sp * 0.9) * Math.max(0, Math.cos(this.orbit));
      to.set(pose.x - Math.sin(a) * rr, hh, -(pose.y - Math.cos(a) * rr));
      at.set(pose.x + Math.sin(a) * f, 1.5, -(pose.y + Math.cos(a) * f));
      const q = ap.goal?.mode === 'dock' && dockCam ? ap.goal.berth : null;
      if (q) {
        const kx = (q.x - pose.x) * 0.38, ky = (q.y - pose.y) * 0.38;
        at.x += kx; at.z -= ky; to.x += kx; to.z -= ky;
      }
    }

    { const up = sim.perch(pose.z); this.lift = this.first ? up : this.lift + (up - this.lift) * (1 - Math.exp(-dt * 7)); if (this.free || this.mode !== 'helm') { to.y += this.lift; at.y += this.lift; } }
    if (this.mode !== 'helm' && !this.free) {
      const g = sim.world.height(to.x, -to.z);
      to.y = Math.max(to.y, (g > 0 ? g + 3 : 0) + 2.0 + H(to.x, -to.z));
    }

    if (this.first || rate === 0) {
      this.camPos.copy(to); this.camLook.copy(at);
    } else {
      this.blend = Math.min(1, this.blend + dt * 0.75);
      const q = 1 - Math.exp(-dt * rate * (0.4 + this.blend * 2.5));
      this.tmpV.set(b.vx, 0, -b.vy).multiplyScalar(dt);
      this.camPos.add(this.tmpV).lerp(to, q);
      this.camLook.add(this.tmpV).lerp(at, q);
    }

    const wantNear = this.mode === 'helm' ? 0.25 : 1;
    if (this.cam.near !== wantNear) { this.cam.near = wantNear; this.cam.updateProjectionMatrix(); }
    this.camRoll += (roll - this.camRoll) * (1 - Math.exp(-dt * 5));
    this.cam.position.copy(this.camPos);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.camLook);
    if (Math.abs(this.camRoll) > 1e-4) this.cam.rotateZ(this.camRoll);
    if (this.shake > 0.01) {
      this.shake *= Math.exp(-dt * 4.5);
      this.cam.position.x += Math.sin(this.clock * 61) * this.shake * 0.65;
      this.cam.position.y += Math.sin(this.clock * 73) * this.shake * 0.45;
    }
    this.cam.updateMatrixWorld();
  }

  private tag(id: string, x: number, z: number, y: number, title: string, sub: string, kind: SimpleTag['kind']) {
    if (this.sim.ashore && id[0] === 'v') return; // boats are no concern of hers up there
    const v = this.projV.set(x, z, -y).project(this.cam);
    if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return;
    const X = ((v.x + 1) / 2) * this.size[0], Yp = ((1 - v.y) / 2) * this.size[1];
    if ((X < 250 && Yp < 470) || Yp < 60) return; /* keep clear of the readouts */
    this.tags.push({ id, x: X, y: Yp, title, sub, kind });
  }

  private vesselMats(v: Vessel, focus: boolean): [THREE.Material, THREE.Material] {
    if (v.kind === 'log') return [this.m.amber, this.m.amber];
    if (isSmall(v.kind) || v.kind === 'swimmer') return [this.m.amber, this.m.focusD];
    return focus ? [this.m.focus, this.m.focusD] : [this.m.ghost, this.m.ghostD];
  }

  /** Fallback turn detection from the active route if `this.turn` was not populated externally. */
  private resolveTurn(): { x: number; y: number; h: number; d: number } | null {
    if (this.turn) return this.turn;
    const ap = this.sim.ap;
    if (!ap.engaged || !ap.path) return null;
    const p = ap.path, at = (s: number) => { const v = p.at(clamp(s, 0, p.length)); return Math.atan2(v[2], v[3]); };
    for (let s = ap.s + 40; s < p.length - 150; s += 30) {
      const d = wrap(at(s + 160) - at(s));
      if (Math.abs(d) > 0.5) {
        const m = p.at(s + 80);
        return { x: m[0], y: m[1], h: at(s + 160), d: s + 80 - ap.s };
      }
    }
    return null;
  }

  /** Where she was in the last picture, if that was ashore. Put back in the water, the camera goes with her at once. */ private landed: [number, number] | null = null;
  render(pose: Pose, lead: number, dt: number, rate = 1) {
    if (this.landed && Math.hypot(pose.x - this.landed[0], pose.y - this.landed[1]) > 120) this.first = true; this.landed = this.sim.lifted ? [pose.x, pose.y] : null;
    const { sim, th } = this, b = sim.boat, ap = sim.ap, w = sim.world, t = sim.swell, env = sim.env(), sea = env.sea;
    const H = (x: number, y: number) => waveHeight(x, y, t, sea * w.shelter(x, y));
    const sp = Math.hypot(b.vx, b.vy), sh = Math.sin(pose.h), ch = Math.cos(pose.h), night = th.name === 'night' ? 1 : 0;
    const wdt = rate > 0 ? dt : 0, wasFirst = this.first;
    this.clock += wdt;
    this.marinas.setActiveBoat(sim.shared ? ROOM_FLEET : sim.spec.id);

    this.weather(wdt, env.wx, env.wy);
    this.water.update(pose.x, pose.y, t, sea);
    this.terrain.update(pose.x, pose.y, this.first ? 2000 : 3);
    this.own.position.set(pose.x, pose.z + 0.05, -pose.y);
    this.own.rotation.set(pose.pitch, -pose.h, -pose.roll, 'YXZ');

    if (sim.wheels.down > 0) { if (this.legs?.id !== this.spec.id) { this.legs?.dispose(); this.legs = new WheelSet(this.spec, (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness }), false); this.own.add(this.legs.group); } this.legs.update(sim.wheels, wdt); } else if (this.legs) this.legs.group.visible = false;

    // Update camera first so tag screen projections and 3D billboards are frame-accurate.
    this.updateCamera(pose, wdt, sp, H);
    this.first = false;

    const dc = this.decals;
    dc.begin(this.clock, night);
    this.tags = [];

    // 7-camera perception envelope around own boat
    this.fan.update(pose.x, pose.y, pose.h, this.clock, this.mode === 'helm' ? 0.55 : 1.0);

    // ---- ALL nearby vessels & dynamic obstacles (whales, swimmers, kayaks, logs, ferries, moored boats) ----
    const liveIds = new Set<number>();
    const nearTracks: [number, Vessel, number, number, number][] = [];
    this.floats.update(sim.flotsam.list, pose.x, pose.y, this.clock, lead, H);
    for (const v of sim.traffic.list) {
      const d = Math.hypot(v.x - pose.x, v.y - pose.y);
      const range = REACH[v.kind] ? Math.min(5000, REACH[v.kind]!) : v.kind === 'ship' ? 5000 : v.kind === 'ferry' ? 3000 : v.kind === 'log' ? 520 : 1700;
      let e = this.vessels.get(v.id);
      if (d > range) { if (e) e.g.visible = false; continue; }
      liveIds.add(v.id);
      const track = sim.eyes.tracks.get(v.id);
      const castaway = v.id === 900_001;
      const f = ap.focus?.id === v.id || (castaway && !sim.astern?.hooked);
      if (!e || e.kind !== v.kind) {
        if (e) { this.scene.remove(e.g); disposeGroup(e.g); }
        const M = this.vesselMats(v, f);
        e = { g: vessel(v.kind, v.len, v.beam, M[0], M[1]), v, focus: f, kind: v.kind };
        if (isSmall(v.kind) || v.kind === 'swimmer' || isThing(v.kind)) {
          const o = new THREE.Mesh(this.hazardRingGeo, this.ringMat);
          o.scale.setScalar(Math.max(2.4, v.len * 0.68));
          o.position.y = 0.4; o.renderOrder = 2;
          o.userData.shared = true; o.userData.role = 'ring';
          e.g.add(o);
        }
        this.vessels.set(v.id, e);
        this.scene.add(e.g);
      } else if (e.focus !== f) {
        e.focus = f;
        const M = this.vesselMats(v, f);
        e.g.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            if (o.userData.role === 'main') o.material = M[0];
            else if (o.userData.role === 'dark') o.material = M[1];
          }
        });
      }
      const x = v.x + v.vx * lead, y = v.y + v.vy * lead;
      const big = RIDE[v.kind] ?? (v.kind === 'ship' ? 0 : v.kind === 'ferry' ? 0.3 : 0.8);
      const z = H(x, y) * big;
      e.g.visible = true;
      e.g.position.set(x, v.kind === 'whale' ? Math.sin(t * 0.25 + v.id) * 1.1 - 0.5 : z, -y);
      const list = castaway ? (sim.astern?.hooked ? -0.06 : -0.14) : 0;
      e.g.rotation.set(big ? (H(x + Math.sin(v.h) * 4, y + Math.cos(v.h) * 4) - z) * 0.12 : 0, -v.h, v.kind === 'sailboat' ? 0.16 : list, 'YXZ');
      if (v.body) { const q = settle(v); e.g.position.y -= q.down; e.g.rotation.x -= q.dip; e.g.rotation.z -= q.lean; if (under(v)) continue; }

      const gone = track ? track.gone : 3;
      const trackRange = v.kind === 'ship' ? 2200 : v.kind === 'ferry' ? 1500 : 720;
      if (d < trackRange) nearTracks.push([d - (f ? 1e5 : 0), v, x, y, gone]);
    }
    for (const [id, e] of this.vessels) {
      if (liveIds.has(id)) continue;
      e.g.visible = false;
      if (!sim.eyes.tracks.has(id) && id >= FOUND) {
        this.scene.remove(e.g);
        this.vessels.delete(id);
        disposeGroup(e.g);
      }
    }

    nearTracks.sort((a, c) => a[0] - c[0]);
    nearTracks.slice(0, 16).forEach(([, v, x, y, gone], i) => {
      const d = Math.hypot(x - pose.x, y - pose.y);
      const f = ap.focus?.id === v.id;
      const warn = f || isThing(v.kind) || v.kind === 'swimmer';
      const c = warn ? C_AMBER : this.cTrack;
      const memFade = gone > 0 ? clamp(1 - gone / 12, 0.16, 0.72) : 1;
      const a = clamp((v.kind === 'ship' ? 2.2 : 1.55) - d / (v.kind === 'ship' ? 1100 : 520), 0, 1) * (f ? 1 : 0.72) * memFade;
      const vs = Math.hypot(v.vx, v.vy);
      dc.put(DK.Ring, x, y, v.h, v.beam + 5 + v.len * 0.06, v.len + 6 + v.len * 0.05, c, a);
      if (vs > 0.55) {
        const L = vs * 12;
        dc.put(DK.Track, x + Math.sin(v.h) * (v.len / 2 + L / 2 + 3), y + Math.cos(v.h) * (v.len / 2 + L / 2 + 3), v.h, Math.max(2.2, v.beam * 0.78), L, c, a * 0.9);
      }
      if (i < 5 && (f || this.show.labels) && (f || d < (v.kind === 'ship' ? 1500 : 420))) {
        const hTag = v.kind === 'ship' ? 60 : v.kind === 'ferry' ? 15 : v.kind === 'sailboat' ? v.len * 1.42 : 4.5;
        this.tag(`v${v.id}`, x, hTag, y, v.name || label(v).replace(/^./, (q) => q.toUpperCase()), `${Math.round(d / 10) * 10} m${vs > 0.5 ? `  ${Math.round(vs / KN)} kn` : ''}`, f ? 'focus' : 'track');
      }
    });

    // Static charted hazards rendered via instanced decals (crisp, wave-following, 0 extra draw calls)
    for (const h of w.meta.hazards) {
      const d = Math.hypot(h.x - pose.x, h.y - pose.y);
      if (d < 480) dc.put(DK.Ring, h.x, h.y, 0, h.r * 2 + 5, h.r * 2 + 5, C_AMBER, clamp(1.3 - d / 440, 0, 0.85));
    }

    for (const a of this.aids) {
      const d = Math.hypot(a.x - pose.x, a.y - pose.y);
      a.g.visible = d < a.r;
      if (a.g.visible && a.b) { a.g.position.y = H(a.x, a.y) * 0.8; a.g.rotation.z = Math.sin(t * 1.3 + a.x) * 0.07 * sea; }
    }

    for (const s of this.spans) {
      s.group.visible = Math.hypot(s.group.position.x - pose.x, -s.group.position.z - pose.y) < 4500;
      if (s.group.visible) s.update(this.clock);
    }
    this.bags.update(this.rides, t, H);
    this.marinas.update(t, pose.x, pose.y, sea, night);
    this.moorings.setTheme(night > 0.5);
    this.moorings.update(sim, pose, this.own, rate > 0 ? dt * Math.min(rate / sim.pace, 4) : 0, w, H);
    this.people.update(this.rides, sim, pose, w);

    // ---- GPU-displaced path ribbons & wake (reusable scratch buffers, seamless near→far join) ----
    const near = this.nearBuf, far = this.farBuf, pts = this.ptsBuf, rb = ap.ribbon;
    near.length = far.length = pts.length = 0;
    let nearLen = 0;
    const stopping = ap.engaged && (ap.target < 0.3 || ap.braking);
    this.yieldK += ((stopping ? 1 : 0) - this.yieldK) * (1 - Math.exp(-wdt * 4.5));
    if (rb.length > 4) {
      let acc = 0;
      pts.push([pose.x, pose.y]);
      for (let i = 2; i < rb.length; i += 2) if ((rb[i] - pose.x) * sh + (rb[i + 1] - pose.y) * ch > 5 || i > 12) pts.push([rb[i], rb[i + 1]]);
      for (let i = 1; i < pts.length && near.length < 148; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 3.5));
        for (let k = i === 1 ? 0 : 1; k <= n && near.length < 148; k++) {
          const s = acc + (L * k) / n;
          nearLen = s;
          near.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, 1.9, clamp(1.15 - s / 330, 0, 1) * clamp((s - 5) / 4, 0, 1) * 0.96]);
        }
        acc += L;
      }
    }
    if (ap.path && (ap.engaged ? ap.phase === 'cruise' || ap.phase === 'undock' : true)) {
      const farStart = ap.s + (near.length ? Math.max(12, nearLen - 12) : 0);
      for (let s = farStart, k = 0; s < ap.path.length && k < 148; s += 9, k++) {
        const [x, y] = ap.path.at(s);
        far.push([x, y, 0.72 + k * 0.008, 0.70 * clamp(1 - k / 148, 0, 1) * clamp(k / 8, 0.12, 1)]);
      }
    }
    this.pathNear.color.copy(this.cPath);
    this.pathFar.color.copy(this.cPath);
    this.pathNear.set(near, sim.stats.distance, this.clock * (4 + sp * 0.55) + sim.stats.distance, this.yieldK, this.clock);
    this.pathFar.set(far, ap.s, this.clock * 4.2 + ap.s, 0, this.clock);

    const tr = this.trail, sternOff = this.spec.length * 0.45;
    const sx = pose.x - sh * sternOff, sy = pose.y - ch * sternOff;
    if (tr.length && Math.hypot(tr[tr.length - 1][0] - sx, tr[tr.length - 1][1] - sy) > 60) tr.length = 0;
    const last = tr.length ? tr[tr.length - 1] : null;
    if (!last || Math.hypot(last[0] - sx, last[1] - sy) > 2.5) tr.push([sx, sy, sim.t, sim.lifted ? 0 : sp]);
    while (tr.length > 88 || (tr[0] && sim.t - tr[0][2] > 26)) tr.shift();
    const wakeW = Math.max(1.0, this.spec.beam * 0.30), wb = this.wakeBuf;
    wb.length = tr.length + 1;
    for (let i = 0; i < tr.length; i++) {
      const p = tr[i], age = sim.t - p[2];
      const slot = wb[i] ?? (wb[i] = [0, 0, 0, 0]);
      slot[0] = p[0]; slot[1] = p[1]; slot[2] = wakeW + age * 0.42; slot[3] = clamp(1 - age / 24, 0, 1) ** 1.6 * clamp(p[3] / 9, 0, 0.6);
    }
    const tail = wb[tr.length] ?? (wb[tr.length] = [0, 0, 0, 0]);
    tail[0] = sx; tail[1] = sy; tail[2] = wakeW; tail[3] = sim.lifted ? 0 : clamp(sp / 9, 0, 0.6);
    this.wake.set(wb);

    // ---- destination beacon, docking ghost & berth brackets ----
    const goal = ap.goal?.mode === 'hold' && ap.goal.roam ? null : ap.goal;
    this.beam.visible = false;
    if (goal) {
      const d = Math.hypot(goal.x - pose.x, goal.y - pose.y);
      if (d > 90) {
        this.beam.visible = true;
        this.beam.position.set(goal.x, 0, -goal.y);
        const r = clamp(d / 420, 2.2, 13);
        this.beam.scale.set(r, clamp(d / 9, 45, 420), r);
        const bu = (this.beam.material as THREE.ShaderMaterial).uniforms;
        bu.uA.value = clamp((d - 90) / 160, 0, 1);
        bu.uTime.value = this.clock;
        this.tag('goal', goal.x, clamp(d / 28, 9, 130), goal.y, goal.name || 'Destination', d < 1852 ? `${Math.round(d / 10) * 10} m` : `${(d / 1852).toFixed(1)} nmi`, 'goal');
      }
      if (goal.mode === 'dock' && d < 500 && (ap.engaged || d > 25)) {
        const q = goal.berth, hd = Math.cos(q.h - pose.h) < 0 ? q.h + Math.PI : q.h;
        dc.put(DK.Berth, q.x, q.y, hd, this.spec.beam + 1.6, this.spec.length + 1.8, this.cPath, clamp(1.6 - d / 340, 0, 1));
      }
    }
    const dockGoal = goal?.mode === 'dock' && Math.hypot(goal.x - pose.x, goal.y - pose.y) < 420 ? goal : null;
    this.ghost.visible = !!dockGoal;
    if (dockGoal) {
      const q = dockGoal.berth, hd = Math.abs(wrap(q.h - pose.h)) < Math.PI / 2 ? q.h : q.h + Math.PI;
      this.ghost.position.set(q.x, 0.1, -q.y); this.ghost.rotation.set(0, -hd, 0);
    }

    // ---- open-berth arrows (`this.spots`), tapped pin (`this.pin`), manual cone, stern brake glow, anchor circle ----
    for (const s of this.spots) {
      const d = Math.hypot(s.x - pose.x, s.y - pose.y);
      dc.put(DK.Arrow, s.x + s.ox * 1.2, s.y + s.oy * 1.2, Math.atan2(-s.ox, -s.oy), 4.8, 4.8, this.cSpot, clamp(2 - d / 230, 0, 0.95));
      if (d < 420 && this.mode !== 'helm') this.tag(`s${Math.round(s.x)},${Math.round(s.y)}`, s.x, 2.2, s.y, '', '', 'spot');
    }
    if (this.pin) dc.put(DK.Pin, this.pin[0], this.pin[1], 0, 9.2, 9.2, this.cPath, 0.95);

    if (!ap.engaged && !sim.moored && !sim.anchor && (sp > 0.4 || Math.abs(b.throttle) > 0.03)) {
      const L = 13 + sp * 2.6;
      dc.put(DK.Ahead, pose.x + sh * (this.spec.length * 0.53 + L / 2), pose.y + ch * (this.spec.length * 0.53 + L / 2), pose.h, this.spec.beam * 1.6, L, night ? C_ICE : this.cPath, night ? 0.72 : 0.45);
    }

    const slowing = rate > 0 && dt > 0 ? clamp((this.wasSp - sp) / (dt * rate) / 0.5, 0, 1) : 0;
    this.wasSp = sp;
    this.glow += ((sp > 0.6 || ap.phase === 'dock' ? Math.max(slowing, clamp(-b.throttle * 2.4, 0, 1)) : 0) - this.glow) * (1 - Math.exp(-wdt * 3));
    if (this.glow > 0.02) {
      dc.put(DK.Glow, pose.x - sh * (this.spec.length * 0.92), pose.y - ch * (this.spec.length * 0.92), pose.h, this.spec.beam * 3.5, 13, C_RED, this.glow * (0.42 + 0.38 * night));
    }

    const an = sim.anchor;
    if (an) {
      const swingD = (an.horiz + this.spec.length) * 2;
      dc.put(DK.Circle, an.x, an.y, 0, swingD, swingD, this.cPath, 0.68);
    }

    dc.end();

    // ---- 3D turn chevron ----
    const tn = this.resolveTurn();
    this.sign.visible = !!tn && tn.d < 1100 && tn.d > 25;
    if (tn && this.sign.visible) {
      const k = clamp(tn.d / 9, 13, 62), dx = this.cam.position.x - tn.x, dz = this.cam.position.z + tn.y;
      const su = (this.sign.material as THREE.ShaderMaterial).uniforms;
      this.sign.position.set(tn.x, k * 0.30 + 2.5, -tn.y);
      this.sign.rotation.y = Math.atan2(dx, dz);
      this.sign.scale.set(k, k, k);
      su.uTime.value = this.clock;
      su.uA.value = clamp((1100 - tn.d) / 200, 0, 1) * clamp((tn.d - 25) / 40, 0, 1) * 0.95;
      su.uDir.value = Math.sign(wrap(tn.h - pose.h)) || 1;
    }

    // ---- close-range occupancy / LiDAR sensing points ----
    if (wasFirst || (wdt > 0 && (this.lidarT -= wdt) < 0)) {
      this.lidarT = 0.12;
      const L = this.lidar;
      L.begin();
      const c = this.grey; // reuse scratch Color
      const halfB = this.spec.beam * 0.5, halfL = this.spec.length * 0.5;
      if (this.show.sensing && sp < 5.5 && !(sim.moored && !ap.engaged)) {
        const seen = this.lidarSeen; seen.clear();
        for (const g of w.near(pose.x, pose.y, 48)) {
          if (seen.has(g)) continue;
          seen.add(g);
          if (g.s.k === 'ruin') continue;
          const len = Math.hypot(g.bx - g.ax, g.by - g.ay), nx = (g.by - g.ay) / (len || 1), ny = -(g.bx - g.ax) / (len || 1);
          for (let s = 0; s <= len; s += 0.85) {
            const x0 = g.ax + ((g.bx - g.ax) * s) / (len || 1), y0 = g.ay + ((g.by - g.ay) * s) / (len || 1);
            const sd = Math.sign((pose.x - x0) * nx + (pose.y - y0) * ny) || 1;
            const x = x0 + nx * sd * (g.r + 0.12), y = y0 + ny * sd * (g.r + 0.12), d = Math.hypot(x - pose.x, y - pose.y);
            if (d > 42) continue;
            const hx = (x - pose.x) * ch - (y - pose.y) * sh, hy = (x - pose.x) * sh + (y - pose.y) * ch;
            const gap = Math.hypot(Math.max(0, Math.abs(hx) - halfB), Math.max(0, Math.abs(hy) - halfL));
            c.copy(C_RED).lerp(C_AMBER, clamp(gap / 1.6, 0, 1)).lerp(this.cPath, clamp((gap - 2) / 9, 0, 1));
            const al = clamp(1.3 - d / 34, 0, 1) * 0.92;
            for (const z of [0.55, 1.15, 1.75, g.s.h + 0.06]) L.put(x, Math.min(z, g.s.h + 0.06), -y, 0.12, c.r, c.g, c.b, al);
          }
        }
      }
      L.end();
    }

    this.renderer.shadowMap.enabled = false;
    this.renderer.setScissorTest(this.boxed);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor((this.scene.fog as THREE.Fog).color, 1);
    if (this.boxed) { this.renderer.setViewport(0, 0, ...this.size); this.renderer.setScissor(0, 0, ...this.size); }
    this.renderer.render(this.scene, this.cam);
    if (this.boxed) { const full = this.renderer.getSize(this.tmpS); this.renderer.setScissorTest(false); this.renderer.setViewport(0, 0, full.x, full.y); }
  }
}
