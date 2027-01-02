// The one place that writes the game being played, and the only way from one game to another.
//
// A page keeps writing its game down: every few seconds, when it is hidden and as it closes. Opening a save, starting
// afresh or deleting one changes that same storage and then leaves the page, so a page that did not know it had been
// left wrote its own trip back over the new one. Here a page that has been left can't write at all, whoever asks.
import { PLACES } from './places.ts';
import type { PlaceInfo } from './places.ts';
import { activeSlot, collectCareerKeys, deleteFromTitle, deleteSlot, firstEmptySlot, homeless, isCareerKey, livePlayed, movedOn, mostRecentSlot, readSlot, replaceLive, setActiveSlot, slotKey, switchGame, unreadable, writeSlot } from './sim/slots.ts';
import type { SaveSlotMeta, SlotId, SlotStorage } from './sim/slots.ts';

/** Which page has the game: the last one that somebody began to play in. */
export const PAGE_KEY = 'slot.page';
/** Why something was not done. `full`: the browser's storage is full or switched off. `elsewhere`: the game went on in another tab. `gone`: nothing in that slot. `unkept`: the game being played has no slot, and there is none free for it. `room`: it is being played in a room with others, where there is no saving or loading. */
export type Fault = 'full' | 'elsewhere' | 'gone' | 'unkept' | 'room';
export type Meta = Omit<SaveSlotMeta, 'slot' | 'savedAt'>;
/** What stays found after giving up the boat, as it does when starting over on the spot: the hunt, the sights, and how he looks. */
const KEPT = ['hunt', 'finds', 'me'] as const;

export interface CareerHost {
  /** The browser's storage. `setItem` throws when it is full. */
  storage: SlotStorage; places?: readonly PlaceInfo[];
  /** Writes the whole game down through `set`, just before it goes into a slot. Only asked of a page that is being played. */ write: () => void;
  /** What the slot card says about the game on this page. */ meta: () => Meta;
  /** Whether the game on this page has ended. An ended game never goes over a save by itself. */ ended: () => boolean;
  /** Whether it is played in a room with others. No slot is read or written there. */ room: () => boolean;
  /** Leaves this page for another. */ go: (place: string, params: Record<string, string>) => void;
  /** Called once when another tab has taken the game over. */ lost: () => void;
  /** Called once when the game can't be written down. */ failed: () => void;
}

/** The game somebody plays in a room. It starts from nothing, and has nothing to do with their own: it lives in this tab, so that loading the page again carries on, and is gone once the room is left. */
export class RoomGame implements SlotStorage {
  private map: Map<string, string>; private tab: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  /** `goesOn`: this tab was in the same room a moment ago. `look` is how the player's own skipper looks, who comes along. */
  constructor(tab: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null, goesOn: boolean, look: string | null) {
    this.tab = tab; let was: Record<string, string> = {}; if (goesOn) try { was = JSON.parse(tab?.getItem(ROOM_KEY) ?? '{}') as Record<string, string>; } catch { /* from nothing, then */ }
    this.map = new Map(Object.entries(was).filter(([, v]) => typeof v === 'string')); if (look !== null && !this.map.has('me')) this.map.set('me', look); this.keep();
  }
  private keep() { try { this.tab?.setItem(ROOM_KEY, JSON.stringify(Object.fromEntries(this.map))); } catch { /* it lasts as long as the page */ } }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.map.get(k) === v) return; this.map.set(k, v); this.keep(); }
  removeItem(k: string) { if (this.map.delete(k)) this.keep(); }
  clear() { this.map.clear(); try { this.tab?.removeItem(ROOM_KEY); } catch { /* private mode */ } }
}
const ROOM_KEY = 'room.game';

export class Career {
  /** `title`: nobody is playing yet, and the page writes nothing by itself. `left`: on its way out. */
  state: 'title' | 'playing' | 'left' = 'title';
  private h: CareerHost; private id = Math.random().toString(36).slice(2) + Date.now().toString(36); private places: readonly PlaceInfo[]; private opened: string; private told = { lost: false, failed: false }; private bad = false;
  constructor(h: CareerHost) { this.h = h; this.places = h.places ?? PLACES; this.opened = this.print(); }

  /** The live game in one string, without what the title screen itself can change. */
  private print() { const { me: _, place: __, ...k } = collectCareerKeys(this.h.storage, this.places); return JSON.stringify(k); }
  /** Whether the game went on somewhere else since this page read it. A title left open in another tab must not go on from an old position. */
  get stale() { return this.print() !== this.opened; }
  /** Whether something of the game could not be written down. */
  get failing() { return this.told.failed; }
  /** The slot the live game belongs to. */
  get slot() { return activeSlot(this.h.storage); }

