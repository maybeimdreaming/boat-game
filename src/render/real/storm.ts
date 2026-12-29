// Storm fronts and lightning (S-01b): an approaching rain curtain hanging from the cloud base to the sea,
// procedural forked & sheet lightning bolts, and a multi-pulse flash envelope that lights the sea and sky.
import * as THREE from 'three';
import { clamp } from '../../sim/world.ts';

/** How strongly a storm front / rain wall shows from overcast `murk` (0..1), visibility `sight` (m), and active `bolt` (0..1). */
export function stormStrength(murk: number, sight: number, bolt: number): number {
  const m = clamp(murk, 0, 1);
  const cover = clamp((m - 0.55) / 0.45, 0, 1);
  const vis = clamp((4500 - Math.min(Number.isFinite(sight) ? sight : 14000, 4500)) / 3600, 0, 1);
  // Calm coastal fog sits around murk <= 0.68 without heavy storm cloud; rain & squalls push murk > 0.72.
  const heavy = m > 0.72 ? vis * 0.68 : 0;
  return clamp(cover * 0.52 + heavy + (bolt > 0.01 ? 0.35 : 0), 0, 1);
}

/** Multi-pulse lightning flash envelope (0..1) over `age` seconds since strike onset: sharp return stroke + 1-2 rapid restrikes. */
export function flashEnvelope(age: number, pulses = 2): number {
  if (age < 0 || age > 0.62) return 0;
  // Primary return stroke: crisp rise (~12 ms), fast initial drop.
  const p1 = age < 0.012 ? age / 0.012 : Math.exp(-(age - 0.012) * 26);
  // Secondary restrike around 95 ms.
  const a2 = age - 0.095;
  const p2 = pulses >= 2 && a2 > 0 ? 0.82 * (a2 < 0.01 ? a2 / 0.01 : Math.exp(-(a2 - 0.01) * 22)) : 0;
  // Optional third flicker around 215 ms.
  const a3 = age - 0.215;
  const p3 = pulses >= 3 && a3 > 0 ? 0.48 * (a3 < 0.012 ? a3 / 0.012 : Math.exp(-(a3 - 0.012) * 18)) : 0;
  // Brief lingering afterglow in the cloud belly.
  const glow = 0.14 * Math.exp(-age * 7.5) * clamp(age / 0.03, 0, 1);
  return clamp(Math.max(p1, p2, p3) + glow * (1 - Math.max(p1, p2, p3)), 0, 1);
}

/** Curved cylindrical rain-wall geometry: unit radius, arc spanning [-halfArc, +halfArc] around +Z, y in [0, 1]. */
function curtainGeometry(segX = 48, segY = 8, halfArc = 1.28): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const a = (u - 0.5) * 2 * halfArc;
      pos.push(Math.sin(a), v, Math.cos(a));
      uv.push(u, v);
    }
  }
  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const CURTAIN_VS = /* glsl */ `
uniform float uRadius, uBaseY, uTopY, uBearing;
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  float c = cos(uBearing), s = sin(uBearing);
  vec2 xz = mat2(c, -s, s, c) * (position.xz * uRadius);
  float y = mix(uBaseY, uTopY, position.y);
  vec4 wp = modelMatrix * vec4(xz.x, y, xz.y, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CURTAIN_FS = /* glsl */ `
