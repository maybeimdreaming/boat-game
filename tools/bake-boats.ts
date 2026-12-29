// Bakes the boats for everyone but the player: those tied up at marinas and those of others in a room. `node tools/bake-boats.ts`
// builds each boat as the game does, joins it into one model, and thins that out three times: for close by, across a harbour and far
// off. src/render/real/otherboats.ts reads the files. Run it again after changing the look of a boat; test/otherboats.test.ts says when.
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { drawing } from '../src/render/level.ts';
import { S } from '../src/render/real/finish.ts';
import type { Lamp } from '../src/render/real/finish.ts';
import { STRIDE, UNIT } from '../src/render/real/otherboats.ts';
import type { Entry, Fend, Piece } from '../src/render/real/otherboats.ts';
import { BOATS } from '../src/sim/boats.ts';
import type { BoatId } from '../src/sim/boats.ts';

/** The most triangles each distance may take, and how far, in metres, a surface may stray from where it was. */
const LODS = [{ name: 'near', tris: 24_000, stray: 0.008 }, { name: 'mid', tris: 6_000, stray: 0.05 }, { name: 'far', tris: 1_300, stray: 0.25 }] as const;

/** Enough of a page for the boats to be built without one. */
export function pretend() {
  const g = globalThis as unknown as Record<string, unknown>; const ctx: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' || k === 'getImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true, apply: () => ctx });
  const was = [g.document, g.location, drawing.level] as const; g.document = { createElement: () => ({ getContext: () => ctx, style: {} }) }; g.location = { search: '?look=next' }; drawing.level = 'balanced';
  return () => { g.document = was[0]; g.location = was[1]; drawing.level = was[2]; };
}

interface Soup { pos: number[]; nor: number[]; col: number[]; am: number[]; uv: number[]; ix: number[]; glass: { pos: number[]; nor: number[]; ix: number[] } }
/** Everything on a boat that stays put on her, in one heap. */
export async function gather(id: BoatId, hullColor: number): Promise<{ soup: Soup; lamps: Lamp[]; fend: Fend[] }> {
  const { Yacht } = await import('../src/render/real/yacht.ts'), y = new Yacht(id, { hullColor } as never), s: Soup = { pos: [], nor: [], col: [], am: [], uv: [], ix: [], glass: { pos: [], nor: [], ix: [] } }, uber = (y as unknown as { uber: THREE.Material }).uber, screen = (y as unknown as { screen: THREE.Material }).screen;
  y.group.updateMatrixWorld(true); const v = new THREE.Vector3(), nm = new THREE.Matrix3(), dark = new THREE.Color(0x05080b);
  y.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o instanceof THREE.SkinnedMesh || !o.visible) return; for (let p = o.parent; p; p = p.parent) if (!p.visible || p === y.skipper.mesh || p === y.artifact.group) return;
    const g = o.geometry as THREE.BufferGeometry, P = g.attributes.position, N = g.attributes.normal, kind = o.material === uber ? 0 : o.material === y.pane ? 1 : o.material === screen ? 2 : 3; if (kind === 3) return; const t = kind === 1 ? s.glass : s, base = t.pos.length / 3; nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); t.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); t.nor.push(v.x, v.y, v.z); if (kind === 1) continue;
      if (kind === 2) { s.col.push(dark.r, dark.g, dark.b); s.am.push(0.08, 0, 1, S.plain); s.uv.push(0, 0); continue; }
      const C = g.attributes.color, A = g.attributes.aM, T = g.attributes.uv; s.col.push(C.getX(i), C.getY(i), C.getZ(i)); s.am.push(A.getX(i), A.getY(i), A.getZ(i), A.getW(i)); s.uv.push(T?.getX(i) ?? 0, T?.getY(i) ?? 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) t.ix.push(g.index.getX(i) + base); else for (let i = 0; i < P.count; i++) t.ix.push(i + base);
  });
  const lamps = y.group.userData.lamps as Lamp[], fend = (y as unknown as { fend: Fend[] }).fend.map(({ x, y, z, s }) => ({ x, y, z, s })); y.dispose(); return { soup: s, lamps, fend };
}
const srgb = (v: number) => Math.round(255 * THREE.MathUtils.clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0, 1)), byte = (v: number) => Math.round(255 * THREE.MathUtils.clamp(v, 0, 1)), GREY = 0x9a9a9a, OTHER = 0xb0b0b0;

