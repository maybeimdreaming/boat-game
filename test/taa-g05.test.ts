// Unit tests for G-05a (TAA with Halton jitter & upscaling) and G-05b (MotionGuard anti-smear).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

import {
  BASE_FEEDBACK,
  CUT_ANGLE_DEG,
  CUT_DISTANCE_M,
  MotionGuard,
  cameraCutDetected,
  dynamicBlend,
  dynamicJitterScale,
} from '../src/render/real/motion.ts';
import {
  HALTON_23,
  TAA,
  TAA_FS,
  TAA_RENDER_SCALE,
  haltonJitter,
} from '../src/render/real/taa.ts';

function makeCamera(x = 0, y = 5, z = 10, lookX = 0, lookY = 0, lookZ = 0) {
  const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.8, 30_000);
  cam.position.set(x, y, z);
  cam.lookAt(lookX, lookY, lookZ);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  return cam;
}

function makeMockRenderer() {
  let target: THREE.WebGLRenderTarget | null = null;
  let renders = 0;
  let compiles = 0;
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
      target = t;
    },
    render: () => {
      renders++;
    },
    compile: () => {
      compiles++;
    },
  } as unknown as THREE.WebGLRenderer;
  return {
    renderer,
    get renders() {
      return renders;
    },
    get compiles() {
      return compiles;
    },
  };
}

test('G-05a: HALTON_23 is 8 distinct samples bounded in [-0.5, 0.5] with exact zero mean', () => {
  assert.equal(HALTON_23.length, 8);
  assert.ok(TAA_RENDER_SCALE > 0.5 && TAA_RENDER_SCALE < 1.0);

  let sumX = 0;
  let sumY = 0;
  const seen = new Set<string>();
  for (const [x, y] of HALTON_23) {
    assert.ok(x >= -0.5 && x <= 0.5, `x out of bounds: ${x}`);
    assert.ok(y >= -0.5 && y <= 0.5, `y out of bounds: ${y}`);
    sumX += x;
    sumY += y;
    const key = `${x.toFixed(6)},${y.toFixed(6)}`;
    assert.ok(!seen.has(key), `duplicate Halton sample ${key}`);
    seen.add(key);
  }
  assert.ok(Math.abs(sumX / HALTON_23.length) < 1e-12, `non-zero X mean: ${sumX}`);
  assert.ok(Math.abs(sumY / HALTON_23.length) < 1e-12, `non-zero Y mean: ${sumY}`);

  // haltonJitter maps subpixel offsets to NDC [-1/w, 1/w] x [-1/h, 1/h] and wraps cleanly
  const W = 1920;
  const H = 1080;
  let jSumX = 0;
  let jSumY = 0;
  for (let f = 0; f < 8; f++) {
    const [jx, jy] = haltonJitter(f, W, H);
    assert.ok(Math.abs(jx) <= 1 / W + 1e-15);
    assert.ok(Math.abs(jy) <= 1 / H + 1e-15);
    jSumX += jx;
    jSumY += jy;
  }
  assert.ok(Math.abs(jSumX) < 1e-14);
  assert.ok(Math.abs(jSumY) < 1e-14);
  assert.deepEqual(haltonJitter(8, W, H), haltonJitter(0, W, H));
  assert.deepEqual(haltonJitter(-1, W, H), haltonJitter(7, W, H));
});

test('G-05a: applyJitter and clearJitter are exact inverses and preserve setViewOffset', () => {
  const taa = new TAA(true);
  const cam = makeCamera();
  cam.setViewOffset(1920, 1080, 0, 30, 1920, 1080);
  const origProj = cam.projectionMatrix.clone();
  const origInv = cam.projectionMatrixInverse.clone();

  const [jx, jy] = haltonJitter(0, 1920, 1080);
  taa.applyJitter(cam, 1920, 1080);
  assert.equal(taa.isJittered, true);
  assert.ok(Math.abs(cam.projectionMatrix.elements[8] - (origProj.elements[8] + jx)) < 1e-12);
  assert.ok(Math.abs(cam.projectionMatrix.elements[9] - (origProj.elements[9] + jy)) < 1e-12);

  // Every other projection matrix element must stay identical
  for (let i = 0; i < 16; i++) {
    if (i === 8 || i === 9) continue;
    assert.equal(cam.projectionMatrix.elements[i], origProj.elements[i], `element[${i}] mutated`);
  }

  // Saved unjittered projection matches original exactly
  for (let i = 0; i < 16; i++) {
    assert.equal(taa.savedProjection.elements[i], origProj.elements[i]);
  }

  // Calling applyJitter twice without clearJitter does not double-jitter
  taa.applyJitter(cam, 1920, 1080);
  assert.ok(Math.abs(cam.projectionMatrix.elements[8] - (origProj.elements[8] + jx)) < 1e-12);

  // clearJitter restores both projectionMatrix and projectionMatrixInverse cleanly
  taa.clearJitter(cam);
  assert.equal(taa.isJittered, false);
  for (let i = 0; i < 16; i++) {
    assert.ok(Math.abs(cam.projectionMatrix.elements[i] - origProj.elements[i]) < 1e-12);
    assert.ok(Math.abs(cam.projectionMatrixInverse.elements[i] - origInv.elements[i]) < 1e-12);
  }
  taa.dispose();
});

