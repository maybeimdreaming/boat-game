import './style.css';
import { gunzip, unpack, clamp, wrap } from './sim/world.ts';
import type { Meta, World } from './sim/world.ts';
import { DT, Sim } from './sim/sim.ts';
import { findBerths } from './sim/berths.ts';
import { KN, PROFILES, zoneLimit } from './sim/autopilot.ts';
import type { PlanFn, ProfileName } from './sim/autopilot.ts';
import { Viz } from './render/viz.ts';
import { DAY, NIGHT } from './render/theme.ts';
import { ChartMap } from './ui/map.ts';
import { chime, setSound } from './ui/sound.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const app = $('app'), root = document.documentElement, q = new URLSearchParams(location.search);
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

async function load(): Promise<World> {
  const bar = $('lbar'), [meta, bin] = await Promise.all([fetch('./data/sfbay.json').then((r) => { if (!r.ok) throw new Error(`map ${r.status}`); return r.json() as Promise<Meta>; }), (async () => {
    const r = await fetch('./data/sfbay.bin'); if (!r.ok || !r.body) throw new Error(`map ${r.status}`); const total = Number(r.headers.get('content-length')) || 1_700_000, rd = r.body.getReader(), parts: Uint8Array[] = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; bar.style.width = `${Math.min(92, (n / total) * 92)}%`; }
    return new Blob(parts as BlobPart[]).arrayBuffer();
  })()]);
  return unpack(meta, await gunzip(bin));
}

function workerPlanner(w: World): PlanFn {
  const wk = new Worker(new URL('./planner.worker.ts', import.meta.url), { type: 'module' }), wait = new Map<number, (p: number[] | null) => void>(); let id = 0;
  wk.postMessage({ grid: { w: w.w, h: w.h, dx: w.dx, dy: w.dy, clear: w.clear } });
  wk.onmessage = (e: MessageEvent<{ id: number; path: number[] | null }>) => { wait.get(e.data.id)?.(e.data.path); wait.delete(e.data.id); };
  return (...a) => new Promise((ok) => { wait.set(++id, ok); wk.postMessage({ id, q: a }); });
}

