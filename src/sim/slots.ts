// 3-Slot Career Save System (pure persistence layer, zero DOM, 100% unit-testable).
import { PLACES, keyFor } from '../places.ts';
import type { PlaceInfo } from '../places.ts';
import { boatById } from './boats.ts';
import type { BoatId } from './boats.ts';

export const SLOT_IDS = [1, 2, 3] as const;
export type SlotId = (typeof SLOT_IDS)[number];

export const ACTIVE_SLOT_KEY = 'slot.active';
export const slotKey = (id: SlotId) => `slot.${id}`;

/** Global career keys captured per save slot (user preferences like sound/view/day remain global). */
export const CAREER_GLOBAL_KEYS = [
  'cash',
  'debts',
  'garage',
  'hunt',
  'logbook',
  'me',
  'ridden',
  'reviews',
  'plan',
  'boat',
  'deckster',
  'eggs',
  'gigs',
  'finds',
  'story',
  'place',
  'odo',
  'best',
  'hour',
] as const;

/** Per-place keys captured across every map in PLACES. */
export const CAREER_PLACE_KEYS = ['last', 'recent', 'trip', 'owed', 'ride'] as const;

/** Written only once somebody has really played. `trip`, `garage` and the like don't count: the game writes those itself while it first loads. */
const PLAYED_KEYS = ['story', 'cash', 'ridden', 'logbook', 'hunt', 'odo'] as const;
const PLAYED_PLACE_KEYS = ['last', 'recent'] as const;

export interface SlotStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveSlotMeta {
  slot: SlotId;
  savedAt: number;
  placeId: string;
  placeName: string;
  boatId: BoatId;
  boatName: string;
  cash: number;
  moneyOn: boolean;
  rank: string;
  odoNm: number;
  ownedBoats: number;
  harbors: number;
  dockName: string;
}

export interface SaveSlotData {
  v: 1;
  meta: SaveSlotMeta;
  keys: Record<string, string>;
}

const isSlotId = (n: number): n is SlotId => n === 1 || n === 2 || n === 3;

/** Returns every global and per-place localStorage key that belongs to a career save. */
export function allCareerKeys(places: readonly PlaceInfo[] = PLACES): string[] {
  const out: string[] = [...CAREER_GLOBAL_KEYS];
  for (const p of places) {
    for (const k of CAREER_PLACE_KEYS) {
      out.push(keyFor(p, k));
    }
  }
  return out;
}

const some = (v: string | null | undefined) => v !== undefined && v !== null && v !== '' && v !== '0';
/** Whether anybody has played this save. An old fault filled a slot before the first game, and New Game fills one before the story is over. */
const played = (m: Partial<SaveSlotMeta>, keys: Record<string, string>) => Number(m.odoNm) > 0 || Number(m.harbors) > 0 || Number(m.ownedBoats) > 1 || PLAYED_KEYS.some((k) => some(keys[k])) || Object.keys(keys).some((k) => PLAYED_PLACE_KEYS.some((p) => k === p || k.startsWith(`${p}.`)) && some(keys[k]));

/** Reads and validates a single save slot, returning null if empty, corrupt or never played. */
export function readSlot(storage: SlotStorage, slot: SlotId): SaveSlotData | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(slotKey(slot));
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveSlotData>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return null;
    const m = parsed.meta as Partial<SaveSlotMeta> | undefined;
    if (!m || typeof m !== 'object') return null;
    if (typeof m.placeId !== 'string' || typeof m.placeName !== 'string' || typeof m.boatName !== 'string') return null;
    if (typeof m.savedAt !== 'number' || !Number.isFinite(m.savedAt)) return null;
    const rawKeys = parsed.keys;
    if (!rawKeys || typeof rawKeys !== 'object' || Array.isArray(rawKeys)) return null;
    const keys: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawKeys as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof v === 'string') keys[k] = v;
    }
    if (!played(m, keys)) return null;
    return {
      v: 1,
      meta: {
        slot,
        savedAt: m.savedAt,
        placeId: m.placeId,
        placeName: m.placeName,
        boatId: boatById(typeof m.boatId === 'string' ? m.boatId : null).id,
        boatName: m.boatName,
        cash: typeof m.cash === 'number' && Number.isFinite(m.cash) ? m.cash : 0,
        moneyOn: m.moneyOn !== false,
        rank: typeof m.rank === 'string' && m.rank ? m.rank : 'Deckhand',
        odoNm: typeof m.odoNm === 'number' && Number.isFinite(m.odoNm) && m.odoNm >= 0 ? m.odoNm : 0,
        ownedBoats: typeof m.ownedBoats === 'number' && Number.isFinite(m.ownedBoats) ? Math.max(1, Math.min(4, Math.floor(m.ownedBoats))) : 1,
        harbors: typeof m.harbors === 'number' && Number.isFinite(m.harbors) ? Math.max(0, Math.floor(m.harbors)) : 0,
        dockName: typeof m.dockName === 'string' ? m.dockName : '',
      },
      keys,
    };
  } catch {
    return null;
  }
}

/** Lists all 3 save slots in order `[slot1, slot2, slot3]`. */
export function listSlots(storage: SlotStorage): [SaveSlotData | null, SaveSlotData | null, SaveSlotData | null] {
  return [readSlot(storage, 1), readSlot(storage, 2), readSlot(storage, 3)];
}

/** Reads the currently active slot ID (1..3), or null if unset. */
export function activeSlot(storage: SlotStorage): SlotId | null {
  try {
    const n = Number(storage.getItem(ACTIVE_SLOT_KEY));
    return isSlotId(n) ? n : null;
  } catch {
    return null;
  }
}

