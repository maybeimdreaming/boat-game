// Plays the ride business for hours at a time and prints what came in and what went out, to see whether the prices are fair.
// node tools/balance.ts [hours] [place] [careful|reckless|hand] [seed]
import { makeSim, loadWorld } from '../test/load.ts';
import { rng } from '../src/sim/traffic.ts';
import { crippled, strike } from '../src/sim/damage.ts';
import { computeClaimFee, emptyIncidents } from '../src/sim/incidents.ts';
import { Police } from '../src/sim/police.ts';
import { Rides } from '../src/sim/rides.ts';
import { Gigs } from '../src/sim/gigs.ts';
import { Purse, repairCost, stationAt, towTo } from '../src/sim/stations.ts';
import { Subscription } from '../src/sim/subscription.ts';

const DT = 1 / 30, [hours = '4', place = 'foghorn', style = 'careful', seed = '1'] = process.argv.slice(2);
/** `knock`: minutes under way between bumps, and how hard. `wreck`: minutes between losing her altogether. By hand nobody pays for self-driving, and the dockings are worse. */
const HOW = { careful: { profile: 'Standard', knock: 90, hard: 15_000, wreck: 0, plan: true }, reckless: { profile: 'Hurry', knock: 15, hard: 60_000, wreck: 90, plan: true }, hand: { profile: 'Standard', knock: 18, hard: 15_000, wreck: 0, plan: false } } as const;
const how = HOW[style as keyof typeof HOW], world = loadWorld(place), R = rng(Number(seed) * 97), sim = makeSim(world, { boat: 'runabout', seed: Number(seed), density: 0.3, weather: true, hazards: 1 });
const purse = new Purse(), sub = new Subscription(), rides = new Rides(rng(Number(seed) * 31)), law = new Police(); sim.police = law; rides.gigs = new Gigs(rng(Number(seed) * 13)); rides.on = true; sim.ap.profile = how.profile;
const out: Record<string, number> = { fares: 0, power: 0, repairs: 0, plan: 0, tickets: 0, tows: 0, claims: 0 }, start = purse.cash; let day = purse.cash, first = 0, seen = 0, power = 0, work = 0, low = purse.cash, idle = 0; const spent: Record<string, number> = {};
const record = emptyIncidents();
const bill = (n: number, what: string) => purse.bill(n, what, (c) => { out[what] += c; });
for (let i = 0; i < Number(hours) * 3600 * 30; i++) {
  sim.step(); purse.step(sim); if (purse.ask) purse.answer(true);
  if (purse.power < power) power = 0; if (purse.work < work) work = 0; out.power += purse.power - power; out.repairs += purse.work - work; power = purse.power; work = purse.work;
  if (how.plan) { if (sub.step(sim, purse, DT, rides.busy) === 'renewed') out.plan += 35; } else sim.selfDriving = true; if (!sim.selfDriving) { sim.selfDriving = true; if (rides.ride && i % 900 === 0) rides.ride.drive = true; } // can't pay for it: takes the wheel
  for (; seen < sim.events.length; seen++) if (sim.events[seen].type === 'ticket') bill(Number(sim.events[seen].msg), 'tickets');
  const r = rides.step(sim, DT); if (r === 'offer' || r === 'call') rides.accept(sim); if (r === 'paid') { const p = rides.last!; purse.earn(p.fare + p.tip); out.fares += p.fare + p.tip; }
  if (!sim.moored && !sim.over && sim.speedKn > 5) { if (R() < DT / (how.knock * 60)) strike(sim.body, how.hard * (0.6 + 0.8 * R()), R() < 0.5 ? 'bow' : 'stern', 1, false); if (how.wreck && R() < DT / (how.wreck * 60)) sim.body.hull = 0; }
  if (sim.over) { const t = towTo(world, sim.boat.x, sim.boat.y, purse.hard)!, claim = computeClaimFee(sim.over.kind, sim.spec, purse.excess(sim), law.fine, record, purse.hard).fee; if (t.fee + repairCost(sim.body) * 0.6 < claim) { bill(t.fee, 'tows'); sim.tow(); } else { bill(claim, 'claims'); record.claims++; sim.restart(true); } }
  const st = sim.moored ? stationAt(world, sim.moored.x, sim.moored.y) : null; if (st?.marina && repairCost(sim.body) > 20 && purse.cash > 0) purse.repairing = true;
  if (sim.moored && !st?.marina && crippled(sim.body)) { bill(towTo(world, sim.boat.x, sim.boat.y, purse.hard)!.fee, 'tows'); rides.towed(sim, 900); sim.tow(); }
  // Nobody around to press the button: sets off again for the riders, or drifts to a stop and is towed in.
  if (!sim.ap.engaged && !sim.over && rides.busy && rides.astray(sim) && i % 900 === 0) { rides.back(sim); if (!sim.ap.engaged && !sim.moored && (idle += 30) > 300) { idle = 0; bill(towTo(world, sim.boat.x, sim.boat.y, purse.hard)!.fee, 'tows'); sim.tow(); rides.towed(sim, 900); } } else if (sim.ap.engaged) idle = 0;
  { const k = sim.over ? 'over' : !rides.ride ? 'no ride' : sim.moored ? (rides.ride.leg === 'ride' ? 'charging' : 'boarding') : sim.ap.engaged ? 'under way' : 'adrift'; spent[k] = (spent[k] ?? 0) + DT; }
  low = Math.min(low, purse.cash); if (!first && purse.cash >= 240) first = i / 1800;
  if ((i + 1) % 108000 === 0) { console.log(`${style} s${seed} hour ${(i + 1) / 108000}: ${purse.cash - day >= 0 ? '+' : ''}${(purse.cash - day).toFixed(0)}, ${rides.count} rides, wallet ${purse.cash.toFixed(0)}`); day = purse.cash; }
}
const h = Number(hours); console.log(`${place} ${style} s${seed}: ${((purse.cash - start) / h).toFixed(0)} an hour, first $240 after ${first.toFixed(0)} min, lowest ${low.toFixed(0)}, stars ${rides.rating.toFixed(1)}. An hour: ${Object.entries(out).map(([k, v]) => `${k} ${(v / h).toFixed(0)}`).join(', ')}`);
console.log(`  time: ${Object.entries(spent).map(([k, v]) => `${k} ${Math.round((100 * v) / h / 3600)}%`).join(', ')}`);
