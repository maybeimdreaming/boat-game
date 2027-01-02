// How much the detailed view draws. Three levels, picked for the machine before anything is built, so that a weak one
// starts light instead of stuttering first. Everything here is plain logic, so it can be tested without a graphics card.

/** `full`: a proper graphics card. `balanced`: phones and good built-in graphics. `light`: anything weaker, down to none at all. */
export type Level = 'full' | 'balanced' | 'light';
export type Choice = 'auto' | Level;
export const LEVELS: readonly Level[] = ['light', 'balanced', 'full'];
/** What is being drawn now. Set it before the view is built: materials and models ask once, as they are made. */
export const drawing: { level: Level; /** Balanced in less room, for a phone that closes the page when it holds too much. 1: smaller maps of clouds, shade and surfaces, which is hard to see on a phone. 2: also fewer pixels, rougher edges and a coarser picture of the land. The same things are drawn. */ thrift: 0 | 1 | 2; /** Light on a machine that is quick enough but short of memory: as sharp as Balanced. */ crisp: boolean } = { level: 'full', thrift: 0, crisp: false };
export const light = () => drawing.level === 'light';
/** The size of a map that may be halved to save memory: a quarter of the room. */
export const thrifty = (n: number): number => (drawing.thrift && drawing.level === 'balanced' ? n / 2 : n);
/** The share of the full detail that curved shapes get. */
export const ROUND: Record<Level, number> = { full: 1, balanced: 0.72, light: 0.48 };

/** How many pixels a picture may have, in millions: what it starts with, the most it works up to, and the least it falls back to. `ratio` caps pixels per point of screen. */
export const PIXELS: Record<Level, { start: number; best: number; least: number; ratio: number }> = {
  full: { start: 9, best: 99, least: 0.5, ratio: 2 }, balanced: { start: 0.9, best: 1.6, least: 0.35, ratio: 2 }, light: { start: 0.45, best: 1.0, least: 0.12, ratio: 1.5 },
};
/** The same for what is being drawn now. */
export const pixels = () => (drawing.level === 'light' && drawing.crisp ? PIXELS.balanced : drawing.level === 'balanced' && drawing.thrift === 2 ? { ...PIXELS.balanced, start: 0.8, best: 1.0 } : PIXELS[drawing.level]);
/** Hard pixel ceiling for manual Sharpness overrides so a phone in thrift or Light mode cannot blow its WebGL memory budget. */
export const pixelCap = (): number => (drawing.level === 'balanced' && drawing.thrift === 2 ? 1.5e6 : drawing.level === 'balanced' && drawing.thrift === 1 ? 2.4e6 : drawing.level === 'light' && !drawing.crisp ? 2.0e6 : 16e6);

export interface Machine {
  /** What the driver calls the graphics, where the browser says. */ gpu: string; /** A finger rather than a mouse. */ touch: boolean;
  /** Processor cores and memory in GB, 0 when the browser won't say. */ cores: number; memory: number;
  /** Milliseconds for the test picture, 0 when there was none. See `probe` in machine.ts. */ ms?: number; /** The largest texture it takes, 0 when unknown. */ tex?: number;
}
/** Drawn by the processor, for want of a graphics card. */
const NONE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|virgl|vmware|svga3d|gdi generic/i;
/** Built-in and phone graphics from the slow end. Numbers are theoretical speeds: about 500 billion sums a second or less. */
const WEAK = [
  /intel.*\bg?ma\b|intel.*\b(hd|uhd)\b(?! graphics (7[3-9]\d|9\d\d))/i, // Intel HD and UHD; not Iris, Xe or Arc
  /mali-(4|t|g3|g5[0-7]|g6[18]\b.*mc?[1-4]\b|g[56]10\b.*mc?[12]\b)/i, /adreno.{0,8}\b([2-5]\d\d|6[012]\d|70\d|710)\b/i, /powervr|videocore|vivante|tegra|img /i, /apple a([5-9]|1[01])\b/i,
  /radeon.*\b(hd|r[2-5])\b|radeon\(tm\) r[2-7] graphics/i, /geforce (gt |gts )?([2-7]\d\d m?|[89]\d00 ?\w*|[2-9][1-4]\dm|gt \d+|gt [67]\d\d|gt 10[1-3]0|mx1[1-5]0)\b/i, /quadro.*(fx|nvs|k[1-6]\d\dm?)\b/i,
];
/** Built-in graphics that manage the middle level on a computer, but not the full one. */
const SHARED = /intel|radeon.*(graphics|vega \d\b)|vega \d\b|adreno|mali|snapdragon|microsoft sq|xclipse|immortalis/i;
/** The level a machine starts at. A name we know settles it. Otherwise it comes from the test picture and, failing that, from the rest of the machine. */
export function pickLevel(m: Machine): Level {
  const g = m.gpu, best: Level = m.touch ? 'balanced' : 'full'; if (NONE.test(g)) return 'light';
  if (WEAK.some((r) => r.test(g))) return 'light'; if (m.tex && m.tex < 4096) return 'light';
  if ((m.memory && m.memory <= (m.touch ? 3 : 2)) || (m.cores && m.cores <= 2)) return 'light';
  if (m.ms && m.ms > SLOW) return 'light'; if (best === 'full' && ((SHARED.test(g) && !/\barc\b/i.test(g)) || (m.ms ?? 0) > FAIR)) return 'balanced'; return best;
}
/** Milliseconds for the test picture beyond which a machine starts light, or below full. Set high on purpose: a sleepy graphics card looks slow for a moment, and a good one must not be marked down. */
export const SLOW = 45, FAIR = 16;
/** One step down, for a machine that turned out slower than it looked. */
export const below = (l: Level): Level | null => (l === 'full' ? 'balanced' : l === 'balanced' ? 'light' : null);

/** What was chosen, and what the game found out by itself: `found` is only used while the choice is automatic, and only on the same graphics. */
export interface Saved { choice: Choice; found?: Level; gpu?: string }
export function readSaved(s: string | null): Saved {
  try { const v = JSON.parse(s ?? '') as Saved; const ok = (l: unknown): l is Level => LEVELS.includes(l as Level); return { choice: v.choice === 'auto' || ok(v.choice) ? v.choice : 'auto', ...(ok(v.found) && typeof v.gpu === 'string' ? { found: v.found, gpu: v.gpu } : {}) }; } catch { return { choice: 'auto' }; }
}
export const startLevel = (s: Saved, m: Machine): Level => (s.choice !== 'auto' ? s.choice : s.found && s.gpu === m.gpu ? s.found : pickLevel(m));
/** Whether Light may be as sharp as Balanced: where the machine would be given more (`was`) and only ran out of room, or somebody picked Light on a good one. Not where Light is what it can manage. */
export const crispLight = (l: Level, was: Level, s: Saved, m: () => Machine): boolean => l === 'light' && s.found !== 'light' && (was !== 'light' || (s.choice === 'light' && pickLevel(m()) !== 'light'));
/** Whether the timed picture is worth drawing: not when a level was chosen or found before. */
export const needsTest = (s: Saved) => s.choice === 'auto' && !s.found;
