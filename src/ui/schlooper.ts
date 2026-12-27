// Schlooper, the ride app on the boat's own screen: requests, the trip under way and its stops, what riders wrote, and the money.
import { holdFocus } from './a11y.ts';
import './schlooper.css';
import type { Sim } from '../sim/sim.ts';
import { OFFER, heads, listed, partyName, reachOf, waiting, worth, type Party, type Rides } from '../sim/rides.ts';
import type { Place } from '../sim/world.ts';
import { unmanned } from '../sim/gigs.ts';
import { KEPT, advice, spread, standing } from '../sim/reviews.ts';
import { icon } from './controls.ts';

export interface AppHost {
  rides: Rides; sim: Sim; /** Whether money counts at all. */ paid(): boolean; usd(n: number): string; mins(s: number): string; /** The same for time spent tied up. */ stay(s: number): string; /** How far off a place is, in words. */ away(p: Place): string; /** What a day of self-driving costs just now, or 0. */ fee(): number;
  /** Takes or turns down whatever is being asked, just as the card on the driving view does. */ yes(): void; no(): void; cancel(): void; opened(): void;
}
type Page = 'Rides' | 'Reviews' | 'Money';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const TINT = ['#ffc93c', '#8fd3ff', '#ff9d8f', '#b7e3a1', '#d9c2ff', '#ffd9a0'], stars = (n: number) => `${n.toFixed(1)} \u2605`;
const word = () => { const w = el('span', 'sword', 'schl', el('i'), el('i'), 'per'); w.setAttribute('role', 'img'); w.setAttribute('aria-label', 'Schlooper'); return w; };
const art = () => { const i = el('img'); i.src = `${import.meta.env.BASE_URL}schlooper.svg`; i.alt = ''; return i; };

