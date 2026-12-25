// Hours and minutes, as the game reads and says them.
import { clamp } from './world.ts';

/** The hour to start at, 0 to 24, from a link or what was saved. Midnight is an hour like any other; only something that is no number means sunset. */
export const hourFrom = (...said: (string | null)[]): number => { for (const s of said) { const h = s === null || s.trim() === '' ? NaN : Number(s); if (Number.isFinite(h)) return clamp(h, 0, 24); } return 18.35; };
/** So many seconds in words, rounded to what anyone would say. */
export const mins = (s: number): string => { const m = Math.round(s / 60); return s < 90 ? `${Math.max(10, Math.round(s / 10) * 10)} s` : s < 5400 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`; };
