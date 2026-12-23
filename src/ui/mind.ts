// Draws what the driver is weighing up: every route it could take from here, brighter the more it likes it, red where it would hit something.
import type { PerspectiveCamera } from 'three';
import type { Decision } from '../sim/brain.ts';
import { screenAt } from '../render/view.ts';

export class Mind {
  private c: HTMLCanvasElement; private shine: Float32Array | null = null; private blank = true;
  constructor(c: HTMLCanvasElement) { this.c = c; }
  clear() { if (this.blank) return; this.c.width = this.c.width; this.blank = true; this.shine = null; }
  draw(d: Decision, boat: { x: number; y: number; h: number }, cam: PerspectiveCamera, dt: number) {
    const c = this.c, w = c.clientWidth, h = c.clientHeight, D = Math.min(devicePixelRatio, 2), W = Math.round(w * D), H = Math.round(h * D), stride = (d.xy.length / d.len.length) | 0;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d')!; g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, w, h); this.blank = false;
    let lo = Infinity; for (let i = 0; i < d.n; i++) if (!d.blocked[i]) lo = Math.min(lo, d.score[i]);
    this.shine ??= new Float32Array(d.len.length); const s = this.shine, k = 1 - Math.exp(-dt * 6), sh = Math.sin(boat.h), ch = Math.cos(boat.h), BOW = 7.5, from = screenAt(cam, boat.x + sh * BOW, boat.y + ch * BOW, 0.6, w, h); g.lineCap = g.lineJoin = 'round';
    // Points become a smooth curve by bending at each one and passing through the middles between them.
    const line = (i: number) => {
      let p = from; g.beginPath(); if (p) g.moveTo(p[0], p[1]);
      for (let j = 0; j < d.len[i]; j++) {
        const x = d.xy[i * stride + 2 * j], y = d.xy[i * stride + 2 * j + 1]; if ((x - boat.x) * sh + (y - boat.y) * ch < BOW + 1 && Math.hypot(x - boat.x, y - boat.y) < 18) continue;
        const q = screenAt(cam, x, y, 0.4, w, h); if (q && p) g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); else if (q) g.moveTo(q[0], q[1]); p = q;
      }
      if (p) g.lineTo(p[0], p[1]); g.stroke();
    };
    for (let i = 0; i < d.n; i++) {
      const like = d.blocked[i] ? 0 : Math.exp((lo - d.score[i]) / 2.2); s[i] += (like - s[i]) * k; if (i === d.chosen) continue;
      g.lineWidth = 1 + s[i] * 1.6; g.strokeStyle = d.blocked[i] ? 'rgba(255, 92, 80, .30)' : `rgba(${Math.round(150 - 60 * s[i])}, ${Math.round(190 + 20 * s[i])}, 255, ${(0.07 + 0.68 * s[i]).toFixed(3)})`; line(i);
    }
    if (d.n) { g.lineWidth = 2.4; g.strokeStyle = '#fff'; g.shadowColor = 'rgba(60, 140, 255, .9)'; g.shadowBlur = 10; line(d.chosen); g.shadowBlur = 0; }
  }
}
