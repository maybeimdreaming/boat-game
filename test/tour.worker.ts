import { parentPort, workerData } from 'node:worker_threads';
import { loadWorld, makeSim, runLeg } from './load.ts';
import type { Leg } from './load.ts';
import type { ProfileName } from '../src/sim/autopilot.ts';
import type { Wish } from '../src/sim/weather.ts';

const { place, stops, seed, tide, wind, profile, sky } = workerData as { place?: string; stops: string[]; seed: number; tide: number; wind: number; profile?: ProfileName; sky?: Wish };
const sim = makeSim(loadWorld(place), { seed, tide, wind, weather: !!sky, hazards: sky ? 1 : 0 }, stops[0]), legs: Leg[] = [];
if (profile) sim.ap.profile = profile; if (sky) sim.weather!.ask(sky, sim.boat.x, sim.boat.y, sky !== 'changing');
for (let i = 1; i < stops.length; i++) { const l = runLeg(sim, stops[i], profile === 'Sloth' ? 7200 : 3600); l.from = stops[i - 1]; legs.push(l); if (!l.ok) break; }
parentPort!.postMessage(legs);
