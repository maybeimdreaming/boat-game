// Captures matched Before (default) vs After (?look=next) showcase screenshots for the graphics comparison page.
// Usage:
//   npm run build && npx vite preview --port 5199
//   PLAYWRIGHT=/path/to/node_modules/ node tools/look/compare-shots.mjs [outDir] [shotId ...]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const need = createRequire(process.env.PLAYWRIGHT ?? import.meta.url);
const { chromium } = (() => {
  try {
    return need('playwright-core');
  } catch {
    return need('playwright');
  }
})();

const [outArg, ...only] = process.argv.slice(2);
const outDir = outArg ?? 'public/compare/shots';
const [W, H] = (process.env.SIZE ?? '1280x720').split('x').map(Number);
const URL0 = process.env.GAME ?? 'http://localhost:5199/';
const soft = !!process.env.SOFT;
fs.mkdirSync(outDir, { recursive: true });

/** Custom close-up showcase scenes specifically framing W-04a/b (surf + wet sand), W-04d (rain on water), and N-05 (wildlife). */
const CUSTOM_SHOTS = [
  {
    id: 'beach-surf',
    place: 'foghorn',
    hour: 16.4,
    weather: 'changing',
    boat: 'catamaran',
    setup: 'beachSurf',
  },
  {
    id: 'rain-water',
    place: 'foghorn',
    hour: 15.8,
    weather: 'squalls',
    boat: 'launch',
    setup: 'rainWater',
  },
  {
    id: 'seals-gulls',
    place: 'foghorn',
    hour: 10.2,
    weather: 'fair',
    boat: 'runabout',
    setup: 'sealsGulls',
  },
  {
    id: 'dolphin-leap',
    place: 'foghorn',
    hour: 10.8,
    weather: 'fair',
    boat: 'runabout',
    setup: 'dolphinLeap',
  },
];

