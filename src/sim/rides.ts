// Schlooper, the ride app: people waiting at the docks who will pay to be somewhere else. Most trips are shared: several people and groups get on
// together, each is dropped at a dock of their own, and each pays on the way off.
import type { Sim } from './sim.ts';
import type { Place, World } from './world.ts';
import { stations } from './stations.ts';
import { readLook, stranger, type Look } from './look.ts';
import { KN, PROFILES, paceLimit, type ProfileName } from './autopilot.ts';
import { skyKn } from './weather.ts';
import { crippled } from './damage.ts';
import type { Deckster, Errand } from './deckster.ts';
import type { EggRun, LocationEggs } from './eggs.ts';
import { unmanned, type GigRun, type Gigs } from './gigs.ts';
import { boarding, joining, type GreetCue, type Text } from './texts.ts';
import { KEPT, grace, readReviews, reasons, speedTip, tipFor, waitCost, words, type Fault, type Review, type Trip } from './reviews.ts';

/** `offer`: waiting for an answer. `pickup`: on the way to them. `board` and `leave`: stepping on and off. `ride`: under way. */
export type Leg = 'offer' | 'pickup' | 'board' | 'ride' | 'leave';
/** Somebody on their own, or a group, who pay together and get off together. */
export interface Party extends Trip { name: string; people: Look[]; /** Where they are waiting, or were. */ from: Place; to: Place; nmi: number; /** What they pay, before any tip. */ fare: number; /** They have got on. */ on: boolean; /** They have got off. */ out: boolean }
export interface Ride { /** Where people are getting on, or last did. */ from: Place; /** The next stop. */ to: Place; /** Every stop still to come, that one first, in the order that makes the shortest trip. */ way: Place[]; /** In the order they are dropped off. */ parties: Party[]; /** How far away they were waiting when they asked. */ away: number; busy: number; leg: Leg; /** Seconds in this leg. */ t: number; clock: number; /** The boat was driving itself when the leg began, so it carries on by itself. */ drive: boolean; /** Set when they get off without paying. */ void: boolean; /** How many times somebody has joined along the way. */ joins: number; /** Set when they want more than a lift from dock to dock. */ odd?: Errand; /** Set for a location-exclusive special passenger. */ egg?: EggRun; /** Work of another kind: a charter, a parcel, a cruise or a tow. */ gig?: GigRun; /** What to do just now, in place of the next stop. */ say?: string }
/** Somebody at another dock who asks to be picked up while the boat is out with others aboard. */
export interface Call { party: Party; /** Metres to where they are waiting when they asked, and what picking them up adds to the trip. */ away: number; extra: number; t: number }
export interface Receipt { name: string; to: string; fare: number; tip: number; /** How much of the tip was for speed. */ fast: number; stars: number; said: string; /** What decided the stars, in a few words. */ why: string }
/** The parties still to be delivered, how many people that is, what they will pay, and the docks they want in turn. */
export const waiting = (r: Ride) => r.parties.filter((p) => !p.out), heads = (l: Party[]) => l.reduce((n, p) => n + p.people.length, 0), worth = (l: Party[]) => l.reduce((n, p) => n + p.fare, 0);
/** Names in a row: Ada, Ben and Cleo. */
export const listed = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
/** Seconds an offer stands, seats for passengers, and what sharing the boat takes off a fare. */
export const OFFER = 30, CREW = 6, SHARED = 0.85;
/** How often somebody is waiting to join at a stop, and how many times that can happen on one trip. */
const JOIN = 0.65, JOINS = 2;
/** What the battery should have left over on reaching the next stop. */
const SPARE = 0.08;
/** The furthest out of the way anybody asks the boat to come, in metres. The way there is on their fare. */
const DETOUR = 5500;
/** The first few rides are short hops, and the range opens up as you go. In metres, as the gull flies. */
export const reachOf = (count: number) => (count < 3 ? 2800 : count < 6 ? 5200 : Infinity);
const NMI = 1852, NAMES = (
  'Ada Aiden Alba Amara Amir Ana Andre Anika Ari Astrid ' +
  'Bea Ben Bodhi Bria Bruno ' +
  'Caleb Callum Camila Cara Celia Chidi Chloe Clara Cleo Cole Cora ' +
  'Dalia Dante Dario Dev Diego Dina Dylan ' +
  'Eden Eli Elena Ellis Emil Enzo Esme Eva Ezra ' +
  'Farah Felix Finn Fiona Flora Freya ' +
  'Gabe Gael Gemma Gia Grace Gus ' +
  'Hana Hank Hazel Heidi Hugo ' +
  'Ian Idris Imani Ines Iris Isaac Isla Ivan ' +
  'Jada Jaime Jaya Joel Jonah Jordi Josie Jude Jules June ' +
  'Kai Kamila Kara Kaya Keiko Kenji Kian Kira Kit Kofi ' +
  'Laila Lana Lara Leo Leon Liam Lila Lin Luca Lucia Luis Lydia ' +
  'Mabel Mae Malik Mara Marco Maren Mateo Maya Mei Micah Mila Miles Mina Mira Moira Mona ' +
  'Nadia Naomi Nate Niamh Nico Nina Noah Noemi Noor Nora ' +
  'Olive Omar Opal Orla Oscar Otis Owen ' +
  'Paloma Paolo Pearl Pedro Penny Petra Pippa Priya ' +
  'Quinn ' +
  'Rafi Raina Rami Ravi Raya Remi Ren Rhea Rio Robin Roman Rory Rosa Rowan Ruby ' +
  'Sadie Sage Salma Sam Sami Sana Sara Sasha Sean Selma Seth Shea Sofia Sonia Soren Stella Sylvie ' +
  'Talia Tariq Tate Tayo Tess Theo Tia Tobi Tomas Tori ' +
  'Uma ' +
  'Val Vera Vik Viola ' +
  'Wade Wes Willa Wren ' +
  'Yael Yara Yasmin Yuki Yuri ' +
  'Zaid Zara Zane Zeke Zia Zora Zuri'
).split(' ');
/** Longer trips and bigger parties pay more, and so does a busy spell. Going a long way to fetch them is paid at about what it costs. */
export const fareFor = (nmi: number, people: number, busy = 1, away = 0) => Math.round((12 + 7 * people + nmi * (9 + 3.3 * people)) * busy + away * 5);
export const partyName = (r: Pick<Party, 'name' | 'people'>) => { const n = r.people.length - 1; return n > 0 ? `${r.name} and ${n} other${n > 1 ? 's' : ''}` : r.name; };
/** Seconds it takes a party to step on or off. */
export const stepping = (n: number) => 7 + n * 1.6;
const CHAT = [
  'So nobody is driving?',
  'Is that a sock?',
  'Does it always talk about kilowatt hours?',
  'My cousin gets seasick just looking at boats.',
  'How much was this boat?',
  'Do you take cards?',
  'I had a dream about an artifact once.',
  'I told my boss I\u2019m on a train.',
  'Is the wheel meant to turn like that?',
  'What happens if I press this? Never mind.',
  'Do boats have a horn? Can we use it?',
  'It\u2019s weird how quiet an electric motor is.',
  'No exhaust fumes at all. My nose thanks you.',
  'I\u2019m never sitting in bridge traffic again.',
  'That gull has been pacing us for three minutes.',
  'Wait, is the captain really a knit sock? Respect.',
  'Do you ever get sea spray in the yarn?',
  'How do you even wash a sock captain? Gentle cycle?',
  'Does the autopilot ever get bored?',
  'Wild watching a boat steer itself through harbor traffic.',
  'So you just sit there and let it drive itself? Living the dream.',
  'Is port left or right? I forget every single time.',
  'I could get used to commuting like this.',
  'How many miles do you get on a full charge?',
  'My aunt swears there\u2019s treasure out here somewhere.',
  'Everybody on the pier looked jealous when we shoved off.',
  'Do you name your buoys, or is that just me?',
  'Honestly, best seat in town.',
  'I\u2019m pretending this is my yacht for the next ten minutes.',
  'The breeze out here fixes ninety percent of my problems.',
  'Do the harbor patrol guys ever wave back?',
  'Careful, that seagull looks like it wants my sandwich.',
  'I should buy a boat. Wait—never mind, I saw the dock fees.',
  'How long did it take you to learn all these channels?',
  'Love the sound of water on the hull without engine roar.',
  'My phone thinks I\u2019m swimming at twenty miles an hour.',
  'If my coworker asks, I\u2019m stuck on the bus.',
  'There\u2019s something strangely calming about watching the wake.',
  'Wait, is there a cup holder on this side? Found it.',
  'You get a lot of weird Schlooper requests out here?',
  'Someone at the diner told me about a lost artifact.',
  'This beats the commuter ferry by a nautical mile.',
  'How fast does this thing go if nobody\u2019s looking?',
  'Does a sock need a life jacket, or do you just float?',
  'Hands-free boating still feels like a sci-fi movie.',
  'Every time I ride one of these, I forget where I parked my car.',
];
export const CHAT_BAY = [
  'Can we wave at the sea lions?',
  'Nothing smells like home quite like salt air and pines.',
  'You can hear that foghorn from my kitchen.',
  'The water in the bay looks extra deep today.',
  'I love how the hills wrap right around the harbor.',
];
export const CHAT_FLAMINGO = [
  'Look at that pelican—zero respect for right of way.',
  'Palms on the shore, breeze on the water. Not bad at all.',
  'You can practically see the bottom over those flats.',
  'I swear the water here is a different shade of blue every hour.',
  'Still haven\u2019t spotted an actual flamingo, just saying.',
];
export const CHAT_LEAKS = [
  'Zero salt spray out here—my sunglasses are actually staying clean.',
  'Look at the size of that ore boat! You could park a town on that deck.',
  'Freshwater breeze and pine islands. Beats any highway.',
  'Five lakes in one chain and I still forget which strait this is.',
  'Love how clear the lake water gets around the granite shoals.',
  'Do the lakers ever honk back if you wave at the pilothouse?',
];
export const CHAT_EMPIRE = [
  'Twin rivers, giant skyline, and we\u2019re gliding right past gridlock.',
  'Best view of the bridges is always from down here on the water.',
  'Harbor traffic is wild today—ferries, tugs, and water taxis everywhere.',
  'I swear I can smell hot pizza drifting off the waterfront.',
  'Every bridge span out here looks straight out of a postcard.',
  'Skipping two subway transfers and a bridge toll. Worth every penny.',
];
export const CHAT_RUNABOUT = [
  'This Skipjack turns on a dime—feels like a sports car on water.',
  'Love the open deck on a Skipjack 30. Proper breeze in your hair.',
  'Zippy little runabout! We practically skim right over the shallows.',
  'Low profile, fast getaway—best commuter hull in the marina.',
];
export const CHAT_CATAMARAN = [
  'Twin hulls really smooth out the chop—my coffee didn\u2019t even ripple.',
  'So much deck space on this Twinfin 44. Feels like a floating lounge.',
  'Wide stance, zero roll. Catamarans spoil you for ordinary boats.',
  'Plenty of room for the whole pier on this twin-hull beauty.',
];
export const CHAT_LAUNCH = [
  'This Ironclad feels built to shrug off a gale and a half.',
  'Cozy pilothouse on an Ironclad 38—I could ride out a squall in here.',
  'Steady, heavy, and quiet. Feels like a miniature tugboat.',
  'Built like a tank and still runs electric. Love this launch.',
];
const CHAT_RAIN = [
  'Good thing this deck drains well.',
  'Rain on the water actually looks pretty cool from in here.',
  'Glad I didn\u2019t try walking along the seawall in this.',
  'Nothing wakes you up like coastal rain.',
  'Does the battery mind getting wet? Asking for my nerves.',
  'My jacket was definitely only water-resistant in theory.',
];
const CHAT_FOG = [
  'Can you actually see anything in this fog?',
  'Feels like we\u2019re sailing straight into a mystery novel.',
  'Glad the radar knows where the piers are.',
  'This fog is thick enough to spread on toast.',
  'Spooky out here. Love it, mostly.',
  'If a ghost ship appears, I\u2019m still tipping five stars.',
];
const CHAT_CHOP = [
  'Whoa—felt that wake in my teeth!',
  'Bit choppy out here today, huh?',
  'Holding onto my drink with both hands now.',
  'Love a lively sea. My stomach disagrees.',
  'That wave had some attitude.',
  'Good thing I skipped the big soup for lunch.',
];
const CHAT_FAIR = [
  'Water\u2019s like glass out here today.',
  'Couldn\u2019t have ordered better weather for a crossing.',
  'Clear skies all the way to the horizon.',
  'Days like this make me want to move onto a houseboat.',
  'Not a cloud to worry about. Smooth sailing.',
];
const CHAT_NIGHT = [
  'The harbor lights look unreal reflected on the water.',
  'Night crossings are so peaceful.',
  'Hard to tell where the water ends and the sky starts.',
  'Love how all the channel markers blink in rhythm.',
  'Feels like we have the whole coast to ourselves tonight.',
  'Hope the cameras have night vision!',
];
const CHAT_DUSK = [
  'Look at that sky. Worth the fare by itself.',
  'Sunset hits different from the middle of the channel.',
  'Wait, let me grab a photo before the light goes.',
  'Golden water, gentle wake—doesn\u2019t get better than this.',
  'The shoreline glows at this hour.',
  'Best time of day to be out on the water.',
];
const CHAT_WHALE = [
  'Wait—was that a whale?! Look off the side!',
  'A whale! Best Schlooper trip of my entire life.',
  'Give the big guy plenty of room! So cool.',
  'Did everyone else see that spout?!',
  'Tell me you got a look at that whale.',
];
const CHAT_FERRY = [
  'Whoa, that ferry looks huge up close.',
  'Ha! Wave at the folks stuck on the big ferry.',
  'Watch out for the ferry wake—those things roll.',
  'Glad we\u2019re on the nimble boat and not that floating parking lot.',
  'Ferry\u2019s right on schedule. We\u2019re still going to beat it.',
];
const CHAT_SAIL = [
  'Nice sailboat. Looks relaxing until you have to tack.',
  'Every time I see a sailboat, I pretend I know what a jib is.',
  'That crew looks like they\u2019re having a great time.',
  'Good breeze for the sailboats out there.',
  'Always yield to wind power, right?',
];
const CHAT_BRIDGE = [
  'Ooh, drawbridge! I always feel bad for the cars waiting.',
  'Love watching a bridge go up just for us.',
  'Every driver up there is glaring down at us right now.',
  'Taking our sweet time under the span, huh?',
  'Worth the wait just to see the traffic stop.',
];
const CHAT_BUMP = [
  'So... was that supposed to happen?',
  'Everything still watertight down there?',
  'I\u2019m going to hold the rail for the rest of this one.',
  'Tell me the hull is thicker than that sounded.',
  'My coffee just learned how to fly.',
];
const CHAT_TICKET = [
  'Well, that\u2019s a story for dinner tonight.',
  'Do I have to testify, or can I just go home?',
  'Never been pulled over on water before. Bucket list item?',
  'Maybe we take it easy past the next buoy.',
  'Pretty sure the officer took my picture too.',
];
const CHAT_LATE = [
  'Not to rush you, but my meeting started four minutes ago.',
  'We\u2019re taking the scenic route today, huh?',
  'Is there a faster gear on this thing?',
  'My calendar is giving me very judgmental pings.',
  'No pressure, just quietly watching the clock.',
];
const CHAT_FAST = [
  'Whoa, this boat can really move!',
  'Now this is what I call express service.',
  'Hope my hat stays on at this speed!',
  'We\u2019re flying! Might actually arrive early for once.',
  'Love the breeze when she opens up.',
  'Keep an eye out for the patrol at this clip.',
];
const CHAT_JOINED = [
  'Nice full boat! Feels like a mini harbor tour.',
  'More the merrier—I love a lively deck.',
  'Look at us, saving energy and sharing the wake.',
  'Always fun meeting folks from the next pier over.',
  'Feels like a tiny floating bus, in the best way.',
];
const CHAT_MANUAL = [
  'Nice to see a captain actually steering by hand.',
  'You handle this hull like a pro.',
  'Smooth line through that turn—steady hands!',
  'Nothing beats real helm work.',
  'Love that you\u2019re taking the helm yourself.',
  'You\u2019ve got a great feel for the water.',
];

