// What is drawn on the screens at the helm, and the tactile helm hardware, dials, stitching and glare (B-05c).
import * as THREE from 'three';
import { MPH } from '../../sim/autopilot.ts';
import { drawLock } from '../lockmark.ts';
import type { BoatId } from '../../sim/boats.ts';
import type { Pose } from '../view.ts';
import type { Glass } from '../dive.ts';
import type { BuildOut } from './yacht-kit.ts';
import { at, cyl, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { bevel } from './yacht-parts.ts';
import { Fused } from './finish.ts';
import type { Finish } from './finish.ts';
import { air } from './atmosphere.ts';
import { drawing, light } from '../level.ts';
import { next } from '../look.ts';

/** The boat's own displays, seen from the helm: a radar chart to port, the self-driving view to starboard. */
export function drawHelm(helm: HTMLCanvasElement, tex: THREE.CanvasTexture, boat: BoatId, kn: number, engaged: boolean, status: string, path: number[], p: Pose, near: { x: number; y: number; h?: number; len?: number; beam?: number }[], /** None on land. */ depth: number | null, lock = '', clock = 0) {
  if (lock) { drawLock(helm.getContext('2d')!, 768, 432, lock, clock * 1000); tex.needsUpdate = true; return; }
  const c = helm.getContext('2d')!, W = 768, H = 432, font = (w: number, s: number) => { c.font = `${w} ${s}px "Inter Variable", sans-serif`; }, s0 = Math.sin(p.h), c0 = Math.cos(p.h), rel = (x: number, y: number): [number, number] => [(x - p.x) * c0 - (y - p.y) * s0, (x - p.x) * s0 + (y - p.y) * c0]; c.setTransform(1, 0, 0, 1, 0, 0); c.textAlign = 'left'; c.lineCap = c.lineJoin = 'round';
  // Radar, bow up, with a sweep that leaves a trail.
  c.fillStyle = '#070b12'; c.fillRect(0, 0, W, H); const cx = 520, cy = 222, R = 188, k0 = R / 600, sw = clock / 0.42; const disc = c.createRadialGradient(cx, cy, 10, cx, cy, R); disc.addColorStop(0, '#10233a'); disc.addColorStop(1, '#0a1422'); c.fillStyle = disc; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
  for (let i = 0; i < 22; i++) { c.fillStyle = `rgba(63,143,255,${0.15 * (1 - i / 22)})`; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, sw - (i + 1) * 0.045, sw - i * 0.045); c.fill(); } c.lineWidth = 1.5; c.strokeStyle = '#24405f'; for (const r of [R / 3, (R * 2) / 3, R]) { c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke(); } for (let i = 0; i < 36; i++) { const a = (i * Math.PI) / 18 - p.h, q = i % 9 ? 6 : 13; c.beginPath(); c.moveTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); c.lineTo(cx + Math.sin(a) * (R - q), cy - Math.cos(a) * (R - q)); c.stroke(); }
  font(600, 20); c.textAlign = 'center'; c.fillStyle = '#8fa6c0'; 'NESW'.split('').forEach((q, i) => { const a = (i * Math.PI) / 2 - p.h; c.fillText(q, cx + Math.sin(a) * (R - 27), cy - Math.cos(a) * (R - 27) + 7); }); c.textAlign = 'left';
  c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip(); c.strokeStyle = '#2f7bff'; c.lineWidth = 6; c.beginPath(); c.moveTo(cx, cy); for (let i = 0; i < path.length; i += 2) { const [a, f] = rel(path[i], path[i + 1]); if (f > -5) c.lineTo(cx + a * k0, cy - f * k0); } c.stroke(); for (const o of near) { const [a, f] = rel(o.x, o.y); if (Math.hypot(a, f) > 590) continue; c.fillStyle = '#ffb02e'; c.beginPath(); c.arc(cx + a * k0, cy - f * k0, 6, 0, 7); c.fill(); } c.restore(); c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(cx, cy - 14); c.lineTo(cx + 9, cy + 11); c.lineTo(cx, cy + 6); c.lineTo(cx - 9, cy + 11); c.fill();
  c.fillStyle = '#f2f5f9'; font(300, 92); c.fillText(depth === null ? '\u2013' : depth.toFixed(1), 28, 104); font(500, 24); c.fillStyle = '#93a1b3'; c.fillText('Depth, m', 34, 140); c.fillStyle = '#f2f5f9'; font(300, 58); c.fillText(`${String(Math.round(((p.h * 180) / Math.PI + 720) % 360)).padStart(3, '0')}\u00b0`, 30, 356); font(500, 24); c.fillStyle = '#93a1b3'; c.fillText('Heading', 34, 392);
  // What the boat sees: water to the horizon, its path as a band of light, and everyone nearby as clean grey shapes.
  c.setTransform(1, 0, 0, 1, W, 0); const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#080b12'); g.addColorStop(0.30, '#1a2233'); g.addColorStop(0.31, '#141d2e'); g.addColorStop(1, '#1b2942'); c.fillStyle = g; c.fillRect(0, 0, W, H); const ox = W * 0.56, hz = 128, pr = (a: number, f: number): [number, number, number] => { const q = 330 / Math.max(2.5, f + 24); return [ox + a * q, hz + 9.2 * q, q]; };
  const pts: [number, number][] = [[0, 6]]; for (let i = 0; i < path.length; i += 2) { const q = rel(path[i], path[i + 1]); if (q[1] > 9) pts.push(q); }
  if (pts.length > 2 && path.length > 6) { const lp = new Path2D(), rp = new Path2D(), L: [number, number][] = [], Q: [number, number][] = []; pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = ((b[1] - a[1]) / n) * 1.9, ny = (-(b[0] - a[0]) / n) * 1.9, u = pr(q[0] - nx, q[1] - ny), v = pr(q[0] + nx, q[1] + ny); L.push([u[0], u[1]]); Q.push([v[0], v[1]]); }); L.forEach((q, i) => (i ? lp.lineTo(...q) : lp.moveTo(...q))); Q.forEach((q, i) => (i ? rp.lineTo(...q) : rp.moveTo(...q))); const band = new Path2D(lp); for (const q of [...Q].reverse()) band.lineTo(...q); band.closePath(); const f = c.createLinearGradient(0, H, 0, hz + 6); f.addColorStop(0, 'rgba(38,112,255,.95)'); f.addColorStop(0.75, 'rgba(38,112,255,.75)'); f.addColorStop(1, 'rgba(38,112,255,0)'); c.fillStyle = f; c.fill(band); c.strokeStyle = 'rgba(130,190,255,.55)'; c.lineWidth = 2.5; c.stroke(lp); c.stroke(rp); }
  const seen = near.map((o) => ({ o, q: rel(o.x, o.y) })).filter((v) => v.q[1] > 4 && v.q[1] < 700 && Math.abs(v.q[0]) < v.q[1] * 1.3 + 25).sort((a, b) => b.q[1] - a.q[1]); for (const { o, q } of seen) { const [x, y, k] = pr(...q), len = o.len ?? 9, bm = o.beam ?? 3, d = (o.h ?? 0) - p.h, w = Math.max(4, k * (Math.abs(Math.sin(d)) * len + Math.abs(Math.cos(d)) * bm)), hh = Math.max(3, k * Math.min(24, bm * 0.9)); c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(x, y, w * 0.6, Math.max(1.5, hh * 0.16), 0, 0, 7); c.fill(); const t = c.createLinearGradient(0, y - hh, 0, y); t.addColorStop(0, '#c3cad6'); t.addColorStop(1, '#727c8e'); c.fillStyle = t; c.beginPath(); c.moveTo(x - w * 0.46, y); c.lineTo(x - w * 0.5, y - hh * 0.45); c.lineTo(x - w * 0.24, y - hh * 0.5); c.lineTo(x - w * 0.18, y - hh); c.lineTo(x + w * 0.2, y - hh); c.lineTo(x + w * 0.26, y - hh * 0.5); c.lineTo(x + w * 0.5, y - hh * 0.45); c.lineTo(x + w * 0.46, y); c.fill(); }
  const by = H - 26, body = c.createLinearGradient(ox - 54, 0, ox + 54, 0); body.addColorStop(0, '#aeb6c2'); body.addColorStop(0.5, '#ffffff'); body.addColorStop(1, '#aeb6c2');
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(ox, by, boat === 'catamaran' ? 76 : boat === 'runabout' ? 50 : 62, 14, 0, 0, 7); c.fill();
  c.fillStyle = body;
  if (boat === 'catamaran') {
    for (const s of [-1, 1]) {
      const px = ox + s * 36;
      c.beginPath(); c.moveTo(px - 18, by); c.quadraticCurveTo(px - 20, by - 66, px, by - 102); c.quadraticCurveTo(px + 20, by - 66, px + 18, by); c.closePath(); c.fill();
    }
    c.fillRect(ox - 36, by - 78, 72, 66);
    c.fillStyle = '#161c26'; c.beginPath(); c.roundRect(ox - 34, by - 68, 68, 42, 9); c.fill();
  } else if (boat === 'runabout') {
    c.beginPath(); c.moveTo(ox - 32, by); c.quadraticCurveTo(ox - 34, by - 58, ox, by - 92); c.quadraticCurveTo(ox + 34, by - 58, ox + 32, by); c.closePath(); c.fill();
    c.fillStyle = '#161c26'; c.beginPath(); c.moveTo(ox - 20, by - 36); c.quadraticCurveTo(ox, by - 62, ox + 20, by - 36); c.lineTo(ox + 16, by - 22); c.lineTo(ox - 16, by - 22); c.closePath(); c.fill();
  } else if (boat === 'launch') {
    c.strokeStyle = '#161c26'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(ox - 46, by); c.quadraticCurveTo(ox - 48, by - 62, ox, by - 94); c.quadraticCurveTo(ox + 48, by - 62, ox + 46, by); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#161c26'; c.beginPath(); c.roundRect(ox - 26, by - 72, 52, 34, 6); c.fill();
  } else {
    c.beginPath(); c.moveTo(ox - 42, by); c.quadraticCurveTo(ox - 44, by - 62, ox, by - 98); c.quadraticCurveTo(ox + 44, by - 62, ox + 42, by); c.closePath(); c.fill();
    c.fillStyle = '#161c26'; c.beginPath(); c.roundRect(ox - 24, by - 60, 48, 34, 9); c.fill();
  }
  c.fillStyle = '#ffffff'; font(300, 128); c.fillText(String(Math.round(depth === null ? kn * MPH : kn)), 26, 118); font(500, 24); c.fillStyle = '#93a1b3'; c.fillText(depth === null ? 'mph' : 'knots', 34, 154); c.fillStyle = engaged ? '#2f7bff' : '#2a3446'; c.beginPath(); c.roundRect(30, 184, engaged ? 158 : 104, 40, 20); c.fill(); c.fillStyle = '#ffffff'; font(600, 21); c.fillText(engaged ? 'Self-Driving' : 'Manual', 47, 211); font(500, 23); c.fillStyle = '#d5dbe4'; const w = status.split(' '); let line = '', y = 350; for (const q of w) { if (c.measureText(line + q).width > 220) { c.fillText(line, 32, y); y += 29; line = ''; } line += `${q} `; } c.fillText(line, 32, y); tex.needsUpdate = true;
}

