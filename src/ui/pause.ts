// Proper Pause Menu, 3-Slot Save/Load/Delete Manager, New Game Region+Slot Picker, and Title Options modal.
import { holdFocus } from './a11y.ts';
import { Rows } from './controls.ts';
import { markSaved, type Badge } from './offline.ts';
import { PLACES } from '../places.ts';
import type { PlaceInfo } from '../places.ts';
import { boatById } from '../sim/boats.ts';
import { SLOT_IDS, formatSlotTime } from '../sim/slots.ts';
import type { SaveSlotData, SlotId } from '../sim/slots.ts';
import { icon } from './controls.ts';

export type MenuView = 'pause' | 'save' | 'load' | 'new' | 'options' | 'pad' | 'graphics';

export interface PauseOptionsHost {
  getView(): 'real' | 'simple';
  setView(v: 'real' | 'simple'): void;
  getSound(): boolean;
  setSound(on: boolean): void;
  getVolume(): number;
  setVolume(v: number): void;
  getAmbient(): boolean;
  setAmbient(on: boolean): void;
  getNearby(): boolean;
  setNearby(on: boolean): void;
  getDayLen(): string;
  setDayLen(v: string): void;
  getSat(): boolean;
  setSat(v: boolean): void;
  hasStory(): boolean;
  playStory(): void;
  editCharacter(): void;
}

export interface PauseMenuHost {
  /** Whether the game is currently on the Title Screen (vs active gameplay). */
  isTitle(): boolean;
  /** Current map info. */
  here(): PlaceInfo;
  /** True for the real view, which needs more files saved than the simple one. */
  real(): boolean;
  /** Live vessel & voyage summary for the Pause header. */
  summary(): { boat: string; place: string; cash: string; slot: SlotId | null };
  /** All 3 save slots `[slot1, slot2, slot3]`. */
  slots(): readonly (SaveSlotData | null)[];
  /** Currently active slot (1..3) or null. */
  activeSlot(): SlotId | null;
  usd(n: number): string;
  tap(): void;
  /** Resume gameplay (closes pause menu). */
  resume(): void;
  /** Saves current live progress into `slot` and returns updated slot data. */
  saveToSlot(slot: SlotId): SaveSlotData;
  /** Loads `slot` into live game (may reload into saved map). */
  loadSlot(slot: SlotId): void;
  /** Permanently deletes `slot`. */
  deleteSlot(slot: SlotId): void;
  /** Starts a fresh New Game in `placeId` and `slot`. */
  startNewGame(placeId: string, slot: SlotId): void;
  /** Opens full in-game Controls/Options panel when in gameplay. */
  openControls(): void;
  /** Enters Photo Mode from Pause Menu. */
  openPhotoMode(): void;
  /** Returns to Title Screen from Pause Menu. */
  returnToTitle(): void;
  /** Options controls used on the Title Screen Options modal. */
  options: PauseOptionsHost;
  /** The controller page. */
  drawPad(p: Rows): void;
  /** The graphics page. */
  drawGraphics(p: Rows): void;
  /** Saves and closes the game, as far as the browser allows. */
  quit(): void;
  onToggle?(open: boolean, view: MenuView): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const hexCss = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

const DAY_OPTS = [
  ['24', '24 min'],
  ['60', '1 hour'],
  ['1440', 'Real time'],
  ['0', 'Stopped'],
] as const;

export class PauseMenu {
  private root: HTMLElement;
  private host: PauseMenuHost;
  private shell: HTMLElement;
  private headTitle: HTMLElement;
  private headSub: HTMLElement;
  private backBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private body: HTMLElement;
  private view: MenuView = 'pause';
  private origin: 'pause' | 'title' = 'pause';
  private confirmDel: SlotId | null = null;
  private confirmOver: SlotId | null = null;
  private pickedPlace: string;
  private flashMsg = '';

