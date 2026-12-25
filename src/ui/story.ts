// The story, told a page at a time over the live view before the first trip, with a camera angle for each page.
import type { CamMode, View } from '../render/view.ts';
import { START_CASH } from '../sim/stations.ts';
import { DAY_PRICE, FREE_DAYS } from '../sim/subscription.ts';

/** Where the camera goes for a page. `meet` is Sock Boy himself, out on the swim platform. */
export interface Shot { cam: CamMode | 'meet'; zoom: number }
export interface Page { head: string; text: string; shot: Shot }
const N: number = FREE_DAYS, free = `${['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][N] ?? N} day${N === 1 ? '' : 's'}`;
export const PAGES: readonly Page[] = [
  { shot: { cam: 'meet', zoom: 1 }, head: 'You are Sock Boy.', text: 'Until last Tuesday, you had a life\u2019s savings. Now you have a boat.' },
  { shot: { cam: 'orbit', zoom: 0.8 }, head: 'She\u2019s electric, she\u2019s beautiful, and she drives herself.', text: `You signed before the salesman finished that sentence. The rest of it was \u201cfor ${free}, and after that it\u2019s $${DAY_PRICE} a day.\u201d You have a full battery and $${START_CASH}.` },
  { shot: { cam: 'top', zoom: 1.3 }, head: 'So you need work.', text: 'Power costs money, and so do dents. You\u2019re a Schlooper captain now. People on one dock pay you to drop them at another, then rate you out of five. You don\u2019t get to rate them.' },
  { shot: { cam: 'helm', zoom: 1 }, head: 'Passengers tip for speed.', text: 'The harbor patrol gives you something for it too. The boat has a mode called Hurry and will happily do the speeding for you, but the ticket always has your name on it.' },
  { shot: { cam: 'chase', zoom: 2.2 }, head: 'Nobody mentioned the water.', text: 'It comes with drawbridges, squalls, fog, and swimmers who are sure you\u2019ve seen them. The brochure just had a sunset.' },
  { shot: { cam: 'orbit', zoom: 3 }, head: 'And then there\u2019s the artifact.', text: 'It\u2019s lost, it\u2019s out there somewhere, and whoever finds it will be rich beyond their wildest dreams. Nobody can tell you what it looks like, but somebody has been leaving notes about it, and never two in the same place.' },
  { shot: { cam: 'chase', zoom: 1 }, head: 'One day, you\u2019ll find it.', text: 'Today, you could use some gas money. Not that she takes gas.' },
];

/** Points whichever view is in use the way a page wants, and puts it back afterwards. Only the camera moves, so there is nothing extra to load or draw. */
export class Lens {
  private shot: Shot | null = null; private met: View | null = null; private view: () => View; private size: () => { width: number; height: number };
  constructor(view: () => View, size: () => { width: number; height: number }) { this.view = view; this.size = size; }
  /** Moves to a page's angle, or lets go with null. Whoever lets go chooses the next camera. */
  aim(s: Shot | null) {
    const v = this.view(), meet = s?.cam === 'meet' && !!v.portrait; this.shot = s;
    if (this.met && !(meet && this.met === v)) { this.met.portrait!(false); this.met = null; }
    if (meet) this.met = v; else if (s) v.setCam(s.cam === 'meet' ? 'orbit' : s.cam);
    v.zoom = s?.zoom ?? 1; this.fit();
  }
  /** Keeps him clear of the words: above them on an upright phone, beside them on anything wider. Call it again when the window changes shape. */
  fit() { if (!this.met || !this.shot) return; const { width, height } = this.size(); if (width < height) this.met.portrait!(true, 0, -0.25); else this.met.portrait!(true, 0.26, 0.01); }
}

/** Detaches any still-active story listeners so calling `tellStory` twice never leaks a `keydown` handler. */
let detach: (() => void) | null = null;

/** Runs through the pages in `box`, calling `turn` for each one it shows, and `done` at the end or as soon as it is skipped. */
export function tellStory(box: HTMLElement, turn: (p: Page, first: boolean) => void, done: () => void) {
  detach?.();
  const say = box.querySelector<HTMLElement>('div')!, back = box.querySelector<HTMLButtonElement>('#sback'), next = box.querySelector<HTMLButtonElement>('#snext')!, skip = box.querySelector<HTMLButtonElement>('#sskip')!, dots = box.querySelector<HTMLElement>('i')!; let i = 0, over = false;
  const clean = () => { over = true; removeEventListener('keydown', key); if (detach === clean) detach = null; box.onclick = null; };
  const end = () => { if (over) return; clean(); done(); };
  const show = (first = false) => {
    const h = document.createElement('h2'), p = document.createElement('p'); h.textContent = PAGES[i].head; p.textContent = PAGES[i].text; say.replaceChildren(h, p); next.textContent = i === PAGES.length - 1 ? 'Take the helm' : 'Next'; skip.hidden = i === PAGES.length - 1; if (back) back.hidden = i === 0;
    dots.replaceChildren(...PAGES.map((_, k) => { const d = document.createElement('u'); d.className = k === i ? 'on' : ''; return d; })); next.focus({ preventScroll: true }); turn(PAGES[i], first);
  };
  const go = () => { if (++i >= PAGES.length) end(); else show(); };
  const prev = () => { if (i > 0) { i--; show(); } };
  const key = (e: KeyboardEvent) => { if (e.repeat) return; if (e.code === 'Escape') end(); else if (e.code === 'ArrowRight') go(); else if (e.code === 'ArrowLeft') prev(); };
  // A tap anywhere turns the page; Back goes one page back, and Skip leaves the story.
  box.onclick = (e) => { const t = e.target as Element | null; if (t === skip || t?.closest?.('#sskip')) end(); else if (back && (t === back || t?.closest?.('#sback'))) prev(); else go(); }; detach = clean; addEventListener('keydown', key); box.hidden = false; show(true);
}
