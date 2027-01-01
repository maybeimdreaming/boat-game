import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { Sim } from '../src/sim/sim.ts';
import { stations } from '../src/sim/stations.ts';
import { RATES, filterPlaces, fsdFaults, fsdSlowReason, fsdWheelState, nextRate, weatherSymbol } from '../src/ui/hud.ts';
import { Alerts } from '../src/ui/alerts.ts';
import { ChartMap } from '../src/ui/map.ts';
import { loadWorld } from './load.ts';

test('nextRate clamps on desktop and wraps back to 1x in portrait single-button mode', () => {
  assert.equal(nextRate(1, -1, false), 1);
  assert.equal(nextRate(4, 1, false), 4);
  let r = 1;
  const seen: number[] = [r];
  for (let i = 0; i < RATES.length; i++) {
    r = nextRate(r, 1, true);
    seen.push(r);
  }
  assert.deepEqual(seen, [1, 2, 4, 1]);
  assert.equal(nextRate(1, -1, true), 4);
});

test('filterPlaces narrows 52 Great Leaks destinations by name, subtitle, and mode chip', () => {
  const places = loadWorld('great-leaks').meta.places;
  assert.ok(places.length >= 50);
  const all = filterPlaces(places, '', 'all');
  assert.equal(all.length, places.length);

  const docks = filterPlaces(places, '', 'dock');
  const anchors = filterPlaces(places, '', 'anchor');
  assert.ok(docks.length > 0 && anchors.length > 0);
  assert.equal(docks.length + anchors.length, places.length);
  assert.ok(docks.every((p) => p.mode === 'dock'));
  assert.ok(anchors.every((p) => p.mode === 'anchor'));

  const rivet = filterPlaces(places, 'rivet', 'all');
  assert.ok(rivet.some((p) => p.n === 'Rivet Works'));
  const whistle = filterPlaces(places, 'whistle bowl', 'anchor');
  assert.equal(whistle.length, 1);
  assert.equal(whistle[0].n, 'Whistle Bowl');
  assert.equal(filterPlaces(places, 'whistle bowl', 'dock').length, 0);
  assert.equal(filterPlaces(places, 'zzzz-nowhere', 'all').length, 0);
});

test('filterPlaces supports marina chip using Full-Service Marina names set', () => {
  const world = loadWorld('great-leaks');
  const places = world.meta.places;
  const marinas = new Set(stations(world).filter((s) => s.marina).map((s) => s.name));
  assert.ok(marinas.size >= 2, 'expected multiple Full-Service Marinas on Great Leaks');

  const onlyMarinas = filterPlaces(places, '', 'marina', marinas);
  assert.equal(onlyMarinas.length, marinas.size);
  assert.ok(onlyMarinas.every((p) => p.mode === 'dock' && marinas.has(p.n)));

  const first = onlyMarinas[0];
  const queried = filterPlaces(places, first.n.slice(0, 5), 'marina', marinas);
  assert.ok(queried.some((p) => p.n === first.n));

  const nonMarinaDock = places.find((p) => p.mode === 'dock' && !marinas.has(p.n));
  assert.ok(nonMarinaDock, 'expected at least one ordinary dock');
  assert.equal(filterPlaces(places, nonMarinaDock.n, 'marina', marinas).length, 0);
  assert.ok(filterPlaces(places, nonMarinaDock.n, 'dock').some((p) => p.n === nonMarinaDock.n));

  // Omitting marinas set stays safe and backwards-compatible.
  assert.equal(filterPlaces(places, '', 'marina').length, 0);
  assert.equal(filterPlaces(places, '', 'all').length, places.length);
});

