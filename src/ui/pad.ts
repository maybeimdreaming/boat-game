// Playing with a controller, using the browser's standard layout. `PadReader` turns sticks and buttons into what they mean, `Cursor` moves a ring around
// whatever can be pressed, and `Pads` joins the two to the game.
import type { Dir } from '../sim/cheats.ts';
import { B, Guess } from './padmap.ts';
export { B };
import type { Layout } from './padmap.ts';


export interface PadState { axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }
export interface Reading {
  /** What the helm is being asked for, -1 to 1. */ throttle: number; rudder: number; sway: number;
  /** The right stick, -1 to 1. */ lookX: number; lookY: number;
  /** Buttons that have just gone down, and all that are down. */ hit: Set<number>; down: ReadonlySet<number>;
  /** A fresh push of the D-pad, or a flick of the right stick. */ flick: Dir | null;
  /** The D-pad again, repeating while it is held, for menus. */ move: Dir | null;
  /** The steering stick used the same way, for menus that have the whole screen. */ nudge: Dir | null;
  /** Something moved or was pressed. */ busy: boolean;
}
const NONE: ReadonlySet<number> = new Set(), DEAD = 0.16, ARROWS: [number, Dir][] = [[B.up, 'up'], [B.down, 'down'], [B.left, 'left'], [B.right, 'right']];
/** Sticks never rest at quite nothing, so the middle counts as nothing and the rest is spread out again. */
export const soft = (v: number) => { const a = Math.abs(v || 0); return a < DEAD ? 0 : (Math.sign(v) * Math.min(1, a - DEAD)) / (1 - DEAD); };
export class PadReader {
  private was: Set<number> | null = null; private armed = true; private held: Dir | null = null; private next = 0; private tilt: Dir | null = null; private tiltAt = 0;
  /** Starts over: whatever is down now has to be let go before it counts. */
  reset() { this.was = null; this.held = null; this.tilt = null; this.armed = false; }
  read(p: PadState, now: number, layout: Layout = 'standard'): Reading {
    const on = (i: number) => { const b = p.buttons[i]; return !!b && (b.pressed || b.value > 0.5); }, pull = (i: number) => { const v = p.buttons[i]?.value ?? 0; return v < 0.06 ? 0 : Math.min(1, v); }, turn = layout === 'lefty' ? 2 : 0, ax = (i: number) => p.axes[i ^ turn] ?? 0;
    const down = new Set<number>(); p.buttons.forEach((_, i) => { if (on(i)) down.add(i); }); const hit = new Set<number>(); if (this.was) for (const i of down) if (!this.was.has(i)) hit.add(i); this.was = down;
    const x = ax(2), y = ax(3), far = Math.max(Math.abs(x), Math.abs(y)); let flick: Dir | null = null;
    if (far < 0.35) this.armed = true; else if (this.armed && far > 0.7) { this.armed = false; flick = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up'; }
    let move: Dir | null = null; for (const [i, d] of ARROWS) if (hit.has(i)) { flick = move = this.held = d; this.next = now + 420; }
    if (this.held && !ARROWS.some(([i, d]) => d === this.held && down.has(i))) this.held = null; if (this.held && !move && now >= this.next) { move = this.held; this.next = now + 130; }
    // The stick that steers also walks through menus. It repeats like the D-pad, and has to come most of the way back before it counts again.
    const sx = ax(0), sy = ax(1), lean = Math.max(Math.abs(sx), Math.abs(sy)), to: Dir = Math.abs(sx) > Math.abs(sy) ? (sx > 0 ? 'right' : 'left') : sy > 0 ? 'down' : 'up'; let nudge: Dir | null = null;
    if (lean < 0.4) this.tilt = null; else if (lean > 0.6 && (this.tilt !== to || now >= this.tiltAt)) { this.tiltAt = now + (this.tilt === to ? 130 : 420); nudge = this.tilt = to; }
    const one = layout === 'stick', slide = (on(B.rb) ? 1 : 0) - (on(B.lb) ? 1 : 0), throttle = one ? soft(-ax(1)) : pull(B.rt) - pull(B.lt), rudder = soft(ax(0)), sway = one ? Math.max(-1, Math.min(1, slide + pull(B.rt) - pull(B.lt))) : slide, lookX = soft(x), lookY = soft(y);
    return { throttle, rudder, sway, lookX, lookY, hit, down, flick, move, nudge, busy: hit.size > 0 || !!nudge || !!(throttle || rudder || sway || lookX || lookY) };
  }
}

export interface Box { left: number; right: number; top: number; bottom: number }
/** The nearest box in a direction: ahead comes first, and being off to one side counts double. -1 if there is nothing that way. */
export function nextBox(from: Box, all: readonly Box[], d: Dir): number {
  const cx = (b: Box) => (b.left + b.right) / 2, cy = (b: Box) => (b.top + b.bottom) / 2, gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1); let best = -1, least = Infinity;
  all.forEach((b, i) => {
    const ahead = d === 'left' ? cx(from) - cx(b) : d === 'right' ? cx(b) - cx(from) : d === 'up' ? cy(from) - cy(b) : cy(b) - cy(from), flat = d === 'left' || d === 'right'; if (ahead < 4) return;
    const side = flat ? gap(from.top, from.bottom, b.top, b.bottom) : gap(from.left, from.right, b.left, b.right); if (flat && side > 0 && gap(from.left, from.right, b.left, b.right) === 0) return; // straight above or below is not beside
    const off = flat ? Math.abs(cy(from) - cy(b)) : Math.abs(cx(from) - cx(b)), cost = ahead + side * 2 + off * 0.2; if (cost < least) { least = cost; best = i; }
  }); return best;
}

