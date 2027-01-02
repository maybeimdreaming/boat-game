// The hidden page in Controls, and the way in for anyone without a keyboard.
import { GIFT, HARMS, Taps, opens } from '../sim/cheats.ts';
import type { Cheats, Choices } from '../sim/cheats.ts';
import type { Wish } from '../sim/weather.ts';
import type { Panel } from './controls.ts';

/** `use` puts the choices into effect, `clock` draws the time of day, and `cash` adds to the wallet. */
export interface CheatHost { cheats: Cheats; use(): void; clock(p: Panel): void; cash(n: number): void; /** What the weather is just now. */ sky(): string; /** Takes the page away again. */ hide(): void; /** How to jump with what is in the player's hands. */ jumpWith(): string; /** How to fire the gun on whatever she is being sailed with. */ gunHelp(): string }
const SKIES: readonly (readonly [Wish, string])[] = [['changing', 'Changing'], ['fair', 'Fair'], ['rain', 'Rain'], ['fog', 'Fog'], ['squalls', 'Squalls']];
type Flag = { [K in keyof Choices]: Choices[K] extends boolean ? K : never }[keyof Choices];

export function drawCheats(p: Panel, { cheats, use, clock, cash, sky, hide, gunHelp, jumpWith }: CheatHost) {
  const c = cheats.now, set = <K extends keyof Choices>(k: K, v: Choices[K], again = false) => { cheats.pick(k, v); use(); if (again) p.redraw(); };
  const flip = (k: Flag, text: string, sub: string, again = false) => p.toggle(text, sub, () => cheats.now[k], (v) => set(k, v, again));
  const jumping = () => { p.head('Jumping'); flip('jump', 'Jump', `${jumpWith()} Hold it longer to go higher. Without Drive on land she can only come down on water`); };
  p.head('Cheats'); p.toggle('Use cheats', 'Off is the normal game. Your choices are kept for next time', () => cheats.on, (v) => { cheats.on = v; use(); p.redraw(); }); if (!cheats.on) return;
  if (cheats.shared) {
    p.note('You\u2019re in a room with other players, so everything else here is off until you leave it.');
    p.head('Dry land'); flip('driveOnLand', 'Drive on land', 'Head for the shore and wheels come down. Hitting things hurts up there too while you\u2019re in a room'); jumping();
    p.head('Deck gun'); flip('gun', 'Gun on the foredeck', 'Only captains who\u2019ve opened this page can have one', true);
    if (c.gun) { p.note(gunHelp()); p.note('Nobody at a dock can be hit, or who has only just set out. Sink a captain and it goes on your insurance.'); }
    p.head('Hide this page'); p.button('Hide it', hide); return;
  }
  p.head('Damage'); p.seg(HARMS, () => cheats.now.harm as (typeof HARMS)[number][0], (v) => set('harm', v, true));
  p.note(c.harm === '0' ? 'Nothing breaks, nothing ends a trip, and the battery never quite runs out.' : c.harm === '0.5' ? 'Knocks hurt half as much.' : 'Knocks hurt as much as they should.');
  p.head('Battery'); flip('endless', 'Endless battery', 'Always full, however far you go');
  p.head('Money'); flip('noMoney', 'No money at all', 'No wallet, no bills and no fares', true);
  if (!c.noMoney) {
    flip('freePower', 'Free charging', 'At every dock'); flip('freeRepairs', 'Free repairs', 'Any dock mends everything while you\u2019re tied up'); flip('freeDriving', 'Free self-driving', 'No subscription'); flip('allBoats', 'Unlock all boats', 'Switch between every boat without buying them');
    p.button(`Add $${GIFT}`, () => cash(GIFT));
  }
  p.head('Dry land'); flip('driveOnLand', 'Drive on land', 'Head for the shore and wheels come down. Nothing hurts her up there'); jumping();
  p.head('Harbor patrol'); flip('noPatrol', 'No patrol', 'Nobody stops you, however fast you go');
  p.head('Schlooper'); flip('noRides', 'No Schlooper', 'Nobody at the docks asks for a lift');
  const now = p.head('Weather', sky()); p.seg(SKIES, () => cheats.now.weather, (v) => { set('weather', v); now(sky()); }); p.note('A change takes a minute or two to come on.');
  clock(p); p.head('Hide this page'); p.note('Goes back to the normal game and takes this page away, until the code is entered again.'); p.button('Hide it', hide);
}

/** Tapping the heading of the About page seven times in a row brings up an empty box to type in. */
export function tapsOpen(body: HTMLElement, about: () => boolean, open: () => void) {
  const taps = new Taps();
  body.addEventListener('click', (e) => {
    const h = body.querySelector('h3'); if (!about() || !h || e.target !== h || h.nextElementSibling?.tagName === 'INPUT') { taps.miss(); return; }
    if (!taps.hit(e.timeStamp)) return;
    const i = document.createElement('input'); i.type = 'text'; i.className = 'code'; i.autocomplete = 'off'; i.autocapitalize = 'none'; i.spellcheck = false; i.setAttribute('autocorrect', 'off'); i.setAttribute('aria-label', 'Code'); i.enterKeyHint = 'done'; i.maxLength = 40;
    i.oninput = () => { if (opens(i.value)) { i.blur(); open(); } }; i.onkeydown = (k) => { if (k.key === 'Enter' || k.key === 'Escape') i.blur(); };
    h.after(i); i.focus({ preventScroll: true });
  });
}
