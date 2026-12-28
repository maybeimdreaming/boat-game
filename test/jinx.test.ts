import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CHAT_LIMIT, chatError, nameError } from '../src/crew.ts';
import { Fleet } from '../src/fleet.ts';
import { FleetView } from '../src/render/fleet.ts';
import { Jinx, MOST_TAX, jinxed, socked, type Prank } from '../src/sim/jinx.ts';
import { DT } from '../src/sim/sim.ts';
import { loadWorld, makeSim } from './load.ts';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rng = (n: number) => () => (n = (n * 16807) % 2147483647) / 2147483647;

test('the name counts anywhere in a username, and nothing else does', () => {
  for (const n of ['Ahsok', 'AHSOK', 'xXahsokXx', 'Ahsoka', 'ah_sok', 'Captain_Ahsok9']) { assert.ok(jinxed(n), n); assert.equal(nameError(n), '', `${n} may join`); }
  for (const n of ['', 'Mae', 'SockBoy', 'Ahso', 'Ahskipper']) assert.ok(!jinxed(n), n);
});

test('messages come out longer, allowed and never too long', () => {
  for (let i = 0; i < 40; i++) { const s = socked('Hello there', () => i / 40); assert.ok(s.startsWith('Hello there ') && s.length > 15); assert.equal(chatError(s), ''); }
  const long = 'a b '.repeat(45).slice(0, CHAT_LIMIT); assert.equal(socked(long), long);
});

test('only the one with the name has messages changed on the way out', () => {
  for (const [name, same] of [['Mae', true], ['Ahsok', false]] as const) {
    const sent: string[] = [], ws = { readyState: 1, bufferedAmount: 0, send: (s: string) => sent.push(s), close() {} } as unknown as WebSocket;
    const f = new Fleet(new URL('ws://harbor.test/sail'), () => {}, () => ws); f.name = name;
    f.tick(performance.now(), { boat: 'yacht', x: 0, y: 0, z: 0, h: 0, vx: 0, vy: 0, tied: true, lost: false }); ws.onmessage!({ data: '{"welcome":1}' } as MessageEvent);
    assert.equal(f.say('Hi all'), ''); const { chat } = JSON.parse(sent.at(-1)!); assert.equal(chat === 'Hi all', same); assert.ok(chat.startsWith('Hi all'));
  }
});

test('pranks come now and then, never the same twice running, and cost little', () => {
  for (let seed = 1; seed < 30; seed++) {
    const j = new Jinx(rng(seed * 7919)), got: Prank[] = []; let cost = 0, t = 0, last = 0;
    for (; t < 3600; t += 0.1) { const p = j.tick(0.1, { cash: 500, steering: true }); if (!p) continue; if (got.length) assert.ok(t - last > 34); last = t; got.push(p); if (p.kind === 'tax') cost += p.cost; }
    assert.equal(got[0].kind, 'hello'); for (let i = 1; i < got.length; i++) assert.notEqual(got[i].kind, got[i - 1].kind);
    assert.deepEqual([...new Set(got.map((p) => p.kind))].sort(), ['hello', 'pull', 'squeak', 'tax', 'text']); assert.ok(cost > 0 && cost <= MOST_TAX);
  }
  const poor = new Jinx(rng(5)); for (let i = 0; i < 40000; i++) { const p = poor.tick(0.1, { cash: 10, steering: false }); assert.ok(p?.kind !== 'tax' && p?.kind !== 'pull'); assert.equal(poor.helm.pull, 0); }
});

test('the wheel lets go again, at once if somebody else takes over', () => {
  const pulls = () => { const j = new Jinx(rng(11)); while (!j.helm.pull) j.tick(0.1, { cash: 0, steering: true }); return j; };
  const a = pulls(); for (let i = 0; i < 26; i++) a.tick(0.1, { cash: 0, steering: true }); assert.equal(a.helm.pull, 0);
  const b = pulls(); b.tick(0.1, { cash: 0, steering: false }); assert.equal(b.helm.pull, 0);
});

test('a pull is felt by hand and not by the self-driving', () => {
  const world = loadWorld('foghorn'), open = (() => { for (let x = -9000; x < 9000; x += 300) for (let y = -9000; y < 9000; y += 300) if (world.clearance(x, y) > 200) return [x, y]; throw new Error('no open water'); })();
  // As in a room: four times the pace, for as long as a pull lasts.
  const turn = (pull: number | null) => {
    const sim = makeSim(world, { density: 0, hazards: 0 }); sim.castOff(); sim.spawn({ x: open[0], y: open[1], h: 1 } as Parameters<typeof sim.spawn>[0]); sim.moored = null; sim.pace = 4; sim.manual.throttle = 0.6;
    for (let i = 0; i < 20 / DT; i++) sim.step(); const h = sim.boat.h; sim.quirk = pull === null ? null : { pull, power: 0.92 }; for (let i = 0; i < 10 / DT; i++) sim.step(); return wrap(sim.boat.h - h);
  };
  const none = turn(null); for (const pull of [0.3, -0.3]) { const by = (turn(pull) - none) * Math.sign(pull); assert.ok(by > 0.1 && by < 1.6, `${by} rad`); }
  const drive = (quirk: { pull: number; power: number } | null) => { const sim = makeSim(world), to = world.meta.places.find((p) => p.n === 'Argyle Pier')!; sim.quirk = quirk; sim.setDestination(sim.resolve(to.x, to.y, to.n, to.mode)!); assert.ok(sim.engage()); for (let i = 0; i < 20 / DT; i++) sim.step(); return [sim.boat.x, sim.boat.y, sim.boat.h]; };
  assert.deepEqual(drive({ pull: 0.3, power: 0.92 }), drive(null));
});

test('others see a sock where the flag was, and it is cleared away', () => {
  const scene = new THREE.Scene(), view = new FleetView(), p = { id: 2, name: 'Mae', boat: 'yacht' as const, x: 10, y: 0, z: 0, h: 0, vx: 0, vy: 0, tied: false, lost: false }, count = () => { let n = 0; scene.traverse((o) => { if (o instanceof THREE.Mesh) n++; }); return n; };
  view.update(scene, [p], 0, 0); const plain = count(); view.update(scene, [{ ...p, name: 'Ahsok' }], 0, 0); assert.equal(scene.children.length, 1); assert.equal(count(), plain + 5);
  view.update(scene, [], 0, 0); assert.equal(scene.children.length, 0);
});
