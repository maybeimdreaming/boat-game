// The face stitched onto the sock, the pattern knitted into it, and what he wears on it.
import * as THREE from 'three';
import { S } from './finish.ts';
import type { Finish } from './finish.ts';
import { shade } from './figure.ts';
import type { Body } from './figure.ts';
import { box, cyl, limb, surf } from './shapes.ts';
import type { P3 } from './shapes.ts';
import type { Look, Wear } from '../../sim/look.ts';

/** A point on the sock: `t` along it from the neck, `a` round it, `puff` metres off it. */
type Skin = (t: number, a: number, puff?: number) => P3;
const FRONT = -Math.PI / 2, EYE = 0.438, APART = 0.39, YARN: Finish = { c: 0x2a2320, r: 0.9 };

/** A pattern in the knit, kept clear of the face. */
export function weave(b: Body, o: Look, W: Wear, { skin, patch, tucked }: { skin: Skin; patch: (t0: number, t1: number, a0: number, a1: number, col: number, n: number, m: number, puff?: number) => void; tucked: boolean }) {
  const wide = 1.04, from = FRONT + wide, to = FRONT + Math.PI * 2 - wide, top = tucked ? 0.53 : 0.865;
  if (W.weave === 'twotone') { patch(0.545, 0.865, 0, Math.PI * 2, o.stripe2, 18, 46, 0.0010); return; }
  if (W.weave === 'hoops') { for (let i = 0; i < 8; i++) { const t = 0.185 + i * 0.086, face = t > 0.26 && t < 0.555; if (t + 0.036 < 0.87) patch(t, t + 0.036, face ? from : 0, face ? to : Math.PI * 2, i % 2 ? o.stripe : o.stripe2, 4, 46, 0.0010); } return; }
  if (W.weave !== 'dots' && W.weave !== 'diamonds') return; const dots = W.weave === 'dots', n = dots ? 10 : 8;
  for (let i = 0; i < 9; i++) for (let j = 0; j < n; j++) {
    const t = 0.20 + i * 0.075, a = FRONT + ((j + (i % 2) * 0.5) / n) * Math.PI * 2, off = Math.abs(Math.atan2(Math.sin(a - FRONT), Math.cos(a - FRONT))); if (t + 0.03 > top || (t > 0.25 && t < 0.57 && off < wide + 0.12)) continue;
    const stitches: number[] = [];
    const g = surf(3, dots ? 14 : 12, (u, v) => {
      const q = v * Math.PI * 2, k = dots ? 1 : 1 / (Math.abs(Math.sin(q)) + Math.abs(Math.cos(q)));
      const height = t + Math.sin(q) * u * k * (dots ? 0.017 : 0.036), angle = a + Math.cos(q) * u * k * (dots ? 0.13 : 0.34);
      if (b.knitHead) stitches.push(height * b.knitRows, angle * 46 / (Math.PI * 2));
      return skin(height, angle, 0.0018);
    });
    if (b.knitHead) g.setAttribute('uv', new THREE.Float32BufferAttribute(stitches, 2));
    b.add({ c: (i + j) % 2 && !dots ? o.stripe : o.stripe2, r: 0.97, s: b.knitHead ? S.knit : undefined }, g, 'head');
  }
}

