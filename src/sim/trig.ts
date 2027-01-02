// Sine, cosine and arc tangent for the inside of a loop that runs six thousand times in one go: self-driving's look ahead. The built-in ones
// are calls out of the script and were most of that loop. These stay inside it, and are right to about 1e-13, far finer than anything it decides by.
const H = Math.PI / 2;
/** Of an angle within three quarters of a turn either way. */
export function sine(x: number): number {
  if (x > H) x = Math.PI - x; else if (x < -H) x = -Math.PI - x; if (x < -H || x > H) return Math.sin(x); const q = x * x;
  return x * (1 + q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880 + q * (-1 / 39916800 + q * (1 / 6227020800 + q * (-1 / 1307674368000 + q * (1 / 355687428096000 - q / 121645100408832000)))))))));
}
export function cosine(x: number): number { return sine(H - (x < 0 ? -x : x)); }
/** The angle of a slope: what `Math.atan2(y, x)` gives for x above 0. */
export function slant(y: number, x: number): number {
  const s = y < 0 ? -1 : 1, t = (y * s) / x; let add = 0, u = t, k = 1; if (t > 2.414213562373095) { add = H; u = -1 / t; } else if (t > 0.4142135623730951) { add = H / 2; u = (t - 1) / (t + 1); }
  const q = u * u; k = 1 / 31; k = 1 / 29 - q * k; k = 1 / 27 - q * k; k = 1 / 25 - q * k; k = 1 / 23 - q * k; k = 1 / 21 - q * k; k = 1 / 19 - q * k; k = 1 / 17 - q * k; k = 1 / 15 - q * k; k = 1 / 13 - q * k; k = 1 / 11 - q * k; k = 1 / 9 - q * k; k = 1 / 7 - q * k; k = 1 / 5 - q * k; k = 1 / 3 - q * k;
  return s * (add + u * (1 - q * k));
}