test('G-05b: cameraCutDetected flags first frame, >6 m teleports, >25 deg turns, and bad inputs', () => {
  const p0 = new THREE.Vector3(0, 5, 0);
  const f0 = new THREE.Vector3(0, 0, -1);

  assert.equal(cameraCutDetected(null, p0, null, f0), true, 'first frame must reset');
  assert.equal(cameraCutDetected(p0, p0, null, f0), true, 'missing forward must reset');

  // Calm movement well inside thresholds
  const pCalm = new THREE.Vector3(0.4, 5.1, -0.3);
  const fCalm = new THREE.Vector3(Math.sin(0.1), 0, -Math.cos(0.1));
  assert.equal(cameraCutDetected(p0, pCalm, f0, fCalm), false);

  // Position jump just below and just above 6 m
  assert.equal(cameraCutDetected(p0, new THREE.Vector3(CUT_DISTANCE_M - 0.1, 5, 0), f0, f0), false);
  assert.equal(cameraCutDetected(p0, new THREE.Vector3(CUT_DISTANCE_M + 0.1, 5, 0), f0, f0), true);

  // Angle jump just below and just above 25 deg
  const rad24 = ((CUT_ANGLE_DEG - 1) * Math.PI) / 180;
  const rad26 = ((CUT_ANGLE_DEG + 1) * Math.PI) / 180;
  assert.equal(cameraCutDetected(p0, p0, f0, new THREE.Vector3(Math.sin(rad24), 0, -Math.cos(rad24))), false);
  assert.equal(cameraCutDetected(p0, p0, f0, new THREE.Vector3(Math.sin(rad26), 0, -Math.cos(rad26))), true);

  // Non-finite or zero vectors reset safely
  assert.equal(cameraCutDetected(p0, new THREE.Vector3(NaN, 0, 0), f0, f0), true);
  assert.equal(cameraCutDetected(p0, p0, f0, new THREE.Vector3(0, 0, 0)), true);
});

test('G-05b: dynamicBlend and MotionGuard tighten anti-smear under rain, spray, dive, and cuts', () => {
  const calm = dynamicBlend(0, false, 0);
  assert.equal(calm, BASE_FEEDBACK);

  const rainy = dynamicBlend(0, false, 0.9);
  const fast = dynamicBlend(1.5, false, 0);
  const overlay = dynamicBlend(0.2, true, 0);
  const stormFlight = dynamicBlend(2.5, true, 1.0);

  assert.ok(rainy < calm && rainy > 0, `rainy=${rainy}`);
  assert.ok(fast < calm && fast > 0, `fast=${fast}`);
  assert.ok(overlay < calm && overlay <= 0.45, `overlay=${overlay}`);
  assert.ok(stormFlight < overlay && stormFlight >= 0, `stormFlight=${stormFlight}`);
  assert.equal(dynamicBlend(Number.NaN, false, 0), 0);

  // MotionGuard frame progression
  const guard = new MotionGuard();
  const cam = makeCamera(0, 5, 10, 0, 2, 0);

  guard.update(cam, { dt: 1 / 60 });
  assert.equal(guard.isCut, true, 'first frame is a cut');
  assert.equal(guard.blendAlpha, 0);

  // Small forward move: smooth history tracking
  cam.position.set(0.1, 5, 9.8);
  cam.lookAt(0, 2, -0.2);
  guard.update(cam, { dt: 1 / 60 });
  assert.equal(guard.isCut, false);
  assert.ok(guard.blendAlpha > 0.5 && guard.blendAlpha <= BASE_FEEDBACK);

  // curViewProj * invViewProj == Identity
  const prod = new THREE.Matrix4().multiplyMatrices(guard.curViewProj, guard.invViewProj);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const want = r === c ? 1 : 0;
      assert.ok(Math.abs(prod.elements[c * 4 + r] - want) < 1e-4, `M*M^-1 mismatch at (${r},${c})`);
    }
  }

  // Heavy rain + spray + helm dive lowers feedback and tightens variance clipping gamma
  const calmAlpha = guard.blendAlpha;
  const calmGamma = guard.varianceGamma;
  guard.pulse(1.5);
  guard.update(cam, { dt: 1 / 60, rain: 0.9, spray: 0.8, dive: 0.35 });
  assert.equal(guard.isCut, false);
  assert.equal(guard.isMovingOverlay, true);
  assert.ok(guard.blendAlpha < calmAlpha * 0.6, `expected strong anti-smear, got ${guard.blendAlpha} vs ${calmAlpha}`);
  assert.ok(guard.varianceGamma < calmGamma, `expected tighter gamma, got ${guard.varianceGamma} vs ${calmGamma}`);

  // Teleport > 6 m forces history cut
  cam.position.set(25, 5, 9.8);
  guard.update(cam, { dt: 1 / 60 });
  assert.equal(guard.isCut, true);
  assert.equal(guard.blendAlpha, 0);

  guard.reset();
  assert.equal(guard.hasHistory, false);
  assert.equal(guard.isCut, true);
});

