// What the things to find are put together from: colours, a few shapes, lettering, and what a moving part is. oneoffs.ts and the finds-*.ts files use it.
// In a builder, x is metres to the left of the middle (the right, for whoever looks at it from the street), y up and z out towards the street.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { light } from '../level.ts';
import { BLACK, GLASS, IRON, WOOD, box, part, rod } from './townkit.ts';
import type { Paint } from './townkit.ts';

export type Bit = readonly [g: THREE.BufferGeometry, x: number, z: number]; // each stands on the ground at its own spot, so none floats on a slope
/** Where a moving part is, and which way it is turned. `u`, `v` and `w` are its own to remember things by. */
export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; u: number; v: number; w: number }
/** The boat as the thing sees it: how far off, how long she is, and how fast she goes. */
export interface Guest { x: number; z: number; d: number; len: number; kn: number; on: boolean }
export interface Mover { g: THREE.BufferGeometry; at: readonly [x: number, y: number, z: number]; /** `all` is every moving part of the same thing. A number returned is a note to play. */ tick(p: Pose, t: number, dt: number, b: Guest, all: readonly Pose[]): number | void }
/** A long flat slab in pieces, so that it can bend. */ export const slab = (w: number, h: number, l: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, l, Math.ceil(w / 2.5), 1, Math.ceil(l / 2.5)).translate(x, y, z);
export const SCARLET: Paint = [0.58, 0.06, 0.05], GOLD: Paint = [0.72, 0.44, 0.06], CREAM: Paint = [0.72, 0.66, 0.54], TEAL: Paint = [0.05, 0.30, 0.36], STONE: Paint = [0.42, 0.40, 0.37], WHITE: Paint = [0.80, 0.80, 0.78], CAB: Paint = [0.78, 0.46, 0.02], STEEL: Paint = [0.46, 0.48, 0.50], LEAF: Paint = [0.08, 0.26, 0.05], PINK: Paint = [0.70, 0.28, 0.30], COPPER: Paint = [0.16, 0.40, 0.33], FUR: Paint = [0.20, 0.17, 0.15], BONE: Paint = [0.66, 0.60, 0.46], CONE: Paint = [0.80, 0.19, 0.02];
export const all = (...g: THREE.BufferGeometry[]) => mergeGeometries(g)!, n = () => (light() ? 7 : 16), one = (...g: THREE.BufferGeometry[]): Bit[] => [[all(...g), 0, 0]];
export const ball = (r: number, x: number, y: number, z: number, c: Paint, sx = 1, sy = 1, sz = 1, glow = 0) => part(new THREE.SphereGeometry(r, n(), light() ? 5 : 11).scale(sx, sy, sz).translate(x, y, z), c, 0, glow);
export const tube = (r: number, pts: readonly (readonly [number, number, number])[], c: Paint, seg = light() ? 8 : 24, closed = false) => part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), seg, r, Math.max(5, n() >> 1), closed), c);
export const turned = (pts: readonly (readonly [r: number, y: number])[], c: Paint, x = 0, y = 0, z = 0, glow = 0) => part(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), n()).translate(x, y, z), c, 0, glow);
export const eyes = (gap: number, y: number, z: number, r: number) => [-gap, gap].flatMap((x) => [ball(r, x, y, z, WHITE), ball(r * 0.5, x, y, z + r * 0.68, BLACK)]);
export const wheel = (r: number, w: number, x: number, y: number, z: number) => part(rod(r, r, w, n()).rotateZ(Math.PI / 2).translate(x, y, z), BLACK);
/** A little boat with its bow along +z, `k` metres long. */
export const craft = (k: number, x: number, y: number, z: number, c: Paint, turn = 0) => { const q = new THREE.Shape(); q.moveTo(-0.17, -0.5); q.lineTo(0.17, -0.5); q.lineTo(0.18, 0.1); q.quadraticCurveTo(0.14, 0.36, 0, 0.5); q.quadraticCurveTo(-0.14, 0.36, -0.18, 0.1); const put = (g: THREE.BufferGeometry) => g.scale(k, k, k).rotateY(turn).translate(x, y, z); return [part(put(new THREE.ExtrudeGeometry(q, { depth: 0.13, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2).rotateY(Math.PI)), c), part(put(box(0.24, 0.02, 0.62, 0, 0.14, -0.06)), WOOD), part(put(box(0.2, 0.13, 0.24, 0, 0.21, -0.05)), WHITE), part(put(box(0.21, 0.06, 0.18, 0, 0.23, -0.02)), GLASS)]; };
export const SOCKS: Paint[] = [SCARLET, TEAL, GOLD, CREAM, PINK, [0.07, 0.10, 0.34], LEAF];
export const sock = (k: number, x: number, y: number, z: number, c: Paint, turn: number, lie = 1.5) => all(tube(0.13, [[0, 0.75, 0], [0, 0.3, 0], [0, 0.1, 0.08], [0, 0.07, 0.45]], c, light() ? 4 : 8), ball(0.13, 0, 0.07, 0.45, CREAM), part(rod(0.15, 0.15, 0.12, 6, 0, 0.75, 0), CREAM)).scale(k, k, k).rotateX(lie).rotateY(turn).translate(x, y, z);
export const turnTo = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Letters three dots wide and five high, a row to a digit after the first. */
const DOTS: Readonly<Record<string, string>> = { A: '125755', B: '165656', C: '134443', D: '165556', E: '174647', F: '174644', G: '134553', H: '155755', I: '172227', J: '111152', K: '155655', L: '144447', O: '175557', P: '165644', Q: '125563', R: '165655', S: '134216', T: '172222', U: '155557', V: '155552', X: '155255', Y: '155222', Z: '171247', '0': '175557', '1': '126227', '2': '161247', '3': '161216', '4': '155711', '5': '174616', '6': '134757', '7': '171222', '8': '175757', '9': '175716', '!': '122202', '?': '161202', '-': '100700', '$': '136236', "'": '122000', '.': '100002', '%': '151245' };
/** The ones that need more than three dots to be told from an H: how many, and the five rows. */ const WIDE: Readonly<Record<string, readonly number[]>> = { M: [5, 17, 27, 21, 17, 17], N: [4, 9, 13, 11, 9, 9], W: [5, 17, 17, 21, 27, 17] };
/** How wide a line is, in dots. */ const dots = (s: string) => [...s].reduce((w, c) => w + (WIDE[c]?.[0] ?? 3) + 1, -1);
/** A line of capitals, `h` high, with its middle at x and its foot at y, facing the street. */
export function words(s: string, h: number, x: number, y: number, z: number, c: Paint, glow = 0): THREE.BufferGeometry[] {
  const d = h / 5, g: THREE.BufferGeometry[] = []; let left = x - dots(s) * d / 2;
  for (const ch of s) {
    const [n, ...rows] = WIDE[ch] ?? [3, ...[...(DOTS[ch] ?? '')].slice(1).map(Number)];
    rows.forEach((b, r) => { for (let i = 0; i < n; i++) { let k = 0; while (i + k < n && b & (1 << (n - 1 - i - k))) k++; if (k) g.push(part(new THREE.PlaneGeometry(k * d, d * 1.02).translate(left + (i + k / 2) * d, y + (4.5 - r) * d, z), c, 0, glow)); i += k; } }); left += (n + 1) * d;
  } return g;
}
/** Lettering bent round something upright and round, `r` metres from its middle at a height. */
export const round = (g: THREE.BufferGeometry[], r: (y: number) => number) => g.map((q) => { const p = q.attributes.position; for (let i = 0; i < p.count; i++) { const R = r(p.getY(i)) + 0.04, a = p.getX(i) / R; p.setXYZ(i, Math.sin(a) * R, p.getY(i), Math.cos(a) * R); } q.computeVertexNormals(); return q; });
/** A board on two posts with a few lines on it. Its foot is at y 0. */
export const sign = (lines: readonly string[], h: number, x: number, z: number, back: Paint = WOOD, ink: Paint = CREAM, up = 1) => { const w = (Math.max(...lines.map(dots)) + 5) * h / 5, H = lines.length * h * 1.5 + h * 0.5; return [part(box(w, H, 0.1, x, up + H / 2, z), back), ...[-1, 1].map((s) => part(box(0.12, up + H + 0.3, 0.12, x + s * w * 0.42, (up + H) / 2 - 0.15, z - 0.1), IRON)), ...lines.flatMap((l, i) => words(l, h, x, up + H - (i + 1) * h * 1.5, z + 0.07, ink))]; };
/** A sock that stands up by itself and looks at you, two metres high. */
export const fella = (c: Paint, band: Paint = CREAM) => all(tube(0.42, [[0, 0, 0], [0, 0.9, -0.04], [0, 1.45, 0.06], [0, 1.55, 0.4]], c, light() ? 5 : 10), ball(0.43, 0, 1.55, 0.4, c, 1, 0.85, 1.05), part(rod(0.45, 0.45, 0.2, n(), 0, 0.35, -0.01), band), ...eyes(0.19, 1.95, 0.36, 0.15));
/** A round floor that can follow the ground (see FLAT in oneoffs.ts). */
export const disc = (r: number, c: Paint) => turned([[r, -0.7], [r, 0.17], [r * 0.75, 0.19], [r * 0.5, 0.2], [r * 0.25, 0.2], [0, 0.2]], c);
/** A palm, `h` metres high, leaning `lean` metres to one side. */
export const palm = (h: number, x: number, z: number, lean = 0.6) => { const k = light() ? 7 : 11; return [tube(0.2, [[x, -0.3, z], [x + lean * 0.3, h * 0.5, z], [x + lean, h, z]], [0.34, 0.25, 0.17], light() ? 4 : 8), ball(0.35, x + lean, h, z, [0.20, 0.13, 0.06]), ...Array.from({ length: k }, (_, i) => { const a = (i * 6.283) / k, up = i % 2 ? 0.35 : 0; return [part(new THREE.CylinderGeometry(0.42, 0.1, 1.5, 4, 1).scale(1, 1, 0.16).rotateX(Math.PI / 2 - 0.25 - up).translate(0, 0.17 + up * 0.75, 0.73), LEAF), part(new THREE.CylinderGeometry(0.3, 0.42, 1.0, 4, 1).scale(1, 1, 0.16).rotateX(Math.PI / 2 + 0.35 - up).translate(0, 0.2 + up * 1.15, 1.92), LEAF), part(new THREE.ConeGeometry(0.31, 1.5, 4).scale(1, 1, 0.16).rotateX(Math.PI / 2 + 0.95 - up).translate(0, -0.55 + up * 1.9, 2.8), LEAF)].map((g) => g.rotateY(a).translate(x + lean, h, z)); }).flat()]; };
