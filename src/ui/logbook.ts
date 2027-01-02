// PROG-01: Captain's Log UI (License Rank, Harbor Discovery Passport, Photo Mode, Cross-Device Save Transfer).
import {
  DISCOVERY_BONUS,
  decodeTransfer,
  rankFor,
} from '../sim/progress.ts';
import type { Logbook, RankInput } from '../sim/progress.ts';
import type { Place } from '../sim/world.ts';
import type { Panel } from './controls.ts';

export interface LogbookHost {
  /** Whether there is saving and loading, which a room has not. */
  saves: boolean;
  logbook: Logbook;
  /** Current map ID (e.g. `world.meta.id` / `here.id`). */
  placeId: string;
  /** Current map display name (e.g. `world.meta.name` / `here.name`). */
  placeName: string;
  /** All docks and anchorages on the current map (`world.meta.places`). */
  places: readonly Place[];
  /** Lifetime stats used to compute the Captain License rank. */
  stats: RankInput;
  /** Whether money is enabled (affects first-visit bonus copy). */
  paid?: boolean;
  /** Optional set of Full-Service Marina names on the current map. */
  marinas?: ReadonlySet<string>;
  /** Sets course to a harbor/anchorage clicked in the passport. */
  sailTo(place: Place): void;
  /** Hides the HUD and enters Photo Mode. */
  enterPhotoMode(): void;
  /** Encodes the current portable save code (e.g. `encodeTransfer(store.get)`). */
  exportSave(): string;
  /** Applies validated imported key/value save data and reloads or refreshes state. */
  importSave(data: Record<string, string>): string | null;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** Draws the Captain's Log section inside a Controls panel tab (e.g. Trips or its own Log tab). */
export function drawLogbook(p: Panel, host: LogbookHost) {
  const { logbook, placeId, placeName, places, stats } = host;

  // ---- Captain License Rank ----
  const info = rankFor(stats);
  p.head('Captain License', info.rank.title);
  p.bar(info.progress);
  if (info.next) {
    const need = Math.max(1, info.next.minScore - info.score);
    p.note(`${info.rank.tagline} ${info.score} / ${info.next.minScore} pts — ${need} pts to ${info.next.title}.`);
  } else {
    p.note(`${info.rank.tagline} ${info.score} pts — highest license achieved.`);
  }
  const boats = Math.max(1, Math.floor(stats.ownedBoats || 1));
  p.stats([
    ['Harbors discovered', String(logbook.totalFound())],
    ['Clean manual dockings', String(logbook.cleanDocks)],
    ['Schlooper rides', String(Math.max(0, Math.floor(stats.rides || 0)))],
    ['Fleet owned', `${boats} boat${boats === 1 ? '' : 's'}`],
  ]);

  // ---- Harbor Discovery Passport ----
  const prog = logbook.progressFor(placeId, places.length);
  p.head(`${placeName} Passport`, `${prog.found} / ${prog.total}`);
  p.bar(prog.pct);
  p.note(
    prog.found < prog.total
      ? host.paid === false
        ? 'Tap an undiscovered harbor or anchorage to set course and log it in your passport.'
        : `Every new dock or anchorage pays a +$${DISCOVERY_BONUS} first-visit bonus. Tap an undiscovered harbor to set course.`
      : `Every dock and anchorage in ${placeName} has been logged.`,
  );

  if (places.length > 0) {
    const grid = el('div', 'lpass');
    for (const spot of places) {
      const seen = logbook.hasVisited(placeId, spot.n);
      const isMarina = spot.mode === 'dock' && !!host.marinas?.has(spot.n);
      const btn = el('button', seen ? 'lspot done' : 'lspot');
      btn.type = 'button';
      btn.setAttribute('aria-label', seen ? `${spot.n} (discovered) — set course` : `${spot.n} (undiscovered) — set course`);

      const mark = el('span', seen ? 'lmark done' : 'lmark', seen ? '\u2713' : '\u25cb');
      const label = el('span', 'lname');
      label.append(el('b', '', spot.n), el('small', '', isMarina ? 'Full-Service Marina' : spot.mode === 'dock' ? 'Dock' : 'Anchorage'));
      btn.append(mark, label);
      btn.onclick = () => host.sailTo(spot);
      grid.append(btn);
    }
    p.add(grid);
  }

  // ---- Photo Mode ----
  p.head('Photo Mode');
  p.note('Hide the HUD and capture a clean snapshot of your vessel and the bay.');
  p.button('Hide HUD & snap photo', () => host.enterPhotoMode());

  // ---- Cross-Device Transfer Save (Phone <-> Desktop) ----
  if (!host.saves) return;
  p.head('Transfer Save', 'Phone \u2194 Desktop');
  p.note('Copy your save code to move cash, fleet, upgrades, and discoveries between devices.');

  const status = el('p', 'lstatus');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const exportBox = el('input', 'code lcode');
  exportBox.type = 'text';
  exportBox.readOnly = true;
  exportBox.hidden = true;
  exportBox.setAttribute('aria-label', 'Exported save code');
  exportBox.onclick = () => exportBox.select();

  const copyBtn = el('button', 'btn', 'Copy save code');
  copyBtn.type = 'button';
  copyBtn.onclick = () => {
    const code = host.exportSave();
    exportBox.value = code;
    exportBox.hidden = false;
    status.className = 'lstatus';
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(
        () => {
          status.textContent = 'Save code copied — paste it on your other device.';
        },
        () => {
          exportBox.focus();
          exportBox.select();
          status.textContent = 'Copy the save code shown below.';
        },
      );
    } else {
      exportBox.focus();
      exportBox.select();
      status.textContent = 'Copy the save code shown below.';
    }
  };
  p.add(copyBtn);
  p.add(exportBox);

