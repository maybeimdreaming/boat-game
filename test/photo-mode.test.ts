// Photo Mode Studio tests: lifecycle, pause hooks, studio sliders, grid/hide-UI controls,
// keyboard shortcuts (Escape, H, G, R, Space, Enter), shutter flash, and max-fidelity capturePhoto hook.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PhotoMode, formatPhotoHour } from '../src/ui/logbook.ts';

class MockClassList {
  private set = new Set<string>();
  add(...names: string[]) { for (const n of names) if (n) this.set.add(n); }
  remove(...names: string[]) { for (const n of names) this.set.delete(n); }
  toggle(name: string, force?: boolean) {
    const on = force === undefined ? !this.set.has(name) : !!force;
    if (on) this.set.add(name);
    else this.set.delete(name);
    return on;
  }
  contains(name: string) { return this.set.has(name); }
}

class MockElement {
  tagName: string;
  id = '';
  className = '';
  textContent = '';
  hidden = false;
  type = '';
  min = '';
  max = '';
  step = '';
  value = '';
  download = '';
  href = '';
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: MockElement[] = [];
  parent: MockElement | null = null;
  classList = new MockClassList();
  onclick: (() => void) | null = null;
  oninput: (() => void) | null = null;
  clicked = 0;
  offsetWidth = 100;

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  append(...nodes: MockElement[]) {
    for (const n of nodes) {
      n.parent = this;
      this.children.push(n);
    }
  }

  remove() {
    if (!this.parent) return;
    const idx = this.parent.children.indexOf(this);
    if (idx >= 0) this.parent.children.splice(idx, 1);
    this.parent = null;
  }

  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  click() {
    this.clicked++;
    this.onclick?.();
  }

  find(pred: (e: MockElement) => boolean): MockElement | null {
    if (pred(this)) return this;
    for (const c of this.children) {
      const hit = c.find(pred);
      if (hit) return hit;
    }
    return null;
  }

  findAll(pred: (e: MockElement) => boolean, out: MockElement[] = []): MockElement[] {
    if (pred(this)) out.push(this);
    for (const c of this.children) c.findAll(pred, out);
    return out;
  }
}

function installMockDom() {
  const body = new MockElement('body');
  const createdAnchors: MockElement[] = [];
  const listeners = new Map<string, Set<(e: KeyboardEvent) => void>>();

  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevAdd = (globalThis as Record<string, unknown>).addEventListener;
  const prevRem = (globalThis as Record<string, unknown>).removeEventListener;

  (globalThis as Record<string, unknown>).document = {
    body,
    createElement(tag: string) {
      const node = new MockElement(tag);
      if (tag.toLowerCase() === 'a') createdAnchors.push(node);
      return node;
    },
  };

  (globalThis as Record<string, unknown>).addEventListener = (type: string, fn: (e: KeyboardEvent) => void) => {
    let set = listeners.get(type);
    if (!set) listeners.set(type, (set = new Set()));
    set.add(fn);
  };

  (globalThis as Record<string, unknown>).removeEventListener = (type: string, fn: (e: KeyboardEvent) => void) => {
    listeners.get(type)?.delete(fn);
  };

  const dispatchKey = (opts: { key?: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; target?: unknown }) => {
    let prevented = false;
    const ev = {
      key: opts.key ?? '',
      code: opts.code ?? '',
      ctrlKey: !!opts.ctrlKey,
      metaKey: !!opts.metaKey,
      altKey: !!opts.altKey,
      target: opts.target ?? null,
      preventDefault() { prevented = true; },
    } as unknown as KeyboardEvent;
    for (const fn of [...(listeners.get('keydown') ?? [])]) fn(ev);
    return { prevented };
  };

  const teardown = () => {
    (globalThis as Record<string, unknown>).document = prevDoc;
    (globalThis as Record<string, unknown>).addEventListener = prevAdd;
    (globalThis as Record<string, unknown>).removeEventListener = prevRem;
  };

  return { body, createdAnchors, listeners, dispatchKey, teardown };
}

test('formatPhotoHour formats 24h values into clean 12-hour studio clock labels', () => {
  assert.equal(formatPhotoHour(0), '12:00 am');
  assert.equal(formatPhotoHour(6.5), '6:30 am');
  assert.equal(formatPhotoHour(12), '12:00 pm');
  assert.equal(formatPhotoHour(18.25), '6:15 pm');
  assert.equal(formatPhotoHour(24), '12:00 am');
});

