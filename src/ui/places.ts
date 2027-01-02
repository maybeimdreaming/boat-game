// Choosing which place to sail. Only one is ever loaded, so changing it starts the page again there.
import { PLACES, placeInfo } from '../places.ts';
import type { PlaceInfo } from '../places.ts';
import { markSaved, type Badge } from './offline.ts';
import { finishSwitch } from '../sim/slots.ts';

try { finishSwitch(localStorage); } catch { /* private mode */ } // before anything reads the game: a page may have died between two
const asked = new URLSearchParams(location.search).get('place');
/** The place this page is showing: what the link asks for, or the last one chosen. */
export const PLACE: string = (() => { let v = asked; try { v ??= localStorage.getItem('place'); } catch { /* private mode */ } const p = placeInfo(v); return p.ready || asked === p.id ? p.id : PLACES[0].id; })();
{ const p = placeInfo(PLACE); for (const f of [p.map, p.bin]) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'fetch'; l.crossOrigin = 'anonymous'; l.href = `./data/${f}`; document.head.append(l); } }

/** The button on the title screen, and the list it opens. The button stays hidden while there is only one place to go. */
export function choosePlace(open: HTMLElement, box: HTMLElement, here: PlaceInfo, tap: () => void, real: () => boolean = () => true) {
  const list = PLACES.filter((p) => p.ready || p === here); if (list.length < 2) return; open.hidden = false; open.dataset.many = '1'; open.textContent = 'Places';
  const close = () => { if (box.hidden) return; box.hidden = true; if (open.offsetParent !== null) open.focus({ preventScroll: true }); };
  const sheet = document.createElement('div'); sheet.className = 'sheet';
  const h = document.createElement('h2'); h.textContent = 'Where to sail'; box.tabIndex = -1; sheet.append(h);
  const badges: Badge[] = [], check = () => markSaved(badges, here, real());
  addEventListener('online', () => void check()); addEventListener('offline', () => void check());
  for (const p of list) {
    const b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = p.name; s.textContent = p === here ? 'You are here' : p.about; const tag = document.createElement('small'); badges.push({ p, b, tag }); b.append(n, s, tag); if (p === here) b.setAttribute('aria-current', 'true'); b.classList.toggle('on', p === here); sheet.append(b);
    b.onclick = () => { tap(); if (p === here) { close(); return; } let saved = true; try { localStorage.setItem('place', p.id); } catch { saved = false; /* private mode: the link carries it */ } const u = new URL(location.href); for (const k of ['from', 'to', 'go', 'place']) u.searchParams.delete(k); if (!p.ready || !saved) u.searchParams.set('place', p.id); location.href = u.href; if (u.href === location.href) location.reload(); };
  }
  const x = document.createElement('button'); x.className = 'close'; x.textContent = 'Close'; x.onclick = close; sheet.append(x);
  box.replaceChildren(sheet);
  box.onclick = (e) => { if (e.target === box) close(); };
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } e.stopPropagation(); });
  addEventListener('keydown', (e) => { if (!box.hidden && e.key === 'Escape') { e.preventDefault(); close(); } }, true);
  open.onclick = () => { tap(); box.hidden = false; void check(); box.querySelector<HTMLElement>('button')!.focus({ preventScroll: true }); };
}
