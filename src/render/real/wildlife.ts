// Coastal atmosphere & marine life:
// 1. Sweeping volumetric Fresnel lighthouse beams at dusk, night, and fog (additive soft cones, 0 extra lights).
// 2. Wave-synced jumping dolphin pods swimming in open coastal waters (1 instanced draw call + breach/reentry splashes).
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';
import type { World } from '../../sim/world.ts';
import { air } from './atmosphere.ts';
import { at, box, limb } from './shapes.ts';

export const LIGHTHOUSE_BEAM_DIST = 4800;
export const DOLPHIN_CULL_DIST = 680;
export const DOLPHIN_SPLASH_DIST = 280;

interface LighthouseBeamEntry {
  x: number;
  y: number;
  pivot: THREE.Group;
  phase: number;
  speed: number;
}

interface DolphinMember {
  idx: number;
  offsetAlong: number;
  offsetSide: number;
  phase: number;
  period: number;
  wasOut: boolean;
}

export interface DolphinPod {
  cx: number;
  cy: number;
  radius: number;
  omega: number;
  phase: number;
  members: DolphinMember[];
}

/** Builds a sleek, stylized curved bottle-nose dolphin geometry (nose toward -Z, dorsal fin up). */
function buildDolphinGeometry(): THREE.BufferGeometry {
  // Smooth fusiform body spine from tail flukes (+Z) to rostrum (-Z)
  const body = limb(
    [
      [0, -0.02, 1.15],
      [0, 0.04, 0.65],
      [0, 0.08, 0.10],
      [0, 0.06, -0.45],
      [0, -0.02, -0.92],
      [0, -0.05, -1.22],
    ],
    [0.05, 0.14, 0.25, 0.24, 0.12, 0.045],
    1.15,
    18,
    10,
  );
  // Dorsal fin, paired pectoral flippers, and horizontal tail flukes
  const dorsal = at(box(0.05, 0.34, 0.36, 0.02), 0, 0.34, 0.10, -0.42);
  const pecL = at(box(0.42, 0.04, 0.22, 0.015), -0.28, -0.08, -0.26, 0.08, 0.32, 0.28);
  const pecR = at(box(0.42, 0.04, 0.22, 0.015), 0.28, -0.08, -0.26, 0.08, -0.32, -0.28);
  const flukeL = at(box(0.36, 0.035, 0.20, 0.015), -0.18, -0.02, 1.22, 0, -0.35, 0.05);
  const flukeR = at(box(0.36, 0.035, 0.20, 0.015), 0.18, -0.02, 1.22, 0, 0.35, -0.05);

  const parts = [body, dorsal, pecL, pecR, flukeL, flukeR].map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const p of parts) totalVerts += p.attributes.position.count;
  const pos = new Float32Array(totalVerts * 3);
  const nor = new Float32Array(totalVerts * 3);
  let off = 0;
  for (const p of parts) {
    if (!p.attributes.normal) p.computeVertexNormals();
    pos.set(p.attributes.position.array as Float32Array, off);
    nor.set(p.attributes.normal.array as Float32Array, off);
    off += p.attributes.position.count * 3;
    p.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  merged.computeBoundingSphere();
  return merged;
}

/** Builds twin opposing volumetric light cones for a rotating lighthouse Fresnel optic. */
function buildTwinBeamGeometry(length = 270, farRadius = 26): THREE.BufferGeometry {
  const makeHalf = (dir: 1 | -1) => {
    const g = new THREE.CylinderGeometry(1.1, farRadius, length, 20, 1, true);
    // Align cylinder axis along +Z or -Z starting at origin, pitched slightly downward (-3.5 deg) toward the sea.
    g.translate(0, -length * 0.5, 0);
    g.rotateX(dir > 0 ? Math.PI * 0.5 + 0.055 : -(Math.PI * 0.5 + 0.055));
    return g.toNonIndexed();
  };
  const a = makeHalf(1);
  const b = makeHalf(-1);
  const nA = a.attributes.position.count;
  const nB = b.attributes.position.count;
  const pos = new Float32Array((nA + nB) * 3);
  const nor = new Float32Array((nA + nB) * 3);
  const uv = new Float32Array((nA + nB) * 2);
  pos.set(a.attributes.position.array as Float32Array, 0);
  pos.set(b.attributes.position.array as Float32Array, nA * 3);
  nor.set(a.attributes.normal.array as Float32Array, 0);
  nor.set(b.attributes.normal.array as Float32Array, nA * 3);
  uv.set(a.attributes.uv.array as Float32Array, 0);
  uv.set(b.attributes.uv.array as Float32Array, nA * 2);
  a.dispose();
  b.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/** Deterministically selects safe coastal/open-water dolphin pod habitats clear of piers and shallows. */
export function pickDolphinHabitats(world: World, maxPods = 6): { x: number; y: number; radius: number }[] {
  const R = rng(Math.round(world.halfX * 1.3 + world.halfY * 0.7 + world.meta.places.length * 97));
  const out: { x: number; y: number; radius: number }[] = [];
  const anchors = world.meta.places.slice(0, 14);
  for (let attempt = 0; attempt < 180 && out.length < maxPods; attempt++) {
    let x: number;
    let y: number;
    if (attempt < anchors.length * 4 && anchors.length > 0) {
      const p = anchors[attempt % anchors.length];
      const ang = R() * Math.PI * 2;
      const dist = 260 + R() * 900;
      x = p.x + Math.cos(ang) * dist;
      y = p.y + Math.sin(ang) * dist;
    } else {
      x = (R() * 2 - 1) * world.halfX * 0.72;
      y = (R() * 2 - 1) * world.halfY * 0.72;
    }
    if (!world.inside(x, y)) continue;
    if (world.depth(x, y) < 5.5) continue;
    if (world.clearance(x, y) < 60) continue;
    if (world.structDist(x, y, 70) < 65) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 850)) continue;
    // Verify a 38 m swimming circle stays in safe water too.
    const rad = 26 + R() * 18;
    let ok = true;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const sx = x + Math.cos(a) * rad;
      const sy = y + Math.sin(a) * rad;
      if (!world.inside(sx, sy) || world.depth(sx, sy) < 4.0 || world.clearance(sx, sy) < 35) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    out.push({ x, y, radius: rad });
  }
  return out;
}