  constructor(root: HTMLElement, host: PauseMenuHost) {
    this.root = root;
    this.host = host;
    this.pickedPlace = host.here().id;

    this.shell = el('div', 'pshell');

    const head = el('header', 'phead');
    this.backBtn = el('button', 'pback');
    this.backBtn.type = 'button';
    this.backBtn.setAttribute('aria-label', 'Back');
    this.backBtn.append(icon('left'));
    this.backBtn.onclick = () => {
      this.host.tap();
      this.back();
    };

    const titles = el('div', 'ptitles');
    this.headTitle = el('h2', '', 'Paused');
    this.headSub = el('span', 'psub', '');
    titles.append(this.headTitle, this.headSub);

    this.closeBtn = el('button', 'pclose');
    this.closeBtn.type = 'button';
    this.closeBtn.setAttribute('aria-label', 'Close menu');
    this.closeBtn.append(icon('close'));
    this.closeBtn.onclick = () => {
      this.host.tap();
      this.close();
    };

    head.append(this.backBtn, titles, this.closeBtn);
    this.body = el('div', 'pbody');
    this.shell.append(head, this.body);
    this.root.replaceChildren(this.shell);

    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) {
        this.host.tap();
        this.close();
      }
    });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  get scrollEl() {
    return this.body;
  }

  get currentView() {
    return this.view;
  }

  open(view: MenuView = 'pause') {
    this.origin = this.host.isTitle() ? 'title' : 'pause';
    this.view = view;
    this.confirmDel = null;
    this.confirmOver = null;
    this.flashMsg = '';
    this.pickedPlace = this.host.here().id;
    this.root.hidden = false;
    this.body.scrollTop = 0;
    this.draw();
    this.host.onToggle?.(true, this.view);
  }

  back() {
    this.confirmDel = null;
    this.confirmOver = null;
    this.flashMsg = '';
    if (this.deeper) { this.go(this.from); return; }
    if (this.origin === 'pause' && this.view !== 'pause') {
      this.view = 'pause';
      this.body.scrollTop = 0;
      this.draw();
    } else {
      this.close();
    }
  }

  close() {
    if (this.root.hidden) return;
    this.confirmDel = null;
    this.confirmOver = null;
    this.flashMsg = '';
    this.root.hidden = true;
    this.host.onToggle?.(false, this.view);
    if (this.origin === 'pause') this.host.resume();
  }

  /** Closes the modal without calling host.resume() (used when transitioning to Controls/Photo/Title). */
  dismissSilent() {
    if (this.root.hidden) return;
    this.confirmDel = null;
    this.confirmOver = null;
    this.flashMsg = '';
    this.root.hidden = true;
    this.host.onToggle?.(false, this.view);
  }

  private go(view: MenuView) {
    this.host.tap();
    this.confirmDel = null;
    this.confirmOver = null;
    this.flashMsg = '';
    this.view = view;
    this.body.scrollTop = 0;
    this.draw();
  }

  draw() {
    if (this.root.hidden) return;
    const sum = this.host.summary();
    const showBack = this.deeper || (this.origin === 'pause' && this.view !== 'pause');
    this.backBtn.hidden = !showBack;
    this.shell.dataset.view = this.view;
    this.shell.toggleAttribute('data-deep', this.deeper);

    if (this.view === 'pause') {
      this.headTitle.textContent = 'Paused';
      this.headSub.textContent = [sum.boat, sum.place, sum.cash, sum.slot ? `Slot ${sum.slot}` : 'Unsaved']
        .filter(Boolean)
        .join(' \u00b7 ');
      this.drawPause();
    } else if (this.view === 'save') {
      this.headTitle.textContent = 'Save Game';
      this.headSub.textContent = 'Choose one of 3 save slots to store your voyage, fleet, and upgrades';
      this.drawSlots('save');
    } else if (this.view === 'load') {
      this.headTitle.textContent = 'Load Game';
      this.headSub.textContent = 'Select a saved voyage to continue, or delete old slots';
      this.drawSlots('load');
    } else if (this.view === 'new') {
      this.headTitle.textContent = 'New Voyage';
      this.headSub.textContent = 'Pick your starting waters and a save slot for a fresh career';
      this.drawNewGame();
    } else if (this.deeper) {
      const pad = this.view === 'pad';
      this.headTitle.textContent = pad ? 'Controller' : 'Graphics';
      this.headSub.textContent = pad ? 'Sticks, buttons and vibration' : 'How much is drawn, and how finely';
      const at = this.body.scrollTop; holdFocus(this.body); this.body.replaceChildren(); this.host[pad ? 'drawPad' : 'drawGraphics'](new Rows(this.body)); this.body.scrollTop = at;
    } else {
      this.headTitle.textContent = 'Options';
      this.headSub.textContent = 'Display, audio, controller, skipper look, and story';
      this.drawOptions();
    }
  }

  /** Pages that go back to the one they were opened from. */
  private get deeper() {
    return this.view === 'pad' || this.view === 'graphics';
  }
  private from: MenuView = 'options';
  private into(view: MenuView) {
    this.from = this.view;
    this.go(view);
  }

  private drawPause() {
    const stack = el('div', 'pstack');
    const makeBtn = (label: string, hint: string, cls: string, fn: () => void) => {
      const b = el('button', `pbtn ${cls}`.trim());
      b.type = 'button';
      b.append(el('b', '', label), el('small', '', hint));
      b.onclick = fn;
      return b;
    };

    const act = this.host.activeSlot();
    const hasAny = this.host.slots().some(Boolean);

    stack.append(
      makeBtn('Resume Voyage', 'Return immediately to the helm', 'primary', () => {
        this.host.tap();
        this.close();
      }),
      makeBtn('Save Game', act ? `Quick-save to Slot ${act} or pick another slot` : 'Store your voyage in Slot 1, 2, or 3', '', () =>
        this.go('save'),
      ),
      makeBtn('Load Game', hasAny ? 'Switch to another saved slot or delete saves' : 'No saved slots yet', '', () =>
        this.go('load'),
      ),
      makeBtn('Options & Controls', 'Self-driving, cameras, display, sound, and logbook', '', () => {
        this.host.tap();
        this.dismissSilent();
        this.host.openControls();
      }),
      makeBtn('Graphics', 'Sharpness, shadows, reflections, and frame limit', '', () => this.into('graphics')),
      makeBtn('Photo Mode', 'Hide the HUD and capture a clean snapshot', '', () => {
        this.host.tap();
        this.dismissSilent();
        this.host.openPhotoMode();
      }),
      makeBtn('Return to Title Screen', 'Auto-saves your active slot and opens the title menu', 'subtle', () => {
        this.host.tap();
        this.dismissSilent();
        this.host.returnToTitle();
      }),
      makeBtn('Save and Quit', act ? `Saves to Slot ${act} and closes the game` : 'Saves your voyage and closes the game', 'subtle', () => {
        this.host.tap();
        this.dismissSilent();
        this.host.quit();
      }),
    );

    this.body.replaceChildren(stack);
  }

  private drawSlots(mode: 'save' | 'load' | 'new') {
    const out: Node[] = [];
    if (this.flashMsg) {
      const msg = el('p', 'pflash', this.flashMsg);
      msg.setAttribute('role', 'status');
      out.push(msg);
    }

    const list = this.host.slots();
    const act = this.host.activeSlot();
    const grid = el('div', 'slots');

    for (let i = 0; i < SLOT_IDS.length; i++) {
      const id = SLOT_IDS[i];
      const data = list[i];
      const isActive = act === id;
      const card = el('article', data ? `scard${isActive ? ' active' : ''}` : 'scard empty');

      const top = el('div', 'stop');
      const tagWrap = el('span', 'stag-wrap');
      tagWrap.append(el('span', 'stag', `SLOT ${id}`));
      if (isActive && data) tagWrap.append(el('span', 'sactive', 'Active'));
      top.append(tagWrap);
      if (data) {
        top.append(el('time', 'stime', formatSlotTime(data.meta.savedAt)));
      }
      card.append(top);

      if (data) {
        const m = data.meta;
        const spec = boatById(m.boatId);
        const titleRow = el('div', 'sboat');
        const dot = el('i', 'sdot');
        dot.style.background = hexCss(spec.accentColor);
        dot.setAttribute('aria-hidden', 'true');
        titleRow.append(dot, el('b', '', m.boatName), el('span', 'srank', m.rank));
        card.append(titleRow, el('small', 'sspec', [m.boatName === spec.name ? '' : spec.name, ...spec.traits].filter(Boolean).join(' \u00b7 ')));

        const placeLine = el('p', 'splace', `${m.placeName}${m.dockName ? ` \u00b7 ${m.dockName}` : ''}`);
        card.append(placeLine);

        const stats = el('div', 'smeta');
        const pills = [
          m.moneyOn ? this.host.usd(Math.floor(m.cash)) : 'Free Play',
          `${m.odoNm.toFixed(1)} nmi`,
          `${m.ownedBoats}/4 boats`,
          `${m.harbors} harbor${m.harbors === 1 ? '' : 's'}`,
        ];
        for (const p of pills) stats.append(el('em', '', p));
        card.append(stats);
      } else {
        card.append(
          el('p', 'sempty-t', 'Empty Save Slot'),
          el('small', 'sempty-s', mode === 'load' ? 'No voyage recorded here yet.' : 'Ready for a fresh save.'),
        );
      }

      const actions = el('div', 'sact');

      if (mode === 'save') {
        const needsConfirm = !!data && !isActive;
        const armed = this.confirmOver === id;
        const saveBtn = el(
          'button',
          armed ? 'sbtn warn' : 'sbtn primary',
          armed ? `Confirm Overwrite Slot ${id}` : data ? (isActive ? `Save Slot ${id}` : `Overwrite Slot ${id}`) : `Save to Slot ${id}`,
        );
        saveBtn.type = 'button';
        saveBtn.onclick = () => {
          this.host.tap();
          if (needsConfirm && !armed) {
            this.confirmOver = id;
            this.confirmDel = null;
            this.draw();
            return;
          }
          this.confirmOver = null;
          this.confirmDel = null;
          this.host.saveToSlot(id);
          this.flashMsg = `Voyage saved to Slot ${id}.`;
          this.draw();
        };
        actions.append(saveBtn);
      } else if (mode === 'load') {
        const loadBtn = el('button', data ? 'sbtn primary' : 'sbtn', data ? `Load Slot ${id}` : 'Empty');
        loadBtn.type = 'button';
        loadBtn.disabled = !data;
        loadBtn.onclick = () => {
          this.host.tap();
          this.dismissSilent();
          this.host.loadSlot(id);
        };
        actions.append(loadBtn);
      } else {
        // New Game mode
        const armed = this.confirmOver === id;
        const startBtn = el(
          'button',
          armed ? 'sbtn warn' : 'sbtn primary',
          armed ? `Confirm Overwrite Slot ${id}` : data ? `Overwrite Slot ${id} & Start` : `Start in Slot ${id}`,
        );
        startBtn.type = 'button';
        startBtn.onclick = () => {
          this.host.tap();
          if (data && !armed) {
            this.confirmOver = id;
            this.confirmDel = null;
            this.draw();
            return;
          }
          this.dismissSilent();
          this.host.startNewGame(this.pickedPlace, id);
        };
        actions.append(startBtn);
      }

      if (data && (this.host.isTitle() || id !== this.host.activeSlot())) { // the one being played can only go from the title screen
        const delArmed = this.confirmDel === id;
        const delBtn = el('button', delArmed ? 'sbtn danger' : 'sbtn ghost', delArmed ? 'Confirm Delete' : 'Delete');
        delBtn.type = 'button';
        delBtn.onclick = () => {
          this.host.tap();
          if (!delArmed) {
            this.confirmDel = id;
            this.confirmOver = null;
            this.draw();
            return;
          }
          this.confirmDel = null;
          this.host.deleteSlot(id);
          this.flashMsg = `Deleted Slot ${id}.`;
          this.draw();
        };
        actions.append(delBtn);
      }

      card.append(actions);
      grid.append(card);
    }

    out.push(grid);
    if (mode === 'new') {
      this.body.append(...out);
    } else {
      holdFocus(this.body);
      this.body.replaceChildren(...out);
    }
  }

  private drawNewGame() {
    holdFocus(this.body);
    this.body.replaceChildren();
    const readyPlaces = PLACES.filter((p) => p.ready || p.id === this.host.here().id);

    const h1 = el('h3', 'psec', '1. Choose Starting Waters');
    const pgrid = el('div', 'pplaces'), badges: Badge[] = [];
    for (const p of readyPlaces) {
      const btn = el('button', p.id === this.pickedPlace ? 'pplace on' : 'pplace');
      btn.type = 'button';
      const tag = el('em', 'kept');
      badges.push({ p, b: btn, tag });
      btn.setAttribute('aria-pressed', String(p.id === this.pickedPlace));
      btn.append(el('b', '', p.name), el('small', '', p.about), tag);
      btn.onclick = () => {
        this.host.tap();
        this.pickedPlace = p.id;
        this.draw();
      };
      pgrid.append(btn);
    }
    void markSaved(badges, this.host.here(), this.host.real());

    const h2 = el('h3', 'psec', '2. Choose Save Slot');
    this.body.append(h1, pgrid, h2);
    this.drawSlots('new');
  }

  private drawOptions() {
    const o = this.host.options;
    holdFocus(this.body);
    this.body.replaceChildren();

    const addSeg = <T extends string>(
      title: string,
      opts: readonly (readonly [T, string])[],
      get: () => T,
      set: (v: T) => void,
    ) => {
      this.body.append(el('h3', 'psec', title));
      const seg = el('div', 'seg pseg');
      const paint = () => {
        [...seg.children].forEach((b, i) => b.classList.toggle('on', opts[i][0] === get()));
      };
      for (const [val, label] of opts) {
        const b = el('button', '', label);
        b.type = 'button';
        b.onclick = () => {
          this.host.tap();
          set(val);
          paint();
        };
        seg.append(b);
      }
      paint();
      this.body.append(seg);
    };

    const addToggle = (title: string, sub: string, get: () => boolean, set: (v: boolean) => void) => {
      const b = el('button', 'tog ptog');
      b.type = 'button';
      b.setAttribute('role', 'switch');
      const s = el('span', '', title);
      if (sub) s.append(el('small', '', sub));
      b.append(el('i'), s);
      const paint = () => {
        const on = get();
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      };
      b.onclick = () => {
        this.host.tap();
        set(!get());
        paint();
      };
      paint();
      this.body.append(b);
    };

    addSeg('The boat\u2019s screen', [['real', '360 cameras'], ['simple', 'Simple']] as const, () => o.getView(), (v) => o.setView(v));
    const gfxBtn = el('button', 'sbtn', 'Graphics settings');
    gfxBtn.type = 'button';
    gfxBtn.onclick = () => this.into('graphics');
    const gfx = el('div', 'pextras');
    gfx.append(gfxBtn);
    this.body.append(gfx);
    addSeg('Day Cycle', DAY_OPTS, () => o.getDayLen(), (v) => o.setDayLen(v));
    addSeg('Chart Style', [['sat', 'Satellite'], ['chart', 'Nautical Chart']] as const, () => (o.getSat() ? 'sat' : 'chart'), (v) => o.setSat(v === 'sat'));

    const volHead = el('h3', 'psec', `Audio Volume`);
    const volVal = el('b', '', `${Math.round(o.getVolume() * 100)}%`);
    volHead.append(volVal);
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'prange';
    slider.min = '0';
    slider.max = '1';
    slider.step = '0.1';
    slider.value = String(o.getVolume());
    slider.setAttribute('aria-label', 'Audio Volume');
    slider.oninput = () => {
      const v = Number(slider.value);
      o.setVolume(v);
      volVal.textContent = `${Math.round(o.getVolume() * 100)}%`;
    };
    this.body.append(volHead, slider);

    addToggle('Sound Effects', 'Horns, chimes, and maritime cues', () => o.getSound(), (v) => o.setSound(v));
    addToggle('Weather, Water & Motor', 'Rain, wind, waves and the electric drive', () => o.getAmbient(), (v) => o.setAmbient(v));
    addToggle('City, Harbor & Wildlife', 'Traffic, bells, passing boats and animals nearby', () => o.getNearby(), (v) => o.setNearby(v));

    this.body.append(el('h3', 'psec', 'Controller, Skipper & Story'));
    const extras = el('div', 'pextras');
    const padBtn = el('button', 'sbtn', 'Controller');
    padBtn.type = 'button';
    padBtn.onclick = () => this.into('pad');
    extras.append(padBtn);
    const charBtn = el('button', 'sbtn', 'Customize Character');
    charBtn.type = 'button';
    charBtn.onclick = () => {
      this.host.tap();
      this.dismissSilent();
      o.editCharacter();
    };
    extras.append(charBtn);

    if (o.hasStory()) {
      const storyBtn = el('button', 'sbtn', 'Replay Opening Story');
      storyBtn.type = 'button';
      storyBtn.onclick = () => {
        this.host.tap();
        this.dismissSilent();
        o.playStory();
      };
      extras.append(storyBtn);
    }
    this.body.append(extras);
  }
}
