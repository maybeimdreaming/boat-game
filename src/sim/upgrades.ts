// Marinas, tiered boat upgrades, boatyard cosmetics, and career fleet ownership.
// Pure simulation & persistence layer (no DOM). All upgrade modifiers reduce to exact identity when unequipped.
import { BOATS, boatById } from './boats.ts';
import type { BoatId, BoatSpec } from './boats.ts';
import { Policy } from './insurance.ts';
import { clamp } from './world.ts';

export type UpgradeId =
  | 'battery'
  | 'solar'
  | 'hull'
  | 'motors'
  | 'propguard'
  | 'gyro'
  | 'lounge'
  | 'vhf'
  | 'stealth'
  | 'fsd';

export interface UpgradeTier {
  label: string;
  cost: number;
  detail: string;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  tagline: string;
  tiers: readonly UpgradeTier[];
}

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'battery',
    name: 'Battery Pack',
    tagline: 'Higher-density marine cells extend range between stops.',
    tiers: [
      { label: 'Mk I', cost: 320, detail: '+20% capacity & range' },
      { label: 'Mk II', cost: 680, detail: '+45% capacity & range' },
      { label: 'Mk III', cost: 1250, detail: '+75% capacity & range' },
    ],
  },
  {
    id: 'solar',
    name: 'Solar Canopy & Regen',
    tagline: 'Hardtop photovoltaic panels trickle-charge in daylight and harvest braking energy.',
    tiers: [
      { label: 'Mk I', cost: 280, detail: 'Daylight solar trickle charge' },
      { label: 'Mk II', cost: 620, detail: '2× solar output + hydro-regen' },
    ],
  },
  {
    id: 'hull',
    name: 'Hull Armor & Bilge Pumps',
    tagline: 'Kevlar rub-rails and dual high-volume pumps shrug off knocks and flooding.',
    tiers: [
      { label: 'Mk I', cost: 300, detail: '+30% toughness, 1.6× bilge pumps' },
      { label: 'Mk II', cost: 640, detail: '+65% toughness, 2.4× bilge pumps' },
    ],
  },
  {
    id: 'motors',
    name: 'Motors & Side Thrusters',
    tagline: 'Upgraded twin pods and bow/stern thrusters for crisp docking and extra speed.',
    tiers: [
      { label: 'Mk I', cost: 380, detail: '+12% thrust, +25% thrusters, +2 kn' },
      { label: 'Mk II', cost: 820, detail: '+24% thrust, +50% thrusters, +4 kn' },
    ],
  },
  {
    id: 'propguard',
    name: 'Prop Guard & Line Cutter',
    tagline: 'Serrated shaft cutters slice through crab-pot lines in seconds.',
    tiers: [
      { label: 'Installed', cost: 240, detail: '4 s line clearing (vs 25 s), 75% power kept' },
    ],
  },
  {
    id: 'gyro',
    name: 'Active Gyro Stabilizer',
    tagline: 'Spinning flywheel damps wave roll and bow slams for glassy passenger rides.',
    tiers: [
      { label: 'Installed', cost: 540, detail: '−45% roll & slam, gentler chop ratings' },
    ],
  },
  {
    id: 'lounge',
    name: 'Cabin Lounge & Audio',
    tagline: 'Plush seating, chilled drinks, and crisp deck acoustics delight riders.',
    tiers: [
      { label: 'Mk I', cost: 260, detail: '+15% Schlooper tips' },
      { label: 'Mk II', cost: 580, detail: '+30% Schlooper tips & extra patience' },
    ],
  },
  {
    id: 'vhf',
    name: 'VHF Auto-Horn & Patrol AIS',
    tagline: 'Automatically hails closed drawbridges under manual helm and flags nearby patrols.',
    tiers: [
      { label: 'Installed', cost: 350, detail: 'Manual bridge auto-hail + early patrol alert' },
    ],
  },
  {
    id: 'stealth',
    name: 'Patrol Radar & Stealth Suite',
    tagline: 'Charts live patrol sight rings, ducks FSD speed past patrols, and routes wide of police stations.',
    tiers: [
      { label: 'Mk I', cost: 420, detail: 'Chart patrol radar rings, FSD auto-duck past patrols, \u221235% detection' },
      { label: 'Mk II', cost: 880, detail: 'Patrol-avoiding route planner, \u221260% detection, 1.7\u00d7 faster LOS escape' },
    ],
  },
  {
    id: 'fsd',
    name: 'FSD Lifetime License',
    tagline: 'One-time software buyout — permanently waives the daily self-driving subscription.',
    tiers: [
      { label: 'Owned', cost: 1200, detail: '$0/day self-driving forever' },
    ],
  },
];

