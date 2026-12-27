// Pure HUD helpers for simulation speed stepping and destination search filtering.

export const RATES = [1, 2, 4] as const; // on top of the normal pace, see sim/pace.ts

/** Advances or rewinds the simulation speed multiplier. When `wrap` is true (single-button portrait mode), stepping past the last loops back to 1x. */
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

export type FsdWheelState = 'engaged' | 'learning' | 'hidden';

/**
 * Mirrors real FSD wheel status logic on the HUD:
 * - `'engaged'`: blue helm wheel emerges when Self-Driving is actively driving.
 * - `'learning'`: greyed-out wheel displays when disengaged while background learning is active.
 * - `'hidden'`: wheel icon is absent otherwise.
 */
export function fsdWheelState(engaged: boolean, learning: boolean): FsdWheelState {
  if (engaged) return 'engaged';
  if (learning) return 'learning';
  return 'hidden';
}

export interface FsdReason {
  title: string;
  detail: string;
  tone: 'amber' | 'blue';
}

export interface FsdFault {
  id: string;
  severity: 'warn' | 'err';
  title: string;
  detail: string;
  tab: 'Cameras' | 'Boat' | 'Dock';
}

export interface FsdDiagnosticInput {
  engaged: boolean;
  normalCapKn: number;
  limpKn: number;
  skyLimitKn: number;
  damageLimitKn: number;
  harm: number;
  moored: boolean;
  charge: number;
  fouled: number;
  patrolDuck?: boolean;
  /** Another boat is on the tow line. */
  towing?: boolean;
  sight: number;
  weather: { rain: number; fog: number; sea: number; sight: number; squall: number } | null | undefined;
  body: { hull: number; motors: number; steering: number; bow: number; water: number };
}

/**
 * Returns the Tesla-FSD-style inline slowdown reason when Self-Driving is actively limiting speed
 * (e.g. "Poor Weather Detected", "Conserving Charge", "Speed Limited").
 */
export function fsdSlowReason(d: FsdDiagnosticInput): FsdReason | null {
  if (!d.engaged) return null;
  if (d.fouled > 0) {
    return { title: 'Propulsion Restricted', detail: 'Clearing fouled propeller', tone: 'amber' };
  }
  if (d.patrolDuck) {
    return { title: 'Patrol Radar Active', detail: `Matching ${d.limpKn} kn limit`, tone: 'blue' };
  }
  const slowed = d.limpKn < d.normalCapKn - 0.5;
  if (d.towing && slowed && d.limpKn <= Math.min(d.skyLimitKn, d.damageLimitKn)) {
    return { title: 'Towing', detail: `Speed limited to ${d.limpKn} kn`, tone: 'blue' };
  }
  const w = d.weather;
  const poorWeather = !!w && (w.squall > 0.25 || w.rain > 0.35 || w.fog > 0.35 || w.sight <= 520 || w.sea > 1.45);
  if (slowed && d.skyLimitKn <= d.damageLimitKn && d.limpKn >= d.skyLimitKn - 0.5) {
    const lowVis = (w?.sight ?? d.sight) <= 520;
    return {
      title: 'Poor Weather Detected',
      detail: lowVis ? `Reduced visibility \u00b7 Max ${d.limpKn} kn` : `Speed limited to ${d.limpKn} kn`,
      tone: 'amber',
    };
  }
  if (slowed && d.limpKn < Math.min(d.skyLimitKn, d.damageLimitKn) - 0.5) {
    return {
      title: 'Conserving Charge',
      detail: `Speed limited to ${d.limpKn} kn`,
      tone: 'blue',
    };
  }
  if (slowed && d.damageLimitKn < d.normalCapKn - 0.5) {
    return {
      title: 'Speed Limited',
      detail: `Vessel damage \u00b7 Max ${d.limpKn} kn`,
      tone: 'amber',
    };
  }
  if (poorWeather && d.skyLimitKn < 99) {
    return {
      title: 'Poor Weather Detected',
      detail: `Speed capped at ${d.skyLimitKn} kn`,
      tone: 'amber',
    };
  }
  return null;
}

/**
 * Returns active Tesla-FSD-style lower-end system fault notifications (camera visibility/damage,
 * drive/steering faults, water ingress, fouled prop, critical power limit), sorted by severity.
 */
export function fsdFaults(d: FsdDiagnosticInput): FsdFault[] {
  const out: FsdFault[] = [];
  const sight = Math.min(d.sight, d.weather?.sight ?? Infinity);
  const fog = d.weather?.fog ?? 0;

  if (sight < 250) {
    out.push({
      id: 'cam-blind',
      severity: 'err',
      title: 'No Camera Visibility',
      detail: 'Self-Driving degraded \u00b7 Dense fog or heavy spray',
      tab: 'Cameras',
    });
  } else if (sight < 460 || (fog > 0.45 && sight < 650)) {
    out.push({
      id: 'cam-vis',
      severity: 'warn',
      title: 'Camera Visibility Limited',
      detail: 'Self-Driving speed limited in low visibility',
      tab: 'Cameras',
    });
  }

  if (d.harm > 0 && (d.body.bow > 0.42 || d.body.hull < 0.58)) {
    out.push({
      id: 'cam-dmg',
      severity: d.body.bow > 0.65 || d.body.hull < 0.38 ? 'err' : 'warn',
      title: 'Camera System Degraded',
      detail: 'Hull impact affected mast cameras \u00b7 Repair at Marina',
      tab: 'Cameras',
    });
  }

  if (d.harm > 0 && d.body.water > 0.08) {
    out.push({
      id: 'bilge',
      severity: d.body.water > 0.35 ? 'err' : 'warn',
      title: 'Water Ingress Detected',
      detail: 'Self-Driving degraded \u00b7 Head to nearest dock',
      tab: 'Boat',
    });
  }

  if (d.harm > 0 && (d.body.motors < 0.7 || d.body.steering < 0.7)) {
    if (d.body.motors <= d.body.steering) {
      out.push({
        id: 'motor',
        severity: d.body.motors < 0.4 ? 'err' : 'warn',
        title: 'Drive Motor Fault',
        detail: 'Propulsion reduced \u00b7 Repairs at a marina',
        tab: 'Boat',
      });
    } else {
      out.push({
        id: 'steer',
        severity: d.body.steering < 0.4 ? 'err' : 'warn',
        title: 'Steering Actuator Fault',
        detail: 'Steering authority reduced \u00b7 Repairs at a marina',
        tab: 'Boat',
      });
    }
  }

  if (d.fouled > 0) {
    out.push({
      id: 'foul',
      severity: 'warn',
      title: 'Propeller Fouled',
      detail: 'Reduced thrust until line clears',
      tab: 'Boat',
    });
  }

  if (d.harm > 0 && !d.moored && d.charge < 0.12) {
    out.push({
      id: 'batt',
      severity: d.charge < 0.06 ? 'err' : 'warn',
      title: 'Battery Power Limited',
      detail: 'Self-Driving speed capped \u00b7 Charge at nearest dock',
      tab: 'Dock',
    });
  }

  out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'err' ? -1 : 1));
  return out;
}
