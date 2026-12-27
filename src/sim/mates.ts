// Other players' boats, as the simulation meets them. Each player's game moves their own boat and nobody else's, so a crash is shared out:
// whoever feels it first takes their own half and sends the other half over (see Fleet.hit and server/sailing.ts).
import type { BoatId, BoatSpec } from './boats.ts';
import { boatById } from './boats.ts';
import { strike } from './damage.ts';
import type { Body, Zone } from './damage.ts';
import type { Vessel } from './traffic.ts';

/** How time runs in a room, for everyone in it. Boats only meet fairly if a second is as long for one as for the other. The server hands this out. */
export const ROOM_RATE = 1;

/** One player's boat: `tied` while at a dock, where nobody can hurt her, and `lost` once her trip is over. */
export interface MateState { id: number; name: string; boat: BoatId; x: number; y: number; z: number; h: number; vx: number; vy: number; tied: boolean; lost: boolean }
export interface Mate { id: number; spec: BoatSpec; z: number; tied: boolean; lost: boolean; /** She has been clear of us at least once. Two players often start on the same berth, and must not blow up there. */ solid: boolean }
/** Half of a crash. Energy in joules, a shove in kg m/s east and north, and where it landed: metres ahead of and to starboard of the middle of whoever is hit. */
export interface Blow { j: number; px: number; py: number; ahead: number; across: number; kn: number }
export type MateBoat = Vessel & { mate: Mate };

/** Between players a blow does this much of what it does elsewhere, or the first ram would sink both. */
const CLASH = 0.35;
/** The bow is built for it: whoever rams comes off better than whoever is rammed. */
const STEM = 0.5;
/** The most of a sound hull that one blow can take. */
export const MOST = 0.4;
/** Reports of the same crash, one from each game, come within this many seconds of game time, which can run several times faster than the network. */
const SAME = 4;
const HULL_J = 300_000, HARD = 0.9;

/** A blow from another player on one side of `b`. `scale` is above 1 for a weak hull and below for a strong one. Returns the hull health it cost. */
export function clash(b: Body, joules: number, zone: Zone, scale: number): number {
  return strike(b, Math.min(joules * CLASH * (zone === 'bow' ? STEM : 1) * scale, (MOST * HULL_J) / HARD), zone, HARD, false);
}

export class Mates {
  readonly list: MateBoat[] = [];
  /** True while in a room, even an empty one. */
  on = false;
  /** Called with the other half of a crash. */
  send: ((to: number, blow: Blow) => void) | null = null;
  private dealt = new Map<number, { t: number; j: number }>();

  /** Where everyone is now, as drawn. */
  sync(all: readonly MateState[]) {
    for (let i = this.list.length - 1; i >= 0; i--) { const id = this.list[i].mate.id; if (!all.some((p) => p.id === id)) { this.list.splice(i, 1); this.dealt.delete(id); } }
    for (const p of all) {
      const spec = boatById(p.boat); let v = this.list.find((q) => q.mate.id === p.id);
      if (!v) { v = { id: -5000 - p.id, kind: 'powerboat', x: p.x, y: p.y, h: 0, spd: 0, vx: 0, vy: 0, len: 0, beam: 0, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false, mate: { id: p.id, spec, z: 0, tied: false, lost: false, solid: false } }; this.list.push(v); }
      const m = v.mate; if (Math.hypot(p.x - v.x, p.y - v.y) > 80 || v.name !== p.name) m.solid = false; // launched somewhere else, perhaps on top of us
      Object.assign(m, { spec, z: p.z, tied: p.tied, lost: p.lost });
      Object.assign(v, { x: p.x, y: p.y, h: p.h, vx: p.vx, vy: p.vy, spd: Math.hypot(p.vx, p.vy), len: spec.length, beam: spec.beam, name: p.name });
    }
  }
  clear() { this.list.length = 0; this.dealt.clear(); this.on = false; this.send = null; }
  /** Our boat has been put somewhere else: nobody is solid until they are clear of her. */
  ghost() { for (const v of this.list) v.mate.solid = false; }
  /** How much of a crash with player `id` has not been counted yet. Both games report every crash, and only the harder report counts. */
  fresh(id: number, joules: number, t: number): number {
    const e = this.dealt.get(id); if (!e || t - e.t > SAME) { this.dealt.set(id, { t, j: joules }); return joules; }
    const more = Math.max(0, joules - e.j); e.j += more; return more;
  }
  find(id: number) { return this.list.find((v) => v.mate.id === id) ?? null; }
}