export function faceOf(b: Body, o: Look, W: Wear, skin: Skin, spine: (t: number) => THREE.Vector3) {
  /** Fixes a shape made lying flat, facing up, to the face, `up` metres off it. */
  const onto = (t: number, a: number) => { const e = new THREE.Vector3(...skin(t, a, 0.003)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), e.clone().sub(spine(t)).normalize()); return (g: THREE.BufferGeometry, up: number) => { g.translate(0, up, 0); g.applyQuaternion(q); g.translate(e.x, e.y, e.z); return g; }; };
  /** The same for glasses: level, and turned halfway to the front so the two sides belong together. */
  const level = (t: number, a: number) => { const e = new THREE.Vector3(...skin(t, a, 0.003)), y = e.clone().sub(spine(t)).normalize().lerp(new THREE.Vector3(0, 0, -1), 0.45).normalize(), z = new THREE.Vector3(0, -1, 0).addScaledVector(y, y.y).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z)); return (g: THREE.BufferGeometry, up: number) => { g.translate(0, up, 0); g.applyQuaternion(q); g.translate(e.x, e.y, e.z); return g; }; };
  const line = (l: [number, number][], r: number[], puff = 0.0022, n = 10, m = 6) => limb(l.map(([t, a]) => skin(t, FRONT + a, puff)), r, 1, n, m);
  for (const s of [1, -1]) {
    const on = onto(EYE, FRONT + s * APART), covered = W.specs === 'patch' && s > 0;
    if (!covered) {
      if (W.eyes === 'buttons') {
        const dark = W.eyec === 0x151820; b.add({ c: W.eyec, r: 0.14, k: 1 }, [on(cyl(0.0195, 0.0205, 0.007, 24), 0.0012), on(new THREE.TorusGeometry(0.0175, 0.0038, 8, 24).rotateX(Math.PI / 2), 0.0048)], 'head'); b.add({ c: dark ? 0x262a34 : shade(W.eyec, 0.72), r: 0.25, k: 0.6 }, on(cyl(0.0145, 0.0145, 0.002, 18), 0.0044), 'head');
        b.add({ c: 0xf4efe3, r: 0.88 }, [0.78, -0.78].map((q) => on(box(0.0135, 0.0025, 0.0025, 0.0006).rotateY(q), 0.0062)), 'head');
      } else if (W.eyes === 'googly') { b.add({ c: 0xf8f6f0, r: 0.12, k: 1 }, on(new THREE.SphereGeometry(0.025, 20, 12).scale(1, 0.42, 1), 0.002), 'head'); b.add({ c: W.eyec, r: 0.08, k: 1 }, on(new THREE.SphereGeometry(0.0115, 14, 8).scale(1, 0.40, 1).translate(s * 0.004, 0, 0.005), 0.0100), 'head'); }
      else if (W.eyes === 'sleepy') b.add({ ...YARN, c: W.eyec }, line([[EYE + 0.010, s * (APART - 0.20)], [EYE - 0.016, s * (APART - 0.09)], [EYE - 0.022, s * APART], [EYE - 0.016, s * (APART + 0.09)], [EYE + 0.010, s * (APART + 0.20)]], [0.0030, 0.0038, 0.0030], 0.0022, 14), 'head');
      else b.add({ ...YARN, c: W.eyec }, [1, -1].map((k) => line([[EYE - 0.030, s * APART - k * 0.17], [EYE, s * APART], [EYE + 0.030, s * APART + k * 0.17]], [0.0034, 0.0036, 0.0034])), 'head');
    }
    if (W.brows !== 'none') {
      const up = W.brows === 'cheeky' && s > 0 ? 0.026 : 0, l: [number, number][] = W.brows === 'stern' ? [[0.494, 0.20], [0.510, 0.36], [0.524, 0.54]] : [[0.510 + up, 0.25], [0.522 + up, 0.39], [0.512 + up * 0.7, 0.52]], fat = W.brows === 'stern' ? 1.35 : 1;
      b.add({ c: 0x2b231e, r: 0.92 }, limb(l.map(([t, a], i) => skin(t, FRONT + s * a, i === 1 ? 0.0024 : 0.0022)), [0.0022 * fat, 0.0028 * fat, 0.0020 * fat], 1, 7, 5), 'head');
    }
    if (W.blush) b.add({ c: 0xf08a8a, r: 0.95 }, surf(3, 16, (u, v) => skin(0.372 + Math.sin(v * 6.2832) * u * 0.022, FRONT + s * 0.76 + Math.cos(v * 6.2832) * u * 0.15, 0.0016)), 'head');
  }
  mouth(b, W, skin, line); fuzz(b, o, W, skin, line); specs(b, W, skin, level);
}

