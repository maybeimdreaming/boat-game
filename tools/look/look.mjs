// Draws the twelve fixed views in the real game and times them, so that a change to the graphics can be compared with what was there.
// The game's own loop is stopped and each picture is stepped by hand, so two runs show the same moment.
//   npm run build && npx vite preview --port 5199
//   node tools/look/look.mjs OUT [view ...]          pictures at 1920 by 1080 and timings, into OUT/<view>.jpg and OUT/times.json
//   PROBE=1 also draws each view with one thing after another left out, which shows what each costs
//   GRAPHICS=balanced SIZE=1280x720 SHOTS=0 NEXT=1 (adds ?look=next) GAME=http://localhost:5199/ SOFT=1     SOFT=1 is for machines without a graphics card: pictures only
// Needs playwright-core (PLAYWRIGHT=/folder/with/node_modules/) and a browser (CHROME=/path) unless playwright has its own.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { VIEWS } from './views.mjs';

const need = createRequire(process.env.PLAYWRIGHT ?? import.meta.url), { chromium } = (() => { try { return need('playwright-core'); } catch { return need('playwright'); } })();
const [out, ...only] = process.argv.slice(2), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number), soft = !!process.env.SOFT, level = process.env.GRAPHICS ?? 'full', URL0 = process.env.GAME ?? 'http://localhost:5199/';
if (!out) { console.log('Where to? node tools/look/look.mjs OUT [view ...]'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });

