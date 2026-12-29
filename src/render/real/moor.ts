// Everything that holds the boat in place: Verlet-simulated mooring lines made fast to pier cleats,
// heavy insulated shore-power charging cable with pier-deck contact & live charge glow, and a
// physically simulated steel anchor chain riding waves, wind, current, and seabed contact.
import * as THREE from 'three';
import { Fused, S, vesselFinish } from './finish.ts';
import { at, box, cyl, limb } from './shapes.ts';
import type { P3 } from './shapes.ts';
import type { World } from '../../sim/world.ts';
import type { Sim } from '../../sim/sim.ts';
import type { Berth } from '../../sim/berths.ts';
import { stationAt, stations } from '../../sim/stations.ts';
import { RopeSim } from '../../sim/rope.ts';
import type { RopeStepEnv } from '../../sim/rope.ts';
import { RopeWorldCollider } from '../../sim/rope-collide.ts';
import { STERN_TOW, towBowPoint, towLength } from '../view.ts';
import type { Pose, TowTarget } from '../view.ts';
import { next } from '../look.ts';
import { light } from '../level.ts';
import { air } from './atmosphere.ts';
import { dress } from './surfaces.ts';

const UP = new THREE.Vector3(0, 1, 0);
const T = new THREE.Vector3();
const T0 = new THREE.Vector3();
const N1 = new THREE.Vector3();
const N2 = new THREE.Vector3();
const M = new THREE.Matrix4();
const M2 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const Q90 = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2);
const ONE = new THREE.Vector3(1, 1, 1);
const S62 = new THREE.Vector3(0.62, 0.62, 0.62);
const P0 = new THREE.Vector3();
const P1 = new THREE.Vector3();
const P2 = new THREE.Vector3();
const ALT = new THREE.Vector3(1, 0, 0);
const SAMP_P = { x: 0, y: 0, z: 0 };
const SAMP_T = { x: 0, y: 0, z: 0 };

/** One picture of rope goes once round, so along it a metre counts for less the thicker it is. */
const weave = (r: number) => 0.0628 / (2 * Math.PI * r);
/** Laid rope for the new look: strands you can count, in its own colour or tinted. */
export const laid = (o: THREE.MeshStandardMaterialParameters, tint = 0) => dress(air(new THREE.MeshStandardMaterial({ roughness: 0.92, ...o }), 'plain'), 'rope', { by: 'uv', metres: [1, 0.0628], tint, bump: 1.3 });
/** Gives a curved shape, whose first coordinate runs along it, the lay of a rope of radius `r` and length `long`. */
export const wound = (g: THREE.BufferGeometry, r: number, long: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * long * weave(r)); return g; };

/** A dynamic cylindrical rope/cable mesh extruded along a Verlet `RopeSim` using parallel transport (no twist flips). */
class RopeMesh {
  readonly mesh: THREE.Mesh;
  private n: number;
  private r: number;
  private p: Float32Array;
  private q: Float32Array;
  private pts: THREE.Vector3[];
  /** Points round it, and whether its weave is measured along it as it moves. The last point then lies on the first, so the weave closes. */
  private K = 7;
  private lay: THREE.BufferAttribute | null = null;

