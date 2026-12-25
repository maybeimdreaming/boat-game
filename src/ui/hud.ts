// Pure HUD helpers for simulation speed stepping and destination search filtering.

export const RATES = [1, 2, 5, 10, 20] as const;

/** Advances or rewinds the simulation speed multiplier. When `wrap` is true (single-button portrait mode), stepping past 20x loops back to 1x. */
export function nextRate(rate: number, delta: number, wrap = false): number {
  let idx = RATES.findIndex((r) => r >= rate);
  if (idx < 0) idx = RATES.length - 1;
  const next = idx + delta;
  if (wrap) return RATES[((next % RATES.length) + RATES.length) % RATES.length];
  return RATES[Math.max(0, Math.min(RATES.length - 1, next))];
}

export type PlaceFilter = 'all' | 'dock' | 'anchor';

export interface SearchablePlace {
  n: string;
  sub: string;
  mode: 'dock' | 'anchor';
}

/** Filters destinations by mode chip and case-insensitive text query across name and subtitle. */
export function filterPlaces<T extends SearchablePlace>(
  list: readonly T[],
  query: string,
  kind: PlaceFilter = 'all',
): T[] {
  const q = query.trim().toLowerCase();
  const terms = q ? q.split(/\s+/) : [];
  return list.filter((p) => {
    if (kind !== 'all' && p.mode !== kind) return false;
    if (!terms.length) return true;
    const hay = `${p.n} ${p.sub}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}
