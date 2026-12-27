// Simple View (FSD v14 schematic) companion systems:
// 1. SimpleMoorings: live Verlet physics dock ties, glowing shore-power cable, and hydrodynamic anchor chain.
// 2. SimplePeople: stylized matte-clay FSD skipper, animated Schlooper passengers (with arched gunwale step-over), and nearby dock bystanders.
import * as THREE from 'three';
import type { BoatId } from '../sim/boats.ts';
import type { Berth } from '../sim/berths.ts';
import { findBerths } from '../sim/berths.ts';
import type { Party, Ride, Rides } from '../sim/rides.ts';
import { RopeSim } from '../sim/rope.ts';
import type { RopeStepEnv } from '../sim/rope.ts';
import { RopeWorldCollider } from '../sim/rope-collide.ts';
import type { Sim } from '../sim/sim.ts';
import { HIS_LOOK, seat } from '../sim/shipwrecked.ts';
import { stationAt } from '../sim/stations.ts';
import type { World } from '../sim/world.ts';
import { ACCESS } from './real/riders.ts';
import { BOAT_SEATS } from './real/yacht.ts';
import { STERN_TOW, towBowPoint, towLength } from './view.ts';
import type { Pose, TowTarget } from './view.ts';

const P0 = new THREE.Vector3();
const P1 = new THREE.Vector3();
const V = new THREE.Vector3();
const W = new THREE.Vector3();

/** Height of the pier deck beside a berth. */
function pierDeck(w: World, b: Berth): number {
  for (const s of w.near(b.x, b.y, 7)) if (s.s.k === 'pier') return s.s.h;
  return 1.6;
}

/** Per-boat cleat offsets (bow, forward spring, aft spring, stern) in boat local space for Simple View. */
const SIMPLE_CLEATS: Record<BoatId, readonly [number, number, number][]> = {
  yacht:     [[1.38, 1.30, -3.5], [1.72, 1.15, 0.2], [1.72, 1.10, 2.5], [1.55, 1.05, 5.2]],
  runabout:  [[1.12, 1.02, -2.5], [1.34, 0.96, -0.2], [1.34, 0.92, 1.8], [1.22, 0.90, 3.8]],
  catamaran: [[2.20, 1.52, -4.2], [2.42, 1.48, -0.4], [2.42, 1.48, 2.4], [2.25, 1.44, 5.4]],
  launch:    [[1.65, 1.38, -3.4], [1.94, 1.32, -0.2], [1.94, 1.28, 2.4], [1.75, 1.24, 4.9]],
};

const SIMPLE_SOCKET: Record<BoatId, readonly [number, number, number]> = {
  yacht:     [1.86, 1.12, 3.0],
  runabout:  [1.46, 0.90, 2.2],
  catamaran: [2.52, 1.42, 2.8],
  launch:    [2.04, 1.24, 2.6],
};