// ---- B-05c: tactile helm hardware, analog/digital dials, stitching, glare and wear ----

const H_MAT = { plain: 0, vinyl: 1, metal: 2, wear: 3, led: 4 } as const;

let atlasCache: THREE.CanvasTexture | null = null;

/** Draws one crisp round marine gauge into a 256x256 tile of the helm atlas. */
function drawGauge(
  c: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  kind: 'knots' | 'batt' | 'compass' | 'trim',
) {
  const cx = ox + 128, cy = oy + 128, R = 116;
  c.save();
  // Deep recessed dial background with subtle radial sheen.
  const bg = c.createRadialGradient(cx - 18, cy - 22, 12, cx, cy, R);
  bg.addColorStop(0, '#18212d');
  bg.addColorStop(0.75, '#0c1118');
  bg.addColorStop(1, '#06090d');
  c.fillStyle = bg;
  c.beginPath();
  c.arc(cx, cy, R, 0, Math.PI * 2);
  c.fill();

  // Inner chapter ring.
  c.strokeStyle = '#2d3b4d';
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(cx, cy, R - 8, 0, Math.PI * 2);
  c.stroke();

  c.textAlign = 'center';
  c.textBaseline = 'middle';

  if (kind === 'knots') {
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    // Redline high-speed arc.
    c.strokeStyle = '#d93829';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(cx, cy, R - 18, a0 + (a1 - a0) * 0.78, a1);
    c.stroke();
    // Minor & major ticks (0..40 kn).
    for (let i = 0; i <= 40; i++) {
      const a = a0 + (i / 40) * (a1 - a0), maj = i % 5 === 0;
      c.strokeStyle = i >= 32 ? '#ff6247' : maj ? '#e8eef5' : '#6f8197';
      c.lineWidth = maj ? 3 : 1.5;
      const rIn = R - (maj ? 29 : 21), rOut = R - 11;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      c.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
      c.stroke();
      if (i % 10 === 0) {
        c.fillStyle = '#dfe7f2';
        c.font = '600 20px "Inter Variable", sans-serif';
        c.fillText(String(i), cx + Math.cos(a) * (R - 46), cy + Math.sin(a) * (R - 46));
      }
    }
    // Digital trip sub-window.
    c.fillStyle = '#091624';
    c.strokeStyle = '#27405c';
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(cx - 34, cy + 32, 68, 26, 4);
    c.fill();
    c.stroke();
    c.fillStyle = '#5eb8ff';
    c.font = '600 15px "Inter Variable", sans-serif';
    c.fillText('KNOTS', cx, cy + 45);
    c.fillStyle = '#9aa9bc';
    c.font = '600 13px "Inter Variable", sans-serif';
    c.fillText('STW / RPM', cx, cy - 30);
    // Needle parked at cruise-ready position.
    const na = a0 + (a1 - a0) * 0.36;
    c.strokeStyle = '#ff6b2b';
    c.lineWidth = 4.5;
    c.beginPath();
    c.moveTo(cx - Math.cos(na) * 18, cy - Math.sin(na) * 18);
    c.lineTo(cx + Math.cos(na) * (R - 24), cy + Math.sin(na) * (R - 24));
    c.stroke();
  } else if (kind === 'batt') {
    const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22;
    // Reserve red zone and healthy cyan-green charge arc.
    c.strokeStyle = '#d93829';
    c.lineWidth = 7;
    c.beginPath();
    c.arc(cx, cy, R - 19, a0, a0 + (a1 - a0) * 0.22);
    c.stroke();
    c.strokeStyle = '#26b888';
    c.beginPath();
    c.arc(cx, cy, R - 19, a0 + (a1 - a0) * 0.24, a1);
    c.stroke();
    for (let i = 0; i <= 20; i++) {
      const a = a0 + (i / 20) * (a1 - a0), maj = i % 5 === 0;
      c.strokeStyle = maj ? '#e8eef5' : '#6f8197';
      c.lineWidth = maj ? 3 : 1.5;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (R - (maj ? 31 : 24)), cy + Math.sin(a) * (R - (maj ? 31 : 24)));
      c.lineTo(cx + Math.cos(a) * (R - 11), cy + Math.sin(a) * (R - 11));
      c.stroke();
    }
    c.fillStyle = '#dfe7f2';
    c.font = '600 18px "Inter Variable", sans-serif';
    c.fillText('E', cx - 50, cy + 44);
    c.fillText('F', cx + 50, cy + 44);
    c.fillText('50', cx, cy - 52);
    c.fillStyle = '#6fe0b8';
    c.font = '600 15px "Inter Variable", sans-serif';
    c.fillText('48V PACK', cx, cy + 44);
    c.fillStyle = '#9aa9bc';
    c.font = '600 13px "Inter Variable", sans-serif';
    c.fillText('BATT %', cx, cy - 26);
    const na = a0 + (a1 - a0) * 0.84;
    c.strokeStyle = '#f5a623';
    c.lineWidth = 4.5;
    c.beginPath();
    c.moveTo(cx - Math.cos(na) * 16, cy - Math.sin(na) * 16);
    c.lineTo(cx + Math.cos(na) * (R - 25), cy + Math.sin(na) * (R - 25));
    c.stroke();
  } else if (kind === 'compass') {
    for (let i = 0; i < 36; i++) {
      const a = (i * Math.PI) / 18 - Math.PI / 2, maj = i % 9 === 0, mid = i % 3 === 0;
      c.strokeStyle = i === 0 ? '#ff4a3d' : maj ? '#f2f6fb' : '#6c7e94';
      c.lineWidth = maj ? 3 : mid ? 2 : 1.2;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (R - (maj ? 28 : mid ? 21 : 16)), cy + Math.sin(a) * (R - (maj ? 28 : mid ? 21 : 16)));
      c.lineTo(cx + Math.cos(a) * (R - 10), cy + Math.sin(a) * (R - 10));
      c.stroke();
    }
    const card: readonly [string, number, string][] = [['N', -Math.PI / 2, '#ff5442'], ['E', 0, '#e8eef5'], ['S', Math.PI / 2, '#e8eef5'], ['W', Math.PI, '#e8eef5']];
    c.font = '700 22px "Inter Variable", sans-serif';
    for (const [lbl, a, col] of card) {
      c.fillStyle = col;
      c.fillText(lbl, cx + Math.cos(a) * (R - 46), cy + Math.sin(a) * (R - 46));
    }
    // Lubber triangle at top & minimalist compass star.
    c.fillStyle = '#ff6b2b';
    c.beginPath();
    c.moveTo(cx, cy - R + 32);
    c.lineTo(cx - 7, cy - R + 18);
    c.lineTo(cx + 7, cy - R + 18);
    c.closePath();
    c.fill();
    c.strokeStyle = '#5eb8ff';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx, cy - 28);
    c.lineTo(cx + 9, cy + 16);
    c.lineTo(cx, cy + 8);
    c.lineTo(cx - 9, cy + 16);
    c.closePath();
    c.stroke();
  } else {
    // Split Trim (port) + Depth (starboard) dual marine gauge.
    c.strokeStyle = '#2d3b4d';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(cx, cy - R + 22);
    c.lineTo(cx, cy + R - 22);
    c.stroke();
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, aL = Math.PI * (0.68 + t * 0.64), aR = Math.PI * (0.32 - t * 0.64);
      c.strokeStyle = i === 0 || i === 8 ? '#ffb02e' : '#cfd9e6';
      c.lineWidth = i % 2 === 0 ? 2.8 : 1.5;
      c.beginPath();
      c.moveTo(cx + Math.cos(aL) * (R - 26), cy + Math.sin(aL) * (R - 26));
      c.lineTo(cx + Math.cos(aL) * (R - 11), cy + Math.sin(aL) * (R - 11));
      c.moveTo(cx + Math.cos(aR) * (R - 26), cy + Math.sin(aR) * (R - 26));
      c.lineTo(cx + Math.cos(aR) * (R - 11), cy + Math.sin(aR) * (R - 11));
      c.stroke();
    }
    c.fillStyle = '#dfe7f2';
    c.font = '600 15px "Inter Variable", sans-serif';
    c.fillText('TRIM', cx - 42, cy);
    c.fillText('DEPTH', cx + 42, cy);
    c.fillStyle = '#8fa6c0';
    c.font = '600 12px "Inter Variable", sans-serif';
    c.fillText('UP', cx - 34, cy - 52);
    c.fillText('DN', cx - 34, cy + 52);
    c.fillText('SHL', cx + 34, cy - 52);
    c.fillText('DP', cx + 34, cy + 52);
    // Two small indicator pointers.
    c.strokeStyle = '#ff6b2b';
    c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(cx - 10, cy);
    c.lineTo(cx - 78, cy - 16);
    c.moveTo(cx + 10, cy);
    c.lineTo(cx + 76, cy + 20);
    c.stroke();
  }

  // Brushed center cap on needle gauges.
  if (kind !== 'compass') {
    c.fillStyle = '#252c35';
    c.beginPath();
    c.arc(cx, cy, 11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#b9c4d0';
    c.beginPath();
    c.arc(cx, cy, 5, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** Shared static 1024x512 procedural atlas for dials, switch legends, throttle baseplate wear, VHF grille and compass card. */
function helmAtlasTex(): THREE.CanvasTexture {
  if (atlasCache) return atlasCache;
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 512;
  const c = cv.getContext('2d');
  if (c) {
    c.fillStyle = '#0e1319';
    c.fillRect(0, 0, 1024, 512);

    // Top row (y = 0..256): four 256x256 round marine dials.
    drawGauge(c, 0, 0, 'knots');
    drawGauge(c, 256, 0, 'batt');
    drawGauge(c, 512, 0, 'compass');
    drawGauge(c, 768, 0, 'trim');

    // Bottom-left (0, 256, 512, 128): Rocker Switch Panel Legend Plate.
    const swBg = c.createLinearGradient(0, 256, 0, 384);
    swBg.addColorStop(0, '#1e242c');
    swBg.addColorStop(1, '#12161c');
    c.fillStyle = swBg;
    c.fillRect(0, 256, 512, 128);
    c.strokeStyle = '#3a4554';
    c.lineWidth = 3;
    c.strokeRect(6, 262, 500, 116);
    const labels = ['NAV', 'ANC', 'BLG', 'DCK', 'WPR', 'HRN', 'VHF', 'ACC'];
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < labels.length; i++) {
      const x = 36 + i * 62.8;
      c.fillStyle = '#cfd9e6';
      c.font = '600 17px "Inter Variable", sans-serif';
      c.fillText(labels[i], x, 286);
      // Small breaker ring beneath each switch slot.
      c.strokeStyle = '#5c6b7e';
      c.lineWidth = 1.8;
      c.beginPath();
      c.arc(x, 360, 7, 0, Math.PI * 2);
      c.stroke();
    }

    // Bottom-right (512, 256, 512, 128): Throttle Binnacle Baseplate Scale + Salt/Scuff Wear.
    const thBg = c.createLinearGradient(512, 256, 1024, 384);
    thBg.addColorStop(0, '#2a3038');
    thBg.addColorStop(0.5, '#3b434d');
    thBg.addColorStop(1, '#252b32');
    c.fillStyle = thBg;
    c.fillRect(512, 256, 512, 128);
    // Twin lever slots.
    c.fillStyle = '#090c10';
    c.beginPath();
    c.roundRect(576, 282, 340, 24, 8);
    c.roundRect(576, 332, 340, 24, 8);
    c.fill();
    // Detent hash marks & silkscreened FWD / N / REV labels.
    c.strokeStyle = '#d8e0ea';
    c.fillStyle = '#e2e8f0';
    c.font = '700 18px "Inter Variable", sans-serif';
    c.textAlign = 'center';
    c.fillText('FWD', 544, 320);
    c.fillText('N', 746, 320);
    c.fillText('REV', 948, 320);
    c.font = '600 13px "Inter Variable", sans-serif';
    c.fillStyle = '#9db0c4';
    c.fillText('SYNC  •  DOCK', 746, 271);
    for (let i = 0; i <= 10; i++) {
      const x = 590 + i * 31.2;
      c.lineWidth = i === 5 ? 3 : 1.5;
      c.strokeStyle = i === 5 ? '#ff8b3d' : '#a8b5c4';
      c.beginPath();
      c.moveTo(x, 308);
      c.lineTo(x, 330);
      c.stroke();
    }
    // Subtle salt-spray speckling and palm-scuff patina around the neutral detent.
    c.fillStyle = 'rgba(225, 232, 238, 0.14)';
    for (let i = 0; i < 64; i++) {
      const px = 524 + ((i * 79) % 486), py = 264 + ((i * 43) % 112);
      const r = 1.2 + (i % 4) * 0.9;
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = 'rgba(18, 22, 28, 0.22)';
    c.beginPath();
    c.ellipse(746, 320, 74, 34, 0.15, 0, Math.PI * 2);
    c.fill();

    // Lower-left (0, 384, 256, 128): VHF Handset Speaker Grille & CH 16 Face.
    c.fillStyle = '#181c22';
    c.fillRect(0, 384, 256, 128);
    c.fillStyle = '#090c10';
    for (let r = 0; r < 5; r++) {
      for (let k = 0; k < 11; k++) {
        c.beginPath();
        c.arc(28 + k * 20, 404 + r * 14, 3.6, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.fillStyle = '#0d2638';
    c.beginPath();
    c.roundRect(22, 474, 134, 28, 4);
    c.fill();
    c.fillStyle = '#75d4ff';
    c.font = '700 17px "Inter Variable", sans-serif';
    c.textAlign = 'left';
    c.fillText('CH 16  25W', 32, 489);
    c.fillStyle = '#c82822';
    c.beginPath();
    c.roundRect(168, 474, 68, 28, 4);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = '700 12px "Inter Variable", sans-serif';
    c.textAlign = 'center';
    c.fillText('DSC', 202, 489);

    // Lower-mid (256, 384, 256, 128): Binnacle Compass Floating Card.
    const cx = 384, cy = 448, rC = 58;
    const cg = c.createRadialGradient(cx, cy, 4, cx, cy, rC);
    cg.addColorStop(0, '#161b22');
    cg.addColorStop(1, '#090c10');
    c.fillStyle = cg;
    c.beginPath();
    c.arc(cx, cy, rC, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      c.strokeStyle = i % 6 === 0 ? '#f0f4f8' : '#7a8a9c';
      c.lineWidth = i % 6 === 0 ? 2.5 : 1.3;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (rC - 14), cy + Math.sin(a) * (rC - 14));
      c.lineTo(cx + Math.cos(a) * (rC - 3), cy + Math.sin(a) * (rC - 3));
      c.stroke();
    }
    c.strokeStyle = '#ff6b2b';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cx, cy - rC + 2);
    c.lineTo(cx, cy + rC - 2);
    c.stroke();
    c.fillStyle = '#ff5442';
    c.font = '700 16px "Inter Variable", sans-serif';
    c.textAlign = 'center';
    c.fillText('N', cx, cy - 26);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = drawing.level === 'full' ? 8 : 4;
  t.needsUpdate = true;
  atlasCache = t;
  return t;
}

/** Remaps a geometry's UVs into a sub-rectangle of the 1024x512 helm atlas (u0..u1, v0..v1 in Canvas top-left space). */
function mapTile(g: THREE.BufferGeometry, x: number, y: number, w: number, h: number): THREE.BufferGeometry {
  const uv = g.attributes.uv;
  const u0 = x / 1024, u1 = (x + w) / 1024;
  // Three.js CanvasTexture has flipY = true by default, so canvas y=0 is v=1.
  const vTop = 1 - y / 512, vBot = 1 - (y + h) / 512;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), vBot + uv.getY(i) * (vTop - vBot));
  }
  return g;
}

/** Hardware material through air(): pebbled saddle-stitched marine vinyl, brushed anodized metal, throttle salt/scuff wear and night-lit LED pips. */
function makeHelmHardwareMat(): THREE.MeshPhysicalMaterial {
  return air(
    new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 0.65, clearcoatRoughness: 0.14 }),
    'helm-hw',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aM; varying vec4 vM; varying vec2 vT; varying vec3 vLp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vT = uv; vLp = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vM; varying vec2 vT; varying vec3 vLp;')
        .replace(
          '#include <metalnessmap_fragment>',
          /* glsl */ `#include <metalnessmap_fragment>
          roughnessFactor = vM.x; metalnessFactor = vM.y; int hKind = int(vM.w + 0.5);
          if (hKind == 1) {
            // Pebbled marine vinyl grain, contrast cream saddle-stitching along the bolster seam, and subtle palm-wear sheen.
            float g1 = texture2D(uNoise, vT * vec2(26.0, 14.0)).r;
            float g2 = texture2D(uNoise, vT * vec2(68.0, 38.0)).g;
            float grain = (g1 * 0.6 + g2 * 0.4) - 0.5;
            float seamDist = abs(abs(vT.y - 0.5) - 0.34);
            float dash = smoothstep(0.18, 0.32, abs(fract(vT.x * 46.0) - 0.5));
            float stitch = (1.0 - smoothstep(0.012, 0.032, seamDist)) * (1.0 - dash);
            float wear = smoothstep(0.35, 0.92, sin(vT.x * 3.14159)) * (0.45 + 0.55 * g1);
            diffuseColor.rgb = mix(diffuseColor.rgb * (0.94 + 0.14 * grain) + vec3(0.03, 0.025, 0.02) * wear, vec3(0.92, 0.84, 0.68), stitch * 0.78);
            roughnessFactor = clamp(roughnessFactor + grain * 0.12 - wear * 0.16, 0.24, 0.92);
          } else if (hKind == 2) {
            // Fine brushed anodized / stainless grain.
            float br = texture2D(uNoise, vec2(vLp.x * 9.0 + vLp.z * 9.0, vLp.y * 42.0)).r - 0.5;
            diffuseColor.rgb *= 0.94 + 0.12 * br;
            roughnessFactor = clamp(roughnessFactor + br * 0.14, 0.10, 0.85);
          } else if (hKind == 3) {
            // Throttle baseplate salt-spray & scuff patina.
            float nA = texture2D(uNoise, vLp.xz * 24.0).r, nB = texture2D(uNoise, vLp.xz * 72.0).g;
            float salt = smoothstep(0.70, 0.92, nA * 0.55 + nB * 0.45);
            diffuseColor.rgb = mix(diffuseColor.rgb * (0.90 + 0.14 * nA), vec3(0.78, 0.80, 0.82), salt * 0.24);
            roughnessFactor = clamp(roughnessFactor + salt * 0.28 - (1.0 - salt) * 0.06, 0.16, 0.95);
          } else if (hKind == 4) {
            // Night-reactive backlit indicator LEDs.
            totalEmissiveRadiance += vColor.rgb * (0.45 + 2.6 * uNight);
          }`,
        )
        .replace(
          '#include <lights_physical_fragment>',
          THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * vM.z;'),
        );
    },
  );
}

