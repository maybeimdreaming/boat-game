// Unit tests for Water AAA track (W-04a surf, W-04b wet sand, W-04c harbor water, W-04d rain on water, W-04e regional palettes).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { World } from '../src/sim/world.ts';
import { PLACES } from '../src/places.ts';
import { Ocean, WATER_PALETTES, waterPaletteFor } from '../src/render/real/ocean.ts';
import { Ripples } from '../src/render/real/ripples.ts';
import { Rain } from '../src/render/rain.ts';
import { CoastalSurf, surfZoneMetrics } from '../src/render/real/surf.ts';
import { updateWetSand, uWetSand, wetSandDryFactor } from '../src/render/real/wetsand.ts';
import { earth } from '../src/render/real/earth.ts';

function mockWorld(id = 'foghorn'): World {
  return {
    w: 8,
    h: 8,
    z: new Int16Array(64),
    clear: new Uint8Array(64),
    meta: { id },
    open: new Uint8Array([255]),
    halfX: 40,
    halfY: 40,
  } as unknown as World;
}

test('W-04e: every map has a valid regional water palette and distinct optical clarity', () => {
  for (const p of PLACES) {
    assert.ok(p.water && p.water in WATER_PALETTES, `place ${p.id} must declare a known water tag`);
  }
  const foghorn = waterPaletteFor('foghorn');
  const flamingo = waterPaletteFor('flamingo');
  const leaks = waterPaletteFor('great-leaks');
  const empire = waterPaletteFor('empire-harbor');

  assert.equal(foghorn.id, 'pacific');
  assert.equal(flamingo.id, 'tropical');
  assert.equal(leaks.id, 'freshwater');
  assert.equal(empire.id, 'estuary');

  // Tropical sandbars are the clearest; estuary harbor channels are the most turbid.
  assert.ok(flamingo.bedLimit > leaks.bedLimit && leaks.bedLimit > foghorn.bedLimit && foghorn.bedLimit > empire.bedLimit);
  assert.ok(flamingo.absorb[1] < foghorn.absorb[1] && foghorn.absorb[1] < empire.absorb[1]);

  // Ocean only binds regional palette uniforms behind ?look=next.
  const base = new Ocean(mockWorld('flamingo'), { full: false, rings: 12, seg: 16, reflect: 0, next: false });
  const upgraded = new Ocean(mockWorld('flamingo'), { full: false, rings: 12, seg: 16, reflect: 0, next: true });
  const baseMat = base.mesh.material as THREE.ShaderMaterial;
  const upMat = upgraded.mesh.material as THREE.ShaderMaterial;
  assert.equal(baseMat.uniforms.uWShallow, undefined);
  assert.equal(upgraded.palette.id, 'tropical');
  assert.ok(upMat.uniforms.uWShallow && upMat.uniforms.uWBed && upMat.uniforms.uWHarbor);
  assert.equal(upMat.uniforms.uWBed.value, flamingo.bedLimit);
});

test('W-04c & W-04d: Ocean harbor calming and rain crown micro-splashes are strictly gated by NEXT', () => {
  const w = mockWorld('empire-harbor');
  const oldSea = new Ocean(w, { full: true, rings: 12, seg: 16, reflect: 0, next: false });
  const newSea = new Ocean(w, { full: true, rings: 12, seg: 16, reflect: 0, next: true });
  const oldMat = oldSea.mesh.material as THREE.ShaderMaterial;
  const newMat = newSea.mesh.material as THREE.ShaderMaterial;

  assert.equal(oldMat.defines.NEXT, undefined);
  assert.equal(newMat.defines.NEXT, 1);
  assert.ok(newMat.vertexShader.includes('vShel = sh0'));
  assert.ok(newMat.fragmentShader.includes('float harbor = smoothstep(0.36, 0.10, vShel)'));
  assert.ok(newMat.fragmentShader.includes('rainCrown'));
  assert.ok(newMat.fragmentShader.includes('uWHarbor'));
  // Ensure Ocean mesh children invariant (only spindrift when NEXT) is preserved.
  assert.equal(oldSea.mesh.children.length, 0);
  assert.equal(newSea.mesh.children.length, 1);
});

test('W-04d: Ripples raindrop rings and Rain surface splash crowns are strictly gated', () => {
  const ripOld = new Ripples(64, 36, 4, false);
  const ripNew = new Ripples(64, 36, 4, true);
  const matOld = (ripOld as unknown as { mat: THREE.ShaderMaterial }).mat;
  const matNew = (ripNew as unknown as { mat: THREE.ShaderMaterial }).mat;
  assert.equal(matOld.uniforms.uRain, undefined);
  assert.ok(!matOld.fragmentShader.includes('rainRings'));
  assert.ok(matNew.uniforms.uRain && matNew.uniforms.uT);
  assert.ok(matNew.fragmentShader.includes('rainRings'));

  const rainOld = new Rain(false, false);
  const rainNew = new Rain(false, true);
  assert.equal(rainOld.mesh.children.length, 0);
  assert.equal(rainNew.mesh.children.length, 1);
  const splashes = rainNew.mesh.children[0] as THREE.Points;
  const spMat = splashes.material as THREE.ShaderMaterial;

  // Dry weather hides both streaks and surface splashes
  rainNew.update(0.016, new THREE.Vector3(10, 4, -20), 0, 1, 0, 0.7, 1, 0.35);
  assert.equal(rainNew.mesh.visible, false);
  assert.equal(splashes.visible, false);

  // Active rain near sea surface shows splashes at current seaY
  rainNew.update(0.016, new THREE.Vector3(10, 4, -20), 0.75, 2, 1, 0.7, 1, 0.42);
  assert.equal(rainNew.mesh.visible, true);
  assert.equal(splashes.visible, true);
  assert.equal(spMat.uniforms.uSeaY.value, 0.42);
  assert.ok(spMat.uniforms.uRain.value >= 0.75 && spMat.uniforms.uRain.value <= 1.0);

  // High camera hides surface micro-splashes cleanly
  rainNew.update(0.016, new THREE.Vector3(10, 40, -20), 0.75, 2, 1, 0.7, 1, 0.42);
  assert.equal(splashes.visible, false);
});

