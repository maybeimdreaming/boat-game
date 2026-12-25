// The hunt's own pages: the log of notes and riddles, the lock on the compartment, and the moment it opens.
import './hunt.css';
import { Hunt, type Milestone } from '../sim/hunt.ts';
import type { Sim } from '../sim/sim.ts';
import type { Alerts } from './alerts.ts';
import type { Panel } from './controls.ts';
import { chime } from './sound.ts';
import { chatSheet, logSheet, postcard, showSheets, type Sheet } from './tablet.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export interface HuntHost {
  sim: Sim; alerts: Alerts; get(k: string): string | null; set(k: string, v: string): void; panel(): Panel;
  /** Points a spot out on the map, ready to be sailed to. */
  show(x: number, y: number, dock: string | null): void;
  /** Looks down at the compartment as it opens, then calls back; and goes back to how things were. */
  reveal(then: () => void): void; stow(): void;
  /** Hands over a milestone. */ reward(m: Milestone, place: string): void;
  /** Hands over the prize, and says in words what a license bought earlier gave back, or ''. */ prize(): string;
  /** What the prototype has been keeping count of. */ figures(): [string, string][];
}

export class HuntPages {
  readonly hunt: Hunt; private o: HuntHost; private hint = ''; private draft = ''; private wrong = ''; private pad = false; private typed = ''; private last = -9; private busy = false;
  constructor(o: HuntHost) { this.o = o; this.hunt = new Hunt().load(o.get('hunt')); queueMicrotask(() => this.dot()); }
  private keep() { this.o.set('hunt', JSON.stringify(this.hunt.save())); }

  /** A dot on the boat button and the page's tab while there is something new to read. */
  private dot() { const on = this.hunt.news, b = document.getElementById('bboat')!; b.classList.toggle('news', on); b.setAttribute('aria-label', on ? 'Controls, something new on the Artifact page' : 'Controls'); for (const t of document.querySelectorAll('#ctabs button')) if (t.textContent === 'Artifact') t.classList.toggle('news', on); }

  /** Called with the readouts, a few times a second. */
  tick() {
    const t = this.o.sim.t; if (t - this.last < 0.3 && t >= this.last) return; this.last = t; this.settle(); if (!this.busy && this.hunt.prize()) { this.keep(); this.o.alerts.show('The artifact woke up', `Self-driving is free from now on${this.o.prize()}`, 'blue', 7000); } const e = this.hunt.step(this.o.sim); if (!e) return; this.keep(); this.dot();
    if (e.type === 'rattle') { chime.rattle(); this.o.alerts.show('Something rattles', this.hunt.complete ? 'It\u2019s coming from under the dash' : 'It stops when you slow down', 'plain', 4200); return; }
    if (e.type === 'card') { const p = this.o.panel(); if (p.isOpen && p.tab === 'Artifact') p.redraw(); return; }
    this.hint = ''; chime.notice(); this.o.alerts.show('You found a note', this.hunt.next(e.clue) ? 'It\u2019s in the Artifact log' : 'That\u2019s the last one here. The riddle is in the Artifact log', 'blue', 6500); const p = this.o.panel(); if (p.isOpen && p.tab === 'Artifact') p.redraw();
  }

  /** Hands over whatever has been earned and not yet given. */
  private settle(place = this.hunt.done[0]?.name ?? '') { for (let m = this.hunt.claim(); m; m = this.hunt.claim()) { this.keep(); this.o.reward(m, place); } }
  private cards(): Sheet[] { return this.hunt.done.map((c) => postcard(c.id, c.name, c.digits)); }

