// Films the title screen's montage in the real game: the browser's own clock is stopped, and each picture is stepped, framed and
// drawn by hand at twice the size, then shrunk. Needs a graphics card, ffmpeg and playwright-core (PLAYWRIGHT=/folder/with/node_modules/).
//   npx vite --port 5199
//   node tools/film/film.mjs stills OUT [wide|tall] [shot ...]     a few frames of each shot, to look at
//   node tools/film/film.mjs roll OUT [wide|tall] [shot ...]       every frame, into OUT/<shot>-<shape>.mkv
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { SHOTS } from './shots.mjs';

const need = createRequire(process.env.PLAYWRIGHT ?? import.meta.url), { chromium } = (() => { try { return need('playwright-core'); } catch { return need('playwright'); } })();
const [job, out, shape = 'wide', ...only] = process.argv.slice(2), FPS = 30, WARM = 5, [W, H] = shape === 'tall' ? [900, 1600] : [1920, 1080], URL0 = process.env.GAME ?? 'http://localhost:5199/', LOOK = process.env.LOOK ?? 'next', SCALE = Number(process.env.SCALE ?? 2);
fs.mkdirSync(out, { recursive: true });

/** Runs in the page: takes the game over from its own loop. */
function takeOver({ s, W, H, SCALE }) {
  window.__held = true; const g = window.game, v = g.view, sim = g.sim, b = sim.boat, rad = (s.h * Math.PI) / 180, m = 0.514444;
  sim.fail = () => {}; sim.police = null; if (sim.ap.engaged) sim.ap.disengage(); sim.ap.setGoal(null); sim.moored = sim.anchor = sim.tying = null;
  Object.assign(b, { x: s.x, y: s.y, h: rad, vx: Math.sin(rad) * s.kn * m, vy: Math.cos(rad) * s.kn * m }); const put = v.decals.put.bind(v.decals); v.decals.put = (k, ...a) => { if (k === 3) put(k, ...a); };
  v.show = { labels: false, sensing: false }; v.spots = []; v.pin = v.turn = null; v.sharp.tick = () => false; v.fit = () => {}; v.scale = SCALE; v.pendingScale = null; v.r.setPixelRatio(SCALE); v.resize(W, H); { const [ox, oy] = s.off ?? (W > H ? [0.13, 0.02] : [0, -0.04]); v.cam.setViewOffset(W, H, -ox * W, -oy * H, W, H); } // the menu needs the left of a wide picture, and the bottom of a tall one
  const man = v.yacht.skipper, base = s.wave ? v.yacht.platform : v.yacht.seats[0]; if (s.wave) { man.mesh.position.set(...base); man.mesh.rotation.y = Math.PI + (s.turn ?? 0); const up = man.update.bind(man); man.update = (dt) => { man.stance = 'wave'; up(dt, 0, 0, 0); }; }
  v.updateCameraOffset = () => {}; if (v.atmo.sun.shadow.map && s.sharp !== false) { v.atmo.sun.shadow.mapSize.set(4096, 4096); v.atmo.sun.shadow.map.dispose(); v.atmo.sun.shadow.map = null; }
  const ease = (t) => t * t * (3 - 2 * t), mix = (a, c, t) => a.map((q, i) => q + (c[i] - q) * t), st = (window.__film = { u: 0, throttle: s.throttle ?? 0.7 }); g.setHour?.(s.hour); v.setHour(s.hour, true);
  v.camera = function (p) {
    const u = s.linear ? st.u : ease(st.u) * 0.55 + st.u * 0.45, a = mix(s.from[0], s.from[1], u), c = mix(s.to[0], s.to[1], u), P = this.pos, L = this.look;
    if (s.aboard) { const o = this.yacht.group, seat = base; o.updateMatrixWorld(); P.set(seat[0] + a[0], seat[1] + a[2], seat[2] - a[1]).applyMatrix4(o.matrixWorld); L.set(seat[0] + c[0], seat[1] + c[2], seat[2] - c[1]).applyMatrix4(o.matrixWorld); }
    else { const h = rad, S = Math.sin(h), C = Math.cos(h), at = (V, q) => V.set(p.x + C * q[0] + S * q[1], q[2], -(p.y - S * q[0] + C * q[1])); at(P, a); at(L, c); }
    this.cam.near = s.aboard ? 0.15 : 0.6; this.cam.fov = Array.isArray(s.fov) ? s.fov[0] + (s.fov[1] - s.fov[0]) * u : s.fov ?? 40; this.cam.aspect = W / H; this.yacht.pane.opacity = s.pane ?? 0.35; this.cam.position.copy(P); this.cam.up.set(0, 1, 0); this.cam.lookAt(L); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  };
  const small = document.createElement('canvas'); small.width = W; small.height = H; const c2 = small.getContext('2d', { alpha: false }); c2.imageSmoothingQuality = 'high'; const el = document.getElementById('viz');
  let lean = 0, tick = 0;
  window.__step = (u, grab) => {
    st.u = u; const err = Math.atan2(Math.sin(rad - b.h), Math.cos(rad - b.h)), sway = s.weave ? Math.sin(lean += 1 / 30) * s.weave : 0, sp = Math.hypot(b.vx, b.vy) / m; sim.over = null; sim.manual = { throttle: Math.min(1, Math.max(0, st.throttle + (s.kn - sp) * 0.12)), rudder: Math.max(-1, Math.min(1, err * 3 + sway)), sway: 0, yaw: 0 }; sim.step(); sim.charge = 1; if (tick++ % 6 === 0) v.yacht.drawHelm(sp, false, 'Cruising', [], { x: b.x, y: b.y, h: b.h, z: b.heave, pitch: b.pitch, roll: b.roll }, sim.traffic.list, Math.max(0, sim.world.depth(b.x, b.y)), '', tick / 30);
    v.render({ x: b.x, y: b.y, h: b.h, z: b.heave, pitch: b.pitch, roll: b.roll }, 0, 1 / 30, 1); if (!grab) return null; if (v.r.getContext().isContextLost()) throw new Error('the graphics card gave up: film one shape at a time, with other games closed'); c2.drawImage(el, 0, 0, W, H); return small.toDataURL('image/jpeg', 0.98).slice(23);
  };
  return { gpu: v.r.getContext().getParameter(v.r.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? 7937), seat: v.yacht.seats[0], size: [el.width, el.height] };
}