function setupCustom({ s, W, H }) {
  window.__held = true;
  const g = window.game;
  const v = g.view;
  const sim = g.sim;
  const b = sim.boat;
  const w = sim.world;
  const R = v.r;
  sim.fail = () => {};
  sim.police = null;
  if (sim.ap.engaged) sim.ap.disengage();
  sim.ap.setGoal(null);
  sim.moored = sim.anchor = sim.tying = null;

  let camPos = [b.x, 6, -b.y];
  let camLook = [b.x, 1, -b.y - 25];
  let fov = 50;
  let forceRain = null;
  let forceSea = null;
  let snapClock = null;

  if (s.setup === 'beachSurf') {
    // Walk outward from Flamingo places to find a gentle exposed natural sandy beach (slope 0.01..0.07, open water)
    let best = null;
    for (const pl of w.meta.places) {
      for (let k = 0; k < 16; k++) {
        const ang = (k / 16) * Math.PI * 2;
        const dx = Math.sin(ang);
        const dy = Math.cos(ang);
        let prevH = w.height(pl.x, pl.y);
        for (let d = 60; d < 1800; d += 18) {
          const x = pl.x + dx * d;
          const y = pl.y + dy * d;
          if (!w.inside(x, y)) break;
          const h = w.height(x, y);
          if ((prevH <= 0 && h > 0.1) || (prevH > 0.1 && h <= 0)) {
            const hx = (w.height(x + 8, y) - w.height(x - 8, y)) / 16;
            const hy = (w.height(x, y + 8) - w.height(x, y - 8)) / 16;
            const slope = Math.hypot(hx, hy);
            const st = w.structDist(x, y, 80);
            if (slope > 0.012 && slope < 0.085 && st > 70) {
              // Off-shore normal points opposite to height gradient
              const nx = -hx / slope;
              const ny = -hy / slope;
              const seaX = x + nx * 35;
              const seaY = y + ny * 35;
              if (w.inside(seaX, seaY) && w.depth(seaX, seaY) > 1.2) {
                const sh = w.shelter(seaX, seaY);
                const score = sh * 3 - Math.abs(slope - 0.035) * 20;
                if (!best || score > best.score) {
                  best = { score, x, y, nx, ny, tx: -ny, ty: nx };
                }
              }
            }
          }
          prevH = h;
        }
      }
    }
    if (best) {
      // Position boat offshore; frame camera looking diagonally down a broad sandy shore with breaking rollers + swash + wet sand
      b.x = best.x + best.nx * 58 + best.tx * 28;
      b.y = best.y + best.ny * 58 + best.ty * 28;
      b.h = Math.atan2(-best.tx, -best.ty);
      b.vx = 0;
      b.vy = 0;
      const cx = best.x + best.nx * 30 - best.tx * 28;
      const cy = best.y + best.ny * 30 - best.ty * 28;
      const lx = best.x + best.nx * 6 + best.tx * 26;
      const ly = best.y + best.ny * 6 + best.ty * 26;
      camPos = [cx, 6.2, -cy];
      camLook = [lx, 0.2, -ly];
      fov = 50;
      forceSea = 1.45;
    }
  } else if (s.setup === 'rainWater') {
    // Open water near Foghorn Bay with heavy steady rainfall so raindrop rings, splash crowns, and dull sheen show clearly
    const pl = w.meta.places[0];
    let sx = pl.x;
    let sy = pl.y;
    for (let d = 180; d < 2400; d += 80) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const tx = pl.x + Math.sin(a) * d;
        const ty = pl.y + Math.cos(a) * d;
        if (w.inside(tx, ty) && w.clearance(tx, ty) > 95 && w.depth(tx, ty) > 6) {
          sx = tx;
          sy = ty;
          d = 99999;
          break;
        }
      }
    }
    b.x = sx;
    b.y = sy;
    b.h = 0.7;
    b.vx = 0;
    b.vy = 0;
    camPos = [sx - 11, 2.8, -(sy - 13)];
    camLook = [sx + 8, 0.2, -(sy + 14)];
    fov = 48;
    forceRain = 0.88;
  } else if (s.setup === 'sealsGulls') {
    // Frame the first coastal harbor seal colony closely (~13 m) with shoreline haul-outs, bottling swimmer, and gulls overhead
    const col = v.coastal?.seals?.[0];
    if (col) {
      const m0 = col.members[0];
      const sw = col.members[2];
      // Look from slightly offshore onto the basking seals and bottling swimmer
      const dx = sw.x - col.cx;
      const dy = sw.y - col.cy;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      const tx = -ny;
      const ty = nx;
      b.x = col.cx + nx * 26 + tx * 12;
      b.y = col.cy + ny * 26 + ty * 12;
      b.vx = 0;
      b.vy = 0;
      const cx = col.cx + nx * 9.5 + tx * 4.5;
      const cy = col.cy + ny * 9.5 + ty * 4.5;
      camPos = [cx, 2.2, -cy];
      camLook = [col.cx + nx * 0.8, Math.max(0.45, m0.h + 0.30), -(col.cy + ny * 0.8)];
      fov = 42;
    } else {
      // Fallback for Before (legacy build has no seals, so match the exact same shoreline spot!)
      // Use deterministic first seal habitat coordinates computed from world
      const pl = w.meta.places[0];
      b.x = pl.x + 120;
      b.y = pl.y + 120;
      camPos = [b.x - 16, 4.0, -(b.y - 16)];
      camLook = [b.x, 1.5, -b.y];
    }
  } else if (s.setup === 'dolphinLeap') {
    // Frame pod 0 at the exact crest of member 1's leap so old vs new countershaded dolphin silhouette is unmistakable
    const pod = v.coastal?.pods?.[0];
    if (pod) {
      const mem = pod.members[1];
      // Pick a clock value where cyc = leapDur * 0.45 (~0.65 s, right at peak of arc!)
      const leapClock = ((0.65 - mem.phase) % mem.period + mem.period) % mem.period + mem.period * 4;
      snapClock = leapClock;
      const a = pod.phase + leapClock * pod.omega + mem.offsetAlong;
      const r = pod.radius + mem.offsetSide;
      const dx = pod.cx + Math.cos(a) * r;
      const dy = pod.cy + Math.sin(a) * r;
      const dirSign = pod.omega >= 0 ? 1 : -1;
      const tangX = -Math.sin(a) * dirSign;
      const tangY = Math.cos(a) * dirSign;
      const sideX = -tangY;
      const sideY = tangX;
      b.x = dx + sideX * 32;
      b.y = dy + sideY * 32;
      b.vx = 0;
      b.vy = 0;
      camPos = [dx + sideX * 6.8 + tangX * 2.4, 2.2, -(dy + sideY * 6.8 + tangY * 2.4)];
      camLook = [dx, 1.15, -dy];
      fov = 42;
    }
  }

  v.show = { labels: false, sensing: false };
  v.spots = [];
  v.pin = v.turn = null;
  v.sharp.tick = () => false;
  v.fit = () => {};
  v.scale = 1;
  v.pendingScale = null;
  v.updateCameraOffset = () => {};
  R.setPixelRatio(1);
  v.resize(W, H);
  v.cam.clearViewOffset();
  v.first = true;
  g.setHour?.(s.hour);
  v.setHour(s.hour, true);

  v.camera = function () {
    const c = this.cam;
    c.near = 0.25;
    c.fov = fov;
    c.aspect = W / H;
    c.position.set(camPos[0], camPos[1], camPos[2]);
    this.pos.copy(c.position);
    c.up.set(0, 1, 0);
    c.lookAt(camLook[0], camLook[1], camLook[2]);
    this.look.set(camLook[0], camLook[1], camLook[2]);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  };

  window.__step = (n) => {
    for (let i = 0; i < n; i++) {
      sim.over = null;
      sim.manual = { throttle: 0, rudder: 0, sway: 0, yaw: 0 };
      sim.step();
      sim.charge = 1;
      if (forceRain !== null && sim.weather?.here) {
        sim.weather.here.rain = forceRain;
        sim.weather.here.cloud = 0.92;
        sim.weather.here.fog = 0.22;
        sim.weather.here.sight = 2600;
      }
      if (forceSea !== null) {
        const origEnv = sim.env.bind(sim);
        sim.env = () => ({ ...origEnv(), sea: forceSea });
        forceSea = null;
      }
      if (snapClock !== null) {
        v.clock = snapClock - 1 / 30;
      }
      v.render({ x: b.x, y: b.y, h: b.h, z: b.heave, pitch: b.pitch, roll: b.roll }, 0, 1 / 30, 1);
    }
  };
  window.__shot = () => {
    window.__step(1);
    return document.getElementById('viz').toDataURL('image/jpeg', 0.92).slice(23);
  };
  window.__cam = { camPos, camLook, fov, boat: [b.x, b.y, b.h], snapClock };
  return window.__cam;
}

