// Boxes on their way to the graphics card: what trim.ts and yards.ts build everything that stands out from a wall, or along a street, of.
export type RGB = readonly [r: number, g: number, b: number];
/** What a piece is made of. */
export const STUFF = { stone: 0, iron: 1, glass: 2, cloth: 3, wood: 4, lamp: 5, tin: 6, tar: 7, water: 8, pave: 9 } as const;
/** How far off a piece is drawn, in metres: what hangs on a window, what shapes a front, what shapes a roof line. */
export const SEEN = [85, 170, 330] as const;

/** One wall on the map: where it starts, the way along it and out of it, how long it is, how far along the shader has it start, and its width as the shader knows it. */
export interface Wall { x: number; y: number; tx: number; ty: number; nx: number; ny: number; l: number; at: number; w: number; /** Under a gable. */ gable: boolean }

/** Boxes on their way to the graphics card, sorted by how far off they are seen. */
export class Pieces {
  readonly kinds: [number[], number[], number[]] = [[], [], []]; /** What grows there (see yards.ts). */ readonly plants: number[] = [];
  clear() { for (const k of this.kinds) k.length = 0; this.plants.length = 0; }
  /** A box from its middle and its three edges, in the world of three.js. */
  raw(seen: number, x: number, y: number, z: number, a: readonly number[], b: readonly number[], c: readonly number[], col: RGB, stuff: number) {
    // A box that is turned inside out would be drawn from behind.
    const d = (a[1] * b[2] - a[2] * b[1]) * c[0] + (a[2] * b[0] - a[0] * b[2]) * c[1] + (a[0] * b[1] - a[1] * b[0]) * c[2], s = d < 0 ? -1 : 1;
    this.kinds[seen].push(a[0] * s, a[1] * s, a[2] * s, 0, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0, x, y, z, 1, col[0], col[1], col[2], stuff + 10 * seen);
  }
  /** Against a wall: `u` along it, `y` up, `d` out from it. */
  on(w: Wall, seen: number, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, col: RGB, stuff: number = STUFF.stone) {
    const u = (u0 + u1) / 2, d = (d0 + d1) / 2, L = u1 - u0, D = d1 - d0; this.raw(seen, w.x + w.tx * u + w.nx * d, (y0 + y1) / 2, -(w.y + w.ty * u + w.ny * d), [w.tx * L, 0, -w.ty * L], [0, y1 - y0, 0], [w.nx * D, 0, -w.ny * D], col, stuff);
  }
  /** A thin sheet that slopes from `y0` at `d0` to `y1` at `d1`. */
  slope(w: Wall, seen: number, u0: number, u1: number, d0: number, y0: number, d1: number, y1: number, thick: number, col: RGB, stuff: number) {
    const u = (u0 + u1) / 2, d = (d0 + d1) / 2, L = u1 - u0, D = d1 - d0, E = y1 - y0, k = Math.hypot(D, E); this.raw(seen, w.x + w.tx * u + w.nx * d, (y0 + y1) / 2, -(w.y + w.ty * u + w.ny * d), [w.tx * L, 0, -w.ty * L], [(-w.nx * E * thick) / k, (D / k) * thick, (w.ny * E * thick) / k], [w.nx * D, E, -w.ny * D], col, stuff);
  }
  /** Standing by itself on a roof, turned like the wall. */
  free(w: Wall, seen: number, x: number, y: number, y0: number, y1: number, l: number, d: number, col: RGB, stuff: number) { this.raw(seen, x, (y0 + y1) / 2, -y, [w.tx * l, 0, -w.ty * l], [0, y1 - y0, 0], [w.nx * d, 0, -w.ny * d], col, stuff); }
}

