// Graphics choices on top of the three levels. Each is `auto`, meaning whatever suits the level, until the player says otherwise.
import { pixelCap } from './level.ts';
import type { Level } from './level.ts';

export interface Tuning { /** Picture size against the screen's own. */ sharp: 'auto' | '50' | '75' | '100' | '150'; edges: 'auto' | '0' | '2' | '4'; shadows: 'auto' | 'off' | '1024' | '2048' | '4096'; water: 'auto' | 'sky' | 'half' | 'full'; glow: 'auto' | 'off'; corners: 'auto' | 'off'; /** Pictures a second. */ fps: 'auto' | '30' | '60' | '120' | 'max' }
type Row = { [K in keyof Tuning]: { key: K; name: string; note: string; opts: readonly (readonly [Tuning[K], string])[]; /** Levels it does anything in. */ on: readonly Level[] } }[keyof Tuning];
const ALL: readonly Level[] = ['light', 'balanced', 'full'], MOST: readonly Level[] = ['balanced', 'full'];
export const ROWS: readonly Row[] = [
  { key: 'sharp', name: 'Sharpness', note: 'Automatic lowers it for a moment when things get busy.', opts: [['auto', 'Automatic'], ['50', '50%'], ['75', '75%'], ['100', '100%'], ['150', '150%']], on: ALL },
  { key: 'fps', name: 'Frame limit', note: '30 saves battery and keeps phones cool.', opts: [['auto', 'Automatic'], ['30', '30'], ['60', '60'], ['120', '120'], ['max', 'None']], on: ALL },
  { key: 'edges', name: 'Smooth edges', note: '', opts: [['auto', 'Automatic'], ['0', 'Off'], ['2', '2\u00d7'], ['4', '4\u00d7']], on: MOST },
  { key: 'shadows', name: 'Shadows', note: '', opts: [['auto', 'Automatic'], ['off', 'Off'], ['1024', 'Low'], ['2048', 'High'], ['4096', 'Highest']], on: MOST },
  { key: 'water', name: 'Reflections in the water', note: '', opts: [['auto', 'Automatic'], ['sky', 'Sky only'], ['half', 'Half rate'], ['full', 'Full']], on: MOST },
  { key: 'glow', name: 'Glow and sunbeams', note: '', opts: [['auto', 'On'], ['off', 'Off']], on: MOST },
  { key: 'corners', name: 'Soft shade in corners', note: '', opts: [['auto', 'On'], ['off', 'Off']], on: ['full'] },
];
export const plain = (): Tuning => ({ sharp: 'auto', edges: 'auto', shadows: 'auto', water: 'auto', glow: 'auto', corners: 'auto', fps: 'auto' });
export function readTuning(s: string | null): Tuning {
  const t = plain(); let o: Record<string, unknown> | null = null; try { o = JSON.parse(s ?? 'null'); } catch { /* not ours */ } if (!o || typeof o !== 'object') return t;
  for (const r of ROWS) if (r.opts.some(([v]) => v === o[r.key])) Object.assign(t, { [r.key]: o[r.key] }); return t;
}
/** Milliseconds each picture has to last, 0 for as fast as the screen goes. `steady` is what the level asks for by itself; `cool` holds automatic mode to 30 fps to save battery and heat. */
export const frameGap = (t: Tuning, steady: number, cool = false) => (t.fps === 'auto' ? (cool ? Math.max(steady, 1000 / 30) : steady) : t.fps === 'max' ? 0 : 1000 / Number(t.fps));
/** Pixels drawn per point of screen, or null to let the game decide. Respects the current tier's memory-safe pixel cap (16M on Full, tighter on Light and thrifty phones). */
export const fixedScale = (t: Tuning, ratio: number, w: number, h: number) => (t.sharp === 'auto' ? null : Math.min((ratio * Number(t.sharp)) / 100, Math.sqrt(pixelCap() / Math.max(1, w * h))));