  const importRow = el('div', 'ltransfer');
  const importBox = el('input', 'code lcode');
  importBox.type = 'text';
  importBox.placeholder = 'Paste SOCK1: save code here';
  importBox.autocomplete = 'off';
  importBox.spellcheck = false;
  importBox.setAttribute('aria-label', 'Import save code');

  let armed: Record<string, string> | null = null;
  const restoreBtn = el('button', 'btn', 'Restore');
  restoreBtn.type = 'button';

  const disarm = () => {
    armed = null;
    restoreBtn.textContent = 'Restore';
    restoreBtn.classList.remove('confirm');
  };

  importBox.oninput = () => {
    if (armed) disarm();
    status.textContent = '';
    status.className = 'lstatus';
  };

  restoreBtn.onclick = () => {
    const parsed = decodeTransfer(importBox.value);
    if (!parsed) {
      disarm();
      status.className = 'lstatus err';
      status.textContent = 'Invalid save code. Paste the complete SOCK1: code.';
      return;
    }
    if (!armed) {
      armed = parsed;
      const n = Object.keys(parsed).length;
      restoreBtn.textContent = 'Confirm Restore';
      restoreBtn.classList.add('confirm');
      status.className = 'lstatus';
      status.textContent = `Valid code (${n} item${n === 1 ? '' : 's'}). Press Confirm Restore to play it here. It gets an empty slot, or takes the place of the game you are playing if there is none.`;
      return;
    }
    const data = armed;
    disarm();
    importBox.value = '';
    status.className = 'lstatus';
    const why = host.importSave(data);
    if (why) status.className = 'lstatus err';
    status.textContent = why ?? 'Save restored!';
  };

  importRow.append(importBox, restoreBtn);
  p.add(importRow);
  p.add(status);
}

// ---- Photo Mode Studio Controller ----

export interface PhotoModeOptions {
  /** The WebGL canvas to capture (fallback when `capturePhoto` is not provided). */
  canvas: HTMLCanvasElement;
  /** Optional callback to render a fresh frame immediately before fallback capture. */
  renderFrame?: () => void;
  /** Maximum-fidelity supersampled screenshot capture callback (returns lossless PNG data URL). */
  capturePhoto?: () => string | null;
  /** Filename prefix for downloaded PNG snapshots. */
  filename?: string;
  /** Called whenever Photo Mode turns on or off. */
  onChange?: (active: boolean) => void;
  /** Reads current studio camera parameters (FOV deg, Dutch roll deg, optional hour 0..24). */
  getParams?: () => { fov: number; roll: number; hour?: number };
  /** Applies studio FOV (deg), roll (deg), or Time-of-Day preview hour (0..24). */
  onParams?: (p: { fov?: number; roll?: number; hour?: number }) => void;
  /** Resets the studio camera & preview lighting back to entry framing. */
  onReset?: () => void;
  /** Optional shutter click audio hook. */
  onShutter?: () => void;
}

