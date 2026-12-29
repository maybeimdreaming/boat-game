// When the browser takes the graphics card away (it crashed, the driver was updated, or a phone wanted the memory), the picture goes black.
// This holds the world still until the picture is back, and says what to do if it never comes.

export interface Reviver {
  /** Stops the world, and returns what sets it going again. */ hold(): () => void;
  /** Tells the player, first that the picture is on its way back, then (`null`) that it is. */ tell(waiting: boolean | null): void;
  /** Whether nobody is looking at the page just now. Browsers often wait until somebody does. */ away(): boolean;
}
/** How long to wait before saying the picture isn't coming back by itself. */
export const PATIENCE = 6000;

export function watchPicture(canvas: Pick<HTMLCanvasElement, 'addEventListener'>, o: Reviver, wait = PATIENCE) {
  let go: (() => void) | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  const late = () => { if (!go) return; if (o.away()) timer = setTimeout(late, wait); else o.tell(false); };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); /* without this the browser never gives it back */ if (go) return; go = o.hold(); o.tell(true); timer = setTimeout(late, wait); });
  canvas.addEventListener('webglcontextrestored', () => { clearTimeout(timer); const g = go; go = null; if (g) { o.tell(null); g(); } });
  return { /** Whether there is nothing to draw on just now. */ get dark() { return !!go; } };
}

/** The card for a picture that isn't coming back by itself. Loading the page again does bring it back, and the trip is kept. */
export function pictureGone(on: boolean, reload: () => void) {
  const was = document.getElementById('dark'); if (!on) { was?.remove(); return; } if (was) return;
  const s = document.createElement('section'), box = document.createElement('div'), h = document.createElement('h2'), p = document.createElement('p'), b = document.createElement('button');
  s.id = 'dark'; s.setAttribute('role', 'alertdialog'); s.setAttribute('aria-labelledby', 'darkt'); s.setAttribute('aria-describedby', 'darkd'); h.id = 'darkt'; p.id = 'darkd';
  h.textContent = 'The picture went out'; p.textContent = 'Your graphics card stopped drawing the game. Your trip is saved, and reloading brings it back.'; b.className = 'main'; b.textContent = 'Reload'; b.onclick = reload; box.append(h, p, b); s.append(box); document.body.append(s); b.focus({ preventScroll: true });
}