type Line = (l: [number, number][], r: number[], puff?: number, n?: number, m?: number) => THREE.BufferGeometry;
function mouth(b: Body, W: Wear, skin: Skin, line: Line) {
  const patch = (c: number, f: (u: number, a: number) => [number, number], puff: number, r = 0.9) => b.add({ c, r }, surf(4, 20, (u, v) => { const [t, a] = f(u, v); return skin(t, FRONT + a, puff); }), 'head');
  if (W.mouth === 'smile') {
    b.add(YARN, limb(Array.from({ length: 13 }, (_, i) => { const k = i / 6 - 1; return skin(0.324 + 0.039 * k * k, FRONT + k * 0.56, 0.0018); }), [0.0024, 0.0035, 0.0024], 1, 28, 6), 'head');
    for (const k of [-0.78, -0.40, 0, 0.40, 0.78]) b.add(YARN, line([[0.313 + 0.039 * k * k, k * 0.56], [0.335 + 0.039 * k * k, k * 0.56]], [0.0018, 0.0018], 0.0022, 3, 5), 'head'); return;
  }
  if (W.mouth === 'flat') { b.add(YARN, line([[0.334, -0.36], [0.334, 0], [0.334, 0.36]], [0.0026, 0.0034, 0.0026], 0.0018, 14), 'head'); return; }
  if (W.mouth === 'smirk') { b.add(YARN, [line([[0.330, -0.34], [0.325, 0], [0.336, 0.30], [0.364, 0.52]], [0.0024, 0.0035, 0.0028], 0.0018, 20), line([[0.352, 0.56], [0.374, 0.49]], [0.0020, 0.0020], 0.0022, 4, 5)], 'head'); return; }
  if (W.mouth === 'oh') { patch(0x4a1d22, (u, v) => [0.332 + Math.sin(v * 6.2832) * u * 0.030, Math.cos(v * 6.2832) * u * 0.17], 0.0020); b.add(YARN, line(Array.from({ length: 17 }, (_, i) => [0.332 + Math.sin((i / 16) * 6.2832) * 0.030, Math.cos((i / 16) * 6.2832) * 0.17] as [number, number]), [0.0030, 0.0030, 0.0030], 0.0022, 28), 'head'); return; }
  // An open laugh, with teeth, and a tongue if it is out.
  const lip = (k: number) => 0.350 + 0.020 * k * k, low = (k: number) => 0.350 + 0.020 * k * k - 0.058 * Math.sqrt(Math.max(0, 1 - k * k));
  patch(0x4a1d22, (u, v) => { const k = v * 2 - 1; return [lip(k) + (low(k) - lip(k)) * u, k * 0.50]; }, 0.0020); patch(0xf8f5ec, (u, v) => { const k = (v * 2 - 1) * 0.88; return [lip(k) + (low(k) - lip(k)) * u * 0.34, k * 0.50]; }, 0.0030, 0.4);
  b.add(YARN, [lip, low].map((f) => line(Array.from({ length: 13 }, (_, i) => { const k = i / 6 - 1; return [f(k), k * 0.50] as [number, number]; }), [0.0026, 0.0032, 0.0026], 0.0024, 28)), 'head');
  if (W.mouth === 'tongue') { b.add({ c: 0xe0607a, r: 0.55, k: 0.3 }, limb([skin(0.318, FRONT + 0.12, 0.002), skin(0.292, FRONT + 0.13, 0.010), skin(0.258, FRONT + 0.14, 0.013)], [0.014, 0.017, 0.013], 0.42, 12, 12), 'head'); } else patch(0xd2596e, (u, v) => { const k = (v * 2 - 1) * 0.5; return [low(k) + 0.004 + u * 0.016 * (1 - 4 * (v - 0.5) ** 2), k * 0.50]; }, 0.0030, 0.6);
}