/** What the ring can land on. Only the parts of an element it needs, so that it can be tried without a page. */
export type Spot = Pick<HTMLElement, 'getBoundingClientRect' | 'classList' | 'click' | 'isConnected' | 'textContent' | 'scrollIntoView'> & Partial<Pick<HTMLInputElement, 'type' | 'stepUp' | 'stepDown' | 'dispatchEvent' | 'focus'>>;
export class Cursor {
  at: Spot | null = null; private i = 0; private name = '';
  private put(s: Spot | null, all: readonly Spot[]) { if (s !== this.at) this.at?.classList.remove('pad'); this.at = s; if (!s) return; this.i = all.indexOf(s); this.name = s.textContent ?? ''; s.classList.add('pad'); }
  clear() { this.put(null, []); }
  /** Keeps the ring on something that is there. Pages draw themselves again now and then, so it finds the same button in the new ones. */
  keep(all: readonly Spot[], first?: Spot | null) { if (this.at && all.includes(this.at)) { this.at.classList.add('pad'); return; } const lost = !!this.at; this.put((lost ? (all.find((s) => s.textContent === this.name && !!this.name) ?? all[Math.min(this.i, all.length - 1)]) : first && all.includes(first) ? first : all[0]) ?? null, all); }
  move(all: readonly Spot[], d: Dir) {
    if (!this.at) { this.keep(all); return; } const s = this.at; if (s.type === 'range' && (d === 'left' || d === 'right')) { if (d === 'right') s.stepUp?.(); else s.stepDown?.(); s.dispatchEvent?.(new Event('input', { bubbles: true })); return; }
    const rest = all.filter((v) => v !== s), n = nextBox(s.getBoundingClientRect(), rest.map((v) => v.getBoundingClientRect()), d); if (n < 0) return; this.put(rest[n], all); rest[n].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  press() { const s = this.at; if (!s) return; if (s.type === 'text' || s.type === 'search') s.focus?.(); else s.click(); }
  go(s: Spot, all: readonly Spot[]) { this.put(s, all); s.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}

/** Somewhere the ring can go. `whole`: nothing else works until it has been dealt with. */
export interface Scope { root: HTMLElement; whole: boolean; /** What B does here, if anything. */ back?(): void; /** Scrolled by the right stick. */ scroll?: HTMLElement }
export interface PadHost {
  /** The menu or question in front, or null when there is only the boat. */ scope(): Scope | null;
  /** Nobody is steering, so a nudge of the stick is not enough to take over. */ idle(): boolean;
  steer(throttle: number, rudder: number, sway: number): void; look(x: number, y: number, dt: number): void; button(b: number): void;
  /** A direction given while playing. */ flick(d: Dir): void; /** The first sign of life from a controller. */ hello(id: string): void;
  /** Something was done with it just now. */ used?(id: string): void; layout?(): Layout;
}
const SPOTS = 'button, input[type="range"], input[type="text"], input[type="search"], a.btn', TABS = '[role="tab"], #schlooper > nav > button';
const seen = (l: Iterable<HTMLElement>) => [...l].filter((e) => !(e as HTMLButtonElement).disabled && e.getClientRects().length > 0);
/** The pages a menu can be turned through, if there are two or more. */
export const pagesOf = (root: HTMLElement) => { const l = seen(root.querySelectorAll<HTMLElement>(TABS)); return l.length > 1 ? l : []; };
/** The arrow keys in a menu: moves the keyboard to the nearest thing that way. True if there was somewhere to go. */
export function arrowTo(root: HTMLElement, d: Dir, at: Element | null = document.activeElement): boolean {
  const all = seen(root.querySelectorAll<HTMLElement>(SPOTS)), i = all.indexOf(at as HTMLElement); if (!all.length) return false; if (i < 0) { all[0].focus(); return true; }
  const rest = all.filter((_, k) => k !== i), n = nextBox(all[i].getBoundingClientRect(), rest.map((e) => e.getBoundingClientRect()), d); if (n < 0) return false; rest[n].focus(); return true;
}
export class Pads {
  private readers = new Map<number, PadReader>(); private cursor = new Cursor(); private host: PadHost; private root: HTMLElement | null = null; private using = -1; private moving = false; private rest = true; private slack = false; private guess = new Guess();
  /** Takes the next button that goes down, and nothing else happens. For choosing what a button does. */ catch: ((b: number) => void) | null = null;
  /** Buttons that are down right now on the controller in use. */ down: ReadonlySet<number> = new Set();
  constructor(host: PadHost) { this.host = host; }
  /** True once a controller has been used. */
  get used() { return this.using >= 0; }
  private spots(s: Scope): HTMLElement[] { return seen(s.root.querySelectorAll<HTMLElement>(SPOTS)); }
  /** Forgets where the ring was, for when something else is about to have it. */
  drop() { this.cursor.clear(); this.root = null; }
  /** Left and right through the tabs of a page, if it has any. */
  private turn(s: Scope, by: number) { const l = pagesOf(s.root); if (!l.length) return; const i = l.findIndex((e) => e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-current') === 'page'), to = l[(Math.max(0, i) + by + l.length) % l.length]; to.click(); this.cursor.go(to, this.spots(s)); }
  /** Once a frame. `focused` is false while another window has the keyboard: then the pad is somebody else's. */
  step(pads: readonly (Gamepad | null)[], now: number, dt: number, focused = true) {
    let r: Reading | null = null; this.down = NONE; for (const p of pads) {
      if (!p || !p.connected) continue; const st = this.guess.read(p); if (!st) continue; let q = this.readers.get(p.index); if (!q) this.readers.set(p.index, (q = new PadReader())); if (!focused) { q.reset(); continue; }
      const got = q.read(st, now, this.host.layout?.()); if (got.busy && p.index !== this.using) { const first = !this.used; this.using = p.index; if (first) this.host.hello(p.id); } if (got.busy) this.host.used?.(p.id); if (p.index === this.using) { r = got; this.down = got.down; }
    }
    if (!r) { this.steer(0, 0, 0); return; } this.act(r, dt);
  }
  private steer(t: number, r: number, s: number) { const on = !!(t || r || s); if (!on && !this.moving) return; this.moving = on; this.host.steer(t, r, s); }
  private act(r: Reading, dt: number) {
    if (this.catch && r.hit.size) { const f = this.catch; this.catch = null; f([...r.hit][0]); return; }
    const H = this.host, s = H.scope(); if ((s?.root ?? null) !== this.root) { this.cursor.clear(); this.root = s?.root ?? null; }
    // Handing over with the stick still pushed must not take her straight back, so it has to be let go once first.
    const idle = H.idle(), need = idle ? 0.4 : 0, t = Math.abs(r.throttle) > need ? r.throttle : 0, h = Math.abs(r.rudder) > need ? r.rudder : 0; if (idle && !this.rest) this.slack = true; this.rest = idle; if (!t && !h && !r.sway) this.slack = false;
    const paged = !!s && !!s.root.querySelector(TABS), move = r.move ?? (s?.whole ? r.nudge : null), taken = new Set<number>();
    if (s?.whole || (idle && this.slack)) this.steer(0, 0, 0); else this.steer(t, h, paged ? 0 : r.sway);
    let a = r.hit.has(B.a), b = r.hit.has(B.b);
    if (s) {
      if (move || (this.cursor.at ? !this.cursor.at.isConnected : s.whole || !!s.scroll)) {
        const all = this.spots(s);
        if (this.cursor.at || s.whole || s.scroll) this.cursor.keep(all, all.find((e) => e === globalThis.document?.activeElement) ?? s.root.querySelector<HTMLElement>('button.on'));
        if (move) this.cursor.move(all, move); for (const [n] of ARROWS) taken.add(n);
      }
      if (paged) for (const [n, by] of [[B.lb, -1], [B.rb, 1]]) if (r.hit.has(n)) this.turn(s, by);
      if ((a || (s.whole && r.hit.has(B.start))) && this.cursor.at) { this.cursor.press(); a = false; } if (b && s.back && (s.whole || s.scroll || this.cursor.at)) { s.back(); this.cursor.clear(); b = false; } if (s.scroll && r.lookY) s.scroll.scrollTop += r.lookY * 900 * dt; if (s.whole) return;
    }
    if (!s?.scroll) { if (r.lookX || r.lookY) H.look(r.lookX, r.lookY, dt); if (!s && r.flick) H.flick(r.flick); }
    for (const n of r.hit) if (!taken.has(n) && (n !== B.a || a) && (n !== B.b || b)) H.button(n);
  }
}
