// The driving visualisation: a chase camera over a muted world, with the planned path drawn on the water.
import * as THREE from 'three';
import { BOAT, clamp, wrap } from '../sim/world.ts';
import { waveHeight } from '../sim/physics.ts';
import type { Sim } from '../sim/sim.ts';
import { FOUND } from '../sim/reader.ts';
import type { Vessel } from '../sim/traffic.ts';
import { DAY, NIGHT } from './theme.ts';
import type { Theme } from './theme.ts';
import { Water } from './simple-water.ts';
import { Terrain, batch, buildBridges, buildStructures } from './terrain.ts';
import { sights } from './sights.ts';
import { spanDecks } from './spans.ts';
import type { CamMode, Pose, View } from './view.ts';
import { sunAt } from './view.ts';
import { clay, navaid, ownBoat, vessel } from './models.ts';
import { round } from './real/shapes.ts';
import { BridgeModel } from './drawbridge.ts';
import { Rain } from './rain.ts';
import { Bags } from './bags.ts';
import type { Rides } from '../sim/rides.ts';
import { REACH, RIDE } from './hazards.ts';
import { isSmall } from '../sim/traffic.ts';

const SPREAD = 1.9; // how much wider than the band its soft glow reaches
/** A strip laid along the water surface. The path glows, with crisp rims and a slow pulse; the wake is feathered. */
class Strip {
  readonly mesh: THREE.Mesh; readonly color = new THREE.Color(); private mat: THREE.ShaderMaterial; private pos: Float32Array; private at: Float32Array; private x: Float32Array; private y: Float32Array; private max: number; private glow: boolean; private g = new THREE.BufferGeometry();
  constructor(max: number, order: number, glow: boolean) {
    this.max = max; this.glow = glow; this.pos = new Float32Array(max * 15); this.at = new Float32Array(max * 15); this.x = new Float32Array(max); this.y = new Float32Array(max); const ix: number[] = [];
    for (let i = 0; i < max - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k; ix.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aA', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setIndex(ix);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uC: { value: this.color }, uFlow: { value: 0 } }, vertexShader: 'attribute vec3 aA; varying vec3 vA; void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uC; uniform float uFlow; varying vec3 vA; void main() { float a; vec3 c = uC;
        ${glow ? `float x = abs(vA.x) * ${SPREAD.toFixed(2)}, e = max(fwidth(x), 0.02), body = smoothstep(1.0 + e, 1.0 - e, x), rim = smoothstep(0.50, 0.97, x) * body, line = smoothstep(0.90 - e, 0.95, x) * body, halo = pow(clamp((${SPREAD.toFixed(2)} - x) / ${(SPREAD - 1).toFixed(2)}, 0.0, 1.0), 2.4) * (1.0 - body), run = pow(max(0.0, 0.5 + 0.5 * sin((vA.y - uFlow - x * 3.2) * 0.224)), 7.0), grey = 1.0 - clamp((max(uC.r, max(uC.g, uC.b)) - min(uC.r, min(uC.g, uC.b))) * 1.6, 0.0, 1.0);
        c = mix(uC, mix(vec3(0.22, 0.60, 1.0), vec3(0.8), grey), clamp(rim * 0.22 + line * 0.45 + run * 0.30 * body, 0.0, 1.0)); a = vA.z * (body * (0.66 + 0.10 * rim + 0.20 * line + 0.12 * run) + halo * 0.34);` : 'float x = abs(vA.x); a = vA.z * pow(max(1.0 - x, 0.0), 1.3);'}
        gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
        #include <colorspace_fragment>
      }` }); this.mesh = new THREE.Mesh(this.g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }
  /** pts: [x, y, halfWidth, alpha] per node. `s0` and `flow` move the pulse along the strip. */
  set(pts: number[][], height: (x: number, y: number) => number, s0 = 0, flow = 0) {
    const n = Math.min(pts.length, this.max), Xs = this.x, Ys = this.y; let s = s0; for (let i = 0; i < n; i++) { Xs[i] = pts[i][0]; Ys[i] = pts[i][1]; } round(Xs, Ys, n, this.glow ? 7 : 2);
    for (let i = 0; i < n; i++) {
      const j = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), L = Math.hypot(Xs[q] - Xs[j], Ys[q] - Ys[j]) || 1, nx = (Ys[q] - Ys[j]) / L, ny = -(Xs[q] - Xs[j]) / L, w = pts[i][2] * (this.glow ? SPREAD : 1), end = this.glow ? Math.min(1, (n - 1 - i) / 12) : 1; if (i) s += Math.hypot(Xs[i] - Xs[j], Ys[i] - Ys[j]);
      for (let t = 0; t < 5; t++) { const o = (i * 5 + t) * 3, v = t / 2 - 1, X = Xs[i] + nx * w * v, Y = Ys[i] + ny * w * v; this.pos[o] = X; this.pos[o + 1] = height(X, Y); this.pos[o + 2] = -Y; this.at[o] = v; this.at[o + 1] = s; this.at[o + 2] = pts[i][3] * end * end * (3 - 2 * end); }
    }
    this.g.setDrawRange(0, Math.max(0, n - 1) * 24); this.g.attributes.position.needsUpdate = this.g.attributes.aA.needsUpdate = true; this.mesh.visible = n > 1; this.mat.uniforms.uFlow.value = flow % 1122.05;
  }
}

/** The clear, schematic view: muted shapes and the plan, nothing else. */
export class SimpleView implements View {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(46, 1, 1, 9000);
  private sim: Sim; private water: Water; private terrain: Terrain; private own: THREE.Group; private ghost: THREE.Group; private pathNear = new Strip(150, 3, true); private pathFar = new Strip(150, 2, true); private wake = new Strip(92, 1, false);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x9aa4ad, 1.5); private sun = new THREE.DirectionalLight(0xffffff, 2);
  private m = { body: clay(), glass: clay({ color: 0x22272d }), deck: clay({ color: 0xb9aa94 }), ghost: clay(), ghostD: clay(), focus: clay(), focusD: clay(), pier: clay(), bridge: clay(), gate: clay(), red: clay({ color: 0xd33b32 }), green: clay({ color: 0x1f9a56 }), yellow: clay({ color: 0xe2b007 }), white: clay({ color: 0xf2f2f2 }), mixed: clay({ color: 0xb06a60 }), amber: clay(), rock: clay() };
  private ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }); private blueMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
  private vessels = new Map<number, { g: THREE.Group; v: Vessel; focus: boolean; kind: Vessel['kind'] }>(); private aids: { g: THREE.Object3D; x: number; y: number; b: boolean; r: number }[] = []; private dome: THREE.Mesh; private domeU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } }; private swing: THREE.Mesh; private chain: THREE.Line; private spans: BridgeModel[]; private rain = new Rain(true); private murk = 0; private sight = 14_000; private grey = new THREE.Color(); private trail: number[][] = []; private th: Theme = DAY;
  spots: View['spots'] = []; pin: View['pin'] = null; orbit = 0; tilt = 0; zoom = 1; private lastTouch = -9; private yaw = 0; private dist = 40; private hgt = 18; private ahead = 14; private first = true; private pr: number; private mode: CamMode = 'chase';

  constructor(renderer: THREE.WebGLRenderer, sim: Sim, low: boolean) {
    this.sim = sim; this.renderer = renderer; this.pr = Math.min(devicePixelRatio, low ? 1.5 : 2);
    const w = sim.world; this.water = new Water(w); this.terrain = new Terrain(w); this.own = ownBoat(this.m.body, this.m.glass, this.m.deck); this.ghost = ownBoat(this.blueMat, this.blueMat, this.blueMat, false);
    this.sun.position.set(-0.5, 0.75, -0.35); this.scene.fog = new THREE.Fog(0xffffff, 700, 5200);
    // A quiet studio backdrop: the horizon carries the light, the sky falls away above it.
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: this.domeU, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww; }', fragmentShader: 'uniform vec3 a, b; varying vec3 vD; void main() { float h = max(normalize(vD).y, 0.0), n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor = vec4(mix(a, b, 1.0 - exp(-h * 5.5)), 1.0);\n#include <colorspace_fragment>\ngl_FragColor.rgb += (n - 0.5) / 180.0; }' })); this.dome.frustumCulled = false; this.dome.renderOrder = -5; this.scene.add(this.dome);
    this.scene.add(this.water.mesh, this.terrain.group, buildStructures(w, this.m.pier), buildBridges(w, this.m.bridge, this.m.gate), batch(spanDecks(w), this.m.bridge), sights(w, { white: this.m.white, dark: this.m.glass, red: this.m.red, steel: this.m.bridge, wood: this.m.deck, blue: this.m.focus, teal: this.m.pier, pink: this.m.pier, yellow: this.m.yellow }).group, this.own, this.ghost, this.pathFar.mesh, this.pathNear.mesh, this.wake.mesh, this.hemi, this.sun, this.rain.mesh);
    this.bags = new Bags(this.m.glass, this.own); this.scene.add(this.bags.group);
    this.spans = sim.bridges.list.map((b) => new BridgeModel(b, { steel: this.m.bridge, road: this.m.focus, stone: this.m.pier, glass: this.m.glass, stripe: this.m.white })); for (const s of this.spans) this.scene.add(s.group);
    for (const a of w.meta.navaids) { const g = navaid(!!a.b, this.m[a.k], this.m.pier); this.aids.push({ g, x: a.x, y: a.y, b: !!a.b, r: 1800 }); }
    const ring = new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2), rock = new THREE.DodecahedronGeometry(1, 0);
    for (const h of w.meta.hazards) { const g = new THREE.Group(), q = new THREE.Mesh(ring, this.ringMat); q.scale.setScalar(h.r + 2); q.position.y = 0.5; q.renderOrder = 2; g.add(q); if (h.awash) { const k = new THREE.Mesh(rock, this.m.rock); k.scale.set(h.r * 0.6, 1.5, h.r * 0.5); g.add(k); } this.aids.push({ g, x: h.x, y: h.y, b: false, r: 420 }); }
    for (const a of this.aids) { a.g.position.set(a.x, 0, -a.y); a.g.visible = false; this.scene.add(a.g); }
    this.swing = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96).rotateX(-Math.PI / 2), this.blueMat); this.swing.visible = false; this.chain = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x7b858d })); this.chain.frustumCulled = false; this.scene.add(this.swing, this.chain); this.theme(DAY);
  }

  theme(t: Theme) {
    this.th = t; const m = this.m; this.domeU.a.value.set(t.sky); this.domeU.b.value.set(t.zen); (this.scene.fog as THREE.Fog).color.set(t.sky); this.water.theme(t); this.terrain.theme(t);
    m.body.color.set(t.own); m.ghost.color.set(t.ghost); m.ghostD.color.set(t.ghost).multiplyScalar(t.name === 'day' ? 0.5 : 0.36); m.focus.color.set(t.focus); m.focusD.color.set(t.focus).multiplyScalar(0.45); m.pier.color.set(t.pier); m.bridge.color.set(t.bridge); m.gate.color.set(t.gate); m.amber.color.set(t.amber); m.rock.color.set(t.pier).multiplyScalar(0.7);
    this.ringMat.color.set(t.amber); this.blueMat.color.set(t.path); this.wake.color.set(t.name === 'day' ? 0xffffff : 0x8fa3b2); this.hemi.intensity = t.amb; this.sun.intensity = t.sun; this.first = true;
  }
  setHour(h: number) { const t = sunAt(h)[1] > 0.1 ? DAY : NIGHT; if (t !== this.th) this.theme(t); }
  private bags: Bags; rides: Rides | null = null;
  private shake = 0; jolt(_x: number, _y: number, k: number) { this.shake = Math.max(this.shake, k); }
  artifact() { /* her cabin is solid here, so there is nothing to see */ }
  setCam(m: CamMode) { this.mode = m; this.orbit = this.tilt = 0; }
  resize(w: number, h: number) { this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 58 : 46; this.cam.setViewOffset(w, h, 0, Math.min(h * 0.1, 90), w, h); /* keeps the boat clear of the bottom cards */ }
  drag(dx: number, dy: number) { this.orbit = wrap(this.orbit - dx * 0.006); this.tilt = clamp(this.tilt + dy * 0.004, -0.35, 1.1); this.lastTouch = performance.now() / 1000; }

  /** Greys the sky and draws the distance in, as far as the weather has. */
  private weather(dt: number, wx: number, wy: number) {
    const w = this.sim.weather; if (!w) return; const l = w.here, k = 1 - Math.exp(-dt * 0.9), day = this.th.name === 'day'; this.murk += (Math.max(l.cloud > 0.35 ? (l.cloud - 0.35) / 0.65 : 0, l.fog) - this.murk) * k; this.sight += (l.sight - this.sight) * k;
    const f = this.scene.fog as THREE.Fog, g = this.murk; this.grey.set(day ? 0xa9b3ba : 0x1b202b); f.color.set(this.th.sky).lerp(this.grey, g * 0.75); this.domeU.a.value.copy(f.color); this.domeU.b.value.set(this.th.zen).lerp(this.grey, g * 0.8); f.far = Math.min(5200, this.sight * 1.05); f.near = Math.min(700, f.far * 0.1); this.water.haze(f.color, f.far); this.hemi.intensity = this.th.amb * (1 - 0.18 * g); this.sun.intensity = this.th.sun * (1 - 0.55 * g);
    this.rain.update(dt, this.cam.position, l.rain, wx, wy, day ? 0.62 : 0.8);
  }
  render(pose: Pose, lead: number, dt: number) {
    const { sim, th } = this, b = sim.boat, ap = sim.ap, t = sim.t, env = sim.env(), sea = env.sea, H = (x: number, y: number) => waveHeight(x, y, t, sea * sim.world.shelter(x, y)), now = performance.now() / 1000, sp = Math.hypot(b.vx, b.vy);
    this.weather(dt, env.wx, env.wy); this.water.update(pose.x, pose.y, t, sea); this.terrain.update(pose.x, pose.y, this.first ? 2000 : 3); this.first = false;
    this.own.position.set(pose.x, pose.z + 0.05, -pose.y); this.own.rotation.set(pose.pitch, -pose.h, -pose.roll, 'YXZ');

    // This view is what the driver knows, so other vessels are drawn only where a camera has them, or has just lost them.
    for (const [id, e] of this.vessels) { const k = sim.eyes.tracks.get(id); if (k && k.looks > 1) continue; e.g.visible = false; if (!k && id >= FOUND) { this.scene.remove(e.g); this.vessels.delete(id); e.g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); } }
    for (const v of sim.eyes.list) {
      const d = Math.hypot(v.x - pose.x, v.y - pose.y), range = REACH[v.kind] ? Math.min(5000, REACH[v.kind]!) : v.kind === 'ship' ? 5000 : v.kind === 'ferry' ? 3000 : v.kind === 'log' ? 420 : 1700; let e = this.vessels.get(v.id);
      if (d > range) { if (e) e.g.visible = false; continue; }
      const f = ap.focus?.id === v.id;
      if (!e || e.focus !== f || e.kind !== v.kind) { if (e) { this.scene.remove(e.g); e.g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); } const M = v.kind === 'log' ? [this.m.amber, this.m.amber] : isSmall(v.kind) || v.kind === 'swimmer' ? [this.m.amber, this.m.focusD] : f ? [this.m.focus, this.m.focusD] : [this.m.ghost, this.m.ghostD]; e = { g: vessel(v.kind, v.len, v.beam, M[0], M[1]), v, focus: f, kind: v.kind }; if (isSmall(v.kind) || v.kind === 'swimmer') { const o = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 32).rotateX(-Math.PI / 2), this.ringMat); o.scale.setScalar(Math.max(2.4, v.len * 0.68)); o.position.y = 0.4; o.renderOrder = 2; e.g.add(o); } /* low in the water and easily missed */ this.vessels.set(v.id, e); this.scene.add(e.g); }
      const x = v.x + v.vx * lead, y = v.y + v.vy * lead, big = RIDE[v.kind] ?? (v.kind === 'ship' ? 0 : v.kind === 'ferry' ? 0.3 : 0.8), z = H(x, y) * big; e.g.visible = true; e.g.position.set(x, v.kind === 'whale' ? Math.sin(t * 0.25 + v.id) * 1.1 - 0.5 : z, -y); e.g.rotation.set(big ? (H(x + Math.sin(v.h) * 4, y + Math.cos(v.h) * 4) - z) * 0.12 : 0, -v.h, v.kind === 'sailboat' ? 0.16 : 0, 'YXZ');
    }
    for (const a of this.aids) { const d = Math.hypot(a.x - pose.x, a.y - pose.y); a.g.visible = d < a.r; if (a.g.visible && a.b) { a.g.position.y = H(a.x, a.y) * 0.8; a.g.rotation.z = Math.sin(t * 1.3 + a.x) * 0.07 * sea; } }

    for (const s of this.spans) s.update(now); this.bags.update(this.rides, t, H);

    // Path ribbon: the locally planned trajectory in solid blue, the rest of the route fading out ahead of it.
    const near: number[][] = [], far: number[][] = [], rb = ap.ribbon, stopping = ap.engaged && (sim.ap.target < 0.3 || ap.braking);
    if (rb.length > 4) {
      let acc = 0; const pts: number[][] = [[pose.x, pose.y]]; for (let i = 2; i < rb.length; i += 2) if ((rb[i] - pose.x) * Math.sin(pose.h) + (rb[i + 1] - pose.y) * Math.cos(pose.h) > 5 || i > 12) pts.push([rb[i], rb[i + 1]]);
      for (let i = 1; i < pts.length && near.length < 148; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 3.5)); for (let k = i === 1 ? 0 : 1; k <= n && near.length < 148; k++) { const s = acc + (L * k) / n; near.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, 1.9, clamp(1.15 - s / 330, 0, 1) * clamp((s - 5) / 4, 0, 1) * 0.95]); } acc += L; }
    }
    if (ap.path && (ap.engaged ? ap.phase === 'cruise' || ap.phase === 'undock' : true)) for (let s = ap.s + (near.length ? 60 : 0), k = 0; s < ap.path.length && k < 148; s += 9, k++) { const [x, y] = ap.path.at(s); far.push([x, y, 0.8, 0.5 * clamp(1 - k / 148, 0, 1) * clamp(k / 6, 0.1, 1)]); }
    this.pathNear.color.set(stopping ? 0x8b969f : th.path); this.pathFar.color.set(th.path); 
    // The shader flattens waves with distance, so do the same here and lift the strips a little more far out.
    const F = (lift: number) => (x: number, y: number) => { const d = Math.hypot(x - pose.x, y - pose.y); return H(x, y) * clamp(1.25 - d / 420, 0, 1) + lift + d * 0.0035; }; this.pathNear.set(near, F(0.45), sim.stats.distance, now * (4 + sp * 0.5) + sim.stats.distance); this.pathFar.set(far, F(0.35), ap.s, now * 4 + ap.s);

    const tr = this.trail, stern = [pose.x - Math.sin(pose.h) * 5.6, pose.y - Math.cos(pose.h) * 5.6]; if (tr.length && Math.hypot(tr.at(-1)![0] - stern[0], tr.at(-1)![1] - stern[1]) > 60) tr.length = 0; const last = tr.at(-1); if (!last || Math.hypot(last[0] - stern[0], last[1] - stern[1]) > 2.5) tr.push([...stern, t, sp]); while (tr.length > 88 || (tr[0] && t - tr[0][2] > 26)) tr.shift();
    this.wake.set([...tr.map((p) => [p[0], p[1], 1.2 + (t - p[2]) * 0.42, clamp(1 - (t - p[2]) / 24, 0, 1) ** 1.6 * clamp(p[3] / 9, 0, 0.6)]), [...stern, 1.2, clamp(sp / 9, 0, 0.6)]], F(0.12));

    const goal = ap.goal, dockGoal = goal?.mode === 'dock' && Math.hypot(goal.x - pose.x, goal.y - pose.y) < 420 ? goal : null; this.ghost.visible = !!dockGoal; if (dockGoal) { const q = dockGoal.berth, hd = Math.abs(wrap(q.h - pose.h)) < Math.PI / 2 ? q.h : q.h + Math.PI; this.ghost.position.set(q.x, 0.1, -q.y); this.ghost.rotation.set(0, -hd, 0); }
    const an = sim.anchor; this.swing.visible = this.chain.visible = !!an; if (an) { this.swing.position.set(an.x, 0.5, -an.y); this.swing.scale.setScalar(an.horiz + BOAT.length); const p = this.chain.geometry.attributes.position as THREE.BufferAttribute; p.setXYZ(0, pose.x + Math.sin(pose.h) * 6, 1.5, -(pose.y + Math.cos(pose.h) * 6)); p.setXYZ(1, pose.x + (an.x - pose.x) * 0.7, -0.6, -(pose.y + (an.y - pose.y) * 0.7)); p.needsUpdate = true; }

    // Camera: pulls back with speed, moves overhead for close-quarters work.
    const close = ['align', 'dock', 'undock', 'anchor-approach', 'anchor-set'].includes(ap.phase) || (sim.world.structDist(pose.x, pose.y, 20) < 14 && sp < 2.5), k = 1 - Math.exp(-dt * 1.4), top = this.mode === 'top';
    this.dist += ((top ? 14 : close ? 22 : 25 + sp * 0.6) - this.dist) * k; this.hgt += ((top ? 95 : close ? 27 : 10 + sp * 0.25) - this.hgt) * k; this.ahead += ((top ? 8 : close ? 3 : 15 + sp * 0.9) - this.ahead) * k;
    if (now - this.lastTouch > 6) { this.orbit *= 1 - k * 0.6; this.tilt *= 1 - k * 0.6; }
    this.yaw = this.yaw + wrap(pose.h - this.yaw) * (1 - Math.exp(-dt * 2.2)); const a = this.yaw + this.orbit, R = this.dist * this.zoom, el = this.tilt, hh = Math.max(5, this.hgt * this.zoom * (1 + el * 1.6)), rr = R * Math.cos(clamp(el, 0, 1.2));
    this.cam.position.set(pose.x - Math.sin(a) * rr, hh, -(pose.y - Math.cos(a) * rr)); const f = this.ahead * Math.max(0, Math.cos(this.orbit)); this.cam.lookAt(pose.x + Math.sin(a) * f, 1.5, -(pose.y + Math.cos(a) * f)); if (this.shake > 0.01) { this.shake *= Math.exp(-dt * 4.5); this.cam.position.x += Math.sin(now * 61) * this.shake * 0.7; this.cam.position.y += Math.sin(now * 73) * this.shake * 0.5; }
    this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.cam);
  }
}
