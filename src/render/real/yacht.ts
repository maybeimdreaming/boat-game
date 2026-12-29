// The player's boat: supports Solstice 41 ('yacht'), Skipjack 30 ('runabout'), Twinfin 44 ('catamaran'),
// and Ironclad 38 ('launch'). Bow toward -Z, starboard +X, waterline at y = 0.
import * as THREE from 'three';
import type { Glass } from '../dive.ts';
import { at, cyl } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { U } from './atmosphere.ts';
import { drawing } from '../level.ts';
import { teakTexture } from './textures.ts';
import { Fused, S, duskFall, glowSet, halos, yachtFinish } from './finish.ts';
import { Person } from './people.ts';
import { Artifact } from './artifact.ts';
import { SOCK_BOY } from '../../sim/look.ts';
import { boatById } from '../../sim/boats.ts';
import type { BoatId, BoatSpec } from '../../sim/boats.ts';
import type { BoatCosmetics, EnsignId } from '../../sim/upgrades.ts';
import type { Sim } from '../../sim/sim.ts';
import type { Pose } from '../view.ts';
import type { BuildOut, Palette, Shell } from './yacht-kit.ts';
import { drawHelm, mountHelm } from './yacht-helm.ts';
import { buildYacht } from './yacht-solstice.ts';
import { buildRunabout } from './yacht-skipjack.ts';
import { buildCatamaran } from './yacht-twinfin.ts';
import { buildLaunch } from './yacht-ironclad.ts';
import { addCamPod, addCleats, addHelmSeat, makeRadar, makeScreens, makeThrottles, makeWheel } from './yacht-kit.ts';
import { next, old } from '../look.ts';
import { buildSkipjack, wetHull } from './skipjack.ts';
import type { Skipjack } from './skipjack.ts';
import { Grounded, boatFinish } from './boatfinish.ts';
import { buildSkipjack30 } from './centreconsole.ts';
import { buildIronclad } from './ironclad.ts';
import { buildSolstice } from './solstice.ts';
import { buildTwinfin } from './twinfin.ts';
import type { Remodel } from './yacht-parts.ts';

const FM = new THREE.Matrix4(), FS = new THREE.Vector3();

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

