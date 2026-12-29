import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BOATS } from '../src/sim/boats.ts';
import { marinaPilings, stations } from '../src/sim/stations.ts';
import {
  FLEET_BOB_DIST,
  MARINA_CLEAR_HEADROOM,
  MARINA_CULL_DIST,
  MarinaStructures,
} from '../src/render/real/marina3d.ts';
import { LEVELS, drawing } from '../src/render/level.ts';
import { loadWorld, makeSim } from './load.ts';

test('MarinaStructures builds a covered garage canopy for every full-service marina on Foghorn Bay and zero for local piers', () => {
  const world = loadWorld('foghorn');
  const allStations = stations(world);
  const fullMarinas = allStations.filter((s) => s.marina);
  const localPiers = allStations.filter((s) => !s.marina);

  assert.ok(fullMarinas.length >= 2, 'expected full-service marinas on Foghorn Bay');
  assert.ok(localPiers.length > 0, 'expected non-marina local piers on Foghorn Bay');

  const ms = new MarinaStructures(world, 'yacht', 'real');
  assert.equal(ms.marinas.length, fullMarinas.length);

  const builtNames = new Set(ms.marinas.map((m) => m.station.name));
  for (const s of fullMarinas) {
    assert.ok(builtNames.has(s.name), `missing covered garage for full-service marina ${s.name}`);
  }
  for (const s of localPiers) {
    assert.ok(!builtNames.has(s.name), `local pier ${s.name} should not have a full-service marina garage`);
  }

  ms.dispose();
});

test('a marina is at most 4 draws on Balanced, on Light and in the old look, and on Full one for each of its materials', (t) => {
  const was = drawing.level; t.after(() => { drawing.level = was; Reflect.deleteProperty(globalThis, 'location'); });
  const world = loadWorld('foghorn');
  for (const search of ['', '?look=old']) for (const level of LEVELS) {
    drawing.level = level; Object.assign(globalThis, { location: { search } });
    const ms = new MarinaStructures(world, 'yacht', 'real'), most = level === 'full' && !search ? 9 : 4;
    for (const m of ms.marinas) {
      let canopyMeshes = 0;
      m.canopyGroup.traverse((o) => { if (o instanceof THREE.Mesh) canopyMeshes++; });
      assert.ok(canopyMeshes >= 2 && canopyMeshes <= most, `${level}${search}: expected <= ${most} canopy meshes per marina, got ${canopyMeshes}`);
    }
    ms.dispose();
  }
});

test('Marina garage canopies have >= 6.5 m clear headroom so all 4 boats fit cleanly underneath without clipping', () => {
  const world = loadWorld('foghorn');
  const ms = new MarinaStructures(world, 'yacht', 'real');
  const maxAirDraft = Math.max(...BOATS.map((b) => b.airDraft));
  assert.ok(MARINA_CLEAR_HEADROOM >= 6.5 && MARINA_CLEAR_HEADROOM > maxAirDraft + 1.5);

  for (const m of ms.marinas) {
    assert.ok(m.headroom >= 6.5, `${m.station.name} headroom ${m.headroom} < 6.5 m`);
    assert.ok(m.headroom > maxAirDraft + 1.5, `${m.station.name} headroom must comfortably clear max air draft ${maxAirDraft} m`);

    // Scan actual local canopy geometry vertices inside the slip corridor (between pier face and outer dolphins)
    let minOverheadY = Infinity;
    let obstructionCount = 0;
    const xSlipMin = m.outSign > 0 ? -2.4 : -8.2;
    const xSlipMax = m.outSign > 0 ? 8.2 : 2.4;

    m.canopyGroup.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const pos = o.geometry.attributes.position as THREE.BufferAttribute | undefined;
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        if (vx >= xSlipMin && vx <= xSlipMax && Math.abs(vz) <= 7.2) {
          if (vy > 0.2 && vy < 6.5) obstructionCount++;
          if (vy >= 6.5 && vy < minOverheadY) minOverheadY = vy;
        }
      }
    });

    assert.equal(obstructionCount, 0, `${m.station.name} slip interior/approach corridor must be unobstructed`);
    assert.ok(minOverheadY >= 6.5 && Number.isFinite(minOverheadY), `${m.station.name} overhead mesh min Y=${minOverheadY}`);
  }

  ms.dispose();
});

test('Exactly the 3 non-active fleet boats are visible at each marina and swap live on setActiveBoat()', () => {
  const world = loadWorld('foghorn');
  for (const style of ['real', 'simple'] as const) {
    const ms = new MarinaStructures(world, 'yacht', style);

    const expectVisible = (active: string, expected: string[]) => {
      assert.equal(ms.activeBoatId, active);
      for (const m of ms.marinas) {
        const vis = ms.visibleBoatsAt(m.station.name).sort();
        assert.deepEqual(vis, [...expected].sort(), `[${style}] ${m.station.name} visible boats for active=${active}`);
        assert.equal(m.boats.get(active as never)?.group.visible, false);

        // Verify no visible fleet boat overlaps the primary covered berth b0 or another fleet boat
        const visibleEntries = [...m.boats.values()].filter((b) => b.group.visible);
        for (let i = 0; i < visibleEntries.length; i++) {
          const a = visibleEntries[i];
          assert.ok(Math.hypot(a.x - m.berth.x, a.y - m.berth.y) >= 14, 'fleet boat must not overlap covered berth b0');
          for (let j = i + 1; j < visibleEntries.length; j++) {
            const b = visibleEntries[j];
            assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 12, 'fleet boats must not overlap each other');
          }
        }
      }
    };

    expectVisible('yacht', ['runabout', 'catamaran', 'launch']);

    ms.setActiveBoat('runabout');
    expectVisible('runabout', ['yacht', 'catamaran', 'launch']);

    ms.setActiveBoat('catamaran');
    expectVisible('catamaran', ['runabout', 'yacht', 'launch']);

    ms.setActiveBoat('launch');
    expectVisible('launch', ['runabout', 'catamaran', 'yacht']);

    ms.dispose();
  }
});

