// Voices in a room: what one piece of speech looks like on the wire, and how it sounds from where you are. The server and the game both use this.
//
// Speech goes through the room's own server, on the connection that positions already use. Players never connect to each other, so nobody learns
// anybody else's address, and no outside service is needed. It is packed four bits to a sample (IMA ADPCM, a public standard from 1992), which
// every browser can do without a codec of its own. Nothing is kept anywhere: a piece that can't go out now is thrown away.

/** Samples a second, samples in a piece, and bytes in a piece as a client sends it. 25 pieces a second, about 8 KB. */
export const RATE = 16_000, PIECE = 640, HEADER = 5, SIZE = HEADER + PIECE / 2;
/** Metres at which a voice has faded to nothing. Two boats this far apart can just make each other out as boats. */
export const HEAR = 400;
/** Up to this far off a voice is as loud as it gets: side by side, or the next berth. */
const CLOSE = 25;
/** The first byte of a piece: one of many, or the last before a silence. */
export const MORE = 1, LAST = 2;

const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const SHIFT = [-1, -1, -1, -1, 2, 4, 6, 8];
/** Where the packing has got to. Each piece starts by saying so, so any piece can be read without the one before it. */
export interface Packer { value: number; index: number; seq: number }
export const packer = (): Packer => ({ value: 0, index: 0, seq: 0 });
const grow = (s: { value: number; index: number }, code: number) => {
  const step = STEPS[s.index];
  let d = step >> 3;
  if (code & 4) d += step;
  if (code & 2) d += step >> 1;
  if (code & 1) d += step >> 2;
  s.value = Math.max(-32768, Math.min(32767, code & 8 ? s.value - d : s.value + d));
  s.index = Math.max(0, Math.min(88, s.index + SHIFT[code & 7]));
};
/** One piece of speech, -1 to 1, ready to send. */
export function pack(pcm: Float32Array, s: Packer, last = false): Uint8Array {
  const out = new Uint8Array(SIZE);
  out[0] = last ? LAST : MORE;
  out[1] = s.seq;
  s.seq = (s.seq + 1) & 255;
  out[2] = s.value & 255;
  out[3] = (s.value >> 8) & 255;
  out[4] = s.index;
  for (let i = 0; i < PIECE; i++) {
    const v = pcm[i], want = Math.round(Math.max(-1, Math.min(1, v || 0)) * 32767), step = STEPS[s.index];
    let d = want - s.value, code = 0;
    if (d < 0) { code = 8; d = -d; }
    if (d >= step) { code |= 4; d -= step; }
    if (d >= step >> 1) { code |= 2; d -= step >> 1; }
    if (d >= step >> 2) code |= 1;
    grow(s, code);
    out[HEADER + (i >> 1)] |= i & 1 ? code << 4 : code;
  }
  return out;
}
export function unpack(b: Uint8Array): Float32Array {
  const out = new Float32Array(PIECE), s = { value: ((b[2] | (b[3] << 8)) << 16) >> 16, index: Math.min(88, b[4]) };
  for (let i = 0; i < PIECE; i++) {
    const c = b[HEADER + (i >> 1)];
    grow(s, i & 1 ? c >> 4 : c & 15);
    out[i] = s.value / 32768;
  }
  return out;
}
/** Whether this is a whole piece of speech, whoever sent it. */
export const isPiece = (b: Uint8Array) => b.length === SIZE && (b[0] === MORE || b[0] === LAST) && b[4] <= 88;

/** How loud somebody that far off is, 1 to 0. Halves with each doubling of the distance, like a real voice, and reaches nothing at HEAR. */
export function loudness(d: number): number {
  if (!(d < HEAR)) return 0;
  const end = 1 - (d / HEAR) ** 2;
  return (CLOSE / Math.max(CLOSE, d)) ** 0.9 * end;
}
/** Voices lose their edge over water: the pitch in Hz above which they are dulled. */
export const edge = (d: number) => 1300 + 6200 * Math.max(0, 1 - d / HEAR) ** 1.5;
/** Which side somebody `dx` east and `dy` north is on, for a boat heading `h`: -1 to port, 1 to starboard. In the middle when right beside you. */
export function side(dx: number, dy: number, h: number): number {
  const d = Math.hypot(dx, dy);
  return d < 1 ? 0 : ((dx * Math.cos(h) - dy * Math.sin(h)) / d) * Math.min(1, d / 15) * 0.85;
}
