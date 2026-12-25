import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Rain } from '../src/render/rain.ts';
import { DockLife } from '../src/render/real/docklife.ts';
import { Post } from '../src/render/real/post.ts';
import { Splash } from '../src/render/real/splash.ts';
import { DAWN, DAY, NIGHT, SUNSET, themeAt } from '../src/render/theme.ts';
import { sunAt } from '../src/render/view.ts';
import { stations } from '../src/sim/stations.ts';
import { loadWorld } from './load.ts';

test('themeAt blends smoothly across Night -> Dawn -> Day -> Sunset -> Night', () => {
  assert.deepEqual(themeAt(2, -0.3), NIGHT);
  assert.deepEqual(themeAt(13, 0.7), DAY);

  const dawn = themeAt(6.2, 0.08);
  assert.equal(dawn.sky, DAWN.sky);
  assert.ok((dawn.night ?? 0) > 0.2 && (dawn.night ?? 0) < 0.6);

  const sunset = themeAt(18.5, 0.08);
  assert.equal(sunset.sky, SUNSET.sky);
  assert.notEqual(dawn.sky, sunset.sky);

  // Continuous monotonicity across sunrise hours
  let prev = 1;
  for (let h = 4.5; h <= 9.5; h += 0.25) {
    const t = themeAt(h, sunAt(h)[1]);
    const n = t.night ?? 0;
    assert.ok(n <= prev + 1e-6, `hour ${h} night ${n} > prev ${prev}`);
    prev = n;
  }
  assert.equal(prev, 0);
});

test('Post allocates single-channel RedFormat AO targets and depth-aware bilateral blur', () => {
  const post = new Post(2, 5, true) as unknown as {
    ao: THREE.WebGLRenderTarget;
    aoB: THREE.WebGLRenderTarget;
    soft: THREE.ShaderMaterial;
  };
  assert.equal(post.ao.texture.format, THREE.RedFormat);
  assert.equal(post.aoB.texture.format, THREE.RedFormat);
  assert.ok(post.soft.uniforms.d?.value, 'bilateral AO blur must sample depth buffer');
  assert.ok(post.soft.fragmentShader.includes('lin(vUv)'), 'bilateral AO blur must weight by depth');
});

test('Rain compensates for Reality View HDR exposure and Splash wraps flow smoothly', () => {
  const rain = new Rain();
  const cam = new THREE.Vector3(0, 5, 0);
  rain.update(0.1, cam, 0.8, 4, 2, 0.85, 0.55);
  const dayBright = (rain.mesh.material as THREE.ShaderMaterial).uniforms.uC.value.r;
  rain.update(0.1, cam, 0.8, 4, 2, 0.50, 1.75);
  const nightBright = (rain.mesh.material as THREE.ShaderMaterial).uniforms.uC.value.r;
  assert.ok(dayBright > nightBright * 2, `expected exposure-compensated night rain (${nightBright}) < day (${dayBright})`);
  assert.ok(nightBright < 0.35, `night rain should not blow out under 2.54x HDR exposure: ${nightBright}`);

  const splash = new Splash();
  for (let i = 0; i < 400; i++) splash.update(0.5, i * 0.5, 12, 0.35, 0.1);
  const flow = (splash.mesh.material as THREE.ShaderMaterial).uniforms.uFlow.value as THREE.Vector3;
  assert.ok(flow.x >= 0 && flow.x < 1 && flow.y >= 0 && flow.y < 1 && flow.z >= 0 && flow.z < 1);
});

test('DockLife syncs angler bobbers to waveHeight and keeps clear of station charging posts', () => {
  const w = loadWorld('foghorn');
  const dl = new DockLife(w);
  const docks = (dl as unknown as { docks: { x: number; y: number; anglers: { wx: number; wy: number; bobber: THREE.Mesh }[] }[] }).docks;
  assert.ok(docks.length > 0);

  const posts: [number, number][] = [];
  for (const st of stations(w)) {
    for (const b of st.berths) {
      posts.push([b.x - b.ox * 3.55 - Math.sin(b.h) * 1.2, b.y - b.oy * 3.55 - Math.cos(b.h) * 1.2]);
    }
  }
  const withAngler = docks.find((d) => d.anglers.length > 0);
  assert.ok(withAngler, 'expected at least one dock with an angler');
  for (const d of docks) {
    for (const a of d.anglers) {
      for (const [px, py] of posts) {
        assert.ok(Math.hypot(a.wx - px, a.wy - py) >= 2.5, 'angler must stay clear of charging posts');
      }
    }
  }

  const a0 = withAngler.anglers[0];
  dl.update(1.0, 0.016, withAngler.x, withAngler.y, 0, () => 0);
  const yFlat = a0.bobber.position.y;
  dl.update(1.0, 0.016, withAngler.x, withAngler.y, 0, () => 0.45);
  const yWave = a0.bobber.position.y;
  assert.ok(Math.abs(yWave - yFlat - 0.45) < 1e-4, `expected bobber to rise +0.45m with wave, got ${yWave - yFlat}`);
});