  constructor(r: number, m: THREE.Material, n = 18, woven = false) {
    if (woven) this.K = 10;
    this.n = n;
    this.r = r;
    const { K } = this;
    const g = new THREE.BufferGeometry();
    const ix: number[] = [];
    const uv: number[] = [];
    this.p = new Float32Array((n + 1) * K * 3);
    this.q = new Float32Array((n + 1) * K * 3);
    this.pts = Array.from({ length: n + 1 }, () => new THREE.Vector3());
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j < K; j++) {
        uv.push(i, j / (woven ? K - 1 : K));
        if (i < n && !(woven && j === K - 1)) {
          const a = i * K + j;
          const b = i * K + ((j + 1) % K);
          ix.push(a, b, a + K, b, b + K, a + K);
        }
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.q, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (woven) (this.lay = g.attributes.uv as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.visible = false;
  }

  /** Extrudes the tube along `sim` up to fraction `k` of its arc length with parallel-transported normals. */
  setFromSim(sim: RopeSim, k = 1) {
    const { n, K } = this;
    const frac = Math.min(1, Math.max(0.01, k));
    if (frac >= 0.995 && sim.segments === n) {
      for (let i = 0; i <= n; i++) this.pts[i].set(sim.x[i], sim.y[i], sim.z[i]);
    } else {
      const span = sim.arcLength * frac;
      for (let i = 0; i <= n; i++) {
        sim.sample((i / n) * span, SAMP_P);
        this.pts[i].set(SAMP_P.x, SAMP_P.y, SAMP_P.z);
      }
    }

    if (this.lay) {
      let d = 0;
      for (let i = 0; i <= n; i++) {
        if (i) d += this.pts[i].distanceTo(this.pts[i - 1]) * weave(this.r);
        for (let j = 0; j < K; j++) this.lay.setX(i * K + j, d);
      }
      this.lay.needsUpdate = true;
    }

    // Parallel-transport frame along the polyline so vertical/steep sections never flip.
    for (let i = 0; i <= n; i++) {
      const c = this.pts[i];
      T.subVectors(this.pts[Math.min(n, i + 1)], this.pts[Math.max(0, i - 1)]);
      const len = T.length();
      if (len > 1e-6) T.multiplyScalar(1 / len);
      else T.set(0, -1, 0);

      if (i === 0) {
        N1.crossVectors(T, Math.abs(T.y) > 0.92 ? ALT : UP).normalize();
      } else {
        // Project previous normal orthogonal to current tangent (smooth Bishop transport).
        const dot = N1.dot(T);
        N1.addScaledVector(T, -dot);
        if (N1.lengthSq() < 1e-6) N1.crossVectors(T, Math.abs(T.y) > 0.92 ? ALT : UP);
        N1.normalize();
      }
      N2.crossVectors(T, N1);

      for (let j = 0; j < K; j++) {
        const w = (j / (this.lay ? K - 1 : K)) * 6.2831853;
        const s = Math.sin(w);
        const o = Math.cos(w);
        const e = (i * K + j) * 3;
        const nx = N1.x * o + N2.x * s;
        const ny = N1.y * o + N2.y * s;
        const nz = N1.z * o + N2.z * s;
        this.q[e] = nx;
        this.q[e + 1] = ny;
        this.q[e + 2] = nz;
        this.p[e] = c.x + nx * this.r;
        this.p[e + 1] = c.y + ny * this.r;
        this.p[e + 2] = c.z + nz * this.r;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;
    this.mesh.visible = true;
  }
}

const twist = (a: string, b: string, n = 5) => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = a;
  g.fillRect(0, 0, 32, 64);
  g.strokeStyle = b;
  g.lineWidth = 5;
  for (let i = -n; i < n * 2; i++) {
    g.beginPath();
    g.moveTo(0, i * 16);
    g.lineTo(32, i * 16 + 16);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
};

interface DockLine {
  rope: RopeMesh;
  sim: RopeSim;
  k: number;
  wasOn: boolean;
}

const LINKS = 120;

export class Moorings {
  readonly group = new THREE.Group();
  /** The anchor itself, in the boat's own frame. */
  readonly anchor: THREE.Mesh;

  private lines: DockLine[] = [];
  private cable: RopeMesh;
  private cableSim: RopeSim;
  private cableK = 0;
  private cableWasOn = false;
  private plugCollar: THREE.Mesh;
  private plugMat: THREE.MeshStandardMaterial;

  private towRope: RopeMesh;
  private towSim: RopeSim;
  private towMat: THREE.MeshStandardMaterial;
  private towTex: THREE.CanvasTexture | null;
  private towWasOn = false;
  private towTarget: TowTarget | null = null;
  private flareMesh: THREE.Mesh;
  private flareMat: THREE.ShaderMaterial;

  private chainSim: RopeSim;
  private pads: THREE.InstancedMesh;
  private coils: THREE.InstancedMesh;
  private posts: THREE.InstancedMesh;
  private chain: THREE.InstancedMesh;
  private out = 0;
  private hook = { x: 0, y: 0, depth: 5, horiz: 20 };
  private berth: Berth | null = null;
  private cleats: P3[];
  private bow: P3;
  private socket: P3;
  private side = 1;
  private posted: Berth[] = [];
  /** As many posts as the place needs, and a few to spare. */
  private room = 0;
  private seen = 0;
  private checked: Berth | null = null;
  private clock = 0;
  private woolMat: THREE.MeshStandardMaterial;
  private woolTex: THREE.CanvasTexture | null;
  private cableMat: THREE.MeshStandardMaterial;
  private stand: THREE.Matrix4[] = [];
  private pack = 0;
  private readonly ropeEnv: RopeStepEnv = {};
  private readonly collider: RopeWorldCollider;
  private readonly postScratch = { x: 0, z: 0, deckY: 1.6 };

  constructor(cleats: P3[], bow: P3, w: World, socket: P3 = [1.86, 1.12, 3.0]) {
    this.collider = new RopeWorldCollider(w);
    this.cleats = cleats;
    this.bow = bow;
    this.socket = socket;
    const woven = next() && !light();
    this.woolTex = woven ? null : twist('#efeadb', '#c3b695');
    const wool = (this.woolMat = woven ? laid({ color: 0xc9b48f }) : new THREE.MeshStandardMaterial({
      color: this.woolTex ? 0xffffff : 0xe8e0cb,
      map: this.woolTex,
      roughness: 0.92,
    }));
    const steel = { c: 0xc9d0d4, r: 0.28, m: 1 };
    const zinc = { c: 0xa8b0b5, r: 0.42, m: 0.9 };
    const fin = vesselFinish();

    // 4 dock mooring lines: supple polypropylene braided rope (buoyant in water, wind-reactive).
    for (let i = 0; i < 4; i++) {
      const rope = new RopeMesh(0.021, wool, 18, woven);
      const sim = new RopeSim({
        segments: 18,
        gravity: 9.81,
        submergedGravity: -1.4,
        airDrag: 2.0,
        waterDrag: 7.5,
        windScale: 0.42,
        bendStiffness: 0.04,
        iterations: 7,
        radius: 0.021,
      });
      this.lines.push({ rope, sim, k: 0, wasOn: false });
      this.group.add(rope.mesh);
    }

    // Thick insulated shore-power charging cable (higher bending stiffness, rests on pier deck).
    this.cableMat = new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.48, metalness: 0.08 });
    this.cable = new RopeMesh(0.032, this.cableMat, 24);
    this.cableSim = new RopeSim({
      segments: 24,
      gravity: 9.81,
      submergedGravity: 2.8,
      airDrag: 2.2,
      waterDrag: 8.5,
      windScale: 0.14,
      bendStiffness: 0.24,
      iterations: 8,
      radius: 0.034,
    });
    this.group.add(this.cable.mesh);

    // Glowing shore-power connector collar flush with the boat's socket while actively charging.
    this.plugMat = new THREE.MeshStandardMaterial({
      color: 0x1d2633,
      emissive: 0x22e088,
      emissiveIntensity: 0.0,
      roughness: 0.32,
      metalness: 0.2,
    });
    this.plugCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.09, 12), this.plugMat);
    this.plugCollar.frustumCulled = false;
    this.plugCollar.visible = false;
    this.group.add(this.plugCollar);

