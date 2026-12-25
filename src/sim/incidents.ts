// Cinematic Game Over dossiers, career-scaled stakes (vessel value + repeat-claim surcharges),
// backup-vessel recovery options, and rare scenario-specific funny consequences.
// Pure module (no DOM). Claude may extend RARE_INCIDENTS in INCIDENTS-02 with more location/scenario gags.
import { BOATS, boatById } from './boats.ts';
import type { BoatId, BoatSpec } from './boats.ts';
import type { FailKind, Failure } from './damage.ts';
import { BOAT_PRICES, STARTER_BOAT } from './upgrades.ts';

export interface IncidentRecord {
  claims: number;
  tows: number;
  impounds: number;
  sinks: number;
}

export const emptyIncidents = (): IncidentRecord => ({
  claims: 0,
  tows: 0,
  impounds: 0,
  sinks: 0,
});

export interface IncidentContext {
  failure: Failure;
  spec: BoatSpec;
  /** Distance (m) to the nearest dock, if known. */
  nearestDockDist: number;
  nearestDockName: string;
  nearestIsMarina: boolean;
  /** True if a Schlooper passenger was aboard when the trip ended. */
  hadPassenger: boolean;
  /** Local daylight (0 = night, 1 = broad daylight). */
  daylight: number;
  /** Current map ID (foghorn, flamingo, great-leaks, empire-harbor). */
  placeId: string;
  /** Active career incident counts so far. */
  record: Readonly<IncidentRecord>;
  /** Owned boats (to offer switching to a backup vessel). */
  ownedBoats: readonly BoatId[];
  /** Base repair excess from Purse.excess(sim). */
  baseExcess: number;
  /** Current patrol fine (if caught by police). */
  policeFine: number;
  /** Debt hardship multiplier (Purse.hard). */
  hard: number;
  /** Deterministic seed (e.g. sim.t) for choosing rare funny consequences reproducibly. */
  rollSeed: number;
}

export interface RareQuirk {
  id: string;
  /** Short comic stamp shown on the incident dossier. */
  badge: string;
  /** Punchy humorous note shown in the rare-event callout box. */
  note: string;
  /** Optional small comic cash adjustment (e.g. +$15 viral video tip, or 0). */
  cashDelta?: number;
  /** Returns true when this rare consequence fits the current failure context. */
  match(ctx: IncidentContext): boolean;
  /** Probability [0..1] when matched (higher for hyper-specific scenarios so players actually see them!). */
  chance: number;
}

/**
 * Scenario-specific rare funny consequences.
 * Designed so hyper-specific ironic mishaps (e.g. running out of charge 100 m from a charger,
 * sinking right outside a Marina crane, speeding in the starter Skipjack) feel memorable and alive.
 */
