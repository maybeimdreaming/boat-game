// Flamingo Coast, round the city: every harbour and anchorage in the middle of the map, under and through its drawbridges, without touching anything.
import { tours } from './tours.ts';

tours('self-driving tours round the city', 'flamingo', [
  { stops: ['Flamingo Marina', 'Sundown Harbor', 'Rialto Cove', 'Port Terminal', 'Breakwater Marina'], seed: 1, tide: 0.25, wind: 6 },
  { stops: ['Rivertown', 'Flamingo Marina', 'Stadium Basin', 'Coconut Landing'], seed: 2, tide: 0.75, wind: 8 },
  { stops: ['Canal Street', 'Manatee Lagoon', 'Pelican Cut Marina', 'Sunday Sandbar'], seed: 3, tide: 0.5, wind: 5 },
  { stops: ['Long Key Yacht Basin', 'Smuggler\u2019s Cove', 'Cape Light', 'The Stilts', 'The Flats', 'Mangrove Landing'], seed: 4, tide: 0.1, wind: 7 },
  { stops: ['Breakwater Marina', 'Reef Stop', 'Pelican Cut Marina'], seed: 5, tide: 0.9, wind: 6 },
  { stops: ['Coconut Landing', 'Coconut Moorings', 'Pine Key Lagoon', 'Long Key Yacht Basin'], seed: 6, tide: 0.4, wind: 9 },
  { stops: ['Port Terminal', 'Rivertown', 'Sundown Harbor'], seed: 7, tide: 0.65, wind: 5, sky: 'squalls', profile: 'Standard' },
  { stops: ['Pelican Cut Marina', 'Canal Street', 'Flamingo Marina'], seed: 8, tide: 0.3, wind: 5, sky: 'changing', profile: 'Hurry' },
]);
