// Marina upgrade shop, boatyard cosmetics, and career fleet brokerage inside the Controls panel.
import { BOATS, boatById } from '../sim/boats.ts';
import type { BoatId } from '../sim/boats.ts';
import type { Sim } from '../sim/sim.ts';
import { nearestMarina } from '../sim/stations.ts';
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
import type { Panel } from './controls.ts';

export interface MarinaHost {
  sim: Sim;
  purse: Purse;
  garage: Garage;
  station: Station | null;
  busy: boolean;
  usd(n: number): string;
  buyUpgrade(id: UpgradeId): void;
  buyBoat(id: BoatId): void;
  pickBoat(id: BoatId): void;
  applyCosmetics(chargePaint: boolean): void;
  sailTo(st: Station): void;
}

/** Draws the full-service Marina Upgrade Shop, Boatyard Cosmetics, and Fleet Brokerage inside the Dock tab. */
export function drawMarina(p: Panel, h: MarinaHost) {
  const { sim, purse, garage, station, usd } = h;
  const atMarina = !!sim.moored && !!station?.marina;

  if (!atMarina) {
    const near = nearestMarina(sim.world, sim.boat.x, sim.boat.y);
    p.head('Marina & Boatyard', near ? near.name : undefined);
    if (near) {
      const nmi = (Math.hypot(near.x - sim.boat.x, near.y - sim.boat.y) / 1852).toFixed(1);
      p.note(
        `Full-service marinas offer 2\u00d7 supercharging, express repairs, boat upgrades, custom paint & transom lettering, and boat brokerage. Nearest: ${near.name} (${nmi} nmi).`,
      );
      p.button(`Set course for ${near.name}`, () => h.sailTo(near));
    }
    return;
  }

  p.head('Full-Service Marina', '2\u00d7 charge & repair');
  p.note(`Moored at ${station.name}. Upgrades apply across your whole fleet and carry between maps.`);

  // ---- Tiered Boat Upgrades ----
  p.head('Upgrades');
  for (const def of UPGRADES) {
    const lv = garage.level(def.id), next = garage.nextTier(def.id);
    const card = document.createElement('div');
    card.className = 'mcard';
    const top = document.createElement('div');
    top.className = 'mtop';
    const title = document.createElement('b');
    title.textContent = def.name;
    const badge = document.createElement('span');
    badge.className = next ? 'mbadge' : 'mbadge done';
    badge.textContent = next ? (lv > 0 ? `Lv ${lv}/${def.tiers.length}` : 'Stock') : 'Maxed';
    top.append(title, badge);
    const sub = document.createElement('small');
    sub.textContent = next ? `${next.label}: ${next.detail}` : `${def.tiers[def.tiers.length - 1].detail}`;
    card.append(top, sub);
    if (next) {
      const btn = document.createElement('button');
      btn.className = 'btn mbtn';
      const cost = purse.on ? Math.round(next.cost * purse.hard) : 0;
      const canPay = !purse.on || purse.cash >= cost;
      btn.textContent = purse.on ? `Install ${next.label} \u2014 ${usd(cost)}` : `Install ${next.label} (Free)`;
      btn.disabled = !canPay;
      btn.onclick = () => h.buyUpgrade(def.id);
      card.append(btn);
    }
    p.add(card);
  }

  // ---- Boatyard Cosmetics ----
  p.head('Boatyard Cosmetics', purse.on ? `${usd(PAINT_COST)} paint` : 'Free');
  p.note('Custom transom name, hailing port, hull gelcoat, accent glow, and stern ensign update live in 3D.');

  const nameRow = document.createElement('div');
  nameRow.className = 'mfields';
  const makeInput = (label: string, val: string, placeholder: string, max: number, onSet: (v: string) => void) => {
    const wrap = document.createElement('label');
    wrap.className = 'mfield';
    const span = document.createElement('span');
    span.textContent = label;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.maxLength = max;
    inp.value = val;
    inp.placeholder = placeholder;
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.oninput = () => {
      onSet(inp.value);
      h.applyCosmetics(false);
    };
    wrap.append(span, inp);
    return wrap;
  };
  const stockTitle = sim.spec.id === 'yacht' ? 'Hands Free' : sim.spec.name;
  nameRow.append(
    makeInput('Boat Name', garage.cosmetics.name, stockTitle, 18, (v) => {
      garage.cosmetics.name = v;
    }),
    makeInput('Hailing Port', garage.cosmetics.port, 'PEPPERWOOD', 16, (v) => {
      garage.cosmetics.port = v;
    }),
  );
  p.add(nameRow);

  p.note('Hull gelcoat');
  p.swatches(
    'Hull gelcoat',
    HULL_PAINTS.map((c) => c.hex),
    () => garage.cosmetics.hullColor ?? sim.spec.hullColor,
    (hex) => {
      garage.cosmetics.hullColor = hex;
      h.applyCosmetics(true);
    },
  );
  if (garage.cosmetics.hullColor !== null) {
    p.button('Restore stock gelcoat', () => {
      garage.cosmetics.hullColor = null;
      h.applyCosmetics(false);
      p.redraw();
    });
  }

  p.note('Accent LED trim');
  p.swatches(
    'Accent LED trim',
    ACCENT_PAINTS.map((c) => c.hex),
    () => garage.cosmetics.accentColor ?? sim.spec.accentColor,
    (hex) => {
      garage.cosmetics.accentColor = hex;
      h.applyCosmetics(true);
    },
  );

  p.note('Stern ensign');
  p.seg(
    ENSIGNS.map((e) => [e.id, e.name.split(' ')[0]] as const),
    () => garage.cosmetics.ensign,
    (id: EnsignId) => {
      garage.cosmetics.ensign = id;
      h.applyCosmetics(true);
    },
  );

  // ---- Career Boat Brokerage ----
  p.head('Boat Brokerage');
  if (h.busy) p.note('Finish your current Schlooper ride before switching vessels.');
  for (const base of BOATS) {
    const tuned = garage.tune(base);
    const owned = garage.canUseBoat(base.id, !purse.on);
    const active = sim.spec.id === base.id;
    const price = purse.on ? Math.round(BOAT_PRICES[base.id] * purse.hard) : 0;
    const card = document.createElement('div');
    card.className = 'mcard';
    const top = document.createElement('div');
    top.className = 'mtop';
    const title = document.createElement('b');
    title.textContent = base.name;
    const badge = document.createElement('span');
    badge.className = active ? 'mbadge done' : 'mbadge';
    badge.textContent = active ? 'Active' : owned ? 'Owned' : usd(price);
    top.append(title, badge);
    const sub = document.createElement('small');
    sub.textContent = `${tuned.seats} seats \u00b7 ${tuned.topKn} kn \u00b7 ${tuned.packKwh} kWh \u2014 ${base.tagline}`;
    card.append(top, sub);
    if (!active) {
      const btn = document.createElement('button');
      btn.className = 'btn mbtn';
      if (owned) {
        btn.textContent = `Board ${base.name}`;
        btn.disabled = h.busy;
        btn.onclick = () => h.pickBoat(base.id);
      } else {
        btn.textContent = `Buy ${base.name} \u2014 ${usd(price)}`;
        btn.disabled = h.busy || purse.cash < price;
        btn.onclick = () => h.buyBoat(base.id);
      }
      card.append(btn);
    }
    p.add(card);
  }
}

/** Helper used by the Boat tab to show owned/locked fleet status cleanly. */
export function ownedBoatChoices(garage: Garage, freePlay: boolean): readonly (readonly [BoatId, string])[] {
  return BOATS.filter((b) => garage.canUseBoat(b.id, freePlay)).map((b) => [b.id, boatById(b.id).name.split(' ')[0]] as const);
}
