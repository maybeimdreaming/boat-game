// The changelog at the foot of the About page: one row for each version, which opens to show what came in with it.
import './changelog.css';
import { CHANGELOG, dayOf } from '../changelog.ts';
import type { Rows } from './controls.ts';

/** Versions that are open, kept while the page is drawn again. The newest starts open. */
const open = new Set([CHANGELOG[0].v]);

export function drawChangelog(p: Rows) {
  p.head('Changelog', `Version ${CHANGELOG[0].v}`); const box = document.createElement('div'); box.className = 'log';
  for (const r of CHANGELOG) {
    const b = document.createElement('button'), v = document.createElement('b'), n = document.createElement('span'), t = document.createElement('time'), l = document.createElement('ul');
    const paint = () => { l.hidden = !open.has(r.v); b.setAttribute('aria-expanded', String(!l.hidden)); };
    b.id = `log-${r.v}`; l.id = `${b.id}-list`; b.setAttribute('aria-controls', l.id); v.textContent = r.v; n.textContent = r.name; t.dateTime = r.date; t.textContent = dayOf(r.date); b.append(v, ' ', n, ' ', t);
    l.append(...r.changes.map((c) => { const i = document.createElement('li'); i.textContent = c; return i; })); b.onclick = () => { if (!open.delete(r.v)) open.add(r.v); paint(); }; paint(); box.append(b, l);
  }
  p.add(box);
}
