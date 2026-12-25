// The character editor: rows of choices beside a close-up of whoever is at the helm.
import { CLOTHES, GOLD, HAIRS, SKINS, SOCKS, SOCK_BOY, STRIPES, TROUSERS, type Look } from '../sim/look.ts';
import { holdFocus } from './a11y.ts';
import { Rows } from './controls.ts';

/** Fills `body` with the choices for `look` and calls `change` after each one. */
export function drawCharacter(body: HTMLElement, look: Look, change: (l: Look) => void, golden = false) {
  holdFocus(body); const at = body.scrollTop; body.replaceChildren(); const p = new Rows(body), set = (o: Partial<Look>, again = false) => { Object.assign(look, o); change(look); if (again) drawCharacter(body, look, change, golden); }, sock = look.head === 'sock';
  p.head('Head'); p.seg([['sock', 'Sock'], ['person', 'Person']] as const, () => look.head, (v) => set({ head: v }, true));
  if (sock) { p.head('Sock'); p.swatches('Sock colour', golden ? [...SOCKS, GOLD] : SOCKS, () => look.sock, (c) => set({ sock: c })); if (golden) p.note('The gold one came with the artifact.'); p.head('Toe and heel'); p.swatches('Toe and heel colour', STRIPES, () => look.stripe, (c) => set({ stripe: c })); p.head('Cuff stripe'); p.swatches('Cuff stripe colour', STRIPES, () => look.stripe2, (c) => set({ stripe2: c })); }
  p.head('Skin'); p.swatches('Skin tone', SKINS, () => look.skin, (c) => set({ skin: c }));
  if (!sock) {
    p.head('Hair'); p.seg([['short', 'Short'], ['long', 'Long'], ['bun', 'Bun'], ['curly', 'Curly'], ['bald', 'None']] as const, () => look.style, (v) => set({ style: v })); p.swatches('Hair colour', HAIRS, () => look.hair, (c) => set({ hair: c }));
    p.toggle('Beard', '', () => look.beard, (v) => set({ beard: v })); p.toggle('Sunglasses', '', () => look.glasses, (v) => set({ glasses: v }));
  }
  p.head('Hat'); p.seg([['none', 'None'], ['captain', 'Captain'], ['beanie', 'Beanie'], ['sun', 'Sun hat']] as const, () => look.hat, (v) => set({ hat: v }));
  p.head('Shirt'); p.swatches('Shirt colour', CLOTHES, () => look.top, (c) => set({ top: c })); p.head('Trousers'); p.swatches('Trouser colour', TROUSERS, () => look.legs, (c) => set({ legs: c }));
  body.scrollTop = at;
}
export const fresh = (): Look => ({ ...SOCK_BOY });
