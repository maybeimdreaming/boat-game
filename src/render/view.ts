import type * as THREE from 'three';
export interface Pose { x: number; y: number; h: number }
export type CamMode = 'chase' | 'helm' | 'orbit' | 'top';
/** A way of drawing the simulation. Both views share one renderer and canvas. */
export interface View {
  zoom: number; readonly cam: THREE.PerspectiveCamera;
  setHour(hour: number, instant?: boolean): void; resize(w: number, h: number): void; drag(dx: number, dy: number): void;
  render(pose: Pose, lead: number, dt: number, rate: number): void; setCam(m: CamMode): void;
}
/** Sun direction for a local solar hour on a late-summer day in San Francisco: [east, up, north]. */
export function sunAt(hour: number): [number, number, number] {
  const la = 0.6602, de = 0.16, H = ((hour - 12.2) / 12) * Math.PI, up = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(H);
  return [-Math.cos(de) * Math.sin(H), up, Math.cos(la) * Math.sin(de) - Math.sin(la) * Math.cos(de) * Math.cos(H)];
}
