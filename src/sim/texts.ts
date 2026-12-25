// What riders text you: as they come aboard, now and then along the way, and what they think of it at the end. Shown beside the Schlooper button (src/ui/chats.ts), never on the driving display.
/** One text. `stars` and `tip` come with a review, `note` is a small line under the words, and `after` holds it back for so many seconds. */
export interface Text { who: string; text: string; stars?: number; tip?: number; note?: string; after?: number }

/** Optional scene details so a greeting can react to the weather, time of day, or skipper. */
export interface GreetCue { sock?: boolean; drive?: boolean; rain?: boolean; fog?: boolean; dusk?: boolean; night?: boolean }

const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
const ONE = [
  'I\u2019m the one waving.',
  'I see a boat. I\u2019m choosing to believe it\u2019s mine.',
  'Is this my schlooper?',
  'On my way down the dock. Don\u2019t leave.',
  'I packed light. Mostly snacks.',
  'Heading down the ramp now. Try not to judge the tote bag.',
  'Nice boat! Way cleaner than the ferry.',
  'Running a little late—promise I\u2019ll tip if we fly.',
  'Ahoy! Always wanted to say that with a straight face.',
  'Coffee in one hand, phone in the other. Stepping aboard.',
  'No rush on my end. Just happy to be off dry land.',
  'Wait for me, I\u2019m the one jogging in flip-flops.',
  'Best commute on the coast. Coming aboard.',
  'Just me and a very fragile pastry box.',
  'Oh, she\u2019s electric? Quietest pickup I\u2019ve ever booked.',
  'Let\u2019s cast off before my boss finds me.',
  'Coming right up. Mind if I take the bow seat?',
  'I beat the ferry line! Already a great day.',
  'Holding onto my hat and stepping on.',
  'Finally, a ride with a decent harbor breeze.',
  'Just a quick hop across. Lovely trim on this boat.',
  'I\u2019m by the red cleat. Ready when you are.',
  'Took me three tries to spell Schlooper, and here we are.',
  'Sea legs ready. Let\u2019s shove off.',
];
const MANY: readonly ((n: string) => string)[] = [
  (n) => `${cap(n)} of us, on our way down the dock.`,
  () => 'We\u2019re the loud ones on the dock.',
  (n) => `There are ${n} of us. We counted twice.`,
  () => 'We\u2019re here. One of us is still parking.',
  (n) => `${cap(n)} aboard! We brought way too many jackets.`,
  () => 'Coming down the gangway. Somebody\u2019s carrying a cooler.',
  (n) => `All ${n} of us made it before the horn. New record.`,
  () => 'We\u2019re the group arguing about which side is starboard.',
  (n) => `Party of ${n}, ready to roll. Or float.`,
  () => 'Stepping aboard! Sorry in advance for our group chat energy.',
  (n) => `${cap(n)} passengers, one shared thermos, zero regrets.`,
  () => 'We told everyone we chartered a yacht. Play along.',
  (n) => `Just the ${n} of us and a suspiciously heavy picnic basket.`,
  () => 'Hold the dock—our friend had to photograph a pelican.',
  (n) => `${cap(n)} of us heading over. Love the seats on this thing.`,
  () => 'All present and accounted for. Nobody dropped a phone yet.',
  (n) => `${cap(n)} tickets to anywhere that isn\u2019t traffic.`,
  () => 'Coming aboard! We promise not to touch any shiny buttons.',
];
const JOIN: readonly ((to: string) => string)[] = [
  (to) => `Room for one more? ${to}, please.`,
  (to) => `Going to ${to}. I\u2019ll take whichever seat is dry.`,
  (to) => `${to} for me. Tell the others I\u2019m friendly.`,
  (to) => `Hopping on for ${to}. Love a good boatpool.`,
  (to) => `Hi everyone! ${to}, whenever we get there.`,
  (to) => `Squeezing in for ${to}. I brought extra mints.`,
  (to) => `Bound for ${to}. Don\u2019t mind me, I\u2019ll be looking at birds.`,
  (to) => `${to} next? Perfect timing.`,
  (to) => `Hey, crew! Dropping off at ${to}.`,
  (to) => `Caught you just in time. ${to}, please.`,
  (to) => `Heading to ${to}. Glad there\u2019s still a spot left.`,
  (to) => `Just a quick ride to ${to}. Nice crowd aboard.`,
  (to) => `${to} for me. I promise I\u2019m decent company.`,
  (to) => `Joining the voyage to ${to}. What\u2019s the vibe?`,
  (to) => `Stepping on for ${to}. Beats waiting on the pier.`,
  (to) => `Off to ${to}! Hope nobody minds a breeze.`,
];
const JOINS: readonly ((n: string, to: string) => string)[] = [
  (n, to) => `Room for ${n}? ${to}, please.`,
  (n, to) => `${cap(n)} of us for ${to}. We can squeeze.`,
  (_, to) => `Going to ${to}. We\u2019re quieter than we look.`,
  (n, to) => `${cap(n)} more heading to ${to}. Hi, fellow sailors!`,
  (n, to) => `Got space for ${n}? ${to} is our stop.`,
  (_, to) => `Joining for ${to}. Save us the wind-sheltered side.`,
  (n, to) => `All ${n} of us for ${to}. We travel light, mostly.`,
  (_, to) => `Hopping aboard for ${to}. Love a shared crossing.`,
  (n, to) => `${cap(n)} aboard for ${to}. Hope we\u2019re not holding anyone up.`,
  (_, to) => `Off to ${to}! Don\u2019t worry, we already picked seats.`,
  (n, to) => `Squeezing ${n} more in for ${to}. Nice boat!`,
  (_, to) => `Hi everyone, we\u2019re headed to ${to}. Great stretch of water.`,
  (n, to) => `${cap(n)} of us jumping on for ${to}. Thanks for swinging by.`,
  (_, to) => `${to} for our crew. Glad we caught this lift.`,
];
const GREET_RAIN = [
  'My umbrella lost the argument on the pier. Coming aboard.',
  'Got a dry seat? The sky just opened up.',
  'Best rain taxi on the water. Stepping on.',
  'Never been happier to see a roof on a boat.',
];
const GREET_FOG = [
  'Heard you before I saw you. Glad you found the dock.',
  'Almost waved at a piling in this fog. Coming aboard.',
  'Thick fog out here! Ready to head out.',
  'Good thing your navigation works in this soup.',
];
const GREET_NIGHT = [
  'Still running rides this late? You\u2019re a lifesaver.',
  'Love a night crossing. The harbor lights look amazing.',
  'Best way home after dark. Stepping aboard.',
  'Quiet harbor tonight. Ready when you are.',
];
const GREET_DUSK = [
  'Caught the sunset right on cue. Coming aboard.',
  'Golden hour on the water—couldn\u2019t have timed it better.',
  'Sky\u2019s showing off tonight. Let\u2019s shove off.',
  'Nothing beats a dusk crossing. Stepping on.',
];
const GREET_SOCK = [
  'Wait—is the skipper a giant sock? Honestly, I\u2019m impressed.',
  'The app didn\u2019t mention a knit captain. Stepping aboard.',
  'Heard rumors about Sock Boy. Didn\u2019t think they were literal.',
  'Respect the sock. Let\u2019s get going.',
];
const GREET_AUTO = [
  'Ooh, one of the self-driving boats! Coming aboard.',
  'So she really drives herself? Can\u2019t wait to see this.',
  'Booked the smart boat on purpose. Stepping on.',
];
const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
/** Takes the lines in turn, so nobody says what the last one said. `i` is how many have been said. */
const turn = <T>(a: readonly T[], i: number) => a[i % a.length];
const cueLine = (cue: GreetCue | undefined, i: number): string | null => {
  if (!cue || i % 3 !== 1) return null;
  const pool: string[] = [];
  if (cue.rain) pool.push(...GREET_RAIN);
  if (cue.fog) pool.push(...GREET_FOG);
  if (cue.night) pool.push(...GREET_NIGHT);
  else if (cue.dusk) pool.push(...GREET_DUSK);
  if (cue.sock) pool.push(...GREET_SOCK);
  if (cue.drive) pool.push(...GREET_AUTO);
  return pool.length ? turn(pool, Math.floor(i / 3)) : null;
};
export const boarding = (n: number, i: number, cue?: GreetCue) => (n === 1 ? cueLine(cue, i) : null) ?? (n > 1 ? turn(MANY, i)(COUNT[n] ?? String(n)) : turn(ONE, i));
export const joining = (n: number, to: string, i: number) => (n > 1 ? turn(JOINS, i)(COUNT[n] ?? String(n), to) : turn(JOIN, i)(to));
/** Long enough to read twice, in milliseconds. */
export const stay = (t: Text) => Math.min(11_000, 4200 + (t.text.length + (t.note?.length ?? 0)) * 55);
/** The small line under the words: what they paid on top, and why. */
export const under = (t: Text, usd: ((n: number) => string) | null) => [usd && t.stars !== undefined && t.tip !== undefined ? (t.tip ? `${usd(t.tip)} tip` : 'No tip') : '', t.note ?? ''].filter(Boolean).join(' \u00b7 ');
