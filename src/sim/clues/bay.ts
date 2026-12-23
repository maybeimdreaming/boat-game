// SPOILERS: what San Francisco Bay knows about the artifact, with the answer.
import type { PlaceClue } from '../clues.ts';

export const BAY: PlaceClue = {
  id: 'bay', map: 'San Francisco Bay', name: 'San Francisco Bay', digits: '638',
  leads: [
    {
      lead: 'The harbor office in Tiburon has a drawer for things people hand in. Somebody handed in a card about the artifact.', hint: 'Tie up anywhere in Tiburon. It is on the list of places to go.',
      at: { dock: 'Tiburon' }, from: 'A card in the Tiburon harbor office',
      note: 'I left the number in pieces, one for every place I stopped, and a riddle to go with each. For the Bay it starts like this: she carries me everywhere, and only needs me when she stops. The next line is painted on the bell that rings for the rock with the empty cells.',
    },
    {
      lead: 'The next line is painted on the bell that rings for the rock with the empty cells.', hint: 'It is the bell buoy just west of Alcatraz. Get within about 150 meters and you can read it.',
      at: { x: -281, y: -258, r: 160 }, from: 'Painted on the Alcatraz bell buoy, read through binoculars',
      note: 'I am heavy on purpose. The last line is where a boat stopped for good, between the island people made and the island they tunneled through. You can still see the top of her.',
    },
    {
      lead: 'The last line is on a wreck by the island people made, next to the one they tunneled through. You can still see the top of her.', hint: 'The wreck shows above the water off the east side of Treasure Island. Mind the shallows. Within about 130 meters is close enough.',
      at: { x: 4970.7, y: 120.2, r: 140 }, from: 'Scratched into the wreck off Treasure Island',
      note: 'I hold her still without ever touching the dock. Say what I am and the number is yours. P.S. It was never far away.',
    },
  ],
  ask: 'She carries me everywhere, and only needs me when she stops. I am heavy on purpose. I hold her still without ever touching the dock. What am I?', answers: ['anchor', 'boat anchor', 'ships anchor', 'her anchor'], hint: 'There is one on your own bow.',
};