export const RARE_INCIDENTS: readonly RareQuirk[] = [
  {
    id: 'outlet-reach',
    badge: 'SO CLOSE',
    note: 'You coasted to a dead stop within shouting distance of the shore outlet. A dockhand offered an extension cord\u2014it came up forty feet short.',
    match: (c) => c.failure.kind === 'charge' && c.nearestDockDist < 260,
    chance: 0.92,
  },
  {
    id: 'marina-crane',
    badge: 'CONVENIENT WRECK',
    note: 'Sank directly in front of the full-service boatyard crane. The yard manager clapped slowly and had a repair estimate printed before the bubbles stopped.',
    match: (c) => c.failure.kind === 'sunk' && c.nearestIsMarina && c.nearestDockDist < 380,
    chance: 0.90,
  },
  {
    id: 'skipjack-speed-demon',
    badge: 'OVERACHIEVER',
    note: 'The patrol officer paused mid-citation just to admire how you talked a starter Skipjack 30 up to misdemeanor speeds.',
    match: (c) => c.failure.kind === 'police' && c.spec.id === STARTER_BOAT,
    chance: 0.55,
  },
  {
    id: 'pelican-salvage',
    badge: 'MARITIME LAW',
    note: 'Grounded squarely on a charted shoal in broad daylight. Three pelicans have already filed a salvage claim on your cup holders.',
    match: (c) => c.failure.kind === 'aground' && c.daylight > 0.65,
    chance: 0.50,
  },
  {
    id: 'dry-haired-rider',
    badge: '1-STAR REVIEW',
    note: 'Your Schlooper passenger swam ashore without wetting their hair, left a 1-star review, and somehow kept the complimentary cabin mint.',
    match: (c) => c.hadPassenger && (c.failure.kind === 'sunk' || c.failure.kind === 'aground' || c.failure.kind === 'disabled'),
    chance: 0.65,
  },
  {
    id: 'viral-clip',
    badge: 'HARBOR CELEBRITY',
    note: 'Someone filmed the whole thing from the promenade. Their maritime blooper channel sent you a $20 licensing check.',
    cashDelta: 20,
    match: (c) => c.failure.kind === 'sunk' || c.failure.kind === 'aground' || c.failure.kind === 'police',
    chance: 0.16,
  },
  {
    id: 'velvet-repo',
    badge: 'REPOSSESSED',
    note: 'The salesman arrived in a velvet blazer with spare keys and a laminated invoice for \u201cemotional depreciation.\u201d',
    match: (c) => c.failure.kind === 'broke',
    chance: 0.75,
  },
  {
    id: 'flamingo-citation',
    badge: 'LOCAL LEGEND',
    note: 'Flamingo Coast Harbor Patrol framed your radar printout behind the dispatch desk under \u201cSock Puppet, Unverified.\u201d',
    match: (c) => c.failure.kind === 'police' && c.placeId === 'flamingo',
    chance: 0.55,
  },
  {
    id: 'empire-traffic',
    badge: 'GRIDLOCK AT SEA',
    note: 'Two ferries honked in three-part harmony as you drifted across the channel. Somebody yelled \u201cI\u2019m boating here!\u201d',
    match: (c) => c.placeId === 'empire-harbor' && (c.failure.kind === 'charge' || c.failure.kind === 'disabled'),
    chance: 0.60,
  },
  {
    id: 'repeat-flyer',
    badge: 'FREQUENT FLYER',
    note: 'Your marine insurer no longer asks for your policy number\u2014they just pick up on the first ring and ask which harbor.',
    match: (c) => c.record.claims >= 2 && c.failure.kind !== 'broke',
    chance: 0.55,
  },
];

export interface IncidentDossier {
  /** Dramatic classification stamp (e.g. MAYDAY · VESSEL LOST). */
  stamp: string;
  tone: 'red' | 'amber' | 'blue';
  /** Whether a pulsing red distress flare should fire in 3D behind the modal. */
  fireFlare: boolean;
  /** Vessel-scaled insurance claim or police bail fee (dollars, 0 for broke). */
  claimFee: number;
  /** Repeat-offender surcharge multiplier (1.0 .. 2.0) applied to insurance claims. */
  surchargeMult: number;
  /** Human-readable fee label (e.g. "Insurance claim (+20% repeat surcharge)" or "Impound bail"). */
  feeNote: string;
  /** Optional backup owned boat the skipper can switch into immediately instead of paying the big claim. */
  backupBoat: BoatSpec | null;
  /** Optional rare scenario-specific funny consequence. */
  quirk: RareQuirk | null;
}

const STAMP: Record<FailKind, { stamp: string; tone: 'red' | 'amber' | 'blue'; flare: boolean }> = {
  sunk:     { stamp: 'MAYDAY \u00b7 VESSEL LOST',      tone: 'red',   flare: true },
  charge:   { stamp: 'ADRIFT \u00b7 DEAD BATTERY',     tone: 'amber', flare: true },
  aground:  { stamp: 'HARD AGROUND',                   tone: 'amber', flare: true },
  disabled: { stamp: 'MAYDAY \u00b7 PROPULSION LOST',  tone: 'amber', flare: true },
  incident: { stamp: 'COAST GUARD HOLD',               tone: 'red',   flare: false },
  police:   { stamp: 'HARBOR PATROL IMPOUND',          tone: 'blue',  flare: false },
  broke:    { stamp: 'REPOSSESSION NOTICE',            tone: 'red',   flare: false },
};