export type UpgradeLevels = Record<UpgradeId, number>;

export function emptyUpgrades(): UpgradeLevels {
  return { battery: 0, solar: 0, hull: 0, motors: 0, propguard: 0, gyro: 0, lounge: 0, vhf: 0, stealth: 0, fsd: 0 };
}

export const upgradeById = (id: UpgradeId): UpgradeDef => UPGRADES.find((u) => u.id === id)!;

/** Starter craft owned at the beginning of a career (smallest battery & seat count, fragile hull). */
export const STARTER_BOAT: BoatId = 'runabout';

/** Brokerage purchase prices for career fleet progression. Skipjack 30 is the entry-level starter boat. */
export const BOAT_PRICES: Record<BoatId, number> = {
  runabout: 0,
  yacht: 950,
  launch: 1550,
  catamaran: 2400,
};

export type EnsignId = 'stars' | 'sock' | 'burgee' | 'checker' | 'jolly';

export const ENSIGNS: readonly { id: EnsignId; name: string }[] = [
  { id: 'stars', name: 'Stars & Stripes' },
  { id: 'sock', name: 'Sock Boy Banner' },
  { id: 'burgee', name: 'Yacht Burgee' },
  { id: 'checker', name: 'Harbor Checkers' },
  { id: 'jolly', name: 'Jolly Roger' },
];

export const HULL_PAINTS: readonly { name: string; hex: number }[] = [
  { name: 'Midnight Navy', hex: 0x1b3d6b },
  { name: 'Regatta Crimson', hex: 0x8f242c },
  { name: 'Deep Teal', hex: 0x1f5a5c },
  { name: 'Iron Slate', hex: 0x2c3642 },
  { name: 'Pine Green', hex: 0x1e4d3a },
  { name: 'Royal Cobalt', hex: 0x1d4ed8 },
  { name: 'Ivory Pearl', hex: 0xd9d6ce },
  { name: 'Obsidian', hex: 0x181c22 },
];

export const ACCENT_PAINTS: readonly { name: string; hex: number }[] = [
  { name: 'Electric Blue', hex: 0x2f7bff },
  { name: 'Coral Orange', hex: 0xff6b3d },
  { name: 'Seafoam Mint', hex: 0x22c58b },
  { name: 'Amber Gold', hex: 0xf59e0b },
  { name: 'Violet Glow', hex: 0x9b6dff },
  { name: 'Crisp White', hex: 0xeef3f8 },
];

export const PAINT_COST = 40;

export interface BoatCosmetics {
  /** Custom transom boat name, or empty string for factory default. */
  name: string;
  /** Registered transom hailing port (automatically set from starting port or purchase marina). */
  port: string;
  /** Custom hull gelcoat hex, or null for boat's factory stock color. */
  hullColor: number | null;
  /** Custom accent LED/trim hex, or null for boat's factory stock accent. */
  accentColor: number | null;
  /** Stern ensign flag style. */
  ensign: EnsignId;
}

export const defaultCosmetics = (): BoatCosmetics => ({
  name: '',
  port: '',
  hullColor: null,
  accentColor: null,
  ensign: 'stars',
});

const BATT_MULT = [1, 1.2, 1.45, 1.75] as const;
const HULL_MULT = [1, 1.3, 1.65] as const;
const PUMP_MULT = [1, 1.6, 2.4] as const;
const THRUST_MULT = [1, 1.12, 1.24] as const;
const SIDE_MULT = [1, 1.25, 1.5] as const;
const TOP_KN_ADD = [0, 2, 4] as const;
const TIP_MULT = [1, 1.15, 1.3] as const;

