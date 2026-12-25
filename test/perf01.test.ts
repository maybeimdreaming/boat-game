import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { pmremPolicy } from '../src/render/real/atmosphere.ts';
import { Clouds, cloudTilesPerFrame } from '../src/render/real/clouds.ts';
import { DOCK_CULL_DIST, DockLife } from '../src/render/real/docklife.ts';
import { Post } from '../src/render/real/post.ts';
import { DESKTOP_SHARPNESS_FLOOR, MOBILE_SHARPNESS_FLOOR } from '../src/render/real/real.ts';
import { Terrain, terrainCapacities } from '../src/render/terrain.ts';
import { Sharpness } from '../src/render/view.ts';
import { Sim } from '../src/sim/sim.ts';
import { ChartMap } from '../src/ui/map.ts';
import { StartScreen, startRendererOptions } from '../src/ui/start.ts';
import { loadWorld } from './load.ts';

test('mobile Sharpness floor is lowered to 0.85 while desktop floor stays 0.75', () => {
  assert.equal(MOBILE_SHARPNESS_FLOOR, 0.85);
  assert.equal(DESKTOP_SHARPNESS_FLOOR, 0.75);

  const mobile = new Sharpness(2, 1.6, MOBILE_SHARPNESS_FLOOR);
  for (let i = 0; i < 2000; i++) mobile.tick(0.012 + 0.012 * mobile.scale * mobile.scale);
  assert.ok(mobile.scale < 1.0 && mobile.scale >= 0.85, `expected mobile floor clamp around 0.85, got ${mobile.scale}`);
});

test('PMREM policy throttles sky environment rebuilds during high simulation rates (> 2x)', () => {
  const normal = pmremPolicy(1);
  const double = pmremPolicy(2);
  const fast5 = pmremPolicy(5);
  const fast10 = pmremPolicy(10);
  const fast20 = pmremPolicy(20);

  assert.deepEqual(normal, double);
  assert.equal(normal.minMs, 140);
  assert.ok(fast5.minMs >= 1000 && fast5.hourDelta > normal.hourDelta * 2);
  assert.ok(fast10.minMs >= 1500 && fast10.hourDelta > fast5.hourDelta);
  assert.ok(fast20.minMs >= 2200 && fast20.hourDelta > fast10.hourDelta);
  assert.ok(fast20.murkDelta > normal.murkDelta);
});

test('Clouds spreads updates across frames at 10x/20x speed and after jumps instead of stalling on 32 tiles', () => {
  assert.equal(cloudTilesPerFrame(true, false, false, 1, false), 32);
  assert.equal(cloudTilesPerFrame(false, true, false, 1, false), 1);
  assert.ok(cloudTilesPerFrame(false, true, true, 20, true) <= 2);
  assert.ok(cloudTilesPerFrame(true, true, true, 20, false) <= 4);

  let renders = 0;
  let curTarget: THREE.WebGLRenderTarget | null = null;
  const mockRenderer = {
    getRenderTarget: () => curTarget,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { curTarget = t; },
    render: () => { renders++; },
  } as unknown as THREE.WebGLRenderer;

  const uniforms: Record<string, THREE.IUniform> = {
    uNoise: { value: null },
    uT: { value: 0 },
    uMurk: { value: 0 },
    uKey: { value: new THREE.Vector3(0, 1, 0) },
    uSkyA: { value: null },
    uSkyB: { value: null },
    uSkyK: { value: 0 },
  };
  const clouds = new Clouds(mockRenderer, uniforms, true);

  // Initial build (fresh = true, ready = false): renders full 32-tile sky once.
  renders = 0;
  clouds.update(mockRenderer, 0, 0, true, 1);
  assert.equal(renders, 32);
  assert.ok(uniforms.uSkyA.value && uniforms.uSkyB.value);

  // Mid-play 20x jump (5 km displacement + large sun swing): must never spike to 32 tiles in one frame.
  renders = 0;
  (uniforms.uKey.value as THREE.Vector3).set(0.95, 0.31, 0).normalize();
  clouds.update(mockRenderer, 5000, 5000, true, 20);
  assert.equal(renders, 2, `mobile cloud jump should march 2 tiles/frame, got ${renders}`);

  // Completing the remaining 30 tiles takes 15 frames at 2 tiles/frame and swaps smoothly.
  for (let i = 0; i < 15; i++) {
    renders = 0;
    clouds.update(mockRenderer, 5000 + i * 250, 5000, false, 20);
    assert.ok(renders <= 2, `frame ${i} rendered ${renders} tiles`);
  }
  assert.equal(uniforms.uSkyK.value, 0, 'expected cycle wrap after 16 total frames');
});

