// The boat's own screen. The driving view keeps only what you need at a glance; everything else lives here. Opening it flies the
// camera down to the display at the helm, with the page laid on the glass, until the glass is all there is to see.
import type { BoatSpec } from '../sim/boats.ts';
import { layOn } from '../render/dive.ts';
import type { Glass } from '../render/dive.ts';
import type { View } from '../render/view.ts';

/** Where the flight has got to. The page is laid on the glass during `lay`, and fills the window when it is `on`. */
export type Stage = 'off' | 'go' | 'lay' | 'on';
export type Free = [number, number, number, number];
export const IN = 1.5, OUT = 1.05, LAID = 0.45;
const smooth = (t: number) => t * t * (3 - 2 * t), PIECES = ['glass', 'left', 'right', 'cards', 'bar', 'drive'];

/** The part of the picture that nothing covers, as shares of it, for the boat to sit in. */
export function freeArea(w: number, h: number, page: boolean, card = 0, [st, sr, sl]: readonly [number, number, number] = [0, 0, 0]): Free {
  // Phones have so little room that it is counted in pixels: below the speed and Start, above the cards, and inside the notch.
  const between = (x: number, y: number, r: number, b: number): Free => { const high = Math.max(0.2, (b - y) / h); return [x / w, Math.min(y / h, 1 - high), Math.max(0.3, (r - x) / w), high]; };
  const under = (f: Free): Free => [f[0], f[1], f[2], Math.max(0.24, f[3] - card / h)]; // a ride offer stands on the cards along the bottom
  if (w < 700 && h > w) return page ? [0.3, 0.05, 0.66, 0.24] : between(sl + 10, st + 180, w - sr - 10, h - 284 - card);
  if (h < 520) return between(sl + 168, st + 46, w - sr - 8, h - 112 - card);
  return page ? [0.03, 0.3, 0.38, 0.58] : roomForMap(w, h) ? [0.17, 0.16, 0.32, 0.56] /* an offer stands over the map there */ : under(w < 1100 ? [w < 900 ? 0.36 : 0.31, 0.16, w < 900 ? 0.6 : 0.62, 0.56] : [0.2, 0.16, 0.6, 0.56]);
}
/** Whether the map fits beside the boat, on her own screen. */
export const roomForMap = (w: number, h: number) => w >= 1100 && h >= 560;
/** Whether two rows of labels fit between what is above the boat on a phone and what is below her. */
export const labelsFit = (w: number, h: number, card = 0, st = 0) => !(w > 700 && w < 1000 && h > 440 && h < 640) /* an unfolded phone: the cards take that room */ && (w < 700 && h > w ? h - 464 : h < 520 ? h - 158 : h * 0.56 - 28) - st - card > 100;
/** Puts each label in a corner of its own so that its line runs the shortest way: which corner each of them gets. */
export function corners(at: readonly (readonly [number, number])[], slots: readonly (readonly [number, number])[], was: readonly number[] = []): number[] {
  let best = Infinity, out: number[] = []; const go = (i: number, got: number[], sum: number) => {
    if (sum >= best) return; if (i === at.length) { best = sum; out = got; return; }
    slots.forEach((s, k) => { if (!got.includes(k)) go(i + 1, [...got, k], sum + Math.hypot(at[i][0] - s[0], at[i][1] - s[1]) - (was[i] === k ? 60 : 0)); /* it stays put unless there is something to gain */ });
  }; go(0, [], 0); return out;
}
/** The spots on a boat that the labels point to: metres to starboard, up and astern. */
export const spotsOn = (s: Pick<BoatSpec, 'length' | 'beam' | 'airDraft'>): [number, number, number][] => [[0, 1.35, -s.length * 0.47], [0, s.airDraft * 0.62, -s.length * 0.06], [0, 1.6, -s.length * 0.2], [0, 0.7, s.length * 0.44]];

