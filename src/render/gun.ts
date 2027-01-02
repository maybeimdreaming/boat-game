// What a deck gun (sim/gun.ts) looks like: the gun on the foredeck, tracers, sparks and spouts of water. Nothing here is drawn, or costs anything,
// while nobody fires. All the rounds of a room are two draws, out of lists that are made once.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MOUNT, RATE } from '../sim/gun.ts';
import type { Burst } from '../sim/gun.ts';
import type { BoatId } from '../sim/boats.ts';

/** A boat as she is drawn in this picture. */
export interface Deck { boat: BoatId; x: number; y: number; z: number; h: number; pitch?: number; roll?: number }
/** What a round is on its way to, wherever that has got to by now. */
export type Spot = { x: number; y: number; h: number; z: number } | null;

const POOL = 160, FAST = 900, LONG = 13, UP = 0.62; // tracers are slower than the real thing, or nobody would see them
const TRACER = 1, FLASH = 2, SPARK = 3, SPOUT = 4, PUFF = 5;
/** How the shader draws each: a streak, a column of water, a burst of light, a puff of smoke. */
const STREAK = 0, COLUMN = 1, BURST = 2, CLOUD = 3;
interface Bit { kind: number; /** Seconds until it starts, and how far in it is. */ wait: number; t: number; life: number; /** Whose gun it came from. */ from: number; /** Who it's for, and where on her. */ to: number; ahead: number; across: number; x: number; y: number; z: number; ex: number; ey: number; ez: number }

