// MAP-03: Empire Harbor connectivity, berths, bridges, police stations, marinas, autonomous navigation, and Artifact clue.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findBerths } from '../src/sim/berths.ts';
import { EMPIRE } from '../src/sim/clues/empire-harbor.ts';
import { Hunt } from '../src/sim/hunt.ts';
import { Planner } from '../src/sim/planner.ts';
import { stations } from '../src/sim/stations.ts';
import { loadWorld, makeSim, runLeg } from './load.ts';

const world = loadWorld('empire-harbor');

test('Empire Harbor has all harbors, anchorages, drawbridges, police stations, marinas, and full connectivity', () => {
  assert.equal(world.meta.name, 'Empire Harbor');
  const docks = world.meta.places.filter((p) => p.mode === 'dock');
  const hooks = world.meta.places.filter((p) => p.mode === 'anchor');
  assert.ok(docks.length >= 14, `expected >= 14 docks, got ${docks.length}`);
  assert.ok(hooks.length >= 6, `expected >= 6 anchorages, got ${hooks.length}`);
  assert.equal(world.meta.drawbridges?.length, 4);
  assert.equal(world.meta.bridges?.length, 3);
  assert.equal(world.meta.sights?.filter((s) => s.k === 'police').length, 6);

  const list = stations(world);
  const marinas = list.filter((s) => s.marina);
  assert.ok(marinas.length >= 2 && marinas.length <= 3, `expected 2-3 marinas, got ${marinas.length}`);

  const planner = new Planner(world);
  const start = docks.find((p) => p.n === 'Battery Slip')!;
  const sb = findBerths(world, start.x, start.y, 450, 1)[0];
  assert.ok(sb, 'Battery Slip has a valid berth');
  for (const d of docks) {
    const b = findBerths(world, d.x, d.y, 450, 3);
    assert.ok(b.length >= 3, `${d.n}: expected >= 3 berths, got ${b.length}`);
    if (d === start) continue;
    const route = planner.plan(sb.x + sb.ox * sb.off, sb.y + sb.oy * sb.off, b[0].x + b[0].ox * b[0].off, b[0].y + b[0].oy * b[0].off);
    assert.ok(route && route.length >= 4, `no route from Battery Slip to ${d.n}`);
  }
});

test('Empire Harbor Artifact trail leads all exist and riddle unlocks the 4th code piece', () => {
  const hunt = new Hunt();
  const clue = hunt.here(world.meta.name);
  assert.ok(clue && clue.id === EMPIRE.id);
  const sim = makeSim(world, { seed: 3, density: 0 }, 'Battery Slip');
  sim.t = 1;

  for (const lead of clue.leads) {
    if ('dock' in lead.at) {
      const dockName = lead.at.dock;
      const p = world.meta.places.find((q) => q.n === dockName)!;
      assert.ok(p, `missing clue dock ${dockName}`);
      sim.startAtBerth(findBerths(world, p.x, p.y, 450, 1)[0]);
      hunt.step(sim);
      sim.t += 10;
      const ev = hunt.step(sim);
      assert.equal(ev?.type, 'note');
    } else {
      sim.moored = null;
      sim.boat.x = lead.at.x;
      sim.boat.y = lead.at.y;
      assert.ok(world.depth(lead.at.x, lead.at.y) > 2, 'water lead must be in navigable water');
      const ev = hunt.step(sim);
      assert.equal(ev?.type, 'note');
    }
  }
  assert.equal(hunt.answer(clue, 'wind'), false);
  assert.equal(hunt.answer(clue, 'the tide'), true);
  assert.equal(hunt.isSolved(clue), true);
});

test('every Empire Harbor drawbridge approach road anchors solidly into dry land (no floating bridges)', () => {
  const gates = world.gates;
  const nearGate = (x: number, y: number) =>
    gates.some((g) => Math.hypot(g.d.a[0] - x, g.d.a[1] - y) < 35 || Math.hypot(g.d.b[0] - x, g.d.b[1] - y) < 35);
  for (const r of world.meta.roads ?? []) {
    if (!r.h) continue;
    const x0 = r.p[0], y0 = r.p[1], x1 = r.p[r.p.length - 2], y1 = r.p[r.p.length - 1];
    assert.ok(
      world.depth(x0, y0) <= 0 || nearGate(x0, y0),
      `${r.n} start (${x0.toFixed(0)}, ${y0.toFixed(0)}) ends in open water (depth=${world.depth(x0, y0).toFixed(1)}m)`,
    );
    assert.ok(
      world.depth(x1, y1) <= 0 || nearGate(x1, y1),
      `${r.n} end (${x1.toFixed(0)}, ${y1.toFixed(0)}) ends in open water (depth=${world.depth(x1, y1).toFixed(1)}m)`,
    );
  }
});

test('autonomous trips across Empire Harbor (Upper Bay, East Reach, and Narrows) finish cleanly', () => {
  const sim = makeSim(world, { seed: 4, density: 0 }, 'Battery Slip');
  for (const to of ['Torch Island', 'Borough Landing']) {
    const leg = runLeg(sim, to, 1500);
    assert.ok(leg.ok, `failed leg to ${to}: ${leg.note} (${leg.end})`);
    assert.equal(leg.collisions, 0, `collisions on leg to ${to}: ${leg.note}`);
    assert.equal(leg.groundings, 0, `groundings on leg to ${to}: ${leg.note}`);
  }
});
