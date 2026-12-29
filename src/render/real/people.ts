// People: one skinned mesh each, with joints, so the same figure can sit, stand, walk, steer and wave. Sock Boy is one of them.
// In her own frame a figure stands at the origin, feet at y = 0, facing -Z.
import * as THREE from 'three';
import { next } from '../look.ts';
import { S, vesselFinish } from './finish.ts';
import type { Finish } from './finish.ts';
import { at, box, cyl, limb, surf } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { GOLD, wearOf } from '../../sim/look.ts';
import type { Look, Wear } from '../../sim/look.ts';
import { B, Body, ELBOW, HIP, KNEE, LX, NECK, PIVOT, SHOULDER, SX, WAIST, ball, ease, shade } from './figure.ts';
import { drape, below, cloth, coat, hands, longSleeve, neck, newHat, shirt } from './wardrobe.ts';
import type { Torso } from './wardrobe.ts';
import { faceOf, weave } from './sockface.ts';
import { fleshAndCloth, passenger } from './passenger.ts';
import { light } from '../level.ts';
import { old } from '../look.ts';

/** Whether somebody is drawn the modelled way of passenger.ts: anyone with an ordinary head in ordinary clothes, but not on Light or with `?look=old`. */
const modelled = (o: Look) => o.head === 'person' && (!o.wear || o.hat === 'hood') && !light() && !old();

/** Where the end of the sock goes. All are about as long, so the face stays put. */
const TOES: Record<Wear['toe'], P3[]> = {
  side: [[0.014, 1.802, 0.032], [0.056, 1.840, 0.086], [0.100, 1.786, 0.132], [0.114, 1.718, 0.144]], left: [[-0.014, 1.802, 0.032], [-0.056, 1.840, 0.086], [-0.100, 1.786, 0.132], [-0.114, 1.718, 0.144]],
  back: [[0, 1.802, 0.034], [0, 1.842, 0.101], [0, 1.790, 0.166], [0, 1.722, 0.186]], front: [[0, 1.806, -0.018], [0, 1.866, -0.070], [0, 1.846, -0.150], [0, 1.786, -0.186]], up: [[0.004, 1.808, 0.006], [0.002, 1.880, 0.016], [0.016, 1.940, 0.040], [0.044, 1.972, 0.088]],
};
/** A tube sock for a head: ribbed cuff and stripes at the neck, a face on the front, the heel behind, and the toe flopped over on top. */
function sockHead(b: Body, o: Look) {
  const W = wearOf(o), c = new THREE.CatmullRomCurve3([
    [0, 1.43, 0.004], [0, 1.52, 0.004], [0, 1.622, -0.004], [0, 1.72, 0.002], ...TOES[o.hat === 'none' ? W.toe : 'side'],
  ].map((p) => new THREE.Vector3(...p)));
  const P = new THREE.Vector3(), T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
  const R = [0.054, 0.064, 0.095, 0.104, 0.089, 0.066, 0.058, 0.053], len = c.getLength();
  const skin = (t: number, a: number, puff = 0): P3 => {
    // Tuck the floppy toe under headwear above the brows. Keep the same curve for the face.
    const tuck = o.hat !== 'none' && t > 0.53 ? (t - 0.53) / 0.47 : 0;
    if (tuck) t = 0.53;
    c.getPointAt(t, P); c.getTangentAt(t, T);
    X.set(1, 0, 0).addScaledVector(T, -T.x).normalize(); Y.crossVectors(X, T);
    const w = c.getUtoTmapping(t, 0) * (R.length - 1), j = Math.min(R.length - 2, Math.floor(w));
    let r = R[j] + (R[j + 1] - R[j]) * ease(w - j);
    if (t > 0.87) r *= Math.sqrt(Math.max(0, 1 - ((t - 0.87) / 0.13) ** 2));
    // Deep ribbed cuff at the neck, plump sculpted heel pouch behind, natural bend creases, and subtle toe seam ridge.
    const cuffRib = t < 0.20 ? 0.0028 * Math.cos(a * 28) * (1 - ease((t - 0.16) / 0.04)) : 0;
    const cuffLip = 0.0032 * Math.exp(-(((t - 0.015) / 0.018) ** 2));
    const heel = 0.021 * Math.exp(-(((t - 0.39) / 0.095) ** 2)) * Math.pow(Math.max(0, Math.sin(a)), 1.3);
    const fold = 0.0042 * Math.sin(t * 36 + a * 1.2) * Math.exp(-(((t - 0.63) / 0.085) ** 2));
    const seam = t > 0.96 ? 0.0022 * Math.abs(Math.sin(a)) * ((t - 0.96) / 0.04) : 0;
    r += puff + cuffRib + cuffLip + heel + fold + seam;
    if (tuck) {
      const angle = tuck * Math.PI / 2;
      r *= Math.cos(angle);
      P.y += 0.085 * Math.sin(angle);
    }
    return [P.x + (X.x * Math.cos(a) + Y.x * Math.sin(a)) * r, P.y + (X.y * Math.cos(a) + Y.y * Math.sin(a)) * r, P.z + (X.z * Math.cos(a) + Y.z * Math.sin(a)) * r];
  };
  const patch = (t0: number, t1: number, a0: number, a1: number, col: number, n: number, m: number, puff = 0) => {
    const g = surf(n, m, (u, v) => skin(t0 + (t1 - t0) * u, a0 + (a1 - a0) * v, puff), true), uv = g.attributes.uv;
    if (b.knitHead) b.knitPatch(uv, len, t0, t1, a0, a1);
    else for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) uv.setXY(i * (m + 1) + j, ((t0 + ((t1 - t0) * i) / n) * len) / 0.012, ((a0 + ((a1 - a0) * j) / m) / 6.28318) * 46);
    const gold = col === GOLD;
    b.add(gold ? { c: col, r: 0.34, m: 0.55, k: 0.65, s: S.knit } : { c: col, r: 0.97, s: S.knit }, g, 'head');
  };
  for (const [a, z, col, n] of [[0, 0.045, o.sock, 4], [0.045, 0.085, o.stripe, 3], [0.085, 0.112, o.sock, 2], [0.112, 0.152, o.stripe2, 3], [0.152, 0.865, o.sock, 38], [0.865, 1, o.stripe, 12]] as const) {
    patch(a, z, 0, Math.PI * 2, col, n, 46, col === o.sock ? 0 : 0.0009);
  }
  weave(b, o, W, { skin, patch, tucked: o.hat !== 'none' });
  // Distinct knit heel patch on the back of the sock head.
  patch(0.305, 0.485, Math.PI / 2 - 0.88, Math.PI / 2 + 0.88, o.stripe, 10, 16, 0.0014);
  faceOf(b, o, W, skin, (t) => c.getPointAt(t));
}

