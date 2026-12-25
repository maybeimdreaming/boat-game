export interface Theme {
  name: 'day' | 'night';
  /** Continuous night factor in [0, 1] for smooth Dawn/Sunset transitions. */
  night?: number;
  /** Subtle multiplicative tint for Simple View terrain across dawn/sunset. */
  landTint?: number;
  sky: number;
  zen: number;
  water: number;
  shallow: number;
  line: number;
  land: number;
  land2: number;
  pier: number;
  ghost: number;
  focus: number;
  own: number;
  path: number;
  amber: number;
  bridge: number;
  gate: number;
  sun: number;
  amb: number;
}

export const DAY: Theme = { name: 'day', night: 0, landTint: 0xffffff, sky: 0xdfe6eb, zen: 0xb4c8d8, water: 0x8fabc0, shallow: 0xb4cad6, line: 0x5f7f94, land: 0xeeefeb, land2: 0xc4c9c4, pier: 0x8f989f, ghost: 0xa9b2ba, focus: 0x4a5560, own: 0xffffff, path: 0x2467f4, amber: 0xe08a00, bridge: 0xb4bcc2, gate: 0x6fa59d, sun: 1.7, amb: 1.35 };
export const DAWN: Theme = { name: 'day', night: 0.42, landTint: 0xf7e3d4, sky: 0xe2b7a6, zen: 0x6b7fa6, water: 0x637996, shallow: 0x8a9eb2, line: 0x6d7f98, land: 0xdfdad6, land2: 0xb0aeb4, pier: 0x8a8c98, ghost: 0xa6a8b8, focus: 0x454e5e, own: 0xf9f3ee, path: 0x2a6ff8, amber: 0xef9718, bridge: 0x9ea2b0, gate: 0x669b97, sun: 1.55, amb: 1.24 };
export const SUNSET: Theme = { name: 'day', night: 0.48, landTint: 0xf8d9be, sky: 0xd99e82, zen: 0x4e5d84, water: 0x526584, shallow: 0x7c8ca3, line: 0x6e7f9d, land: 0xdcd4cf, land2: 0xa49fa8, pier: 0x888794, ghost: 0xa4a6b8, focus: 0x434b5c, own: 0xf7eee8, path: 0x2d74ff, amber: 0xf59d22, bridge: 0x9496a6, gate: 0x609893, sun: 1.55, amb: 1.22 };
export const NIGHT: Theme = { name: 'night', night: 1, landTint: 0xffffff, sky: 0x232a3c, zen: 0x0b0e17, water: 0x172033, shallow: 0x2c3a55, line: 0x6f83a3, land: 0x6a6d80, land2: 0x434656, pier: 0x85889a, ghost: 0xa4abbb, focus: 0xf2f5fa, own: 0xe6e9ef, path: 0x2f78ff, amber: 0xffa52e, bridge: 0x7b8095, gate: 0x4c938a, sun: 1.7, amb: 1.15 };

function mixHex(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k);
}

function mixTheme(a: Theme, b: Theme, t: number): Theme {
  const k = Math.max(0, Math.min(1, t));
  const night = (a.night ?? (a.name === 'night' ? 1 : 0)) * (1 - k) + (b.night ?? (b.name === 'night' ? 1 : 0)) * k;
  return {
    name: night >= 0.55 ? 'night' : 'day',
    night,
    landTint: mixHex(a.landTint ?? 0xffffff, b.landTint ?? 0xffffff, k),
    sky: mixHex(a.sky, b.sky, k),
    zen: mixHex(a.zen, b.zen, k),
    water: mixHex(a.water, b.water, k),
    shallow: mixHex(a.shallow, b.shallow, k),
    line: mixHex(a.line, b.line, k),
    land: mixHex(a.land, b.land, k),
    land2: mixHex(a.land2, b.land2, k),
    pier: mixHex(a.pier, b.pier, k),
    ghost: mixHex(a.ghost, b.ghost, k),
    focus: mixHex(a.focus, b.focus, k),
    own: mixHex(a.own, b.own, k),
    path: mixHex(a.path, b.path, k),
    amber: mixHex(a.amber, b.amber, k),
    bridge: mixHex(a.bridge, b.bridge, k),
    gate: mixHex(a.gate, b.gate, k),
    sun: a.sun + (b.sun - a.sun) * k,
    amb: a.amb + (b.amb - a.amb) * k,
  };
}

/** Smoothly blends Simple View's palette across Night → Dawn → Day → Sunset → Night from local hour & sun altitude. */
export function themeAt(hour: number, sunAlt: number): Theme {
  if (sunAlt <= -0.06) return NIGHT;
  if (sunAlt >= 0.24) return DAY;
  const h = ((hour % 24) + 24) % 24;
  const tw = h < 12 ? DAWN : SUNSET;
  if (sunAlt < 0.08) return mixTheme(NIGHT, tw, (sunAlt + 0.06) / 0.14);
  return mixTheme(tw, DAY, (sunAlt - 0.08) / 0.16);
}
