// The game's side of public/boot.js, which watches the start from before this program is read. Everything here also works without it.
import { below } from './render/level.ts';
import type { Level } from './render/level.ts';

export type Step = 'code' | 'map' | 'unpack' | 'graphics' | 'land' | 'build' | 'boat' | 'up';
export interface Boot {
  /** Times in a row the page closed by itself while loading this build. */ readonly deaths: number; readonly last: { on: Step[]; pc: number; level: string } | null; readonly failed: boolean; level: string;
  begin(s: Step): void; end(s: Step): void; at(pc: number): void; armed(): void; /** The title is up. `told` stays under it after a start that asked for less. */ done(told?: string): void; reloading(why: string): void; forget(): void; wait(): void; say(t: string): void; /** The next start asks for less. */ lighter(): void; note(e: unknown): string; detail(): string;
  fail(s: Step | null, why?: unknown, text?: string, lighter?: boolean): void;
}
const none: Boot = { deaths: 0, last: null, failed: false, level: '', begin() {}, end() {}, at() {}, armed() {}, done() {}, reloading() {}, forget() {}, wait() {}, say() {}, lighter() {}, note: String, detail: () => '', fail() {} };
export const boot: Boot = (globalThis as { boot?: Boot }).boot ?? none;

/** Runs one step of loading, with a note of it while it lasts. An error leaves the step open, so that it can be named. */
export async function during<T>(s: Step, f: () => Promise<T>): Promise<T> { boot.begin(s); const v = await f(); boot.end(s); return v; }

/** What to ask of a machine whose page has closed by itself while loading. A phone does that when memory runs out, so it steps down at once. A computer hardly ever does, so once says little. */
export function easier(level: Level, deaths: number, touch: boolean): { level: Level; /** Without the detailed view. */ plain: boolean; /** Not by itself any more. */ stop: boolean } {
  const n = touch ? deaths : deaths - 1; if (n < 1) return { level, plain: false, stop: false };
  return { level: touch || n > 1 ? 'light' : below(level) ?? level, plain: n > 1, stop: n > 2 };
}

/** What to tell the player about a start that failed, in one sentence or two. */
export function reason(e: unknown, online: boolean, place: string): { text?: string; lighter?: boolean } {
  const m = String((e as Error)?.message ?? e); if (!online) return { text: `You\u2019re offline, and ${place} isn\u2019t saved on this device yet.` };
  if (/webgl|context/i.test(m)) return { text: 'The graphics didn\u2019t start. Closing other tabs can help.', lighter: true };
  if (/fetch|network|load failed|importing a module|connection|\b[45]\d\d\b/i.test(m)) return { text: 'A part of the game didn\u2019t download. Check your connection.' };
  return {};
}
