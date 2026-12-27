# Places

Every place is made up. Shores, depths, hills, streets, buildings, names, tides and weather are all drawn in code for the game. It holds no charts, aerial photos, elevation or building data from anywhere.

## Sailing them

**Empire Harbor** opens at Battery Slip. Choose it in Places or use `?place=empire-harbor`. Follow the rivers around the skyline and watch for bridge clearance on the approach to North Cut Marina.

**The Great Leaks** opens at Beacon Quay on Lantern Lake. Pick it under **Places** or add `?place=great-leaks` to the URL. For a short first trip, take the ferry route across to Wick Island. For a longer run, head north through Bell Strait to Lake Verdigris and look for a passage into Split Island.

The five connected lakes cover a map 51.2 km wide and 49.92 km tall. Head west under Needle Strait Bridge to Lake Pippin, northeast through Glass Passage to the rocky islands of Looking Glass Lake, or south down Ratchet River to the shallows of Lake Whistle. Check the remaining range before a long crossing. All 31 harbors offer charging.


## Adding a place

The game loads one place at a time. `src/places.json` lists them, and the title screen offers the ones marked ready; `?place=<id>` opens any of them. Each place has six files in `public/data/`. The game caches the files it uses for offline play. Reality View requests the sixth file, `<id>-streets.bin`, only when you drive ashore.

The map kit builds street scenery in `tools/kit/streets.ts`. It places crossings near junctions and checks each roadside footprint against building outlines, adjacent roads and slopes. Rebuild the place after changing its streets or buildings. The parked cars, stalls and street furniture are scenery and do not affect collisions.

New places are drawn in code, not taken from charts. A drawing in `tools/places/` puts land, canals, channels, bridges, docks and streets on a canvas with the tools in `tools/kit/`, and one command turns it into the files and the list entry, with nothing in the game to change:

    node tools/bake-place.ts test-cove                       # needs ImageMagick for the picture of the ground
    node tools/bake-place.ts test-cove --check --preview /tmp/cove.png   # only look at it, and check a boat can use it

- `tools/kit/shape.ts`: curves, islands, and the canvas that turns shapes into a height grid
- `tools/kit/build.ts`: piers, marinas, bridges, streets, buildings, buoys, and the picture seen from above
- `tools/kit/net.ts` and `tools/kit/docks.ts`: joins the roads, bridges and docks of a finished drawing to each other and to the land
- `tools/kit/place.ts`: tide, swell, ferry routes, the checks, and writing the files
- `tools/places/test-cove.ts` is the smallest example, 2.5 km across with one drawbridge. `tools/places/foghorn.ts`, `tools/places/flamingo.ts` and `tools/places/great-leaks.ts` are the full-sized ones

A place can set its look (`bay` has dry golden hills, `tropic` has pale sand, clear water, palms and pastel buildings) and the crowd on the water (`busy`), and stand landmarks on its shore (`sights`): lighthouses, harbour cranes, lifeguard huts, a fog horn, a market hall with its clock, a big wheel, and police stations, each naming the `dock` it stands by. Hills are drawn as ridges (`ridge()`) with cliffs where they meet the sea, streets and houses keep off ground that is too steep, and `grand()` puts up a great suspension or cable-stayed bridge. A `fogbank` is where the fog sits. Every place is on the same 10 m grid and says where it lies in one shared frame (`at`), so places could be joined later.

The first place in `src/places.json` is the one a new game starts in. A trip saved in a place that is no longer listed starts again at the first dock there, with its money, charge and tickets kept.

