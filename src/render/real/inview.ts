// Which way the camera looks, for whoever fills lists of cars and people each frame: what stands behind it or well to
// one side needn't be drawn. Mirrors in the water look the same way round, so this holds for them too.
import * as THREE from 'three';

const dir = new THREE.Vector3(), SLACK = 0.10; let all = true, X = 0, Y = 0, fx = 0, fy = 1, s = 0, c = 1, turn = 0;
/** Tells this where the camera is now. Leave `cam` out to show everything from here on. */
export function lookFrom(cam?: THREE.PerspectiveCamera) {
  all = true; if (!cam) return; cam.getWorldDirection(dir); const e = cam.projectionMatrix.elements, level = Math.hypot(dir.x, dir.z), low = level - ((1 + Math.abs(e[9])) / e[5]) * Math.abs(dir.y); if (!(low > 0.2)) return; // it looks up or down so far that any side can be in the picture
  const half = Math.atan((1 + Math.abs(e[8])) / e[0] / low) + SLACK; if (!(half < 1.5)) return; all = false; X = cam.position.x; Y = -cam.position.z; fx = dir.x / level; fy = -dir.z / level; s = Math.sin(half); c = Math.cos(half); turn = Math.atan2(fx, fy);
}
/** Whether anything within `r` metres of a place can be in the picture. */
export const inView = (x: number, y: number, r: number): boolean => { if (all) return true; const dx = x - X, dy = y - Y; return Math.abs(dx * fy - dy * fx) * c - (dx * fx + dy * fy) * s < r; };
/** Which way it looks, in steps small enough for the slack, so that lists made now and then know when to be made again. */
export const facing = (): number => (all ? -99 : Math.round(turn / (SLACK * 0.8)));