interface Spot { x: number; y: number }
const gap = (p: Spot, q: Spot) => Math.hypot(p.x - q.x, p.y - q.y), bySize = (k: number) => (k < 0.46 ? 1 : k < 0.76 ? 2 : k < 0.91 ? 3 : 4);
/** The longest trip on offer, in metres, for somebody with this many behind them. */
const longest = (count: number) => (count < 3 ? 7500 : count < 6 ? 10_500 : 16_000);
/** The shortest way round for these parties from a starting point, picking up whoever is not aboard before dropping them: its length, its stops, and how far along it each party gets off. */
export function plan(start: Spot, l: readonly Party[]): { m: number; way: Place[]; off: Map<Party, number> } {
  let best: { m: number; way: Place[]; off: Map<Party, number> } = { m: Infinity, way: [], off: new Map() };
  const go = (at: Spot, left: { p: Party; on: boolean }[], m: number, way: Place[], off: [Party, number][]) => {
    if (m >= best.m) return; if (!left.length) { best = { m, way, off: new Map(off) }; return; }
    for (const s of new Set(left.map((q) => (q.on ? q.p.to : q.p.from)))) { const n = m + gap(at, s), done = left.filter((q) => q.on && q.p.to === s); go(s, left.filter((q) => !done.includes(q)).map((q) => (q.on || q.p.from !== s ? q : { p: q.p, on: true })), n, [...way, s], [...off, ...done.map((q): [Party, number] => [q.p, n])]); }
  };
  go(start, l.map((p) => ({ p, on: p.on || gap(p.from, start) < 600 })), 0, [], []); return best;
}
/** Seconds the app says it will take to cover so many metres and tie up at so many stops, at the pace the player has set. Never quicker than Standard, so anybody in a hurry gets there early. */
export const est = (sim: Sim, m: number, stops: number) => (m * 1.12) / (Math.min(PROFILES.Standard.kn, Math.max(9, sim.ap.cruiseKn)) * PACE) + STOP * stops, PACE = 0.43, STOP = 120;
type Pace = { as: ProfileName; kn: number };
/** Somebody who has only just asked. */
const TUGGED = ['Is the boat pulling our boat also a taxi?', 'I have never been towed on water before. One star for the tow, five for the view.', 'Do we tip the tug or do you?', 'So this is the scenic route.'];
const fresh = (): Trip => ({ eta: STOP, wait: 0, at: 0, due: 0, held: 0, lost: {}, stars: 5 });

