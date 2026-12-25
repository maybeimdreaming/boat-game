// Playable boat types: dimensions, physics, battery, seating, and styling.
// The default ('yacht') preserves the original 12.5 m electric day yacht constants identically.

export type BoatId = 'yacht' | 'runabout' | 'catamaran' | 'launch';

export interface BoatSpec {
  id: BoatId;
  name: string;
  tagline: string;
  length: number;
  beam: number;
  draft: number;
  airDraft: number;
  mass: number;
  inertia: number;
  fMax: number;
  swayMax: number;
  yawMax: number;
  rudderK: number;
  packKwh: number;
  /** Battery fraction per second at full throttle. */
  useRate: number;
  seats: number;
  topKn: number;
  /** Multiplier on hull strength (>1 takes harder hits without damage). */
  toughness: number;
  /** Primary hull gelcoat hex color. */
  hullColor: number;
  /** Trim / accent hex color. */
  accentColor: number;
  /** Short stat labels for the start screen. */
  traits: readonly [string, string, string];
}

export const BOATS: readonly BoatSpec[] = [
  {
    id: 'yacht',
    name: 'Solstice 41',
    tagline: 'Balanced electric day yacht with roomy cockpit seating and steady manners.',
    length: 12.5,
    beam: 4.0,
    draft: 1.1,
    airDraft: 5.0,
    mass: 13_000,
    inertia: 220_000,
    fMax: 30_000,
    swayMax: 9_000,
    yawMax: 48_000,
    rudderK: 520,
    packKwh: 240,
    useRate: 1 / 2600,
    seats: 6,
    topKn: 27,
    toughness: 1.0,
    hullColor: 0x1b3d6b,
    accentColor: 0x2f7bff,
    traits: ['6 seats', '27 kn top', '29 nmi range'],
  },
  {
    id: 'runabout',
    name: 'Skipjack 30',
    tagline: 'Nimble open express cruiser: quick off the mark, shallow draft, sharp turns.',
    length: 9.4,
    beam: 3.1,
    draft: 0.85,
    airDraft: 3.4,
    mass: 8_400,
    inertia: 125_000,
    fMax: 27_500,
    swayMax: 8_200,
    yawMax: 44_000,
    rudderK: 560,
    packKwh: 170,
    useRate: 1 / 2100,
    seats: 4,
    topKn: 32,
    toughness: 0.88,
    hullColor: 0x8f242c,
    accentColor: 0xff6b3d,
    traits: ['4 seats', '32 kn top', 'Shallow & agile'],
  },
  {
    id: 'catamaran',
    name: 'Twinfin 44',
    tagline: 'Wide twin-hull water taxi built for big Schlooper groups and calm rides in chop.',
    length: 13.4,
    beam: 5.2,
    draft: 1.05,
    airDraft: 5.2,
    mass: 16_800,
    inertia: 310_000,
    fMax: 34_000,
    swayMax: 12_500,
    yawMax: 66_000,
    rudderK: 600,
    packKwh: 340,
    useRate: 1 / 3400,
    seats: 8,
    topKn: 23,
    toughness: 1.15,
    hullColor: 0x1f5a5c,
    accentColor: 0x22c58b,
    traits: ['8 seats', '23 kn top', 'Extra stable'],
  },
  {
    id: 'launch',
    name: 'Ironclad 38',
    tagline: 'Heavy-weather pilothouse launch with deep battery reserves and a forgiving hull.',
    length: 11.6,
    beam: 4.3,
    draft: 1.25,
    airDraft: 4.9,
    mass: 19_500,
    inertia: 295_000,
    fMax: 36_000,
    swayMax: 11_500,
    yawMax: 58_000,
    rudderK: 540,
    packKwh: 360,
    useRate: 1 / 6000,
    seats: 4,
    topKn: 19,
    toughness: 1.75,
    hullColor: 0x2c3642,
    accentColor: 0xf59e0b,
    traits: ['4 seats', '19 kn top', 'Reinforced hull'],
  },
];

export const DEFAULT_BOAT: BoatId = 'yacht';

export function boatById(id: string | null | undefined): BoatSpec {
  return BOATS.find((b) => b.id === id) ?? BOATS[0];
}