test('weatherSymbol classifies all 7 FSD weather icons, priority order, and tones', () => {
  const calm = { wx: 2, wy: 1, rain: 0, fog: 0, cloud: 0.1, squall: 0, sight: 14_000 };

  assert.deepEqual(weatherSymbol(null, false), { icon: 'sun', label: 'Clear', detail: 'Fair weather', tone: 'plain' });
  assert.deepEqual(weatherSymbol(undefined, true), { icon: 'moon', label: 'Clear', detail: 'Clear night', tone: 'plain' });
  assert.deepEqual(weatherSymbol(calm, false), { icon: 'sun', label: 'Clear', detail: 'Fair weather', tone: 'plain' });
  assert.deepEqual(weatherSymbol(calm, true), { icon: 'moon', label: 'Clear', detail: 'Clear night', tone: 'plain' });

  assert.deepEqual(weatherSymbol({ ...calm, cloud: 0.6 }, false), { icon: 'cloud', label: 'Overcast', detail: 'Cloudy sky', tone: 'plain' });
  assert.deepEqual(weatherSymbol({ ...calm, wx: 6, wy: 7.5, cloud: 0.8 }, false), { icon: 'wind', label: 'Breezy', detail: 'Fresh winds', tone: 'plain' });
  assert.deepEqual(weatherSymbol({ ...calm, wx: 10, rain: 0.35, cloud: 0.9 }, false), { icon: 'rain', label: 'Rain', detail: 'Wet deck & spray', tone: 'blue' });
  assert.deepEqual(weatherSymbol({ ...calm, rain: 0.7 }, true), { icon: 'rain', label: 'Heavy rain', detail: 'Wet deck & spray', tone: 'blue' });

  // Fog triggers on fog > 0.25 or sight < 700 and outranks rain/wind/cloud.
  assert.deepEqual(weatherSymbol({ ...calm, fog: 0.4, rain: 0.6 }, false), { icon: 'fog', label: 'Fog', detail: 'Reduced visibility', tone: 'amber' });
  assert.deepEqual(weatherSymbol({ ...calm, sight: 500, rain: 0.6 }, true), { icon: 'fog', label: 'Fog', detail: 'Reduced visibility', tone: 'amber' });

  // Squall takes top priority over fog and rain.
  assert.deepEqual(weatherSymbol({ ...calm, squall: 0.2, fog: 0.8, rain: 0.9, sight: 200 }, true), {
    icon: 'squall',
    label: 'Squall',
    detail: 'High gusts & rough sea',
    tone: 'amber',
  });
});

test('ChartMap renders distinct Full-Service Marina badges on both full map and minimap', () => {
  const prevDoc = globalThis.document;
  const makeRecorder = () => {
    const fills: string[] = [];
    const strokes: string[] = [];
    const texts: string[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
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
      fill() { fills.push(this.fillStyle); },
      stroke() { strokes.push(this.strokeStyle); },
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      strokeText() {},
      fillText(t: string) { texts.push(t); },
      createRadialGradient: () => ({ addColorStop() {} }),
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
    };
    const canvas = { width: 0, height: 0, getContext: () => ctx, addEventListener() {}, setPointerCapture() {} };
    return { canvas, fills, strokes, texts };
  };
  (globalThis as unknown as { document: unknown }).document = { createElement: () => makeRecorder().canvas };

  try {
    const world = loadWorld('foghorn');
    const sim = new Sim(world, { seed: 1, weather: false, hazards: 0, plan: async () => null });
    const marina = stations(world).find((s) => s.marina);
    assert.ok(marina, 'expected at least one Full-Service Marina on Foghorn');
    const pose = { x: marina.x, y: marina.y, h: 0 };

    const fullRec = makeRecorder();
    const fullMap = new ChartMap(fullRec.canvas as unknown as HTMLCanvasElement, sim, false);
    fullMap.resize(400, 400, 1);
    fullMap.scale = 0.08;
    fullMap.draw(pose);
    assert.ok(fullRec.fills.includes('#2563eb'), 'full map should fill marina badge in electric blue');
    assert.ok(fullRec.strokes.includes('#f5b83d'), 'full map should stroke marina badge with gold ring');
    assert.ok(fullRec.texts.includes(marina.name), 'full map should render marina name');
    assert.ok(fullRec.texts.includes('MARINA'), 'full map should render MARINA tag at medium/close zoom');

    const miniRec = makeRecorder();
    const miniMap = new ChartMap(miniRec.canvas as unknown as HTMLCanvasElement, sim, true);
    miniMap.resize(160, 160, 1);
    miniMap.scale = 0.08;
    miniMap.draw(pose);
    assert.ok(miniRec.fills.includes('#2563eb'), 'minimap should fill marina badge in electric blue');
    assert.ok(miniRec.strokes.includes('#f5b83d'), 'minimap should stroke marina badge with gold ring');
  } finally {
    (globalThis as unknown as { document: unknown }).document = prevDoc;
  }
});

test('mobile CSS preserves safe-area insets and >= 44px bottom-bar touch targets', () => {
  const style = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const schloop = fs.readFileSync(new URL('../src/ui/schlooper.css', import.meta.url), 'utf8');
  assert.ok(!schloop.includes('min-width: 38px'), 'schlooper.css must not shrink #bar buttons below 44px');
  assert.ok(!style.includes('#bar .step button:not(#bvol) { min-width: 30px; }'), 'portrait CSS must not shrink step buttons to 30px');
  assert.ok(style.includes('#search { top: calc(8px + var(--st)); }'), 'landscape #search must respect safe-area-inset-top');
  assert.ok(style.includes('#mapbtn { top: calc(34px + var(--st)); }'), 'landscape #mapbtn must respect safe-area-inset-top');
  assert.ok(style.includes('#pager { display: flex;'), 'portrait phone must keep #pager accessible');
});