test('G-05a: TAA shader includes YCoCg variance clipping, depth reprojection, and required uniforms', () => {
  const taa = new TAA(true);
  const fs = taa.material.fragmentShader;
  assert.equal(fs, TAA_FS);

  // Depth reprojection & bounds check
  assert.match(fs, /uDepth/);
  assert.match(fs, /uBack \* here/);
  assert.match(fs, /prevUv/);
  assert.match(fs, /inBounds/);

  // 3x3 neighborhood YCoCg variance clipping & HDR stabilization
  assert.match(fs, /rgb2ycocg/);
  assert.match(fs, /ycocg2rgb/);
  assert.match(fs, /clipAABB/);
  assert.match(fs, /stdDev/);
  assert.match(fs, /uGamma/);
  assert.match(fs, /tonemap/);
  assert.match(fs, /sampleHistoryCatmullRom/);

  // Balanced delimiters check
  const openBrace = (fs.match(/\{/g) ?? []).length;
  const closeBrace = (fs.match(/\}/g) ?? []).length;
  const openParen = (fs.match(/\(/g) ?? []).length;
  const closeParen = (fs.match(/\)/g) ?? []).length;
  assert.equal(openBrace, closeBrace);
  assert.equal(openParen, closeParen);

  // Every shader uniform exists on the material
  assert.match(fs, /uJitterUv/);
  for (const name of [
    'uCur',
    'uHist',
    'uDepth',
    'uHasDepth',
    'uBack',
    'uTexel',
    'uHistTexel',
    'uJitterUv',
    'uFeedback',
    'uGamma',
    'uExposure',
    'uAboard',
    'uAboardBack',
    'uCraftHalf',
  ]) {
    assert.ok(name in taa.material.uniforms, `missing uniform ${name}`);
  }
  taa.dispose();
});

