// A controller, with made-up sticks and buttons: what the helm gets, how the ring moves, and what a press reaches.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { B, Cursor, PadReader, Pads, nextBox, soft } from '../src/ui/pad.ts';
import type { Box, PadHost, Scope, Spot } from '../src/ui/pad.ts';
import { Combo, STEPS } from '../src/sim/cheats.ts';
import type { Dir } from '../src/sim/cheats.ts';

const state = (axes: number[] = [], down: number[] = [], pull: Record<number, number> = {}) => ({ axes: [0, 1, 2, 3].map((i) => axes[i] ?? 0), buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: pull[i] ?? (down.includes(i) ? 1 : 0) })) });
const gamepad = (s: ReturnType<typeof state>, o: object = {}) => ({ ...s, index: 0, id: 'x', connected: true, mapping: 'standard', timestamp: 0, ...o }) as unknown as Gamepad;
const box = (x: number, y: number, w = 40, h = 20): Box => ({ left: x, right: x + w, top: y, bottom: y + h });
/** A button that is only a box, a name and a count of presses. */
const spot = (name: string, b: Box, extra: object = {}) => { const cls = new Set<string>(), s = { textContent: name, isConnected: true, presses: 0, cls, classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) }, getBoundingClientRect: () => b, getClientRects: () => [b], scrollIntoView: () => {}, click() { s.presses++; }, ...extra }; return s as unknown as Spot & { presses: number; cls: Set<string> }; };
const host = (o: Partial<PadHost> & { front?: () => Scope | null } = {}) => { const log = { steer: [] as number[][], hit: [] as number[], flicks: [] as Dir[], look: 0, hello: 0 }; const h: PadHost = { scope: () => null, idle: () => false, steer: (...a) => log.steer.push(a), look: () => { log.look++; }, button: (b) => log.hit.push(b), flick: (d) => log.flicks.push(d), hello: () => { log.hello++; }, ...o }; return { log, pads: new Pads(h) }; };

