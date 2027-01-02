// The deck gun on screen: the mark on whoever is aimed at, the button, the keys, and what everybody in the room sees and hears of a shot.
// The rules are in sim/gun.ts. Loaded only in a room. Nothing of it shows until the switch on the hidden page is on.
import './gun.css';
import type * as THREE from 'three';
import type { Fleet } from '../fleet.ts';
import { GunScene, Rounds } from '../render/gun.ts';
import type { Deck, Spot } from '../render/gun.ts';
import { bearingAt, screenAt } from '../render/view.ts';
import type { Pose, View } from '../render/view.ts';
import { BELT, Gunner, RELOAD, choose } from '../sim/gun.ts';
import type { Burst, Hold, Mark, Shot } from '../sim/gun.ts';
import { SHARED } from '../sim/wire.ts';
import { label } from '../sim/traffic.ts';
import type { Sim } from '../sim/sim.ts';
import { chime, vibrate } from './sound.ts';

export interface GunHost { sim: Sim; fleet: Fleet; stage: HTMLElement; /** Where the picture is pressed and dragged. */ canvas: HTMLElement; /** Readies something new for the view that is on, and then calls back. */ ready(scene: THREE.Scene, o: THREE.Object3D, done: () => void): void; say(title: string, text: string, tone: 'red' | 'plain' | 'blue', ms: number): void; /** Nothing can happen to her just now. */ away?(): boolean }
/** What is on just now. `play`: the world is in view and nothing covers it. */
export interface GunFrame { dt: number; on: boolean; play: boolean; view: View; scene: THREE.Scene; pose: Pose; w: number; h: number; /** The button on a controller is down. */ pad: boolean }

const WHY: Record<Hold, string> = { '': '', idle: '', dock: 'Safe at a dock', safe: 'Only just set out', far: 'Too far off', astern: 'Turn towards them', people: 'People in the way', shore: 'Land in the way' };
/** Seconds for which somebody's gun stays on deck after they last fired it, and between two words about being shot at. */
const OUT = 90, WORD = 10;