/** Whiskers of yarn, in the hair colour. */
function fuzz(b: Body, o: Look, W: Wear, skin: Skin, line: Line) {
  const f: Finish = { c: o.hair, r: 0.97 }; if (W.fuzz === 'none') return;
  const tuft = (t: number, a: number, dt: number, da: number, r = 0.0058) => line([[t, a], [t + dt * 0.5, a + da * 0.5], [t + dt, a + da]], [r, r * 1.15, r * 0.5], 0.0055, 5, 6);
  if (W.fuzz === 'moustache' || W.fuzz === 'handlebar') { for (const s of [1, -1]) b.add(f, W.fuzz === 'moustache' ? limb([skin(0.383, FRONT + s * 0.02, 0.006), skin(0.381, FRONT + s * 0.17, 0.010), skin(0.362, FRONT + s * 0.40, 0.006)], [0.0105, 0.0135, 0.0055], 0.8, 14, 10) : limb([skin(0.381, FRONT + s * 0.02, 0.006), skin(0.370, FRONT + s * 0.24, 0.010), skin(0.366, FRONT + s * 0.48, 0.010), skin(0.396, FRONT + s * 0.66, 0.010), skin(0.418, FRONT + s * 0.58, 0.010)], [0.0100, 0.0110, 0.0080, 0.0055, 0.0035], 0.9, 24, 10), 'head'); return; }
  const full = W.fuzz === 'beard', wide = full ? 1.25 : 0.30, rows = full ? 4 : 3, n = full ? 17 : 5;
  b.add(f, surf(6, 26, (u, v) => { const k = v * 2 - 1, up = full ? 0.300 + 0.115 * Math.abs(k) ** 2.2 : 0.298; return skin(0.232 + (up - 0.232) * u, FRONT + k * wide * (full ? 1 : 0.45 + 0.55 * u), 0.0055 * Math.sin(Math.min(1, u * 1.6 + 0.12) * Math.PI * 0.86) + 0.0012); }), 'head');
  for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) { const k = ((j + (i % 2) * 0.5) / (n - 0.5)) * 2 - 1, up = full ? 0.292 + 0.105 * Math.abs(k) ** 2.2 : 0.290; b.add({ ...f, c: shade(o.hair, 0.86 + 0.14 * ((i + j) % 3)) }, tuft(up - (i / rows) * (up - 0.236), k * wide * 0.97 * (full ? 1 : 1 - 0.22 * i), -0.034, 0.03 * k, full ? 0.0072 : 0.0064), 'head'); }
}

