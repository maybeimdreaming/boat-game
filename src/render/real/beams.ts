// Lamps that move (L-04c in docs/GRAPHICS-PLAN.md), waiting behind `?look=next`: headlights and tail lamps of cars, and the running lights of
// boats. They shine on whatever the street lamps of `lamps.ts` light, in the same shaders, from one short list of numbers. So they need no
// texture, no extra drawing and no second look at the scene. Whoever has lamps to show calls start(), then car() or boat(), then finish().
import * as THREE from 'three';
import { drawing } from '../level.ts';
import { kindOf, CARS } from './cars3d.ts';
import type { Lamp } from './finish.ts';

const full = () => drawing.level === 'full';
/** How many can be lit at once, and how far from the camera the last of them is, in metres. */
export const beamsAt = (): { most: number; far: number } => (full() ? { most: 28, far: 150 } : { most: 10, far: 75 });

/** What each lamp is. Its colour and strength are in `beamLight`. */
export const BEAM = { head: 0, tail: 1, port: 2, starboard: 3, white: 4 } as const;
/** uBeamN: how many. uBeamBox, uBeamTop: nothing outside is reached. uBeamA: where, and how far it reaches. uBeamB: the way it points, and which sort plus how bright. */
export const uBeams = { uBeamN: { value: 0 }, uBeamBox: { value: new THREE.Vector4() }, uBeamTop: { value: 0 }, uBeamA: { value: new Float32Array(28 * 4) }, uBeamB: { value: new Float32Array(28 * 4) } };

export const beamsHead = (): string => `uniform int uBeamN; uniform vec4 uBeamBox; uniform float uBeamTop; uniform vec4 uBeamA[${beamsAt().most}], uBeamB[${beamsAt().most}];\n`;
/** Goes where three.js adds up its own lights, after the lamps that stand still. Needs lampN, vWp and uLampO. */
export const beamLight = (): string => /* glsl */ `
    if (vWp.y < uBeamTop && all(greaterThan(vWp.xz, uBeamBox.xy)) && all(lessThan(vWp.xz, uBeamBox.zw))) for (int i = 0; i < ${beamsAt().most}; i++) {
      if (i >= uBeamN) break;
      vec4 at = uBeamA[i]; vec3 to = at.xyz - vWp; float d2 = dot(to, to), w = d2 / (at.w * at.w); if (w >= 1.0) continue;
      vec4 b = uBeamB[i]; float d = sqrt(d2), sort = floor(b.w), force = fract(b.w) * 1.002; to /= d; w = 1.0 - w * w; float ahead = -dot(to, b.xyz); vec3 c;
      if (sort < 0.5) {
        // A dipped beam: wide, cut off just under the level of the lamps, and dimmer right in front so that the road is lit evenly. What stands
        // upright in it would be far brighter than the road, so it gets less.
        float up = -to.y - b.y * ahead, side = max(0.0, 1.0 - ahead * ahead - up * up); if (ahead < 0.2) continue;
        c = vec3(1.0, 0.95, 0.87) * 3700.0 * exp(-side * 5.5) * pow(min(1.0, 0.055 / max(-up, 0.001)), 2.3) * (0.012 + 0.988 * smoothstep(0.022, -0.012, up)) * mix(0.10, 1.0, smoothstep(0.45, 0.95, abs(lampN.y)));
      } else c = sort < 1.5 ? vec3(1.0, 0.035, 0.015) * 20.0 * smoothstep(0.06, 0.6, ahead) : (sort < 2.5 ? vec3(1.0, 0.06, 0.03) : sort < 3.5 ? vec3(0.05, 1.0, 0.28) : vec3(1.0, 0.90, 0.72)) * 1.4 * smoothstep(-0.3, 0.3, ahead);
      directLight.color = c * (force * w * w * uLampO.w / (d2 + 0.09)); if (max(directLight.color.r, directLight.color.g) < 0.0004) continue;
      directLight.direction = normalize((viewMatrix * vec4(to, 0.0)).xyz); directLight.visible = true;
      float rough1 = material.roughness; material.roughness = sqrt(min(1.0, rough1 * rough1 + 0.12 / d));
      #ifdef USE_CLEARCOAT
      float coat1 = material.clearcoatRoughness; material.clearcoatRoughness = sqrt(min(1.0, coat1 * coat1 + 0.12 / d));
      #endif
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      // Rough ground throws far more of a low beam back than the plain formula says.
      if (sort < 0.5) reflectedLight.directDiffuse += directLight.color * lampBase / max(uLampO.w, 0.001) * (1.6 * saturate(dot(lampN, to)));
      material.roughness = rough1;
      #ifdef USE_CLEARCOAT
      material.clearcoatRoughness = coat1;
      #endif
    }`;