test('standalone Marina UI, FSD weather symbols, and UI logic invariants hold', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const main = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');

  // Standalone Marina modal & trigger exist outside #controls, plus Marinas filter chip.
  assert.ok(html.includes('id="marina" role="dialog"'), 'standalone #marina dialog must exist in index.html');
  assert.ok(html.includes('id="marina-btn"'), 'standalone #marina-btn HUD trigger must exist in index.html');
  assert.ok(html.includes('data-f="marina"'), 'Marinas filter chip must exist in #search');
  for (const sym of ['i-marina', 'i-wx-sun', 'i-wx-moon', 'i-wx-cloud', 'i-wx-wind', 'i-wx-rain', 'i-wx-fog', 'i-wx-squall']) {
    assert.ok(html.includes(`id="${sym}"`), `missing SVG symbol #${sym} in index.html`);
  }
  assert.ok(html.includes('id="wx"'), 'FSD weather symbol #wx must exist in #right');

  // Weather events never trigger navigation alerts; starter boat & standalone Marina modal wired cleanly.
  assert.ok(!/type === 'weather'[^\n]*alerts\.show/.test(main), 'weather events must not show navigation alerts');
  assert.ok(main.includes('STARTER_BOAT'), 'main.ts must default career play to STARTER_BOAT');
  assert.ok(main.includes('new MarinaModal('), 'main.ts must wire standalone MarinaModal');
  assert.ok(!main.includes('drawMarina('), 'Controls Dock tab must not embed drawMarina');
  assert.ok(main.includes('capturePhoto:') || main.includes('renderFrame:'), 'PhotoMode must pass capturePhoto/renderFrame to avoid blank WebGL PNG captures');

  // Reworked Title Screen (Continue, New Game, Load Game, Options) + Pause Menu + 3-slot saves.
  for (const id of ['tcont', 'tnew', 'tload', 'topt', 'bmenu', 'pause-menu']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id} in index.html`);
  }
  assert.ok(main.includes('new PauseMenu('), 'main.ts must wire PauseMenu');

  // Learning tab removed in favor of real-FSD wheel icon; slowdown reason & lower-end fault notifications wired.
  assert.ok(!main.includes("name: 'Learning'"), 'dedicated Learning tab must be removed from Controls');
  for (const id of ['fsd-wheel', 'fsd-reason', 'fsd-faults', 'i-warn']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id} in index.html`);
  }

  // Total freeze on pause invariants across main loop, CSS, and renderers.
  const style = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const realSrc = fs.readFileSync(new URL('../src/render/real/real.ts', import.meta.url), 'utf8');
  const simpleSrc = fs.readFileSync(new URL('../src/render/simple.ts', import.meta.url), 'utf8');
  const huntSrc = fs.readFileSync(new URL('../src/ui/hunt.ts', import.meta.url), 'utf8');
  assert.ok(style.includes('body.paused'), 'CSS must pause HUD/world animations when body.paused is set');
  assert.ok(main.includes('pauseTimers('), 'main loop must freeze wall-clock UI timers while paused');
  assert.ok(main.includes('!paused && !asleep && !posing'), 'hunt.tick() must be gated by !paused');
  assert.ok(main.includes('!paused && !document.hidden'), 'background learner practise() must rest while paused');
  assert.ok(realSrc.includes('const active = rate > 0 || this.posing, wdt = active ? dt : 0'), 'RealView must freeze world clock & dt when rate === 0');
  assert.ok(simpleSrc.includes('const wdt = rate > 0 ? dt : 0'), 'SimpleView must freeze world clock & dt when rate === 0');
  assert.ok(!huntSrc.includes('Somebody left you a card'), 'Artifact card discovery must rely on subtle blue dot, not giant alert');
});

test('fsdWheelState follows real FSD wheel visibility logic', () => {
  assert.equal(fsdWheelState(true, false), 'engaged');
  assert.equal(fsdWheelState(true, true), 'engaged');
  assert.equal(fsdWheelState(false, true), 'learning');
  assert.equal(fsdWheelState(false, false), 'hidden');
});

