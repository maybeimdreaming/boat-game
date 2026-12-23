import * as THREE from 'three';
import type { Berth } from '../sim/berths.ts';
export interface Pose { x: number; y: number; h: number; /** Height, nose-up and starboard-down angles, smoothed between steps. */ z: number; pitch: number; roll: number }
export type CamMode = 'chase' | 'helm' | 'orbit' | 'top';
/** A way of drawing the simulation. Both views share one renderer and canvas. */
export interface View {
  /** Open berths to mark with arrows, and the point the player has tapped. */
  spots: Berth[]; pin: [number, number] | null;
  zoom: number; readonly cam: THREE.PerspectiveCamera;
  setHour(hour: number, instant?: boolean): void; resize(w: number, h: number): void; drag(dx: number, dy: number): void;
  render(pose: Pose, lead: number, dt: number, rate: number): void; setCam(m: CamMode): void;
}
const ray = new THREE.Raycaster(), p2 = new THREE.Vector2(), p3 = new THREE.Vector3(), sea = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/** The point on the water under a screen position, or null when that is sky. */
export function waterAt(cam: THREE.PerspectiveCamera, px: number, py: number, w: number, h: number): [number, number] | null {
  ray.setFromCamera(p2.set((px / w) * 2 - 1, 1 - (py / h) * 2), cam); const p = ray.ray.intersectPlane(sea, p3); return p && p.distanceTo(cam.position) < 4000 ? [p.x, -p.z] : null;
}
/** Where a point in the world falls on screen, or null when it is behind the camera or out of frame. */
export function screenAt(cam: THREE.PerspectiveCamera, x: number, y: number, z: number, w: number, h: number): [number, number] | null {
  p3.set(x, z, -y).project(cam); return p3.z > 1 || Math.abs(p3.x) > 1.05 || Math.abs(p3.y) > 1.05 ? null : [((p3.x + 1) / 2) * w, ((1 - p3.y) / 2) * h];
}
/** Sun direction for a local solar hour on a late-summer day in San Francisco: [east, up, north]. */
export function sunAt(hour: number): [number, number, number] {
  const la = 0.6602, de = 0.16, H = ((hour - 12.2) / 12) * Math.PI, up = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(H);
  return [-Math.cos(de) * Math.sin(H), up, Math.cos(la) * Math.sin(de) - Math.sin(la) * Math.cos(de) * Math.cos(H)];
}
