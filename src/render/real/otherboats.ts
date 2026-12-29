// The boats of everyone but the player, in the new finish: tied up at marinas, and those of others in a room. The player's own
// boat is far too fine to draw a dozen of, so tools/bake-boats.ts thins each one out beforehand: `near` for close by, `mid` for
// across a harbour, `far` for a shape on the water. All a boat costs is one draw, two with her windows and three with fenders out.
// Until the files are in, or if they can't be had, whoever asks keeps the plain boats it has.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { boatById } from '../../sim/boats.ts';
import type { BoatId } from '../../sim/boats.ts';
import { drawing, light } from '../level.ts';
import type { Level } from '../level.ts';
import { U } from './atmosphere.ts';
import { boatFinish, boatGlass } from './boatfinish.ts';
import { Fused, S, glowSet, halos } from './finish.ts';
import type { Lamp } from './finish.ts';
import { at, cyl } from './shapes.ts';
import { teakTexture } from './textures.ts';

// ---- what the files hold ----
/** Bytes for one corner of a boat, and the size of one step of its position in metres. */
export const STRIDE = 24, UNIT = 1 / 2000;
/** Where a list of corners (`v`) or triangles (`i`) starts, how many bytes it is, and how many there are in it. */
export interface Piece { v: [number, number, number]; i: [number, number, number] }
export interface Fend { x: number; y: number; z: number; s: number }
export interface Entry { id: BoatId; /** What it was made from, to tell when the boat has changed since. */ from: { tris: number; low: number[]; high: number[] }; lamps: Lamp[]; fend: Fend[]; /** Height and place of a roof for a flagpole. */ roof: [number, number]; lods: { body: Piece; glass: Piece | null }[] }
export type Detail = 'near' | 'mid' | 'far';

/** Metres out to which each is shown. The boat you look at from the next berth is as good as the machine can take. */
export const REACH: Record<Level, { near: number; mid: number }> = { light: { near: 0, mid: 110 }, balanced: { near: 40, mid: 190 }, full: { near: 85, mid: 380 } };
export const detailAt = (d: number, level: Level = drawing.level): Detail => (d < REACH[level].near ? 'near' : d < REACH[level].mid ? 'mid' : 'far');

interface Mould { position: THREE.BufferAttribute; normal: THREE.BufferAttribute; uv: THREE.BufferAttribute; aM: THREE.BufferAttribute; index: THREE.BufferAttribute; /** Colours as they were, and which of them are a share of the colour of the hull. */ paint: Float32Array; hull: Uint8Array; glass: THREE.BufferGeometry | null; ball: THREE.Sphere; box: THREE.Box3; /** How many boats wear it. */ users: number }
interface Model { entry: Entry; near?: Mould; mid?: Mould; far?: Mould }

const straight = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
function unpack(b: Uint8Array, start: number, { body, glass }: Entry['lods'][number]): Mould {
  const take = ([o, n, count]: [number, number, number], size: number, index: boolean) => { const out = new Uint8Array(count * size), from = b.subarray(start + o, start + o + n); if (index) MeshoptDecoder.decodeIndexBuffer(out, count, size, from); else MeshoptDecoder.decodeVertexBuffer(out, count, size, from); return out; };
  const tris = (p: Piece) => { const all = new Uint32Array(take(p.i, 4, true).buffer); return new THREE.BufferAttribute(p.v[2] <= 0xffff ? new Uint16Array(all) : all, 1); };
  const n = body.v[2], d = new DataView(take(body.v, STRIDE, false).buffer), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), am = new Float32Array(n * 4), paint = new Float32Array(n * 3), hull = new Uint8Array(n), plain = light();
  for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
    const shut = d.getUint8(o + 7) / 255, dim = plain ? 1 - 0.6 * shut : 1; hull[i] = d.getUint8(o + 11); // Light has no other way to show a dark corner
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = d.getInt16(o + k * 2, true) * UNIT; nor[i * 3 + k] = d.getInt8(o + 8 + k) / 127; paint[i * 3 + k] = straight[d.getUint8(o + 12 + k)] * (hull[i] ? 2 : 1) * dim; }
    for (let k = 0; k < 3; k++) am[i * 4 + k] = d.getUint8(o + 15 + k) / 255; am[i * 4 + 3] = d.getUint8(o + 6) + (plain ? 0 : 0.44 * shut); for (let k = 0; k < 2; k++) uv[i * 2 + k] = d.getInt16(o + 18 + k * 2, true) / 1000;
  }
  let pane: THREE.BufferGeometry | null = null; if (glass) { const m = glass.v[2], g = new DataView(take(glass.v, 12, false).buffer), p = new Float32Array(m * 3), q = new Float32Array(m * 3); for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) { p[i * 3 + k] = g.getInt16(i * 12 + k * 2, true) * UNIT; q[i * 3 + k] = g.getInt8(i * 12 + 8 + k) / 127; } pane = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)).setAttribute('normal', new THREE.BufferAttribute(q, 3)).setIndex(tris(glass)); }
  const position = new THREE.BufferAttribute(pos, 3), box = new THREE.Box3().setFromBufferAttribute(position); return { position, normal: new THREE.BufferAttribute(nor, 3), uv: new THREE.BufferAttribute(uv, 2), aM: new THREE.BufferAttribute(am, 4), index: tris(body), paint, hull, glass: pane, box, ball: box.getBoundingSphere(new THREE.Sphere()), users: 0 };
}

