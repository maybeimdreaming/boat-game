// What a room does to anybody who joins it under one particular name. Players are meant to find this: keep it out of the changelog, README and docs.
// All of it is their own trouble. It steers nobody else, moves nothing the room shares, and never touches the helm while she drives herself. Pure module (no DOM).
import { CHAT_LIMIT, chatError } from '../crew.ts';

const NAME = 'ahsok';
/** True for the name anywhere in a username, whatever the capitals, digits and underscores in between. */
export const jinxed = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '').includes(NAME);

type Pick = () => number;
const one = <T>(l: readonly T[], random: Pick) => l[Math.min(l.length - 1, Math.floor(random() * l.length))];

const TAILS = ['(sent from inside a sock)', 'Also, I smell like feet.', 'Anyway, I lost my other sock.', 'Please clap.', 'Sorry about the smell.', 'My horn squeaks now.', 'I still sleep with a night light.', 'Has anyone seen my dignity?'];
/** What a message comes out as. Everybody in the room reads it this way. Left alone when there is no room for more. */
export function socked(text: string, random: Pick = Math.random): string {
  const said = `${text.trim()} ${one(TAILS, random)}`;
  return said.length > CHAT_LIMIT || chatError(said) ? text : said;
}

const TAXES = [['A gull took your wallet', 'It bought chips'], ['Name tax', 'It is a very long form'], ['Sock inspection failed', 'There was a hole in it'], ['Fined for looking like that', 'The harbor has standards'], ['You tipped a buoy', 'It did nothing to deserve it']] as const;
const TEXTS = [['Harbor Office', 'We have had complaints about a smell. We are not naming names, Ahsok.'], ['Mom', 'Your father and I saw how you parked that boat.'], ['Unknown number', 'Is this Ahsok? Never mind, I can smell it from here.'], ['Laundry Room', 'Your other sock is here. It asked us not to tell you.'], ['A gull', 'nice boat. would be a shame if someone sat on it'], ['Boat', 'I told the other boats you are my nephew.']] as const;

export type Prank = { kind: 'hello' } | { kind: 'squeak' } | { kind: 'pull'; by: number } | { kind: 'tax'; cost: number; title: string; sub: string } | { kind: 'text'; who: string; text: string };
/** `cash` is what they have, or 0 when nothing costs anything. `steering`: at the helm themselves and moving. */
export interface Scene { cash: number; steering: boolean }

/** The most all the taxes of one visit come to. */
export const MOST_TAX = 60;
/** How long the wheel pulls to one side, by the clock on the wall, and how much of the throttle is left. */
const PULL = 2.5, LEFT = 0.92;

export class Jinx {
  private wait = 12; private met = false; private last = ''; private taxed = 0; private pullT = 0; private random: Pick;
  /** What is wrong with the helm. The boat's own controls go through this when steered by hand. */
  helm = { pull: 0, power: LEFT };
  constructor(random: Pick = Math.random) { this.random = random; }
  /** Called every frame, with the time by the clock on the wall. Now and then something happens. */
  tick(dt: number, s: Scene): Prank | null {
    if (this.pullT > 0 && ((this.pullT -= dt) <= 0 || !s.steering)) { this.pullT = 0; this.helm.pull = 0; }
    if ((this.wait -= dt) > 0) return null; this.wait = 35 + 35 * this.random();
    if (!this.met) { this.met = true; return { kind: 'hello' }; }
    const cost = 3 + Math.floor(this.random() * 13), can = ['squeak', 'text', ...(s.steering ? ['pull'] : []), ...(s.cash >= cost + 20 && this.taxed + cost <= MOST_TAX ? ['tax'] : [])].filter((k) => k !== this.last), kind = this.last = one(can, this.random);
    if (kind === 'pull') { this.pullT = PULL; this.helm.pull = this.random() < 0.5 ? -0.3 : 0.3; return { kind, by: this.helm.pull }; }
    if (kind === 'tax') { this.taxed += cost; const [title, sub] = one(TAXES, this.random); return { kind, cost, title, sub }; }
    if (kind === 'text') { const [who, text] = one(TEXTS, this.random); return { kind, who, text }; }
    return { kind: 'squeak' };
  }
}
