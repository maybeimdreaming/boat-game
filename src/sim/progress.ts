// PROG-01: Captain's Log, Harbor Discovery Passport, Captain License Ranks,
// Clean Manual Docking Bonus, and Cross-Device Save Export/Import.
// Pure simulation & persistence layer (zero DOM, 100% unit-testable).
import { ACTIVE_SLOT_KEY } from './slots.ts';
import { clamp } from './world.ts';

/** First-visit bonus ($) awarded the first time you dock or anchor at a harbor/anchorage. */
export const DISCOVERY_BONUS = 25;

/** Skill bonus ($) awarded when tying up cleanly by hand without recent contact. */
export const CLEAN_DOCK_BONUS = 15;

/** Prefix for version-1 portable cross-device save transfer codes. */
export const TRANSFER_PREFIX = 'SOCK1:';

/** Whitelisted global portable storage keys included in cross-device save transfers. */
export const TRANSFER_KEYS = [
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
  'profile',
  'deckster',
  'eggs',
  'gigs',
  'finds',
  'story',
  'odo',
  'best',
  'place',
  'hour',
  ACTIVE_SLOT_KEY,
] as const;

export type TransferKey = (typeof TRANSFER_KEYS)[number];

const TRANSFER_KEY_SET: ReadonlySet<string> = new Set(TRANSFER_KEYS);
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_TRANSFER_CHARS = 65_536;
const MAX_VALUE_CHARS = 32_768;

export interface RankDef {
  level: number;
  title: string;
  minScore: number;
  tagline: string;
}

/** 6 nautical Captain License ranks earned from mileage, Schlooper rides, discoveries, and fleet size. */
export const RANKS: readonly RankDef[] = [
  { level: 1, title: 'Deckhand', minScore: 0, tagline: 'Learning the channels and earning your sea legs.' },
  { level: 2, title: 'Harbor Pilot', minScore: 15, tagline: 'Trusted around tight slips, ferries, and tidal sets.' },
  { level: 3, title: 'Coastal Skipper', minScore: 45, tagline: 'Confident across open bays in shifting weather.' },
  { level: 4, title: 'Master Mariner', minScore: 100, tagline: 'Seasoned helm with a proven record across the charts.' },
  { level: 5, title: 'Fleet Commodore', minScore: 200, tagline: 'Commanding an upgraded fleet and busy passenger routes.' },
  { level: 6, title: 'Legend of the Bay', minScore: 360, tagline: 'Every headland, shoal, and harbor master knows your wake.' },
];

export interface RankInput {
  /** Lifetime odometer distance in metres (converted to nautical miles via odo / 1852). */
  odo: number;
  /** Completed Schlooper passenger rides. */
  rides: number;
  /** Total unique harbors & anchorages discovered across all maps. */
  harbors: number;
  /** Number of owned vessels in the player's fleet (starter boat = 1). */
  ownedBoats: number;
  /** Optional count of clean manual dockings. */
  cleanDocks?: number;
}

export interface RankProgress {
  rank: RankDef;
  next: RankDef | null;
  score: number;
  /** Fractional progress toward `next` in [0, 1] (1 when at maximum rank). */
  progress: number;
}

const safeNonNeg = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Computes the Captain License score from lifetime sailing milestones:
 * - 2 pts per nautical mile (`odo / 1852`)
 * - 6 pts per completed Schlooper ride
 * - 4 pts per discovered harbor or anchorage
 * - 25 pts per additional boat owned beyond the starter vessel
 * - 2 pts per clean manual docking
 */
export function rankScore(stats: RankInput): number {
  const nm = safeNonNeg(stats.odo) / 1852;
  const rides = Math.floor(safeNonNeg(stats.rides));
  const harbors = Math.floor(safeNonNeg(stats.harbors));
  const extraBoats = Math.max(0, Math.floor(safeNonNeg(stats.ownedBoats)) - 1);
  const cleanDocks = Math.floor(safeNonNeg(stats.cleanDocks));
  return Math.floor(nm * 2 + rides * 6 + harbors * 4 + extraBoats * 25 + cleanDocks * 2);
}

/** Resolves the current Captain License rank, next rank, score, and bar progress (0..1). */
export function rankFor(stats: RankInput): RankProgress {
  const score = rankScore(stats);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (score >= RANKS[i].minScore) idx = i;
    else break;
  }
  const rank = RANKS[idx];
  const next = idx + 1 < RANKS.length ? RANKS[idx + 1] : null;
  const progress = next ? clamp((score - rank.minScore) / (next.minScore - rank.minScore), 0, 1) : 1;
  return { rank, next, score, progress };
}

export interface VisitResult {
  fresh: boolean;
  count: number;
  bonus: number;
}

export interface PassportProgress {
  found: number;
  total: number;
  pct: number;
}

/** Persistent Captain's Log tracking Harbor Discovery Passport and clean manual dockings. */
export class Logbook {
  visited: Record<string, string[]> = {};
  cleanDocks = 0;

  constructor(text: string | null = null) {
    if (text) this.load(text);
  }

  /**
   * Records a harbor or anchorage visit for `placeId`.
   * Idempotent: only the very first visit returns `{ fresh: true, bonus: DISCOVERY_BONUS }`.
   */
  visit(placeId: string, harborName: string): VisitResult {
    const pid = typeof placeId === 'string' ? placeId.trim() : '';
    const name = typeof harborName === 'string' ? harborName.trim() : '';
    if (!pid || !name || FORBIDDEN_KEYS.has(pid)) {
      const existing = pid && Object.prototype.hasOwnProperty.call(this.visited, pid) ? this.visited[pid].length : 0;
      return { fresh: false, count: existing, bonus: 0 };
    }
    let list = Object.prototype.hasOwnProperty.call(this.visited, pid) ? this.visited[pid] : undefined;
    if (!list) {
      list = [];
      this.visited[pid] = list;
    }
    if (list.includes(name)) {
      return { fresh: false, count: list.length, bonus: 0 };
    }
    list.push(name);
    return { fresh: true, count: list.length, bonus: DISCOVERY_BONUS };
  }

