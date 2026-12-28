// The chart panel: a 2D map drawn from the same elevation grid the boat uses. Drag, pinch, wheel, tap to set a destination.
import { colors, type Fleet } from '../fleet.ts';
import { stations } from '../sim/stations.ts';
import { isThing } from '../sim/traffic.ts';
import { clamp } from '../sim/world.ts';
import type { Sim } from '../sim/sim.ts';

const PAL = {
  day: { deep: [170, 199, 217], shoal: [205, 222, 230], flat: [214, 226, 219], low: [240, 240, 236], high: [226, 229, 222], pier: '#8d979e', text: '#5b6670', water: '#4e748c', halo: 'rgba(255,255,255,.75)', path: '#2467f4', ghost: '#7a858e', own: '#2467f4', bridge: '#8d979e' },
  night: { deep: [20, 30, 39], shoal: [31, 45, 56], flat: [38, 50, 54], low: [44, 48, 52], high: [54, 59, 64], pier: '#7d8790', text: '#aab4bc', water: '#6f91a8', halo: 'rgba(14,17,20,.7)', path: '#4a8bff', ghost: '#8c98a2', own: '#4a8bff', bridge: '#8c98a2' },
};

export class ChartMap {
  fleet?: Fleet;
  onPick: (x: number, y: number) => void = () => {};
  /** Schlooper's little boat with its sock for a flag, about 18 units across. */
  private sloop(g: CanvasRenderingContext2D) { g.fillStyle = g.strokeStyle = '#23262d'; g.beginPath(); g.moveTo(-8.4, 0.5); g.lineTo(8.4, 0.5); g.quadraticCurveTo(7, 7, 2.6, 7); g.lineTo(-3.2, 7); g.quadraticCurveTo(-7.4, 7, -8.4, 0.5); g.fill(); g.lineWidth = 1.7; g.beginPath(); g.moveTo(-4.6, 0.5); g.lineTo(-4.6, -7.4); g.lineTo(1.6, -7.4); g.quadraticCurveTo(3.2, -7.2, 3, -4.4); g.moveTo(1.4, -5.2); g.lineTo(-4.6, -5.2); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(1, 1.8, 1.9, 0, 7); g.arc(5.2, 1.6, 1.5, 0, 7); g.fill(); }
  /** People waiting to be picked up. `ask` marks a request without an answer yet, which pulses. */
  waiting: () => readonly { at: { x: number; y: number }; ask: boolean; /** A harbor having a busy spell. */ hot?: boolean }[] = () => [];
  /** Pixels at the bottom covered by cards; the map centres itself in what is left. */
  pad = 0; private photo: CanvasImageSource | null = null; sat = false;
  x = 0; y = 0; scale = 0.06; follow = true; private sim: Sim; private c: HTMLCanvasElement; private g: CanvasRenderingContext2D; private w = 1; private h = 1; private dpr = 1; private pal = PAL.day; private base = document.createElement('canvas'); private img: ImageData | null = null; private bx = 0; private by = 0; private bs = 0; private brs = 1; private stale = true; private rebuildAt = 0; private lastRebuild = -1e9; private ptr = new Map<number, [number, number]>(); private moved = 0; private pinch = 0; private fitted = false; private mini: boolean; private marinaCache: { w: Sim['world']; names: Set<string> } | null = null;

