// SPOILERS: the keepers' log and its answer.
import type { PlaceClue } from '../clues.ts';

export const LEAKS: PlaceClue = {
  id: 'great-leaks', map: 'The Great Leaks', name: 'The Great Leaks', digits: '517',
  leads: [
    {
      lead: 'The island mail boat brought in three pages of a keeper’s log. The first is still at the island post office.',
      hint: 'Tie up at Wick Island, across the water from Beacon Quay.',
      at: { dock: 'Wick Island' }, from: 'A log page with a Wick Island postmark',
      note: 'November 3. I have stood on this point for ninety winters. Every night I tell the ore boats my name without saying a word. I sent the next page up Bell Strait with a pair of pine cones.',
    },
    {
      lead: 'Ask for the parcel with two pine cones at the little port up Bell Strait.',
      hint: 'Take the boat north to Twin Pines and tie up there.',
      at: { dock: 'Twin Pines' }, from: 'A page wrapped around two pine cones',
      note: 'November 4. Two short flashes and a long one. The captain knew me straight away. The mill crew took the last page west to the rivet factory.',
    },
    {
      lead: 'The last page went west with the mill crew, along the south shore of Lake Verdigris.',
      hint: 'Tie up at Rivet Works.',
      at: { dock: 'Rivet Works' }, from: 'The back of a time card at Rivet Works',
      note: 'November 5. They sent a man up my spiral stairs to polish my one great eye. Now I can see all the way to Split Island again.',
    },
  ],
  ask: 'I stand on a point, sign my name in flashes and have a spiral stair up to my one great eye. What am I?',
  answers: ['lighthouse', 'light house', 'light tower', 'lightstation', 'light station'],
  hint: 'Look for a tower on the shore at night.',
};
