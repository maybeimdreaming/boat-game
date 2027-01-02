// A boat or a bridge that has just been put together has still to reach the graphics card: its shapes, up to 12 MB of them, and now and
// then a shader that nothing has needed so far. Done with the first picture it is in, that is a stutter however slowly the thing itself
// was made. Here it all goes over a little with every picture, and the thing only joins the scene when it is there.
import * as THREE from 'three';

/** Bytes of shapes sent with one picture. */
const LOAD = 900_000;
/** Pictures to wait for a shader before drawing with it regardless. */
const PATIENCE = 90;
interface Parcel { meshes: THREE.Mesh[]; at: number; /** Lists of numbers still to go, and which of them say how corners are joined. */ lists: THREE.BufferAttribute[]; joins: Set<THREE.BufferAttribute>; programs: { isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown }[]; wait: number; done: () => void }

export class Arrivals {
  private queue: Parcel[] = []; private r: THREE.WebGLRenderer; private scene: THREE.Scene; private compile: (o: THREE.Object3D) => void; private known = new Set<string>(); private sent = new WeakSet<object>();
  // Draws nothing: a shape with no corners in its range, that owns the same lists of numbers as the real one.
  private probe = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); private probes: THREE.Mesh[] = [];
  /** `compile` starts on the shaders of an object the way the view will draw it. */
  constructor(r: THREE.WebGLRenderer, scene: THREE.Scene, compile: (o: THREE.Object3D) => void) { this.r = r; this.scene = scene; this.compile = compile; scene.add(this.probe); this.probe.frustumCulled = false; this.probe.geometry.setDrawRange(0, 0); this.probes.push(this.probe); /* so that its own shader is there from the start */ }
  get waiting() { return this.queue.length; }
  /** Sends `o` ahead. `done` is called when it can be drawn without a stop. */
  add(o: THREE.Object3D, done: () => void) {
    const meshes: THREE.Mesh[] = [], lists: THREE.BufferAttribute[] = [], joins = new Set<THREE.BufferAttribute>(), take = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined, join = false) => { if (!a || (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || this.sent.has(a)) return; this.sent.add(a); lists.push(a as THREE.BufferAttribute); if (join) joins.add(a as THREE.BufferAttribute); };
    o.traverse((m) => { if (!(m as THREE.Mesh).isMesh) return; const i = m as THREE.InstancedMesh; meshes.push(i); for (const a of Object.values(i.geometry.attributes)) take(a as THREE.BufferAttribute); take(i.geometry.index, true); take(i.instanceMatrix); take(i.instanceColor); });
    this.queue.push({ meshes, at: 0, lists, joins, programs: [], wait: 0, done });
  }
  /** One picture's worth, before it is drawn. */
  step() {
    for (const p of this.probes) { this.scene.remove(p); this.unhook(p); } this.probes.length = 0; const q = this.queue[0]; if (!q) return; let load = 0;
    while (q.at < q.meshes.length) { const m = q.meshes[q.at++]; if (!this.look(m)) continue; const had = new Set(this.r.info.programs); this.compile(m); for (const p of this.r.info.programs ?? []) if (!had.has(p)) q.programs.push(p as unknown as Parcel['programs'][0]); return; /* one shader at a time */ }
    while (q.lists.length && (!load || load + q.lists[0].array.byteLength < LOAD)) { const a = q.lists.shift()!; load += a.array.byteLength; this.send(a, q.joins.has(a)); }
    if (load) return; if (q.wait++ < PATIENCE && q.programs.some((p) => !p.isReady())) return;
    for (const p of q.programs) { p.getUniforms(); p.getAttributes(); } this.queue.shift(); q.done();
  }
  /** Whether a material is worn in a way not seen before. */
  private look(m: THREE.Mesh): boolean { let any = false; for (const t of [m.material].flat()) { const i = m as unknown as THREE.InstancedMesh & { isBatchedMesh?: boolean }, k = `${t.id}|${i.isInstancedMesh ? 1 : 0}${i.instanceColor ? 1 : 0}${i.isBatchedMesh ? 1 : 0}${(m as unknown as THREE.SkinnedMesh).isSkinnedMesh ? 1 : 0}${m.geometry.attributes.color?.itemSize ?? 0}${m.geometry.attributes.tangent ? 1 : 0}${m.receiveShadow ? 1 : 0}`; if (!this.known.has(k)) { this.known.add(k); any = true; } } return any; }
  private send(a: THREE.BufferAttribute, join: boolean) {
    const g = new THREE.BufferGeometry(); if (join) g.setIndex(a); else g.setAttribute('a0', a); g.setDrawRange(0, 0); const p = new THREE.Mesh(g, this.probe.material); p.frustumCulled = false; p.matrixAutoUpdate = false; this.scene.add(p); this.probes.push(p);
  }
  /** Lets go of a probe without the lists it borrowed, which a `dispose` would take off the card. */
  private unhook(p: THREE.Mesh) { for (const k of Object.keys(p.geometry.attributes)) p.geometry.deleteAttribute(k); p.geometry.setIndex(null); p.geometry.dispose(); }
  clear() { for (const p of this.probes) { this.scene.remove(p); this.unhook(p); } this.probes.length = this.queue.length = 0; }
}
