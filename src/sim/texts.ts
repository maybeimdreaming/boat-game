// What riders text you: as they come aboard, now and then along the way, and what they think of it at the end. Shown beside the Schlooper button (src/ui/chats.ts), never on the driving display.
/** One text. `stars` and `tip` come with a review, `note` is a small line under the words, and `after` holds it back for so many seconds. */
export interface Text { who: string; text: string; stars?: number; tip?: number; note?: string; after?: number }

const ONE = ['I\u2019m the one waving.', 'I see a boat. I\u2019m choosing to believe it\u2019s mine.', 'Is this my schlooper?', 'On my way down the dock. Don\u2019t leave.', 'I packed light. Mostly snacks.'];
const MANY: readonly ((n: string) => string)[] = [(n) => `${n[0].toUpperCase()}${n.slice(1)} of us, on our way down the dock.`, () => 'We\u2019re the loud ones on the dock.', (n) => `There are ${n} of us. We counted twice.`, () => 'We\u2019re here. One of us is still parking.'];
const JOIN: readonly ((to: string) => string)[] = [(to) => `Room for one more? ${to}, please.`, (to) => `Going to ${to}. I\u2019ll take whichever seat is dry.`, (to) => `${to} for me. Tell the others I\u2019m friendly.`];
const JOINS: readonly ((n: string, to: string) => string)[] = [(n, to) => `Room for ${n}? ${to}, please.`, (n, to) => `${n[0].toUpperCase()}${n.slice(1)} of us for ${to}. We can squeeze.`, (_, to) => `Going to ${to}. We\u2019re quieter than we look.`];
const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
/** Takes the lines in turn, so nobody says what the last one said. `i` is how many have been said. */
const turn = <T>(a: readonly T[], i: number) => a[i % a.length];
export const boarding = (n: number, i: number) => (n > 1 ? turn(MANY, i)(COUNT[n] ?? String(n)) : turn(ONE, i));
export const joining = (n: number, to: string, i: number) => (n > 1 ? turn(JOINS, i)(COUNT[n] ?? String(n), to) : turn(JOIN, i)(to));
/** Long enough to read twice, in milliseconds. */
export const stay = (t: Text) => Math.min(11_000, 4200 + (t.text.length + (t.note?.length ?? 0)) * 55);
/** The small line under the words: what they paid on top, and why. */
export const under = (t: Text, usd: ((n: number) => string) | null) => [usd && t.stars !== undefined && t.tip !== undefined ? (t.tip ? `${usd(t.tip)} tip` : 'No tip') : '', t.note ?? ''].filter(Boolean).join(' \u00b7 ');
