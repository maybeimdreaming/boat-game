// Everything charted that stands still in the water, filed so that the question "how far to the nearest one" costs next to nothing.
// Self-driving asks it thousands of times each time it looks ahead, and nearly always there is nothing there.
import { solidsNear } from './contact.ts';
import type { Solid } from './contact.ts';
import { marinaPilings } from './stations.ts';
import type { World } from './world.ts';

/** The side of a square, and how far from its edge a rock is still listed in it, both in metres. */
export const ROCK_CELL = 32, ROCK_REACH = 16;
export interface RockBook { readonly all: readonly Solid[]; /** By square: each rock that comes within ROCK_REACH of any spot in it. */ readonly by: ReadonlyMap<number, readonly Solid[]> }
export const rockKey = (x: number, y: number) => (Math.floor(y / ROCK_CELL) + 20000) * 40000 + Math.floor(x / ROCK_CELL) + 20000;
const books = new WeakMap<World, RockBook>();
export function rockBook(w: World): RockBook {
  let b = books.get(w); if (b) return b; const all: Solid[] = [...solidsNear(w, 0, 0, Math.max(w.halfX, w.halfY) + 2000), ...marinaPilings(w)], by = new Map<number, Solid[]>();
  for (const q of all) { const m = q.r + ROCK_REACH; for (let i = Math.floor((q.x - m) / ROCK_CELL); i <= Math.floor((q.x + m) / ROCK_CELL); i++) for (let j = Math.floor((q.y - m) / ROCK_CELL); j <= Math.floor((q.y + m) / ROCK_CELL); j++) { const k = rockKey((i + 0.5) * ROCK_CELL, (j + 0.5) * ROCK_CELL), l = by.get(k); if (l) l.push(q); else by.set(k, [q]); } }
  books.set(w, (b = { all, by })); return b;
}