test('PhotoMode lifecycle mounts studio HUD, enforces pause hooks, and cleans up on exit', () => {
  const dom = installMockDom();
  try {
    let worldPaused = false;
    let pausedBeforePhoto = false;
    const transitions: boolean[] = [];

    const canvas = { toDataURL: () => 'data:image/png;base64,FALLBACK' } as unknown as HTMLCanvasElement;
    const photo = new PhotoMode({
      canvas,
      getParams: () => ({ fov: 52, roll: 0, hour: 17.5 }),
      onChange: (active) => {
        transitions.push(active);
        if (active) {
          pausedBeforePhoto = worldPaused;
          worldPaused = true;
        } else {
          worldPaused = pausedBeforePhoto;
        }
      },
    });

    assert.equal(photo.active, false);
    photo.enter();
    photo.enter(); // idempotent
    assert.equal(photo.active, true);
    assert.deepEqual(transitions, [true]);
    assert.equal(worldPaused, true);
    assert.equal(dom.body.classList.contains('photo'), true);
    assert.ok(dom.body.find((e) => e.id === 'photobar'));
    assert.ok(dom.body.find((e) => e.id === 'photogrid'));
    assert.ok(dom.body.find((e) => e.id === 'photopill'));
    assert.deepEqual(photo.params, { fov: 52, roll: 0, hour: 17.5 });

    // Exit restores prior unpaused world state and tears down DOM & listeners
    photo.exit();
    photo.exit(); // idempotent
    assert.equal(photo.active, false);
    assert.deepEqual(transitions, [true, false]);
    assert.equal(worldPaused, false);
    assert.equal(dom.body.classList.contains('photo'), false);
    assert.equal(dom.body.find((e) => e.id === 'photobar'), null);
    assert.equal(dom.body.find((e) => e.id === 'photogrid'), null);
    assert.equal(dom.body.find((e) => e.id === 'photopill'), null);
    assert.equal(dom.listeners.get('keydown')?.size ?? 0, 0);

    // Entering while already paused restores paused = true on exit
    worldPaused = true;
    photo.toggle();
    assert.equal(photo.active, true);
    assert.equal(worldPaused, true);
    photo.toggle();
    assert.equal(photo.active, false);
    assert.equal(worldPaused, true);
  } finally {
    dom.teardown();
  }
});

test('PhotoMode studio sliders, grid toggle, hide UI, and reset work via UI and keyboard', () => {
  const dom = installMockDom();
  try {
    const paramLog: Array<{ fov?: number; roll?: number; hour?: number }> = [];
    let resets = 0;
    let camFov = 48;
    let camRoll = 0;
    let previewHour = 13.5;

    const canvas = { toDataURL: () => 'data:image/png;base64,FALLBACK' } as unknown as HTMLCanvasElement;
    const photo = new PhotoMode({
      canvas,
      getParams: () => ({ fov: camFov, roll: camRoll, hour: previewHour }),
      onParams: (p) => {
        paramLog.push(p);
        if (p.fov !== undefined) camFov = p.fov;
        if (p.roll !== undefined) camRoll = p.roll;
        if (p.hour !== undefined) previewHour = p.hour;
      },
      onReset: () => {
        resets++;
        camFov = 48;
        camRoll = 0;
        previewHour = 13.5;
      },
    });

    photo.enter();

    // Sliders clamp cleanly and fire onParams
    const inputs = dom.body.findAll((e) => e.tagName === 'INPUT');
    assert.equal(inputs.length, 3);
    inputs[0].value = '30';
    inputs[0].oninput?.();
    inputs[1].value = '-15';
    inputs[1].oninput?.();
    inputs[2].value = '19.5';
    inputs[2].oninput?.();

    assert.deepEqual(paramLog, [{ fov: 30 }, { roll: -15 }, { hour: 19.5 }]);
    assert.deepEqual(photo.params, { fov: 30, roll: -15, hour: 19.5 });

    // Out-of-range values clamp to studio bounds
    photo.setFov(120);
    photo.setRoll(-99);
    photo.setHour(30);
    assert.deepEqual(photo.params, { fov: 85, roll: -25, hour: 24 });

    // Rule-of-Thirds Grid toggle (`G` shortcut & Grid button)
    const gridEl = dom.body.find((e) => e.id === 'photogrid')!;
    const gridBtn = dom.body.find((e) => e.dataset.act === 'grid')!;
    assert.equal(gridEl.hidden, true);
    assert.equal(photo.grid, false);

    const g1 = dom.dispatchKey({ code: 'KeyG', key: 'g' });
    assert.equal(g1.prevented, true);
    assert.equal(photo.grid, true);
    assert.equal(gridEl.hidden, false);
    assert.equal(gridBtn.getAttribute('aria-pressed'), 'true');

    // Modifier combos like Ctrl+G are ignored
    dom.dispatchKey({ code: 'KeyG', key: 'g', ctrlKey: true });
    assert.equal(photo.grid, true);

    gridBtn.click();
    assert.equal(photo.grid, false);
    assert.equal(gridEl.hidden, true);

    // Hide UI toggle (`H` shortcut & floating Show UI pill)
    const pillEl = dom.body.find((e) => e.id === 'photopill')!;
    assert.equal(photo.uiHidden, false);
    assert.equal(pillEl.hidden, true);

    const h1 = dom.dispatchKey({ code: 'KeyH', key: 'h' });
    assert.equal(h1.prevented, true);
    assert.equal(photo.uiHidden, true);
    assert.equal(dom.body.classList.contains('photo-clean'), true);
    assert.equal(pillEl.hidden, false);

    // Clicking the floating pill brings studio UI back
    pillEl.click();
    assert.equal(photo.uiHidden, false);
    assert.equal(dom.body.classList.contains('photo-clean'), false);
    assert.equal(pillEl.hidden, true);

    // Reset (`R` shortcut) restores camera & sliders to entry state
    const r1 = dom.dispatchKey({ code: 'KeyR', key: 'r' });
    assert.equal(r1.prevented, true);
    assert.equal(resets, 1);
    assert.deepEqual(photo.params, { fov: 48, roll: 0, hour: 13.5 });

    // Escape exits cleanly
    const esc = dom.dispatchKey({ code: 'Escape', key: 'Escape' });
    assert.equal(esc.prevented, true);
    assert.equal(photo.active, false);
  } finally {
    dom.teardown();
  }
});