function makeDynamicLine(segments: number, color: number, opacity = 0.95): THREE.Line {
  const pos = new Float32Array((segments + 1) * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
  const line = new THREE.Line(g, mat);
  line.frustumCulled = false;
  line.visible = false;
  return line;
}

function writeRopeToLine(line: THREE.Line, sim: RopeSim, k = 1) {
  const attr = line.geometry.attributes.position as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const n = sim.segments;
  const frac = Math.min(1, Math.max(0.02, k));
  if (frac >= 0.995) {
    for (let i = 0; i <= n; i++) {
      const o = i * 3;
      arr[o] = sim.x[i];
      arr[o + 1] = sim.y[i];
      arr[o + 2] = sim.z[i];
    }
  } else {
    const span = sim.arcLength * frac;
    const p = { x: 0, y: 0, z: 0 };
    for (let i = 0; i <= n; i++) {
      sim.sample((i / n) * span, p);
      const o = i * 3;
      arr[o] = p.x;
      arr[o + 1] = p.y;
      arr[o + 2] = p.z;
    }
  }
  attr.needsUpdate = true;
  line.visible = true;
}

/** Live Verlet rope physics for Simple View: 4 dock ties, glowing shore-power cable, and 26-segment anchor chain. */
export class SimpleMoorings {
  readonly group = new THREE.Group();
  private lines: { mesh: THREE.Line; sim: RopeSim; k: number; wasOn: boolean }[] = [];
  private cable: THREE.Line;
  private cableSim: RopeSim;
  private cableK = 0;
  private cableWasOn = false;
  private chain: THREE.Line;
  private chainSim: RopeSim;
  private anchorDot: THREE.Mesh;
  private towLine: THREE.Line;
  private towSim: RopeSim;
  private towWasOn = false;
  private towTarget: TowTarget | null = null;
  private flareDot: THREE.Mesh;
  private flareRing: THREE.Mesh;
  private out = 0;
  private hook = { x: 0, y: 0, depth: 5, horiz: 20 };
  private berth: Berth | null = null;
  private side = 1;
  private seen = 0;
  private clock = 0;
  private boatId: BoatId;
  private env: RopeStepEnv = {};
  private collider: RopeWorldCollider | null = null;
  private readonly postScratch = { x: 0, z: 0, deckY: 1.6 };

  constructor(boatId: BoatId) {
    this.boatId = boatId;
    for (let i = 0; i < 4; i++) {
      const mesh = makeDynamicLine(16, 0xe8e1cf, 0.92);
      const sim = new RopeSim({
        segments: 16,
        gravity: 9.81,
        submergedGravity: -1.4,
        airDrag: 2.0,
        waterDrag: 7.5,
        windScale: 0.42,
        bendStiffness: 0.04,
        iterations: 6,
        radius: 0.02,
      });
      this.lines.push({ mesh, sim, k: 0, wasOn: false });
      this.group.add(mesh);
    }

    this.cable = makeDynamicLine(20, 0x22e088, 0.95);
    this.cableSim = new RopeSim({
      segments: 20,
      gravity: 9.81,
      submergedGravity: 2.8,
      airDrag: 2.2,
      waterDrag: 8.5,
      windScale: 0.14,
      bendStiffness: 0.24,
      iterations: 7,
      radius: 0.032,
    });
    this.group.add(this.cable);

    this.chain = makeDynamicLine(26, 0x9aa8b8, 0.95);
    this.chainSim = new RopeSim({
      segments: 26,
      gravity: 9.81,
      submergedGravity: 8.4,
      airDrag: 1.4,
      waterDrag: 10.0,
      windScale: 0.08,
      currentScale: 0.78,
      bendStiffness: 0,
      iterations: 9,
      radius: 0.03,
    });
    this.group.add(this.chain);

    this.anchorDot = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.35, 0),
      new THREE.MeshBasicMaterial({ color: 0x3d8bff, transparent: true, opacity: 0.75 }),
    );
    this.anchorDot.visible = false;
    this.group.add(this.anchorDot);

    this.towLine = makeDynamicLine(20, 0xff922b, 0.96);
    this.towSim = new RopeSim({
      segments: 20,
      gravity: 9.81,
      submergedGravity: -1.6,
      airDrag: 1.8,
      waterDrag: 8.0,
      windScale: 0.36,
      currentScale: 0.65,
      bendStiffness: 0.05,
      iterations: 8,
      radius: 0.036,
    });
    this.group.add(this.towLine);

    this.flareDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.92 }),
    );
    this.flareDot.visible = false;
    this.group.add(this.flareDot);

    this.flareRing = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 2.0, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.flareRing.visible = false;
    this.group.add(this.flareRing);
  }

  setTowTarget(target: TowTarget | null) {
    this.towTarget = target;
    if (!target) {
      this.towWasOn = false;
      this.towLine.visible = false;
      this.flareDot.visible = false;
      this.flareRing.visible = false;
    }
  }

  setBoat(id: BoatId) {
    this.boatId = id;
  }

  setTheme(night: boolean) {
    const lineCol = night ? 0xe8e2d0 : 0x5c5342;
    for (const l of this.lines) (l.mesh.material as THREE.LineBasicMaterial).color.setHex(lineCol);
    (this.chain.material as THREE.LineBasicMaterial).color.setHex(night ? 0xaab8c8 : 0x4b5563);
  }

  update(
    sim: Sim,
    pose: Pose,
    own: THREE.Object3D,
    dt: number,
    w: World,
    waveAt: (x: number, y: number) => number,
  ) {
    this.clock += dt;
    own.updateMatrixWorld(true);
    const eSim = sim.env();
    const env = this.env;
    env.wx = eSim.wx;
    env.wz = -eSim.wy;
    env.cx = eSim.cx;
    env.cz = -eSim.cy;
    env.t = this.clock;
    env.waterY = (rx, rz) => waveAt(rx, -rz);

    const m = sim.moored;
    const tying = sim.tying;
    const activeBerth = m ?? tying;
    if (activeBerth && activeBerth !== this.berth) {
      this.berth = activeBerth;
      for (const l of this.lines) {
        l.k = this.seen > 2 ? 0 : m ? 1 : 0;
        l.wasOn = !!(this.seen <= 2 && m);
      }
    }
    this.seen++;

    const b = this.berth;
    const cleats = SIMPLE_CLEATS[this.boatId];
    const socket = SIMPLE_SOCKET[this.boatId];
    const collider = (this.collider ??= new RopeWorldCollider(w));
    let live = false;

    if (b) {
      const z = pierDeck(w, b);
      const sh = Math.sin(pose.h);
      const ch = Math.cos(pose.h);
      if (activeBerth) this.side = -b.ox * ch + b.oy * sh > 0 ? 1 : -1;
      const dir = Math.cos(pose.h - b.h) < 0 ? -1 : 1;
      const bsh = Math.sin(b.h) * dir;
      const bch = Math.cos(b.h) * dir;
      const run = [-2.9, 3.6, -3.6, 2.9];
      const pierLip = sim.spec.beam / 2 + 0.6;
      const reach = Math.max(3.05, pierLip + 0.42);
      const away = !activeBerth && Math.hypot(pose.x - b.x, pose.y - b.y) > 4.5;
      const edgeOff = pierLip - 0.05;
      const pierFloor = (rx: number, rz: number) => ((rx - b.x) * b.ox + (-rz - b.y) * b.oy < -edgeOff ? z : -12);
      const hasPost = !!stationAt(w, b.x, b.y);
      let postObj: { x: number; z: number; deckY: number } | null = null;
      if (hasPost) {
        this.postScratch.x = b.x - b.ox * 3.55 - Math.sin(b.h) * 1.2;
        this.postScratch.z = -(b.y - b.oy * 3.55 - Math.cos(b.h) * 1.2);
        this.postScratch.deckY = z;
        postObj = this.postScratch;
      }
      collider.sync(pose.x, pose.y, pose.h, pose.z, sim.spec, postObj, true);
      env.floorY = undefined;
      env.collide = collider.resolve;

      this.lines.forEach((l, i) => {
        const turn = i === 0 ? 0 : i === 3 ? 1 : i + 1;
        const wantLine = m
          ? turn === 0 || this.lines[turn === 1 ? 0 : turn === 2 ? 3 : 1].k > 0.55
          : !!tying && (i === 0 || i === 3);
        const on = wantLine ? 1 : 0;
        l.k = away ? 0 : l.k + Math.sign(on - l.k) * Math.min(Math.abs(on - l.k), dt * (wantLine ? (tying ? 1.55 : 0.95) : 2.8));
        if (l.k <= 0.04) {
          if (!wantLine) l.k = 0;
          l.mesh.visible = false;
          l.wasOn = false;
          return;
        }
        live = true;
        const c = cleats[i];
        const along = -c[2] + run[i];
        P0.set(this.side * c[0], c[1], c[2]).applyMatrix4(own.matrixWorld);
        P1.set(b.x + bsh * along - b.ox * reach, z + 0.14, -(b.y + bch * along - b.oy * reach));
        const span = P0.distanceTo(P1);
        const restLen = tying ? Math.max(span * 1.03, span + 0.14) : Math.max(span * 1.07, span + 0.34);
        if (!l.wasOn && wantLine) {
          l.sim.reset(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, 0.24, pierFloor, collider.resolve);
          l.wasOn = true;
        } else {
          if (l.wasOn && !wantLine) l.wasOn = false;
          l.sim.setEndpoints(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, true, pierFloor, collider.resolve);
        }
        l.sim.step(dt, env);
        writeRopeToLine(l.mesh, l.sim, l.k);
      });

      const plugged = sim.charge < sim.shore.charge - 1e-4 || sim.shore.fast;
      const on = m && plugged && hasPost && this.lines.every((l) => l.k > 0.9) ? 1 : 0;
      this.cableK = away ? 0 : this.cableK + Math.sign(on - this.cableK) * Math.min(Math.abs(on - this.cableK), dt * (on ? 0.75 : 2.6));
      if (this.cableK > 0.04 && !away) {
        P1.set(b.x - b.ox * 3.55 - Math.sin(b.h) * 1.2, z + 0.86, -(b.y - b.oy * 3.55 - Math.cos(b.h) * 1.2));
        P0.set(this.side * socket[0], socket[1], socket[2]).applyMatrix4(own.matrixWorld);
        const span = P1.distanceTo(P0);
        const cableRest = Math.max(span * 1.18, span + 0.72);
        if (!this.cableWasOn && on === 1) {
          this.cableSim.reset(P1.x, P1.y, P1.z, P0.x, P0.y, P0.z, cableRest, 0.45, pierFloor, collider.resolve);
          this.cableWasOn = true;
        } else {
          if (this.cableWasOn && on === 0) this.cableWasOn = false;
          this.cableSim.setEndpoints(P1.x, P1.y, P1.z, P0.x, P0.y, P0.z, cableRest, true, pierFloor, collider.resolve);
        }
        this.cableSim.step(dt, env);
        writeRopeToLine(this.cable, this.cableSim, this.cableK);
        const pulse = 0.65 + 0.35 * Math.sin(this.clock * (sim.shore.marina ? 6.5 : 3.5));
        const mat = this.cable.material as THREE.LineBasicMaterial;
        mat.color.setHex(sim.shore.marina ? 0x38d8ff : 0x22e088);
        mat.opacity = 0.65 + pulse * 0.35;
      } else {
        if (on === 0 || away) this.cableK = 0;
        this.cable.visible = false;
        this.cableWasOn = false;
      }
      if (!activeBerth && !live && this.cableK <= 0.04) this.berth = null;
    } else {
      for (const l of this.lines) {
        l.k = 0;
        l.wasOn = false;
        l.mesh.visible = false;
      }
      this.cableK = 0;
      this.cableWasOn = false;
      this.cable.visible = false;
    }

    // Anchor chain Verlet physics
    const an = sim.anchor;
    if (an) this.hook = an;
    this.out += Math.sign((an ? 1 : 0) - this.out) * Math.min(Math.abs((an ? 1 : 0) - this.out), dt * (an ? 0.42 : 0.30));
    if (this.seen < 3 && an) this.out = 1;
    const k = this.out;
    if (k > 0.01) {
      const bowZ = -sim.spec.length * 0.48;
      P0.set(0, 1.35, bowZ).applyMatrix4(own.matrixWorld);
      const bedY = -Math.max(1.5, this.hook.depth);
      collider.sync(pose.x, pose.y, pose.h, pose.z, sim.spec, null, true, bedY);
      env.floorY = undefined;
      env.collide = collider.resolve;
      const settled = Math.min(1, Math.max(0, (k - 0.25) / 0.55));
      const endX = P0.x + (this.hook.x - P0.x) * settled;
      const endZ = P0.z + (-this.hook.y - P0.z) * settled;
      const endY = Math.max(bedY + 0.03, P0.y - 0.5 - k * 4 * (1 - settled) + (bedY + 0.03 - (P0.y - 0.5)) * settled);
      const fullScope = Math.max(Math.hypot(this.hook.horiz, this.hook.depth) * 1.05, this.hook.depth + 2.5);
      this.chainSim.setEndpoints(P0.x, P0.y, P0.z, endX, endY, endZ, Math.max(0.6, fullScope * k), true, undefined, collider.resolve);
      this.chainSim.step(dt, env);
      writeRopeToLine(this.chain, this.chainSim, 1);
      this.anchorDot.position.set(endX, Math.max(-0.2, endY), endZ);
      this.anchorDot.visible = true;
    } else {
      this.chain.visible = false;
      this.anchorDot.visible = false;
    }

    // Live Verlet towline & pulsing red distress flare (VHF Tow & Salvage hook)
    const tow = this.towTarget;
    if (tow) {
      const targetWaveY = waveAt(tow.x, tow.y);
      if (tow.hooked) {
        const [sx, sy, sz] = STERN_TOW[sim.spec.id];
        const [bx, by] = towBowPoint(tow);
        const bowWaveY = waveAt(bx, by);
        const bridleH = tow.heading != null && tow.length != null ? 1.24 : 0.95;
        P0.set(sx, sy, sz).applyMatrix4(own.matrixWorld);
        P1.set(bx, bowWaveY + bridleH, -by);
        const span = P0.distanceTo(P1);
        const restLen = towLength(span, Math.hypot(tow.x - pose.x, tow.y - pose.y));
        collider.sync(pose.x, pose.y, pose.h, pose.z, sim.spec, null, true);
        env.floorY = undefined;
        env.collide = collider.resolve;
        if (!this.towWasOn) {
          this.towSim.reset(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, Math.min(2.0, span * 0.07), undefined, collider.resolve);
          this.towWasOn = true;
        } else {
          this.towSim.setEndpoints(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, restLen, true, undefined, collider.resolve);
        }
        this.towSim.step(dt, env);
        writeRopeToLine(this.towLine, this.towSim, 1);
      } else {
        this.towWasOn = false;
        this.towLine.visible = false;
      }

      if (tow.flare) {
        const p = (this.clock * 0.85) % 1;
        this.flareDot.position.set(tow.x, targetWaveY + 11.5 + Math.sin(this.clock * 1.6) * 0.9, -tow.y);
        this.flareDot.scale.setScalar(0.85 + 0.25 * Math.sin(this.clock * 9.0));
        this.flareDot.visible = true;
        this.flareRing.position.set(tow.x, targetWaveY + 0.35, -tow.y);
        this.flareRing.scale.setScalar(1 + p * 5.5);
        (this.flareRing.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.72;
        this.flareRing.visible = true;
      } else {
        this.flareDot.visible = false;
        this.flareRing.visible = false;
      }
    } else {
      this.towWasOn = false;
      this.towLine.visible = false;
      this.flareDot.visible = false;
      this.flareRing.visible = false;
    }
  }

  dispose() {
    for (const l of this.lines) {
      l.mesh.geometry.dispose();
      (l.mesh.material as THREE.Material).dispose();
    }
    this.cable.geometry.dispose();
    (this.cable.material as THREE.Material).dispose();
    this.chain.geometry.dispose();
    (this.chain.material as THREE.Material).dispose();
    this.anchorDot.geometry.dispose();
    (this.anchorDot.material as THREE.Material).dispose();
    this.towLine.geometry.dispose();
    (this.towLine.material as THREE.Material).dispose();
    this.flareDot.geometry.dispose();
    (this.flareDot.material as THREE.Material).dispose();
    this.flareRing.geometry.dispose();
    (this.flareRing.material as THREE.Material).dispose();
    this.group.clear();
  }
}

