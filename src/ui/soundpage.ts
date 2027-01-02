// The Sound page, the same in Controls, on the title and in the pause menu.
import { evenMix } from './sound.ts';
import type { Group, Mix } from './sound.ts';
import type { Rows } from './controls.ts';

export interface SoundPage { on(): boolean; setOn(on: boolean): void; volume(): number; setVolume(v: number): void; mix: Mix; /** Puts `mix` to use and keeps it. */ apply(): void; /** Plays a little of one kind of sound. */ sample(g: Group): void; redraw(): void }
export const KINDS: readonly { g: Group; name: string; note: string }[] = [
  { g: 'water', name: 'Weather and water', note: 'Rain, wind, thunder and waves' },
  { g: 'motor', name: 'Motor', note: 'Your own boat\u2019s motors' },
  { g: 'town', name: 'Towns and harbors', note: 'Traffic, bells, foghorns, sirens and other boats' },
  { g: 'animals', name: 'Wildlife', note: 'Birds, crickets and whatever lives in the water' },
  { g: 'boat', name: 'Horn, ropes and bumps', note: 'Everything your boat does, apart from the motor' },
  { g: 'chimes', name: 'Alerts and messages', note: 'Ride requests, texts, warnings and buttons' },
  { g: 'voices', name: 'Voices', note: 'Captains near you in a room, louder the closer they are' },
];
const pc = (v: number) => (v > 0 ? `${Math.round(v * 100)}%` : 'Off');
export function drawSound(p: Rows, o: SoundPage) {
  let wait = 0;
  const said = p.head('Volume', pc(o.volume())), all = p.slider('Volume', 0, 1, 0.05, o.volume(), (v) => { o.setVolume(v); said(pc(v)); paint(); });
  const paint = p.toggle('Sound', 'Turns everything off without losing the volumes', o.on, (v) => { o.setOn(v); all.value = String(o.volume()); said(pc(o.volume())); });
  for (const { g, name, note } of KINDS) {
    const tell = p.head(name, pc(o.mix[g])); p.slider(name, 0, 1, 0.05, o.mix[g], (v) => { o.mix[g] = v; o.apply(); tell(pc(v)); clearTimeout(wait); wait = window.setTimeout(() => o.sample(g), 200); }); p.note(note);
  }
  p.button('Everything back to 100%', () => { Object.assign(o.mix, evenMix()); o.apply(); o.redraw(); });
}
