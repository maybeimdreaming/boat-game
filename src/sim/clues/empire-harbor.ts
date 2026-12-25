// SPOILERS: what Empire Harbor knows about the artifact, with the answer.
import type { PlaceClue } from '../clues.ts';

export const EMPIRE: PlaceClue = {
  id: 'empire-harbor',
  map: 'Empire Harbor',
  name: 'Empire Harbor',
  digits: '842',
  leads: [
    {
      lead: 'A ferryman at Borough Landing tucked a stamped brass card behind the timetable board.',
      hint: 'Tie up at Borough Landing on the east side of East Reach, just north of Borough Stone Bridge.',
      at: { dock: 'Borough Landing' },
      from: 'A brass card behind the Borough Landing ferry board',
      note: 'One last stop, and one last riddle for the lock. I march through the Narrows twice a day without a ticket. The next line is on the yellow bell buoy just south of Torch Island.',
    },
    {
      lead: 'The next line is on the yellow bell buoy just south of Torch Island.',
      hint: 'Pass within about 160 meters of the Torch Shoal Bell buoy south of Torch Island in Upper Bay.',
      at: { x: -750, y: -1450, r: 170 },
      from: 'Stenciled on the Torch Shoal Bell buoy',
      note: 'I lift every container ship in the harbor without a single crane. The last line went west with a tally clerk to Ironworks Wharf.',
    },
    {
      lead: 'The last line went west with a tally clerk to Ironworks Wharf.',
      hint: 'Tie up at Ironworks Wharf, beneath the container cranes on the west shore of Upper Bay.',
      at: { dock: 'Ironworks Wharf' },
      from: 'A shipping tag taped inside the Ironworks Wharf shed',
      note: 'I slip under every bridge without blowing a horn, and turn around before the day is out. Name me, and you have the whole code.',
    },
  ],
  ask: 'I march through the Narrows twice a day, lift every freighter without a crane, and slip under every bridge without blowing a horn. What am I?',
  answers: ['tide', 'tides', 'ocean tide', 'harbor tide', 'high tide', 'tidal current'],
  hint: 'Watch the current arrow on the right of the screen change direction every six hours.',
};
