// The Controls panel: tabs down the side, plain settings on the right.
import { holdFocus, mark, rove } from './a11y.ts';
export interface Tab { icon: string; name: string; /** Left out of the list while this says so. */ hidden?(): boolean; draw(p: Panel): void }
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export const icon = (id: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${id}`); s.append(u); return s; };

export class Rows {
  protected body: HTMLElement;
  constructor(body: HTMLElement) { this.body = body; }
  head(text: string, value?: string) { const h = el('h3', '', text); let v: HTMLElement | null = null; if (value !== undefined) { v = el('b', '', value); h.append(v); } this.body.append(h); return (s: string) => { if (v) v.textContent = s; }; }
  bar(part: number) { const d = el('div', 'bar'), i = el('i'), set = (v: number) => { i.style.width = `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`; }; set(part); d.append(i); this.body.append(d); return set; }
  note(text: string) { this.body.append(el('p', '', text)); }
  seg<T extends string>(opts: readonly (readonly [T, string])[], get: () => T, set: (v: T) => void) { const d = el('div', 'seg'), h = [...this.body.querySelectorAll('h3')].pop(); d.setAttribute('role', 'radiogroup'); if (h) d.setAttribute('aria-label', h.firstChild?.textContent ?? ''); const paint = () => { const v = get(); [...d.children].forEach((b, i) => b.classList.toggle('on', opts[i][0] === v)); mark(d, 'radio', (_, i) => opts[i][0] === v); }; for (const [v, n] of opts) { const b = el('button', '', n); b.setAttribute('role', 'radio'); b.onclick = () => { set(v); paint(); }; d.append(b); } rove(d, 'radio'); paint(); this.body.append(d); }
  /** A row of colours to pick from. */
  swatches(label: string, cols: readonly number[], get: () => number, set: (c: number) => void) { const d = el('div', 'sw'); d.setAttribute('role', 'radiogroup'); d.setAttribute('aria-label', label); const paint = () => { [...d.children].forEach((b, i) => b.classList.toggle('on', cols[i] === get())); mark(d, 'radio', (_, i) => cols[i] === get()); }; cols.forEach((c, i) => { const b = el('button'); b.style.setProperty('--c', `#${c.toString(16).padStart(6, '0')}`); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', `${label} ${i + 1}`); b.onclick = () => { set(c); paint(); }; d.append(b); }); rove(d, 'radio'); paint(); this.body.append(d); }
  slider(label: string, min: number, max: number, step: number, value: number, set: (v: number) => void) { const i = el('input'); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(value); i.setAttribute('aria-label', label); i.oninput = () => set(Number(i.value)); this.body.append(i); return i; }
  toggle(text: string, sub: string, get: () => boolean, set: (v: boolean) => void) { const b = el('button', 'tog'), s = el('span', '', text); if (sub) s.append(el('small', '', sub)); b.append(el('i'), s); b.setAttribute('role', 'switch'); const paint = () => { b.classList.toggle('on', get()); b.setAttribute('aria-checked', String(get())); }; b.onclick = () => { set(!get()); paint(); }; paint(); this.body.append(b); return paint; }
  stats(rows: [string, string][]) { const d = el('dl', 'stats'); for (const [k, v] of rows) d.append(el('dt', '', k), el('dd', '', v)); this.body.append(d); return (next: [string, string][]) => next.forEach(([, v], i) => { d.children[2 * i + 1].textContent = v; }); }
  /** A small line chart: one value per step, newest on the right, with an optional level to beat. */
  chart(label: string, values: number[], level?: number) {
    const c = el('canvas', 'line'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', label); this.body.append(c); const D = Math.min(devicePixelRatio, 2), W = (c.width = Math.round(c.clientWidth * D)), H = (c.height = Math.round(c.clientHeight * D)), g = c.getContext('2d')!, css = getComputedStyle(c);
    const all = level === undefined ? values : [...values, level], lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.15 || 1, X = (i: number) => 5 * D + (i / Math.max(1, values.length - 1)) * (W - 10 * D), Y = (v: number) => H - ((v - lo + pad) / (hi - lo + 2 * pad)) * H;
    if (level !== undefined) { g.strokeStyle = css.getPropertyValue('--dim'); g.lineWidth = D; g.setLineDash([5 * D, 5 * D]); g.beginPath(); g.moveTo(0, Y(level)); g.lineTo(W, Y(level)); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = g.fillStyle = css.getPropertyValue('--blue'); g.lineWidth = 2.4 * D; g.lineJoin = g.lineCap = 'round'; g.beginPath(); values.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)))); g.stroke(); if (values.length) { g.beginPath(); g.arc(X(values.length - 1), Y(values[values.length - 1]), 4 * D, 0, 7); g.fill(); }
  }
  /** A small screen with a caption under it. */
  screen(w: number, h: number): { g: CanvasRenderingContext2D; say: (s: string) => void } { const f = el('figure', 'screen'), c = el('canvas'), t = el('figcaption'); c.width = w; c.height = h; f.append(c, t); this.body.append(f); return { g: c.getContext('2d')!, say: (s) => { if (t.textContent !== s) t.textContent = s; } }; }
  /** A picture of the boat with figures beside it. */
  state(pic: Element, rows: [string, string][]) { const d = el('div', 'state'); d.append(pic); this.body.append(d); const set = this.stats(rows); d.append(this.body.lastElementChild!); return set; }
  /** Anything a page builds for itself. */
  add(e: Element) { this.body.append(e); }
  /** Puts the keyboard at the top of the page. */
  focus() { this.body.tabIndex = -1; this.body.focus({ preventScroll: true }); }
  link(text: string, href: string) { const a = el('a', 'btn', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; this.body.append(a); }
  button(text: string, go: () => void) { const b = el('button', 'btn', text); b.onclick = go; this.body.append(b); }
}
export class Panel extends Rows {
  private root: HTMLElement; private nav: HTMLElement; private tabs: Tab[]; private cur = 0; onToggle: (open: boolean) => void = () => {};
  constructor(root: HTMLElement, tabs: Tab[]) {
    super(root.querySelector('#cbody')!); this.root = root; this.nav = root.querySelector('#ctabs')!; this.tabs = tabs;
    this.nav.setAttribute('role', 'tablist'); this.nav.setAttribute('aria-label', 'Controls'); this.body.setAttribute('role', 'tabpanel'); rove(this.nav, 'tab');
    tabs.forEach((t, i) => { const b = el('button'); b.id = `ctab${i}`; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', this.body.id); b.append(icon(t.icon), t.name); b.onclick = () => { this.letGo(); this.cur = i; this.redraw(); this.body.scrollTop = 0; }; this.nav.append(b); });
    root.querySelector<HTMLElement>('#cclose')!.onclick = () => this.close();
  }
  get tab() { return this.tabs[this.cur].name; }
  get isOpen() { return !this.root.hidden; }
  open(name?: string) { this.letGo(); if (name) { const idx = this.tabs.findIndex((t) => t.name === name); if (idx >= 0 && !this.tabs[idx].hidden?.()) this.cur = idx; } if (this.tabs[this.cur]?.hidden?.()) this.cur = Math.max(0, this.tabs.findIndex((t) => !t.hidden?.())); this.root.hidden = false; this.redraw(); this.onToggle(true); }
  /** A box that must not be drawn again while it's being typed in, if there is one. */
  private get typing() { const a = document.activeElement; return a instanceof HTMLInputElement && a.type !== 'range' && this.body.contains(a) ? a : null; }
  private letGo() { this.typing?.blur(); }
  close() { if (this.root.hidden) return; this.letGo(); this.root.hidden = true; this.onToggle(false); }
  redraw() { if (this.root.hidden || this.typing) return; holdFocus(this.body); mark(this.nav, 'tab', (_, i) => i === this.cur); this.body.setAttribute('aria-labelledby', `ctab${this.cur}`); const at = this.body.scrollTop, a = document.activeElement, held = a instanceof HTMLInputElement && a.type === 'text' && a.id && this.body.contains(a) ? { id: a.id, at: a.selectionStart ?? a.value.length } : null; [...this.nav.children].forEach((b, i) => { b.classList.toggle('on', i === this.cur); (b as HTMLElement).hidden = !!this.tabs[i].hidden?.(); }); this.nav.children[this.cur].scrollIntoView({ block: 'nearest', inline: 'center' }); this.body.replaceChildren(); this.tabs[this.cur].draw(this); this.body.scrollTop = at; if (held) { const i = document.getElementById(held.id); if (i instanceof HTMLInputElement) { i.focus({ preventScroll: true }); i.setSelectionRange(held.at, held.at); } } /* or the next letter would steer the boat */ }
}
