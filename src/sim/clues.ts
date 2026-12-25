// The hunt for the artifact: what a place has to say about it. SPOILERS: the files in clues/ hold every answer.
//
// Each place has one file, clues/<place>.ts, and joins the hunt by being listed here. The code is as long as the list:
// three digits a place, in this order. List a place only once players can really go there, or they would be left needing
// a clue from a map they cannot open. Progress is kept by `id`, so places can be added, reordered or taken away later
// without upsetting anyone's save, and a compartment that has been opened stays open.
import { FOGHORN } from './clues/foghorn.ts';
import { FLAMINGO } from './clues/flamingo.ts';
import { LEAKS } from './clues/great-leaks.ts';
import { EMPIRE } from './clues/empire-harbor.ts';

/** Somewhere to look: tied up at a named harbor, or passing within `r` metres of a point. */
export type Where = { dock: string } | { x: number; y: number; r: number };
export interface Lead {
  /** What the log says before it is found, and a plainer version for anyone who asks for a hint. */
  lead: string; hint: string;
  at: Where;
  /** Who or what had it, and what it said. */
  from: string; note: string;
}
export interface PlaceClue {
  id: string; /** `meta.name` of the map it belongs to. */ map: string; name: string;
  /** Found in order: each one sends you to the next. */
  leads: Lead[];
  /** What the notes add up to. Any of the answers will do; capitals, spaces and "a" or "the" don't matter. */
  ask: string; answers: string[]; hint: string;
  /** Three digits: this place's part of the code. */
  digits: string;
}
export const CLUES: readonly PlaceClue[] = [FOGHORN, FLAMINGO, LEAKS, EMPIRE];