  /** Somebody plays here now, so this page has the game and any other lets go of it. */
  play() { if (this.state === 'left') return; this.state = 'playing'; this.claim(); }
  private claim() { const s = this.h.storage; try { s.setItem(PAGE_KEY, this.id); } catch { s.removeItem(PAGE_KEY); /* full: better nobody's than somebody else's */ } }
  /** Whether this page still has the game. */
  get mine() { const at = this.h.storage.getItem(PAGE_KEY); return at === null || at === this.id; }
  /** Call when the storage changed under this page, or it comes back from the background. */
  check(): boolean { if (this.state !== 'playing' || this.mine) return true; if (!this.told.lost) { this.told.lost = true; this.h.lost(); } return false; }

  /** Writes one thing of the game down, under its stored name `key`. `k` is its plain name. False if it was not. */
  set(k: string, key: string, v: string): boolean {
    if (this.state === 'left' || (this.state === 'title' && k !== 'me') || !this.check()) return false;
    try { this.h.storage.setItem(key, v); return true; } catch { this.bad = true; if (!this.told.failed) { this.told.failed = true; this.h.failed(); } return false; }
  }

  /** Saves the game into `slot`, which becomes the one it is in. */
  save(slot: SlotId): Fault | null {
    if (this.h.room()) return 'room'; if (this.state === 'left' || !this.check()) return 'elsewhere';
    this.bad = false; if (this.state === 'playing') this.h.write(); if (this.bad) return 'full';
    return writeSlot(this.h.storage, slot, this.h.meta(), this.places) ? null : 'full';
  }
  /** Gives the live game its slot, if it should have one and hasn't. */
  settle() { const n = homeless(this.h.storage, this.places); if (n !== null) writeSlot(this.h.storage, n, this.h.meta(), this.places); }
  /** A new game shows up in its slot from the start. */
  seed() { const n = this.slot; if (n !== null) writeSlot(this.h.storage, n, this.h.meta(), this.places); }

  /** Where the live game would be kept before another one opens: its own slot, or the first empty one. Null if nothing needs keeping. */
  private keepIn(target: SlotId | null): SlotId | null | 'unkept' {
    const s = this.h.storage, at = this.slot; if (this.h.ended() || (at !== null && at === target)) return null;
    if (this.state === 'title' ? !livePlayed(s, this.places) || (at !== null && !movedOn(s, at, this.places)) : false) return null;
    if (at !== null) return at; const free = firstEmptySlot(s); return free === null || free === target ? 'unkept' : free;
  }
  /** Whether opening `slot` loses something: what was done since it was saved, if it is the one being played, or a game that fits in no slot. */
  loses(slot: SlotId): boolean { return !this.h.ended() && (this.slot === slot ? movedOn(this.h.storage, slot, this.places) : this.keepIn(slot) === 'unkept'); }

