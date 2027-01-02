// The realistic view: brings sky, sea, shore, vessels and the self-driving overlays together and films them.
import { still } from '../../ui/a11y.ts';
import { Riders } from './riders.ts';
import type { Rides } from '../../sim/rides.ts';
import { Moorings } from './moor.ts';
import { Bags } from '../bags.ts';
import { Person } from './people.ts';
import * as THREE from 'three';
import { clamp, wrap } from '../../sim/world.ts';
import type { Seg, World } from '../../sim/world.ts';
import type { BoatId } from '../../sim/boats.ts';
import type { BoatCosmetics } from '../../sim/upgrades.ts';
import { waveHeight } from '../../sim/physics.ts';
import { KN } from '../../sim/autopilot.ts';
import type { Look } from '../../sim/look.ts';
import { words } from '../lockmark.ts';
import type { Sim } from '../../sim/sim.ts';
import { ROOM_FLEET } from '../../sim/wire.ts';
import { label } from '../../sim/traffic.ts';
import type { Vessel } from '../../sim/traffic.ts';
import { facing, Sharpness } from '../view.ts';
import type { CamMode, PhotoCamParams, Pose, TowTarget, View } from '../view.ts';
import { Atmosphere, U, air } from './atmosphere.ts';
import { BridgeModel } from '../drawbridge.ts';
import type { BridgeSkin } from '../drawbridge.ts';
import { bridgeSkin } from './steelwork.ts';
import { Rain } from '../rain.ts';
import { Shade } from './shade.ts';
import { SunMaps, sunMaps } from './sunmaps.ts';
import { leafSheet } from './forest.ts';
import { REACH, RIDE } from '../hazards.ts';
import { isThing } from '../../sim/traffic.ts';
import { EARSHOT, HIS_LOOK, seat } from '../../sim/shipwrecked.ts';
import type { Seat } from '../../sim/shipwrecked.ts';
import { settle, sinking, under } from '../../sim/wreck.ts';
import { Floats } from '../flotsam.ts';
import { FAR, Land, boulderMaterial, pierMaterial, setLook, uLand } from './land.ts';
import { groundMaterial } from './ground.ts';
import { DEEP, Mist, mistiness } from './mist.ts';
import { next, old } from '../look.ts';
import { townGlow } from './nightglow.ts';
import { wallMaterial } from './shore.ts';
import { rideOf, wheelAt } from '../../sim/shore.ts';
import { roadRain } from './wetstreet.ts';
import { carMaterial, modelled, roadMaterial } from './streets.ts';
import { coachwork } from './coachwork.ts';
import { contacts } from './contact.ts';
import { crowdMaterial } from './crowd.ts';
import { lookFrom } from './inview.ts';
import { fleshAndCloth, readyPeople } from './passenger.ts';
import { treeMaterial } from './trees.ts';
import { facade } from './facade.ts';
import { batch } from '../terrain.ts';
export { unpackCity } from './land.ts';
import type { CityData } from './land.ts';
import type { City } from '../../sim/city.ts';
import { Ocean, setWaves } from './ocean.ts';
import { CoastalSurf } from './surf.ts';
import { updateWetSand } from './wetsand.ts';
import { LightSea } from './sealight.ts';
import type { Sea } from './sealight.ts';
import { flavoured } from './flavour.ts';
import { curve, goLean } from './lean.ts';
import { drawing, light, pixels } from '../level.ts';
import { sole } from '../spare.ts';
import { fixedScale, plain } from '../tuning.ts';
import type { Tuning } from '../tuning.ts';
import { D, Decals, Dots, Ribbon, beacon, turnSign, uOver } from './overlay.ts';
import { Post } from './post.ts';
import { EyeAdapt, applyGrade, gradeFor } from './grade.ts';
import { Mirror, mirrors } from './mirror.ts';
import { corners, dive, ease, inTheWay } from '../dive.ts';
import type { Shot } from '../dive.ts';
import { CASTAWAY_ID, realNavaid, realVessel, vesselWork } from './vessels.ts';
import { rehearse } from '../../sim/rollout.ts';
import { chores } from '../chores.ts';
import { Arrivals } from './arrivals.ts';
import { Wakes } from './wakes.ts';
import type { Hull } from './wakes.ts';
import { Drops, Splash } from './splash.ts';
import { Yacht } from './yacht.ts';
import { WheelSet } from '../wheels.ts';
import { glowSet, vesselFinish } from './finish.ts';
import * as beams from './beams.ts';
import { carsBy } from './carshade.ts';
import type { MateBoat } from '../../sim/mates.ts';
import { lamplit } from './lamps.ts';
import { DockLife, dockMaterial } from './docklife.ts';
import { MarinaStructures } from './marina3d.ts';
import { OtherBoats } from './otherboats.ts';
import { CoastalLife } from './wildlife.ts';
import { disposeBounce, loadBounce } from './bounce.ts';

export const MOBILE_SHARPNESS_FLOOR = 0.85;
export const DESKTOP_SHARPNESS_FLOOR = 0.75;

export interface Tag { id: string; x: number; y: number; title: string; sub: string; kind: 'track' | 'focus' | 'goal' | 'spot' }
/** Nobody, and how high another player's boat has to sit to be up on her wheels, in metres. */
const NOBODY: readonly MateBoat[] = [], DRY = 1.2;
const PATH = new THREE.Color(0x0a62f0), BLUE = new THREE.Color(0x1f6dff), WARM = new THREE.Color(0xffd9a8), GREY = new THREE.Color(0xaab6c4), AMBER = new THREE.Color(0xff9a1f), WHITE = new THREE.Color(0xffffff), RED = new THREE.Color(0xff2a14), BOW = new THREE.Color(0xffe9cc);

/** The parts that need no map data, so they can be built, and their shaders made ready, while it downloads. */
export class Prep {
  readonly scene = new THREE.Scene(); readonly atmo: Atmosphere; readonly yacht: Yacht; readonly post: Post | null; readonly wakes: Wakes | null; readonly lite = light(); readonly wn: 768 | 384; readonly r: THREE.WebGLRenderer;
  private cam = new THREE.PerspectiveCamera(60, 1, 0.5, 26_000); private target: THREE.WebGLRenderTarget | null = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType }); private aid = new Map<string, THREE.Group>(); private samples = new THREE.Group(); private sampleAids: THREE.Group[] = []; private warmed = false; private warming: Promise<void> | null = null;
  constructor(r: THREE.WebGLRenderer, hour: number, low: boolean, boatId: BoatId = 'yacht') {
    flavoured(r); if (this.lite) goLean(); this.r = r; r.debug.checkShaderErrors = import.meta.env?.DEV ?? false; /* asking for the log makes the page wait for each shader in turn */ r.shadowMap.enabled = !this.lite; r.shadowMap.type = THREE.PCFShadowMap; this.atmo = new Atmosphere(r, low); this.yacht = new Yacht(boatId); this.wn = low ? 384 : 768; this.wakes = this.lite ? null : new Wakes(r, this.wn); this.post = this.lite ? null : new Post(low ? (drawing.thrift === 2 ? 0 : 2) : 4, low ? 5 : 7, !low); if (!old() && this.post?.main.depthTexture && this.atmo.lumps) this.post.mist = new Mist(this.post.main.depthTexture, this.atmo.lumps);
    const s = this.atmo.sun; s.castShadow = !this.lite; s.shadow.mapSize.setScalar(low ? 1024 : 2048); const sc = s.shadow.camera; sc.left = sc.bottom = -11; sc.right = sc.top = 11; sc.near = 1; sc.far = 90; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.02; s.shadow.radius = 3;
    // One of everything that will be drawn, each in view of the camera.
    const wall = facade(uLand, low), cube = new THREE.BoxGeometry(1, 1, 1); cube.deleteAttribute('uv'); cube.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); const one = new THREE.InstancedMesh(cube, wall, 1), many = batch([new THREE.BoxGeometry(1, 1, 1).deleteAttribute('uv').setAttribute('aB', new THREE.BufferAttribute(new Float32Array(96), 4))], wall);
    const box = new THREE.BoxGeometry(1, 1, 1); for (const [n, k] of [['aL', 2], ['aE', 2], ['aR', 3], ['aS', 4], ['aA', 3], ['aM', 4], ['color', 3]] as const) box.setAttribute(n, new THREE.BufferAttribute(new Float32Array(24 * k), k)); const solid = (m: THREE.Material) => new THREE.Mesh(box, m), tree = (m: THREE.Material) => { const t = new THREE.InstancedMesh(box, m, 1); t.setColorAt(0, new THREE.Color()); return t; }, pier = batch([box.clone()], pierMaterial()), dlMat = dockMaterial(glowSet()), dlStatic = solid(dlMat), dlBatch = batch([box.clone()], dlMat); pier.castShadow = one.castShadow = dlStatic.castShadow = dlBatch.castShadow = true;
    this.samples.add(solid(wallMaterial()), solid(roadMaterial()), new THREE.InstancedMesh(box, modelled() ? coachwork() : carMaterial(), 1), new THREE.InstancedMesh(box, boulderMaterial(), 1), pier, batch([box.clone()], groundMaterial(uLand, low)), tree(treeMaterial(true, low)), tree(treeMaterial(false, low)), dlStatic, dlBatch);
    if (modelled()) { box.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(96), 4)); box.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(96), 4)); const who = new THREE.SkinnedMesh(box, fleshAndCloth()), bone = new THREE.Bone(); who.add(bone); who.bind(new THREE.Skeleton([bone])); who.castShadow = true; this.samples.add(who, new THREE.InstancedMesh(box, crowdMaterial(), 1)); for (const sun of [true, false]) { const c = contacts(1, [1, 1, 1], new THREE.InstancedBufferAttribute(new Float32Array(16), 16), sun); c.count = 1; this.samples.add(c); } }
    const a1 = this.aidOf('red', true), a2 = this.aidOf('white', false); this.sampleAids.push(a1, a2);
    this.samples.add(a1, a2, realVessel('sailboat', 11, 3.4, 1), one, many); this.scene.add(this.atmo.dome, s, s.target, this.atmo.hemi, this.yacht.group, this.samples); this.cam.layers.enable(FAR); this.cam.position.set(0, 9, 26); this.cam.lookAt(0, 0, 0); this.cam.updateMatrixWorld(); s.position.set(20, 40, 20);
    r.domElement.addEventListener('webglcontextrestored', this.renew); this.atmo.setHour(hour, true); this.atmo.update(0, 0, this.scene); this.post?.warm(r); if (this.wakes) void r.compileAsync(this.wakes['scene'], this.cam); void this.compile();
  }
  ocean: Sea | null = null;
  /** Builds the sea as soon as the map is in, so its shader, the largest, is ready before the land is. */
  sea(w: World): Sea { if (!this.ocean) { const low = this.wn === 384; this.ocean = this.lite ? new LightSea(w, this.r.capabilities.maxTextureSize) : new Ocean(w, { reflect: low ? 4 : 6, rings: low ? 110 : 190, seg: low ? 140 : 260, full: !low, maxTex: this.r.capabilities.maxTextureSize }); this.ocean.setHull(this.yacht.spec); this.scene.add(this.ocean.mesh); void this.compile(); } return this.ocean; }
  /** Makes the first draw with every shader so far, small and out of sight. Call it when the page is about to wait or work for a while: the graphics process needs that long. */
  async warm() {
    if (this.warmed) return;
    if (this.warming) return this.warming;
    this.warming = (async () => {
      await Promise.race([this.compile(), new Promise((ok) => setTimeout(ok, 6000))]);
      this.draw();
      this.warmed = true;
      this.scene.remove(this.samples);
      this.disposeSamples();
      this.target?.dispose();
      this.target = null;
    })();
    return this.warming;
  }
  private disposeSamples() {
    // Keep cached navaid geometry and shared vesselFinish/halo materials intact while freeing sample GPU buffers.
    for (const a of this.sampleAids) this.samples.remove(a);
    this.sampleAids.length = 0;
    const shared = vesselFinish(), people = fleshAndCloth();
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    this.samples.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        geos.add(o.geometry);
        const m = o.material;
        if (Array.isArray(m)) { for (const x of m) if (x !== shared) mats.add(x); }
        else if (m && m !== shared) mats.add(m);
        o.dispose();
      } else if (o instanceof THREE.BatchedMesh) {
        const m = o.material;
        if (Array.isArray(m)) { for (const x of m) if (x !== shared) mats.add(x); }
        else if (m && m !== shared) mats.add(m);
        o.dispose();
      } else if (o instanceof THREE.Mesh) {
        geos.add(o.geometry);
        const m = o.material;
        if (Array.isArray(m)) { for (const x of m) if (x !== shared) mats.add(x); }
        else if (m && m !== shared) mats.add(m);
      } else if (o instanceof THREE.Points) {
        geos.add(o.geometry);
      }
    });
    for (const g of geos) g.dispose();
    mats.delete(people); for (const m of mats) m.dispose();
    this.samples.clear();
  }
  /** Starts compiling everything in the scene; resolves when that is done. */
  compile(): Promise<unknown> { const r = this.r, was = r.getRenderTarget(); r.setRenderTarget(this.post ? this.target ?? this.post.main : null); if (this.lite) curve(r, 1); const p = r.compileAsync(this.scene, this.cam); if (this.lite) curve(r, null); r.setRenderTarget(was); return p; }
  /** Starts on the shaders of one thing that is about to join the scene. */
  one(o: THREE.Object3D) { const r = this.r, was = r.getRenderTarget(); r.setRenderTarget(this.post ? this.post.main : null); if (this.lite) curve(r, 1); r.compile(o, this.cam, this.scene); if (this.lite) curve(r, null); r.setRenderTarget(was); }
  /** Drivers finish a shader only when something is first drawn with it. This lets the graphics process do that while the page carries on. */
  private draw() { const r = this.r; this.touch(); if (!this.post) { r.setRenderTarget(null); r.setViewport(0, 0, 4, 4); curve(r, 1); r.render(this.scene, this.cam); curve(r, null); r.clear(); const s = r.getSize(new THREE.Vector2()); r.setViewport(0, 0, s.x, s.y); r.getContext().flush(); return; } this.post.resize(8, 8); r.setRenderTarget(this.post.main); /* the real target: its depth texture must be set up before anything reads it */ r.render(this.scene, this.cam); this.post.finish(r, this.cam, 1, 0, 0); r.setRenderTarget(null); r.getContext().flush(); }
  /** Reads every shader's inputs up front, so that drawing doesn't stop to ask. */
  touch() { for (const p of this.r.info.programs ?? []) { p.getUniforms(); p.getAttributes(); } }
  /** Resolves once the graphics card has caught up, or after a while regardless. */
  async settled(): Promise<void> { const gl = this.r.getContext() as WebGL2RenderingContext, f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; f && i < 400 && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await new Promise((ok) => setTimeout(ok, 8)); if (f) gl.deleteSync(f); }
  /** Buoys and beacons of one kind look the same, so they share geometry. */
  aidOf(kind: string, buoy: boolean): THREE.Group { const k = kind + buoy; let g = this.aid.get(k); if (!g) this.aid.set(k, (g = realNavaid(kind, buoy))); return g.clone(); }
  /** The browser can take the graphics card away and give it back empty. Shapes, textures and shaders go back up by themselves; what was drawn there and kept has to be drawn again. */
  private renew = () => { this.atmo.renew(); this.wakes?.renew(); if (this.ocean instanceof Ocean) this.ocean.renew(); };
  /** Leaves the canvas to whoever draws on it next. */
  dispose() { this.r.domElement.removeEventListener('webglcontextrestored', this.renew); }
  photo(t: THREE.Texture, low: boolean) { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = Math.min(low ? 4 : 16, this.r.capabilities.getMaxAnisotropy()); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; this.r.initTexture(sole(t)); }
}

