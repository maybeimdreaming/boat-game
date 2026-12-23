// Practises in the background on the player's own machine. Started and stopped by learner.ts, which is what the interface should use.
import { Coach, Gym } from './practice.ts';
import type { CoachStart } from './practice.ts';
import { gunzip, unpack } from './world.ts';
import type { Meta } from './world.ts';

export type ToWorker = { type: 'start'; data: string; from: CoachStart; duty: number } | { type: 'stop' };
let running = 0, gym: Gym | null = null;
self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data, me = ++running; if (m.type === 'stop') return;
  try {
    if (!gym) {
      const get = async (f: string) => { const r = await fetch(m.data + f); if (!r.ok) throw new Error(`${f} ${r.status}`); return r; };
      const [meta, bin] = await Promise.all([get('sfbay.json').then((r) => r.json() as Promise<Meta>), get('sfbay.bin').then((r) => r.arrayBuffer())]); gym = new Gym(unpack(meta, await gunzip(bin)));
    }
    const runs = new Coach(gym, m.from).practise(); let told = 0;
    while (me === running) {
      const t = performance.now(), news = runs.next().value, took = performance.now() - t; if (me !== running) return;
      if (news.adopted || news.last || performance.now() - told > 500) { told = performance.now(); self.postMessage(news); }
      // Rest between runs so the game, and the fan, never notice.
      await new Promise((ok) => setTimeout(ok, Math.max(4, took * (1 / m.duty - 1))));
    }
  } catch (err) { self.postMessage({ error: String(err) }); }
};
