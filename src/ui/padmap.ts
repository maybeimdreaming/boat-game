// Which button does what on a controller, what the buttons are called on the one being held, and how to read one the browser doesn't know.
import type { PadState } from './pad.ts';

/** Button numbers in the standard layout, under the names on an Xbox pad. */
export const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 } as const;

/** Everything a button can be set to do. */
export const ACTIONS = [
  ['drive', 'Start self-driving or take over'], ['horn', 'Horn, also asks drawbridges to open'], ['tie', 'Tie up or drop anchor'], ['cam', 'Camera'], ['map', 'Map'], ['find', 'Navigate'], ['hud', 'Pick a button on the screen'],
  ['slower', 'Game speed, slower'], ['faster', 'Game speed, faster'], ['capup', 'Top speed, up'], ['capdown', 'Top speed, down'],
  ['rides', 'Schlooper'], ['controls', 'The boat\u2019s screen'], ['calm', 'Calm Mode'], ['sky', 'Time of day'], ['stop', 'Freeze time'], ['photo', 'Photo Mode'], ['mute', 'Sound on or off'], ['talk', 'Talk to captains near you'],
] as const;
export type Action = (typeof ACTIONS)[number][0];
export type Binds = Record<Action, number | null>;
/** Buttons that can be given away. Menu always pauses, and the triggers and shoulder buttons always move the boat. */
export const FREE: readonly number[] = [B.a, B.b, B.x, B.y, B.back, B.l3, B.r3, B.up, B.down, B.left, B.right];
export const BINDS: Binds = { drive: B.a, horn: B.b, tie: B.x, cam: B.y, map: B.r3, find: B.l3, hud: B.back, slower: B.left, faster: B.right, capup: B.up, capdown: B.down, rides: null, controls: null, calm: null, sky: null, stop: null, photo: null, mute: null, talk: null };

export const LAYOUTS = [['standard', 'Standard'], ['stick', 'One stick'], ['lefty', 'Left-handed']] as const;
export type Layout = (typeof LAYOUTS)[number][0];
export const BRANDS = ['xbox', 'sony', 'nintendo'] as const;
export type Brand = (typeof BRANDS)[number];
export interface PadPrefs { layout: Layout; names: Brand | 'auto'; invert: boolean; look: number; rumble: boolean; /** A DualSense's triggers push back, and how strongly, 1 being usual. */ pull: boolean; force: number; /** Labels on the buttons on screen, and the line in menus. */ hints: boolean; binds: Binds }
export const fresh = (): PadPrefs => ({ layout: 'standard', names: 'auto', invert: false, look: 1, rumble: true, pull: true, force: 1, hints: false, binds: { ...BINDS } });
/** Saved choices, with anything missing, unknown or used twice put right. */
export function readPrefs(text: string | null): PadPrefs {
  const p = fresh(); let o: Partial<PadPrefs> | null = null; try { o = JSON.parse(text ?? 'null'); } catch { /* not ours */ } if (!o || typeof o !== 'object') return p;
  if (LAYOUTS.some(([k]) => k === o.layout)) p.layout = o.layout!; if (BRANDS.includes(o.names as Brand)) p.names = o.names!; p.invert = o.invert === true; p.rumble = o.rumble !== false; p.pull = o.pull !== false; if (Number.isFinite(o.force)) p.force = Math.min(1.4, Math.max(0.4, o.force!)); p.hints = o.hints === true; if (Number.isFinite(o.look)) p.look = Math.min(2, Math.max(0.4, o.look!));
  const b = o.binds as Partial<Binds> | undefined; if (b && typeof b === 'object') { const used = new Set<number>(); for (const [a] of ACTIONS) { const v = b[a]; if (v === undefined) p.binds[a] = null; else if (v !== null && FREE.includes(v) && !used.has(v)) { used.add(v); p.binds[a] = v; } else p.binds[a] = null; } }
  return p;
}
/** Gives a button to an action. Whatever had it gets the old one, so nothing is lost by accident. */
export function bind(b: Binds, a: Action, n: number): Binds { if (!FREE.includes(n)) return b; const out = { ...b }; for (const [k] of ACTIONS) if (out[k] === n) out[k] = b[a]; out[a] = n; return out; }
export const doing = (b: Binds, n: number): Action | null => ACTIONS.find(([a]) => b[a] === n)?.[0] ?? null;