export interface ScreenHost {
  view(): View; spec(): BoatSpec;
  /** Shows the view that belongs on the screen, or the driving view. */
  swap(on: boolean): Promise<void>;
  /** Whether the view can fly there. Otherwise it just changes over. */ flies(): boolean;
  /** Whether a page is open beside the boat. */ page(): boolean;
  /** Whether the boat is on show, and not the map. */ shown(): boolean;
  /** How much taller a ride offer makes the cards, in pixels. */ card(): number;
  opening(): void; closed(): void; changed(): void;
}

export class BoatScreen {
  stage: Stage = 'off'; private u = 0; private way: -1 | 0 | 1 = 0; private busy = false; private veil = 0; private hold = 0; private queue: (() => void)[] = [];
  private app = document.getElementById('app')!; private shade = document.getElementById('veil')!; private pieces = PIECES.map((id) => ({ el: document.getElementById(id)!, x: 0, y: 0 })); private free: Free | null = null; private o: ScreenHost;
  private stageEl = document.getElementById('stage')!; private size = ''; private notch: [number, number, number] = [0, 0, 0];
  private points = document.getElementById('points')!; private labels = [...this.points.querySelectorAll<HTMLElement>('button')]; private lines = [...this.points.querySelectorAll('path')]; private slot: number[] = []; private put: [number, number][] = [];
  constructor(o: ScreenHost) { this.o = o; }
  /** Open, or on its way there. */
  get open() { return this.stage === 'on' || this.way > 0; }
  private set(s: Stage) {
    if (s === this.stage) return; const was = this.stage; this.stage = s; this.app.dataset.screen = s; if (was === 'lay') for (const p of this.pieces) p.el.style.transform = p.el.style.transformOrigin = '';
    if (s === 'lay') for (const p of this.pieces) { const r = p.el.getBoundingClientRect(); p.x = r.left; p.y = r.top; p.el.style.transformOrigin = `${-r.left}px ${-r.top}px`; } this.o.changed();
  }
  /** Goes to the screen, and then does something there. */
  enter(then?: () => void) {
    if (this.stage === 'on' && !this.way) { then?.(); return; } if (then) this.queue.push(then); if (this.way > 0) return; const first = this.stage === 'off'; this.way = 1; if (!this.o.flies()) this.u = this.veil = 1; if (first) this.o.opening();
  }
  /** Goes back to driving. */
  leave() { if (this.stage === 'off' || this.way < 0) return; this.queue.length = 0; if (this.stage === 'on') void this.off(); else this.way = -1; }
  /** Back to driving at once, for when something else needs the picture. */
  async snap() { if (this.stage === 'off' && !this.way) return; this.queue.length = 0; this.way = 0; this.u = 0; const v = this.o.view(); v.dive?.(0); v.survey(null); this.free = null; this.set('off'); await this.o.swap(false); this.o.view().dive?.(0); this.veil = 0; this.draw(); this.o.closed(); }
  private async on() {
    this.busy = true; const v = this.o.view(); await this.o.swap(true); this.busy = false; if (this.way <= 0) { await this.o.swap(false); return; } this.way = 0; this.set('on'); this.free = this.want(); this.o.view().survey(this.free); v.dive?.(0); this.hold = 4; this.slot = []; for (const f of this.queue.splice(0)) f(); this.o.changed();
  }
  private async off() {
    this.way = -1; this.busy = true; this.veil = 1; this.draw(); await this.o.swap(false); this.busy = false; const v = this.o.view(); if (this.way >= 0) return; const fly = this.o.flies(); this.u = fly ? 1 : 0; if (fly) v.dive?.(1); v.survey(null); this.free = null; this.set(fly ? 'lay' : 'off'); if (!fly) { this.way = 0; this.hold = 3; this.o.closed(); }
  }
  /** The view was changed while the screen was up: shows the boat in it the same way. */
  refit() { if (this.stage === 'on') { this.free = this.want(); this.o.view().survey(this.free); this.slot = []; } }
  private want(): Free {
    const w = this.stageEl.clientWidth || innerWidth, h = this.stageEl.clientHeight || innerHeight, size = `${w} ${h}`; if (size !== this.size) { this.size = size; const c = getComputedStyle(document.documentElement), n = (v: string) => parseFloat(c.getPropertyValue(v)) || 0; this.notch = [n('--st'), n('--sr'), n('--sl')]; }
    return freeArea(w, h, this.o.page(), this.o.card(), this.notch);
  }
  private draw() { const k = Math.min(1, this.veil); this.shade.style.opacity = String(k); this.shade.hidden = k <= 0; this.app.style.setProperty('--fade', String(this.stage === 'lay' ? smooth(Math.min(1, Math.max(0, (this.u - 0.5) / 0.2))) : this.stage === 'go' ? Math.max(0, 1 - this.u / 0.2) : 1)); }
  /** Before each picture. `dt` is in real seconds, whatever the game is doing. */
  tick(dt: number) {
    if (this.way && !this.busy) {
      this.u = Math.min(1, Math.max(0, this.u + (this.way * Math.min(dt, 0.05)) / (this.way > 0 ? IN : OUT))); this.veil = Math.max(0, (this.u - 0.86) / 0.14);
      if (this.way > 0 && this.u >= 1) { this.veil = 1; this.draw(); if (this.o.flies()) this.o.view().dive?.(1); void this.on(); return; }
      if (this.u <= 0) { this.way = 0; this.o.view().dive?.(0); this.set('off'); this.draw(); this.o.closed(); return; }
      this.set(this.u < LAID ? 'go' : 'lay'); this.o.view().dive?.(smooth(this.u)); this.draw(); return;
    }
    if (this.free && !this.busy) { const to = this.want(), f = this.free, k = 1 - Math.exp(-dt * 11); if (to.some((v, i) => Math.abs(v - f[i]) > 0.001)) { for (let i = 0; i < 4; i++) f[i] += (to[i] - f[i]) * k; this.o.view().survey(f); } }
    if (this.veil > 0 && !this.busy) { if (this.hold > 0) this.hold--; else this.veil = Math.max(0, this.veil - dt / 0.25); this.draw(); }
  }
  /** After each picture, when it is known where things came out. */
  place(dt: number) {
    if (this.stage === 'lay') { const g = this.o.view().glass?.() as { q: [number, number][]; g: Glass } | null | undefined; if (g) { const t = layOn(g.q, g.g, innerWidth, innerHeight, this.u); for (const p of this.pieces) p.el.style.transform = t; } return; }
    const show = this.stage === 'on' && !!this.free && !this.o.page() && this.o.shown() && labelsFit(this.stageEl.clientWidth, this.stageEl.clientHeight, this.o.card(), this.notch[0]); if (this.points.hidden === show) { this.points.hidden = !show; this.slot = []; } if (!show) return;
    const v = this.o.view(), W = this.points.clientWidth, H = this.points.clientHeight, [x, y, w, h] = this.free!, L = (x + 0.02) * W, R = (x + w - 0.02) * W, edge = W < 701 || H < 521 ? 3 : 0.03 * H, T = y * H + edge, B = (y + h) * H - edge, slots = [[L, T], [R, T], [L, B], [R, B]] as const;
    const at = spotsOn(this.o.spec()).map((s) => v.onBoard(...s) ?? [W / 2, H / 2] as [number, number]), fresh = !this.slot.length; this.slot = corners(at, slots, this.slot); const k = fresh ? 1 : 1 - Math.exp(-dt * 9);
    this.labels.forEach((el, i) => {
      const s = this.slot[i], bw = el.offsetWidth, bh = el.offsetHeight, to: [number, number] = [s % 2 ? slots[s][0] - bw : slots[s][0], s > 1 ? slots[s][1] - bh : slots[s][1]], p = fresh ? (this.put[i] = to) : this.put[i]; p[0] += (to[0] - p[0]) * k; p[1] += (to[1] - p[1]) * k;
      el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; const cx = Math.min(p[0] + bw, Math.max(p[0], at[i][0])), low = at[i][1] > p[1] + bh / 2, cy = low ? p[1] + bh : p[1]; this.lines[i].setAttribute('d', `M${cx.toFixed(1)} ${cy.toFixed(1)}L${at[i][0].toFixed(1)} ${at[i][1].toFixed(1)}m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`);
    });
  }
}
