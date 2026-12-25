// What riders write about a trip: how long they stood on the dock, how the time compared with the estimate, and how smooth it was. Each review says what earned it.

/** What can cost stars. */
export type Fault = 'bump' | 'ticket' | 'rough' | 'late' | 'wait';
/** What a party has been through so far. All times in seconds. */
export interface Trip { /** How long they were told the boat would be, and how long they stood there. */ eta: number; wait: number; /** When they got on, and when they should get off, on the ride's own clock. */ at: number; due: number; /** Time spent aboard at a dock while the boat charged. */ held: number; /** Stars lost, by reason. */ lost: Partial<Record<Fault, number>>; stars: number }
export interface Why { text: string; good: boolean }
export interface Review { name: string; from: string; to: string; stars: number; tip: number; /** How much of the tip was for speed. */ fast: number; text: string; why: Why[] }
export const KEPT = 30;

const MIN = 60, mins = (s: number) => Math.max(1, Math.round(s / MIN)), N = (n: number) => `${n} minute${n > 1 ? 's' : ''}`;
/** Stars lost for standing about: a minute's grace, then a bit more for each one, up to two. */
export const waitCost = (p: Trip) => Math.min(2, Math.max(0, (p.wait - p.eta) / MIN - 1) * 0.3);
/** How far past the estimate they have to be before it starts to cost. */
export const grace = (p: Trip) => MIN + (p.due - p.at) * 0.1;
/** The reasons behind the stars, the worst first, then what they liked. */
export function reasons(p: Trip, clock: number): Why[] {
  const L = p.lost, est = p.due - p.at, took = clock - p.at, bad = (Object.entries(L) as [Fault, number][]).filter(([, v]) => v >= 0.2).sort((a, b) => b[1] - a[1]);
  const say: Record<Fault, () => string> = { bump: () => ((L.bump ?? 0) > 0.9 ? 'You hit something hard' : 'You bumped into something'), ticket: () => 'Stopped by the harbor patrol', rough: () => 'A rough, rolling ride', late: () => `Arrived ${mins(took - est)} min late${p.held > 90 ? `, after ${mins(p.held)} min of charging` : ''}`, wait: () => `Picked up ${mins(p.wait - p.eta)} min late` };
  const out: Why[] = bad.map(([k]) => ({ text: say[k](), good: false })), ok = (text: string) => out.push({ text, good: true });
  if (p.eta >= 150 && p.wait < p.eta - MIN) ok(`Picked up ${mins(p.eta - p.wait)} min early`); if (est >= 240 && took < est - 1.5 * MIN) ok(`Arrived ${mins(est - took)} min early`); if (!bad.some(([k]) => k !== 'late' && k !== 'wait')) ok('Smooth ride'); return out;
}
const WORDS: Record<Fault, readonly ((p: Trip, took: number) => string)[]> = {
  bump: [
    () => 'We hit something. I would like that on the record.',
    () => 'I booked a boat ride and got a collision for free.',
    () => 'There was a crunch. Then a silence. Then my coffee was gone.',
    () => 'Docking by Braille is bold, I\u2019ll give you that.',
    () => 'Pretty sure we left paint on something out there.',
    () => 'My knee met the bench and they are not friends.',
    () => 'The boat is sturdy. I really didn\u2019t need proof.',
    () => 'We bounced off that harder than my rent check.',
    () => 'A gentle nudge is one thing. That rearranged my groceries.',
    () => 'Five stars for the fiberglass. Fewer for the aim.',
    (p) => ((p.lost.bump ?? 0) > 1 ? 'That wasn\u2019t a bump, that was an impact report.' : 'Clipped something on the way in. Nobody looked proud.'),
    () => 'I now understand why boats have rubber bumpers.',
  ],
  ticket: [
    () => 'We got pulled over. On a boat. I waved.',
    () => 'Lovely trip, apart from the flashing lights.',
    () => 'First time I\u2019ve been a passenger in a getaway.',
    () => 'The harbor patrol looked very disappointed in all of us.',
    () => 'Nothing bonds strangers like a marine speeding ticket.',
    () => 'Sirens on the water really kill the coastal vibe.',
    () => 'I told my friends I took a water taxi, not a police escort.',
    () => 'Great view of the patrol boat. Way closer than I wanted.',
    () => 'Did not expect to be a witness on my commute.',
    () => 'Maybe obey the no-wake buoys next time?',
  ],
  rough: [
    () => 'I left my stomach somewhere around the last buoy.',
    () => 'My hat belongs to the sea now.',
    () => 'Less of a cruise, more of a washing machine.',
    () => 'Held onto the rail so hard my knuckles are still white.',
    () => 'If I wanted a roller coaster, I\u2019d have gone to the boardwalk.',
    () => 'My iced coffee became an iced lap.',
    () => 'Took that turn like we were dodging a kraken.',
    () => 'Bounced so high I briefly saw over the lighthouse.',
    () => 'Great workout for the core. Terrible for lunch.',
    () => 'Every wave felt personal.',
    () => 'I arrived dry in spirit, soaked in reality.',
  ],
  late: [
    (p, t) => `The app said ${N(mins(p.due - p.at))}. It took ${mins(t)}. I counted.`,
    () => 'Lovely boat. Slow boat.',
    (p) => (p.held > 90 ? `We sat at a dock charging for ${N(mins(p.held))}. I also needed a snack.` : 'I have now read every sign on this boat.'),
    () => 'Scenic route! I did not ask for the scenic route.',
    () => 'By the time we docked, my plans had moved on without me.',
    () => 'Relaxing pace, if you have nowhere to be until Tuesday.',
    () => 'A gull overtook us and didn\u2019t even look winded.',
    () => 'My meeting started, peaked, and ended somewhere mid-channel.',
    (p) => (p.held > 90 ? `Spent ${N(mins(p.held))} plugged in mid-trip. Riveting.` : 'Good thing I brought a book. Finished two chapters.'),
    () => 'Not fast, not furious, just fashionably tardy.',
    () => 'Got here eventually. Eventually was doing heavy lifting.',
  ],
  wait: [
    (p) => `Stood on the dock for ${N(mins(p.wait))}. A gull and I are friends now.`,
    () => 'I did get schlooped. Eventually.',
    () => '\u201cOn the way\u201d is a very flexible phrase.',
    () => 'Watched three ferries go by while I waited for my shortcut.',
    () => 'I counted every plank on that pier. Twice.',
    () => 'My coffee went cold before the boat even rounded the point.',
    (p) => `${N(mins(p.wait))} on the dock gave me time to rethink my life.`,
    () => 'Started wondering if I\u2019d booked a mirage.',
    () => 'Lovely ride once it finally became a ride.',
    () => 'The harbor benches are less comfortable than they look.',
  ],
};
const FAST = [
  'Quicker than the app said. Suspicious, but in a good way.',
  'Got there early, so now I have to talk to people.',
  'Schlooped across before I found the cup holder.',
  'Made my reservation with minutes to spare. Hero.',
  'Beat the estimate by a mile. Tip well earned.',
  'Fastest crossing I\u2019ve had without growing fins.',
  'Still had foam on my latte when we tied up.',
  'Breezed right across the harbor. Worth every cent.',
  'How did we get here that fast? Don\u2019t tell the patrol.',
  'Early! I don\u2019t even know what to do with the extra time.',
  'Flew across the water and barely spilled a drop.',
  'Cut my commute in half. Take the extra tip.',
  'Zippy little boat. Five stars and a bonus.',
  'Blinked at the breakwater and we were already docking.',
];
const PROMPT = [
  'I barely had time to wave.',
  'Booked it, blinked, boat.',
  'Pulled up before my phone even locked.',
  'Zero dock wait. That alone is five stars.',
  'Tapped book and heard the lines drop. Magic.',
  'Right on the cleat before I finished tying my shoe.',
  'Fastest pickup on the water.',
  'Didn\u2019t even have time to make friends with a seagull.',
  'Showed up so fast I thought you were already waiting for me.',
  'Instant pickup, smooth dockside manners.',
];
const FINE = [
  'Would schloop again.',
  'Smoothest ride I\u2019ve had all year.',
  'I forgot nobody was driving.',
  'Better than the ferry.',
  'Your captain is very quiet. I like that.',
  'Is he a sock? Five stars either way.',
  'Schlooped home in style.',
  'My dog gives it four paws. I do not have a dog.',
  'So quiet I could hear the gulls arguing.',
  'Electric boats really are the future. Smooth as glass.',
  'Clean deck, great breeze, zero exhaust smell.',
  'Best view in town, and it drops you at the pier.',
  'Not a single splash on my shoes. Impressive.',
  'Watching the boat drive itself never gets old.',
  'Autopilot docked smoother than my uncle ever has.',
  'Still weird seeing nobody touch the wheel, in a cool way.',
  'The sock skipper nodded once and delivered perfection.',
  'Ten out of ten knitwear, five out of five seamanship.',
  'Told my friends a sock captained my boat. Nobody believes me.',
  'Quiet hum, gentle wake, happy passenger.',
  'Way better than sitting on the causeway in traffic.',
  'Smooth docking. Didn\u2019t even jostle my groceries.',
  'Felt like a tiny private yacht for ferry money.',
  'Whoever keeps this boat so tidy deserves a raise.',
  'Best part of my day, hands down.',
  'Zero drama, lovely harbor breeze, right on time.',
  'I\u2019d take this over a bridge any day of the week.',
  'Almost wished the trip were longer.',
  'Left the pier stressed, stepped off smiling.',
  'The wheel turning by itself had me grinning the whole way.',
  'Comfy seats, calm wake, stellar captain.',
  'Definitely booking this skipper again.',
];
const SHARED_OK = [
  'Fun boatpool! Met a neighbor and split the wake.',
  'Shared the ride and still made great time.',
  'Good crowd aboard. Best group commute on the water.',
  'Everyone got off at their pier like clockwork.',
  'Nice sharing the deck with friendly folks.',
  'Love a multi-stop run when it\u2019s this smooth.',
  'Cheaper fare and great company. Win-win.',
  'Picked up half the harbor and didn\u2019t miss a beat.',
];
const MANUAL_OK = [
  'Old-school hand steering! Real captain energy.',
  'Loved watching a skipper actually work the helm.',
  'Steady hands on the throttle, smooth onto the dock.',
  'You don\u2019t need computers when you steer like that.',
  'Crisp manual docking. That takes practice.',
  'Nice touch at the helm—felt completely in good hands.',
  'Real seamanship! Better than any robot.',
  'Smooth manual run from pier to pier.',
];
const MILD = [
  'Pretty good crossing, just a tiny bit uneven.',
  'Solid ride overall. Nothing to write home about, nothing bad.',
  'Got me across fine, though I held onto my hat.',
  'Good enough to book again when I\u2019m not in a rush.',
  'Mostly smooth, with one eyebrow-raising moment.',
  'Nice boat, decent time, fair price.',
  'Not quite five-star magic, still beats the ferry.',
  'Comfy enough. A little quirky around the turns.',
  'Four stars—would be five with a calmer wake.',
  'Respectable hop across the water.',
];
const SOSO = [
  'It got us there.',
  'It was a boat. It floated.',
  'Could\u2019ve been smoother, could\u2019ve been wetter.',
  'Three stars. Perfectly average aquatic commute.',
  'Arrived in one piece, which is the bare minimum.',
  'Not my favorite crossing, not my worst.',
  'Fine in a pinch. Probably taking the ferry tomorrow.',
  'We made it, though my nerves worked overtime.',
  'A little rough around the edges, literally.',
  'Functional. Unforgettable for the wrong reasons.',
];
const POOR = [
  'I am kissing the dock planks right now.',
  'Next time I\u2019m renting a kayak.',
  'Really thought I might have to swim the last block.',
  'One star, and that\u2019s only because we didn\u2019t sink.',
  'I need a hot tea and a very flat floor.',
  'Never deleting an app faster than this.',
  'If anyone asks, I walked here.',
  'That crossing aged me five years.',
];
/** Optional context about the ride for tailoring review praise. */
export interface ReviewCtx { drive?: boolean; shared?: boolean }
/** What they write, going by whatever mattered most. `pick` chooses one of several. */
export function words(p: Trip, clock: number, pick: <T>(a: readonly T[]) => T, fits: (s: string) => boolean, ctx?: ReviewCtx): string {
  const took = clock - p.at, [worst] = (Object.entries(p.lost) as [Fault, number][]).filter(([, v]) => v >= 0.25).sort((a, b) => b[1] - a[1]), why = reasons(p, clock);
  const choose = (all: readonly string[]) => { const ok = all.filter(fits); return pick(ok.length ? ok : all); };
  if (worst) return choose(WORDS[worst[0]].map((fn) => fn(p, took)));
  if (p.stars < 2.5) return choose(POOR);
  if (p.stars < 3.5) return choose(SOSO);
  if (p.stars < 4.5) return choose([...MILD, ...(ctx?.drive === false ? MANUAL_OK : []), ...FINE.slice(0, 6)]);
  const pool = [
    ...FINE,
    ...(ctx?.drive === false ? MANUAL_OK : []),
    ...(ctx?.shared ? SHARED_OK : []),
    ...(why.some((w) => w.text.startsWith('Arrived') && w.good) ? [...FAST, ...FAST] : []),
    ...(why.some((w) => w.text.startsWith('Picked') && w.good) ? [...PROMPT, ...PROMPT] : []),
  ];
  return choose(pool);
}
/** The tip as a share of the fare: nothing under three stars, and more when there was something to like. */
export const tipFor = (fare: number, stars: number, good: number) => (stars >= 3 ? Math.round(fare * (stars - 2.5) * 0.07 * (1 + 0.2 * good)) : 0);
/** The extra for beating the estimate by a good stretch, up to three fifths of the fare, for riders who still liked the trip. `part` is the time it took over the time they were told. */
export const speedTip = (fare: number, stars: number, part: number) => (stars >= 3 ? Math.round(fare * Math.min(0.6, Math.max(0, 0.84 - part) * 3.6) * (stars - 2.5) * 0.4) : 0);
/** What the recent reviews complain about most, as something to do about it. */
export function advice(l: readonly Review[]): string {
  const n = (t: RegExp) => l.slice(0, 10).filter((r) => r.why.some((w) => !w.good && t.test(w.text))).length, all: [number, string][] = [[n(/^Picked/), 'Riders are waiting too long. Take requests closer by, or go a little faster.'], [n(/^Arrived.*charging/), 'Riders are sitting through charging stops. Plug in between rides.'], [n(/^Arrived/), 'Trips are running late. Pick a faster speed profile, or turn down extra stops.'], [n(/bumped|hit/), 'Riders notice every bump. Give docks and other boats more room.'], [n(/patrol/), 'Riders don\u2019t enjoy meeting the harbor patrol. Mind the limit.'], [n(/rough/), 'Riders are getting thrown about. Slow down in waves and turns.']];
  const [most, tip] = all.reduce((a, b) => (b[0] > a[0] ? b : a)); return most > 1 ? tip : '';
}
/** What a rating does for you, in a line. */
export const standing = (rating: number) => (rating >= 4.7 ? 'People ask for you by name: more requests, more busy fares, and bigger tips.' : rating >= 4 ? 'A good name. Above 4.7, requests come faster and busy fares come more often.' : rating >= 3 ? 'Some people are looking at the ferry. Requests come slower, with fewer on each trip.' : 'Some people would rather swim. Good trips will bring them back.');
/** Reads back what was stored, dropping anything that isn't a review. */
export function readReviews(j: unknown): Review[] {
  const s = (v: unknown): v is string => typeof v === 'string', n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v); if (!Array.isArray(j)) return [];
  return (j as Partial<Review>[]).filter((r): r is Review => !!r && s(r.name) && s(r.from) && s(r.to) && s(r.text) && n(r.stars) && n(r.tip) && Array.isArray(r.why) && r.why.every((w) => !!w && s(w.text) && typeof w.good === 'boolean')).slice(0, KEPT).map((r) => ({ ...r, fast: n(r.fast) ? r.fast : 0 }));
}
/** How many of the kept reviews gave each number of stars, five first. */
export const spread = (l: readonly Review[]) => [5, 4, 3, 2, 1].map((n) => l.filter((r) => Math.max(1, Math.round(r.stars)) === n).length);
