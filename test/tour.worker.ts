import { parentPort, workerData } from 'node:worker_threads';
import { loadWorld, makeSim, runLeg } from './load.ts';
import type { Leg } from './load.ts';
import type { ProfileName } from '../src/sim/autopilot.ts';

const { stops, seed, tide, wind, profile } = workerData as { stops: string[]; seed: number; tide: number; wind: number; profile?: ProfileName };
const sim = makeSim(loadWorld(), { seed, tide, wind }, stops[0]), legs: Leg[] = [];
if (profile) sim.ap.profile = profile;
for (let i = 1; i < stops.length; i++) { const l = runLeg(sim, stops[i], profile === 'Drift' ? 7200 : 3600); l.from = stops[i - 1]; legs.push(l); if (!l.ok) break; }
parentPort!.postMessage(legs);