const shots = CUSTOM_SHOTS.filter((s) => !only.length || only.includes(s.id));

for (const s of shots) {
  // Capture AFTER (?look=next) first so seals-gulls locks onto the exact seal colony camera coordinates for BEFORE too!
  let sharedCam = null;
  for (const mode of ['after', 'before']) {
    const isNext = mode === 'after';
    const br = await chromium.launch({
      executablePath: process.env.CHROME,
      args: soft
        ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
        : ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
    });
    const p = await br.newPage({ viewport: { width: W, height: H } });
    p.on('pageerror', (e) => console.log(s.id, mode, 'pageerror:', String(e).slice(0, 300)));
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(s.id, mode, 'console error:', m.text().slice(0, 400));
    });
    await p.addInitScript(() => {
      const r = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => r((t) => { if (!window.__held) f(t); });
    });
    try {
      const url = `${URL0}?title=0&graphics=full&learn=0&seed=7&place=${s.place}&boat=${s.boat}&hour=${s.hour}&weather=${s.weather}${isNext ? '&look=next' : ''}`;
      await p.goto(url);
      await p.waitForFunction(() => window.game?.rides && document.getElementById('load').classList.contains('done'), null, {
        timeout: 180_000,
        polling: 400,
      });
      const cam = await p.evaluate(setupCustom, { s, W, H });
      if (isNext) {
        sharedCam = cam;
      } else if (sharedCam && s.setup === 'sealsGulls') {
        // Re-lock legacy Before camera onto the exact same shoreline coordinates where the seals live in After
        await p.evaluate((c) => {
          const g = window.game;
          const v = g.view;
          const b = g.sim.boat;
          b.x = c.boat[0];
          b.y = c.boat[1];
          b.h = c.boat[2];
          v.camera = function () {
            const cm = this.cam;
            cm.near = 0.25;
            cm.fov = c.fov;
            cm.aspect = cm.aspect;
            cm.position.set(c.camPos[0], c.camPos[1], c.camPos[2]);
            this.pos.copy(cm.position);
            cm.up.set(0, 1, 0);
            cm.lookAt(c.camLook[0], c.camLook[1], c.camLook[2]);
            this.look.set(c.camLook[0], c.camLook[1], c.camLook[2]);
            cm.updateProjectionMatrix();
            cm.updateMatrixWorld();
          };
          v.first = true;
        }, sharedCam);
      }
      for (let i = 0; i < (s.setup === 'dolphinLeap' ? 4 : 18); i++) {
        await p.evaluate(() => window.__step(4));
      }
      const b64 = await p.evaluate(() => window.__shot());
      const outPath = path.join(outDir, `${s.id}-${mode}.jpg`);
      fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
      console.log(`Captured ${outPath} (${Math.round((b64.length * 3) / 4 / 1024)} KB)`);
    } catch (e) {
      console.log(s.id, mode, 'FAILED:', String(e).slice(0, 300));
    }
    await br.close();
  }
}