test('MarinaStructures culls beyond 1800 m, animates bobbing within 600 m, and disposes cleanly', () => {
  const world = loadWorld('foghorn');
  const ms = new MarinaStructures(world, 'yacht', 'real');
  const m0 = ms.marinas[0];
  assert.ok(m0);

  // Far away (> 1800 m): hidden
  ms.update(1.0, m0.berth.x + MARINA_CULL_DIST + 500, m0.berth.y, 1.0, 0.2);
  assert.equal(m0.group.visible, false);

  // Mid-range (between 600 m and 1800 m): visible, no bobbing step needed
  ms.update(2.0, m0.berth.x + FLEET_BOB_DIST + 200, m0.berth.y, 1.2, 0.8);
  assert.equal(m0.group.visible, true);
  assert.equal(ms.group.visible, true);

  // Close range (<= 600 m): visible and gently bobbing/rolling with waveHeight
  const boat0 = [...m0.boats.values()].find((b) => b.group.visible)!;
  ms.update(1.5, m0.berth.x, m0.berth.y, 1.4, 0.9);
  const y1 = boat0.group.position.y;
  const rz1 = boat0.group.rotation.z;
  ms.update(3.2, m0.berth.x, m0.berth.y, 1.4, 0.9);
  const y2 = boat0.group.position.y;
  const rz2 = boat0.group.rotation.z;
  assert.ok(Math.abs(y2 - y1) > 1e-4 || Math.abs(rz2 - rz1) > 1e-4, 'expected docked fleet boat to bob/roll in waves');

  // Dispose cleans up cleanly and is safe to call twice
  ms.dispose();
  assert.equal(ms.marinas.length, 0);
  assert.equal(ms.group.children.length, 0);
  ms.dispose();
});

test('MarinaStructures generates canvas MARINA sign textures when document is available and handles all 3 maps', () => {
  const prevDoc = globalThis.document;
  let fillTextCalls: string[] = [];
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'center',
    textBaseline: 'middle',
    font: '',
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    fillText(txt: string) { fillTextCalls.push(txt); },
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }),
  };

  try {
    for (const mapId of ['foghorn', 'flamingo', 'great-leaks'] as const) {
      fillTextCalls = [];
      const w = loadWorld(mapId);
      const expectedMarinas = stations(w).filter((s) => s.marina).length;
      const ms = new MarinaStructures(w, 'yacht', 'real');
      assert.equal(ms.marinas.length, expectedMarinas, `${mapId} marina count`);
      assert.ok(fillTextCalls.includes('MARINA'), `${mapId} sign board should render MARINA title`);
      for (const m of ms.marinas) {
        assert.equal(ms.visibleBoatsAt(m.station.name).length, 3, `${mapId} ${m.station.name} should show 3 non-active fleet boats`);
      }
      ms.dispose();
    }
  } finally {
    (globalThis as unknown as { document: unknown }).document = prevDoc;
  }
});

test('Full-Service Marina outer dolphin pilings have solid collision without blocking moored boats in the slip', () => {
  const world = loadWorld('foghorn');
  const pilings = marinaPilings(world);
  const marinas = stations(world).filter((s) => s.marina);
  assert.equal(pilings.length, marinas.length * 2, 'each marina canopy should register 2 outer water-side dolphin pilings');

  const sim = makeSim(world, { seed: 3, density: 0, boat: 'catamaran' });
  const m0 = marinas[0];
  const p0 = pilings[0];

  // Moored inside the covered slip at berth center has zero collisions.
  sim.startAtBerth(m0.berths[0]);
  sim.step();
  assert.equal(sim.stats.collisions, 0, 'widest boat (Twinfin 44) must fit inside covered marina slip with 0 collisions');

  // Driving straight into the outer marina dolphin piling registers a solid collision and bounces off.
  sim.castOff();
  const dirX = Math.sin(m0.berths[0].h), dirY = Math.cos(m0.berths[0].h);
  sim.boat.x = p0.x - dirX * 9.5;
  sim.boat.y = p0.y - dirY * 9.5;
  sim.boat.h = m0.berths[0].h;
  sim.boat.vx = dirX * 4.5;
  sim.boat.vy = dirY * 4.5;
  sim.manual.throttle = 0.6;
  for (let i = 0; i < 60; i++) sim.step();

  assert.ok(sim.stats.collisions >= 1, 'driving into a marina canopy piling must trigger a solid collision');
  assert.ok(
    sim.events.some((e) => e.type === 'collision' && e.msg.includes('marina piling')),
    'collision event should identify the marina piling',
  );
});