function personHead(b: Body, o: Look, detail: boolean) {
  const cy = 1.615, sk: Finish = { c: o.skin, r: 0.50, k: 0.14 }, hr: Finish = { c: o.hair, r: 0.72 };
  const bump = (x: number, y: number, cx: number, py: number, w: number, h: number) => Math.exp(-(((x - cx) / w) ** 2) - (((y - py) / h) ** 2));
  const face = (u: number, a: number, out = 0): P3 => { // u from crown to chin, a round the head with 0 at the nose
    const f = u * Math.PI, y = Math.cos(f), q = Math.sin(f), x = Math.sin(a) * q, z = -Math.cos(a) * q, low = Math.max(0, -y), front = Math.max(0, -z);
    let rx = 0.076 * (1 - 0.31 * Math.pow(low, 1.65)), rz = 0.096 * (1 - 0.13 * low), ry = 0.118;
    // Keep the crown and temples fitted to the same hats and glasses.
    if (detail && !out) rx += low * (0.014 + 0.025 * (o.build - 1));
    if (z > 0) rz *= 1 - 0.22 * low;
    rx += out; rz += out; ry += out;
    let push = 0;
    if (front > 0.28 && !out) {
      if (detail) {
        const side = Math.abs(x);
        push += 0.005 * bump(side, y, 0.13, -0.17, 0.08, 0.08)
          + 0.003 * bump(side, y, 0.56, -0.09, 0.19, 0.11)
          + 0.005 * bump(side, y, 0.12, -0.46, 0.29, 0.19)
          + 0.011 * bump(side, y, 0, -0.77, 0.35, 0.20);
      }
      push += 0.025 * bump(x, y, 0, -0.15, 0.14, 0.125)
        + 0.011 * bump(x, y, 0, 0.04, 0.095, 0.175)
        - 0.008 * (bump(x, y, 0.39, 0.09, 0.185, 0.105) + bump(x, y, -0.39, 0.09, 0.185, 0.105))
        + 0.0045 * (bump(x, y, 0.36, 0.24, 0.22, 0.07) + bump(x, y, -0.36, 0.24, 0.22, 0.07))
        + 0.0058 * bump(x, y, 0, -0.46, 0.24, 0.072)
        + 0.0075 * bump(x, y, 0, -0.79, 0.23, 0.14)
        + 0.0045 * (bump(x, y, 0.56, -0.20, 0.24, 0.19) + bump(x, y, -0.56, -0.20, 0.24, 0.19));
    }
    return [x * rx, cy + y * ry, z * rz - push];
  };
  b.add(sk, surf(detail ? 40 : 34, detail ? 52 : 42, (u, v) => face(u, v * Math.PI * 2 + Math.PI), true), 'head');
  // Sculpted ears with subtle helix rim.
  b.add(sk, [1, -1].flatMap((s) => {
    const ear = new THREE.SphereGeometry(0.0205, 10, 8); ear.scale(0.36, 1.28, 0.78);
    const lobe = new THREE.SphereGeometry(0.009, 8, 6); lobe.scale(0.5, 0.9, 0.8);
    return [at(ear, s * 0.076, cy - 0.006, 0.008, 0, s * 0.34), at(lobe, s * 0.075, cy - 0.026, 0.007)];
  }), 'head');
  for (const s of [1, -1]) {
    if (detail) {
      const warm: Finish = { c: shade(o.skin, 0.69), r: 0.61 };
      // Recessed ear bowl, lower eyelid and nostril in the shadow of the nose.
      b.add(warm, [
        ball(0.010, s * 0.082, cy - 0.004, 0.007, 0.19, 1.50, 0.90, 8),
        limb([[s * 0.017, cy + 0.010, -0.091], [s * 0.031, cy + 0.004, -0.087], [s * 0.044, cy + 0.010, -0.078]], [0.001, 0.002, 0.001], 1, 7, 5),
      ], 'head');
      b.add({ c: shade(o.skin, 0.32), r: 0.75 }, ball(0.0025, s * 0.007, cy - 0.023, -0.112, 1.13, 0.5, 0.75, 7), 'head');
    }
    b.add({ c: detail ? 0xe1dacf : 0xf6f3ee, r: 0.14, k: 1 }, ball(0.0135, s * 0.0295, cy + 0.010, -0.0775, 1.15, 0.78, 0.8), 'head');
    b.add({ c: o.eyes, r: 0.08, k: 1 }, ball(0.0068, s * 0.0290, cy + 0.010, -0.0862, 1, 1, 0.5, 10), 'head');
    b.add({ c: 0x070709, r: 0.04, k: 1 }, ball(0.0035, s * 0.0288, cy + 0.010, -0.0888, 1, 1, 0.4, 8), 'head');
    b.add({ c: 0xffffff, r: 0.05, k: 1 }, ball(0.0015, s * 0.0290 + 0.0022, cy + 0.0124, -0.0902, 1, 1, 0.5, 6), 'head');
    b.add({ c: shade(o.skin, 0.80), r: 0.58 }, limb([[s * 0.014, cy + 0.017, -0.0875], [s * 0.030, cy + 0.0235, -0.0885], [s * 0.046, cy + 0.016, -0.079]], [0.0022, 0.0034, 0.0022], 1, 6, 5), 'head');
    b.add(hr, limb([[s * 0.013, cy + 0.034, -0.0925], [s * 0.031, cy + 0.0415, -0.0895], [s * 0.050, cy + 0.034, -0.077]], [0.0030, 0.0044, 0.0020], 0.8, 8, 5), 'head');
  }
  b.add({ c: new THREE.Color(o.skin).lerp(new THREE.Color(0x9e3a3a), 0.36).getHex(), r: 0.44, k: 0.3 }, [
    limb([[-0.021, cy - 0.052, -0.0865], [0, cy - 0.0545, -0.0958], [0.021, cy - 0.052, -0.0865]], [0.0022, 0.0048, 0.0022], 0.9, 10, 6),
    limb([[-0.017, cy - 0.057, -0.087], [0, cy - 0.060, -0.0955], [0.017, cy - 0.057, -0.087]], [0.0020, 0.0044, 0.0020], 0.9, 8, 6),
  ], 'head');

  if (detail) {
    b.add({ c: shade(o.skin, 0.32), r: 0.63 }, limb([
      [-0.021, cy - 0.052, -0.087], [-0.010, cy - 0.057, -0.097],
      [0, cy - 0.0575, -0.0995], [0.010, cy - 0.057, -0.097], [0.021, cy - 0.052, -0.087],
    ], [0.0008, 0.0013, 0.0008], 0.9, 12, 5), 'head');
  }

  // Refined hair volume with fuller crown silhouette, layered locks & clean parting.
  const hat = o.hat !== 'none';
  if (o.style !== 'bald') {
    const curl = o.style === 'curly', thick = hat ? 0.007 : curl ? 0.034 : 0.0175;
    b.add(hr, surf(curl ? 28 : 18, 46, (u, v) => {
      const a = v * Math.PI * 2 + Math.PI, back = 0.5 - 0.5 * Math.cos(a), side = Math.abs(Math.sin(a));
      const end = 0.34 + 0.35 * ease(back * 1.7) + 0.06 * side + (o.style === 'long' || o.style === 'bun' ? 0.035 : 0);
      const q = u * end, crownLift = !hat ? 0.006 * Math.exp(-(((q - 0.16) / 0.14) ** 2)) : 0;
      const wave = curl ? 0.0072 * Math.sin(q * 62 + a * 3.5) * Math.sin(a * 11) * (1 - u * 0.7) : 0.0022 * Math.sin(a * 21 + q * 6) * Math.min(1, u * 3);
      return face(q, a, thick * (0.38 + 0.62 * Math.sin(Math.min(1, (1 - u) * 5) * 1.57)) + crownLift + wave);
    }, true), 'head');
    if (o.style === 'short' && !hat) {
      // Subtle styled top-front volume sweep so short hair reads crisply from side & 3/4 angles.
      b.add(hr, limb([[-0.052, cy + 0.095, -0.048], [0.006, cy + 0.118, -0.055], [0.056, cy + 0.096, -0.036]], [0.018, 0.026, 0.016], 0.65, 10, 10), 'head');
    }
    if (o.style === 'long' && o.hat !== 'hood') {
      b.add(hr, [
        limb([[0, cy + 0.035, 0.064], [0, cy - 0.085, 0.094], [0, cy - 0.225, 0.096], [0, cy - 0.32, 0.082]], [0.078, 0.094, 0.088, 0.034], 0.48, 16, 16),
        ...[1, -1].flatMap((s) => [
          limb([[s * 0.068, cy + 0.038, 0.016], [s * 0.086, cy - 0.06, 0.030], [s * 0.084, cy - 0.205, 0.035]], [0.027, 0.029, 0.012], 0.76, 10, 10),
          limb([[s * 0.056, cy + 0.02, 0.055], [s * 0.068, cy - 0.11, 0.072], [s * 0.060, cy - 0.25, 0.070]], [0.030, 0.032, 0.014], 0.72, 10, 9),
        ]),
      ], 'head');
    }
    if (o.style === 'bun' && !hat) {
      b.add(hr, ball(0.049, 0, cy + 0.088, 0.084, 1.02, 0.92, 0.96, 16), 'head');
      b.add({ c: o.stripe, r: 0.8 }, at(new THREE.TorusGeometry(0.034, 0.006, 6, 20), 0, cy + 0.075, 0.066, 0.85), 'head');
    }
  }
  if (o.beard) {
    b.add(hr, surf(10, 32, (u, v) => {
      const a = (v - 0.5) * 3.3;
      return face(0.59 + u * 0.41 - 0.06 * Math.abs(a) + (Math.abs(a) < 0.34 ? 0.065 * (1 - u) : 0), a, 0.0085 * Math.sin(Math.min(1, u * 4) * 1.57));
    }, false), 'head');
  }

  // Crisp sunglasses: sculpted outer frame rims, recessed glossy dark lenses, bridge, brow bar & hooked temples.
  if (o.glasses) {
    const frame: Finish = { c: 0x111318, r: 0.22, m: 0.25, k: 0.6 }, lens: Finish = { c: 0x070d14, r: 0.04, m: 0.45, k: 1 };
    b.add(frame, [
      ...[1, -1].flatMap((s) => [
        // Outer frame bezel & corner hinge lug.
        at(box(0.048, 0.033, 0.0055, 0.004), s * 0.0305, cy + 0.0105, -0.0975, 0, s * -0.15),
        at(box(0.009, 0.006, 0.006, 0.0015), s * 0.056, cy + 0.0175, -0.092, 0, s * -0.2),
        // Slender tapered temple arm curving back over the ear.
        limb([[s * 0.056, cy + 0.0175, -0.091], [s * 0.077, cy + 0.0165, -0.035], [s * 0.079, cy + 0.013, 0.006], [s * 0.076, cy - 0.008, 0.025]], [0.0026, 0.0025, 0.0023, 0.0018], 0.65, 9, 6),
      ]),
      // Arched nose bridge & sleek top brow bar.
      limb([[-0.011, cy + 0.014, -0.100], [0, cy + 0.0185, -0.1025], [0.011, cy + 0.014, -0.100]], [0.0024, 0.0024, 0.0024], 1, 5, 5),
      limb([[-0.026, cy + 0.026, -0.0985], [0, cy + 0.0275, -0.1015], [0.026, cy + 0.026, -0.0985]], [0.0018, 0.0018, 0.0018], 1, 6, 5),
    ], 'head');
    // Glossy recessed tinted lenses protruding fractionally forward of the frame backing.
    b.add(lens, [1, -1].map((s) => at(box(0.041, 0.026, 0.003, 0.0025), s * 0.0305, cy + 0.0105, -0.0996, 0, s * -0.15)), 'head');
  }
}

