// Everything that holds the boat in place: lines made fast to cleats on the pier, the charging post and its cable, and the
// anchor with its chain.
import * as THREE from 'three';
import { Fused, S, vesselFinish } from './finish.ts';
import { at, box, cyl, limb } from './shapes.ts';
import type { P3 } from './shapes.ts';
import type { World } from '../../sim/world.ts';
import type { Sim } from '../../sim/sim.ts';
import type { Berth } from '../../sim/berths.ts';
import { stationAt, stations } from '../../sim/stations.ts';
import type { Pose } from '../view.ts';

const UP = new THREE.Vector3(0, 1, 0), T = new THREE.Vector3(), N1 = new THREE.Vector3(), N2 = new THREE.Vector3(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q90 = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2), ONE = new THREE.Vector3(1, 1, 1), S62 = new THREE.Vector3(0.62, 0.62, 0.62), P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), P2 = new THREE.Vector3();
/** A round rope hung between two points. Rebuilt each frame, because one end is always moving. */
class Rope {
  readonly mesh: THREE.Mesh; private n: number; private r: number; private p: Float32Array; private q: Float32Array; private pts: THREE.Vector3[];
  constructor(r: number, m: THREE.Material, n = 18) {
    this.n = n; this.r = r; const K = 7, g = new THREE.BufferGeometry(), ix: number[] = [], uv: number[] = []; this.p = new Float32Array((n + 1) * K * 3); this.q = new Float32Array((n + 1) * K * 3); this.pts = Array.from({ length: n + 1 }, () => new THREE.Vector3());
    for (let i = 0; i <= n; i++) for (let j = 0; j < K; j++) { uv.push(i, j / K); if (i < n) { const a = i * K + j, b = i * K + ((j + 1) % K); ix.push(a, b, a + K, b, b + K, a + K); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.q, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.visible = false;
  }
  /** From a to b sagging by `sag` metres, drawn only as far as `k` of the way, never below `floor`. */
  set(a: THREE.Vector3, b: THREE.Vector3, sag: number, k = 1, floor = -9) {
    const n = this.n, K = 7; for (let i = 0; i <= n; i++) { const t = (i / n) * k; this.pts[i].lerpVectors(a, b, t); this.pts[i].y = Math.max(floor, this.pts[i].y - 4 * t * (1 - t) * sag); }
    for (let i = 0; i <= n; i++) { const c = this.pts[i]; T.subVectors(this.pts[Math.min(n, i + 1)], this.pts[Math.max(0, i - 1)]).normalize(); N1.crossVectors(T, Math.abs(T.y) > 0.95 ? P0.set(1, 0, 0) : UP).normalize(); N2.crossVectors(T, N1); for (let j = 0; j < K; j++) { const w = (j / K) * 6.2832, s = Math.sin(w), o = Math.cos(w), e = (i * K + j) * 3; for (const [d, v] of [[0, 'x'], [1, 'y'], [2, 'z']] as const) { const m = N1[v] * o + N2[v] * s; this.q[e + d] = m; this.p[e + d] = c[v] + m * this.r; } } }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.normal.needsUpdate = true; this.mesh.visible = true;
  }
}
const twist = (a: string, b: string, n = 5) => { const c = document.createElement('canvas'); c.width = 32; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = a; g.fillRect(0, 0, 32, 64); g.strokeStyle = b; g.lineWidth = 5; for (let i = -n; i < n * 2; i++) { g.beginPath(); g.moveTo(0, i * 16); g.lineTo(32, i * 16 + 16); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1); return t; };

const POSTS = 60, LINKS = 90;
export class Moorings {
  readonly group = new THREE.Group(); /** The anchor itself, in the boat's own frame. */ readonly anchor: THREE.Mesh;
  private lines: { rope: Rope; k: number }[] = []; private cable: Rope; private cableK = 0; private pads: THREE.InstancedMesh; private coils: THREE.InstancedMesh; private posts: THREE.InstancedMesh; private chain: THREE.InstancedMesh; private out = 0; private hook = { x: 0, y: 0, depth: 5, horiz: 20 }; private berth: Berth | null = null; private cleats: P3[]; private bow: P3; private socket: P3; private side = 1; private posted: Berth[] = []; private seen = 0; private checked: Berth | null = null;
  private woolMat: THREE.MeshStandardMaterial; private woolTex: THREE.CanvasTexture; private cableMat: THREE.MeshStandardMaterial;
  constructor(cleats: P3[], bow: P3, w: World, socket: P3 = [1.86, 1.12, 3.0]) {
    this.cleats = cleats; this.bow = bow; this.socket = socket; this.woolTex = twist('#efeadb', '#c3b695'); const wool = (this.woolMat = new THREE.MeshStandardMaterial({ map: this.woolTex, roughness: 0.92 })), steel = { c: 0xc9d0d4, r: 0.28, m: 1 }, zinc = { c: 0xa8b0b5, r: 0.42, m: 0.9 }, fin = vesselFinish();
    for (let i = 0; i < 4; i++) { const rope = new Rope(0.021, wool); this.lines.push({ rope, k: 0 }); this.group.add(rope.mesh); } this.cableMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.55 }); this.cable = new Rope(0.032, this.cableMat, 26); this.group.add(this.cable.mesh);
    // A horn cleat bolted to the pier, the turns of rope around one, and the charging post.
    const horn = new Fused().add(zinc, limb([[0, 0.17, -0.24], [0, 0.135, 0], [0, 0.17, 0.24]], [0.016, 0.034, 0.016], 0.9, 12, 8), at(cyl(0.024, 0.032, 0.13, 10), 0, 0.065, -0.07), at(cyl(0.024, 0.032, 0.13, 10), 0, 0.065, 0.07), at(box(0.12, 0.016, 0.34, 0.006), 0, 0.01, 0)).geometry(); this.pads = this.many(horn, fin, 4);
    const tor = (rx: number, rz: number, y: number, tilt: number) => at(new THREE.TorusGeometry(1, 0.021 / rx, 7, 24).rotateX(Math.PI / 2).scale(rx, rx * 0.95, rz), 0, y, 0, 0, tilt); const coil = new Fused().add({ c: 0xece6d4, r: 0.95 }, tor(0.052, 0.12, 0.045, 0), tor(0.055, 0.125, 0.085, 0.1), limb([[0.045, 0.10, -0.15], [0, 0.185, 0], [-0.045, 0.10, 0.15]], [0.02, 0.02, 0.02], 1, 12, 7), limb([[-0.045, 0.10, -0.15], [0, 0.20, 0], [0.045, 0.10, 0.15]], [0.02, 0.02, 0.02], 1, 12, 7), tor(0.17, 0.17, 0.025, 0), tor(0.13, 0.13, 0.03, 0.4)).geometry(); this.coils = this.many(coil, fin, 8);
    const post = new Fused().add({ c: 0xf0f2f3, r: 0.32, k: 1 }, at(box(0.36, 1.42, 0.24, 0.07), 0, 0.75, 0)).add({ c: 0x14171b, r: 0.12, k: 1 }, at(box(0.27, 0.34, 0.02, 0.01), 0, 1.20, 0.122)).add({ c: 0x20d070, r: 0.4, s: S.green }, at(box(0.27, 0.028, 0.015, 0.005), 0, 0.97, 0.122)).add({ c: 0xffffff, r: 0.4, s: S.white }, at(box(0.30, 0.02, 0.18, 0.005), 0, 1.475, 0)).add({ c: 0x23272d, r: 0.7 }, at(box(0.46, 0.07, 0.34, 0.02), 0, 0.03, 0), at(cyl(0.05, 0.05, 0.10, 14), 0.2, 0.86, 0, 0, 0, Math.PI / 2)).geometry(); this.posts = this.many(post, fin, POSTS);
    // Chain: stretched rings, every second one turned on edge.
    this.chain = this.many(new Fused().add(zinc, new THREE.TorusGeometry(0.036, 0.0105, 6, 12).scale(0.8, 1.45, 1)).geometry(), fin, LINKS);
    // A scoop anchor with a roll bar: the shank lies in the bow roller, the fluke hangs under it.
    const by = bow[1], bz = bow[2]; const fl = new THREE.BufferGeometry(); { const V: number[] = [], I: number[] = [], n = 8; for (let i = 0; i <= n; i++) for (let j = 0; j <= 6; j++) { const u = i / n, w = 0.20 * Math.sqrt(u) * (1 - 0.32 * u), x = (j / 3 - 1) * w; V.push(x, by - 0.36 + u * 0.40 + Math.abs(x) * 0.35, bz - 0.14 - u * 0.24 + Math.abs(x) * 0.5); if (i < n && j < 6) { const a = i * 7 + j; I.push(a, a + 1, a + 7, a + 1, a + 8, a + 7, a, a + 7, a + 1, a + 1, a + 7, a + 8); } } fl.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); fl.setIndex(I); fl.computeVertexNormals(); }
    this.anchor = new Fused().add(steel, at(box(0.035, 0.055, 0.72, 0.012), 0, by + 0.115, bz - 0.06, 0.06), limb([[0, by + 0.11, bz - 0.38], [0, by + 0.02, bz - 0.47], [0, by - 0.10, bz - 0.38]], [0.026, 0.03, 0.022], 1, 10, 8), limb([[-0.15, by + 0.02, bz - 0.33], [-0.13, by + 0.10, bz - 0.50], [0, by + 0.14, bz - 0.56], [0.13, by + 0.10, bz - 0.50], [0.15, by + 0.02, bz - 0.33]], [0.011, 0.011, 0.011, 0.011, 0.011], 1, 20, 7)).add(steel, fl).build(fin); this.anchor.frustumCulled = false;
    // Posts stand on the pier just aft of the middle of each berth that has power.
    for (const s of stations(w)) for (const b of s.berths) this.post(w, b);
  }
  dispose() {
    for (const l of this.lines) l.rope.mesh.geometry.dispose();
    this.cable.mesh.geometry.dispose();
    this.woolMat.dispose();
    this.woolTex.dispose();
    this.cableMat.dispose();
    for (const im of [this.pads, this.coils, this.posts, this.chain]) {
      im.geometry.dispose();
      im.dispose();
    }
    this.anchor.geometry.dispose();
    this.anchor.removeFromParent();
    this.group.clear();
  }
  private many(g: THREE.BufferGeometry, m: THREE.Material, n: number) { const q = new THREE.InstancedMesh(g, m, n); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; q.count = 0; this.group.add(q); return q; }
  /** Height of the pier beside a berth. */
  deck(w: World, b: Berth) { for (const s of w.near(b.x, b.y, 7)) if (s.s.k === 'pier') return s.s.h; return 1.6; }
  /** Stands a charging post at a berth, unless there is one already. */
  private post(w: World, b: Berth) {
    if (this.posted.some((q) => Math.hypot(q.x - b.x, q.y - b.y) < 7)) return; const i = this.posted.length < POSTS ? this.posted.push(b) - 1 : POSTS - 1; this.posted[i] = b; this.pack = 0;
    M.compose(P0.set(b.x - b.ox * 3.55 - Math.sin(b.h) * 1.2, this.deck(w, b), -(b.y - b.oy * 3.55 - Math.cos(b.h) * 1.2)), Q.setFromAxisAngle(UP, Math.atan2(b.ox, -b.oy)), ONE); this.stand[i] = M.clone();
  }
  private stand: THREE.Matrix4[] = []; private pack = 0;
  /** Draws only the charging posts near enough to make out; there are dozens round the map. */
  private near(p: Pose) { let n = 0; this.posted.forEach((b, i) => { if (Math.hypot(b.x - p.x, b.y - p.y) < 700) this.posts.setMatrixAt(n++, this.stand[i]); }); this.posts.count = n; if (n > 0) this.posts.instanceMatrix.needsUpdate = true; this.pack = 30; }
  /** True while the chain is running out or coming in. */
  get running() { return this.out > 0.02 && this.out < 0.98; }

  /** `boat` is the drawn hull, already placed for this frame. */
  update(sim: Sim, p: Pose, boat: THREE.Object3D, dt: number, w: World, plugged: boolean) {
    const g = sim.ap.goal, next = sim.moored ?? (g?.mode === 'dock' ? g.berth : null); if (next && next !== this.checked) { this.checked = next; if (stationAt(w, next.x, next.y)) this.post(w, next); }
    if (--this.pack < 0) this.near(p);
    const m = sim.moored; if (m) { if (m !== this.berth) { this.berth = m; if (this.seen > 2) for (const l of this.lines) l.k = 0; else for (const l of this.lines) l.k = 1; } } this.seen++; const b = this.berth; let nc = 0, live = false;
    if (b) {
      const z = this.deck(w, b), sh = Math.sin(p.h), ch = Math.cos(p.h); if (m) this.side = -b.ox * ch + b.oy * sh > 0 ? 1 : -1;
      const dir = Math.cos(p.h - b.h) < 0 ? -1 : 1, bsh = Math.sin(b.h) * dir, bch = Math.cos(b.h) * dir;
      const run = [-2.9, 3.6, -3.6, 2.9], reach = 2.95, away = !m && Math.hypot(p.x - b.x, p.y - b.y) > 5.5;
      // Bow line first, then the stern, then the springs; let go in the opposite order.
      this.lines.forEach((l, i) => {
        const turn = i === 0 ? 0 : i === 3 ? 1 : i + 1, on = m ? (turn === 0 || this.lines[turn === 1 ? 0 : turn === 2 ? 3 : 1].k > 0.55 ? 1 : 0) : 0; l.k = away ? 0 : l.k + Math.sign(on - l.k) * Math.min(Math.abs(on - l.k), dt * (m ? 0.85 : 1.9)); if (l.k <= 0.01) { l.rope.mesh.visible = false; return; } live = true;
        const c = this.cleats[i], along = -c[2] + run[i]; P0.set(this.side * c[0], c[1], c[2]).applyMatrix4(boat.matrixWorld); P1.set(b.x + bsh * along - b.ox * reach, z + 0.10, -(b.y + bch * along - b.oy * reach)); const d = P0.distanceTo(P1); l.rope.set(P0, P1, 0.10 + Math.max(0, 0.30 - (d - 2) * 0.03), l.k, -0.05);
        M.compose(P2.copy(P1).setY(z), Q.setFromAxisAngle(UP, -b.h), ONE); this.pads.setMatrixAt(i, M); if (l.k > 0.9) { this.coils.setMatrixAt(nc++, M); M2.makeTranslation(this.side * c[0], c[1] - 0.10, c[2]).scale(S62); M.copy(boat.matrixWorld).multiply(M2); this.coils.setMatrixAt(nc++, M); }
      });
      // Power: from the post to the socket on her quarter.
      const near = this.posted.find((q) => Math.hypot(q.x - b.x, q.y - b.y) < 7), on = m && plugged && near && this.lines.every((l) => l.k > 0.9) ? 1 : 0; this.cableK += Math.sign(on - this.cableK) * Math.min(Math.abs(on - this.cableK), dt * 0.7); if (this.cableK > 0.01 && !away) { P1.set((near ?? b).x - b.ox * 3.55 - Math.sin((near ?? b).h) * 1.2, z + 0.86, -((near ?? b).y - b.oy * 3.55 - Math.cos((near ?? b).h) * 1.2)); P0.set(this.side * this.socket[0], this.socket[1], this.socket[2]).applyMatrix4(boat.matrixWorld); this.cable.set(P1, P0, 0.42, this.cableK, -0.05); } else { this.cable.mesh.visible = false; if (away) this.cableK = 0; }
      if (!m && !live && this.cableK <= 0.01) this.berth = null;
    } else for (const l of this.lines) { l.k = 0; l.rope.mesh.visible = false; }
    this.pads.count = live ? 4 : 0; this.coils.count = nc;
    if (this.pads.count > 0) this.pads.instanceMatrix.needsUpdate = true;
    if (this.coils.count > 0) this.coils.instanceMatrix.needsUpdate = true;

    // The anchor drops off the roller, takes the chain down with it, and comes home the same way.
    const an = sim.anchor; if (an) this.hook = an; this.out += Math.sign((an ? 1 : 0) - this.out) * Math.min(Math.abs((an ? 1 : 0) - this.out), dt * (an ? 0.42 : 0.30)); if (this.seen < 3 && an) this.out = 1;
    const k = this.out, H = this.hook, fall = Math.min(1, k * 2.4), drop = fall * fall * 3.4; this.anchor.visible = drop < 2.6; this.anchor.position.set(0, -drop, -Math.min(1, k * 9) * 0.32); let n = 0;
    if (k > 0.01) {
      const [bx, by, bz] = this.bow; P0.set(bx, by + 0.12, bz - 0.33).applyMatrix4(boat.matrixWorld); const dx = H.x - P0.x, dz = -H.y - P0.z, D = Math.hypot(dx, dz) || 1, taut = Math.min(1, Math.max(0, (D - H.horiz * 0.55) / (H.horiz * 0.4))), flat = Math.min(D, 2.5 + taut * 5.5) * Math.max(0, k * 2 - 1), bot = Math.max(-drop + P0.y - 0.6, -1.3), step = 0.082; let L = 0;
      // Steep and heavy when slack, drawn out toward the anchor when she lies back on it.
      const point = (t: number, v: THREE.Vector3) => v.set(P0.x + (dx / D) * flat * (t * 0.35 + 0.65 * t * t), P0.y + (bot - P0.y) * t, P0.z + (dz / D) * flat * (t * 0.35 + 0.65 * t * t)); const len = Math.hypot(flat, P0.y - bot); point(0, P1);
      for (; n < LINKS && L <= len; n++, L += step) { const a = point(L / len, P2), c = point(Math.min(1, (L + step) / len + 1e-4), T); N1.subVectors(c, a).normalize(); Q.setFromUnitVectors(UP, N1); if (n % 2) Q.multiply(Q90); M.compose(a, Q, ONE); this.chain.setMatrixAt(n, M); }
    }
    this.chain.count = n; if (n > 0) this.chain.instanceMatrix.needsUpdate = true;
  }
}