function start(world: World) {
  const sim = new Sim(world, { seed: Number(q.get('seed')) || (Math.random() * 1e6) | 0, plan: workerPlanner(world) }), ap = sim.ap;
  const home = world.meta.places.find((p) => p.n === (q.get('from') ?? store.get('last') ?? 'Sausalito') && p.mode === 'dock') ?? world.meta.places[0]; sim.startAtBerth(findBerths(world, home.x, home.y, 450, 1)[0]);
  const touch = matchMedia('(pointer: coarse)').matches, vizC = $<HTMLCanvasElement>('viz'), mapC = $<HTMLCanvasElement>('map'), viz = new Viz(vizC, sim, touch), map = new ChartMap(mapC, sim), miniC = $<HTMLCanvasElement>('mini'), mini = new ChartMap(miniC, sim, true);
  let paused = false, rate = clamp(Number(q.get('rate')) || 1, 1, 20), mode: 'day' | 'night' = (store.get('theme') as 'day') ?? 'night', sound = store.get('sound') !== 'off', trip = { t: 0, d: 0, s: 0, i: 0, hits: 0, len: 1 }, alertT = 0, evN = 0;

  const say = (m: string, info = true, ms = 3200) => { const a = $('alert'); a.textContent = m; a.classList.toggle('info', info); a.hidden = false; alertT = performance.now() + ms; if (!info) app.classList.add('takeover'); };
  const setMode = (m: 'day' | 'night') => { mode = m; root.dataset.theme = m; store.set('theme', m); viz.theme(m === 'day' ? DAY : NIGHT); map.theme(m); mini.theme(m); document.querySelector('meta[name=theme-color]')!.setAttribute('content', m === 'day' ? '#e6eaed' : '#0b0d12'); };
  const RATES = [1, 2, 5, 10, 20];
  const setRate = (r: number) => { rate = r; $('ratev').textContent = `${r}\u00d7`; };
  const setPause = (v: boolean) => { paused = v; $('pausep').setAttribute('d', v ? 'M7 4l13 8-13 8z' : 'M6 4h4v16H6zM14 4h4v16h-4z'); $('pause').setAttribute('aria-label', v ? 'Resume' : 'Pause'); };
  const showCap = () => { $<HTMLInputElement>('cap').value = String(Math.round(ap.cruiseKn)); $('capv').textContent = `${Math.round(ap.cruiseKn)} kn`; };
  const names = Object.keys(PROFILES) as ProfileName[];
  const setProfile = (p: ProfileName) => { ap.profile = p; ap.maxKn = null; store.set('profile', p); $('prof').textContent = p; for (const b of $('profs').children) b.classList.toggle('on', b.textContent === p); $<HTMLInputElement>('cap').max = String(PROFILES[p].kn); showCap(); };
  for (const p of names) { const b = document.createElement('button'); b.textContent = p; b.onclick = () => setProfile(p); $('profs').append(b); }
  const setSnd = (on: boolean) => { sound = on; setSound(on); store.set('sound', on ? 'on' : 'off'); $('bsound').textContent = on ? 'Sound on' : 'Sound off'; };
  const showMap = (v: boolean) => { app.classList.toggle('map', v); $('nav').hidden = !v; fit(); };
  setMode(mode); setRate(rate); setSnd(sound); setProfile(names.find((p) => p === store.get('profile')) ?? 'Standard');

  // ---- destinations ----
  const closeList = () => { $('places').hidden = true; };
  const go = (x: number, y: number, name = '', prefer: 'dock' | 'anchor' | null = null) => {
    const g = sim.resolve(x, y, name, prefer); closeList(); $('summary').hidden = true; if (!g) { say('The boat can\u2019t get there. Pick a spot on open water or near a pier.'); return; }
    if ((sim.moored || sim.anchor) && Math.hypot(g.x - sim.boat.x, g.y - sim.boat.y) < 25) { say('You\u2019re already here.'); return; }
    chime.tap(); sim.setDestination(g); if (!$('nav').hidden) map.fit([[sim.boat.x, sim.boat.y], [g.x, g.y]]);
  };
  map.onPick = (x, y) => { if (!$('places').hidden) closeList(); else go(x, y); };
  $('where').onclick = () => {
    const ul = $('places'); if (!ul.hidden) { closeList(); return; } ul.replaceChildren();
    for (const [p, d] of world.meta.places.map((p) => [p, Math.hypot(p.x - sim.boat.x, p.y - sim.boat.y)] as const).sort((a, b) => a[1] - b[1])) { const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'), e = document.createElement('em'); n.textContent = p.n; s.textContent = `${p.mode === 'dock' ? 'Dock' : 'Anchor'}, ${p.sub}`; e.textContent = `${(d / 1852).toFixed(1)} nmi`; b.append(n, e, s); b.onclick = () => go(p.x, p.y, p.n, p.mode); li.append(b); ul.append(li); }
    ul.hidden = false;
  };
  $('tend').onclick = () => { if (!ap.goal) return; if (ap.engaged) sim.disengage('Trip ended'); sim.setDestination(null); };
  const find = () => { showMap(true); if ($('places').hidden) $('where').click(); };
  const toggle = () => {
    if (ap.engaged) { sim.disengage(); return; } $('summary').hidden = true;
    if (!ap.goal) { find(); return; }
    const s = sim.stats; trip = { t: sim.t, d: s.distance, s: s.selfDriven, i: s.interventions, hits: s.collisions + s.groundings, len: Math.max(1, ap.remaining) }; if (sim.engage()) { setPause(false); map.follow = true; showMap(false); }
  };
  $('go').onclick = toggle; $('recent').onclick = () => { map.follow = true; map.scale = Math.max(map.scale, 0.12); map.zoomBy(1); }; $('zin').onclick = () => map.zoomBy(1.6); $('zout').onclick = () => map.zoomBy(1 / 1.6);
  $<HTMLInputElement>('cap').oninput = (e) => { const v = Number((e.target as HTMLInputElement).value); ap.setSpeedCap(v >= PROFILES[ap.profile].kn ? null : v); showCap(); };
  const step = (d: number) => setRate(RATES[clamp(RATES.findIndex((r) => r >= rate) + d, 0, RATES.length - 1)]), panel = $('settings');
  $('slow').onclick = () => step(-1); $('fast').onclick = () => step(1); $('pause').onclick = () => setPause(!paused); $('bset').onclick = $('mode').onclick = () => { panel.hidden = !panel.hidden; };
  addEventListener('pointerdown', (e) => { const n = e.target as Element; if (!panel.hidden && !n.closest('#settings, #bset, #mode')) panel.hidden = true; });
  $('btheme').onclick = () => setMode(mode === 'day' ? 'night' : 'day'); $('bsound').onclick = () => setSnd(!sound); $('bfind').onclick = find;
  $('bmap').onclick = $('thumb').onclick = () => showMap(!app.classList.contains('map'));

  // ---- manual control: keyboard, touch stick, thrusters ----
  const keys = new Set<string>(), stick = { x: 0, y: 0 }; let side = 0;
  const readKeys = () => { const k = (...c: string[]) => (c.some((v) => keys.has(v)) ? 1 : 0), m = sim.manual; m.throttle = clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') * 0.6 + (stick.y > 0 ? stick.y : stick.y * 0.6), -0.6, 1); m.rudder = clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x, -1, 1); m.sway = clamp(k('KeyE') - k('KeyQ') + side, -1, 1); };
  addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; const on = (e.target as Element).tagName; if (on === 'INPUT' || (on === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter'))) return; /* the focused control keeps its own keys */ if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); if (!e.repeat) { if (e.code === 'KeyF' || e.code === 'Space') toggle(); else if (e.code === 'KeyM') $('bmap').click(); else if (e.code === 'KeyP') setPause(!paused); else if (e.code === 'Period') step(1); else if (e.code === 'Comma') step(-1); else if (e.code === 'Escape') { closeList(); panel.hidden = true; } } keys.add(e.code); readKeys(); });
  addEventListener('keyup', (e) => { keys.delete(e.code); readKeys(); }); addEventListener('blur', () => { keys.clear(); stick.x = stick.y = side = 0; readKeys(); });
  const st = $('stick'), knob = st.firstElementChild as HTMLElement, mv = (e: PointerEvent) => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (R - (e.clientY - r.top)) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = Math.abs(x) < 0.12 ? 0 : x; stick.y = Math.abs(y) < 0.12 ? 0 : y; knob.style.transform = `translate(${x * R * 0.6}px, ${-y * R * 0.6}px)`; readKeys(); }, end = () => { stick.x = stick.y = 0; knob.style.transform = ''; readKeys(); };
  st.onpointerdown = (e) => { st.setPointerCapture(e.pointerId); mv(e); }; st.onpointermove = (e) => { if (st.hasPointerCapture(e.pointerId)) mv(e); }; st.onpointerup = st.onpointercancel = end;
  for (const b of $('thr').querySelectorAll('button')) { b.onpointerdown = () => { side = Number(b.dataset.s); readKeys(); }; b.onpointerup = b.onpointercancel = b.onpointerleave = () => { side = 0; readKeys(); }; }
  // Orbit and zoom the driving view.
  const vp = new Map<number, [number, number]>(); let vs = 0; const vspan = () => { const p = [...vp.values()]; return p.length === 2 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0; };
  vizC.onpointerdown = (e) => { vizC.setPointerCapture(e.pointerId); vp.set(e.pointerId, [e.clientX, e.clientY]); vs = vspan(); }; vizC.onpointerup = vizC.onpointercancel = (e) => { vp.delete(e.pointerId); };
  vizC.onpointermove = (e) => { const p = vp.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; vp.set(e.pointerId, [e.clientX, e.clientY]); if (vp.size === 2) { const s = vspan(); if (vs) viz.zoom = clamp((viz.zoom * vs) / s, 0.5, 5); vs = s; } else viz.drag(dx, dy); };
  vizC.addEventListener('wheel', (e) => { e.preventDefault(); viz.zoom = clamp(viz.zoom * Math.exp(e.deltaY * 0.001), 0.5, 5); }, { passive: false });

  const fit = () => { const a = vizC.parentElement!.getBoundingClientRect(), b = mapC.parentElement!.getBoundingClientRect(); if (a.width > 1 && a.height > 1) viz.resize(a.width, a.height); const card = $('trip').getBoundingClientRect(), portrait = innerWidth < innerHeight && innerWidth <= 700; map.pad = clamp(b.bottom - (portrait ? $('corner').getBoundingClientRect().top : card.top) + 8, 0, b.height * 0.7); map.resize(b.width, b.height, Math.min(devicePixelRatio, 2)); const c = miniC.parentElement!.getBoundingClientRect(); mini.resize(c.width, c.height, Math.min(devicePixelRatio, 2)); };
  const ro = new ResizeObserver(fit); ro.observe(vizC.parentElement!); ro.observe(mapC.parentElement!); ro.observe(miniC.parentElement!); fit();

  // ---- HUD ----
  const text = (id: string, v: string) => { const e = $(id); if (e.textContent !== v) e.textContent = v; }, mins = (s: number) => (s < 90 ? `${Math.round(s / 10) * 10} s` : `${Math.round(s / 60)} min`);
  // The next real change of course along the route, or the destination if it is a straight run in.
  const ARROW = { left: 'M19 20v-8a5 5 0 0 0-5-5H5M9 3L5 7l4 4', right: 'M5 20v-8a5 5 0 0 1 5-5h9M15 3l4 4-4 4', pin: 'M12 21s7-6.500 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5'.replaceAll('.500', '.5') };
  const nextTurn = (): [keyof typeof ARROW, number, string] => {
    const p = ap.path!, at = (s: number) => { const v = p.at(clamp(s, 0, p.length)); return Math.atan2(v[2], v[3]); };
    for (let s = ap.s + 40; s < p.length - 150; s += 30) { const d = wrap(at(s + 160) - at(s)); if (Math.abs(d) > 0.5) return [d < 0 ? 'left' : 'right', s + 80 - ap.s, d < 0 ? 'Turn to port' : 'Turn to starboard']; }
    return ['pin', ap.remaining, ap.goal!.name];
  };
  const dist = (m: number) => (m < 185 ? `${Math.round(m / 10) * 10} m` : `${(m / 1852).toFixed(1)} nmi`);
  const hud = () => {
    const b = sim.boat, sh = Math.sin(b.h), ch = Math.cos(b.h), fwd = b.vx * sh + b.vy * ch, parked = !!(sim.moored || sim.anchor) && !ap.engaged, e = sim.env(), clr = world.clearance(b.x, b.y), lim = zoneLimit(clr);
    text('speed', String(Math.round(sim.speedKn))); const gear = parked ? 'P' : fwd < -0.25 ? 'R' : ap.engaged || b.throttle > 0.03 ? 'D' : 'N'; for (const g of $('gear').children) g.classList.toggle('on', (g as HTMLElement).dataset.g === gear);
    const pct = Math.round(sim.charge * 100); text('bpct', `${pct}%`); $('bfill').style.width = `${pct}%`; $('batt').classList.toggle('low', pct < 15);
    app.classList.toggle('engaged', ap.engaged); app.classList.toggle('follow', map.follow); text('sd', ap.engaged ? 'Self-Driving' : parked ? (sim.moored ? 'Docked' : 'Anchored') : 'Manual');
    text('zone', lim <= 5 ? 'Harbor' : lim <= 8 ? 'Near shore' : lim <= 14 ? 'Coastal' : 'Open water'); text('stv', `${(sim.streak / 1852).toFixed(1)} nmi`); $('limit').hidden = parked || lim >= 40; text('limitv', String(lim)); $('lnav').classList.toggle('on', mode === 'night' && !parked); $('lanc').classList.toggle('on', !!sim.anchor);
    text('clock', new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })); text('depth', `${Math.max(0, world.depth(b.x, b.y)).toFixed(1)} m`); text('cur', `${(Math.hypot(e.cx, e.cy) / KN).toFixed(1)} kn`); text('wind', `${(Math.hypot(e.wx, e.wy) / KN).toFixed(0)} kn`);
    const rot = (id: string, x: number, y: number) => { ($(id) as unknown as SVGElement).style.transform = `rotate(${wrap(Math.atan2(x, y) - b.h)}rad)`; }; rot('curA', e.cx, e.cy); rot('windA', e.wx, e.wy);
    text('stat', paused ? 'Paused' : ap.engaged ? ap.status : ap.status === 'No safe route' ? ap.status : ap.goal ? 'Ready to go' : sim.moored ? 'Docked' : sim.anchor ? 'At anchor' : 'You have the helm'); text('det', ap.engaged ? ap.detail || ap.goal?.name || '' : ap.goal ? (ap.goal.mode === 'dock' ? 'Will dock on arrival' : ap.goal.mode === 'anchor' ? 'Will anchor on arrival' : 'Will hold position on arrival') : parked ? 'Pick a destination to start' : touch ? 'Steer with the stick' : 'W A S D to drive, Q E to side-step');
    const run = ap.engaged && ap.path; $('next').hidden = !run; if (run) { const [k, d, n] = nextTurn(); $('nextp').setAttribute('d', ARROW[k]); text('nextd', dist(d)); text('nextn', n); }
    $('progv').style.width = run ? `${clamp(1 - ap.remaining / trip.len, 0, 1) * 100}%` : '0';
    text('go', ap.engaged ? 'Take Over' : ap.goal ? 'Start Self-Driving' : 'Where to?'); $('tend').hidden = !ap.goal; $('touch').hidden = !touch || ap.engaged || (parked && !!ap.goal) || !$('nav').hidden;
    if (ap.goal) { const s = ap.eta(), at = new Date(Date.now() + (s * 1000) / rate); text('tname', ap.goal.name); text('tat', ap.path ? at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Planning route'); text('tleft', ap.path ? `${mins(s)}  ${dist(ap.remaining)}` : ''); text('tbat', ap.path ? `${Math.max(1, Math.round((sim.charge - ap.remaining / 65_000) * 100))}% on arrival` : ''); }
    else { text('tat', 'No destination'); text('tleft', ''); text('tname', 'Tap the map or search'); text('tbat', ''); }
    if (!$('alert').hidden && performance.now() > alertT) { $('alert').hidden = true; app.classList.remove('takeover'); }
  };
  const summary = (title: string) => {
    const s = sim.stats, d = s.distance - trip.d, self = d > 1 ? ((s.selfDriven - trip.s) / d) * 100 : 100, box = $('summary'), h = document.createElement('h2'), dl = document.createElement('dl'), b = document.createElement('button'); h.textContent = title;
    for (const [k, v] of [['Distance', `${(d / 1852).toFixed(1)} nmi`], ['Time under way', mins(sim.t - trip.t)], ['Self-driven', `${Math.floor(self + 0.01)}%`], ['Interventions', String(s.interventions - trip.i)], ['Contacts', String(s.collisions + s.groundings - trip.hits)]]) { const a = document.createElement('dt'), c = document.createElement('dd'); a.textContent = k; c.textContent = v; dl.append(a, c); }
    b.textContent = 'Next destination'; b.onclick = () => { box.hidden = true; find(); }; box.replaceChildren(h, dl, b); box.hidden = false;
  };
  const events = () => {
    if (evN > sim.events.length) evN = 0;
    for (; evN < sim.events.length; evN++) { const { type, msg } = sim.events[evN];
      if (type === 'engage') chime.engage(); else if (type === 'disengage') { chime.disengage(); say(msg, true, 2200); } else if (type === 'takeover') { chime.alert(); say(msg, false, 6000); } else if (type === 'collision' || type === 'ground') { chime.alert(); say(msg, false, 3500); } else if (type === 'arrived') { chime.arrive(); setRate(1); const p = world.meta.places.find((v) => msg.endsWith(v.n) && v.mode === 'dock'); if (p) store.set('last', p.n); summary(msg); } else say(msg); }
  };

  // ---- loop ----
  let last = performance.now(), acc = 0, hudT = 0, mapT = 0; const prev = { x: sim.boat.x, y: sim.boat.y, h: sim.boat.h };
  const frame = (now: number) => {
    requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!paused) acc += dt * rate; let n = 0; const b = sim.boat;
    while (acc >= DT) { prev.x = b.x; prev.y = b.y; prev.h = b.h; sim.step(); acc -= DT; if (++n >= 80) { acc = 0; break; } }
    const a = acc / DT, pose = { x: prev.x + (b.x - prev.x) * a, y: prev.y + (b.y - prev.y) * a, h: prev.h + wrap(b.h - prev.h) * a };
    viz.render(pose, (a - 1) * DT, dt); if ((mapT += dt) > 0.05) { mapT = 0; mini.draw(pose); if (!$('nav').hidden) map.draw(pose); } events(); if ((hudT += dt) > 0.09) { hudT = 0; hud(); }
  };
  mini.draw(prev); hud(); requestAnimationFrame(frame);
  if (q.get('to')) { const p = world.meta.places.find((v) => v.n === q.get('to')); if (p) { go(p.x, p.y, p.n, p.mode); if (q.has('go')) toggle(); } }
  Object.assign(window, { game: { sim, viz, map } }); // handy from the console
}

load().then((w) => { $('lbar').style.width = '100%'; requestAnimationFrame(() => { start(w); $('load').classList.add('done'); }); }).catch((e) => { console.error(e); $('load').classList.add('err'); $('lmsg').textContent = 'The map didn\u2019t load. Check your connection and reload.'; });

// ---- installable, offline-capable app ----
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js');
let prompt: (Event & { prompt(): Promise<void> }) | null = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e as typeof prompt; $('binst').hidden = false; });
$('binst').onclick = async () => { await prompt?.prompt(); prompt = null; $('binst').hidden = true; };