/** A hood pulled up round the head, open at the front, with a rolled edge, and the rest of what makes a hoodie: long sleeves with cuffs, a pocket, a hem and two cords. */
function hoodie(b: Body, o: Look) {
  const f: Finish = { c: o.top, r: 0.94 }, band: Finish = { c: shade(o.top, 0.80), r: 0.96 }, pale: Finish = { c: 0xd8d6cf, r: 0.9 }, metal: Finish = { c: 0xbac2c8, r: 0.25, m: 0.85 }, w = o.build, sock = o.head === 'sock', cy = sock ? 1.667 : 1.626;
  const skin = (u: number, v: number, puff = 0): P3 => { // u from the edge of the opening to the back of the head, v round it
    const a = v * 6.28318, up = Math.sin(a), side = Math.cos(a), from = 0.98 + 0.10 * up, t = from + (Math.PI - from) * u, q = Math.sin(t), low = Math.max(0, -up), k = (1 + puff) * (sock ? 1.23 : 1), fold = 0.0038 * Math.sin(u * 13 + side * 4) * Math.sin(u * 3.1);
    return [side * q * (0.114 + fold) * k * (1 - 0.10 * Math.max(0, up)), Math.max(1.442 + 0.018 * u, cy + up * q * (0.160 + 0.045 * low + fold) * k + 0.012 * u * Math.max(0, up)), 0.012 - Math.cos(t) * 0.133 * k - 0.022 * Math.max(0, up) * (1 - u) ** 2 + 0.012 * u * Math.max(0, up)];
  };
  b.add(f, surf(22, 44, (u, v) => skin(u, v), true), 'head', 'chest', 1.475, 0.035);
  // Crisp rolled hood rim welt around the face opening.
  b.add(band, surf(7, 44, (u, v) => { const p = skin(0.02, v), a = u * 6.28318, d = skin(0.10, v), r = 0.0082; return [p[0] * (1 + Math.cos(a) * r * 9), p[1] + (p[1] - cy) * Math.cos(a) * r * 8, p[2] + Math.sin(a) * r + (d[2] - p[2]) * 0.05]; }, true), 'head', 'chest', 1.475, 0.035);
  b.add(f, at(new THREE.TorusGeometry(0.091, 0.027, 10, 32).rotateX(Math.PI / 2).scale(1.12, 0.9, 0.94), 0, 1.442, 0.010, 0.10), 'chest');
  for (const s of [1, -1]) {
    const arm = s > 0 ? 'armR' : 'armL', fore = s > 0 ? 'foreR' : 'foreL', x = s * SX, e = s * (SX + 0.03), h = s * (SX + 0.036);
    b.add(f, limb([[x - s * 0.032, 1.412, 0.003], [x + s * 0.004, 1.374, 0.003], [x + s * 0.019, ELBOW + 0.13, 0.003], [e, ELBOW, 0.004], [h, 0.99, -0.004], [h, 0.885, -0.010]], [0.042, 0.060, 0.056, 0.051, 0.046, 0.041], 1, 26, 16), arm, fore, ELBOW, 0.05);
    b.add(band, limb([[h, 0.914, -0.008], [h, 0.888, -0.010], [h, 0.862, -0.011]], [0.039, 0.040, 0.035], 1, 7, 14), fore);
    b.add(pale, limb([[s * 0.030, 1.442, -0.082], [s * 0.034, 1.38, -0.114], [s * 0.036, 1.298, -0.124]], [0.0032, 0.0032, 0.0036], 1, 10, 6), 'chest');
    b.add(metal, at(cyl(0.0038, 0.0038, 0.014, 6), s * 0.036, 1.292, -0.124), 'chest');
  }
  b.add(band, surf(5, 34, (u, v) => { const a = v * 6.28318, r = 1.036 + 0.02 * Math.sin(u * Math.PI); return [Math.cos(a) * 0.170 * w * r, 0.880 + u * 0.052, Math.sin(a) * 0.126 * w * r + 0.004]; }, true), 'hips');
  b.add(band, at(box(0.204 * w, 0.124, 0.014, 0.006), 0, 1.018, -0.105 * w - 0.003, 0.035), 'chest', 'hips', WAIST, 0.08);
}