export class Rides {
  /** Somebody with plans of their own, who may ask instead of the usual people. */ guest: Deckster | null = null;
  /** Location-exclusive special passengers for non-Flamingo worlds. */ eggs: LocationEggs | null = null;
  /** Other work than lifts: charters, parcels, cruises and tows, and harbors having a busy spell. */ gigs: Gigs | null = null;
  on = false; ride: Ride | null = null; /** A request that has come in while others are aboard. */ call: Call | null = null; last: Receipt | null = null;
  /** Charging for the next stop, up to this much, or 0. */ topUp = 0; /** The stop the estimates already have a course for. */ private charted: Place | null = null; private quoted: Pace | null = null;
  /** Whether the skipper is a sock, for those who remark on it. */ sock = true;
  /** Passenger seats available on this boat. */ seats: number;
  /** Trips finished, dollars earned, and the average of the stars. */
  count = 0; total = 0; rating = 5; /** What people wrote, the newest first, how many have been carried, and all their tips. */ reviews: Review[] = []; people = 0; tips = 0; /** Seconds before anybody asks again. */ rest = 5; private ring = 25; private R: () => number; private hurt = 0; private hits = 0; private tickets = 0; private chats = 0; private told: string[] = []; private wrote: string[] = []; private greeted = 0; private off = 0; /** Requests turned down or left to lapse in a row. */ private snubs = 0; /** What people have texted, until the screen takes it. */ texts: Text[] = [];
  constructor(R: () => number = Math.random, seats = CREW) { this.R = R; this.seats = seats; }
  private pick<T>(a: readonly T[]) { return a[Math.min(a.length - 1, Math.floor(this.R() * a.length))]; }
  /** Something somebody might say here and now: not about a sock who isn't one, or a boat that drives itself when it didn't. */
  private remark(a: readonly string[], drive: boolean) { const ok = a.filter(this.apt(drive)), unseen = ok.filter((s) => !this.told.includes(s)); return this.pick(unseen.length ? unseen : ok); }
  private apt(drive: boolean) {
    return (s: string) =>
      (this.sock || !/\bsock\b|knit|laundry|yarn|wool/i.test(s)) &&
      (drive || !/driving|drive itself|drives itself|wheel|autopilot|self-driv|hands-free|by itself|steers? itself|no hands|nobody.*helm|nobody.*steer/i.test(s));
  }
  /** Picks a mid-ride remark, blending situational observations with general harbor banter. */
  private chatFor(sim: Sim, r: Ride): string {
    const w = sim.weather?.here, b = sim.boat, on = waiting(r).filter((p) => p.on), sit: string[] = [];
    if (on.some((p) => (p.lost.ticket ?? 0) > 0)) sit.push(...CHAT_TICKET);
    if (on.some((p) => (p.lost.bump ?? 0) > 0)) sit.push(...CHAT_BUMP);
    if (sim.bridges.list.some((br) => gap(br, b) < 380 && (br.state !== 'open' || sim.speedKn < 4))) sit.push(...CHAT_BRIDGE);
    if (sim.traffic.list.some((v) => v.kind === 'whale' && gap(v, b) < 900)) sit.push(...CHAT_WHALE);
    if (w && (w.rain > 0.3 || w.squall > 0.15)) sit.push(...CHAT_RAIN);
    else if (w && (w.fog > 0.3 || w.sight < 550)) sit.push(...CHAT_FOG);
    if (Math.abs(b.roll) > 0.12 || sim.env().sea > 1.15) sit.push(...CHAT_CHOP);
    if (sim.eyes.light < 0.35) sit.push(...CHAT_NIGHT);
    else if (sim.eyes.light < 0.78) sit.push(...CHAT_DUSK);
    if (sim.traffic.list.some((v) => v.kind === 'ferry' && gap(v, b) < 850)) sit.push(...CHAT_FERRY);
    if (sim.traffic.list.some((v) => v.kind === 'sailboat' && gap(v, b) < 650)) sit.push(...CHAT_SAIL);
    if (on.some((p) => r.clock > p.due)) sit.push(...CHAT_LATE);
    else if (sim.speedKn > 21 || sim.ap.profile === 'Hurry') sit.push(...CHAT_FAST);
    if (r.joins > 0) sit.push(...CHAT_JOINED);
    if (!r.drive) sit.push(...CHAT_MANUAL);
    if (w && w.rain < 0.05 && w.fog < 0.1 && w.cloud < 0.35) sit.push(...CHAT_FAIR);
    if (sim.world.meta.id === 'flamingo') sit.push(...CHAT_FLAMINGO);
    else if (sim.world.meta.id === 'foghorn') sit.push(...CHAT_BAY);
    else if (sim.world.meta.id === 'great-leaks') sit.push(...CHAT_LEAKS);
    else if (sim.world.meta.id === 'empire-harbor') sit.push(...CHAT_EMPIRE);
    if (sim.spec.id === 'runabout') sit.push(...CHAT_RUNABOUT);
    else if (sim.spec.id === 'catamaran') sit.push(...CHAT_CATAMARAN);
    else if (sim.spec.id === 'launch') sit.push(...CHAT_LAUNCH);
    const fits = this.apt(r.drive), unseen = sit.filter((s) => fits(s) && !this.told.includes(s));
    if (unseen.length && this.R() < 0.62) return this.pick(unseen);
    return this.remark(CHAT, r.drive);
  }
  /** Somebody is counting on the boat. */
  get busy() { const r = this.ride; return !!r && r.leg !== 'offer' && !r.void && waiting(r).length > 0; }
  get aboard() { return !!this.ride && (this.ride.leg === 'ride' || this.ride.leg === 'leave'); }

