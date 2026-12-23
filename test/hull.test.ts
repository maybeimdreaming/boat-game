// How the hull sits and moves on the water: level at rest, bow up on the plane, leaning into turns, never leaping out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newBoat, stepBoat, surgeDrag } from '../src/sim/physics.ts';
import type { Boat, Env } from '../src/sim/physics.ts';

const deg = 180 / Math.PI, DT = 1 / 30;
/** Holds a speed and heading, then reports what the hull did after the first ten seconds. */
function hold(speed: number, heading: number, sea: number, sec = 40) {
  const b: Boat = newBoat(0, 0, heading), e: Env = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea }; b.vx = Math.sin(heading) * speed; b.vy = Math.cos(heading) * speed; b.uWas = speed;
  let pitch = 0, n = 0, maxHeave = 0, maxPitch = 0, maxRoll = 0, slams = 0;
  for (let i = 0; i < sec / DT; i++) {
    e.t += DT; const u = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h);
    stepBoat(b, { throttle: (surgeDrag(speed) + (speed - u) * 9000) / 30_000, rudder: 0, sway: 0, yaw: Math.sin(heading - b.h) * 2 }, e, DT);
    if (i * DT < 10) continue;
    pitch += b.pitch; n++; maxHeave = Math.max(maxHeave, Math.abs(b.heave)); maxPitch = Math.max(maxPitch, Math.abs(b.pitch)); maxRoll = Math.max(maxRoll, Math.abs(b.roll)); if (b.slam > 0.2) slams++;
  }
  return { pitch: (pitch / n) * deg, maxHeave, maxPitch: maxPitch * deg, maxRoll: maxRoll * deg, slams };
}

test('she floats level and still at rest in calm water', () => {
  const r = hold(0, 0.7, 0); assert.ok(r.maxHeave < 0.05 && r.maxPitch < 0.3 && r.maxRoll < 0.1, JSON.stringify(r));
});
test('the bow rises getting onto the plane, then settles at cruising speed', () => {
  const climb = hold(6.4, 0, 0).pitch, cruise = hold(12, 0, 0).pitch; assert.ok(climb > 3 && climb < 9, `climbing ${climb}`); assert.ok(cruise > 1 && cruise < climb, `cruising ${cruise}`);
});
test('no speed or heading throws the hull out of a rough sea', () => {
  for (const v of [0, 4, 8, 13.9]) for (const h of [0, 1.5, 3.1, 4.6]) { const r = hold(v, h, 1, 30); assert.ok(r.maxHeave < 2 && r.maxPitch < 16 && r.maxRoll < 25, `${v} m/s heading ${h}: ${JSON.stringify(r)}`); }
});
test('she leans into a turn, the same amount either way', () => {
  const lean = (rudder: number) => { const b = newBoat(0, 0, 0), e: Env = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea: 0 }; b.vy = b.uWas = 11; for (let i = 0; i < 150; i++) { e.t += DT; stepBoat(b, { throttle: 0.6, rudder, sway: 0, yaw: 0 }, e, DT); } return [b.roll * deg, b.r]; };
  const [s, rs] = lean(1), [p, rp] = lean(-1); assert.ok(rs > 0 && rp < 0); assert.ok(Math.abs(s) > 2 && Math.abs(s) < 15, `lean ${s}`); assert.ok(Math.abs(s + p) < 0.1, `${s} against ${p}`);
});
