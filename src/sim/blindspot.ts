// Which side somebody at the wheel would want to glance at just now, as a car shows its side camera when you signal, and whether anyone is there.
import { CAMERAS } from './cameras.ts';
import type { Sim } from './sim.ts';

export type Side = -1 | 0 | 1;
/** The fisheye on each side. */
export const SIDE_CAM = { port: CAMERAS.findIndex((c) => c.name === 'Port, fisheye'), starboard: CAMERAS.findIndex((c) => c.name === 'Starboard, fisheye') };
/** Metres off her side that count as beside her, and how far astern and ahead of her ends. */
const OUT = 30, BACK = 22, FRONT = 8;

/** Metres of water between her and the nearest thing beside her on one side, from what she has seen. Infinity with nobody there. */
export function beside(sim: Sim, side: Side): number {
  const { boat: b, eyes, spec } = sim, sh = Math.sin(b.h), ch = Math.cos(b.h); let best = Infinity;
  for (const v of eyes.list) {
    const dx = v.x - b.x, dy = v.y - b.y, along = dx * sh + dy * ch, out = (dx * ch - dy * sh) * side; if (out <= 0) continue; const a = v.h - b.h, wide = (Math.abs(Math.sin(a)) * v.len + Math.abs(Math.cos(a)) * v.beam) / 2, long = (Math.abs(Math.cos(a)) * v.len + Math.abs(Math.sin(a)) * v.beam) / 2;
    if (along + long < -spec.length / 2 - BACK || along - long > spec.length / 2 + FRONT) continue; best = Math.min(best, Math.max(0, out - wide - spec.beam / 2));
  }
  return best < OUT ? best : Infinity;
}
/** The side she is moving over to: port is -1, starboard 1, and 0 when she is going straight on. */
export function movingTo(sim: Sim): Side {
  const { ap, boat: b } = sim, sign = (n: number, least: number): Side => (n > least ? 1 : n < -least ? -1 : 0), right = (x: number, y: number) => x * Math.cos(b.h) - y * Math.sin(b.h);
  if (sim.ashore || sim.over || sim.anchor) return 0;
  if (ap.engaged) {
    const berth = ap.phase === 'undock' ? sim.home : ap.goal?.mode === 'dock' ? ap.goal.berth : null;
    if (berth && ap.phase === 'undock') return sign(right(berth.ox, berth.oy), 0.3); if (berth && (ap.phase === 'align' || ap.phase === 'dock')) return sign(right(-berth.ox, -berth.oy), 0.3);
    return ap.phase === 'cruise' && ap.lastFrame && sim.speedKn > 2 ? sign(ap.lastFrame.offset - ap.offset, 8) : 0;
  }
  if (sim.moored || sim.tying) return 0;
  return sign(b.sway, 0.35) || (sim.speedKn > 2 ? sign(b.rudder, 0.4) : 0);
}
/** Keeps the view up for a moment after the reason for it has gone, so it never flickers, and brings it up for whoever comes close alongside. */
export class BlindSpot {
  side: Side = 0; /** Metres to whoever is there. */ gap = Infinity; private hold = 0; private since = 0;
  /** `dt` is the player's own time. */
  tick(sim: Sim, dt: number): Side {
    let want = movingTo(sim); if (!want && sim.speedKn > 1.5 && !sim.ashore && !sim.moored && !sim.over) { const p = beside(sim, -1), s = beside(sim, 1); if (Math.min(p, s) < 9) want = p < s ? -1 : 1; }
    this.since = want ? this.since + dt : 0; if (want && (want === this.side || this.since > 0.12)) { if (want !== this.side && this.side && this.hold > 1) this.hold -= dt * 4; else { this.side = want; this.hold = 2.2; } } else if ((this.hold -= dt) <= 0) this.side = 0;
    this.gap = this.side ? beside(sim, this.side) : Infinity; return this.side;
  }
}
