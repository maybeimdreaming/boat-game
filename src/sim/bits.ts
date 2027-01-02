/** A yes or no for every cell of a big map, eight to a byte. */
export class Bits {
  readonly b: Uint8Array;
  constructor(n: number | Uint8Array) { this.b = typeof n === 'number' ? new Uint8Array((n + 7) >> 3) : n; }
  has(i: number): boolean { return (this.b[i >> 3] & (1 << (i & 7))) !== 0; }
  add(i: number) { this.b[i >> 3] |= 1 << (i & 7); }
}
