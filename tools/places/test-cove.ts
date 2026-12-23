// A tiny place for trying things out: one island, one drawbridge, two docks and an anchorage. `?place=test-cove` opens it.
import type { PlaceDef } from '../kit/place.ts';
import { Builder } from '../kit/build.ts';
import { Canvas, curve, island, noise } from '../kit/shape.ts';
import type { Pt } from '../kit/shape.ts';

export default {
  id: 'test-cove', name: 'Test Cove', about: 'A small map for trying things out', start: 'West Dock', favourites: ['East Dock', 'Cove Anchorage'], ready: false, credit: 'Drawn for the game. Not a real place.', at: [-64_000, -64_000], look: 'tropic', climate: { dir: 5 },
  draw() {
    const c = new Canvas(256, 256, (x, y) => 6 + 2 * noise(x, y, 500) + Math.max(0, x - 500) * 0.02), shore = curve([[-1500, 1500], [-700, 1500], [-640, 700], [-760, 0], [-620, -600], [-800, -1500], [-1500, -1500]], false);
    c.land(shore, { shore: 'wall', rise: 1 }).land(island(180, -60, 260, 460, 0.1, 0.5), { shore: 'wall' }).land(island(350, 820, 180, 120, 0.4, 0, 0.3), { shore: 'beach', rough: 14 }).shoal(island(300, 640, 260, 120), 0.8); const b = new Builder(c, 512), line: Pt[] = [[-760, -40], [-60, -60]];
    b.causeway('Cove Bridge', line, { draws: [{ s: 420, gap: 46, h: 3.2 }] }); b.district({ area: [[-1300, -1300], [-620, -1300], [-620, 1300], [-1300, 1300]], block: [70, 130], kinds: [{ n: 1, w: [10, 14], l: [10, 16], h: [6, 9], green: 0.5 }] }); b.marina(-655, 520, 0, 95); b.marina(430, -160, 0, 80); b.docks(island(180, -60, 260, 460, 0.1, 0.5)); b.buoys([[900, -900], [-200, -700]], 40, 300); b.rock(700, 300, 5, true);
    return { b, places: [{ n: 'West Dock', x: -590, y: 520, mode: 'dock', sub: 'Mainland' }, { n: 'East Dock', x: 480, y: -160, mode: 'dock', sub: 'The Island' }, { n: 'Cove Anchorage', x: -200, y: 700, mode: 'anchor', sub: 'Test Cove' }], labels: [{ n: 'The Island', x: 180, y: -60, k: 'land' }, { n: 'Test Cove', x: -250, y: 350, k: 'water' }], routes: [], sea: (x) => x > 1000, tide: 0.6 };
  },
} satisfies PlaceDef;
