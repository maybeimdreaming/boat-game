// Real recordings, each fetched the first time it is wanted and kept in memory from then on. Nothing here is loaded with the page.
// Where every file came from is in public/sounds/SOURCES.txt, and tools/sounds.mjs cuts them. Only public domain and CC0 recordings go in.

/** How many takes there are of each sound: `gull-1.mp3`, `gull-2.mp3` and so on, in public/sounds. */
export const TAKES = {
  'thunder-near': 3, 'thunder-mid': 3, 'thunder-far': 3, gull: 2, car: 3, foghorn: 3, shiphorn: 2, creak: 2,
  rain: 1, downpour: 1, roof: 1, wind: 1, gale: 1, ocean: 1, wake: 1, lap: 1, city: 1, streets: 1, birds: 1, crickets: 1, treefrogs: 1,
} as const;
export type Take = keyof typeof TAKES;
/** Steady sounds, which go round and round for as long as they last. */
const LOOPS: ReadonlySet<Take> = new Set<Take>(['rain', 'downpour', 'roof', 'wind', 'gale', 'ocean', 'wake', 'lap', 'city', 'streets', 'birds', 'crickets', 'treefrogs']);
/** Seconds before a file that could not be fetched is asked for again. */
const AGAIN = 60;
/** Seconds a recording is kept in memory after it was last asked for. The browser still has the file, so it comes back quickly. */
const KEEP = 240;
/** Seconds that the end of a loop is mixed into its start, and the most that is thrown away at either end, where an mp3 can have a little silence. */
const JOIN = 1.2, EDGE = 0.07;

/** The same sound without a gap or a jump where it starts over. */
export function seamless(c: BaseAudioContext, b: AudioBuffer): AudioBuffer {
  const sr = b.sampleRate, edge = Math.floor(EDGE * sr), join = Math.floor(JOIN * sr), n = b.length - 2 * edge - join; if (n < 2 * join) return b;
  const out = c.createBuffer(b.numberOfChannels, n, sr); for (let ch = 0; ch < b.numberOfChannels; ch++) {
    const from = b.getChannelData(ch), to = out.getChannelData(ch); to.set(from.subarray(edge, edge + n));
    for (let i = 0; i < join; i++) { const u = (i / join) * (Math.PI / 2); to[i] = from[edge + i] * Math.sin(u) + from[edge + n + i] * Math.cos(u); }
  }
  return out;
}

export class Recordings {
  private readonly here = new Map<string, AudioBuffer>(); private readonly due = new Map<string, number>(); private readonly last = new Map<Take, number>(); private readonly used = new Map<Take, number>();
  /** Has a sound fetched, every take of it, unless it is here or on its way. */
  want(c: BaseAudioContext, k: Take) {
    if (typeof c.decodeAudioData !== 'function' || typeof fetch !== 'function') return;
    this.used.set(k, c.currentTime);
    for (let i = 1; i <= TAKES[k]; i++) { const f = `${k}-${i}`; if (this.here.has(f) || c.currentTime < (this.due.get(f) ?? 0)) continue; this.due.set(f, Infinity); void this.load(c, k, f); }
  }
  private async load(c: BaseAudioContext, k: Take, f: string) {
    try { const r = await fetch(`./sounds/${f}.mp3`); if (!r.ok) throw new Error(String(r.status)); const b = await c.decodeAudioData(await r.arrayBuffer()); this.here.set(f, LOOPS.has(k) ? seamless(c, b) : b); this.due.delete(f); this.tidy(c.currentTime); }
    catch { this.due.set(f, c.currentTime + AGAIN); }
  }
  private tidy(t: number) { for (const f of this.here.keys()) if (t - (this.used.get(f.slice(0, f.lastIndexOf('-')) as Take) ?? t) > KEEP) this.here.delete(f); }
  /** One of the takes that have arrived, or nothing until the first has. `which` always gives the same one; without it no take comes twice running. */
  get(c: BaseAudioContext, k: Take, which?: number): AudioBuffer | undefined {
    this.want(c, k); const all: number[] = []; for (let i = 1; i <= TAKES[k]; i++) if (this.here.has(`${k}-${i}`)) all.push(i);
    if (which !== undefined) return this.here.get(`${k}-${1 + (which % TAKES[k])}`);
    const fresh = all.length > 1 ? all.filter((i) => i !== this.last.get(k)) : all, i = fresh[Math.floor(Math.random() * fresh.length)]; if (!i) return undefined; this.last.set(k, i); return this.here.get(`${k}-${i}`);
  }
}

export const recordings = new Recordings();