interface Ray { d: number; x: number; y: number; z: number; r: number; dx: number; dy: number; dz: number; sort: number; force: number }
const list: Ray[] = []; let X = 0, Y = 0, on = false, used = 0;
const take = (d: number, x: number, y: number, z: number, r: number, dx: number, dy: number, dz: number, sort: number, force: number) => { const q = (list[used] ??= {} as Ray); used++; q.d = d; q.x = x; q.y = y; q.z = z; q.r = r; q.dx = dx; q.dy = dy; q.dz = dz; q.sort = sort; q.force = force; };

/** `x`, `y` is where the camera is. By day nothing is lit. */
export function start(x: number, y: number, lit: boolean) { X = x; Y = y; on = lit; used = 0; }
/** Whether a car there is close enough to matter. */
export const near = (x: number, y: number): boolean => on && Math.hypot(x - X, y - Y) < beamsAt().far + 25;
/** How far a dipped beam reaches. */ export const THROW = 42;
/** A car with its lamps on. `room` is how far the next one ahead is: light doesn't go through it. */
export function car(c: { x: number; y: number; h: number; dx: number; dy: number; dh: number; look: number }, brake: number, room: number) {
  if (!near(c.x, c.y)) return; const C = CARS[kindOf(c.look)], f = C.end + 0.06, b = C.end + 0.05, d = Math.hypot(c.x + c.dx * 14 - X, c.y + c.dy * 14 - Y), h = c.h + 0.14;
  if (room > 1.2) take(d, c.x + c.dx * f, c.y + c.dy * f, h + c.dh * f + C.lamp[2], Math.min(THROW, room + 1.6), c.dx, c.dy, c.dh, BEAM.head, 1);
  // A tail lamp only reaches a few metres, so the far ones give way to headlights.
  const back = Math.hypot(c.x - c.dx * 4 - X, c.y - c.dy * 4 - Y) * 1.9; take(back, c.x - c.dx * b, c.y - c.dy * b, h - c.dh * b + C.tail[2], 7, -c.dx, -c.dy, -c.dh, BEAM.tail, 0.18 + 0.8 * brake);
}
const V = new THREE.Vector3(), hue = (c: number) => ((c >> 8 & 255) < 100 ? BEAM.port : (c >> 16) < 100 ? BEAM.starboard : BEAM.white);
/** The running lights of a boat, where `halos()` in finish.ts shows them. */
export function boat(g: THREE.Object3D, lamps: readonly Lamp[] | undefined) {
  if (!lamps || !near(g.position.x, -g.position.z)) return; g.updateMatrixWorld();
  for (const l of lamps) { if (l.p[1] > 9) continue; V.set(...l.p).applyMatrix4(g.matrixWorld); const a = -g.rotation.y + ((l.face ?? 0) * Math.PI) / 180, dx = Math.sin(a), dy = Math.cos(a); take(Math.hypot(V.x - X, V.z + Y) * 1.9, V.x + dx * 0.1, -V.z + dy * 0.1, V.y, 7, dx, dy, 0, hue(l.c), 1); }
}
/** Hands the nearest over. Those furthest out are faint, so none pops in or out. */
export function finish() {
  const { most, far } = beamsAt(), A = uBeams.uBeamA.value, B = uBeams.uBeamB.value, l = list.slice(0, used).sort((a, b) => a.d - b.d), edge = Math.min(far, l[most]?.d ?? Infinity), box = uBeams.uBeamBox.value.set(1e9, 1e9, -1e9, -1e9); let n = 0, top = -1e9;
  for (const q of l) { const show = Math.min(1, (edge - q.d) / 14) * q.force; if (n === most || !(show > 0.01)) continue; A.set([q.x, q.z, -q.y, q.r], n * 4); B.set([q.dx, q.dz, -q.dy, q.sort + Math.min(0.998, show)], n * 4); n++;
    const up = q.sort === BEAM.head ? 7 : q.r; /* a dipped beam stays low */ top = Math.max(top, q.z + up); box.set(Math.min(box.x, q.x - q.r), Math.min(box.y, -q.y - q.r), Math.max(box.z, q.x + q.r), Math.max(box.w, -q.y + q.r));
  }
  uBeams.uBeamN.value = n; uBeams.uBeamTop.value = top;
}