precision highp float;
uniform sampler2D uNoise;
uniform vec3 uKey, uAmb, uHor, uCl, uCd;
uniform float uT, uHaze, uNight, uStorm, uSlant, uFlash, uBoltU;
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  // Horizontal arc feathering so the squall wall has soft, natural flanks rather than hard edges.
  float edgeX = smoothstep(0.0, 0.20, vUv.x) * smoothstep(1.0, 0.80, vUv.x);
  // Top blends smoothly into the dark storm cloud base; bottom feathers right into the sea spray.
  float edgeTop = smoothstep(1.0, 0.76, vUv.y);
  float edgeBot = smoothstep(0.0, 0.05, vUv.y);
  if (edgeX * edgeTop * edgeBot < 0.002) discard;

  // Wind-slanted virga / rain-shaft coordinates with gentle downdraft curvature near the water.
  float bend = (1.0 - vUv.y) * (1.0 - vUv.y) * 0.045;
  vec2 p = vec2(vUv.x + (1.0 - vUv.y) * uSlant + bend, vUv.y);

  // Broad rain-shaft columns drifting slowly across the front.
  float drift = uT * 0.0045;
  float shaftA = texture2D(uNoise, vec2(p.x * 3.4 - drift, p.y * 0.42 + uT * 0.045)).r;
  float shaftB = texture2D(uNoise, vec2(p.x * 7.8 - drift * 1.4 + 0.37, p.y * 0.85 + uT * 0.085)).g;
  // Fine falling rain streaks.
  float streak = texture2D(uNoise, vec2(p.x * 22.0 - drift * 0.7, p.y * 1.4 + uT * 0.24)).r;
  float shafts = smoothstep(0.24, 0.84, shaftA * 0.56 + shaftB * 0.30 + streak * 0.14);

  // Sea-level mist skirt where heavy rain beats down on the water.
  float mistBand = exp(-vUv.y * 9.5) * (0.45 + 0.55 * shaftA);

  float dens = (shafts * 0.78 + 0.22 * shaftA + mistBand * 0.32) * edgeX * edgeTop * edgeBot * uStorm;
  float alpha = clamp(dens * 0.68, 0.0, 0.78);
  if (alpha < 0.004) discard;

  // Base colour: dark blue-slate rain shadow harmonized with sky ambient & cloud dark tone.
  vec3 V = normalize(vWorldPos - cameraPosition);
  vec3 slate = mix(vec3(0.06, 0.08, 0.11) * (0.35 + uAmb * 0.85), uCd * vec3(0.76, 0.82, 0.92), 0.58);
  // Subtle silver-lit rim toward the sun/key light along thinner edges of the rain shafts.
  float fwd = pow(max(dot(V, normalize(uKey)), 0.0), 5.0);
  float thin = 1.0 - shafts * 0.7;
  vec3 rim = uCl * fwd * thin * (0.38 + 0.35 * (1.0 - uNight)) * smoothstep(-0.04, 0.14, uKey.y);
  // Slightly brighter mist skirt right over the water.
  vec3 col = slate + rim + uHor * mistBand * 0.14;

  // Internal lightning illumination: lights the rain shafts and cloud belly right around the strike azimuth.
  if (uFlash > 0.005) {
    float du = abs(vUv.x - uBoltU);
    float radial = exp(-du * du * 24.0) * (0.42 + 0.88 * smoothstep(0.15, 0.88, vUv.y));
    float sheet = exp(-du * du * 5.0) * smoothstep(0.45, 0.95, vUv.y) * 0.55;
    vec3 boltCol = vec3(0.74, 0.86, 1.0);
    col += boltCol * uFlash * (radial * (1.15 + 0.75 * thin) + sheet);
    alpha = clamp(alpha + uFlash * radial * 0.18, 0.0, 0.88);
  }

  // Distance haze blend matching skyglsl.ts optical depth so the wall sits naturally in the air.
  float dist = length(vWorldPos - cameraPosition);
  float fogK = 1.0 - exp(-uHaze * dist * 0.65);
  col = mix(col, uHor * (1.0 + uFlash * 0.25), fogK * 0.72);

  gl_FragColor = vec4(col, alpha);
}
`;

const BOLT_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BOLT_FS = /* glsl */ `
precision highp float;
uniform float uFlash, uSeed, uFork;
varying vec2 vUv;

float hash1(float n) { return fract(sin(n * 127.1 + uSeed * 311.7) * 43758.5453123); }

// Piecewise-linear jagged offset along vertical coordinate y in [0, 1].
float zig(float y, float freq, float seedOff) {
  float s = y * freq;
  float i = floor(s);
  float f = fract(s);
  float a = hash1(i + seedOff) - 0.5;
  float b = hash1(i + 1.0 + seedOff) - 0.5;
  return mix(a, b, f);
}

// Main lightning channel centre x(y) in UV space [0, 1].
float trunkX(float y) {
  float sway = (hash1(1.3) - 0.5) * 0.14 * (1.0 - y);
  float j1 = zig(y, 7.0, 11.0) * 0.12;
  float j2 = zig(y, 19.0, 43.0) * 0.045;
  float j3 = zig(y, 46.0, 97.0) * 0.016;
  return 0.5 + sway + (j1 + j2 + j3) * smoothstep(0.0, 0.12, 1.0 - y);
}