test('fsdSlowReason and fsdFaults report Poor Weather Detected and lower-end FSD faults accurately', () => {
  const nominal = {
    engaged: true,
    normalCapKn: 21,
    limpKn: 99,
    skyLimitKn: 99,
    damageLimitKn: 99,
    harm: 1,
    moored: false,
    charge: 0.85,
    fouled: 0,
    sight: 14_000,
    weather: { rain: 0, fog: 0, sea: 0.5, sight: 14_000, squall: 0 },
    body: { hull: 1, motors: 1, steering: 1, bow: 0, water: 0 },
  };

  assert.equal(fsdSlowReason(nominal), null);
  assert.deepEqual(fsdFaults(nominal), []);
  assert.equal(fsdSlowReason({ ...nominal, engaged: false, limpKn: 12, skyLimitKn: 12 }), null);

  // Weather slowdown -> Poor Weather Detected
  const wxSlow = fsdSlowReason({
    ...nominal,
    limpKn: 12,
    skyLimitKn: 12,
    weather: { rain: 0.65, fog: 0.3, sea: 1.5, sight: 300, squall: 0.4 },
    sight: 300,
  });
  assert.equal(wxSlow?.title, 'Poor Weather Detected');
  assert.equal(wxSlow?.tone, 'amber');

  // Battery conservation slowdown
  const battSlow = fsdSlowReason({ ...nominal, limpKn: 15, skyLimitKn: 99, damageLimitKn: 99 });
  assert.equal(battSlow?.title, 'Conserving Charge');
  assert.equal(battSlow?.tone, 'blue');

  // Camera blind + bow damage faults sort critical errors before warnings
  const faults = fsdFaults({
    ...nominal,
    sight: 180,
    weather: { rain: 0.2, fog: 0.9, sea: 0.6, sight: 180, squall: 0 },
    body: { hull: 0.5, motors: 0.62, steering: 0.9, bow: 0.5, water: 0.2 },
    fouled: 5,
  });
  assert.ok(faults.some((f) => f.id === 'cam-blind' && f.severity === 'err' && f.title === 'No Camera Visibility'));
  assert.ok(faults.some((f) => f.id === 'cam-dmg' && f.tab === 'Cameras'));
  assert.ok(faults.some((f) => f.id === 'motor' && f.title === 'Drive Motor Fault'));
  assert.ok(faults.some((f) => f.id === 'bilge'));
  assert.ok(faults.some((f) => f.id === 'foul'));
  assert.equal(faults[0].severity, 'err', 'error-severity faults must sort ahead of warnings');
});

test('Alerts.freeze and tick(paused) freeze active alert expiration while paused', () => {
  const b = { textContent: '' };
  const s = { textContent: '' };
  const classes = new Set<string>();
  const box = {
    querySelector: (sel: string) => (sel === 'b' ? b : s),
    classList: {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      toggle: (c: string, v: boolean) => (v ? classes.add(c) : classes.delete(c)),
    },
  } as unknown as HTMLElement;
  const glow = { className: '', offsetWidth: 0 } as unknown as HTMLElement;
  const alerts = new Alerts(box, glow);

  alerts.show('Test Alert', 'Sub', 'blue', 50);
  assert.ok(classes.has('show'));
  alerts.freeze(10_000);
  alerts.tick(true);
  assert.ok(classes.has('show'), 'alert must not clear while paused');
  alerts.tick(false);
  assert.ok(classes.has('show'), 'frozen deadline should keep alert visible immediately after unpause');
});

test('sideways phones keep the stick, Marina, search and rider texts apart', () => {
  const style = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const block = style.slice(style.indexOf('/* ---- phones, sideways: nothing you press'));
  assert.ok(block.length < style.length, 'the sideways phone rules must exist');
  const screen = fs.readFileSync(new URL('../src/ui/screen.css', import.meta.url), 'utf8');
  assert.match(screen, /#stage #left :is\(#tie, #marina-btn\) \{ position: static;/, 'Tie up and Marina sit under Start, clear of a ride offer beside them');
  assert.match(block, /#search \{ left: calc\(10px \+ var\(--sl\)\); right: auto;/, '"Where to?" opens on the left, away from a ride offer');
  assert.match(block, /#search\[hidden\] \{ display: none; \}/, 'a closed search must stay closed');
  assert.match(block, /#stage:has\(#chats button\) #fsd-faults \.warn \{ display: none; \}/, 'a plain warning gives way to a rider\u2019s text');
  assert.ok(!/#fsd-faults \.err[^{]*\{ display: none/.test(block), 'a red warning is never hidden');
});