test('Anti-jitter: dynamicJitterScale, MotionGuard.jitterScale, uJitterUv sign, and zero-jitter cut/motion', () => {
  // Jitter follows how much of the past is kept: whole when calm, none when nothing hides it
  assert.equal(dynamicJitterScale(BASE_FEEDBACK), 1);
  assert.equal(dynamicJitterScale(BASE_FEEDBACK, true), 0, 'cut forces zero jitter');
  assert.equal(dynamicJitterScale(BASE_FEEDBACK, false, true), 0, 'dive forces zero jitter');
  assert.equal(dynamicJitterScale(Number.NaN), 0);
  assert.equal(dynamicJitterScale(0.2), 0);
  assert.ok(dynamicJitterScale(0.45) < dynamicJitterScale(0.6));

  // MotionGuard.jitterScale progression
  const guard = new MotionGuard();
  const cam = makeCamera(0, 5, 10, 0, 2, 0);
  assert.equal(guard.jitterScale, 0);

  // Frame 0 (cut): jitterScale must be 0
  guard.update(cam, { dt: 1 / 60 });
  assert.equal(guard.isCut, true);
  assert.equal(guard.jitterScale, 0);

  // Frame 1 (stationary): full Halton jitterScale = 1
  guard.update(cam, { dt: 1 / 60 });
  assert.equal(guard.isCut, false);
  assert.equal(guard.jitterScale, 1);

  // Active helm dive: jitterScale drops to 0
  guard.update(cam, { dt: 1 / 60, dive: 0.4 });
  assert.equal(guard.jitterScale, 0);

  // Settles back to calm after a cut
  guard.update(cam, { dt: 1 / 60, dive: 0, cut: true });
  assert.equal(guard.jitterScale, 0);
  guard.update(cam, { dt: 1 / 60, dive: 0 });
  assert.equal(guard.jitterScale, 1);

  // Exact unjitter sign verification via THREE.Vector3.project(cam)
  const taa = new TAA(true);
  const W = 1280;
  const H = 720;
  const testCam = makeCamera(0, 4, 12, 0, 1, 0);
  const worldPt = new THREE.Vector3(2.3, 1.7, -3.5);

  const unjitNdc = worldPt.clone().project(testCam);
  const unjitUvX = unjitNdc.x * 0.5 + 0.5;
  const unjitUvY = unjitNdc.y * 0.5 + 0.5;

  taa.applyJitter(testCam, W, H, 1);
  const jitNdc = worldPt.clone().project(testCam);
  const jitUvX = jitNdc.x * 0.5 + 0.5;
  const jitUvY = jitNdc.y * 0.5 + 0.5;

  // projectionMatrix.elements[8] += jx shifts x_ndc by -jx (uv.x by -jx/2 = -uJitterUv.x),
  // so the pixel at vUv shows what belongs at vUv + uJitterUv, which is where the shader reprojects from.
  assert.ok(Math.abs((unjitUvX - taa.jitterUv.x) - jitUvX) < 1e-12, `X sign mismatch: ${unjitUvX - taa.jitterUv.x} vs ${jitUvX}`);
  assert.ok(Math.abs((unjitUvY - taa.jitterUv.y) - jitUvY) < 1e-12, `Y sign mismatch: ${unjitUvY - taa.jitterUv.y} vs ${jitUvY}`);

  // clearJitter restores projectionMatrix while preserving jitterUv until resolve() consumes it
  const savedJitX = taa.jitterUv.x;
  const savedJitY = taa.jitterUv.y;
  taa.clearJitter(testCam);
  assert.equal(taa.jitterUv.x, savedJitX);
  assert.equal(taa.jitterUv.y, savedJitY);

  const mock = makeMockRenderer();
  const curTex = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  taa.resize(W, H);
  taa.applyJitter(testCam, W, H, 0.5);
  const [jx0, jy0] = haltonJitter(0, W, H);
  assert.ok(Math.abs(taa.jitterUv.x - jx0 * 0.25) < 1e-12);
  assert.ok(Math.abs(taa.jitterUv.y - jy0 * 0.25) < 1e-12);
  taa.clearJitter(testCam);
  taa.resolve(mock.renderer, testCam, curTex, null);
  const uJit = taa.material.uniforms.uJitterUv.value as THREE.Vector2;
  assert.ok(Math.abs(uJit.x - jx0 * 0.25) < 1e-12);
  assert.ok(Math.abs(uJit.y - jy0 * 0.25) < 1e-12);
  assert.equal(taa.jitterUv.x, 0, 'resolve resets curJitterUv after consuming it');
  assert.equal(taa.jitterUv.y, 0);

  // Zero jitterScale (e.g. cut or rapid orbit) applies zero projection shift and zero uJitterUv
  const origProj = testCam.projectionMatrix.clone();
  taa.applyJitter(testCam, W, H, 0);
  assert.equal(taa.isJittered, false);
  assert.equal(taa.jitterUv.x, 0);
  assert.equal(taa.jitterUv.y, 0);
  for (let i = 0; i < 16; i++) {
    assert.equal(testCam.projectionMatrix.elements[i], origProj.elements[i]);
  }
  taa.resolve(mock.renderer, testCam, curTex, null);
  assert.equal((taa.material.uniforms.uJitterUv.value as THREE.Vector2).x, 0);
  assert.equal((taa.material.uniforms.uJitterUv.value as THREE.Vector2).y, 0);

  taa.dispose();
  curTex.dispose();
});

