// The round button that makes her jump, beside the thrusters on a touch screen. It is only on the page while she may jump, and comes and goes with the stick.
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20h14M12 16V4M6.5 9.5 12 4l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export class JumpButton {
  private b: HTMLButtonElement | null = null; private finger = -1; private readonly at: HTMLElement; private readonly press: (down: boolean) => void;
  /** Goes into `at`. `press` hears it go down and come up. */
  constructor(at: HTMLElement, press: (down: boolean) => void) { this.at = at; this.press = press; }
  /** True while a finger is on it. */ get down() { return this.finger !== -1; }
  show(on: boolean) {
    if (on === !!this.b) return; if (!on) { this.b!.remove(); this.b = null; this.up(); return; }
    const b = (this.b = document.createElement('button')); b.type = 'button'; b.setAttribute('aria-label', 'Jump. Hold for a higher one'); b.innerHTML = ARROW; b.style.touchAction = 'none'; b.style.flex = 'none';
    b.onpointerdown = (e) => { if (this.down) return; this.finger = e.pointerId; try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } b.classList.add('on'); this.press(true); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = (e) => { if (e.pointerId === this.finger) this.up(); }; b.oncontextmenu = (e) => e.preventDefault(); this.at.append(b);
  }
  /** Lets go of it. */
  up() { if (!this.down) return; this.finger = -1; this.b?.classList.remove('on'); this.press(false); }
}
