// The police lockdown sign: a shield with a padlock on it, under a blue lamp and a red one. Drawn once here, for the page and for the boat's own displays.
/** Outlines on a 96 by 96 square. */
export const MARK = {
  shield: 'M48 21c9.500 6.500 20 9.500 31 10v20c0 19-12 32.500-31 41C29 83.500 17 70 17 51V31c11-.5 21.500-3.500 31-10z',
  body: 'M36.500 50.500h23a3.500 3.500 0 0 1 3.500 3.500v15a3.500 3.500 0 0 1-3.500 3.500h-23a3.500 3.500 0 0 1-3.500-3.500V54a3.500 3.500 0 0 1 3.500-3.500z',
  shut: 'M39 50.500V44a9 9 0 0 1 18 0v6.500', open: 'M39 50.500V42a9 9 0 0 1 17.500-3',
  key: 'M48 57.200a3 3 0 0 1 1.500 5.600V67h-3v-4.200a3 3 0 0 1 1.500-5.600z',
  left: 'M20 7h20a4 4 0 0 1 4 4v4H16v-4a4 4 0 0 1 4-4z', right: 'M56 7h20a4 4 0 0 1 4 4v4H52v-4a4 4 0 0 1 4-4z',
};
export const BLUE = '#3b82ff', RED = '#ff3b3b';
/** How long each lamp stays lit, in milliseconds. Slow on purpose: nothing here flashes fast enough to hurt anybody. */
export const BEAT = 620;
const near = (m: number) => (m < 45 ? 'Officers alongside' : `Patrol boats ${Math.round(m / 10) * 10} m away`);
/** What the sign says while they have her. */
export const words = (aboard: boolean, gap: number): [string, string] => ['Police emergency lockdown', aboard ? 'Officers alongside. Controls locked' : `Controls locked. ${near(gap)}`];

/** Takes over both of the displays at the helm, each `W` by `H`, side by side. */
export function drawLock(c: CanvasRenderingContext2D, W: number, H: number, sub: string, ms: number) {
  const lit = Math.floor(ms / BEAT) % 2, p = (d: string) => new Path2D(d); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.lineCap = c.lineJoin = 'round';
  for (const i of [0, 1]) {
    c.setTransform(1, 0, 0, 1, i * W, 0); c.fillStyle = '#070b14'; c.fillRect(0, 0, W, H); const edge = i === lit ? BLUE : RED; for (const y of [0, H - 26]) for (let k = 0; k * 32 < W; k++) { c.fillStyle = k % 2 ? '#0d1424' : edge; c.fillRect(k * 32, y, 32, 26); }
    const s = 2.7; c.setTransform(s, 0, 0, s, i * W + W / 2 - 48 * s, 28); c.fillStyle = lit ? '#1b2740' : BLUE; c.fill(p(MARK.left)); c.fillStyle = lit ? RED : '#3a1a22'; c.fill(p(MARK.right));
    c.fillStyle = '#13254d'; c.fill(p(MARK.shield)); c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.stroke(p(MARK.shield)); c.lineWidth = 4.5; c.stroke(p(MARK.shut)); c.fillStyle = '#ffffff'; c.fill(p(MARK.body)); c.fillStyle = '#13254d'; c.fill(p(MARK.key));
    c.setTransform(1, 0, 0, 1, i * W, 0); c.textAlign = 'center'; c.fillStyle = '#ffffff'; c.font = '700 44px "Inter Variable", sans-serif'; c.fillText('Police emergency lockdown', W / 2, 336, W - 60); c.fillStyle = '#b9c6de'; c.font = '500 28px "Inter Variable", sans-serif'; c.fillText(sub, W / 2, 380, W - 60);
  } c.restore();
}
