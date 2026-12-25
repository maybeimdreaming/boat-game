// Helpers for fitting large world textures within GPU limits (GL_MAX_TEXTURE_SIZE).

/** Hard ceiling for procedural world data textures (uClear, uZ) to avoid >4096 failures and excess VRAM. */
export const MAX_WORLD_TEX = 4096;

/** Integer stride (>= minStep) so both dimensions fit within `maxTex`. */
export function fitStep(w: number, h: number, maxTex: number, minStep = 1): number {
  const cap = Math.max(256, Math.floor(maxTex));
  return Math.max(minStep, Math.ceil(Math.max(w, h) / cap));
}

/** Aspect-preserving dimensions fitting within `maxTex`, or null if already within limits. */
export function fitImageSize(w: number, h: number, maxTex: number): [number, number] | null {
  const cap = Math.max(256, Math.floor(maxTex));
  const peak = Math.max(w, h);
  if (peak <= cap) return null;
  const k = cap / peak;
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** Downsamples a single-channel Uint8 grid by an integer stride using box averaging. */
export function downsampleU8(src: Uint8Array, w: number, h: number, step: number): { data: Uint8Array; tw: number; th: number } {
  if (step <= 1) return { data: src, tw: w, th: h };
  const tw = Math.floor(w / step), th = Math.floor(h / step);
  const data = new Uint8Array(tw * th);
  const inv = 1 / (step * step);
  for (let r = 0; r < th; r++) {
    const r0 = r * step;
    for (let c = 0; c < tw; c++) {
      const c0 = c * step;
      let sum = 0;
      for (let j = 0; j < step; j++) {
        const row = (r0 + j) * w + c0;
        for (let i = 0; i < step; i++) sum += src[row + i];
      }
      data[r * tw + c] = Math.round(sum * inv);
    }
  }
  return { data, tw, th };
}

/** Downsamples decimetre Int16 elevations by an integer stride into HalfFloat metres. */
export function downsampleZHalf(
  src: Int16Array,
  w: number,
  h: number,
  step: number,
  toHalf: (v: number) => number,
): { data: Uint16Array; tw: number; th: number } {
  const tw = Math.floor(w / step), th = Math.floor(h / step);
  const data = new Uint16Array(tw * th);
  if (step <= 1) {
    const half = new Uint16Array(65536);
    for (let i = 0; i < 65536; i++) half[i] = toHalf((i - 32768) / 10);
    for (let i = 0; i < data.length; i++) data[i] = half[src[i] + 32768];
    return { data, tw, th };
  }
  const inv = 1 / (step * step * 10);
  for (let r = 0; r < th; r++) {
    const r0 = r * step;
    for (let c = 0; c < tw; c++) {
      const c0 = c * step;
      let sum = 0;
      for (let j = 0; j < step; j++) {
        const row = (r0 + j) * w + c0;
        for (let i = 0; i < step; i++) sum += src[row + i];
      }
      data[r * tw + c] = toHalf(sum * inv);
    }
  }
  return { data, tw, th };
}
