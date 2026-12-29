// The player's boat: supports Solstice 41 ('yacht'), Skipjack 30 ('runabout'), Twinfin 44 ('catamaran'),
// and Ironclad 38 ('launch'). Bow toward -Z, starboard +X, waterline at y = 0.
import * as THREE from 'three';
import type { Glass } from '../dive.ts';
import { Kit, at, both, box, cyl, limb, lines, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { U } from './atmosphere.ts';
import { drawing, light } from '../level.ts';
import { teakTexture } from './textures.ts';
import { Fused, S, duskFall, glowSet, halos, running, yachtFinish } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { Person } from './people.ts';
import { MPH } from '../../sim/autopilot.ts';
import { CAMERAS } from '../../sim/cameras.ts';
import { Artifact } from './artifact.ts';
import { SOCK_BOY } from '../../sim/look.ts';
import { drawLock } from '../lockmark.ts';
import { boatById } from '../../sim/boats.ts';
import type { BoatId, BoatSpec } from '../../sim/boats.ts';
import type { BoatCosmetics, EnsignId } from '../../sim/upgrades.ts';
import type { Sim } from '../../sim/sim.ts';
import type { Pose } from '../view.ts';
import { old } from '../look.ts';
import { buildSkipjack, wetHull } from './skipjack.ts';
import type { Skipjack } from './skipjack.ts';

// More sections across the curved topsides on Full. Keep longitudes aligned with the chrome rail.
const hullRows = (rows: number) => drawing.level === 'full' ? Math.round(rows * 1.5) : rows;
const FM = new THREE.Matrix4(), FS = new THREE.Vector3();
/** Planar texture coordinates in metres, for decks and cushions. */
const planar = (g: THREE.BufferGeometry, sx: number, sz: number) => { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / sx; uv[i * 2 + 1] = p.getZ(i) / sz; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
const swapUV = (g: THREE.BufferGeometry) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i)); return g; };

/** Cushion top in hull coordinates and facing angle. Seat zero belongs to the skipper. */
export const BOAT_SEATS: Record<BoatId, [number, number, number, number][]> = {
  yacht: [
    [0.56, 1.465, 0.15, 0],
    [-0.39, 1.175, 5.38, -0.3],
    [1.26, 1.175, 4.55, Math.PI / 2 + 0.2],
    [0.39, 1.175, 5.38, 0.25],
    [-1.26, 1.175, 4.55, -Math.PI / 2 - 0.2],
    [1.26, 1.175, 3.75, Math.PI / 2],
    [-1.26, 1.175, 3.75, -Math.PI / 2],
  ],
  runabout: [
    [0.54, 1.225, 0.40, 0],
    [-0.54, 1.225, 0.40, 0],
    [0.96, 1.015, 2.0, Math.PI / 2 + 0.15],
    [-0.96, 1.015, 2.0, -Math.PI / 2 - 0.15],
    [0.0, 1.04, 2.86, 0],
  ],
  catamaran: [
    [0.65, 2.095, -1.65, 0],
    [1.50, 1.94, 1.65, Math.PI / 2],
    [-1.50, 1.94, 1.65, -Math.PI / 2],
    [1.50, 1.94, 3.10, Math.PI / 2],
    [-1.50, 1.94, 3.10, -Math.PI / 2],
    [1.50, 1.94, 4.50, Math.PI / 2 + 0.15],
    [-1.50, 1.94, 4.50, -Math.PI / 2 - 0.15],
    [0.52, 1.94, 4.82, 0.15],
    [-0.52, 1.94, 4.82, -0.15],
  ],
  launch: [
    [0.56, 1.685, -1.25, 0],
    [-0.56, 1.685, -1.25, 0],
    [1.48, 1.51, 2.55, Math.PI / 2],
    [-1.48, 1.51, 2.55, -Math.PI / 2],
    [1.48, 1.51, 3.55, Math.PI / 2],
  ],
};

export interface Palette {
  gel: Finish; pearl: Finish; boot: Finish; foul: Finish; dark: Finish; glass: Finish;
  shell: Finish; steel: Finish; rubber: Finish; teak: Finish; plain: Finish;
  hide: Finish; tan: Finish; solar: Finish; led: Finish; warm: Finish; stone: Finish;
}

export interface BuildOut {
  wind: THREE.Mesh;
  screens: THREE.Group;
  radar: THREE.Mesh;
  wheel: THREE.Mesh;
  throttles: THREE.Mesh;
  artifact: Artifact;
  plateGeo: THREE.BufferGeometry;
  flagBase: P3;
  flagTop: P3;
  fendPts: { x: number; y: number; z: number; s: number }[];
  cleats: P3[];
  bow: P3;
  socket: P3;
  cabinPos: P3;
  lamps: Lamp[];
  helmEye: P3;
  platform: P3;
  wheelPos: P3;
}

/** Swept box block helper for angled pilothouse/windscreen/cowl forms. */
function slopedBlock(w: number, h: number, l: number, rake: number, r = 0.12, aft = 0): THREE.BufferGeometry {
  const g = box(w, h, l, r);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5;
    const z = p.getZ(i);
    p.setZ(i, z + (z < 0 ? rake : -aft) * t);
    p.setX(i, p.getX(i) * (1 - 0.08 * t));
  }
  g.computeVertexNormals();
  return g;
}

export class Yacht {
  readonly spec: BoatSpec;
  readonly hullColor: number;
  readonly seats: [number, number, number, number][];
  readonly helmEye: P3;
  readonly platform: P3;
  /** The main screen at the helm. */
  glassAt!: Glass;
  readonly group = new THREE.Group(); /** The locked compartment in the port end of the dash. */ readonly artifact: Artifact; /** The player's own character. */ readonly skipper = new Person(SOCK_BOY); readonly accent: THREE.Color; readonly outside = new THREE.Group(); readonly pane: THREE.MeshPhysicalMaterial;
  private glow = glowSet(); private screen: THREE.MeshBasicMaterial; private radar: THREE.Mesh; private cabin: THREE.PointLight; private wheel: THREE.Mesh; private throttles: THREE.Mesh; private flag: THREE.Group; private wind = { value: new THREE.Vector2(5, 0) };
  private fend: { x: number; y: number; z: number; s: number; k: number }[] = []; private fenders: THREE.InstancedMesh; /** Deck cleats on the starboard side, tip of the bow roller, and starboard shore-power inlet. */ readonly cleats: P3[] = []; bow: P3 = [0, 0, 0]; socket: P3 = [1.86, 1.12, 3.0]; private helm = document.createElement('canvas'); private helmTex: THREE.CanvasTexture;
  private teakTex: THREE.DataTexture; private nameCanvas = document.createElement('canvas'); private nameTex: THREE.CanvasTexture; private flagCanvas = document.createElement('canvas'); private flagTex: THREE.CanvasTexture; private uber: THREE.MeshPhysicalMaterial; private disposed = false;
  /** Engines that turn with the wheel, on the remodelled boat. */ private skipjack: Skipjack | null = null;
  private titleText = ''; private portText = 'PEPPERWOOD'; private ensign: EnsignId = 'stars';

  constructor(boatId: BoatId = 'yacht', cosmetics?: BoatCosmetics | null) {
    this.spec = boatById(boatId);
    this.hullColor = cosmetics?.hullColor ?? this.spec.hullColor;
    this.seats = BOAT_SEATS[this.spec.id];
    this.accent = new THREE.Color(cosmetics?.accentColor ?? this.spec.accentColor);

    const teakT = this.teakTex = teakTexture(drawing.level);
    const uber = this.uber = yachtFinish(this.glow, teakT);
    const k = new Fused();
    const P: Palette = {
      gel: { c: this.hullColor, r: 0.30, m: 0.55, k: 1, s: S.gel },
      pearl: { c: 0xf3f3f0, r: 0.42, k: 0.8, s: S.gel },
      boot: { c: 0xeceeee, r: 0.3, k: 1 },
      foul: { c: 0x0a0f16, r: 0.6, k: 0.2 },
      dark: { c: 0x12161b, r: 0.3, m: 0.55, k: 1 },
      glass: { c: 0x04070a, r: 0.04, m: 0.25, k: 1 },
      shell: { c: 0xe4e4e0, r: 0.45, k: 0.35 },
      steel: { c: 0xdfe4e7, r: 0.12, m: 1 },
      rubber: { c: 0x15181b, r: 0.75 },
      teak: { c: 0xffffff, r: 0.58, s: S.teak },
      plain: { c: 0x8d6a47, r: 0.45, k: 0.5 },
      hide: { c: 0xe9e0d2, r: 0.62, s: S.hide },
      tan: { c: 0x9a5f38, r: 0.55, s: S.hide },
      solar: { c: 0x070c18, r: 0.2, m: 0.35, k: 1, s: S.solar },
      led: { c: 0x05070a, r: 0.4, s: S.accent },
      warm: { c: 0x0a0806, r: 0.4, s: S.warm },
      stone: { c: 0x23262a, r: 0.22, k: 0.9 },
    };

    this.pane = new THREE.MeshPhysicalMaterial({ color: 0x0a1218, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.7, side: THREE.DoubleSide, depthWrite: false });
    this.screen = new THREE.MeshBasicMaterial();

    let out: BuildOut;
    switch (this.spec.id) {
      case 'runabout': out = old() ? this.buildRunabout(k, P, uber) : this.skipjack = this.buildSkipjack(k, P); break;
      case 'catamaran': out = this.buildCatamaran(k, P, uber); break;
      case 'launch': out = this.buildLaunch(k, P, uber); break;
      case 'yacht':
      default: out = this.buildYacht(k, P, uber); break;
    }

    this.radar = out.radar;
    this.wheel = out.wheel;
    this.throttles = out.throttles;
    this.artifact = out.artifact;
    this.helmEye = out.helmEye;
    this.platform = out.platform;
    this.bow = out.bow;
    this.socket = out.socket;
    for (const c of out.cleats) this.cleats.push(c);
    for (const f of out.fendPts) this.fend.push({ ...f, k: 0 });

    this.skipper.grips = [
      new THREE.Vector3(out.wheelPos[0] - 0.178, out.wheelPos[1] + 0.04, out.wheelPos[2]),
      new THREE.Vector3(out.wheelPos[0] + 0.178, out.wheelPos[1] + 0.04, out.wheelPos[2]),
    ];
    this.skipper.seat(...this.seats[0]);
    this.skipper.stance = 'sit';
    this.group.add(this.artifact.group, this.skipper.mesh, k.build(uber), out.wind, out.screens, this.radar, this.wheel, this.throttles);
    if (this.skipjack) this.group.add(...this.skipjack.motors, ...this.skipjack.extra);

    // Transom name and hailing port, re-painted once Inter Variable finishes loading or cosmetics change.
    const nameCanvas = this.nameCanvas;
    nameCanvas.width = 1024;
    nameCanvas.height = 256;
    const nameTex = this.nameTex = new THREE.CanvasTexture(nameCanvas);
    nameTex.colorSpace = THREE.SRGBColorSpace;
    nameTex.wrapS = nameTex.wrapT = THREE.RepeatWrapping;
    nameTex.anisotropy = 8;
    const plate = new THREE.Mesh(out.plateGeo, new THREE.MeshStandardMaterial({ map: nameTex, transparent: true, roughness: 0.25, metalness: 0.7, depthWrite: false, emissive: 0xffffff, emissiveMap: nameTex, emissiveIntensity: 0.12 }));
    plate.receiveShadow = true;
    this.group.add(plate);

    // Ensign on a raked staff, streaming with the wind the boat feels.
    this.flagCanvas.width = 380;
    this.flagCanvas.height = 200;
    const flagT = this.flagTex = new THREE.CanvasTexture(this.flagCanvas);
    flagT.colorSpace = THREE.SRGBColorSpace;
    flagT.wrapS = flagT.wrapT = THREE.RepeatWrapping;
    flagT.anisotropy = 8;
    this.applyCosmetics(cosmetics);
    document.fonts?.load("500 40px 'Inter Variable'").then(() => { this.paintName(); if (!this.disposed) this.skipjack?.repaint(); }, () => {});
    const fm = new THREE.MeshStandardMaterial({ map: flagT, side: THREE.DoubleSide, roughness: 0.85 });
    fm.onBeforeCompile = (q) => { q.uniforms.uT = U.uT; q.uniforms.uWind = this.wind; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform vec2 uWind;').replace('#include <beginnormal_vertex>', 'float fu = uv.x, pw = clamp(uWind.x / 9.0, 0.0, 1.0), fr = 4.0 + 7.0 * pw, p1 = fu * 7.0 + uv.y * 0.9 - uT * fr, p2 = fu * 15.0 + uv.y * 2.6 - uT * fr * 1.7, am = fu * (0.05 + 0.06 * pw); vec3 objectNormal = normalize(vec3(-am * 8.0 * cos(p1) - am * 5.0 * cos(p2), 0.0, 1.0));').replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.z += am * (sin(p1) + 0.4 * sin(p2)); transformed.x *= mix(0.34, 1.0 - 0.05 * pw, smoothstep(0.0, 0.45, pw)); transformed.y -= fu * mix(0.42, 0.04, smoothstep(0.0, 0.5, pw)) + fu * fu * 0.05;'); };
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.80, 0.43, 22, 6).translate(0.40, 0, 0), fm);
    cloth.castShadow = true;
    this.flag = new THREE.Group();
    this.flag.add(cloth);
    this.flag.position.set(...out.flagTop);
    const [fx, fy, fz] = out.flagBase;
    this.group.add(
      this.flag,
      new Fused()
        .add(P.plain, at(cyl(0.011, 0.016, 1.25, 10), fx, fy + 0.62, fz + 0.07, 0.24))
        .add(P.steel, at(new THREE.SphereGeometry(0.024, 10, 8), fx, fy + 1.24, fz + 0.225), at(cyl(0.024, 0.03, 0.10, 12), fx, fy + 0.08, fz - 0.05, 0.24))
        .build(uber),
    );

    // Fenders that swing out for docking.
    const fg = new Fused()
      .add({ c: 0x1b2a40, r: 0.5, k: 0.3 }, at(new THREE.CapsuleGeometry(0.15, 0.52, 8, 18)))
      .add({ c: 0xe9ebec, r: 0.5, k: 0.3 }, at(cyl(0.154, 0.154, 0.05, 18), 0, 0.2, 0), at(cyl(0.154, 0.154, 0.05, 18), 0, -0.2, 0))
      .add(P.rubber, at(cyl(0.035, 0.05, 0.08, 10), 0, 0.43, 0))
      .add({ c: 0xe8e4d8, r: 0.9 }, at(cyl(0.009, 0.009, 0.38, 6), 0, 0.62, 0))
      .geometry();
    this.fenders = new THREE.InstancedMesh(fg, uber, this.fend.length);
    this.fenders.castShadow = true;
    this.fenders.frustumCulled = false;
    this.fenders.visible = false;
    this.group.add(this.fenders);

