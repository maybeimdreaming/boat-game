// A few things worth coming across in each city, on open ground beside a street. Where they are is in finds.json, which tools/finds.ts works out
// from the maps: run it again after changing a place. src/render/real/finds.ts draws them.
import list from './finds.json' with { type: 'json' };

/** A statue of a sock, a fountain in a square, a market, food trucks, a basketball court, a drive-in cinema, and a very large ball of yarn. */
export type FindKind = 'sock' | 'fountain' | 'market' | 'trucks' | 'court' | 'drivein' | 'yarn';
export interface Find { kind: FindKind; x: number; y: number; /** The way it faces, as a compass bearing: towards the street. */ a: number }
/** How much open ground each one takes up, from the middle, in metres. */
export const ROOM: Record<FindKind, number> = { sock: 10, fountain: 12, market: 15, trucks: 14, court: 16, drivein: 28, yarn: 8 };
export const FINDS = list as unknown as Readonly<Record<string, readonly Find[] | undefined>>;
/** Radius of the ball of yarn. */ export const YARN = 3.2;

/** The parts nothing can drive through: metres to the right of the middle, metres out in front, radius, height. All of them leave 8 m or more to get in and out by. */
const PARTS: Record<FindKind, readonly (readonly [right: number, front: number, r: number, h: number])[]> = {
  sock: [[0, 0, 2.6, 9.5]], fountain: [[0, 0, 4.6, 4]], court: [[-13.6, 0, 0.3, 4], [13.6, 0, 0.3, 4]], yarn: [],
  market: [-9, -3, 3, 9].flatMap((x) => [[x, -7.5, 1.5, 3], [x, 7.5, 1.5, 3]] as const),
  trucks: [-9, 0, 9].flatMap((x) => [-1.9, 0, 1.9].map((d) => [x + d, -7.5, 1.2, 3.2] as const)),
  drivein: Array.from({ length: 9 }, (_, i) => [(i - 4) * 2.1, -22, 0.9, 13] as const),
};
/** What she has run into, in a notice. */
export const WHAT: Record<FindKind, string> = { sock: 'a very large sock', fountain: 'a fountain', market: 'a market stall', trucks: 'a food truck', court: 'a basketball hoop', drivein: 'a cinema screen', yarn: 'a ball of yarn' };
export interface Solid { kind: FindKind; x: number; y: number; r: number; h: number; solid: true }
export const solids = (f: Find): Solid[] => PARTS[f.kind].map(([u, v, r, h]) => { const s = Math.sin(f.a), c = Math.cos(f.a); return { kind: f.kind, x: f.x + c * u + s * v, y: f.y - s * u + c * v, r, h, solid: true }; });
export const findsOf = (place: string): readonly Find[] => FINDS[place] ?? [];
