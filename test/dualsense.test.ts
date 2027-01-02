// A DualSense: the exact bytes it is sent, a made-up one on the end of the line, and what the boat feels like through it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { LOOSE, buzz, click, crc32, isDualSense, push, report, wireOf } from '../src/ui/dualsense.ts';
import type { Ask, Shape } from '../src/ui/dualsense.ts';
import { Link, REST } from '../src/ui/dslink.ts';
import type { Hid, HidDevice } from '../src/ui/dslink.ts';
import { Feel, calm, load, pulls } from '../src/ui/feel.ts';
import type { Helm } from '../src/ui/feel.ts';
import { Sense } from '../src/ui/sense.ts';
import { Shaker, shakerOf } from '../src/ui/shaker.ts';
import { fresh, readPrefs } from '../src/ui/padmap.ts';

const hex = (a: Uint8Array) => Buffer.from(a).toString('hex'), wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const NAME = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const item = (bytes: number) => [{ reportSize: 8, reportCount: bytes }], CABLE: Shape[] = [{ outputReports: [{ reportId: 2, items: item(47) }] }], AIR: Shape[] = [{ outputReports: [{ reportId: 0x31, items: item(77) }, { reportId: 0x32, items: item(141) }] }];
/** A controller that writes down what it is sent. */
const made = (collections = CABLE, o: { refuse?: boolean } = {}) => { const got: { id: number; d: Uint8Array }[] = []; let opened = false; const d = { got, slow: 0, fail: false, vendorId: 0x054c, productId: 0x0ce6, productName: 'DualSense', collections, get opened() { return opened; }, async open() { if (o.refuse) throw new Error('NotAllowedError'); opened = true; }, async close() { opened = false; }, async sendReport(id: number, data: BufferSource) { if (d.slow) await wait(d.slow); if (d.fail) throw new Error('gone'); got.push({ id, d: new Uint8Array(data as ArrayBuffer) }); } }; return d; };
const hid = (d: HidDevice | null, known = false) => { const on: Record<string, ((e: { device: HidDevice }) => void)[]> = { connect: [], disconnect: [] }; return { on, asked: 0, async getDevices() { return known && d ? [d] : []; }, async requestDevice() { this.asked++; return d ? [d, d] : []; }, addEventListener(t: 'connect' | 'disconnect', f: (e: { device: HidDevice }) => void) { on[t].push(f); } } satisfies Hid & { on: unknown; asked: number }; };
const off = (d: Uint8Array, at = 0) => d[at + 10] === 5 && d[at + 21] === 5 && d.slice(at + 11, at + 21).every((v) => !v) && d.slice(at + 22, at + 32).every((v) => !v) && !d[at + 2] && !d[at + 3];