    this.helm.width = 1536;
    this.helm.height = 432;
    this.helmTex = new THREE.CanvasTexture(this.helm);
    this.helmTex.colorSpace = THREE.SRGBColorSpace;
    this.screen.map = this.helmTex;
    this.drawHelm(0, false, 'Docked', [], { x: 0, y: 0, h: 0, z: 0, pitch: 0, roll: 0 }, [], 0);

    this.cabin = new THREE.PointLight(0xffb36a, 0, 7, 1.7);
    this.cabin.position.set(...out.cabinPos);
    this.group.add(this.cabin, halos(out.lamps));
  }

  private makeWheel(P: Palette, uber: THREE.Material, pos: P3): THREE.Mesh {
    const full = drawing.level === 'full', sides = full ? 14 : light() ? 9 : 10;
    const grip = new THREE.TorusGeometry(0.19, 0.017, sides, full ? 72 : 36);
    // Run the leather seam around the inner lip. Two 62 cm panels close the loop at the spokes.
    const uv = grip.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) - 0.36) * 0.17, uv.getX(i) * 1.24);
    const rim = new Fused()
      .add(P.tan, grip)
      .add(P.steel, at(box(0.36, 0.030, 0.012, 0.005)), at(box(0.030, 0.19, 0.012, 0.005), 0, -0.09, 0))
      .add(P.dark, at(cyl(0.045, 0.045, 0.03, 18), 0, 0, 0, Math.PI / 2));
    // The index band turns with the wheel, so its angle can be read from the helm.
    rim.add(P.boot, new THREE.TorusGeometry(0.19, 0.0182, sides, 3, 0.11).rotateZ(Math.PI / 2 - 0.055));
    if (!light()) {
      // Machined centre boss with an inset enamel cap and six hex fasteners.
      rim.add(P.steel, at(cyl(0.043, 0.045, 0.006, 32), 0, 0, 0.017, Math.PI / 2));
      rim.add(P.gel, at(cyl(0.027, 0.029, 0.006, 32), 0, 0, 0.022, Math.PI / 2));
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * i / 3;
        rim.add(P.dark, at(cyl(0.0035, 0.0035, 0.003, 6), 0.036 * Math.cos(a), 0.036 * Math.sin(a), 0.021, Math.PI / 2));
      }
      // Rubber spoke inlays and an ivory compass needle.
      for (const side of [-1, 1]) rim.add(P.rubber, at(new THREE.BoxGeometry(0.082, 0.011, 0.004), side * 0.113, 0, 0.007));
      rim.add(P.boot, at(new THREE.ConeGeometry(0.008, 0.035, 4), 0, 0, 0.026));
    }
    const w = rim.build(uber);
    w.position.set(...pos);
    w.rotation.x = -0.5;
    return w;
  }

  /** Twin binnacle throttle levers pivoted at their base so Helm view shows live ahead/reverse thrust. */
  private makeThrottles(P: Palette, uber: THREE.Material, pos: P3, height = 0.16): THREE.Mesh {
    const levers = new Fused()
      .add(P.steel, at(cyl(0.012, 0.012, height, 8), -0.03, height * 0.5, 0), at(cyl(0.012, 0.012, height, 8), 0.03, height * 0.5, 0))
      .add(P.dark, at(new THREE.SphereGeometry(0.028, 10, 8), -0.03, height, 0), at(new THREE.SphereGeometry(0.028, 10, 8), 0.03, height, 0))
      .add(P.steel, at(cyl(0.014, 0.014, 0.09, 8), 0, height, 0, 0, 0, Math.PI / 2));
    if (!light()) for (const side of [-1, 1]) {
      levers.add(P.steel, at(cyl(0.014, 0.014, 0.006, 16), side * 0.056, height, 0, 0, 0, Math.PI / 2));
      levers.add(P.boot, at(new THREE.BoxGeometry(0.012, 0.005, 0.012), side * 0.03, height + 0.025, 0.007));
    }
    const t = levers.build(uber);
    t.position.set(...pos);
    return t;
  }

  private makeScreens(xR: number, xL: number, y: number, z: number, tilt = -0.35, w = 0.72, h = 0.4): THREE.Group {
    this.glassAt = { x: xR, y, z, tilt, w, h };
    const a = new THREE.PlaneGeometry(w, h), b = a.clone();
    for (let i = 0; i < 4; i++) {
      a.attributes.uv.setX(i, a.attributes.uv.getX(i) / 2 + 0.5);
      b.attributes.uv.setX(i, b.attributes.uv.getX(i) / 2);
    }
    return new Kit().add(this.screen, at(a, xR, y, z, tilt), at(b, xL, y, z, tilt)).build(false);
  }

  private makeRadar(P: Palette, uber: THREE.Material, pos: P3, span = 0.62): THREE.Mesh {
    const r = new Fused()
      .add(P.pearl, limb([[-span, 0, 0], [0, 0, 0], [span, 0, 0]], [0.055, 0.07, 0.055], 0.7, 24, 10))
      .add(P.dark, at(box(span * 1.68, 0.03, 0.012, 0.005), 0, 0, -0.062))
      .build(uber);
    r.position.set(...pos);
    return r;
  }

  private addHelmSeat(k: Fused, P: Palette, x: number, fl: number, z: number) {
    const met = (g: THREE.BufferGeometry) => planar(g, 1, 1);
    k.add(P.hide, met(at(box(0.54, 0.13, 0.52, 0.06), x, fl + 0.72, z)), at(box(0.44, 0.52, 0.10, 0.05), x, fl + 1.05, z + 0.29, -0.14), at(box(0.30, 0.15, 0.09, 0.04), x, fl + 1.41, z + 0.345, -0.14));
    k.add(P.tan, ...[1, -1].map((s) => at(box(0.09, 0.58, 0.17, 0.04), x + s * 0.255, fl + 1.02, z + 0.26, -0.14)), ...[1, -1].map((s) => at(box(0.08, 0.11, 0.5, 0.035), x + s * 0.27, fl + 0.80, z)));
    k.add(P.tan, at(box(0.50, 0.60, 0.07, 0.034), x, fl + 1.03, z + 0.345, -0.14));
    k.add(P.dark, at(box(0.50, 0.05, 0.46, 0.02), x, fl + 0.635, z));
    k.add(P.steel, at(cyl(0.05, 0.05, 0.6, 14), x, fl + 0.32, z), at(cyl(0.17, 0.19, 0.03, 20), x, fl + 0.02, z), tube([[x - 0.17, fl + 0.6, z - 0.2], [x - 0.17, fl + 0.32, z - 0.36], [x + 0.17, fl + 0.32, z - 0.36], [x + 0.17, fl + 0.6, z - 0.2]], 0.013, 24));
  }

  private addCleats(k: Fused, P: Palette, H: ReturnType<typeof lines>, us: number[], xOff = 0): P3[] {
    const D = H.deck;
    for (const u of us) {
      for (const s of [1, -1]) {
        const x = s * (xOff + H.half(u) - 0.1), y = D(u) + 0.045, z = H.z(u);
        if (drawing.level === 'full') {
          k.add(P.rubber, at(new THREE.BoxGeometry(0.061, 0.006, 0.207), x, y - 0.006, z));
          for (const side of [-1, 1]) {
            k.add(P.dark, at(cyl(0.007, 0.007, 0.003, 8), x, y + 0.005, z + side * 0.077));
            k.add(P.steel, at(cyl(0.005, 0.005, 0.003, 6), x, y + 0.007, z + side * 0.077));
          }
        }
        k.add(P.steel, limb([[x, y + 0.065, z - 0.15], [x, y + 0.05, z], [x, y + 0.065, z + 0.15]], [0.010, 0.021, 0.010], 0.8, 12, 8), at(cyl(0.013, 0.018, 0.06, 10), x, y + 0.02, z - 0.045), at(cyl(0.013, 0.018, 0.06, 10), x, y + 0.02, z + 0.045), at(box(0.055, 0.008, 0.2, 0.003), x, y, z));
      }
    }
    return [us[0], us[1], us[1], us[2]].map((u): P3 => [xOff + H.half(u) - 0.1, D(u) + 0.11, H.z(u)]);
  }

  private addCamPod(k: Fused, P: Palette, x: number, y: number, z: number, a: number) {
    const s = Math.sin(a), f = Math.cos(a);
    k.add(P.dark, at(box(0.12, 0.10, 0.19, 0.042), x, y, z, 0, -a));
    k.add(P.steel, at(cyl(0.041, 0.041, 0.02, 14), x + s * 0.095, y, z - f * 0.095, Math.PI / 2, 0, a));
    k.add(P.glass, at(new THREE.SphereGeometry(0.032, 12, 8), x + s * 0.10, y, z - f * 0.10));
  }

  /** Original 12.5 m luxury electric day yacht ('yacht' / Solstice 41) — 100% faithful. */
  private buildYacht(k: Fused, P: Palette, uber: THREE.Material): BuildOut {
    const { gel, pearl, boot, foul, dark, glass, shell, steel, rubber, teak, plain, hide, tan, solar, led, warm, stone } = P;
    const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7), met = (g: THREE.BufferGeometry) => planar(g, 1, 1);

    const H = lines({ len: 12.3, beam: 4, draft: 0.72, deck: 1.32, sheer: 0.36, full: 0.52, flare: 0.86, chine: 0.02, rake: 0.55 }), D = H.deck, CO = 0.40, SOLE = 0.66;
    const edge = (u: number) => 0.80 - 0.05 * Math.sin(u * Math.PI) + 0.03 * u * u;
    k.add(foul, both(56, 6, H.bottom), both(56, 1, (u, v) => H.side(u, v * 0.10))); k.add(boot, both(56, 1, (u, v) => H.side(u, 0.10 + v * 0.045, 0.004)));
    k.add(gel, both(84, hullRows(12), (u, v) => { const q = 0.145 + v * (edge(u) - 0.145); return H.side(u, q, 0.035 * Math.exp(-Math.pow((q - 0.60 - 0.12 * u) * 9, 2)) * Math.min(1, u * 5) * (1 - Math.pow(u, 6))); }));
    k.add(steel, both(84, 1, (u, v) => H.side(u, edge(u) - 0.004 + v * 0.014, 0.010))); k.add(pearl, both(84, 5, (u, v) => { const q = edge(u) + 0.010 + v * (0.990 - edge(u)); return H.side(u, q, 0.012 * Math.sin(v * Math.PI)); }));
    k.add(led, both(64, 1, (u, v) => H.side(0.015 + u * 0.955, edge(0.015 + u * 0.955) - 0.034 + v * 0.018, 0.026))); k.add(steel, pair(tube(Array.from({ length: 30 }, (_, i): P3 => H.side(0.004 + (i / 29) * 0.985, 0.965, 0.012)), 0.020, 90)));
    for (const [v0, w, a, b] of [[0.1225, 0.075, 0.0, 0.99], [0.27, 0.045, 0.42, 0.97]] as const) k.add(v0 < 0.2 ? boot : gel, both(60, 2, (u, v) => { const q = a + (b - a) * u, t = Math.min(1, u * 8 + (a ? 0 : 1), (1 - u) * 5), p = H.side(q, v0 + (v - 0.5) * 0.035); return [p[0] + (v === 0.5 ? w * t : 0.002), p[1] - (v === 0.5 ? 0.012 : 0), p[2]]; }));
    const eye = (g0: number, off: number) => both(48, 3, (u, v) => { const q = 0.33 + u * 0.49, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6); return H.side(q, 0.50 + 0.05 * u + (v - 0.5) * (0.23 * e * (1 - u * 0.3) + g0), off); }); k.add(steel, eye(0.018, 0.030)); k.add(glass, eye(0, 0.036)); for (const u of [0.42, 0.52, 0.62, 0.71]) k.add(steel, both(2, 1, (a, v) => H.side(u + a * 0.0025 - v * 0.012, 0.415 + 0.05 * (u - 0.33) * 2 + v * 0.18, 0.039)));

    const st = (y: number) => H.side(0, y), R = 0.17, tran = (q: number, v: number, off = 0): P3 => { const p = st(v), s = Math.min(1, Math.abs(q)); return [p[0] * q, p[1], p[2] + R * Math.pow(1 - Math.pow(s, 5), 0.2) + off]; }, sweep = (a: number) => Math.sign(a - 0.5) * Math.pow(Math.abs(Math.sin((a - 0.5) * Math.PI)), 0.4);
    k.add(gel, surf(44, 6, (a, v) => tran(sweep(a), 0.10 + v * 0.70))); k.add(steel, surf(44, 1, (a, v) => tran(sweep(a), 0.796 + v * 0.014, 0.008))); k.add(pearl, surf(44, 3, (a, v) => tran(sweep(a), 0.81 + v * 0.19)));
    k.add(steel, surf(20, 1, (a, v) => tran((a * 2 - 1) * 0.575, 0.325 + v * 0.445, 0.006))); k.add(glass, surf(20, 2, (a, v) => tran((a * 2 - 1) * 0.562, 0.342 + v * 0.412, 0.014))); k.add(led, surf(20, 1, (a, v) => tran((a * 2 - 1) * 0.562, 0.296 + v * 0.014, 0.012)));

    const inner = (u: number) => Math.max(0, H.half(u) - 0.2 - 0.1 * u); k.add(pearl, both(64, 5, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.05 * Math.pow(Math.sin(v * Math.PI), 0.6), H.z(u)]; }, true));
    k.add(shell, both(24, 1, (u, v) => { const q = u * CO; return [inner(q) - 0.02 * v, D(q) + (SOLE - D(q)) * v, H.z(q)]; }, true)); k.add(warm, both(20, 1, (u, v) => { const q = 0.02 + u * (CO - 0.05); return [inner(q) - 0.03, SOLE + 0.08 + v * 0.016, H.z(q)]; }, true));
    k.add(tan, both(16, 2, (u, v) => { const q = 0.13 + u * (CO - 0.16); return [inner(q) - 0.025 - 0.035 * Math.sin(v * Math.PI), D(q) - 0.10 - v * 0.28, H.z(q)]; }, true));
    k.add(teak, teakUV(surf(16, 8, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w * (v * 2 - 1), SOLE, H.z(q)]; }))); k.add(plain, both(16, 1, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w - v * 0.09, SOLE + 0.003, H.z(q)]; }, true));
    for (const s of [1, -1]) k.add(teak, teakUV(surf(20, 2, (u, v) => { const q = CO - 0.01 + u * (0.67 - CO + 0.01), w = inner(q), x = 1.2 + (w - 1.2) * v; return [s * x, D(q) + 0.012, H.z(q)]; }, s < 0)));
    const camber = (q: number, x: number) => D(q) + 0.012 + 0.07 * (1 - x * x) * Math.min(1, inner(q)) * Math.min(1, (q - 0.665) / 0.32 * 6); k.add(teak, teakUV(surf(26, 12, (u, v) => { const q = 0.665 + u * 0.32, w = inner(q), x = v * 2 - 1; return [w * x, camber(q, x), H.z(q)]; }))); k.add(plain, both(40, 1, (u, v) => { const q = CO + u * (0.985 - CO), w = inner(q); return [Math.max(0, w - v * 0.085), D(q) + 0.018 + 0.01 * v, H.z(q)]; }, true));
    k.add(shell, ...[1, -1].map((s) => surf(2, 1, (a, v) => [s * (1.3 + (inner(CO) - 1.3) * a), SOLE + (D(CO) - SOLE) * v, H.z(CO)], s < 0)), ...[1, -1].map((s) => surf(1, 1, (a, v) => [s * 1.3, SOLE + (D(0.5) - SOLE) * v, H.z(CO) - a * 3.4], s > 0)), surf(8, 1, (a, v) => [inner(0) * (a * 2 - 1), SOLE + (D(0) + 0.02 - SOLE) * v, H.z(0) - 0.16], true));
    k.add(pearl, surf(44, 5, (a, v) => { const q = sweep(a), p = tran(q, 1); return [p[0] * (1 - 0.06 * v), p[1] + 0.05 * Math.pow(Math.sin(v * Math.PI), 0.6), p[2] + (H.z(0) - 0.2 - p[2]) * v]; }, true));

    const sz = H.z(0) + 0.52, slab = (w: number, l: number, y0: number, y1: number, cz = sz, n = 7) => { const f = (a: number, r: number): [number, number] => { const t = a * Math.PI * 2, c = Math.cos(t), q = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w * r, cz + Math.sign(q) * Math.pow(Math.abs(q), 2 / n) * l * r]; }; return [surf(56, 1, (a, v) => { const [x, z] = f(a, v); return [x, y1, z]; }), surf(56, 4, (a, v) => { const [x, z] = f(a, 1 + 0.012 * Math.sin(v * Math.PI)); return [x, y1 + (y0 - y1) * v, z]; }), surf(56, 1, (a, v) => { const [x, z] = f(a, 1 - v); return [x, y0, z]; })]; };
    k.add(pearl, slab(1.74, 0.56, 0.24, 0.415)); k.add(foul, slab(1.68, 0.54, -0.62, 0.24, sz - 0.02)); { const [t, e] = slab(1.63, 0.46, 0.40, 0.434, sz + 0.02); k.add(teak, teakUV(t)); k.add(plain, e); } k.add(led, surf(40, 1, (a, v) => { const x = (a * 2 - 1) * 1.62, z = 0.572 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / 1.76, 7)), 1 / 7); return [x, 0.292 + v * 0.018, sz + z + 0.004]; }));
    for (const s of [1, -1]) { k.add(steel, tube([[s * 1.42, 0.42, sz + 0.44], [s * 1.42, 0.86, sz + 0.42], [s * 1.42, 0.90, sz + 0.30], [s * 1.42, 0.86, sz + 0.18], [s * 1.42, 0.42, sz + 0.16]], 0.017, 26)); for (const [y, z, l] of [[0.60, sz - 0.235, 0.26], [0.88, sz - 0.31, 0.12]]) { k.add(pearl, at(box(0.62, 0.36, l, 0.05), s * 1.38, y - 0.12, z)); k.add(teak, teakUV(at(box(0.52, 0.02, l - 0.05, 0), s * 1.38, y + 0.068, z + 0.005))); k.add(warm, at(box(0.44, 0.012, 0.008, 0), s * 1.38, y + 0.022, z + l / 2 + 0.003)); } }

    const plan = (s: number, grow = 0): [number, number] => { const a = (s - 0.5) * 2, t = Math.abs(a), z0 = 1.28, z1 = -3.0; if (t > 0.45) { const q = (1 - t) / 0.55; return [Math.sign(a) * (1.46 + grow - 0.10 * q * q * q), z0 + (z1 + 1.35 - z0) * q]; } const q = t / 0.45, th = (1 - q) * Math.PI * 0.5; return [Math.sign(a) * (1.36 + grow) * Math.pow(Math.cos(th), 0.72), z1 + 1.35 - (1.35 + grow) * Math.pow(Math.sin(th), 0.9)]; };
    const house = (s: number, y: number, grow = 0): P3 => { const [x, z] = plan(s, grow), f = Math.max(0, Math.min(1, (0.4 - z) / 3.4)); return [x * (1 - y * 0.09), 0, z + y * (0.35 + 1.35 * f * f) * 1.05]; };
    const base = (z: number) => D(Math.min(1, Math.max(0, (6.15 - z) / 12.3))) - 0.02, lift = (s: number, y: number, grow = 0): P3 => { const p = house(s, y, grow), [, z] = plan(s, grow); return [p[0], base(z) + y * 1.36, p[2]]; };
    k.add(pearl, surf(90, 4, (s, v) => lift(s, v * 0.2, 0.05 * (1 - v) * (1 - v)), true)); k.add(led, surf(90, 1, (s, v) => lift(s, 0.205 + v * 0.010, 0.008), true)); k.add(dark, surf(90, 1, (s, v) => lift(s, 0.955 + v * 0.075, 0.010), true), surf(90, 1, (s, v) => lift(s, 0.955 + v * 0.075, 0.0)));
    const wind = new THREE.Mesh(surf(90, 8, (s, v) => lift(s, 0.215 + v * 0.80), true), this.pane);
    for (const s of [0.235, 0.365, 0.635, 0.765]) k.add(dark, surf(1, 8, (a, v) => lift(s + (a - 0.5) * 0.010, 0.2 + v * 0.83, 0.012), true), surf(1, 8, (a, v) => lift(s + (a - 0.5) * 0.010, 0.2 + v * 0.83, -0.008)));

    const topY = base(0) + 1.4, crownY = (x: number, z: number) => { const nose = Math.max(0, -(z - 1.0) / 2.2); return topY - nose * nose * 0.12 - x * x * 0.026 - Math.pow(Math.max(0, z - 1.6), 2) * 0.022; };
    const wing = (a: number, r: number, up: number): P3 => { const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n = 2 / 4.6, z = Math.sign(s) * Math.pow(Math.abs(s), n) * 2.55 * r + 1.18, nose = Math.max(0, -(z - 1.0) / 2.2), x = Math.sign(c) * Math.pow(Math.abs(c), n) * 1.62 * r * (1 - nose * nose * 0.10) * (1 - Math.pow(Math.max(0, z - 1.8) / 2, 2) * 0.12); return [x, crownY(x, z) + up, z]; };
    k.add(pearl, surf(88, 20, (a, v) => { if (v < 0.5) return wing(a, v * 1.86, 0.135); const p = (1 - (v - 0.5) * 2) * 1.35 - (v - 0.5) * 1.9, c = Math.cos(p), s = Math.sin(p); return wing(a, 0.93 + 0.07 * Math.pow(Math.max(0, c), 0.6), 0.035 + Math.sign(s) * Math.pow(Math.abs(s), 0.7) * (s > 0 ? 0.10 : 0.07)); })); k.add(shell, surf(72, 6, (a, v) => wing(a, 1 - v, -0.028))); k.add(warm, surf(88, 1, (a, v) => wing(a, 0.90 - v * 0.012, -0.034)));
    const panel = (x0: number, x1: number, z0: number, z1: number, up: number, nu = 10, nv = 8) => met(surf(nu, nv, (u, v) => { const x = x0 + (x1 - x0) * v, z = z1 + (z0 - z1) * u; return [x, crownY(x, z) + 0.135 + up, z]; }));
    k.add(dark, panel(-1.23, 1.23, -0.52, 3.30, 0.003, 16, 12)); for (const s of [1, -1]) k.add(glass, panel(Math.min(s * 0.03, s * 1.19), Math.max(s * 0.03, s * 1.19), -0.48, 0.72, 0.006)); for (let i = 0; i < 3; i++) for (const s of [1, -1]) k.add(solar, panel(Math.min(s * 0.03, s * 1.19), Math.max(s * 0.03, s * 1.19), 0.78 + i * 0.835, 0.78 + i * 0.835 + 0.805, 0.006, 6, 8));
    for (const s of [1, -1]) k.add(dark, surf(14, 16, (u, v) => { const w = 0.29 - 0.12 * Math.sin(u * Math.PI) + 0.10 * Math.pow(u, 6), a = v * Math.PI * 2, y0 = D(0.3) - 0.05; return [s * (1.60 - u * 0.17 + Math.cos(a) * 0.045), y0 + (topY - 0.02 - y0) * u, 2.62 + Math.sin(a) * w - u * 0.62]; }, s > 0));

    k.add(dark, at(box(1.7, 0.07, 0.17, 0.034), 0, topY + 0.115, -0.80, 0.12)); for (const x of [-0.76, -0.38, 0.38, 0.76]) k.add(steel, at(cyl(0.040, 0.040, 0.02, 14), x, topY + 0.115, -0.885, Math.PI / 2 + 0.12)), k.add(glass, at(new THREE.SphereGeometry(0.030, 12, 8), x, topY + 0.115, -0.890));
    k.add(dark, at(cyl(0.105, 0.15, 0.09, 28), 0, topY + 0.175, -0.74)); k.add(glass, at(cyl(0.10, 0.10, 0.085, 28), 0, topY + 0.265, -0.74)); k.add(led, at(cyl(0.103, 0.103, 0.010, 28), 0, topY + 0.226, -0.74)); k.add(pearl, at(cyl(0.085, 0.10, 0.025, 28), 0, topY + 0.32, -0.74));
    for (const c of CAMERAS.slice(2)) this.addCamPod(k, P, c.x, c.name.startsWith('Stern') ? topY + 0.56 : topY + 0.05, -c.y, c.a);
    const ay = topY + 0.52, az = 2.50; k.add(pearl, limb([[-0.98, topY + 0.02, az - 0.42], [-0.90, topY + 0.34, az - 0.12], [-0.70, ay, az], [0, ay + 0.045, az + 0.02], [0.70, ay, az], [0.90, topY + 0.34, az - 0.12], [0.98, topY + 0.02, az - 0.42]], [0.15, 0.13, 0.12, 0.13, 0.12, 0.13, 0.15], 0.36, 48, 14));
    for (const s of [1, -1]) k.add(pearl, at(cyl(0.15, 0.17, 0.10, 22), s * 0.60, ay + 0.095, az), at(new THREE.SphereGeometry(0.15, 22, 10, 0, 6.2832, 0, 1.571), s * 0.60, ay + 0.145, az)); k.add(dark, pair(at(cyl(0.171, 0.171, 0.012, 22), 0.60, ay + 0.052, az))); k.add(dark, at(cyl(0.075, 0.10, 0.13, 18), 0, ay + 0.12, az)); k.add(steel, at(cyl(0.007, 0.013, 1.7, 6), 0.84, topY + 1.15, az + 0.02, -0.16), at(cyl(0.007, 0.013, 1.3, 6), -0.84, topY + 0.95, az + 0.02, -0.16)); k.add(steel, at(cyl(0.013, 0.013, 0.36, 8), 0, ay + 0.32, az + 0.15)); k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.032, 10, 8), 0, ay + 0.51, az + 0.15), at(box(0.07, 0.04, 0.03, 0.012), 0, ay + 0.02, az - 0.13), at(box(0.10, 0.04, 0.03, 0.012), 0, D(0) - 0.055, H.z(0) + R + 0.012)); k.add(steel, pair(at(cyl(0.028, 0.055, 0.20, 14), 0.30, ay + 0.03, az - 0.20, Math.PI / 2)));
    const radar = this.makeRadar(P, uber, [0, ay + 0.235, az]);

    const fl = SOLE + 0.02, dy = D(0.5); k.add(teak, teakUV(surf(4, 6, (u, v) => [(v - 0.5) * 2.6, fl, 1.3 - u * 3.4]))); k.add(shell, surf(2, 1, (a, v) => [(a - 0.5) * 2.6, fl + (D(0.6) - fl) * v, -1.72])); k.add(tan, at(box(2.5, 0.46, 0.72, 0.12), 0, dy - 0.17, -1.12, 0.10)); k.add(dark, at(box(2.5, 0.05, 0.95, 0.02), 0, dy + 0.045, -1.28, 0.05), at(box(1.64, 0.46, 0.05, 0.022), 0.13, dy + 0.268, -0.825, -0.35), at(box(1.72, 0.03, 0.24, 0.014), 0.13, dy + 0.505, -0.86, -0.12)); k.add(led, at(box(2.4, 0.008, 0.008, 0), 0, dy + 0.02, -0.758));
    const screens = this.makeScreens(0.55, -0.28, dy + 0.27, -0.785);
    k.add(dark, at(box(0.18, 0.05, 0.22, 0.02), 0.96, dy + 0.04, -0.68));
    const throttles = this.makeThrottles(P, uber, [0.96, dy + 0.05, -0.66], 0.16);
    this.addHelmSeat(k, P, 0.56, fl, 0.15); this.addHelmSeat(k, P, -0.48, fl, 0.15);
    const wheelPos: P3 = [0.56, dy + 0.16, -0.31];
    const wheel = this.makeWheel(P, uber, wheelPos);
    k.add(dark, limb([[0.56, dy + 0.15, -0.32], [0.56, dy + 0.03, -0.62]], [0.030, 0.042], 1, 4, 14));
    const artifact = new Artifact(dy);

    k.add(shell, at(box(1.15, 0.86, 0.56, 0.04), -0.70, fl + 0.43, 1.42)); k.add(stone, at(box(1.21, 0.04, 0.62, 0.015), -0.70, fl + 0.88, 1.42)); k.add(steel, at(box(0.34, 0.012, 0.36, 0.005), -1.0, fl + 0.903, 1.42), tube([[-0.98, fl + 0.9, 1.22], [-0.98, fl + 1.12, 1.22], [-0.98, fl + 1.14, 1.30], [-0.98, fl + 1.08, 1.34]], 0.012, 16)); k.add(glass, at(box(0.44, 0.012, 0.38, 0.005), -0.46, fl + 0.903, 1.42)); for (let i = 0; i < 3; i++) k.add(dark, at(box(0.34, 0.012, 0.012, 0.004), -1.06 + i * 0.37, fl + 0.74, 1.705)), k.add(steel, at(box(0.005, 0.76, 0.004, 0), -0.885 + i * 0.37, fl + 0.44, 1.702));
    const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, rz = 0, turn = false) => { const g = planar(at(box(w, h, l, Math.min(0.07, h * 0.45, l * 0.45)), 0, 0, 0), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z, rx, 0, rz)); };
    k.add(shell, at(box(3.0, 0.34, 0.72, 0.05), 0, fl + 0.17, 5.45), ...pair(at(box(0.6, 0.34, 1.7, 0.05), 1.28, fl + 0.17, 4.3))); k.add(warm, at(box(1.9, 0.010, 0.006, 0), 0, fl + 0.05, 5.088)); for (const x of [-0.98, 0, 0.98]) { cush(hide, 0.96, 0.15, 0.68, x, fl + 0.42, 5.42); cush(hide, 0.96, 0.40, 0.15, x, fl + 0.68, 5.76, 0.18); } for (const s of [1, -1]) { for (const z of [3.90, 4.72]) cush(hide, 0.58, 0.15, 0.80, s * 1.28, fl + 0.42, z, 0, 0, true); k.add(tan, at(planar(new THREE.CapsuleGeometry(0.085, 1.9, 6, 14), 1, 9), s * 1.55, fl + 0.64, 4.56, Math.PI / 2)); cush(s > 0 ? tan : { c: 0x24364e, r: 0.85 }, 0.40, 0.36, 0.13, s * 1.18, fl + 0.70, 5.56, 0.42, s * 0.18); } cush({ c: 0x24364e, r: 0.85 }, 0.38, 0.34, 0.12, 0.72, fl + 0.70, 5.60, 0.40, -0.2);
    k.add(teak, teakUV(at(box(1.05, 0.045, 0.85, 0.02), 0, fl + 0.70, 4.15))); k.add(plain, at(box(1.10, 0.030, 0.90, 0.014), 0, fl + 0.695, 4.15)); k.add(steel, at(cyl(0.045, 0.06, 0.66, 16), 0, fl + 0.34, 4.15), at(cyl(0.20, 0.22, 0.025, 24), 0, fl + 0.02, 4.15), at(cyl(0.085, 0.07, 0.17, 18), -0.12, fl + 0.81, 4.02)); k.add({ c: 0x12391f, r: 0.12, k: 1 }, limb([[-0.10, fl + 0.80, 4.02], [-0.04, fl + 1.03, 4.0]], [0.036, 0.016], 1, 8, 10)); for (const [x, z] of [[0.26, 4.32], [0.33, 4.02], [-0.33, 4.36]]) k.add({ c: 0xcfe0e6, r: 0.05, m: 0.3, k: 1 }, at(cyl(0.032, 0.026, 0.10, 12), x, fl + 0.775, z)); k.add({ c: 0xf3f1ea, r: 0.4, k: 0.6 }, at(cyl(0.13, 0.09, 0.025, 22), 0.02, fl + 0.737, 4.33)); k.add({ c: 0xc33d2a, r: 0.45 }, ...[[0, 4.33], [0.05, 4.30], [-0.03, 4.28], [0.02, 4.37]].map(([x, z]) => at(new THREE.SphereGeometry(0.032, 8, 6), x, fl + 0.77, z)));
    for (const s of [1, -1]) { cush(hide, 0.92, 0.17, 1.55, s * 0.50, D(0.8) + 0.13, -4.02, 0.02, 0, false); cush(hide, 0.90, 0.13, 0.62, s * 0.50, D(0.8) + 0.215, -3.12, 0.14); cush(tan, 0.52, 0.09, 0.20, s * 0.50, D(0.8) + 0.31, -2.98, 0.14); } k.add(pearl, at(box(2.06, 0.09, 2.42, 0.045), 0, D(0.8) + 0.055, -3.72, 0.02)); k.add(steel, at(box(0.60, 0.05, 0.60, 0.02), 0, D(0.9) + 0.075, H.z(0.895))); k.add(glass, at(box(0.53, 0.05, 0.53, 0.02), 0, D(0.9) + 0.084, H.z(0.895))); k.add(steel, at(cyl(0.075, 0.095, 0.13, 20), 0.0, D(0.955) + 0.12, H.z(0.955)), at(cyl(0.10, 0.10, 0.02, 20), 0.0, D(0.955) + 0.19, H.z(0.955)));

    const rail = (h: number): P3[] => Array.from({ length: 13 }, (_, i) => { const u = 0.5 + (i / 12) * 0.492; return [Math.max(0.05, inner(u) + 0.1), D(u) + h * Math.min(1, i / 1.5), H.z(u) + 0.05 - 0.06 * Math.pow(i / 12, 8)]; }); for (const h of [0.62, 0.42, 0.22]) k.add(steel, pair(tube(rail(h), h > 0.5 ? 0.018 : 0.005, 70))); for (let i = 1.5; i < 12.6; i += 1.55) { const u = 0.5 + (i / 12) * 0.492, x = Math.max(0.05, inner(u) + 0.1), z = H.z(u) + 0.05; k.add(steel, pair(at(cyl(0.012, 0.012, 0.62, 8), x, D(u) + 0.31, z)), pair(at(cyl(0.028, 0.032, 0.02, 12), x, D(u) + 0.05, z))); }
    const cleats = this.addCleats(k, P, H, [0.05, 0.47, 0.9]);
    const bz = H.z(1), by = D(1); k.add(steel, at(box(0.17, 0.035, 0.62, 0.015), 0, by + 0.055, bz + 0.02), ...pair(at(box(0.012, 0.10, 0.34, 0.004), 0.085, by + 0.07, bz - 0.20)), at(cyl(0.045, 0.045, 0.14, 16), 0, by + 0.045, bz - 0.29, 0, 0, Math.PI / 2));
    for (const [s, f] of [[-1, S.red], [1, S.green]] as const) { const x = s * (H.side(0.8, 0.90)[0] + 0.012), z = H.z(0.8); k.add(steel, at(box(0.05, 0.085, 0.26, 0.02), x, D(0.8) - 0.115, z, 0, -s * 0.42)); k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.05, 0.05, 0.18, 0.02), x + s * 0.016, D(0.8) - 0.115, z - 0.01, 0, -s * 0.42)); }
    for (const s of [0.43, 0.57]) { const d = s < 0.5 ? -1 : 1; k.add(rubber, tube([lift(s, 0.215, 0.05), lift(s + d * 0.018, 0.40, 0.034), lift(s + d * 0.034, 0.56, 0.030)], 0.006, 12), tube([lift(s + d * 0.012, 0.34, 0.020), lift(s + d * 0.034, 0.56, 0.020), lift(s + d * 0.056, 0.76, 0.020)], 0.0045, 14)); } for (const s of [1, -1]) k.add(steel, tube([[s * 1.40, crownY(1.4, 0.2) + 0.11, 0.2], [s * 1.42, crownY(1.4, 0.35) + 0.20, 0.35], [s * 1.42, crownY(1.4, 2.1) + 0.20, 2.0], [s * 1.40, crownY(1.4, 2.2) + 0.11, 2.15]], 0.013, 24)); for (let i = 0; i < 5; i++) k.add(dark, both(3, 1, (u, v) => { const p = 0.17 + i * 0.022 + v * 0.012 + u * 0.013; return H.side(p, 0.58 + v * 0.13, 0.036); }));

    const fendPts: { x: number; y: number; z: number; s: number }[] = [];
    for (const s of [1, -1]) for (const u of [0.16, 0.36, 0.56]) fendPts.push({ x: s * (H.half(u) + 0.17), y: D(u), z: H.z(u), s });

    return {
      wind, screens, radar, wheel, throttles, artifact,
      plateGeo: surf(10, 2, (a, v) => tran((a * 2 - 1) * 0.46, 0.40 + v * 0.31, 0.020)),
      flagBase: [1.52, D(0), H.z(0)],
      flagTop: [1.52, D(0) + 0.98, H.z(0) + 0.17],
      fendPts,
      cleats, bow: [0, by, bz], socket: [1.86, 1.12, 3.0],
      cabinPos: [0, topY - 0.25, 2.7],
      lamps: running(H.half(0.8) + 0.06, D(0.8) - 0.115, H.z(0.8), [0, ay + 0.51, az + 0.15], [0, D(0) - 0.055, H.z(0) + R + 0.06], 0.75),
      helmEye: [-0.1, 2.36, 0.5],
      platform: [0, 0.46, 6.72],
      wheelPos,
    };
  }

  /** The remodel (skipjack.ts), built with the same wheel, seats and fittings as the others. */
  private buildSkipjack(k: Fused, P: Palette): Skipjack {
    const uber = wetHull(this.uber);
    return buildSkipjack(k, P, uber, {
      wheel: (p, at) => this.makeWheel(p, uber, at), throttles: (p, at, h) => this.makeThrottles(p, uber, at, h), radar: (p, at, span) => this.makeRadar(p, uber, at, span),
      screens: (...a) => this.makeScreens(...a), seat: (p, x, floor, z) => this.addHelmSeat(k, p, x, floor, z), cleats: (p, H, us) => this.addCleats(k, p, H, us), camera: (p, x, y, z, a) => this.addCamPod(k, p, x, y, z, a),
    }, this.pane);
  }

  /** Skipjack 30 ('runabout'): sleek 9.4 m open express cruiser with swept windscreen, radar arch, aft sunpad & twin outboards. */
  private buildRunabout(k: Fused, P: Palette, uber: THREE.Material): BuildOut {
    const { gel, pearl, boot, foul, dark, glass, shell, steel, teak, hide, tan, led, warm } = P;
    const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7);
    const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, turn = false) => { const g = planar(box(w, h, l, Math.min(0.06, h * 0.45, l * 0.45)), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z, rx)); };

    const H = lines({ len: 9.1, beam: 3.1, draft: 0.58, deck: 1.02, sheer: 0.30, full: 0.47, flare: 0.84, chine: 0.04, rake: 0.85, stern: 0.88 });
    const D = H.deck, CO = 0.54, SOLE = 0.56, inner = (u: number) => Math.max(0, H.half(u) - 0.18 - 0.07 * u);
    const edge = (u: number) => 0.78 - 0.04 * Math.sin(u * Math.PI) + 0.04 * u * u;

    // Sporty hull shell, bright boot stripe, sculpted red gelcoat, pearl upper moulding & LED strip
    k.add(foul, both(44, 5, H.bottom), both(44, 1, (u, v) => H.side(u, v * 0.12)));
    k.add(boot, both(44, 1, (u, v) => H.side(u, 0.12 + v * 0.05, 0.004)));
    k.add(gel, both(64, hullRows(10), (u, v) => { const q = 0.17 + v * (edge(u) - 0.17); return H.side(u, q, 0.028 * Math.exp(-Math.pow((q - 0.58 - 0.10 * u) * 9, 2)) * Math.min(1, u * 5) * (1 - Math.pow(u, 6))); }));
    k.add(steel, both(64, 1, (u, v) => H.side(u, edge(u) - 0.004 + v * 0.015, 0.010)));
    k.add(pearl, both(64, 4, (u, v) => { const q = edge(u) + 0.010 + v * (0.990 - edge(u)); return H.side(u, q, 0.010 * Math.sin(v * Math.PI)); }));
    k.add(led, both(48, 1, (u, v) => H.side(0.03 + u * 0.93, edge(0.03 + u * 0.93) - 0.032 + v * 0.018, 0.022)));
    k.add(steel, pair(tube(Array.from({ length: 24 }, (_, i): P3 => H.side(0.006 + (i / 23) * 0.985, 0.968, 0.012)), 0.018, 64)));
    // Sleek cuddy side windows
    const cuddyEye = (g0: number, off: number) => both(32, 2, (u, v) => { const q = 0.52 + u * 0.36, e = 1 - Math.pow(Math.abs(u * 2 - 1), 5); return H.side(q, 0.56 + 0.05 * u + (v - 0.5) * (0.19 * e + g0), off); });
    k.add(steel, cuddyEye(0.015, 0.024)); k.add(glass, cuddyEye(0, 0.030));

    // Transom & twin swim steps + twin sporty outboards
    const tran = (q: number, v: number, off = 0): P3 => { const p = H.side(0, v); return [p[0] * q, p[1], p[2] + 0.10 * (1 - q * q) + off]; };
    k.add(gel, surf(30, 5, (a, v) => tran(a * 2 - 1, 0.12 + v * 0.66)));
    k.add(steel, surf(30, 1, (a, v) => tran(a * 2 - 1, 0.78 + v * 0.015, 0.008)));
    k.add(pearl, surf(30, 3, (a, v) => tran(a * 2 - 1, 0.795 + v * 0.205)));
    for (const s of [1, -1]) {
      k.add(pearl, at(box(0.82, 0.18, 0.72, 0.06), s * 0.92, 0.28, 4.76));
      k.add(teak, teakUV(at(box(0.72, 0.03, 0.62, 0.015), s * 0.92, 0.38, 4.76)));
      // Sculpted outboard cowls & lower units
      k.add(gel, at(slopedBlock(0.40, 0.72, 0.76, 0.16, 0.14, 0.10), s * 0.36, 1.04, 4.86));
      k.add(dark, at(box(0.42, 0.13, 0.54, 0.04), s * 0.36, 1.18, 4.90), at(box(0.16, 0.80, 0.32, 0.05), s * 0.36, 0.38, 4.76), at(cyl(0.085, 0.065, 0.54, 10), s * 0.36, -0.02, 4.84, Math.PI / 2));
      k.add(steel, at(cyl(0.05, 0.03, 0.10, 10), s * 0.36, -0.02, 5.13, Math.PI / 2));
    }

    // Gunwale cap, cockpit sole, sculpted foredeck & low bow handrails
    k.add(pearl, both(48, 4, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.04 * Math.sin(v * Math.PI), H.z(u)]; }, true));
    k.add(shell, both(20, 1, (u, v) => { const q = u * CO; return [inner(q) - 0.015 * v, D(q) + (SOLE - D(q)) * v, H.z(q)]; }, true));
    k.add(warm, both(16, 1, (u, v) => { const q = 0.04 + u * (CO - 0.08); return [inner(q) - 0.025, SOLE + 0.07 + v * 0.014, H.z(q)]; }, true));
    k.add(teak, teakUV(surf(16, 6, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w * (v * 2 - 1), SOLE, H.z(q)]; })));
    k.add(teak, teakUV(surf(24, 8, (u, v) => { const q = CO + u * (0.98 - CO), w = inner(q), x = v * 2 - 1; return [w * x, D(q) + 0.02 + 0.08 * (1 - x * x) * Math.min(1, w), H.z(q)]; })));
    k.add(glass, at(box(0.84, 0.04, 0.92, 0.025), 0, D(0.75) + 0.11, -2.30, 0.05));
    k.add(steel, at(box(0.90, 0.035, 0.98, 0.02), 0, D(0.75) + 0.095, -2.30, 0.05));
    const railPts: P3[] = Array.from({ length: 9 }, (_, i) => { const u = 0.56 + (i / 8) * 0.42; return [Math.max(0.05, H.half(u) - 0.11), D(u) + 0.28 * Math.min(1, i / 1.5), H.z(u)]; });
    k.add(steel, pair(tube(railPts, 0.016, 36)));
    for (const u of [0.62, 0.76, 0.90]) k.add(steel, pair(at(cyl(0.011, 0.011, 0.28, 8), H.half(u) - 0.11, D(u) + 0.14, H.z(u))));

    // Swept open wraparound windscreen (no hardtop — open express cruiser!)
    const wsPlan = (s: number, grow = 0): [number, number] => {
      const a = (s - 0.5) * 2, t = Math.abs(a), z0 = 0.72, z1 = -1.62;
      if (t > 0.45) { const q = (1 - t) / 0.55; return [Math.sign(a) * (1.20 + grow - 0.06 * q), z0 + (z1 + 0.85 - z0) * q]; }
      const q = t / 0.45, th = (1 - q) * Math.PI * 0.5;
      return [Math.sign(a) * (1.14 + grow) * Math.pow(Math.cos(th), 0.72), z1 + 0.85 - (0.85 + grow) * Math.pow(Math.sin(th), 0.9)];
    };
    const wsPt = (s: number, y: number, grow = 0): P3 => {
      const [x, z] = wsPlan(s, grow), f = Math.max(0, Math.min(1, (0.2 - z) / 2.2));
      return [x * (1 - y * 0.09), D(0.55) + 0.04 + y * 0.80, z + y * (0.28 + 0.82 * f * f)];
    };
    k.add(pearl, surf(64, 3, (s, v) => wsPt(s, v * 0.18, 0.04 * (1 - v)), true));
    k.add(dark, surf(64, 1, (s, v) => wsPt(s, 0.92 + v * 0.08, 0.008), true), surf(64, 1, (s, v) => wsPt(s, 0.92 + v * 0.08, -0.006)));
    for (const s of [0.22, 0.5, 0.78]) k.add(dark, surf(1, 6, (a, v) => wsPt(s + (a - 0.5) * 0.012, 0.18 + v * 0.82, 0.010), true));
    const wind = new THREE.Mesh(surf(64, 6, (s, v) => wsPt(s, 0.18 + v * 0.76), true), this.pane);

    // Swept sporty radar arch + radar + nav mast + sensor pods
    const archY = 2.48, archZ = 2.28;
    k.add(pearl, limb([[-1.24, 1.04, 1.40], [-1.18, 1.88, 1.94], [-0.84, 2.38, 2.22], [0, archY, archZ], [0.84, 2.38, 2.22], [1.18, 1.88, 1.94], [1.24, 1.04, 1.40]], [0.15, 0.13, 0.11, 0.13, 0.11, 0.13, 0.15], 0.44, 36, 12));
    k.add(led, limb([[-0.82, 2.33, 2.18], [0, archY - 0.06, archZ - 0.04], [0.82, 2.33, 2.18]], [0.016, 0.016, 0.016], 1, 14, 6));
    k.add(dark, at(cyl(0.065, 0.085, 0.12, 16), 0, archY + 0.11, archZ));
    k.add(steel, at(cyl(0.012, 0.014, 0.55, 8), 0, archY + 0.36, archZ + 0.12), at(cyl(0.007, 0.011, 1.15, 6), 0.76, archY + 0.45, archZ, -0.18));
    k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.030, 10, 8), 0, archY + 0.65, archZ + 0.12), at(box(0.09, 0.036, 0.025, 0.01), 0, D(0) - 0.05, H.z(0) + 0.11));
    const radar = this.makeRadar(P, uber, [0, archY + 0.22, archZ], 0.46);
    this.addCamPod(k, P, 0.24, D(0.55) + 0.89, -0.58, 0);
    this.addCamPod(k, P, -0.24, D(0.55) + 0.89, -0.58, 0);
    this.addCamPod(k, P, -1.02, 2.24, 2.08, -Math.PI / 3);
    this.addCamPod(k, P, 1.02, 2.24, 2.08, Math.PI / 3);
    this.addCamPod(k, P, -1.30, 1.84, 1.92, -Math.PI / 2);
    this.addCamPod(k, P, 1.30, 1.84, 1.92, Math.PI / 2);
    this.addCamPod(k, P, 0, archY + 0.12, archZ + 0.18, Math.PI);

    // Helm dash, twin screens, wheel, artifact, twin bucket seats
    const fl = SOLE + 0.02, dy = D(0.55);
    k.add(tan, at(box(2.14, 0.42, 0.68, 0.10), 0, dy - 0.16, -0.78, 0.08));
    k.add(dark, at(box(2.14, 0.045, 0.84, 0.02), 0, dy + 0.04, -0.92, 0.04), at(box(1.36, 0.40, 0.05, 0.02), 0.12, dy + 0.24, -0.52, -0.35));
    k.add(led, at(box(2.04, 0.008, 0.008, 0), 0, dy + 0.02, -0.45));
    const screens = this.makeScreens(0.46, -0.22, dy + 0.24, -0.485, -0.35, 0.58, 0.34);
    k.add(dark, at(box(0.16, 0.045, 0.20, 0.02), 0.89, dy + 0.04, -0.40));
    const throttles = this.makeThrottles(P, uber, [0.89, dy + 0.05, -0.38], 0.15);
    this.addHelmSeat(k, P, 0.54, fl - 0.14, 0.40); this.addHelmSeat(k, P, -0.54, fl - 0.14, 0.40);
    const wheelPos: P3 = [0.54, dy + 0.14, -0.06];
    const wheel = this.makeWheel(P, uber, wheelPos);
    k.add(dark, limb([[0.54, dy + 0.13, -0.07], [0.54, dy + 0.02, -0.36]], [0.028, 0.040], 1, 4, 14));
    const artifact = new Artifact(dy);
    artifact.group.position.set(0.10, dy - 0.16, -0.78);

    // Cockpit seating & generous aft sunpad
    k.add(shell, ...pair(at(box(0.48, 0.30, 1.45, 0.05), 0.96, fl + 0.15, 2.00)), at(box(2.38, 0.36, 1.48, 0.06), 0, fl + 0.18, 3.48));
    for (const s of [1, -1]) cush(hide, 0.46, 0.13, 1.40, s * 0.96, fl + 0.37, 2.00, 0, true);
    cush(hide, 2.34, 0.14, 0.62, 0, fl + 0.39, 2.86);
    cush(hide, 2.34, 0.16, 1.05, 0, fl + 0.46, 3.70, 0.04);
    cush(tan, 1.65, 0.12, 0.24, 0, fl + 0.56, 3.22, 0.22);
    k.add(teak, teakUV(at(box(0.76, 0.04, 0.62, 0.02), 0, fl + 0.62, 1.98)));
    k.add(steel, at(cyl(0.038, 0.05, 0.58, 14), 0, fl + 0.30, 1.98));

    // Cleats, bow roller, sidelights
    const cleats = this.addCleats(k, P, H, [0.06, 0.48, 0.90]);
    const bz = H.z(1), by = D(1);
    k.add(steel, at(box(0.15, 0.032, 0.52, 0.012), 0, by + 0.045, bz + 0.02), at(cyl(0.04, 0.04, 0.12, 14), 0, by + 0.04, bz - 0.24, 0, 0, Math.PI / 2));
    for (const [s, f] of [[-1, S.red], [1, S.green]] as const) {
      const x = s * (H.side(0.78, 0.88)[0] + 0.010), z = H.z(0.78);
      k.add(steel, at(box(0.045, 0.07, 0.22, 0.018), x, D(0.78) - 0.095, z, 0, -s * 0.42));
      k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.045, 0.04, 0.15, 0.016), x + s * 0.014, D(0.78) - 0.095, z - 0.01, 0, -s * 0.42));
    }

    const fendPts: { x: number; y: number; z: number; s: number }[] = [];
    for (const s of [1, -1]) for (const u of [0.16, 0.42, 0.66]) fendPts.push({ x: s * (H.half(u) + 0.16), y: D(u), z: H.z(u), s });

    return {
      wind, screens, radar, wheel, throttles, artifact,
      // Place transom lettering cleanly on the flat starboard quarter beside the twin outboards.
      plateGeo: surf(10, 2, (a, v) => tran(0.50 + a * 0.42, 0.42 + v * 0.34, 0.032)),
      flagBase: [1.14, D(0), H.z(0)],
      flagTop: [1.14, D(0) + 0.98, H.z(0) + 0.17],
      fendPts,
      cleats, bow: [0, by, bz], socket: [1.42, 0.96, 2.2],
      cabinPos: [0, 1.95, 1.65],
      lamps: running(H.half(0.78) + 0.06, D(0.78) - 0.095, H.z(0.78), [0, archY + 0.65, archZ + 0.12], [0, D(0) - 0.05, H.z(0) + 0.15], 0.72),
      helmEye: [-0.08, 2.02, 0.72],
      platform: [0, 1.12, 3.62],
      wheelPos,
    };
  }

  /** Twinfin 44 ('catamaran'): 13.4 m twin-hull water taxi with dual sculpted pontoons, broad bridgedeck lounge (8 seats!) & solar canopy. */
  private buildCatamaran(k: Fused, P: Palette, uber: THREE.Material): BuildOut {
    const { gel, pearl, boot, foul, dark, glass, shell, steel, teak, plain, hide, tan, solar, led, warm } = P;
    const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7), met = (g: THREE.BufferGeometry) => planar(g, 1, 1);
    const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, turn = false) => { const g = planar(box(w, h, l, Math.min(0.06, h * 0.45, l * 0.45)), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z, rx)); };

    const sep = 1.96;
    const H = lines({ len: 13.2, beam: 1.28, draft: 0.76, deck: 1.38, sheer: 0.24, full: 0.56, flare: 0.90, chine: 0.03, rake: 0.35, stern: 0.92 });
    const D = H.deck, SOLE = 1.45;
    const edge = (u: number) => 0.78 + 0.03 * u;

    // Dual sculpted pontoons port & starboard
    for (const side of [1, -1]) {
      const dx = side * sep;
      const sh = (g: THREE.BufferGeometry[]) => g.map((q) => at(q, dx));
      k.add(foul, sh(both(48, 5, H.bottom)), sh(both(48, 1, (u, v) => H.side(u, v * 0.12))));
      k.add(boot, sh(both(48, 1, (u, v) => H.side(u, 0.12 + v * 0.045, 0.004))));
      k.add(gel, sh(both(60, hullRows(8), (u, v) => { const q = 0.165 + v * (edge(u) - 0.165); return H.side(u, q); })));
      k.add(steel, sh(both(60, 1, (u, v) => H.side(u, edge(u) - 0.004 + v * 0.015, 0.010))));
      k.add(pearl, sh(both(60, 4, (u, v) => { const q = edge(u) + 0.010 + v * (0.990 - edge(u)); return H.side(u, q); })));
      // Transom & twin boarding swim steps per pontoon
      k.add(gel, at(surf(14, 4, (a, v) => { const p = H.side(0, 0.12 + v * 0.66); return [p[0] * (a * 2 - 1), p[1], p[2]]; }), dx));
      k.add(pearl, at(surf(14, 3, (a, v) => { const p = H.side(0, 0.78 + v * 0.22); return [p[0] * (a * 2 - 1), p[1], p[2]]; }), dx));
      k.add(pearl, at(box(1.14, 0.26, 0.88, 0.08), dx, 0.50, 6.72));
      k.add(teak, teakUV(at(box(0.98, 0.035, 0.74, 0.015), dx, 0.65, 6.72)));
      k.add(steel, tube([[dx + side * 0.45, 0.66, 7.05], [dx + side * 0.45, 1.38, 6.50], [dx + side * 0.45, 1.46, 5.85]], 0.016, 16));
      // Pontoon foredeck tops & outer hull glazing + accent LED
      k.add(teak, teakUV(at(surf(36, 4, (u, v) => { const w = H.half(u), x = v * 2 - 1; return [w * x, D(u) + 0.02, H.z(u)]; }), dx)));
      k.add(glass, surf(32, 2, (u, v) => { const q = 0.26 + u * 0.54, e = 1 - Math.pow(Math.abs(u * 2 - 1), 6), p = H.side(q, 0.54 + (v - 0.5) * 0.22 * e, 0.022); return [dx + side * p[0], p[1], p[2]]; }, side < 0));
      k.add(led, surf(44, 1, (u, v) => { const q = 0.04 + u * 0.90, p = H.side(q, edge(q) - 0.030 + v * 0.018, 0.022); return [dx + side * p[0], p[1], p[2]]; }, side < 0));
      k.add(steel, tube(Array.from({ length: 24 }, (_, i): P3 => { const p = H.side(0.01 + (i / 23) * 0.97, 0.968, 0.014); return [dx + side * p[0], p[1], p[2]]; }), 0.020, 60));
    }

    // Structural bridgedeck tunnel, wide teak main deck, forward bow lounge & perimeter bulwarks
    k.add(pearl, at(box(4.78, 0.36, 9.75, 0.12), 0, 1.24, 0.75), at(box(4.15, 0.22, 0.68, 0.08), 0, 1.34, -5.25));
    k.add(foul, at(box(3.45, 0.06, 9.2, 0.02), 0, 1.05, 0.75));
    k.add(teak, teakUV(at(box(4.56, 0.04, 9.48, 0.015), 0, SOLE, 0.75)));
    k.add(plain, at(box(4.62, 0.03, 9.54, 0.015), 0, SOLE - 0.005, 0.75));
    // Forward trampoline / slatted deck lounge between bows + bow sunpad cushions
    k.add(dark, at(box(3.26, 0.04, 1.98, 0.02), 0, 1.37, -4.35));
    for (const s of [1, -1]) cush(hide, 1.32, 0.14, 1.50, s * 0.74, 1.46, -4.32);
    // Leave a boarding gate on either side ahead of the first bench.
    k.add(pearl, pair(at(box(0.24, 0.60, 2.48, 0.08), 2.38, 1.72, -0.71)),
      pair(at(box(0.24, 0.60, 4.44, 0.08), 2.38, 1.72, 3.43)),
      at(box(3.50, 0.56, 0.22, 0.06), 0, 1.70, 5.52));
    k.add(pearl, at(box(2.66, 0.20, 0.92, 0.06), 0, 1.15, 5.99));
    k.add(teak, teakUV(at(box(2.52, 0.03, 0.80, 0.015), 0, 1.265, 5.99)));
    k.add(led, at(box(3.10, 0.022, 0.02, 0.005), 0, 1.42, 5.64));
    // Stainless forward bow railings
    const catRail: P3[] = [[2.38, 2.02, -1.75], [2.36, 2.04, -3.70], [2.16, 2.08, -5.65], [1.45, 2.06, -5.92], [0.40, 2.04, -5.58]];
    k.add(steel, pair(tube(catRail, 0.018, 36)), pair(tube(catRail.map(([x, y, z]): P3 => [x, y - 0.28, z]), 0.007, 28)));
    for (const [x, z] of [[2.37, -2.6], [2.32, -4.2], [2.14, -5.55], [1.35, -5.85]]) k.add(steel, pair(at(cyl(0.013, 0.013, 0.62, 8), x, 1.72, z)));

    // Panoramic bridgedeck glasshouse forward
    const cPlan = (s: number, grow = 0): [number, number] => {
      const a = (s - 0.5) * 2, t = Math.abs(a), z0 = 0.65, z1 = -3.30;
      if (t > 0.42) { const q = (1 - t) / 0.58; return [Math.sign(a) * (2.02 + grow - 0.08 * q), z0 + (z1 + 1.05 - z0) * q]; }
      const q = t / 0.42, th = (1 - q) * Math.PI * 0.5;
      return [Math.sign(a) * (1.94 + grow) * Math.pow(Math.cos(th), 0.68), z1 + 1.05 - (1.05 + grow) * Math.pow(Math.sin(th), 0.9)];
    };
    const topY = 3.60, posts = topY - SOLE;
    const cPt = (s: number, y: number, grow = 0): P3 => {
      const [x, z] = cPlan(s, grow), f = Math.max(0, Math.min(1, (-0.8 - z) / 2.6));
      return [x * (1 - y * 0.07), SOLE + 0.02 + y * (posts - 0.06), z + y * (0.20 + 0.95 * f * f)];
    };
    k.add(pearl, surf(76, 4, (s, v) => cPt(s, v * 0.22, 0.05 * (1 - v)), true));
    k.add(led, surf(76, 1, (s, v) => cPt(s, 0.225 + v * 0.012, 0.010), true));
    k.add(dark, surf(76, 1, (s, v) => cPt(s, 0.95 + v * 0.06, 0.010), true), surf(76, 1, (s, v) => cPt(s, 0.95 + v * 0.06, -0.008)));
    for (const s of [0.22, 0.38, 0.62, 0.78]) k.add(dark, surf(1, 6, (a, v) => cPt(s + (a - 0.5) * 0.010, 0.22 + v * 0.78, 0.012), true));
    const wind = new THREE.Mesh(surf(76, 7, (s, v) => cPt(s, 0.23 + v * 0.74), true), this.pane);

    // Full-width cantilevered solar hardtop + swept aft & mid pillars + 6 solar panels
    k.add(pearl, at(box(4.42, 0.18, 7.80, 0.11), 0, topY, 0.85));
    k.add(warm, at(box(4.06, 0.015, 7.36, 0.008), 0, topY - 0.095, 0.85));
    k.add(dark, at(box(3.86, 0.03, 6.45, 0.02), 0, topY + 0.095, 0.90));
    for (const z of [-1.20, 0.90, 3.00]) {
      for (const s of [1, -1]) k.add(solar, met(at(box(1.76, 0.035, 1.88, 0.015), s * 0.96, topY + 0.105, z)));
    }
    for (const s of [1, -1]) {
      k.add(dark, at(box(0.11, posts, 0.36, 0.04), s * 2.04, SOLE + posts / 2, 4.22, -0.18), at(box(0.11, posts, 0.28, 0.04), s * 2.04, SOLE + posts / 2, 1.95, -0.08));
      k.add(steel, tube([[s * 2.02, topY + 0.12, -2.5], [s * 2.02, topY + 0.24, -2.35], [s * 2.02, topY + 0.24, 4.15], [s * 2.02, topY + 0.12, 4.30]], 0.015, 22));
    }
    // Roof radar mast, nav lights & 7 perimeter sensor pods
    k.add(dark, at(cyl(0.08, 0.11, 0.18, 18), 0, topY + 0.18, -1.85));
    k.add(steel, at(cyl(0.014, 0.016, 0.72, 8), 0, topY + 0.56, -1.96), at(cyl(0.008, 0.012, 1.35, 6), 1.45, topY + 0.75, -1.70, -0.14));
    k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.034, 10, 8), 0, topY + 0.94, -1.96), at(box(0.11, 0.04, 0.03, 0.012), 0, 1.92, 5.65));
    const radar = this.makeRadar(P, uber, [0, topY + 0.31, -1.85], 0.66);
    this.addCamPod(k, P, 0.45, topY + 0.14, -3.02, 0);
    this.addCamPod(k, P, -0.45, topY + 0.14, -3.02, 0);
    this.addCamPod(k, P, -2.20, topY + 0.02, -0.95, -Math.PI / 3);
    this.addCamPod(k, P, 2.20, topY + 0.02, -0.95, Math.PI / 3);
    this.addCamPod(k, P, -2.20, topY + 0.02, 3.65, -2.25);
    this.addCamPod(k, P, 2.20, topY + 0.02, 3.65, 2.25);
    this.addCamPod(k, P, -2.20, topY + 0.02, 1.35, -Math.PI / 2);
    this.addCamPod(k, P, 2.20, topY + 0.02, 1.35, Math.PI / 2);
    this.addCamPod(k, P, 0, topY + 0.12, 4.76, Math.PI);

    // Wide helm dash, twin screens, wheel, artifact, twin helm chairs
    const fl = SOLE + 0.02, dy = SOLE + 0.62;
    k.add(tan, at(box(3.40, 0.46, 0.74, 0.12), 0, dy - 0.16, -2.85, 0.08));
    k.add(dark, at(box(3.40, 0.05, 0.96, 0.02), 0, dy + 0.05, -3.00, 0.04), at(box(1.76, 0.46, 0.05, 0.022), 0.18, dy + 0.27, -2.56, -0.35), at(box(1.84, 0.03, 0.24, 0.014), 0.18, dy + 0.50, -2.60, -0.12));
    k.add(led, at(box(3.25, 0.008, 0.008, 0), 0, dy + 0.025, -2.48));
    const screens = this.makeScreens(0.62, -0.24, dy + 0.27, -2.52);
    k.add(dark, at(box(0.18, 0.05, 0.22, 0.02), 1.07, dy + 0.04, -2.40));
    const throttles = this.makeThrottles(P, uber, [1.07, dy + 0.05, -2.38], 0.16);
    this.addHelmSeat(k, P, 0.65, fl - 0.16, -1.65); this.addHelmSeat(k, P, -0.65, fl - 0.16, -1.65);
    const wheelPos: P3 = [0.65, dy + 0.16, -2.10];
    const wheel = this.makeWheel(P, uber, wheelPos);
    k.add(dark, limb([[0.65, dy + 0.15, -2.11], [0.65, dy + 0.03, -2.40]], [0.030, 0.042], 1, 4, 14));
    const artifact = new Artifact(dy);
    artifact.group.position.set(-0.22, dy - 0.16, -2.85);

    // Spacious 8-seat bridgedeck lounge (port & starboard rows + aft bench + twin cocktail tables)
    for (const s of [1, -1]) {
      for (const z of [1.65, 3.10, 4.48]) {
        k.add(shell, at(box(0.94, 0.34, 1.16, 0.05), s * 1.56, fl + 0.17, z));
        cush(hide, 0.88, 0.14, 1.12, s * 1.54, fl + 0.40, z, 0, true);
        cush(tan, 0.14, 0.36, 1.10, s * 1.98, fl + 0.64, z, 0, true);
      }
      k.add(teak, teakUV(at(box(0.76, 0.045, 1.32, 0.02), s * 0.72, fl + 0.68, 2.38)));
      k.add(steel, at(cyl(0.04, 0.055, 0.64, 14), s * 0.72, fl + 0.33, 2.38));
    }
    k.add(shell, at(box(2.10, 0.34, 0.74, 0.05), 0, fl + 0.17, 4.92));
    cush(hide, 2.04, 0.14, 0.68, 0, fl + 0.40, 4.90);
    cush(hide, 2.04, 0.38, 0.14, 0, fl + 0.66, 5.26, 0.15);

    // Outer hull cleats, center crossbeam bow roller, sidelights
    const cleats = this.addCleats(k, P, H, [0.06, 0.48, 0.90], sep);
    const bow: P3 = [0, 1.46, -5.56];
    k.add(steel, at(box(0.18, 0.036, 0.62, 0.015), 0, bow[1] + 0.05, bow[2] + 0.02), at(cyl(0.045, 0.045, 0.14, 16), 0, bow[1] + 0.04, bow[2] - 0.28, 0, 0, Math.PI / 2));
    for (const [s, f] of [[-1, S.red], [1, S.green]] as const) {
      const x = s * (sep + H.half(0.78) + 0.02), z = H.z(0.78);
      k.add(steel, at(box(0.05, 0.085, 0.26, 0.02), x, D(0.78) - 0.10, z, 0, -s * 0.30));
      k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.05, 0.05, 0.18, 0.02), x + s * 0.016, D(0.78) - 0.10, z - 0.01, 0, -s * 0.30));
    }

    const fendPts: { x: number; y: number; z: number; s: number }[] = [];
    for (const s of [1, -1]) for (const u of [0.16, 0.42, 0.68]) fendPts.push({ x: s * (sep + H.half(u) + 0.16), y: D(u), z: H.z(u), s });

    return {
      wind, screens, radar, wheel, throttles, artifact,
      plateGeo: at(new THREE.PlaneGeometry(2.15, 0.48), 0, 1.72, 5.645),
      flagBase: [2.26, 1.98, 5.52],
      flagTop: [2.26, 2.96, 5.69],
      fendPts,
      cleats, bow, socket: [2.54, 1.48, 2.6],
      cabinPos: [0, topY - 0.24, 2.25],
      lamps: running(sep + H.half(0.78) + 0.08, D(0.78) - 0.10, H.z(0.78), [0, topY + 0.94, -1.96], [0, 1.92, 5.70], 0.78),
      helmEye: [0.0, 2.86, -1.25],
      platform: [0, 1.28, 5.99],
      wheelPos,
    };
  }

  /** Ironclad 38 ('launch'): rugged 11.6 m heavy-weather pilothouse launch with dark D-fender rub-rail, upright wheelhouse, working aft deck & A-frame mast. */
  private buildLaunch(k: Fused, P: Palette, uber: THREE.Material): BuildOut {
    const { gel, pearl, boot, foul, dark, shell, steel, rubber, teak, hide, tan, led, warm } = P;
    const teakUV = (g: THREE.BufferGeometry) => planar(g, 0.42, 1.7);
    const cush = (f: Finish, w: number, h: number, l: number, x: number, y: number, z: number, turn = false) => { const g = planar(box(w, h, l, Math.min(0.05, h * 0.45, l * 0.45)), 1, 1); k.add(f, at(turn ? swapUV(g) : g, x, y, z)); };

    const H = lines({ len: 11.4, beam: 4.3, draft: 0.86, deck: 1.48, sheer: 0.52, full: 0.60, flare: 0.90, chine: 0.06, rake: 0.62, stern: 0.95 });
    const D = H.deck, CO = 0.52, SOLE = 0.92, inner = (u: number) => Math.max(0, H.half(u) - 0.26 - 0.08 * u);
    const edge = (u: number) => 0.82 + 0.02 * u;

    // Rugged high-sheer workboat hull + heavy wraparound black rubber D-fender rub-rail & bow push-knee
    k.add(foul, both(48, 5, H.bottom), both(48, 1, (u, v) => H.side(u, v * 0.14)));
    k.add(boot, both(48, 1, (u, v) => H.side(u, 0.14 + v * 0.045, 0.004)));
    k.add(gel, both(64, hullRows(10), (u, v) => { const q = 0.185 + v * (edge(u) - 0.185); return H.side(u, q); }));
    k.add(pearl, both(64, 4, (u, v) => { const q = edge(u) + v * (0.990 - edge(u)); return H.side(u, q); }));
    // Heavy black D-fender collar along topside sheer + bow push-knee bumper
    k.add(rubber, both(56, 4, (u, v) => { const a = (v - 0.5) * Math.PI; return H.side(u, 0.85 + Math.sin(a) * 0.095, 0.135 * Math.cos(a) + 0.035); }));
    k.add(rubber, at(box(0.56, 1.38, 0.36, 0.09), 0, 1.24, -5.78, -0.14));
    k.add(led, both(44, 1, (u, v) => H.side(0.04 + u * 0.88, 0.72 + v * 0.018, 0.020)));

    // Heavy transom + boarding gate + working swim step
    const tran = (q: number, v: number, off = 0): P3 => { const p = H.side(0, v); return [p[0] * q, p[1], p[2] + 0.07 + off]; };
    k.add(gel, surf(28, 5, (a, v) => tran(a * 2 - 1, 0.14 + v * 0.68)));
    k.add(pearl, surf(28, 3, (a, v) => tran(a * 2 - 1, 0.82 + v * 0.18)));
    k.add(rubber, surf(28, 3, (a, v) => { const ang = (v - 0.5) * Math.PI; return tran(a * 2 - 1, 0.85 + Math.sin(ang) * 0.08, 0.11 * Math.cos(ang) + 0.02); }));
    k.add(pearl, at(box(3.30, 0.24, 0.78, 0.06), 0, 0.36, 6.14));
    k.add(teak, teakUV(at(box(3.12, 0.035, 0.66, 0.015), 0, 0.50, 6.14)));

    // Gunwale cap, spacious working aft deck, raised foredeck, towing bitt, side lockers & high bow safety rail
    k.add(pearl, both(52, 4, (u, v) => { const w = H.half(u), i = inner(u); return [w + (i - w) * v, D(u) + 0.07 * Math.sin(v * Math.PI), H.z(u)]; }, true));
    k.add(shell, both(24, 1, (u, v) => { const q = u * CO; return [inner(q) - 0.02 * v, D(q) + (SOLE - D(q)) * v, H.z(q)]; }, true), at(box(3.85, 0.56, 0.24, 0.05), 0, SOLE + 0.28, 5.56));
    k.add(warm, both(18, 1, (u, v) => { const q = 0.03 + u * (CO - 0.06); return [inner(q) - 0.03, SOLE + 0.09 + v * 0.018, H.z(q)]; }, true));
    k.add(teak, teakUV(surf(18, 6, (u, v) => { const q = u * (CO + 0.02), w = inner(q) - 0.02; return [w * (v * 2 - 1), SOLE, H.z(q)]; })));
    // The raised foredeck stops at the wheelhouse, with narrow walkways beside it.
    const front = 0.77;
    k.add(teak, teakUV(surf(16, 6, (u, v) => { const q = front + u * (0.98 - front), w = inner(q), x = v * 2 - 1; return [w * x, D(q) + 0.02 + 0.05 * (1 - x * x), H.z(q)]; })));
    k.add(teak, pair(teakUV(surf(12, 2, (u, v) => {
      const q = CO + u * (front - CO), w = inner(q);
      return [w - Math.max(0, w - 1.40) * v, D(q) + 0.02, H.z(q)];
    }))));
    k.add(teak, teakUV(at(box(2.84, 0.06, 3.16, 0.02), 0, SOLE - 0.03, -1.56)));
    // Heavy towing bitt + side gear locker benches on working aft deck
    k.add(steel, at(cyl(0.14, 0.16, 0.80, 14), 0, SOLE + 0.40, 3.65), at(box(0.70, 0.12, 0.14, 0.04), 0, SOLE + 0.66, 3.65), at(cyl(0.18, 0.22, 0.42, 14), 0, D(0.88) + 0.22, -4.35));
    for (const s of [1, -1]) {
      k.add(shell, at(box(0.62, 0.48, 2.35, 0.05), s * 1.48, SOLE + 0.24, 3.05));
      cush(hide, 0.56, 0.12, 2.26, s * 1.48, SOLE + 0.53, 3.05, true);
    }
    // Sturdy high bow safety railing
    const bowRail = (h: number): P3[] => Array.from({ length: 11 }, (_, i) => { const u = 0.52 + (i / 10) * 0.46; return [Math.max(0.08, H.half(u) - 0.18), D(u) + h * Math.min(1, i / 1.5), H.z(u)]; });
    for (const h of [0.68, 0.36]) k.add(steel, pair(tube(bowRail(h), h > 0.5 ? 0.024 : 0.012, 44)));
    for (const u of [0.58, 0.70, 0.82, 0.94]) k.add(steel, pair(at(cyl(0.016, 0.016, 0.68, 8), H.half(u) - 0.18, D(u) + 0.34, H.z(u))));

    // Upright forward-raked pilothouse wheelhouse + heavy overhanging brow visor
    const phY0 = 1.48, phY1 = 2.12, phY2 = 3.04;
    // Open aft entry and hollow sides keep the suspension seats and dash accessible.
    const wall = phY1 - SOLE, middle = SOLE + wall / 2;
    k.add(pearl, pair(at(box(0.12, wall, 4.15, 0.045), 1.42, middle, -1.08)),
      at(box(2.84, wall, 0.14, 0.04), 0, middle, -3.09));
    k.add(dark, pair(at(box(0.16, 0.06, 4.16, 0.02), 1.41, phY1, -1.08)),
      at(box(2.96, 0.06, 0.18, 0.02), 0, phY1, -3.0), at(box(2.96, 0.07, 4.16, 0.02), 0, phY2 - 0.03, -1.16));
    const wBox = surf(3, 1, (u, v) => {
      const x = u < 0.5 ? -1.38 : 1.38;
      return [x, phY1 + v * (phY2 - phY1), u === 0 || u === 1 ? 0.84 : -2.90 - v * 0.48];
    });
    const wind = new THREE.Mesh(wBox, this.pane);
    // Heavy window mullions around pilothouse
    for (const x of [-1.36, -0.45, 0.45, 1.36]) k.add(dark, at(box(0.07, 0.94, 0.07, 0.015), x, (phY1 + phY2) * 0.5, -3.14, -0.48));
    for (const z of [-2.40, -1.20, 0.05, 0.84]) k.add(dark, pair(at(box(0.07, 0.94, 0.08, 0.015), 1.38, (phY1 + phY2) * 0.5, z)));
    // Heavy overhanging visor roof + roof grab-rails + aft overhang stanchions
    const roofY = phY2 + 0.08;
    k.add(pearl, at(box(3.18, 0.22, 4.72, 0.09), 0, roofY, -1.14));
    k.add(warm, at(box(2.60, 0.016, 3.90, 0.008), 0, roofY - 0.115, -1.05));
    k.add(steel, pair(tube([[1.34, roofY + 0.14, -3.00], [1.34, roofY + 0.28, -2.88], [1.34, roofY + 0.28, 0.78], [1.34, roofY + 0.14, 0.92]], 0.020, 20)));
    k.add(dark, pair(at(box(0.10, 1.56, 0.18, 0.03), 1.36, 2.24, 1.02)));

    // Robust A-frame radar mast + spinning open-array radar + searchlight + nav lights + rugged camera pods
    const mastTop = roofY + 1.32, mastZ = -0.30;
    k.add(pearl, limb([[-0.92, roofY + 0.08, mastZ - 0.24], [-0.56, mastTop - 0.12, mastZ - 0.06], [0, mastTop, mastZ], [0.56, mastTop - 0.12, mastZ - 0.06], [0.92, roofY + 0.08, mastZ - 0.24]], [0.11, 0.09, 0.09, 0.09, 0.11], 0.78, 28, 12));
    k.add(pearl, limb([[-0.68, roofY + 0.72, mastZ - 0.12], [0.68, roofY + 0.72, mastZ - 0.12]], [0.065, 0.065], 1, 10, 8));
    k.add(dark, at(cyl(0.09, 0.12, 0.16, 18), 0, mastTop + 0.11, mastZ));
    k.add(steel, at(cyl(0.015, 0.018, 0.56, 8), 0, mastTop + 0.42, mastZ + 0.12), at(cyl(0.008, 0.014, 1.55, 6), 0.76, mastTop + 0.35, mastZ, -0.10), at(cyl(0.008, 0.014, 1.35, 6), -0.76, mastTop + 0.25, mastZ, -0.10));
    // Roof searchlight
    k.add(steel, at(cyl(0.11, 0.13, 0.22, 14), 0.74, roofY + 0.22, -3.12, Math.PI / 2));
    k.add({ c: 0xffffff, r: 0.3, s: S.white }, at(new THREE.SphereGeometry(0.036, 10, 8), 0, mastTop + 0.72, mastZ + 0.12), at(box(0.11, 0.04, 0.03, 0.012), 0, D(0) - 0.05, H.z(0) + 0.10), at(cyl(0.095, 0.095, 0.02, 12), 0.74, roofY + 0.22, -3.23, Math.PI / 2));
    const radar = this.makeRadar(P, uber, [0, mastTop + 0.24, mastZ], 0.68);
    this.addCamPod(k, P, 0.38, roofY + 0.12, -3.48, 0);
    this.addCamPod(k, P, -0.38, roofY + 0.12, -3.48, 0);
    this.addCamPod(k, P, -1.58, roofY + 0.02, -2.20, -Math.PI / 3);
    this.addCamPod(k, P, 1.58, roofY + 0.02, -2.20, Math.PI / 3);
    this.addCamPod(k, P, -1.56, roofY + 0.02, 0.95, -2.25);
    this.addCamPod(k, P, 1.56, roofY + 0.02, 0.95, 2.25);
    this.addCamPod(k, P, -1.57, roofY + 0.02, -0.62, -Math.PI / 2);
    this.addCamPod(k, P, 1.57, roofY + 0.02, -0.62, Math.PI / 2);
    this.addCamPod(k, P, 0, roofY + 0.12, 1.24, Math.PI);

    // Pilothouse helm dash, screens, wheel, artifact, twin suspension seats
    const fl = SOLE + 0.04, dy = phY0 + 0.24;
    k.add(tan, at(box(2.44, 0.48, 0.72, 0.08), 0, dy - 0.16, -2.50, 0.06));
    k.add(dark, at(box(2.44, 0.05, 0.92, 0.02), 0, dy + 0.05, -2.62, 0.04), at(box(1.64, 0.46, 0.05, 0.02), 0.12, dy + 0.27, -2.20, -0.32));
    k.add(led, at(box(2.34, 0.008, 0.008, 0), 0, dy + 0.02, -2.14));
    const screens = this.makeScreens(0.54, -0.30, dy + 0.27, -2.16);
    k.add(dark, at(box(0.18, 0.05, 0.22, 0.02), 0.97, dy + 0.04, -2.06));
    const throttles = this.makeThrottles(P, uber, [0.97, dy + 0.05, -2.04], 0.17);
    this.addHelmSeat(k, P, 0.56, fl - 0.06, -1.25); this.addHelmSeat(k, P, -0.56, fl - 0.06, -1.25);
    const wheelPos: P3 = [0.56, dy + 0.16, -1.72];
    const wheel = this.makeWheel(P, uber, wheelPos);
    k.add(dark, limb([[0.56, dy + 0.15, -1.73], [0.56, dy + 0.03, -2.02]], [0.032, 0.044], 1, 4, 14));
    const artifact = new Artifact(dy);
    artifact.group.position.set(0, dy - 0.16, -2.50);

    // Cleats, bow roller, sidelights
    const cleats = this.addCleats(k, P, H, [0.06, 0.48, 0.90]);
    const bz = H.z(1), by = D(1);
    k.add(steel, at(box(0.19, 0.04, 0.64, 0.015), 0, by + 0.055, bz + 0.02), at(cyl(0.048, 0.048, 0.15, 16), 0, by + 0.045, bz - 0.29, 0, 0, Math.PI / 2));
    for (const [s, f] of [[-1, S.red], [1, S.green]] as const) {
      const x = s * 1.56, z = -2.45;
      k.add(steel, at(box(0.055, 0.09, 0.26, 0.02), x, roofY - 0.04, z));
      k.add({ c: 0x111111, r: 0.2, s: f }, at(box(0.055, 0.055, 0.18, 0.02), x + s * 0.016, roofY - 0.04, z - 0.01));
    }

    const fendPts: { x: number; y: number; z: number; s: number }[] = [];
    for (const s of [1, -1]) for (const u of [0.16, 0.40, 0.64]) fendPts.push({ x: s * (H.half(u) + 0.22), y: D(u), z: H.z(u), s });

    return {
      wind, screens, radar, wheel, throttles, artifact,
      plateGeo: surf(10, 2, (a, v) => tran((a * 2 - 1) * 0.48, 0.44 + v * 0.28, 0.022)),
      flagBase: [1.62, D(0), H.z(0)],
      flagTop: [1.62, D(0) + 0.98, H.z(0) + 0.17],
      fendPts,
      cleats, bow: [0, by, bz], socket: [2.04, 1.36, 2.8],
      cabinPos: [0, roofY - 0.24, -1.0],
      lamps: running(1.62, roofY - 0.04, -2.45, [0, mastTop + 0.72, mastZ + 0.12], [0, D(0) - 0.05, H.z(0) + 0.14], 0.78),
      helmEye: [0.0, 2.52, -0.88],
      platform: [0, 0.52, 6.14],
      wheelPos,
    };
  }

  /** Releases geometries, textures and materials owned by this craft. */
  dispose() {
    this.disposed = true;
    this.skipjack?.discard();
    this.group.remove(this.skipper.mesh);
    this.skipper.dispose();
    this.fenders.dispose();
    this.teakTex.dispose();
    this.nameTex.dispose();
    this.flagTex.dispose();
    this.helmTex.dispose();
    this.uber.dispose();
    this.pane.dispose();
    this.screen.dispose();
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        if (!seenGeo.has(o.geometry)) { seenGeo.add(o.geometry); o.geometry.dispose(); }
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m && !seenMat.has(m)) { seenMat.add(m); m.dispose(); }
        }
      } else if (o instanceof THREE.Points) {
        if (!seenGeo.has(o.geometry)) { seenGeo.add(o.geometry); o.geometry.dispose(); }
      }
    });
  }

  /** Fenders out, following where the boat is in its trip. */
  /** Repaints transom lettering, stern ensign, and accent glow live without rebuilding hull geometry. */
  applyCosmetics(cosmetics?: BoatCosmetics | null) {
    const clean = (s: string, max: number) => s.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
    const stock = this.spec.id === 'yacht' ? 'Hands Free' : this.spec.name;
    this.titleText = clean(cosmetics?.name ?? '', 18) || stock;
    this.portText = (clean(cosmetics?.port ?? '', 16) || 'PEPPERWOOD').toUpperCase();
    this.ensign = cosmetics?.ensign ?? 'stars';
    if (cosmetics?.accentColor !== undefined) this.accent.setHex(cosmetics.accentColor ?? this.spec.accentColor);
    this.paintName();
    this.paintFlag();
  }

  private paintName() {
    if (this.disposed) return;
    const c = this.nameCanvas.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 1024, 256);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    const size = this.titleText.length > 13 ? 88 : 116;
    c.font = `500 ${size}px "Inter Variable", sans-serif`;
    c.letterSpacing = this.titleText.length > 13 ? '3px' : '6px';
    c.fillText(this.titleText, 512, 134);
    c.font = '500 40px "Inter Variable", sans-serif';
    c.letterSpacing = '10px';
    c.fillStyle = '#b9c1cb';
    c.fillText(this.portText, 512, 206);
    this.nameTex.needsUpdate = true;
  }

  private paintFlag() {
    if (this.disposed) return;
    const c = this.flagCanvas.getContext('2d');
    if (!c) return;
    const W = 380, H = 200;
    c.clearRect(0, 0, W, H);
    if (this.ensign === 'sock') {
      c.fillStyle = '#1d4ed8'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#f59e0b'; c.fillRect(0, 0, W, 16); c.fillRect(0, H - 16, W, 16);
      // Knit sock silhouette in crisp cream with red cuff stripes
      c.fillStyle = '#f5f2eb';
      c.beginPath(); c.roundRect(156, 36, 56, 86, 10); c.fill();
      c.beginPath(); c.ellipse(216, 134, 48, 28, 0.25, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#d93829'; c.fillRect(156, 48, 56, 10); c.fillRect(156, 66, 56, 8);
    } else if (this.ensign === 'burgee') {
      c.fillStyle = '#182b4d'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#c42b33';
      c.beginPath(); c.moveTo(0, 0); c.lineTo(W, H * 0.5); c.lineTo(0, H); c.closePath(); c.fill();
      c.strokeStyle = '#f2f0ec'; c.lineWidth = 10;
      c.beginPath(); c.moveTo(0, 6); c.lineTo(W - 8, H * 0.5); c.lineTo(0, H - 6); c.stroke();
      // Compass star
      c.fillStyle = '#f2f0ec';
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4, r = i % 2 ? 14 : 34;
        const x = 110 + Math.cos(a) * r, y = H * 0.5 + Math.sin(a) * r;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath(); c.fill();
    } else if (this.ensign === 'checker') {
      const cols = 8, rows = 4, cw = W / cols, ch = H / rows;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          c.fillStyle = (r + k) % 2 ? '#f2f0ec' : '#16243a';
          c.fillRect(k * cw, r * ch, cw + 1, ch + 1);
        }
      }
      c.strokeStyle = '#f59e0b'; c.lineWidth = 10; c.strokeRect(5, 5, W - 10, H - 10);
    } else if (this.ensign === 'jolly') {
      c.fillStyle = '#15181e'; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#eceef2'; c.lineWidth = 12; c.lineCap = 'round';
      c.beginPath(); c.moveTo(125, 148); c.lineTo(255, 62); c.moveTo(125, 62); c.lineTo(255, 148); c.stroke();
      c.fillStyle = '#f2f4f7';
      c.beginPath(); c.arc(190, 90, 34, 0, Math.PI * 2); c.fill();
      c.fillRect(172, 114, 36, 22);
      c.fillStyle = '#15181e';
      c.beginPath(); c.arc(178, 88, 7, 0, Math.PI * 2); c.arc(202, 88, 7, 0, Math.PI * 2); c.fill();
    } else {
      for (let i = 0; i < 13; i++) { c.fillStyle = i % 2 ? '#f2f0ec' : '#a81c2c'; c.fillRect(0, (i * H) / 13, W, H / 13 + 1); }
      c.fillStyle = '#26315c'; c.fillRect(0, 0, 152, 108);
      c.fillStyle = '#f2f0ec';
      for (let r = 0; r < 9; r++) for (let i = 0; i < (r % 2 ? 5 : 6); i++) { c.beginPath(); c.arc(13 + i * 25 + (r % 2 ? 12.5 : 0), 11 + r * 10.7, 3.4, 0, 7); c.fill(); }
    }
    this.flagTex.needsUpdate = true;
  }

  dress(sim: Sim, p: Pose, dt: number) {
    const g = sim.ap.goal, b = sim.moored ?? (g?.mode === 'dock' && (sim.ap.phase === 'align' || sim.ap.phase === 'dock') ? g.berth : null), side = b ? (-b.ox * Math.cos(p.h) + b.oy * Math.sin(p.h) > 0 ? 1 : -1) : 0;
    let out = false;
    this.fend.forEach((f, i) => {
      const want = side === f.s ? 1 : 0;
      const rate = want ? 2.4 : 5.4;
      f.k += (want - f.k) * (1 - Math.exp(-dt * rate));
      const on = f.k > 0.06;
      out ||= on;
      const sc = on ? Math.min(1, f.k * 1.45) : 0;
      const hangY = f.y - 0.79;
      // Stow neatly inward over the gunwale and shrink cleanly away instead of lifting rigid lanyards into midair.
      this.fenders.setMatrixAt(
        i,
        FM.makeRotationZ(f.s * 0.42 * (1 - f.k))
          .scale(FS.setScalar(sc))
          .setPosition(f.x - f.s * 0.28 * (1 - f.k), hangY + 0.18 * (1 - f.k), f.z),
      );
    });
    this.fenders.visible = out;
    this.fenders.instanceMatrix.needsUpdate = true;
    // Apparent wind, in the boat's own frame, streams the ensign.
    const e = sim.env(), wx = e.wx - sim.boat.vx, wy = e.wy - sim.boat.vy, sh = Math.sin(p.h), ch = Math.cos(p.h), a = Math.atan2(wx * sh + wy * ch, wx * ch - wy * sh), q = Math.atan2(Math.sin(a - this.flag.rotation.y), Math.cos(a - this.flag.rotation.y)); this.flag.rotation.y += q * (1 - Math.exp(-dt * 2.5)); this.wind.value.x = Math.hypot(wx, wy);
  }
  /** The boat's own displays, seen from the helm: a radar chart to port, the self-driving view to starboard. */
  drawHelm(kn: number, engaged: boolean, status: string, path: number[], p: Pose, near: { x: number; y: number; h?: number; len?: number; beam?: number }[], /** None on land. */ depth: number | null, lock = '', clock = 0) {
    if (lock) { drawLock(this.helm.getContext('2d')!, 768, 432, lock, clock * 1000); this.helmTex.needsUpdate = true; return; }
    const c = this.helm.getContext('2d')!, W = 768, H = 432, font = (w: number, s: number) => { c.font = `${w} ${s}px "Inter Variable", sans-serif`; }, s0 = Math.sin(p.h), c0 = Math.cos(p.h), rel = (x: number, y: number): [number, number] => [(x - p.x) * c0 - (y - p.y) * s0, (x - p.x) * s0 + (y - p.y) * c0]; c.setTransform(1, 0, 0, 1, 0, 0); c.textAlign = 'left'; c.lineCap = c.lineJoin = 'round';
    // Radar, bow up, with a sweep that leaves a trail.
    c.fillStyle = '#070b12'; c.fillRect(0, 0, W, H); const cx = 520, cy = 222, R = 188, k0 = R / 600, sw = clock / 0.42; const disc = c.createRadialGradient(cx, cy, 10, cx, cy, R); disc.addColorStop(0, '#10233a'); disc.addColorStop(1, '#0a1422'); c.fillStyle = disc; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
    for (let i = 0; i < 22; i++) { c.fillStyle = `rgba(63,143,255,${0.15 * (1 - i / 22)})`; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, sw - (i + 1) * 0.045, sw - i * 0.045); c.fill(); } c.lineWidth = 1.5; c.strokeStyle = '#24405f'; for (const r of [R / 3, (R * 2) / 3, R]) { c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke(); } for (let i = 0; i < 36; i++) { const a = (i * Math.PI) / 18 - p.h, q = i % 9 ? 6 : 13; c.beginPath(); c.moveTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); c.lineTo(cx + Math.sin(a) * (R - q), cy - Math.cos(a) * (R - q)); c.stroke(); }
    font(600, 20); c.textAlign = 'center'; c.fillStyle = '#8fa6c0'; 'NESW'.split('').forEach((q, i) => { const a = (i * Math.PI) / 2 - p.h; c.fillText(q, cx + Math.sin(a) * (R - 27), cy - Math.cos(a) * (R - 27) + 7); }); c.textAlign = 'left';
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip(); c.strokeStyle = '#2f7bff'; c.lineWidth = 6; c.beginPath(); c.moveTo(cx, cy); for (let i = 0; i < path.length; i += 2) { const [a, f] = rel(path[i], path[i + 1]); if (f > -5) c.lineTo(cx + a * k0, cy - f * k0); } c.stroke(); for (const o of near) { const [a, f] = rel(o.x, o.y); if (Math.hypot(a, f) > 590) continue; c.fillStyle = '#ffb02e'; c.beginPath(); c.arc(cx + a * k0, cy - f * k0, 6, 0, 7); c.fill(); } c.restore(); c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(cx, cy - 14); c.lineTo(cx + 9, cy + 11); c.lineTo(cx, cy + 6); c.lineTo(cx - 9, cy + 11); c.fill();
    c.fillStyle = '#f2f5f9'; font(300, 92); c.fillText(depth === null ? '\u2013' : depth.toFixed(1), 28, 104); font(500, 24); c.fillStyle = '#93a1b3'; c.fillText('Depth, m', 34, 140); c.fillStyle = '#f2f5f9'; font(300, 58); c.fillText(`${String(Math.round(((p.h * 180) / Math.PI + 720) % 360)).padStart(3, '0')}\u00b0`, 30, 356); font(500, 24); c.fillStyle = '#93a1b3'; c.fillText('Heading', 34, 392);
    // What the boat sees: water to the horizon, its path as a band of light, and everyone nearby as clean grey shapes.
    c.setTransform(1, 0, 0, 1, W, 0); const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#080b12'); g.addColorStop(0.30, '#1a2233'); g.addColorStop(0.31, '#141d2e'); g.addColorStop(1, '#1b2942'); c.fillStyle = g; c.fillRect(0, 0, W, H); const ox = W * 0.56, hz = 128, pr = (a: number, f: number): [number, number, number] => { const q = 330 / Math.max(2.5, f + 24); return [ox + a * q, hz + 9.2 * q, q]; };
    const pts: [number, number][] = [[0, 6]]; for (let i = 0; i < path.length; i += 2) { const q = rel(path[i], path[i + 1]); if (q[1] > 9) pts.push(q); }
    if (pts.length > 2 && path.length > 6) { const lp = new Path2D(), rp = new Path2D(), L: [number, number][] = [], Q: [number, number][] = []; pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = ((b[1] - a[1]) / n) * 1.9, ny = (-(b[0] - a[0]) / n) * 1.9, u = pr(q[0] - nx, q[1] - ny), v = pr(q[0] + nx, q[1] + ny); L.push([u[0], u[1]]); Q.push([v[0], v[1]]); }); L.forEach((q, i) => (i ? lp.lineTo(...q) : lp.moveTo(...q))); Q.forEach((q, i) => (i ? rp.lineTo(...q) : rp.moveTo(...q))); const band = new Path2D(lp); for (const q of [...Q].reverse()) band.lineTo(...q); band.closePath(); const f = c.createLinearGradient(0, H, 0, hz + 6); f.addColorStop(0, 'rgba(38,112,255,.95)'); f.addColorStop(0.75, 'rgba(38,112,255,.75)'); f.addColorStop(1, 'rgba(38,112,255,0)'); c.fillStyle = f; c.fill(band); c.strokeStyle = 'rgba(130,190,255,.55)'; c.lineWidth = 2.5; c.stroke(lp); c.stroke(rp); }
    const seen = near.map((o) => ({ o, q: rel(o.x, o.y) })).filter((v) => v.q[1] > 4 && v.q[1] < 700 && Math.abs(v.q[0]) < v.q[1] * 1.3 + 25).sort((a, b) => b.q[1] - a.q[1]); for (const { o, q } of seen) { const [x, y, k] = pr(...q), len = o.len ?? 9, bm = o.beam ?? 3, d = (o.h ?? 0) - p.h, w = Math.max(4, k * (Math.abs(Math.sin(d)) * len + Math.abs(Math.cos(d)) * bm)), hh = Math.max(3, k * Math.min(24, bm * 0.9)); c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(x, y, w * 0.6, Math.max(1.5, hh * 0.16), 0, 0, 7); c.fill(); const t = c.createLinearGradient(0, y - hh, 0, y); t.addColorStop(0, '#c3cad6'); t.addColorStop(1, '#727c8e'); c.fillStyle = t; c.beginPath(); c.moveTo(x - w * 0.46, y); c.lineTo(x - w * 0.5, y - hh * 0.45); c.lineTo(x - w * 0.24, y - hh * 0.5); c.lineTo(x - w * 0.18, y - hh); c.lineTo(x + w * 0.2, y - hh); c.lineTo(x + w * 0.26, y - hh * 0.5); c.lineTo(x + w * 0.5, y - hh * 0.45); c.lineTo(x + w * 0.46, y); c.fill(); }
    const by = H - 26, body = c.createLinearGradient(ox - 54, 0, ox + 54, 0); body.addColorStop(0, '#aeb6c2'); body.addColorStop(0.5, '#ffffff'); body.addColorStop(1, '#aeb6c2');
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(ox, by, this.spec.id === 'catamaran' ? 76 : this.spec.id === 'runabout' ? 50 : 62, 14, 0, 0, 7); c.fill();
    c.fillStyle = body;
    if (this.spec.id === 'catamaran') {
      for (const s of [-1, 1]) {
        const px = ox + s * 36;
        c.beginPath(); c.moveTo(px - 18, by); c.quadraticCurveTo(px - 20, by - 66, px, by - 102); c.quadraticCurveTo(px + 20, by - 66, px + 18, by); c.closePath(); c.fill();
      }
      c.fillRect(ox - 36, by - 78, 72, 66);
      c.fillStyle = '#161c26'; c.beginPath(); c.roundRect(ox - 34, by - 68, 68, 42, 9); c.fill();
    } else if (this.spec.id === 'runabout') {
      c.beginPath(); c.moveTo(ox - 32, by); c.quadraticCurveTo(ox - 34, by - 58, ox, by - 92); c.quadraticCurveTo(ox + 34, by - 58, ox + 32, by); c.closePath(); c.fill();
      c.fillStyle = '#161c26'; c.beginPath(); c.moveTo(ox - 20, by - 36); c.quadraticCurveTo(ox, by - 62, ox + 20, by - 36); c.lineTo(ox + 16, by - 22); c.lineTo(ox - 16, by - 22); c.closePath(); c.fill();
    } else if (this.spec.id === 'launch') {
      c.strokeStyle = '#161c26'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(ox - 46, by); c.quadraticCurveTo(ox - 48, by - 62, ox, by - 94); c.quadraticCurveTo(ox + 48, by - 62, ox + 46, by); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#161c26'; c.beginPath(); c.roundRect(ox - 26, by - 72, 52, 34, 6); c.fill();
    } else {
      c.beginPath(); c.moveTo(ox - 42, by); c.quadraticCurveTo(ox - 44, by - 62, ox, by - 98); c.quadraticCurveTo(ox + 44, by - 62, ox + 42, by); c.closePath(); c.fill();
      c.fillStyle = '#161c26'; c.beginPath(); c.roundRect(ox - 24, by - 60, 48, 34, 9); c.fill();
    }
    c.fillStyle = '#ffffff'; font(300, 128); c.fillText(String(Math.round(depth === null ? kn * MPH : kn)), 26, 118); font(500, 24); c.fillStyle = '#93a1b3'; c.fillText(depth === null ? 'mph' : 'knots', 34, 154); c.fillStyle = engaged ? '#2f7bff' : '#2a3446'; c.beginPath(); c.roundRect(30, 184, engaged ? 158 : 104, 40, 20); c.fill(); c.fillStyle = '#ffffff'; font(600, 21); c.fillText(engaged ? 'Self-Driving' : 'Manual', 47, 211); font(500, 23); c.fillStyle = '#d5dbe4'; const w = status.split(' '); let line = '', y = 350; for (const q of w) { if (c.measureText(line + q).width > 220) { c.fillText(line, 32, y); y += 29; line = ''; } line += `${q} `; } c.fillText(line, 32, y); this.helmTex.needsUpdate = true;
  }
  /** night 0..1, engaged turns the light line blue, helm is the rudder, throttle is -0.6..1. */
  update(t: number, dt: number, night: number, accent: THREE.Color, helm: number, throttle = 0) {
    this.accent.lerp(accent, 1 - Math.exp(-dt * 9)); const br = 0.98 + 0.02 * Math.sin(t * 1.7), n = 0.25 + 0.75 * night, g = this.glow, a = this.accent; g[S.accent].set(a.r, a.g, a.b).multiplyScalar((0.75 + night * 1.9) * br); g[S.warm].set(1, 0.62, 0.30).multiplyScalar(0.25 + night * 2.2); g[S.red].set(1, 0.06, 0.03).multiplyScalar(0.6 + 6 * n); g[S.green].set(0.03, 1, 0.35).multiplyScalar(0.5 + 4 * n); g[S.white].setScalar(0.5 + 5 * night); this.screen.color.setScalar(1.7 - night * 0.7);
    duskFall(night, t); this.cabin.intensity = night * 7; this.radar.rotation.y -= dt * 2.4; const smooth = 1 - Math.exp(-dt * 6); this.wheel.rotation.z += (-helm * 1.6 - this.wheel.rotation.z) * smooth; this.throttles.rotation.x += (-THREE.MathUtils.clamp(throttle, -0.6, 1) * 0.65 - this.throttles.rotation.x) * smooth;
    if (this.skipjack) for (const m of this.skipjack.motors) m.rotation.y += (THREE.MathUtils.clamp(helm, -1, 1) * 0.42 - m.rotation.y) * smooth;
    { const a = THREE.MathUtils.clamp(this.wheel.rotation.z, -0.7, 0.7), g = this.skipper.grips!, w = this.wheel.position; for (const i of [0, 1]) { const th = a + (i ? 0.22 : Math.PI - 0.22), x = Math.cos(th) * 0.19, y = Math.sin(th) * 0.19; g[i].set(w.x + x, w.y + y * Math.cos(0.5), w.z - y * Math.sin(0.5) + 0.02); } }
  }
}
