export type Kind = 'crossing' | 'stall' | 'car' | 'bench' | 'stop' | 'pair';
export interface Site {
  kind: Kind; x: number; y: number; z: number; angle: number;
  radius: number; seed: number; half: number;
}

/** The renderer asks only for nearby streets. The map kit already checked their footprints. */
export class StreetMap {
  private cells = new Map<string, Site[]>();
  constructor(sites: Site[]) {
    for (const s of sites) {
      const key = Math.floor(s.x / 256) + ',' + Math.floor(s.y / 256);
      const cell = this.cells.get(key);
      if (cell) cell.push(s);
      else this.cells.set(key, [s]);
    }
  }
  nearby(x: number, y: number, reach: number) {
    const result: Site[] = [];
    const dist = (s: Site) => (s.x - x) ** 2 + (s.y - y) ** 2;
    for (let j = Math.floor((y - reach) / 256); j <= Math.floor((y + reach) / 256); j++)
      for (let i = Math.floor((x - reach) / 256); i <= Math.floor((x + reach) / 256); i++)
        for (const s of this.cells.get(i + ',' + j) ?? []) if (dist(s) <= reach * reach) result.push(s);
    return result.sort((a, b) => dist(a) - dist(b));
  }
}