  constructor(c: HTMLCanvasElement, sim: Sim, mini = false) {
    this.c = c; this.mini = mini; this.sim = sim; this.g = c.getContext('2d')!; if (mini) return;
    c.addEventListener('pointerdown', (e) => { try { c.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } this.ptr.set(e.pointerId, [e.offsetX, e.offsetY]); if (this.ptr.size === 1) this.moved = 0; this.pinch = this.pinchInfo()[0]; });
    c.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p) return; const dx = e.offsetX - p[0], dy = e.offsetY - p[1]; this.moved += Math.hypot(dx, dy); this.ptr.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (this.moved > 6) { this.follow = false; this.x -= dx / this.scale / this.ptr.size; this.y += dy / this.scale / this.ptr.size; this.rebuildAt = performance.now() + 180; }
      if (this.ptr.size === 2) { const [s, mx, my] = this.pinchInfo(); if (this.pinch) { this.follow = false; this.zoomAt(s / this.pinch, mx, my); } this.pinch = s; this.moved = 99; }
    });
    const up = (e: PointerEvent) => { const had = this.ptr.delete(e.pointerId); if (had && e.type === 'pointerup' && this.moved <= 6 && !this.ptr.size) this.onPick(...this.world(e.offsetX, e.offsetY)); if (!this.ptr.size && this.moved > 6) this.rebuildAt = performance.now() + 90; this.pinch = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
  }
  clearPointers() { this.ptr.clear(); this.pinch = 0; this.moved = 0; }
  private pinchInfo(): [number, number, number] {
    if (this.ptr.size !== 2) return [0, this.w / 2, (this.h - this.pad) / 2];
    const it = this.ptr.values(), a = it.next().value!, b = it.next().value!;
    return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  }
  // Let a small display show the entire region, including long trips between lakes.
  // On tall phones, leave room above the chart for the helm and zoom buttons.
  private overviewTop() { return clamp(this.h - this.pad - this.w * 0.78, 0, 188); }
  private overviewScale() {
    const { halfX, halfY } = this.sim.world;
    return Math.min(0.025, 0.47 * this.w / halfX, 0.47 * Math.max(1, this.h - this.pad - this.overviewTop()) / halfY);
  }
  zoomAt(f: number, px: number, py: number) {
    const [wx, wy] = this.world(px, py), overview = this.overviewScale();
    this.scale = clamp(this.scale * f, overview, 3);
    if (f < 1 && this.scale === overview && overview < 0.025) {
      this.follow = false; this.x = 0; this.y = this.overviewTop() / (2 * overview);
    } else if (!this.follow) {
      const [nx, ny] = this.world(px, py); this.x += wx - nx; this.y += wy - ny;
    }
    this.rebuildAt = performance.now() + 180;
  }
  /** Slides the chart by so many pixels, for a controller. */
  pan(dx: number, dy: number) { this.follow = false; this.x += dx / this.scale; this.y -= dy / this.scale; this.rebuildAt = performance.now() + 180; }
  zoomBy(f: number) { this.zoomAt(f, this.w / 2, (this.h - this.pad) / 2); }
  private world(px: number, py: number): [number, number] { return [this.x + (px - this.w / 2) / this.scale, this.y - (py - (this.h - this.pad) / 2) / this.scale]; }
  /** Real aerial photography for the land, covering the whole chart. */
  setPhoto(p: CanvasImageSource | null, on: boolean) { this.photo = p; this.sat = on && !!p; this.stale = true; }
  private night = false;
  theme(n: 'day' | 'night') { this.night = n === 'night'; this.pal = PAL[n]; this.stale = true; }
  resize(w: number, h: number, dpr: number) {
    if (w < 2 || h < 2) return;
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (this.fitted && this.c.width === W && this.c.height === H && Math.abs(this.w - w) < 0.5 && Math.abs(this.h - h) < 0.5 && this.dpr === dpr) return;
    this.w = w; this.h = h; this.dpr = dpr; this.c.width = W; this.c.height = H; this.stale = true;
    if (!this.fitted) { this.fitted = true; this.scale = this.mini ? 0.07 : clamp(Math.max(w, h) / 13000, 0.03, 0.2); }
  }
  redraw() { this.stale = true; }
  /** Where a point on the chart falls on screen. */
  at(x: number, y: number): [number, number] { return [(x - this.x) * this.scale + this.w / 2, (this.y - y) * this.scale + (this.h - this.pad) / 2]; }
  /** Frames a whole trip. */
  fit(pts: [number, number][], pad = 70) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, y] of pts) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } this.follow = false; this.x = (a + b) / 2; this.y = (c + d) / 2; this.scale = clamp(Math.min((this.w - pad * 2) / Math.max(200, b - a), Math.max(60, this.h - this.pad - pad * 2) / Math.max(200, d - c)), this.overviewScale(), 1); this.stale = true; }

  private rebuild(now = performance.now()) {
    const w = this.sim.world, over = 1.45, sat = this.sat && !!this.photo, rs = sat || this.mini ? 1 : 0.5;
    const W = Math.max(2, Math.ceil(this.w * over * rs)), H = Math.max(2, Math.ceil((this.h * over + this.pad) * rs));
    if (this.base.width !== W || this.base.height !== H) { this.base.width = W; this.base.height = H; this.img = null; }
    const q = this.base.getContext('2d')!;
    const img = (this.img ??= typeof ImageData !== 'undefined' ? new ImageData(W, H) : q.createImageData(W, H)), d = img.data, p = this.pal;
    this.bx = this.x; this.by = this.y; this.bs = this.scale; this.brs = rs;
    const st = 1 / (this.scale * rs), e = Math.max(12, st);
    const [l0, l1, l2] = p.low, [h0, h1, h2] = p.high, [f0, f1, f2] = p.flat, [s0, s1, s2] = p.shoal, [d0, d1, d2] = p.deep;
    const dh0 = h0 - l0, dh1 = h1 - l1, dh2 = h2 - l2, dd0 = d0 - s0, dd1 = d1 - s1, dd2 = d2 - s2;
    for (let j = 0, i = 0; j < H; j++) { const y = this.y - (j - H / 2) * st; for (let k = 0; k < W; k++, i += 4) {
      const x = this.x + (k - W / 2) * st; let z = -30; if (w.inside(x, y)) z = w.height(x, y);
      if (sat && z > -0.6) { d[i + 3] = 0; continue; }
      let r: number, g: number, b: number, m = 1;
      if (z > 0) { const t = Math.min(1, z / 120); m = clamp(1 + (w.height(x + e, y - e) - z) / e * -0.32, 0.86, 1.08); r = l0 + dh0 * t; g = l1 + dh1 * t; b = l2 + dh2 * t; }
      else if (z > -1.9) { r = f0; g = f1; b = f2; }
      else { const t = clamp((-z - 1.9) / 14, 0, 1); r = s0 + dd0 * t; g = s1 + dd1 * t; b = s2 + dd2 * t; }
      d[i] = r * m; d[i + 1] = g * m; d[i + 2] = b * m; d[i + 3] = 255; } }
    q.putImageData(img, 0, 0);
    if (sat) { q.globalCompositeOperation = 'destination-over'; q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high'; if (this.night) q.filter = 'brightness(.5) saturate(.8)'; q.drawImage(this.photo!, W / 2 + (-w.halfX - this.x) * this.scale * rs, H / 2 - (w.halfY - this.y) * this.scale * rs, w.halfX * 2 * this.scale * rs, w.halfY * 2 * this.scale * rs); q.filter = 'none'; q.fillStyle = `rgb(${p.low})`; q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'source-over'; }
    this.stale = false; this.lastRebuild = now;
  }

  private needsRebuild(now: number): boolean {
    if (this.stale || this.bs <= 0) return true;
    const baseCssW = this.base.width / this.brs, baseCssH = this.base.height / this.brs;
    const dx = Math.abs(this.x - this.bx) * this.bs, dy = Math.abs(this.y - this.by) * this.bs;
    const limX = Math.max(1, baseCssW - this.w), limY = Math.max(1, baseCssH - this.h - this.pad);
    const active = this.ptr.size > 0 || now < this.rebuildAt;
    const since = now - this.lastRebuild;
    if (active) {
      // Keep drawing scaled/shifted backing canvas smoothly during continuous zoom/pan gestures; only refresh mid-gesture on extreme drift/scale after cooldown.
      const ratio = this.scale / this.bs;
      const extremeZoom = ratio > 2.4 || ratio < 1 / 2.4;
      const extremePan = dx > limX * 0.65 || dy > limY * 0.65;
      return (extremeZoom || extremePan) && since >= 220;
    }
    const panned = dx > limX * 0.47 || dy > limY * 0.47;
    const zoomed = this.bs !== this.scale && now >= this.rebuildAt;
    return (panned || zoomed) && (since >= 220 || dx > limX * 0.6 || dy > limY * 0.6 || zoomed);
  }

  private marinaNames(): Set<string> {
    const w = this.sim.world;
    if (!this.marinaCache || this.marinaCache.w !== w) {
      this.marinaCache = { w, names: new Set(stations(w).filter((s) => s.marina).map((s) => s.name)) };
    }
    return this.marinaCache.names;
  }

  private roundedBox(g: CanvasRenderingContext2D, r: number, cr: number) {
    g.beginPath();
    g.moveTo(-r + cr, -r);
    g.lineTo(r - cr, -r);
    g.quadraticCurveTo(r, -r, r, -r + cr);
    g.lineTo(r, r - cr);
    g.quadraticCurveTo(r, r, r - cr, r);
    g.lineTo(-r + cr, r);
    g.quadraticCurveTo(-r, r, -r, r - cr);
    g.lineTo(-r, -r + cr);
    g.quadraticCurveTo(-r, -r, -r + cr, -r);
  }

  /** Distinct electric-blue boathouse badge with gold outer ring and white garage silhouette for Full-Service Marinas. */
  private drawMarina(g: CanvasRenderingContext2D, x: number, y: number, mini: boolean) {
    const s = mini ? 0.72 : 1;
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    this.roundedBox(g, 9.6, 3.8);
    g.fillStyle = 'rgba(15, 23, 42, 0.36)';
    g.fill();
    this.roundedBox(g, 8.2, 3.2);
    g.fillStyle = '#2563eb';
    g.fill();
    g.strokeStyle = '#f5b83d';
    g.lineWidth = 2.3;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -5.2);
    g.lineTo(5.2, -0.6);
    g.lineTo(4.0, -0.6);
    g.lineTo(4.0, 4.6);
    g.lineTo(1.8, 4.6);
    g.lineTo(1.8, 0.8);
    g.lineTo(-1.8, 0.8);
    g.lineTo(-1.8, 4.6);
    g.lineTo(-4.0, 4.6);
    g.lineTo(-4.0, -0.6);
    g.lineTo(-5.2, -0.6);
    g.lineTo(0, -5.2);
    g.fill();
    g.restore();
  }

  draw(pose: { x: number; y: number; h: number }) {
    const { g, sim } = this; let pal = this.pal; const now = performance.now(), ap = sim.ap; if (this.follow) { this.x = pose.x; this.y = pose.y; }
    if (this.needsRebuild(now)) this.rebuild(now);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.imageSmoothingEnabled = true; const X = (x: number) => (x - this.x) * this.scale + this.w / 2, Y = (y: number) => (this.y - y) * this.scale + (this.h - this.pad) / 2, k = this.scale / (this.bs * this.brs), bw = this.base.width * k, bh = this.base.height * k;
    g.fillStyle = `rgb(${pal.deep})`; g.fillRect(0, 0, this.w, this.h); g.drawImage(this.base, X(this.bx) - bw / 2, Y(this.by) - bh / 2, bw, bh);
    // At regional scale, distinguish the edge of the chart from open water.
    if (!this.mini && this.scale < 0.025) {
      const { halfX, halfY } = sim.world;
      g.fillStyle = this.night ? '#101418' : '#e0e6e9';
      g.beginPath(); g.rect(0, 0, this.w, this.h);
      g.rect(X(-halfX), Y(halfY), 2 * halfX * this.scale, 2 * halfY * this.scale);
      g.fill('evenodd');
    }
    const vis = (x: number, y: number, m = 40) => { const a = X(x), b = Y(y); return a > -m && b > -m && a < this.w + m && b < this.h + m; }; g.lineCap = g.lineJoin = 'round';
    for (const c of sim.weather?.cells ?? []) { const on = clamp(Math.min(c.age, c.life - c.age) / 60, 0, 1), a = X(c.x), b = Y(c.y), r = c.r * 1.15 * this.scale; if (on <= 0 || !vis(c.x, c.y, r)) continue; const q = g.createRadialGradient(a, b, 0, a, b, r), col = c.k === 'squall' ? '86,72,196' : this.night ? '150,160,172' : '118,128,138'; q.addColorStop(0, `rgba(${col},${0.62 * on})`); q.addColorStop(0.6, `rgba(${col},${0.42 * on})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); }
    if (this.scale > 0.05) { g.strokeStyle = pal.pier; g.beginPath(); for (const s of sim.world.segs) if (s.s.k !== 'ruin' && vis(s.ax, s.ay)) { g.moveTo(X(s.ax), Y(s.ay)); g.lineTo(X(s.bx), Y(s.by)); } g.lineWidth = clamp(3 * this.scale, 0.7, 5); g.stroke(); }
    g.strokeStyle = pal.bridge; g.lineWidth = clamp(24 * this.scale, 1.5, 12); for (const b of sim.world.meta.bridges) { g.beginPath(); b.deck.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); }
    for (const b of sim.bridges.list) if (this.scale > 0.05 && vis(b.x, b.y)) { const open = b.state === 'open', L = clamp(b.half * this.scale, 5, 1e4) / this.scale / b.half, at = (k: number): [number, number] => [X(b.x + (b.d.b[0] - b.x) * k * L), Y(b.y + (b.d.b[1] - b.y) * k * L)]; g.strokeStyle = open ? '#1f9a56' : b.state === 'shut' ? '#d33b32' : '#e08a00'; g.lineWidth = clamp(b.d.w * this.scale, 3, 14); g.beginPath(); if (open) { g.moveTo(...at(-1)); g.lineTo(...at(-0.55)); g.moveTo(...at(0.55)); g.lineTo(...at(1)); } else { g.moveTo(...at(-1)); g.lineTo(...at(1)); } g.stroke(); }
    if (this.scale > 0.12) for (const a of sim.world.meta.navaids) if ((a.k === 'red' || a.k === 'green') && vis(a.x, a.y)) { g.fillStyle = a.k === 'red' ? '#d33b32' : '#1f9a56'; g.beginPath(); g.arc(X(a.x), Y(a.y), 2.6, 0, 7); g.fill(); }
    if (ap.path) { const p = ap.path; g.globalAlpha = ap.engaged ? 1 : 0.65; g.beginPath(); g.moveTo(X(pose.x), Y(pose.y)); for (let s = ap.s + 10, st = Math.max(10, 3 / this.scale); s < p.length; s += st) { const [x, y] = p.at(s); g.lineTo(X(x), Y(y)); } const [ex, ey] = p.at(p.length); g.lineTo(X(ex), Y(ey)); if (!this.mini) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 8.5; g.stroke(); } g.strokeStyle = pal.path; g.lineWidth = 5.5; g.stroke(); g.globalAlpha = 1; }
    const marinas = this.marinaNames();
    const patrolRadar = !!sim.garage?.hasPatrolRadar();
    if (patrolRadar && sim.police) {
      const sightScale = sim.garage!.patrolSightScale();
      const dim = (0.45 + 0.55 * sim.police.light) * sim.police.haze * sightScale;
      const sightR = 1100 * dim;
      // Known police station patrol zones (Stealth Mk II tactical rings)
      if (!this.mini && sim.garage!.patrolRouteAvoid()) {
        g.save();
        g.setLineDash([5, 5]);
        g.strokeStyle = 'rgba(59,130,246,0.42)';
        g.fillStyle = 'rgba(59,130,246,0.06)';
        g.lineWidth = 1.4;
        for (const s of sim.world.meta.sights ?? []) {
          if (s.k !== 'police') continue;
          const pr = 560 * this.scale;
          if (!vis(s.x, s.y, pr + 20)) continue;
          g.beginPath(); g.arc(X(s.x), Y(s.y), pr, 0, 7); g.fill(); g.stroke();
        }
        g.restore();
      }
      // Live Harbor Patrol units + scaled detection sight rings
      for (const u of sim.police.units) {
        if (u.x > 1e6) continue;
        const sr = sightR * this.scale;
        if (!vis(u.x, u.y, Math.max(24, sr))) continue;
        const lit = sim.police.lit(u);
        if (sr >= 8) {
          g.fillStyle = lit ? 'rgba(239,68,68,0.12)' : 'rgba(59,130,246,0.09)';
          g.strokeStyle = lit ? 'rgba(239,68,68,0.55)' : 'rgba(59,130,246,0.38)';
          g.lineWidth = 1.2;
          g.beginPath(); g.arc(X(u.x), Y(u.y), sr, 0, 7); g.fill(); g.stroke();
        }
        const sz = this.mini ? 4.2 : 5.4;
        g.save();
        g.translate(X(u.x), Y(u.y));
        g.rotate(u.h);
        g.fillStyle = lit ? '#ef4444' : '#3b82f6';
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(0, -sz); g.lineTo(sz * 0.65, sz * 0.85); g.lineTo(-sz * 0.65, sz * 0.85); g.closePath();
        g.fill(); g.stroke();
        g.restore();
      }
    }
    if (this.mini) {
      for (const p of sim.world.meta.places) if (p.mode === 'dock' && marinas.has(p.n) && vis(p.x, p.y, 16)) this.drawMarina(g, X(p.x), Y(p.y), true);
    } else {
      if (this.sat) pal = { ...pal, text: '#f3f5f7', halo: 'rgba(10,14,18,.75)', ghost: '#e3e8ec' };
      const used: number[][] = [], put = (t: string, x: number, y: number, col: string, extraH = 0): [number, number] | null => { const hw = t.length * 3.5 + 6, a = this.scale < 0.025 ? clamp(X(x), hw, this.w - hw) : X(x), b = Y(y); if (used.some((u) => Math.abs(u[0] - a) < u[2] + hw && Math.abs(u[1] - b) < 17 + Math.max(u[3], extraH))) return null; used.push([a, b, hw, extraH]); g.strokeText(t, a, b); g.fillStyle = col; g.fillText(t, a, b); return [a, b]; };
      for (const v of sim.traffic.list) { if (isThing(v.kind) || (this.scale < 0.02 && v.len < 20 && !sim.eyes.same(ap.focus, v, sim.boat)) || (v.kind === 'moored' || v.kind === 'swimmer') && this.scale < 0.15 || !vis(v.x, v.y)) continue; const s = v.kind === 'ship' ? 8 : v.kind === 'ferry' ? 6 : 3.6; g.save(); g.translate(X(v.x), Y(v.y)); g.rotate(v.h); g.fillStyle = sim.eyes.same(ap.focus, v, sim.boat) ? pal.path : pal.ghost; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.55, s * 0.8); g.lineTo(-s * 0.55, s * 0.8); g.fill(); g.restore(); }
      for (const p of sim.world.meta.places) if (!(p.mode === 'dock' && marinas.has(p.n)) && vis(p.x, p.y)) { g.fillStyle = pal.text; g.beginPath(); g.arc(X(p.x), Y(p.y), p.mode === 'dock' ? 3 : 2.4, 0, 7); g.fill(); }
      for (const p of sim.world.meta.places) if (p.mode === 'dock' && marinas.has(p.n) && vis(p.x, p.y)) this.drawMarina(g, X(p.x), Y(p.y), false);
      if (ap.goal && !(ap.goal.mode === 'hold' && ap.goal.roam)) { const a = X(ap.goal.x), b = Y(ap.goal.y); used.push([a, b - 12, 16, 0]); g.fillStyle = pal.path; g.beginPath(); g.arc(a, b - 17, 9, Math.PI * 0.86, Math.PI * 0.14); g.lineTo(a, b); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(a, b - 17, 3.6, 0, 7); g.fill(); }
      g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = pal.halo;
      g.font = '700 12.5px "Inter Variable", system-ui, sans-serif';
      const marinaCol = this.night || this.sat ? '#f8cf6a' : '#1d4ed8';
      const marinaTagCol = this.night || this.sat ? '#f5b83d' : '#b45309';
      const showTag = this.scale >= 0.025;
      for (const p of sim.world.meta.places) if (p.mode === 'dock' && marinas.has(p.n) && vis(p.x, p.y)) {
        const pos = put(p.n, p.x, p.y - 22 / this.scale, marinaCol, showTag ? 11 : 0);
        if (pos && showTag) {
          g.font = '700 9px "Inter Variable", system-ui, sans-serif';
          g.strokeText('MARINA', pos[0], pos[1] + 11);
          g.fillStyle = marinaTagCol;
          g.fillText('MARINA', pos[0], pos[1] + 11);
          g.font = '700 12.5px "Inter Variable", system-ui, sans-serif';
        }
      }
      g.font = '600 12px "Inter Variable", system-ui, sans-serif';
      if (this.scale < 0.025) {
        for (const l of sim.world.meta.labels) if (l.k === 'water' && vis(l.x, l.y)) put(l.n, l.x, l.y, this.sat ? pal.text : pal.water);
      }
      for (const p of sim.world.meta.places) if (!(p.mode === 'dock' && marinas.has(p.n)) && vis(p.x, p.y)) put(p.n, p.x, p.y - 15 / this.scale, pal.text);
      if (this.scale > 0.045) {
        for (const l of sim.world.meta.labels) if (l.k !== 'water' && vis(l.x, l.y)) put(l.n, l.x, l.y, pal.text);
        g.font = 'italic 500 12px "Inter Variable", system-ui, sans-serif';
        for (const l of sim.world.meta.labels) if (l.k === 'water' && vis(l.x, l.y)) put(l.n, l.x, l.y, pal.water);
      }
    }
    // Off the edge, the marker stays on the rim to show which way they are.
    for (const { at, ask, hot } of this.waiting()) {
      const R = this.mini ? 8 : 13, m = R + 4, low = this.h - this.pad, x0 = X(at.x), y0 = Y(at.y) - (this.mini ? 0 : 30), a = clamp(x0, m, this.w - m), b = clamp(y0, m, Math.max(m, low - m)), k = R / 13; g.save(); g.translate(a, b); if (ask) { const t = (now / 1400) % 1; g.globalAlpha = 0.5 * (1 - t); g.fillStyle = '#ffc93c'; g.beginPath(); g.arc(0, 0, R * (1 + t * 0.9), 0, 7); g.fill(); g.globalAlpha = 1; }
      g.scale(k, k); g.fillStyle = hot ? '#ff9d5c' : '#ffc93c'; g.strokeStyle = '#23262d'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill(); g.stroke(); if (!this.mini && a === x0 && b === y0) { g.beginPath(); g.moveTo(-5, 12.5); g.lineTo(0, 21); g.lineTo(5, 12.5); g.fill(); } this.sloop(g); g.restore();
    }
    if (this.fleet) for (const p of this.fleet.players) {
      // At a shared berth, fan the badges out around our own marker.
      const close = Math.hypot(X(p.x) - X(pose.x), Y(p.y) - Y(pose.y)) < 23;
      const angle = p.id * Math.PI / 4;
      const x = clamp(close ? X(pose.x) + Math.cos(angle) * 31 : X(p.x), 13, this.w - 13);
      const y = clamp(close ? Y(pose.y) + Math.sin(angle) * 31 : Y(p.y), 13, this.h - this.pad - 13);
      g.save();
      g.translate(x, y);
      g.fillStyle = colors[p.id - 1];
      g.strokeStyle = '#162339';
      g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, 10, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#101829'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 13px system-ui'; g.fillText(String(p.id), 0, 0);
      if (!this.mini) {
        g.lineWidth = 3;
        g.textAlign = x > this.w / 2 ? 'right' : 'left';
        const side = x > this.w / 2 ? -14 : 14;
        g.strokeText(p.name, side, 0);
        g.fillStyle = '#fff';
        g.fillText(p.name, side, 0);
      }
      g.restore();
    }
    g.save(); g.translate(X(pose.x), Y(pose.y)); g.rotate(pose.h); g.strokeStyle = 'rgba(0,0,0,.24)'; g.lineWidth = 3.5; g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 12, 0, 7); g.stroke(); g.fill(); g.fillStyle = pal.own; g.beginPath(); g.moveTo(0, -8); g.lineTo(5.6, 6.4); g.lineTo(0, 3.4); g.lineTo(-5.6, 6.4); g.fill(); g.restore();
  }
}
