// The small live picture in the corner of the driving view: what the self-driving sees and means to do, or the map instead.
import type { SimpleView } from '../render/simple.ts';
import type { Pose } from '../render/view.ts';
import type * as THREE from 'three';

export type Shown = 'view' | 'map';

/** Seconds between pictures. Phones and weaker machines get fewer, since this is drawn on top of everything else. */
export const beat = (phone: boolean, lower: boolean) => (phone ? 1 / 12 : lower ? 1 / 15 : 1 / 30);
/** Whether there is enough water under her, for the depth beside the picture. */
export const depthTone = (depth: number, draft: number) => (depth < draft + 1 ? 'red' : depth < draft + 2.5 ? 'amber' : 'plain');

export interface SeeHost {
  /** Makes the view it is drawn with. */ make(): Promise<SimpleView | null>;
  renderer(): THREE.WebGLRenderer; hour(): number;
  /** Whether this machine can be asked to draw it, on top of the view outside. */ able(): boolean;
  /** Whether the corner is on show at all. */ up(): boolean;
}

export class See {
  want: Shown; private o: SeeHost; private c: HTMLCanvasElement; private g: CanvasRenderingContext2D; private every: number;
  private view: SimpleView | null = null; private making = false; private failed = false; private t = 1; private w = 0; private h = 0;
  constructor(c: HTMLCanvasElement, want: Shown, every: number, o: SeeHost) { this.c = c; this.g = c.getContext('2d', { alpha: false })!; this.want = want; this.every = every; this.o = o; }
  /** What the corner has in it just now. */
  get shown(): Shown { return this.want === 'view' && this.view && !this.failed && this.o.able() ? 'view' : 'map'; }
  resize(w: number, h: number, dpr: number) {
    const W = Math.round(w * dpr), H = Math.round(h * dpr); if (W < 2 || H < 2 || (W === this.w && H === this.h)) return;
    this.w = this.c.width = W; this.h = this.c.height = H; this.t = 1;
  }
  /** Makes it ready with nothing on screen, so the first picture doesn't hold up the game. */
  private async ready() {
    this.making = true;
    try { const v = await this.o.make(); if (!v) { this.failed = true; return; } v.setHour(this.o.hour()); await this.o.renderer().compileAsync(v.scene, v.cam); this.view = v; }
    catch (e) { console.error(e); this.failed = true; } finally { this.making = false; }
  }
  /** Something else is shown over it, so there is nothing to draw. */
  covered = false;
  /** Before the picture of the world outside, which is then drawn over the part of the canvas this one used. */
  draw(pose: Pose, lead: number, dt: number, rate: number) {
    if (this.covered) return;
    if (this.want !== 'view' || this.failed || !this.o.up() || !this.o.able()) return;
    if (!this.view) { if (!this.making) void this.ready(); return; }
    this.t += dt; if (this.t < this.every || !this.w) return; const gone = Math.min(this.t, 0.2); this.t = 0;
    this.view.setHour(this.o.hour()); this.view.inset(this.g, pose, lead, gone, rate);
  }
}