/** Hats fit over either kind of head. */
function hat(b: Body, o: Look) {
  if (o.hat === 'none') return;
  if (o.hat === 'hood') { hoodie(b, o); return; }
  const sock = o.head === 'sock', y = sock ? 1.798 : 1.685, z = sock ? 0.011 : 0.006, tilt = sock ? 0.05 : 0, k = sock ? 1.20 : 1.06;
  const on = (g: THREE.BufferGeometry, up = 0, fwd = 0) => { g.scale(k, k, k); return at(g, 0, y + up, z + fwd, tilt); };
  const hatc = o.wear?.hatc ?? -1, dyed = (c: number) => (hatc < 0 ? c : hatc);
  const dome = (r: number, h: number) => { const g = new THREE.SphereGeometry(r, 28, 13, 0, 6.2832, 0, 1.57); g.scale(0.90, h / r, 1.05); return g; };

  if (o.hat === 'captain') {
    const crown = new THREE.LatheGeometry([[0, 0.080], [0.072, 0.082], [0.120, 0.070], [0.124, 0.059], [0.096, 0.035], [0.091, 0.030]].map(([r, h]) => new THREE.Vector2(r, h)), 34);
    crown.scale(0.93, 1, 1.06);
    const wall = new THREE.CylinderGeometry(0.092, 0.091, 0.038, 34, 1, true); wall.scale(0.93, 1, 1.06);
    const piping = new THREE.TorusGeometry(0.119, 0.0028, 6, 32).rotateX(Math.PI / 2); piping.scale(0.93, 1, 1.06);
    b.add({ c: dyed(0xf7f5ef), r: 0.78 }, on(crown), 'head');
    b.add({ c: 0x131b2e, r: 0.72 }, [on(wall, 0.013), on(piping, 0.064)], 'head');
    // Curved glossy visor brim with slight downward sweep and clean outer lip.
    const peak = surf(7, 20, (u, v) => {
      const a = (v - 0.5) * 2.25, r = 0.092 + u * 0.044 * Math.cos(a * 0.60);
      return [Math.sin(a) * r * 0.93, -0.002 - u * 0.019 - u * u * 0.004, -Math.cos(a) * r * 1.06];
    });
    b.add({ c: 0x0b0e15, r: 0.10, k: 1 }, on(peak), 'head');
    // Gold emblem badge, braided chin-cord & brass side buttons.
    b.add({ c: 0xdead38, r: 0.22, m: 1 }, [
      on(ball(0.0135, 0, 0.041, -0.105, 1.05, 1.18, 0.42)),
      on(limb([[-0.082, 0.006, -0.055], [-0.045, 0.003, -0.088], [0, 0.002, -0.102], [0.045, 0.003, -0.088], [0.082, 0.006, -0.055]], [0.0034, 0.0040, 0.0042, 0.0040, 0.0034], 1, 20, 6)),
      ...[1, -1].map((s) => on(ball(0.0052, s * 0.084, 0.009, -0.050, 0.7, 1, 1, 8))),
    ], 'head');
  } else if (newHat(b, o, wearOf(o), on, dome)) { /* one of the later ones */
  } else if (o.hat === 'beanie') {
    const kn = (g: THREE.BufferGeometry, su: number, sv: number) => {
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * su, uv.getX(i) * sv); return g;
    };
    b.add({ c: dyed(o.stripe), r: 0.98, s: S.knit }, kn(on(dome(0.095, 0.116), -0.006), 14, 48), 'head');
    // Thick ribbed folded beanie cuff brim with crisp seam edge.
    const cuff = new THREE.CylinderGeometry(0.098, 0.102, 0.036, 34, 2, true); cuff.scale(0.92, 1, 1.06);
    const cuffLip = new THREE.TorusGeometry(0.096, 0.011, 8, 34).rotateX(Math.PI / 2); cuffLip.scale(0.92, 1.35, 1.06);
    b.add({ c: shade(dyed(o.stripe), 0.84), r: 0.98, s: S.knit }, [kn(on(cuff, 0.006), 5, 48), kn(on(cuffLip, -0.004), 4, 48)], 'head');
    b.add({ c: 0xf2e9d8, r: 0.98, s: S.knit }, on(ball(0.029, 0, 0.120, 0, 1.02, 0.96, 1.02, 14)), 'head');
  } else {
    // Woven sun hat with slightly indented crown, undulating wide brim, edge binding & ribbon bow.
    const straw: Finish = { c: dyed(0xdcc088), r: 0.94 };
    b.add(straw, on(dome(0.095, 0.092), 0), 'head');
    const brimY = (u: number, a: number) => 0.002 - u * u * 0.019 + 0.007 * Math.sin(a * 2) * u;
    b.add(straw, on(surf(7, 44, (u, v) => {
      const a = v * 6.2832, r = 0.088 + u * 0.110;
      return [Math.cos(a) * r, brimY(u, a), Math.sin(a) * r];
    })), 'head');
    const edge = surf(2, 44, (u, v) => {
      const a = v * 6.2832, t = 0.93 + u * 0.08, r = 0.088 + t * 0.110;
      return [Math.cos(a) * r, brimY(t, a) + 0.0012, Math.sin(a) * r];
    });
    b.add({ c: o.stripe, r: 0.82 }, [
      on((() => { const g = new THREE.CylinderGeometry(0.093, 0.096, 0.025, 34, 1, true); g.scale(0.905, 1, 1.055); return g; })(), 0.014),
      on(edge),
      on(ball(0.014, 0.089, 0.014, 0.015, 0.5, 0.75, 1.4, 8)),
    ], 'head');
  }
}

