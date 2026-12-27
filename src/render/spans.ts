// Fixed road bridges on columns, drawn in both views. The columns are ordinary structures; this is the deck and its parapets.
import * as THREE from 'three';
import { opened } from '../sim/fixtures.ts';
import type { World } from '../sim/world.ts';

/** One geometry per bridge, each cut into flat facets. */
export function spanDecks(w: World): THREE.BufferGeometry[] {
  return (w.meta.spans ?? []).map((q) => opened(w, q)).map((s) => {
    const n = s.p.length / 3, W = s.w / 2, P = [[-W, 0.95], [-W + 0.4, 0.95], [-W + 0.5, 0], [W - 0.5, 0], [W - 0.4, 0.95], [W, 0.95], [W + 0.25, -0.35], [W * 0.62, -1.6], [-W * 0.62, -1.6], [-W - 0.25, -0.35]], pos: number[] = [], ring: number[][] = [];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = s.p[b * 3] - s.p[a * 3], dy = s.p[b * 3 + 1] - s.p[a * 3 + 1], l = Math.hypot(dx, dy) || 1, x = s.p[i * 3], y = s.p[i * 3 + 1], h = s.p[i * 3 + 2]; const low = [-1, 1].map((e) => s.off[i] & (e < 0 ? 1 : 2)); ring.push(P.map(([u, v]) => (v > 0.5 && low[u < 0 ? 0 : 1] ? [u, 0.02] : [u, v]))
      // A ramp that comes down over land stands on a solid bank between walls.
      .map(([u, v], k) => { if (k < 7 || k > 8) return [u, v]; const g = Math.min(...[-W, 0, W].map((e) => w.height(x + (dy / l) * e, y - (dx / l) * e))); return g > 0.3 && h - g < 4.2 ? [Math.sign(u) * (W + 0.2), Math.min(v, g - h - 1)] : [u, v]; }).flatMap(([u, v]) => [x + (dy / l) * u, h + v, -(y - (dx / l) * u)])); }
    const at = (i: number, k: number) => ring[i].slice((k % P.length) * 3, (k % P.length) * 3 + 3); for (let i = 1; i < n; i++) for (let k = 0; k < P.length; k++) pos.push(...at(i - 1, k), ...at(i, k), ...at(i, k + 1), ...at(i - 1, k), ...at(i, k + 1), ...at(i - 1, k + 1));
    for (const [i, f] of [[0, 1], [n - 1, 0]]) for (const [a, b, c] of [[2, 3, 6], [2, 6, 9], [9, 6, 7], [9, 7, 8]]) pos.push(...at(i, f ? a : c), ...at(i, b), ...at(i, f ? c : a)); // closed ends
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  });
}