/** One boat's vertices, thinned: positions in twentieths of a millimetre and the rest in bytes. */
function pack(s: Soup, hull: Uint8Array, base: number, ix: Uint32Array) {
  const seen = new Map<string, number>(), out: number[][] = [], at = new Uint32Array(ix.length), row = new DataView(new ArrayBuffer(STRIDE));
  ix.forEach((i, n) => {
    for (let k = 0; k < 3; k++) { row.setInt16(k * 2, Math.round(s.pos[i * 3 + k] / UNIT), true); row.setInt8(8 + k, Math.round(s.nor[i * 3 + k] * 127)); const c = s.col[i * 3 + k]; row.setUint8(12 + k, srgb(hull[i] ? c / base / 2 : c)); }
    const w = s.am[i * 4 + 3], kind = Math.floor(w + 0.5); row.setUint8(6, kind); row.setUint8(7, byte(Math.max(0, w - kind) / 0.44)); row.setUint8(11, hull[i]); row.setUint8(15, byte(s.am[i * 4])); row.setUint8(16, byte(s.am[i * 4 + 1])); row.setUint8(17, byte(s.am[i * 4 + 2]));
    for (let k = 0; k < 2; k++) row.setInt16(18 + k * 2, THREE.MathUtils.clamp(Math.round(s.uv[i * 2 + k] * 1000), -32767, 32767), true); row.setInt16(22, 0, true);
    const b = [...new Uint8Array(row.buffer)], key = String.fromCharCode(...b); let j = seen.get(key); if (j === undefined) { j = out.length; seen.set(key, j); out.push(b); } at[n] = j;
  });
  return { v: new Uint8Array(out.flat()), ix: at };
}
function thin(pos: Float32Array, like: Float32Array, n: number, weights: number[], ix: Uint32Array, tris: number, stray: number) {
  const [a, err] = MeshoptSimplifier.simplifyWithAttributes(ix, pos, 3, like, n, weights, null, Math.min(tris * 3, ix.length), stray, ['ErrorAbsolute', 'Prune', 'Permissive']); return { ix: a, err };
}

/** The highest thing over the middle of the boat, a little abaft it, where a flagpole can stand. */
function roof(s: Soup): [number, number] {
  let best: [number, number] = [2, 0.5]; for (let z = 0.5; z > -3.2; z -= 0.25) { let top = 0; for (let t = 0; t < s.ix.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => s.ix[t + k] * 3), P = s.pos, d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]); if (Math.abs(d) < 1e-9) continue; const u = ((P[b + 2] - P[c + 2]) * (0.03 - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d, w = ((P[c + 2] - P[a + 2]) * (0.03 - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d; if (u >= 0 && w >= 0 && u + w <= 1) top = Math.max(top, u * P[a + 1] + w * P[b + 1] + (1 - u - w) * P[c + 1]); } if (top > 1.9) { best = [Math.round(top * 100) / 100, z]; break; } } return best;
}
export async function measure(id: BoatId) { const { soup, lamps, fend } = await gather(id, GREY), low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9]; for (let i = 0; i < soup.pos.length; i++) { low[i % 3] = Math.min(low[i % 3], soup.pos[i]); high[i % 3] = Math.max(high[i % 3], soup.pos[i]); } const r = (a: number[]) => a.map((x) => Math.round(x * 100) / 100); return { soup, lamps, fend, from: { tris: soup.ix.length / 3, low: r(low), high: r(high) } }; }