/** Sets or clears the active slot marker. */
export function setActiveSlot(storage: SlotStorage, slot: SlotId | null) {
  try {
    if (slot === null) storage.removeItem(ACTIVE_SLOT_KEY);
    else storage.setItem(ACTIVE_SLOT_KEY, String(slot));
  } catch {
    /* private mode */
  }
}

/** Returns the best save to Continue: active slot if populated, else most recently saved slot. */
export function mostRecentSlot(storage: SlotStorage): SaveSlotData | null {
  const act = activeSlot(storage);
  if (act !== null) {
    const data = readSlot(storage, act);
    if (data) return data;
  }
  let best: SaveSlotData | null = null;
  for (const s of listSlots(storage)) {
    if (s && (!best || s.meta.savedAt > best.meta.savedAt)) best = s;
  }
  return best;
}

/** Returns the first empty slot ID (1..3), or null when all 3 slots are occupied. */
export function firstEmptySlot(storage: SlotStorage): SlotId | null {
  for (const id of SLOT_IDS) {
    if (!readSlot(storage, id)) return id;
  }
  return null;
}

/** Captures all currently present career keys from live storage. */
export function collectCareerKeys(storage: SlotStorage, places: readonly PlaceInfo[] = PLACES): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of allCareerKeys(places)) {
    try {
      const v = storage.getItem(k);
      if (v !== null) out[k] = v;
    } catch {
      /* private mode */
    }
  }
  return out;
}

/** Writes the live career state into `slot` and marks it active. */
export function writeSlot(
  storage: SlotStorage,
  slot: SlotId,
  meta: Omit<SaveSlotMeta, 'slot' | 'savedAt'> & { savedAt?: number },
  places: readonly PlaceInfo[] = PLACES,
): SaveSlotData {
  const keys = collectCareerKeys(storage, places);
  if (!keys.place && meta.placeId) keys.place = meta.placeId;
  const data: SaveSlotData = {
    v: 1,
    meta: {
      ...meta,
      slot,
      savedAt: meta.savedAt ?? Date.now(),
    },
    keys,
  };
  try {
    storage.setItem(slotKey(slot), JSON.stringify(data));
    storage.setItem(ACTIVE_SLOT_KEY, String(slot));
  } catch {
    /* private mode */
  }
  return data;
}

/** Clears all live career keys (preserving global user options like sound, view, day length). */
export function clearCareerLive(
  storage: SlotStorage,
  places: readonly PlaceInfo[] = PLACES,
  targetSlot?: SlotId | null,
  startPlaceId?: string,
) {
  for (const k of allCareerKeys(places)) {
    try {
      storage.removeItem(k);
    } catch {
      /* private mode */
    }
  }
  if (startPlaceId) {
    try {
      storage.setItem('place', startPlaceId);
    } catch {
      /* private mode */
    }
  }
  if (targetSlot !== undefined) {
    setActiveSlot(storage, targetSlot);
  }
}

/** Restores a saved slot into live storage and marks it active. Returns null if the slot is empty. */
export function loadSlotToLive(
  storage: SlotStorage,
  slot: SlotId,
  places: readonly PlaceInfo[] = PLACES,
): SaveSlotData | null {
  const data = readSlot(storage, slot);
  if (!data) return null;
  clearCareerLive(storage, places);
  for (const [k, v] of Object.entries(data.keys)) {
    try {
      storage.setItem(k, v);
    } catch {
      /* private mode */
    }
  }
  try {
    storage.setItem('place', data.meta.placeId);
  } catch {
    /* private mode */
  }
  setActiveSlot(storage, slot);
  return data;
}

/** Permanently deletes a save slot and updates `slot.active` cleanly. */
export function deleteSlot(storage: SlotStorage, slot: SlotId): boolean {
  const had = !!readSlot(storage, slot);
  try {
    storage.removeItem(slotKey(slot));
  } catch {
    /* private mode */
  }
  if (activeSlot(storage) === slot) {
    let next: SaveSlotData | null = null;
    for (const s of listSlots(storage)) {
      if (s && (!next || s.meta.savedAt > next.meta.savedAt)) next = s;
    }
    setActiveSlot(storage, next ? next.meta.slot : null);
  }
  return had;
}

/** Deletes a slot from the title screen. If it was the career in use, that goes too, and the next save takes its place, so that nothing is left to come back or to be saved over another slot. True if the game has to start again. */
export function deleteFromTitle(storage: SlotStorage, slot: SlotId, places: readonly PlaceInfo[] = PLACES): boolean {
  const inUse = (activeSlot(storage) ?? slot) === slot; deleteSlot(storage, slot); if (!inUse) return false;
  const next = mostRecentSlot(storage); if (next) loadSlotToLive(storage, next.meta.slot, places); else clearCareerLive(storage, places, null); return true;
}

/** True if legacy (pre-slot) career progress exists while all 3 save slots are still empty. */
export function hasLegacyCareer(storage: SlotStorage, places: readonly PlaceInfo[] = PLACES): boolean {
  if (listSlots(storage).some(Boolean)) return false;
  const keys = [...PLAYED_KEYS, ...places.flatMap((p) => PLAYED_PLACE_KEYS.map((k) => keyFor(p, k)))];
  try {
    return keys.some((k) => some(storage.getItem(k)));
  } catch {
    return false;
  }
}

/** Formats a save timestamp concisely for slot cards. */
export function formatSlotTime(savedAt: number, now = Date.now()): string {
  const diff = Math.max(0, Math.floor((now - savedAt) / 1000));
  if (diff < 45) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86_400) return `${Math.floor(diff / 3600)}h ago`;
  try {
    return new Date(savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return 'Saved';
  }
}