  /** Whether `harborName` has already been discovered on map `placeId`. */
  hasVisited(placeId: string, harborName: string): boolean {
    if (!placeId || !harborName || !Object.prototype.hasOwnProperty.call(this.visited, placeId)) return false;
    return this.visited[placeId].includes(harborName);
  }

  /** Read-only list of discovered harbor/anchorage names for `placeId`. */
  visitedIn(placeId: string): readonly string[] {
    return Object.prototype.hasOwnProperty.call(this.visited, placeId) ? this.visited[placeId] : [];
  }

  /** Discovery progress for a specific map given its total dock + anchorage count. */
  progressFor(placeId: string, total: number): PassportProgress {
    const safeTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
    const raw = Object.prototype.hasOwnProperty.call(this.visited, placeId) ? this.visited[placeId].length : 0;
    const found = safeTotal > 0 ? Math.min(raw, safeTotal) : raw;
    const pct = safeTotal > 0 ? clamp(found / safeTotal, 0, 1) : 0;
    return { found, total: safeTotal, pct };
  }

  /** Total unique harbors & anchorages discovered across all maps. */
  totalFound(): number {
    let sum = 0;
    for (const pid of Object.keys(this.visited)) {
      sum += this.visited[pid].length;
    }
    return sum;
  }

  /** Records a clean manual docking (no recent contact) and returns the new total. */
  recordCleanDock(): number {
    this.cleanDocks += 1;
    return this.cleanDocks;
  }

  /** Resets all discoveries and clean docking stats (used on full career restart). */
  reset() {
    this.visited = {};
    this.cleanDocks = 0;
  }

  save(): string {
    return JSON.stringify({
      v: 1,
      visited: this.visited,
      cleanDocks: this.cleanDocks,
    });
  }

  load(text: string | null) {
    if (typeof text !== 'string' || !text) return;
    try {
      const raw = JSON.parse(text) as {
        v?: unknown;
        visited?: unknown;
        cleanDocks?: unknown;
      };
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v !== 1) return;

      const nextVisited: Record<string, string[]> = {};
      if (raw.visited && typeof raw.visited === 'object' && !Array.isArray(raw.visited)) {
        for (const [pid, names] of Object.entries(raw.visited as Record<string, unknown>)) {
          const cleanPid = pid.trim();
          if (!cleanPid || FORBIDDEN_KEYS.has(cleanPid) || !Array.isArray(names)) continue;
          const seen = new Set<string>();
          for (const item of names) {
            if (typeof item !== 'string') continue;
            const cleanName = item.trim();
            if (cleanName) seen.add(cleanName);
          }
          if (seen.size > 0) nextVisited[cleanPid] = [...seen];
        }
      }
      this.visited = nextVisited;

      const cd = raw.cleanDocks;
      this.cleanDocks = typeof cd === 'number' && Number.isFinite(cd) && cd >= 0 ? Math.floor(cd) : 0;
    } catch {
      /* ignore corrupt storage */
    }
  }
}

// ---- Cross-Device Save Code Export / Import ----

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array | null {
  if (!b64 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return null;
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export type TransferSource =
  | Readonly<Record<string, string | null | undefined>>
  | ((key: TransferKey) => string | null | undefined);

/**
 * Packs whitelisted portable global save keys into a compact UTF-8-safe Base64 string
 * prefixed with `SOCK1:` for copy/paste transfer between phone and desktop.
 */
export function encodeTransfer(source: TransferSource): string {
  const data: Record<string, string> = {};
  for (const k of TRANSFER_KEYS) {
    const val =
      typeof source === 'function'
        ? source(k)
        : Object.prototype.hasOwnProperty.call(source, k)
          ? source[k]
          : undefined;
    if (k === ACTIVE_SLOT_KEY && !/^[123]$/.test(val ?? '')) continue;
    if (typeof val === 'string') {
      data[k] = val;
    }
  }
  const json = JSON.stringify({ v: 1, data });
  return TRANSFER_PREFIX + bytesToBase64(utf8Encoder.encode(json));
}

/**
 * Validates and unpacks a `SOCK1:` save transfer code.
 * Checks prefix, length limit, Base64 validity, UTF-8 validity, JSON schema (`v === 1`),
 * whitelisted key names, and string values — returning `null` on any malformed or tampered input.
 */
export function decodeTransfer(code: string): Record<string, string> | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (!trimmed.startsWith(TRANSFER_PREFIX) || trimmed.length > MAX_TRANSFER_CHARS) return null;

  const payload = trimmed.slice(TRANSFER_PREFIX.length);
  const bytes = base64ToBytes(payload);
  if (!bytes) return null;

  let text: string;
  try {
    text = utf8Decoder.decode(bytes);
  } catch {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const topKeys = Object.keys(obj);
  if (topKeys.length !== 2 || !topKeys.includes('v') || !topKeys.includes('data')) return null;
  if (obj.v !== 1) return null;

  const rawData = obj.data;
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) return null;

  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawData as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k) || !TRANSFER_KEY_SET.has(k)) return null;
    if (typeof v !== 'string' || v.length > MAX_VALUE_CHARS) return null;
    if (k === ACTIVE_SLOT_KEY && !/^[123]$/.test(v)) return null;
    result[k] = v;
  }
  return result;
}
