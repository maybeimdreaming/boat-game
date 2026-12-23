// The driving visualisation: a chase camera over a muted world, with the planned path drawn on the water.
import * as THREE from 'three';
import { BOAT, clamp, wrap } from '../sim/world.ts';
import { waveHeight } from '../sim/physics.ts';
import type { Sim } from '../sim/sim.ts';
import type { Vessel } from '../sim/traffic.ts';
import { DAY, NIGHT } from './theme.ts';
import type { Theme } from './theme.ts';
import { Water } from './simple-water.ts';
import { Terrain, buildBridges, buildStructures } from './terrain.ts';
import type { CamMode, Pose, View } from './view.ts';
import { sunAt } from './view.ts';
import { navaid, ownBoat, vessel } from './models.ts';

const lambert = (o: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...o });

/** A strip laid along the water surface, four vertices across so its edges can be crisp or feathered. */
class Strip {
  readonly mesh: THREE.Mesh; readonly mat: THREE.MeshBasicMaterial; private pos: Float32Array; private col: Float32Array; private max: number; private soft: number; private g = new THREE.BufferGeometry();
  constructor(max: number, order: number, soft = 0.12) {
    this.max = max; this.soft = soft; this.pos = new Float32Array(max * 12); this.col = new Float32Array(max * 16).fill(1); const ix: number[] = [];
    for (let i = 0; i < max - 1; i++) for (let k = 0; k < 3; k++) { const a = i * 4 + k; ix.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); this.g.setIndex(ix);
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }); this.mesh = new THREE.Mesh(this.g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }
  /** pts: [x, y, halfWidth, alpha] per node. */
  set(pts: number[][], height: (x: number, y: number) => number) {
    const n = Math.min(pts.length, this.max), across = [-1, -1 + this.soft, 1 - this.soft, 1];
    for (let i = 0; i < n; i++) {
      const [x, y, w, a] = pts[i], p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
      for (let s = 0; s < 4; s++) { const k = i * 4 + s, X = x + nx * w * across[s], Y = y + ny * w * across[s]; this.pos[k * 3] = X; this.pos[k * 3 + 1] = height(X, Y); this.pos[k * 3 + 2] = -Y; this.col[k * 4 + 3] = s === 0 || s === 3 ? 0 : a; }
    }
    this.g.setDrawRange(0, Math.max(0, n - 1) * 18); this.g.attributes.position.needsUpdate = true; this.g.attributes.color.needsUpdate = true; this.mesh.visible = n > 1;
  }
}