function shortSleeve(b: Body, tp: Finish, trim: Finish, s: number) {
  const arm = s > 0 ? 'armR' : 'armL', x = s * SX;
  // Smoother deltoid shoulder sleeve blending cleanly into the upper arm, finished with a crisp cuff rim.
  b.add(tp, surf(18, 20, (u, v) => {
    const a = v * 6.28318, cap = u < 0.32 ? Math.sin((u / 0.32) * 1.5708) : 1, r = 0.0535 * cap + 0.003 * u;
    const top = SHOULDER + 0.024, y = top - 0.052 * (1 - Math.sqrt(Math.max(0, 1 - cap * cap))) - Math.max(0, u - 0.32) * 0.232;
    const lean = s * (0.021 * (top - y) / 0.22);
    return [x - s * 0.011 + lean + Math.cos(a) * r, y, Math.sin(a) * r * 1.02 + 0.003];
  }, true), arm);
  b.add(trim, at(new THREE.TorusGeometry(0.055, 0.0036, 7, 24).rotateX(Math.PI / 2), x + s * 0.0085, SHOULDER - 0.191, 0.003), arm);
}
/** The arm itself, and the hand. */
function arm(b: Body, sk: Finish, s: number, detail: boolean, bare = false) {
  const arm = s > 0 ? 'armR' : 'armL', fore = s > 0 ? 'foreR' : 'foreL', x = s * SX, e = s * (SX + 0.03), h = s * (SX + 0.036);
  if (bare) b.add(sk, limb([[x - s * 0.040, SHOULDER - 0.002, 0.003], [x - s * 0.006, SHOULDER - 0.026, 0.003], [x + s * 0.006, SHOULDER - 0.09, 0.003], [x + s * 0.018, ELBOW + 0.06, 0.002]], [0.034, 0.047, 0.045, 0.040], 1, 18, 16), arm);
  // Cleaner forearm taper to wrist.
  b.add(sk, limb([[x + s * 0.016, ELBOW + 0.13, 0.002], [e, ELBOW, 0.004], [h, 0.99, -0.004], [h, 0.872, -0.010]], [0.041, 0.038, 0.034, 0.024], 1, 18, 14), arm, fore, ELBOW, 0.045);
  if (detail) {
    // limb() flattens along Z. The palm needs its widest axis along the
    // finger row instead, with enough overlap to join the wrist and knuckles.
    const palm = limb([[h, 0.901, -0.010], [h, 0.842, -0.013], [h, 0.802, -0.013], [h, 0.782, -0.013]],
      [0.022, 0.020, 0.017, 0.014], 1.85, 12, 12);
    const thumb = limb([[h, 0.851, -0.027], [h - s * 0.009, 0.824, -0.047],
      [h - s * 0.021, 0.803, -0.059], [h - s * 0.027, 0.780, -0.056]],
      [0.017, 0.014, 0.010, 0.008], 1, 9, 8);
    b.add(sk, [palm, thumb], fore);
    // Little and ring fingers curl furthest toward the palm in a relaxed grip.
    const lengths = [0.078, 0.085, 0.080, 0.066];
    lengths.forEach((len, i) => {
      const z = -0.041 + i * 0.0185, curl = s * (0.013 + i * 0.005);
      const y = 0.806 - i * 0.001, r = 0.0104 - 0.00045 * i;
      b.add(sk, limb([[h, y, z], [h - curl * 0.10, y - len * 0.46, z],
        [h - curl * 0.48, y - len * 0.77, z + 0.001], [h - curl, y - len, z + 0.002]],
        [r, r, r * 0.84, r * 0.73], 0.95, 9, 7), fore);
    });
    return;
  }
  // Refined hand proportions: anatomical palm, angled thumb & gently tapered curved fingers.
  const fLen = [0.068, 0.075, 0.072, 0.057];
  b.add(sk, [
    limb([[h, 0.884, -0.010], [h, 0.838, -0.014], [h, 0.790, -0.014]], [0.024, 0.038, 0.033], 0.45, 9, 12),
    limb([[h - s * 0.003, 0.846, -0.038], [h - s * 0.010, 0.808, -0.059], [h - s * 0.014, 0.780, -0.062]], [0.0125, 0.0115, 0.0085], 1, 7, 8),
  ].concat([-0.029, -0.010, 0.009, 0.026].map((z, i) => limb([
    [h, 0.796, z - 0.012],
    [h - s * 0.004, 0.796 - fLen[i] * 0.52, z - 0.015],
    [h - s * 0.012, 0.796 - fLen[i], z - 0.015],
  ], [0.0098, 0.0090, 0.0068], 1, 6, 7))), fore);
}
/** Somebody who has been through the wardrobe. */
function dressed(b: Body, o: Look, W: Wear, torso: Torso, sk: Finish, detail: boolean) {
  const rough = W.top === 'sweater' ? { r: 0.98, s: S.knit } : { r: 0.86 }, main: Finish = { c: o.top, ...rough }, second: Finish = { c: W.top2, r: W.pattern === 'stripes' || W.pattern === 'band' ? 0.86 : 0.8 }, trim: Finish = { c: shade(o.top, 0.78), r: 0.9 }, w = o.build;
  cloth(b, torso, W, main, second); shirt(b, torso, W, main, second, trim);
  if (o.head !== 'sock') b.add(sk, limb([[0, 1.43, 0.006], [0, 1.50, 0.002], [0, 1.56, -0.002]], [0.053, 0.047, 0.049], 1, 8, 16), 'head', 'chest', NECK, 0.03);
  coat(b, torso, W); below(b, o, W, torso, sk, w); neck(b, W, torso); for (const s of [1, -1]) { const covered = W.over === 'blazer' || W.over === 'slicker', bare = W.sleeves === 'none' && !covered; if (W.sleeves === 'long' && !covered) longSleeve(b, main, trim, s, 0, W, second); else if (!bare && !covered) shortSleeve(b, main, trim, s); arm(b, sk, s, detail, bare); }
  hands(b, W); if (o.head === 'sock') sockHead(b, o); else personHead(b, o, detail); hat(b, o);
}