/** Deterministic [0, 1) hash from a float seed and index so rare quirks are reproducible in tests. */
function hash01(seed: number, idx: number): number {
  let h = (Math.floor(seed * 97) ^ Math.imul(idx + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Computes the insurance claim / bail fee scaling cleanly with vessel tier and career claim history.
 * Bigger/pricier boats (Solstice 41, Ironclad 38, Twinfin 44) carry higher career stakes than the starter Skipjack 30.
 */
export function computeClaimFee(
  kind: FailKind,
  spec: BoatSpec,
  baseExcess: number,
  policeFine: number,
  record: Readonly<IncidentRecord>,
  hard: number,
): { fee: number; surchargeMult: number; feeNote: string } {
  if (kind === 'broke') return { fee: 0, surchargeMult: 1, feeNote: 'Full career reset' };

  if (kind === 'police') {
    const repeat = 1 + 0.15 * Math.min(4, record.impounds);
    const fee = Math.round((policeFine * 2 + Math.round(BOAT_PRICES[spec.id] * 0.04)) * repeat * hard / 5) * 5;
    return {
      fee: Math.max(80, fee),
      surchargeMult: repeat,
      feeNote: record.impounds > 0 ? `Impound bail (+${Math.round((repeat - 1) * 100)}% repeat record)` : 'Impound bail & tow',
    };
  }

  // Vessel tier floor: starter Skipjack stays forgiving, big commercial hulls carry higher insurance deductibles
  const vesselFloor = Math.round(65 + BOAT_PRICES[spec.id] * 0.085);
  const surchargeMult = 1 + 0.2 * Math.min(5, record.claims);
  const severity = kind === 'sunk' || kind === 'incident' ? 1.25 : 1.0;
  const raw = Math.max(baseExcess, vesselFloor) * severity * surchargeMult * hard;
  const fee = Math.round(raw / 5) * 5;
  const feeNote = record.claims > 0
    ? `Insurance deductible (+${Math.round((surchargeMult - 1) * 100)}% claim surcharge)`
    : `${spec.name} insurance deductible`;
  return { fee, surchargeMult, feeNote };
}

/** Picks a matching rare funny consequence deterministically for the current failure context, or null. */
export function pickRareQuirk(ctx: IncidentContext): RareQuirk | null {
  const hits = RARE_INCIDENTS.filter((q) => q.match(ctx));
  for (let i = 0; i < hits.length; i++) {
    if (hash01(ctx.rollSeed, i + hits[i].id.length) < hits[i].chance) return hits[i];
  }
  return null;
}

/** Picks the best alternative owned vessel for backup recovery (prefers cheapest/starter fallback so player always has a ride). */
export function pickBackupBoat(active: BoatId, owned: readonly BoatId[]): BoatSpec | null {
  const others = owned.filter((id) => id !== active);
  if (!others.length) return null;
  others.sort((a, b) => BOAT_PRICES[a] - BOAT_PRICES[b]);
  const pick = others[0];
  return BOATS.some((b) => b.id === pick) ? boatById(pick) : null;
}

/** Builds the complete cinematic Game Over dossier for `#over`. */
export function buildIncidentDossier(ctx: IncidentContext): IncidentDossier {
  const meta = STAMP[ctx.failure.kind];
  const { fee, surchargeMult, feeNote } = computeClaimFee(
    ctx.failure.kind,
    ctx.spec,
    ctx.baseExcess,
    ctx.policeFine,
    ctx.record,
    ctx.hard,
  );
  const backupBoat = ctx.failure.kind === 'broke' ? null : pickBackupBoat(ctx.spec.id, ctx.ownedBoats);
  const quirk = pickRareQuirk(ctx);
  return {
    stamp: meta.stamp,
    tone: meta.tone,
    fireFlare: meta.flare,
    claimFee: fee,
    surchargeMult,
    feeNote,
    backupBoat,
    quirk,
  };
}
