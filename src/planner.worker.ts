import { Planner } from './sim/planner.ts';
import type { Grid } from './sim/planner.ts';
let p: Planner | null = null;
self.onmessage = (e: MessageEvent<{ grid?: Grid; id?: number; q?: [number, number, number, number] }>) => { const { grid, id, q } = e.data; if (grid) p = new Planner(grid); else if (p && q) self.postMessage({ id, path: p.plan(...q) }); };
