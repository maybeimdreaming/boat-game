// Turns two of the bay's shut road bridges into ones that open, and gives the boat a reason to go through one of them.
// Works on the baked public/data/sfbay.json, so run it once after tools/bake.ts. Running it twice changes nothing.
import fs from 'node:fs';
import type { Drawbridge, Meta } from '../src/sim/world.ts';

const file = new URL('../public/data/sfbay.json', import.meta.url), meta = JSON.parse(fs.readFileSync(file, 'utf8')) as Meta;
if (meta.drawbridges) { console.log('already done'); process.exit(); }
const within = (p: number[], x0: number, x1: number, y0: number, y1: number) => { for (let i = 0; i < p.length; i += 2) if (p[i] < x0 || p[i] > x1 || p[i + 1] < y0 || p[i + 1] > y1) return false; return true; };
/** The charted decks that these spans replace. */
const DECKS = [[3035, 3090, -5942, -5880], [3398, 3428, -9240, -9090]], before = meta.structures.length;
meta.structures = meta.structures.filter((s) => !(s.k === 'lowbridge' && DECKS.some(([a, b, c, d]) => within(s.p, a, b, c, d))));
// Mission Creek's mouth is a little narrow for the 10 m grid, so its two walls stand 4 m further back.
let moved = 0; for (const s of meta.structures) if (s.k === 'wall') { const k = s.p[0] === 3066.7 && s.p[1] === -5883 ? 1 : s.p[0] === 3056.9 && s.p[1] === -5951.7 ? -1 : 0; if (k) { moved++; s.p = s.p.map((v, i) => Math.round((v + (i % 2 ? 3.4 : -2.2) * k) * 10) / 10); } }
meta.structures.push({ k: 'pier', r: 1.5, h: 2.2, c: 0, p: [2912, -6033, 2950, -5995] }); // the landing stage in the creek
meta.drawbridges = [
  { n: 'Third Street Bridge', a: [3050.5, -5891], b: [3074, -5930.5], w: 22, clear: 2.4, k: 'bascule' },
  { n: 'Illinois Street Bridge', a: [3410, -9101], b: [3412.5, -9212], w: 13, clear: 2.6, k: 'lift', every: 300, phase: 120 },
] satisfies Drawbridge[];
meta.places.push({ n: 'China Basin', x: 2935, y: -6018, mode: 'dock', sub: 'San Francisco, behind the drawbridge' });
if (moved !== 2 || before - meta.structures.length !== 3) throw new Error(`the map is not the one this was written for (${moved}, ${before - meta.structures.length})`);
fs.writeFileSync(file, JSON.stringify(meta));