function build(o: Look): THREE.BufferGeometry {
  if (modelled(o)) { let extra: THREE.BufferGeometry | null = null; if (o.hat !== 'none' && o.hat !== 'hood') { const b = new Body(); hat(b, o); extra = b.geometry(); } return passenger(o, extra); }
  const detail = next();
  const b = new Body(), sk: Finish = { c: o.skin, r: 0.54 }, tp: Finish = { c: o.top, r: 0.86 }, trim: Finish = { c: shade(o.top, 0.78), r: 0.90 }, lg: Finish = { c: o.legs, r: 0.90 }, w = o.build;
  // Smoother sculpted torso with natural shoulder taper, chest contour, waist definition & clean hem.
  const prof: [number, number, number][] = [
    [0.892, 0.171 * w, 0.125 * w], [0.955, 0.156 * w, 0.114 * w], [1.05, 0.142 * w, 0.103 * w],
    [1.17, 0.152 * w, 0.110 * w], [1.275, 0.173 * w, 0.116], [1.350, 0.186, 0.109],
    [1.398, 0.174, 0.093], [1.434, 0.124, 0.076], [1.460, 0.078, 0.065], [1.476, 0.062, 0.061],
  ];
  if (detail) {
    // A fuller rib cage tapers into the waist. Leave the neck, arm and seat
    // attachments fixed so both wardrobe paths follow the same body.
    prof[2][1] += 0.006;
    prof[3][1] += 0.009;
    prof[3][2] += 0.006;
    prof[4][2] += 0.008 * w;
    prof[5][1] += 0.006 * w;
    prof[6][1] += 0.009 * w;
  }
  const line = new THREE.CatmullRomCurve3(prof.map((q) => new THREE.Vector3(...q))), v3 = new THREE.Vector3();
  /** The outside of the shirt: `u` from hem to neck, `a` round it, `out` metres further out. */
  const torso = (u: number, a: number, out = 0): P3 => {
    line.getPoint(Math.min(1, Math.max(0, u)), v3); v3.y += out; v3.z += out;
    const cs = Math.cos(a), sn = Math.sin(a), k = Math.pow(Math.abs(cs) ** 2.35 + Math.abs(sn) ** 2.35, -1 / 2.35);
    const chest = sn < 0 ? 0.0095 * Math.exp(-(((v3.x - 1.30) / 0.088) ** 2)) * -sn : 0;
    const fold = detail ? drape(u, a) : 0.0022 * Math.sin(a * 5 + v3.x * 24) * Math.exp(-(((v3.x - 0.98) / 0.09) ** 2));
    return [cs * k * (v3.y + fold), v3.x, sn * k * (v3.z + chest + fold) + 0.004];
  };
  if (o.wear && o.hat !== 'hood') { dressed(b, o, o.wear, torso, sk, detail); return b.geometry(); }
  b.add(tp, surf(42, 36, (u, v) => torso(u, v * 6.28318), true), 'chest', 'hips', WAIST, 0.08);

  // Jacket/shirt collar trim, subtle center placket & bottom hem welt (when not in a hoodie).
  b.add(trim, at(new THREE.TorusGeometry(0.0625, 0.0072, 8, 30).rotateX(Math.PI / 2), 0, 1.474, 0.004, 0.10), 'chest');
  if (o.hat !== 'hood') {
    b.add(trim, [
      // Turned collar welt & front zip/placket seam strip.
      at(new THREE.TorusGeometry(0.072, 0.006, 7, 26).rotateX(Math.PI / 2), 0, 1.462, 0.005, 0.16),
      surf(6, 34, (u, v) => {
        const a = v * 6.28318, r = 1.022 + 0.015 * Math.sin(u * Math.PI);
        return [Math.cos(a) * 0.171 * w * r, 0.884 + u * 0.026, Math.sin(a) * 0.125 * w * r + 0.004];
      }, true),
    ], 'chest', 'hips', WAIST, 0.08);
    b.add(trim, limb([[0, 1.456, -0.062], [0, 1.29, -0.118], [0, 1.08, -0.104 * w], [0, 0.90, -0.124 * w]], [0.0085, 0.009, 0.0085, 0.0085], 0.35, 14, 6), 'chest', 'hips', WAIST, 0.08);
    // Subtle waist belt & brushed metal buckle visible at the hem.
    b.add({ c: 0x26201b, r: 0.55 }, surf(3, 30, (u, v) => { const a = v * 6.28318; return [Math.cos(a) * 0.156 * w, 0.870 + u * 0.024, Math.sin(a) * 0.118 * w + 0.003]; }, true), 'hips');
    b.add({ c: 0xc8cdd2, r: 0.25, m: 0.9 }, at(box(0.032, 0.024, 0.008, 0.002), 0, 0.882, -0.118 * w), 'hips');
  }

  b.add(lg, limb([[0, 0.985, 0.002], [0, 0.90, 0.002], [0, 0.82, 0.002]], [0.126 * w, 0.140 * w, 0.088], 0.72, 10, 20), 'hips');
  if (o.head !== 'sock') b.add(sk, limb([[0, 1.43, 0.006], [0, 1.50, 0.002], [0, 1.56, -0.002]], [0.053, 0.047, 0.049], 1, 8, 16), 'head', 'chest', NECK, 0.03);

  for (const s of [1, -1]) {
    const thigh = s > 0 ? 'thighR' : 'thighL', shin = s > 0 ? 'shinR' : 'shinL';
    if (o.hat !== 'hood') {
      shortSleeve(b, tp, trim, s);
    }
    arm(b, sk, s, detail);
    // Smooth trouser legs with ankle cuff welt.
    b.add(lg, limb([[s * LX * 0.92, HIP + 0.03, 0.004], [s * LX, 0.70, 0.002], [s * (LX + 0.006), KNEE, 0], [s * (LX + 0.008), 0.27, 0.006], [s * (LX + 0.008), 0.085, 0.008]], [0.074 * w, 0.077 * w, 0.059, 0.054, 0.048], 1, 26, 16), thigh, shin, KNEE, 0.055);
    b.add({ c: shade(o.legs, 0.82), r: 0.92 }, at(new THREE.TorusGeometry(0.049, 0.0045, 6, 20).rotateX(Math.PI / 2), s * (LX + 0.008), 0.088, 0.008), shin);
    // Boat/deck sneakers with contoured upper, contrasting rubber sole & tongue trim.
    const f = s * (LX + 0.010);
    b.add({ c: 0xf4f1ea, r: 0.68 }, limb([[f, 0.052, 0.058], [f, 0.060, 0.0], [f, 0.050, -0.084], [f + s * 0.004, 0.040, -0.165]], [0.037, 0.045, 0.042, 0.029], 0.88, 14, 12), shin);
    b.add({ c: shade(o.top, 0.9), r: 0.8 }, at(box(0.038, 0.012, 0.065, 0.004), f, 0.072, -0.048, 0.28), shin);
    b.add({ c: 0x262930, r: 0.85 }, at(box(0.090, 0.022, 0.262, 0.010), f, 0.012, -0.052), shin);
  }
  if (o.head === 'sock') sockHead(b, o); else personHead(b, o, detail);
  hat(b, o);
  return b.geometry();
}

