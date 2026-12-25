// Cinematic Game Over dossiers, career-scaled stakes (vessel value + repeat-claim surcharges),
// backup-vessel recovery options, and rare scenario-specific funny consequences.
// Pure module (no DOM).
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
  /** Rare consequences already shown, so the others get their turn first. */
  seen?: ReadonlySet<string>;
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
    match: (c) => c.record.claims >= 2 && c.failure.kind !== 'broke' && c.failure.kind !== 'incident',
    chance: 0.55,
  },
  {
    id: 'foghorn-answer',
    badge: 'CALL AND RESPONSE',
    note: 'You sounded five blasts for help. The fog horn answered, then a second one, and now it\u2019s a whole conversation and nobody is coming.',
    match: (c) => c.placeId === 'foghorn' && (c.failure.kind === 'charge' || c.failure.kind === 'disabled' || c.failure.kind === 'aground'),
    chance: 0.6,
  },
  {
    id: 'foghorn-hidden',
    badge: 'SEEN BY NOBODY',
    note: 'The fog rolled in and covered the whole thing. Officially, it didn\u2019t happen. Unofficially, there is an invoice.',
    match: (c) => c.placeId === 'foghorn' && (c.failure.kind === 'sunk' || c.failure.kind === 'aground'),
    chance: 0.6,
  },
  {
    id: 'foghorn-lecture',
    badge: 'COMMUNITY POLICING',
    note: 'The officer let you off the lecture, then remembered it was a long way back to the pier and gave you all of it.',
    match: (c) => c.placeId === 'foghorn' && (c.failure.kind === 'police'),
    chance: 0.55,
  },
  {
    id: 'flamingo-neighbors',
    badge: 'LOCAL WILDLIFE',
    note: 'Forty flamingos watched you run onto the sandbar. They have been standing on one leg ever since, and you feel it\u2019s about you.',
    match: (c) => c.placeId === 'flamingo' && (c.failure.kind === 'aground'),
    chance: 0.65,
  },
  {
    id: 'flamingo-reef',
    badge: 'ARTIFICIAL REEF',
    note: 'A dive shop already lists the wreck as a beginner site. Two stars. \u201cSmelled of sock.\u201d',
    match: (c) => c.placeId === 'flamingo' && (c.failure.kind === 'sunk'),
    chance: 0.65,
  },
  {
    id: 'flamingo-bridge',
    badge: 'BRIDGE IS UP',
    note: 'The drawbridge opened for you out of pity. You couldn\u2019t move. Eleven cars now know your boat\u2019s name.',
    match: (c) => c.placeId === 'flamingo' && (c.failure.kind === 'charge' || c.failure.kind === 'disabled'),
    chance: 0.6,
  },
  {
    id: 'leaks-name',
    badge: 'IT WAS ON THE SIGN',
    note: 'The lakes are called the Great Leaks. The insurer has underlined the last word, twice.',
    match: (c) => c.placeId === 'great-leaks' && (c.failure.kind === 'sunk'),
    chance: 0.7,
  },
  {
    id: 'leaks-ore',
    badge: 'RIGHT OF WEIGHT',
    note: 'An ore boat the length of a street asked you to move. You explained about the battery. It explained about stopping distances.',
    match: (c) => c.placeId === 'great-leaks' && (c.failure.kind === 'charge' || c.failure.kind === 'disabled'),
    chance: 0.6,
  },
  {
    id: 'leaks-polite',
    badge: 'VERY SORRY',
    note: 'The patrol officer apologized for stopping you. You apologized for speeding. It took forty minutes to find out who was under arrest.',
    match: (c) => c.placeId === 'great-leaks' && (c.failure.kind === 'police'),
    chance: 0.6,
  },
  {
    id: 'leaks-rock',
    badge: 'NEW ISLAND',
    note: 'You\u2019ve been stuck here so long that somebody rowed over to ask about renting a cabin.',
    match: (c) => c.placeId === 'great-leaks' && (c.failure.kind === 'aground'),
    chance: 0.55,
  },
  {
    id: 'empire-parking',
    badge: 'ALTERNATE SIDE',
    note: 'You sank in a no-standing zone. The ticket was laminated, so they had clearly planned for this.',
    match: (c) => c.placeId === 'empire-harbor' && (c.failure.kind === 'sunk' || c.failure.kind === 'aground'),
    chance: 0.65,
  },
  {
    id: 'empire-tour',
    badge: 'ON YOUR LEFT',
    note: 'A sightseeing boat pulled alongside and the guide added you to the script, between the statue and the bridge.',
    match: (c) => c.placeId === 'empire-harbor' && (c.failure.kind === 'police' || c.failure.kind === 'aground'),
    chance: 0.5,
  },
  {
    id: 'empire-pizza',
    badge: '30 MINUTES OR LESS',
    note: 'The Coast Guard took fifty minutes. The pizza took twenty. Neither would take the boat.',
    match: (c) => c.placeId === 'empire-harbor' && (c.failure.kind === 'charge' || c.failure.kind === 'disabled' || c.failure.kind === 'sunk') && c.daylight < 0.25,
    chance: 0.6,
  },
  {
    id: 'catamaran-half',
    badge: 'TWO HULLS',
    note: 'The salesman said two hulls meant twice the safety. The adjuster says it means twice the paperwork.',
    match: (c) => c.spec.id === 'catamaran' && (c.failure.kind === 'sunk' || c.failure.kind === 'aground'),
    chance: 0.6,
  },
  {
    id: 'launch-irony',
    badge: 'BUSMAN\u2019S HOLIDAY',
    note: 'The Ironclad 38 is the boat that people call when this happens. You rang your own number and it was engaged.',
    match: (c) => c.spec.id === 'launch' && c.failure.kind !== 'police' && c.failure.kind !== 'broke' && c.failure.kind !== 'incident',
    chance: 0.65,
  },
  {
    id: 'yacht-handsfree',
    badge: 'HANDS FREE',
    note: 'The brochure says the Solstice 41 thinks for itself. At the hearing, it blamed you.',
    match: (c) => c.spec.id === 'yacht' && (c.failure.kind === 'sunk' || c.failure.kind === 'aground' || c.failure.kind === 'police'),
    chance: 0.45,
  },
  {
    id: 'night-shoal',
    badge: 'DARK AND STILL',
    note: 'You found the shoal in the dark, by hand. The chart people have sent a thank-you card and a small bill for the shoal.',
    match: (c) => c.failure.kind === 'aground' && c.daylight < 0.2,
    chance: 0.6,
  },
  {
    id: 'far-from-anywhere',
    badge: 'OPEN WATER',
    note: 'The nearest dock is so far away that the tow driver asked what time zone you were in.',
    match: (c) => (c.failure.kind === 'charge' || c.failure.kind === 'disabled') && c.nearestDockDist > 2500,
    chance: 0.7,
  },
  {
    id: 'rider-meter',
    badge: 'METER RUNNING',
    note: 'Your passenger wants to know if being adrift counts as waiting time. Schlooper has ruled that it does, for them.',
    match: (c) => c.hadPassenger && c.failure.kind === 'charge',
    chance: 0.65,
  },
  {
    id: 'rider-witness',
    badge: 'HELPFUL WITNESS',
    note: 'Asked how fast you were going, your passenger said \u201cwheee\u201d. It has been entered into evidence.',
    match: (c) => c.hadPassenger && c.failure.kind === 'police',
    chance: 0.7,
  },
  {
    id: 'patrol-regular',
    badge: 'THE USUAL',
    note: 'They have your mugshot on file, so this time they just asked if anything had changed. You showed them the new stripe.',
    match: (c) => c.failure.kind === 'police' && c.record.impounds >= 2,
    chance: 0.7,
  },
  {
    id: 'tow-loyalty',
    badge: 'LOYALTY CARD',
    note: 'Sea-Tow stamped your card. One more and the tenth is still full price, but they wave.',
    match: (c) => (c.failure.kind === 'charge' || c.failure.kind === 'aground' || c.failure.kind === 'disabled') && c.record.tows >= 2,
    chance: 0.6,
  },
  {
    id: 'salesman-testdrive',
    badge: 'PRE-LOVED',
    note: 'The salesman is already showing somebody round your boat. \u201cOne careful owner,\u201d he says, and then he sees you, and says \u201cone owner.\u201d',
    match: (c) => c.failure.kind === 'broke',
    chance: 0.6,
  },
  {
    id: 'salesman-tears',
    badge: 'STANDARD PROCEDURE',
    note: 'The salesman shed a single tear. It was itemized.',
    match: (c) => c.failure.kind === 'broke',
    chance: 0.6,
  },
  {
    id: 'salesman-cupholder',
    badge: 'FINAL OFFER',
    note: 'The salesman took the boat, the keys and the cup holders, then offered you very good terms on a cup.',
    match: (c) => c.failure.kind === 'broke',
    chance: 0.6,
  },
  {
    id: 'salesman-local',
    badge: 'REGIONAL MANAGER',
    note: 'The salesman drove all the way out to the Great Leaks to repossess it himself. He got seasick on the pier and you held his clipboard.',
    match: (c) => c.placeId === 'great-leaks' && (c.failure.kind === 'broke'),
    chance: 0.75,
  },
];

