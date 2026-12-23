// The story, told a page at a time over the live bay before the first trip.
import { START_CASH } from '../sim/stations.ts';

const PAGES: [string, string][] = [
  ['You are Sock Boy.', 'Until last Tuesday, you had a life\u2019s savings. Now you have a boat.'],
  ['She\u2019s electric, she\u2019s beautiful, and she drives herself.', `You signed before the salesman had finished his sentence. That leaves you with a full battery and $${START_CASH}.`],
  ['So you need work.', 'Power costs money, and so do dents. But plenty of people want to cross this bay, and you own the nicest way to do it. Carry passengers, keep her off the rocks, and mind the speed limit.'],
  ['And then there\u2019s the artifact.', 'It\u2019s lost, it\u2019s out there somewhere, and whoever finds it will be rich beyond their wildest dreams. Nobody can tell you what it looks like, but somebody has been leaving notes about it.'],
  ['One day, you\u2019ll find it.', 'Today, you could use some gas money. Not that she takes gas.'],
];

/** Runs through the pages in `box` and calls `done` at the end, or as soon as it is skipped. */
export function tellStory(box: HTMLElement, turn: () => void, done: () => void) {
  const say = box.querySelector<HTMLElement>('div')!, next = box.querySelector<HTMLButtonElement>('#snext')!, skip = box.querySelector<HTMLButtonElement>('#sskip')!, dots = box.querySelector<HTMLElement>('i')!; let i = 0, over = false;
  const end = () => { if (over) return; over = true; removeEventListener('keydown', key); box.onclick = null; done(); };
  const show = () => {
    const h = document.createElement('h2'), p = document.createElement('p'); [h.textContent, p.textContent] = PAGES[i]; say.replaceChildren(h, p); next.textContent = i === PAGES.length - 1 ? 'Take the helm' : 'Next'; skip.hidden = i === PAGES.length - 1;
    dots.replaceChildren(...PAGES.map((_, k) => { const d = document.createElement('u'); d.className = k === i ? 'on' : ''; return d; })); next.focus({ preventScroll: true });
  };
  const go = () => { if (++i >= PAGES.length) end(); else { turn(); show(); } };
  const key = (e: KeyboardEvent) => { if (e.code === 'Escape') end(); else if (e.code === 'ArrowRight') go(); else if (e.code === 'ArrowLeft' && i > 0) { i--; show(); } };
  // A tap anywhere turns the page; the skip button is the only place that does something else.
  box.onclick = (e) => { if (e.target === skip) end(); else go(); }; addEventListener('keydown', key); box.hidden = false; show();
}