// ---- Stylized FSD Human Silhouettes for Simple View (Skipper, Schlooper Passengers, Dock Bystanders) ----

interface SimpleRider {
  root: THREE.Group;
  body: THREE.Group;
  ring: THREE.Mesh;
  of: Party;
  spot: number;
  along: number;
  d: number;
  wait: number;
  seat: number;
  jx: number;
  jz: number;
  turn: number;
  way: THREE.Vector3[];
  kinds: ('walk' | 'gap' | 'stepdown' | 'stepup')[];
  told: boolean;
  state: 'dock' | 'on' | 'seated' | 'off' | 'gone';
}

const PERSON_HEAD_GEO = new THREE.SphereGeometry(0.145, 12, 10);
const PERSON_TORSO_GEO = new THREE.CapsuleGeometry(0.165, 0.52, 6, 10);
const PERSON_LEGS_GEO = new THREE.CapsuleGeometry(0.135, 0.46, 5, 10);
const RIDER_RING_GEO = new THREE.RingGeometry(0.45, 0.62, 24).rotateX(-Math.PI / 2);

function makeFsdFigure(topColor: number, accentHead = 0xe8eef6): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.78, metalness: 0.04 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x384354, roughness: 0.85, metalness: 0.04 });
  const headMat = new THREE.MeshStandardMaterial({ color: accentHead, roughness: 0.72, metalness: 0.05 });

  const legs = new THREE.Mesh(PERSON_LEGS_GEO, legMat);
  legs.position.y = 0.40;
  legs.userData.shared = true;
  legs.userData.role = 'legs';

  const torso = new THREE.Mesh(PERSON_TORSO_GEO, topMat);
  torso.position.y = 1.06;
  torso.userData.shared = true;
  torso.userData.role = 'torso';

  const head = new THREE.Mesh(PERSON_HEAD_GEO, headMat);
  head.position.y = 1.58;
  head.userData.shared = true;
  head.userData.role = 'head';

  body.add(legs, torso, head);
  g.add(body);
  return g;
}

