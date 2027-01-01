// Living waterfronts: strolling dock NPCs, pier-edge anglers with bobbing rods, and harbor food & drink kiosks
// with café tables and warm dusk string lights, lazily built on approach, batched to <= 3 draw calls per dock,
// and distance-culled beyond 360 m. The people are drawn by crowd.ts, two draws for everybody in sight; only Light and
// the old look still build them here.
import * as THREE from 'three';
import type { Seg, World } from '../../sim/world.ts';
import { stations } from '../../sim/stations.ts';
import { rng } from '../../sim/traffic.ts';
import { air } from './atmosphere.ts';
import { Fused, S, glowSet, halos } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { at, cyl, limb, surf } from './shapes.ts';
import { old } from '../look.ts';
import { light } from '../level.ts';
import { taken } from './yardwork.ts';
import { mess } from './clutter.ts';
import { Crowd, sizeOf } from './crowd.ts';
import { modelled } from './streets.ts';
import { chance } from '../../sim/city.ts';
import { STAYS } from '../walkers.ts';
import type { Walker } from '../walkers.ts';

const box = (w: number, h: number, d: number, _r = 0) => new THREE.BoxGeometry(w, h, d);
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
export const DOCK_CULL_DIST = 360;
const SKIN = [0xf1c7a4, 0xdfb088, 0xc99268, 0xa8714a, 0x7c4f32, 0x5d3923];
const HAIR = [0x1d1714, 0x3b271a, 0x6b472a, 0xb88c4a, 0x9b3e24, 0x7d8084, 0xd4d2cc];
const TOPS = [0xc94238, 0x26547c, 0x2d7a66, 0xdca03a, 0xe8e4da, 0x5c4778, 0xd86b42, 0x3b6e9c, 0x43573d, 0x9b394e, 0x384352, 0x6ba69c];
const BOTTOMS = [0x24344c, 0x2b2e34, 0x8f7a5b, 0x454f44, 0x354a68, 0x5a4a3c, 0xc7bea9];
const HATS = [0xc94238, 0x1e3f66, 0xd9bd84, 0x2b6e58, 0x363b42, 0xd68c28];
const AWNINGS: readonly [number, number][] = [
  [0xc93b32, 0xf5efe2],
  [0x1d4a7a, 0xf3f1ea],
  [0x1f7a6e, 0xf4eee0],
  [0xd68c28, 0xf7f1e3],
  [0x2d6e46, 0xf4f0e4],
];

const pick = <T,>(a: readonly T[], R: () => number): T => a[Math.floor(R() * a.length)];

// Reusable scratch matrices so update() performs zero per-frame allocations.
const _rootM = new THREE.Matrix4();
const _partM = new THREE.Matrix4();
const _worldM = new THREE.Matrix4();

export function dockMaterial(glow: THREE.Vector3[]): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    'dock-life',
    (s) => {
      s.uniforms.uGlow = { value: glow };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aM; varying vec4 vM;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vM; uniform vec3 uGlow[7];')
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nroughnessFactor = vM.x; metalnessFactor = vM.y; int kind = int(vM.w + 0.5); if (kind > 0 && kind < 7) totalEmissiveRadiance += uGlow[kind];',
        );
    },
  );
}

/** Somebody on a dock drawn as one of the crowd (crowd.ts). `ry` turns a figure that faces -Z, as everything here does. */
type Folk = Pick<Walker, 'x' | 'y' | 'z' | 'a' | 'look' | 'gait' | 'fright' | 'pose'>;
const folk = (x: number, y: number, z: number, ry: number, pose: number): Folk => ({ x, y, z, a: -ry, look: chance(Math.round(x * 20), Math.round(y * 20), 5), gait: 0, fright: 0, pose });
/** Most people on all the docks in sight, nearest docks first. */
const MOST_FOLK = 40;

