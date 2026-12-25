// SPOILERS: what Flamingo Coast knows about the artifact, with the answer.
import type { PlaceClue } from '../clues.ts';

export const FLAMINGO: PlaceClue = {
  id: 'flamingo', map: 'Flamingo Coast', name: 'Flamingo Coast', digits: '275',
  leads: [
    {
      lead: 'Somebody up the river in Rivertown has been using a card about the artifact to keep a table from wobbling.', hint: 'Tie up at Rivertown, inland from Flamingo Marina. It\u2019s on the list of places to go.',
      at: { dock: 'Rivertown' }, from: 'A folded card under a table in Rivertown',
      note: 'I stopped here too, so here\u2019s another piece of the number and another riddle. It starts like this: cars run right over me, and I lie still for it. The next line is out past the beach, on a ship that found the only shallow spot for a mile.',
    },
    {
      lead: 'The next line is out past the beach, on a ship that found the only shallow spot for a mile.', hint: 'It\u2019s the wreck east of The Beach, between the shore and The Reef. Within about 130 meters is close enough.',
      at: { x: 3300, y: 1500, r: 140 }, from: 'Painted on the wreck east of The Beach',
      note: 'But let a boat blow her horn and I get up. The last line is with the neighbors who live on the water without a boat, down on the southern flats.',
    },
    {
      lead: 'The last line is with the neighbors who live on the water without a boat, down on the southern flats.', hint: 'Tie up at The Stilts, the houses standing in the water southwest of Long Key.',
      at: { dock: 'The Stilts' }, from: 'Pinned to a porch at The Stilts',
      note: 'And when I\u2019m up, everybody on the road has to wait. Say what I am and the number is yours. P.S. If you ever hear something rattle, that\u2019s not the motor.',
    },
  ],
  ask: 'Cars run right over me, and I lie still for it. But let a boat blow her horn and I get up, and then everybody on the road has to wait. What am I?', answers: ['drawbridge', 'bridge', 'lift bridge', 'bascule bridge', 'opening bridge', 'moving bridge'], hint: 'You went past a few on the way up the river.',
};