export class CoastalLife {
  readonly group = new THREE.Group();
  readonly beams: LighthouseBeamEntry[] = [];
  readonly pods: DolphinPod[] = [];

  private beamGeo: THREE.BufferGeometry | null = null;
  private beamMat: THREE.ShaderMaterial | null = null;
  private dolphins: THREE.InstancedMesh | null = null;
  private dolphinGeo: THREE.BufferGeometry | null = null;
  private dolphinMat: THREE.Material | null = null;
  private disposed = false;

  // Reusable scratch transforms so update() allocates zero objects per frame
  private _m4 = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _e = new THREE.Euler(0, 0, 0, 'YXZ');
  private _p = new THREE.Vector3();
  private _s = new THREE.Vector3();

  constructor(world: World) {
    // 1. Rotating Fresnel lighthouse beams at every lighthouse sight
    const lights = (world.meta.sights ?? []).filter((s) => s.k === 'lighthouse');
    if (lights.length) {
      this.beamGeo = buildTwinBeamGeometry();
      this.beamMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uPower: { value: 0 },
          uColor: { value: new THREE.Color(1.0, 0.90, 0.64) },
        },
        vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `uniform float uPower; uniform vec3 uColor; varying vec2 vUv; varying vec3 vN, vV;
          void main() {
            // vUv.y = 1 near lantern room, 0 at far cone tip
            float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.85) * smoothstep(1.0, 0.96, vUv.y);
            float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.75);
            float a = axial * rim * uPower * 0.42;
            if (a < 0.002) discard;
            gl_FragColor = vec4(uColor * a, a);
          }`,
      });
      lights.forEach((s, i) => {
        const h = Math.max(1.2, world.height(s.x, s.y)) + 29.45;
        const pivot = new THREE.Group();
        pivot.position.set(s.x, h, -s.y);
        const mesh = new THREE.Mesh(this.beamGeo!, this.beamMat!);
        mesh.frustumCulled = false;
        mesh.renderOrder = 62;
        pivot.add(mesh);
        pivot.visible = false;
        this.group.add(pivot);
        this.beams.push({
          x: s.x,
          y: s.y,
          pivot,
          phase: i * 1.9 + (s.a ?? 0),
          speed: 0.48 + (i % 3) * 0.09,
        });
      });
    }

    // 2. Jumping coastal dolphin pods (all dolphins batched into 1 InstancedMesh)
    const habitats = pickDolphinHabitats(world, 6);
    if (habitats.length) {
      const total = habitats.length * 3;
      this.dolphinGeo = buildDolphinGeometry();
      this.dolphinMat = air(
        new THREE.MeshStandardMaterial({
          color: 0x4b5c6e,
          roughness: 0.24,
          metalness: 0.14,
        }),
        'plain',
      );
      this.dolphins = new THREE.InstancedMesh(this.dolphinGeo, this.dolphinMat, total);
      this.dolphins.frustumCulled = false;
      this.dolphins.visible = false;
      this.group.add(this.dolphins);

      let idx = 0;
      habitats.forEach((hab, pIdx) => {
        const dir = pIdx % 2 === 0 ? 1 : -1;
        const members: DolphinMember[] = [];
        for (let m = 0; m < 3; m++) {
          members.push({
            idx: idx++,
            offsetAlong: (m - 1) * 0.14,
            offsetSide: (m === 1 ? 0 : m === 0 ? -3.4 : 3.4),
            phase: pIdx * 1.7 + m * 0.42,
            period: 5.2 + (pIdx % 3) * 0.7 + m * 0.25,
            wasOut: false,
          });
        }
        this.pods.push({
          cx: hab.x,
          cy: hab.y,
          radius: hab.radius,
          omega: dir * (0.14 + (pIdx % 3) * 0.025),
          phase: pIdx * 2.1,
          members,
        });
      });
    }
  }

  /**
   * Updates rotating lighthouse beams and leaping dolphin pods.
   * Uses `clock` (frozen when paused) and skips splash bursts when `dt === 0`.
   */
  update(
    clock: number,
    dt: number,
    px: number,
    py: number,
    night: number,
    murk: number,
    waveAt: (x: number, y: number) => number,
    splash?: (x: number, y: number, k: number) => void,
  ) {
    if (this.disposed) return;

    // 1. Lighthouse beams: fade in cleanly at dusk/night or heavy fog
    const beamPower = Math.max(
      THREE.MathUtils.smoothstep(night, 0.06, 0.45),
      THREE.MathUtils.smoothstep(murk, 0.45, 0.85) * 0.55,
    ) * (1 + murk * 0.55);

    if (this.beamMat) this.beamMat.uniforms.uPower.value = beamPower;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      const vis = beamPower > 0.01 && Math.hypot(b.x - px, b.y - py) < LIGHTHOUSE_BEAM_DIST;
      b.pivot.visible = vis;
      if (vis) b.pivot.rotation.y = b.phase + clock * b.speed;
    }

    // 2. Jumping dolphin pods
    if (!this.dolphins) return;
    let anyPod = false;
    const m4 = this._m4;
    const q = this._q;
    const e = this._e;
    const p = this._p;
    const s = this._s;

    for (let i = 0; i < this.pods.length; i++) {
      const pod = this.pods[i];
      const dist = Math.hypot(pod.cx - px, pod.cy - py);
      if (dist > DOLPHIN_CULL_DIST) {
        for (const m of pod.members) {
          m4.makeScale(0, 0, 0);
          this.dolphins.setMatrixAt(m.idx, m4);
          m.wasOut = false;
        }
        continue;
      }
      anyPod = true;
      const baseAng = pod.phase + clock * pod.omega;
      const dirSign = pod.omega >= 0 ? 1 : -1;

      for (const m of pod.members) {
        const a = baseAng + m.offsetAlong;
        const r = pod.radius + m.offsetSide;
        const wx = pod.cx + Math.cos(a) * r;
        const wy = pod.cy + Math.sin(a) * r;
        // Tangent heading in game coordinates (x = east, y = north; h = 0 is north)
        const tx = -Math.sin(a) * dirSign;
        const ty = Math.cos(a) * dirSign;
        const heading = Math.atan2(tx, ty);

        // Periodic graceful leap out of the waves (~28% of cycle spent arcing above water)
        const cyc = (((clock + m.phase) % m.period) + m.period) % m.period;
        const leapDur = 1.45;
        const u = cyc / leapDur;
        const leaping = u >= 0 && u <= 1;
        const surfY = waveAt(wx, wy);

        if (leaping) {
          const arc = Math.sin(u * Math.PI);
          const height = -0.35 + arc * 2.15; // crests ~1.8 m clear of waves
          const slope = Math.cos(u * Math.PI) * 0.72; // nose-up on breach, nose-down on reentry
          const out = height > 0.05;
          if (dt > 0 && out !== m.wasOut && dist < DOLPHIN_SPLASH_DIST) {
            splash?.(wx, wy, out ? 0.10 : 0.16);
          }
          m.wasOut = out;
          p.set(wx, surfY + height, -wy);
          e.set(slope, -heading, Math.sin(u * Math.PI) * 0.14 * dirSign, 'YXZ');
          q.setFromEuler(e);
          s.setScalar(1.0);
          m4.compose(p, q, s);
          this.dolphins.setMatrixAt(m.idx, m4);
        } else {
          if (dt > 0 && m.wasOut && dist < DOLPHIN_SPLASH_DIST) {
            splash?.(wx, wy, 0.14);
          }
          m.wasOut = false;
          // Porpoising just below the surface between leaps (hide instance cleanly)
          m4.makeScale(0, 0, 0);
          this.dolphins.setMatrixAt(m.idx, m4);
        }
      }
    }

    this.dolphins.visible = anyPod;
    if (anyPod) this.dolphins.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.beamGeo?.dispose();
    this.beamMat?.dispose();
    this.dolphinGeo?.dispose();
    this.dolphinMat?.dispose();
    this.dolphins?.dispose();
    this.beams.length = 0;
    this.pods.length = 0;
    this.group.clear();
  }
}
