// The game's name, knitted. Letters are drawn small, then every dot of them becomes one V-shaped stitch of wool.
const FONT = "'Inter Variable', Inter, 'Helvetica Neue', system-ui, sans-serif";
type Yarn = [string, string, string]; // lit, plain, shadow
const CREAM: Yarn = ['#fffaf0', '#f1e8d6', '#c9bca2'], RED: Yarn = ['#ff6a55', '#e23a2b', '#a11f18'], BLUE: Yarn = ['#7db4ff', '#2f7bff', '#1a4fb8'];

/** One line of knitting as a grid of stitches. `rows` is how tall the capitals are. */
function mask(text: string, rows: number): { w: number; h: number; on: Uint8Array } {
  const c = document.createElement('canvas'), k = 8, g = c.getContext('2d', { willReadFrequently: true })!, px = (rows * k) / 0.727, font = `850 ${px}px ${FONT}`; g.font = font; g.letterSpacing = `${k * 0.9}px`; const W = Math.ceil(g.measureText(text).width / k) + 2, H = rows + 1;
  c.width = W * k; c.height = H * k; g.font = font; g.letterSpacing = `${k * 0.9}px`; g.textBaseline = 'alphabetic'; g.fillText(text, k, rows * k); const d = g.getImageData(0, 0, c.width, c.height).data, on = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += d[((y * k + j) * c.width + x * k + i) * 4 + 3]; on[y * W + x] = s / (k * k * 255) > 0.5 ? 1 : 0; } return { w: W, h: H, on };
}

/** Draws the lines centred in the canvas, `width` CSS pixels across, and sizes it to fit. */
export function knit(cv: HTMLCanvasElement, lines: { text: string; rows: number }[], width: number) {
  if (!(width > 40)) return; // a page opened out of sight can have no width yet, and is drawn when it gets one
  const D = Math.min(devicePixelRatio || 1, 2), M = lines.map((l) => mask(l.text, l.rows)), across = Math.max(...M.map((m) => m.w)), sx = width / (across + 1), sy = sx * 0.86, gap = 3.2, tall = M.reduce((a, m) => a + m.h, 0) + gap * (M.length - 1) + 2;
  cv.width = Math.round(width * D); cv.height = Math.round(tall * sy * D); cv.style.width = `${width}px`; cv.style.height = `${tall * sy}px`; const g = cv.getContext('2d')!; g.scale(D, D); g.lineCap = 'round';
  let y0 = 1; M.forEach((m, n) => {
    const x0 = (across - m.w) / 2 + 0.5, rows = lines[n].rows, at = (x: number, y: number) => x >= 0 && y >= 0 && x < m.w && y < m.h && m.on[y * m.w + x] === 1, yarn = (y: number): Yarn => (n ? CREAM : y >= rows * 0.16 && y < rows * 0.34 ? RED : y >= rows * 0.44 && y < rows * 0.56 ? BLUE : CREAM);
    // A soft edge of shadow first, so the wool sits on whatever is behind it.
    for (const pass of [0, 1]) for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (!at(x, y)) continue; const X = (x0 + x + 0.5) * sx, Y = (y0 + y) * sy, wob = Math.sin(x * 12.9 + y * 78.2) * 0.05 * sx, [lit, plain, dark] = yarn(y);
      if (!pass) { g.fillStyle = 'rgba(8,12,22,.5)'; g.beginPath(); g.roundRect(X - sx * 0.72, Y - sy * 0.2, sx * 1.44, sy * 1.75, sx * 0.4); g.fill(); continue; }
      for (const s of [-1, 1]) { const ax = X + s * sx * 0.38 + wob, ay = Y - sy * 0.12, bx = X + s * sx * 0.07 + wob, by = Y + sy * 1.06; for (const [w, col, o] of [[0.52, dark, 0], [0.40, plain, -0.03], [0.13, lit, -0.09]] as const) { g.strokeStyle = col; g.lineWidth = sx * w; g.beginPath(); g.moveTo(ax + o * sx, ay); g.quadraticCurveTo(X + s * sx * 0.32 + wob + o * sx, Y + sy * 0.55, bx + o * sx, by); g.stroke(); } }
    }
    y0 += m.h + gap;
  });
}
