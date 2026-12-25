// What each camera's sensor holds: a real grid of colours, drawn from the world as it stands around that camera.
// Sky, haze, waves, land from the height map and every hull, each in its place with nearer things in front. Nothing here says what anything is.
// It is drawn on the processor, not the graphics card, so it is the same on a phone, on a computer and in the tests.
import type { Camera } from './cameras.ts';
import type { Kind, Vessel } from './traffic.ts';
import { rng } from './traffic.ts';
import type { Seg, Structure, World } from './world.ts';
import { clamp, wrap } from './world.ts';

/** Pixels across and down, and the row the horizon sits on. */
export const WIDE = 640, UP = 56, DOWN = 72, TALL = UP + DOWN;
export interface Picture { /** The same for all the cameras of one boat. */ set: object; /** Goes up by one each time it is taken again. */ n: number; cam: Camera; f: number; /** Red, green and blue for each pixel, row by row from the top. */ px: Uint8Array;
  /** The same sea and sky with nothing on it, a few times over with different waves, to paint each new picture on. */ blank: Uint8Array[]; air: string }
export interface Air { /** 1 by day, down to 0 on a dark night. */ light: number; /** Metres to where haze, fog or rain has hidden two thirds of the contrast. */ clear: number }
type C = [number, number, number];

const SKY: C = [196, 210, 222], WATER: C = [70, 104, 124], LAND: C = [104, 116, 72], ROCK: C = [140, 128, 104], CELL = 8, STEPS = 52, NEAR = 8, FAR = 7000, STRUCT_FAR = 650;
const STRUCT: Record<Structure['k'], C> = {
  pier: [126, 120, 92],
  ruin: [116, 110, 86],
  wall: [148, 146, 120],
  pylon: [146, 144, 118],
  lowbridge: [112, 120, 96],
};
const REACH = Array.from({ length: STEPS }, (_, k) => NEAR * (FAR / NEAR) ** (k / (STEPS - 1)));
/** How high the hull and the top of each stand above the water, and what they are painted. */
const HULL: Record<Kind, [hull: number, top: number]> = { ferry: [4.5, 11], ship: [14, 40], sailboat: [1.3, 13], powerboat: [1.4, 3], kayak: [0.45, 1.3], whale: [0.9, 1.1], log: [0.42, 0.42], moored: [1.2, 9], patrol: [1.5, 3.6], swimmer: [0.42, 0.42], pot: [0.55, 0.55], container: [0.5, 0.5], dredger: [3, 16], tug: [2.6, 11], barge: [3.5, 3.5], towline: [0.3, 0.3], jetski: [0.6, 1.5], mark: [1.8, 1.8] };
const PAINT: Record<Kind, C[]> = { ferry: [[236, 238, 240]], ship: [[150, 52, 44], [38, 44, 60], [44, 86, 66]], sailboat: [[240, 240, 236], [226, 228, 230]], powerboat: [[240, 240, 240], [34, 40, 62], [228, 222, 210]], kayak: [[232, 120, 30], [224, 200, 40], [206, 44, 44]], whale: [[36, 40, 46]], log: [[70, 50, 34]], moored: [[238, 238, 236], [60, 70, 96]], patrol: [[244, 246, 248]], swimmer: [[255, 79, 160], [244, 226, 42], [53, 199, 224], [255, 106, 28]], pot: [[232, 232, 226]], container: [[156, 47, 36], [31, 90, 134], [47, 122, 85], [199, 122, 34]], dredger: [[228, 174, 22]], tug: [[177, 43, 32], [31, 58, 77]], barge: [[106, 52, 38]], towline: [[24, 26, 28]], jetski: [[177, 43, 32], [228, 174, 22], [29, 155, 209]], mark: [[240, 100, 28]] };
const DARK: Partial<Record<Kind, true>> = { kayak: true, whale: true, log: true, swimmer: true, pot: true, container: true, towline: true, mark: true };