/** One line on the radio: who is speaking, and what they say. */
export interface RadioLine { who: string; text: string }
const COAST: Record<string, string> = { foghorn: 'Coast Guard Foghorn', flamingo: 'Coast Guard Flamingo', 'great-leaks': 'Coast Guard Leaks', 'empire-harbor': 'Coast Guard Empire' };
type Call = (c: IncidentContext, near: string) => readonly (readonly ['guard' | 'you', string])[];
/** What was said on channel 16. Hitting somebody is no joke, so that call is a plain one. */
const CALLS: Record<Exclude<FailKind, 'broke'>, readonly Call[]> = {
  sunk: [
    (c, near) => [['you', `Mayday. ${c.spec.name}, ${near}, and also under it.`], ['guard', 'Copy. Is everyone out of the water?'], ['you', 'Everyone except the boat.']],
    () => [['guard', 'Vessel in distress, how much water have you taken on?'], ['you', 'All of it.'], ['guard', 'Copy all of it. Help is on the way.']],
  ],
  charge: [
    (_, near) => [['you', `I\u2019m out of battery ${near}.`], ['guard', 'Have you tried turning it off and on again?'], ['you', 'I\u2019ve done the first part.']],
    () => [['guard', 'What\u2019s your heading, skipper?'], ['you', 'Whatever the current likes.'], ['guard', 'Copy. Tell it hello.']],
  ],
  aground: [
    (_, near) => [['guard', `Station has you ${near}. Your speed reads zero.`], ['you', 'Correct.'], ['guard', 'Your depth also reads zero.'], ['you', 'Those are related.']],
    () => [['you', 'I think I\u2019ve found land.'], ['guard', 'It\u2019s on the chart, skipper.'], ['you', 'So am I, now.']],
  ],
  disabled: [
    (_, near) => [['you', `No drive, ${near}. She turns the key and nothing.`], ['guard', 'Who does?'], ['you', 'The boat. She\u2019s self-driving.']],
    () => [['guard', 'Describe the noise it made.'], ['you', 'Expensive.'], ['guard', 'Copy expensive.']],
  ],
  incident: [() => [['guard', 'All vessels, hold position. A person has been struck.'], ['you', 'Standing by. Engines off.'], ['guard', 'They\u2019re out of the water and talking. Stay where you are.']]],
  police: [
    () => [['guard', 'Vessel at speed, switch to channel 16.'], ['you', 'Is this about the speed?'], ['guard', 'It\u2019s in the name of the call, skipper.']],
    (c) => [['guard', `${c.spec.name}, heave to.`], ['you', 'She does that by herself.'], ['guard', 'Then have her do it now.']],
  ],
};
/** The radio exchange for this failure. Nobody radios about money, so there is none for going broke. */
export function radioFor(ctx: IncidentContext): RadioLine[] {
  if (ctx.failure.kind === 'broke') return []; const l = CALLS[ctx.failure.kind], near = ctx.nearestDockName ? (ctx.nearestDockDist < 600 ? `just off ${ctx.nearestDockName}` : `a long way from ${ctx.nearestDockName}`) : 'somewhere wet';
  return l[Math.floor(hash01(ctx.rollSeed, 71) * l.length)](ctx, near).map(([who, text]) => ({ who: who === 'you' ? 'You' : ctx.failure.kind === 'police' ? 'Harbor Patrol' : COAST[ctx.placeId] ?? 'Coast Guard', text }));
}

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
  /** What was said on the radio, if anything. */
  radio: RadioLine[];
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
  // Ones not seen yet go first, and it starts somewhere different each time, or the first few in the list would hide the rest.
  const all = RARE_INCIDENTS.filter((q) => q.match(ctx)), fresh = all.filter((q) => !ctx.seen?.has(q.id)), pool = fresh.length ? fresh : all, from = Math.floor(hash01(ctx.rollSeed, 53) * pool.length);
  const hits = [...pool.slice(from), ...pool.slice(0, from)];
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
    radio: radioFor(ctx),
  };
}