/** Every round in the air and what it does where it lands, for whichever view is on. */
export class Rounds {
  private bits: Bit[] = Array.from({ length: POOL }, () => ({ kind: 0, wait: 0, t: 0, life: 0, from: 0, to: 0, ahead: 0, across: 0, x: 0, y: 0, z: 0, ex: 0, ey: 0, ez: 0 })); private next = 0;
  /** How many there are. */ live = 0; /** Called where one lands on a hull. */ onHit: ((x: number, y: number) => void) | null = null;
  private take(kind: number, wait: number, life: number): Bit { const b = this.bits[this.next]; this.next = (this.next + 1) % POOL; if (!b.kind) this.live++; b.kind = kind; b.wait = wait; b.t = 0; b.life = life; b.to = 0; return b; }
  fire(from: number, [, n, a, d, to, k, ahead, across]: Burst) {
    for (let i = 0; i < n; i++) {
      const hit = i < k, q = this.take(TRACER, i / RATE, 1), way = a + (hit ? 0 : (i % 2 ? 0.02 : -0.02)), far = hit || !to ? d : d + 30; Object.assign(q, { from, to: hit ? to : 0, ahead, across, ex: Math.sin(way) * far, ey: Math.cos(way) * far, ez: hit ? 0.9 : 0 }); const f = this.take(FLASH, i / RATE, 0.06); f.from = from; f.ex = a; f.ey = 1.45;
    }
  }
  /** `deck` and `spot` say where somebody is now. */
  step(dt: number, deck: (id: number) => Deck | null, spot: (id: number) => Spot) {
    if (!this.live) return; for (const b of this.bits) {
      if (!b.kind) continue; if (b.wait > 0) { if ((b.wait -= dt) > 0) continue; }
      if (b.kind === TRACER) {
        if (b.t === 0) { const s = deck(b.from); if (!s) { this.drop(b); continue; } const [f, up] = MOUNT[s.boat], x0 = s.x + Math.sin(s.h) * f, y0 = s.y + Math.cos(s.h) * f; b.x = x0; b.y = y0; b.z = s.z + up + UP; b.ex += x0; b.ey += y0; b.life = Math.max(0.04, Math.hypot(b.ex - x0, b.ey - y0) / FAST); }
        if (b.to) { const v = spot(b.to); if (v) { const s = Math.sin(v.h), c = Math.cos(v.h); b.ex = v.x + s * b.ahead + c * b.across; b.ey = v.y + c * b.ahead - s * b.across; b.ez = v.z + 0.9; } else b.to = 0; }
        if ((b.t += dt) < b.life) continue; const { to, ex, ey, ez, x, y } = b; this.drop(b);
        if (to) { this.onHit?.(ex, ey); const p = this.take(PUFF, 0, 0.7); p.x = ex; p.y = ey; p.z = ez; p.ez = 0.9; for (let i = 0; i < 3; i++) { const q = this.take(SPARK, 0, 0.16 + 0.05 * i), w = Math.atan2(x - ex, y - ey) + (i - 1) * 0.9, r = 1.6 + i * 0.5; q.x = ex; q.y = ey; q.z = ez; q.ex = Math.sin(w) * r; q.ey = Math.cos(w) * r; q.ez = 0.7 + 0.5 * i; } }
        else { const q = this.take(SPOUT, 0, 0.7); q.x = ex; q.y = ey; q.z = 0; q.ez = 1.5 + (this.next % 5) * 0.2; }
      } else { if (b.kind === FLASH && b.t === 0) { const s = deck(b.from); if (!s) { this.drop(b); continue; } const [f, up] = MOUNT[s.boat], r = b.ey; b.x = s.x + Math.sin(s.h) * f + Math.sin(b.ex) * r; b.y = s.y + Math.cos(s.h) * f + Math.cos(b.ex) * r; b.z = s.z + up + UP; if (this.next % 2) { const q = this.take(PUFF, 0.02, 0.45); q.x = b.x; q.y = b.y; q.z = b.z; q.ez = 0.5; } } if ((b.t += dt) >= b.life) this.drop(b); }
    }
  }
  private drop(b: Bit) { b.kind = 0; this.live--; }
  clear() { for (const b of this.bits) b.kind = 0; this.live = 0; }
  /** Puts them into the two lists. `glow` takes what is bright, `wet` the water. */
  fill(glow: THREE.InstancedMesh, wet: THREE.InstancedMesh) {
    let g = 0, w = 0; if (this.live) for (const b of this.bits) {
      if (!b.kind || b.wait > 0 || !b.t) continue; const u = Math.min(1, b.t / b.life), seed = (b.x * 7.13 + b.y * 3.7) % 10;
      if (b.kind === TRACER) { const dx = b.ex - b.x, dy = b.ey - b.y, dz = b.ez - b.z, d = Math.hypot(dx, dy, dz) || 1, head = Math.min(d, u * d + 2), half = Math.min(LONG, head) / 2, m = (head - half) / d; put(glow, g++, b.x + dx * m, b.y + dy * m, b.z + dz * m, (dx / d) * half, (dy / d) * half, (dz / d) * half, 0.11, 1, 0.62, 0.22, 7, STREAK, 0, 1); }
      else if (b.kind === FLASH) put(glow, g++, b.x, b.y, b.z, 0, 0, 1, 0.85 - 0.25 * u, 1, 0.66, 0.28, 7, BURST, seed + b.life * 9, 1 - u);
      else if (b.kind === SPARK) put(glow, g++, b.x + b.ex * u, b.y + b.ey * u, b.z + b.ez * u - 1.2 * u * u, b.ex * 0.16, b.ey * 0.16, b.ez * 0.16, 0.07, 1, 0.55, 0.2, 6, STREAK, 0, 1 - u);
      else if (b.kind === PUFF) put(wet, w++, b.x, b.y, b.z + 0.5 * u, 0, 0, 1, b.ez * (0.35 + 0.9 * Math.sqrt(u)), 0.5, 0.5, 0.52, 1, CLOUD, seed + u * 0.4, 0.55 * (1 - u));
      else { const k = Math.sin(Math.PI * Math.sqrt(u)) * b.ez; put(wet, w++, b.x, b.y, k * 0.5 - 0.05, 0, 0, k * 0.5 + 0.05, 0.3 + 0.5 * u, 0.92, 0.96, 1, 1, COLUMN, seed - u * 0.7, 1 - u * u); }
    }
    for (const [m, n] of [[glow, g], [wet, w]] as const) { m.visible = n > 0; m.count = n; if (!n) continue; for (const a of [m.instanceMatrix, m.instanceColor!]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }
  }
}
/** One of them at (x, y, z) in the world: half of it runs along (lx, ly, lz), and it is `w` either side of that. What the matrix has no use for carries its shape, a number of its own, and how much of it is left. */
function put(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, lx: number, ly: number, lz: number, w: number, r: number, g: number, b: number, k: number, shape: number, seed: number, fade: number) {
  const a = m.instanceMatrix.array, c = m.instanceColor!.array, o = i * 16, X = lx, Y = lz, Z = -ly, l = Math.hypot(X, Y, Z) || 1, up = Math.abs(Y) > l * 0.9; let sx = up ? 1 : -Z, sy = 0, sz = up ? 0 : X; const s = Math.hypot(sx, sz) || 1; sx /= s; sz /= s;
  const tx = (Y * sz - Z * sy) / l, ty = (Z * sx - X * sz) / l, tz = (X * sy - Y * sx) / l; a[o] = sx * w; a[o + 1] = sy * w; a[o + 2] = sz * w; a[o + 3] = shape; a[o + 4] = tx * w; a[o + 5] = ty * w; a[o + 6] = tz * w; a[o + 7] = seed; a[o + 8] = X; a[o + 9] = Y; a[o + 10] = Z; a[o + 11] = fade; a[o + 12] = x; a[o + 13] = z; a[o + 14] = -y; a[o + 15] = 1;
  c[i * 3] = r * k; c[i * 3 + 1] = g * k; c[i * 3 + 2] = b * k;
}

/** Everything in the air faces the camera, and is soft at its edges. Nothing gets thinner than about a pixel. */
const paint = (bright: boolean, day: { value: number }) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: bright ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uDay: day },
  vertexShader: `varying vec2 vU; varying vec3 vC, vS;
    void main() { vU = position.xy; vC = instanceColor; vS = vec3(instanceMatrix[0].w, instanceMatrix[1].w, instanceMatrix[2].w);
      vec4 c = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0); vec3 a = (viewMatrix * vec4(instanceMatrix[2].xyz, 0.0)).xyz, n = normalize(a), s = cross(n, normalize(c.xyz)); float w = max(length(instanceMatrix[0].xyz), -c.z * 0.0011), l = length(s); s = l > 0.001 ? s / l : vec3(1.0, 0.0, 0.0);
      if (vS.x > 1.5) c.xy += position.xy * w; else c.xyz += a * position.y + (vS.x < 0.5 ? n * w * position.y : vec3(0.0)) + s * w * position.x; gl_Position = projectionMatrix * c; }`,
  fragmentShader: `uniform float uDay; varying vec2 vU; varying vec3 vC, vS;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
    void main() { float x = abs(vU.x), r = length(vU), a; vec3 c = vC * uDay;
      if (vS.x < 0.5) { float core = exp(-x * x * 22.0); a = (core + 0.25 * exp(-x * x * 5.0)) * smoothstep(-1.0, 0.5, vU.y) * smoothstep(1.0, 0.86, vU.y); c = mix(c, vec3(c.r), core * 0.6); }
      else if (vS.x < 1.5) { float t = vU.y * 0.5 + 0.5, n = noise(vec2(vU.x * 3.0 + vS.y * 5.0, t * 5.0 + vS.y * 6.0)) * 0.6 + noise(vec2(vU.x * 9.0, t * 12.0 + vS.y * 9.0)) * 0.4, wide = mix(0.28, 0.95, t * t) + 0.5 * smoothstep(0.16, 0.0, t); a = smoothstep(wide, wide * 0.3, x) * smoothstep(0.1, 0.55, n + 0.5 - t * 0.75) * smoothstep(0.0, 0.05, t) * 0.9; }
      else if (vS.x < 2.5) { float k = atan(vU.y, vU.x), s = pow(abs(cos(k * 2.5 + vS.y)), 8.0); a = exp(-r * r * mix(16.0, 4.5, s)) * smoothstep(1.0, 0.6, r); c = mix(c, vec3(c.r), exp(-r * r * 30.0) * 0.8); }
      else { float n = noise(vU * 2.2 + vS.y * 3.0) * 0.65 + noise(vU * 5.0 + vS.y * 7.0) * 0.35; a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.8); }
      gl_FragColor = vec4(c, clamp(a * vS.z, 0.0, 1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });

const tube = (r: number, l: number, x: number, y: number, z: number, lie = true) => { const g = new THREE.CylinderGeometry(r, r, l, 10); if (lie) g.rotateX(Math.PI / 2); return g.translate(x, y, z); }, box = (w: number, h: number, l: number, x: number, y: number, z: number, lean = 0) => { const g = new THREE.BoxGeometry(w, h, l); if (lean) g.rotateX(lean); return g.translate(x, y, z); };
/** The guns and the rounds in one scene. */
export class GunScene {
  readonly all = new THREE.Group(); private glow: THREE.InstancedMesh; private wet: THREE.InstancedMesh; private foot: THREE.BufferGeometry; private top: THREE.BufferGeometry; private steel = new THREE.MeshStandardMaterial({ color: 0x3b4147, roughness: 0.55, metalness: 0.35 }); private day = { value: 1 }; private guns = new Map<number, { g: THREE.Group; top: THREE.Mesh }>();
  /** Everything is here once this is made, so it can be readied ahead of the first shot. */
  constructor() {
    const g = new THREE.PlaneGeometry(2, 2), list = (m: THREE.Material) => { const i = new THREE.InstancedMesh(g, m, POOL); i.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 3).fill(1), 3); for (const a of [i.instanceMatrix, i.instanceColor]) a.setUsage(THREE.DynamicDrawUsage); i.frustumCulled = false; i.count = 0; i.visible = false; i.renderOrder = 53; return i; };
    this.glow = list(paint(true, { value: 1 })); this.wet = list(paint(false, this.day)); this.foot = mergeGeometries([tube(0.24, 0.06, 0, 0.03, 0, false), tube(0.075, 0.5, 0, 0.28, 0, false), tube(0.13, 0.08, 0, 0.52, 0, false)])!;
    this.top = mergeGeometries([box(0.16, 0.2, 0.62, 0, UP, 0), tube(0.032, 0.95, 0, UP + 0.03, -0.75), tube(0.055, 0.5, 0, UP + 0.03, -0.55), tube(0.05, 0.1, 0, UP + 0.03, -1.22), box(0.24, 0.2, 0.26, 0.2, UP - 0.02, 0.02), box(0.34, 0.5, 0.025, -0.27, UP + 0.06, -0.28, 0.14), box(0.34, 0.5, 0.025, 0.27, UP + 0.06, -0.28, 0.14), box(0.03, 0.05, 0.3, -0.09, UP - 0.02, 0.42), box(0.03, 0.05, 0.3, 0.09, UP - 0.02, 0.42)])!;
    this.all.add(this.glow, this.wet);
  }
  /** One gun more, for readying or for somebody's foredeck. */
  private make() { const g = new THREE.Group(), top = new THREE.Mesh(this.top, this.steel); g.add(new THREE.Mesh(this.foot, this.steel), top); this.all.add(g); return { g, top }; }
  /** Something of each kind, to be sent to the graphics card before it's needed. */
  sample() { const { g } = this.make(); this.guns.set(-1, { g, top: g.children[1] as THREE.Mesh }); g.visible = false; return this.all; }
  /** `decks`: who has a gun out, and which way it points from north. `light`: how bright the day is, 0 to 1. */
  update(rounds: Rounds, decks: ReadonlyMap<number, Deck & { way: number }>, light: number) {
    for (const [id, m] of this.guns) if (!decks.has(id)) { if (id === -1) m.g.visible = false; else { this.all.remove(m.g); this.guns.delete(id); } }
    for (const [id, d] of decks) { let m = this.guns.get(id); if (!m) this.guns.set(id, (m = this.make())); const [f, up] = MOUNT[d.boat]; m.g.position.set(0, up, -f); m.g.rotation.set(0, 0, 0); m.g.updateMatrix(); turn.set(d.pitch ?? 0, -d.h, -(d.roll ?? 0), 'YXZ'); q.setFromEuler(turn); m.g.position.applyQuaternion(q).add(p.set(d.x, d.z, -d.y)); m.g.quaternion.copy(q); m.top.rotation.y = d.h - d.way; m.g.visible = true; }
    this.day.value = 0.1 + 0.9 * light; rounds.fill(this.glow, this.wet);
  }
  dispose() { this.all.removeFromParent(); for (const o of [this.foot, this.top, this.steel, this.glow.geometry, this.glow.material as THREE.Material, this.wet.material as THREE.Material]) o.dispose(); this.glow.dispose(); this.wet.dispose(); this.guns.clear(); }
}
const turn = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3();
