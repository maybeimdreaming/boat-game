// A few things worth coming across in each city, on open ground beside a street. Where they are is in finds.json, which tools/finds.ts works out
// from the maps: run it again after changing a place. src/render/real/finds.ts draws them.
import list from './finds.json' with { type: 'json' };

/** The seven that every city has: a statue of a sock, a fountain in a square, a market, food trucks, a basketball court, a drive-in cinema, and a very large ball of yarn. */
export const EVERYWHERE = ['sock', 'fountain', 'market', 'trucks', 'court', 'drivein', 'yarn'] as const;
/** The ones that only one city has. A new one needs a line in ROOM, SAYS and PARTS, something in LOOSE (city.ts) if it wants benches, and a builder in render/real/finds.ts. */
export const ONLY = {
  'empire-harbor': ['bones', 'fridges', 'train', 'chess', 'pins', 'piano', 'saucer', 'carousel', 'rocket', 'tub', 'washer', 'slice', 'lady', 'stage', 'clamped', 'ducks', 'pigeon', 'cabs', 'apple', 'globe', 'hotdog', 'cone', 'claw', 'gnomes', 'gator', 'phone'],
} as const satisfies Readonly<Record<string, readonly string[]>>;
export type FindKind = (typeof EVERYWHERE)[number] | (typeof ONLY)[keyof typeof ONLY][number];
/** What a city should have. */ export const wanted = (place: string): FindKind[] => [...EVERYWHERE, ...((ONLY as Readonly<Record<string, readonly FindKind[]>>)[place] ?? [])];
export interface Find { kind: FindKind; x: number; y: number; /** The way it faces, as a compass bearing: towards the street. */ a: number }
/** How much open ground each one takes up, from the middle, in metres. */
export const ROOM: Record<FindKind, number> = {
  sock: 10, fountain: 12, market: 15, trucks: 14, court: 16, drivein: 28, yarn: 8,
  bones: 13, fridges: 13, train: 12, chess: 12, pins: 12, piano: 11, saucer: 11, carousel: 10, rocket: 9, tub: 9, washer: 9, slice: 9, lady: 9, stage: 9, clamped: 9, ducks: 9, pigeon: 8, cabs: 8, apple: 8, globe: 8, hotdog: 8, cone: 7, claw: 7, gnomes: 7, gator: 6, phone: 5,
};
export const FINDS = list as unknown as Readonly<Record<string, readonly Find[] | undefined>>;
/** Radius of the ball of yarn. */ export const YARN = 3.2;
/** What the notice says the first time somebody drives up to one. */
export const SAYS: Record<FindKind, readonly [name: string, line: string]> = {
  sock: ['The Great Sock', 'Nobody has seen the other one'], fountain: ['A fountain', 'Finally, some water'], market: ['Street market', 'Boats welcome, apparently'], trucks: ['Food trucks', 'Your cabin has a kitchen. Still.'], court: ['Basketball court', 'Boats foul out after one'], drivein: ['The late show', 'You\u2019ve seen the lead somewhere before'], yarn: ['A lot of yarn', 'Go on. Push it.'],
  bones: ['Sockosaurus rex', 'Extinct. One left foot was never found'], fridges: ['Fridgehenge', 'On the longest day, all the lights come on at once'], train: ['The downtown local', 'Delays on all lines'], chess: ['Your move', 'It has been your move for eleven years'], pins: ['League night', 'You\u2019re the ball'], piano: ['A very big piano', 'Drive carefully. Or in C major'], saucer: ['Visitor parking', 'They only stopped to ask for directions'], carousel: ['Merry-go-boat', 'It goes round. That\u2019s the whole pitch'], rocket: ['Private launch', 'Not that kind of launch'], tub: ['Home port', 'The duck was here first'], washer: ['The Source', 'So this is where they all go'], slice: ['Local hero', 'One slice, one dream'], lady: ['Give me your tired, your odd', 'Your huddled socks yearning to be paired'], stage: ['Off-off-off-Broadway', 'All hands on stage'], clamped: ['You aren\u2019t the first', '214 parking tickets'], ducks: ['You\u2019ve been imprinted on', 'This is your life now'], pigeon: ['Management', 'He\u2019d like a word about the crumbs'], cabs: ['Surge pricing', 'The meters are still running'], apple: ['The Big Apple', 'Occupied'], globe: ['The whole city, slightly smaller', 'There\u2019s a boat in there too'], hotdog: ['Is it a sandwich?', 'The city council is still split'], cone: ['Roadworks', 'Protecting a smaller cone since spring'], claw: ['One more go', 'It has never once let go of the good one'], gnomes: ['Annual general meeting', 'Please don\u2019t interrupt the chairman'], gator: ['Not just a rumor', 'It\u2019s shyer than you are'], phone: ['It\u2019s for you', 'They hung up when they heard \u201cboat\u201d'],
};

