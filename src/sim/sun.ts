// Where the sun is, and how light that makes it.
import { clamp } from './world.ts';

/** Sun direction for a local solar hour on a late-summer day at about 38 degrees north: [east, up, north]. */
export function sunAt(hour: number): [number, number, number] {
  const la = 0.6602, de = 0.16, H = ((hour - 12.2) / 12) * Math.PI, up = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(H);
  return [-Math.cos(de) * Math.sin(H), up, Math.cos(la) * Math.sin(de) - Math.sin(la) * Math.cos(de) * Math.cos(H)];
}
/** 1 by day, down to 0 on a dark night, as people and cameras see. */
export const daylight = (hour: number) => clamp((sunAt(hour)[1] + 0.1) / 0.3, 0, 1);
