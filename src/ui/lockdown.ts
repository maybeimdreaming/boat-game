// What the display shows while the police have the boat: their own sign, not one of the boat's alerts. It follows whether she is held and nothing else, so it can never outstay them.
import './lockdown.css';
import { MARK, words } from '../render/lockmark.ts';
import { chime } from './sound.ts';

const LIFTED = 4500;
export class Lockdown {
  private box = document.createElement('div'); private title: HTMLElement; private sub: HTMLElement; private held = false; private until = 0; private nudged = 0;
  /** Goes in ahead of the alert, which moves down to make room. */
  constructor(alert: HTMLElement) {
    this.box.id = 'lockdown'; this.box.hidden = true;
    this.box.innerHTML = `<div class="lkcard"><svg viewBox="0 0 96 96" aria-hidden="true"><path class="lkblue" d="${MARK.left}"/><path class="lkred" d="${MARK.right}"/><path class="lkshield" d="${MARK.shield}"/><path class="lkshut" d="${MARK.shut}"/><path class="lkopen" d="${MARK.open}"/><path class="lkbody" d="${MARK.body}"/><path class="lkkey" d="${MARK.key}"/></svg><div><b role="alert"></b><span></span></div></div>`;
    this.title = this.box.querySelector('b')!; this.sub = this.box.querySelector('span')!; alert.before(this.box);
  }
  /** Extends the "lockdown lifted" banner timer while paused. */
  freeze(ms: number) { if (this.until > 0 && ms > 0) this.until += ms; }
  /** Called every time the readouts are. `say` is false where there is nobody to tell, as on the title screen. */
  update(held: boolean, aboard: boolean, gap: number, say: boolean, paused = false) {
    if (held !== this.held) { this.held = held; document.body.classList.toggle('locked', held); this.box.classList.toggle('lifted', !held); this.until = held || !say ? 0 : performance.now() + LIFTED; this.box.hidden = !held && !say; if (held) chime.lockdown(); else if (say) { chime.latch(); this.put('Lockdown lifted', 'You have the controls back'); } }
    if (held) this.put(...words(aboard, gap)); else if (!paused && this.until && performance.now() > this.until) { this.until = 0; this.box.hidden = true; }
  }
  /** Somebody tried the controls. */
  refuse() { const now = performance.now(); if (!this.held || now - this.nudged < 900) return; this.nudged = now; this.box.classList.remove('no'); void this.box.offsetWidth; this.box.classList.add('no'); }
  private put(a: string, b: string) { if (this.title.textContent !== a) this.title.textContent = a; if (this.sub.textContent !== b) this.sub.textContent = b; }
}