  /** The door from one game to another. The game being left goes into its own slot first. From then on this page writes nothing, and if the switch fails it goes on as if nothing had happened. */
  private leave(target: SlotId | null, act: () => { place: string; params: Record<string, string> } | Fault, keep = true, sure = false): Fault | null {
    if (this.state === 'left') return null; if (this.h.room()) return 'room'; if (!this.check()) return 'elsewhere';
    const into = keep ? this.keepIn(target) : null; if (into === 'unkept') { if (!sure) return 'unkept'; } else if (into !== null) { const f = this.save(into); if (f) return f; }
    const was = this.state, slot = this.slot; this.state = 'left'; const to = act();
    if (typeof to === 'string') { this.state = was; setActiveSlot(this.h.storage, slot); return to; }
    this.claim(); this.h.go(to.place, to.params); return null;
  }
  /** Opens a save, exactly as it was saved. `sure`: also if that loses the game being played. */
  load(slot: SlotId, sure = false): Fault | null {
    const d = readSlot(this.h.storage, slot); if (!d) return 'gone';
    return this.leave(slot, () => (switchGame(this.h.storage, { do: 'load', slot }, this.places) ? { place: d.meta.placeId, params: { title: '0' } } : 'full'), true, sure);
  }
  /** Starts afresh in `slot`. What was in it goes at once. */
  begin(place: string, slot: SlotId, sure = false): Fault | null {
    return this.leave(slot, () => { switchGame(this.h.storage, { do: 'new', slot, place }, this.places); return { place, params: { title: '0', newgame: '1' } }; }, true, sure);
  }
  /** Deletes a save. The one in use can only go from the title screen, where the next one takes its place. */
  remove(slot: SlotId, here: string): Fault | null {
    const s = this.h.storage; if (this.h.room()) return 'room'; if (!this.check()) return 'elsewhere';
    if (this.state !== 'title') { if (this.slot === slot) return 'elsewhere'; deleteSlot(s, slot); return null; }
    if ((this.slot ?? slot) !== slot) { deleteSlot(s, slot); return null; }
    return this.leave(slot, () => { deleteFromTitle(s, slot, this.places); return { place: mostRecentSlot(s)?.meta.placeId ?? here, params: {} }; }, false);
  }
  /** Saves and goes to the title screen. A game with no slot gets the first empty one, or stays as it is and is there to go on with. `sure`: also if it can't be saved. */
  toTitle(here: string, sure = false): Fault | null {
    if (this.state === 'left') return null;
    if (this.state === 'playing' && this.check()) { const n = this.h.ended() || this.h.room() ? null : this.slot ?? firstEmptySlot(this.h.storage), f = n === null ? null : this.save(n); if (f && !sure) return f; if (n === null) this.h.write(); } // in another tab by now: the title shows that one
    this.exit(here); return null;
  }
  /** To the title screen from a page that has nothing left to save. */
  exit(here: string) { this.state = 'left'; this.h.go(here, {}); }
  /** Starts this page again with the game as it is now in the storage, and goes straight on. */
  reopen(here: string) { if (this.state === 'left') return; this.state = 'left'; this.claim(); this.h.go(this.h.storage.getItem('place') ?? here, { title: '0' }); }
  /** Saves before the window closes. The answer is the slot it is in, or null if it has none. */
  quit(): { slot: SlotId | null; fault: Fault | null } {
    const s = this.h.storage; let n = this.slot; if (this.h.ended()) return { slot: null, fault: null }; if (this.h.room()) { this.h.write(); this.state = 'left'; return { slot: null, fault: null }; } if (this.state === 'title' && (!livePlayed(s, this.places) || (n !== null && !movedOn(s, n, this.places)))) return { slot: readSlot(s, n ?? 1) ? n : null, fault: null };
    n ??= firstEmptySlot(s); if (n === null) { if (this.state === 'playing') this.h.write(); return { slot: null, fault: null }; }
    const fault = this.save(n); if (!fault) this.state = 'left'; return { slot: n, fault };
  }
  /** Giving up the boat ends this game, and nothing of it goes over a save. The last save is opened again, or the next best one, or there is no game at all. What was found on the way stays found if it is the same game. */
  giveUp(here: string): Fault | null {
    const s = this.h.storage, at = this.slot; return this.leave(null, () => {
      const last = mostRecentSlot(s), found = Object.fromEntries(KEPT.map((k) => [k, s.getItem(k)])); if (!last) { switchGame(s, { do: 'new', slot: 0, place: here }, this.places); return { place: here, params: {} }; }
      if (!switchGame(s, { do: 'load', slot: last.meta.slot }, this.places)) return 'full';
      if (last.meta.slot === at) for (const k of KEPT) if (found[k] !== null) try { s.setItem(k, found[k]!); } catch { /* as it was saved, then */ }
      return { place: last.meta.placeId, params: {} };
    }, false);
  }
  /** Takes on the game in a save code. The one being played stays in its own slot if there is an empty one for the newcomer, and is replaced if not. */
  adopt(data: Readonly<Record<string, string>>, here: string): Fault | null {
    const s = this.h.storage, free = firstEmptySlot(s), at = this.slot, slot: SlotId = free ?? at ?? 1;
    return this.leave(slot, () => {
      const old = collectCareerKeys(s, this.places), keys: Record<string, string> = {}; for (const k of ['me', 'story', 'place', 'hour']) if (old[k] !== undefined) keys[k] = old[k]; for (const [k, v] of Object.entries(data)) if (isCareerKey(k)) keys[k] = v; keys.story ??= '1'; // whoever has a code has heard it
      if (!PLACES.some((p) => p.id === keys.place)) keys.place = here; if (!replaceLive(s, keys, this.places)) return 'full';
      s.removeItem(slotKey(slot)); setActiveSlot(s, slot); return { place: keys.place, params: { title: '0' } }; // the next page gives it its slot
    }, true, true);
  }
  /** Whether a slot holds something that this version can't read. */
  unreadable(slot: SlotId) { return unreadable(this.h.storage, slot); }
}

/** What to tell somebody, in a sentence or two. */
export const excuse = (f: Fault, slot: SlotId | null = null): string => ({
  full: `Couldn\u2019t save. This browser\u2019s storage is full or switched off${slot ? `, so Slot ${slot} still holds what it had` : ''}. Deleting a save you don\u2019t need makes room.`,
  elsewhere: 'Not saved here. The game is open in another tab, and only the newest one saves.',
  gone: 'There is no save in that slot any more.',
  room: 'There is no saving or loading in a room.',
  unkept: 'The game you are playing is in none of the slots, and there is no empty one for it. Press again to go on without it.',
})[f];