test('G-05a/b: TAA lazy resize, upscaling, ping-pong resolve, reset, warm, and dispose lifecycle', () => {
  const taa = new TAA(true);
  const guard = new MotionGuard();
  const cam = makeCamera(0, 5, 10, 0, 2, 0);
  const mock = makeMockRenderer();
  const curTex = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  const depthTex = new THREE.DepthTexture(1632, 918, THREE.UnsignedIntType);

  // Lazy allocation: no targets before resize
  assert.equal(taa.historyTarget, null);
  assert.equal(taa.width, 0);

  // Resize with upscaling (85% internal -> 1080p history)
  taa.resize(1632, 918, 1920, 1080);
  assert.equal(taa.srcWidth, 1632);
  assert.equal(taa.srcHeight, 918);
  assert.equal(taa.width, 1920);
  assert.equal(taa.height, 1080);
  const hist = taa.historyTarget as THREE.WebGLRenderTarget | null;
  assert.ok(hist !== null);
  assert.equal(hist.texture.type, THREE.HalfFloatType);
  assert.equal(hist.texture.minFilter, THREE.LinearFilter);
  assert.equal(hist.texture.magFilter, THREE.LinearFilter);
  assert.equal(hist.depthBuffer, false);

  taa.warm(mock.renderer);
  assert.equal(mock.compiles, 1);

  // Frame 0: first frame must resolve with feedback = 0
  taa.applyJitter(cam, 1632, 918);
  guard.update(cam, { dt: 1 / 60, unjitteredProj: taa.savedProjection });
  const out0 = taa.resolve(mock.renderer, cam, curTex, depthTex, guard);
  assert.equal(taa.isJittered, false, 'resolve clears any residual jitter');
  assert.equal(taa.material.uniforms.uFeedback.value, 0);
  assert.equal(taa.material.uniforms.uHasDepth.value, 1);
  assert.equal(taa.frame, 1);
  assert.equal(mock.renders, 1);

  // Frame 1: steady camera resolves with positive feedback into the other ping-pong target
  cam.position.set(0.05, 5, 9.95);
  guard.update(cam, { dt: 1 / 60 });
  const out1 = taa.resolve(mock.renderer, cam, curTex, depthTex, guard);
  assert.notEqual(out1, out0, 'ping-pong must alternate output textures');
  assert.ok((taa.material.uniforms.uFeedback.value as number) >= 0.5);
  assert.equal(taa.frame, 2);

  // Reset forces next frame feedback to 0
  taa.reset();
  assert.equal(taa.frame, 0);
  guard.update(cam, { dt: 1 / 60 });
  taa.resolve(mock.renderer, cam, curTex, null, guard);
  assert.equal(taa.material.uniforms.uFeedback.value, 0);
  assert.equal(taa.material.uniforms.uHasDepth.value, 0);

  // Resize invalidates history and updates dimensions
  taa.resize(1280, 720);
  assert.equal(taa.width, 1280);
  assert.equal(taa.height, 720);
  assert.equal(taa.frame, 0);

  // Works cleanly without an explicit MotionGuard too
  taa.resolve(mock.renderer, cam, curTex, depthTex);
  assert.equal(taa.material.uniforms.uFeedback.value, 0);
  taa.resolve(mock.renderer, cam, curTex, depthTex);
  assert.equal(taa.material.uniforms.uFeedback.value, 0.5, 'the first frames count evenly');

  taa.dispose();
  assert.equal(taa.historyTarget, null);
  assert.equal(taa.width, 0);
  curTex.dispose();
  depthTex.dispose();
});

test('G-05a: clean no-op when !next() (default look)', () => {
  const taa = new TAA();
  assert.equal(taa.enabled, false);

  const cam = makeCamera();
  const before = cam.projectionMatrix.clone();
  const mock = makeMockRenderer();
  const curTex = new THREE.DataTexture(new Uint8Array(16), 2, 2);

  taa.resize(1920, 1080);
  assert.equal(taa.historyTarget, null);
  assert.equal(taa.width, 0);

  taa.warm(mock.renderer);
  assert.equal(mock.compiles, 0);

  taa.applyJitter(cam, 1920, 1080);
  assert.equal(taa.isJittered, false);
  for (let i = 0; i < 16; i++) {
    assert.equal(cam.projectionMatrix.elements[i], before.elements[i]);
  }
  taa.clearJitter(cam);

  const out = taa.resolve(mock.renderer, cam, curTex, null);
  assert.equal(out, curTex, 'disabled TAA returns currentColor untouched');
  assert.equal(mock.renders, 0);

  taa.dispose();
  curTex.dispose();
});