  /** Moves things along by `dt` seconds of the sim and `wall` seconds of the player's own time. Returns what has just happened. */
  step(sim: Sim, dt: number, wall = dt): 'offer' | 'call' | 'gone' | 'boarding' | 'aboard' | 'paid' | 'next' | 'joined' | 'left' | 'chat' | 'said' | 'dump' | 'bag' | 'bust' | 'taken' | null {
    this.gigs?.tick(sim, this, dt); this.gigs?.sync(sim, this.ride); const r = this.ride; if (sim.over) { if (this.aboard && !r!.void && r!.leg === 'ride') this.pan(r!, 'We never got there', 'The trip ended early. So did my good mood.'); this.clear(); return null; }
    if (!r) { if (!this.on) return null; this.rest -= wall; if (this.rest > 0 || (sim.ap.engaged && sim.ap.phase !== 'cruise') || sim.pulledOver || sim.tying || sim.ashore || crippled(sim.body)) return null; this.ride = this.guest?.find(sim, this) ?? this.eggs?.find(sim, this) ?? this.gigs?.find(sim, this) ?? this.find(sim); this.rest = this.ride ? (12 + this.R() * 14) * (1 + (5 - this.rating) * 0.3) : 6; return this.ride ? 'offer' : null; }
    if (r.leg === 'offer') { if (sim.ashore) { this.ride = null; this.rest = 10; return 'gone'; } /* nobody can be picked up from the street */ r.t += wall; if (r.t > OFFER || !this.on) { this.snub(); return 'gone'; } return null; }
    if (!sim.moored && (r.leg === 'board' || r.leg === 'leave') && waiting(r).some((p) => p.on)) { this.shut(r, r.from); this.to(r, 'ride'); return 'next'; } // cast off early, with some of them still aboard
    r.t += dt; if (waiting(r).some((p) => p.on)) r.clock += dt; if (!r.void) for (const p of waiting(r)) if (!p.on) p.wait += dt; this.chart(sim, r); this.allow(sim, r, dt); const m = sim.moored; if (!m) r.drive = sim.ap.engaged; // whoever brings her in decides who takes her out again
    const at = (p: Place) => !!m && Math.hypot(m.x - p.x, m.y - p.y) < 560;
    if (r.leg === 'pickup') { if (at(r.from)) { this.to(r, 'board'); this.greet(r, sim); return 'boarding'; } this.carryOn(sim, r, r.from); return null; }
    if (r.leg === 'board') {
      if (!m) { this.to(r, 'pickup'); return null; } const fresh = waiting(r).filter((p) => !p.on && p.from === r.from), join = waiting(r).some((p) => p.on); if (r.t < stepping(heads(fresh))) return null; for (const p of fresh) { p.on = true; p.due += (join ? r.clock : 0) - p.at; p.at = join ? r.clock : 0; this.dock(p, 'wait', waitCost(p)); } this.people += heads(fresh); this.route(r, m); if (join) { this.to(r, 'ride'); this.sail(sim, r.to); return 'next'; }
      this.to(r, 'ride'); r.clock = 0; this.mark(sim); this.chats = 0; this.sail(sim, r.to); return 'aboard';
    }
    if (r.leg === 'ride' && r.odd && !r.void && this.guest) return this.guest.step(sim, r, this, dt);
    if (r.leg === 'ride' && r.egg && !r.void && this.eggs) return this.eggs.step(sim, r, this, dt);
    if (r.leg === 'ride' && r.gig && r.gig.kind !== 'vip' && !r.void && this.gigs) return this.gigs.step(sim, r, this, dt);
    if (r.leg === 'ride') {
      if (m && this.topUp) for (const p of waiting(r)) if (p.on) p.held += dt; this.judge(sim, r, dt); const here = r.void ? [] : waiting(r).filter((p) => p.on && at(p.to)); if (here.length) return this.settle(sim, r, here); if (r.void && m) { this.off = heads(waiting(r)); for (const p of r.parties) p.out = true; this.to(r, 'leave'); const v = this.reviews[0]; if (v) this.text({ who: v.name, text: v.text, stars: v.stars }); return 'left'; }
      const pick = r.void ? [] : waiting(r).filter((p) => !p.on && at(p.from)); if (pick.length) { r.from = pick[0].from; this.to(r, 'board'); this.greet(r, sim); return 'joined'; }
      if (this.call) { this.call.t += wall; if (this.call.t > OFFER || m || r.void || !this.on || sim.ap.phase === 'dock' || sim.ap.phase === 'align') { this.call = null; return 'gone'; } }
      else if (this.on && !r.void && !m && (this.ring -= wall) <= 0) { this.ring = 20 + this.R() * 25; if ((!sim.ap.engaged || sim.ap.phase === 'cruise') && !sim.pulledOver && gap(sim.boat, r.to) > 700 && (this.call = this.hear(sim, r))) return 'call'; }
      if (!r.void) this.carryOn(sim, r, r.to); if (this.chats < 2 && !this.call && waiting(r).some((p) => p.on) && r.clock > (this.chats + 0.5) * r.parties[r.parties.length - 1].due * 0.36 && !m) { this.chats++; const who = this.pick(waiting(r).filter((p) => p.on)).name, text = this.chatFor(sim, r); this.told = [text, ...this.told].slice(0, 16); this.text({ who, text }); return 'chat'; } return null;
    }
    if (waiting(r).length) { if (r.t < stepping(this.off) && m) return null; if (waiting(r).some((p) => !p.on && p.from === r.from)) { this.to(r, 'board'); this.greet(r, sim); return 'joined'; } this.to(r, 'ride'); this.route(r, m ?? sim.boat); if (m) this.sail(sim, r.to); return 'next'; }
    if (r.t > stepping(this.off) + 5 || !m) { this.ride = null; this.rest = 8 + this.R() * 10; } return null;
  }
  /** Somebody has something to say. Only the last few are kept, in case nobody is taking them. */
  text(t: Text) { this.texts.push(t); if (this.texts.length > 8) this.texts.shift(); }
  /** One of those stepping on says hello. Whoever joins others along the way says where they are going. */
  private greet(r: Ride, sim: Sim) {
    const l = waiting(r).filter((p) => !p.on && p.from === r.from), p = l[0]; if (!p) return;
    const i = this.greeted++, w = sim.weather?.here, cue: GreetCue = { sock: this.sock, drive: r.drive, rain: !!w && (w.rain > 0.3 || w.squall > 0.15), fog: !!w && (w.fog > 0.3 || w.sight < 550), night: sim.eyes.light < 0.35, dusk: sim.eyes.light >= 0.35 && sim.eyes.light < 0.78 };
    this.text({ who: partyName(p), text: r.odd && this.guest ? this.guest.hello(r.odd) : r.egg && this.eggs ? this.eggs.hello(r.egg) : r.gig && this.gigs ? this.gigs.hello(r) : r.joins ? joining(p.people.length, p.to.n, i) : boarding(p.people.length, i, cue) });
  }