const open = () => chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
for (const s of SHOTS.filter((q) => !only.length || only.includes(q.id))) {
  const br = await open(), shot = { ...s, ...(shape === 'tall' ? s.tall : {}) }, p = await br.newPage({ viewport: { width: 1280, height: 720 } }), t0 = Date.now(); p.on('pageerror', (e) => console.log(s.id, 'error', String(e).slice(0, 200)));
  await p.addInitScript(() => { const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => r((t) => { if (!window.__held) f(t); }); });
  await p.goto(`${URL0}?title=0&view=real&graphics=full&learn=0&seed=${s.seed ?? 7}&place=${s.place}&boat=${s.boat}&hour=${s.hour}&weather=${s.weather ?? 'fair'}${LOOK ? `&look=${LOOK}` : ''}`); await p.waitForFunction(() => window.game?.rides && document.getElementById('load').classList.contains('done'), null, { timeout: 120_000 }); await p.waitForTimeout(500);
  if (s.look) await p.evaluate((l) => game.view.dress?.({ ...JSON.parse(localStorage.getItem('me') ?? 'null'), ...l }), s.look);
  const info = await p.evaluate(takeOver, { s: shot, W, H, SCALE }); if (s === SHOTS[0]) console.log(info.gpu, info.size.join('x'));
  const N = Math.round(shot.secs * FPS), warm = WARM * FPS; await p.evaluate(async (n) => { for (let i = 0; i < n; i++) { window.__step(0, false); if (i % 10 === 0) await new Promise((ok) => setTimeout(ok, 0)); } }, warm);
  if (job === 'stills') { const at = [0, 0.5, 1].map((u) => Math.round(u * (N - 1))); for (let i = 0; i < N; i++) { const jpg = await p.evaluate(([u, g]) => window.__step(u, g), [i / (N - 1), at.includes(i)]); if (jpg) fs.writeFileSync(`${out}/${s.id}-${shape}-${at.indexOf(i)}.jpg`, Buffer.from(jpg, 'base64')); } }
  else { const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '8', '-preset', 'fast', '-pix_fmt', 'yuv420p', `${out}/${s.id}-${shape}.mkv`], { stdio: ['pipe', 'inherit', 'inherit'] }); for (let i = 0; i < N; i++) { const jpg = await p.evaluate((u) => window.__step(u, true), i / (N - 1)); if (!ff.stdin.write(Buffer.from(jpg, 'base64'))) await new Promise((ok) => ff.stdin.once('drain', ok)); } ff.stdin.end(); await new Promise((ok) => ff.on('close', ok)); }
  console.log(s.id, shape, `${N} pictures`, `${((Date.now() - t0) / 1000).toFixed(0)} s`, 'seat', info.seat.map((q) => +q.toFixed(2)).join(',')); await br.close(); // a fresh one each time, so memory on the card is given back
}