/** The parts nothing can drive through: metres to the right of the middle, metres out in front, radius, height. All of them leave 8 m or more to get in and out by. */
const PARTS: Record<FindKind, readonly (readonly [right: number, front: number, r: number, h: number])[]> = {
  sock: [[0, 0, 2.6, 9.5]], fountain: [[0, 0, 4.6, 4]], court: [[-13.6, 0, 0.3, 4], [13.6, 0, 0.3, 4]], yarn: [],
  market: [-9, -3, 3, 9].flatMap((x) => [[x, -7.5, 1.5, 3], [x, 7.5, 1.5, 3]] as const),
  trucks: [-9, 0, 9].flatMap((x) => [-1.9, 0, 1.9].map((d) => [x + d, -7.5, 1.2, 3.2] as const)),
  drivein: Array.from({ length: 9 }, (_, i) => [(i - 4) * 2.1, -22, 0.9, 13] as const),
  bones: [-7.5, -5, -2.5, 0, 2.5, 5].map((x) => [x, -2, 1.1, 5] as const), fridges: [0, 1, 2, 3].map((i) => [Math.cos((i + 0.5) * Math.PI / 2) * 9, Math.sin((i + 0.5) * Math.PI / 2) * 9, 1.9, 5] as const), train: [-3, 0, 3].map((v) => [0, v - 3, 1.7, 7] as const),
  chess: [-6, -3, 0, 3, 6].flatMap((x) => [[x, -7.2, 1.2, 3], [x, 7.2, 1.2, 3]] as const), pins: [], piano: [], saucer: [[0, 0, 5, 4]], carousel: [[0, 0, 5.4, 5]], rocket: [[0, 0, 2.2, 14]], tub: [[-1.8, 0, 1.9, 3], [1.8, 0, 1.9, 3]], washer: [[0, -2.5, 3.2, 6.5]], slice: [[-2.2, 0, 1.6, 4], [1.6, 0, 1.8, 4]], lady: [[0, 0, 2.2, 11]],
  stage: [[-2, -3, 1.8, 5], [2, -3, 1.8, 5]], clamped: [[0, -1.5, 1.6, 3], [0, 1.5, 1.6, 3]], ducks: [], pigeon: [[0, 0, 1.9, 6]], cabs: [[0, 0, 2.2, 9]], apple: [[0, 0, 2.9, 6]], globe: [[0, 0, 3.2, 7]], hotdog: [[-2.4, 0, 1.4, 4], [0, 0, 1.4, 4], [2.4, 0, 1.4, 4]], cone: [[0, -1, 2.2, 8]], claw: [[0, -1, 1.9, 5]], gnomes: [], gator: [], phone: [[0, 0, 0.7, 2.6]],
};
/** What she has run into, in a notice. */
export const WHAT: Record<FindKind, string> = { sock: 'a very large sock', fountain: 'a fountain', market: 'a market stall', trucks: 'a food truck', court: 'a basketball hoop', drivein: 'a cinema screen', yarn: 'a ball of yarn',
  bones: 'a dinosaur', fridges: 'a fridge', train: 'the downtown local', chess: 'a chess piece', pins: 'a bowling pin', piano: 'a piano', saucer: 'a flying saucer', carousel: 'a merry-go-round', rocket: 'a rocket', tub: 'a bathtub', washer: 'a washing machine', slice: 'a rat', lady: 'a statue', stage: 'a theater', clamped: 'another boat with wheels', ducks: 'a duck', pigeon: 'a pigeon', cabs: 'a stack of taxis', apple: 'a big apple', globe: 'a snow globe', hotdog: 'a hot dog', cone: 'a traffic cone', claw: 'a claw machine', gnomes: 'a gnome', gator: 'an alligator', phone: 'a phone booth' };
export interface Solid { kind: FindKind; x: number; y: number; r: number; h: number; solid: true }
export const solids = (f: Find): Solid[] => PARTS[f.kind].map(([u, v, r, h]) => { const s = Math.sin(f.a), c = Math.cos(f.a); return { kind: f.kind, x: f.x + c * u + s * v, y: f.y - s * u + c * v, r, h, solid: true }; });
export const findsOf = (place: string): readonly Find[] => FINDS[place] ?? [];

/** The keys of the floor piano: how many, how wide each one is, and how far they reach out in front and behind. */ export const KEYS = 14, KEY = 1.25, KEY_L = 5;
/** Remembers which ones somebody has driven up to. */
export class Finder {
  readonly seen: Set<string>; private wait = 0;
  constructor(saved: string | null) { let l: unknown = null; try { l = JSON.parse(saved ?? '[]'); } catch { /* an old or broken save starts again */ } this.seen = new Set(Array.isArray(l) ? l.filter((k): k is string => typeof k === 'string') : []); }
  save() { return JSON.stringify([...this.seen]); }
  count(place: string) { return findsOf(place).filter((f) => this.seen.has(`${place}:${f.kind}`)).length; }
  /** The one she has just come up to for the first time, if any. Only on wheels: from the water none of them counts. A little while passes between two. */
  tick(place: string, x: number, y: number, ashore: boolean, dt: number): Find | null {
    this.wait -= dt; if (!ashore || this.wait > 0) return null; const f = findsOf(place).find((q) => Math.hypot(q.x - x, q.y - y) < ROOM[q.kind] + 12 && !this.seen.has(`${place}:${q.kind}`)); if (!f) return null;
    this.seen.add(`${place}:${f.kind}`); this.wait = 4; return f;
  }
}