function disposeFigure(g: THREE.Group) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (!o.userData.shared) o.geometry.dispose();
      const m = o.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else if (m) m.dispose();
    }
  });
}

function setFigureSeated(body: THREE.Group, seated: boolean) {
  const legs = body.children[0];
  const torso = body.children[1];
  const head = body.children[2];
  if (seated) {
    legs.position.set(0, 0.22, -0.18);
    legs.rotation.x = Math.PI * 0.44;
    torso.position.set(0, 0.56, 0);
    head.position.set(0, 1.04, -0.02);
  } else {
    legs.position.set(0, 0.40, 0);
    legs.rotation.x = 0;
    torso.position.set(0, 1.06, 0);
    head.position.set(0, 1.58, 0);
  }
}

const PACE = 1.32;

export class SimplePeople {
  readonly group = new THREE.Group();
  private own: THREE.Object3D;
  private boatId: BoatId;
  private skipper: THREE.Group;
  private riders: SimpleRider[] = [];
  private of: Ride | null = null;
  private t = -1;
  private bystanders: { group: THREE.Group; x: number; y: number }[] = [];

  constructor(own: THREE.Object3D, boatId: BoatId, world: World) {
    this.own = own;
    this.boatId = boatId;

    // Stylized skipper seated at the helm of your own vessel.
    this.skipper = makeFsdFigure(0x3b82f6, 0xf2f5f9);
    setFigureSeated(this.skipper.children[0] as THREE.Group, true);
    this.own.add(this.skipper);
    this.placeSkipper();

    // Lightweight dock bystanders placed near harbor piers so docks feel alive in Simple View too.
    const palette = [0x94a3b8, 0x64748b, 0x7aa2d4, 0xd4a373];
    for (const place of world.meta.places) {
      if (place.mode !== 'dock') continue;
      const b = findBerths(world, place.x, place.y, 180, 1)[0];
      if (!b) continue;
      const z = pierDeck(world, b);
      const grp = new THREE.Group();
      for (let i = 0; i < 2; i++) {
        const fig = makeFsdFigure(palette[(place.n.length + i) % palette.length], 0xdbe3ee);
        const along = (i === 0 ? -5.8 : 6.4);
        const off = 4.2 + i * 0.45;
        const px = b.x + Math.sin(b.h) * along - b.ox * off;
        const py = b.y + Math.cos(b.h) * along - b.oy * off;
        fig.position.set(px, z, -py);
        fig.rotation.y = -Math.atan2(b.ox, b.oy);
        grp.add(fig);
      }
      grp.visible = false;
      this.group.add(grp);
      this.bystanders.push({ group: grp, x: b.x, y: b.y });
    }
    this.stranded(world);
  }