  /** The Artifact page: what is known here, what to do next, and how much of the code there is. */
  log(p: Panel) {
    if (this.hunt.read()) { this.keep(); this.dot(); }
    const h = this.hunt, c = h.here(this.o.sim.world.meta.name), known = h.parts().filter((q) => q.digits).length;
    if (h.open) { p.head('The lost artifact', 'Found'); p.note('It was aboard the whole time.'); p.button('Look at the artifact', () => this.look()); } else { p.head('The lost artifact', h.complete ? 'Whole code found' : undefined); p.note('Whoever hid it left notes behind, and a number in pieces: one piece for each place.'); }
    if (!c) p.note('Nobody around here has heard of it. Try somewhere else.');
    else {
      const got = h.found(c), next = h.next(c); p.head(c.name, h.isSolved(c) ? 'Solved' : `${got.length} of ${c.leads.length} notes`);
      if (next) { p.note(next.lead); if (this.hint === c.id + got.length) { p.note(next.hint); const at = next.at; p.button('Show me on the map', () => { p.close(); if ('dock' in at) { const q = this.o.sim.world.meta.places.find((v) => v.n === at.dock); if (q) this.o.show(q.x, q.y, q.n); } else this.o.show(at.x, at.y, null); }); } else p.button('Give me a hint', () => { this.hint = c.id + got.length; p.redraw(); }); }
      else if (!h.isSolved(c)) this.riddle(p, c);
      if (h.isSolved(c) && !h.complete) { const left = h.parts().filter((q) => !q.digits).map((q) => q.clue.name); const where = left.length < 2 ? (left[0] ?? '') : `${left.slice(0, -1).join(', ')} and ${left[left.length - 1]}`; p.note(`That\u2019s everything there is to find here. The rest is in ${where}, which you can sail to from Places on the title screen.`); }
      if (got.length) { p.head('Notes'); for (const l of [...got].reverse()) { const d = el('figure', 'note'); d.append(el('blockquote', '', l.note), el('figcaption', '', l.from)); p.add(d); } }
    }
    p.head('The code', `${known} of ${h.clues.length} ${h.clues.length === 1 ? 'piece' : 'pieces'}`); const list = el('dl', 'pieces'); for (const q of h.parts()) list.append(el('dt', '', q.clue.name), this.cells(q.digits ?? '', 3, q.digits ? '' : 'Not found yet')); p.add(list);
    if (!h.open && known) p.button(known > 1 ? 'Look at the postcards' : 'Look at the postcard', () => { p.close(); showSheets(this.cards(), 'Put them back', () => {}); });
    if (!h.open) p.note(h.complete ? 'That\u2019s all of it. None of the notes say what it opens.' : 'None of the notes say what it opens.');
  }
  private riddle(p: Panel, c: NonNullable<ReturnType<Hunt['here']>>) {
    const f = el('form', 'ask'), i = el('input'), b = el('button', 'btn', 'Answer'), again = document.activeElement?.id === 'riddle', id = `${c.id}?`; i.id = 'riddle'; i.type = 'text'; i.value = this.draft; i.autocomplete = 'off'; i.autocapitalize = 'off'; i.spellcheck = false; i.enterKeyHint = 'go'; i.placeholder = 'Your answer'; i.setAttribute('aria-label', 'Your answer to the riddle'); i.oninput = () => { this.draft = i.value; }; b.type = 'submit';
    p.note(c.ask); f.append(i, b); p.add(f); if (this.wrong) { const w = el('p', 'wrong', this.wrong); w.setAttribute('role', 'status'); p.add(w); } if (this.hint === id) p.note(c.hint); else p.button('Give me a hint', () => { i.blur(); this.hint = id; p.redraw(); });
    f.onsubmit = (e) => { e.preventDefault(); if (!this.draft.trim()) return; i.blur(); if (this.hunt.answer(c, this.draft)) { this.keep(); this.draft = this.wrong = ''; chime.arrive(); this.o.alerts.show('That\u2019s it', `${c.name}: ${c.digits}`, 'blue', 5200); this.settle(c.name); p.redraw(); p.focus(); } else { chime.tap(); this.wrong = `It isn\u2019t \u201c${this.draft.trim()}\u201d.`; p.redraw(); document.getElementById('riddle')?.focus({ preventScroll: true }); } };
    if (again) requestAnimationFrame(() => { i.focus({ preventScroll: true }); i.setSelectionRange(i.value.length, i.value.length); });
  }
  /** A row of digits, with a gap after every third. */
  private cells(s: string, n: number, empty = '') { const d = el('dd', 'cells'); for (let i = 0; i < n; i++) d.append(el('i', s[i] ? 'on' : '', s[i] ?? '')); d.setAttribute('role', 'img'); d.setAttribute('aria-label', s ? s.split('').join(' ') : empty || 'Empty'); return d; }

