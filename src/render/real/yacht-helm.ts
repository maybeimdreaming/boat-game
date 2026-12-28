// What is drawn on the screens at the helm.
import type * as THREE from 'three';
import { MPH } from '../../sim/autopilot.ts';
import { drawLock } from '../lockmark.ts';
import type { BoatId } from '../../sim/boats.ts';
import type { Pose } from '../view.ts';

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
