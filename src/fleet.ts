// Shared sailing protocol. No career, input or navigation commands cross this boundary.
import { BOATS, type BoatId } from './sim/boats.ts';

export const LIMIT = 8, STEP_MS = 100;
export const validRoom = (s: string) => /^[a-zA-Z0-9_-]{8,48}$/.test(s);
export interface Position { boat: BoatId; x: number; y: number; z: number; h: number }
export interface Captain extends Position { id: number }

export function position(value: unknown): Position | null {
  if (!value || typeof value !== 'object') return null;
  const { boat, x, y, z, h } = value as Position;
  if (!BOATS.some(b => b.id === boat) || ![x, y, z, h].every(Number.isFinite)
    || Math.abs(x) > 32768 || Math.abs(y) > 32768 || Math.abs(z) > 4096 || Math.abs(h) > 2 * Math.PI) return null;
  return { boat, x, y, z, h };
}

export function interpolate(a: Captain, b: Captain, fraction: number): Captain {
  if (a.boat !== b.boat || Math.hypot(b.x - a.x, b.y - a.y) > 80) return b;
  const t = Math.min(1, Math.max(0, fraction)), dh = b.h - a.h;
  return { id: b.id, boat: b.boat, x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y),
    z: a.z + t * (b.z - a.z), h: a.h + t * Math.atan2(Math.sin(dh), Math.cos(dh)) };
}