test('G-05c: every frame is read at pixel centres, never between them', () => {
  // Reading uCur at vUv - uJitterUv undid the jitter by blurring each frame, which smeared signs (found 2027-01-01).
  const reads = [...TAA_FS.matchAll(/texture2D\(uCur,\s*([^)]+)\)/g)].map((m) => m[1].trim());
  assert.deepEqual(reads, ['vUv', 'nbUv']);
  assert.match(TAA_FS, /nbUv = clamp\(vUv \+ vec2\(float\(x\), float\(y\)\) \* uTexel/);
  assert.match(TAA_FS, /if \(velMag < 0\.02\) \{ move = vec2\(0\.0\)/, 'a still picture must not be resampled');
});

test('G-05c: thin lettering keeps its contrast and does not tremble once frames are blended', () => {
  // A 1.5 pixel white stroke on black, drawn with 4 samples a pixel, through the real jitter, spread and feedback.
  const samples = 4, taa = new TAA(true), N = 24; taa.setSamples(samples);
  const draw = (shift: number) => Array.from({ length: N }, (_, i) => { let s = 0; for (let k = 0; k < samples; k++) { const x = i + (k + 0.5) / samples + shift; if (x > 10.2 && x < 11.7) s++; } return s / samples; });
  const settle = (from: number, n: number) => { let h = draw(0); for (let f = from; f < from + n; f++) { const a = Math.min(BASE_FEEDBACK, (f - from + 1) / (f - from + 2)), c = draw(HALTON_23[f % 8][0] * taa.spread); h = h.map((v, i) => v * a + c[i] * (1 - a)); } return h; };
  const truth = Array.from({ length: N }, (_, i) => Math.max(0, Math.min(i + 1, 11.7) - Math.max(i, 10.2)));
  const one = settle(0, 64), two = settle(0, 65);
  assert.ok(Math.max(...one) > 0.75, `stroke faded to ${Math.max(...one)}`);
  truth.forEach((v, i) => assert.ok(Math.abs(one[i] - v) < 0.13, `pixel ${i}: ${one[i]} for ${v}`));
  one.forEach((v, i) => assert.ok(Math.abs(two[i] - v) < 0.03, `pixel ${i} trembles`));
  taa.dispose();
});

test('G-05c: cruising and orbiting keep their smoothing, and the boat carries what is aboard', () => {
  const guard = new MotionGuard(), cam = makeCamera(0, 5, 10, 0, 2, 0), boat = new THREE.Object3D(), craft = () => { boat.updateMatrixWorld(); return { matrix: boat.matrixWorld, half: [2, 9, 7] as const }; };
  guard.update(cam, { craft: craft() });
  assert.equal(guard.craftHalf.x, 0, 'nothing to go by on the first frame');
  // 25 knots at 60 pictures a second, with the camera going along and spray flying
  const mark = new THREE.Vector3(1, 2, -3), was = mark.clone().applyMatrix4(boat.matrixWorld);
  boat.position.z -= 0.214; boat.rotation.x = 0.01; cam.position.z -= 0.214;
  guard.update(cam, { spray: 1, craft: craft() });
  assert.ok(guard.blendAlpha > 0.5, `smoothing was switched off at speed: ${guard.blendAlpha}`);
  assert.equal(guard.craftHalf.z, 7);
  const now = mark.clone().applyMatrix4(boat.matrixWorld);
  assert.ok(now.clone().applyMatrix4(guard.craftBack).distanceTo(was) < 1e-6, 'a point aboard goes back to where it was');
  assert.ok(now.clone().applyMatrix4(guard.toCraft).distanceTo(mark) < 1e-6);
  guard.update(cam, { craft: craft(), cut: true });
  assert.equal(guard.craftHalf.x, 0);
});

test('G-05c: without depths the past is used only while the camera stays where it is', () => {
  const guard = new MotionGuard(), cam = makeCamera(0, 5, 10, 0, 2, 0);
  guard.update(cam, { blind: true }); guard.update(cam, { blind: true });
  assert.equal(guard.blendAlpha, BASE_FEEDBACK);
  cam.position.x += 0.01; guard.update(cam, { blind: true });
  assert.ok(guard.blendAlpha < 0.1 && guard.jitterScale === 0, `signs smear on Balanced: ${guard.blendAlpha}`);
  cam.position.x += 0.01; guard.update(cam);
  assert.ok(guard.blendAlpha > 0.85, 'with depths it goes on');
});