test('PhotoMode snap prefers max-fidelity capturePhoto hook, triggers shutter flash, and falls back cleanly', () => {
  const dom = installMockDom();
  try {
    let hiResCalls = 0;
    let fallbackRenderCalls = 0;
    let fallbackToDataUrlCalls = 0;
    let shutterCalls = 0;

    const canvas = {
      toDataURL: () => {
        fallbackToDataUrlCalls++;
        return 'data:image/png;base64,FALLBACK_PNG';
      },
    } as unknown as HTMLCanvasElement;

    const photo = new PhotoMode({
      canvas,
      filename: 'studio-shot',
      renderFrame: () => { fallbackRenderCalls++; },
      capturePhoto: () => {
        hiResCalls++;
        return 'data:image/png;base64,MAX_FIDELITY_2560x1440';
      },
      onShutter: () => { shutterCalls++; },
    });

    photo.enter();
    photo.setGrid(true);

    // Space shortcut triggers HD capture
    const sp = dom.dispatchKey({ code: 'Space', key: ' ' });
    assert.equal(sp.prevented, true);
    assert.equal(hiResCalls, 1);
    assert.equal(shutterCalls, 1);
    assert.equal(fallbackRenderCalls, 0);
    assert.equal(fallbackToDataUrlCalls, 0);
    assert.equal(dom.body.classList.contains('photo-flash'), true);
    assert.equal(dom.createdAnchors.length, 1);
    assert.equal(dom.createdAnchors[0].href, 'data:image/png;base64,MAX_FIDELITY_2560x1440');
    assert.match(dom.createdAnchors[0].download, /^studio-shot-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.png$/);
    assert.equal(dom.createdAnchors[0].clicked, 1);
    // Grid stays visible after snap since it was enabled before snap
    assert.equal(dom.body.find((e) => e.id === 'photogrid')!.hidden, false);

    // Enter shortcut also triggers HD capture
    const ent = dom.dispatchKey({ code: 'Enter', key: 'Enter' });
    assert.equal(ent.prevented, true);
    assert.equal(hiResCalls, 2);

    photo.exit();
    // Exiting clears shutter flash immediately (no stale class or dangling timer)
    assert.equal(dom.body.classList.contains('photo-flash'), false);

    // Fallback mode (without capturePhoto) uses renderFrame + canvas.toDataURL
    const fallbackPhoto = new PhotoMode({
      canvas,
      renderFrame: () => { fallbackRenderCalls++; },
    });
    fallbackPhoto.enter();
    const url = fallbackPhoto.snap();
    assert.equal(url, 'data:image/png;base64,FALLBACK_PNG');
    assert.equal(fallbackRenderCalls, 1);
    assert.equal(fallbackToDataUrlCalls, 1);
    fallbackPhoto.exit();
  } finally {
    dom.teardown();
  }
});