async function bake() {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]); const undo = pretend(), files = [{ list: [] as Entry[], data: [] as Uint8Array[], n: 0 }, { list: [] as Entry[], data: [] as Uint8Array[], n: 0 }];
  for (const { id } of BOATS) {
    const { soup: s, lamps, fend, from } = await measure(id), { soup: b } = await gather(id, OTHER), g = new THREE.Color(GREY).r, o = new THREE.Color(OTHER).r, nv = s.pos.length / 3, hull = new Uint8Array(nv);
    // Paint that changes with the colour of the hull is kept as a share of it.
    for (let i = 0; i < nv; i++) hull[i] = Math.abs(b.col[i * 3] / Math.max(1e-6, s.col[i * 3]) - o / g) < 0.02 && s.col[i * 3] > 0.02 ? 1 : 0;
    const pos = new Float32Array(s.pos), like = new Float32Array(nv * 9); for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { like[i * 9 + k] = s.nor[i * 3 + k]; like[i * 9 + 3 + k] = Math.sqrt(s.col[i * 3 + k]); } like[i * 9 + 6] = s.am[i * 4]; like[i * 9 + 7] = s.am[i * 4 + 1]; like[i * 9 + 8] = Math.floor(s.am[i * 4 + 3] + 0.5) / 8; }
    const top = roof(s), entries = files.map(() => ({ id, from, lamps, fend, roof: top, lods: [] }) as Entry);
    LODS.forEach(({ name, tris, stray }, l) => {
      const f = files[l ? 1 : 0], k = 0.012 * (l + 1), put = (raw: Uint8Array, stride: number, ix: Uint32Array): Piece => {
        const [remap, count] = MeshoptEncoder.reorderMesh(ix, true, true), v = new Uint8Array(count * stride); for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) v.set(raw.subarray(i * stride, (i + 1) * stride), remap[i] * stride);
        const ev = MeshoptEncoder.encodeVertexBuffer(v, count, stride), ei = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(ix.buffer, ix.byteOffset, ix.byteLength), ix.length, 4), p: Piece = { v: [f.n, ev.length, count], i: [f.n + ev.length, ei.length, ix.length] }; f.data.push(ev, ei); f.n += ev.length + ei.length; return p;
      };
      let src = s, ph = hull, P = pos, L = like, ix0 = new Uint32Array(s.ix);
      if (name === 'far') { // The windows close up: too small to look through, they are one more dark, shiny part.
        const m = s.glass.pos.length / 3; src = { ...s, pos: [...s.pos, ...s.glass.pos], nor: [...s.nor, ...s.glass.nor], col: [...s.col], am: [...s.am], uv: [...s.uv, ...new Array(m * 2).fill(0)], ix: [...s.ix, ...s.glass.ix.map((i) => i + nv)] }; for (let i = 0; i < m; i++) { src.col.push(0.004, 0.007, 0.01); src.am.push(0.06, 0.1, 1, S.plain); }
        ph = new Uint8Array(nv + m); ph.set(hull); P = new Float32Array(src.pos); L = new Float32Array((nv + m) * 9); L.set(like); for (let i = nv; i < nv + m; i++) { for (let e = 0; e < 3; e++) { L[i * 9 + e] = src.nor[i * 3 + e]; L[i * 9 + 3 + e] = 0.08; } L[i * 9 + 6] = 0.06; } ix0 = new Uint32Array(src.ix);
      }
      const t = thin(P, L, 9, [k, k, k, k * 2, k * 2, k * 2, k, k, k * 2], ix0, tris, stray), got = pack(src, ph, g, t.ix), body = put(got.v, STRIDE, got.ix); let glass: Piece | null = null;
      if (name !== 'far' && s.glass.ix.length) { const gp = new Float32Array(s.glass.pos), q = thin(gp, new Float32Array(s.glass.nor), 3, [k, k, k], new Uint32Array(s.glass.ix), l ? 400 : 1500, stray), raw = new Uint8Array(q.ix.length * 12), d = new DataView(raw.buffer), at = new Map<number, number>(), ix = new Uint32Array(q.ix.length); q.ix.forEach((i, n) => { let j = at.get(i); if (j === undefined) { j = at.size; at.set(i, j); for (let e = 0; e < 3; e++) { d.setInt16(j * 12 + e * 2, Math.round(s.glass.pos[i * 3 + e] / UNIT), true); d.setInt8(j * 12 + 8 + e, Math.round(s.glass.nor[i * 3 + e] * 127)); } } ix[n] = j; }); glass = put(raw.subarray(0, at.size * 12), 12, ix); }
      entries[l ? 1 : 0].lods.push({ body, glass }); console.log(id, name, body.i[2] / 3, 'triangles', body.v[2], 'corners, strays', t.err.toFixed(3), 'glass', (glass?.i[2] ?? 0) / 3);
    });
    entries.forEach((e, i) => files[i].list.push(e));
  }
  undo(); files.forEach(({ list, data, n }, i) => { let head = Buffer.from(JSON.stringify(list)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(head.length); const name = `../public/data/boats-${i ? 'far' : 'near'}.bin`; fs.writeFileSync(new URL(name, import.meta.url), Buffer.concat([len, head, ...data])); console.log(name, Math.round((n + head.length) / 1024), 'KB'); });
}
if (process.argv[1]?.endsWith('bake-boats.ts')) await bake();
