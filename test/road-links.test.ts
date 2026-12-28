import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { City, unpackStreets } from '../src/sim/city.ts';
import { Roads } from '../src/sim/roadpilot.ts';
import { Net } from '../src/sim/streetnet.ts';
import { flamingoLinks, packLanes } from '../tools/kit/lanes.ts';
import { loadWorld } from './load.ts';

test('Test Cove routes through a gated deck that touches both approaches', () => {
  const world = loadWorld('test-cove'), roads = world.meta.roads!;
  const net = new Roads(world).net;
  const i = roads.findIndex(r => r.gate === 0);
  assert.ok(i >= 0);
  const draw = world.meta.drawbridges![0];
  assert.deepEqual(roads[i].p, [...draw.a, ...draw.b]);
  assert.ok(net.lines[i].stops.every(s => net.nodes[s.node].at.length >= 2));
  assert.ok(net.part(i) >= 0 && roads.every((_, j) => net.part(j) === net.part(i)));
});

test('town street connects to the valid surface beside a gate, never to the gate', () => {
  const w = loadWorld('test-cove');
  const road = { n: 'Approach', p: [-40, 0, 40, 0], h: [2, 2], half: 5, lanes: [-2, 2] };
  w.meta.roads = [{ ...road, gate: 0 }, { ...road, p: [-40, -2, 40, -2] }];
  w.height = () => 2;
  const lanes = unpackStreets(new Uint8Array(packLanes([{ p: [[0, 4], [0, 4], [0, 50]], half: 4, kind: 0 }])));
  assert.equal(lanes.from[1], 2);
  const town = new City(w, lanes);
  assert.equal(town.mouth(0, 0)?.y, -2);
  const net = new Roads(w, lanes).net;
  assert.equal(net.part(2), net.part(1));
  assert.notEqual(net.part(2), net.part(0));
});

test('a street cannot turn onto a deck over a cut', () => {
  const net = new Net([{ n: 'Bridge', p: [-30, 0, 30, 0], h: [4, 4], half: 6, lanes: [-2, 2] }],
    [{ p: [0, 7, 0, 60], half: 4, street: 0 }], (_x, y) => y > 5 ? 4 : 0);
  assert.equal(net.lines[1].stops.length, 0);
});

test('both Flamingo links reach the main network at both ends and stay dry across their width', () => {
  const world = loadWorld('flamingo');
  const streets = unpackStreets(new Uint8Array(gunzipSync(readFileSync('public/data/flamingo-streets.bin'))));
  const net = new Roads(world, streets).net;
  for (const link of flamingoLinks()) {
    const [[x,y],[a,b]] = link.p, length = Math.hypot(a-x,b-y);
    const i = net.lines.findIndex(l => l.p[0] === x && l.p[1] === y && l.p[2] === a && l.p[3] === b);
    assert.ok(i >= 0);
    assert.equal(net.part(i), net.part(0));
    const l = net.lines[i];
    for (const end of [0,l.len]) assert.ok(l.stops.some(s => Math.abs(s.s-end)<1 && net.nodes[s.node].at.length > 1));
    for (const offset of [-link.half,0,link.half]) {
      let last;
      for (let k=0;k<=100;k++) {
        const h = world.height(x+(a-x)*k/100+offset*(b-y)/length, y+(b-y)*k/100-offset*(a-x)/length);
        assert.ok(h > .8);
        if (last !== undefined) assert.ok(Math.abs(h-last)*100/length < .14);
        last = h;
      }
    }
  }
});
