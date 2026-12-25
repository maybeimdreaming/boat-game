// The character editor: pages of choices beside a close-up of whoever is at the helm. Sock Boy's own for now: the ordinary heads
// are still in the look and the model, and `head: 'person'` draws one, but nothing here offers them.
import { ACCENTS, DYES, GOLD, HAIRS, OUTFITS, SKINS, SOCK_BOY, YARNS, dress, surprise, wearOf, type Look, type Wear } from '../sim/look.ts';
import { holdFocus, mark, rove } from './a11y.ts';
import { Rows } from './controls.ts';

const PAGES = ['Outfits', 'Sock', 'Face', 'Hat', 'Clothes', 'Extras'] as const; let page: (typeof PAGES)[number] = 'Outfits';
/** How close the camera comes on each page: all of him, or his head and shoulders. */
const ZOOM = { Outfits: 1, Sock: 0.55, Face: 0.45, Hat: 0.55, Clothes: 0.95, Extras: 0.55 };
export const zoomOf = () => ZOOM[page];
/** Fills `body` with the choices for `look` and calls `change` after each one. */
export function drawCharacter(body: HTMLElement, look: Look, change: (l: Look) => void, golden = false, near: (zoom: number) => void = () => {}) {
  holdFocus(body); const at = body.scrollTop; body.replaceChildren(); const p = new Rows(body), again = () => drawCharacter(body, look, change, golden, near);
  const set = (o: Partial<Look>, redraw = false) => { Object.assign(look, o); change(look); if (redraw) again(); }, W = () => wearOf(look), wear = (o: Partial<Wear>, redraw = false) => set({ wear: { ...W(), ...o } }, redraw);
  const nav = document.createElement('nav'); nav.className = 'looks'; nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Character pages'); PAGES.forEach((n, i) => { const b = document.createElement('button'); b.id = `look${i}`; b.textContent = n; b.setAttribute('role', 'tab'); b.classList.toggle('on', n === page); b.onclick = () => { page = n; again(); body.scrollTop = 0; near(ZOOM[n]); }; nav.append(b); }); mark(nav, 'tab', (_, i) => PAGES[i] === page); rove(nav, 'tab'); body.append(nav);
  /** A set of named choices. `redraw` when picking one changes what else is on the page. */
  const pick = <K extends 'toe' | 'weave' | 'eyes' | 'brows' | 'mouth' | 'fuzz' | 'specs' | 'top' | 'sleeves' | 'pattern' | 'over' | 'bottom' | 'shoes' | 'neck'>(head: string, k: K, opts: readonly (readonly [Wear[K], string])[], redraw = false) => { p.head(head); p.seg<Wear[K]>(opts, () => W()[k], (v) => wear({ [k]: v } as Partial<Wear>, redraw)); body.lastElementChild!.classList.add('picks'); };
  const dye = (label: string, k: 'top2' | 'eyec' | 'overc' | 'shoec' | 'neckc', cols: readonly number[] = DYES) => p.swatches(label, cols, () => W()[k], (c) => wear({ [k]: c })), sub = (t: string) => { const e = document.createElement('p'); e.className = 'sub'; e.textContent = t; body.append(e); };
  if (page === 'Outfits') {
    const grid = document.createElement('div'); grid.className = 'fits'; for (const o of OUTFITS) { const b = document.createElement('button'), i = document.createElement('i'), hue = (c: number) => `#${c.toString(16).padStart(6, '0')}`; i.style.background = `linear-gradient(${hue(o[2].over && o[2].over !== 'none' ? o[2].overc! : o[1].top!)} 58%, ${hue(o[1].legs!)} 58%)`; b.append(i, o[0]); b.onclick = () => { dress(look, o); set({}); }; grid.append(b); } p.head('Ready to wear'); body.append(grid);
    p.button('Surprise me', () => { surprise(look, Math.random); set({}); }); p.note('Start from one of these, then change anything on the other pages.');
    p.head('Height'); p.seg([['0.93', 'Short'], ['1', 'Medium'], ['1.06', 'Tall']] as const, () => (look.height < 0.97 ? '0.93' : look.height > 1.03 ? '1.06' : '1'), (v) => set({ height: Number(v) })); p.head('Build'); p.seg([['0.92', 'Slim'], ['1', 'Medium'], ['1.12', 'Broad']] as const, () => (look.build < 0.96 ? '0.92' : look.build > 1.06 ? '1.12' : '1'), (v) => set({ build: Number(v) })); p.head('Skin'); p.swatches('Skin tone', SKINS, () => look.skin, (c) => set({ skin: c }));
  } else if (page === 'Sock') {
    p.head('Sock'); p.swatches('Sock colour', golden ? [...YARNS, GOLD] : YARNS, () => look.sock, (c) => set({ sock: c })); if (golden) p.note('The gold one came with the artifact.');
    pick('Pattern', 'weave', [['plain', 'Plain'], ['hoops', 'Hoops'], ['dots', 'Dots'], ['diamonds', 'Diamonds'], ['twotone', 'Two-tone']]); p.head('Toe and heel'); p.swatches('Toe and heel colour', ACCENTS, () => look.stripe, (c) => set({ stripe: c })); p.head('Cuff stripe and pattern'); p.swatches('Cuff stripe colour', ACCENTS, () => look.stripe2, (c) => set({ stripe2: c }));
    pick('Toe flops', 'toe', [['side', 'Right'], ['left', 'Left'], ['back', 'Back'], ['front', 'Forward'], ['up', 'Straight up']]); if (look.hat !== 'none') p.note('Tucked in while he has a hat on.');
  } else if (page === 'Face') {
    pick('Eyes', 'eyes', [['buttons', 'Buttons'], ['googly', 'Googly'], ['sleepy', 'Sleepy'], ['crosses', 'Stitches']]); dye('Eye colour', 'eyec', [0x151820, 0x8a5a34, 0x2f6b4f, 0x2f7bff, 0xc2402f, 0x8b5fbf]);
    pick('Eyebrows', 'brows', [['soft', 'Soft'], ['cheeky', 'Raised'], ['stern', 'Stern'], ['none', 'None']]); pick('Mouth', 'mouth', [['smile', 'Smile'], ['grin', 'Grin'], ['smirk', 'Smirk'], ['flat', 'Flat'], ['oh', 'Surprised'], ['tongue', 'Tongue out']]);
    pick('Whiskers', 'fuzz', [['none', 'None'], ['moustache', 'Moustache'], ['handlebar', 'Handlebar'], ['goatee', 'Goatee'], ['beard', 'Beard']], true); if (W().fuzz !== 'none') p.swatches('Whisker colour', HAIRS, () => look.hair, (c) => set({ hair: c })); p.toggle('Rosy cheeks', '', () => W().blush, (v) => wear({ blush: v }));
  } else if (page === 'Hat') {
    p.head('Hat'); p.seg([['none', 'None'], ['captain', 'Captain'], ['sailor', 'Sailor'], ['cap', 'Cap'], ['beanie', 'Beanie'], ['bucket', 'Bucket'], ['sun', 'Sun hat'], ['cowboy', 'Cowboy'], ['pirate', 'Pirate'], ['viking', 'Viking'], ['tophat', 'Top hat'], ['crown', 'Crown'], ['party', 'Party'], ['headphones', 'Headphones']] as const, () => look.hat as Exclude<Look['hat'], 'hood'>, (v) => set({ hat: v, wear: { ...W(), hatc: -1 } }, true)); body.lastElementChild!.classList.add('picks');
    if (look.hat !== 'none') { p.head('Colour'); p.seg([['own', 'As it comes'], ['pick', 'Choose']] as const, () => (W().hatc < 0 ? 'own' : 'pick'), (v) => wear({ hatc: v === 'own' ? -1 : DYES[5] }, true)); if (W().hatc >= 0) p.swatches('Hat colour', DYES, () => W().hatc, (c) => wear({ hatc: c })); }
  } else if (page === 'Clothes') {
    pick('Top', 'top', [['jacket', 'Zip top'], ['tee', 'T-shirt'], ['polo', 'Polo'], ['shirt', 'Shirt'], ['sweater', 'Sweater'], ['sailor', 'Sailor']]); p.swatches('Top colour', DYES, () => look.top, (c) => set({ top: c })); pick('Sleeves', 'sleeves', [['short', 'Short'], ['long', 'Long'], ['none', 'None']]);
    pick('Pattern', 'pattern', [['plain', 'Plain'], ['stripes', 'Stripes'], ['band', 'Band'], ['dots', 'Dots'], ['flowers', 'Flowers'], ['anchor', 'Anchor']]); sub('Pattern and collar colour'); dye('Pattern colour', 'top2');
    pick('Over it', 'over', [['none', 'Nothing'], ['lifevest', 'Life vest'], ['blazer', 'Blazer'], ['waistcoat', 'Waistcoat'], ['slicker', 'Rain jacket']], true); if (W().over !== 'none') dye('Coat colour', 'overc');
    pick('Legs', 'bottom', [['trousers', 'Trousers'], ['shorts', 'Shorts'], ['overalls', 'Overalls']]); p.swatches('Trouser colour', DYES, () => look.legs, (c) => set({ legs: c }));
    pick('Shoes', 'shoes', [['sneakers', 'Sneakers'], ['boots', 'Boots'], ['loafers', 'Loafers'], ['flipflops', 'Flip-flops'], ['none', 'None']], true); if (W().shoes !== 'none') dye('Shoe colour', 'shoec'); p.toggle('Matching socks', 'Seen with shorts, flip-flops or no shoes', () => W().socks, (v) => wear({ socks: v }));
  } else {
    pick('Glasses', 'specs', [['none', 'None'], ['shades', 'Sunglasses'], ['aviators', 'Aviators'], ['round', 'Round'], ['hearts', 'Hearts'], ['goggles', 'Goggles'], ['patch', 'Eye patch'], ['monocle', 'Monocle']]);
    pick('Round his neck', 'neck', [['none', 'Nothing'], ['bandana', 'Bandana'], ['scarf', 'Scarf'], ['tie', 'Tie'], ['bow', 'Bow tie'], ['chain', 'Gold chain'], ['lei', 'Flowers']], true); if (!['none', 'chain'].includes(W().neck)) dye('Neckwear colour', 'neckc'); p.toggle('Wristwatch', '', () => W().watch, (v) => wear({ watch: v }));
  }
  body.scrollTop = at;
}
export const fresh = (): Look => ({ ...SOCK_BOY, wear: undefined });