/** Atlas-textured instrument faces & labels through air(), with warm night-reactive backlighting. */
function makeHelmFaceMat(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({ map: helmAtlasTex(), roughness: 0.42, metalness: 0.14, polygonOffset: true, polygonOffsetFactor: -1 }),
    'helm-face',
    (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          float hi = smoothstep(0.14, 0.55, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
          vec3 backTint = mix(vec3(1.0, 0.72, 0.38), vec3(0.68, 0.88, 1.0), smoothstep(0.45, 0.85, diffuseColor.b));
          totalEmissiveRadiance += diffuseColor.rgb * backTint * hi * (0.08 + 0.72 * uNight);
        }`,
      );
    },
  );
}

/** Anti-reflective glass lenses, MFD diagonal glare layer and compass dome through air(). Stays crystal-clear straight-on so SCREEN-01 stays crisp. */
function makeHelmGlassMat(): THREE.MeshStandardMaterial {
  return air(
    new THREE.MeshStandardMaterial({
      color: 0x0b1622,
      roughness: 0.05,
      metalness: 0.10,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    'helm-glass',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGu;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGu = uv;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGu;')
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `{
            vec3 vDir = normalize(vViewPosition);
            float ndv = clamp(abs(dot(vDir, normalize(normal))), 0.0, 1.0);
            float oblique = smoothstep(0.06, 0.58, 1.0 - ndv);
            float fres = pow(1.0 - ndv, 2.8);
            float diag = smoothstep(0.28, 0.50, vGu.x * 0.68 + vGu.y * 0.56) * (1.0 - smoothstep(0.50, 0.76, vGu.x * 0.68 + vGu.y * 0.56));
            float smudge = 0.82 + 0.36 * texture2D(uNoise, vGu * 4.5).r;
            float day = 1.0 - uNight * 0.75;
            vec3 arTint = mix(vec3(0.42, 0.68, 0.92), uHor + uSunC * 0.45, 0.55 * day);
            float sheen = (fres * 0.18 + diag * oblique * 0.14 * day) * smudge;
            outgoingLight = arTint * (0.55 + sheen * 2.2) + uSunC * pow(diag, 2.0) * oblique * 0.25 * day;
            diffuseColor.a = clamp(0.015 + sheen, 0.015, 0.24);
          }
          #include <opaque_fragment>`,
        );
    },
  );
}

