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

export type PlaceFilter = 'all' | 'marina' | 'dock' | 'anchor';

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
  marinas?: ReadonlySet<string>,
): T[] {
  const q = query.trim().toLowerCase();
  const terms = q ? q.split(/\s+/) : [];
  return list.filter((p) => {
    if (kind === 'marina') {
      if (p.mode !== 'dock' || !marinas?.has(p.n)) return false;
    } else if (kind !== 'all' && p.mode !== kind) {
      return false;
    }
    if (!terms.length) return true;
    const hay = `${p.n} ${p.sub}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export type WeatherIcon = 'sun' | 'moon' | 'cloud' | 'wind' | 'rain' | 'fog' | 'squall';

export interface WeatherGlyph {
  icon: WeatherIcon;
  label: string;
  detail: string;
  tone: 'plain' | 'blue' | 'amber';
}

/** Maps local weather telemetry to a Tesla-FSD-style weather icon, label, detail, and status tone. */
export function weatherSymbol(
  local: { wx: number; wy: number; rain: number; fog: number; cloud: number; squall: number; sight: number } | null | undefined,
  dark: boolean,
): WeatherGlyph {
  if (local) {
    if (local.squall > 0.15) return { icon: 'squall', label: 'Squall', detail: 'High gusts & rough sea', tone: 'amber' };
    if (local.fog > 0.25 || local.sight < 700) return { icon: 'fog', label: 'Fog', detail: 'Reduced visibility', tone: 'amber' };
    if (local.rain > 0.15) return { icon: 'rain', label: local.rain > 0.55 ? 'Heavy rain' : 'Rain', detail: 'Wet deck & spray', tone: 'blue' };
    if (Math.hypot(local.wx, local.wy) >= 9.5) return { icon: 'wind', label: 'Breezy', detail: 'Fresh winds', tone: 'plain' };
    if (local.cloud > 0.45) return { icon: 'cloud', label: 'Overcast', detail: 'Cloudy sky', tone: 'plain' };
  }
  return dark
    ? { icon: 'moon', label: 'Clear', detail: 'Clear night', tone: 'plain' }
    : { icon: 'sun', label: 'Clear', detail: 'Fair weather', tone: 'plain' };
}
