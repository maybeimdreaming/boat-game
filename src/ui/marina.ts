// Standalone Full-Service Marina & Boatyard modal — completely separate from the boat's Controls UI.
import { holdFocus, mark, rove } from './a11y.ts';
import { BOATS } from '../sim/boats.ts';
import type { BoatId } from '../sim/boats.ts';
import type { Sim } from '../sim/sim.ts';
import { repairCost } from '../sim/stations.ts';
import type { Purse, Station } from '../sim/stations.ts';
import {
  ACCENT_PAINTS,
  BOAT_PRICES,
  ENSIGNS,
  HULL_PAINTS,
  PAINT_COST,
  UPGRADES,
} from '../sim/upgrades.ts';
import type { EnsignId, Garage, UpgradeId } from '../sim/upgrades.ts';
import { icon } from './controls.ts';

export type MarinaTab = 'Upgrades' | 'Boatyard' | 'Brokerage';

export interface MarinaModalHost {
  sim: Sim;
  purse: Purse;
  garage: Garage;
  station(): Station | null;
  busy(): boolean;
  usd(n: number): string;
  buyUpgrade(id: UpgradeId): void;
  buyBoat(id: BoatId): void;
  pickBoat(id: BoatId): void;
  setName(name: string): void;
  setHullColor(hex: number | null): boolean;
  setAccentColor(hex: number): boolean;
  setEnsign(id: EnsignId): boolean;
  onToggle?(open: boolean): void;
}

