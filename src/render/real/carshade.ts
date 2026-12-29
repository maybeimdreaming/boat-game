// The shade of cars in lamplight. A street lamp's light doesn't go through the van that is parked in front of it, and in the wet neither
// does its shine. The cars nearest to the camera are handed to the street's shaders as a short list of boxes, a body with a cabin on
// it, and each lamp's ray is held against them. That needs no texture and no extra drawing. Full only.
import * as THREE from 'three';
import { drawing } from '../level.ts';
import { old } from '../look.ts';
import { CARS } from './cars3d.ts';

/** Whether cars throw shade in lamplight. */
export const carShade = (): boolean => drawing.level === 'full' && !old();
const MOST = 14; /** Cars further off than this from the camera, in metres, throw none. */ export const CAR_SHADE = 46;
/** uCarN: how many. uCarA: the middle (x, z) and the way it points (x, z). uCarB: its floor, which sort of body, and how much its shade counts. */
export const uCars = { uCarN: { value: 0 }, uCarA: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, uCarB: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) } };

/** Each sort as two boxes: half its length and width, how high its body is, then where along it the cabin begins and ends, and how high that is. */
export const BOXES = CARS.map((c) => {
  const top = Math.max(...c.roof.map((p) => p[1])), body = c.top.reduce((s, p) => s + p[1], 0) / c.top.length, high = c.roof.filter((p) => p[1] > (top + body) / 2);
  return [c.end, c.half, body, high[0][0], high[high.length - 1][0], top] as const;
});
const row = (i: number) => `float[${CARS.length}](${BOXES.map((b) => b[i].toFixed(3)).join(', ')})`;
export const CARS_GLSL = /* glsl */ `
uniform int uCarN; uniform vec4 uCarA[${MOST}], uCarB[${MOST}];
const float cEnd[${CARS.length}] = ${row(0)}, cHalf[${CARS.length}] = ${row(1)}, cBody[${CARS.length}] = ${row(2)}, cBack[${CARS.length}] = ${row(3)}, cFront[${CARS.length}] = ${row(4)}, cRoof[${CARS.length}] = ${row(5)};
// How much of a ray of light a box stops. c: its middle as seen from the start, a: the way it points, e: half its length and width, top: its height above the start.
// The edges are as soft as a lamp size metres across, far metres off, makes them.
float boxStops(vec2 c, vec2 a, vec2 e, float top, vec2 to, float rise, float far, float size) {
  vec2 k = abs(vec2(dot(to, a), dot(to, vec2(-a.y, a.x)))); float on = dot(c, to), side = abs(dot(c, vec2(-to.y, to.x))), wide = k.y * e.x + k.x * e.y, half_ = min(e.x / max(k.x, 1e-3), e.y / max(k.y, 1e-3)), out_ = on + half_; if (out_ < 0.0 || side > wide + 1.0) return 0.0;
  float in_ = max(on - half_, 0.0), soft = 0.03 + size * clamp(max(on, 0.0) / max(far - on, 0.5), 0.0, 1.5);
  return smoothstep(-soft, soft, wide - side) * smoothstep(-soft, soft, top - rise * in_) * smoothstep(0.0, 0.12, out_) * step(in_, far);
}
// What gets past the cars, from p along dir to a lamp far metres off.
float pastCars(vec3 p, vec3 dir, float far, float size) {
  float flat_ = max(length(dir.xz), 1e-3), pass = 1.0; vec2 to = dir.xz / flat_; float rise = dir.y / flat_, way = far * flat_;
  for (int i = 0; i < ${MOST}; i++) {
    if (i >= uCarN) break; vec4 A = uCarA[i], B = uCarB[i]; vec2 c = A.xy - p.xz; float up = p.y - B.x; if (dot(c, c) > 400.0 || abs(dot(c, vec2(-to.y, to.x))) > 3.6 || up > 2.2 || up < -2.0) continue; int k = int(B.y + 0.5);
    float body = boxStops(c, A.zw, vec2(cEnd[k], cHalf[k]) - 0.04, cBody[k] - up, to, rise, way, size), cabin = boxStops(c + A.zw * (cBack[k] + cFront[k]) * 0.5, A.zw, vec2((cFront[k] - cBack[k]) * 0.5, cHalf[k] - 0.14), cRoof[k] - up, to, rise, way, size);
    pass *= 1.0 - B.z * max(body, cabin); if (pass < 0.01) return 0.0;
  }
  return pass;
}
`;

/** What `Fleet` keeps of each car: x, z, floor, way (x, z), sort. */
export type Near = readonly (readonly [number, number, number, number, number, number])[];
/** Hands over the nearest of all these cars. The furthest count for less, so that none pops in or out. */
export function carsBy(x: number, z: number, ...lists: (Near | undefined)[]) {
  const all = lists.flatMap((l) => l ?? []).map((c) => ({ c, d: Math.hypot(c[0] - x, c[1] - z) })).filter((q) => q.d < CAR_SHADE).sort((a, b) => a.d - b.d), edge = Math.min(CAR_SHADE, all[MOST]?.d ?? Infinity), n = Math.min(MOST, all.length);
  for (let i = 0; i < n; i++) { const { c, d } = all[i]; uCars.uCarA.value[i].set(c[0], c[1], c[3], c[4]); uCars.uCarB.value[i].set(c[2], c[5], Math.min(1, (edge - d) / 6), 0); }
  uCars.uCarN.value = n;
}