/** Builds the B-05c tactile helm assembly for all four boats, gated behind `?look=next` and non-Light graphics. */
export function mountHelm(boat: BoatId, out: BuildOut, glassAt: Glass): THREE.Object3D[] {
  if (!next() || light()) return [];

  const full = drawing.level === 'full';
  const seg = full ? 20 : 12;

  // Derive port & starboard screen centres directly from the boat's actual built screen group and glassAt.
  const sb = new THREE.Box3().setFromObject(out.screens);
  const { x: xR, y: yS, z: zS, tilt, w, h } = glassAt;
  const xL = Number.isFinite(sb.min.x) ? sb.min.x + w * 0.5 : xR - w - 0.12;
  const xC = (xR + xL) * 0.5;
  const isRunabout = boat === 'runabout';
  const dashY = yS - (isRunabout ? 0.26 : 0.27);
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);

  /** Places geometry in screen-plane local coords (px right, py up along screen, pz proud toward skipper). */
  const onScreen = <T extends THREE.BufferGeometry>(g: T, cx: number, px: number, py: number, pz: number): T => {
    const wy = yS + py * cosT - pz * sinT;
    const wz = zS + py * sinT + pz * cosT;
    return at(g, cx + px, wy, wz, tilt);
  };

  // Finishes for the fused hardware mesh.
  const bezel: Finish = { c: 0x1a1f26, r: 0.34, m: 0.72, k: 0.4, s: H_MAT.metal };
  const rubber: Finish = { c: 0x121519, r: 0.82, m: 0.05, k: 0.05, s: H_MAT.plain };
  const chrome: Finish = { c: 0xe3e9ef, r: 0.14, m: 0.96, k: 0.9, s: H_MAT.metal };
  const darkMetal: Finish = { c: 0x262d36, r: 0.38, m: 0.80, k: 0.3, s: H_MAT.metal };
  const vinyl: Finish = { c: isRunabout ? 0x252c36 : 0x5c3a24, r: 0.60, m: 0.02, k: 0.25, s: H_MAT.vinyl };
  const wearPlate: Finish = { c: 0x9aa3ad, r: 0.36, m: 0.86, k: 0.2, s: H_MAT.wear };
  const ledAmber: Finish = { c: 0xffa438, r: 0.25, s: H_MAT.led };
  const ledCyan: Finish = { c: 0x45b8ff, r: 0.25, s: H_MAT.led };
  const ledGreen: Finish = { c: 0x2ce07a, r: 0.25, s: H_MAT.led };
  const ledRed: Finish = { c: 0xff3b30, r: 0.25, s: H_MAT.led };

  const hw = new Fused();
  const faces = new Fused();
  const glass = new Fused();
  const whiteFace: Finish = { c: 0xffffff, r: 0.42, m: 0.14 };

  // 1. MFD Bezels, Physical Softkeys, Rotary Encoder Knobs & Anti-Reflective Glass Glare (both screens).
  const bw = 0.015, bd = 0.016, botH = 0.024;
  for (const sx of [xR, xL]) {
    // Top, bottom, left, right anodized bezel bars framing the exact screen perimeter (center completely open).
    hw.add(bezel,
      onScreen(bevel(w + bw * 2, bw, bd, 0.004), sx, 0, h * 0.5 + bw * 0.45, 0.003),
      onScreen(bevel(w + bw * 2, botH, bd + 0.004, 0.004), sx, 0, -h * 0.5 - botH * 0.45, 0.004),
      onScreen(bevel(bw, h + bw, bd, 0.004), sx, -w * 0.5 - bw * 0.45, 0, 0.003),
      onScreen(bevel(bw, h + bw, bd, 0.004), sx, w * 0.5 + bw * 0.45, 0, 0.003),
    );
    // Subtle recessed rubber inner gasket lip.
    hw.add(rubber,
      onScreen(new THREE.BoxGeometry(w + 0.006, 0.005, 0.008), sx, 0, h * 0.5 + 0.002, 0.002),
      onScreen(new THREE.BoxGeometry(w + 0.006, 0.005, 0.008), sx, 0, -h * 0.5 - 0.002, 0.002),
    );
    // 6 physical rubberized softkeys along bottom bezel + backlit indicator pips.
    const keySpan = w * 0.58;
    for (let i = 0; i < 6; i++) {
      const kx = -keySpan * 0.5 + (i / 5) * keySpan;
      hw.add(rubber, onScreen(new THREE.BoxGeometry(0.028, 0.011, 0.009), sx, kx, -h * 0.5 - botH * 0.48, 0.012));
      hw.add(i === 0 ? ledCyan : ledAmber, onScreen(new THREE.BoxGeometry(0.008, 0.0024, 0.003), sx, kx, -h * 0.5 - botH * 0.20, 0.014));
    }
    // Knurled rotary encoder knob & power/dimmer button on lower-right corner of each MFD bezel.
    hw.add(chrome, onScreen(cyl(0.0115, 0.0125, 0.016, seg).rotateX(Math.PI / 2), sx, w * 0.5 - 0.032, -h * 0.5 - botH * 0.46, 0.016));
    hw.add(rubber, onScreen(cyl(0.009, 0.009, 0.005, seg).rotateX(Math.PI / 2), sx, w * 0.5 - 0.032, -h * 0.5 - botH * 0.46, 0.024));
    hw.add(ledGreen, onScreen(cyl(0.0032, 0.0032, 0.004, 8).rotateX(Math.PI / 2), sx, -w * 0.5 + 0.026, -h * 0.5 - botH * 0.46, 0.014));

    // Ultra-subtle anti-reflective glass glare layer 2.5 mm proud of the live screen plane.
    glass.add(whiteFace, onScreen(new THREE.PlaneGeometry(w, h), sx, 0, 0, 0.0025));
  }

  // 2. Center Instrument Cluster: 4 Analog/Digital Round Gauges between the two MFD screens.
  const gapW = Math.max(0.08, xR - xL - w);
  const gRad = Math.min(0.031, gapW * 0.30, (h * 0.86) / 8.8);
  const gStep = (h * 0.84) / 3;
  hw.add(bezel, onScreen(bevel(gRad * 2.45, h + 0.014, 0.012, 0.004), xC, 0, 0, 0.001));
  const dialTiles: readonly [number, number][] = [[0, 0], [256, 0], [512, 0], [768, 0]];
  for (let i = 0; i < 4; i++) {
    const gy = h * 0.42 - i * gStep;
    // Turned chrome outer bezel & dark inner step.
    hw.add(chrome, onScreen(new THREE.TorusGeometry(gRad, 0.0042, full ? 8 : 6, seg), xC, 0, gy, 0.011));
    hw.add(darkMetal, onScreen(cyl(gRad + 0.0035, gRad + 0.0045, 0.010, seg).rotateX(Math.PI / 2), xC, 0, gy, 0.006));
    // Crisp canvas-textured gauge face.
    const [tx, ty] = dialTiles[i];
    const disc = mapTile(new THREE.CircleGeometry(gRad - 0.0018, seg), tx, ty, 256, 256);
    faces.add(whiteFace, onScreen(disc, xC, 0, gy, 0.0112));
    // Recessed slightly convex glass lens.
    const lens = new THREE.CircleGeometry(gRad - 0.001, seg);
    glass.add(whiteFace, onScreen(lens, xC, 0, gy, 0.0145));
  }

  // 3. Stitched Marine Vinyl Dash Brow & Lower Bolster Trim.
  const browW = (xR - xL) + w + 0.10;
  const browY = yS + (isRunabout ? 0.252 : 0.244);
  const browZ = zS + 0.068;
  // Upper padded brow lip hugging the visor front edge.
  hw.add(vinyl, at(bevel(browW, 0.032, 0.056, 0.011), xC, browY, browZ, -0.14));
  // Lower stitched console bolster lip along the front of the dash roll.
  const bolsterY = dashY + 0.052;
  const bolsterZ = zS + (isRunabout ? 0.132 : 0.018);
  hw.add(vinyl, at(bevel(browW * 0.92, 0.028, 0.044, 0.009), xC, bolsterY, bolsterZ, -0.22));

  // 4. Backlit Marine Rocker Switch Panel (mounted cleanly over the lower-center switch zone).
  const swX = xC - 0.012, swY = dashY + 0.028, swZ = zS + (isRunabout ? 0.155 : 0.040), swTilt = -0.30;
  const swW = 0.36, swH = 0.062;
  hw.add(darkMetal, at(bevel(swW, swH, 0.012, 0.003), swX, swY, swZ, swTilt));
  // 4 tiny corner mounting screws.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    hw.add(chrome, at(cyl(0.0028, 0.0028, 0.004, 6).rotateX(Math.PI / 2), swX + sx * (swW * 0.46), swY + sy * (swH * 0.36) * Math.cos(swTilt), swZ + sy * (swH * 0.36) * Math.sin(swTilt) + 0.007, swTilt));
  }
  // Silk-screened switch legend face.
  const swPlate = mapTile(new THREE.PlaneGeometry(swW - 0.012, swH - 0.010), 0, 256, 512, 128);
  faces.add(whiteFace, at(swPlate, swX, swY + 0.0025, swZ + 0.0072, swTilt));
  // 8 tactile 3D rocker switches + backlit LED indicator dots.
  const onStates = [true, false, true, true, false, false, true, false];
  const ledPal = [ledGreen, ledAmber, ledCyan, ledAmber, ledAmber, ledRed, ledCyan, ledAmber];
  for (let i = 0; i < 8; i++) {
    const rx = swX - 0.152 + i * 0.0434;
    const pitch = swTilt + (onStates[i] ? -0.22 : 0.22);
    hw.add(rubber, at(new THREE.BoxGeometry(0.018, 0.024, 0.012), rx, swY - 0.002, swZ + 0.010, pitch));
    if (onStates[i]) {
      hw.add(ledPal[i], at(new THREE.BoxGeometry(0.009, 0.0032, 0.003), rx, swY + 0.006, swZ + 0.016, pitch));
    }
  }

  // 5. Magnetic Binnacle Compass Dome (upgrading the brow-top binnacle position cleanly).
  const compX = xC - 0.13, compY = yS + (isRunabout ? 0.272 : 0.262), compZ = zS - 0.115;
  hw.add(rubber, at(cyl(0.072, 0.078, 0.028, seg), compX, compY, compZ));
  hw.add(chrome, at(new THREE.TorusGeometry(0.064, 0.0055, full ? 8 : 6, seg).rotateX(Math.PI / 2), compX, compY + 0.015, compZ));
  // Glare sun-hood curving over the forward half of the compass.
  hw.add(bezel, at(new THREE.SphereGeometry(0.066, seg, full ? 8 : 5, Math.PI * 0.1, Math.PI * 0.8, 0.12, 1.38), compX, compY + 0.014, compZ, 0, Math.PI));
  // Inner floating compass card.
  const cardGeo = mapTile(new THREE.CircleGeometry(0.052, seg).rotateX(-Math.PI / 2), 256, 384, 256, 128);
  faces.add(whiteFace, at(cardGeo, compX, compY + 0.020, compZ));
  // Clear hemispherical compass dome.
  glass.add(whiteFace, at(new THREE.SphereGeometry(0.059, seg, full ? 10 : 6, 0, Math.PI * 2, 0, Math.PI * 0.5), compX, compY + 0.015, compZ));

  // 6. Recessed Stainless Steel Cupholder (on the port dash deck, clear of screens and wheel on all 4 boats).
  const cupX = xL - w * 0.5 - (isRunabout ? 0.072 : 0.105);
  const cupY = dashY + (isRunabout ? 0.044 : 0.062);
  const cupZ = zS + (isRunabout ? 0.060 : -0.020);
  hw.add(chrome,
    at(new THREE.TorusGeometry(0.044, 0.0055, full ? 8 : 6, seg).rotateX(Math.PI / 2), cupX, cupY + 0.004, cupZ),
    at(cyl(0.046, 0.048, 0.005, seg), cupX, cupY + 0.001, cupZ),
  );
  hw.add(rubber, at(cyl(0.039, 0.036, 0.018, seg), cupX, cupY - 0.004, cupZ));

  // 7. VHF Handset, Mic Clip & Coiled Cord (port outer edge of the dash pod, visible in Helm view on all 4 boats).
  const vhfX = xL - w * 0.5 - (isRunabout ? 0.055 : 0.075);
  const vhfY = yS - 0.04;
  const vhfZ = zS + 0.045;
  hw.add(rubber, at(bevel(0.048, 0.118, 0.030, 0.008), vhfX, vhfY, vhfZ, -0.22, 0.18));
  hw.add(chrome, at(new THREE.BoxGeometry(0.016, 0.034, 0.008), vhfX, vhfY + 0.062, vhfZ - 0.012, -0.22, 0.18));
  hw.add(ledRed, at(new THREE.BoxGeometry(0.008, 0.022, 0.008), vhfX - 0.025, vhfY + 0.014, vhfZ, -0.22, 0.18));
  const vhfFace = mapTile(new THREE.PlaneGeometry(0.040, 0.092), 0, 384, 256, 128);
  faces.add(whiteFace, at(vhfFace, vhfX + 0.003, vhfY + 0.002, vhfZ + 0.017, -0.22, 0.18));
  // Coiled black mic cord looping cleanly into the dash bulkhead.
  const cordPts: P3[] = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16, a = t * Math.PI * 10;
    return [
      vhfX + 0.012 * Math.cos(a) - t * 0.02,
      vhfY - 0.060 - Math.sin(t * Math.PI) * 0.115,
      vhfZ + 0.010 + 0.010 * Math.sin(a) - t * 0.035,
    ];
  });
  hw.add(rubber, tube(cordPts, 0.0042, full ? 28 : 18));

  // 8. Throttle Baseplate Collar, Salt/Scuff Wear Face & Detent Markings (aligned to out.throttles.position).
  const th = out.throttles.position;
  hw.add(wearPlate, at(bevel(0.165, 0.014, 0.215, 0.004), th.x, th.y - 0.006, th.z));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    hw.add(chrome, at(cyl(0.004, 0.004, 0.005, 6), th.x + sx * 0.068, th.y + 0.003, th.z + sz * 0.092));
  }
  const thFace = mapTile(new THREE.PlaneGeometry(0.152, 0.198).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), 512, 256, 512, 128);
  faces.add(whiteFace, at(thFace, th.x, th.y + 0.0022, th.z));

  // Build the 3 merged helm meshes (hardware, faces, glass).
  const hwMat = makeHelmHardwareMat();
  const faceMat = makeHelmFaceMat();
  const glassMat = makeHelmGlassMat();

  const group = new THREE.Group();
  group.name = 'helm-detail';
  const hwMesh = hw.build(hwMat, true);
  const faceMesh = faces.build(faceMat, false);
  const glassMesh = glass.build(glassMat, false);
  glassMesh.renderOrder = 2;
  group.add(hwMesh, faceMesh, glassMesh);

  // 9. Stitched Wheel Grip Seam & 10-and-2 Hand-Wear Collar (attached directly to out.wheel so it rotates with steering!).
  const wheelF = new Fused();
  const seamTorus = new THREE.TorusGeometry(0.19, 0.0176, full ? 10 : 7, full ? 48 : 28);
  const wuv = seamTorus.attributes.uv;
  for (let i = 0; i < wuv.count; i++) wuv.setXY(i, wuv.getX(i) * 4.0, wuv.getY(i));
  wheelF.add(vinyl, seamTorus);
  // Subtle brushed stainless spoke-collar accents.
  for (const s of [-1, 1]) {
    wheelF.add(chrome, at(new THREE.BoxGeometry(0.014, 0.034, 0.016), s * 0.068, 0, 0.001));
  }
  wheelF.add(chrome, at(new THREE.BoxGeometry(0.034, 0.014, 0.016), 0, -0.068, 0.001));
  const wheelTrim = wheelF.build(hwMat, false);
  wheelTrim.name = 'helm-wheel-trim';
  out.wheel.add(wheelTrim);

  return [group];
}

