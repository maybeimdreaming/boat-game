// The Graphics page, the same in Controls, on the title and in the pause menu.
import { ROWS, plain } from '../render/tuning.ts';
import type { Tuning } from '../render/tuning.ts';
import type { Choice, Level } from '../render/level.ts';
import type { Rows } from './controls.ts';

export interface GraphicsPage { tuning: Tuning; level(): Level; choice(): Choice; choose(c: Choice): Promise<void>; view(): 'real' | 'simple'; apply(): void; redraw(): void }
const NAME: Record<Level, string> = { light: 'Light', balanced: 'Balanced', full: 'Full' };
export function drawGraphics(p: Rows, o: GraphicsPage) {
  const l = o.level(), t = o.tuning; p.head('Graphics', `${NAME[l]} now`); p.seg([['auto', 'Automatic'], ['light', 'Light'], ['balanced', 'Balanced'], ['full', 'Full']] as const, o.choice, (v) => void o.choose(v).then(o.redraw));
  p.note(`Automatic picks what this device can draw smoothly. Light leaves out reflections and shadows and suits older machines.${o.view() === 'simple' ? ' You are in the Simple view, where only the frame limit makes a difference.' : ''}`);
  for (const r of ROWS) { if (!r.on.includes(l)) continue; p.head(r.name); p.seg(r.opts as readonly (readonly [string, string])[], () => t[r.key], (v) => { Object.assign(t, { [r.key]: v }); o.apply(); }); if (r.note) p.note(r.note); }
  p.button('Back to automatic', () => { Object.assign(t, plain()); o.apply(); if (o.choice() === 'auto') o.redraw(); else void o.choose('auto').then(o.redraw); });
}