/** The same in a room, where time has one speed: the button for slower time talks there, unless talking has a button of its own. */
export const doingIn = (b: Binds, n: number, room: boolean): Action | null => { const a = doing(b, n); return room && a === 'slower' && b.talk === null ? 'talk' : a; };

/** Whose controller it is, from the name the browser gives. */
export function brandOf(id: string): Brand {
  if (/054c|sony|dualsense|dualshock|playstation/i.test(id) || /^wireless controller/i.test(id)) return 'sony'; return /057e|nintendo|joy-con|pro controller|switch/i.test(id) ? 'nintendo' : 'xbox';
}
const NAMES: Record<Brand, Partial<Record<number, string>>> = {
  xbox: { [B.a]: 'A', [B.b]: 'B', [B.x]: 'X', [B.y]: 'Y', [B.lb]: 'LB', [B.rb]: 'RB', [B.lt]: 'LT', [B.rt]: 'RT', [B.back]: 'View', [B.start]: 'Menu', [B.l3]: 'LS', [B.r3]: 'RS' },
  sony: { [B.a]: '\u2715', [B.b]: '\u25cb', [B.x]: '\u25a1', [B.y]: '\u25b3', [B.lb]: 'L1', [B.rb]: 'R1', [B.lt]: 'L2', [B.rt]: 'R2', [B.back]: 'Create', [B.start]: 'Options', [B.l3]: 'L3', [B.r3]: 'R3' },
  nintendo: { [B.a]: 'B', [B.b]: 'A', [B.x]: 'Y', [B.y]: 'X', [B.lb]: 'L', [B.rb]: 'R', [B.lt]: 'ZL', [B.rt]: 'ZR', [B.back]: '\u2212', [B.start]: '+', [B.l3]: 'LS', [B.r3]: 'RS' },
};
const ARROW: Partial<Record<number, string>> = { [B.up]: '\u25b2', [B.down]: '\u25bc', [B.left]: '\u25c0', [B.right]: '\u25b6' }, WAY: Partial<Record<number, string>> = { [B.up]: 'D-pad up', [B.down]: 'D-pad down', [B.left]: 'D-pad left', [B.right]: 'D-pad right' };
/** What is printed on a button. */
export const short = (n: number, brand: Brand) => NAMES[brand][n] ?? ARROW[n] ?? '';
/** The same in words, for a list. */
export const spoken = (n: number | null, brand: Brand) => { if (n === null) return 'None'; if (n === B.l3 || n === B.r3) return `Press ${n === B.l3 ? 'left' : 'right'} stick`; return WAY[n] ?? { '\u2715': 'Cross', '\u25cb': 'Circle', '\u25a1': 'Square', '\u25b3': 'Triangle' }[short(n, brand)] ?? short(n, brand); };

/** What the sticks, triggers and shoulder buttons do in each layout. */
export function helm(l: Layout, brand: Brand): [string, string][] {
  const t = `${short(B.rt, brand)}, ${short(B.lt, brand)}`, s = `${short(B.lb, brand)}, ${short(B.rb, brand)}`;
  if (l === 'stick') return [['Forward, reverse and steer', 'Left stick'], ['Side thrusters', `${short(B.lt, brand)}, ${short(B.rt, brand)} or ${s}`], ['Look around', 'Right stick']];
  return [['Steer', l === 'lefty' ? 'Right stick' : 'Left stick'], ['Forward, reverse', t], ['Side thrusters', s], ['Look around', l === 'lefty' ? 'Left stick' : 'Right stick']];
}