/** Applies installed upgrades to a base BoatSpec. Returns `base` untouched when no performance upgrades are installed. */
export function tunedSpec(base: BoatSpec, levels?: Readonly<UpgradeLevels> | null): BoatSpec {
  if (!levels) return base;
  const b = clamp(levels.battery | 0, 0, 3);
  const h = clamp(levels.hull | 0, 0, 2);
  const m = clamp(levels.motors | 0, 0, 2);
  if (!b && !h && !m) return base;
  const bm = BATT_MULT[b], hm = HULL_MULT[h], tm = THRUST_MULT[m], sm = SIDE_MULT[m];
  return {
    ...base,
    packKwh: Math.round(base.packKwh * bm),
    useRate: base.useRate / bm,
    toughness: base.toughness * hm,
    fMax: Math.round(base.fMax * tm),
    swayMax: Math.round(base.swayMax * sm),
    yawMax: Math.round(base.yawMax * sm),
    topKn: base.topKn + TOP_KN_ADD[m],
  };
}

const cleanPort = (s: string) => s.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 18);

/** Persistent player upgrades, owned fleet, and boatyard cosmetics. */
export class Garage {
  levels: UpgradeLevels = emptyUpgrades();
  owned: Set<BoatId> = new Set<BoatId>([STARTER_BOAT]);
  cosmetics: BoatCosmetics = defaultCosmetics();
  /** Career starting port (used as default hailing port for the starter vessel and any boat without a purchase port). */
  homePort = '';
  /** Per-boat registered hailing port: starting port for starter boat, or purchase Marina name for bought vessels. */
  boatPorts: Partial<Record<BoatId, string>> = {};
  /** Career incident ledger (insurance claims, tows, patrol impounds, sinkings). */
  incidents = { claims: 0, tows: 0, impounds: 0, sinks: 0 };
  /** The insurance paid while sailing with other players. */
  policy = new Policy();
  /** When true (Cheats / free-play), every boat is unlocked for selection. */
  allBoats = false;

  constructor(text: string | null = null) {
    if (text) this.load(text);
  }

  level(id: UpgradeId): number {
    return this.levels[id] ?? 0;
  }

  maxLevel(id: UpgradeId): number {
    return upgradeById(id).tiers.length;
  }

  nextTier(id: UpgradeId): UpgradeTier | null {
    const def = upgradeById(id), cur = this.level(id);
    return cur < def.tiers.length ? def.tiers[cur] : null;
  }

  /** Installs the next tier of an upgrade (caller handles payment). Returns true if upgraded. */
  install(id: UpgradeId): boolean {
    const def = upgradeById(id), cur = this.level(id);
    if (cur >= def.tiers.length) return false;
    this.levels[id] = cur + 1;
    return true;
  }

  /** Whether the skipper may switch into `id`. */
  canUseBoat(id: BoatId, freePlay = false): boolean {
    return freePlay || this.allBoats || this.owned.has(id);
  }

  /** Records the career's starting port (once per career, or when forced) and binds the starter boat if unregistered. */
  setHomePort(port: string, force = false) {
    const p = cleanPort(port);
    if (!p) return;
    if (force || !this.homePort) this.homePort = p;
    if (force || !this.boatPorts[STARTER_BOAT]) this.boatPorts[STARTER_BOAT] = this.homePort;
  }

  /** Grants ownership of a boat and records the Marina/port where it was acquired. */
  grantBoat(id: BoatId, port?: string) {
    const bid = boatById(id).id;
    this.owned.add(bid);
    const p = port ? cleanPort(port) : '';
    if (p) this.boatPorts[bid] = p;
    else if (!this.boatPorts[bid] && this.homePort) this.boatPorts[bid] = this.homePort;
  }

  /** Registered hailing port for a given boat (purchase marina -> career starting port -> PEPPERWOOD). */
  portFor(id: BoatId): string {
    const p = cleanPort(this.boatPorts[id] || this.homePort || this.cosmetics.port || '');
    return (p || 'PEPPERWOOD').toUpperCase();
  }

