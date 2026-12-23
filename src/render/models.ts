// Simple procedural vessels. Convention: bow toward -Z, y up, waterline at 0, metres.
import * as THREE from 'three';
import type { Kind } from '../sim/traffic.ts';

/** Lofted hull from a plan outline; `flare` widens the deck relative to the waterline. */
function hull(len: number, beam: number, low: number, high: number, fine = 0.36, flare = 0.82, sheer = 0): THREE.BufferGeometry {
  const n = 14, sec: [number, number, number][] = []; // z, half width, deck height
  for (let i = 0; i <= n; i++) { const t = i / n, z = len / 2 - t * len, w = t < 1 - fine ? 1 - 0.1 * Math.pow(1 - t / (1 - fine), 2) : Math.sqrt(Math.max(0, 1 - Math.pow((t - (1 - fine)) / fine, 2))); sec.push([z, (w * beam) / 2, high + sheer * t * t]); }
  const p: number[] = [], ix: number[] = [];
  for (const [z, w, h] of sec) { const z2 = z * 0.96; p.push(-w * flare * 0.6, low, z2, -w * flare, 0.1, z2, -w, h, z, w, h, z, w * flare, 0.1, z2, w * flare * 0.6, low, z2); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = a + 1, c = a + 6, d = c + 1; ix.push(a, b, c, b, d, c); }
  ix.push(0, 2, 1, 0, 3, 2, 0, 5, 3, 3, 5, 4); // transom
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}
const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
const B = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

/** Cabin block with a raked windscreen: width, height, length, forward rake. */
function cabin(w: number, h: number, l: number, rake: number, aft = 0.3): THREE.BufferGeometry {
  const g = B(w, h, l), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setZ(i, p.getZ(i) + (p.getZ(i) < 0 ? rake : -aft)); p.setX(i, p.getX(i) * 0.86); } g.computeVertexNormals(); return g;
}

export function ownBoat(body: THREE.Material, glass: THREE.Material, deck: THREE.Material): THREE.Group {
  const g = new THREE.Group(); add(g, hull(12.5, 4, -0.7, 1.35, 0.46, 0.8, 0.55), body); add(g, B(3.4, 0.1, 4), deck, 0, 1.38, 4);
  add(g, cabin(3, 1.15, 5.6, 1.5), glass, 0, 2.05, -0.2); add(g, cabin(2.7, 0.16, 4.3, 0.3), body, 0, 2.7, 0.5); add(g, cabin(1.9, 0.55, 1.5, 0.6), glass, 0, 3.05, 0.2);
  add(g, B(2.4, 0.1, 0.35), body, 0, 3.75, 1.6); for (const s of [1, -1]) add(g, B(0.09, 1.1, 0.3), body, s * 1.12, 3.25, 1.6, 0.2); add(g, B(3.2, 0.5, 0.7), body, 0, 1.6, 5.4);
  add(g, new THREE.CylinderGeometry(0.28, 0.28, 0.16, 16), body, 0, 3.88, 1.6); return g;
}

export function vessel(kind: Kind, len: number, beam: number, m: THREE.Material, dark: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'ferry': for (const s of [1, -1]) add(g, hull(len, beam * 0.3, -1, 2.6, 0.3, 0.9), m, s * beam * 0.34, 0, 0); add(g, hull(len * 0.95, beam, 2, 3.4, 0.22, 1), m); add(g, cabin(beam * 0.86, 2.4, len * 0.72, 2.4), dark, 0, 4.6, 1); add(g, cabin(beam * 0.8, 2.2, len * 0.5, 2.6), m, 0, 6.8, 2); add(g, cabin(beam * 0.5, 1.8, 5, 1.2), dark, 0, 8.6, -5); break;
    case 'ship': {
      add(g, hull(len, beam, -4, 15, 0.16, 0.92, 3), m); const z0 = -len * 0.36; let k = 0;
      for (let z = z0; z < len * 0.24; z += 14.2, k++) add(g, B(beam * 0.9, 9 + ((k * 7) % 4) * 2.7, 13), k % 2 ? dark : m, 0, 19 + (((k * 7) % 4) * 2.7) / 2, z);
      add(g, B(beam * 0.95, 30, 13), m, 0, 30, len * 0.3); add(g, B(beam * 1.05, 4, 9), dark, 0, 43, len * 0.3 - 1); add(g, B(12, 22, 10), dark, 0, 26, len * 0.38); break;
    }
    case 'sailboat': case 'moored': {
      add(g, hull(len, beam, -0.4, 1.1, 0.6, 0.7, 0.3), m); add(g, cabin(beam * 0.5, 0.6, len * 0.35, 0.6), dark, 0, 1.4, -0.3); add(g, new THREE.CylinderGeometry(0.07, 0.09, len * 1.25, 6), m, 0, len * 0.62 + 1, -len * 0.1);
      if (kind === 'sailboat') { const s = (a: number[]) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); q.computeVertexNormals(); return q; }, H = len * 1.2; add(g, s([0, 1.9, -len * 0.09, 0.9, 1.9, len * 0.33, 0, H, -len * 0.09]), m); add(g, s([0, 1.6, -len * 0.47, 0.7, 1.7, -len * 0.12, 0, H * 0.86, -len * 0.11]), m); }
      else add(g, new THREE.CylinderGeometry(0.12, 0.12, len * 0.36, 6), dark, 0, 2, len * 0.08, Math.PI / 2); break;
    }
    case 'powerboat': add(g, hull(len, beam, -0.4, 1.1, 0.5, 0.78, 0.3), m); add(g, cabin(beam * 0.7, 0.9, len * 0.32, 0.9), dark, 0, 1.55, 0); break;
    case 'kayak': add(g, hull(len, beam, -0.1, 0.32, 0.5, 0.7), m); add(g, new THREE.CapsuleGeometry(0.22, 0.5, 4, 8), dark, 0, 0.7, 0.2); add(g, B(2.2, 0.05, 0.1), dark, 0, 0.95, -0.2); break;
    case 'whale': { const b = add(g, new THREE.SphereGeometry(1, 18, 12), dark, 0, -0.5, 0); b.scale.set(beam / 2, 1.4, len / 2); add(g, new THREE.ConeGeometry(0.35, 0.8, 6), dark, 0, 1, len * 0.18, 0.5); const f = add(g, B(3.6, 0.15, 0.9), dark, 0, 0.1, len * 0.52); f.rotation.x = 0.35; break; }
    case 'log': add(g, new THREE.CylinderGeometry(beam / 2, beam / 2.4, len, 9), m, 0, 0.15, 0, Math.PI / 2); break;
  }
  return g;
}

export function navaid(buoy: boolean, m: THREE.Material, base: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  if (buoy) { add(g, new THREE.CylinderGeometry(1.2, 1.35, 0.9, 14), m, 0, 0.35, 0); add(g, new THREE.CylinderGeometry(0.28, 0.9, 3, 4), m, 0, 2.3, 0); add(g, new THREE.SphereGeometry(0.3, 8, 6), m, 0, 4, 0); }
  else { add(g, new THREE.CylinderGeometry(0.2, 0.2, 6, 8), base, 0, 1.8, 0); add(g, B(1.4, 1.4, 0.12), m, 0, 4.6, 0); }
  return g;
}
