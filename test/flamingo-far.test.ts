// Flamingo Coast, further out: the second town and its canals, the lake, the long keys, and the islands on the bank.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld } from './load.ts';
import { tours } from './tours.ts';

tours('self-driving tours up the coast, down the keys and out to sea', 'flamingo', [
  { stops: ['Hibiscus Landing', 'Banyan Canal', 'North Lagoon Yacht Club', 'Heron Inlet Marina', 'Heron Lagoon'], seed: 11, tide: 0.2, wind: 6 },
  { stops: ['Rivertown', 'Lake Osprey', 'Osprey Lake'], seed: 12, tide: 0.7, wind: 5 },
  { stops: ['Mangrove Landing', 'Coral Key Harbor', 'Lignum Cove', 'Conch Key Marina'], seed: 13, tide: 0.45, wind: 7 },
  { stops: ['Conch Key Marina', 'Tarpon Flats', 'Sunset Key'], seed: 14, tide: 0.9, wind: 8 },
  { stops: ['Breakwater Marina', 'Pirate Cay', 'Gull Cay'], seed: 15, tide: 0.3, wind: 7 },
  { stops: ['Heron Inlet Marina', 'Banks Light', 'Pelican Cut Marina'], seed: 16, tide: 0.6, wind: 5, sky: 'changing', profile: 'Hurry' },
]);
test('every police station stands on dry land in sight of the dock it names', () => {
  const w = loadWorld('flamingo'), l = w.meta.sights!.filter((s) => s.k === 'police'); assert.ok(l.length >= 3);
  for (const s of l) { const d = w.meta.places.find((p) => p.n === s.dock && p.mode === 'dock'); assert.ok(d, s.dock); assert.ok(w.height(s.x, s.y) > 0.5, s.dock); assert.ok(Math.hypot(d.x - s.x, d.y - s.y) < 750, `${s.dock} ${Math.hypot(d.x - s.x, d.y - s.y).toFixed(0)} m`); }
});
