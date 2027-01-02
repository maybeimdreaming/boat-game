// Button prompts: small labels on the buttons on screen, and a line of hints in menus. Off unless asked for on the Controller page. They show while a controller is in use and go away for a key, a finger or the mouse.
import { B, short, spoken, helm, bind, fresh, ACTIONS, LAYOUTS } from './padmap.ts';
import type { Action, Brand, PadPrefs } from './padmap.ts';

import type { Rows } from './controls.ts';

/** The button on screen that does the same as each action. */
const ON_SCREEN: Partial<Record<Action, string[]>> = { drive: ['start', 'go'], tie: ['tie', 'qanchor'], cam: ['bcam', 'qcam'], horn: ['bhorn', 'qhorn'], map: ['bmap'], find: ['tnav'], slower: ['slow'], faster: ['fast'], capup: ['capp'], capdown: ['capm'], rides: ['bsch'], controls: ['menu', 'bboat'], calm: ['bcalm'], sky: ['bsky'], stop: ['pause'], mute: ['bvol'], talk: ['talk'] };
const key = (n: number, brand: Brand) => { const k = document.createElement('kbd'); k.textContent = short(n, brand); k.dataset.b = brand === 'xbox' ? ({ [B.a]: 'a', [B.b]: 'b', [B.x]: 'x', [B.y]: 'y' }[n] ?? '') : ''; return k; };
export type Hint = [buttons: number[], text: string];
export class Prompts {
  private bar = document.createElement('div'); private shown = ''; private brand: Brand = 'xbox'; private wanted = false; /** A controller is in use, hints or not. */ on = false;
  constructor(root: HTMLElement) { this.bar.id = 'keys'; this.bar.hidden = true; this.bar.setAttribute('aria-hidden', 'true'); root.append(this.bar); }
  show(on: boolean, brand: Brand, p: PadPrefs) {
    this.on = on; this.brand = brand; this.wanted = p.hints; if (on && p.hints) document.body.dataset.pad = brand; else { delete document.body.dataset.pad; this.hints([]); }
    for (const [a] of ACTIONS) for (const id of ON_SCREEN[a] ?? []) { const e = document.getElementById(id), n = p.binds[a]; if (!e) continue; if (n === null) delete e.dataset.k; else e.dataset.k = short(n, brand); } const m = document.getElementById('bmenu'); if (m) m.dataset.k = short(B.start, brand);
  }
  /** `where`: at the bottom of a menu, in place of the bar under a panel, under the mark on the chart, or near the top while sailing. */
  hints(l: Hint[], where: 'menu' | 'bar' | 'top' | 'aim' | 'title' = 'menu') {
    const now = this.on && this.wanted && l.length ? `${this.brand}|${where}|${l.map(([b, t]) => b + t).join('|')}` : ''; if (now === this.shown) return; this.shown = now; this.bar.hidden = !now; this.bar.className = where;
    this.bar.replaceChildren(...(now ? l : []).map(([b, t]) => { const s = document.createElement('span'); s.append(...b.map((n) => key(n, this.brand)), t); return s; }));
  }
}

export interface PadPage { prefs: PadPrefs; brand(): Brand; /** The controller being used, if there is one. */ name(): string; save(): void; redraw(): void; /** Asks for the next button that goes down. Null stops asking. */ catch(f: ((n: number) => void) | null): void; test(): void; /** The part about a DualSense's triggers, if there is anything to say. */ triggers?(p: Rows): void }
let asking: Action | null = null;
/** The Controller page, in Controls and in Options. */
export function drawPad(p: Rows, o: PadPage) {
  const f = o.prefs, brand = o.brand(), name = o.name(), done = () => { o.save(); o.redraw(); };
  p.head('Controller'); p.note(name ? `Using ${name}.` : 'None in use yet. Press any button on it.');
  if (!name) p.note('If it moves the mouse pointer instead, Steam is using it as a mouse. In Steam, open Settings, Controller, Desktop Layout and pick a gamepad layout, or add your browser to Steam and start it from there. Menus also work with the arrow keys, Enter and Escape.');
  p.head('Sticks'); p.seg(LAYOUTS, () => f.layout, (v) => { f.layout = v; done(); }); p.stats(helm(f.layout, brand)); p.toggle('Button hints', 'Shows on screen which button does what', () => f.hints, (v) => { f.hints = v; o.save(); });
  const say = p.head('Looking around, speed', `${Math.round(f.look * 100)}%`); p.slider('Looking around, speed', 0.4, 2, 0.1, f.look, (v) => { f.look = v; say(`${Math.round(v * 100)}%`); o.save(); });
  p.toggle('Look up by pulling down', '', () => f.invert, (v) => { f.invert = v; o.save(); }); p.toggle('Vibration', 'Not every browser and controller can', () => f.rumble, (v) => { f.rumble = v; o.save(); if (v) o.test(); }); o.triggers?.(p);
  p.head('Buttons'); p.note(asking ? `Press the button for \u201c${ACTIONS.find(([a]) => a === asking)![1]}\u201d. ${spoken(B.start, brand)} cancels.` : 'Pick one, then press the button you want for it. If that button is taken, the two swap.');
  const list = document.createElement('div'); list.className = 'binds'; for (const [a, text] of ACTIONS) {
    const b = document.createElement('button'), t = document.createElement('span'), k = document.createElement('b'), n = f.binds[a]; b.type = 'button'; t.textContent = text; k.textContent = asking === a ? 'Press a button' : spoken(n, brand); if (asking === a) b.className = 'on'; b.append(t, k);
    b.onclick = () => { if (asking === a) { asking = null; o.catch(null); o.redraw(); return; } asking = a; o.catch((hit) => { asking = null; if (hit !== B.start) f.binds = bind(f.binds, a, hit); done(); }); o.redraw(); }; list.append(b);
  } p.add(list); if (f.binds.talk === null && f.binds.slower !== null) p.note(`In a room with others, ${spoken(f.binds.slower, brand)} talks, as time has only one speed there.`); p.stats([['Pause', spoken(B.start, brand)], ['In menus: move, choose, back', `D-pad or stick, ${short(B.a, brand)}, ${short(B.b, brand)}`], ['In menus: next page', `${short(B.lb, brand)}, ${short(B.rb, brand)}`]]);
  p.head('Button names'); p.seg([['auto', 'Automatic'], ['xbox', 'Xbox'], ['sony', 'PlayStation'], ['nintendo', 'Nintendo']] as const, () => f.names, (v) => { f.names = v; done(); });
  p.button('Back to the usual buttons', () => { asking = null; o.catch(null); Object.assign(f, fresh()); done(); });
}
export const notAsking = () => { asking = null; };