const noise = (() => { const R = rng(77), a = new Int8Array(65536); for (let i = 0; i < a.length; i++) a[i] = Math.round((R() + R() + R() - 1.5) * 9); return a; })();
export class Painter {
  readonly pics: Picture[]; private n = 0; private ridge = new Float32Array((WIDE / CELL + 1) * STEPS); private shore = new Float32Array(WIDE / CELL + 1);
  private sDist = new Float32Array(WIDE); private sPeak = new Float32Array(WIDE); private seenSegs = new Set<Seg>();
  constructor(cams: readonly Camera[]) { this.pics = cams.map((cam) => ({ set: this, n: 0, cam, f: WIDE / 2 / Math.tan(cam.fov / 2), px: new Uint8Array(WIDE * TALL * 3), blank: Array.from({ length: 3 }, () => new Uint8Array(WIDE * TALL * 3)), air: '' })); }

  /** Takes a new picture with one camera. */
  take(i: number, w: World, o: { x: number; y: number; h: number }, others: readonly Vessel[], air: Air): Picture {
    const pic = this.pics[i], { cam, f, px } = pic, sh = Math.sin(o.h), ch = Math.cos(o.h), ex = o.x + cam.x * ch + cam.y * sh, ey = o.y - cam.x * sh + cam.y * ch, a = o.h + cam.a, sa = Math.sin(a), ca = Math.cos(a), eye = cam.z; this.n++; pic.n++;
    const lit = 0.10 + 0.90 * air.light, fade = (d: number) => Math.exp(-d / air.clear), sky: C = [SKY[0] * lit, SKY[1] * lit, SKY[2] * lit], mix = (c: C, d: number, k = lit): C => { const q = fade(d); return [sky[0] + (c[0] * k - sky[0]) * q, sky[1] + (c[1] * k - sky[1]) * q, sky[2] + (c[2] * k - sky[2]) * q]; };
    // Sky above the horizon and water below it, paler with distance and broken up by waves close to.
    const now = `${air.light.toFixed(2)} ${air.clear.toPrecision(2)}`; if (pic.air !== now) { pic.air = now; pic.blank.forEach((px, m) => { for (let r = 0; r < TALL; r++) {
      const below = r + 0.5 - UP, d = below > 0 ? (eye * f) / below : 1e6, c = below > 0 ? mix(WATER, d) : sky, rough = below > 0 ? (0.35 + 0.65 * Math.min(1, below / 24)) * (0.3 + 0.7 * lit) : 0.12; let k = (m * 7919 + r * 641 + i * 13007) & 65535, p = r * WIDE * 3;
      for (let x = 0; x < WIDE; x++) { const q = noise[(k = (k + 1) & 65535)] * rough; px[p++] = clamp(c[0] + q, 0, 255); px[p++] = clamp(c[1] + q, 0, 255); px[p++] = clamp(c[2] + q, 0, 255); }
    } }); } px.set(pic.blank[this.n % 3]);
    // Land: how high the skyline stands by each distance, one column in eight, then painted from the far side in.
    const N = WIDE / CELL, R = this.ridge, base = this.shore; for (let c = 0; c <= N; c++) {
      const t = (c * CELL - WIDE / 2) / f, gx = sa + ca * t, gy = ca - sa * t; let top = -1e3; base[c] = 0;
      for (let k = 0; k < STEPS; k++) { const z = REACH[k], x = ex + gx * z, y = ey + gy * z; if (w.inside(x, y)) { const g = w.height(x, y); if (g > 0.3) { if (!base[c]) base[c] = z; top = Math.max(top, ((g - eye) * f) / z); } } R[c * STEPS + k] = top; }
    }
    for (let x = 0; x < WIDE; x++) {
      const c = (x / CELL) | 0, u = x / CELL - c, z = base[c] && base[c + 1] ? base[c] + (base[c + 1] - base[c]) * u : u < 0.5 ? base[c] : base[c + 1]; if (!z) continue; const e = STEPS - 1, t0 = R[c * STEPS + e], t1 = R[(c + 1) * STEPS + e], top = t0 < -500 ? t1 : t1 < -500 ? t0 : t0 + (t1 - t0) * u;
      const col = mix(((x * 7 + c * 31) % 11 < 3 ? ROCK : LAND), z * 1.3); this.bar(px, x, UP - top, UP + (eye * f) / z, col, 6);
    }
    // Nearby structures (piers, seawalls, pylons, low bridges, and shut drawbridge gates), depth-occluded by terrain and nearer structures.
    this.structures(pic, w, ex, ey, sa, ca, eye, mix);
    // Hulls, furthest first, each hidden by any land or structure in front of it.
    const seen: [number, Vessel, number][] = []; for (const v of others) { const dx = v.x - ex, dy = v.y - ey, z = dx * sa + dy * ca, x = dx * ca - dy * sa; if (z < -v.len || z > FAR || Math.abs(x) > (Math.max(z, 0) + v.len) * (WIDE / 2 / f) + v.len) continue; seen.push([z, v, x]); } seen.sort((p, q) => q[0] - p[0]);
    for (const [z, v, x] of seen) this.hull(pic, z, x, v, wrap(v.h - a), mix, lit, eye);
    return pic;
  }
  /** Paints nearby piers, seawalls, pylons and low/shut bridges into `pic` and records per-column occlusion depth. */
  private structures(pic: Picture, w: World, ex: number, ey: number, sa: number, ca: number, eye: number, mix: (c: C, d: number, k?: number) => C) {
    const { f, px } = pic, sDist = this.sDist, sPeak = this.sPeak, seenSegs = this.seenSegs;
    sDist.fill(1e9); sPeak.fill(TALL); seenSegs.clear();
    const halfTan = WIDE / 2 / f;
    const list: [number, Seg, number, number, number, number, number, number][] = [];
    for (const g of w.near(ex, ey, STRUCT_FAR)) {
      if (seenSegs.has(g)) continue; seenSegs.add(g);
      const dxa = g.ax - ex, dya = g.ay - ey, dxb = g.bx - ex, dyb = g.by - ey;
      const za = dxa * sa + dya * ca, xa = dxa * ca - dya * sa;
      const zb = dxb * sa + dyb * ca, xb = dxb * ca - dyb * sa;
      const r = Math.max(0.6, g.r);
      if (Math.max(za, zb) + r < 1.5 || Math.min(za, zb) - r > STRUCT_FAR) continue;
      // Clip segment endpoints to near plane z >= 1.5 to compute screen column span.
      let cxa = xa, cza = za, cxb = xb, czb = zb;
      if (cza < 1.5 && czb < 1.5) { cza = 1.5; czb = 1.5; }
      else if (cza < 1.5) { const t = (1.5 - cza) / (czb - cza); cxa += (cxb - cxa) * t; cza = 1.5; }
      else if (czb < 1.5) { const t = (1.5 - czb) / (cza - czb); cxb += (cxa - cxb) * t; czb = 1.5; }
      if (Math.min(cxa - r, cxb - r) > Math.max(cza, czb) * halfTan + r || Math.max(cxa + r, cxb + r) < -Math.max(cza, czb) * halfTan - r) continue;
      const sxA = WIDE / 2 + (cxa / cza) * f, radA = (r / cza) * f;
      const sxB = WIDE / 2 + (cxb / czb) * f, radB = (r / czb) * f;
      const i0 = Math.max(0, Math.floor(Math.min(sxA - radA, sxB - radB)));
      const i1 = Math.min(WIDE - 1, Math.ceil(Math.max(sxA + radA, sxB + radB)));
      if (i0 > i1) continue;
      list.push([(cza + czb) * 0.5, g, xa, za, xb, zb, i0, i1]);
    }
    if (!list.length) return;
    list.sort((p, q) => q[0] - p[0]);
    for (let s = 0; s < list.length; s++) {
      const [, g, xa, za, xb, zb, i0, i1] = list[s];
      const r = Math.max(0.6, g.r), dx = xb - xa, dz = zb - za, L = Math.hypot(dx, dz);
      const cx = (xa + xb) * 0.5, cz = (za + zb) * 0.5;
      const ux = L > 1e-3 ? dx / L : 1, uz = L > 1e-3 ? dz / L : 0;
      const hl = L * 0.5 + r, hw = r;
      const p0 = -cx * ux - cz * uz, q0 = -cx * uz + cz * ux;
      const baseCol = STRUCT[g.s.k], hTop = Math.max(1.2, g.s.h);
      for (let i = i0; i <= i1; i++) {
        const t = (i + 0.5 - WIDE / 2) / f;
        const p1 = t * ux + uz, q1 = t * uz - ux;
        let a = 1.5, b = STRUCT_FAR;
        if (Math.abs(p1) < 1e-9) { if (Math.abs(p0) > hl) continue; }
        else { const m0 = (-hl - p0) / p1, m1 = (hl - p0) / p1; a = Math.max(a, Math.min(m0, m1)); b = Math.min(b, Math.max(m0, m1)); }
        if (Math.abs(q1) < 1e-9) { if (Math.abs(q0) > hw) continue; }
        else { const m0 = (-hw - q0) / q1, m1 = (hw - q0) / q1; a = Math.max(a, Math.min(m0, m1)); b = Math.min(b, Math.max(m0, m1)); }
        if (a >= b) continue;
        const z = a;
        let foot = UP + (eye * f) / z;
        const peak = UP - ((hTop - eye) * f) / z;
        const cell = Math.min(WIDE / CELL, Math.round(i / CELL));
        let k = 0; while (k < STEPS - 1 && REACH[k + 1] < z - 4) k++;
        const hill = this.ridge[cell * STEPS + k];
        if (REACH[k] < z && hill > -500) foot = Math.min(foot, UP - hill);
        if (z > sDist[i]) foot = Math.min(foot, sPeak[i]);
        if (peak >= foot) continue;
        this.bar(px, i, peak, foot, mix(baseCol, z), 4);
        if (z < sDist[i]) { sDist[i] = z; sPeak[i] = peak; }
      }
    }
  }
  /** One hull: where each column's line of sight first meets her, and how high she stands there. */
  private hull(pic: Picture, z0: number, x0: number, v: Vessel, h: number, mix: (c: C, d: number, k?: number) => C, lit: number, eye: number) {
    const { f, px } = pic, s = Math.sin(h), c = Math.cos(h), L = v.len / 2, B = v.beam / 2, [low, high] = HULL[v.kind], paint = PAINT[v.kind], tone = paint[v.id % paint.length], glow = DARK[v.kind] ? lit : Math.max(lit, 0.42), near = Math.max(1, z0 - L - B), wide = ((L * Math.abs(s) + B * Math.abs(c)) / near) * f + 2, mid = z0 > 1 ? (x0 / z0) * f : 0, i0 = z0 > L ? Math.max(0, Math.floor(WIDE / 2 + mid - wide)) : 0, i1 = z0 > L ? Math.min(WIDE - 1, Math.ceil(WIDE / 2 + mid + wide)) : WIDE - 1;
    const body = mix(tone, z0, glow), shade = mix([tone[0] * 0.72, tone[1] * 0.72, tone[2] * 0.74], z0, glow), sail = mix([246, 246, 242], z0, glow), badge = v.kind === 'patrol' ? mix([32, 96, 212], z0, glow) : shade, sub = z0 > 150 ? 4 : 2; // samples across a pixel, so far-off edges are soft and not jagged
    const p0 = -x0 * s - z0 * c, q0 = -x0 * c + z0 * s;
    for (let i = i0; i <= i1; i++) {
      let hit = 0, zs = 0, top = 0, us = 0; for (let q = 0; q < sub; q++) {
        const t = (i + (q + 0.5) / sub - WIDE / 2) / f; // the line x = t z, against a box turned by h
        const p1 = t * s + c, q1 = t * c - s; let a = 0.5, b = 1e9; // along: p0 + p1 z, across: q0 + q1 z
        if (Math.abs(p1) < 1e-9) { if (Math.abs(p0) > L) continue; } else { const m0 = (-L - p0) / p1, m1 = (L - p0) / p1; a = Math.max(a, Math.min(m0, m1)); b = Math.min(b, Math.max(m0, m1)); }
        if (Math.abs(q1) < 1e-9) { if (Math.abs(q0) > B) continue; } else { const m0 = (-B - q0) / q1, m1 = (B - q0) / q1; a = Math.max(a, Math.min(m0, m1)); b = Math.min(b, Math.max(m0, m1)); }
        if (a >= b) continue; const u = (p0 + p1 * ((a + b) / 2)) / L; hit++; zs += a; us += u; top += this.shape(v.kind, u, low, high);
      }
      if (!hit) continue; const z = zs / hit, cover = hit / sub, u = us / hit, y = top / hit; let foot = UP + (eye * f) / z; const cell = Math.min(WIDE / CELL, Math.round(i / CELL)); let k = 0; while (k < STEPS - 1 && REACH[k + 1] < z - 4) k++; const hill = this.ridge[cell * STEPS + k]; if (REACH[k] < z && hill > -500) foot = Math.min(foot, UP - hill);
      if (z > this.sDist[i]) foot = Math.min(foot, this.sPeak[i]);
      const deck = UP - ((Math.min(y, low) - eye) * f) / z, peak = UP - ((y - eye) * f) / z; if (peak >= foot) continue;
      if (y > low) this.bar(px, i, peak, Math.min(foot, deck), v.kind === 'sailboat' || v.kind === 'moored' ? sail : badge, 0, cover); if (deck < foot) this.bar(px, i, deck, foot, Math.abs(u) > 0.96 ? shade : body, 0, cover);
    }
  }
  private shape(k: Kind, u: number, low: number, high: number): number {
    switch (k) { case 'sailboat': return u > -0.55 && u < 0.7 ? low + (high - low) * (u < 0.1 ? (u + 0.55) / 0.65 : (0.7 - u) / 0.6) : low; case 'moored': return Math.abs(u - 0.1) < 0.05 ? high : Math.abs(u) < 0.4 ? low + 0.8 : low; case 'powerboat': case 'patrol': return u > -0.5 && u < 0.35 ? high : low; case 'ferry': return Math.abs(u) < 0.8 ? high * 0.8 : low; case 'ship': return u < -0.62 && u > -0.85 ? high : Math.abs(u) < 0.85 ? low + 9 : low; case 'kayak': case 'jetski': return Math.abs(u) < 0.14 ? high : low; case 'tug': return u > -0.1 && u < 0.5 ? high * 0.7 : low; case 'dredger': return u > 0.2 && u < 0.45 ? high : Math.abs(u) < 0.8 ? low + 2 : low; case 'barge': case 'container': case 'towline': return low; default: return high * Math.sqrt(Math.max(0, 1 - u * u * 0.8)); }
  }
  /** Paints one column from `y0` down to `y1`, with soft ends. */
  private bar(px: Uint8Array, x: number, y0: number, y1: number, c: C, grain = 0, cover = 1) {
    const a = Math.max(0, y0), b = Math.min(TALL, y1); if (b <= a) return; for (let r = a | 0; r < b; r++) { const k = (Math.min(b, r + 1) - Math.max(a, r)) * cover; if (k <= 0) continue; const p = (r * WIDE + x) * 3, g = grain ? (noise[(x * 37 + r * 911) & 65535] * grain) / 9 : 0; if (k > 0.999) { px[p] = clamp(c[0] + g, 0, 255); px[p + 1] = clamp(c[1] + g, 0, 255); px[p + 2] = clamp(c[2] + g, 0, 255); continue; } px[p] = clamp(px[p] + (c[0] + g - px[p]) * k, 0, 255); px[p + 1] = clamp(px[p + 1] + (c[1] + g - px[p + 1]) * k, 0, 255); px[p + 2] = clamp(px[p + 2] + (c[2] + g - px[p + 2]) * k, 0, 255); }
  }
}
