// The boat from above with each side coloured by its damage, in the manner of a car's status screen.
import type { BoatId } from '../sim/boats.ts';
import type { Body, Zone } from '../sim/damage.ts';

interface HullShape {
  hull: string;
  deck: string;
  edge: Record<Zone, string>;
  motors: readonly [number, number][];
}

const NS = 'http://www.w3.org/2000/svg';
const SHAPES: Record<BoatId, HullShape> = {
  yacht: {
    hull: 'M40 4C52 18 62 40 62 66V150Q62 157 55 157H25Q18 157 18 150V66C18 40 28 18 40 4Z',
    deck: 'M27 74Q40 60 53 74V116H27Z M31 124H49V144H31Z',
    edge: {
      bow: 'M22 44C26 27 32 14 40 4C48 14 54 27 58 44',
      port: 'M20.5 52C19 56 18 61 18 66V132',
      starboard: 'M59.5 52C61 56 62 61 62 66V132',
      stern: 'M18 140V150Q18 157 25 157H55Q62 157 62 150V140',
    },
    motors: [[28, 146], [46, 146]],
  },
  runabout: {
    hull: 'M40 12C50 28 57 50 57 76V146Q57 152 51 152H29Q23 152 23 146V76C23 50 30 28 40 12Z',
    deck: 'M29 66Q40 54 51 66V80Q40 72 29 80Z M29 88H51V134Q40 138 29 134Z',
    edge: {
      bow: 'M25.5 52C29 36 34 22 40 12C46 22 51 36 54.5 52',
      port: 'M24.2 59C23.4 64 23 70 23 76V132',
      starboard: 'M55.8 59C56.6 64 57 70 57 76V132',
      stern: 'M23 139V146Q23 152 29 152H51Q57 152 57 146V139',
    },
    motors: [[30, 141], [44, 141]],
  },
  catamaran: {
    hull: 'M19 6C26 18 29 32 30 42H50C51 32 54 18 61 6C67 20 70 42 70 68V150Q70 156 64 156H54Q49 156 49 150V140H31V150Q31 156 26 156H16Q10 156 10 150V68C10 42 13 20 19 6Z',
    deck: 'M20 56H60V108H20Z M24 114H56V132H24Z',
    edge: {
      bow: 'M12 42C14 25 16 14 19 6C25 16 28 30 30 42H50C52 30 55 16 61 6C64 14 66 25 68 42',
      port: 'M11.2 50C10.4 56 10 62 10 68V134',
      starboard: 'M68.8 50C69.6 56 70 62 70 68V134',
      stern: 'M10 142V150Q10 156 16 156H26Q31 156 31 150V140H49V150Q49 156 54 156H64Q70 156 70 150V142',
    },
    motors: [[17, 145], [57, 145]],
  },
  launch: {
    hull: 'M40 7C55 15 65 36 65 62V148Q65 156 56 156H24Q15 156 15 148V62C15 36 25 15 40 7Z',
    deck: 'M24 54H56V102H24Z M26 110H54V142H26Z',
    edge: {
      bow: 'M19 42C23 24 30 13 40 7C50 13 57 24 61 42',
      port: 'M16.8 49C15.6 53 15 57 15 62V132',
      starboard: 'M63.2 49C64.4 53 65 57 65 62V132',
      stern: 'M15 140V148Q15 156 24 156H56Q65 156 65 148V140',
    },
    motors: [[27, 145], [47, 145]],
  },
};
const ZONES: readonly Zone[] = ['bow', 'port', 'starboard', 'stern'];
const make = (tag: string, at: Record<string, string>) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
export const tier = (health: number) => (health > 0.75 ? 'good' : health > 0.4 ? 'worn' : 'bad');

export function boatDiagram(boatId: BoatId = 'yacht'): { el: SVGSVGElement; set(b: Body): void; setBoat(id: BoatId): void } {
  const el = make('svg', { viewBox: '0 0 80 162', class: 'boat', role: 'img' }) as SVGSVGElement, water = make('rect', { x: '8', width: '64', class: 'water' }), clip = make('clipPath', { id: `h${Math.random().toString(36).slice(2, 8)}` });
  const clipPath = make('path', {}), bodyPath = make('path', { class: 'body' }), deckPath = make('path', { class: 'deck' });
  clip.append(clipPath);
  const flood = make('g', { 'clip-path': `url(#${clip.id})` }); flood.append(water);
  const sides = {} as Record<Zone, Element>;
  el.append(clip, bodyPath, flood, deckPath);
  for (const z of ZONES) { sides[z] = make('path', { class: 'side' }); el.append(sides[z]); }
  const motors = [0, 1].map(() => { const m = make('rect', { width: '6', height: '9', rx: '2', class: 'motor' }); el.append(m); return m; });
  const setBoat = (id: BoatId) => {
    const s = SHAPES[id] ?? SHAPES.yacht;
    clipPath.setAttribute('d', s.hull); bodyPath.setAttribute('d', s.hull); deckPath.setAttribute('d', s.deck);
    for (const z of ZONES) sides[z].setAttribute('d', s.edge[z]);
    s.motors.forEach(([x, y], i) => { motors[i].setAttribute('x', String(x)); motors[i].setAttribute('y', String(y)); });
  };
  setBoat(boatId);
  return { el, setBoat, set(b) {
    for (const z of ZONES) sides[z].setAttribute('class', `side ${b[z] < 0.02 ? '' : tier(1 - b[z])}`); for (const m of motors) m.setAttribute('class', `motor ${b.motors > 0.98 ? '' : tier(b.motors)}`);
    const h = 154 * Math.min(1, b.water); water.setAttribute('y', String(158 - h)); water.setAttribute('height', String(h)); el.setAttribute('aria-label', `Hull ${Math.round(b.hull * 100)}%, motors ${Math.round(b.motors * 100)}%`);
  } };
}