  /** Takes the job. Unless the player is steering, the boat sets off for them by itself. */
  accept(sim: Sim) {
    const r = this.ride, c = this.call; if (r && c) { this.call = null; this.ring = 45 + this.R() * 30; if (r.leg !== 'ride' || r.void) return; const was = r.to; this.delay(sim, r, sim.boat, c.party, 0.5); r.parties.push(c.party); r.joins++; this.route(r, sim.boat); c.party.eta = this.soon(sim, r, c.party.from); c.party.due = Math.max(STOP * 2, c.party.due - c.party.eta); if (r.to !== was || !sim.ap.goal) { r.drive = sim.ap.engaged; this.sail(sim, r.to); } return; }
    if (!r || r.leg !== 'offer') return; this.snubs = 0; r.drive = sim.selfDriving && (sim.ap.engaged || !!sim.moored || !!sim.anchor); if (r.gig?.kind === 'salvage') { this.to(r, 'ride'); r.clock = 0; r.parties[0].on = true; this.mark(sim); this.sail(sim, r.to); return; } this.to(r, 'pickup'); if (!(sim.moored && Math.hypot(sim.moored.x - r.from.x, sim.moored.y - r.from.y) < 560)) this.sail(sim, r.from);
  }
  /** Everywhere somebody is waiting to be picked up, for the map. `ask` marks a request that has no answer yet. */
  get pins(): { at: Place; ask: boolean; hot?: boolean }[] { const r = this.ride, hot = this.gigs?.surge; if (!r && hot) return [{ at: hot.at, ask: false, hot: true }]; if (!r || r.void) return []; const l = r.leg === 'offer' || r.leg === 'pickup' ? [{ at: r.from, ask: r.leg === 'offer' }] : [...new Set(waiting(r).filter((p) => !p.on).map((p) => p.from))].map((at) => ({ at, ask: false })); return this.call ? [...l, { at: this.call.party.from, ask: true }] : l; }
  /** Where the boat is wanted next, if she isn't heading there already. */
  astray(sim: Sim): Place | null {
    const r = this.ride, want = !r || r.void || r.odd?.stage === 'dump' || r.odd?.stage === 'bust' || r.egg?.stage === 'wait' || r.gig?.stage === 'wait' || r.gig?.stage === 'hook' ? [] : r.leg === 'pickup' ? [r.from] : r.leg === 'ride' ? r.way : [], g = sim.ap.goal, near = (q: { x: number; y: number } | null) => !!q && want.some((p) => Math.hypot(q.x - p.x, q.y - p.y) < 600);
    return !want.length || near(g) || near(sim.moored) || (sim.moored && r!.drive) ? null : want[0]; // any of their docks will do, in any order
  }
  /** Sets course for them again after going somewhere else, and lets the boat drive if it may. */
  back(sim: Sim) { const p = this.astray(sim), r = this.ride; if (!p || !r) return; r.drive = sim.selfDriving; this.sail(sim, p); }
  decline() { if (this.call) { this.call = null; this.ring = 60 + this.R() * 40; return; } if (this.ride?.leg === 'offer') this.snub(); }
  /** Asks less and less often while nobody is interested. */
  private snub() { this.ride = null; this.snubs = Math.min(6, this.snubs + 1); this.rest = (22 + this.R() * 14) * this.snubs; }
  /** Calls it off. Anyone aboard gets off at the next dock without paying. */
  cancel(sim: Sim) {
    const r = this.ride; if (!r || r.odd?.stage === 'bust') return; this.call = null; this.topUp = 0; if (!waiting(r).some((p) => p.on)) { if (r.leg !== 'leave') this.ride = null; this.rest = 15; return; }
    if (unmanned(r.gig)) { this.score(2); if (sim.ap.goal && !sim.moored && r.way.some((p) => p.n === sim.ap.goal!.name)) { const g = sim.nearestDock(); if (g) sim.setDestination(g); } this.ride = null; this.rest = 15; this.gigs?.sync(sim, null); return; } // nobody aboard to put ashore
    this.pan(r, 'You cancelled the ride', 'We were told \u201cchange of plan\u201d. It was not our plan.'); this.shut(r); r.void = true; if (r.leg !== 'ride') this.to(r, 'ride'); if (sim.ap.goal && !sim.moored && r.way.some((p) => p.n === sim.ap.goal!.name)) { const g = sim.nearestDock(); if (g) sim.setDestination(g); }
  }
  /** Towed in with people aboard or waiting. The tug's `slow` seconds count like any others, and whoever was busy out at sea has to go back and start again. `quiet`: moved to another dock without a tug, so nobody remarks on it. */
  towed(sim: Sim, slow: number, quiet = false) {
    const r = this.ride; this.call = null; if (!r || r.leg === 'offer') return; if (r.gig?.kind === 'salvage') { this.ride = null; this.rest = 15; this.gigs?.sync(sim, null); return; } // no use to anyone else adrift
    const on = waiting(r).filter((p) => p.on); r.t = 0; r.say = undefined; if (on.length) r.clock += slow; for (const p of waiting(r)) if (!p.on) p.wait += slow;
    if (r.odd?.stage === 'dump') Object.assign(r.odd, { stage: 'out', t: 0, said: 2 }); if (r.egg?.stage === 'wait') Object.assign(r.egg, { stage: 'out', t: 0, said: 2 });
    if (r.gig?.stage === 'wait') Object.assign(r.gig, { stage: 'anchor', t: 0 });
    if (!quiet && on.length && !r.void && !r.odd && !unmanned(r.gig)) this.text({ who: partyName(on[0]), text: TUGGED[Math.floor(this.R() * TUGGED.length)] });
  }
  /** Leaves behind anyone who has not got on yet, at one dock or everywhere. */
  private shut(r: Ride, at?: Place) { r.parties = r.parties.filter((p) => p.on || (at && p.from !== at)); this.route(r, r.from); }
  /** Works out the stops still to come, from here. */
  private route(r: Ride, from: Spot) { const { way } = plan(from, waiting(r)); if (!way.length) return; r.way = way; r.to = way[0]; const turn = (p: Party) => (p.out ? -1 : way.indexOf(p.to)); r.parties.sort((p, q) => turn(p) - turn(q)); }
  clear() { this.ride = this.call = null; this.texts = []; this.topUp = 0; this.charted = null; this.rest = 10; }
  /** A new game: nobody has heard of you. */
  reset() { this.clear(); this.snubs = 0; this.last = null; this.count = this.total = this.people = this.tips = 0; this.rating = 5; this.reviews = []; this.guest?.reset(); this.eggs?.reset(); this.gigs?.reset(); }

