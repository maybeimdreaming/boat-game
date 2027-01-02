// The loops inside self-driving's look ahead, which go round many thousands of times in one go. They are plain functions of numbers and lists of
// numbers, on purpose: a browser makes those fast once and for all, while the long function they came from was made slow again each time it met
// another kind of boat.
import { yawDrag } from './physics.ts';
import { cosine, sine, slant } from './trig.ts';

/** What `rollHull` leaves for each step: how far off the route she is, how far behind, and her heading against it. */
export const ROLL = 3;
/** Steers a simple copy of the hull towards a side-step `d` with the real follower's law, so the prediction turns as slowly as she does. `R` holds 7 numbers a step and `M` 5, as `think` fills them in. */
export function rollHull(out: Float64Array, R: Float64Array, M: Float64Array, steps: number, d: number, off: number, psi: number, chi: number, yaw: number, steer: number, inertiaScale: number, inertia: number) {
  let lag = 0, lost = 0, settled = false;
  for (let k = 0; k < steps; k++) {
    const h = k * 5, o = k * ROLL;
    if (!settled) {
      const vk = R[k * 7 + 1], m0 = M[h], m1 = 1 - M[h + 1], A = M[h + 2], m3 = M[h + 3], m4 = M[h + 4];
      for (let j = 0; j < 3; j++) {
        const err = slant((d - off) * m1, m0) - psi; let rw = err * steer; rw = rw < -0.32 ? -0.32 : rw > 0.32 ? 0.32 : rw; const drag = (yawDrag(yaw, vk) * inertiaScale) / inertia, lo = (-A - drag) * 0.5, hi = (A - drag) * 0.5; let dy = (rw - yaw) * m4; dy = dy < lo ? lo : dy > hi ? hi : dy; yaw += dy; psi += yaw * 0.5; chi += (psi - chi) * m3;
        let w = cosine(err) * 1.25 - 0.1; w = w < 0.05 ? 0.05 : w > 1 ? 1 : w; lost += (vk * (1 - w) - lost) * 0.25; const go = vk - lost; off += sine(chi) * go * 0.5; lag += (vk - cosine(chi) * go) * 0.5;
      }
      settled = Math.abs(d - off) < 0.7 && Math.abs(chi) < 0.02 && Math.abs(yaw) < 0.01 && lost < 0.1;
    }
    out[o] = off; out[o + 1] = lag; out[o + 2] = psi;
  }
}
/** What `passBy` found. */
export const met = { /** Least room, in metres, and when it first was too little. */ least: 0, first: 0, /** How much too little, over the whole way. */ worst: 0, near: 0, nearAt: 0, bow: false, /** When she first comes within `gap` of it. */ gapAt: 0, /** The least room less than `gap`, or 1e9. */ tight: 0 };
/** Goes along one way ahead beside what another vessel is expected to do. `half` is half its length, `wide` its half beam with her own room, `heavy` what a hit counts. */
export function passBy(xy: ArrayLike<number>, at: number, ob: Float64Array, e0: number, from: number, to: number, reach: number, half: number, wide: number, hard: number, gap: number, heavy: number, spd: number, beam: number, step: number) {
  let least = 1e3, first = 99, worst = 0, near = 0, nearAt = 0, bow = false, gapAt = 99, tight = 1e9; const over = half + 40 + spd * 9, by = beam / 2 + 22, r2 = reach * reach;
  for (let k = from; k <= to; k++) {
    const e = e0 + k * 4, dx = xy[at + 2 * k] - ob[e], dy = xy[at + 2 * k + 1] - ob[e + 1]; if (dx * dx + dy * dy > r2) continue; const t = (k + 1) * step, hx = ob[e + 2], hy = ob[e + 3];
    const ahead = dx * hx + dy * hy, side = Math.abs(dx * hy - dy * hx), past = Math.abs(ahead) - half, sep = (past > 0 ? Math.sqrt(past * past + side * side) : side) - wide; if (sep < least) least = sep; if (sep < gap) { if (t < gapAt) gapAt = t; if (sep < tight) tight = sep; }
    if (sep < hard) { worst += heavy * (1 - t / 70); if (t < first) first = t; } else if (sep < gap) { const m = (1 - (sep - hard) / (gap - hard)) * (1 - t / 80); if (m > near) { near = m; nearAt = t; } }
    // Rules of the road: pass astern of crossing traffic, not across its bow.
    if (spd > 0.8 && ahead > 0 && ahead < over && side < by) bow = true;
  }
  met.least = least; met.first = first; met.worst = worst; met.near = near; met.nearAt = nearAt; met.bow = bow; met.gapAt = gapAt; met.tight = tight;
}
/** Goes round both loops with made-up numbers, in steps. A browser only makes code fast once it has been round it some hundred times, so without this the first boat that self-driving has to think about costs twice what the next one does. */
export function* rehearse(): Generator<void, void, void> {
  const n = 60, out = new Float64Array(n * ROLL), R = new Float64Array(n * 7).fill(3), M = new Float64Array(n * 5).fill(0.1), xy = new Float64Array(n * 2), ob = new Float64Array(n * 4);
  for (let i = 0; i < 1500; i++) {
    rollHull(out, R, M, n, (i % 21) - 10, 0, 0.1, 0.1, 0, 1.2, 1, 1); for (let k = 0; k < n; k++) { xy[2 * k] = k * 3; xy[2 * k + 1] = out[k * ROLL]; }
    passBy(xy, 0, ob, 0, 0, n - 1, 300, 5, 2, 1, 6, 60, 4, 3, 0.5); if (i % 15 === 14) yield;
  }
}