test('a stick at rest is nothing, all the way over is everything', () => { assert.equal(soft(0.1), 0); assert.equal(soft(-0.15), 0); assert.ok(Math.abs(soft(1) - 1) < 1e-9 && Math.abs(soft(-1) + 1) < 1e-9); assert.ok(soft(0.5) > 0.3 && soft(0.5) < 0.5); assert.equal(soft(NaN), 0); });
test('triggers, stick and shoulder buttons are power, rudder and thrusters', () => {
  const r = new PadReader().read(state([0.9], [B.rb], { [B.rt]: 0.8 }), 0); assert.equal(r.throttle, 0.8); assert.ok(r.rudder > 0.8); assert.equal(r.sway, 1); assert.equal(new PadReader().read(state([], [], { [B.lt]: 1 }), 0).throttle, -1); assert.equal(new PadReader().read(state([0.05, 0.1, -0.08, 0.1], [], { [B.rt]: 0.03 }), 0).busy, false);
});
test('a press counts once, and one that was already down when the pad turned up does not', () => {
  const p = new PadReader(); assert.equal(p.read(state([], [B.a]), 0).hit.size, 0); p.read(state(), 16); assert.ok(p.read(state([], [B.a]), 32).hit.has(B.a)); assert.equal(p.read(state([], [B.a]), 48).hit.size, 0);
});
test('the D-pad repeats in menus while held, but is one push', () => {
  const p = new PadReader(); p.read(state(), 0); let moves = 0, flicks = 0; for (let t = 16; t < 1000; t += 16) { const r = p.read(state([], [B.down]), t); if (r.move) moves++; if (r.flick) flicks++; } assert.equal(flicks, 1); assert.ok(moves >= 4 && moves <= 7, `${moves}`);
});
test('the right stick flicks once until it comes back to the middle', () => {
  const p = new PadReader(), f = (x: number, y: number) => p.read(state([0, 0, x, y]), 0).flick; assert.deepEqual([f(0, 0), f(0.9, 0.1), f(1, 0), f(0.5, 0), f(0.9, 0), f(0.1, 0), f(0, -1), f(0, 0), f(0, 1), f(0, 0), f(-1, 0.3)], [null, 'right', null, null, null, null, 'up', null, 'down', null, 'left']);
});
test('the secret works on the D-pad and the right stick, without touching the helm or any button', () => {
  const way: Dir[] = ['right', 'right', 'up', 'left', 'left', 'down', 'down', 'up'], pad = { up: B.up, down: B.down, left: B.left, right: B.right }, tilt = { up: [0, 0, 0, -1], down: [0, 0, 0, 1], left: [0, 0, -1, 0], right: [0, 0, 1, 0] };
  for (const by of ['pad', 'stick']) { const c = new Combo(); let now = 0, opened = 0; const { log, pads } = host({ idle: () => true, flick: (d) => { if (c.hit(d, now) === STEPS) opened++; } }), step = (s: ReturnType<typeof state>) => { for (let i = 0; i < 8; i++) { now += 16; pads.step([gamepad(s)], now, 0.016); } }; step(state()); for (const d of way) { step(by === 'pad' ? state([], [pad[d]]) : state(tilt[d])); step(state()); } assert.equal(opened, 1, by); assert.deepEqual(log.steer, [], by); assert.ok(!log.hit.some((b) => b < 12), by); }
});
test('a nudge leaves her driving herself, a push takes the helm, and handing over with the stick held does not take it back', () => {
  const world = loadWorld(), sim = makeSim(world, { density: 0, seed: 2, wind: 4, tide: 0 }), p = world.meta.places.find((q) => q.n === 'Argyle Pier')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); for (let i = 0; i < 1200; i++) sim.step(); let now = 0;
  const { pads } = host({ idle: () => sim.ap.engaged || !!sim.moored, steer: (t, r, s) => { sim.manual = { throttle: t, rudder: r, sway: s, yaw: 0 }; }, button: (b) => { if (b === B.a) { if (sim.ap.engaged) sim.disengage(); else sim.engage(); } } });
  const go = (s: ReturnType<typeof state>, n = 10) => { for (let i = 0; i < n; i++) { now += 33; pads.step([gamepad(s)], now, 0.033); sim.step(); } }; go(state()); go(state([0.3])); assert.ok(sim.ap.engaged, 'a nudge'); go(state([0.9])); assert.ok(!sim.ap.engaged, 'a push'); go(state([0.25])); assert.ok(sim.manual.rudder > 0.05, 'small movements count once she is yours');
  go(state([0], [], { [B.rt]: 1 })); go(state([0], [B.a], { [B.rt]: 1 })); go(state([0], [], { [B.rt]: 1 }), 30); assert.ok(sim.ap.engaged, 'still held'); go(state()); go(state([0], [], { [B.rt]: 1 })); assert.ok(!sim.ap.engaged, 'let go and pulled again');
});
test('the ring goes to the nearest thing that way', () => {
  const all = [box(0, 0), box(0, 30), box(60, 0), box(60, 30), box(200, 200)]; assert.equal(nextBox(all[0], all, 'right'), 2); assert.equal(nextBox(all[0], all, 'down'), 1); assert.equal(nextBox(all[3], all, 'left'), 1); assert.equal(nextBox(all[3], all, 'up'), 2); assert.equal(nextBox(all[0], all, 'up'), -1); assert.equal(nextBox(all[0], all, 'left'), -1);
  assert.equal(nextBox(box(0, 0, 400), [box(0, 40, 100), box(150, 40, 100), box(300, 40, 100)], 'down'), 1, 'under a wide one, the middle'); assert.equal(nextBox(box(0, 0, 100), [box(20, 40, 400)], 'right'), -1, 'below is not beside');
});
test('the ring stays on the same button when a page draws itself again', () => {
  const c = new Cursor(), a = [spot('One', box(0, 0)), spot('Two', box(0, 30)), spot('Three', box(0, 60))]; c.keep(a); c.move(a, 'down'); assert.equal(c.at, a[1]); assert.ok(!a[0].cls.has('pad') && a[1].cls.has('pad')); const b = [spot('New', box(0, 0)), spot('One', box(0, 30)), spot('Two', box(0, 60))]; c.keep(b); assert.equal(c.at, b[2]); c.press(); assert.equal(b[2].presses, 1); assert.equal(a[1].presses, 0); c.keep([]); assert.equal(c.at, null); c.press();
});
test('left and right move a slider instead of leaving it', () => { let v = 5, told = 0; const s = spot('', box(0, 0), { type: 'range', stepUp: () => v++, stepDown: () => v--, dispatchEvent: () => ++told > 0 }), c = new Cursor(), all = [s, spot('Next', box(60, 0))]; c.keep(all); c.move(all, 'right'); c.move(all, 'right'); c.move(all, 'left'); assert.deepEqual([v, told, c.at === s], [6, 3, true]); });
test('a question takes every button until it is answered, and a page lets her be steered', () => {
  const yes = spot('Yes', box(0, 0)), no = spot('No', box(60, 0)), root = { querySelectorAll: () => [yes, no], querySelector: () => null } as unknown as HTMLElement; let front: Scope | null = { root, whole: true }, now = 0, shut = 0; const { log, pads } = host({ scope: () => front }), step = (s: ReturnType<typeof state>) => pads.step([gamepad(s)], (now += 16), 0.016), tapB = (b: number, axes: number[] = []) => { step(state(axes, [b])); step(state(axes)); };
  step(state()); step(state([1], [], { [B.rt]: 1 })); assert.deepEqual(log.steer, []); tapB(B.b); tapB(B.y); assert.deepEqual(log.hit, []); tapB(B.right); tapB(B.a); assert.deepEqual([yes.presses, no.presses], [0, 1]);
  front = { root: { ...root }, whole: false, back: () => { shut++; front = null; }, scroll: { scrollTop: 0 } as HTMLElement }; step(state([1])); assert.ok(log.steer.at(-1)![1] > 0.9); tapB(B.a); assert.equal(yes.presses, 1); tapB(B.b); assert.equal(shut, 1); assert.deepEqual(log.hit, []); tapB(B.b); tapB(B.a); assert.deepEqual(log.hit, [B.b, B.a]);
});
test('a ride request leaves the buttons alone until the D-pad picks an answer', () => {
  const yes = spot('Accept', box(0, 0)), no = spot('Decline', box(60, 0)), root = { querySelectorAll: () => [yes, no], querySelector: () => null } as unknown as HTMLElement; let now = 0; const { log, pads } = host({ scope: () => ({ root, whole: false, back: () => {} }) }), tapB = (b: number) => { for (const s of [state([], [b]), state()]) pads.step([gamepad(s)], (now += 16), 0.016); };
  pads.step([gamepad(state())], 0, 0.016); tapB(B.a); assert.deepEqual([log.hit, yes.presses], [[B.a], 0]); tapB(B.left); tapB(B.a); assert.equal(yes.presses, 1); tapB(B.b); tapB(B.b); assert.deepEqual(log.hit.filter((b) => b < 12), [B.a, B.b]);
});
test('pads that are gone, unknown or meant for another window do nothing, and letting go lets go', () => {
  const { log, pads } = host(), rt = state([], [], { [B.rt]: 1 }); let now = 0; const step = (g: Gamepad | null, focus = true) => pads.step([null, g], (now += 16), 0.016, focus); step(gamepad(state())); step(gamepad(rt, { mapping: '' })); step(gamepad(rt, { connected: false })); step(gamepad(rt), false); assert.deepEqual(log.steer, []); assert.equal(log.hello, 0);
  step(gamepad(rt)); assert.deepEqual(log.steer, [[1, 0, 0]]); assert.equal(log.hello, 1); step(null); step(null); assert.deepEqual(log.steer, [[1, 0, 0], [0, 0, 0]], 'unplugged with the trigger held');
});
