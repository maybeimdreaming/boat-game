// SPOILERS: what Foghorn Bay knows about the artifact, with the answer.
import type { PlaceClue } from '../clues.ts';

export const FOGHORN: PlaceClue = {
  id: 'bay' /* what saves have always called it, from before the map was redrawn */, map: 'Foghorn Bay', name: 'Foghorn Bay', digits: '638',
  leads: [
    {
      lead: 'The harbor office in Bellwether keeps a drawer for things people turn in. Somebody left a card about the artifact.', hint: 'Tie up anywhere in Bellwether. It\u2019s on the list of places to go.',
      at: { dock: 'Bellwether' }, from: 'A card in the Bellwether harbor office',
      note: 'I left the number in pieces, one for every place I stopped, and a riddle to go with each. For the bay, it starts like this: she carries me everywhere, and only needs me when she stops. The next line is painted on the bell that keeps the big horn company.',
    },
    {
      lead: 'The next line is painted on the bell that keeps the big horn company.', hint: 'It\u2019s the bell buoy just northwest of Foghorn Rock. Get within about 150 meters to read it.',
      at: { x: -1720, y: 1290, r: 160 }, from: 'Painted on the Foghorn Rock bell buoy, read through binoculars',
      note: 'I\u2019m heavy on purpose. The last line is where a boat stopped for good, on the sunrise side of the island shaped like a bite. You can still see the top of her.',
    },
    {
      lead: 'The last line is on a wreck on the sunrise side of the island shaped like a bite. You can still see the top of her.', hint: 'The wreck shows above the water east of Juniper Island. Within about 130 meters is close enough.',
      at: { x: 2950, y: -3350, r: 140 }, from: 'Scratched into the wreck off Juniper Island',
      note: 'I hold her still without ever touching the dock. Say what I am and the number is yours. P.S. It was never far away.',
    },
  ],
  ask: 'She carries me everywhere, and only needs me when she stops. I\u2019m heavy on purpose. I hold her still without ever touching the dock. What am I?', answers: ['anchor', 'boat anchor', 'ships anchor', 'her anchor'], hint: 'There\u2019s one on your own bow.',
};