function specs(b: Body, W: Wear, skin: Skin, onto: (t: number, a: number) => (g: THREE.BufferGeometry, up: number) => THREE.BufferGeometry) {
  if (W.specs === 'none') return; const frame: Finish = { c: 0x111318, r: 0.22, m: 0.25, k: 0.6 }, dark: Finish = { c: 0x070d14, r: 0.04, m: 0.45, k: 1 }, gold: Finish = { c: 0xdead38, r: 0.22, m: 1 }, OFF = 0.013;
  /** A flat shape in front of an eye. x is to his left or right, z is down. */
  const pane = (r: (a: number) => [number, number], n = 30) => surf(3, n, (u, v) => { const [x, z] = r(v * Math.PI * 2); return [x * u, 0.0022 * (1 - u * u), z * u]; }), rim = (r: (a: number) => [number, number], fat: number, n = 34) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: n }, (_, i) => { const [x, z] = r((i / n) * Math.PI * 2); return new THREE.Vector3(x, 0, z); }), true), n + 6, fat, 7, true);
  const arms = (f: Finish, r = 0.0026) => { for (const s of [1, -1]) b.add(f, limb([skin(EYE + 0.010, FRONT + s * 0.66, OFF), skin(EYE + 0.012, FRONT + s * 1.1, 0.008), skin(EYE + 0.008, FRONT + s * 1.75, 0.005), skin(EYE - 0.010, FRONT + s * 2.1, 0.003)], [r, r, r, r * 0.8], 1, 22, 6), 'head'); }, bridge = (f: Finish, r = 0.0026, t = EYE + 0.008) => b.add(f, limb([skin(t, FRONT + 0.19, OFF), skin(t + 0.008, FRONT, OFF + 0.004), skin(t, FRONT - 0.19, OFF)], [r, r, r], 1, 10, 6), 'head');
  if (W.specs === 'patch') { const f: Finish = { c: 0x15161a, r: 0.7 }, on = onto(EYE, FRONT + APART), r = (a: number): [number, number] => [Math.cos(a) * 0.029, Math.sin(a) * 0.027 + (Math.sin(a) < 0 ? 0.006 : 0)]; b.add(f, [on(pane(r), 0.0050), on(rim(r, 0.0030), 0.0036)], 'head'); b.add(f, surf(60, 3, (u, v) => { const a = u * Math.PI * 2; return skin(EYE + 0.038 - 0.052 * Math.cos(a - 1.1) + (v - 0.5) * 0.016, FRONT + APART + a, 0.0026); }), 'head'); return; }
  if (W.specs === 'monocle') { const on = onto(EYE, FRONT - APART), r = (a: number): [number, number] => [Math.cos(a) * 0.030, Math.sin(a) * 0.030]; b.add(gold, on(rim(r, 0.0030), 0.0098), 'head'); b.add(gold, limb([skin(EYE - 0.040, FRONT - 0.56, 0.010), skin(0.340, FRONT - 0.86, 0.010), skin(0.24, FRONT - 0.92, 0.008), skin(0.13, FRONT - 0.80, 0.010)], [0.0016, 0.0016, 0.0016], 1, 22, 5), 'head'); return; }
  if (W.specs === 'goggles') { const f: Finish = { c: 0x20242c, r: 0.5 }, side = 0.86, edge = (a: number, puff: number): P3 => { const c = Math.cos(a), q = Math.sin(a); return skin(EYE + Math.sign(q) * Math.abs(q) ** 0.6 * 0.052 - 0.014 * Math.exp(-((c * 4) ** 2)) * (q < 0 ? -1 : 0), FRONT + Math.sign(c) * Math.abs(c) ** 0.6 * side, puff); };
    b.add({ c: 0xe8772e, r: 0.05, m: 0.55, k: 1 }, surf(6, 44, (u, v) => { const a = v * Math.PI * 2, c = Math.cos(a) * u, q = Math.sin(a) * u; return skin(EYE + Math.sign(q) * Math.abs(Math.sin(a)) ** 0.6 * u * 0.050, FRONT + Math.sign(c) * Math.abs(Math.cos(a)) ** 0.6 * u * side * 0.97, 0.019 - 0.004 * u); }), 'head'); b.add(f, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(...edge((i / 40) * Math.PI * 2, 0.010))), true), 60, 0.0072, 8, true), 'head'); b.add({ c: 0x2f7bff, r: 0.85 }, surf(4, 40, (u, v) => skin(EYE + (u - 0.5) * 0.050, FRONT + side + v * (Math.PI * 2 - side * 2), 0.0040)), 'head'); return; }
  const shape: Record<'shades' | 'round' | 'aviators' | 'hearts', (a: number, s: number) => [number, number]> = {
    shades: (a) => { const c = Math.cos(a), q = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.45 * 0.0335, Math.sign(q) * Math.abs(q) ** 0.5 * 0.0235 + 0.002]; }, round: (a) => [Math.cos(a) * 0.0295, Math.sin(a) * 0.0295],
    aviators: (a, s) => { const c = Math.cos(a), q = Math.sin(a), low = Math.max(0, q); return [c * 0.0345 * (1 - 0.18 * low) - s * low * 0.006 + s * 0.002, q * (q > 0 ? 0.034 : 0.021)]; }, hearts: (a) => { const x = Math.sin(a) ** 3, y = (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16; return [x * 0.036, -y * 0.034 - 0.001]; },
  }, k = W.specs, fit: Finish = k === 'aviators' ? gold : k === 'hearts' ? { c: 0xd12f5c, r: 0.25, k: 0.8 } : k === 'round' ? { c: 0x8a5a34, r: 0.35, k: 0.5 } : frame;
  for (const s of [1, -1]) { const on = onto(EYE, FRONT + s * APART), r = (a: number) => shape[k](a, s); b.add(fit, on(rim(r, k === 'aviators' ? 0.0018 : k === 'shades' ? 0.0042 : 0.0032), OFF), 'head'); if (k !== 'round') b.add(k === 'hearts' ? { c: 0x7a1030, r: 0.05, m: 0.4, k: 1 } : k === 'aviators' ? { c: 0x2a3b2c, r: 0.04, m: 0.6, k: 1 } : dark, on(pane(r, 36), OFF - 0.001), 'head'); }
  arms(fit); bridge(fit, k === 'shades' ? 0.0036 : 0.0024, k === 'aviators' ? EYE + 0.022 : EYE + 0.008);
}
