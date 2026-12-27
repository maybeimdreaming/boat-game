// The game can start offline. Callers keep playing their local sounds until the take is decoded.
export const TAKES = ['thunder', 'rain', 'wind', 'ocean', 'birds'] as const;
type Take = typeof TAKES[number];

export class Recordings {
  private decoded = new Map<Take, AudioBuffer>();
  private retry = new Map<Take, number>();

  get(c: BaseAudioContext, key: Take): AudioBuffer | undefined {
    const ready = this.decoded.get(key);
    if (ready || typeof c.decodeAudioData !== 'function' || typeof fetch !== 'function'
      || c.currentTime < (this.retry.get(key) ?? 0)) return ready;
    this.retry.set(key, Infinity);
    void this.load(c, key);
  }

  private async load(c: BaseAudioContext, key: Take) {
    try {
      const res = await fetch('./sounds/' + key + '.mp3');
      if (!res.ok) throw new Error(String(res.status));
      this.decoded.set(key, await c.decodeAudioData(await res.arrayBuffer()));
      this.retry.delete(key);
    } catch {
      // A missing file, unsupported codec or offline session shouldn't retry every frame.
      this.retry.set(key, c.currentTime + 60);
    }
  }
}

export const recordings = new Recordings();
