// A DualSense in the game: reads the boat a few times a second, sends what it should feel like, and lets go the moment nobody is steering.
// With the line of dslink.ts open that is everything. Without it the triggers stay loose, and the knocks go through whatever shaking the browser has.
import type { Sim } from '../sim/sim.ts';
import { isDualSense } from './dualsense.ts';
import { Link, REST } from './dslink.ts';
import type { Hid, Line } from './dslink.ts';
import { Feel, calm } from './feel.ts';
import type { Helm } from './feel.ts';
import { Shaker, shakerOf } from './shaker.ts';
import type { Actuator } from './shaker.ts';
import type { PadPrefs } from './padmap.ts';
import type { Rows } from './controls.ts';

/** What of the sim can be felt. */
export type Felt = Pick<Sim, 'boat' | 'charge' | 'harm' | 'body' | 'fouled' | 'aground' | 'ashore' | 'events' | 'dropped'> & { police: { state: string } | null };
/** Somebody is steering, somebody could take over, and how much of the throttle she takes here. */
export interface Hands { live: boolean; idle: boolean; share?: number; /** The controller is in use and the page is in front. Knocks still play out then, so that the last one is felt. */ here?: boolean }
/** Milliseconds between looks. Reports only go out when something has changed. */
const EVERY = 33;
/** How long a try from the settings page lasts, in milliseconds. */
const TRY = 6000;
const SAYS: Partial<Record<Line, string>> = {
  asking: 'Pick the controller in the window your browser opened.', hand: 'Press Connect with the mouse or the Enter key. Browsers don\u2019t take a press from the controller for this.', nothing: 'No controller was picked. If the list was empty, plug it in with a cable and try again.',
  cable: 'On Windows and Mac this works by cable only. Plug the controller in and press Connect again.', unknown: 'The browser doesn\u2019t show this controller the way it should. Plug it in with a cable and try again.', lost: 'The controller went away. Press Connect once it is back.',
};
const LINUX = 'Your computer wouldn\u2019t let the browser reach the controller. Linux needs a rule for that, which comes with Steam in a package most often called steam-devices. Once it is installed, unplug the controller or turn it off, connect it again and press Connect. A browser installed from Flatpak or Snap may also need to be allowed to use devices.', OTHERS = 'The browser couldn\u2019t reach the controller. Another program may be keeping it to itself. Close that program and press Connect again.';