export function formatPhotoHour(h: number): string {
  const norm = ((h % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  const h12 = ((hh + 11) % 12) + 1;
  return `${h12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`;
}

const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * AAA Studio Photo Mode controller: freezes HUD chrome, manages the glassmorphic
 * studio bar (FOV, Roll, Time-of-Day preview, Rule-of-Thirds grid, Hide UI, Reset,
 * HD Snap, Done), shutter flash, and keyboard shortcuts (`Esc`, `H`, `G`, `R`, `Space`/`Enter`).
 */
export class PhotoMode {
  private opts: PhotoModeOptions;
  private bar: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;
  private pillEl: HTMLButtonElement | null = null;
  private fovInput: HTMLInputElement | null = null;
  private fovVal: HTMLElement | null = null;
  private rollInput: HTMLInputElement | null = null;
  private rollVal: HTMLElement | null = null;
  private hourInput: HTMLInputElement | null = null;
  private hourVal: HTMLElement | null = null;
  private gridBtn: HTMLButtonElement | null = null;
  private hideBtn: HTMLButtonElement | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  private on = false;
  private gridOn = false;
  private hiddenUi = false;
  private curFov = 48;
  private curRoll = 0;
  private curHour = 12;
  private initFov = 48;
  private initRoll = 0;
  private initHour = 12;

  private onKey = (e: KeyboardEvent) => {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key, code = e.code;
    if (key === 'Escape' || code === 'Escape') {
      e.preventDefault();
      this.exit();
      return;
    }
    if (code === 'KeyH' || key === 'h' || key === 'H') {
      e.preventDefault();
      this.setUiHidden(!this.hiddenUi);
      return;
    }
    if (code === 'KeyG' || key === 'g' || key === 'G') {
      e.preventDefault();
      this.setGrid(!this.gridOn);
      return;
    }
    if (code === 'KeyR' || key === 'r' || key === 'R') {
      e.preventDefault();
      this.reset();
      return;
    }
    if (code === 'Space' || key === ' ' || code === 'Enter' || key === 'Enter') {
      const target = e.target as { tagName?: string; dataset?: Record<string, string | undefined> } | null;
      if (target?.tagName === 'BUTTON' && target.dataset?.act && target.dataset.act !== 'snap') return;
      e.preventDefault();
      this.snap();
    }
  };

  constructor(opts: PhotoModeOptions) {
    this.opts = opts;
  }

  get active(): boolean {
    return this.on;
  }

  get grid(): boolean {
    return this.gridOn;
  }

  get uiHidden(): boolean {
    return this.hiddenUi;
  }

  get params(): { fov: number; roll: number; hour: number } {
    return { fov: this.curFov, roll: this.curRoll, hour: this.curHour };
  }

  private makeSlider(
    labelText: string,
    min: number,
    max: number,
    step: number,
    value: number,
    fmt: (v: number) => string,
    onInput: (v: number) => void,
  ): { wrap: HTMLElement; input: HTMLInputElement; val: HTMLElement } {
    const wrap = el('label', 'photo-slider');
    const head = el('span', 'photo-shead');
    const name = el('span', '', labelText);
    const val = el('b', '', fmt(value));
    head.append(name, val);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.setAttribute('aria-label', labelText);
    input.oninput = () => {
      const n = Number(input.value);
      if (Number.isFinite(n)) onInput(n);
    };

    wrap.append(head, input);
    return { wrap, input, val };
  }

  private syncControls() {
    if (this.fovInput) this.fovInput.value = String(Math.round(this.curFov));
    if (this.fovVal) this.fovVal.textContent = `${Math.round(this.curFov)}\u00b0`;
    if (this.rollInput) this.rollInput.value = String(Math.round(this.curRoll));
    if (this.rollVal) {
      const r = Math.round(this.curRoll);
      this.rollVal.textContent = `${r > 0 ? '+' : ''}${r}\u00b0`;
    }
    if (this.hourInput) this.hourInput.value = this.curHour.toFixed(1);
    if (this.hourVal) this.hourVal.textContent = formatPhotoHour(this.curHour);
    if (this.gridBtn) {
      this.gridBtn.classList.toggle('on', this.gridOn);
      this.gridBtn.setAttribute('aria-pressed', String(this.gridOn));
    }
    if (this.hideBtn) {
      this.hideBtn.classList.toggle('on', this.hiddenUi);
      this.hideBtn.setAttribute('aria-pressed', String(this.hiddenUi));
    }
    if (this.gridEl) this.gridEl.hidden = !this.gridOn;
  }

  setGrid(on: boolean) {
    this.gridOn = !!on;
    this.syncControls();
  }

  setUiHidden(hidden: boolean) {
    this.hiddenUi = !!hidden;
    document.body.classList.toggle('photo-clean', this.hiddenUi);
    if (this.bar) this.bar.setAttribute('aria-hidden', String(this.hiddenUi));
    if (this.pillEl) this.pillEl.hidden = !this.hiddenUi;
    this.syncControls();
  }

  setFov(fov: number) {
    this.curFov = clampNum(fov, 22, 85);
    this.syncControls();
    this.opts.onParams?.({ fov: this.curFov });
  }

  setRoll(roll: number) {
    this.curRoll = clampNum(roll, -25, 25);
    this.syncControls();
    this.opts.onParams?.({ roll: this.curRoll });
  }

  setHour(hour: number) {
    this.curHour = clampNum(hour, 0, 24);
    this.syncControls();
    this.opts.onParams?.({ hour: this.curHour });
  }

  reset() {
    if (!this.on) return;
    this.opts.onReset?.();
    const p = this.opts.getParams?.();
    this.curFov = clampNum(p?.fov ?? this.initFov, 22, 85);
    this.curRoll = clampNum(p?.roll ?? this.initRoll, -25, 25);
    this.curHour = clampNum(p?.hour ?? this.initHour, 0, 24);
    this.syncControls();
  }

  enter() {
    if (this.on) return;
    this.on = true;
    this.gridOn = false;
    this.hiddenUi = false;
    document.body.classList.add('photo');
    document.body.classList.remove('photo-clean', 'photo-flash');

    // Rule-of-Thirds 3x3 framing grid overlay
    const grid = el('div', 'photogrid');
    grid.id = 'photogrid';
    grid.setAttribute('aria-hidden', 'true');
    grid.hidden = true;
    grid.append(
      el('i', 'photogrid-v v1'),
      el('i', 'photogrid-v v2'),
      el('i', 'photogrid-h h1'),
      el('i', 'photogrid-h h2'),
      el('i', 'photogrid-c'),
    );
    document.body.append(grid);
    this.gridEl = grid;

    // Glassmorphic studio control bar
    const bar = el('div', 'photobar');
    bar.id = 'photobar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Photo Mode studio controls');

    const sliders = el('div', 'photo-sliders');
    const fov = this.makeSlider('FOV', 22, 85, 1, this.curFov, (v) => `${Math.round(v)}\u00b0`, (v) => this.setFov(v));
    const roll = this.makeSlider('Roll', -25, 25, 1, this.curRoll, (v) => `${v > 0 ? '+' : ''}${Math.round(v)}\u00b0`, (v) => this.setRoll(v));
    const tod = this.makeSlider('Time of Day', 0, 24, 0.1, this.curHour, (v) => formatPhotoHour(v), (v) => this.setHour(v));
    this.fovInput = fov.input; this.fovVal = fov.val;
    this.rollInput = roll.input; this.rollVal = roll.val;
    this.hourInput = tod.input; this.hourVal = tod.val;
    sliders.append(fov.wrap, roll.wrap, tod.wrap);

    const actions = el('div', 'photo-actions');
    const util = el('div', 'photo-group');
    const primary = el('div', 'photo-group');

    const gridBtn = el('button', 'pchip', 'Grid');
    gridBtn.type = 'button';
    gridBtn.dataset.act = 'grid';
    gridBtn.onclick = () => this.setGrid(!this.gridOn);
    this.gridBtn = gridBtn;

    const hideBtn = el('button', 'pchip', 'Hide UI');
    hideBtn.type = 'button';
    hideBtn.dataset.act = 'hide';
    hideBtn.onclick = () => this.setUiHidden(!this.hiddenUi);
    this.hideBtn = hideBtn;

    const resetBtn = el('button', 'pchip', 'Reset');
    resetBtn.type = 'button';
    resetBtn.dataset.act = 'reset';
    resetBtn.onclick = () => this.reset();

    const snapBtn = el('button', 'main', 'Snap HD Photo');
    snapBtn.type = 'button';
    snapBtn.dataset.act = 'snap';
    snapBtn.onclick = () => this.snap();

    const doneBtn = el('button', 'pdone', 'Done');
    doneBtn.type = 'button';
    doneBtn.dataset.act = 'done';
    doneBtn.onclick = () => this.exit();

    util.append(gridBtn, hideBtn, resetBtn);
    primary.append(snapBtn, doneBtn);
    actions.append(util, primary);

    const hint = el(
      'p',
      'photo-hint',
      'Drag: Orbit \u00b7 Right-Drag/WASD: Move \u00b7 Q/E: Height \u00b7 Scroll: Zoom \u00b7 H: Hide UI',
    );

    bar.append(sliders, actions, hint);
    document.body.append(bar);
    this.bar = bar;

    // Minimal floating restore pill shown only while Hide UI (`H`) is active
    const pill = el('button', 'photopill', 'Show UI (H)');
    pill.id = 'photopill';
    pill.type = 'button';
    pill.hidden = true;
    pill.onclick = () => this.setUiHidden(false);
    document.body.append(pill);
    this.pillEl = pill;

    addEventListener('keydown', this.onKey);
    this.opts.onChange?.(true);

    // Sync sliders to seamless entry camera & current time-of-day after `onChange(true)` initializes the camera
    const init = this.opts.getParams?.();
    this.curFov = this.initFov = clampNum(init?.fov ?? 48, 22, 85);
    this.curRoll = this.initRoll = clampNum(init?.roll ?? 0, -25, 25);
    this.curHour = this.initHour = clampNum(init?.hour ?? 12, 0, 24);
    this.syncControls();
  }

  private triggerFlash() {
    if (this.flashTimer !== null) clearTimeout(this.flashTimer);
    document.body.classList.remove('photo-flash');
    void document.body.offsetWidth;
    document.body.classList.add('photo-flash');
    this.flashTimer = setTimeout(() => {
      document.body.classList.remove('photo-flash');
      this.flashTimer = null;
    }, 260);
  }

  snap(): string | null {
    const prevBarHidden = this.bar?.hidden ?? false;
    const prevGridHidden = this.gridEl?.hidden ?? true;
    if (this.bar) this.bar.hidden = true;
    if (this.gridEl) this.gridEl.hidden = true;
    let url: string | null = null;
    try {
      this.opts.onShutter?.();
      if (this.opts.capturePhoto) {
        url = this.opts.capturePhoto();
      } else {
        this.opts.renderFrame?.();
        url = this.opts.canvas.toDataURL('image/png');
      }
      if (url) {
        const a = document.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.download = `${this.opts.filename ?? 'sock-boy-boat'}-${stamp}.png`;
        a.href = url;
        a.click();
        this.triggerFlash();
      }
    } catch {
      /* canvas tainted or unavailable */
    } finally {
      if (this.bar) this.bar.hidden = prevBarHidden;
      if (this.gridEl) this.gridEl.hidden = prevGridHidden;
    }
    return url;
  }

  exit() {
    if (!this.on) return;
    this.on = false;
    this.gridOn = false;
    this.hiddenUi = false;
    if (this.flashTimer !== null) {
      clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    document.body.classList.remove('photo', 'photo-clean', 'photo-flash');
    this.bar?.remove();
    this.bar = null;
    this.gridEl?.remove();
    this.gridEl = null;
    this.pillEl?.remove();
    this.pillEl = null;
    this.fovInput = this.rollInput = this.hourInput = null;
    this.fovVal = this.rollVal = this.hourVal = null;
    this.gridBtn = this.hideBtn = null;
    removeEventListener('keydown', this.onKey);
    this.opts.onChange?.(false);
  }

  toggle() {
    if (this.on) this.exit();
    else this.enter();
  }
}
