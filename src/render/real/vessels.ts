// Everything else afloat, in full colour, each hull a single draw call, with the lights the law asks for after dark. Bow toward -Z.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';
import type { Kind } from '../../sim/traffic.ts';
import { Fused, LAMP, halos, running, vesselFinish } from './finish.ts';
import type { Lamp } from './finish.ts';
import { at, cyl, limb } from './shapes.ts';
import { HAZARDS, hazardWork } from '../hazards.ts';
import { F } from './vessel-kit.ts';
import type { Make } from './vessel-kit.ts';
import { ferry, ship } from './vessel-big.ts';
import { kayak, sailboat } from './vessel-small.ts';
import { powerboat } from './vessel-work.ts';
import { whale } from './whale.ts';
import { whole } from '../chores.ts';
import type { Work } from '../chores.ts';
export { CASTAWAY_ID } from './vessel-kit.ts';
export { realNavaid } from './navaids.ts';

export const realVessel = (kind: Kind, len: number, beam: number, id: number): THREE.Group => whole(vesselWork(kind, len, beam, id));
/** The same in steps, for a boat that comes into sight while sailing. */
export function* vesselWork(kind: Kind, len: number, beam: number, id: number): Work<THREE.Group> {
  const k = new Fused(), R = rng(id * 31 + 7), pick = <T>(...a: T[]) => a[Math.floor(R() * a.length)], out = new THREE.Group();
  let L: Lamp[] = []; const make: Make = { k, R, pick, out, kind, len, beam, id };
  if (HAZARDS.has(kind)) {
    yield* hazardWork(kind, len, beam, id, (p, ...g) => { k.add({ c: p.c, r: p.r ?? 0.6, m: p.m }, ...g); });
    L = kind === 'tug'
      ? [...running(beam * 0.24, 8.8, -len * 0.13, [0, 13.4, -len * 0.09], [0, 4, len * 0.47], 1.6), { p: [0, 12.2, -len * 0.09], c: LAMP, size: 1.6 }]
      : kind === 'barge' ? running(beam * 0.45, 3.4, -len * 0.44, null, [0, 3.6, len * 0.48], 1.4)
        : kind === 'dredger' ? [{ p: [0, 21.6, -len * 0.48], c: LAMP, size: 2 }, ...[1, -1].flatMap((s): Lamp[] => [{ p: [s * beam * 0.46, 5, -len * 0.4], c: LAMP, size: 1.6 }, { p: [s * beam * 0.46, 5, len * 0.45], c: LAMP, size: 1.6 }])] : [];
  }
  switch (kind) {
    case 'ferry': L = yield* ferry(make); break;
    case 'ship': L = yield* ship(make); break;
    case 'sailboat': case 'moored': L = yield* sailboat(make); break;
    case 'powerboat': case 'patrol': L = yield* powerboat(make); break;
    case 'kayak': L = yield* kayak(make); break;
    case 'whale': L = yield* whale(make); break;
    case 'log':
      k.add(F.bark, limb([[0, 0.10, -len / 2], [0.10, 0.14, -len * 0.1], [-0.04, 0.12, len / 2]], [beam / 2, beam / 2.15, beam / 2.5], 1, 14, 11), at(cyl(0.05, 0.1, 0.9, 6), 0.2, 0.6, 0.7, 0.4, 0, -0.5), at(cyl(0.03, 0.07, 0.6, 6), -0.22, 0.45, -0.9, -0.3, 0, 0.7));
      k.add(F.wood, at(cyl(beam / 2.6, beam / 2.6, 0.06, 11), 0, 0.10, -len / 2 + 0.03, Math.PI / 2));
      break;
  }
  const body = new THREE.Mesh(yield* k.weld(), vesselFinish()); body.geometry.computeBoundingSphere();
  body.position.y = kind === 'powerboat' || kind === 'sailboat' || kind === 'moored' ? -0.12 : 0;
  out.add(body);
  if (L.length) { out.add(halos(L)); out.userData.lamps = L; }
  if (kind === 'patrol') {
    const lamp = (x: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.19, 0.28), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.75, 10) }));
      m.position.set(x, 3.04, -0.7);
      out.add(m);
      return m;
    };
    out.userData.flash = [lamp(-0.42), lamp(0.42)];
  }
  return out;
}