const TABS: readonly { id: MarinaTab; label: string; sub: string }[] = [
  { id: 'Upgrades', label: 'Upgrades', sub: 'Performance & systems' },
  { id: 'Boatyard', label: 'Boatyard', sub: 'Paint, name & ensign' },
  { id: 'Brokerage', label: 'Brokerage', sub: 'Buy & switch boats' },
];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const hexCss = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export class MarinaModal {
  private root: HTMLElement;
  private host: MarinaModalHost;
  private shell: HTMLElement;
  private titleEl: HTMLElement;
  private walletEl: HTMLElement;
  private tabBtns = new Map<MarinaTab, HTMLButtonElement>();
  private body: HTMLElement;
  private tab: MarinaTab = 'Upgrades';
  private lastSnap = '';

  constructor(root: HTMLElement, host: MarinaModalHost) {
    this.root = root;
    this.host = host;

    this.shell = el('div', 'mshell');

    // Header
    const head = el('header', 'mhead');
    const brand = el('div', 'mbrand');
    const emblem = el('span', 'micon');
    emblem.setAttribute('aria-hidden', 'true');
    emblem.append(icon('marina'));

    const titles = el('div', 'mtitles');
    this.titleEl = el('h2', '', 'Full-Service Marina');
    const perks = el('span', 'mperks', 'Covered Boatyard \u00b7 2\u00d7 Supercharge & Express Repair');
    titles.append(this.titleEl, perks);
    brand.append(emblem, titles);

    const actions = el('div', 'mhead-r');
    this.walletEl = el('b', 'mwallet', '');
    const closeBtn = el('button', 'mclose');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close Marina');
    closeBtn.append(icon('close'));
    closeBtn.onclick = () => this.close();
    actions.append(this.walletEl, closeBtn);
    head.append(brand, actions);

    // Tab bar
    const nav = el('nav', 'mtabs');
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', 'Marina services');
    rove(nav, 'tab');
    for (const t of TABS) {
      const btn = el('button', '');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      const b = el('b', '', t.label);
      const s = el('small', '', t.sub);
      btn.append(b, s);
      btn.onclick = () => {
        if (this.tab === t.id) return;
        this.letGo();
        this.tab = t.id;
        this.body.scrollTop = 0;
        this.redraw(true);
      };
      nav.append(btn);
      this.tabBtns.set(t.id, btn);
    }

    this.body = el('div', 'mbody');
    this.shell.append(head, nav, this.body);
    this.root.replaceChildren(this.shell);

    // Clicking the dim backdrop closes the Marina terminal.
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  get scrollEl() {
    return this.body;
  }

  private get typing(): HTMLInputElement | null {
    const a = document.activeElement;
    return a instanceof HTMLInputElement && this.body.contains(a) ? a : null;
  }

  private letGo() {
    this.typing?.blur();
  }

  open(tab?: MarinaTab) {
    const st = this.host.station();
    if (!st?.marina) return;
    if (tab) this.tab = tab;
    this.lastSnap = '';
    this.root.hidden = false;
    this.redraw(true);
    this.host.onToggle?.(true);
  }

  close() {
    if (this.root.hidden) return;
    this.letGo();
    this.root.hidden = true;
    this.host.onToggle?.(false);
  }

  /** Lightweight refresh called from the HUD loop: closes if boat leaves Marina, updates wallet/state when needed. */
  tick() {
    if (this.root.hidden) return;
    const st = this.host.station();
    if (!this.host.sim.moored || !st?.marina || this.host.sim.over) {
      this.close();
      return;
    }
    this.syncHeader(st);
    const snap = this.snapshot(st);
    if (snap !== this.lastSnap && !this.typing) {
      this.redraw(false);
    }
  }

  private snapshot(st: Station): string {
    const { sim, purse, garage } = this.host;
    return [
      st.name,
      this.tab,
      purse.on ? Math.floor(purse.cash) : 'free',
      purse.hard.toFixed(2),
      sim.spec.id,
      this.host.busy() ? 1 : 0,
      repairCost(sim.body),
      purse.repairing ? 1 : 0,
      garage.owned.size,
      garage.allBoats ? 1 : 0,
      UPGRADES.map((u) => garage.level(u.id)).join(','),
      garage.cosmetics.hullColor ?? 'stock',
      garage.cosmetics.accentColor ?? 'stock',
      garage.cosmetics.ensign,
    ].join('|');
  }

  private syncHeader(st: Station) {
    const { purse, usd } = this.host;
    if (this.titleEl.textContent !== st.name) this.titleEl.textContent = st.name;
    const walletText = purse.on ? usd(Math.floor(purse.cash)) : 'Free Play';
    if (this.walletEl.textContent !== walletText) this.walletEl.textContent = walletText;
    this.walletEl.classList.toggle('red', purse.on && purse.cash < 0);
  }

  redraw(force = false) {
    if (this.root.hidden) return;
    if (!force && this.typing) return;
    const st = this.host.station();
    if (!st?.marina) {
      this.close();
      return;
    }
    this.syncHeader(st);
    this.lastSnap = this.snapshot(st);

    for (const [id, btn] of this.tabBtns) {
      const on = id === this.tab;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', String(on));
      btn.tabIndex = on ? 0 : -1;
    }

    holdFocus(this.body);
    const scroll = this.body.scrollTop;
    this.body.replaceChildren();
    if (this.tab === 'Upgrades') this.drawUpgrades();
    else if (this.tab === 'Boatyard') this.drawBoatyard();
    else this.drawBrokerage();
    this.body.scrollTop = scroll;
  }

  /** The yard's own card, first in the list while there is anything to mend. */
  private drawRepairs(grid: HTMLElement) {
    const { sim, purse, usd } = this.host;
    const cost = Math.round(repairCost(sim.body) * purse.hard);
    if (!purse.on || purse.freeWork || cost <= 0) return;
    const card = el('article', 'mcard');
    const top = el('div', 'mtop');
    top.append(el('b', '', 'Repairs'), el('span', 'mbadge', purse.repairing ? 'Under way' : 'Damaged'));
    const btn = el('button', 'btn mbtn buy', purse.repairing ? 'Stop repairs' : `Repair everything, ${usd(cost)}`);
    btn.type = 'button';
    btn.onclick = () => {
      purse.repairing = !purse.repairing;
      this.redraw(true);
    };
    card.append(top, el('small', '', 'Only a marina can mend her. You pay as the work is done.'), btn);
    grid.append(card);
  }

  private drawUpgrades() {
    const { purse, garage, usd } = this.host;
    this.body.append(
      el('p', 'mintro', 'Shore-side upgrades apply across your entire fleet and carry between every harbor map.'),
    );
    const grid = el('div', 'mgrid');
    this.drawRepairs(grid);
    for (const def of UPGRADES) {
      const lv = garage.level(def.id);
      const next = garage.nextTier(def.id);
      const card = el('article', next ? 'mcard' : 'mcard maxed');

      const top = el('div', 'mtop');
      const title = el('b', '', def.name);
      const badge = el('span', next ? 'mbadge' : 'mbadge done', next ? (lv > 0 ? `Lv ${lv}/${def.tiers.length}` : 'Stock') : 'Maxed');
      top.append(title, badge);

      const pips = el('div', 'mpips');
      pips.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < def.tiers.length; i++) {
        pips.append(el('i', i < lv ? 'on' : ''));
      }

      const sub = el('small', '', next ? `${next.label}: ${next.detail}` : def.tiers[def.tiers.length - 1].detail);
      card.append(top, pips, sub);

      if (next) {
        const btn = el('button', 'btn mbtn');
        btn.type = 'button';
        const cost = purse.on ? Math.round(next.cost * purse.hard) : 0;
        const canPay = !purse.on || purse.cash >= cost;
        btn.textContent = purse.on ? `Install ${next.label} \u2014 ${usd(cost)}` : `Install ${next.label} (Free)`;
        btn.disabled = !canPay;
        if (canPay) btn.classList.add('buy');
        btn.onclick = () => {
          this.host.buyUpgrade(def.id);
          this.redraw(true);
        };
        card.append(btn);
      }
      grid.append(card);
    }
    this.body.append(grid);
  }

  private drawBoatyard() {
    const { sim, purse, garage, usd } = this.host;
    const fee = purse.on ? Math.round(PAINT_COST * purse.hard) : 0;
    this.body.append(
      el(
        'p',
        'mintro',
        `Custom transom lettering is free. Gelcoat resprays, accent LED trim, and stern ensigns update live in 3D (${purse.on ? `${usd(fee)} each` : 'Free'}).`,
      ),
    );

    const nameRow = el('div', 'mfields');
    const makeInput = (label: string, val: string, placeholder: string, max: number, onSet: (v: string) => void) => {
      const wrap = el('label', 'mfield');
      wrap.append(el('span', '', label));
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.maxLength = max;
      inp.value = val;
      inp.placeholder = placeholder;
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      inp.oninput = () => onSet(inp.value);
      wrap.append(inp);
      return wrap;
    };
    const stockTitle = sim.spec.id === 'yacht' ? 'Hands Free' : sim.spec.name;
    const portWrap = el('div', 'mfield readonly');
    portWrap.append(el('span', '', 'Hailing Port'));
    const portVal = el('div', 'mport', garage.portFor(sim.spec.id));
    portVal.title = 'Automatically registered to the starting port or the Marina where this vessel was purchased.';
    portWrap.append(portVal);
    nameRow.append(
      makeInput('Transom Name', garage.cosmetics.name, stockTitle, 18, (v) => this.host.setName(v)),
      portWrap,
    );
    this.body.append(nameRow);

    // Hull Gelcoat
    const hullHead = el('div', 'msec');
    hullHead.append(el('h3', '', 'Hull Gelcoat'));
    if (garage.cosmetics.hullColor !== null) {
      const reset = el('button', 'mlink', 'Restore stock');
      reset.type = 'button';
      reset.onclick = () => {
        if (this.host.setHullColor(null)) this.redraw(true);
      };
      hullHead.append(reset);
    }
    this.body.append(hullHead);
    this.body.append(
      this.makeSwatches(
        'Hull gelcoat',
        HULL_PAINTS,
        garage.cosmetics.hullColor ?? sim.spec.hullColor,
        (hex) => {
          if (this.host.setHullColor(hex)) this.redraw(true);
        },
      ),
    );

    // Accent LED trim
    const accHead = el('div', 'msec');
    accHead.append(el('h3', '', 'Accent LED Trim'));
    this.body.append(accHead);
    this.body.append(
      this.makeSwatches(
        'Accent LED trim',
        ACCENT_PAINTS,
        garage.cosmetics.accentColor ?? sim.spec.accentColor,
        (hex) => {
          if (this.host.setAccentColor(hex)) this.redraw(true);
        },
      ),
    );

    // Stern Ensign
    const ensHead = el('div', 'msec');
    ensHead.append(el('h3', '', 'Stern Ensign'));
    this.body.append(ensHead);
    const seg = el('div', 'seg mseg');
    for (const e of ENSIGNS) {
      const btn = el('button', garage.cosmetics.ensign === e.id ? 'on' : '', e.name.split(' ')[0]);
      btn.type = 'button';
      btn.title = e.name;
      btn.onclick = () => {
        if (this.host.setEnsign(e.id)) this.redraw(true);
      };
      seg.append(btn);
    }
    this.body.append(seg);
  }

  private makeSwatches(
    label: string,
    list: readonly { name: string; hex: number }[],
    active: number,
    onPick: (hex: number) => void,
  ) {
    const wrap = el('div', 'sw msw');
    wrap.setAttribute('role', 'radiogroup');
    wrap.setAttribute('aria-label', label);
    for (const item of list) {
      const on = item.hex === active;
      const b = el('button', on ? 'on' : '');
      b.type = 'button';
      b.style.setProperty('--c', hexCss(item.hex));
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', `${label}: ${item.name}`);
      b.title = item.name;
      b.onclick = () => onPick(item.hex);
      wrap.append(b);
    }
    mark(wrap, 'radio', (_, i) => list[i].hex === active);
    rove(wrap, 'radio');
    return wrap;
  }

  private drawBrokerage() {
    const { sim, purse, garage, usd } = this.host;
    const busy = this.host.busy();
    this.body.append(
      el(
        'p',
        'mintro',
        busy
          ? 'Finish your current Schlooper ride before boarding or purchasing another vessel.'
          : 'Your other boats are moored in the slips right outside. Switch or expand your fleet right here at the boatyard.',
      ),
    );

    const grid = el('div', 'mgrid');
    for (const base of BOATS) {
      const tuned = garage.tune(base);
      const owned = garage.canUseBoat(base.id, !purse.on);
      const active = sim.spec.id === base.id;
      const price = purse.on ? Math.round(BOAT_PRICES[base.id] * purse.hard) : 0;

      const card = el('article', active ? 'mcard active' : 'mcard');
      const top = el('div', 'mtop');
      const nameWrap = el('span', 'mboat-name');
      const dot = el('i', 'mboat-dot');
      dot.style.background = hexCss(base.accentColor);
      dot.setAttribute('aria-hidden', 'true');
      nameWrap.append(dot, el('b', '', base.name));

      const badge = el(
        'span',
        active ? 'mbadge done' : owned ? 'mbadge owned' : 'mbadge',
        active ? 'At the helm' : owned ? 'Moored outside' : usd(price),
      );
      top.append(nameWrap, badge);

      const specs = el('div', 'mspecs');
      for (const s of [`${tuned.seats} seats`, `${tuned.topKn} kn`, `${tuned.packKwh} kWh`]) {
        specs.append(el('em', '', s));
      }

      const sub = el('small', '', base.tagline);
      card.append(top, specs, sub);

      if (!active) {
        const btn = el('button', 'btn mbtn');
        btn.type = 'button';
        if (owned) {
          btn.textContent = `Board ${base.name}`;
          btn.disabled = busy;
          if (!busy) btn.classList.add('buy');
          btn.onclick = () => {
            this.host.pickBoat(base.id);
            this.redraw(true);
          };
        } else {
          const canPay = !purse.on || purse.cash >= price;
          btn.textContent = `Buy ${base.name} \u2014 ${usd(price)}`;
          btn.disabled = busy || !canPay;
          if (!busy && canPay) btn.classList.add('buy');
          btn.onclick = () => {
            this.host.buyBoat(base.id);
            this.redraw(true);
          };
        }
        card.append(btn);
      }
      grid.append(card);
    }
    this.body.append(grid);
  }
}