export class DeckGun {
  readonly gun: Gunner; private o: GunHost; private rounds = new Rounds(); private scenes = new Map<THREE.Scene, GunScene | null>(); private button: HTMLButtonElement | null = null; private mark: HTMLElement | null = null; private held = new Set<string>(); private latched = false; private padWas = false; private padAt = 0; private aim: [number, number] | null = null; private was = 0; private t = 0; private said = -WORD; private decks = new Map<number, Deck & { way: number }>(); private shooters = new Map<number, { way: number; t: number }>(); private off: (() => void)[] = []; private frame: GunFrame | null = null; private me: Deck & { way: number } = { boat: 'yacht', x: 0, y: 0, z: 0, h: 0, way: 0 };
  constructor(o: GunHost) {
    this.o = o; const g = (this.gun = new Gunner(o.sim)); g.send = (b) => o.fleet.fire(b); g.shown = (b) => { this.burst(o.fleet.id, b); vibrate(12); };
    g.sank = (name, id) => { o.say(`You sank ${name}`, 'They\u2019ll be back at a dock', 'plain', 4500); if (o.sim.mates.blame(id, o.sim.mates.clock.t)) o.sim.emit('fault', name); };
    this.rounds.onHit = (x, y) => { const [k, pan] = this.ear(x, y); chime.ping(k * 0.8, pan); }; o.fleet.onShot = (s) => this.heard(s);
  }
  /** How near something is to the player's ears, 0 to 1, and on which side. */
  private ear(x: number, y: number): [number, number] { const b = this.o.sim.boat, dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy); return [Math.max(0, 1 - d / 900) ** 2, d < 1 ? 0 : ((dx * Math.cos(b.h) - dy * Math.sin(b.h)) / d) * 0.8]; }
  private deck = (id: number): Deck | null => { if (id === this.o.fleet.id) return this.me; const p = this.o.fleet.players.find((q) => q.id === id); return p ?? null; };
  private spot = (id: number): Spot => { if (id >= SHARED) { const v = this.o.sim.traffic.list.find((q) => q.id === id); return v ? { x: v.x, y: v.y, h: v.h, z: 0 } : null; } return this.deck(id); };
  private burst(from: number, b: Burst) { this.shooters.set(from, { way: b[2], t: this.t }); this.rounds.fire(from, b); const d = this.deck(from); if (!d) return; const [k, pan] = from === this.o.fleet.id ? [0.8, 0] : this.ear(d.x, d.y); chime.shots(b[1], k, pan); }
  /** The server has settled somebody's burst. Our own has been seen already. */
  heard(s: Shot) {
    const { sim, fleet } = this.o, [from, , , , , to, k, ahead, across] = s; this.gun.settled(s, fleet.id); if (from !== fleet.id) this.burst(from, s.slice(1) as Burst); if (to !== fleet.id || !k || this.o.away?.()) return;
    const hull = sim.body.hull; sim.shot(from, k, ahead, across); if (sim.body.hull >= hull) return; vibrate(30); const who = fleet.players.find((p) => p.id === from);
    if (who && this.t - this.said > WORD && !sim.over) { this.said = this.t; this.o.say(`${who.name} is shooting at you`, `Your hull ${Math.round(sim.body.hull * 100)}%. Get away, or tie up at a dock`, 'red', 4500); }
  }

  // ---- the trigger ----
  press(how: string) { this.held.add(how); } release(how: string) { this.held.delete(how); }
  /** On a controller a tap keeps firing until the next one, since the thumb that fires also steers. */
  private pad(down: boolean) { if (down === this.padWas) return; this.padWas = down; if (down) { if (this.latched) { this.latched = false; this.release('pad'); return; } this.padAt = this.t; this.press('pad'); } else if (this.held.has('pad')) { if (this.t - this.padAt < 0.3) this.latched = true; else this.release('pad'); } }
  private show() {
    if (this.button) return; const b = (this.button = document.createElement('button')), m = (this.mark = document.createElement('div')), { stage, canvas } = this.o; b.id = 'gunfire'; b.type = 'button'; b.setAttribute('aria-label', 'Hold to fire'); b.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/></svg>';
    b.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } this.press('touch'); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => this.release('touch'); b.onclick = (e) => { if (!e.detail) { if (this.held.has('click')) this.release('click'); else this.press('click'); } }; b.oncontextmenu = (e) => e.preventDefault();
    m.id = 'gunmark'; m.append(document.createElement('i'), document.createElement('b'), document.createElement('span')); stage.append(m, b);
    const on = <K extends keyof GlobalEventHandlersEventMap>(to: EventTarget, k: K, f: (e: GlobalEventHandlersEventMap[K]) => void, capture = false) => { to.addEventListener(k, f as EventListener, capture); this.off.push(() => to.removeEventListener(k, f as EventListener, capture)); }, live = () => !!this.frame?.on && this.frame.play;
    on(window, 'keydown', (e) => { const at = e.target as HTMLInputElement; if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && live() && !(at.tagName === 'INPUT' && at.type !== 'range')) this.press('key'); }); on(window, 'keyup', (e) => { if (e.code === 'KeyG') this.release('key'); }); on(window, 'blur', () => this.stop());
    // The right mouse button fires at what it points to. The left one still looks around.
    const at = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(); this.aim = [e.clientX - r.left, e.clientY - r.top]; }; on(canvas, 'pointerdown', (e) => { if (e.button === 2 && e.pointerType === 'mouse' && live()) e.stopImmediatePropagation(); }, true);
    on(canvas, 'mousedown', (e) => { if (e.button === 2 && live()) { at(e); this.press('mouse'); } }); on(window, 'mousemove', (e) => { if (this.held.has('mouse')) { if (e.buttons & 2) at(e); else this.letGo(); } }); on(window, 'mouseup', (e) => { if (e.button === 2) this.letGo(); }); on(canvas, 'contextmenu', (e) => { if (this.frame?.on) e.preventDefault(); });
  }
  private letGo() { this.release('mouse'); this.aim = null; }
  private stop() { this.held.clear(); this.latched = false; this.aim = null; }

  // ---- each picture ----
  step(f: GunFrame) {
    this.frame = f; this.t += f.dt; const g = this.gun, { sim, fleet } = this.o, me = this.me, p = f.pose; g.on = f.on; g.watch(); me.boat = sim.spec.id; me.x = p.x; me.y = p.y; me.z = p.z; me.h = p.h; me.pitch = p.pitch; me.roll = p.roll;
    if (f.on) { this.show(); this.pad(f.pad && f.play); if (!f.play) this.stop(); this.point(f); } else if (this.button && !this.button.hidden) { this.stop(); this.button.hidden = this.mark!.hidden = true; g.step(f.dt, false, null, sim.boat.h); }
    const decks = this.decks; decks.clear(); if (f.on && !sim.over) { me.way = g.facing; decks.set(fleet.id, me); } for (const [id, s] of this.shooters) { const d = this.t - s.t < OUT && id !== fleet.id ? fleet.players.find((q) => q.id === id) : null; if (!d || d.lost) { this.shooters.delete(id); continue; } decks.set(id, { ...d, way: s.way }); }
    // Made ready while there is somebody who could fire, so that the first shot is no stutter.
    let s = this.scenes.get(f.scene); if (s === undefined && (f.on || fleet.players.length)) { const made = new GunScene(); this.scenes.set(f.scene, null); this.o.ready(f.scene, made.sample(), () => { if (this.scenes.has(f.scene)) { f.scene.add(made.all); this.scenes.set(f.scene, made); } else made.dispose(); }); s = null; }
    if (this.rounds.live) this.rounds.step(f.dt, this.deck, this.spot); else if (!decks.size && !this.busy) return; this.busy = this.rounds.live > 0 || decks.size > 0; s?.update(this.rounds, decks, sim.eyes.light);
  }
  private busy = false;
  private point(f: GunFrame) {
    const g = this.gun, { sim } = this.o, b = this.button!, m = this.mark!, free = f.play && g.free, want = free && this.held.size > 0, cam = f.view.cam, [px, py] = this.aim ?? [f.w / 2, f.h * 0.42]; let t: Mark | null = null;
    if (free) { t = choose(g.around(), (q) => screenAt(cam, q.v.x, q.v.y, 1.5, f.w, f.h), px, py, f.w, !!this.aim, this.was); this.was = t?.to ?? 0; }
    g.step(f.dt, want && (!this.latched || this.held.size > 1 || !!t), t, free ? bearingAt(cam, px, py, f.w, f.h) : sim.boat.h);
    const show = (e: HTMLElement, v: boolean) => { if (e.hidden === v) e.hidden = !v; }; show(b, free); b.classList.toggle('firing', g.firing); b.classList.toggle('held', !!g.hold || g.reload > 0); const left = (g.reload ? 1 - g.reload / RELOAD : g.rounds / BELT).toFixed(2); if (b.dataset.left !== left) { b.dataset.left = left; b.style.setProperty('--left', left); }
    const q = t && screenAt(cam, t.v.x, t.v.y, 1.5, f.w, f.h), why = WHY[g.hold]; show(m, !!q || (want && !!why)); if (m.hidden) return; const [x, y] = q ?? [px, py]; m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateX(-50%)`; m.classList.toggle('held', !!why);
    const kind = t && !t.captain ? label(t.v) : '', name = kind ? kind[0].toUpperCase() + kind.slice(1) : t?.v.name ?? '', sub = why || (g.reload ? 'Reloading' : ''); for (const [e, s] of [[m.children[1], name], [m.children[2], sub]] as const) if (e.textContent !== s) e.textContent = s;
  }
  remove() { this.stop(); for (const f of this.off) f(); this.off.length = 0; this.button?.remove(); this.mark?.remove(); this.button = this.mark = null; for (const s of this.scenes.values()) s?.dispose(); this.scenes.clear(); this.rounds.clear(); this.o.fleet.onShot = () => {}; }
}
/** How to fire, for the hidden page. `button` is the one on the controller in use, if there is one. */
export const gunHelp = (touch: boolean, button: string) => button ? `Tap ${button} to keep firing and again to stop, or hold it. It fires at whoever is nearest the middle of the picture.` : touch ? 'Hold the red button. It fires at whoever is nearest the middle of the picture.' : 'Hold G to fire at whoever is nearest the middle of the picture, or the right mouse button to fire at what you point to.';