/** Wait for this before `take`. */
export const unpacker = MeshoptDecoder.ready;
const fetched = new Map<string, Promise<Uint8Array>>();
/** One of the two files. A failure is forgotten, so the next boat asks again. */
const file = (name: 'near' | 'far') => { let p = fetched.get(name); if (!p) { p = (async () => { const r = await fetch(new URL(`data/boats-${name}.bin`, document.baseURI)); if (!r.ok) throw new Error(`boats: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); })(); fetched.set(name, p); p.catch(() => fetched.delete(name)); } return p; };

const WHITE_CORD = { c: 0xe8e4d8, r: 0.9 }, NAVY = { c: 0x1b2a40, r: 0.5, k: 0.3 }, BAND = { c: 0xe9ebec, r: 0.5, k: 0.3 };

/** Everything these boats share: their shapes, one finish, one kind of glass. Make one for a scene, and let go of it with the scene. */
export class OtherBoats {
  private models = new Map<BoatId, Model>(); private glow = glowSet(); private teak: THREE.Texture | null = null; private body: THREE.Material | null = null; private pane: THREE.Material | null = null; private owned = new Set<THREE.BufferGeometry>(); private fenders = new Map<string, THREE.BufferGeometry>(); private gone = false;
  /** Whether there is anything to show yet. */ get ready() { return this.models.size > 0; }
  /** Fetches the boats. Those for close by come second, and never on Light. */
  async load() { try { const far = await file('far'); await unpacker; this.take(far); if (drawing.level !== 'light') this.take(await file('near')); } catch { /* the plain ones stay */ } }
  /** Reads a file: the one with `near` in it adds to what the other brought. */
  take(bytes: Uint8Array) {
    if (this.gone) return; const len = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len))) as Entry[];
    for (const e of list) { const m = this.models.get(e.id) ?? { entry: e }, got = e.lods.map((l) => unpack(bytes, 4 + len, l)); if (got.length > 1) [m.mid, m.far] = got; else m.near = got[0]; for (const g of got) if (g.glass) this.owned.add(g.glass); this.models.set(e.id, m); }
  }
  entry(id: BoatId) { return this.models.get(boatById(id).id)?.entry; }
  private skins() { this.teak ??= teakTexture(drawing.level); this.body ??= boatFinish(this.glow, this.teak); this.pane ??= boatGlass(new THREE.MeshPhysicalMaterial({ color: 0x0a1218, roughness: 0.03, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.7, side: THREE.DoubleSide, depthWrite: false })); return [this.body, this.pane] as const; }
  /** One boat, her hull in this colour. Null until the shapes are in. `side` hangs her fenders out to port (-1) or starboard (1). */
  make(id: BoatId, hullColor: number, o: { side?: number; lit?: boolean } = {}): OtherBoat | null {
    const m = this.models.get(boatById(id).id); if (!m?.mid || !m.far || this.gone) return null; const [body, pane] = this.skins(); return new OtherBoat(this, m as Required<Pick<Model, 'mid' | 'far'>> & Model, new THREE.Color(hullColor), body, pane, o.side ?? 0, !!o.lit);
  }
  /** The fenders on one side of a boat, all in one. */
  hung(e: Entry, side: number): THREE.BufferGeometry {
    const key = `${e.id}${side}`, was = this.fenders.get(key); if (was) return was; const f = new Fused(); for (const { x, y, z } of e.fend.filter((q) => q.s === side)) { const h = y - 0.79; f.add(NAVY, at(new THREE.CapsuleGeometry(0.15, 0.52, 4, 10), x, h, z)).add(BAND, at(cyl(0.154, 0.154, 0.05, 10), x, h + 0.2, z), at(cyl(0.154, 0.154, 0.05, 10), x, h - 0.2, z)).add(WHITE_CORD, at(cyl(0.009, 0.009, 0.38, 4), x, h + 0.62, z)); }
    const g = f.geometry(); this.fenders.set(key, g); this.owned.add(g); return g;
  }
  keep<T extends THREE.BufferGeometry>(g: T) { this.owned.add(g); return g; }
  drop(g: THREE.BufferGeometry) { this.owned.delete(g); g.dispose(); }
  /** Cabin and running lights, once a picture. */
  update() { const night = U.uNight.value, k = 0.25 + 0.75 * night, g = this.glow; g[S.accent].set(0.05, 0.2, 0.9).multiplyScalar(0.25 + 0.75 * night); g[S.warm].set(1, 0.62, 0.3).multiplyScalar(0.12 + night * 1.4); g[S.red].set(1, 0.05, 0.03).multiplyScalar(0.3 + 6 * k); g[S.green].set(0.04, 1, 0.35).multiplyScalar(0.25 + 4 * k); g[S.white].set(1, 0.95, 0.85).multiplyScalar(0.3 + 3 * night); }
  dispose() { this.gone = true; for (const g of this.owned) g.dispose(); this.owned.clear(); this.fenders.clear(); this.models.clear(); this.body?.dispose(); this.pane?.dispose(); this.teak?.dispose(); }
}

export class OtherBoat {
  readonly group = new THREE.Group(); readonly entry: Entry; /** What is on show. */ detail: Detail | null = null;
  private from: OtherBoats; private model: Model; private color: THREE.Color; private hull: THREE.Mesh; private glass: THREE.Mesh; private fenders: THREE.Mesh | null = null; private coats = new Map<Mould, THREE.BufferGeometry>();
  constructor(from: OtherBoats, model: Model, color: THREE.Color, body: THREE.Material, pane: THREE.Material, side: number, lit: boolean) {
    this.from = from; this.model = model; this.entry = model.entry; this.color = color; this.hull = new THREE.Mesh(this.coat(model.far!), body); this.glass = new THREE.Mesh(model.mid!.glass ?? new THREE.BufferGeometry(), pane); this.hull.receiveShadow = true; this.glass.visible = false; this.glass.renderOrder = 1;
    this.group.add(this.hull, this.glass); if (side) { this.fenders = new THREE.Mesh(from.hung(model.entry, side), body); this.fenders.visible = false; this.group.add(this.fenders); } if (lit) { const h = halos(model.entry.lamps); from.keep(h.geometry); this.group.add(h); } this.show(1e9);
  }
  /** A shape in this boat's own colour. All but the colours is shared. */
  private coat(m: Mould): THREE.BufferGeometry {
    let g = this.coats.get(m); if (g) return g; const c = m.paint.slice(), { r, g: gr, b } = this.color; for (let i = 0; i < m.hull.length; i++) if (m.hull[i]) { c[i * 3] *= r; c[i * 3 + 1] *= gr; c[i * 3 + 2] *= b; }
    g = this.from.keep(new THREE.BufferGeometry()); g.setAttribute('position', m.position); g.setAttribute('normal', m.normal); g.setAttribute('uv', m.uv); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aM', m.aM); g.setIndex(m.index); g.boundingSphere = m.ball; g.boundingBox = m.box; m.users++; this.coats.set(m, g); return g;
  }
  /** The side to hang her fenders on: she may have been moved to another berth. */
  moor(side: number) { if (this.fenders) this.fenders.geometry = this.from.hung(this.entry, side); }
  /** Picks the shape for a boat `d` metres off. One on the edge between two keeps what it has. */
  show(d: number) {
    let want = detailAt(d); if (this.detail && want !== this.detail && detailAt(d * 0.93) === this.detail) want = this.detail; if (want === 'near' && !this.model.near) want = 'mid'; if (want === this.detail) return; this.detail = want;
    const m = this.model[want]!; this.hull.geometry = this.coat(m); this.hull.castShadow = want === 'near'; if (m.glass) this.glass.geometry = m.glass; this.glass.visible = !!m.glass; if (this.fenders) this.fenders.visible = want !== 'far';
  }
  /** Takes her out of the scene. What she shares stays. */
  dispose() {
    this.group.removeFromParent(); for (const [m, g] of this.coats) { if (--m.users > 0) { for (const k of ['position', 'normal', 'uv', 'aM']) g.deleteAttribute(k); g.setIndex(null); } /* only the last one out takes the shared parts along */ this.from.drop(g); }
    for (const o of this.group.children) if (o instanceof THREE.Points) this.from.drop(o.geometry); this.coats.clear();
  }
}