  /** The man by the wrecked cutter, on his crate. */
  private stranded(world: World) {
    const at = seat(world); if (!at) return; const fig = makeFsdFigure(HIS_LOOK.top, 0xe8eef6), grp = new THREE.Group(); setFigureSeated(fig.children[0] as THREE.Group, true);
    fig.position.set(at.x, at.h + 0.2, -at.y); fig.rotation.y = -at.a; grp.add(fig); grp.visible = false; this.group.add(grp); this.bystanders.push({ group: grp, x: at.x, y: at.y });
  }

  private placeSkipper() {
    const s = BOAT_SEATS[this.boatId][0];
    this.skipper.position.set(s[0], s[1] - 0.16, s[2]);
    this.skipper.rotation.y = s[3];
  }

  setBoat(id: BoatId) {
    this.boatId = id;
    this.placeSkipper();
    for (const r of this.riders) {
      if (r.state === 'seated') {
        const seats = BOAT_SEATS[this.boatId];
        const s = seats[Math.min(r.seat, seats.length - 1)];
        r.root.position.set(s[0], s[1] - 0.16, s[2]);
        r.root.rotation.y = s[3];
      }
    }
  }

  private clearRiders() {
    for (const r of this.riders) {
      r.root.removeFromParent();
      disposeFigure(r.root);
    }
    this.riders = [];
    this.of = null;
  }