export class Schlooper {
  private o: AppHost; private root: HTMLElement; private body: HTMLElement; private tabs: HTMLButtonElement[]; private page: Page = 'Rides'; private seen = ''; private met = false; private sure = 0; private fuse: HTMLElement | null = null;
  constructor(stage: HTMLElement, o: AppHost) {
    this.o = o; const shut = el('button', 'shut', icon('close')); shut.setAttribute('aria-label', 'Close'); shut.onclick = () => this.close();
    this.tabs = (['Rides', 'Reviews', 'Money'] as const).map((n) => { const b = el('button', '', n); b.onclick = () => { this.page = n; this.body.scrollTop = 0; this.draw(true); }; return b; });
    this.body = el('div', 'sbody'); this.root = el('section', '', el('header', '', art(), el('div', '', word(), el('small', '', 'It\u2019s a boat, but with an app.')), shut), el('nav', '', ...this.tabs), this.body); this.root.id = 'schlooper'; this.root.hidden = true; this.root.setAttribute('aria-label', 'Schlooper'); stage.append(this.root);
  }
  get isOpen() { return !this.root.hidden; }
  open(page: Page = 'Rides') { this.page = page; this.sure = 0; this.root.hidden = false; this.root.querySelector('.splash')?.remove(); if (!this.met) { this.met = true; const s = el('div', 'splash', art(), word(), el('p', '', 'Tap. Sloop. Schloop.')); s.setAttribute('aria-hidden', 'true'); this.root.append(s); setTimeout(() => s.remove(), 1500); } this.draw(true); this.o.opened(); }
  close() { this.root.hidden = true; this.o.opened(); }
  /** Called with the readouts. Builds the page again only when something on it has changed, so a button never goes from under a finger. */
  draw(force = false) {
    if (this.root.hidden) return; const { rides } = this.o, now = this.key(); if (force || now !== this.seen) {
      this.seen = now; this.tabs.forEach((b) => { const on = b.textContent === this.page; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); this.fuse = null; holdFocus(this.body); const at = this.body.scrollTop; this.body.replaceChildren(...(this.page === 'Rides' ? this.now() : this.page === 'Reviews' ? this.said() : this.money())); this.body.scrollTop = at;
    }
    if (this.fuse) this.fuse.style.transform = `scaleX(${Math.max(0, 1 - (rides.call?.t ?? rides.ride?.t ?? 0) / OFFER)})`;
  }
  /** Everything the page shows, as text. */
  private key(): string {
    const { rides, sim } = this.o, r = rides.ride; if (this.page === 'Reviews') return `R${rides.count}|${rides.rating}|${rides.reviews.length}|${rides.reviews[0]?.text}`; if (this.page === 'Money') return `M${rides.total}|${rides.count}|${this.o.fee()}|${this.o.paid()}`;
    return [rides.on, rides.count, this.sure, r?.leg, r?.void, !!rides.call, rides.call?.party.name, r && this.status(), r?.way.map((p) => p.n), r && waiting(r).map((p) => [p.name, p.on, this.mood(p)[0]]), r && this.o.away(rides.call?.party.from ?? r.from), sim.selfDriving, this.o.paid(), rides.astray(sim)?.n, r?.gig?.stage, rides.gigs?.surge?.at.n].join('|');
  }
  private cash(n: number) { return this.o.paid() ? this.o.usd(n) : ''; }
  private row(p: Party, i: number, line: string, late = false, right = this.cash(p.fare)) { const a = el('i', '', p.name[0]), s = el('small', late ? 'late' : '', line); a.style.setProperty('--c', TINT[i % TINT.length]); a.setAttribute('aria-hidden', 'true'); return el('li', '', a, el('b', '', partyName(p)), el('em', '', right), s); }
  private btn(cls: string, text: string, go: () => void) { const b = el('button', cls, text); b.onclick = () => { go(); this.draw(true); }; return b; }

  /** What a party is thinking, and whether it's bad news. */
  private mood(p: Party): [string, boolean] {
    const r = this.o.rides.ride!, m = this.o.mins; if (!p.on) { const left = p.eta - p.wait; return left > 0 ? [`Waiting at ${p.from.n}, told ${m(left)}`, false] : left > -60 ? [`Waiting at ${p.from.n}, looking at the time`, false] : [`Waiting at ${p.from.n}, ${m(-left)} longer than you said`, true]; }
    const left = p.due - r.clock; return [`To ${p.to.n}, ${left > 0 ? `${m(left)} to go by the estimate` : left > -60 ? 'due about now' : `${m(-left)} late`}`, left <= -60];
  }
  private status(): string {
    const { rides, sim } = this.o, r = rides.ride!, job = rides.gigs?.card(r); if (r.void) return 'Ride cancelled'; if (r.say) return r.say; if (rides.topUp) return `Charging to ${Math.round(rides.topUp * 100)}%, leaving in ${this.o.stay(Math.max(30, (rides.topUp - sim.charge) * sim.chargeSeconds(sim.shore.fast)))}`;
    if (job?.title && r.leg !== 'leave') return job.title; return r.leg === 'pickup' ? `On the way to ${r.from.n}` : r.leg === 'board' ? 'Mind the gap, people getting on' : r.leg === 'leave' ? 'People getting off' : `Schlooping to ${r.to.n}`;
  }
  private now(): Node[] {
    const { rides, sim } = this.o, r = rides.ride, c = rides.call, out: Node[] = [];
    if (c || r?.leg === 'offer') { const l = c ? [c.party] : waiting(r!), n = heads(l), from = c ? c.party.from : r!.from; this.fuse = el('i', 'fuse');
      out.push(el('section', 'sbox ask', el('div', 'top', el('h3', '', !c && r!.gig ? rides.gigs!.card(r!)!.title : n > 1 ? `${n} people need schlooping` : `${l[0].name} needs schlooping`), el('b', '', this.cash(worth(l)))), el('p', '', !c && r!.gig?.kind === 'salvage' ? `${rides.gigs!.card(r!)!.way}, ${this.o.away(from).split(', ').pop()}.` : `${this.o.away(from)}. ${c ? `You have room, and it adds about ${this.o.mins(c.extra / 5.6 + 90)}.` : `They\u2019ll be told ${this.o.mins(l[0].eta)}.`}${!c && r!.busy > 1 ? ` Busy just now, ${r!.busy.toFixed(1)}\u00d7 fares.` : ''}`),
        el('ul', 'sgrp', ...l.map((p, i) => this.row(p, i, !c && r!.gig ? rides.gigs!.card(r!)!.sub.split('\n').join('. ') : `To ${p.to.n}, ${p.nmi.toFixed(1)} nmi`))), el('div', 'sbtn', this.btn('yes', !c && r!.gig ? 'Take the job' : n > 1 ? 'Schloop them' : `Schloop ${l[0].name}`, () => this.o.yes()), this.btn('', 'Not today', () => this.o.no())), this.fuse)); }
    if (r?.leg === 'leave' && !r.void && !waiting(r).length && rides.last) { const p = rides.last; out.push(el('section', 'sbox', el('div', 'top', el('h3', '', 'That\u2019s everybody. Nicely schlooped.'), el('b', '', this.cash(p.fare + p.tip))), el('p', '', `\u201c${p.said}\u201d`), el('p', 'dim', `${p.name}, ${stars(p.stars)}`))); }
    else if (r && r.leg !== 'offer') {
      const l = waiting(r), lost = rides.astray(sim), names = (q: Party[]) => listed(q.map(partyName)); out.push(el('section', 'sbox', el('div', 'top', el('h3', '', this.status()), el('b', '', r.void ? '' : this.cash(worth(l)))), ...(lost && !c ? [el('div', 'sbtn', this.btn('yes', `Go to ${lost.n}`, () => this.o.yes()))] : []),
        ...(r.void ? [el('p', '', 'They\u2019ll get off at the next dock. Not a word was said.')] : [el('ul', 'sway', ...(r.leg === 'pickup' && r.way[0] !== r.from ? [r.from, ...r.way] : r.way).map((s, i) => { const on = l.filter((p) => !p.on && p.from === s && !(r.leg !== 'pickup' && i === 0 && r.leg !== 'ride')), off = l.filter((p) => p.to === s); return el('li', '', el('b', '', s.n), el('small', '', [...(on.length ? [`Pick up ${names(on)}`] : []), ...(off.length ? [`Drop off ${names(off)}`] : [])].join('. '))); }))])));
      if (l.length && !r.void) out.push(el('ul', 'sgrp', ...l.map((p, i) => { const [t, late] = this.mood(p); return this.row(p, i, t, late, p.on ? stars(Math.round(p.stars * 2) / 2) : ''); })));
      if (!r.void && r.leg !== 'leave' && r.odd?.stage !== 'bust') { const crew = unmanned(r.gig), on = !crew && l.some((p) => p.on); out.push(this.sure ? el('div', 'sbox', el('p', '', on ? 'Cancel now and they get off at the next dock, pay nothing, and leave one star.' : crew && r.leg === 'ride' ? 'Cancel now and somebody else gets the job. They\u2019ll remember.' : 'They haven\u2019t got on yet, so nobody will mind much.'), el('div', 'sbtn', this.btn('no', 'Cancel it', () => { this.sure = 0; this.o.cancel(); }), this.btn('', 'Keep going', () => { this.sure = 0; }))) : el('div', 'sbtn', this.btn('', 'Cancel this ride', () => { this.sure = 1; }))); }
    }
    if (!out.length) { const reach = reachOf(rides.count), left = rides.count < 3 ? 3 - rides.count : 6 - rides.count; out.push(el('section', 'sidle', art(), el('h3', '', rides.on ? 'Nobody needs schlooping this second' : 'The docks are suspiciously quiet'), el('p', 'dim', rides.on ? 'Requests come from your dock and the ones nearby. Stay put or go for a sail, they\u2019ll find you.' : 'Requests are switched off on the cheats page.')));
      if (rides.on && Number.isFinite(reach)) out.push(el('p', 'dim', `You\u2019re new, so trips are short for now. ${left} more until people ask to go ${rides.count < 3 ? 'further' : 'anywhere on the map'}.`)); }
    const hot = rides.gigs?.surge; if (hot && !(r && r.leg !== 'offer')) out.push(el('p', 'dim', `Busy at ${hot.at.n}: ${hot.mult.toFixed(1)}\u00d7 fares from there for now.`));
    return out;
  }
  private said(): Node[] {
    const { rides } = this.o, l = rides.reviews; if (!l.length) return [el('section', 'sidle', art(), el('h3', '', 'No reviews yet'), el('p', 'dim', 'Somebody has to go first. Riders look at how long they waited, how the trip compared with the estimate, and how smooth it was.'))];
    const n = spread(l), top = Math.max(...n), tip = advice(l), bars = el('div', 'sbars', ...n.map((v, i) => { const b = el('i'); b.style.setProperty('--w', `${(v / top) * 100}%`); return el('div', '', String(5 - i), b, String(v)); })); bars.setAttribute('role', 'img'); bars.setAttribute('aria-label', n.map((v, i) => `${v} with ${5 - i} stars`).join(', '));
    return [el('div', 'shead', el('div', '', el('span', 'big', rides.rating.toFixed(1)), el('span', 'sstar', ' \u2605')), bars), el('p', '', standing(rides.rating)), ...(tip ? [el('section', 'sbox ask', el('p', '', tip))] : []),
      el('div', '', ...l.map((v) => el('article', 'srev', el('header', '', el('b', '', v.name), el('span', 'sstar', stars(v.stars))), el('p', '', `\u201c${v.text}\u201d`), el('div', 'swhy', ...v.why.map((w) => el('span', w.good ? '' : 'bad', w.text))), el('small', '', `${v.from} to ${v.to}${this.o.paid() ? (v.tip ? `, ${this.o.usd(v.tip)} tip${v.fast ? `, ${this.o.usd(v.fast)} of it for speed` : ''}` : ', no tip') : ''}`)))), ...(l.length >= KEPT ? [el('p', 'dim', `The last ${KEPT} reviews are kept.`)] : [])];
  }
  private money(): Node[] {
    const { rides, usd } = this.o, box = (v: string, k: string) => el('div', '', el('b', '', v), el('span', '', k)), fee = this.o.fee(), each = rides.people ? rides.total / rides.people : 0;
    return [el('div', 'snum', box(usd(rides.total), 'earned'), box(usd(rides.tips), 'of it in tips'), box(String(rides.count), rides.count === 1 ? 'trip finished' : 'trips finished'), box(String(rides.people), rides.people === 1 ? 'person schlooped' : 'people schlooped'), box(rides.count ? usd(Math.round(rides.total / rides.count)) : '\u2013', 'a trip'), box(each ? usd(Math.round(each)) : '\u2013', 'a person')),
      el('section', 'sbox', el('h3', '', 'What gets a tip'), el('p', '', 'Five stars earns about a fifth of the fare, and a little more for each thing they liked: an early pickup, an early arrival, a smooth ride. Under three stars earns nothing.'), el('p', '', 'Being fast pays best. Beat the estimate by a good stretch and riders add up to 60% of the fare. Hurry usually does it, if the harbor patrol doesn\u2019t mind.')), ...(fee ? [el('p', 'dim', `Self-driving costs ${usd(fee)} a day, so the first rider or two each day are working for the boat.`)] : []), ...(this.o.paid() ? [] : [el('p', 'dim', 'Money is switched off, so this is all for show.')])];
  }
}