test('Great Leaks Terrain pre-sizes LOD2/LOD3 capacities with zero mid-cruise reallocations', () => {
  const caps = terrainCapacities(3138, 640, 640);
  assert.ok(caps[2] >= 256 && caps[2] <= 288, `unexpected LOD2 cap ${caps[2]}`);
  assert.ok(caps[3] >= 1024 && caps[3] <= 1280, `unexpected LOD3 cap ${caps[3]}`);

  const w = loadWorld('great-leaks');
  const terrain = new Terrain(w);
  const levels = (terrain as unknown as { levels: { cap: number; used: number }[] }).levels;
  const initCaps = levels.map((l) => l.cap);

  // Sweep across several far-apart regions of the 51 km map at full 15 km view distance.
  for (const [x, y] of [[0, 0], [-14000, -12000], [14000, 12000], [-10000, 14000]]) {
    terrain.update(x, y, 2000, 15_000);
  }
  for (let l = 0; l < 4; l++) {
    assert.equal(levels[l].cap, initCaps[l], `LOD${l} reallocated from ${initCaps[l]} to ${levels[l].cap}`);
    assert.ok(levels[l].used <= levels[l].cap);
  }
});

test('DockLife lazily builds on approach, batches to <= 3 draw calls per dock, and skips culled docks', () => {
  const w = loadWorld('foghorn');
  const dl = new DockLife(w);
  const docks = (dl as unknown as {
    docks: {
      x: number;
      y: number;
      r: number;
      built: boolean;
      group: THREE.Group;
      batch: THREE.BatchedMesh | null;
      strollers: { s: number; phase: number }[];
      anglers: { wx: number; wy: number; bobber: { position: THREE.Vector3 } }[];
    }[];
  }).docks;

  assert.ok(docks.length > 0);
  // 1. Lazy: 0 docks built before approaching any dock.
  assert.equal(docks.filter((d) => d.built).length, 0);
  for (const d of docks) assert.equal(d.group.children.length, 0);

  // 2. Updating far away builds nothing and keeps the whole DockLife group hidden.
  dl.update(1.0, 0.05, 1e6, 1e6, 0);
  assert.equal(docks.filter((d) => d.built).length, 0);
  assert.equal(dl.group.visible, false);

  // 3. Approaching a rich dock builds only nearby dock(s) into <= 3 draw calls (static + BatchedMesh + halos).
  const rich = docks.find((d) => d.strollers.length > 0 && d.anglers.length > 0) ?? docks[0];
  dl.update(1.0, 0.05, rich.x, rich.y, 0.8, () => 0.1);
  assert.equal(rich.built, true);
  assert.equal(rich.group.visible, true);
  assert.ok(rich.batch instanceof THREE.BatchedMesh, 'expected animated dock NPCs/rods in a single BatchedMesh');

  let drawCalls = 0;
  rich.group.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points) drawCalls++;
  });
  assert.ok(drawCalls <= 3, `expected <= 3 draw calls per dock (down from ~43), got ${drawCalls}`);
  assert.ok(docks.some((d) => !d.built), 'distant docks should remain unbuilt');

  // 4. Distance-culled docks skip animation updates completely.
  const farX = rich.x + rich.r + DOCK_CULL_DIST + 200;
  const st0 = rich.strollers[0];
  const sBefore = st0?.s ?? 0;
  const phaseBefore = st0?.phase ?? 0;
  dl.update(2.0, 0.5, farX, rich.y, 0.8, () => 0.5);
  assert.equal(rich.group.visible, false);
  if (st0) {
    assert.equal(st0.s, sBefore, 'culled dock stroller must not advance');
    assert.equal(st0.phase, phaseBefore, 'culled dock stroller phase must not advance');
  }
});