  /** The compartment, on the Boat page. */
  compartment(p: Panel) {
    const h = this.hunt; p.head('Compartment', h.open ? 'Open' : 'Locked'); if (h.open) { p.note('Under the dash, on the port side.'); p.button('Look at the artifact', () => this.look()); return; }
    p.note('Under the dash, on the port side. It has a keypad, it isn\u2019t in the manual, and the salesman changed the subject.'); if (!this.pad) { p.button('Try the lock', () => { this.pad = true; p.redraw(); document.querySelector<HTMLElement>('#lock')?.focus({ preventScroll: true }); document.querySelector('#lock')?.scrollIntoView({ block: 'nearest' }); }); return; }
    const box = el('div'), show = el('div'), say = el('p'), keys = el('div', 'keys'), n = h.length, now = () => performance.now() / 1000, again = document.activeElement?.closest('#lock') || document.activeElement === document.body; box.id = 'lock'; box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', `Keypad, ${n} digits`); say.setAttribute('role', 'status');
    const paint = (msg = '') => { show.replaceChildren(this.cells(this.typed, n)); const j = h.jammed(now()); say.textContent = j ? `The lock is sulking. Try again in ${j} s.` : msg || `${this.typed.length} of ${n} digits`; box.classList.toggle('jam', j > 0); if (j && box.isConnected) setTimeout(paint, 500); };
    const press = (k: string) => {
      if (this.busy || h.jammed(now())) return; if (k === 'back') this.typed = this.typed.slice(0, -1); else if (k === 'clear') this.typed = ''; else if (this.typed.length < n) this.typed += k; chime.tap(); if (this.typed.length < n) { paint(); return; }
      if (h.unlock(this.typed, now())) { this.keep(); this.typed = ''; this.pad = false; this.open(); } else { chime.rattle(); this.typed = ''; paint('It doesn\u2019t budge.'); }
    };
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back']) { const b = el('button', '', k === 'back' ? '\u232b' : k === 'clear' ? 'Clear' : k); if (k === 'back') b.setAttribute('aria-label', 'Delete the last digit'); b.onclick = () => press(k); keys.append(b); }
    box.onkeydown = (e) => { const k = /^\d$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'back' : e.key === 'Delete' ? 'clear' : ''; if (k && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); press(k); } }; box.append(show, say, keys); p.add(box); paint(); if (again) box.focus({ preventScroll: true });
  }

  private open() {
    this.busy = true; this.settle(); const back = this.hunt.prize() ? this.o.prize() : ''; this.keep(); this.o.panel().close(); this.o.alerts.clear(); chime.latch();
    this.o.reveal(() => { chime.arrive(); showSheets([
      chatSheet('You found the artifact', 'It was on your own boat the whole time. The battery is nearly flat, and it\u2019s still working on something.'),
      logSheet('It\u2019s the one that drives', 'The salesman\u2019s own prototype. Every boat he rents out runs a copy, and you\u2019re sitting on the original.', 'Build notes', [['First try', 'Hit the dock'], ['Second try', 'Hit a different dock'], ['Try 40,112', 'Missed the dock. Told nobody'], ['To do', 'Hide this. Bill by the day']]),
      logSheet('So it\u2019s yours now', `No more daily fee: self-driving is free for good${back}. There\u2019s a golden sock in the character editor, too.`, 'Your account', [['Self-driving', 'Paid, forever'], ['Owner', 'Whoever found it'], ['Salesman', 'Not answering']]),
    ], 'Stand it on the dash', () => { this.busy = false; this.o.stow(); this.o.alerts.show('The sea is still yours', 'It rides at the helm from now on', 'plain', 5000); }); });
  }
  look() { this.o.panel().close(); showSheets([chatSheet('The artifact', 'Still going. Best not to ask.'), logSheet('It kept count', 'Everything it has seen from under the dash.', 'Telemetry', this.o.figures()), ...this.cards()], 'Put it back', () => {}); }
}