/** The remodels (B-02a to c). The boats before them are there with `?look=old`. */
const NEW: Partial<Record<BoatId, (h: Shell, k: Fused, P: Palette, uber: THREE.Material) => Remodel>> = { yacht: buildSolstice, catamaran: buildTwinfin, launch: buildIronclad };
/** Still waiting for the owner's yes (B-02d). To approve her, move her into the table above. */
const WAITING: typeof NEW = { runabout: buildSkipjack30 };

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
  /** What a remodelled boat brings besides: engines that turn with the wheel, and lettering. */ private remodel: Remodel | null = null;
  private titleText = ''; private portText = 'PEPPERWOOD'; private ensign: EnsignId = 'stars';

  constructor(boatId: BoatId = 'yacht', cosmetics?: BoatCosmetics | null) {
    this.spec = boatById(boatId);
    this.hullColor = cosmetics?.hullColor ?? this.spec.hullColor;
    this.seats = BOAT_SEATS[this.spec.id];
    this.accent = new THREE.Color(cosmetics?.accentColor ?? this.spec.accentColor);

    const teakT = this.teakTex = teakTexture(drawing.level);
    const fresh = (!old() && NEW[this.spec.id]) || (next() && WAITING[this.spec.id]), uber = this.uber = fresh ? boatFinish(this.glow, teakT) : yachtFinish(this.glow, teakT);
    const k = fresh ? new Grounded() : new Fused();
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

    let out: BuildOut; const shell: Shell = { pane: this.pane, screen: this.screen, glassAt: null };
    if (fresh) out = this.remodel = fresh(shell, k, P, uber); else switch (this.spec.id) {
      case 'runabout': out = old() ? buildRunabout(shell, k, P, uber) : this.remodel = this.buildSkipjack(shell, k, P); break;
      case 'catamaran': out = buildCatamaran(shell, k, P, uber); break;
      case 'launch': out = buildLaunch(shell, k, P, uber); break;
      case 'yacht':
      default: out = buildYacht(shell, k, P, uber); break;
    }

    this.glassAt = shell.glassAt!; this.radar = out.radar;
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
    this.group.add(this.artifact.group, this.skipper.mesh, k.build(uber), out.wind, out.screens, this.radar, this.wheel, this.throttles, ...mountHelm(this.spec.id, out, this.glassAt));
    if (this.remodel) this.group.add(...this.remodel.motors, ...this.remodel.extra);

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
    document.fonts?.load("500 40px 'Inter Variable'").then(() => { this.paintName(); if (!this.disposed) this.remodel?.repaint(); }, () => {});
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
    this.group.add(this.cabin, halos(out.lamps)); this.group.userData.lamps = out.lamps;
  }

  /** The remodel (skipjack.ts), built with the same wheel, seats and fittings as the others. */
  private buildSkipjack(shell: Shell, k: Fused, P: Palette): Skipjack {
    const uber = wetHull(this.uber);
    return buildSkipjack(k, P, uber, {
      wheel: (p, at) => makeWheel(p, uber, at), throttles: (p, at, h) => makeThrottles(p, uber, at, h), radar: (p, at, span) => makeRadar(p, uber, at, span),
      screens: (...a) => makeScreens(shell, ...a), seat: (p, x, floor, z) => addHelmSeat(k, p, x, floor, z), cleats: (p, H, us) => addCleats(k, p, H, us), camera: (p, x, y, z, a) => addCamPod(k, p, x, y, z, a),
    }, this.pane);
  }

  /** Releases geometries, textures and materials owned by this craft. */
  dispose() {
    this.disposed = true;
    this.remodel?.discard();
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
  /** Redraws the screens at the helm, see yacht-helm.ts. */
  drawHelm(...a: Parameters<typeof drawHelm> extends [unknown, unknown, unknown, ...infer R] ? R : never) { drawHelm(this.helm, this.helmTex, this.spec.id, ...a); }
  /** night 0..1, engaged turns the light line blue, helm is the rudder, throttle is -0.6..1. */
  update(t: number, dt: number, night: number, accent: THREE.Color, helm: number, throttle = 0) {
    this.accent.lerp(accent, 1 - Math.exp(-dt * 9)); const br = 0.98 + 0.02 * Math.sin(t * 1.7), n = 0.25 + 0.75 * night, g = this.glow, a = this.accent; g[S.accent].set(a.r, a.g, a.b).multiplyScalar((0.75 + night * 1.9) * br); g[S.warm].set(1, 0.62, 0.30).multiplyScalar(0.25 + night * 2.2); g[S.red].set(1, 0.06, 0.03).multiplyScalar(0.6 + 6 * n); g[S.green].set(0.03, 1, 0.35).multiplyScalar(0.5 + 4 * n); g[S.white].setScalar(0.5 + 5 * night); this.screen.color.setScalar(1.7 - night * 0.7);
    duskFall(night, t); this.cabin.intensity = night * 7; this.radar.rotation.y -= dt * 2.4; const smooth = 1 - Math.exp(-dt * 6); this.wheel.rotation.z += (-helm * 1.6 - this.wheel.rotation.z) * smooth; this.throttles.rotation.x += (-THREE.MathUtils.clamp(throttle, -0.6, 1) * 0.65 - this.throttles.rotation.x) * smooth;
    if (this.remodel) for (const m of this.remodel.motors) m.rotation.y += (THREE.MathUtils.clamp(helm, -1, 1) * 0.42 - m.rotation.y) * smooth;
    { const a = THREE.MathUtils.clamp(this.wheel.rotation.z, -0.7, 0.7), g = this.skipper.grips!, w = this.wheel.position; for (const i of [0, 1]) { const th = a + (i ? 0.22 : Math.PI - 0.22), x = Math.cos(th) * 0.19, y = Math.sin(th) * 0.19; g[i].set(w.x + x, w.y + y * Math.cos(0.5), w.z - y * Math.sin(0.5) + 0.02); } }
  }
}