test('StartScreen disables mobile AA, supports pause/resume, and calls dispose + forceContextLoss cleanly', () => {
  assert.equal(startRendererOptions(true).antialias, false);
  assert.equal(startRendererOptions(false).antialias, true);

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;

  const listeners = new Map<string, Set<(...a: unknown[]) => void>>();
  const makeEl = () => ({
    type: '',
    className: '',
    dataset: {} as Record<string, string>,
    hidden: false,
    textContent: '',
    width: 640,
    height: 480,
    clientWidth: 640,
    clientHeight: 480,
    style: { setProperty() {} },
    classList: { toggle() {} },
    setAttribute() {},
    replaceChildren() {},
    append() {},
    focus() {},
    addEventListener(k: string, fn: (...a: unknown[]) => void) {
      let s = listeners.get(k);
      if (!s) listeners.set(k, (s = new Set()));
      s.add(fn);
    },
    removeEventListener(k: string, fn: (...a: unknown[]) => void) {
      listeners.get(k)?.delete(fn);
    },
  });

  let nextRafId = 1;
  const activeRafs = new Set<number>();
  (globalThis as unknown as { document: unknown }).document = { createElement: () => makeEl() };
  (globalThis as unknown as { window: unknown }).window = { devicePixelRatio: 2, innerWidth: 640, innerHeight: 480 };
  (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = () => {
    const id = nextRafId++;
    activeRafs.add(id);
    return id;
  };
  (globalThis as unknown as { cancelAnimationFrame: unknown }).cancelAnimationFrame = (id: number) => {
    activeRafs.delete(id);
  };

  try {
    const canvas = makeEl();
    const picker = makeEl();
    const screen = new StartScreen(
      canvas as unknown as HTMLCanvasElement,
      picker as unknown as HTMLElement,
      'yacht',
      () => {},
    );

    const calls: string[] = [];
    const mockRenderer = {
      render() { calls.push('render'); },
      setSize() {},
      dispose() { calls.push('dispose'); },
      forceContextLoss() { calls.push('forceContextLoss'); },
    };
    (screen as unknown as { renderer: unknown }).renderer = mockRenderer;

    screen.start();
    assert.equal(activeRafs.size, 1, 'start() should schedule rAF');

    screen.pause();
    assert.equal(activeRafs.size, 0, 'pause() should cancel rAF');
    screen.start();
    assert.equal(activeRafs.size, 0, 'start() should stay halted while paused');

    screen.resume();
    assert.equal(activeRafs.size, 1, 'resume() should restart rAF');

    screen.dispose();
    assert.equal(activeRafs.size, 0, 'dispose() should stop rAF');
    assert.deepEqual(calls, ['dispose', 'forceContextLoss']);
    assert.equal(canvas.width, 0);
    assert.equal(canvas.height, 0);

    // Calling resume() or dispose() again after disposal must be a safe no-op.
    screen.resume();
    screen.dispose();
    assert.equal(activeRafs.size, 0);
    assert.deepEqual(calls, ['dispose', 'forceContextLoss']);
  } finally {
    (globalThis as unknown as { document: unknown }).document = prevDoc;
    (globalThis as unknown as { window: unknown }).window = prevWin;
    (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = prevRaf;
    (globalThis as unknown as { cancelAnimationFrame: unknown }).cancelAnimationFrame = prevCancel;
  }
});

test('ChartMap throttles full static layer rebuilds during continuous zoom/pan gestures until settled', () => {
  const prevDoc = globalThis.document;
  let putCalls = 0;
  const fakeCtx = () => ({
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    filter: 'none',
    textAlign: 'center',
    font: '',
    setTransform() {},
    fillRect() {},
    drawImage() {},
    beginPath() {},
    rect() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    strokeText() {},
    fillText() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() { putCalls++; },
  });
  const makeCanvas = () => {
    const ctx = fakeCtx();
    return {
      width: 0,
      height: 0,
      getContext: () => ctx,
      addEventListener() {},
      setPointerCapture() {},
    };
  };
  (globalThis as unknown as { document: unknown }).document = { createElement: () => makeCanvas() };

  const origNow = performance.now.bind(performance);
  let fakeNow = 1000;
  performance.now = () => fakeNow;

  try {
    const w = loadWorld('foghorn');
    const sim = new Sim(w, { seed: 1, weather: false, hazards: 0, plan: async () => null });
    const canvas = makeCanvas();
    const map = new ChartMap(canvas as unknown as HTMLCanvasElement, sim);
    map.resize(400, 600, 2);

    const pose = { x: sim.boat.x, y: sim.boat.y, h: 0 };
    map.draw(pose);
    assert.equal(putCalls, 1, 'initial draw should build static layer once');

    // Continuous wheel/pinch zoom burst (10 frames over 100 ms): must draw scaled cache with 0 rebuilds.
    map.follow = false;
    for (let i = 0; i < 10; i++) {
      fakeNow += 10;
      map.zoomBy(1.04);
      map.draw(pose);
    }
    assert.equal(putCalls, 1, `expected 0 mid-gesture zoom rebuilds, got ${putCalls - 1}`);

    // Once gesture settles past 180 ms, next draw sharpens with exactly 1 rebuild.
    fakeNow += 200;
    map.draw(pose);
    assert.equal(putCalls, 2, 'expected 1 rebuild once zoom gesture settles');

    // Active pointer pan drag within 65% buffer margin should defer rebuild until pointer lifts.
    const ptr = (map as unknown as { ptr: Map<number, [number, number]> }).ptr;
    ptr.set(1, [200, 300]);
    fakeNow += 300;
    map.x += 50 / map.scale; // ~50 px pan (< 65% of 180 px margin, > 47% of old 140 px margin)
    map.draw(pose);
    assert.equal(putCalls, 2, 'active pan drag should defer rebuild while pointer is down');

    // Lifting pointer + settling past cooldown triggers rebuild if needed, or stays cached within margin.
    ptr.clear();
    map.x += 120 / map.scale;
    fakeNow += 250;
    map.draw(pose);
    assert.equal(putCalls, 3, 'pan past buffer after gesture ends should rebuild once');

    // No-op resize with unchanged dimensions must not invalidate cache or clear canvas.
    let widthWrites = 0;
    let wVal = canvas.width;
    Object.defineProperty(canvas, 'width', {
      get: () => wVal,
      set: (v: number) => { widthWrites++; wVal = v; },
    });
    map.resize(400, 600, 2);
    assert.equal(widthWrites, 0, 'ChartMap.resize must not reassign canvas.width when dimensions are unchanged');
    map.draw(pose);
    assert.equal(putCalls, 3, 'no-op ChartMap.resize must not trigger a static rebuild');
  } finally {
    performance.now = origNow;
    (globalThis as unknown as { document: unknown }).document = prevDoc;
  }
});

test('Anti-flicker: resize guards, pre-render sharpness scaling, and deferred rAF canvas sizing', () => {
  // 1. Post.resize skips redundant render-target reallocations when pixel dimensions are unchanged.
  const post = new Post(2, 5, false);
  let targetResizes = 0;
  const origSetSize = post.main.setSize.bind(post.main);
  post.main.setSize = (w: number, h: number, d?: number) => {
    targetResizes++;
    return origSetSize(w, h, d);
  };
  post.resize(800, 600);
  assert.equal(targetResizes, 1);
  post.resize(800, 600);
  assert.equal(targetResizes, 1, 'Post.resize must be a no-op when dimensions are unchanged');
  post.resize(801, 600);
  assert.equal(targetResizes, 2);

  // 2. RealView.render never calls this.resize() after post.finish() (which would clear the drawn frame to black).
  const realSrc = fs.readFileSync(new URL('../src/render/real/real.ts', import.meta.url), 'utf8');
  const finishIdx = realSrc.lastIndexOf('this.post.finish(');
  const tailAfterFinish = realSrc.slice(finishIdx, realSrc.indexOf('private v = new THREE.Vector3()', finishIdx));
  assert.ok(finishIdx > 0 && tailAfterFinish.length > 20);
  assert.ok(!tailAfterFinish.includes('this.resize('), 'RealView.render must not call resize() after post.finish()');
  assert.ok(realSrc.includes('if (this.pendingScale !== null)'), 'RealView.render should apply pending Sharpness scale before drawing');
  assert.ok(realSrc.includes('el.width !== W || el.height !== H'), 'RealView.resize must guard renderer.setSize against no-op clears');

  // 3. SimpleView guards setSize, uses depthTest: false on its renderOrder=-5 dome, and resets shared renderer state.
  const simpleSrc = fs.readFileSync(new URL('../src/render/simple.ts', import.meta.url), 'utf8');
  assert.ok(simpleSrc.includes('el.width !== W || el.height !== H'), 'SimpleView.resize must guard renderer.setSize against no-op clears');
  assert.ok(simpleSrc.includes('side: THREE.BackSide, depthWrite: false, depthTest: false'), 'SimpleView sky dome must not far-plane clip');
  assert.ok(simpleSrc.includes('this.renderer.shadowMap.enabled = false'), 'SimpleView.render must reset shadowMap state from RealView');

  // 4. main.ts defers viz.resize into frame() via syncVizSize() and splits mini into its own ResizeObserver.
  const mainSrc = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.ok(mainSrc.includes('const syncVizSize = () =>'), 'main.ts must defer viz.resize into rAF via syncVizSize()');
  const frame = mainSrc.split("if (mode === 'reality' && !fsdCovers) {")[1]?.split('drawTags();')[0];
  assert.ok(frame, 'Missing the guarded reality frame');
  assert.match(frame, /syncVizSize\(\);\s*viz\.render\(pose,/, 'syncVizSize() must run right before the live frame render');
  assert.ok(mainSrc.includes('roStage = new ResizeObserver(fit), roMini = new ResizeObserver(fitMini)'), 'mini thumbnail must have its own ResizeObserver');
  assert.ok(mainSrc.includes('webglcontextlost'), 'main.ts should handle webglcontextlost cleanly');
});
