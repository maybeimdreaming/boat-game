// The boat from above with each side coloured by its damage, in the manner of a car's status screen.
import type { Body, Zone } from '../sim/damage.ts';

const NS = 'http://www.w3.org/2000/svg', HULL = 'M40 4C52 18 62 40 62 66V150Q62 157 55 157H25Q18 157 18 150V66C18 40 28 18 40 4Z';
/** Each side as a stroke along the edge of the hull. */
const EDGE: Record<Zone, string> = { bow: 'M22 44C26 27 32 14 40 4C48 14 54 27 58 44', port: 'M20.5 52C19 56 18 61 18 66V132', starboard: 'M59.5 52C61 56 62 61 62 66V132', stern: 'M18 140V150Q18 157 25 157H55Q62 157 62 150V140' };
const make = (tag: string, at: Record<string, string>) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
export const tier = (health: number) => (health > 0.75 ? 'good' : health > 0.4 ? 'worn' : 'bad');

export function boatDiagram(): { el: SVGSVGElement; set(b: Body): void } {
  const el = make('svg', { viewBox: '0 0 80 162', class: 'boat', role: 'img' }) as SVGSVGElement, water = make('rect', { x: '18', width: '44', class: 'water' }), clip = make('clipPath', { id: `h${Math.random().toString(36).slice(2, 8)}` }); clip.append(make('path', { d: HULL }));
  const flood = make('g', { 'clip-path': `url(#${clip.id})` }); flood.append(water); const sides = {} as Record<Zone, Element>;
  el.append(clip, make('path', { d: HULL, class: 'body' }), flood, make('path', { d: 'M27 74Q40 60 53 74V116H27Z M31 124H49V144H31Z', class: 'deck' })); for (const z of Object.keys(EDGE) as Zone[]) { sides[z] = make('path', { d: EDGE[z], class: 'side' }); el.append(sides[z]); }
  const motors = [28, 46].map((x) => { const m = make('rect', { x: String(x), y: '146', width: '6', height: '9', rx: '2', class: 'motor' }); el.append(m); return m; });
  return { el, set(b) {
    for (const z of Object.keys(EDGE) as Zone[]) sides[z].setAttribute('class', `side ${b[z] < 0.02 ? '' : tier(1 - b[z])}`); for (const m of motors) m.setAttribute('class', `motor ${b.motors > 0.98 ? '' : tier(b.motors)}`);
    const h = 154 * Math.min(1, b.water); water.setAttribute('y', String(158 - h)); water.setAttribute('height', String(h)); el.setAttribute('aria-label', `Hull ${Math.round(b.hull * 100)}%, motors ${Math.round(b.motors * 100)}%`);
  } };
}