/** Firefox's trigger on an axis of its own: -1 loose, 1 right down, and exactly 0, which it can't really be at, until it first moves. */
const axisPull = (v: number) => { const a = v ? Math.min(1, Math.max(0, (v + 1) / 2)) : 0; return { pressed: a > 0.5, value: a }; };
/** Firefox's D-pad on one axis: -1 is up and the eight ways go round clockwise to 1. Past 1 is nothing, and so is 0 before the first touch. */
function hat(v: number): boolean[] { const n = v && v >= -1.01 && v <= 1.01 ? Math.round(((v + 1) * 7) / 2) : -1, on = (...w: number[]) => w.includes(n); return [on(7, 0, 1), on(3, 4, 5), on(5, 6, 7), on(1, 2, 3)]; }
/**
 * A DualSense as Firefox had it before version 152, and still has it in its long-lived releases 115 and 140. Worked out from Firefox's own source
 * (dom/gamepad: LinuxGamepad.cpp, WindowsGamepad.cpp, CocoaGamepad.cpp) and the order the controller lists its parts in. Null for everything else.
 * On Linux it says "standard", but the triggers sit on two axes at the end and their buttons only say all or nothing. That goes for any Sony pad.
 * On Windows and Mac it has no layout: buttons in Sony's order, and axes by kind on Windows or in the order they come on a Mac, where Bluetooth has another.
 */
function firefoxSony(p: Gamepad): PadState | null {
  if (!/^054c-[0-9a-f]{4}-/i.test(p.id)) return null; const ax = p.axes, b = (i: number) => p.buttons[i] ?? { pressed: false, value: 0 };
  if (p.mapping === 'standard') return ax.length === 6 && p.buttons.length >= 16 ? { axes: ax.slice(0, 4), buttons: p.buttons.map((v, i) => (i === B.lt ? axisPull(ax[4]) : i === B.rt ? axisPull(ax[5]) : v)) } : null;
  if (!/^054c-(0ce6|0df2)-/i.test(p.id) || p.buttons.length < 14) return null; // Linux has 13, and the general guess below is right for it
  const order = ax.length === 10 ? [2, 5, 3, 4, 9] : ax.length === 7 ? (p.buttons.length === 14 ? [2, 3, 5, 6, 4] : [2, 3, 4, 5, 6]) : null; if (!order) return null;
  const [rx, ry, l2, r2, way] = order.map((i) => ax[i]); return { axes: [ax[0], ax[1], rx, ry], buttons: [b(1), b(2), b(0), b(3), b(4), b(5), axisPull(l2), axisPull(r2), b(8), b(9), b(10), b(11), ...hat(way).map((on) => ({ pressed: on, value: on ? 1 : 0 })), b(12)] };
}

/**
 * Reads a pad the browser has no layout for. Only things with the sticks, triggers and buttons of a real gamepad count: wheels, flight sticks and the
 * pretend mouse that Steam makes also turn up in the list, and a mouse resting in a corner would look like a stick held hard over.
 * Triggers here run from -1 to 1 but say 0 until they first move, so each is ignored until it has been seen at rest.
 */
export class Guess {
  private rested = new Set<string>();
  read(p: Gamepad): PadState | null {
    const five = p.buttons.length > 12 ? firefoxSony(p) : null; if (five) return five; if (p.mapping === 'standard') return p; if (p.axes.length < 6 || p.buttons.length < 11 || p.buttons.length > 20 || /mouse|keyboard|touchpad|extest|wheel|pedal|flight|throttle/i.test(p.id)) return null;
    const ax = p.axes, b = (i: number) => p.buttons[i] ?? { pressed: false, value: 0 }, made = (v: number) => ({ pressed: v > 0.5, value: v }), pull = (i: number) => { const k = `${p.index}|${i}`; if (ax[i] < -0.9) this.rested.add(k); return made(this.rested.has(k) ? Math.max(0, (ax[i] + 1) / 2) : 0); };
    const hx = ax[6] ?? 0, hy = ax[7] ?? 0, far = p.buttons.length >= 13, [bk, st, l3, r3] = far ? [8, 9, 11, 12] : [6, 7, 9, 10], [x, y] = far ? [3, 2] : [2, 3];
    return { axes: [ax[0], ax[1], ax[3], ax[4]], buttons: [b(0), b(1), b(x), b(y), b(4), b(5), pull(2), pull(5), b(bk), b(st), b(l3), b(r3), made(Math.max(0, -hy)), made(Math.max(0, hy)), made(Math.max(0, -hx)), made(Math.max(0, hx))] };
  }
}