export type Stance = 'stand' | 'sit' | 'steer' | 'walk' | 'step' | 'wave' | 'lean' | 'heave' | 'slump';
/** Joint angles for each stance: chest lean, head nod, then upper arm (forward, out), forearm, thigh (forward, out), shin. */
const REST: Record<Stance, number[]> = {
  heave: [0.34, 0.16, 1.25, 0.14, 0.30, 0.10, 0.06, -0.12],
  stand: [0, 0, 0.06, 0.10, 0.18, 0, 0.03, 0],
  walk:  [0.06, 0.02, 0.04, 0.10, 0.38, 0, 0.02, 0],
  step:  [0.18, 0.24, 0.16, 0.42, 0.56, 0.10, 0.05, -0.18],
  wave:  [0, 0, 0.06, 0.10, 0.18, 0, 0.03, 0],
  sit:   [-0.10, 0.06, 0.42, 0.10, 0.95, 1.50, 0.10, -1.46],
  lean:  [-0.20, 0.08, 0.10, 1.05, 0.55, 1.50, 0.13, -1.40],
  /** Elbows on his knees and his head down. */ slump: [0.52, 0.34, 0.62, 0.06, 0.95, 1.46, 0.14, -1.46],
  steer: [0.07, -0.05, 0.86, 0.02, 0.72, 1.46, 0.10, -1.30],
};
const UP = new THREE.Vector3(0.03, ELBOW - SHOULDER, 0), LOW = new THREE.Vector3(0.008, 0.80 - ELBOW, -0.012), UPY = new THREE.Vector3(0, 1, 0), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), v6 = new THREE.Vector3(), to = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
/** From the figure's own frame to its chest's. */
const chestwards = (p: THREE.Vector3, chest: THREE.Bone, hips: THREE.Bone) => p.sub(hips.position).sub(chest.position).applyQuaternion(q3.copy(chest.quaternion).invert());
const clamp = THREE.MathUtils.clamp;
export class Person {
  readonly mesh: THREE.SkinnedMesh; stance: Stance = 'stand'; /** Which way the head is turned, radians. */ gaze = 0; /** Progress [0..1] through a boarding step-over/step-down stride when `stance === 'step'`. */ stepPhase = 0; /** Lead foot (+1 right, -1 left) so consecutive boarding steps alternate cleanly. */ stepLeg: 1 | -1 = 1; look: Look;
  private bones: THREE.Bone[]; private now = REST.stand.slice(); private stride = 0; private stepBlend = 0; private t = Math.random() * 20; private first = true;
  constructor(look: Look) {
    this.look = look; this.bones = PIVOT.map(() => new THREE.Bone()); PIVOT.forEach(([n, up, p], i) => { const o = up ? PIVOT[B[up]][2] : [0, 0, 0]; this.bones[i].position.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]); if (up) this.bones[B[up]].add(this.bones[i]); void n; });
    this.mesh = new THREE.SkinnedMesh(build(look), modelled(look) ? fleshAndCloth() : vesselFinish()); this.mesh.add(this.bones[0]); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones)); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.scale.setScalar(look.height);
  }
  /** New clothes, or a new head. */
  dress(look: Look) { this.look = look; this.mesh.geometry.dispose(); this.mesh.geometry = build(look); this.mesh.material = modelled(look) ? fleshAndCloth() : vesselFinish(); this.mesh.scale.setScalar(look.height); }
  /** Something to hold while steering: the left and right grips, in the frame the figure sits in. */
  grips: [THREE.Vector3, THREE.Vector3] | null = null; private hold = 0;
  /** Bends an arm so the hand reaches `to`, given in the chest's frame, and turns the palm by `roll`. */
  private reach(s: number, to: THREE.Vector3, roll: number, w: number) {
    const arm = this.bones[s > 0 ? B.armR : B.armL], fore = this.bones[s > 0 ? B.foreR : B.foreL], a = UP.length(), l = LOW.length(), t = v1.copy(to).sub(arm.position), d = Math.min(t.length(), (a + l) * 0.995); t.setLength(d);
    const dir = v2.copy(t).normalize(), pole = v3.set(s * 0.45, -1, 0.25).addScaledVector(dir, -v3.dot(dir)).normalize(), c = clamp((a * a + d * d - l * l) / (2 * a * d), -1, 1), e = v4.copy(dir).multiplyScalar(a * c).addScaledVector(pole, a * Math.sqrt(1 - c * c));
    q1.setFromUnitVectors(v5.set(UP.x * s, UP.y, UP.z).normalize(), v6.copy(e).normalize()); v5.set(LOW.x * s, LOW.y, LOW.z).normalize(); q2.setFromUnitVectors(v5, v6.copy(t).sub(e).normalize()).multiply(q3.setFromAxisAngle(v5, -s * roll)).premultiply(q3.copy(q1).invert()); arm.quaternion.slerp(q1, w); fore.quaternion.slerp(q2, w);
  }
  seatedY(y: number) { return y + (0.075 - HIP) * this.look.height; }
  /** Puts the hips on a seat at this spot, facing `turn`. */
  seat(x: number, y: number, z: number, turn: number) { this.mesh.position.set(x, this.seatedY(y), z); this.mesh.rotation.y = turn; }
  /** Moves the joints on by `dt`; `speed` in m/s sets the pace of a walk, `steer` turns the wheel, `sway` leans against the sea. */
  update(dt: number, speed = 0, steer = 0, sway = 0) {
    this.t += dt;
    const g = REST[this.stance], k = this.first ? 1 : 1 - Math.exp(-dt * (this.stance === 'step' ? 11 : 7)), n = this.now;
    this.hold += ((this.stance === 'sit' || (this.stance === 'steer' && this.grips) ? 1 : 0) - this.hold) * k;
    this.first = false;
    for (let i = 0; i < n.length; i++) n[i] += (g[i] - n[i]) * k;
    this.stride += (speed / 0.68) * Math.PI * dt;

    const walk = this.stance === 'walk' ? Math.min(1, speed / 0.55) : 0;
    const stepTarget = this.stance === 'step' ? 1 : 0;
    this.stepBlend += (stepTarget - this.stepBlend) * (this.first ? 1 : 1 - Math.exp(-dt * 12));
    const step = this.stepBlend;
    const sp = clamp(this.stepPhase, 0, 1);
    const stepArc = Math.sin(sp * Math.PI);
    const landDip = step * Math.sin(Math.max(0, (sp - 0.65) / 0.35) * Math.PI) * 0.055;
    const sw = Math.sin(this.stride) * walk;
    const br = Math.sin(this.t * 1.5) * 0.012;
    const b = this.bones;
    const seated = this.stance === 'sit' || this.stance === 'steer' || this.stance === 'lean' || this.stance === 'slump';

    // Grounded pelvis bob (highest at vertical mid-stance, lowest at double-support) or knee-bend dip during boarding step.
    b[B.hips].position.y = HIP + walk * (0.020 * Math.cos(this.stride * 2) - 0.020) - step * (0.02 + landDip);
    b[B.hips].rotation.set(step * 0.06 * stepArc, walk * sw * -0.07, walk * sw * 0.055 + step * 0.07 * stepArc * this.stepLeg);
    b[B.chest].rotation.set(-n[0] + br - step * 0.08 * stepArc, sw * 0.14 - step * 0.10 * stepArc * this.stepLeg, -sway * 0.6 - step * 0.05 * stepArc * this.stepLeg);
    b[B.head].rotation.set(-n[1] - br * 0.8, this.gaze + Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17) * 0.28, -sway * 0.3);

    for (const s of [1, -1]) {
      const arm = b[s > 0 ? B.armR : B.armL], fore = b[s > 0 ? B.foreR : B.foreL], th = b[s > 0 ? B.thighR : B.thighL], sh = b[s > 0 ? B.shinR : B.shinL];
      const phase = this.stride + (s > 0 ? 0 : Math.PI), wave = this.stance === 'wave' && s > 0;
      const armSwing = sw * s * 0.52;
      const balOut = step * 0.24 * stepArc;
      const balFwd = step * -s * this.stepLeg * 0.26 * Math.sin((sp - 0.15) * Math.PI);
      arm.rotation.set(n[2] - armSwing + balFwd + (this.stance === 'steer' ? steer * s * 0.22 : 0), 0, s * (n[3] + balOut));
      fore.rotation.set(n[4] + Math.max(0, -sw * s) * 0.34 + step * 0.22 * stepArc, 0, this.stance === 'steer' ? -s * 0.12 : seated ? -s * 0.34 : 0);
      if (wave) { arm.rotation.set(0.25, 0, 2.55); fore.rotation.set(0.35, 0, 0.25 + Math.sin(this.t * 8) * 0.38); }
      if (this.hold > 0.01 && this.stance !== 'wave') {
        const grip = this.stance === 'steer' && this.grips ? this.grips[s > 0 ? 1 : 0] : null, h = this.look.height;
        if (grip) { to.copy(grip).sub(this.mesh.position).applyAxisAngle(UPY, -this.mesh.rotation.y).divideScalar(h); this.reach(s, chestwards(to, b[B.chest], b[B.hips]), 0.25, this.hold); }
        else if (this.stance === 'sit') { if (modelled(this.look)) to.set(s * 0.108, 0.992, -0.285 + s * 0.02); else to.set(s * 0.085, 1.015 + (s > 0 ? 0.012 : 0), -0.26 + s * 0.02); this.reach(s, chestwards(to, b[B.chest], b[B.hips]), 1.25, this.hold); }
      }
      // Smoothly blend between grounded walk cycle and alternating lead/trail boarding step (no 1-frame leg snaps).
      const swingFoot = Math.max(0, Math.cos(phase - 0.35));
      const walkThX = walk * Math.sin(phase) * 0.56;
      const walkShX = -walk * (0.08 + 0.88 * swingFoot ** 1.35);
      const lead = s === this.stepLeg;
      const lift = lead ? Math.sin(clamp(sp * 1.25, 0, 1) * Math.PI) : Math.sin(clamp((sp - 0.28) * 1.4, 0, 1) * Math.PI);
      const swing = lead ? Math.sin(sp * Math.PI * 0.9) * 0.72 : -0.30 * (1 - sp) + Math.max(0, sp - 0.35) * 0.56;
      const stepThX = swing + lift * 0.22;
      const stepShX = -0.14 - lift * 0.92 - landDip * 2.8;
      th.rotation.set(n[5] + walkThX * (1 - step) + stepThX * step, 0, s * (n[6] + 0.07 * lift * step));
      sh.rotation.set(n[7] + walkShX * (1 - step) + stepShX * step, 0, 0);
    }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.skeleton.dispose(); }
}
