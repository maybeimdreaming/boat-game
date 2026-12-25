import { loadWorld, makeSim } from './load.ts';
import { outline } from '../src/sim/contact.ts';
import { BOATS } from '../src/sim/boats.ts';
import { stations, marinaPilings } from '../src/sim/stations.ts';
import { Police } from '../src/sim/police.ts';
import { Garage } from '../src/sim/upgrades.ts';
import { zoneLimit } from '../src/sim/autopilot.ts';

// A real departure and return, including both crossings of the canopy mouth.
// Keep traffic apart from the radar fixture so contact failures are reproducible.
export function* harborMatrix(repeats = 0, routes: readonly (readonly [string, string])[] = [['empire-harbor', 'Battery Slip'], ['foghorn', 'Pepperwood']], fleet = BOATS) {
  for (const [id, name] of routes) {
    const world = loadWorld(id);
    const station = stations(world).find(s => s.name === name && s.marina)!;
    const piles = marinaPilings(world).filter(p => p.station === name);
    if (piles.length !== 2) throw Error('Missing canopy at ' + name);
    const center = station.berths[0];
    for (let i = 0; i <= repeats; i++) for (const boat of fleet) {
      const seed = 421 + i * 17;
      const sim = makeSim(world, { boat: boat.id, density: 0, seed, wind: 3 + i * 1.5 }, name);
      const berth = sim.moored!;
      if (Math.hypot(berth.x - center.x, berth.y - center.y) > 2) throw Error('Started outside canopy');
      const garage = new Garage();
      garage.install('stealth');
      garage.install('stealth');
      sim.setGarage(garage);
      sim.police = new Police();
      sim.ap.profile = 'Hurry';
      sim.step();
      const patrol = sim.police.units[0];
      Object.assign(patrol, { x: center.x + 300, y: center.y });
      const home = sim.resolve(station.x, station.y, name, 'dock');
      if (home?.mode !== 'dock') throw Error('No return berth');
      sim.setDestination({ mode: 'hold', name: 'Outside harbor', x: berth.x + berth.ox * 220, y: berth.y + berth.oy * 220 });
      if (!sim.engage()) throw Error('Could not cast off');
      let returned = false, duck = false, released = false, peak = 0, touch = Infinity;
      let crossings = 0, outside = false;
      while (sim.ap.engaged && sim.t < 460) {
        const speed = sim.speedKn;
        sim.step();
        const b = sim.boat;
        const out = (b.x - center.x) * center.ox + (b.y - center.y) * center.oy > 9.5;
        if (out !== outside) {
          const hull = outline(b, sim.spec);
          for (let k = 0; k < hull.length; k += 2) {
            const along = (hull[k] - center.x) * center.oy - (hull[k + 1] - center.y) * center.ox;
            if (Math.abs(along) >= 8.3 - piles[0].r) throw Error('Missed canopy opening ' + boat.id + ' ' + along);
          }
          crossings++;
          outside = out;
        }
        if (sim.patrolDuck && sim.ap.limpKn <= zoneLimit(world.clearance(b.x, b.y))) duck = true;
        if (duck && !sim.patrolDuck && world.clearance(b.x, b.y) > 110) released = true;
        peak = Math.max(peak, speed);
        if (!returned && sim.ap.phase === 'hold') { returned = true; sim.setDestination(home); }
        if (sim.moored) touch = speed;
      }
      const { collisions, groundings } = sim.stats;
      const ok = returned && sim.moored === home.berth && crossings === 2 && duck && released && !collisions && !groundings && touch < 1;
      yield { id, name, boat: boat.id, seed, ok, crossings, duck, released, collisions, groundings, peak, touch, phase: sim.ap.phase };
    }
  }
}
