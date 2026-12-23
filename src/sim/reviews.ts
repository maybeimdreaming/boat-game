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
  bump: [() => 'We hit something. I would like that on the record.', () => 'I booked a boat ride and got a collision for free.', () => 'There was a crunch. Then there was a silence. Then my coffee was gone.'],
  ticket: [() => 'We got pulled over. On a boat. I waved.', () => 'Lovely trip, apart from the flashing lights.', () => 'First time I have been a passenger in a getaway.'],
  rough: [() => 'I left my stomach somewhere around the last buoy.', () => 'My hat belongs to the sea now.', () => 'Less of a cruise, more of a washing machine.'],
  late: [(p, t) => `The app said ${N(mins(p.due - p.at))}. It took ${mins(t)}. I counted.`, () => 'Lovely boat. Slow boat.', (p) => (p.held > 90 ? `We sat at a dock charging for ${N(mins(p.held))}. I also needed a snack.` : 'I have now read every sign on this boat.')],
  wait: [(p) => `Stood on the dock for ${N(mins(p.wait))}. A gull and I are friends now.`, () => 'I did get schlooped. Eventually.', () => '\u201cOn the way\u201d is a very flexible phrase.'],
};
const FAST = ['Quicker than the app said. Suspicious, but in a good way.', 'Got there early, so now I have to talk to people.', 'Schlooped across before I found the cup holder.'], PROMPT = ['I barely had time to wave.', 'Booked it, blinked, boat.'];
const FINE = ['Would schloop again.', 'Smoothest ride I have had all year.', 'I forgot nobody was driving.', 'Better than the ferry.', 'Your captain is very quiet. I like that.', 'Is he a sock? Five stars either way.', 'Schlooped home in style.', 'My dog gives it four paws. I do not have a dog.'], SOSO = ['It got us there.', 'It was a boat. It floated.'];
/** What they write, going by whatever mattered most. `pick` chooses one of several. */
export function words(p: Trip, clock: number, pick: <T>(a: readonly T[]) => T, fits: (s: string) => boolean): string {
  const took = clock - p.at, [worst] = (Object.entries(p.lost) as [Fault, number][]).filter(([, v]) => v >= 0.25).sort((a, b) => b[1] - a[1]), why = reasons(p, clock); if (worst) return pick(WORDS[worst[0]])(p, took);
  const pool = [...FINE, ...(why.some((w) => w.text.startsWith('Arrived') && w.good) ? [...FAST, ...FAST] : []), ...(why.some((w) => w.text.startsWith('Picked') && w.good) ? [...PROMPT, ...PROMPT] : [])].filter(fits); return pick(p.stars >= 4 ? pool : SOSO);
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
export const standing = (rating: number) => (rating >= 4.7 ? 'People ask for you by name: more requests, more busy fares and bigger tips.' : rating >= 4 ? 'A good name. Above 4.7, requests come faster and busy fares come more often.' : rating >= 3 ? 'Some people are looking at the ferry. Requests come slower, with fewer on each trip.' : 'Some people would rather swim. Good trips will bring them back.');
/** Reads back what was stored, dropping anything that isn't a review. */
export function readReviews(j: unknown): Review[] {
  const s = (v: unknown): v is string => typeof v === 'string', n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v); if (!Array.isArray(j)) return [];
  return (j as Partial<Review>[]).filter((r): r is Review => !!r && s(r.name) && s(r.from) && s(r.to) && s(r.text) && n(r.stars) && n(r.tip) && Array.isArray(r.why) && r.why.every((w) => !!w && s(w.text) && typeof w.good === 'boolean')).slice(0, KEPT).map((r) => ({ ...r, fast: n(r.fast) ? r.fast : 0 }));
}
/** How many of the kept reviews gave each number of stars, five first. */
export const spread = (l: readonly Review[]) => [5, 4, 3, 2, 1].map((n) => l.filter((r) => Math.max(1, Math.round(r.stars)) === n).length);