/** The clear, schematic view: muted shapes and the plan, nothing else. */
export class SimpleView implements View {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(46, 1, 1, 9000);
  private sim: Sim; private water: Water; private terrain: Terrain; private own: THREE.Group; private ghost: THREE.Group; private pathNear = new Strip(150, 3); private pathFar = new Strip(150, 2); private wake = new Strip(90, 1, 0.85);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x9aa4ad, 1.5); private sun = new THREE.DirectionalLight(0xffffff, 2);
  private m = { body: lambert(), glass: lambert({ color: 0x22272d }), deck: lambert({ color: 0xb9aa94 }), ghost: lambert(), ghostD: lambert(), focus: lambert(), focusD: lambert(), pier: lambert(), bridge: lambert(), gate: lambert(), red: lambert({ color: 0xd33b32 }), green: lambert({ color: 0x1f9a56 }), yellow: lambert({ color: 0xe2b007 }), white: lambert({ color: 0xf2f2f2 }), mixed: lambert({ color: 0xb06a60 }), amber: lambert(), rock: lambert() };
  private ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }); private blueMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
  private vessels = new Map<number, { g: THREE.Group; v: Vessel; focus: boolean }>(); private aids: { g: THREE.Object3D; x: number; y: number; b: boolean; r: number }[] = []; private swing: THREE.Mesh; private chain: THREE.Line; private trail: number[][] = []; private th: Theme = DAY;
  spots: View['spots'] = []; pin: View['pin'] = null; orbit = 0; tilt = 0; zoom = 1; private lastTouch = -9; private yaw = 0; private dist = 40; private hgt = 18; private ahead = 14; private first = true; private pr: number; private mode: CamMode = 'chase';

  constructor(renderer: THREE.WebGLRenderer, sim: Sim, low: boolean) {
    this.sim = sim; this.renderer = renderer; this.pr = Math.min(devicePixelRatio, low ? 1.5 : 2);
    const w = sim.world; this.water = new Water(w); this.terrain = new Terrain(w); this.own = ownBoat(this.m.body, this.m.glass, this.m.deck); this.ghost = ownBoat(this.blueMat as never, this.blueMat as never, this.blueMat as never);
    this.sun.position.set(-0.5, 0.75, -0.35); this.scene.fog = new THREE.Fog(0xffffff, 700, 5200);
    this.scene.add(this.water.mesh, this.terrain.group, buildStructures(w, this.m.pier), buildBridges(w, this.m.bridge, this.m.gate), this.own, this.ghost, this.pathFar.mesh, this.pathNear.mesh, this.wake.mesh, this.hemi, this.sun);
    for (const a of w.meta.navaids) { const g = navaid(!!a.b, this.m[a.k], this.m.pier); this.aids.push({ g, x: a.x, y: a.y, b: !!a.b, r: 1800 }); }
    const ring = new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2), rock = new THREE.DodecahedronGeometry(1, 0);
    for (const h of w.meta.hazards) { const g = new THREE.Group(), q = new THREE.Mesh(ring, this.ringMat); q.scale.setScalar(h.r + 2); q.position.y = 0.5; q.renderOrder = 2; g.add(q); if (h.awash) { const k = new THREE.Mesh(rock, this.m.rock); k.scale.set(h.r * 0.6, 1.5, h.r * 0.5); g.add(k); } this.aids.push({ g, x: h.x, y: h.y, b: false, r: 420 }); }
    for (const a of this.aids) { a.g.position.set(a.x, 0, -a.y); a.g.visible = false; this.scene.add(a.g); }
    this.swing = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96).rotateX(-Math.PI / 2), this.blueMat); this.swing.visible = false; this.chain = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x7b858d })); this.chain.frustumCulled = false; this.scene.add(this.swing, this.chain); this.theme(DAY);
  }

  theme(t: Theme) {
    this.th = t; const m = this.m; this.scene.background = new THREE.Color(t.sky); (this.scene.fog as THREE.Fog).color.set(t.sky); this.water.theme(t); this.terrain.theme(t);
    m.body.color.set(t.own); m.ghost.color.set(t.ghost); m.ghostD.color.set(t.ghost).multiplyScalar(0.72); m.focus.color.set(t.focus); m.focusD.color.set(t.focus).multiplyScalar(0.7); m.pier.color.set(t.pier); m.bridge.color.set(t.bridge); m.gate.color.set(t.gate); m.amber.color.set(t.amber); m.rock.color.set(t.pier).multiplyScalar(0.7);
    this.ringMat.color.set(t.amber); this.blueMat.color.set(t.path); this.wake.mat.color.set(t.name === 'day' ? 0xffffff : 0x8fa3b2); this.hemi.intensity = t.amb; this.sun.intensity = t.sun; this.first = true;
  }
  setHour(h: number) { const t = sunAt(h)[1] > 0.1 ? DAY : NIGHT; if (t !== this.th) this.theme(t); }
  setCam(m: CamMode) { this.mode = m; this.orbit = this.tilt = 0; }
  resize(w: number, h: number) { this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 58 : 46; this.cam.setViewOffset(w, h, 0, Math.min(h * 0.1, 90), w, h); /* keeps the boat clear of the bottom cards */ }
  drag(dx: number, dy: number) { this.orbit = wrap(this.orbit - dx * 0.006); this.tilt = clamp(this.tilt + dy * 0.004, -0.35, 1.1); this.lastTouch = performance.now() / 1000; }

  render(pose: Pose, lead: number, dt: number) {
    const { sim, th } = this, b = sim.boat, ap = sim.ap, t = sim.t, env = sim.env(), sea = env.sea, H = (x: number, y: number) => waveHeight(x, y, t, sea * sim.world.shelter(x, y)), now = performance.now() / 1000, sp = Math.hypot(b.vx, b.vy);
    this.water.update(pose.x, pose.y, t, sea); this.terrain.update(pose.x, pose.y, this.first ? 2000 : 3); this.first = false;
    this.own.position.set(pose.x, pose.z + 0.05, -pose.y); this.own.rotation.set(pose.pitch, -pose.h, -pose.roll, 'YXZ');

    for (const v of sim.traffic.list) {
      const d = Math.hypot(v.x - pose.x, v.y - pose.y), range = v.kind === 'ship' ? 5000 : v.kind === 'ferry' ? 3000 : v.kind === 'log' ? 420 : 1700; let e = this.vessels.get(v.id);
      if (d > range) { if (e) e.g.visible = false; continue; }
      const f = ap.focus?.id === v.id;
      if (!e || e.focus !== f) { if (e) this.scene.remove(e.g); const M = v.kind === 'log' ? [this.m.amber, this.m.amber] : f ? [this.m.focus, this.m.focusD] : [this.m.ghost, this.m.ghostD]; e = { g: vessel(v.kind, v.len, v.beam, M[0], M[1]), v, focus: f }; this.vessels.set(v.id, e); this.scene.add(e.g); }
      const x = v.x + v.vx * lead, y = v.y + v.vy * lead, big = v.kind === 'ship' ? 0 : v.kind === 'ferry' ? 0.3 : 0.8, z = H(x, y) * big; e.g.visible = true; e.g.position.set(x, v.kind === 'whale' ? Math.sin(t * 0.25 + v.id) * 1.1 - 0.5 : z, -y); e.g.rotation.set(big ? (H(x + Math.sin(v.h) * 4, y + Math.cos(v.h) * 4) - z) * 0.12 : 0, -v.h, v.kind === 'sailboat' ? 0.16 : 0, 'YXZ');
    }
    for (const a of this.aids) { const d = Math.hypot(a.x - pose.x, a.y - pose.y); a.g.visible = d < a.r; if (a.g.visible && a.b) { a.g.position.y = H(a.x, a.y) * 0.8; a.g.rotation.z = Math.sin(t * 1.3 + a.x) * 0.07 * sea; } }

    // Path ribbon: the locally planned trajectory in solid blue, the rest of the route fading out ahead of it.
    const near: number[][] = [], far: number[][] = [], rb = ap.ribbon, stopping = ap.engaged && (sim.ap.target < 0.3 || ap.braking);
    if (rb.length > 4) {
      let acc = 0; const pts: number[][] = [[pose.x, pose.y]]; for (let i = 2; i < rb.length; i += 2) if ((rb[i] - pose.x) * Math.sin(pose.h) + (rb[i + 1] - pose.y) * Math.cos(pose.h) > 5 || i > 12) pts.push([rb[i], rb[i + 1]]);
      for (let i = 1; i < pts.length && near.length < 148; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 3.5)); for (let k = i === 1 ? 0 : 1; k <= n && near.length < 148; k++) { const s = acc + (L * k) / n; near.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, 1.9, clamp(1.15 - s / 330, 0, 1) * clamp((s - 5) / 4, 0, 1) * 0.95]); } acc += L; }
    }
    if (ap.path && (ap.engaged ? ap.phase === 'cruise' || ap.phase === 'undock' : true)) for (let s = ap.s + (near.length ? 60 : 0), k = 0; s < ap.path.length && k < 148; s += 9, k++) { const [x, y] = ap.path.at(s); far.push([x, y, 0.8, 0.5 * clamp(1 - k / 148, 0, 1) * clamp(k / 6, 0.1, 1)]); }
    this.pathNear.mat.color.set(stopping ? 0x8b969f : th.path); this.pathFar.mat.color.set(th.path); 
    // The shader flattens waves with distance, so do the same here and lift the strips a little more far out.
    const F = (lift: number) => (x: number, y: number) => { const d = Math.hypot(x - pose.x, y - pose.y); return H(x, y) * clamp(1.25 - d / 420, 0, 1) + lift + d * 0.0035; }; this.pathNear.set(near, F(0.45)); this.pathFar.set(far, F(0.35));

    const tr = this.trail, last = tr.at(-1), stern = [pose.x - Math.sin(pose.h) * 5.6, pose.y - Math.cos(pose.h) * 5.6]; if (!last || Math.hypot(last[0] - stern[0], last[1] - stern[1]) > 2.5) tr.push([...stern, t, sp]); while (tr.length > 88 || (tr[0] && t - tr[0][2] > 26)) tr.shift();
    this.wake.set([...tr.map((p) => [p[0], p[1], 1.2 + (t - p[2]) * 0.42, clamp(1 - (t - p[2]) / 24, 0, 1) ** 1.6 * clamp(p[3] / 9, 0, 0.6)]), [...stern, 1.2, clamp(sp / 9, 0, 0.6)]], F(0.12));

    const goal = ap.goal, dockGoal = goal?.mode === 'dock' && Math.hypot(goal.x - pose.x, goal.y - pose.y) < 420 ? goal : null; this.ghost.visible = !!dockGoal; if (dockGoal) { const q = dockGoal.berth, hd = Math.abs(wrap(q.h - pose.h)) < Math.PI / 2 ? q.h : q.h + Math.PI; this.ghost.position.set(q.x, 0.1, -q.y); this.ghost.rotation.set(0, -hd, 0); }
    const an = sim.anchor; this.swing.visible = this.chain.visible = !!an; if (an) { this.swing.position.set(an.x, 0.5, -an.y); this.swing.scale.setScalar(an.horiz + BOAT.length); const p = this.chain.geometry.attributes.position as THREE.BufferAttribute; p.setXYZ(0, pose.x + Math.sin(pose.h) * 6, 1.5, -(pose.y + Math.cos(pose.h) * 6)); p.setXYZ(1, pose.x + (an.x - pose.x) * 0.7, -0.6, -(pose.y + (an.y - pose.y) * 0.7)); p.needsUpdate = true; }

    // Camera: pulls back with speed, moves overhead for close-quarters work.
    const close = ['align', 'dock', 'undock', 'anchor-approach', 'anchor-set'].includes(ap.phase) || (sim.world.structDist(pose.x, pose.y, 20) < 14 && sp < 2.5), k = 1 - Math.exp(-dt * 1.4), top = this.mode === 'top';
    this.dist += ((top ? 14 : close ? 22 : 25 + sp * 0.6) - this.dist) * k; this.hgt += ((top ? 95 : close ? 27 : 10 + sp * 0.25) - this.hgt) * k; this.ahead += ((top ? 8 : close ? 3 : 15 + sp * 0.9) - this.ahead) * k;
    if (now - this.lastTouch > 6) { this.orbit *= 1 - k * 0.6; this.tilt *= 1 - k * 0.6; }
    this.yaw = this.yaw + wrap(pose.h - this.yaw) * (1 - Math.exp(-dt * 2.2)); const a = this.yaw + this.orbit, R = this.dist * this.zoom, el = this.tilt, hh = Math.max(5, this.hgt * this.zoom * (1 + el * 1.6)), rr = R * Math.cos(clamp(el, 0, 1.2));
    this.cam.position.set(pose.x - Math.sin(a) * rr, hh, -(pose.y - Math.cos(a) * rr)); const f = this.ahead * Math.max(0, Math.cos(this.orbit)); this.cam.lookAt(pose.x + Math.sin(a) * f, 1.5, -(pose.y + Math.cos(a) * f)); this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.cam);
  }
}
