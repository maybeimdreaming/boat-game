// The artifact's screen, and a close look at it. One picture serves both the tablet on the boat and the one held up to you.
// The chat on it is made up: no real product's name, mark, colours or layout.
export const LINE = 'Clod, please make a self-driving boat, make no mistakes';
const W = 600, H = 820, SANS = '"Inter Variable", Inter, system-ui, sans-serif';

/** Breaks text to a width. */
function wrapped(g: CanvasRenderingContext2D, s: string, w: number): string[] { const out: string[] = []; let line = ''; for (const q of s.split(' ')) { const t = line ? `${line} ${q}` : q; if (line && g.measureText(t).width > w) { out.push(line); line = q; } else line = t; } return [...out, line]; }
/** A clod of earth with something growing out of it. */
function clod(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.save(); g.translate(x, y); g.scale(r / 20, r / 20); g.lineCap = 'round'; g.strokeStyle = '#7fc46a'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(1, -8); g.quadraticCurveTo(0, -17, -8, -20); g.moveTo(1, -8); g.quadraticCurveTo(3, -16, 11, -18); g.stroke();
  g.fillStyle = '#6b5340'; g.beginPath(); g.moveTo(-18, 6); g.lineTo(-13, -6); g.lineTo(-4, -10); g.lineTo(8, -9); g.lineTo(16, -2); g.lineTo(19, 9); g.lineTo(9, 16); g.lineTo(-10, 16); g.closePath(); g.fill(); g.fillStyle = '#8a6c52'; for (const [a, b, q] of [[-7, 1, 3.2], [6, 4, 2.6], [-1, 10, 2]]) { g.beginPath(); g.arc(a, b, q, 0, 7); g.fill(); } g.restore();
}
/** Paints the screen into a canvas `width` pixels across. `t` in seconds moves the three dots that have been going for a very long time. */
export function paintTablet(c: HTMLCanvasElement, width: number, t = 0) {
  const k = width / W; const w = Math.round(width), h = Math.round(H * k); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d')!; g.setTransform(k, 0, 0, k, 0, 0); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = '#e9efe6'; g.fillRect(0, 0, W, H); g.fillStyle = '#21463f'; g.fillRect(0, 0, W, 104); clod(g, 58, 56, 25); g.fillStyle = '#f3f7ef'; g.font = `650 38px ${SANS}`; g.fillText('Clod', 98, 67); g.font = `500 22px ${SANS}`; g.fillStyle = '#a9c6ba'; g.textAlign = 'right'; g.fillText('battery 1%', W - 34, 64); g.textAlign = 'left';
  // The one thing anybody ever asked it.
  g.fillStyle = '#5c7169'; g.font = `600 24px ${SANS}`; g.fillText('You asked', 40, 166); g.font = `600 54px ${SANS}`; const rows = wrapped(g, LINE, W - 116), top = 188, tall = rows.length * 68 + 44; g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(34, top, W - 68, tall, 10); g.fill(); g.fillStyle = '#e0b23c'; g.fillRect(34, top + 14, 7, tall - 28); g.fillStyle = '#17231f'; rows.forEach((s, i) => g.fillText(s, 62, top + 72 + i * 68));
  const y = top + tall + 58; g.fillStyle = '#5c7169'; g.font = `600 24px ${SANS}`; g.fillText('Clod is building', 40, y); for (let i = 0; i < 3; i++) { g.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 3.2 - i * 0.9)); g.fillStyle = '#21463f'; g.beginPath(); g.roundRect(250 + i * 26, y - 16, 15, 15, 4); g.fill(); } g.globalAlpha = 1;
}

/** Holds the tablet up for a good look. Calls `done` when it is put down. */
export function showTablet(title: string, sub: string, button: string, done: () => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = '', text = '') => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const back = el('section'), box = el('div'), dev = el('div', 'dev'), c = el('canvas'), say = el('div', 'say'), h = el('h2', '', title), b = el('button', 'main', button), was = document.activeElement as HTMLElement | null; back.id = 'tablet'; back.setAttribute('role', 'dialog'); back.setAttribute('aria-modal', 'true'); back.setAttribute('aria-labelledby', 'tabt'); h.id = 'tabt'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `A small tablet. On its screen, a message to something called Clod: \u201c${LINE}\u201d`);
  dev.append(c); say.append(h, el('p', '', sub), b); box.append(dev, say); back.append(box); document.body.append(back);
  let live = true; const from = performance.now(), draw = () => { if (!live) return; paintTablet(c, Math.max(600, Math.round(c.clientWidth * Math.min(devicePixelRatio || 1, 3))), (performance.now() - from) / 1000); setTimeout(() => requestAnimationFrame(draw), 60); }; draw();
  const close = () => { if (!live) return; live = false; back.remove(); was?.isConnected && was.focus({ preventScroll: true }); done(); }; b.onclick = close;
  back.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); else if (e.key === 'Tab') e.preventDefault(); }); back.addEventListener('keyup', (e) => e.stopPropagation()); b.focus({ preventScroll: true });
}
