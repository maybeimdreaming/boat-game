// What controller buttons do, what they are called, and pads the browser does not know.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTIONS, B, BINDS, BRANDS, FREE, Guess, LAYOUTS, bind, brandOf, doing, doingIn, fresh, helm, readPrefs, short, spoken } from '../src/ui/padmap.ts';
import { PadReader, Pads } from '../src/ui/pad.ts';
import type { Layout } from '../src/ui/padmap.ts';

const pad = (axes: number[], down: number[] = [], pull: Record<number, number> = {}) => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) || (pull[i] ?? 0) > 0.5, value: pull[i] ?? (down.includes(i) ? 1 : 0) })) });
const odd = (id: string, axes: number[], n: number, down: number[] = []) => ({ id, index: 1, connected: true, mapping: '', timestamp: 0, axes, buttons: Array.from({ length: n }, (_, i) => ({ pressed: down.includes(i), touched: false, value: down.includes(i) ? 1 : 0 })) }) as unknown as Gamepad;

test('every button does one thing, and game speed has its own', () => {
  const used = ACTIONS.map(([a]) => BINDS[a]).filter((n) => n !== null); assert.equal(new Set(used).size, used.length); assert.ok(used.every((n) => FREE.includes(n))); assert.equal(doing(BINDS, B.left), 'slower'); assert.equal(doing(BINDS, B.right), 'faster');
  for (const b of BRANDS) { const names = [...FREE, B.start, B.lb, B.rb, B.lt, B.rt].map((n) => short(n, b)); assert.ok(names.every(Boolean), b); assert.equal(new Set(names).size, names.length, b); }
});
test('changing a button swaps the two, and Menu cannot be given away', () => {
  const b = bind(BINDS, 'rides', B.y); assert.equal(b.rides, B.y); assert.equal(b.cam, null); const c = bind(BINDS, 'faster', B.a); assert.deepEqual([c.faster, c.drive], [B.a, B.right]); assert.equal(bind(BINDS, 'faster', B.start), BINDS); assert.equal(doing(BINDS, B.start), null);
});
test('choices are remembered, and nonsense is put right', () => {
  const p = fresh(); p.layout = 'lefty'; p.look = 1.5; p.hints = true; assert.equal(fresh().hints, false, 'hints are asked for'); p.binds = bind(p.binds, 'photo', B.x); assert.deepEqual(readPrefs(JSON.stringify(p)), p); for (const s of [null, '', '{', '7', 'null', '[]']) assert.deepEqual(readPrefs(s), fresh());
  const q = readPrefs(JSON.stringify({ layout: 'upside down', names: 'sega', look: 99, binds: { drive: 0, horn: 0, tie: 9, cam: 'x' } })); assert.deepEqual([q.layout, q.names, q.look, q.binds.drive, q.binds.horn, q.binds.tie, q.binds.cam], ['standard', 'auto', 2, 0, null, null, null]);
});
test('buttons are called what is printed on them', () => {
  assert.equal(brandOf('28de-11ff-Microsoft X-Box 360 pad 0'), 'xbox'); assert.equal(brandOf('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'sony'); assert.equal(brandOf('057e-2009-Pro Controller'), 'nintendo'); assert.equal(brandOf('Xbox Wireless Controller'), 'xbox');
  assert.equal(short(B.a, 'nintendo'), 'B'); assert.equal(spoken(B.a, 'sony'), 'Cross'); assert.equal(spoken(B.r3, 'xbox'), 'Press right stick'); assert.equal(spoken(null, 'xbox'), 'None'); for (const [l] of LAYOUTS) for (const b of BRANDS) assert.ok(helm(l, b).every(([k, v]) => k && v && !v.includes('undefined')));
});
test('each layout can go ahead, astern, turn, slide and look', () => {
  const read = (l: Layout, axes: number[], down: number[] = [], pull = {}) => new PadReader().read(pad(axes, down, pull), 0, l), near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
  let r = read('standard', [1, 0, 0, -1], [], { [B.rt]: 1 }); near(r.throttle, 1); near(r.rudder, 1); near(r.lookY, -1); r = read('lefty', [0, -1, 1, 0], [B.lb], { [B.lt]: 1 }); near(r.throttle, -1); near(r.rudder, 1); near(r.lookY, -1); near(r.sway, -1);
  r = read('stick', [-1, -1, 1, 0], [], { [B.rt]: 1 }); near(r.throttle, 1); near(r.rudder, -1); near(r.sway, 1); near(r.lookX, 1); near(read('stick', [0, 1, 0, 0]).throttle, -1);
});
test('the steering stick walks through menus one step at a time, and repeats when held', () => {
  const p = new PadReader(), go = (y: number, t: number) => p.read(pad([0, y, 0, 0]), t).nudge; assert.deepEqual([go(0, 0), go(1, 16), go(1, 32), go(1, 440), go(1, 460), go(0.5, 900), go(1, 5000), go(0, 5016), go(-1, 5032)], [null, 'down', null, 'down', null, null, 'down', null, 'up']);
});
test('a pad without a known layout is worked out, and its triggers are nothing until seen at rest', () => {
  const g = new Guess(), rest = [0, 0, -1, 0, 0, -1, 0, 0]; let s = g.read(odd('Some Pad', [0, 0, 0, 0, 0, 0, 0, 0], 11))!; assert.equal(s.buttons[B.rt].value, 0, 'says half until it moves'); g.read(odd('Some Pad', rest, 11)); s = g.read(odd('Some Pad', [0.5, 0, -1, 0, 1, 1, -1, 1], 11, [7, 10]))!;
  assert.equal(s.buttons[B.rt].value, 1); assert.equal(s.buttons[B.lt].value, 0); assert.deepEqual([...s.axes], [0.5, 0, 0, 1]); assert.ok(s.buttons[B.start].pressed && s.buttons[B.r3].pressed && s.buttons[B.left].pressed && s.buttons[B.down].pressed && !s.buttons[B.up].pressed);
});
test('a pretend mouse in the list of gamepads never steers the boat', () => {
  const g = new Guess(); assert.equal(g.read(odd('1234-5678-extest fake device', [1, 1], 5)), null); assert.equal(g.read(odd('Racing Wheel', [0, 0, 0, 0, 0, 0], 12)), null); assert.equal(g.read(odd('Mouse', [1, 1, 1, 1, 1, 1], 12)), null);
  const log: number[] = [], pads = new Pads({ scope: () => null, idle: () => false, steer: (t) => { log.push(t); }, look: () => {}, button: () => {}, flick: () => {}, hello: () => log.push(9) }); pads.step([odd('1234-5678-extest fake device', [1, 1], 5)], 0, 0.016); pads.step([odd('1234-5678-extest fake device', [1, -1], 5, [0])], 16, 0.016); assert.deepEqual(log, []);
});
test('choosing a button takes one press and lets nothing else happen', () => {
  const hit: number[] = [], got: number[] = [], pads = new Pads({ scope: () => null, idle: () => true, steer: () => {}, look: () => {}, button: (b) => { hit.push(b); }, flick: () => {}, hello: () => {} }), step = (down: number[], t: number) => pads.step([{ ...pad([0, 0, 0, 0], down), id: 'x', index: 0, connected: true, mapping: 'standard' } as unknown as Gamepad], t, 0.016);
  step([], 0); pads.catch = (n) => got.push(n); step([B.y], 16); step([], 32); step([B.y], 48); assert.deepEqual([got, hit], [[B.y], [B.y]]);
});

test('in a room the button for slower time talks, unless talking has one of its own', () => {
  assert.equal(doingIn(BINDS, B.left, false), 'slower'); assert.equal(doingIn(BINDS, B.left, true), 'talk'); assert.equal(doingIn(BINDS, B.right, true), 'faster'); const b = bind(BINDS, 'talk', B.y); assert.equal(doingIn(b, B.y, true), 'talk'); assert.equal(doingIn(b, B.left, true), 'slower');
});

// Made the way Firefox's own source numbers a DualSense, in the versions before 152. See firefoxSony() in padmap.ts.
test('a DualSense in an older Firefox: every button, stick, trigger and the D-pad, on each system', () => {
  const ID = '054c-0ce6-DualSense Wireless Controller', N = (v: number) => (v / 255) * 2 - 1, HAT = (n: number) => (n / 7) * 2 - 1;
  const pads: [string, number, (o: { rx?: number; ry?: number; l2?: number; r2?: number; way?: number }) => number[], number[]][] = [
    ['Windows', 15, (o) => [0, 0, o.rx ?? 0, N(o.l2 ?? 0), N(o.r2 ?? 0), o.ry ?? 0, 0, 0, 0, HAT(o.way ?? 8)], [2, 1, 3, 0]], ['Mac, cable', 15, (o) => [0, 0, o.rx ?? 0, o.ry ?? 0, N(o.l2 ?? 0), N(o.r2 ?? 0), HAT(o.way ?? 8)], []],
    ['Mac, Bluetooth', 14, (o) => [0, 0, o.rx ?? 0, o.ry ?? 0, HAT(o.way ?? 8), N(o.l2 ?? 0), N(o.r2 ?? 0)], []],
  ];
  const SONYS = [B.x, B.a, B.b, B.y, B.lb, B.rb, , , B.back, B.start, B.l3, B.r3], WAYS = [[B.up], [B.up, B.right], [B.right], [B.right, B.down], [B.down], [B.down, B.left], [B.left], [B.left, B.up], []], ALL = [B.up, B.down, B.left, B.right];
  for (const [os, n, axes] of pads) {
    const g = new Guess(), at = (o: Parameters<typeof axes>[0], down: number[] = []) => g.read(odd(ID, axes(o), n, down))!;
    SONYS.forEach((is, i) => { if (is === undefined) return; const s = at({}, [i]); assert.deepEqual([...s.buttons.keys()].filter((k) => s.buttons[k].pressed), [is], `${os}, button ${i}`); });
    WAYS.forEach((is, i) => { const s = at({ way: i }); assert.deepEqual(ALL.filter((k) => s.buttons[k].pressed), ALL.filter((k) => (is as number[]).includes(k)), `${os}, D-pad ${i}`); });
    const s = at({ rx: 0.7, ry: -0.4, l2: 255, r2: 51 }); assert.deepEqual(s.axes, [0, 0, 0.7, -0.4], os); assert.equal(s.buttons[B.lt].value, 1); assert.ok(Math.abs(s.buttons[B.rt].value - 0.2) < 1e-9, os); assert.equal(at({}).buttons[B.rt].value, 0);
    const first = g.read(odd(ID, Array(axes({}).length).fill(0), n))!; assert.ok(first.axes.every((v) => !v) && first.buttons.every((v) => !v.value), `${os}: nothing has moved yet`);
  }
  // Linux says standard, and there the triggers' own buttons only know all or nothing.
  const lin = (l: number, r: number, id = ID) => new Guess().read({ ...odd(id, [0.1, 0, 0, 0, l, r], 17, [B.rt]), mapping: 'standard' } as unknown as Gamepad)!; assert.ok(Math.abs(lin(-1, N(102)).buttons[B.rt].value - 0.4) < 1e-9); assert.equal(lin(0, 0).buttons[B.rt].value, 0); assert.equal(lin(-1, 1).axes.length, 4);
  // And where the browser has it right already, it is left alone.
  for (const p of [{ ...odd(ID, [0, 0, 0, 0], 17), mapping: 'standard' }, { ...odd('045e-02ea-Xbox', [0, 0, 0, 0, 1, 1], 17), mapping: 'standard' }, { ...odd('DualSense Wireless Controller Extended Gamepad', [0, 0, 0, 0], 17), mapping: 'standard' }] as unknown as Gamepad[]) assert.equal(new Guess().read(p), p);
  // 115 on Linux lists them in the order of the kernel's codes, which the general guess reads.
  const old = new Guess(); old.read(odd(ID, [0, 0, -1, 0, 0, -1, 0, 0], 13)); const o = old.read(odd(ID, [0, 0, -1, 0.5, 0, 1, 0, 1], 13, [2]))!; assert.ok(o.buttons[B.y].pressed && o.buttons[B.down].pressed && o.buttons[B.rt].value === 1); assert.equal(o.axes[2], 0.5);
});
test('a PlayStation controller is known by the name each browser gives it', () => { for (const id of ['054c-0ce6-DualSense Wireless Controller', '054c-0ce6-Sony Interactive Entertainment Wireless Controller', 'DualSense Wireless Controller Extended Gamepad', 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)']) assert.equal(brandOf(id), 'sony', id); });
