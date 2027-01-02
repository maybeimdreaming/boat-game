// three.js keeps one shader for each material. Where the same material is worn by single meshes, instanced ones and batches, it
// looks the shader up again at every change from one to another, and a see-through material seen from both sides is marked as new
// twice for every picture. That came to some fifty look-ups a picture, each with a long key to put together and throw away.
// Here every way of wearing a material gets a stand-in of its own, which keeps its shader. A stand-in has nothing of its own but
// that: whatever is set on the material shows through, so nobody else needs to know about it.
import * as THREE from 'three';

interface Worn { _worn?: (THREE.Material | undefined)[]; /** Set between three's question and the drawing: to be drawn back first, then front. */ _both?: boolean }
type Draw = THREE.WebGLRenderer['renderBufferDirect'];

/** three counts its own numbers up from 0 and keeps -1 for none. */ let last = -1;
function standIn(m: THREE.Material, side?: THREE.Side): THREE.Material {
  const own = (value: unknown) => ({ value, writable: true, configurable: true, enumerable: true });
  return Object.create(m, { id: own(--last), uuid: own(`${m.uuid}${last}`), _listeners: own(undefined), _worn: own(undefined), _both: own(false), ...(side !== undefined && { side: own(side) }) }) as THREE.Material;
}
/** How an object wears its material, as far as the shader goes. */
function wear(g: THREE.BufferGeometry, o: THREE.Object3D): number {
  const i = o as THREE.InstancedMesh, b = o as THREE.BatchedMesh & { _colorsTexture?: unknown }; let k = 0;
  if (i.isInstancedMesh) k = i.instanceColor ? 2 : 1; else if (b.isBatchedMesh) k = b._colorsTexture ? 4 : 3; else if ((o as THREE.SkinnedMesh).isSkinnedMesh) k = 5;
  const c = g.attributes.color; return k + (g.attributes.tangent ? 6 : 0) + (c && c.itemSize === 4 ? 12 : 0);
}
const WAYS = 24;

/** Has a renderer draw this way from now on. */
export function flavoured(r: THREE.WebGLRenderer): void {
  const R = r as THREE.WebGLRenderer & { _flavoured?: boolean }; if (R._flavoured || !r.renderBufferDirect) return; R._flavoured = true;
  // Asked by three right before it looks at the sides: says that one pass will do, and the drawing below then makes two of it.
  THREE.Material.prototype.onBeforeRender = function (this: THREE.Material & Worn) { if (this.transparent && this.side === THREE.DoubleSide && !this.forceSinglePass) this.forceSinglePass = this._both = true; };
  const draw: Draw = r.renderBufferDirect.bind(r);
  const as = (m: THREE.Material & Worn, k: number, side?: THREE.Side): THREE.Material => {
    let l = m._worn; if (!l) { l = m._worn = []; m.addEventListener('dispose', () => { const q = m._worn; m._worn = undefined; if (q) for (const x of q) if (x && x !== m) x.dispose(); }); }
    return (l[k] ??= side === undefined && !l.includes(m) ? m : standIn(m, side));
  };
  r.renderBufferDirect = function (cam, scene, g, m, o, group) {
    const w = m as THREE.Material & Worn, onScreen = r.getRenderTarget() ? 0 : WAYS * 3, k = wear(g, o) + onScreen;
    if (w._both) { w._both = false; m.forceSinglePass = false; draw(cam, scene, g, as(w, k + WAYS, THREE.BackSide), o, group); draw(cam, scene, g, as(w, k + WAYS * 2, THREE.FrontSide), o, group); return; }
    draw(cam, scene, g, as(w, k), o, group);
  };
}