export class RealView implements View {
  readonly cam = new THREE.PerspectiveCamera(48, 1, 0.8, 30_000); readonly scene: THREE.Scene; readonly atmo: Atmosphere; zoom = 1; tags: Tag[] = []; scale: number; spots: View['spots'] = []; pin: View['pin'] = null; show = { labels: true, sensing: true }; turn: { x: number; y: number; h: number; d: number } | null = null;
  private r: THREE.WebGLRenderer; private sim: Sim; private land: Land; private ocean: Sea; private wakes: Wakes | null; private wn: 768 | 384; private post: Post | null; private yacht: Yacht; private prep: Prep; private splash = new Splash(); private back = new THREE.Vector2(); private near = new Ribbon(190, 4, true); private far = new Ribbon(190, 3, false); private decals = new Decals(320); private spray = new Drops(2400); private lidar = new Dots(1400, true); private beam = beacon(); private sign = turnSign(); private glow = 0; private helmT = 0; private wasSp = 0; moor: Moorings; private dockLife: DockLife; private marinas: MarinaStructures; private coastal: CoastalLife; private towTarget: TowTarget | null = null; private bagMat: THREE.MeshStandardMaterial; private parcelMat: THREE.MeshStandardMaterial;
  /** The finer boats at marinas and of others in a room (B-02e). */ readonly others: OtherBoats | null = old() ? null : new OtherBoats();
  /** Has a boat that came into sight built, a bit with every picture. Until then she isn't there, which from that far off nobody sees. */
  /** Sends something new ahead to the graphics card. `done` is called once it can be drawn without a stop. */
  ahead(o: THREE.Object3D, done: () => void) { this.arrivals.add(o, done); }
  private launch(v: Vessel) { if (this.slips.has(v.id)) return; this.slips.add(v.id); chores.add(vesselWork(v.kind, v.len, v.beam, v.id), (g) => this.arrivals.add(g, () => { this.slips.delete(v.id); this.vessels.set(v.id, g); g.visible = false; this.scene.add(g); }), () => Math.hypot(v.x - this.sim.boat.x, v.y - this.sim.boat.y)); }
  private slips = new Set<number>(); private arrivals: Arrivals; private vessels = new Map<number, THREE.Group>(); private aids: { g: THREE.Group; x: number; y: number; b: boolean; c: number; per: number }[] = []; private flash: Dots; private spans: { x: number; y: number; make: (later?: boolean) => BridgeModel; m: BridgeModel | null; due?: boolean }[] = []; private rain = new Rain(); private surf: CoastalSurf | null = null; private eye = new EyeAdapt(); private shade: Shade | null; private sunMaps = sunMaps() ? new SunMaps(leafSheet) : null; private bolts = 0; private drops: number[][] = [];
  private mode: CamMode = 'chase'; private yaw = 0; private orbit = 2.3; private tilt = 0; private touch = -3.5; /* opens on a sweep round the boat */ private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private first = true; private clock = 0; private size: [number, number] = [1, 1]; private sharp: Sharpness; private pendingScale: number | null = null; private seen = 0; private tiny: THREE.Object3D[] = []; private lidarT = 0; private roll = 0; private blend = 1;
  private poseOff: [number, number] = [0, 0]; /** How far she is up on a raised pavement, in metres. */ private kerb = 0; private readonly looking = new THREE.Vector3();
  // What the boat's own screen shows, and the flight to it.
  private free: readonly [number, number, number, number] | null = null; private turned = 0.62; private lean2 = 0.27; /** How far up it has gone to look over the pier. */ private over = 0; private lastDt = 0; /** How far round towards the water it has gone, tied up at a pier. */ private side = 0; private near2 = 1; private deep = 0; private from: Shot | null = null; private unseen: THREE.Object3D[] = [];
  // Studio Photo Mode free camera + max-fidelity capture state.
  private photo = {
    active: false,
    target: new THREE.Vector3(),
    curTarget: new THREE.Vector3(),
    yaw: 0,
    pitch: 0.25,
    dist: 20,
    curYaw: 0,
    curPitch: 0.25,
    curDist: 20,
    fov: 48,
    roll: 0,
    initTarget: new THREE.Vector3(),
    initYaw: 0,
    initPitch: 0.25,
    initDist: 20,
    initFov: 48,
  };
  private capturing = false;
  private captureFrame = 0;
  private lastPose: Pose | null = null;
  private camFloor = 0;
  private lastCamBoatX = 0;
  private lastCamBoatY = 0;
  private hasCamBoat = false;
  // Reusable scratch objects to keep render() allocation-free
  private _to = new THREE.Vector3(); private _at = new THREE.Vector3(); private _e = new THREE.Vector3(); private _d = new THREE.Vector3(); private _mv = new THREE.Vector3();
  /** Other players who are up on their wheels near by. Things ashore give way to them too. */
  private ashore(x: number, y: number): readonly MateBoat[] { const l = this.sim.mates.list, on = (v: MateBoat) => !v.mate.lost && v.mate.z > DRY && Math.hypot(v.x - x, v.y - y) < 500; return l.some(on) ? l.filter(on) : NOBODY; }
  private foot = { x: 0, y: 0, h: 0, vx: 0, vy: 0, len: 0, beam: 0, on: false }; private _sRight = new THREE.Vector3(); private _sUp = new THREE.Vector3(); private _sPos = new THREE.Vector3();
  private _acc = new THREE.Color(); private _lidarC = new THREE.Color(); private _lidarS = new Set<Seg>();