export class Sense {
  readonly link: Link; private feel = new Feel(); private prefs: PadPrefs; private os: 'linux' | 'other'; private id = ''; private at = 0; private seen = -1; private tryTill = 0; private held = false; private helm: Helm = calm(); private shaker = new Shaker(); private act: Actuator | null = null; private clock = 0;
  /** `os`: the browser's word for the system it runs on. */
  constructor(hid: Hid | null, os: string, prefs: PadPrefs, changed: () => void = () => {}) { this.prefs = prefs; this.os = /linux|cros|chrome ?os/i.test(os) && !/android/i.test(os) ? 'linux' : 'other'; this.link = new Link(hid, this.os === 'linux', () => { this.held = this.link.on; this.seen = -1; changed(); }); void this.link.again(); }
  /** Takes the bumps a controller would otherwise get the plain way. False if there is no DualSense to take them. */
  tap(pattern: number | readonly number[]): boolean { if (!isDualSense(this.id) || (!this.link.on && !this.act)) return false; this.feel.tap(pattern); return true; }
  /** A short turn at the helm from the settings page, so that the strength can be judged by hand. */
  show(now: number) { this.tryTill = now + TRY; this.at = now - EVERY; }
  /** Everything loose and still, at once. */
  rest() { this.tryTill = 0; this.feel.clear(); this.held = false; this.link.ask(REST); this.shaker.stop(this.clock); }
  /** Whether there is anything to do for this controller. */
  minds(id: string) { return this.link.on || isDualSense(id); }
  /** Once a picture. `id` is the controller in use, `pad` what the browser has on it, and `now` in milliseconds. */
  step(now: number, s: Felt, hands: Hands, id: string, layout: PadPrefs['layout'], pad?: { vibrationActuator?: unknown } | null) {
    this.id = id; this.clock = now; this.act = isDualSense(id) ? shakerOf(pad) : null; if (!this.link.on && !this.act) return; const trying = now < this.tryTill, live = hands.live && isDualSense(id), here = live || (!!hands.here && isDualSense(id));
    const n = s.dropped + s.events.length; if (this.seen < 0) this.seen = n; const t = now / 1000;
    for (this.seen = Math.max(this.seen, s.dropped); this.seen < n; this.seen++) { const e = s.events[this.seen - s.dropped]; if (here && e.hit && (e.type === 'collision' || e.type === 'ground')) this.feel.knock(t, Math.min(1, e.hit.cost * 2.2 + e.hit.kn / 40), e.hit.zone); }
    if (!live && !trying && !(here && this.feel.busy)) { this.feel.clear(); if (this.held) this.rest(); return; } if (now - this.at < EVERY) return; this.at = now; this.held = true;
    const h = this.helm, b = s.boat; h.live = true; h.thrusters = layout === 'stick';
    if (live) { h.idle = hands.idle; h.u = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h); h.ashore = s.ashore; h.aground = s.aground > 0; h.charge = s.charge; h.weak = !!s.harm && s.charge < 0.05; h.motors = s.body.motors; h.fouled = s.fouled > 0; h.share = hands.share ?? 1; h.slam = b.slam; h.police = s.police?.state ?? 'off'; }
    else if (!trying) Object.assign(h, calm());
    else Object.assign(h, calm(), { live: true, thrusters: layout === 'stick', /* from a standstill up onto the plane and back */ u: 7 - 7 * Math.cos(((this.tryTill - now) / TRY) * 2 * Math.PI) });
    const a = this.feel.now(t, h, this.prefs); if (this.link.on) { this.shaker.stop(now); this.link.ask(a); } else if (this.act) this.shaker.set(this.act, a.low, a.high, now, this.feel.until(t));
  }
  /** If the game stops drawing, as it does when the page is hidden or stuck, nobody is left to say stop. Called on a slow clock of its own. */
  watch(now: number) { if (this.held && now - this.at > 1000) this.rest(); }

  /** The part of the Controller page about all this. Only for a DualSense, or a controller Steam is standing in for. */
  draw(p: Rows, now: () => number, save: () => void, name: string) {
    const f = this.prefs, l = this.link; if (!isDualSense(name) && !l.on) { if (l.can && /28de|steam/i.test(name)) { p.head('DualSense triggers'); p.note('Steam is passing this controller on as one of its own. If it is a DualSense, turn off Steam Input for it or close Steam, and the trigger settings show up here.'); } return; }
    p.head('DualSense triggers'); if (!l.can) { p.note(this.act ? 'This browser can shake the controller, and knocks are felt on the side they come from. It has no way to move the triggers. Chrome and Edge on a computer do.' : 'This browser can\u2019t shake the controller or move its triggers. Chrome and Edge on a computer can do both. Every button, stick and trigger still works here.'); return; }
    if (!l.on) {
      p.note(l.line === 'none' ? 'The triggers can push back with the load on the motors, and bumps can be felt on the side they come from. Press Connect with the mouse or the Enter key, then pick the controller in the window your browser opens.' : l.line === 'blocked' ? (this.os === 'linux' ? LINUX : OTHERS) : SAYS[l.line] ?? '');
      p.button('Connect', () => { const a = (globalThis.navigator as Navigator | undefined)?.userActivation; void l.connect(a ? a.isActive : true).then(() => { if (l.on) this.show(now()); }); }); return;
    }
    p.toggle('Triggers push back', 'Off leaves both loose', () => f.pull, (v) => { f.pull = v; save(); this.show(now()); });
    const say = p.head('Trigger strength', `${Math.round(f.force * 100)}%`); p.slider('Trigger strength', 0.4, 1.4, 0.1, f.force, (v) => { f.force = v; say(`${Math.round(v * 100)}%`); save(); this.show(now()); });
    p.button('Try the triggers', () => this.show(now())); p.note('Hold the right trigger half way for a few seconds. It gets heavier as she climbs onto the plane, then lighter.');
  }
}
