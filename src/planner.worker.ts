// Off the main thread: unpacks the map at start-up, then answers route questions.
import { Planner, tolls } from './sim/planner.ts';
import type { Grid } from './sim/planner.ts';
import { gunzip, unpack } from './sim/world.ts';
import type { Meta } from './sim/world.ts';

const say = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
let p: Planner | null = null;
self.onmessage = async (e: MessageEvent<{ meta?: Meta; bin?: ArrayBuffer; grid?: Grid; id: number; q: [number, number, number, number, object?] }>) => {
  const { meta, bin, grid, id, q } = e.data;
  if (meta && bin) {
    try { const w = unpack(meta, await gunzip(bin)), clear = w.clear.slice(); say({ z: w.z, cur: w.cur.slice(), clear: w.clear, reach: w.reach.b, open: w.open.slice() }, [w.z.buffer, w.clear.buffer, w.reach.b.buffer]); p = new Planner({ w: w.w, h: w.h, dx: w.dx, dy: w.dy, clear, toll: tolls(w) }); } catch (x) { say({ error: String(x) }); }
  } else if (grid) p = new Planner(grid);
  else { try { say({ id, path: p ? p.plan(...q) : null }); } catch { say({ id, path: null }); } }
};
