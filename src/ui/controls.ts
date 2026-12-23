// The Controls panel: tabs down the side, plain settings on the right.
export interface Tab { icon: string; name: string; draw(p: Panel): void }
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export const icon = (id: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${id}`); s.append(u); return s; };

export class Panel {
  private root: HTMLElement; private nav: HTMLElement; private body: HTMLElement; private tabs: Tab[]; private cur = 0; onToggle: (open: boolean) => void = () => {};
  constructor(root: HTMLElement, tabs: Tab[]) {
    this.root = root; this.nav = root.querySelector('#ctabs')!; this.body = root.querySelector('#cbody')!; this.tabs = tabs;
    tabs.forEach((t, i) => { const b = el('button'); b.append(icon(t.icon), t.name); b.onclick = () => { this.cur = i; this.redraw(); this.body.scrollTop = 0; }; this.nav.append(b); });
    root.querySelector<HTMLElement>('#cclose')!.onclick = () => this.close();
  }
  get isOpen() { return !this.root.hidden; }
  open(name?: string) { if (name) this.cur = Math.max(0, this.tabs.findIndex((t) => t.name === name)); this.root.hidden = false; this.redraw(); this.onToggle(true); }
  close() { if (this.root.hidden) return; this.root.hidden = true; this.onToggle(false); }
  redraw() { if (this.root.hidden) return; [...this.nav.children].forEach((b, i) => b.classList.toggle('on', i === this.cur)); this.body.replaceChildren(); this.tabs[this.cur].draw(this); }

  head(text: string, value?: string) { const h = el('h3', '', text); let v: HTMLElement | null = null; if (value !== undefined) { v = el('b', '', value); h.append(v); } this.body.append(h); return (s: string) => { if (v) v.textContent = s; }; }
  note(text: string) { this.body.append(el('p', '', text)); }
  seg<T extends string>(opts: readonly (readonly [T, string])[], get: () => T, set: (v: T) => void) { const d = el('div', 'seg'); const paint = () => { [...d.children].forEach((b, i) => b.classList.toggle('on', opts[i][0] === get())); }; for (const [v, n] of opts) { const b = el('button', '', n); b.onclick = () => { set(v); paint(); }; d.append(b); } paint(); this.body.append(d); }
  slider(label: string, min: number, max: number, step: number, value: number, set: (v: number) => void) { const i = el('input'); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(value); i.setAttribute('aria-label', label); i.oninput = () => set(Number(i.value)); this.body.append(i); return i; }
  toggle(text: string, sub: string, get: () => boolean, set: (v: boolean) => void) { const b = el('button', 'tog'), s = el('span', '', text); if (sub) s.append(el('small', '', sub)); b.append(el('i'), s); b.setAttribute('role', 'switch'); const paint = () => { b.classList.toggle('on', get()); b.setAttribute('aria-checked', String(get())); }; b.onclick = () => { set(!get()); paint(); }; paint(); this.body.append(b); }
  stats(rows: [string, string][]) { const d = el('dl', 'stats'); for (const [k, v] of rows) d.append(el('dt', '', k), el('dd', '', v)); this.body.append(d); }
  button(text: string, go: () => void) { const b = el('button', 'btn', text); b.onclick = go; this.body.append(b); }
}
