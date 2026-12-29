# ROADS-03 · Whole junctions

The owner pointed at a junction on the Turnpike in Flamingo Coast (about -11453, -5185) where a side street met the road in shards of pavement and grass. It was not one bad spot. Every street was a ribbon of its own with its own pavements, main roads painted their pavement and edge line straight across side streets, and a patch of tarmac made by hand covered the opening. Nothing worked out what shape a junction is, and no test looked at what was drawn.

## How it works now

- **One kerb line.** `src/sim/kerbs.ts` takes every street and main road of the map together and answers one question for any spot: how far is it to the kerb? Corners are arcs that touch both kerbs, tighter where streets meet at a sharp angle, and a wedge of pavement too thin to stand on becomes tarmac. A street runs on to the middle of the one it joins. One that ends by itself gets a round end with a pavement.
- **Ribbons where it is plain, shapes where it is not.** A stretch with nothing near is still a ribbon and costs what it did. Near anything else, `fill()` follows the kerb line and hands back outlines of tarmac, kerb and pavement.
- **Drawing.** `real/roadbed.ts` lays both over the ground and holds the paint, which main roads (`real/streets.ts`) and small streets (`real/city.ts`) share. Lamp light evens out towards a junction, so the hard line at Midtown at night is gone.
- **Paint in junctions.** Crossings and stop lines start where a kerb stands on both sides (`Kerbs.mouth()`), so they reach from kerb to kerb. Counted from the end of the ribbon, as at first, about a fifth of the crossings in town (13,112 of 59,644) and most stop lines began beyond the tip of a slanted corner and lay alone on the tarmac. Garden streets have no other paint, so they have no stop lines now. Short stretches of a wider mouth have no paint at all.
- **Main roads.** Roads that carry straight on are drawn as one. Planted middles end in a round nose and open at side streets. Street lamps stand beside narrower roads, where some stood in the lanes before.
- **What is solid.** People, trees, parked cars and lamps go by the same kerb line. Wheels stand on the land as it is drawn (`World.facet`). They were up to 1.6 m off it on the steepest streets, and met hidden bumps at bends of main roads on a slope.

The maps were not baked again, so water, docks and the lists of streets are as they were.

## Counting

`node tools/road-shapes.ts <place>` looks straight down on the drawn triangles, half a metre at a time, and lists pavement in the road, paint through junctions, tarmac with no kerb, splinters, steps, things standing in the road, and wheels off the drawn road. `--every 8 --from 5` takes one square in eight. The same squares before and after:

| Place | Squares | Faults before | Now |
| --- | ---: | ---: | ---: |
| Foghorn Bay | 408 | 2,345 | 70 |
| Flamingo Coast | 404 | 1,816 | 71 |
| The Great Leaks | 451 | 939 | 36 |
| Empire Harbor | 461 | 2,523 | 67 |

Of what is left, most are spots of a square metre or two. The big ones are streets that lie across a steep hillside or shore, which only a new bake of the map could level, and a few strips beside main roads where wheels are 0.3 m or so off the drawn road.

## Left to do

- 498 small streets never reach a main road: 322 in Foghorn Bay, 148 in Flamingo Coast, 17 in Empire Harbor and 11 in the Great Leaks (`node tools/road-audit.mjs`). They join each other, and each junction is whole, but nobody can drive to them. That is in the maps, not in how they are drawn.
- Not timed on a real graphics card, and not looked at on a real screen. Triangles are within the limits of `test/level.test.ts`, with about 1,000 to spare on Balanced at the Midtown crossing.