test('W-04a: surfZoneMetrics and CoastalSurf place breaking rollers and swash cleanly without extra textures', () => {
  // Gentle exposed sandy beach: strong breaker at 1.2 m depth, strong swash at waterline
  const midBreaker = surfZoneMetrics(1.2, 0.03, 0.9);
  const atWaterline = surfZoneMetrics(0.0, 0.03, 0.9);
  const steepCliff = surfZoneMetrics(1.0, 0.35, 0.9);
  const calmHarbor = surfZoneMetrics(1.2, 0.03, 0.1);
  const deepSea = surfZoneMetrics(12.0, 0.01, 1.0);

  assert.ok(midBreaker.breaker > 0.75, `expected strong breaker on gentle exposed shoal, got ${midBreaker.breaker}`);
  assert.ok(atWaterline.swash > 0.75, `expected strong swash at sandy waterline, got ${atWaterline.swash}`);
  assert.equal(steepCliff.active, 0, 'steep cliffs should not get sandy surf sheets');
  assert.equal(calmHarbor.breaker, 0, 'sheltered harbor basins should not have breaking rollers');
  assert.equal(deepSea.active, 0, 'deep water should have no coastal surf');

  const sea = new Ocean(mockWorld('flamingo'), { full: false, rings: 12, seg: 16, reflect: 0, next: true });
  const surf = new CoastalSurf(sea, false);
  const mat = surf.mesh.material as THREE.ShaderMaterial;
  // Reuses Ocean's depthTex and foamTex directly (zero duplicate GPU textures)
  assert.equal(mat.uniforms.uZ.value, sea.depthTex);
  assert.equal(mat.uniforms.uFoamT.value, (sea.mesh.material as THREE.ShaderMaterial).uniforms.uFoamT.value);
  assert.equal(surf.mesh.renderOrder, 51);

  // Snaps cleanly to grid increments around camera
  surf.update(123.4, -56.7, 14.5);
  assert.equal(surf.mesh.position.x, mat.uniforms.uO.value.x);
  assert.equal(surf.mesh.position.z, -mat.uniforms.uO.value.y);
  assert.equal(mat.uniforms.uSurfT.value, 14.5);

  surf.dispose();
});

test('W-04b: wetSandDryFactor soaks rapidly, dries gradually, and earth() gates wet sand behind fresh', () => {
  updateWetSand(25.5, 1.2);
  assert.equal(uWetSand.uSwashT.value, 25.5);
  assert.equal(uWetSand.uSwashSea.value, 1.2);

  // At peak run-up (phase = pi/2), low sand is fully soaked and foam peaks right at swashEdge
  const peak = wetSandDryFactor(0.20, 0.65, Math.PI / 2);
  assert.equal(peak.wet, 1);
  const atLip = wetSandDryFactor(peak.swashEdge, 0.65, Math.PI / 2);
  assert.ok(atLip.foam > 0.85, `expected foam rim at swash lip, got ${atLip.foam}`);

  // When wave recedes (phase = 3*pi/2), sand at 0.35 m stays damp (slow dry) while dry sand above reach stays 0
  const receding = wetSandDryFactor(0.35, 0.65, (3 * Math.PI) / 2);
  const dryHigh = wetSandDryFactor(1.4, 0.65, (3 * Math.PI) / 2);
  assert.ok(receding.wet > 0.25 && receding.wet < 1, `expected lingering damp wet sand, got ${receding.wet}`);
  assert.equal(dryHigh.wet, 0);

  const makeMockShader = () => ({
    vertexShader: '',
    fragmentShader:
      'varying vec3 vWp;\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <lights_physical_fragment>\n#include <emissivemap_fragment>',
    uniforms: {} as Record<string, THREE.IUniform>,
  });

  const sOld = makeMockShader();
  earth(sOld, false, '', false);
  assert.equal(sOld.uniforms.uSwashT, undefined);
  assert.ok(!sOld.fragmentShader.includes('wsSand'));

  const sNew = makeMockShader();
  earth(sNew, false, '', true);
  assert.ok(sNew.uniforms.uSwashT && sNew.uniforms.uSwashSea);
  assert.ok(sNew.fragmentShader.includes('wsSand') && sNew.fragmentShader.includes('wsFoam'));
});