  constructor(r: THREE.WebGLRenderer, sim: Sim, city: CityData, photo: THREE.Texture, low: boolean, prep: Prep, town: City | null = null) {
    chores.clear(); chores.add(rehearse(), () => {}, () => 1e9); this.r = r; this.prep = prep; this.scene = prep.scene; this.arrivals = new Arrivals(r, this.scene, (o) => prep.one(o)); this.atmo = prep.atmo; this.yacht = prep.yacht; this.sim = sim; const w = sim.world; this.low = low; this.scale = Math.min(devicePixelRatio, low ? 1.6 : 1.75); this.sharp = new Sharpness(low ? Math.min(devicePixelRatio, 2) : Math.max(1.4, Math.min(devicePixelRatio * 1.4, 2)), this.scale, low ? MOBILE_SHARPNESS_FLOOR : DESKTOP_SHARPNESS_FLOOR); this.sharp.relief = (last) => this.lighten(last); /* a fast machine draws more finely than the screen can show, which steadies edges and far windows */ this.cam.layers.enable(FAR); this.scene.matrixWorldAutoUpdate = false; /* done once a frame, below */
    if (sim.moored) this.orbit = Math.sign(facing(sim)) * 0.6; /* round from the bow, on the side of the water */
    this.his = seat(w); if (this.his && !sim.moored && Math.hypot(sim.boat.x - this.his.x, sim.boat.y - this.his.y) < EARSHOT) this.orbit = 0; /* straight at the man on the shore */
    { const g = townGlow(city); U.uTown.value.set(g.x, -g.y, g.r, g.k); } this.wn = prep.wn; this.wakes = prep.wakes; this.post = prep.post; this.ocean = prep.sea(w); this.ocean.setHull(this.yacht.spec); this.splash.setBoat(this.yacht.spec); setLook(w); this.land = new Land(w, city, photo, low, town); this.land.update(sim.boat.x, sim.boat.y, 5000, 900); this.shade = prep.lite ? null : new Shade(low);
    this.dockLife = new DockLife(w);
    void this.others?.load();
    void loadBounce(w.meta.id, w.halfX, w.halfY);
    this.marinas = new MarinaStructures(w, this.yacht.spec.id, 'real', this.others);
    this.coastal = new CoastalLife(w);
    this.floats = new Floats(() => air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'plain')); this.scene.add(this.floats.group);
    this.flash = new Dots(200, true); const fm = this.flash.pts.material as THREE.ShaderMaterial; fm.uniforms.uEx = uOver.uEx; fm.uniforms.uPx = this.flash.px; fm.blending = THREE.AdditiveBlending; fm.fragmentShader = 'varying vec4 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * 3.0, vC.a * exp(-r * r * 6.0)); }';
    this.bagMat = air(new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.32 }), 'plain');
    this.parcelMat = air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64 }), 'plain');
    this.moor = new Moorings(this.yacht.cleats, this.yacht.bow, w, this.yacht.socket); this.yacht.group.add(this.moor.anchor); this.riders = new Riders(this.yacht, (q, b) => this.moor.deck(q, b)); this.scene.add(this.riders.group); this.bags = new Bags(this.bagMat, this.yacht.group, this.yacht.spec.id, this.parcelMat); this.scene.add(this.bags.group);
    { const m = (color: number, roughness: number, metalness = 0) => air(new THREE.MeshStandardMaterial({ color, roughness, metalness }), 'plain'); if (sim.bridges.list.length) { const skin: BridgeSkin = !old() && !light() ? bridgeSkin() : { steel: m(0x5f7f8c, 0.5, 0.35), road: m(0x3a3d40, 0.95), stone: m(0x9b9a92, 0.9), glass: m(0x0d141a, 0.1, 0.3), stripe: m(0xe9e6da, 0.7) }; const b = sim.boat; this.spans = sim.bridges.list.map((q) => ({ x: q.d.a[0], y: q.d.a[1], make: (later = false) => new BridgeModel(q, skin, later), m: null })); const near = this.spans.reduce((a, q) => (Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? q : a)); near.m = near.make(); this.scene.add(near.m.group); /* the rest as she comes near them */ } }
    for (const a of w.meta.navaids) { const g = prep.aidOf(a.k, !!a.b); g.position.set(a.x, 0, -a.y); g.visible = false; this.aids.push({ g, x: a.x, y: a.y, b: !!a.b, c: a.k === 'red' ? 0 : a.k === 'green' ? 1 : a.k === 'yellow' ? 2 : 3, per: 2.5 + ((Math.abs(a.x) * 7) % 3) }); this.scene.add(g); }
    if (next() && !prep.lite && this.ocean instanceof Ocean) { this.surf = new CoastalSurf(this.ocean, this.wn === 768); this.scene.add(this.surf.mesh); this.ocean.hideInReflection(this.surf.mesh); }
    this.yacht.group.add(this.splash.mesh); this.scene.add(this.atmo.dome, this.atmo.sun, this.atmo.sun.target, this.atmo.hemi, this.land.group, this.dockLife.group, this.marinas.group, this.coastal.group, this.ocean.mesh, this.yacht.group, this.far.mesh, this.near.mesh, this.decals.mesh, this.spray.pts, this.lidar.pts, this.flash.pts, this.beam, this.sign, this.moor.group, this.rain.mesh);
    this.ocean.hideInReflection(this.atmo.dome, this.far.mesh, this.near.mesh, this.decals.mesh, this.lidar.pts, this.spray.pts, this.splash.mesh, this.beam, this.sign, this.rain.mesh, this.coastal.group); if (this.land.town) this.ocean.hideInReflection(this.land.town.group);
    const few = this.wn === 384;
    if (few && !prep.lite) this.ocean.hideInReflection(this.dockLife.group, this.marinas.group);
    r.domElement.addEventListener('webglcontextrestored', this.renew);
  }
  /** Set until the first picture after the graphics card came back empty, which draws all the shade in one go. */ private bare = false;
  private renew = () => { this.shade?.renew(); this.sunMaps?.renew(); this.land.relight(); this.bare = true; };
  /** Made the first time she needs them. */ private legs: WheelSet | null = null; /** How far the camera has been carried up with her. */ private lift = 0; /** How much of the way back from her the camera may go before a wall. */ private room = 1;
  private dust: Dots | null = null; private grit: number[][] = [];
  private rolling(dt: number) {
    this.dusty(dt);
    const W = this.sim.wheels; if (W.down <= 0) { if (this.legs) this.legs.group.visible = false; return; }
    if (this.legs?.id !== this.yacht.spec.id || this.legs.group.parent !== this.yacht.group) { this.legs?.dispose(); this.legs = new WheelSet(this.yacht.spec, (color, roughness, metalness) => air(new THREE.MeshStandardMaterial({ color, roughness, metalness }), 'plain'), !this.prep.lite); this.yacht.group.add(this.legs.group); }
    this.legs.update(W, dt);
  }
  /** Earth kicked up at `x`, `y`, `n` puffs of it. */
  private kick(x: number, y: number, z: number, n: number, up: number) { const b = this.sim.boat, g = this.grit; for (; n > 0 && g.length < 260; n--) g.push([x + (Math.random() - 0.5), z + 0.2, y + (Math.random() - 0.5), b.vx * 0.25 + (Math.random() - 0.5) * 2, up * (0.4 + Math.random()), b.vy * 0.25 + (Math.random() - 0.5) * 2, 0, 0.7 + Math.random() * 0.9, Math.random(), Math.random()]); }
  /** Dust behind the wheels on grass and sand, when it is dry. */
  private dusty(dt: number) {
    const s = this.sim, b = s.boat, W = s.wheels, g = this.grit, v = Math.hypot(b.vx, b.vy); if (!s.ashore && !g.length) { if (this.dust) this.dust.pts.visible = false; return; }
    if (!this.dust) { this.dust = new Dots(260, false, true); this.scene.add(this.dust.pts); this.ocean.hideInReflection(this.dust.pts); }
    if (s.ashore && !W.air && !W.paved && v > 2.5 && this.dryness > 0) { const sh = Math.sin(b.h), ch = Math.cos(b.h), low = b.heave - rideOf(this.yacht.spec); for (const [a, f] of wheelAt(this.yacht.spec).slice(2)) this.kick(b.x + sh * f + ch * a, b.y + ch * f - sh * a, low + b.pitch * f, Math.floor(Math.min(1, v / 14) * this.dryness * 34 * dt + Math.random()), 0.9); }
    const D = this.dust; D.begin(); for (let i = g.length - 1; i >= 0; i--) { const q = g[i]; q[6] += dt; if (q[6] > q[7]) { g[i] = g[g.length - 1]; g.pop(); continue; } const k = Math.exp(-dt * 1.6), a = q[6] / q[7]; q[0] += q[3] * dt; q[1] += q[4] * dt; q[2] += q[5] * dt; q[3] *= k; q[4] *= k; q[5] *= k; D.put(q[0], q[1], -q[2], 0.8 + a * 2.6, q[8], q[9], 0, 0.42 * (1 - a) * Math.min(1, a * 8 + 0.2)); } D.end();
  }
  /** 1 in dry weather, 0 once it rains. */ private dryness = 1;
  private cosmetics: BoatCosmetics | null = null;
  private customAccent: THREE.Color | null = null;
  /** Switches the active player vessel cleanly while preserving skipper appearance, moorings, cosmetics, and ocean cutout scale. */
  setBoat(id: BoatId, force = false) {
    this.marinas.setActiveBoat(id);
    if (!force && this.yacht.spec.id === id) return;
    const look = this.yacht.skipper.look;
    const prev = this.yacht;
    prev.group.remove(this.splash.mesh, this.moor.anchor);
    this.scene.remove(prev.group, this.moor.group, this.riders.group, this.bags.group);
    this.moor.dispose();
    this.riders.dispose();
    this.bags.dispose();
    prev.dispose();

    const next = new Yacht(id, this.cosmetics);
    this.yacht = next;
    this.dress(look);
    this.moor = new Moorings(next.cleats, next.bow, this.sim.world, next.socket);
    this.moor.setTowTarget(this.towTarget);
    this.riders = new Riders(next, (q, b) => this.moor.deck(q, b));
    this.bags = new Bags(this.bagMat, next.group, next.spec.id, this.parcelMat);
    next.group.add(this.moor.anchor, this.splash.mesh);
    this.scene.add(next.group, this.moor.group, this.riders.group, this.bags.group);
    this.ocean.setHull(next.spec);
    this.splash.setBoat(next.spec);
    if (this.posing) next.skipper.mesh.position.set(...next.platform);
  }
  /** Applies boatyard cosmetics live: repaints transom/ensign/accent in-place, or rebuilds the hull if gelcoat changed. */
  setCosmetics(c: BoatCosmetics | null) {
    this.cosmetics = c ? { ...c } : null;
    this.customAccent = c?.accentColor != null ? new THREE.Color(c.accentColor) : null;
    const wantHull = c?.hullColor ?? this.yacht.spec.hullColor;
    if (wantHull !== this.yacht.hullColor) this.setBoat(this.yacht.spec.id, true);
    else this.yacht.applyCosmetics(this.cosmetics);
  }
  /** Draws one hidden frame and resolves when it, and every shader it needs, is finished; or after a while regardless, so a slow driver can't hold up the start. */
  async ready(w: number, h: number): Promise<void> { await Promise.race([this.prep.compile(), new Promise((ok) => setTimeout(ok, 6000))]); this.prep.touch(); const b = this.sim.boat; if (w > 1 && h > 1) this.resize(w, h); this.render({ x: b.x, y: b.y, h: b.h, z: b.heave, pitch: b.pitch, roll: b.roll }, 0, 0, 0); this.first = true; await this.prep.settled(); }
  /** Until every shape that passengers are put together from has been made, a little for each frame. */ private crewless = true;
  setHour(h: number, instant = false) {
    this.atmo.setHour(h, instant || this.first);
    if (instant && this.photo.active) this.bare = true;
  }
  private shake = 0;
  setTowTarget(target: TowTarget | null) {
    this.towTarget = target;
    this.moor.setTowTarget(target);
  }
  /** Changes what the skipper looks like. */
  dress(l: Look) { this.yacht.skipper.dress(l); if (!this.posing) this.yacht.skipper.seat(...this.yacht.seats[0]); }
  artifact(found: boolean, now = false) { this.yacht.artifact.set(found, now); }
  jolt(x: number, y: number, k: number) { if (!still()) this.shake = Math.max(this.shake, k); this.post?.motion.pulse(k); if (this.sim.ashore) this.kick(x, y, this.sim.boat.heave - rideOf(this.yacht.spec), Math.floor(4 + k * 20), 1.6); else this.spatter(x, y, k); }
  /** Water thrown up at a spot. */
  spatter(x: number, y: number, k: number, vx = this.sim.boat.vx, vy = this.sim.boat.vy) {
    for (let n = Math.floor(30 + k * 330); n > 0 && this.drops.length < 2350; n--) { const a = Math.random() * 6.283, v = (0.6 + Math.random() * 3.4) * (0.4 + k), fine = Math.random() < 0.8; this.drops.push([x + Math.cos(a) * 0.5, 0.15, y + Math.sin(a) * 0.5, Math.cos(a) * v + vx * 0.5, (1.4 + Math.random() * 5.5) * (0.35 + k * 0.9), Math.sin(a) * v + vy * 0.5, 0, 0.6 + Math.random() * 0.9, Math.random(), Math.random(), fine ? 0.05 + Math.random() * 0.1 : 0.4 + Math.random() * 0.9]); }
  }
  /** Steam off another boat that is badly hurt, and air boiling up where she goes down. */
  private wrecked(v: Vessel, x: number, y: number, d: number, dt: number) {
    if (!dt || d > 260) return; const u = sinking(v), hurt = u ? 1 : 1 - v.body!.hull, n = (u ? 2.2 * (1 - u) : hurt > 0.45 ? hurt * 0.5 : 0) * dt * 60, s = Math.sin(v.h), c = Math.cos(v.h);
    for (let i = Math.floor(n + Math.random()); i > 0 && this.drops.length < 2000; i--) {
      const f = (Math.random() - 0.5) * v.len * (u ? 0.9 : 0.2) - (u ? 0 : v.len * 0.3), o = (Math.random() - 0.5) * v.beam * (u ? 0.9 : 0.5);
      this.drops.push([x + s * f + c * o, u ? 0.1 : 0.9, y + c * f - s * o, v.vx + (Math.random() - 0.5) * 0.6, u ? 0.8 + Math.random() * 2.2 : 6 + Math.random() * 3, v.vy + (Math.random() - 0.5) * 0.6, 0, u ? 0.5 + Math.random() * 0.5 : 1.3 + Math.random(), Math.random(), Math.random(), u && Math.random() < 0.6 ? 0.08 + Math.random() * 0.1 : 0.5 + Math.random() * 0.6]);
    }
  }
  /** Brings the skipper out onto the swim platform for a close look, `x`, `y` being how far off centre to stand as a share of the picture. */
  portrait(on: boolean, x = 0, y = 0) {
    const s = this.yacht.skipper, w = this.size[0], h = this.size[1]; if (on !== this.posing) { this.posing = on; this.orbit = on ? 0.35 : 0; this.tilt = 0; this.first = true; this.touch = on ? this.clock : this.clock - 9; /* so the slow sweep at a dock starts from where it should, not with a lurch a few seconds later */ } if (!on) { s.seat(...this.yacht.seats[0]); s.mesh.rotation.y = 0; this.updateCameraOffset(w, h); return; }
    this.poseOff[0] = x; this.poseOff[1] = y;
    s.mesh.position.set(...this.yacht.platform); this.cam.setViewOffset(w, h, -x * w, -y * h, w, h);
  }
  private floats: Floats; private posing = false; private riders: Riders; private bags: Bags; /** Somebody going home on another boat. */ private taken: Person | null = null;
  private custody(dt: number) { const raid = this.sim.police?.raid, g = raid?.prisoner ? this.vessels.get(raid.boarder.id) : undefined; if (!g) { this.taken?.dispose(); this.taken = null; return; } if (!this.taken) { this.taken = new Person(raid!.prisoner!); this.taken.mesh.position.set(0, 1.1, 2.3); this.taken.mesh.rotation.y = Math.PI; g.add(this.taken.mesh); } this.taken.update(dt); }
  /** The man by the wrecked cutter: head in his hands until she comes near, and then he looks up at her. */
  private stranded(dt: number) {
    const at = this.his; if (!at) return; const dx = this.sim.boat.x - at.x, dy = this.sim.boat.y - at.y, d = Math.hypot(dx, dy); if (d > 500) { if (this.him) this.him.mesh.visible = false; return; }
    if (!this.him) { this.him = new Person(HIS_LOOK); this.him.seat(at.x, at.h + 0.44, -at.y, -at.a); this.scene.add(this.him.mesh); } const k = this.him; k.mesh.visible = true; k.stance = d < EARSHOT ? 'sit' : 'slump';
    const turn = Math.atan2(dx, dy) - at.a, to = d < EARSHOT ? -THREE.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -1.1, 1.1) : 0; k.gaze += (to - k.gaze) * (1 - Math.exp(-dt * 3)); k.update(dt);
  }
  private him: Person | null = null; private his: Seat | null;
  /** Who is waiting, and who is aboard. */ rides: Rides | null = null;
  setCam(m: CamMode) { if (m === this.mode) return; this.mode = m; this.orbit = this.tilt = 0; this.zoom = 1; this.blend = 0; }
  private low = false;
  /** Sets how finely a phone may draw. Its work goes by the pixels it fills, and one that folds open has twice as many. */
  /** How long a picture lasts at best, in ms, when something holds it to a beat. */
  lasting(ms: number) { this.sharp.expect(ms); }
  /** What a phone that can't keep up gives away besides sharpness. First the shore's reflection and far-off trees and houses; then, if it still can't hold 60 frames a second, every other frame: an even 30 looks smoother than a wavering 45. */
  private lean = 0; pace: 60 | 30 = 60; /** Set once even the last of that was not enough, so that whoever built this view can build a lighter one. */ tired = false;
  private lighten(last: boolean): boolean {
    if (this.deep) return false; // the flight to the boat's own screen is no guide
    if (this.low && !this.lean) { this.lean = 1; if (this.tuning.water === 'auto') this.ocean.still = true; this.land.thin(); return true; }
    if (!last || this.seen < 300) return false;
    if (this.low && this.lean < 2) { this.lean = 2; this.pace = 30; this.sharp.halve(); return true; }
    this.tired = true; return false;
  }
  /** Gives back the graphics memory of everything here. The view can't be used afterwards. */
  dispose() { chores.clear(); this.arrivals.clear(); lookFrom();
    const seen = new Set<object>(), free = (o: unknown) => { if (o && typeof o === 'object' && 'dispose' in o && !seen.has(o)) { seen.add(o); (o as { dispose(): void }).dispose(); } };
    const strip = (m: THREE.Material) => { for (const v of Object.values(m)) if (v instanceof THREE.Texture) free(v); for (const u of Object.values((m as THREE.ShaderMaterial).uniforms ?? {})) if (u?.value instanceof THREE.Texture) free(u.value); free(m); };
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.geometry) return; free(m.geometry); for (const k of Array.isArray(m.material) ? m.material : [m.material]) if (k) strip(k); if (o instanceof THREE.InstancedMesh || o instanceof THREE.BatchedMesh) free(o); });
    // Pictures drawn along the way belong to the parts that draw them.
    const dig = (o: unknown, deep: number) => { if (!o || typeof o !== 'object' || seen.has(o)) return; if (o instanceof THREE.WebGLRenderTarget) return free(o); if (Array.isArray(o)) { for (const v of o) dig(v, deep); return; } if (deep && !(o instanceof THREE.Object3D) && !(o instanceof THREE.WebGLRenderer)) for (const v of Object.values(o)) dig(v, deep - 1); };
    for (const part of [this.sunMaps, this.post, this.wakes, this.shade, this.ocean, this.atmo]) if (part) { for (const v of Object.values(part)) dig(v, 1); }
    this.post?.taa.dispose(); this.surf?.dispose(); this.coastal.dispose(); this.others?.dispose(); disposeBounce(); this.wetMirror?.dispose(); this.land.unlit(); this.scene.environment = null; this.scene.clear(); this.prep.dispose(); this.r.domElement.removeEventListener('webglcontextrestored', this.renew);
  }
  private fit(w: number, h: number) { const P = pixels(), at = (millions: number) => Math.min(devicePixelRatio, P.ratio, Math.sqrt((millions * 1e6) / (w * h))), floor = at(P.least); if (!this.seen) this.sharp.bounds(at(P.start), floor); this.sharp.bounds(at(P.best), floor); this.scale = this.fixed() ?? this.sharp.scale; }
  private tuning: Tuning = plain(); private usual: { edges: number; shadows: number } | null = null; private fixed() { return fixedScale(this.tuning, devicePixelRatio, ...this.size); }
  /** Takes the player's graphics choices, on the spot. */
  tune(t: Tuning) {
    this.tuning = { ...t }; if (this.size[0] > 1) this.pendingScale = this.fixed() ?? this.sharp.scale; this.sharp.every(t.fps === '30' || (t.fps === 'auto' && this.pace === 30) ? 2 : 1); if (!this.post) return;
    const s = this.atmo.sun.shadow; this.usual ??= { edges: this.post.main.samples, shadows: s.mapSize.x }; this.post.smooth(t.edges === 'auto' ? this.usual.edges : Number(t.edges)); this.post.glow = t.glow !== 'off'; this.post.corners = t.corners !== 'off'; this.ocean.still = t.water === 'sky' || (t.water === 'auto' && this.lean > 0);
    s.intensity = t.shadows === 'off' ? 0 : 1; const n = Math.min(t.shadows === 'auto' || t.shadows === 'off' ? this.usual.shadows : Number(t.shadows), this.r.capabilities.maxTextureSize); if (s.mapSize.x !== n) { s.mapSize.setScalar(n); s.map?.dispose(); s.map = null; }
  }
  private updateCameraOffset(w: number, h: number) {
    if (w < 1 || h < 1) return;
    this.cam.aspect = w / h;
    if (this.photo.active) {
      this.cam.fov = this.photo.fov;
      this.cam.clearViewOffset();
      this.cam.updateProjectionMatrix();
      return;
    }
    this.cam.fov = this.free ? 34 : this.wideFov();
    if (this.free) { const [x, y, fw, fh] = this.free; this.cam.setViewOffset(w, h, (0.5 - x - fw / 2) * w, (0.5 - y - fh / 2) * h, w, h); }
    else if (this.posing) this.cam.setViewOffset(w, h, -this.poseOff[0] * w, -this.poseOff[1] * h, w, h);
    else this.cam.setViewOffset(w, h, 0, this.shift(), w, h);
  }
  /** Seconds of the sim in each second on screen. */ private quick = 1; /** How far the picture has widened with speed, 0 to 1. */ private rush = 0; /** Leaves the picture as it is at speed, for people who want less motion. */ calm = false;
  /** Opens the picture up as she gathers speed, which is most of what makes speed felt. */
  private widen(sp: number, dt: number) {
    const to = this.calm || this.sim.moored ? 0 : clamp((sp * Math.min(this.quick, 6) - 8) / 62, 0, 1); this.rush = this.first ? to : this.rush + (to - this.rush) * (1 - Math.exp(-dt * 2.2));
    if (this.free || this.posing || this.deep > 0) return; this.cam.fov = this.lens();
  }
  private lens() { return this.wideFov() + this.rush * (this.size[0] < this.size[1] ? 9 : this.mode === 'top' ? 5 : 14); }
  private wideFov() { return this.size[0] < this.size[1] ? 60 : 48; }
  /** Keeps the boat a little above the middle, clear of the controls along the bottom. */
  private shift() { const [w, h] = this.size; return w < h ? h * 0.08 : h < 520 ? h * 0.05 : Math.min(h * 0.03, 30); }
  resize(w: number, h: number) {
    if (w < 1 || h < 1) return;
    if (this.low && (w !== this.size[0] || h !== this.size[1])) this.fit(w, h);
    this.size = [w, h];
    const W = Math.max(1, Math.floor(w * this.scale)), H = Math.max(1, Math.floor(h * this.scale));
    const el = this.r.domElement;
    if (el.width !== W || el.height !== H || Math.abs(this.r.getPixelRatio() - this.scale) > 1e-4) {
      this.r.setPixelRatio(this.scale);
      this.r.setSize(w, h, false);
    }
    this.post?.resize(W, H);
    this.ocean.resize(W * (this.wn === 384 ? 0.36 : 0.5), H * (this.wn === 384 ? 0.36 : 0.5));
    this.updateCameraOffset(w, h);
    this.r.shadowMap.needsUpdate = true;
  }
  drag(dx: number, dy: number) { if (this.free) { this.turned = wrap(this.turned - dx * 0.006); this.lean2 = clamp(this.lean2 + dy * 0.004, 0.06, 1.35); return; } this.orbit = wrap(this.orbit - dx * 0.005); this.tilt = clamp(this.tilt + dy * 0.004, -0.25, 1.15); this.touch = this.clock; }

  private camera(p: Pose, dt: number) {
    const { sim } = this, b = sim.boat, sp = Math.hypot(b.vx, b.vy), ap = sim.ap, idle = this.clock - this.touch > 6, k = 1 - Math.exp(-dt * 0.9); if (idle && this.mode !== 'orbit' && !this.posing) { this.orbit *= 1 - k; this.tilt *= 1 - k; }
    this.widen(sp, dt);
    const dockCam = ap.phase === 'align' || ap.phase === 'dock', close = dockCam || ['align', 'dock', 'undock', 'anchor-approach', 'anchor-set'].includes(ap.phase); this.yaw = this.first ? p.h : this.yaw + wrap(p.h - this.yaw) * (1 - Math.exp(-dt * 1.7 * Math.sqrt(Math.max(1, this.quick))));
    const to = this._to, at = this._at, z = this.zoom, tied = !!sim.moored && this.mode === 'chase' && !this.posing; { const f = tied ? facing(sim) : 0, want = f + Math.sign(f) * 0.32; /* nearly square on, between a marina's posts */ this.side = this.first ? want : this.side + (want - this.side) * (1 - Math.exp(-dt * 1.1)); }
    const setPolar = (out: THREE.Vector3, a: number, d: number, h: number) => out.set(p.x + Math.sin(a) * d, h, -(p.y + Math.cos(a) * d));
    let rate = 2.4, roll = 0;
    if (this.posing) { const o = this.yacht.group, [px, py, pz] = this.yacht.platform, d = (this.size[0] < this.size[1] ? 4.5 : 3.5) * clamp(z, 0.45, 1.3); o.updateMatrixWorld(); to.set(px, py + 1.30 + this.tilt, pz + d).applyMatrix4(o.matrixWorld); at.set(px, py + 0.96 + (1 - Math.min(1, z)) * 0.75, pz).applyMatrix4(o.matrixWorld); this.yacht.skipper.mesh.rotation.y = Math.PI + this.orbit; rate = 0; }
    else if (this.mode === 'helm') { const o = this.yacht.group, [ex, ey, ez] = this.yacht.helmEye; to.copy(this._e.set(ex, ey, ez)).applyMatrix4(o.matrixWorld); const a = p.h + this.orbit; this._d.set(Math.sin(a), -0.13 - this.tilt * 0.6 + p.pitch * 0.45, -Math.cos(a)); at.copy(to).addScaledVector(this._d, 30); rate = 0; roll = -p.roll * 0.55; }
    else if (this.mode === 'top') { const a = this.yaw + this.orbit; setPolar(to, a, -26 * z, 88 * z * (1 - this.tilt * 0.3)); setPolar(at, a, 16 * z, 0); }
    else { if (this.mode === 'orbit') this.orbit = wrap(this.orbit + dt * 0.055); const orb = this.mode === 'orbit', m = this.sim.moored, a = orb && m && idle ? Math.atan2(m.ox, m.oy) + Math.PI + Math.sin(this.clock * 0.06 + 0.6) * 1.05 : this.yaw + this.side + this.orbit, R = (orb ? 27 + 5 * Math.sin(this.clock * 0.07) : tied ? 19 : dockCam ? 13 : close ? 23 : 21.5 + sp * 0.42 * (1 - 0.7 * this.rush)) * z, H = (orb ? 5.6 + 2.8 * Math.sin(this.clock * 0.11) : tied ? 5.2 /* low enough to see in under a marina's roof */ : dockCam ? 38 : close ? 15 : 7.2 + sp * 0.12 - 3 * this.rush) * Math.pow(z, 0.9) * (1 + this.tilt * 2.6), F = (orb || tied ? 0 : dockCam ? 1.5 : close ? 3 : 15 + sp * 1.2) * Math.max(0, Math.cos(this.orbit)); setPolar(to, a, -R * Math.cos(clamp(this.tilt, 0, 1.3)), Math.max(1.6, H)); setPolar(at, a, F, orb || tied ? 2.2 : 2.6); const q = sim.ap.goal?.mode === 'dock' && (ap.phase === 'align' || ap.phase === 'dock') ? sim.ap.goal.berth : null; if (q && !orb) { const kx = (q.x - p.x) * 0.42, ky = (q.y - p.y) * 0.42; at.x += kx; at.z -= ky; to.x += kx; to.z -= ky; } }
    { const up = sim.perch(p.z); this.lift = this.first ? up : this.lift + (up - this.lift) * (1 - Math.exp(-dt * 7)); if (this.mode !== 'helm' && !this.posing) { to.y += this.lift; at.y += this.lift; } }
    if (this.mode !== 'helm' && !this.posing) {
      const g = sim.world.height(to.x, -to.z);
      const floorTarget = (g > 0 ? g + 3 : 0) + 1.6 + waveHeight(to.x, -to.z, sim.swell, sim.env().sea * sim.world.shelter(to.x, -to.z));
      const fRate = floorTarget > this.camFloor ? 12 : 3.5;
      this.camFloor = this.first ? floorTarget : this.camFloor + (floorTarget - this.camFloor) * (1 - Math.exp(-dt * fRate));
      to.y = Math.max(to.y, this.camFloor);
    }
    if (this.first || rate === 0) {
      this.pos.copy(to);
      this.look.copy(at);
    } else {
      this.blend = Math.min(1, this.blend + dt * 0.7);
      const q = 1 - Math.exp(-dt * rate * (0.35 + this.blend * 3));
      const dx = this.hasCamBoat ? p.x - this.lastCamBoatX : 0;
      const dy = this.hasCamBoat ? p.y - this.lastCamBoatY : 0;
      if (dx * dx + dy * dy <= 900) {
        this._mv.set(dx, 0, -dy);
        this.pos.add(this._mv);
        this.look.add(this._mv);
      }
      this.pos.lerp(to, q);
      this.look.lerp(at, q);
    }
    this.lastCamBoatX = p.x;
    this.lastCamBoatY = p.y;
    this.hasCamBoat = true;
    const inside = this.mode === 'helm' && !this.posing; this.cam.near = inside ? 0.12 : this.posing ? 0.3 : 0.8; this.yacht.pane.opacity = inside ? 0.05 : 0.62; this.yacht.pane.envMapIntensity = inside ? 0.1 : 1.7; this.roll += (roll - this.roll) * (1 - Math.exp(-dt * 5)); this.cam.position.copy(this.pos); this.indoors(p, dt); this.cam.up.set(0, 1, 0); this.cam.lookAt(this.look); this.cam.rotateZ(this.roll); if (this.shake > 0.01) { this.shake *= Math.exp(-dt * 4.5); const s = this.shake, c = this.clock; this.cam.position.x += Math.sin(c * 61) * s * 0.42; this.cam.position.y = Math.max(0.6, this.cam.position.y + Math.sin(c * 73 + 1) * s * 0.34); this.cam.rotateZ(Math.sin(c * 47) * s * 0.022); }
    if (this.free) this.circle(p); else if (this.deep > 0) this.fly(p); U.uSee.value.set(p.x, p.z + 1.5, -p.y, this.sim.lifted && !inside && !this.posing ? 5 : 0); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  /** Keeps buildings from coming between the camera and the boat in town: it comes in closer, and goes back out slowly. */
  private indoors(p: Pose, dt: number) {
    const land = this.sim.coast ?? this.sim.jump.land, c = this.cam.position, z = p.z + 2.5; if (!land || !this.sim.lifted || this.mode === 'helm' || this.posing) { this.room = 1; return; }
    const k = Math.max(0.16, land.sight(p.x, p.y, z, c.x, -c.z, c.y));
    const roomRate = k < this.room ? 18 : 2.4;
    this.room = this.first ? k : this.room + (k - this.room) * (1 - Math.exp(-dt * roomRate));
    if (this.room > 0.995) return;
    c.set(p.x + (c.x - p.x) * this.room, z + (c.y - z) * this.room + (1 - this.room) * 2.2, -p.y + (c.z + p.y) * this.room);
  }
  /** The camera for the boat's own screen: round and round her, as far off as it takes to fit her in the free part of the picture. */
  private circle(p: Pose) {
    const c = this.cam, [, , fw, fh] = this.free!, L = this.yacht.spec.length, t = Math.tan((c.fov * Math.PI) / 360), R = Math.max((L * 1.45) / (2 * t * c.aspect * fw), (L * 0.95) / (2 * t * fh)) * this.zoom, a = p.h + Math.PI + this.turned, m = this.sim.moored, k = this.first ? 1 : 1 - Math.exp(-this.lastDt * 9); this.over += ((m ? 0.95 * ease(-0.15, 0.6, -(Math.sin(a) * m.ox + Math.cos(a) * m.oy) / (Math.hypot(m.ox, m.oy) || 1)) : 0) - this.over) * k; const e = Math.max(this.lean2, this.over); /* from the pier's side it looks down over the pier */ c.near = 0.5; this.yacht.pane.opacity = 0.62; this.yacht.pane.envMapIntensity = 1.7;
    const x = p.x + Math.sin(a) * Math.cos(e) * R, y = p.y + Math.cos(a) * Math.cos(e) * R, w = this.sim.world, up = this.sim.lifted ? Math.max(0, p.z) : 0, over = Math.max(w.height(x, y), 0) + 2 + 2.6 * ease(8, 2, w.structDist(x, y, 10)); // never in the ground or a pier
    c.position.set(x, Math.max(up + 1.2 + Math.sin(e) * R, over), -y); if (up) this.indoors(p, this.lastDt); c.up.set(0, 1, 0); c.lookAt(p.x, (up || p.z * 0.5) + 1.1, -p.y);
  }
  /** The camera on its way in or out. The boat carries the path along with her. */
  private fly(p: Pose) {
    const c = this.cam, o = this.yacht.group, inv = this._inv.copy(o.matrixWorld).invert(), a = this._e.copy(c.position).applyMatrix4(inv), l = this._d.set(0, 0, -1).applyQuaternion(c.quaternion).multiplyScalar(14).add(c.position).applyMatrix4(inv), was = this.lens();
    this.from = { at: [a.x, a.y, a.z], look: [l.x, l.y, l.z], fov: was }; const s = dive(this.yacht.spec.id, this.yacht.glassAt, c.aspect, this.from, this.deep), up = this._mv.set(0, 1, 0).applyQuaternion(o.quaternion), k = ease(0.5, 0.9, this.deep);
    c.position.set(...s.at).applyMatrix4(o.matrixWorld); c.up.set(up.x * k, 1 + (up.y - 1) * k, up.z * k).normalize(); c.lookAt(this._d.set(...s.look).applyMatrix4(o.matrixWorld)); c.fov = s.fov; c.near = this.deep > 0.35 || this.mode === 'helm' ? 0.05 : 0.8; if (this.deep > 0.45) { this.yacht.pane.opacity = 0.05; this.yacht.pane.envMapIntensity = 0.1; }
    const shift = this.shift() * (1 - ease(0, 0.6, this.deep)); c.setViewOffset(this.size[0], this.size[1], 0, shift, this.size[0], this.size[1]);
  }
  private _inv = new THREE.Matrix4();
  dive(u: number) { if (u === this.deep) return; if (!this.deep) this.helmT = 0; this.deep = u; if (!u) this.updateCameraOffset(...this.size); }
  survey(free: readonly [number, number, number, number] | null) { if (free && !this.free) this.turned = facing(this.sim); if (!!free !== !!this.free) this.near2 = [this.zoom, (this.zoom = this.near2)][0]; this.free = free; this.updateCameraOffset(...this.size); }
  glass() { const g = this.yacht.glassAt, q = corners(g).map((c) => this.onBoard(...c)); return q.every(Boolean) ? { q: q as [number, number][], g } : null; }
  onBoard(x: number, y: number, z: number): [number, number] | null { const v = this.v.set(x, y, z).applyMatrix4(this.yacht.group.matrixWorld).applyMatrix4(this.cam.matrixWorldInverse); if (v.z > -this.cam.near) return null; v.applyMatrix4(this.cam.projectionMatrix); return [((v.x + 1) / 2) * this.size[0], ((1 - v.y) / 2) * this.size[1]]; }
  /** For the all-round view: takes away the driver's signs, and whatever stands between you and the boat. Returns what it hid, to be shown again. */
  private clearView(): THREE.Object3D[] {
    const off = this.unseen, c = this.cam.position, b = this.yacht.group.position, L = this.yacht.spec.length; off.length = 0;
    const hide = (o: THREE.Object3D) => { if (o.visible) { o.visible = false; off.push(o); } }; hide(this.beam); hide(this.sign);
    for (const v of this.sim.traffic.list) { const g = this.vessels.get(v.id); if (g?.visible && inTheWay(c, b, L, g.position, v.len, v.kind === 'ship' ? 40 : v.kind === 'sailboat' ? v.len * 1.3 : v.len * 0.4)) hide(g); }
    for (const g of this.marinas.nearby(b.x, -b.z, 90)) if (inTheWay(c, b, L, g.group.position, g.spec.length, g.spec.airDraft)) hide(g.group);
    return off;
  }

  setPhotoMode(on: boolean) {
    if (on === this.photo.active) return;
    this.photo.active = on;
    if (on) {
      // Seamless handoff from exact current camera position & orientation — zero jump.
      this.cam.updateMatrixWorld();
      const pos = this._to.copy(this.cam.position);
      const fwd = this.cam.getWorldDirection(this._d).normalize();
      const b = this.sim.boat;
      const boatY = (this.sim.lifted ? Math.max(0, b.heave) : b.heave * 0.4) + 1.8;
      const toBoat = this._at.set(b.x - pos.x, boatY - pos.y, -b.y - pos.z);
      const proj = toBoat.dot(fwd);
      const dist = proj >= 3 && proj <= 120 ? proj : clamp(toBoat.length(), 6, 26);
      const target = this.photo.target.copy(pos).addScaledVector(fwd, dist);
      // Spherical offset from target to camera: dir = (pos - target) / dist = -fwd
      const dirX = -fwd.x, dirY = -fwd.y, dirZ = -fwd.z;
      const pitch = Math.asin(clamp(dirY, -0.985, 0.985));
      const yaw = Math.atan2(dirX, dirZ);
      const fov = clamp(Math.round(this.cam.fov), 22, 85);

      this.photo.curTarget.copy(target);
      this.photo.yaw = this.photo.curYaw = yaw;
      this.photo.pitch = this.photo.curPitch = pitch;
      this.photo.dist = this.photo.curDist = dist;
      this.photo.fov = this.photo.initFov = fov;
      this.photo.roll = 0;

      this.photo.initTarget.copy(target);
      this.photo.initYaw = yaw;
      this.photo.initPitch = pitch;
      this.photo.initDist = dist;

      this.yacht.pane.opacity = 0.62;
      this.yacht.pane.envMapIntensity = 1.7;
      this.cam.near = 0.35;
      this.updateCameraOffset(this.size[0], this.size[1]);
      this.photoCamera(0);
    } else {
      this.first = true;
      this.updateCameraOffset(this.size[0], this.size[1]);
    }
  }

  movePhoto(dx: number, dy: number, dz: number, dyaw = 0, dpitch = 0, mode: 'orbit' | 'pan' | 'freelook' = 'orbit') {
    if (!this.photo.active) return;
    const ph = this.photo;
    const cPitch = Math.cos(ph.pitch), sPitch = Math.sin(ph.pitch);
    const sYaw = Math.sin(ph.yaw), cYaw = Math.cos(ph.yaw);

    if (mode === 'freelook' && (dyaw !== 0 || dpitch !== 0)) {
      // Rotate camera around its own eye position rather than orbiting the target.
      const eyeX = ph.target.x + sYaw * cPitch * ph.dist;
      const eyeY = ph.target.y + sPitch * ph.dist;
      const eyeZ = ph.target.z + cYaw * cPitch * ph.dist;
      ph.yaw = wrap(ph.yaw + dyaw);
      ph.pitch = clamp(ph.pitch + dpitch, -1.35, 1.48);
      const ncP = Math.cos(ph.pitch), nsP = Math.sin(ph.pitch);
      const nsY = Math.sin(ph.yaw), ncY = Math.cos(ph.yaw);
      ph.target.set(
        eyeX - nsY * ncP * ph.dist,
        eyeY - nsP * ph.dist,
        eyeZ - ncY * ncP * ph.dist,
      );
    } else {
      if (dyaw !== 0) ph.yaw = wrap(ph.yaw + dyaw);
      if (dpitch !== 0) ph.pitch = clamp(ph.pitch + dpitch, -1.35, 1.48);
    }

    if (dx !== 0 || dy !== 0 || dz !== 0) {
      const sy = Math.sin(ph.yaw), cy = Math.cos(ph.yaw);
      // Camera-local horizontal right & forward vectors
      const rx = cy, rz = -sy;
      const fx = -sy, fz = -cy;
      if (mode === 'pan') {
        // Screen-plane truck (right) + pedestal (camera-local up)
        const sp = Math.sin(ph.pitch), cp = Math.cos(ph.pitch);
        const ux = fx * sp, uy = cp, uz = fz * sp;
        ph.target.x += rx * dx + ux * dy + fx * dz;
        ph.target.y += uy * dy;
        ph.target.z += rz * dx + uz * dy + fz * dz;
      } else {
        // Horizontal WASD + world-altitude Q/E
        ph.target.x += rx * dx + fx * dz;
        ph.target.y += dy;
        ph.target.z += rz * dx + fz * dz;
      }
    }

    this.clampPhotoTarget();
  }

  zoomPhoto(delta: number) {
    if (!this.photo.active || !Number.isFinite(delta)) return;
    this.photo.dist = clamp(this.photo.dist * Math.exp(delta), 3, 120);
    this.clampPhotoTarget();
  }

  setPhotoParams(p: { fov?: number; roll?: number; hour?: number }) {
    if (p.fov !== undefined && Number.isFinite(p.fov)) {
      this.photo.fov = clamp(p.fov, 22, 85);
      if (this.photo.active) {
        this.cam.fov = this.photo.fov;
        this.cam.updateProjectionMatrix();
      }
    }
    if (p.roll !== undefined && Number.isFinite(p.roll)) {
      this.photo.roll = clamp(p.roll, -25, 25);
    }
    if (p.hour !== undefined && Number.isFinite(p.hour)) {
      this.setHour(((p.hour % 24) + 24) % 24, true);
    }
  }

  resetPhotoCam() {
    if (!this.photo.active) return;
    const ph = this.photo;
    ph.target.copy(ph.initTarget);
    ph.yaw = ph.initYaw;
    ph.pitch = ph.initPitch;
    ph.dist = ph.initDist;
    ph.fov = ph.initFov;
    ph.roll = 0;
    this.cam.fov = ph.fov;
    this.cam.updateProjectionMatrix();
  }

  getPhotoParams(): PhotoCamParams {
    return { fov: this.photo.fov, roll: this.photo.roll, dist: this.photo.curDist };
  }

  /** Keeps Photo Mode focus & camera safely within 160 m of the boat and above water/terrain. */
  private clampPhotoTarget() {
    const ph = this.photo, b = this.sim.boat, w = this.sim.world;
    const bx = b.x, bz = -b.y;
    // Clamp focus within 160 m horizontally of the boat
    const tdx = ph.target.x - bx, tdz = ph.target.z - bz;
    const tDist = Math.hypot(tdx, tdz);
    if (tDist > 160) {
      const s = 160 / tDist;
      ph.target.x = bx + tdx * s;
      ph.target.z = bz + tdz * s;
    }
    const cP = Math.cos(ph.pitch), sP = Math.sin(ph.pitch);
    const ox = Math.sin(ph.yaw) * cP * ph.dist;
    const oy = sP * ph.dist;
    const oz = Math.cos(ph.yaw) * cP * ph.dist;
    let cx = ph.target.x + ox, cy = ph.target.y + oy, cz = ph.target.z + oz;

    // Ensure camera eye stays within 160 m horizontally of boat so streamed city/trees remain at full LOD
    const cdx = cx - bx, cdz = cz - bz;
    const cDist = Math.hypot(cdx, cdz);
    if (cDist > 160) {
      const s = 160 / cDist;
      const ncx = bx + cdx * s, ncz = bz + cdz * s;
      ph.target.x += ncx - cx;
      ph.target.z += ncz - cz;
      cx = ncx; cz = ncz;
    }
    const terr = w.height(cx, -cz);
    const sea = waveHeight(cx, -cz, this.sim.swell, this.sim.env().sea * w.shelter(cx, -cz));
    const minY = Math.max(terr + 0.5, Math.max(0, sea) + 0.45);
    const maxY = Math.max(145, terr + 125);
    if (cy < minY) ph.target.y += minY - cy;
    else if (cy > maxY) ph.target.y -= cy - maxY;
  }

  private photoCamera(dt: number) {
    const ph = this.photo, b = this.sim.boat, w = this.sim.world;
    const snap = dt <= 0 || this.capturing;
    const k = snap ? 1 : 1 - Math.exp(-dt * 14);
    ph.curTarget.lerp(ph.target, k);
    ph.curYaw = wrap(ph.curYaw + wrap(ph.yaw - ph.curYaw) * k);
    ph.curPitch += (ph.pitch - ph.curPitch) * k;
    ph.curDist += (ph.dist - ph.curDist) * k;

    const cP = Math.cos(ph.curPitch), sP = Math.sin(ph.curPitch);
    const cx = ph.curTarget.x + Math.sin(ph.curYaw) * cP * ph.curDist;
    let cy = ph.curTarget.y + sP * ph.curDist;
    const cz = ph.curTarget.z + Math.cos(ph.curYaw) * cP * ph.curDist;

    const terr = w.height(cx, -cz);
    const sea = waveHeight(cx, -cz, this.sim.swell, this.sim.env().sea * w.shelter(cx, -cz));
    const minY = Math.max(terr + 0.5, Math.max(0, sea) + 0.45);
    if (cy < minY) cy = minY;

    this.pos.set(cx, cy, cz);
    this.look.copy(ph.curTarget);
    this.cam.near = 0.35;
    this.cam.fov = ph.fov;
    this.cam.position.copy(this.pos);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.look);
    if (Math.abs(ph.roll) > 1e-4) this.cam.rotateZ((ph.roll * Math.PI) / 180);
    U.uSee.value.set(b.x, b.heave + 1.5, -b.y, 0);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
  }

  /** Renders a maximum-visual-fidelity supersampled screenshot (4 settled TAA frames) and returns a lossless PNG data URL. */
  capturePhoto(): string | null {
    const b = this.sim.boat;
    const pose: Pose = this.lastPose ?? { x: b.x, y: b.y, h: b.h, z: b.heave, pitch: b.pitch, roll: b.roll };
    const r = this.r, post = this.post, shadow = this.atmo.sun.shadow;
    const prevScale = this.scale;
    const prevSize: [number, number] = [this.size[0], this.size[1]];
    const prevTuning: Tuning = { ...this.tuning };
    const prevPendingScale = this.pendingScale;
    const prevPixelRatio = r.getPixelRatio();
    const prevGlow = post?.glow ?? true;
    const prevCorners = post?.corners ?? true;
    const prevSamples = post?.main.samples ?? 0;
    const prevOceanStill = this.ocean.still;
    const prevOceanEvery = this.ocean.every;
    const prevShadowEnabled = r.shadowMap.enabled;
    const prevShadowIntensity = shadow.intensity;
    const prevShadowMapSize = shadow.mapSize.x;

    const cssW = Math.max(1, prevSize[0]), cssH = Math.max(1, prevSize[1]);
    const aspect = cssW / cssH;
    const maxTex = r.capabilities.maxTextureSize || 2048;
    const capW = Math.min(2560, maxTex);
    const capH = Math.min(1440, maxTex);
    let targetW = Math.max(cssW * 2, Math.min(capW, Math.round(capH * aspect)));
    let targetH = Math.round(targetW / aspect);
    if (targetW > capW) { targetW = capW; targetH = Math.max(2, Math.round(targetW / aspect)); }
    if (targetH > capH) { targetH = capH; targetW = Math.max(2, Math.round(targetH * aspect)); }
    targetW = Math.max(2, Math.round(targetW));
    targetH = Math.max(2, Math.round(targetH));

    this.capturing = true;
    this.pendingScale = null;
    try {
      // Elevate post-processing, ocean reflections, MSAA, and shadows to maximum visual fidelity.
      if (post) {
        post.glow = true;
        post.corners = true;
        const maxSamples = Math.min(4, r.capabilities.maxSamples || 0);
        if (maxSamples > 0) post.smooth(maxSamples);
      }
      this.ocean.still = false;
      this.ocean.every = 1;
      shadow.intensity = 1;
      const wantShadow = Math.min(2048, maxTex);
      if (shadow.mapSize.x !== wantShadow) {
        shadow.mapSize.setScalar(wantShadow);
        shadow.map?.dispose();
        shadow.map = null;
      }
      r.shadowMap.enabled = !this.prep.lite;
      r.shadowMap.needsUpdate = true;

      // Resize renderer, post targets, and planar water reflection to supersampled capture resolution.
      r.setPixelRatio(1);
      r.setSize(targetW, targetH, false);
      this.scale = targetW / cssW;
      post?.resize(targetW, targetH);
      this.ocean.resize(Math.min(targetW, 1280), Math.min(targetH, 720));
      this.cam.aspect = targetW / targetH;
      this.cam.updateProjectionMatrix();

      // Snap damped photo camera so all 4 TAA frames share the exact same world pose.
      if (this.photo.active) {
        this.photo.curTarget.copy(this.photo.target);
        this.photo.curYaw = this.photo.yaw;
        this.photo.curPitch = this.photo.pitch;
        this.photo.curDist = this.photo.dist;
      }

      // Reset temporal history and force atmosphere + full shadow cascade rebuild at the exact capture angle.
      post?.motion.reset();
      post?.taa.reset();
      this.atmo.update(0, this.clock, this.scene, 0);
      this.bare = true;

      // Render 4 settled frames for crisp Halton TAA anti-aliasing and settled eye adaptation.
      for (let i = 0; i < 4; i++) {
        this.captureFrame = i;
        this.render(pose, 0, i === 0 ? 0 : 1 / 60, 0);
      }

      return r.domElement.toDataURL('image/png');
    } catch {
      return null;
    } finally {
      this.capturing = false;
      this.captureFrame = 0;
      this.tuning = prevTuning;
      this.scale = prevScale;
      this.pendingScale = prevPendingScale;
      this.ocean.still = prevOceanStill;
      this.ocean.every = prevOceanEvery;
      r.shadowMap.enabled = prevShadowEnabled;
      shadow.intensity = prevShadowIntensity;
      if (shadow.mapSize.x !== prevShadowMapSize) {
        shadow.mapSize.setScalar(prevShadowMapSize);
        shadow.map?.dispose();
        shadow.map = null;
      }
      if (post) {
        post.glow = prevGlow;
        post.corners = prevCorners;
        post.smooth(prevSamples);
        post.motion.reset();
        post.taa.reset();
      }
      r.setPixelRatio(prevPixelRatio);
      this.resize(prevSize[0], prevSize[1]);
      this.bare = true;
      this.render(pose, 0, 0, 0);
    }
  }

  /** The last picture, for wet streets to mirror. */ private wetMirror = mirrors() ? new Mirror() : null;
  /** Where she was in the last picture, if that was ashore. Put back in the water, the camera goes with her at once. */ private landed: [number, number] | null = null;
  /** The vessels near enough to be drawn. Kept apart from `render`, like `marks`: a browser never gets round to making so long a function fast, and there are hundreds to go through. */
  private around(p: Pose, lead: number): readonly Vessel[] {
    const { sim } = this, l = this.inView, towed = sim.astern?.v; let n = 0;
    for (const v of sim.traffic.list) {
      const dx = v.x + v.vx * lead - p.x, dy = v.y + v.vy * lead - p.y, k = v.kind, range = REACH[k] ?? (k === 'ship' ? 11_000 : k === 'ferry' ? 6000 : k === 'log' ? 500 : k === 'kayak' ? 900 : 3200);
      if (dx * dx + dy * dy <= range * range && !(this.free && v !== towed && sim.eyes.about(v, p)?.gone !== 0)) l[n++] = v;
    } l.length = n; return l;
  }
  private inView: Vessel[] = []; private lit: RealView['aids'] = [];
  /** Shows the buoys and beacons near by, and lists those whose lights may be seen. */
  private marks(x: number, y: number): RealView['aids'] { const l = this.lit; let n = 0; for (const a of this.aids) { const dx = a.x - x, dy = a.y - y, d = dx * dx + dy * dy, on = d < 2600 * 2600; if (a.g.visible !== on) a.g.visible = on; if (d <= 6000 * 6000) l[n++] = a; } l.length = n; return l; }
  render(p: Pose, lead: number, dt: number, rate: number) {
    this.lastPose = p;
    if (this.landed && Math.hypot(p.x - this.landed[0], p.y - this.landed[1]) > 120) this.first = true; this.landed = this.sim.lifted ? [p.x, p.y] : null;
    if (this.crewless) this.crewless = modelled() && !readyPeople(chores.waiting ? 1 : 2); if (!this.capturing) { if (!chores.run(this.crewless ? 1 : 2)) this.arrivals.step(); /* never two lots of new shapes in one picture */ }
    if (!this.capturing && this.pendingScale !== null) {
      this.scale = this.pendingScale;
      this.pendingScale = null;
      this.resize(this.size[0], this.size[1]);
    }
    const cleanPhoto = this.photo.active || this.capturing;
    // Up on a raised pavement she is drawn as much higher as the pavement is.
    if (this.sim.ashore) { const up = this.land.town?.rise(p.x, p.y) ?? 0; this.kerb = this.first ? up : this.kerb + (up - this.kerb) * (1 - Math.exp(-dt * 9)); if (this.kerb > 1e-3) p = { ...p, z: p.z + this.kerb }; } else this.kerb = 0;
    const { sim } = this, b = sim.boat, ap = sim.ap, w = sim.world, spec = this.yacht.spec, t = sim.swell + lead / sim.pace, env = sim.env(), sea = env.sea, sp = Math.hypot(b.vx, b.vy), dry = sim.lifted, wash = dry ? 0 : sp, H = (x: number, y: number) => waveHeight(x, y, t, sea * w.shelter(x, y)), sh = Math.sin(p.h), ch = Math.cos(p.h);
    const active = rate > 0 || this.posing, wdt = active ? dt : 0; this.lastDt = dt;
    this.clock += wdt; if (sim.shared) { const off = sim.shared.t / sim.pace - this.clock; if (Math.abs(off) > 0.5) { this.clock += off; this.touch += off; } } /* dolphins, beams and clouds keep the room's time */ this.marinas.setActiveBoat(sim.shared ? ROOM_FLEET : sim.spec.id); this.quick = rate; const fast = rate / sim.pace; /* time sped up on top of the normal pace */ setWaves(t, sea);
    const at = this.atmo, sky = sim.weather?.here; if (sky) { const k = this.first ? 1 : 1 - Math.exp(-wdt * 0.9); at.murk += (Math.max(sky.cloud > 0.35 ? (sky.cloud - 0.35) / 0.65 : 0, sky.fog * 0.8) - at.murk) * k; at.sight = 1 / (1 / at.sight + (1 / sky.sight - 1 / at.sight) * k); if (sim.weather!.flashes !== this.bolts) { this.bolts = sim.weather!.flashes; if (!this.first) at.bolt = sim.weather!.strike; } } else { at.murk = 0; at.sight = Infinity; }
    at.update(this.first ? 0 : wdt, this.clock, this.scene, fast); if (!old()) { const q = mistiness(at.hour, at.alt, sky?.fog ?? 0, sky?.rain ?? 0, Math.hypot(env.wx, env.wy)); U.uMist.value.set(q.low, q.wood, DEEP, this.post?.mist ? 0 : 1); } this.scene.environmentIntensity = at.envK * 0.62; const night = U.uNight.value, stopping = ap.engaged && ap.phase === 'cruise' && (ap.target < 0.3 || ap.braking); uOver.uEx.value = at.exposure; uOver.uTime.value = this.clock;
    const o = this.yacht.group; o.position.set(p.x, p.z + 0.02, -p.y); o.rotation.set(p.pitch, -p.h, -p.roll, 'YXZ'); o.updateMatrixWorld(); this.yacht.update(this.clock, wdt, night, stopping ? AMBER : ap.engaged ? BLUE : (this.customAccent ?? WARM), b.rudder, b.throttle); this.yacht.artifact.update(this.clock, this.yacht.artifact.revealing ? dt : wdt);
    // Texel-snap the sun shadow frustum in light space so shadows never crawl across decks while cruising.
    { const key = U.uKey.value, sc = at.sun.shadow.camera, texel = (sc.right - sc.left) / Math.max(1, at.sun.shadow.mapSize.x);
      this._sRight.set(0, 1, 0).cross(key); if (this._sRight.lengthSq() < 1e-4) this._sRight.set(1, 0, 0); else this._sRight.normalize();
      this._sUp.crossVectors(key, this._sRight).normalize();
      this._sPos.set(p.x, dry ? 1 + p.z : 1, -p.y);
      const su = Math.round(this._sPos.dot(this._sRight) / texel) * texel, sv = Math.round(this._sPos.dot(this._sUp) / texel) * texel, sw = this._sPos.dot(key);
      at.sun.target.position.copy(this._sRight).multiplyScalar(su).addScaledVector(this._sUp, sv).addScaledVector(key, sw);
      at.sun.position.copy(at.sun.target.position).addScaledVector(key, 45);
    }
    roadRain.value = sky?.rain ?? 0;
    if (this.photo.active) this.photoCamera(dt); else this.camera(p, wdt);
    lookFrom(this.cam); this.dryness = sky ? clamp(1 - sky.rain * 6, 0, 1) : 1; if (sky) this.rain.update(rate > 0 ? dt * Math.min(fast, 2) : 0, this.cam.position, sky.rain, env.wx, env.wy, 0.5 + 0.35 * (1 - night), at.exposure, H(p.x, p.y)); if (next()) { updateWetSand(t, sea); this.surf?.update(this.cam.position.x, -this.cam.position.z, t); } const px = this.size[1] * this.scale / (2 * Math.tan((this.cam.fov * Math.PI) / 360)); this.land.shaded(!!sim.coast); if (sim.coast && sim.coast.stems !== this.land.stems) { sim.coast.stems = this.land.stems; sim.coast.cars = () => this.land.cars.all; sim.coast.aside = (c, to) => this.land.cars.aside(c, to); } if (sim.shared) sim.shared.stems ??= this.land.stems; this.land.topple(wdt); this.land.update(this.pos.x, -this.pos.z, this.first || (this.capturing && this.captureFrame === 0) ? 5000 : this.low ? 1 : 4, px, p.x, p.y); if (this.land.town) { const c = this.cam.position, f = this.foot, hits = this.land.town.hits; f.x = p.x; f.y = p.y; f.h = p.h; f.vx = b.vx; f.vy = b.vy; f.len = spec.length; f.beam = spec.beam; f.on = sim.ashore; this.land.town.update(rate > 0 ? dt * Math.min(fast, 3) : 0, c.x, -c.z, f, this.first, this.ashore(p.x, p.y).map((v) => ({ x: v.x, y: v.y, h: v.h, vx: v.vx, vy: v.vy, len: v.len, beam: v.beam, on: true }))); const T = this.land.town; if (roadRain.value > 0) T.shine(c, this.cam.getWorldDirection(this.looking)); for (const n of T.finds.notes.splice(0)) sim.emit('note', String(n)); if (T.strike) { T.strike = false; sim.emit('strike', ''); } if (this.land.town.hits > hits) sim.emit('thump', '', { zone: 'bow', cost: 0, kn: Math.min(9, sp * 0.8), x: b.x, y: b.y }); } for (const d of [this.spray, this.lidar, this.flash, ...(this.dust ? [this.dust] : [])]) d.px.value = px; { beams.start(this.pos.x, -this.pos.z, lamplit() && night > 0.02); const L = sim.bridges.list; const shore = sim.ashore ? sim.coast : null, h = sim.boat.h, hit = this.land.cars.update(wdt * Math.max(1, rate), p.x, p.y, (k) => L[k]?.state === 'shut', shore && { x: sim.boat.x, y: sim.boat.y, h: sim.boat.heave - rideOf(sim.spec), long: sim.spec.length / 2, wide: sim.spec.beam / 2 + 0.7, s: Math.sin(h), c: Math.cos(h), vx: sim.boat.vx, vy: sim.boat.vy, floor: (x, y, z) => shore.ground(x, y, z).z - 0.14 }, this.ashore(p.x, p.y).map((v) => { const z = v.mate.z - rideOf(v.mate.spec); return { x: v.x, y: v.y, h: z, long: v.len / 2, wide: v.beam / 2 + 0.7, s: Math.sin(v.h), c: Math.cos(v.h), vx: v.vx, vy: v.vy, floor: () => z }; })); if (hit > 0) sim.emit('thump', '', { zone: 'bow', cost: 0, kn: hit * 1.94, x: sim.boat.x, y: sim.boat.y }); }

    // ---- other vessels ----
    for (const g of this.vessels.values()) g.visible = false; // whoever has gone ashore for the night is no longer in the list
    const hulls: Hull[] = [{ x: p.x, y: p.y, h: p.h, len: spec.length, beam: spec.beam * 0.96, spd: wash, id: 0, slam: b.slam }], dc = this.decals, tiny = this.tiny; tiny.length = 0; dc.begin(); this.tags = []; const near: [number, Vessel, number, number][] = [];
    this.floats.update(sim.flotsam.list, p.x, p.y, this.clock, lead, H);
    for (const v of this.around(p, lead)) {
      const x = v.x + v.vx * lead, y = v.y + v.vy * lead, d = Math.hypot(x - p.x, y - p.y); let g = this.vessels.get(v.id); if (!g) { if (!this.first || d > 700) { this.launch(v); continue; } g = realVessel(v.kind, v.len, v.beam, v.id); this.vessels.set(v.id, g); this.scene.add(g); }
      const castaway = v.id === CASTAWAY_ID, list = castaway ? (sim.astern?.hooked ? -0.06 : -0.14) : 0;
      const big = RIDE[v.kind] ?? (v.kind === 'ship' ? 0 : v.kind === 'ferry' ? 0.3 : 0.85), z = H(x, y) * big, fz = H(x + Math.sin(v.h) * v.len * 0.35, y + Math.cos(v.h) * v.len * 0.35) * big, sz = H(x + Math.cos(v.h) * 2, y - Math.sin(v.h) * 2) * big; g.visible = true; if (d > v.len * 90) tiny.push(g); g.position.set(x, v.kind === 'whale' ? Math.sin(t * 0.25 + v.id) * 1.2 - 0.6 : z, -y); g.rotation.set(big ? (fz - z) / Math.max(1.4, v.len * 0.4) : 0, -v.h, (v.kind === 'sailboat' ? -0.17 : list) + (big ? (z - sz) * 0.2 : 0), 'YXZ');
      if (v.body) { const q = settle(v); g.position.y -= q.down; g.rotation.x -= q.dip; g.rotation.z -= q.lean; this.wrecked(v, x, y, d, rate > 0 ? dt : 0); if (under(v)) continue; }
      if (g.userData.waveArm) {
        const arm = g.userData.waveArm as THREE.Object3D;
        arm.rotation.z = sim.astern?.hooked ? -2.35 : -0.22 + Math.sin(this.clock * 6.5) * 0.45;
      }
      if (g.userData.flash) { const on = !!sim.police?.lit(v), q = (this.clock * 2.6) % 1; (g.userData.flash as THREE.Mesh[]).forEach((m, i) => { m.visible = on && (q < 0.5 ? i === 0 : i === 1) && (q * 6) % 1 < 0.72; }); }
      const vs = Math.hypot(v.vx, v.vy); if (this.wakes?.holds(x, y) && !isThing(v.kind) && v.kind !== 'moored' && v.kind !== 'swimmer' && v.kind !== 'dredger') hulls.push({ x, y, h: v.h, len: v.len, beam: v.beam, spd: vs, id: v.id }); else if (vs > 2.5) { const L = v.len * (v.kind === 'ship' ? 2.4 : 4.5), W = v.beam * (v.kind === 'ship' ? 5 : 4.2); dc.put(D.Wake, x - Math.sin(v.h) * L * 0.46, y - Math.cos(v.h) * L * 0.46, v.h, W, L, WHITE, clamp(vs / 11, 0, 0.75)); }
      if (!cleanPhoto && sim.eyes.about(v, p)?.gone === 0 && d < (v.kind === 'ship' ? 2200 : v.kind === 'ferry' ? 1500 : 650)) near.push([d - (sim.eyes.same(ap.focus, v, p) ? 1e5 : 0), v, x, y]);
    }
    for (const v of sim.mates.list) { if (v.mate.lost || v.mate.z > DRY) continue; if (this.wakes?.holds(v.x, v.y)) hulls.push({ x: v.x, y: v.y, h: v.h, len: v.len, beam: v.beam * 0.96, spd: v.spd, id: v.id }); else if (v.spd > 2.5) dc.put(D.Wake, v.x - Math.sin(v.h) * v.len * 2, v.y - Math.cos(v.h) * v.len * 2, v.h, v.beam * 4.2, v.len * 4.5, WHITE, clamp(v.spd / 11, 0, 0.75)); } // other players
    if (lamplit()) { beams.boat(this.yacht.group, this.yacht.group.userData.lamps); for (const g of this.vessels.values()) if (g.visible) beams.boat(g, g.userData.lamps); beams.finish(); carsBy(this.pos.x, this.pos.z, this.land.town?.parkedNear, this.land.cars.fleet?.near); }
    hulls.sort((a, c) => (a.id === 0 ? -1 : c.id === 0 ? 1 : Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y))); near.sort((a, c) => a[0] - c[0]);
    if (!cleanPhoto) {
      near.slice(0, 14).forEach(([, v, x, y], i) => { const d = Math.hypot(x - p.x, y - p.y), f = sim.eyes.same(ap.focus, v, p), c = f || isThing(v.kind) || v.kind === 'swimmer' ? AMBER : GREY, a = clamp((v.kind === 'ship' ? 2.2 : 1.5) - d / (v.kind === 'ship' ? 1100 : 480), 0, 1) * (f ? 1 : 0.62), vs = Math.hypot(v.vx, v.vy); dc.put(D.Ring, x, y, v.h, v.beam + 5 + v.len * 0.06, v.len + 6 + v.len * 0.05, c, a); if (vs > 0.6) { const L = vs * 12; dc.put(D.Track, x + Math.sin(v.h) * (v.len / 2 + L / 2 + 3), y + Math.cos(v.h) * (v.len / 2 + L / 2 + 3), v.h, v.beam * 0.75, L, c, a * 0.9); }
        if (i < 5 && (f || this.show.labels) && (f || d < (v.kind === 'ship' ? 1500 : 420))) this.tag(`v${v.id}`, x, v.kind === 'ship' ? 60 : v.kind === 'ferry' ? 15 : v.kind === 'sailboat' ? v.len * 1.42 : 4.5, y, v.name || label(v).replace(/^./, (q) => q.toUpperCase()), `${Math.round(d / 10) * 10} m${vs > 0.5 ? `  ${Math.round(vs / KN)} kn` : ''}`, f ? 'focus' : 'track'); });
      for (const h of w.meta.hazards) { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < 500) dc.put(D.Ring, h.x, h.y, 0, h.r * 2 + 5, h.r * 2 + 5, AMBER, clamp(1.3 - d / 460, 0, 0.9)); }
    }

    // ---- aids to navigation ----
    const fl = this.flash; fl.begin(); for (const a of this.marks(p.x, p.y)) { const d = Math.hypot(a.x - p.x, a.y - p.y); if (a.g.visible && d > 500) tiny.push(a.g); const z = a.b ? H(a.x, a.y) * 0.85 : 0; if (a.g.visible && a.b) { a.g.position.y = z; a.g.rotation.set(Math.sin(t * 1.1 + a.y) * 0.08 * sea, 0, Math.sin(t * 1.3 + a.x) * 0.09 * sea); } const on = (((this.clock + a.x) % a.per) + a.per) % a.per < 0.55 ? 1 : 0; if (night > 0.05 && on) { const c = [[1, 0.08, 0.05], [0.05, 1, 0.4], [1, 0.75, 0.15], [1, 1, 1]][a.c]; fl.put(a.x, z + (a.b ? 4.05 : 5.4), -a.y, clamp(d / 260, 1.3, 16), c[0], c[1], c[2], night * clamp(1.4 - d / 6000, 0, 1)); } } fl.end();

    { for (const s of this.spans) { const d = Math.hypot(s.x - p.x, s.y - p.y), on = d < (this.prep.lite ? 2600 : 4500); if (on && !s.m && !s.due) { s.due = true; const m = s.make(true); chores.add(m.work, () => this.arrivals.add(m.group, () => { s.m = m; this.scene.add(m.group); }), () => Math.hypot(s.x - sim.boat.x, s.y - sim.boat.y) - 300); } if (s.m) { s.m.group.visible = on; if (on) s.m.update(this.clock, d > 600); } } }

    // ---- the plan ----
    const nr: number[][] = [], fr: number[][] = [], rb = ap.ribbon; let s0 = 0;
    if (!cleanPhoto) {
      if (rb.length > 4) { let acc = 0; const pts: number[][] = [[p.x, p.y]]; for (let i = 2; i < rb.length; i += 2) if ((rb[i] - p.x) * sh + (rb[i + 1] - p.y) * ch > 5 || i > 12) pts.push([rb[i], rb[i + 1]]); for (let i = 1; i < pts.length && nr.length < 188; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 2.6)); for (let k = i === 1 ? 0 : 1; k <= n && nr.length < 188; k++) { const s = acc + (L * k) / n; nr.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, 1.9, clamp(1.25 - s / 330, 0, 1) * clamp((s - 6.5) / 7, 0, 1)]); } acc += L; } s0 = -sim.stats.distance; }
      const road = ap.driver; if (road && ap.path && ap.engaged) for (let s = ap.s + sim.spec.length * 0.5 + 1, k = 0; s < ap.path.length && k < 80; s += 2.6, k++) { const [x, y] = ap.path.at(s); nr.push([x, y, 1.5, clamp(k / 4, 0, 1) * clamp(1.4 - k / 58, 0, 1), Math.max(0.02, road.up(s))]); } if (road) s0 = -sim.stats.distance;
      if (road) { if (ap.path) for (let s = ap.s + (ap.engaged ? 190 : 0), k = 0; s < ap.path.length && k < 120; s += 8, k++) { const [x, y] = ap.path.at(s); fr.push([x, y, 0.5, 0.75 * clamp(1 - k / 120, 0, 1) * clamp(k / 8, 0, 1), Math.max(0.02, road.up(s))]); } }
      else if (ap.path && (ap.engaged ? ap.phase === 'cruise' || ap.phase === 'undock' : true)) for (let s = ap.s + (nr.length ? 40 : 0), k = 0; s < ap.path.length && k < 188; s += 8, k++) { const [x, y] = ap.path.at(s); fr.push([x, y, 0.55 + k * 0.012, 0.75 * clamp(1 - k / 188, 0, 1) * clamp(k / 14, 0, 1)]); }
      this.near.color.copy(stopping ? GREY : PATH); this.near.set(nr, 1e5 - s0 * -1, this.clock * (4 + sp * 0.5)); this.far.set(fr, 1e4 + (ap.path ? ap.s : 0), 0);
      const goal = ap.goal?.mode === 'hold' && ap.goal.roam ? null : ap.goal; this.beam.visible = false; if (goal) { const d = Math.hypot(goal.x - p.x, goal.y - p.y); if (d > 90) { this.beam.visible = true; this.beam.position.set(goal.x, road ? Math.max(0, w.height(goal.x, goal.y) - 1) : 0, -goal.y); const r = clamp(d / 420, 2.2, 13); this.beam.scale.set(r, clamp(d / 9, 45, 420), r); (this.beam.material as THREE.ShaderMaterial).uniforms.uA.value = clamp((d - 90) / 160, 0, 1); this.tag('goal', goal.x, clamp(d / 28, 9, 130) + (road ? Math.max(0, w.height(goal.x, goal.y)) : 0), goal.y, goal.name || 'Destination', road ? `${(d / 1609).toFixed(1)} mi` : d < 1852 ? `${Math.round(d / 10) * 10} m` : `${(d / 1852).toFixed(1)} nmi`, 'goal'); }
        if (goal.mode === 'dock' && d < 500 && (ap.engaged || d > 25)) { const q = goal.berth; dc.put(D.Berth, q.x, q.y, Math.cos(q.h - p.h) < 0 ? q.h + Math.PI : q.h, spec.beam + 1.6, spec.length + 1.8, BLUE, clamp(1.6 - d / 340, 0, 1)); } }
      // Open berths, the tapped point, the lamp's light ahead when you have the helm and red astern while slowing (both hardly show by day), and the next turn.
      for (const s of this.spots) { const d = Math.hypot(s.x - p.x, s.y - p.y); dc.put(D.Arrow, s.x + s.ox * 1.2, s.y + s.oy * 1.2, Math.atan2(-s.ox, -s.oy), 4.6, 4.6, WHITE, clamp(2 - d / 230, 0, 0.95)); if (d < 420 && this.mode !== 'helm') this.tag(`s${Math.round(s.x)},${Math.round(s.y)}`, s.x, 2.2, s.y, '', '', 'spot'); }
      if (this.pin) dc.put(D.Pin, this.pin[0], this.pin[1], 0, 9, 9, BLUE, 0.95);
      if (!dry && !ap.engaged && !sim.moored && !sim.anchor && (sp > 0.4 || Math.abs(b.throttle) > 0.03)) { const L = 13 + sp * 2.6, bowOff = spec.length * 0.5 + 0.35; dc.put(D.Ahead, p.x + sh * (bowOff + L / 2), p.y + ch * (bowOff + L / 2), p.h, spec.beam * 2.4, L, BOW, 0.10 + 0.75 * night); }
      const slowing = rate > 0 && dt > 0 ? clamp((this.wasSp - sp) / (dt * rate) / 0.5, 0, 1) : 0; this.wasSp = sp; this.glow += ((sp > 0.6 || ap.phase === 'dock' ? Math.max(slowing, clamp(-b.throttle * 2.4, 0, 1)) : 0) - this.glow) * (1 - Math.exp(-wdt * 3)); if (this.glow > 0.02 && !dry) { const sternOff = spec.length * 0.92; dc.put(D.Glow, p.x - sh * sternOff, p.y - ch * sternOff, p.h, spec.beam * 3.75, 13, RED, this.glow * (0.22 + 0.63 * night)); }
      const tn = this.turn; this.sign.visible = !!tn && tn.d < 1100 && tn.d > 25; if (tn && this.sign.visible) { const k = clamp(tn.d / 9, 13, 62), dx = this.pos.x - tn.x, dz = this.pos.z + tn.y, u = (this.sign.material as THREE.ShaderMaterial).uniforms; this.sign.position.set(tn.x, k * 0.30 + 2.5, -tn.y); this.sign.rotation.y = Math.atan2(dx, dz); this.sign.scale.set(k, k, k); u.uA.value = clamp((1100 - tn.d) / 200, 0, 1) * clamp((tn.d - 25) / 40, 0, 1) * 0.95; u.uDir.value = Math.sign(wrap(tn.h - p.h)) || 1; }
    } else {
      this.beam.visible = false;
      this.sign.visible = false;
    }
    this.near.mesh.visible = !cleanPhoto;
    this.far.mesh.visible = !cleanPhoto;
    this.rolling(wdt); this.yacht.dress(sim, p, wdt); { const k = this.yacht.skipper; k.stance = this.posing ? 'stand' : ap.engaged || sim.moored || sim.anchor || sim.over ? 'sit' : 'steer'; k.update(wdt, 0, b.rudder, this.posing ? 0 : p.roll); } this.riders.update(this.rides, sim, p, w); this.bags.update(this.rides, t, H, (x, y) => this.spatter(x, y, 0.12)); this.custody(rate > 0 ? dt : 0); this.stranded(rate > 0 ? dt : 0); this.moor.update(sim, p, this.yacht.group, rate > 0 ? dt * Math.min(fast, 4) : 0, w, sim.charge < sim.shore.charge - 1e-4 || sim.shore.fast, H); this.dockLife.update(this.clock, rate > 0 ? dt : 0, p.x, p.y, night, H); this.others?.update(); this.marinas.update(t, p.x, p.y, sea, night); this.coastal.update(this.clock, wdt, p.x, p.y, night, at.murk, H, (x, y, k) => this.spatter(x, y, k)); if ((this.mode === 'helm' || this.deep > 0) && (this.first || this.helmT === 0 || (wdt > 0 && (this.helmT -= wdt) < 0))) { this.helmT = 0.2; this.yacht.drawHelm(sp / KN, ap.engaged, ap.status, ap.ribbon, p, sim.traffic.list, dry ? null : Math.max(0, w.depth(p.x, p.y)), sim.police?.holding ? words(sim.police.raid?.phase === 'aboard', sim.police.gap)[1] : '', this.clock); }
    const an = sim.anchor; if (an && !cleanPhoto) dc.put(D.Circle, an.x, an.y, 0, (an.horiz + spec.length) * 2, (an.horiz + spec.length) * 2, BLUE, 0.6);
    dc.end();

    // ---- close-range sensing: points on the pier faces, warmer as they get nearer ----
    if (cleanPhoto) {
      this.lidar.pts.visible = false;
    } else if (this.first || (wdt > 0 && (this.lidarT -= wdt) < 0) || !this.lidar.pts.visible) {
      this.lidar.pts.visible = true;
      this.lidarT = 0.12; const L = this.lidar; L.begin(); const c = this._lidarC, seen = this._lidarS; seen.clear();
      if (this.show.sensing && !dry && sp < 5.5 && !(sim.moored && !ap.engaged)) {
        for (const g of w.near(p.x, p.y, 48)) {
          if (seen.has(g)) continue; seen.add(g);
          if (g.s.k === 'ruin') continue;
          const l = Math.hypot(g.bx - g.ax, g.by - g.ay), nx = (g.by - g.ay) / (l || 1), ny = -(g.bx - g.ax) / (l || 1);
          for (let s = 0; s <= l; s += 0.85) {
            const x0 = g.ax + ((g.bx - g.ax) * s) / (l || 1), y0 = g.ay + ((g.by - g.ay) * s) / (l || 1), sd = Math.sign((p.x - x0) * nx + (p.y - y0) * ny) || 1, x = x0 + nx * sd * (g.r + 0.12), y = y0 + ny * sd * (g.r + 0.12), d = Math.hypot(x - p.x, y - p.y); if (d > 42) continue;
            const hx = (x - p.x) * ch - (y - p.y) * sh, hy = (x - p.x) * sh + (y - p.y) * ch, gap = Math.hypot(Math.max(0, Math.abs(hx) - spec.beam * 0.5), Math.max(0, Math.abs(hy) - spec.length * 0.5));
            c.copy(RED).lerp(AMBER, clamp(gap / 1.6, 0, 1)).lerp(BLUE, clamp((gap - 2) / 9, 0, 1));
            for (const z of [0.55, 1.15, 1.75, g.s.h + 0.06]) L.put(x, Math.min(z, g.s.h + 0.06), -y, 0.11, c.r, c.g, c.b, clamp(1.3 - d / 34, 0, 1) * 0.95);
          }
        }
      }
      L.end();
    }

    // ---- spray and gulls ----
    // Droplets leave the torn edge of the bow sheets; a hard landing throws a burst, and the wind carries it off.
    const S = this.spray, dr = this.drops, real = rate > 0 ? dt : 0, bow = (b.wet[0] + b.wet[1] + b.wet[2] + b.wet[3]) / 4, k = clamp((wash - 3) / 8, 0, 1); this.splash.update(real, this.clock, wash, bow, b.slam);
    const lenS = spec.length / 12.5, beamS = spec.beam / 4.0, isCat = spec.id === 'catamaran', halfL = isCat ? 6.6 : 6.2 * lenS;
    const entry = (5.2 - clamp((sp - 4) / 7, 0, 1) * 2.2) * lenS, want = k * 5.5 * clamp(bow / 0.3, 0.75, 2.2) * 2.4 + b.slam * 20; if (real) for (let n = Math.floor(want * dt * 60 + Math.random()); n > 0 && dr.length < 2350; n--) for (const s of [1, -1]) {
      const u = entry - Math.random() * Math.random() * 6 * lenS, taper = u > 0 ? 1 - Math.pow(Math.min(u / halfL, 1), 2.5) : 1, wd = isCat ? 1.96 + 0.64 * taper : 1.95 * beamS * taper, e = Math.exp(-(entry - u) * 0.4), q = Math.random(), hard = 1 + b.slam * 0.8, vx = s * (0.6 + (1.2 + 2.6 * q) * e * hard), vf = sp * (0.4 + Math.random() * 0.25), fine = Math.random() < 0.84;
      dr.push([p.x + sh * u + ch * wd * s, p.z * 0.6 + 0.1 + Math.random() * 0.3, p.y + ch * u - sh * wd * s, sh * vf + ch * vx, (0.6 + 3.1 * e * (0.4 + Math.random() * 0.7)) * (0.4 + 0.6 * k) * hard, ch * vf - sh * vx, 0, 0.45 + Math.random() * 0.75, Math.random(), Math.random(), fine ? 0.04 + Math.random() * 0.07 : 0.35 + Math.random() * 0.6]); }
    if (real && k > 0.45) for (let n = Math.floor(k * 1.6 * dt * 60 + Math.random()); n > 0 && dr.length < 2350; n--) { const o = isCat ? (Math.random() < 0.5 ? -1.96 : 1.96) + (Math.random() - 0.5) * 0.9 : (Math.random() - 0.5) * 2.6 * beamS, stern = 7.6 * lenS, vf = sp * 0.35; dr.push([p.x - sh * stern + ch * o, 0.05, p.y - ch * stern - sh * o, sh * vf + (Math.random() - 0.5), 0.9 + Math.random() * 1.9 * k, ch * vf + (Math.random() - 0.5), 0, 0.5 + Math.random() * 0.4, Math.random(), Math.random(), Math.random() < 0.25 ? 0.06 + Math.random() * 0.1 : 0.35 + Math.random() * 0.35]); }
    // Steam off failing motors, and air boiling up where she went down.
    const hurt = sim.body, puff = (o: number, a: number, up: number, size: number, life: number) => dr.push([p.x + sh * a + ch * o, Math.max(0.1, 0.7 + p.z), p.y + ch * a - sh * o, b.vx * 0.5 + (Math.random() - 0.5) * 0.6, up, b.vy * 0.5 + (Math.random() - 0.5) * 0.6, 0, life, Math.random(), Math.random(), size]);
    if (real && hurt.motors < 0.45 && p.z > -1) for (let n = Math.floor((1 - hurt.motors) * 0.5 * dt * 60 + Math.random()); n > 0 && dr.length < 2350; n--) puff((Math.random() - 0.5) * 2 * beamS, -5.6 * lenS, 6.5 + Math.random() * 3, 0.5 + Math.random() * 0.6, 1.3 + Math.random());
    if (real && hurt.water > 1 && hurt.water < 2.35) for (let n = Math.floor(3 * dt * 60 + Math.random()); n > 0 && dr.length < 2350; n--) puff((Math.random() - 0.5) * spec.beam * 0.9, (Math.random() - 0.5) * spec.length * 0.88, 0.8 + Math.random() * 2.2, Math.random() < 0.6 ? 0.08 + Math.random() * 0.1 : 0.4 + Math.random() * 0.5, 0.5 + Math.random() * 0.5);
    const wx = env.wx, wy = env.wy;
    S.begin(b.vx, 0, -b.vy); for (let i = dr.length - 1; i >= 0; i--) { const q = dr[i]; q[6] += real; if (q[6] > q[7] || q[1] < -0.2) { const last = dr.length - 1; if (i !== last) dr[i] = dr[last]; dr.pop(); continue; } q[0] += q[3] * real; q[1] += q[4] * real; q[2] += q[5] * real; const drag = real * (q[10] < 0.3 ? 0.7 : 1.9); q[4] -= (q[10] < 0.3 ? 9.2 : 6) * real; q[3] += (wx - q[3]) * drag; q[5] += (wy - q[5]) * drag; const a = q[6] / q[7]; S.put(q[0], q[1], -q[2], q[10] * (q[10] < 0.3 ? 1 : 0.7 + a * 2.2), q[3], q[4], -q[5], q[8], q[9], (q[10] < 0.3 ? 0.9 : 0.24) * (1 - a) * Math.min(1, a * 6 + 0.3)); } S.end();

    // ---- draw ----
    const r = this.r; { const k = 95 * clamp(wash / 9, 0, 1); this.back.lerp(this.v2.set(-sh * k, -ch * k), this.first ? 1 : 1 - Math.exp(-wdt * 0.6)); } /* most of the patch trails behind, where the wake is */ this.shade?.update(r, () => this.land.casters(), p.x, -p.y, U.uKey.value, this.first || this.bare); this.wakes?.step(r, rate > 0 ? Math.min(dt * Math.min(rate, 4), 0.1) : 0, p.x + this.back.x, p.y + this.back.y, dry ? hulls.filter((h) => h.id) : hulls); this.ocean.dry = dry && p.z > spec.draft * 0.8; this.ocean.update(p.x, p.y, p.h, t, this.wakes!, this.wn, this._acc.copy(this.yacht.accent).multiplyScalar(0.05 + 0.85 * night), [dry ? 0.02 : p.z + 0.02, dry ? 0 : p.pitch, dry ? 0 : p.roll], wash, sky?.rain ?? 0);
    for (const o of this.scene.children) {
      if (!o.visible) continue;
      if (o === this.land.group) { if (this.land.dirty) { o.updateMatrixWorld(); this.land.dirty = false; } }
      else o.updateMatrixWorld();
    }
    this.land.shine(r);
    if (this.sunMaps) { // the wide layer makes do with the plain trees the water shows
      const still = (crowns = true) => [...this.land.casters(crowns), this.marinas.group, ...this.spans.flatMap((s) => (s.m ? [s.m.group] : []))], q = U.uKey.value; let plain = false;
      this.sunMaps.update(r, this.cam, q, () => [...still(false), ...this.land.leafy(), ...this.land.furnishings(), ...this.vessels.values()], () => { plain = true; this.land.mirror(true, false); return still(); }, this.first || this.bare); if (plain) this.land.mirror(false, false);
    }
    this.bare = false;
    if (this.free) this.marinas.open(p.x, p.y); else this.marinas.open(); const hid = this.free ? this.clearView() : this.unseen;
    if (!this.post) { for (const o of tiny) o.visible = true; r.shadowMap.enabled = false; r.setRenderTarget(null); curve(r, at.exposure); r.render(this.scene, this.cam); curve(r, null); for (const o of hid) o.visible = true; hid.length = 0; this.first = false; if (!this.capturing && active && ++this.seen > 0 && document.visibilityState === 'visible' && this.tuning.sharp === 'auto' && this.sharp.tick(dt)) this.pendingScale = this.sharp.scale; return; }
    r.shadowMap.enabled = true;
    r.shadowMap.autoUpdate = false;
    const few = this.wn === 384; this.ocean.every = this.capturing || this.tuning.water === 'full' ? 1 : few || this.tuning.water === 'half' ? 2 : 1; for (const o of tiny) o.visible = false; this.land.mirror(true, few && !this.capturing); this.ocean.reflect(r, this.scene, this.cam); this.land.mirror(false, few && !this.capturing); for (const o of tiny) o.visible = true; /* specks in the water's reflection */
    r.shadowMap.needsUpdate = this.capturing || this.tuning.shadows !== 'off';
    this.post.motion.update(this.cam, {
      dt: this.capturing ? (this.captureFrame === 0 ? 0 : 1 / 60) : (this.photo.active ? Math.min(dt, 0.1) : wdt),
      rain: sky?.rain ?? 0,
      spray: k,
      dive: this.deep,
      craft: { matrix: this.yacht.group.matrixWorld, half: [spec.beam / 2 + 0.5, 9, spec.length / 2 + 1.2] },
      blind: !this.post.main.depthTexture,
      cut: this.first || (this.capturing && this.captureFrame === 0),
    });
    this.post.taa.applyJitter(
      this.cam,
      this.post.main.width,
      this.post.main.height,
      this.capturing ? 1 : this.post.motion.jitterScale,
    );
    r.setRenderTarget(this.post.main); r.setClearColor(0, 1); r.clear(); r.render(this.scene, this.cam);
    this.post.taa.clearJitter(this.cam);
    this.wetMirror?.take(r, this.post.main, this.cam, roadRain.value > 0.002 && !!this.land.town?.lights.length); for (const o of hid) o.visible = true; hid.length = 0; this.post.shafts(this.cam, U.uSun.value, this.v3.copy(U.uSunC.value).multiplyScalar(0.065), clamp((at.alt + 3) / 4, 0, 1) * clamp((26 - at.alt) / 16, 0, 1) * (1 - at.murk));
    let finalExp = at.exposure;
    if (next()) {
      const g = gradeFor(w.meta.id, at.alt, at.murk, sky?.rain ?? 0);
      applyGrade(g);
      this.post.setSat(g.sat);
      const glare = Math.max(0, this.cam.getWorldDirection(this.looking).dot(U.uSun.value));
      finalExp *= this.eye.update(this.capturing ? 0 : wdt, at.alt, glare, at.murk, sky?.rain ?? 0, sim.moored ? 0.5 : 0, this.first || (this.capturing && this.captureFrame === 0));
    }
    this.post.finish(r, this.cam, finalExp, 0.055 + night * 0.06, this.clock); this.first = false;
    // Defer resolution change until the start of the next frame so resizing never clears the just-presented frame to black.
    if (!this.capturing && active && ++this.seen > 0 && document.visibilityState === 'visible' && this.tuning.sharp === 'auto' && this.sharp.tick(dt)) this.pendingScale = this.sharp.scale;
  }
  private v = new THREE.Vector3(); private v3 = new THREE.Vector3(); private v2 = new THREE.Vector2();
  private tag(id: string, x: number, z: number, y: number, title: string, sub: string, kind: Tag['kind']) { if (this.sim.ashore && id[0] === 'v') return; /* boats are no concern of hers up there */ const v = this.v.set(x, z, -y).project(this.cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return; const X = ((v.x + 1) / 2) * this.size[0], Yp = ((1 - v.y) / 2) * this.size[1]; if ((X < 250 && Yp < 470) || Yp < 60) return; /* keep clear of the readouts */ this.tags.push({ id, x: X, y: Yp, title, sub, kind }); }
}