  /** BoatCosmetics snapshot resolved for a specific boat's registered hailing port. */
  cosmeticsFor(id: BoatId): BoatCosmetics {
    return {
      ...this.cosmetics,
      port: this.portFor(id),
    };
  }

  /** Applies upgrade tuning to a base BoatSpec. */
  tune(base: BoatSpec): BoatSpec {
    return tunedSpec(base, this.levels);
  }

  /** Effective battery fraction gained per second from solar panels, given daylight (0..1) and rain/cloud factor (0..1). */
  solarRate(light: number, skyClear = 1): number {
    const lv = clamp(this.levels.solar | 0, 0, 2);
    if (!lv || light <= 0.05) return 0;
    // Mk I: ~1.8%/min peak sun (0.0003/s); Mk II: ~3.6%/min peak sun (0.0006/s)
    const peak = lv === 1 ? 0.0003 : 0.0006;
    return peak * clamp(light, 0, 1) * clamp(skyClear, 0.2, 1);
  }

  /** Fraction of braking/regenerative energy returned when slowing down (Mk II Solar & Regen). */
  regenRate(): number {
    return this.levels.solar >= 2 ? 0.00025 : 0;
  }

  /** Multiplier on bilge pump dewatering rate. */
  pumpMult(): number {
    return PUMP_MULT[clamp(this.levels.hull | 0, 0, 2)];
  }

  /** Multiplier on wave roll & slam amplitude (0.55 with Active Gyro Stabilizer). */
  gyroScale(): number {
    return this.levels.gyro > 0 ? 0.55 : 1;
  }

  /** Seconds to clear a fouled crab-pot line and thrust retained while clearing. */
  foulClear(): { sec: number; keep: number } {
    return this.levels.propguard > 0 ? { sec: 4, keep: 0.75 } : { sec: 25, keep: 0.35 };
  }

  /** Multiplier on Schlooper passenger tips. */
  tipMult(): number {
    return TIP_MULT[clamp(this.levels.lounge | 0, 0, 2)];
  }

  /** Extra tolerance before chop/roughness deducts passenger stars. */
  comfortBonus(): number {
    return (this.levels.gyro > 0 ? 0.08 : 0) + (this.levels.lounge >= 2 ? 0.04 : 0);
  }

  hasVhf(): boolean {
    return this.levels.vhf > 0;
  }

  /** Patrol Radar & Stealth Suite tier (0 = none, 1 = Radar + FSD auto-duck, 2 = Full stealth + patrol-aware routing). */
  stealthLevel(): number {
    return clamp(this.levels.stealth | 0, 0, 2);
  }

  /** True when Patrol Radar chart overlay and FSD patrol speed-ducking are unlocked (Mk I+). */
  hasPatrolRadar(): boolean {
    return this.stealthLevel() >= 1;
  }

  /** True when FSD route planning actively bends away from known police station patrol zones (Mk II). */
  patrolRouteAvoid(): boolean {
    return this.stealthLevel() >= 2;
  }

  /** Multiplier on harbor patrol / witness detection range & chance (1.0 stock, 0.65 Mk I, 0.40 Mk II). */
  patrolSightScale(): number {
    const lv = this.stealthLevel();
    return lv >= 2 ? 0.40 : lv === 1 ? 0.65 : 1.0;
  }

  /** Multiplier on how fast harbor patrol loses sight once LOS is broken behind islands/headlands. */
  escapeSpeedMult(): number {
    return this.stealthLevel() >= 2 ? 1.7 : this.stealthLevel() === 1 ? 1.25 : 1.0;
  }

  /** Gives her the self-driving for good. Returns what was paid for the license, if one had been bought. */
  grantFsd(): number {
    const had = this.levels.fsd > 0; this.levels.fsd = 1;
    return had ? upgradeById('fsd').tiers[0].cost : 0;
  }

  hasLifetimeFsd(): boolean {
    return this.levels.fsd > 0;
  }

  /** Effective hull & accent colors for a boat, respecting cosmetics overrides. */
  colorsFor(spec: BoatSpec): { hull: number; accent: number } {
    return {
      hull: this.cosmetics.hullColor ?? spec.hullColor,
      accent: this.cosmetics.accentColor ?? spec.accentColor,
    };
  }