void main() {
  if (uFlash < 0.005) discard;
  vec2 uv = vUv;
  float y = uv.y;

  // Soft internal cloud-belly sheet glow near the top of the quad where the bolt originates.
  vec2 belly = vec2((uv.x - 0.5) * 1.45, (y - 0.86) * 3.2);
  float sheet = exp(-dot(belly, belly) * 3.8) * (0.65 + 0.35 * sin(uv.x * 18.0 + uSeed * 6.0) * cos(y * 14.0));
  vec3 col = vec3(0.56, 0.72, 1.0) * sheet * (0.55 + 0.65 * uFlash);

  if (uFork > 0.5) {
    // Primary bolt from cloud base (y ~ 0.92) down to sea horizon (y ~ 0.04).
    float span = smoothstep(0.95, 0.84, y) * smoothstep(0.01, 0.07, y);
    float cx = trunkX(y);
    float d = abs(uv.x - cx);
    float core = exp(-d * 340.0) * 2.4;
    float inner = exp(-d * 95.0) * 0.95;
    float halo = exp(-d * 22.0) * 0.28;
    float bolt = (core + inner + halo) * span;

    // Two secondary branches forking downward off the main trunk.
    for (int bi = 0; bi < 2; bi++) {
      float fb = float(bi);
      float y0 = 0.48 + 0.26 * hash1(21.0 + fb * 17.0);
      float y1 = max(0.08, y0 - (0.22 + 0.24 * hash1(33.0 + fb * 19.0)));
      if (y < y0 && y > y1) {
        float t = (y0 - y) / max(y0 - y1, 0.05);
        float dir = (bi == 0 ? 1.0 : -1.0) * (0.14 + 0.14 * hash1(51.0 + fb * 13.0));
        float bx = trunkX(y0) + dir * t + zig(y, 24.0, 120.0 + fb * 37.0) * 0.032 * t;
        float bd = abs(uv.x - bx);
        float taper = (1.0 - t) * smoothstep(0.0, 0.08, t);
        bolt += (exp(-bd * 420.0) * 1.15 + exp(-bd * 110.0) * 0.42) * taper;
      }
    }

    // Brief waterline flash bloom right beneath the strike point.
    vec2 seaPt = vec2((uv.x - trunkX(0.06)) * 2.2, (y - 0.05) * 9.0);
    float seaGlow = exp(-dot(seaPt, seaPt) * 3.5) * 0.55;

    col += mix(vec3(0.58, 0.76, 1.0), vec3(0.95, 0.98, 1.0), clamp(bolt * 0.55, 0.0, 1.0)) * bolt;
    col += vec3(0.70, 0.85, 1.0) * seaGlow;
  }

  // Edge vignette so the billboard quad borders are never visible.
  float vig = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x) * smoothstep(0.0, 0.04, y) * smoothstep(1.0, 0.94, y);
  col *= uFlash * vig;
  float lum = max(col.r, max(col.g, col.b));
  if (lum < 0.004) discard;
  gl_FragColor = vec4(col, clamp(lum, 0.0, 1.0));
}
`;

/** Approaching storm rain curtain + procedural forked/sheet lightning (<= 2 draw calls, 0 when clear). */
export class StormFront {
  readonly group = new THREE.Group();
  readonly curtain: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly boltMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  /** Current instantaneous flash brightness (0..1) for lighting the sky and sea. */
  flash = 0;

  private bearing = 0.65;
  private boltAz = 0.65;
  private boltDist = 1550;
  private prevBolt = 0;
  private strikeAge = 10;
  private strikePower = 0;
  private strikePulses = 2;
  private strikeFork = 1;
  private nextAmbient = 6;
  private seed = 1;

  constructor(U: Record<string, THREE.IUniform>) {
    this.group.name = 'storm-front';
    this.group.visible = false;

    const cMat = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: U.uNoise,
        uKey: U.uKey,
        uAmb: U.uAmb,
        uHor: U.uHor,
        uCl: U.uCl,
        uCd: U.uCd,
        uT: U.uT,
        uHaze: U.uHaze,
        uNight: U.uNight,
        uRadius: { value: 1800 },
        uBaseY: { value: -18 },
        uTopY: { value: 940 },
        uBearing: { value: this.bearing },
        uStorm: { value: 0 },
        uSlant: { value: 0.08 },
        uFlash: { value: 0 },
        uBoltU: { value: 0.5 },
      },
      vertexShader: CURTAIN_VS,
      fragmentShader: CURTAIN_FS,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });
    this.curtain = new THREE.Mesh(curtainGeometry(), cMat);
    this.curtain.frustumCulled = false;
    this.curtain.renderOrder = 62;
    this.curtain.name = 'storm-curtain';

    const bMat = new THREE.ShaderMaterial({
      uniforms: {
        uFlash: { value: 0 },
        uSeed: { value: 1 },
        uFork: { value: 1 },
      },
      vertexShader: BOLT_VS,
      fragmentShader: BOLT_FS,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.boltMesh = new THREE.Mesh(new THREE.PlaneGeometry(780, 1020), bMat);
    this.boltMesh.frustumCulled = false;
    this.boltMesh.renderOrder = 63;
    this.boltMesh.visible = false;
    this.boltMesh.name = 'storm-lightning';

    this.group.add(this.curtain, this.boltMesh);
  }

  /** Starts a new lightning strike along the storm front. */
  private trigger(power: number, forked: boolean, radius: number) {
    this.seed = (this.seed * 1.61803398875 + 0.371) % 997;
    const h = (n: number) => {
      const x = Math.sin(this.seed * 12.9898 + n * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    this.strikeAge = 0;
    this.strikePower = clamp(power, 0.25, 1);
    this.strikePulses = h(1) > 0.45 ? 3 : 2;
    this.strikeFork = forked ? 1 : 0;
    const offset = (h(2) - 0.5) * 1.55;
    this.boltAz = this.bearing + offset;
    this.boltDist = radius * (0.94 + h(3) * 0.14);
    const bu = this.boltMesh.material.uniforms;
    bu.uSeed.value = this.seed;
    bu.uFork.value = this.strikeFork;
    // Map bolt azimuth relative to curtain arc [-1.28, +1.28] -> [0, 1].
    this.curtain.material.uniforms.uBoltU.value = clamp(0.5 + offset / 2.56, 0.12, 0.88);
  }

  /**
   * Updates storm rain wall and lightning state; returns current flash intensity (0..1)
   * so `Atmosphere` can light the sea and sky during a strike.
   */
  update(dt: number, t: number, x: number, z: number, murk: number, sight: number, bolt: number): number {
    const storm = stormStrength(murk, sight, bolt);
    const step = Math.min(Math.max(dt, 0), 0.25);

    // Slowly drift the approaching squall front bearing across the horizon.
    this.bearing = 0.62 + Math.sin(t * 0.0085) * 0.32 + t * 0.0012;
    // Front approaches from ~2300 m as it builds, sweeping in to ~1150 m in heavy rain/squalls.
    const radius = 2350 - storm * 1180;

    // Detect a fresh strike from sim.weather -> atmo.bolt (sudden jump upward).
    if (bolt > this.prevBolt + 0.08 && bolt > 0.12) {
      this.trigger(bolt, true, radius);
      this.nextAmbient = 6 + (this.seed % 7);
    }
    this.prevBolt = bolt;

    // In heavy storms/rain, also fire occasional distant sheet/fork flashes along the front.
    if (storm > 0.72) {
      this.nextAmbient -= step;
      if (this.nextAmbient <= 0 && this.strikeAge > 0.65) {
        const strong = (this.seed * 7.3) % 1 > 0.42;
        this.trigger(strong ? 0.68 : 0.42, strong, radius);
        this.nextAmbient = 7.5 + ((this.seed * 13.7) % 9.5);
      }
    } else {
      this.nextAmbient = Math.min(this.nextAmbient, 4);
    }

    this.strikeAge += step;
    this.flash = this.strikePower * flashEnvelope(this.strikeAge, this.strikePulses);

    const active = storm > 0.02 || this.flash > 0.01;
    this.group.visible = active;
    if (!active) {
      this.curtain.visible = false;
      this.boltMesh.visible = false;
      this.flash = 0;
      return 0;
    }

    this.group.position.set(x, 0, z);

    // Update rain curtain.
    this.curtain.visible = storm > 0.02;
    if (this.curtain.visible) {
      const cu = this.curtain.material.uniforms;
      cu.uRadius.value = radius;
      cu.uBearing.value = this.bearing;
      cu.uStorm.value = storm;
      cu.uSlant.value = 0.06 + 0.07 * storm * Math.cos(t * 0.03);
      cu.uFlash.value = this.flash;
    }

    // Update forked / sheet lightning billboard.
    const showBolt = this.flash > 0.01;
    this.boltMesh.visible = showBolt;
    if (showBolt) {
      const bx = Math.sin(this.boltAz) * this.boltDist;
      const bz = Math.cos(this.boltAz) * this.boltDist;
      this.boltMesh.position.set(bx, 485, bz);
      this.boltMesh.rotation.set(0, Math.atan2(-bx, -bz), 0);
      this.boltMesh.material.uniforms.uFlash.value = this.flash;
    }

    return this.flash;
  }

  dispose() {
    this.curtain.geometry.dispose();
    this.curtain.material.dispose();
    this.boltMesh.geometry.dispose();
    this.boltMesh.material.dispose();
    this.group.removeFromParent();
  }
}
