// The line to a DualSense, through WebHID. Browsers ask the player to pick the controller once, from a press of a button.
// One report is on its way at a time. Whatever is wanted by the time it has gone is sent next, so nothing piles up, and the same thing is never said twice.
import { DUALSENSE, EDGE, LOOSE, SONY, report, wireOf } from './dualsense.ts';
import type { Ask, Shape, Wire } from './dualsense.ts';

/** As much of WebHID as is used, since TypeScript doesn't know it yet. */
export interface HidDevice { readonly opened: boolean; readonly vendorId: number; readonly productId: number; readonly productName: string; readonly collections: readonly Shape[]; open(): Promise<void>; close(): Promise<void>; sendReport(id: number, data: BufferSource): Promise<void> }
export interface Hid { getDevices(): Promise<HidDevice[]>; requestDevice(o: { filters: object[] }): Promise<HidDevice[]>; addEventListener(type: 'connect' | 'disconnect', f: (e: { device: HidDevice }) => void): void }
/** `hand`: the press came from the controller, and browsers only open their window for a mouse, a finger or a key. `cable`: Bluetooth, where it can't be used. `blocked`: the computer said no. */
export type Line = 'none' | 'asking' | 'on' | 'hand' | 'nothing' | 'cable' | 'blocked' | 'unknown' | 'lost';
const FILTERS = [DUALSENSE, EDGE].map((productId) => ({ vendorId: SONY, productId, usagePage: 1, usage: 5 }));
const ours = (d: HidDevice) => d.vendorId === SONY && (d.productId === DUALSENSE || d.productId === EDGE);
export const REST: Ask = { right: LOOSE, left: LOOSE, low: 0, high: 0, shake: false };
const level = (v: number) => Math.round(v * 127), alike = (a: Ask, b: Ask | null) => !!b && a.shake === b.shake && level(a.low) === level(b.low) && level(a.high) === level(b.high) && a.right.every((v, i) => v === b.right[i]) && a.left.every((v, i) => v === b.left[i]);

export class Link {
  line: Line = 'none'; wire: Wire = 'cable'; /** Reports sent, for tests. */ sent = 0;
  private hid: Hid | null; private dev: HidDevice | null = null; private size = 0; private seq = 0; private busy = false; /** Null when it may be doing anything, as after a page that closed badly. */ private last: Ask | null = null; private want: Ask = REST; private changed: () => void; private air: boolean; private opening = false;
  /** `air`: whether Bluetooth is all right. On Windows and Mac the first report over Bluetooth changes how the controller talks, and the browser may then stop seeing its sticks. Linux has done that already. */
  constructor(hid: Hid | null, air: boolean, changed: () => void = () => {}) {
    this.hid = hid; this.air = air; this.changed = changed;
    hid?.addEventListener('disconnect', (e) => { if (e.device === this.dev) { this.dev = null; this.put('lost'); } }); hid?.addEventListener('connect', () => { void this.again(); });
  }
  get can() { return !!this.hid; }
  get on() { return this.line === 'on'; }
  private put(l: Line) { if (l === this.line) return; this.line = l; this.changed(); }
  /** Opens the browser's window to pick it. Has to come straight from a press. */
  async connect(pressed = true): Promise<void> {
    if (!this.hid || this.opening || this.on) return; if (!pressed) { this.put('hand'); return; } this.put('asking'); let l: HidDevice[];
    try { l = await this.hid.requestDevice({ filters: FILTERS }); } catch { this.put('hand'); return; } const d = l.find(ours); if (!d) { this.put('nothing'); return; } await this.open(d);
  }
  /** Takes up a controller that was picked before, without asking. Says nothing if there is none, or if it can't be had. */
  async again(): Promise<void> { if (!this.hid || this.dev || this.opening || this.line === 'asking') return; try { const d = (await this.hid.getDevices()).find(ours); if (d && !this.dev && !this.opening) await this.open(d, true); } catch { /* not allowed here */ } }
  private async open(d: HidDevice, quietly = false) {
    const w = wireOf(d.collections); if (!w || (w.wire === 'bluetooth' && !this.air)) { if (!quietly) this.put(w ? 'cable' : 'unknown'); return; }
    this.opening = true; try { if (!d.opened) await d.open(); } catch { if (!quietly) this.put('blocked'); return; } finally { this.opening = false; }
    this.dev = d; this.wire = w.wire; this.size = w.size; this.seq = 0; this.busy = false; this.last = null; this.want = REST; this.put('on');
  }
  /** What it should be doing from now on. */
  ask(a: Ask) { this.want = a; void this.flush(); }
  private async flush() {
    const d = this.dev; if (!d || this.busy) return; this.busy = true;
    try { while (this.dev === d && !alike(this.want, this.last)) {
      const w = this.want, l = this.last, a = l?.shake && !w.shake && (l.low || l.high) ? { ...w, shake: true, low: 0, high: 0 } : w; /* told to stop, and only then left alone */ this.last = a; this.sent++; await d.sendReport(this.wire === 'cable' ? 0x02 : 0x31, report(this.wire, a, this.seq, this.size)); this.seq = (this.seq + 1) & 15;
    } } catch { if (this.dev === d) { this.dev = null; void d.close().catch(() => {}); this.put('lost'); } } finally { if (this.dev === d || !this.dev) this.busy = false; }
  }
  /** Lets go of it altogether. */
  async close() { const d = this.dev; if (!d) return; this.ask(REST); for (let i = 0; i < 20 && this.busy; i++) await new Promise((r) => setTimeout(r, 10)); this.dev = null; this.put('none'); await d.close().catch(() => {}); }
}