  /** Effective transom name and registered hailing port for a boat. */
  nameFor(spec: BoatSpec): { title: string; port: string } {
    const clean = (s: string, max: number) => s.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
    const name = clean(this.cosmetics.name, 18);
    return {
      title: name || (spec.id === 'yacht' ? 'Hands Free' : spec.name),
      port: this.portFor(spec.id),
    };
  }

  reset() {
    this.levels = emptyUpgrades();
    this.owned = new Set<BoatId>([STARTER_BOAT]);
    this.cosmetics = defaultCosmetics();
    this.homePort = '';
    this.boatPorts = {};
    this.incidents = { claims: 0, tows: 0, impounds: 0, sinks: 0 };
    this.policy = new Policy();
  }

  save(): string {
    return JSON.stringify({
      v: 1,
      levels: this.levels,
      owned: [...this.owned],
      cosmetics: this.cosmetics,
      homePort: this.homePort,
      boatPorts: this.boatPorts,
      incidents: this.incidents,
      policy: this.policy.save(),
    });
  }

  load(text: string | null) {
    try {
      const raw = JSON.parse(text ?? '') as {
        v?: unknown;
        levels?: Record<string, unknown>;
        owned?: unknown;
        cosmetics?: Record<string, unknown>;
        homePort?: unknown;
        boatPorts?: Record<string, unknown>;
        incidents?: Record<string, unknown>;
        policy?: unknown;
      };
      if (!raw || raw.v !== 1) return;
      const next = emptyUpgrades();
      for (const def of UPGRADES) {
        const v = raw.levels?.[def.id];
        if (typeof v === 'number' && Number.isFinite(v)) next[def.id] = clamp(Math.floor(v), 0, def.tiers.length);
      }
      this.levels = next;
      const boats = new Set<BoatId>([STARTER_BOAT]);
      if (Array.isArray(raw.owned)) {
        for (const id of raw.owned) if (typeof id === 'string' && BOATS.some((b) => b.id === id)) boats.add(id as BoatId);
      }
      this.owned = boats;
      this.homePort = typeof raw.homePort === 'string' ? cleanPort(raw.homePort) : '';
      const bp: Partial<Record<BoatId, string>> = {};
      if (raw.boatPorts && typeof raw.boatPorts === 'object') {
        for (const b of BOATS) {
          const val = raw.boatPorts[b.id];
          if (typeof val === 'string' && val.trim()) bp[b.id] = cleanPort(val);
        }
      }
      this.boatPorts = bp;
      const inc = raw.incidents;
      this.incidents = {
        claims: typeof inc?.claims === 'number' && Number.isFinite(inc.claims) ? Math.max(0, Math.floor(inc.claims)) : 0,
        tows: typeof inc?.tows === 'number' && Number.isFinite(inc.tows) ? Math.max(0, Math.floor(inc.tows)) : 0,
        impounds: typeof inc?.impounds === 'number' && Number.isFinite(inc.impounds) ? Math.max(0, Math.floor(inc.impounds)) : 0,
        sinks: typeof inc?.sinks === 'number' && Number.isFinite(inc.sinks) ? Math.max(0, Math.floor(inc.sinks)) : 0,
      };
      this.policy = Policy.load(raw.policy, this.incidents.claims);
      const c = raw.cosmetics;
      if (c && typeof c === 'object') {
        const ensign = ENSIGNS.some((e) => e.id === c.ensign) ? (c.ensign as EnsignId) : 'stars';
        this.cosmetics = {
          name: typeof c.name === 'string' ? c.name.slice(0, 18) : '',
          port: typeof c.port === 'string' ? cleanPort(c.port) : '',
          hullColor: typeof c.hullColor === 'number' && Number.isFinite(c.hullColor) ? (c.hullColor & 0xffffff) : null,
          accentColor: typeof c.accentColor === 'number' && Number.isFinite(c.accentColor) ? (c.accentColor & 0xffffff) : null,
          ensign,
        };
      }
    } catch {
      /* ignore corrupt storage */
    }
  }
}
