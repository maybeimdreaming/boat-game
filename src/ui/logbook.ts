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
  importSave(data: Record<string, string>): void;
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
      status.textContent = `Valid code (${n} item${n === 1 ? '' : 's'}). Press Confirm Restore to replace this device\u2019s progress.`;
      return;
    }
    const data = armed;
    disarm();
    importBox.value = '';
    status.className = 'lstatus';
    status.textContent = 'Save restored!';
    host.importSave(data);
  };

  importRow.append(importBox, restoreBtn);
  p.add(importRow);
  p.add(status);
}

// ---- Photo Mode Helper ----

export interface PhotoModeOptions {
  /** The WebGL canvas to capture. */
  canvas: HTMLCanvasElement;
  /** Optional callback to render a fresh frame immediately before capture. */
  renderFrame?: () => void;
  /** Filename prefix for downloaded PNG snapshots. */
  filename?: string;
  /** Called whenever Photo Mode turns on or off. */
  onChange?: (active: boolean) => void;
}

/**
 * Lightweight Photo Mode controller: toggles `body.photo` to hide HUD chrome,
 * displays a minimal floating Snap/Done bar, and supports Escape to exit.
 */
export class PhotoMode {
  private opts: PhotoModeOptions;
  private bar: HTMLElement | null = null;
  private on = false;
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.exit();
    }
  };

  constructor(opts: PhotoModeOptions) {
    this.opts = opts;
  }

  get active(): boolean {
    return this.on;
  }

  enter() {
    if (this.on) return;
    this.on = true;
    document.body.classList.add('photo');

    const bar = el('div', 'photobar');
    bar.id = 'photobar';
    const snapBtn = el('button', 'main', 'Snap photo');
    snapBtn.type = 'button';
    snapBtn.onclick = () => this.snap();

    const doneBtn = el('button', '', 'Done');
    doneBtn.type = 'button';
    doneBtn.onclick = () => this.exit();

    bar.append(snapBtn, doneBtn);
    document.body.append(bar);
    this.bar = bar;

    addEventListener('keydown', this.onKey);
    this.opts.onChange?.(true);
  }

  snap() {
    if (this.bar) this.bar.hidden = true;
    try {
      this.opts.renderFrame?.();
      const url = this.opts.canvas.toDataURL('image/png');
      const a = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      a.download = `${this.opts.filename ?? 'sock-boy-boat'}-${stamp}.png`;
      a.href = url;
      a.click();
    } catch {
      /* canvas tainted or unavailable */
    } finally {
      if (this.bar) this.bar.hidden = false;
    }
  }

  exit() {
    if (!this.on) return;
    this.on = false;
    document.body.classList.remove('photo');
    this.bar?.remove();
    this.bar = null;
    removeEventListener('keydown', this.onKey);
    this.opts.onChange?.(false);
  }

  toggle() {
    if (this.on) this.exit();
    else this.enter();
  }
}
