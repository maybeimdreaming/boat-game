// The plain way to shake a controller: the browser's own vibration, which takes two strengths and a length. Safari on a Mac has it, and so has Chrome.
// Firefox has nothing for an ordinary controller yet (its older `pulse` never reaches one: its own source gives every controller no shakers at all), but
// the moment it offers the same as the others, this takes it up by itself. It can't move the triggers, whatever the browser.
type Play = (type: 'dual-rumble', o: { startDelay: number; duration: number; strongMagnitude: number; weakMagnitude: number }) => Promise<unknown> | undefined;
/** What browsers offer. Each says in its own way whether it can do it. */
export interface Actuator { type?: string; effects?: readonly string[]; canPlayEffectType?(t: string): boolean; playEffect?: Play; reset?(): Promise<unknown> | undefined }
/** The part that shakes, if this controller has one in this browser. */
export function shakerOf(p: { vibrationActuator?: unknown } | null | undefined): Actuator | null {
  const a = p?.vibrationActuator as Actuator | null | undefined; if (typeof a?.playEffect !== 'function') return null;
  try { return (a.effects ? a.effects.includes('dual-rumble') : a.canPlayEffectType ? a.canPlayEffectType('dual-rumble') : true) ? a : null; } catch { return null; }
}
const quiet = (f: () => Promise<unknown> | undefined) => { try { void f()?.catch(() => {}); } catch { /* cannot shake */ } };

/** Turns "this strong, for now" into as few calls as it takes. Each call replaces the one before, so one goes out only when the strength changes or runs out. */
export class Shaker {
  private on: Actuator | null = null; private low = 0; private high = 0; private till = 0;
  /** `ms` is how long it stays like this. A call lasts at most a second, so that nothing goes on by itself if the game stops. */
  set(a: Actuator, low: number, high: number, now: number, ms: number) {
    if (!low && !high) { this.stop(now); return; } if (a === this.on && low === this.low && high === this.high && now < this.till) return;
    const duration = Math.round(Math.min(1000, Math.max(20, ms))); this.on = a; this.low = low; this.high = high; this.till = now + duration; quiet(() => a.playEffect!('dual-rumble', { startDelay: 0, duration, strongMagnitude: low, weakMagnitude: high }));
  }
  /** Quiet again. Says so only if it would otherwise still be going. */
  stop(now: number) { const a = this.on; this.on = null; if (a && now < this.till) quiet(() => (a.reset ? a.reset() : a.playEffect!('dual-rumble', { startDelay: 0, duration: 0, strongMagnitude: 0, weakMagnitude: 0 }))); }
}