  update(rides: Rides | null, sim: Sim, pose: Pose, w: World) {
    const dt = this.t < 0 ? 0.016 : Math.min(0.25, Math.max(0, sim.t - this.t));
    this.t = sim.t;

    // Distance-cull ambient harbor bystanders to nearby docks (< 160 m).
    for (const bs of this.bystanders) {
      bs.group.visible = Math.hypot(bs.x - pose.x, bs.y - pose.y) < 160;
    }

    const r = rides?.ride ?? null;
    const on = r && r.leg !== 'offer' ? r : null;
    if (this.of && on !== this.of) {
      if (this.riders.some((q) => q.state === 'off') && !on) {
        this.walk(sim, dt);
        return;
      }
      this.clearRiders();
    }
    if (!on) return;
    if (!this.of) this.of = on;

    const seats = BOAT_SEATS[this.boatId];
    const fresh = on.parties.filter((q) => !q.out && !this.riders.some((o) => o.of === q));
    if (fresh.length) {
      const taken = new Set(this.riders.filter((o) => !o.of.out).map((o) => o.seat));
      const free = seats.map((_, i) => i).filter((i) => i > 0 && !taken.has(i));
      const line = fresh.flatMap((q) => q.people.map((l) => ({ l, q })));
      line.forEach(({ l, q }, i) => {
        if (i >= free.length) return;
        const root = makeFsdFigure(l.top, l.head === 'sock' ? 0xf6efe0 : 0xe8eef6);
        root.scale.setScalar(l.height);
        const ring = new THREE.Mesh(
          RIDER_RING_GEO,
          new THREE.MeshBasicMaterial({ color: 0x3d8bff, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
        );
        ring.position.y = 0.06;
        ring.userData.shared = true;
        root.add(ring);
        this.riders.push({
          root,
          body: root.children[0] as THREE.Group,
          ring,
          of: q,
          spot: i,
          along: (i - (line.length - 1) / 2) * 0.8,
          d: 0,
          wait: i * 1.25,
          seat: free[i],
          jx: ((i * 7) % 5) * 0.13,
          jz: ((i * 3) % 4) * 0.12,
          turn: 0,
          way: [],
          kinds: [],
          told: false,
          state: 'dock',
        });
      });
    }

    const g = sim.ap.goal;
    const by = (s: { x: number; y: number } | null | undefined, q: SimpleRider) =>
      !!s && Math.hypot(s.x - q.of.from.x, s.y - q.of.from.y) < 600;

    for (const q of this.riders) {
      if (q.state !== 'dock' || q.of.on) continue;
      const c = by(sim.moored, q) ? sim.moored : g?.mode === 'dock' && by(g, q) ? g.berth : null;
      q.root.visible = !!c;
      if (!c) continue;
      const z = pierDeck(w, c);
      const pierLip = sim.spec.beam / 2 + 0.6;
      const off = Math.max(3.4, pierLip + 1.0) + q.jx;
      const x = c.x + Math.sin(c.h) * q.along - c.ox * off;
      const y = c.y + Math.cos(c.h) * q.along - c.oy * off;
      if (q.root.parent !== this.group) this.group.add(q.root);
      q.root.position.set(x, z, -y);
      q.root.rotation.y = -Math.atan2(pose.x - x, pose.y - y);
      setFigureSeated(q.body, false);
      q.ring.visible = true;
      q.ring.scale.setScalar(0.92 + 0.14 * Math.sin(sim.t * 3.5 + q.spot));
      if (on.leg === 'board' && c === sim.moored && on.t > q.wait + 1) this.start(q, true, pose, c, z, sim.spec.beam);
    }

    for (const q of this.riders) {
      if (q.of.on && (q.state === 'dock' || q.state === 'on')) this.sit(q);
    }

    if (on.leg === 'leave' && sim.moored) {
      const z = pierDeck(w, sim.moored);
      let n = 0;
      for (const q of this.riders) {
        if (q.of.out && !q.told) {
          q.told = true;
          q.wait = n++ * 1.5;
        }
        if (q.told && q.state === 'seated' && on.t > q.wait + 0.8) this.start(q, false, pose, sim.moored, z, sim.spec.beam);
      }
    }

    this.walk(sim, dt);
  }

  private start(q: SimpleRider, aboard: boolean, p: Pose, b: Berth, z: number, beam: number) {
    this.own.updateMatrixWorld(true);
    const ch = Math.cos(p.h);
    const sh = Math.sin(p.h);
    const side = -b.ox * ch + b.oy * sh > 0 ? 1 : -1;
    const L = (x: number, y: number, h: number) => this.own.worldToLocal(new THREE.Vector3(x, h, -y));
    const bsh = Math.sin(b.h);
    const bch = Math.cos(b.h);
    const bow = (a: number, off: number) => {
      const x = b.x + bsh * a - b.ox * off;
      const y = b.y + bch * a - b.oy * off;
      return L(x, y, z);
    };
    const gate = ACCESS[this.boatId];
    const seats = BOAT_SEATS[this.boatId];
    const s = seats[Math.min(q.seat, seats.length - 1)];
    const pierLip = beam / 2 + 0.6;
    const pierEdgeOff = pierLip + 0.25;
    const walkOff = Math.max(3.8, pierLip + 1.35) + q.jx;
    const gateX = p.x - sh * gate.z;
    const gateY = p.y - ch * gate.z;
    const alongGate = (gateX - b.x) * bsh + (gateY - b.y) * bch;
    const edge = L(b.x + bsh * alongGate - b.ox * pierEdgeOff, b.y + bch * alongGate - b.oy * pierEdgeOff, z);
    const gunwale = new THREE.Vector3(side * gate.edge, gate.step, gate.z);
    const rail = new THREE.Vector3(side * gate.rail, gate.deck, gate.z);
    const seatSpot = new THREE.Vector3(s[0], gate.deck, s[2]);
    const hasStep = Math.abs(gate.step - gate.deck) > 0.12;

    if (aboard) {
      q.root.getWorldPosition(V);
      q.way = [this.own.worldToLocal(V.clone()), edge, gunwale, rail, seatSpot];
      q.kinds = ['walk', 'gap', hasStep ? 'stepdown' : 'walk', 'walk'];
    } else {
      q.way = [seatSpot, rail, gunwale, edge, bow(-2.4 + q.jz, walkOff), bow(16 + q.seat * 1.4, walkOff)];
      q.kinds = ['walk', hasStep ? 'stepup' : 'walk', 'gap', 'walk', 'walk'];
    }
    q.d = 0;
    q.state = aboard ? 'on' : 'off';
    q.ring.visible = false;
    setFigureSeated(q.body, false);
    this.own.add(q.root);
    q.root.position.copy(q.way[0]);
    q.turn = Math.atan2(-(q.way[1].x - q.way[0].x), -(q.way[1].z - q.way[0].z));
    q.root.rotation.y = q.turn;
  }

  private sit(q: SimpleRider) {
    const seats = BOAT_SEATS[this.boatId];
    const s = seats[Math.min(q.seat, seats.length - 1)];
    this.own.add(q.root);
    q.state = 'seated';
    q.ring.visible = false;
    setFigureSeated(q.body, true);
    q.root.visible = true;
    q.root.position.set(s[0], s[1] - 0.16, s[2]);
    q.root.rotation.y = s[3];
    q.turn = s[3];
  }

  private ashore(q: SimpleRider) {
    const o = this.own.localToWorld(V.set(0, 0, 0)).clone();
    const a = this.own.localToWorld(W.set(0, 0, -1)).sub(o);
    for (const v of q.way) this.own.localToWorld(v);
    this.own.localToWorld(q.root.position);
    q.turn += Math.atan2(-a.x, -a.z);
    q.root.rotation.y = q.turn;
    this.group.add(q.root);
  }

  private walk(sim: Sim, dt: number) {
    const ease = 1 - Math.exp(-dt * 9);
    const seats = BOAT_SEATS[this.boatId];
    for (const q of this.riders) {
      if (q.state === 'on' || q.state === 'off') {
        q.d += PACE * dt;
        let left = q.d;
        let i = 0;
        let segU = 0;
        let kind: 'walk' | 'gap' | 'stepdown' | 'stepup' = 'walk';
        for (; i < q.way.length - 1; i++) {
          const n = q.way[i].distanceTo(q.way[i + 1]);
          if (left <= n) {
            kind = q.kinds[i] ?? 'walk';
            segU = n > 1e-5 ? left / n : 1;
            if (n > 1e-5) {
              if (kind !== 'walk') {
                const aPt = q.way[i];
                const bPt = q.way[i + 1];
                const su = segU * segU * (3 - 2 * segU);
                const dy = bPt.y - aPt.y;
                V.x = aPt.x + (bPt.x - aPt.x) * su;
                V.z = aPt.z + (bPt.z - aPt.z) * su;
                if (dy < -0.15) {
                  V.y = aPt.y + dy * (segU * segU) + Math.sin(segU * Math.PI) * 0.04;
                } else if (dy > 0.15) {
                  const up = 1 - (1 - segU) * (1 - segU);
                  V.y = aPt.y + dy * up + Math.sin(segU * Math.PI) * 0.06;
                } else {
                  V.y = aPt.y + dy * su + Math.sin(segU * Math.PI) * 0.07;
                }
              } else {
                V.lerpVectors(q.way[i], q.way[i + 1], segU);
              }
            } else {
              V.copy(q.way[i + 1]);
            }
            break;
          }
          left -= n;
        }
        if (i >= q.way.length - 1) {
          if (q.state === 'on') this.sit(q);
          else {
            q.state = 'gone';
            q.root.visible = false;
          }
        } else {
          q.root.position.copy(V);
          const a = q.way[i], c = q.way[i + 1];
          const want = Math.atan2(-(c.x - a.x), -(c.z - a.z));
          q.turn += Math.atan2(Math.sin(want - q.turn), Math.cos(want - q.turn)) * ease;
          q.root.rotation.y = q.turn;
          // Crisp walk bob or boarding lean
          q.body.position.y = kind === 'walk' ? Math.abs(Math.sin(q.d * 4.5)) * 0.04 : 0;
          q.body.rotation.x = kind !== 'walk' ? -Math.sin(segU * Math.PI) * 0.18 : 0;
        }
        if (q.state === 'off' && i >= q.way.length - 3 && q.root.parent === this.own) this.ashore(q);
      } else if (q.state === 'seated') {
        const s = seats[Math.min(q.seat, seats.length - 1)];
        W.set(s[0], s[1] - 0.16, s[2]);
        q.root.position.lerp(W, ease);
        q.turn += Math.atan2(Math.sin(s[3] - q.turn), Math.cos(s[3] - q.turn)) * ease;
        q.root.rotation.y = q.turn;
        q.body.position.y = 0;
        q.body.rotation.x = 0;
        q.body.rotation.z = -sim.boat.roll * 0.45;
      }
    }
  }

  dispose() {
    this.clearRiders();
    this.skipper.removeFromParent();
    disposeFigure(this.skipper);
    for (const bs of this.bystanders) {
      bs.group.removeFromParent();
      disposeFigure(bs.group);
    }
    this.bystanders = [];
    this.group.clear();
  }
}