/** Runs in the page: takes the game over from its own loop, puts everything in its place and hands back how to draw. */
function setUp({ s, W, H }) {
  window.__held = true; const g = window.game, v = g.view, sim = g.sim, b = sim.boat, w = sim.world, m = 0.514444, R = v.r;
  sim.fail = () => {}; sim.police = null; if (sim.ap.engaged) sim.ap.disengage(); sim.ap.setGoal(null); let spot = null;
  const near = s.near ?? [b.x, b.y], ring = (ok) => { for (let d = 0; d < 14000; d += 60) for (let k = 0, n = Math.max(1, Math.round(d / 25)); k < n; k++) { const a = (k / n) * 6.2832, x = near[0] + Math.sin(a) * d, y = near[1] + Math.cos(a) * d; if (Math.abs(x) < w.halfX - 900 && Math.abs(y) < w.halfY - 900 && ok(x, y)) return [x, y]; } return near; };
  if (s.find === 'sea') spot = ring((x, y) => w.clearance(x, y) >= 90 && w.shelter(x, y) > 0.9);
  if (s.find === 'shore') spot = ring((x, y) => { const c = w.clearance(x, y); return c > 35 && c < 60 && w.structDist(x, y, 200) > 150; });
  let at = s.at, to = s.to;
  if (s.find === 'street') { // the straightest stretch of road at ground level among the most houses
    let best = -1; const C = v.land.cells; for (const r of w.meta.roads) for (let i = 0; i + 3 < r.p.length; i += 2) { const [ax, ay, bx, by] = r.p.slice(i, i + 4), L = Math.hypot(bx - ax, by - ay), up = Math.abs((r.h?.[i / 2] ?? 0) - w.height(ax, ay)); if (L < 90 || up > 1 || w.height(ax, ay) < 0.5 || Math.hypot(ax - near[0], ay - near[1]) > (s.near ? 900 : 12000)) continue; let n = 0; for (const c of C) if (Math.hypot(c.x - ax, c.y - ay) < 1400) n += c.n; if (n > best) { best = n; const o = r.half + 1.5, dx = (bx - ax) / L, dy = (by - ay) / L; at = [ax + dy * o, ay - dx * o, s.up]; to = [bx + dy * o * 0.2, by - dx * o * 0.2, s.up + 1.5]; } } }
  if (s.find === 'forest') { let best = 0; for (const c of v.land.cells) if (c.trees && c.nt > best) { best = c.nt; const M = c.trees.instanceMatrix.array, P = []; for (let i = 0; i < c.nt; i++) P.push([M[i * 16 + 12], -M[i * 16 + 14]]); let hi = 0; for (let k = 0; k < P.length; k += 29) { let n = 0, close = 0; for (const q of P) { const d = Math.hypot(q[0] - P[k][0] - 5, q[1] - P[k][1]); if (d < 60) n++; if (d < 3.5) close++; } if (n > hi && !close) { hi = n; at = [P[k][0] + 5, P[k][1], s.up]; to = [P[k][0] + 45, P[k][1] + 28, s.up + 3]; } } } }
  const rad = s.dock ? b.h : ((s.h ?? 0) * Math.PI) / 180, kn = s.kn ?? 0; if (!s.dock && !s.world) { sim.moored = sim.anchor = sim.tying = null; Object.assign(b, { x: spot[0], y: spot[1], h: rad, vx: Math.sin(rad) * kn * m, vy: Math.cos(rad) * kn * m }); }
  v.show = { labels: false, sensing: false }; v.spots = []; v.pin = v.turn = null; v.sharp.tick = () => false; v.fit = () => {}; v.scale = 1; v.pendingScale = null; v.updateCameraOffset = () => {}; R.setPixelRatio(1); v.resize(W, H); v.cam.clearViewOffset(); v.first = true; g.setHour?.(s.hour); v.setHour(s.hour, true);
  // On the side of the water at a dock, whichever that is.
  const flip = s.dock ? (() => { const S = Math.sin(rad), C = Math.cos(rad), d = (o) => w.structDist(b.x + C * o, b.y - S * o, 60); return d(18 * Math.sign(at[0])) >= d(-18 * Math.sign(at[0])) ? 1 : -1; })() : 1;
  v.camera = function (p) {
    const S = Math.sin(rad), C = Math.cos(rad), put = (V, q) => s.world ? V.set(q[0], Math.max(0, w.height(q[0], q[1])) + q[2], -q[1]) : V.set(p.x + C * q[0] * flip + S * q[1], q[2], -(p.y - S * q[0] * flip + C * q[1])); put(this.pos, at); put(this.look, to);
    const c = this.cam; c.near = 0.5; c.fov = s.fov; c.aspect = W / H; c.position.copy(this.pos); c.up.set(0, 1, 0); c.lookAt(this.look); c.updateProjectionMatrix(); c.updateMatrixWorld();
  };
  let tick = 0; window.__step = (n) => { for (let i = 0; i < n; i++) { if (!s.dock && !s.world) { const err = Math.atan2(Math.sin(rad - b.h), Math.cos(rad - b.h)), sp = Math.hypot(b.vx, b.vy) / m; sim.over = null; sim.manual = { throttle: kn ? Math.min(1, Math.max(0, 0.5 + (kn - sp) * 0.12)) : 0, rudder: Math.max(-1, Math.min(1, err * 3)), sway: 0, yaw: 0 }; } sim.step(); sim.charge = 1; tick++; v.render({ x: b.x, y: b.y, h: b.h, z: b.heave, pitch: b.pitch, roll: b.roll }, 0, 1 / 30, 1); } };
  window.__shot = () => { window.__step(1); return document.getElementById('viz').toDataURL('image/jpeg', 0.92).slice(23); };

  // How long the card spends on each part. Only one thing can be timed at once, so each part stops the one round it and starts it again.
  const gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  window.__time = async (n, brief) => {
    const px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), cpu = []; __step(3); sync(); const t0 = performance.now(); for (let i = 0; i < n; i++) { const t = performance.now(); __step(1); cpu.push(performance.now() - t); } sync(); const whole = (performance.now() - t0) / n;
    if (brief) return { ms: whole }; R.info.autoReset = false; R.info.reset(); __step(1); const { calls, triangles } = R.info.render; R.info.autoReset = true; const parts = {};
    if (ext) {
      const stack = [], qs = []; let now = null; const stop = () => { if (now) gl.endQuery(ext.TIME_ELAPSED_EXT); now = null; }, go = (l) => { now = gl.createQuery(); qs.push([l, now]); gl.beginQuery(ext.TIME_ELAPSED_EXT, now); }, within = (l, f) => { stop(); stack.push(l); go(l); try { return f(); } finally { stop(); stack.pop(); if (stack.length) go(stack[stack.length - 1]); } };
      const draw = R.render, sh = R.shadowMap, cast = sh.render; R.render = function (sc, c) { const t = R.getRenderTarget(); return within(sc === v.scene ? (t === v.post?.main || !t ? 'scene' : 'reflection') : t ? (stack.length ? stack[stack.length - 1] : 'maps and glow') : 'last pass', () => draw.call(R, sc, c)); }; sh.render = function (...a) { return within('shadows', () => cast.apply(sh, a)); };
      const N = Math.min(n, 30); __step(N); R.render = draw; sh.render = cast; sync(); for (let k = 0; k < 200 && !gl.getQueryParameter(qs[qs.length - 1][1], gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((ok) => setTimeout(ok, 10));
      for (const [l, q] of qs) { parts[l] = (parts[l] ?? 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / N; gl.deleteQuery(q); }
    }
    cpu.sort((a, c) => a - c); return { ms: whole, cpu: cpu[n >> 1], calls, triangles, parts };
  };
  // What each thing costs: the same picture with it left out.
  window.__probe = async (n) => {
    const plain = { sharp: 'auto', fps: 'auto', edges: 'auto', shadows: 'auto', water: 'auto', glow: 'auto', corners: 'auto' }, T = (o) => { v.tune({ ...plain, ...o }); v.scale = 1; v.pendingScale = null; }, L = v.land, out = {}, ms = async () => (await window.__time(n, true)).ms;
    const hide = (l) => { const was = l.map((o) => o.layers.mask); for (const o of l) o.traverse((q) => { q.__mask = q.layers.mask; q.layers.mask = 0; }); return () => { for (const o of l) o.traverse((q) => { q.layers.mask = q.__mask; }); void was; }; };
    const off = { 'edges (1 sample)': () => (T({ edges: '1' }), () => T({})), 'near shadows': () => (T({ shadows: 'off' }), () => T({})), reflections: () => (T({ water: 'sky' }), () => T({})), 'every other reflection': () => (T({ water: 'half' }), () => T({})), glow: () => (T({ glow: 'off' }), () => T({})), corners: () => (T({ corners: 'off' }), () => T({})),
      trees: () => hide(L.cells.flatMap((c) => [c.trees, ...c.near]).filter(Boolean)), houses: () => hide(L.cells.flatMap((c) => [c.inst, ...c.extra.filter((o) => o.isObject3D)]).filter(Boolean)), towers: () => hide(L.solid.slice(0, 1)), ground: () => hide([L.terrain.group]), town: () => (L.town ? hide([L.town.group]) : () => {}), sea: () => hide([v.ocean.mesh]), sky: () => hide([v.atmo.dome]), boat: () => hide([v.yacht.group]) };
    T({}); out.all = await ms(); for (const [k, f] of Object.entries(off)) { const back = f(); out[k] = out.all - (await ms()); back(); } out['all again'] = await ms(); return out;
  };
  return { gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? 7937), at: at.map((q) => Math.round(q)), boat: [Math.round(b.x), Math.round(b.y)] };
}

const times = {}, r1 = (q) => Math.round(q * 10) / 10;
for (const s of VIEWS.filter((q) => !only.length || only.includes(q.id))) {
  const br = await chromium.launch({ executablePath: process.env.CHROME, args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  const p = await br.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log(s.id, 'error', String(e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error') console.log(s.id, m.text().slice(0, 600)); });
  await p.addInitScript(() => { const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => r((t) => { if (!window.__held) f(t); }); });
  try {
    const look = process.env.LOOK ?? (process.env.NEXT ? 'next' : '');
    await p.goto(`${URL0}?title=0&graphics=${level}&learn=0&seed=7&place=${s.place}&boat=${s.boat}&hour=${s.hour}&weather=${s.weather}${look ? `&look=${look}` : ''}`); await p.waitForFunction(() => window.game?.rides && document.getElementById('load').classList.contains('done'), null, { timeout: 240_000, polling: 500 });
    const info = await p.evaluate(setUp, { s, W, H }); if (!Object.keys(times).length) console.log(info.gpu);
    for (let i = 0; i < (soft ? 6 : 24); i++) await p.evaluate(() => window.__step(5)); // foam, wakes and the shade settle
    if (process.env.SHOTS !== '0') fs.writeFileSync(`${out}/${s.id}.jpg`, Buffer.from(await p.evaluate(() => window.__shot()), 'base64'));
    if (!soft) { const t = (times[s.id] = await p.evaluate(() => window.__time(60))); console.log(s.id.padEnd(16), `${r1(t.ms)} ms, page ${r1(t.cpu)}`, `${t.calls} draws, ${Math.round(t.triangles / 1000)}k`, Object.entries(t.parts).map(([k, q]) => `${k} ${r1(q)}`).join(', ')); }
    if (!soft && process.env.PROBE) { const q = (times[s.id].without = await p.evaluate(() => window.__probe(60))); console.log('  saves', Object.entries(q).map(([k, t]) => `${k} ${r1(t)}`).join(', ')); }
    if (soft) console.log(s.id, info.at.join(','), 'boat', info.boat.join(','));
  } catch (e) { console.log(s.id, 'failed', String(e).slice(0, 300)); }
  await br.close(); // a fresh one each time, so memory on the card is given back
}
if (!soft) fs.writeFileSync(`${out}/times.json`, JSON.stringify(times, null, 1));
