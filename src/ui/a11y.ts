// Keyboard and screen reader manners shared by every page: focus that survives a redraw, groups that move with the arrow keys, and stillness for those who ask for it.
const LIVE = 'button, input, a[href], [tabindex]';
const name = (e: Element) => `${e.tagName}|${e.id || e.getAttribute('aria-label') || e.textContent}`;

/** True when the system asks for less movement. */
export const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Call before rebuilding what's inside `root`. If the keyboard was on something in there, it goes back to the same thing afterwards, or to the page itself if that thing has gone. Fingers and mice are left alone, or Space would press the button again. */
export function holdFocus(root: HTMLElement) {
  if (typeof document === 'undefined') return; const a = document.activeElement; if (!a || a === root || !root.contains(a) || !a.matches(':focus-visible')) return;
  const key = name(a), same = () => [...root.querySelectorAll<HTMLElement>(LIVE)].filter((e) => name(e) === key), nth = same().indexOf(a as HTMLElement);
  queueMicrotask(() => { if (document.activeElement && document.activeElement !== document.body) return; const l = same(), to = l[nth] ?? l[0]; if (to && !(to as HTMLButtonElement).disabled) to.focus({ preventScroll: true }); else { root.tabIndex = -1; root.focus({ preventScroll: true }); } });
}

/** Where a key takes you in a row of `n`, or -1 for a key that means nothing here. */
export function stepTo(i: number, n: number, key: string): number {
  if (i < 0 || n < 1) return -1; if (key === 'ArrowRight' || key === 'ArrowDown') return (i + 1) % n; if (key === 'ArrowLeft' || key === 'ArrowUp') return (i - 1 + n) % n; return key === 'Home' ? 0 : key === 'End' ? n - 1 : -1;
}
const shown = (group: HTMLElement, role: string) => [...group.querySelectorAll<HTMLElement>(`[role="${role}"]`)].filter((e) => !e.hidden);
/** Marks the chosen one of a set of tabs or radio buttons. Tab stops only there; the arrow keys do the rest. */
export function mark(group: HTMLElement, role: 'tab' | 'radio', chosen: (e: HTMLElement, i: number) => boolean) {
  const all = [...group.querySelectorAll<HTMLElement>(`[role="${role}"]`)]; let any = false; all.forEach((e, i) => { const on = chosen(e, i); any ||= on; e.setAttribute(role === 'tab' ? 'aria-selected' : 'aria-checked', String(on)); e.tabIndex = on ? 0 : -1; }); if (!any && all[0]) all[0].tabIndex = 0;
}
/** Lets the arrow keys, Home and End move through a group, choosing as they go. */
export function rove(group: HTMLElement, role: 'tab' | 'radio') {
  group.addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const l = shown(group, role), to = stepTo(l.indexOf(document.activeElement as HTMLElement), l.length, e.key); if (to < 0) return; e.preventDefault(); e.stopPropagation(); l[to].focus({ preventScroll: true }); l[to].click(); });
}
