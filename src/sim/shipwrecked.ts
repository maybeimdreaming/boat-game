// The man on the shore beside the wrecked cutter. He built her with a lot of help, and he has something to say to anybody who comes close.
import type { Look } from './look.ts';
import type { Sim } from './sim.ts';
import type { Text } from './texts.ts';
import type { World } from './world.ts';

export const HIS_LOOK: Look = { head: 'person', skin: 0xdfa67e, hair: 0x3b2417, eyes: 0x4a3220, style: 'short', beard: true, glasses: true, hat: 'none', sock: 0xf3ead8, stripe: 0xe23a2b, stripe2: 0x2f7bff, top: 0xe8772e, legs: 0x2a3547, build: 1, height: 1 };
/** Where he sits, how high the sand is there, and his heading: out to sea, past the stern. */
export interface Seat { x: number; y: number; h: number; a: number }
/** How close she comes before he speaks, and how far off she has to go before he does so again, in metres. */
export const EARSHOT = 130, GONE = 400;
/** Clear of the hull, on the first dry sand up from the water. */
export function seat(w: World): Seat | null {
  const s = (w.meta.sights ?? []).find((o) => o.k === 'cutter'); if (!s) return null; const c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0);
  for (let d = -50; d < 60; d++) { const x = s.x + c * d - q * 24, y = s.y + q * d + c * 24, h = w.height(x, y); if (h > 0.7) return { x, y, h, a: Math.atan2(-c - q * 0.5, -q + c * 0.5) }; }
  return null;
}

/** Where a boat can float close by with a view of him and the ship, with the beach to port of her bow. The link `?from=wreck` starts there. */
export function offshore(w: World): { x: number; y: number; h: number } | null {
  const s = seat(w); if (!s) return null; let best = null, m = Infinity;
  for (let d = 50; d <= 110; d += 5) for (let t = -1; t <= 1; t += 0.1) { const x = s.x + Math.sin(s.a + t) * d, y = s.y + Math.cos(s.a + t) * d, k = Math.abs(d - 80) + Math.abs(t) * 20; if (k < m && w.reachable(x, y) && w.clearance(x, y) > 15) { m = k; best = { x, y, h: Math.atan2(s.x - x, s.y - y) + 0.28 }; } }
  return best;
}

const WHO = 'Guy on the beach';
/** One lot for each time she comes by. The first is always the same. */
export const LINES: readonly (readonly string[])[] = [
  ['My AI told me it would work... it was supposed to be perfect...', 'I asked if she was seaworthy. It said \u201cGreat question!\u201d'],
  ['It says it sees the problem now. It has said that eleven times.'],
  ['All the tests passed. There was one test. It was \u201cis this a boat\u201d.'],
  ['It apologized. Then it built the same boat again.'],
];
export class Shipwrecked {
  readonly at: Seat | null; private near = false; private n = 0;
  constructor(w: World) { this.at = seat(w); }
  /** What he says now, which is nearly always nothing. */
  tick(sim: Sim): Text[] {
    if (!this.at || sim.over) return []; const d = Math.hypot(sim.boat.x - this.at.x, sim.boat.y - this.at.y);
    if (this.near) { if (d > GONE) this.near = false; return []; } if (d > EARSHOT) return [];
    this.near = true; return LINES[this.n++ % LINES.length].map((text, i) => ({ who: WHO, text, ...(i && { after: i * 7 }) }));
  }
}