  /** The ride under way, written down so a reload does not leave anybody standing on a dock. */
  save(): string { const r = this.ride; return r && r.leg !== 'offer' ? JSON.stringify({ ...r, from: r.from.n, to: r.to.n, way: r.way.map((p) => p.n), parties: r.parties.map((p) => ({ ...p, from: p.from.n, to: p.to.n })) }) : ''; }
  /** Picks up what `save` wrote, if it makes sense on this map. */
  load(text: string | null, sim: Sim) {
    try {
      type Flat<T> = Omit<T, 'to' | 'from' | 'parties' | 'way'> & { to: string; from: string }; const j = JSON.parse(text || 'null') as (Flat<Ride> & { way: string[]; parties: Flat<Party>[] }) | null, w: World = sim.world, odd = (j?.odd && this.guest?.revive(j.odd, w)) || undefined, egg = (j?.egg && this.eggs?.revive(j.egg, w)) || undefined, gig = (j?.gig && this.gigs?.revive(j.gig, w)) || undefined, dock = (n: string) => w.meta.places.find((p) => p.mode === 'dock' && p.n === n) ?? (odd?.spot.n === n ? odd.spot : egg?.spot.n === n ? egg.spot : gig?.spot?.n === n ? gig.spot : gig?.see?.n === n ? gig.see : undefined), fine = (...a: number[]) => a.every((v) => Number.isFinite(v)), num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or); if (!j || (j.odd && !odd) || (j.egg && !egg) || (j.gig && !gig)) return;
      const from = dock(j.from), to = dock(j.to); if (!from || !to || !['pickup', 'board', 'ride', 'leave'].includes(j.leg) || !fine(j.away, j.busy, j.t, j.clock, j.joins) || !Array.isArray(j.parties) || !j.parties.length || !Array.isArray(j.way)) return; const way = j.way.map(dock).filter((p) => p !== undefined); if (way.length !== j.way.length || way[0] !== to) return;
      const parties = j.parties.map((p): Party | null => { const to = dock(p.to), from = dock(p.from); return to && from && typeof p.name === 'string' && Array.isArray(p.people) && (p.people.length || unmanned(gig)) && fine(p.nmi, p.fare, p.stars, p.due) ? { name: p.name, people: p.people.map((l) => readLook(JSON.stringify(l))), from, to, nmi: p.nmi, fare: p.fare, stars: p.stars, due: p.due, eta: num(p.eta, STOP), wait: num(p.wait, 0), at: num(p.at, 0), held: num(p.held, 0), lost: Object.fromEntries(Object.entries(p.lost ?? {}).filter(([k, v]) => ['bump', 'ticket', 'rough', 'late', 'wait'].includes(k) && Number.isFinite(v))), on: p.on === true, out: p.out === true } : null; }).filter((p) => p !== null); if (parties.length !== j.parties.length || heads(parties.filter((p) => !p.out)) > this.seats || (j.leg === 'leave' && parties.every((p) => p.out)) /* paid, and stepping off */) return;
      this.ride = { from, to, way, parties, away: j.away, busy: j.busy, leg: j.leg, t: j.t, clock: j.clock, drive: j.drive === true, void: j.void === true, joins: j.joins, ...(odd && { odd }), ...(egg && { egg }), ...(gig && { gig }) }; this.off = 0; this.charted = this.ride.leg === 'pickup' ? from : to; this.quoted = this.pace(sim); this.mark(sim); this.chats = 1; this.gigs?.sync(sim, this.ride);
    } catch { /* nobody aboard, then */ }
  }

  /** The reviews and the figures beside them, for keeping. */
  log(): string { return JSON.stringify({ people: this.people, tips: this.tips, reviews: this.reviews }); }
  readLog(text: string | null) { try { const j = JSON.parse(text || 'null') as { people?: unknown; tips?: unknown; reviews?: unknown } | null, n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0); if (!j) return; this.people = n(j.people); this.tips = n(j.tips); this.reviews = readReviews(j.reviews); } catch { /* nothing written yet, then */ } }

  private to(r: Ride, l: Leg) { r.leg = l; r.t = 0; if (l === 'pickup' || l === 'leave') this.charted = null; }
  sail(sim: Sim, p: Place) { const g = p.mode === 'dock' ? sim.resolve(p.x, p.y, p.n, 'dock') : this.ride?.gig?.stage === 'anchor' ? sim.resolve(p.x, p.y, p.n, 'anchor') : { mode: 'hold' as const, name: p.n, x: p.x, y: p.y }; if (!g) return; const r = this.ride!, go = r.drive; sim.setDestination(g); if (go && sim.selfDriving && this.ready(sim, p)) sim.engage(); }
  /** How full the battery has to be before the self-driving takes them to `p`: enough for that one stop at her usual pace and a little over, since she can plug in again there, or for there and back when it is out at sea. Slower when this dock won't give that much. */
  enough(sim: Sim, p: Place): number {
    const g = sim.ap.goal, d = (g && sim.ap.path && gap(g, p) < 600 ? sim.ap.path.length : gap(sim.boat, p) * 1.35) * (p.mode === 'dock' ? 1 : 2.1), most = Math.max(sim.charge, sim.shore.charge); let n = 0; for (const kn of [sim.ap.cruiseKn, 15, 8]) { n = sim.chargeFor(d, Math.min(kn, sim.ap.cruiseKn)) + SPARE; if (n <= most) return n; } return n;
  }
  /** Whether she may leave a dock for `p`. Notes how far she is charging first, if not. */
  private ready(sim: Sim, p: Place): boolean { const n = sim.moored && sim.harm ? this.enough(sim, p) : 0; this.topUp = sim.charge < n && sim.charge < sim.shore.charge - 0.002 ? Math.min(n, sim.shore.charge) : 0; return sim.charge >= n || !this.topUp; }
  /** After a stop, to charge for instance, sets off again as soon as there is enough in the battery for the next one. */
  carryOn(sim: Sim, r: Ride, p: Place) { if (!r.drive || !sim.selfDriving || crippled(sim.body) || !sim.moored || sim.ap.engaged) { this.topUp = 0; return; } if (this.ready(sim, p) && r.t > 6) { r.t = 0; this.sail(sim, p); } }
  /** Starts counting knocks and tickets from here. */
  private mark(sim: Sim) { this.hurt = this.damage(sim); this.hits = sim.stats.collisions + sim.stats.groundings; this.tickets = sim.police?.tickets ?? -1; }
  private damage(sim: Sim) { const b = sim.body; return 3 - b.hull - b.motors - b.steering; }
  /** Takes stars off a party, and remembers what for. */
  private dock(p: Party, why: Fault, cost: number) { if (cost <= 0) return; p.stars = Math.max(1, p.stars - cost); p.lost[why] = (p.lost[why] ?? 0) + cost; }
  /** Bumps, tickets, a wild ride and being late all cost stars. */
  judge(sim: Sim, r: Ride, dt: number) {
    const h = sim.stats.collisions + sim.stats.groundings, d = this.damage(sim), n = sim.police?.tickets ?? -1, roll = Math.abs(sim.boat.roll), roughAt = 0.24 + (sim.garage?.comfortBonus() ?? 0), on = waiting(r).filter((p) => p.on); let bump = 0; if (n < 0 || this.tickets < 0) this.tickets = n; /* the patrol has only just come on duty: older tickets are not this ride's */ if (h > this.hits) { bump = 0.5 * (h - this.hits) + Math.max(0, d - this.hurt) * 6; this.hits = h; } if (r.gig?.kind === 'vip') bump *= 1.6; this.hurt = d;
    for (const p of on) { this.dock(p, 'bump', bump); if (n > this.tickets) this.dock(p, 'ticket', 1); if (roll > roughAt) this.dock(p, 'rough', (roll - roughAt) * 3.6 * dt); if (r.clock > p.due + grace(p) && (p.lost.late ?? 0) < 2) this.dock(p, 'late', 0.0035 * dt); } if (n > this.tickets) this.tickets = n;
  }
  /** A review from everybody who has just got off badly, or been left with nothing to say but this. */
  private pan(r: Ride, why: string, text: string) { this.score(1); const p = waiting(r).find((q) => q.on); if (p) this.write({ name: partyName(p), from: p.from.n, to: p.to.n, stars: 1, tip: 0, fast: 0, text, why: [{ text: why, good: false }] }); }
  private write(v: Review) { this.reviews.unshift(v); this.reviews.length = Math.min(this.reviews.length, KEPT); }
  /** The first few marks count for less, so one bad day does not finish you. */
  private score(s: number) { const n = Math.min(this.count, 40) + 4; this.rating = (this.rating * n + s) / (n + 1); }
  /** Somebody who pays what they like, for reasons of their own. */
  tipped(r: Ride, p: Party, tip: number, text: string, why: string, stars = 5): 'paid' {
    p.out = true; this.score(stars); this.tips += tip; this.total += p.fare + tip; this.count++; this.off = heads([p]); r.from = p.to; this.write({ name: partyName(p), from: p.from.n, to: p.to.n, stars, tip, fast: 0, text, why: [{ text: why, good: stars >= 4 }] }); this.last = { name: p.name, to: p.to.n, fare: p.fare, tip, fast: 0, stars, said: text, why }; this.text({ who: partyName(p), text, stars, tip }); this.to(r, 'leave'); return 'paid';
  }
  /** Everyone for this dock pays and gets off. The trip is done when the last of them has. */
  private settle(sim: Sim, r: Ride, here: Party[]): 'paid' {
    const tipMult = sim.garage?.tipMult() ?? 1;
    if (r.gig?.kind === 'vip' && this.gigs) this.gigs.done.vip++; let fare = 0, tip = 0, fast = 0, marks = 0; for (const p of here) { const s = Math.round(p.stars * 2) / 2, why = reasons(p, r.clock), f = speedTip(p.fare, s, (r.clock - p.at) / Math.max(1, p.due - p.at)), baseTip = tipFor(p.fare, s, why.filter((w) => w.good).length) + f + (r.gig?.kind === 'vip' && s >= 4.5 ? p.fare * 0.35 : 0), t = Math.round(baseTip * tipMult); p.out = true; this.score(s); marks += s; fare += p.fare; tip += t; fast += f; this.write({ name: partyName(p), from: p.from.n, to: p.to.n, stars: s, tip: t, fast: f, text: this.review(p, r), why }); } this.tips += tip; const [said] = this.reviews.slice(0, here.length).sort((a, b) => a.stars - b.stars);
    const s = marks / here.length; this.off = heads(here); r.from = here[0].to; this.total += fare + tip; if (waiting(r).length) this.hail(sim, r, here[0].to); else this.count++; this.last = { name: listed(here.map((p) => p.name)), to: here[0].to.n, fare, tip, fast, stars: s, said: said.text, why: said.why[0]?.text ?? '' }; for (const v of this.reviews.slice(0, here.length).reverse()) this.text({ who: v.name, text: v.text, stars: v.stars, tip: v.tip, note: v.why[0]?.text }); this.to(r, 'leave'); return 'paid';
  }

  /** What they write: not what one of the last few did. */
  private review(p: Party, r: Ride) { const fits = this.apt(r.drive), text = words(p, r.clock, (a) => this.pick(a), (s) => fits(s) && !this.wrote.includes(s), { drive: r.drive, shared: r.parties.length > 1 }); this.wrote = [text, ...this.wrote].slice(0, 12); return text; }

  /** Whether one more party fits: seats, battery, the length of the trip, and nobody aboard taken far out of their way. Gives the extra distance, or null. */
  private fits(sim: Sim, r: Ride, start: Spot, one: Party, most: number): number | null {
    const l = waiting(r), was = plan(start, l), now = plan(start, [...l, one]); if (now.way.length > 5 || now.m > Math.max(most, was.m * 1.05) || sim.chargeFor(now.m * 1.35, Math.min(24, sim.ap.cruiseKn)) > sim.charge - 0.12) return null;
    for (const p of l) { const a = was.off.get(p)!, b = now.off.get(p)!; if (b - a > Math.max(1800, a * 0.35)) return null; } one.due = est(sim, now.off.get(one)!, now.way.indexOf(one.to) + 1); return now.m - was.m;
  }
  /** The pace the estimates go by: the player's own, but never quicker than Standard, so that Hurry gets there early. */
  private pace(sim: Sim) { const as = sim.ap.profile === 'Hurry' ? 'Standard' as const : sim.ap.profile; return { as, kn: Math.min(sim.ap.maxKn ?? 99, PROFILES[as].kn, sim.spec.topKn) }; }
  /** Seconds to the end of her course at that pace, slow zones and all. */
  private span(sim: Sim, { as, kn }: Pace) { const path = sim.ap.path!; let t = 0; for (let s = sim.ap.s; s < path.length; s += 40) { const [x, y] = path.at(s); t += 40 / (Math.max(1.6, Math.min(kn, paceLimit(as, sim.world.clearance(x, y)))) * KN); } return t * 1.12 + 105; }
  /** Extends estimates fairly for unavoidable holds outside the skipper's control: closed drawbridges, occupied berths, poor weather slowdowns, and patrol-radar limit matching. */
  private allow(sim: Sim, r: Ride, dt: number) {
    if (r.void || sim.moored || (r.leg !== 'pickup' && r.leg !== 'ride')) return;
    let defer = 0;
    const held = sim.ap.engaged
      ? sim.ap.status.startsWith('Waiting for ')
      : sim.speedKn < 2.5 && sim.bridges.list.some((b) => b.state !== 'open' && Math.hypot(b.x - sim.boat.x, b.y - sim.boat.y) < 160);
    if (held) defer = dt;
    else {
      const base = this.pace(sim).kn, sky = sim.weather ? skyKn(sim.weather.here) : 99;
      if (sky < base) defer = dt * (1 - sky / Math.max(1, base));
      else if (sim.patrolDuck) defer = dt * 0.45;
    }
    if (defer > 0) for (const p of waiting(r)) { if (p.on) p.due += defer; else p.eta += defer; }
  }
  /** Once there is a course to the next stop, allows for whatever a straight line doesn't show, so nobody blames the skipper for the shape of the coast or a slow harbor.
   *  Asking for a quicker pace after that brings the estimates forward: only going faster than Standard counts as early. */
  private chart(sim: Sim, r: Ride) {
    const to = r.leg === 'pickup' ? r.from : r.leg === 'ride' ? r.to : null, g = sim.ap.goal; if (!to || r.void || !sim.ap.path || !g || gap(g, to) > 600) return; const now = this.pace(sim), was = this.quoted; if (to === this.charted && was && was.as === now.as && was.kn === now.kn) return;
    const more = to !== this.charted || !was ? Math.max(0, this.span(sim, now) - est(sim, gap(sim.boat, to), 1)) : Math.min(0, this.span(sim, now) - this.span(sim, was)); if (to !== this.charted || more < 0 || !was) this.quoted = now; this.charted = to; for (const p of waiting(r)) if (p.on) p.due += more; else p.eta += more;
  }
  /** Seconds until the boat should reach `p`, by way of any stops before it. */
  private soon(sim: Sim, r: Ride, p: Place) { let at: Spot = sim.boat, m = 0, n = 0; for (const s of r.way) { m += gap(at, s); n++; if (s === p) break; at = s; } return est(sim, m, n); }
  private docks(sim: Sim): Place[] { return stations(sim.world).filter((s) => s.berths.length).map((s) => sim.world.meta.places.find((p) => p.n === s.name)!); }
  /** Somebody at `from` for each dock they could want, with what taking them adds to the trip, the smallest first. */
  private wishes(sim: Sim, r: Ride, start: Spot, from: Place, most: number) {
    const seats = this.seats - heads(waiting(r)); if (!this.on || r.gig || r.joins >= JOINS || seats < 1) return []; const name = this.pick(NAMES.filter((v) => !r.parties.some((p) => p.name === v))), people = Array.from({ length: Math.min(seats, bySize(this.R())) }, () => stranger(this.R));
    return this.docks(sim).filter((to) => to !== from && gap(from, to) > 1500 && gap(from, to) < reachOf(this.count)).map((to) => { const nmi = (gap(from, to) * 1.12) / NMI, party: Party = { name, people, from, to, nmi, fare: fareFor(nmi, people.length, SHARED), ...fresh(), on: false, out: false }; return { party, extra: this.fits(sim, r, start, party, most) }; }).filter((o): o is { party: Party; extra: number } => o.extra !== null).sort((p, q) => p.extra - q.extra);
  }
  /** Somebody new waiting at a stop. */
  private hail(sim: Sim, r: Ride, here: Place) { if (this.R() > JOIN) return; const l = this.wishes(sim, r, here, here, longest(this.count) * 0.75).slice(0, 4); if (!l.length) return; const { party } = this.pick(l); this.delay(sim, r, here, party, 1); r.parties.push(party); r.joins++; r.from = here; this.route(r, here); }
  /** Tells those aboard how much longer it will be with one more party to fetch: all of it, or less if they weren't asked first. */
  private delay(sim: Sim, r: Ride, start: Spot, one: Party, share: number) { const l = waiting(r), was = plan(start, l), now = plan(start, [...l, one]); for (const p of l) { const extra = share * (est(sim, now.off.get(p)!, now.way.indexOf(p.to)) - est(sim, was.off.get(p)!, was.way.indexOf(p.to))); p.due += extra; if (!p.on) p.eta += extra; } }
  /** Somebody at a dock near the boat, or near where she is going, who has seen that she has room. */
  private hear(sim: Sim, r: Ride): Call | null {
    const b = sim.boat, l = this.docks(sim).filter((p) => !r.way.includes(p) && gap(p, b) > 700 && gap(p, b) < 5000).flatMap((p) => this.wishes(sim, r, b, p, longest(this.count))).filter((o) => o.extra < DETOUR).sort((p, q) => p.extra - q.extra).slice(0, 4); if (!l.length) return null;
    const { party, extra } = this.pick(l); party.fare = fareFor(party.nmi, party.people.length, SHARED, (extra * 1.12) / NMI); return { party, extra, away: gap(party.from, b), t: 0 };
  }

  /** People at a harbor within easy reach, going places the battery can manage. Usually a few parties for different docks, dropped off in the order that makes the shortest trip. */
  private find(sim: Sim): Ride | null {
    const b = sim.boat, all = this.docks(sim), need = (m: number) => sim.chargeFor(m * 1.35, Math.min(24, sim.ap.cruiseKn)), reach = reachOf(this.count), left = Math.max(sim.charge, sim.moored ? sim.shore.charge : 0) - 0.12;
    // Half the time it is the dock she is tied up at, and otherwise one of the nearest others. New skippers are sent on short hops.
    const near = all.filter((s) => gap(s, b) < Math.min(7500, reach * 1.5)).sort((p, q) => gap(p, b) - gap(q, b)).slice(0, 4); if (!near.length) return null; const home = sim.moored && gap(near[0], b) < 560, hot = this.gigs?.surge, rush = hot && gap(hot.at, b) < 7500 && this.R() < 0.6 ? all.find((p) => p === hot.at) : undefined, f = rush ?? (home && (near.length < 2 || this.R() < 0.5) ? near[0] : this.pick(home ? near.slice(1) : near));
    const far = all.filter((s) => s !== f && gap(s, f) > 1500 && need(gap(b, f) + gap(f, s)) < left).sort((p, q) => gap(p, f) - gap(q, f)), to = far.filter((s, i) => i === 0 || gap(s, f) < reach); if (!to.length) return null;
    const q = this.R() - Math.max(0, 4 - this.rating) * 0.2, want = this.count < 3 ? (q < 0.2 ? 1 : 2) : q < 0.2 ? 1 : q < 0.5 ? 2 : q < 0.82 ? 3 : 4, many = Math.max(1, Math.min(this.seats, want)), long = longest(this.count), busy = hot && f === hot.at ? hot.mult : this.R() < Math.min(0.3, Math.max(0.04, 0.22 + (this.rating - 4.7) * 0.24)) ? 1.2 + Math.round(this.R() * 6) / 10 : 1, away = gap(f, b) < 560 ? 0 : (gap(f, b) * 1.12) / NMI, names = NAMES.slice(); let seats = this.seats; const parties: Party[] = [];
    for (let i = 0; i < many; i++) {
      const n = Math.min(seats - (many - 1 - i), bySize(this.R())), name = names.splice(Math.floor(this.R() * names.length), 1)[0], used = [...new Set(parties.map((p) => p.to))], make = (s: Place): Party => { const nmi = (gap(f, s) * 1.12) / NMI; return { name, people: [], from: f, to: s, nmi, fare: fareFor(nmi, n, busy * (many > 1 ? SHARED : 1), away / many), ...fresh(), on: false, out: false }; }; seats -= n;
      const now = plan(f, parties).m, more = used.length < 3 ? to.filter((s) => !used.includes(s)).map((s) => ({ p: make(s), m: plan(f, [...parties, make(s)]).m })).filter((o) => i === 0 || (o.m < Math.max(long, now) && need(gap(b, f) + o.m) < left)).sort((p, q) => p.m - q.m).slice(0, i ? 4 : 99) : [];
      const p = more.length && (i === 0 || this.R() < 0.88) ? this.pick(more).p : make(this.pick(used)); p.people = Array.from({ length: n }, () => stranger(this.R)); parties.push(p);
    }
    const { way, off } = plan(f, parties); const eta = away ? est(sim, gap(b, f), 1) : STOP / 2; for (const p of parties) { p.due = est(sim, off.get(p)!, way.indexOf(p.to) + 1); p.eta = eta; } parties.sort((p, q) => way.indexOf(p.to) - way.indexOf(q.to)); this.ring = 25 + this.R() * 20; return { from: f, to: way[0], way, parties, away, busy, leg: 'offer', t: 0, clock: 0, drive: true, void: false, joins: 0 };
  }
}