// The right answers below did not come from this game. They were made by a C program built from the Linux driver's own structures and checksum
// (drivers/hid/hid-playstation.c), SDL's place for the triggers (SDL_hidapi_ps5.c) and dualsensectl's own packing of the effects (main.c), on 2027-01-01.
test('each effect is packed the way dualsensectl packs it', () => {
  assert.equal(hex(push([0, 0, 0, 5, 5, 5, 5, 5, 5, 5])), '21f8030048922400000000'); assert.equal(hex(push([0, 1, 2, 3, 4, 5, 6, 7, 8, 8])), '21fe034034d63f00000000');
  assert.equal(hex(click(3, 4, 3)), '2518000200000000000000'); assert.equal(hex(click(7, 8, 8)), '2580010700000000000000'); assert.equal(hex(buzz([0, 4, 4, 4, 4, 4, 4, 4, 4, 4], 12)), '26fe03d8b66d1b00000c00'); assert.equal(hex(LOOSE), '0500000000000000000000');
});
const ASK: Ask = { right: push([0, 1, 2, 3, 4, 5, 6, 7, 8, 8]), left: buzz([0, 4, 4, 4, 4, 4, 4, 4, 4, 4], 12), low: 1, high: 0.25, shake: true };
test('a whole report is what the Linux driver would send, by cable and by Bluetooth', () => {
  assert.equal(`02${hex(report('cable', ASK))}`, '020f00207f00000000000021fe034034d63f0000000026fe03d8b66d1b00000c00000000000000000000000000000000');
  assert.equal(`31${hex(report('bluetooth', ASK, 5))}`, '3150100f00207f00000000000021fe034034d63f0000000026fe03d8b66d1b00000c0000000000000000000000000000000000000000000000000000000000000000000000000000000004f34b0e');
  assert.equal(crc32([], new TextEncoder().encode('123456789')), 0xcbf43926, 'the usual check value'); assert.equal(report('cable', ASK, 0, 62).length, 62); assert.equal(report('bluetooth', ASK, 17)[0], 0x10, 'the count goes round after 15');
});
test('nothing but the triggers and the shakers is ever touched, whatever is asked', () => {
  let n = 7; const R = () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), some = () => Array.from({ length: 10 }, () => R() * 24 - 8);
  for (let i = 0; i < 3000; i++) {
    const e = [push(some()), buzz(some(), R() * 600 - 100), click(R() * 20 - 5, R() * 20 - 5, R() * 20 - 5)], a: Ask = { right: e[i % 3], left: e[(i + 1) % 3], low: R() * 4 - 2, high: R() * 4 - 2, shake: R() > 0.5 }, d = report('cable', a);
    assert.equal(d.length, 47); assert.equal(d[0] & ~0x0f, 0); assert.equal(d[1], 0); for (let k = 4; k < 10; k++) assert.equal(d[k], 0); for (let k = 32; k < 47; k++) assert.equal(d[k], 0); if (!a.shake) assert.deepEqual([d[0] & 3, d[2], d[3]], [0, 0, 0]);
    for (const at of [10, 21]) { assert.ok([0x05, 0x21, 0x25, 0x26].includes(d[at]), 'only the four official effects'); if (d[at] === 0x25) { const z = d[at + 1] | (d[at + 2] << 8), set = [...Array(10).keys()].filter((b) => z & (1 << b)); assert.ok(set.length === 2 && set[0] >= 2 && set[0] <= 7 && set[1] <= 8 && d[at + 3] <= 7); } }
  }
  assert.equal(hex(push([NaN])), hex(LOOSE)); assert.equal(hex(buzz([4, 4], 0)), hex(LOOSE)); assert.equal(hex(click(3, 4, 0)), hex(LOOSE));
});
test('cable and Bluetooth are told apart by the reports it takes, and anything else gets nothing', () => {
  assert.deepEqual(wireOf(CABLE), { wire: 'cable', size: 47 }); assert.deepEqual(wireOf(AIR), { wire: 'bluetooth', size: 77 }); assert.deepEqual(wireOf([{ outputReports: [{ reportId: 2, items: item(62) }] }]), { wire: 'cable', size: 62 });
  for (const odd of [[], [{}], [{ outputReports: [{ reportId: 2, items: item(8) }] }], [{ outputReports: [{ reportId: 5, items: item(31) }] }]] as Shape[][]) assert.equal(wireOf(odd), null);
  assert.ok(isDualSense(NAME) && isDualSense('054c-0df2-Wireless Controller')); for (const s of ['', 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)']) assert.ok(!isDualSense(s), s);
});

test('connecting: the window opens once, every way it can go wrong has a name, and nothing opens by itself', async () => {
  const d = made(), h = hid(d), l = new Link(h, true); assert.ok(l.can && !l.on); await l.connect(false); assert.equal(l.line, 'hand'); assert.equal(h.asked, 0); await l.connect(); assert.ok(l.on); assert.equal(h.asked, 1); await l.connect(); assert.equal(h.asked, 1, 'not again');
  const none = new Link(hid(null), true); await none.connect(); assert.equal(none.line, 'nothing'); const no = new Link(hid(made(CABLE, { refuse: true })), true); await no.connect(); assert.equal(no.line, 'blocked'); assert.ok(!new Link(null, true).can);
  const air = made(AIR), win = new Link(hid(air), false); await win.connect(); assert.equal(win.line, 'cable'); assert.ok(!air.opened && !air.got.length, 'left exactly as it was'); const linux = new Link(hid(air), true); await linux.connect(); assert.ok(linux.on); assert.equal(linux.wire, 'bluetooth');
  const again = new Link(hid(made(), true), true); await again.again(); assert.ok(again.on, 'picked before, so taken up without asking'); const shy = new Link(hid(made(CABLE, { refuse: true }), true), true); await shy.again(); assert.equal(shy.line, 'none', 'no complaint nobody asked for');
});
test('one report at a time, never the same twice, and the newest wins', async () => {
  const d = made(), l = new Link(hid(d), true); await l.connect(); l.ask(REST); await wait(); assert.equal(d.got.length, 1, 'starts by letting go, whatever it was left doing'); l.ask({ ...REST }); await wait(); assert.equal(d.got.length, 1);
  d.slow = 15; for (let i = 1; i <= 8; i++) l.ask({ ...REST, right: push([0, i]) }); await wait(60); assert.equal(d.got.length, 3, 'the first, then only the last'); assert.equal(hex(d.got[2].d.slice(10, 21)), hex(push([0, 8])));
  d.slow = 0; l.ask({ ...REST, low: 1, shake: true }); await wait(); l.ask(REST); await wait(); const tail = d.got.slice(-2).map((g) => [g.d[0], g.d[3]]); assert.deepEqual(tail, [[0x0f, 0], [0x0c, 0]], 'the shakers are told to stop before they are left alone');
  const b = made(AIR), a = new Link(hid(b), true); await a.connect(); for (let i = 0; i < 18; i++) { a.ask({ ...REST, right: push([0, 1 + (i % 2)]) }); await wait(); } assert.deepEqual(b.got.map((g) => g.d[0] >> 4), Array.from({ length: 18 }, (_, i) => i % 16));
});
test('a controller that goes away is noticed, and closing leaves it loose', async () => {
  const d = made(), h = hid(d), l = new Link(h, true); await l.connect(); h.on.disconnect[0]({ device: d }); assert.equal(l.line, 'lost'); l.ask(ASK); await wait(); assert.equal(d.got.length, 0);
  const e = made(), k = new Link(hid(e), true); await k.connect(); e.fail = true; k.ask(ASK); await wait(); assert.equal(k.line, 'lost'); e.fail = false; await k.connect(); assert.ok(k.on); k.ask(ASK); await wait(); await k.close(); assert.ok(off(e.got.at(-1)!.d)); assert.ok(!e.opened);
});

const helm = (o: Partial<Helm> = {}): Helm => ({ ...calm(), live: true, ...o });
/** How hard it pushes back in each zone, read from the bytes. */
const zones = (e: Uint8Array) => { assert.equal(e[0], 0x21); const on = e[1] | (e[2] << 8), much = e[3] | (e[4] << 8) | (e[5] << 16) | (e[6] << 24); return Array.from({ length: 10 }, (_, i) => (on & (1 << i) ? ((much >>> (3 * i)) & 7) + 1 : 0)); };
test('the throttle is heaviest getting onto the plane, eases once she is there, and is softer by a dock', () => {
  assert.ok(load(5.8) > load(0) && load(0) > load(14)); const at = (o: Partial<Helm>, k = 1) => zones(pulls(helm(o), k, 1)[0]), top = (o: Partial<Helm>, k = 1) => at(o, k)[9]; assert.ok(top({ u: 5.8 }) > top({ u: 14 })); assert.ok(top({ u: 5.8, share: 0.3 }) < top({ u: 5.8 }));
  for (let u = -3; u < 25; u += 0.5) { const z = at({ u }); assert.equal(z[0], 0, 'a resting finger feels nothing'); assert.ok(z.every((v, i) => !i || v >= z[i - 1])); assert.ok(z[9] <= 6, 'light enough for hours'); } assert.ok(top({ u: 5.8 }, 0.4) < top({ u: 5.8 }, 1) && top({ u: 5.8 }, 1) < top({ u: 5.8 }, 1.4));
});
test('reverse drops into gear, and holds like a brake while she runs ahead', () => { const back = (u: number) => zones(pulls(helm({ u }), 1, 1)[1]); const z = back(0); assert.ok(z[1] > z[2], 'a notch to get past'); assert.ok(back(14)[5] > back(4)[5] && back(4)[5] >= z[5]); });
test('trouble can be told apart by hand', () => {
  const kinds = [helm({ u: 8 }), helm({ fouled: true }), helm({ charge: 0 }), helm({ weak: true, charge: 0.04 }), helm({ aground: true }), helm({ idle: true })].map((h) => hex(pulls(h, 1, 1)[0])); assert.equal(new Set(kinds).size, kinds.length); assert.equal(pulls(helm({ motors: 0.4 }), 1, 3.1)[0][0], 0x26); assert.equal(pulls(helm({ motors: 0.4 }), 1, 4)[0][0], 0x21, 'only now and then');
  assert.deepEqual(pulls({ ...helm({ fouled: true }), live: false }, 1, 1), [LOOSE, LOOSE]); const t = helm({ thrusters: true }); assert.equal(hex(pulls(t, 1, 1)[0]), hex(pulls(t, 1, 1)[1]), 'thrusters are the same either side');
});
test('a knock is felt on the side it came from, and everything stops by itself', () => {
  const o = { pull: true, force: 1, rumble: true }, one = (zone: string) => { const f = new Feel(); f.knock(1, 0.8, zone); return f.now(1.01, helm(), o); }; const p = one('port'), s = one('starboard'); assert.ok(p.low > p.high && s.high > s.low);
  const f = new Feel(); f.tap([40, 30, 120]); f.knock(1, 0.5, 'bow'); f.now(1, helm({ slam: 1.6, police: 'chase' }), o); let last = f.now(1.05, helm(), o); assert.ok(last.low > 0); for (let t = 1.1; t < 5; t += 0.033) last = f.now(t, helm(), o); assert.deepEqual([last.low, last.high, last.shake], [0, 0, false]);
  const q = new Feel(); q.knock(1, 1, 'bow'); const still = q.now(1.01, helm(), { ...o, rumble: false }); assert.deepEqual([still.low, still.high, still.shake], [0, 0, false]); const loose = q.now(1.02, helm({ u: 6 }), { ...o, pull: false }); assert.deepEqual([loose.right, loose.left], [LOOSE, LOOSE]);
});
test('the choices are kept, and nonsense is put right', () => { const p = fresh(); assert.ok(p.pull && p.force === 1); p.pull = false; p.force = 0.6; assert.deepEqual(readPrefs(JSON.stringify(p)), p); assert.equal(readPrefs('{"force":99}').force, 1.4); assert.equal(readPrefs('{"force":"x"}').force, 1); });

test('at the helm of a real boat: few reports, and loose the moment nobody is steering', async () => {
  const w = await loadWorld(), sim = makeSim(w), d = made(), s = new Sense(hid(d), 'Linux x86_64', fresh()); assert.equal(s.tap([40]), false, 'nothing to take it yet'); await s.link.connect();
  sim.moored = null; let now = 1000; const go = async (n: number, hands: { live: boolean; idle: boolean; here?: boolean }, id = NAME) => { const was = d.got.length; for (let i = 0; i < n; i++) { now += 1000 / 60; s.step(now, sim, hands, id, 'standard'); if (i % 6 === 0) await wait(); } await wait(); return d.got.length - was; };
  sim.manual.throttle = 1; let most = 0; for (let k = 0; k < 30; k++) { for (let i = 0; i < 30; i++) sim.step(); most = Math.max(most, await go(60, { live: true, idle: false })); } assert.ok(d.got.length > 3, 'something is felt'); assert.ok(most <= 30, `${most} in a second`); assert.ok(d.got.length < 400, `${d.got.length} in half a minute`);
  await go(10, { live: false, idle: false }); assert.ok(off(d.got.at(-1)!.d), 'paused'); assert.equal(await go(120, { live: false, idle: false }), 0, 'and then quiet');
  sim.emit('collision', 'Hit a pier', { zone: 'port', cost: 0.2, kn: 20, x: 0, y: 0 }); const from = d.got.length; await go(60, { live: false, idle: false, here: true }); const felt = d.got.slice(from).map((g) => g.d); assert.ok(felt.some((g) => g[3] > 40), 'the blow that ends a trip is felt'); assert.ok(felt.every((g) => g[10] === 5) && off(felt.at(-1)!), 'with the triggers loose, and then it stops');
  await go(10, { live: true, idle: false }); assert.ok(!off(d.got.at(-1)!.d)); await go(10, { live: true, idle: false }, 'Xbox 360 Controller'); assert.ok(off(d.got.at(-1)!.d), 'another controller took over');
  await go(10, { live: true, idle: false }); s.watch(now + 500); await wait(); assert.ok(!off(d.got.at(-1)!.d)); s.watch(now + 1500); await wait(); assert.ok(off(d.got.at(-1)!.d), 'the game stopped drawing');
  assert.equal(s.tap([40, 30, 80]), true); await go(10, { live: true, idle: false }); assert.ok(d.got.some((g) => g.d[2] > 0)); s.show(now); assert.ok((await go(360, { live: false, idle: false })) > 5, 'can be tried from the settings'); await go(20, { live: false, idle: false }); assert.ok(off(d.got.at(-1)!.d));
});

test('the Controller page only offers it for a DualSense, and says plainly what is in the way', async () => {
  const page = (s: Sense, name: string) => { const text: string[] = [], keys: Record<string, () => void> = {}; const p = { head: (a: string) => { text.push(a); return () => {}; }, note: (a: string) => text.push(a), button: (a: string, f: () => void) => { keys[a] = f; }, toggle: (a: string) => text.push(a), slider: () => {} }; s.draw(p as never, () => 0, () => {}, name); return { text: text.join(' '), keys: Object.keys(keys) }; };
  const can = new Sense(hid(made()), 'Linux x86_64', fresh()); assert.deepEqual(page(can, 'Xbox 360 Controller (Vendor: 045e Product: 028e)'), { text: '', keys: [] }); assert.deepEqual(page(can, NAME).keys, ['Connect']); assert.match(page(can, 'Microsoft X-Box 360 pad 0 (Vendor: 28de Product: 11ff)').text, /Steam/);
  const fox = page(new Sense(null, 'Linux x86_64', fresh()), '054c-0ce6-DualSense Wireless Controller'); assert.deepEqual(fox.keys, []); assert.match(fox.text, /Chrome and Edge/);
  const said = [fox.text, page(can, NAME).text]; for (const [os, d] of [['Linux x86_64', made(CABLE, { refuse: true })], ['Win32', made(CABLE, { refuse: true })], ['MacIntel', made(AIR)], ['Win32', null]] as const) { const s = new Sense(hid(d), os, fresh()); await s.link.connect(); const g = page(s, NAME); assert.deepEqual(g.keys, ['Connect'], os); said.push(g.text); }
  assert.match(said[2], /steam-devices/); assert.doesNotMatch(said[3], /steam-devices/); assert.match(said[4], /cable/); await can.link.connect(); const on = page(can, NAME); assert.deepEqual(on.keys, ['Try the triggers']); said.push(on.text); assert.equal(new Set(said).size, said.length); for (const s of said) assert.doesNotMatch(s, /[\u2013\u2014]|undefined/);
});

/** A browser's own shaker that writes down what it is asked. */
const shakes = (o: object = { canPlayEffectType: (t: string) => t === 'dual-rumble' }) => { const calls: { low: number; high: number; ms: number }[] = []; let resets = 0; return { calls, get resets() { return resets; }, playEffect: async (type: string, e: { duration: number; strongMagnitude: number; weakMagnitude: number }) => { assert.equal(type, 'dual-rumble'); assert.ok(e.duration > 0 && e.duration <= 1000 && e.strongMagnitude >= 0 && e.strongMagnitude <= 1 && e.weakMagnitude >= 0 && e.weakMagnitude <= 1); calls.push({ low: e.strongMagnitude, high: e.weakMagnitude, ms: e.duration }); throw new Error('browsers may refuse'); }, reset: async () => { resets++; }, ...o }; };
test('only a browser that says it can shake is asked to, in whichever way it says so', () => {
  const has = (o: object) => !!shakerOf({ vibrationActuator: o }); assert.ok(has(shakes()) && has(shakes({ effects: ['dual-rumble', 'trigger-rumble'] })) && has(shakes({})));
  assert.ok(!has(shakes({ effects: [] })) && !has(shakes({ canPlayEffectType: () => false })) && !has({ type: 'vibration', pulse: async () => true }), 'Firefox\u2019s old pulse is left alone'); for (const p of [null, undefined, {}, { vibrationActuator: null }]) assert.equal(shakerOf(p), null);
});
test('a shaker is called when the strength changes, and told to stop only if it would go on', () => {
  const a = shakes(), s = new Shaker(); s.set(a, 0.5, 0.2, 0, 100); s.set(a, 0.5, 0.2, 33, 67); assert.equal(a.calls.length, 1); s.set(a, 0.2, 0.1, 66, 90); assert.equal(a.calls.length, 2); s.stop(100); assert.equal(a.resets, 1); s.stop(110); assert.equal(a.resets, 1); s.set(a, 1, 1, 200, 50); s.stop(300); assert.equal(a.resets, 1, 'over by itself'); s.set(a, 1, 1, 400, 9e9); assert.equal(a.calls.at(-1)!.ms, 1000);
});
test('without a way to the triggers, as in Safari, knocks still have a side, and the page says what it can do', async () => {
  const w = await loadWorld(), sim = makeSim(w), s = new Sense(null, 'MacIntel', fresh()), a = shakes(), ID = 'DualSense Wireless Controller Extended Gamepad', pad = { vibrationActuator: a }; let now = 1000; const go = (n: number, hands = { live: true, idle: false, here: true }, p: object | null = pad, id = ID) => { for (let i = 0; i < n; i++) s.step((now += 1000 / 60), sim, hands, id, 'standard', p); };
  const seen = () => { let t = ''; s.draw({ head: () => () => {}, note: (v: string) => { t += v; }, button: () => assert.fail('no button that can\u2019t work'), toggle: () => {}, slider: () => {} } as never, () => now, () => {}, ID); return t; };
  assert.ok(s.minds(ID) && !s.minds('Xbox Wireless Controller Extended Gamepad')); go(5); assert.equal(a.calls.length, 0, 'nothing to feel yet'); assert.match(seen(), /has no way to move the triggers/);
  sim.emit('collision', 'Hit a pier', { zone: 'starboard', cost: 0.2, kn: 20, x: 0, y: 0 }); go(90); assert.ok(a.calls.length >= 2 && a.calls.length <= 8, `${a.calls.length} calls`); assert.ok(a.calls[0].high > a.calls[0].low); const n = a.calls.length; go(120); assert.equal(a.calls.length, n, 'and then quiet');
  assert.ok(s.tap([40, 30, 80])); go(30); assert.ok(a.calls.length > n); s.tap([400]); go(4); const r = a.resets; s.rest(); assert.equal(a.resets, r + 1, 'stops when the page is left');
  go(3, undefined, {}); assert.equal(s.tap([40]), false, 'nothing here can shake'); assert.match(seen(), /can\u2019t shake the controller or move its triggers/); const p = fresh(); p.rumble = false; const off2 = new Sense(null, '', p), b = shakes(); off2.step(1, sim, { live: true, idle: false }, ID, 'standard', { vibrationActuator: b }); off2.tap([90]); off2.step(50, sim, { live: true, idle: false }, ID, 'standard', { vibrationActuator: b }); assert.equal(b.calls.length, 0);
});