/** 2D ray-cast point-in-polygon for closed pier/wharf outlines (`s.c === 1`). */
function pointInPoly(x: number, y: number, p: number[]): boolean {
  let inside = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[2 * i], yi = p[2 * i + 1], xj = p[2 * j], yj = p[2 * j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

/** Rotates local geometry by `ry` around Y and translates to world `(wx, y, -wy)`. */
function place(g: THREE.BufferGeometry, wx: number, y: number, wy: number, ry: number): THREE.BufferGeometry {
  if (ry) g.rotateY(ry);
  g.translate(wx, y, -wy);
  return g;
}

export interface Appearance {
  skin: number;
  hair: number;
  top: number;
  bottom: number;
  hat: 'none' | 'cap' | 'sun' | 'beanie';
  hatColor: number;
  height: number;
}

function randomLook(R: () => number): Appearance {
  const hr = R();
  return {
    skin: pick(SKIN, R),
    hair: pick(HAIR, R),
    top: pick(TOPS, R),
    bottom: pick(BOTTOMS, R),
    hat: hr < 0.48 ? 'none' : hr < 0.74 ? 'cap' : hr < 0.89 ? 'sun' : 'beanie',
    hatColor: pick(HATS, R),
    height: 0.93 + R() * 0.14,
  };
}

/** Adds a sculpted organic head, connected neck, hair, facial cues, and optional hat at `(0, headY, headZ)` facing -Z. */
export function addHead(f: Fused, l: Appearance, headY: number, headZ: number, s: number, tf?: (g: THREE.BufferGeometry) => THREE.BufferGeometry) {
  const m = (g: THREE.BufferGeometry) => (tf ? tf(g) : g);
  const skin: Finish = { c: l.skin, r: 0.52, k: 0.12 };
  const hair: Finish = { c: l.hair, r: 0.74 };
  const eyeCol: Finish = { c: 0x1b1e24, r: 0.2 };

  // Continuous tapered neck reaching cleanly down into the collar and up into the jaw (zero floating gap).
  f.add(
    skin,
    m(
      limb(
        [
          [0, headY - 0.195 * s, headZ + 0.004 * s],
          [0, headY - 0.115 * s, headZ + 0.002 * s],
          [0, headY - 0.045 * s, headZ],
        ],
        [0.052 * s, 0.045 * s, 0.048 * s],
        1,
        5,
        9,
      ),
    ),
  );

  // Sculpted oval head matching `people.ts` proportions (narrower jaw, rounded cranium) + ears.
  const head = new THREE.SphereGeometry(0.102 * s, 12, 9);
  head.scale(0.80, 1.12, 0.94);
  f.add(skin, m(at(head, 0, headY, headZ)));
  for (const side of [-1, 1]) {
    const ear = new THREE.SphereGeometry(0.019 * s, 6, 5);
    ear.scale(0.40, 1.25, 0.75);
    f.add(skin, m(at(ear, side * 0.080 * s, headY - 0.006 * s, headZ + 0.006 * s)));
    // Subtle eyes & brows on the front face (-Z) so close-up NPCs feel alive alongside Schlooper passengers.
    f.add(eyeCol, m(at(new THREE.SphereGeometry(0.0085 * s, 6, 5), side * 0.029 * s, headY + 0.008 * s, headZ - 0.088 * s)));
  }

  // Full contoured hair wrap covering crown, temples, and nape so hats never reveal a horizontal slit gap.
  const crown = new THREE.SphereGeometry(0.108 * s, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
  crown.scale(0.83, 1.12, 0.97);
  f.add(hair, m(at(crown, 0, headY + 0.006 * s, headZ + 0.006 * s)));
  const nape = new THREE.SphereGeometry(0.095 * s, 10, 6);
  nape.scale(0.84, 0.92, 0.85);
  f.add(hair, m(at(nape, 0, headY - 0.015 * s, headZ + 0.026 * s)));

  if (l.hat === 'cap') {
    const hf: Finish = { c: l.hatColor, r: 0.80 };
    const dome = new THREE.SphereGeometry(0.112 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.50);
    dome.scale(0.86, 1.02, 1.02);
    f.add(hf, m(at(dome, 0, headY + 0.024 * s, headZ + 0.004 * s)));
    const visor = surf(4, 10, (u, v) => {
      const a = (v - 0.5) * 2.1, r = (0.090 + u * 0.056 * Math.cos(a * 0.55)) * s;
      return [Math.sin(a) * r * 0.92, headY + (0.024 - u * 0.018) * s, headZ - Math.cos(a) * r * 1.04];
    });
    f.add(hf, m(visor));
  } else if (l.hat === 'sun') {
    const straw: Finish = { c: 0xdcc088, r: 0.92 };
    const crownHat = new THREE.SphereGeometry(0.104 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
    crownHat.scale(0.90, 0.96, 1.02);
    f.add(straw, m(at(crownHat, 0, headY + 0.036 * s, headZ + 0.004 * s)));
    // Curved undulating wide straw brim matching `people.ts`.
    const brim = surf(4, 16, (u, v) => {
      const a = v * Math.PI * 2, r = (0.088 + u * 0.118) * s;
      const by = headY + (0.040 - u * u * 0.020 + 0.006 * Math.sin(a * 2) * u) * s;
      return [Math.cos(a) * r, by, headZ + 0.004 * s + Math.sin(a) * r];
    });
    f.add(straw, m(brim));
    f.add({ c: l.hatColor, r: 0.82 }, m(at(cyl(0.097 * s, 0.100 * s, 0.024 * s, 12), 0, headY + 0.050 * s, headZ + 0.004 * s)));
  } else if (l.hat === 'beanie') {
    const knit: Finish = { c: l.hatColor, r: 0.96 };
    const dome = new THREE.SphereGeometry(0.112 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
    dome.scale(0.86, 1.15, 0.99);
    f.add(knit, m(at(dome, 0, headY + 0.024 * s, headZ + 0.004 * s)));
    f.add({ c: shade(l.hatColor, 0.84), r: 0.96 }, m(at(new THREE.TorusGeometry(0.098 * s, 0.012 * s, 6, 14).rotateX(Math.PI / 2).scale(0.88, 1.2, 1.0), 0, headY + 0.028 * s, headZ + 0.004 * s)));
    f.add(knit, m(at(new THREE.SphereGeometry(0.026 * s, 7, 6), 0, headY + 0.156 * s, headZ + 0.004 * s)));
  }
}

/** Sculpted organic torso & hips matching `people.ts` silhouette (tapered shoulders, chest, waist, collar welt & pelvis). */
export function addOrganicTorso(
  f: Fused,
  l: Appearance,
  hipY: number,
  s: number,
  tf?: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
) {
  const m = (g: THREE.BufferGeometry) => (tf ? tf(g) : g);
  const top: Finish = { c: l.top, r: 0.86 };
  const trim: Finish = { c: shade(l.top, 0.78), r: 0.90 };
  const bot: Finish = { c: l.bottom, r: 0.90 };
  const prof: [number, number, number][] = [
    [0.00, 0.168, 0.120],
    [0.08, 0.150, 0.110],
    [0.18, 0.140, 0.102],
    [0.31, 0.154, 0.110],
    [0.42, 0.178, 0.112],
    [0.49, 0.182, 0.102],
    [0.54, 0.140, 0.082],
    [0.58, 0.068, 0.062],
  ];
  const torso = surf(prof.length - 1, 14, (u, v) => {
    const idx = u * (prof.length - 1);
    const i0 = Math.min(prof.length - 2, Math.floor(idx));
    const t = idx - i0;
    const p0 = prof[i0], p1 = prof[i0 + 1];
    const dy = p0[0] + (p1[0] - p0[0]) * t;
    const rx = p0[1] + (p1[1] - p0[1]) * t;
    const rz = p0[2] + (p1[2] - p0[2]) * t;
    const a = v * Math.PI * 2;
    const cs = Math.cos(a), sn = Math.sin(a);
    const k = Math.pow(Math.abs(cs) ** 2.3 + Math.abs(sn) ** 2.3, -1 / 2.3);
    return [cs * k * rx * s, hipY + dy * s, sn * k * rz * s + 0.004 * s];
  }, true);
  f.add(top, m(torso));
  // Collar welt & pelvis hip taper matching `people.ts`.
  f.add(trim, m(at(new THREE.TorusGeometry(0.064 * s, 0.008 * s, 6, 14).rotateX(Math.PI / 2), 0, hipY + 0.576 * s, 0.004 * s, 0.10)));
  f.add(
    bot,
    m(
      limb(
        [
          [0, hipY + 0.06 * s, 0.002 * s],
          [0, hipY - 0.01 * s, 0.002 * s],
          [0, hipY - 0.09 * s, 0.002 * s],
        ],
        [0.132 * s, 0.142 * s, 0.088 * s],
        0.74,
        5,
        12,
      ),
    ),
  );
}

/** Adds a contoured boat sneaker at `(x, footY, z)` matching `people.ts`. */
function addShoe(
  f: Fused,
  shoeColor: number,
  x: number,
  footY: number,
  z: number,
  s: number,
  tf?: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
) {
  const m = (g: THREE.BufferGeometry) => (tf ? tf(g) : g);
  f.add(
    { c: shoeColor, r: 0.72 },
    m(
      limb(
        [
          [x, footY + 0.048 * s, z + 0.055 * s],
          [x, footY + 0.054 * s, z],
          [x, footY + 0.044 * s, z - 0.085 * s],
          [x, footY + 0.034 * s, z - 0.155 * s],
        ],
        [0.036 * s, 0.044 * s, 0.040 * s, 0.026 * s],
        0.86,
        6,
        8,
      ),
    ),
  );
  f.add({ c: 0x262930, r: 0.85 }, m(at(box(0.088 * s, 0.022 * s, 0.245 * s), x, footY + 0.011 * s, z - 0.045 * s)));
}

/** Bakes a seated or standing static figure (vendor or café patron) into a `Fused` batch in world space. */
function addStaticPerson(
  f: Fused,
  l: Appearance,
  wx: number,
  deckY: number,
  wy: number,
  ry: number,
  seated: boolean,
  apron: number | null,
  crowd: Folk[] | null = null,
) {
  if (crowd) { crowd.push(folk(wx, wy, deckY, ry, seated ? STAYS.sit : STAYS.serve)); return; }
  const s = l.height;
  const tf = (g: THREE.BufferGeometry) => place(g, wx, deckY, wy, ry);
  const skin: Finish = { c: l.skin, r: 0.54 };
  const top: Finish = { c: l.top, r: 0.86 };
  const bot: Finish = { c: l.bottom, r: 0.90 };

  const hipY = seated ? 0.52 * s : 0.89 * s;
  const shY = hipY + 0.50 * s;

  addOrganicTorso(f, l, hipY, s, tf);
  if (apron !== null) {
    f.add({ c: apron, r: 0.90 }, tf(at(box(0.28 * s, 0.56 * s, 0.022 * s), 0, hipY + 0.14 * s, -0.118 * s)));
  }
  addHead(f, l, hipY + 0.72 * s, 0, s, tf);

  if (seated) {
    for (const side of [-1, 1]) {
      const lx = side * 0.092 * s;
      // Smooth hip -> knee -> ankle seated trouser leg
      f.add(
        bot,
        tf(
          limb(
            [
              [lx, hipY, 0.01 * s],
              [lx, hipY - 0.01 * s, -0.19 * s],
              [lx, hipY - 0.03 * s, -0.35 * s],
              [lx, hipY - 0.24 * s, -0.36 * s],
              [lx, 0.075 * s, -0.35 * s],
            ],
            [0.072 * s, 0.068 * s, 0.058 * s, 0.052 * s, 0.045 * s],
            1,
            10,
            10,
          ),
        ),
      );
      addShoe(f, 0x2b2d32, lx, 0, -0.35 * s, s, tf);
      // Rounded sleeve & tapered forearm resting forward toward table
      f.add(
        top,
        tf(
          limb(
            [
              [side * 0.172 * s, shY + 0.01 * s, 0],
              [side * 0.198 * s, shY - 0.10 * s, -0.04 * s],
              [side * 0.205 * s, shY - 0.19 * s, -0.09 * s],
            ],
            [0.052 * s, 0.050 * s, 0.046 * s],
            1,
            6,
            9,
          ),
        ),
      );
      f.add(
        skin,
        tf(
          limb(
            [
              [side * 0.202 * s, shY - 0.17 * s, -0.08 * s],
              [side * 0.195 * s, shY - 0.23 * s, -0.17 * s],
              [side * 0.175 * s, shY - 0.24 * s, -0.31 * s],
            ],
            [0.038 * s, 0.035 * s, 0.025 * s],
            1,
            6,
            8,
          ),
        ),
      );
      f.add(skin, tf(at(new THREE.SphereGeometry(0.030 * s, 6, 5), side * 0.172 * s, shY - 0.24 * s, -0.33 * s)));
    }
  } else {
    for (const side of [-1, 1]) {
      const lx = side * 0.092 * s;
      f.add(
        bot,
        tf(
          limb(
            [
              [lx, hipY + 0.02 * s, 0],
              [lx, 0.68 * s, 0],
              [lx, 0.46 * s, 0],
              [lx, 0.26 * s, 0.005 * s],
              [lx, 0.075 * s, 0.005 * s],
            ],
            [0.073 * s, 0.070 * s, 0.058 * s, 0.052 * s, 0.046 * s],
            1,
            10,
            10,
          ),
        ),
      );
      addShoe(f, 0x2b2d32, lx, 0, 0.005 * s, s, tf);
      f.add(
        top,
        tf(
          limb(
            [
              [side * 0.172 * s, shY + 0.01 * s, 0],
              [side * 0.198 * s, shY - 0.11 * s, -0.03 * s],
              [side * 0.205 * s, shY - 0.20 * s, -0.07 * s],
            ],
            [0.052 * s, 0.050 * s, 0.046 * s],
            1,
            6,
            9,
          ),
        ),
      );
      f.add(
        skin,
        tf(
          limb(
            [
              [side * 0.202 * s, shY - 0.18 * s, -0.06 * s],
              [side * 0.192 * s, shY - 0.25 * s, -0.15 * s],
              [side * 0.176 * s, shY - 0.28 * s, -0.26 * s],
            ],
            [0.038 * s, 0.034 * s, 0.025 * s],
            1,
            6,
            8,
          ),
        ),
      );
      f.add(skin, tf(at(new THREE.SphereGeometry(0.030 * s, 6, 5), side * 0.174 * s, shY - 0.28 * s, -0.28 * s)));
    }
  }
}

interface Stroller {
  who: Folk | null; /** Metres walked. */ gone: number; rest: number;
  look: Appearance;
  shoeColor: number;
  packColor: number | null;
  ax: number;
  ay: number;
  tx: number;
  ty: number;
  deckY: number;
  sMin: number;
  sMax: number;
  s: number;
  dir: 1 | -1;
  speed: number;
  pause: number;
  phase: number;
  yaw: number;
  swing: number;
  bodyId: number;
  legLId: number;
  legRId: number;
  armLId: number;
  armRId: number;
}

function planStroller(
  R: () => number,
  ax: number,
  ay: number,
  tx: number,
  ty: number,
  deckY: number,
  sMin: number,
  sMax: number,
): Stroller {
  const look = randomLook(R);
  const shoeColor = R() < 0.5 ? 0x262930 : 0xe9e6de;
  const packColor = R() < 0.28 ? pick(HATS, R) : null;
  const curS = sMin + R() * Math.max(0.5, sMax - sMin);
  const dir: 1 | -1 = R() < 0.5 ? 1 : -1;
  const yaw = Math.atan2(-(tx * dir), ty * dir);
  return {
    who: modelled() ? folk(ax + tx * curS, ay + ty * curS, deckY, yaw, 0) : null, gone: 0, rest: 1,
    look,
    shoeColor,
    packColor,
    ax,
    ay,
    tx,
    ty,
    deckY,
    sMin,
    sMax,
    s: curS,
    dir,
    speed: 0.95 + R() * 0.42,
    pause: 0,
    phase: R() * Math.PI * 2,
    yaw,
    swing: 1,
    bodyId: -1,
    legLId: -1,
    legRId: -1,
    armLId: -1,
    armRId: -1,
  };
}

function buildStrollerGeos(st: Stroller): { body: THREE.BufferGeometry; leg: THREE.BufferGeometry; arm: THREE.BufferGeometry } {
  const l = st.look;
  const s = l.height;
  const skin: Finish = { c: l.skin, r: 0.54 };
  const top: Finish = { c: l.top, r: 0.86 };
  const trim: Finish = { c: shade(l.top, 0.78), r: 0.90 };
  const bot: Finish = { c: l.bottom, r: 0.90 };

  const bf = new Fused();
  addOrganicTorso(bf, l, 0.89 * s, s);
  addHead(bf, l, 1.615 * s, 0, s);
  if (st.packColor !== null) {
    // Contoured rounded daypack resting flush on the upper back.
    const pack = new THREE.SphereGeometry(0.175 * s, 10, 8);
    pack.scale(0.82, 1.08, 0.44);
    bf.add({ c: st.packColor, r: 0.85 }, at(pack, 0, 1.22 * s, 0.145 * s));
  }

  // Tapered organic trouser leg (hip pivot at y=0, foot at y=-0.86*s) + contoured sneaker.
  const lf = new Fused();
  lf.add(
    bot,
    limb(
      [
        [0, 0.03 * s, 0],
        [0, -0.18 * s, 0],
        [0, -0.40 * s, 0],
        [0, -0.62 * s, 0.005 * s],
        [0, -0.78 * s, 0.006 * s],
      ],
      [0.074 * s, 0.072 * s, 0.058 * s, 0.052 * s, 0.046 * s],
      1,
      10,
      10,
    ),
  );
  addShoe(lf, st.shoeColor, 0, -0.86 * s, 0.006 * s, s);

  // Rounded deltoid shoulder cap + short sleeve + tapered bare forearm + hand (shoulder pivot at y=0).
  const af = new Fused();
  af.add(top, at(new THREE.SphereGeometry(0.053 * s, 8, 6), 0, 0, 0));
  af.add(
    top,
    limb(
      [
        [0, 0.01 * s, 0],
        [0, -0.10 * s, 0],
        [0, -0.21 * s, 0],
      ],
      [0.052 * s, 0.051 * s, 0.049 * s],
      1,
      6,
      10,
    ),
  );
  af.add(trim, at(new THREE.TorusGeometry(0.050 * s, 0.004 * s, 6, 12).rotateX(Math.PI / 2), 0, -0.205 * s, 0));
  af.add(
    skin,
    limb(
      [
        [0, -0.19 * s, 0],
        [0, -0.32 * s, -0.004 * s],
        [0, -0.46 * s, -0.010 * s],
        [0, -0.54 * s, -0.014 * s],
      ],
      [0.040 * s, 0.037 * s, 0.032 * s, 0.024 * s],
      1,
      8,
      9,
    ),
  );
  af.add(skin, at(new THREE.SphereGeometry(0.031 * s, 7, 6), 0, -0.57 * s, -0.014 * s));

  return { body: bf.geometry(), leg: lf.geometry(), arm: af.geometry() };
}

function writeStrollerMatrices(st: Stroller, batch: THREE.BatchedMesh) {
  const s = st.look.height;
  const sw = Math.sin(st.phase) * st.swing;
  _rootM.makeRotationY(st.yaw).setPosition(st.ax + st.tx * st.s, st.deckY, -(st.ay + st.ty * st.s));

  _partM.makeRotationY(sw * 0.05).setPosition(0, Math.abs(sw) * 0.028, 0);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(st.bodyId, _worldM);

  _partM.makeRotationX(sw * 0.48).setPosition(-0.090 * s, 0.86 * s, 0);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(st.legLId, _worldM);

  _partM.makeRotationX(-sw * 0.48).setPosition(0.090 * s, 0.86 * s, 0);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(st.legRId, _worldM);

  _partM.makeRotationX(-sw * 0.38).setPosition(-0.192 * s, 1.38 * s, 0);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(st.armLId, _worldM);

  _partM.makeRotationX(sw * 0.38).setPosition(0.192 * s, 1.38 * s, 0);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(st.armRId, _worldM);
}

interface Angler {
  who: Folk | null;
  look: Appearance;
  seated: boolean;
  wx: number;
  wy: number;
  ry: number;
  handY: number;
  handZ: number;
  rodLen: number;
  basePitch: number;
  deckY: number;
  phase: number;
  bobber: { position: THREE.Vector3 };
  rodId: number;
  lineId: number;
  bobberId: number;
}

function planAngler(
  R: () => number,
  wx: number,
  deckY: number,
  wy: number,
  ry: number,
): Angler {
  const look = randomLook(R), seated = R() < 0.58, who = modelled() ? folk(wx, wy, deckY, ry, seated ? STAYS.fishSitting : STAYS.fishStanding) : null; if (who) look.height = sizeOf(who.look);
  const s = look.height;
  const hipY = seated ? 0.50 * s : 0.88 * s;
  const torsoH = 0.52 * s;
  const shY = hipY + torsoH - 0.02 * s;
  const handY = shY - 0.21 * s;
  const handZ = -0.32 * s;
  const rodLen = 2.35 + R() * 0.45;
  const basePitch = 0.42 + R() * 0.16;
  const angler: Angler = {
    who,
    look,
    seated,
    wx,
    wy,
    ry,
    handY,
    handZ,
    rodLen,
    basePitch,
    deckY,
    phase: R() * Math.PI * 2,
    bobber: { position: new THREE.Vector3() },
    rodId: -1,
    lineId: -1,
    bobberId: -1,
  };
  updateAngler(angler, 0, null);
  return angler;
}

/** Bakes an angler's static body, stool/crate, bait bucket & tackle box into the dock's single `staticFused` mesh. */
function addAnglerStaticBody(f: Fused, a: Angler) {
  const l = a.look;
  const s = l.height;
  const tf = (g: THREE.BufferGeometry) => place(g, a.wx, a.deckY, a.wy, a.ry);
  const skin: Finish = { c: l.skin, r: 0.54 };
  const top: Finish = { c: l.top, r: 0.86 };
  const bot: Finish = { c: l.bottom, r: 0.90 };
  const wood: Finish = { c: 0x8a643f, r: 0.88 };

  const hipY = a.seated ? 0.50 * s : 0.89 * s;
  const shY = hipY + 0.50 * s;

  if (a.seated) f.add(wood, tf(at(box(0.42, 0.46, 0.36, 0.02), 0, 0.23, 0.04)));
  if (!a.who) {
  addOrganicTorso(f, l, hipY, s, tf);
  addHead(f, l, hipY + 0.72 * s, -0.015 * s, s, tf);

  if (a.seated) {
    for (const side of [-1, 1]) {
      const lx = side * 0.092 * s;
      f.add(
        bot,
        tf(
          limb(
            [
              [lx, hipY, 0.01 * s],
              [lx, hipY - 0.01 * s, -0.19 * s],
              [lx, hipY - 0.03 * s, -0.35 * s],
              [lx, hipY - 0.24 * s, -0.36 * s],
              [lx, 0.075 * s, -0.35 * s],
            ],
            [0.072 * s, 0.068 * s, 0.058 * s, 0.052 * s, 0.045 * s],
            1,
            10,
            10,
          ),
        ),
      );
      addShoe(f, 0x2b2d32, lx, 0, -0.35 * s, s, tf);
    }
  } else {
    for (const side of [-1, 1]) {
      const lx = side * 0.092 * s;
      f.add(
        bot,
        tf(
          limb(
            [
              [lx, hipY + 0.02 * s, 0],
              [lx, 0.68 * s, 0],
              [lx, 0.46 * s, 0],
              [lx, 0.26 * s, 0.005 * s],
              [lx, 0.075 * s, 0.005 * s],
            ],
            [0.073 * s, 0.070 * s, 0.058 * s, 0.052 * s, 0.046 * s],
            1,
            10,
            10,
          ),
        ),
      );
      addShoe(f, 0x2b2d32, lx, 0, 0.005 * s, s, tf);
    }
  }

  for (const side of [-1, 1]) {
    f.add(
      top,
      tf(
        limb(
          [
            [side * 0.172 * s, shY + 0.01 * s, 0],
            [side * 0.185 * s, shY - 0.10 * s, -0.07 * s],
            [side * 0.172 * s, shY - 0.18 * s, -0.14 * s],
          ],
          [0.052 * s, 0.050 * s, 0.046 * s],
          1,
          6,
          9,
        ),
      ),
    );
    f.add(
      skin,
      tf(
        limb(
          [
            [side * 0.170 * s, shY - 0.17 * s, -0.13 * s],
            [side * 0.115 * s, shY - 0.21 * s, -0.23 * s],
            [side * 0.055 * s, shY - 0.21 * s, -0.32 * s],
          ],
          [0.038 * s, 0.034 * s, 0.025 * s],
          1,
          6,
          8,
        ),
      ),
    );
    f.add(skin, tf(at(new THREE.SphereGeometry(0.029 * s, 6, 5), side * 0.048 * s, shY - 0.21 * s, -0.33 * s)));
  }
  }
  f.add({ c: 0xd9dde0, r: 0.55 }, tf(at(cyl(0.14, 0.12, 0.28, 10), 0.44, 0.14, -0.04)));
  f.add({ c: 0xb8382c, r: 0.65 }, tf(at(box(0.34, 0.18, 0.20, 0.02), -0.45, 0.09, 0.02)));
}

function buildRodGeo(rodLen: number): THREE.BufferGeometry {
  const rf = new Fused();
  rf.add({ c: 0x8f6b43, r: 0.8 }, at(cyl(0.017, 0.017, 0.36, 7), 0, 0, -0.04, Math.PI / 2));
  rf.add({ c: 0x262a30, r: 0.4, m: 0.6 }, at(cyl(0.036, 0.036, 0.045, 8), 0.03, -0.025, -0.14, 0, 0, Math.PI / 2));
  rf.add(
    { c: 0x1e252c, r: 0.35, m: 0.2 },
    limb([[0, 0, 0.12], [0, 0, -rodLen * 0.55], [0, -0.04, -rodLen]], [0.014, 0.0085, 0.004], 1, 10, 6),
  );
  return rf.geometry();
}

function buildLineGeo(): THREE.BufferGeometry {
  const lf = new Fused();
  lf.add({ c: 0xdce4ea, r: 0.6 }, at(cyl(0.0045, 0.0045, 1, 5), 0, -0.5, 0));
  return lf.geometry();
}

function buildBobberGeo(): THREE.BufferGeometry {
  const bobF = new Fused();
  bobF.add({ c: 0xd92b24, r: 0.35 }, at(new THREE.SphereGeometry(0.042, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, 0, 0));
  bobF.add({ c: 0xf4f4f0, r: 0.35 }, at(new THREE.SphereGeometry(0.042, 8, 6, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), 0, 0, 0));
  return bobF.geometry();
}

function updateAngler(a: Angler, t: number, batch: THREE.BatchedMesh | null, seaH?: (x: number, y: number) => number) {
  const nibble = Math.pow(Math.max(0, Math.sin(t * 0.38 + a.phase * 2.7)), 14) * 0.085;
  const pitch = a.basePitch + Math.sin(t * 1.35 + a.phase) * 0.024 - nibble;
  const tipY = a.handY + Math.sin(pitch) * a.rodLen - Math.cos(pitch) * 0.04;
  const tipZ = a.handZ - Math.cos(pitch) * a.rodLen - Math.sin(pitch) * 0.04;
  let wave = 0;
  if (seaH) {
    const cr = Math.cos(a.ry), sr = Math.sin(a.ry);
    const bx = a.wx + 0.04 * cr + tipZ * sr;
    const by = a.wy + 0.04 * sr - tipZ * cr;
    wave = seaH(bx, by);
  }
  const waterY = -a.deckY + wave + 0.02 + Math.sin(t * 2.1 + a.phase) * 0.02;
  const lineH = Math.max(0.15, tipY - waterY);
  a.bobber.position.set(0.04, waterY + 0.01, tipZ);

  if (!batch) return;
  _rootM.makeRotationY(a.ry).setPosition(a.wx, a.deckY, -a.wy);

  _partM.makeRotationX(pitch).setPosition(0.04, a.handY, a.handZ);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(a.rodId, _worldM);

  _partM.makeScale(1, lineH, 1).setPosition(0.04, tipY, tipZ);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(a.lineId, _worldM);

  _partM.makeTranslation(0.04, waterY + 0.01, tipZ);
  _worldM.multiplyMatrices(_rootM, _partM);
  batch.setMatrixAt(a.bobberId, _worldM);
}

/** Adds a harbor food & drink stand (counter, striped awning, menu board, crates, cups, vendor, string lights) to `f`. */
function addKiosk(
  f: Fused,
  lamps: Lamp[],
  R: () => number,
  wx: number,
  deckY: number,
  wy: number,
  ry: number,
  compact: boolean,
  crowd: Folk[] | null = null,
) {
  const tf = (g: THREE.BufferGeometry) => place(g, wx, deckY, wy, ry);
  const w = compact ? 2.25 : 2.95;
  const d = compact ? 1.25 : 1.55;
  const h = 1.02;
  const roofH = 2.42;

  const wood: Finish = { c: 0x8d633d, r: 0.88 };
  const trim: Finish = { c: 0x523620, r: 0.9 };
  const topWood: Finish = { c: 0xb08250, r: 0.65 };
  const dark: Finish = { c: 0x1b2024, r: 0.85 };
  const steel: Finish = { c: 0xcbd2d8, r: 0.25, m: 0.85 };
  const bulb: Finish = { c: 0xffe4a8, r: 0.3, s: S.warm };
  const [cA, cB] = pick(AWNINGS, R);
  const stripeA: Finish = { c: cA, r: 0.86 };
  const stripeB: Finish = { c: cB, r: 0.86 };

  // Main wooden counter body & serving ledge (front faces -Z)
  f.add(wood, tf(at(box(w, h, d * 0.72, 0.03), 0, h * 0.5, -d * 0.14)));
  for (const s of [-1, 1]) {
    f.add(wood, tf(at(box(0.14, h, d, 0.02), s * (w * 0.5 - 0.07), h * 0.5, 0)));
  }
  f.add(topWood, tf(at(box(w + 0.22, 0.07, d * 0.82, 0.02), 0, h + 0.035, -d * 0.18)));
  for (const py of [0.24, 0.52, 0.80]) {
    f.add(trim, tf(at(box(w + 0.04, 0.035, 0.04, 0.01), 0, py, -d * 0.51)));
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      f.add(trim, tf(at(box(0.09, roofH, 0.09, 0.015), sx * (w * 0.47), roofH * 0.5, sz * (d * 0.45))));
    }
  }
  f.add(trim, tf(at(box(w + 0.16, 0.08, 0.08, 0.01), 0, roofH - 0.12, -d * 0.46)));
  f.add(trim, tf(at(box(w + 0.16, 0.08, 0.08, 0.01), 0, roofH + 0.06, d * 0.46)));

  const stripes = 7;
  const awnW = w + 0.65;
  const awnD = d + 0.95;
  const sw = awnW / stripes;
  for (let i = 0; i < stripes; i++) {
    const sf = i % 2 === 0 ? stripeA : stripeB;
    const sx = -awnW * 0.5 + sw * (i + 0.5);
    f.add(sf, tf(at(box(sw + 0.004, 0.045, awnD, 0.008), sx, roofH + 0.06, -0.10, -0.18)));
    f.add(sf, tf(at(box(sw + 0.004, 0.22, 0.035, 0.006), sx, roofH - 0.16, -0.10 - awnD * 0.49)));
  }

  f.add(trim, tf(at(box(1.18, 0.44, 0.05, 0.012), 0, roofH - 0.42, -d * 0.45)));
  f.add(dark, tf(at(box(1.06, 0.34, 0.06, 0.008), 0, roofH - 0.42, -d * 0.455)));
  f.add({ c: 0xf4efe4, r: 0.7 }, tf(at(box(0.76, 0.032, 0.015, 0.004), 0, roofH - 0.34, -d * 0.49)));
  f.add({ c: 0xdca03a, r: 0.7 }, tf(at(box(0.58, 0.025, 0.015, 0.004), -0.06, roofH - 0.44, -d * 0.49)));
  f.add({ c: 0xf4efe4, r: 0.7 }, tf(at(box(0.68, 0.024, 0.015, 0.004), 0.02, roofH - 0.52, -d * 0.49)));

  f.add(steel, tf(at(box(0.42, 0.38, 0.32, 0.03), -w * 0.30, h + 0.26, -d * 0.16)));
  f.add({ c: 0xf2eee4, r: 0.7 }, tf(at(cyl(0.045, 0.036, 0.12, 8), -w * 0.06, h + 0.13, -d * 0.28)));
  f.add({ c: 0xf2eee4, r: 0.7 }, tf(at(cyl(0.045, 0.036, 0.12, 8), -w * 0.06 + 0.12, h + 0.13, -d * 0.22)));
  f.add({ c: cA, r: 0.75 }, tf(at(cyl(0.048, 0.038, 0.13, 8), w * 0.26, h + 0.135, -d * 0.28)));
  f.add({ c: 0xd4a45a, r: 0.7 }, tf(at(box(0.36, 0.12, 0.26, 0.04), w * 0.10, h + 0.13, -d * 0.20)));

  const cx = w * 0.5 + 0.34;
  f.add(wood, tf(at(box(0.46, 0.34, 0.42, 0.02), cx, 0.17, 0.04)));
  f.add(topWood, tf(at(box(0.42, 0.30, 0.38, 0.02), cx + 0.02, 0.49, 0.08, 0, 0.18)));
  f.add({ c: 0xe06030, r: 0.5 }, tf(at(new THREE.SphereGeometry(0.065, 7, 5), cx - 0.06, 0.67, 0.05)));
  f.add({ c: 0xe8b838, r: 0.5 }, tf(at(new THREE.SphereGeometry(0.065, 7, 5), cx + 0.08, 0.67, 0.10)));

  const bx = -(w * 0.5 + 0.36);
  f.add(trim, tf(at(box(0.50, 0.78, 0.04, 0.01), bx, 0.39, -0.22, 0.14, 0.25)));
  f.add(trim, tf(at(box(0.50, 0.78, 0.04, 0.01), bx, 0.39, 0.02, -0.14, 0.25)));
  f.add(dark, tf(at(box(0.40, 0.62, 0.05, 0.008), bx, 0.42, -0.22, 0.14, 0.25)));

  const nBulbs = 7;
  const sy = roofH - 0.25;
  const sz = -0.10 - awnD * 0.49;
  const cs = Math.cos(ry), sn = Math.sin(ry);
  for (let i = 0; i < nBulbs; i++) {
    const u = i / (nBulbs - 1);
    const lx = (u - 0.5) * (awnW - 0.25);
    const sag = 0.14 * Math.sin(u * Math.PI);
    const ly = sy - sag;
    f.add(bulb, tf(at(new THREE.SphereGeometry(0.036, 7, 6), lx, ly, sz)));
    const gx = wx + lx * cs + sz * sn;
    const gz = -wy - lx * sn + sz * cs;
    lamps.push({ p: [gx, deckY + ly, gz], c: 0xffc66e, size: 0.42 });
  }
  f.add(
    dark,
    tf(
      limb(
        [
          [-awnW * 0.48, sy, sz],
          [0, sy - 0.15, sz],
          [awnW * 0.48, sy, sz],
        ],
        [0.008, 0.008, 0.008],
        1,
        10,
        5,
      ),
    ),
  );
  f.add(bulb, tf(at(box(w * 0.85, 0.03, 0.03, 0.005), 0, roofH - 0.17, -d * 0.35)));

  const vendor = randomLook(R);
  vendor.hat = R() < 0.6 ? 'cap' : 'none';
  vendor.hatColor = cA;
  // Stand clear behind the wooden counter body (which extends to +0.22 * d)
  const vBack = d * 0.36;
  const vx = wx + vBack * sn;
  const vy = wy - vBack * cs;
  addStaticPerson(f, vendor, vx, deckY, vy, ry, false, cB, crowd);
}

/** Adds a café umbrella, round table, stools, cups and 1–2 seated patrons to `f`. */
function addCafeTable(
  f: Fused,
  lamps: Lamp[],
  R: () => number,
  wx: number,
  deckY: number,
  wy: number,
  ry: number,
  colors: readonly [number, number],
  crowd: Folk[] | null = null,
) {
  const tf = (g: THREE.BufferGeometry) => place(g, wx, deckY, wy, ry);
  const wood: Finish = { c: 0x9c7046, r: 0.72 };
  const iron: Finish = { c: 0x262b30, r: 0.55, m: 0.6 };
  const [cA, cB] = colors;

  f.add(iron, tf(at(cyl(0.24, 0.28, 0.04, 10), 0, 0.02, 0)));
  f.add(iron, tf(at(cyl(0.035, 0.045, 0.72, 8), 0, 0.38, 0)));
  f.add(wood, tf(at(cyl(0.54, 0.54, 0.05, 14), 0, 0.76, 0)));
  f.add({ c: 0xf4f2ec, r: 0.45 }, tf(at(cyl(0.11, 0.09, 0.018, 10), 0.16, 0.795, -0.10)));
  f.add({ c: 0xf4f2ec, r: 0.5 }, tf(at(cyl(0.038, 0.032, 0.09, 8), -0.20, 0.83, 0.12)));
  f.add({ c: cA, r: 0.6 }, tf(at(cyl(0.038, 0.032, 0.09, 8), 0.22, 0.83, 0.14)));

  f.add(wood, tf(at(cyl(0.026, 0.028, 2.28, 8), 0, 1.16, 0)));
  const segs = 8;
  const rU = 1.12;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    const wedge = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 2.34, 0,
      Math.cos(a0) * rU, 2.04, Math.sin(a0) * rU,
      Math.cos(a1) * rU, 2.04, Math.sin(a1) * rU,
    ]);
    wedge.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    wedge.computeVertexNormals();
    f.add({ c: i % 2 === 0 ? cA : cB, r: 0.86 }, tf(wedge));
    f.add(
      { c: i % 2 === 0 ? cA : cB, r: 0.86 },
      tf(at(box(2 * rU * Math.sin(Math.PI / segs), 0.14, 0.02, 0.005), Math.cos(am) * rU * 0.92, 1.98, Math.sin(am) * rU * 0.92, 0, -am + Math.PI * 0.5)),
    );
  }
  f.add({ c: 0xffe4a8, r: 0.3, s: S.warm }, tf(at(new THREE.SphereGeometry(0.04, 7, 6), 0, 2.05, 0)));
  lamps.push({ p: [wx, deckY + 2.05, -wy], c: 0xffc66e, size: 0.45 });

  const stoolCount = R() < 0.5 ? 2 : 3;
  const patronCount = R() < 0.65 ? 2 : 1;
  const baseA = R() * Math.PI;
  for (let i = 0; i < stoolCount; i++) {
    const a = baseA + (i * Math.PI * 2) / stoolCount;
    const sx = Math.cos(a) * 0.78;
    const sz = Math.sin(a) * 0.78;
    f.add(iron, tf(at(cyl(0.025, 0.03, 0.48, 7), sx, 0.24, sz)));
    f.add(iron, tf(at(cyl(0.16, 0.18, 0.03, 8), sx, 0.02, sz)));
    f.add(wood, tf(at(cyl(0.18, 0.18, 0.045, 10), sx, 0.49, sz)));

    if (i < patronCount) {
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const px = wx + sx * cs + sz * sn;
      const py = wy + sx * sn - sz * cs;
      const faceRy = Math.atan2(-(wx - px), wy - py);
      addStaticPerson(f, randomLook(R), px, deckY, py, faceRy, true, null, crowd);
    }
  }
}

interface KioskPlan {
  wx: number;
  deckY: number;
  wy: number;
  ry: number;
  compact: boolean;
  seed: number;
}

interface TablePlan {
  wx: number;
  deckY: number;
  wy: number;
  ry: number;
  colors: readonly [number, number];
  seed: number;
}

interface DockCluster {
  x: number;
  y: number;
  r: number;
  group: THREE.Group;
  built: boolean;
  kiosks: KioskPlan[];
  tables: TablePlan[];
  strollers: Stroller[];
  anglers: Angler[];
  batch: THREE.BatchedMesh | null;
  /** Those of them who are drawn with the crowd. */
  folk: Folk[];
}

interface Spot {
  x: number;
  y: number;
  r: number;
}

function clearOf(x: number, y: number, r: number, spots: Spot[]): boolean {
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const d = s.r + r;
    const dx = x - s.x, dy = y - s.y;
    if (dx * dx + dy * dy < d * d) return false;
  }
  return true;
}

/** Living waterfronts: strollers, pier anglers and harbor kiosks lazily built on approach, batched into <= 3 draw calls per dock, and culled beyond 360 m. */
export class DockLife {
  readonly group = new THREE.Group();
  private glow = glowSet();
  private mat: THREE.MeshStandardMaterial;
  private docks: DockCluster[] = [];
  /** The people, on all but Light and the old look: the same bodies as in the streets, two draws for everybody in sight. */
  private crowd: Crowd | null = null; private shown: { d: number; folk: Folk[] }[] = []; private list: Folk[] = [];

  constructor(world: World) {
    this.mat = dockMaterial(this.glow);
    if (modelled()) this.group.add((this.crowd = new Crowd(MOST_FOLK, () => 0, 1.7)).group);
    const places = world.meta.places.filter((p) => p.mode === 'dock');
    const usedSegs = new Set<Seg>();
    const globalSpots: Spot[] = [];
    // Reserve charging-post and Schlooper-boarding zones at every station berth so props/anglers never collide with them.
    for (const st of stations(world)) {
      for (const b of st.berths) {
        const sh = Math.sin(b.h), ch = Math.cos(b.h);
        globalSpots.push({ x: b.x - b.ox * 3.55 - sh * 1.2, y: b.y - b.oy * 3.55 - ch * 1.2, r: 2.6 });
        globalSpots.push({ x: b.x - b.ox * 3.75, y: b.y - b.oy * 3.75, r: 3.2 });
      }
    }

    // With the new marinas, nobody stands or walks where their roof is held up or their things are.
    const yards = !old() && !light() ? stations(world).filter((st) => st.marina && st.berths[0]).flatMap((st) => taken(world, st)) : []; globalSpots.push(...yards);
    const lying = !old() && !light() ? mess(world) : [];
    const blocked = (x: number, y: number, tx: number, ty: number, a: number, b: number) => globalSpots.some((q) => { if (q.r <= 0) return false; const u = Math.max(a, Math.min(b, (q.x - x) * tx + (q.y - y) * ty)); return Math.hypot(x + tx * u - q.x, y + ty * u - q.y) < q.r + 0.35; });

    for (let pi = 0; pi < places.length; pi++) {
      const placeInfo = places[pi];
      const R = rng(pi * 131 + Math.round(placeInfo.x * 3 + placeInfo.y * 5) + 17);

      for (const q of lying) if (Math.hypot(q.x - placeInfo.x, q.y - placeInfo.y) < 170) globalSpots.push({ x: q.x, y: q.y, r: -1.9 }); // close to it is fine, on it is not
      const segSet = new Set<Seg>();
      for (const g of world.near(placeInfo.x, placeInfo.y, 160)) {
        if ((g.s.k === 'pier' || g.s.k === 'wall') && !usedSegs.has(g)) segSet.add(g);
      }

      const candidates: {
        g: Seg;
        len: number;
        tx: number;
        ty: number;
        nx: number;
        ny: number;
        closed: boolean;
        inSign: number;
        waterPos: boolean;
        waterNeg: boolean;
        deckWidth: number;
      }[] = [];

      for (const g of segSet) {
        const len = Math.hypot(g.bx - g.ax, g.by - g.ay);
        if (len < 7 || g.s.h < 0.45 || g.s.h > 5.8) continue;
        const tx = (g.bx - g.ax) / len;
        const ty = (g.by - g.ay) / len;
        const nx = ty;
        const ny = -tx;
        const mx = (g.ax + g.bx) * 0.5;
        const my = (g.ay + g.by) * 0.5;
        if (Math.hypot(mx - placeInfo.x, my - placeInfo.y) > 165) continue;
        if (world.height(mx, my) > g.s.h + 0.7) continue;

        if (g.s.c === 1) {
          const inP = pointInPoly(mx + nx * 1.2, my + ny * 1.2, g.s.p);
          const inN = pointInPoly(mx - nx * 1.2, my - ny * 1.2, g.s.p);
          if (inP === inN) continue;
          const inSign = inP ? 1 : -1;
          const outSign = -inSign;
          const hasWater = world.depth(mx + nx * outSign * 3.0, my + ny * outSign * 3.0) > 0.45;
          let deckWidth = 2.0;
          if (pointInPoly(mx + nx * inSign * 4.2, my + ny * inSign * 4.2, g.s.p)) deckWidth = 5.2;
          if (pointInPoly(mx + nx * inSign * 6.5, my + ny * inSign * 6.5, g.s.p)) deckWidth = 7.5;
          candidates.push({
            g, len, tx, ty, nx, ny, closed: true, inSign,
            waterPos: outSign > 0 && hasWater,
            waterNeg: outSign < 0 && hasWater,
            deckWidth,
          });
        } else {
          const waterPos = world.depth(mx + nx * (g.r + 2.4), my + ny * (g.r + 2.4)) > 0.45;
          const waterNeg = world.depth(mx - nx * (g.r + 2.4), my - ny * (g.r + 2.4)) > 0.45;
          candidates.push({
            g, len, tx, ty, nx, ny, closed: false, inSign: 0,
            waterPos, waterNeg, deckWidth: g.r * 2,
          });
        }
      }

      if (!candidates.length) continue;
      candidates.sort((a, b) => b.deckWidth * 4 + b.len - (a.deckWidth * 4 + a.len));

      const kiosks: KioskPlan[] = [];
      const tables: TablePlan[] = [];
      const strollers: Stroller[] = [];
      const anglers: Angler[] = [];
      let kiosksPlaced = 0;
      let anglersPlaced = 0;
      let strollersPlaced = 0;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const trackBounds = (x: number, y: number) => {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      };

      // 1. Plan 1–2 food & drink kiosks + café umbrella tables on roomy piers (geometry built lazily on approach)
      for (const c of candidates) {
        if (kiosksPlaced >= 2) break;
        if (c.len < 11 || c.deckWidth < 3.8) continue;
        const compact = c.deckWidth < 5.0;
        const deckY = c.g.s.h;
        const sPos = c.len * (0.32 + R() * 0.36);

        let lat = 0;
        let faceX = c.nx;
        let faceY = c.ny;
        if (c.closed) {
          lat = c.inSign * (compact ? 2.1 : 3.2);
          faceX = -c.nx * c.inSign;
          faceY = -c.ny * c.inSign;
        } else {
          const waterSign = c.waterPos ? 1 : c.waterNeg ? -1 : 1;
          lat = -waterSign * Math.min(c.g.r - (compact ? 1.15 : 1.5), compact ? 0.45 : 1.1);
          faceX = c.nx * waterSign;
          faceY = c.ny * waterSign;
        }

        const kx = c.g.ax + c.tx * sPos + c.nx * lat;
        const ky = c.g.ay + c.ty * sPos + c.ny * lat;
        if (c.closed && !pointInPoly(kx, ky, c.g.s.p)) continue;
        if (!clearOf(kx, ky, 4.5, globalSpots)) continue;

        const ry = Math.atan2(-faceX, faceY);
        const palette = pick(AWNINGS, R);
        kiosks.push({ wx: kx, deckY, wy: ky, ry, compact, seed: Math.floor(R() * 1e9) + 1 });
        globalSpots.push({ x: kx, y: ky, r: compact ? 2.4 : 3.0 });
        trackBounds(kx, ky);
        kiosksPlaced++;
        usedSegs.add(c.g);

        const tableOffsets = c.len > 18 ? [3.6, -3.6] : [3.4];
        let tablesAdded = 0;
        for (const off of tableOffsets) {
          if (tablesAdded >= 2) break;
          const ts = sPos + off;
          if (ts < 2.2 || ts > c.len - 2.2) continue;
          const txp = c.g.ax + c.tx * ts + c.nx * lat;
          const typ = c.g.ay + c.ty * ts + c.ny * lat;
          if (c.closed && !pointInPoly(txp, typ, c.g.s.p)) continue;
          if (!clearOf(txp, typ, 1.9, globalSpots)) continue;
          tables.push({ wx: txp, deckY, wy: typ, ry, colors: palette, seed: Math.floor(R() * 1e9) + 1 });
          globalSpots.push({ x: txp, y: typ, r: 1.65 });
          trackBounds(txp, typ);
          tablesAdded++;
        }
      }

      // 2. Plan anglers along water-facing pier edges
      for (const c of candidates) {
        if (anglersPlaced >= 4) break;
        if (!c.waterPos && !c.waterNeg) continue;
        if (c.len < 8) continue;
        const sideSign = c.closed ? -c.inSign : c.waterPos && c.waterNeg ? (R() < 0.5 ? 1 : -1) : c.waterPos ? 1 : -1;
        const edgeLat = c.closed ? c.inSign * 0.48 : sideSign * Math.max(0.25, c.g.r - 0.38);
        const slots = Math.min(2, Math.floor(c.len / 12) + 1);
        for (let k = 0; k < slots && anglersPlaced < 4; k++) {
          const sPos = 2.5 + ((k + 0.35 + R() * 0.3) / slots) * (c.len - 5.0);
          if (sPos < 1.8 || sPos > c.len - 1.8) continue;
          const ax = c.g.ax + c.tx * sPos + c.nx * edgeLat;
          const ay = c.g.ay + c.ty * sPos + c.ny * edgeLat;
          if (c.closed && !pointInPoly(ax, ay, c.g.s.p)) continue;
          const outX = c.nx * sideSign;
          const outY = c.ny * sideSign;
          if (world.depth(ax + outX * 2.4, ay + outY * 2.4) < 0.35) continue;
          if (!clearOf(ax, ay, 3.2, globalSpots)) continue;

          const ry = Math.atan2(-outX, outY);
          anglers.push(planAngler(R, ax, c.g.s.h, ay, ry));
          globalSpots.push({ x: ax, y: ay, r: 1.5 });
          trackBounds(ax, ay);
          anglersPlaced++;
          usedSegs.add(c.g);
        }
      }

      // 3. Plan strolling waterfront NPCs walking along pier decks
      for (const c of candidates) {
        if (strollersPlaced >= 5) break;
        if (c.len < 10) continue;
        const deckY = c.g.s.h;
        const sMin = 1.6;
        const sMax = c.len - 1.6;
        if (sMax - sMin < 5.5) continue;

        let lat = 0;
        if (c.closed) {
          lat = c.inSign * (1.25 + R() * 0.65);
          const x0 = c.g.ax + c.tx * sMin + c.nx * lat, y0 = c.g.ay + c.ty * sMin + c.ny * lat;
          const x1 = c.g.ax + c.tx * sMax + c.nx * lat, y1 = c.g.ay + c.ty * sMax + c.ny * lat;
          const xm = (x0 + x1) * 0.5, ym = (y0 + y1) * 0.5;
          if (!pointInPoly(x0, y0, c.g.s.p) || !pointInPoly(x1, y1, c.g.s.p) || !pointInPoly(xm, ym, c.g.s.p)) continue;
        } else {
          const maxOff = Math.max(0, c.g.r - 0.85);
          lat = (R() * 2 - 1) * Math.min(maxOff, 1.1);
        }

        const baseX = c.g.ax + c.nx * lat;
        const baseY = c.g.ay + c.ny * lat;
        const countOnSeg = c.len > 36 && strollersPlaced < 4 ? 2 : 1;
        for (let k = 0; k < countOnSeg && strollersPlaced < 5; k++) {
          const laneLat = k === 0 ? lat : c.closed ? c.inSign * 1.95 : -lat;
          const bx = c.g.ax + c.nx * laneLat;
          const by = c.g.ay + c.ny * laneLat;
          const segStart = countOnSeg === 2 ? (k === 0 ? sMin : (sMin + sMax) * 0.5 + 1.0) : sMin;
          const segEnd = countOnSeg === 2 ? (k === 0 ? (sMin + sMax) * 0.5 - 1.0 : sMax) : sMax;
          if (segEnd - segStart < 5.0 || blocked(bx, by, c.tx, c.ty, segStart, segEnd)) continue;

          strollers.push(planStroller(R, bx, by, c.tx, c.ty, deckY, segStart, segEnd));
          trackBounds(baseX + c.tx * segStart, baseY + c.ty * segStart);
          trackBounds(baseX + c.tx * segEnd, baseY + c.ty * segEnd);
          strollersPlaced++;
          usedSegs.add(c.g);
        }
      }

      if (!kiosks.length && !tables.length && !strollers.length && !anglers.length) continue;

      const cx = Number.isFinite(minX) ? (minX + maxX) * 0.5 : placeInfo.x;
      const cy = Number.isFinite(minY) ? (minY + maxY) * 0.5 : placeInfo.y;
      const r = Number.isFinite(minX) ? Math.hypot(maxX - minX, maxY - minY) * 0.5 : 40;

      const dockGroup = new THREE.Group();
      dockGroup.visible = false;
      this.group.add(dockGroup);
      this.docks.push({ x: cx, y: cy, r, group: dockGroup, built: false, kiosks, tables, strollers, anglers, batch: null, folk: [] });
    }
  }

  /** Lazily builds a dock's GPU geometry into <= 3 draw calls (1 static Fused mesh, 1 dynamic BatchedMesh, 1 lamp halo Points). */
  private buildDock(d: DockCluster): void {
    d.built = true;
    const staticFused = new Fused();
    const lamps: Lamp[] = [];

    for (const k of d.kiosks) addKiosk(staticFused, lamps, rng(k.seed), k.wx, k.deckY, k.wy, k.ry, k.compact, this.crowd && d.folk);
    for (const tb of d.tables) addCafeTable(staticFused, lamps, rng(tb.seed), tb.wx, tb.deckY, tb.wy, tb.ry, tb.colors, this.crowd && d.folk);
    for (const a of d.anglers) addAnglerStaticBody(staticFused, a);

    if (d.kiosks.length || d.tables.length || d.anglers.length) {
      const staticMesh = staticFused.build(this.mat, true);
      staticMesh.matrixAutoUpdate = false;
      staticMesh.updateMatrix();
      d.group.add(staticMesh);
    }

    if (lamps.length) {
      const pts = halos(lamps);
      pts.matrixAutoUpdate = false;
      pts.updateMatrix();
      d.group.add(pts);
    }

    if (this.crowd) for (const q of [...d.strollers, ...d.anglers]) if (q.who) d.folk.push(q.who);
    const walkers = this.crowd ? [] : d.strollers, instCount = walkers.length * 5 + d.anglers.length * 3;
    if (instCount > 0) {
      const strollerGeos = walkers.map((st) => buildStrollerGeos(st));
      const rodGeos = d.anglers.map((a) => buildRodGeo(a.rodLen));
      const lineGeo = d.anglers.length ? buildLineGeo() : null;
      const bobberGeo = d.anglers.length ? buildBobberGeo() : null;

      let totalVerts = 0;
      let totalIdx = 0;
      const countGeo = (g: THREE.BufferGeometry) => {
        totalVerts += g.attributes.position.count;
        totalIdx += g.index ? g.index.count : g.attributes.position.count;
      };
      for (const sg of strollerGeos) { countGeo(sg.body); countGeo(sg.leg); countGeo(sg.arm); }
      for (const rg of rodGeos) countGeo(rg);
      if (lineGeo) countGeo(lineGeo);
      if (bobberGeo) countGeo(bobberGeo);

      const batch = new THREE.BatchedMesh(instCount, totalVerts, totalIdx, this.mat);
      batch.frustumCulled = false;
      batch.perObjectFrustumCulled = false;
      batch.sortObjects = false;
      batch.castShadow = true;
      batch.receiveShadow = true;
      batch.matrixAutoUpdate = false;
      batch.updateMatrix();

      for (let i = 0; i < walkers.length; i++) {
        const st = walkers[i];
        const sg = strollerGeos[i];
        const bodyGid = batch.addGeometry(sg.body);
        const legGid = batch.addGeometry(sg.leg);
        const armGid = batch.addGeometry(sg.arm);
        st.bodyId = batch.addInstance(bodyGid);
        st.legLId = batch.addInstance(legGid);
        st.legRId = batch.addInstance(legGid);
        st.armLId = batch.addInstance(armGid);
        st.armRId = batch.addInstance(armGid);
        sg.body.dispose();
        sg.leg.dispose();
        sg.arm.dispose();
        writeStrollerMatrices(st, batch);
      }

      if (d.anglers.length && lineGeo && bobberGeo) {
        const lineGid = batch.addGeometry(lineGeo);
        const bobberGid = batch.addGeometry(bobberGeo);
        lineGeo.dispose();
        bobberGeo.dispose();
        for (let i = 0; i < d.anglers.length; i++) {
          const a = d.anglers[i];
          const rodGid = batch.addGeometry(rodGeos[i]);
          rodGeos[i].dispose();
          a.rodId = batch.addInstance(rodGid);
          a.lineId = batch.addInstance(lineGid);
          a.bobberId = batch.addInstance(bobberGid);
          updateAngler(a, 0, batch);
        }
      }

      d.batch = batch;
      d.group.add(batch);
    }

    // Drop plan arrays once baked so memory stays tight.
    d.kiosks.length = 0;
    d.tables.length = 0;
  }

  /** Lazily builds & animates nearby docks (<= 360 m from boat) and glows warm kiosk string lights at dusk/night. */
  update(t: number, dt: number, px: number, py: number, night: number, seaH?: (x: number, y: number) => number): void {
    const twinkle = 0.96 + 0.04 * Math.sin(t * 2.3);
    this.glow[S.warm].set(1.0, 0.68, 0.30).multiplyScalar((0.06 + night * 2.55) * twinkle);

    let anyVisible = false; this.shown.length = 0;
    const ease = dt > 0 ? 1 - Math.exp(-dt * 7) : 0;

    for (let di = 0; di < this.docks.length; di++) {
      const d = this.docks[di];
      const dist = Math.hypot(d.x - px, d.y - py);
      const vis = dist - d.r <= DOCK_CULL_DIST;
      if (!vis) {
        d.group.visible = false;
        continue;
      }
      if (!d.built) this.buildDock(d);
      d.group.visible = true;
      anyVisible = true;
      if (d.folk.length) this.shown.push({ d: dist - d.r, folk: d.folk });

      const batch = d.batch;
      if (!batch && !this.crowd) continue;

      for (let i = 0; i < d.strollers.length; i++) {
        const st = d.strollers[i];
        if (dt > 0) {
          if (st.pause > 0) {
            st.pause -= dt;
            st.swing += (0 - st.swing) * ease;
          } else {
            st.s += st.dir * st.speed * dt; st.gone += st.speed * dt;
            if (st.s >= st.sMax) {
              st.s = st.sMax;
              st.dir = -1;
              st.rest = st.pause = 0.7 + ((i * 37) % 10) * 0.14;
            } else if (st.s <= st.sMin) {
              st.s = st.sMin;
              st.dir = 1;
              st.rest = st.pause = 0.7 + ((i * 53) % 10) * 0.14;
            }
            st.phase += (st.speed / 0.72) * Math.PI * dt;
            st.swing += (1 - st.swing) * ease;
          }
          const wantYaw = Math.atan2(-(st.tx * st.dir), st.ty * st.dir);
          const diff = Math.atan2(Math.sin(wantYaw - st.yaw), Math.cos(wantYaw - st.yaw));
          st.yaw += diff * ease;
        }
        if (st.who) { const q = st.who; q.x = st.ax + st.tx * st.s; q.y = st.ay + st.ty * st.s; q.a = -st.yaw; q.gait = st.gone; q.pose = st.pause > 0 ? -(1 + Math.min(0.999, 1 - st.pause / st.rest)) : 0; } else if (batch) writeStrollerMatrices(st, batch);
      }

      for (let i = 0; i < d.anglers.length; i++) {
        updateAngler(d.anglers[i], t, batch, seaH);
      }
    }
    if (this.crowd) {
      const l = this.list; l.length = 0; this.shown.sort((a, b) => a.d - b.d); for (const s of this.shown) for (const q of s.folk) if (l.length < MOST_FOLK) { if (q.pose! <= STAYS.sit) q.gait = t * sizeOf(q.look); l.push(q); }
      this.crowd.update(l, px, py, 0);
    }

    this.group.visible = anyVisible;
  }
}