    // High-visibility marine tow hawser & pulsing red distress flare (for VHF Tow & Salvage gigs).
    this.towTex = woven ? null : twist('#ff8e24', '#ffd166', 4);
    this.towMat = woven ? laid({ color: 0xff8e24 }, 1) : new THREE.MeshStandardMaterial({
      color: this.towTex ? 0xffffff : 0xff8e24,
      map: this.towTex,
      roughness: 0.78,
    });
    this.towRope = new RopeMesh(0.036, this.towMat, 20, woven);
    this.towSim = new RopeSim({
      segments: 20,
      gravity: 9.81,
      submergedGravity: -1.6,
      airDrag: 1.8,
      waterDrag: 8.0,
      windScale: 0.36,
      currentScale: 0.65,
      bendStiffness: 0.05,
      iterations: 9,
      radius: 0.036,
    });
    this.group.add(this.towRope.mesh);

    this.flareMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.xy += position.xy;
        gl_Position = projectionMatrix * mv;
      }`,
      fragmentShader: `uniform float uT; varying vec2 vUv; void main() {
        vec2 q = vUv * 2.0 - 1.0;
        float r = length(q);
        if (r > 1.0) discard;
        float pulse = 0.78 + 0.22 * sin(uT * 9.5) + 0.10 * sin(uT * 21.0);
        float core = exp(-r * r * 14.0) * 2.4;
        float halo = exp(-r * r * 3.2) * 0.95;
        vec3 col = mix(vec3(1.0, 0.14, 0.08), vec3(1.0, 0.82, 0.55), exp(-r * r * 18.0));
        gl_FragColor = vec4(col * (core + halo) * pulse, clamp((core + halo) * pulse, 0.0, 1.0));
      }`,
    });
    this.flareMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5), this.flareMat);
    this.flareMesh.frustumCulled = false;
    this.flareMesh.renderOrder = 64;
    this.flareMesh.visible = false;
    this.group.add(this.flareMesh);

    // Heavy galvanized steel anchor chain (sinks to seabed, pushed by current, zero bend stiffness).
    this.chainSim = new RopeSim({
      segments: 26,
      gravity: 9.81,
      submergedGravity: 8.4,
      airDrag: 1.4,
      waterDrag: 10.0,
      windScale: 0.08,
      currentScale: 0.78,
      bendStiffness: 0,
      iterations: 10,
      radius: 0.032,
    });

    // Horn cleat bolted to the pier, the turns of rope around one, and the charging post.
    const horn = new Fused()
      .add(
        zinc,
        limb([[0, 0.17, -0.24], [0, 0.135, 0], [0, 0.17, 0.24]], [0.016, 0.034, 0.016], 0.9, 12, 8),
        at(cyl(0.024, 0.032, 0.13, 10), 0, 0.065, -0.07),
        at(cyl(0.024, 0.032, 0.13, 10), 0, 0.065, 0.07),
        at(box(0.12, 0.016, 0.34, 0.006), 0, 0.01, 0),
      )
      .geometry();
    this.pads = this.many(horn, fin, 4);

    const tor = (rx: number, rz: number, y: number, tilt: number) =>
      at(wound(new THREE.TorusGeometry(1, 0.021 / rx, 7, 24), 0.021, Math.PI * (rx + rz)).rotateX(Math.PI / 2).scale(rx, rx * 0.95, rz), 0, y, 0, 0, tilt);
    const turn = (side: number, top: number) => wound(limb([[side * 0.045, 0.10, -0.15], [0, top, 0], [side * -0.045, 0.10, 0.15]], [0.02, 0.02, 0.02], 1, 12, 7), 0.02, 0.36);
    const line = { c: 0xece6d4, r: 0.95 };
    // The tail lies on the deck in a flat coil: two turns, or six in the new look.
    const tail = woven
      ? [0.2, 0.163, 0.126, 0.089, 0.052].map((r, i) => tor(r, r, 0.022 + 0.002 * i, 0.3 * i)).concat(tor(0.182, 0.176, 0.058, 0.9), tor(0.143, 0.15, 0.06, 1.7))
      : [tor(0.17, 0.17, 0.025, 0), tor(0.13, 0.13, 0.03, 0.4)];
    const coil = new Fused()
      .add(line, tor(0.052, 0.12, 0.045, 0), tor(0.055, 0.125, 0.085, 0.1), turn(1, 0.185), turn(-1, 0.20), ...tail.map((g) => (woven ? g.translate(-0.3, 0, 0.16) : g)))
      .geometry();
    this.coils = this.many(coil, woven ? wool : fin, 8);

    const post = new Fused()
      .add({ c: 0xf0f2f3, r: 0.32, k: 1 }, at(box(0.36, 1.42, 0.24, 0.07), 0, 0.75, 0))
      .add({ c: 0x14171b, r: 0.12, k: 1 }, at(box(0.27, 0.34, 0.02, 0.01), 0, 1.20, 0.122))
      .add({ c: 0x20d070, r: 0.4, s: S.green }, at(box(0.27, 0.028, 0.015, 0.005), 0, 0.97, 0.122))
      .add({ c: 0xffffff, r: 0.4, s: S.white }, at(box(0.30, 0.02, 0.18, 0.005), 0, 1.475, 0))
      .add(
        { c: 0x23272d, r: 0.7 },
        at(box(0.46, 0.07, 0.34, 0.02), 0, 0.03, 0),
        at(cyl(0.05, 0.05, 0.10, 14), 0.2, 0.86, 0, 0, 0, Math.PI / 2),
      )
      .geometry();
    this.room = stations(w).reduce((n, s) => n + s.berths.length, 8);
    this.posts = this.many(post, fin, this.room);

    // Chain: stretched rings, every second one turned on edge.
    this.chain = this.many(new Fused().add(zinc, new THREE.TorusGeometry(0.036, 0.0105, 6, 12).scale(0.8, 1.45, 1)).geometry(), fin, LINKS);

    // Scoop anchor with roll bar in the bow roller.
    const by = bow[1];
    const bz = bow[2];
    const fl = new THREE.BufferGeometry();
    {
      const V: number[] = [];
      const I: number[] = [];
      const n = 8;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= 6; j++) {
          const u = i / n;
          const wv = 0.20 * Math.sqrt(u) * (1 - 0.32 * u);
          const x = (j / 3 - 1) * wv;
          V.push(x, by - 0.36 + u * 0.40 + Math.abs(x) * 0.35, bz - 0.14 - u * 0.24 + Math.abs(x) * 0.5);
          if (i < n && j < 6) {
            const a = i * 7 + j;
            I.push(a, a + 1, a + 7, a + 1, a + 8, a + 7, a, a + 7, a + 1, a + 1, a + 7, a + 8);
          }
        }
      }
      fl.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
      fl.setIndex(I);
      fl.computeVertexNormals();
    }
    this.anchor = new Fused()
      .add(
        steel,
        at(box(0.035, 0.055, 0.72, 0.012), 0, by + 0.115, bz - 0.06, 0.06),
        limb([[0, by + 0.11, bz - 0.38], [0, by + 0.02, bz - 0.47], [0, by - 0.10, bz - 0.38]], [0.026, 0.03, 0.022], 1, 10, 8),
        limb(
          [
            [-0.15, by + 0.02, bz - 0.33],
            [-0.13, by + 0.10, bz - 0.50],
            [0, by + 0.14, bz - 0.56],
            [0.13, by + 0.10, bz - 0.50],
            [0.15, by + 0.02, bz - 0.33],
          ],
          [0.011, 0.011, 0.011, 0.011, 0.011],
          1,
          20,
          7,
        ),
      )
      .add(steel, fl)
      .build(fin);
    this.anchor.frustumCulled = false;

    for (const s of stations(w)) for (const b of s.berths) this.post(w, b);
  }

  setTowTarget(target: TowTarget | null) {
    this.towTarget = target;
    if (!target) {
      this.towWasOn = false;
      this.towRope.mesh.visible = false;
      this.flareMesh.visible = false;
    }
  }

  dispose() {
    for (const l of this.lines) l.rope.mesh.geometry.dispose();
    this.cable.mesh.geometry.dispose();
    this.towRope.mesh.geometry.dispose();
    this.towMat.dispose();
    this.towTex?.dispose();
    this.flareMesh.geometry.dispose();
    this.flareMat.dispose();
    this.plugCollar.geometry.dispose();
    this.plugMat.dispose();
    this.woolMat.dispose();
    this.woolTex?.dispose();
    this.cableMat.dispose();
    for (const im of [this.pads, this.coils, this.posts, this.chain]) {
      im.geometry.dispose();
      im.dispose();
    }
    this.anchor.geometry.dispose();
    this.anchor.removeFromParent();
    this.group.clear();
  }

  private many(g: THREE.BufferGeometry, m: THREE.Material, n: number) {
    const q = new THREE.InstancedMesh(g, m, n);
    q.castShadow = q.receiveShadow = true;
    q.frustumCulled = false;
    q.count = 0;
    this.group.add(q);
    return q;
  }

  /** Height of the pier beside a berth. */
  deck(w: World, b: Berth) {
    for (const s of w.near(b.x, b.y, 7)) if (s.s.k === 'pier') return s.s.h;
    return 1.6;
  }

  /** Stands a charging post at a berth, unless there is one already. */
  private post(w: World, b: Berth) {
    if (this.posted.some((q) => Math.hypot(q.x - b.x, q.y - b.y) < 7)) return;
    const i = this.posted.length < this.room ? this.posted.push(b) - 1 : this.room - 1;
    this.posted[i] = b;
    this.pack = 0;
    M.compose(
      P0.set(b.x - b.ox * 3.55 - Math.sin(b.h) * 1.2, this.deck(w, b), -(b.y - b.oy * 3.55 - Math.cos(b.h) * 1.2)),
      Q.setFromAxisAngle(UP, Math.atan2(b.ox, -b.oy)),
      ONE,
    );
    this.stand[i] = M.clone();
  }

  /** Draws only the charging posts near enough to make out; there are dozens round the map. */
  private near(p: Pose) {
    let n = 0;
    this.posted.forEach((b, i) => {
      if (Math.hypot(b.x - p.x, b.y - p.y) < 700) this.posts.setMatrixAt(n++, this.stand[i]);
    });
    this.posts.count = n;
    if (n > 0) this.posts.instanceMatrix.needsUpdate = true;
    this.pack = 30;
  }

  /** True while the anchor chain is running out or coming in. */
  get running() {
    return this.out > 0.02 && this.out < 0.98;
  }

  /**
   * Updates all Verlet mooring lines, shore-power cable, and anchor chain.
   * `boat` is the drawn hull, already placed for this frame.
   * Optional `waveAt(x, y)` returns live wave elevation at sim coords `(x, y)`.
   */
  update(
    sim: Sim,
    p: Pose,
    boat: THREE.Object3D,
    dt: number,
    w: World,
    plugged: boolean,
    waveAt?: (x: number, y: number) => number,
  ) {
    this.clock += dt;
    const g = sim.ap.goal;
    const next = sim.moored ?? sim.tying ?? (g?.mode === 'dock' ? g.berth : null);
    if (next && next !== this.checked) {
      this.checked = next;
      if (stationAt(w, next.x, next.y)) this.post(w, next);
    }
    if (--this.pack < 0) this.near(p);

    // Live wind & current in Three.js world space (X = east, Z = -north).
    const envSim = sim.env();
    const env = this.ropeEnv;
    env.wx = envSim.wx;
    env.wz = -envSim.wy;
    env.cx = envSim.cx;
    env.cz = -envSim.cy;
    env.t = this.clock;
    env.waterY = waveAt ? (rx, rz) => waveAt(rx, -rz) : undefined;
    env.floorY = undefined;
    env.collide = this.collider.resolve;

    // Support both active mooring (`sim.moored`) AND live line-throwing/hauling (`sim.tying`).
    const m = sim.moored;
    const tying = sim.tying;
    const activeBerth = m ?? tying;
    if (activeBerth) {
      if (activeBerth !== this.berth) {
        this.berth = activeBerth;
        if (this.seen > 2) {
          for (const l of this.lines) {
            l.k = 0;
            l.wasOn = false;
          }
        } else {
          for (const l of this.lines) {
            l.k = m ? 1 : 0;
            l.wasOn = !!m;
          }
        }
      }
    }
    this.seen++;

    const b = this.berth;
    let np = 0;
    let nc = 0;
    let live = false;
    this.plugCollar.visible = false;

    if (b) {
      const z = this.deck(w, b);
      const sh = Math.sin(p.h);
      const ch = Math.cos(p.h);
      if (activeBerth) this.side = -b.ox * ch + b.oy * sh > 0 ? 1 : -1;
      const dir = Math.cos(p.h - b.h) < 0 ? -1 : 1;
      const bsh = Math.sin(b.h) * dir;
      const bch = Math.cos(b.h) * dir;
      const run = [-2.9, 3.6, -3.6, 2.9];
      const pierLip = sim.spec.beam / 2 + 0.6;
      // Place pier cleats cleanly inside the raised 0.17 m wooden edge trim so cleats sit on the deck planks.
      const reach = Math.max(3.05, pierLip + 0.42);
      const away = !activeBerth && Math.hypot(p.x - b.x, p.y - b.y) > 4.5;

      const edgeOff = pierLip - 0.05;
      const pierFloor = (rx: number, rz: number) => {
        const out = (rx - b.x) * b.ox + (-rz - b.y) * b.oy;
        return out < -edgeOff ? z : -12;
      };
      const near = this.posted.find((q) => Math.hypot(q.x - b.x, q.y - b.y) < 7);
      let postObj: { x: number; z: number; deckY: number } | null = null;
      if (near) {
        this.postScratch.x = near.x - b.ox * 3.55 - Math.sin(near.h) * 1.2;
        this.postScratch.z = -(near.y - b.oy * 3.55 - Math.cos(near.h) * 1.2);
        this.postScratch.deckY = z;
        postObj = this.postScratch;
      }
      this.collider.sync(p.x, p.y, p.h, p.z, sim.spec, postObj, true);
      env.floorY = undefined;
      env.collide = this.collider.resolve;

      // Bow line first, then stern, then springs; during `sim.tying`, bow & stern haul her in right away!
      // On cast-off (!wantLine), smoothly haul lines cleanly back in to zero length (no dangling stubs on the boat).
      this.lines.forEach((l, i) => {
        const turn = i === 0 ? 0 : i === 3 ? 1 : i + 1;
        const wantLine = m
          ? turn === 0 || this.lines[turn === 1 ? 0 : turn === 2 ? 3 : 1].k > 0.55
          : !!tying && (i === 0 || i === 3);
        const on = wantLine ? 1 : 0;
        l.k = away ? 0 : l.k + Math.sign(on - l.k) * Math.min(Math.abs(on - l.k), dt * (wantLine ? (tying ? 1.55 : 0.95) : 2.8));

        if (l.k <= 0.04) {
          if (!wantLine) l.k = 0;
          l.rope.mesh.visible = false;
          l.wasOn = false;
          return;
        }
        live = true;

        const c = this.cleats[i];
        const along = -c[2] + run[i];
        P0.set(this.side * c[0], c[1], c[2]).applyMatrix4(boat.matrixWorld);
        P1.set(b.x + bsh * along - b.ox * reach, z + 0.14, -(b.y + bch * along - b.oy * reach));

        const span = P0.distanceTo(P1);
        // Enough slack to drape smoothly UP AND OVER the 20 cm wooden dock edge trim without clipping.
        const restLen = tying
          ? Math.max(span * 1.03, span + 0.14)
          : Math.max(span * 1.07, span + 0.34);

        if (!l.wasOn && wantLine) {
          l.sim.reset(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, 0.24, pierFloor, this.collider.resolve);
          l.wasOn = true;
        } else {
          if (l.wasOn && !wantLine) l.wasOn = false;
          l.sim.setEndpoints(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, true, pierFloor, this.collider.resolve);
        }

        l.sim.step(dt, env);
        l.rope.setFromSim(l.sim, l.k);

        M.compose(P2.copy(P1).setY(z), Q.setFromAxisAngle(UP, -b.h), ONE);
        this.pads.setMatrixAt(np++, M);
        if (m && l.k > 0.90 && wantLine) {
          this.coils.setMatrixAt(nc++, M);
          // Cleats 1 and 2 share the same midship boat cleat; place only one neat coil per unique boat cleat.
          if (i !== 2) {
            M2.makeTranslation(this.side * c[0], c[1] - 0.09, c[2]).scale(S62);
            M.copy(boat.matrixWorld).multiply(M2);
            this.coils.setMatrixAt(nc++, M);
          }
        }
      });

      // Shore-power charging cable: from post on pier, draping over the wooden dock trim to the boat's quarter socket.
      const on = m && plugged && near && this.lines.every((l) => l.k > 0.9) ? 1 : 0;
      this.cableK = away ? 0 : this.cableK + Math.sign(on - this.cableK) * Math.min(Math.abs(on - this.cableK), dt * (on ? 0.75 : 2.6));
      if (this.cableK > 0.04 && !away) {
        const stB = near ?? b;
        P1.set(stB.x - b.ox * 3.55 - Math.sin(stB.h) * 1.2, z + 0.86, -(stB.y - b.oy * 3.55 - Math.cos(stB.h) * 1.2));
        P0.set(this.side * this.socket[0], this.socket[1], this.socket[2]).applyMatrix4(boat.matrixWorld);
        const span = P1.distanceTo(P0);
        const cableRest = Math.max(span * 1.18, span + 0.72);

        if (!this.cableWasOn && on === 1) {
          this.cableSim.reset(P1.x, P1.y, P1.z, P0.x, P0.y, P0.z, cableRest, 0.45, pierFloor, this.collider.resolve);
          this.cableWasOn = true;
        } else {
          if (this.cableWasOn && on === 0) this.cableWasOn = false;
          this.cableSim.setEndpoints(P1.x, P1.y, P1.z, P0.x, P0.y, P0.z, cableRest, true, pierFloor, this.collider.resolve);
        }
        this.cableSim.step(dt, env);
        this.cable.setFromSim(this.cableSim, this.cableK);

        // Show subtle glowing shore-power plug collar only while moored & actively plugged in.
        if (m && this.cableK > 0.94 && on === 1) {
          const fast = sim.shore.fast;
          const marina = sim.shore.marina;
          const pulse = 0.55 + 0.45 * Math.sin(this.clock * (marina ? 6.5 : fast ? 3.8 : 1.8));
          this.plugMat.emissive.setHex(marina ? 0x38d8ff : 0x22e088);
          this.plugMat.emissiveIntensity = sim.charge < sim.shore.charge - 0.002 ? 0.55 + pulse * 0.95 : 0.25;
          const lastIdx = this.cableSim.segments;
          T0.set(
            this.cableSim.x[lastIdx] - this.cableSim.x[lastIdx - 1],
            this.cableSim.y[lastIdx] - this.cableSim.y[lastIdx - 1],
            this.cableSim.z[lastIdx] - this.cableSim.z[lastIdx - 1],
          ).normalize();
          this.plugCollar.position.copy(P0).addScaledVector(T0, -0.04);
          this.plugCollar.quaternion.setFromUnitVectors(UP, T0);
          this.plugCollar.visible = true;
        }
      } else {
        if (on === 0 || away) this.cableK = 0;
        this.cable.mesh.visible = false;
        this.cableWasOn = false;
      }
      if (!activeBerth && !live && this.cableK <= 0.04) this.berth = null;
    } else {
      for (const l of this.lines) {
        l.k = 0;
        l.wasOn = false;
        l.rope.mesh.visible = false;
      }
      this.cableK = 0;
      this.cableWasOn = false;
      this.cable.mesh.visible = false;
    }

    this.pads.count = np;
    this.coils.count = nc;
    if (this.pads.count > 0) this.pads.instanceMatrix.needsUpdate = true;
    if (this.coils.count > 0) this.coils.instanceMatrix.needsUpdate = true;

    // ---- Anchor & Verlet steel chain physics ----
    const an = sim.anchor;
    if (an) this.hook = an;
    this.out += Math.sign((an ? 1 : 0) - this.out) * Math.min(Math.abs((an ? 1 : 0) - this.out), dt * (an ? 0.42 : 0.30));
    if (this.seen < 3 && an) this.out = 1;

    const k = this.out;
    const H = this.hook;
    const fall = Math.min(1, k * 2.4);
    const drop = fall * fall * 3.4;
    this.anchor.visible = drop < 2.6;
    this.anchor.position.set(0, -drop, -Math.min(1, k * 9) * 0.32);

    let n = 0;
    if (k > 0.01) {
      const [bx, by, bz] = this.bow;
      P0.set(bx, by + 0.12, bz - 0.33).applyMatrix4(boat.matrixWorld);
      const bedY = -Math.max(1.5, H.depth);
      this.collider.sync(p.x, p.y, p.h, p.z, sim.spec, null, true, bedY);
      env.floorY = undefined;
      env.collide = this.collider.resolve;

      // During initial drop, lower end descends with the falling anchor; once down, pins to seabed hook (H.x, bedY, -H.y).
      const settled = Math.min(1, Math.max(0, (k - 0.25) / 0.55));
      const endX = P0.x + (H.x - P0.x) * settled;
      const endZ = P0.z + (-H.y - P0.z) * settled;
      const endY = Math.max(bedY + 0.03, P0.y - 0.5 - drop * 2.2 * (1 - settled) + (bedY + 0.03 - (P0.y - 0.5)) * settled);

      const fullScope = Math.max(Math.hypot(H.horiz, H.depth) * 1.05, H.depth + 2.5);
      const chainRest = Math.max(0.6, fullScope * k);
      this.chainSim.setEndpoints(P0.x, P0.y, P0.z, endX, endY, endZ, chainRest, true, undefined, this.collider.resolve);
      this.chainSim.step(dt, env);

      // Walk instanced galvanized steel links along the real Verlet chain curve until well below water visibility.
      const step = 0.082;
      const maxDrawLen = Math.min(this.chainSim.arcLength, LINKS * step);
      for (let L = 0; n < LINKS && L <= maxDrawLen; n++, L += step) {
        this.chainSim.sample(L, SAMP_P, SAMP_T);
        if (SAMP_P.y < -2.4 && n > 20) break; // deep underwater links are invisible through opaque ocean
        P2.set(SAMP_P.x, SAMP_P.y, SAMP_P.z);
        T.set(SAMP_T.x, SAMP_T.y, SAMP_T.z).normalize();
        Q.setFromUnitVectors(UP, T);
        if (n % 2) Q.multiply(Q90);
        M.compose(P2, Q, ONE);
        this.chain.setMatrixAt(n, M);
      }
    }
    this.chain.count = n;
    if (n > 0) this.chain.instanceMatrix.needsUpdate = true;

    // ---- Live Verlet tow hawser & red maritime distress flare (VHF Tow & Salvage hook) ----
    const tow = this.towTarget;
    if (tow) {
      const targetWaveY = waveAt ? waveAt(tow.x, tow.y) : 0;
      if (tow.hooked) {
        const [sx, sy, sz] = STERN_TOW[sim.spec.id];
        const [bx, by] = towBowPoint(tow);
        const bowWaveY = waveAt ? waveAt(bx, by) : targetWaveY;
        const bridleH = tow.heading != null && tow.length != null ? 1.34 : 0.95;
        P0.set(sx, sy, sz).applyMatrix4(boat.matrixWorld);
        P1.set(bx, bowWaveY + bridleH, -by);
        const span = P0.distanceTo(P1);
        const restLen = towLength(span, Math.hypot(tow.x - p.x, tow.y - p.y));
        this.collider.sync(p.x, p.y, p.h, p.z, sim.spec, null, true);
        env.floorY = undefined;
        env.collide = this.collider.resolve;
        if (!this.towWasOn) {
          this.towSim.reset(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, Math.min(2.0, span * 0.07), undefined, this.collider.resolve);
          this.towWasOn = true;
        } else {
          this.towSim.setEndpoints(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, true, undefined, this.collider.resolve);
        }
        this.towSim.step(dt, env);
        this.towRope.setFromSim(this.towSim, 1);
      } else {
        this.towWasOn = false;
        this.towRope.mesh.visible = false;
      }

      if (tow.flare) {
        const bob = Math.sin(this.clock * 1.4) * 1.1;
        this.flareMesh.position.set(tow.x, targetWaveY + 14.5 + bob, -tow.y);
        this.flareMat.uniforms.uT.value = this.clock;
        this.flareMesh.visible = true;
      } else {
        this.flareMesh.visible = false;
      }
    } else {
      this.towWasOn = false;
      this.towRope.mesh.visible = false;
      this.flareMesh.visible = false;
    }
  }
}
