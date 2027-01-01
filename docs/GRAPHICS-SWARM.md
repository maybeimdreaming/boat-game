# Graphics overhaul: the swarm plan

Written 2026-12-28. This is how 86 small tasks can run many at a time, by Claude, Codex or Antigravity (Gemini). The look, the references and the speed limits are in [GRAPHICS-PLAN.md](GRAPHICS-PLAN.md); read its house rules first. Claims are on the [board](../AGENTS.md).

**Any agent may claim any unclaimed graphics task now**, as long as what it needs is done. The owner plans to launch the big swarm after Friday 2027-01-01, 2 PM Central.

## How many can run at once

| Wave | Starts when | Tasks | Most at once |
| --- | --- | --- | --- |
| 0 | Now | 16 | One agent for G-04, one for each other claimed row |
| 1 | G-03 and G-04 are in | 40 | About 25 straight away, the rest as A-01 to A-04 land |
| 2 | What each one needs is in, not the whole of wave 1 | 22 | About 18 |
| 3 | Wave 2 is in and the owner has seen it | 8 | 5 |

Start A-01 to A-04, G-05a, L-04a and C-05a first in wave 1, because the most tasks wait on them.

## Rules for every agent

1. **Claim.** On `feat/first-playable`, change only your own row on the board to `In progress` with your name, and push that by itself. If somebody got there first, take another.
2. **Stay in your files.** Each task owns the files listed. To hook into another file, add as few lines as you can and say so in your note. Put new work in new files.
3. **Hide it.** Everything new shows only with `?look=next`. Ask `next()` in `src/render/look.ts`. Pushes to the main branch go live, so with the switch off nothing may change.
4. **Leave light alone.** Only G, L and F tasks change light, haze, exposure or tone. If yours looks wrong in the light, write it in your note.
5. **Keep three levels.** New materials go through `air()` or `byWater()`, new shapes through `shapes.ts`. Light graphics and `test/level.test.ts` keep their limits.
6. **Don't change what is solid,** boat sizes, seats, the eight big waves, or anything rooms share.
7. **Check.** Look at your own work with `tools/look/look.mjs` before and after. While working run only the tests that touch your files. Before pushing run `npm run typecheck && npm test && npm run build` once.
8. **Finish.** Write `docs/graphics-notes/<ID>.md`: what changed, hooks in other files, before and after pictures or timings, what wasn't checked. Set your row to `Review`. Don't add handoffs to the board itself; 86 of them would collide.
9. **Running low?** Push what works behind the switch, or to `gfx/<ID>`, and say in the note exactly what is left.

## Merging

- **Branch.** Work on `gfx/<ID>`. When it passes, merge the latest `feat/first-playable` into it, test, and push to `feat/first-playable`. Never force-push there.
- **If the push is refused,** fetch, merge and push again. Rerun the full suite only if the new commits touch your files.
- **One merger for each track** when more than ten agents run: agents stop at `gfx/<ID>` and the track's merger puts them in, several at a time, with one full test run for the batch. Tracks are A and G, L and S, W, C, N, B, F.
- **Two tasks, one file.** Where the table says "after" another task, wait for it. Those are the only planned overlaps.
- **Maps.** Only one agent bakes a given map at a time. Afterwards run `node tools/finds.ts` and the roads, city, land and roadpilot tests.
- **Versions and changelog.** Only the owner's go turns a piece on for everybody. Whoever does that adds one version for the batch.
- **After each batch,** run the twelve views on the test PC. If a part is over its share of the time, that task goes back.

## Starting an agent

Paste this, with the ID filled in:

> Read AGENTS.md, docs/GRAPHICS-PLAN.md and docs/GRAPHICS-SWARM.md on feat/first-playable in maybeimdreaming/boat-game. Claim task <ID> and do that task only, following the rules for every agent. Stop when its note is written and its row says Review.

## Wave 0: running now

Already claimed, described in the plan: G-01, G-02, G-03, L-01, W-01, W-02, W-03, C-01, C-03, N-01, B-01. G-04 is split like this, and G-04 belongs to whoever holds G-01:

| ID | Size | Task | Files it owns | Needs | Done when |
| --- | --- | --- | --- | --- | --- |
| G-04a | S | **Split yacht.ts.** One file for each boat, one for shared parts, one for the helm screen | `real/yacht.ts`, new `real/yacht-*.ts` | None | No picture changes |
| G-04b | S | **Split atmosphere.ts.** Sky shader, haze and `air()` in files of their own | `real/atmosphere.ts`, new `real/air.ts`, `real/skyglsl.ts` | None | No picture changes |
| G-04c | S | **Split land.ts.** Houses, trees, piers and bridges in files of their own | `real/land.ts`, new `real/land-*.ts` | None | No picture changes |
| G-04d | S | **Split real.ts.** Camera, overlays, spray and other boats in files of their own | `real/real.ts`, new `real/view-*.ts` | None | No picture changes |
| G-04e | S | **Split vessels.ts.** One file for each family of boats | `real/vessels.ts`, new `real/vessel-*.ts` | None | No picture changes |

## Wave 1: parts

| ID | Size | Task | Files it owns | Needs | Done when |
| --- | --- | --- | --- | --- | --- |
| A-01 | S | **Wood, metal and rope textures.** Pick, shrink and list free files | `public/textures/`, `SOURCES.txt` beside them | G-03 | Planks, rusty steel, painted steel and rope load on Full and Balanced |
| A-02 | S | **City textures.** Brick, stone, concrete, tarmac, paving, glass dirt | as A-01 | G-03 | Each loads, tiles without a visible seam, and fits the download limit |
| A-03 | S | **Ground textures.** Grass, soil, sand, rock, forest floor, gravel | as A-01 | G-03 | As A-02 |
| A-04 | S | **Plant pictures.** Leaf, fern, grass and flower cards with see-through edges | as A-01 | G-03 | Clean edges at 2 m and at 60 m |
| G-05a | M | **Smoother edges.** Blend pictures over time, draw smaller, sharpen (TAA with upscaling) | new `real/taa.ts`, hook in `real/post.ts` | None | No shimmer on rails or skyline, and time saved |
| G-05b | S | **Things that move by themselves.** Rain, ropes, spray and the camera flight must not smear | new `real/motion.ts` | G-05a | None of them leaves a trail |
| L-02a | M | **Mist.** Worked out at a quarter of the size, thicker in fog, forest and at dawn | new `real/mist.ts` | L-01, G-04b | Dawn on Foghorn Bay has depth, within 1 ms |
| L-03a | M | **Light samples in the map kit.** Work out bounced light for each place and store it | new `tools/kit/bounce.ts`, `public/data/*-bounce.bin` | None | A file for each map, under 1 MB |
| L-03b | S | **Better corner shade.** Wider and softer than today's, at half size | new `real/corners.ts`, hook in `real/post.ts` | None | Piers and cars sit on the ground, with no halos |
| L-04a | M | **Lights near each part of the screen.** Lists of nearby lamps for any material | new `real/lamps.ts`, hook in `real/air.ts` | G-04b | 200 lamps near the camera within 1 ms |
| C-02a | S | **Screens and signs.** A material for moving adverts, 12 invented brands | new `real/signs.ts` | None | Twelve signs in a test scene, readable and not cut off |
| C-05a | M | **Cars.** Three car bodies with glass, wheels, lights and wear | new `real/cars3d.ts`, hook in `render/cars.ts` | G-03 | A car stands up at 3 m; 160 in one draw call for each body |
| C-05b | S | **Taxis, buses and trucks.** Same kit | new `real/trucks3d.ts` | C-05a | As C-05a |
| C-06a | M | **People: bodies.** Better proportions, hands and faces | `real/people.ts` | None | Passengers stand up at 2 m |
| C-06b | S | **People: clothes and hair.** More kinds, less repeated | new `real/clothes.ts` | C-06a | No two alike among twelve on a pavement |
| C-06c | S | **People: walking and waiting.** Weight, turns, leaning, phones, talking | `render/walkers.ts` | C-06a | No sliding feet |
| N-02a | M | **Grass.** Near the camera, bending in wind and round the boat | new `real/grass.ts` | A-04 | Even ground cover to 60 m, thinning smoothly, within 1 ms |
| N-02b | S | **Ferns and bushes.** By trunks, walls and fences | new `real/undergrowth.ts` | A-04 | Same limits, shared with grass |
| N-04a | M | **Ground close up.** Soil, grass and rock by slope and height, instead of the painted photo near the camera | `real/ground.ts` | A-03 | No blur within 100 m, no seam where it hands over |
| N-04b | S | **Cliffs and rocks.** Real strata, boulders that sit in the ground | `real/shore.ts`, new `real/rocks.ts` | A-03 | Foghorn's cliffs stand up at 30 m |
| N-05 | S | **Birds, dolphins and seals.** Better shapes and movement | `real/wildlife.ts`, gulls out of `real/real.ts` | G-04d | Gulls look like gulls at 10 m |
| B-02a | L | **Solstice 41.** To the Skipjack's standard | `real/yacht-solstice.ts` | B-01, G-04a | Stands up at 3 m; same size and seats |
| B-02b | L | **Twinfin 44.** Same | `real/yacht-twinfin.ts` | B-01, G-04a | As B-02a |
| B-02c | L | **Ironclad 38.** Same | `real/yacht-ironclad.ts` | B-01, G-04a | As B-02a |
| B-03a | M | **Sailing boats and small craft.** Sails with cloth shading, rigging, kayaks, jet skis | new `real/vessel-small.ts` | G-04e | Stand up at 15 m |
| B-03b | M | **Ferries and ships.** Decks, windows, containers, rust | new `real/vessel-big.ts` | G-04e | Stand up at 60 m |
| B-03c | S | **Patrols, tugs and work boats.** Same | new `real/vessel-work.ts` | G-04e | Stand up at 15 m |
| B-03d | S | **The beached cutter.** Real rust and torn plate | `render/cutter.ts` | A-01 | Stands up at 20 m |
| B-03e | S | **Buoys and beacons.** Shape, paint, weed, numbers, lamp | new `real/navaids.ts` | G-04e | Stand up at 8 m |
| B-04a | M | **Docks and piers.** Planks, piles, barnacles, wet line | new `real/land-piers.ts` | A-01, G-04c | The dusk dock view, at 3 m |
| B-04b | S | **Marinas.** Canopy, lights, office, fuel | `real/marina3d.ts` | A-01 | Same standard |
| B-04c | M | **Great bridges and road decks.** Rivets, cables, stone, lamps | `render/spans.ts`, new `real/land-bridges.ts` | A-01, G-04c | Stand up from right underneath |
| B-04d | S | **Drawbridges.** Machinery, gates, bridge house | `render/drawbridge.ts` | A-01 | Same standard, opening and shut |
| B-04e | S | **Ropes and dock clutter.** Rope weave, cleats, crates, nets, hoses | `real/moor.ts`, `real/docklife.ts` | A-01 | Same standard |
| B-05a | M | **Sock Boy's knit.** Visible stitches, soft edge light, no change of character | `real/sockface.ts`, `real/figure.ts` | None | The character page, close up, every outfit |
| B-05b | S | **His clothes.** Cloth folds, seams, wind | `real/wardrobe.ts` | None | Every item on the character page |
| B-05c | M | **The helm.** Dials, stitching, screen glare, wear | new `real/yacht-helm.ts` | G-04a | The helm view in all four boats |
| S-01a | M | **Cloud shapes.** Cleaner edges, lit rims, flat bases | `real/clouds.ts` | None | No smears at any hour, no slower |
| S-01b | S | **Storm fronts and lightning.** A wall of rain you can see coming; flashes light the sea | new `real/storm.ts` | S-01a | The storm view |
| S-01c | S | **Night sky.** Stars, moon, city glow on cloud | `real/skyglsl.ts` | G-04b | The night harbor view |

## Wave 2: put together

| ID | Size | Task | Files it owns | Needs | Done when |
| --- | --- | --- | --- | --- | --- |
| W-04a | M | **Surf.** Waves that break and run up beaches | new `real/surf.ts` | W-03 | Every sandy beach, no seam with the sea |
| W-04b | S | **Wet sand and shore line.** Dark, shining sand that dries; foam lines | new `real/wetsand.ts` | W-04a, N-04a | Flamingo shore view |
| W-04c | S | **Harbor water.** Calm, darker, with clean reflections | `real/ocean.ts` | W-02 | Dusk dock view |
| W-04d | S | **Rain on water.** Rings, splashes, dulled shine | `real/ripples.ts`, `render/rain.ts` | W-02 | Storm view |
| W-04e | S | **Each map's water.** Four palettes by depth and place | `real/ocean.ts` after W-04c, a line for each place in its data | W-02 | Each map known by its water |
| L-02b | M | **Shafts of light.** Mist cut by real shadows | `real/mist.ts` | L-02a | Beams between trunks and under piers |
| L-03c | M | **Bounced light in the game.** Read the samples in every material | new `real/bounce.ts`, hook in `real/air.ts` | L-03a | Streets in shade have colour |
| L-03d | M | **Reflections in streets.** Wet tarmac and shop glass reflect what is near | new `real/mirror.ts` | C-03 | Rainy night street reflects its signs |
| L-04b | S | **Glow on the ground further off.** Baked from the lamp positions | new `tools/kit/glow.ts`, `real/lamps.ts` | L-04a | The skyline at night, on Balanced too |
| L-04c | S | **Headlights and boat lights.** Cars, boats and her own lamps light things | `real/lamps.ts` after L-04b | L-04a, C-05a | Night street and night harbor views |
| C-02b | S | **The square's signs.** Hang them, let them colour the street | `real/square.ts` | C-01, C-02a, L-04a | Passes beside the reference |
| C-04a | M | **Empire Harbor's streets.** The kit across the island, yards, parks, car parks | `tools/places/empire-harbor.ts`, `real/look-empire.ts` | C-01, C-03 | Three streets picked by chance |
| C-04b | M | **Flamingo Coast's streets.** Pastel deco, palms, motels | `tools/places/flamingo.ts`, `real/look-flamingo.ts` | C-01, C-03 | As C-04a, under 13 ms |
| C-04c | M | **Foghorn Bay's streets.** Timber houses, hills, wharves | `tools/places/foghorn.ts`, `real/look-foghorn.ts` | C-01, C-03 | As C-04a |
| C-04d | M | **The Great Leaks' streets.** Brick mills, grain silos, small towns | `tools/places/great-leaks.ts`, `real/look-leaks.ts` | C-01, C-03 | As C-04a |
| C-04e | M | **One-off street sights.** Redone with the new textures; keep what they are secret | `real/finds*.ts`, `real/oneoffs.ts` | A-02 | Each looked at close up |
| C-04f | M | **Landmarks.** Towers, lighthouses, market halls | `render/sights.ts`, `real/landmarks.ts` | A-02 | Each stands up at 40 m |
| C-07 | L | **City streets, second pass.** Depth on every front near by, gardens, fences, poles and wires, furnished shops, dark towers at night | new `real/trim.ts`, `real/yards.ts`, `real/hedges.ts`, `real/rooms.ts`; `real/facade*.ts`, `real/blockkit.ts` | C-04a to C-04d | Six streets a map picked by chance, by day, at night and in rain |
| C-08 | L | **City streets, third pass.** Mown lawns with short blades and beds along the walls, light in the shade of near trees, something on the lots where nobody built | new `real/turf.ts`, `real/lots.ts`; `real/earth.ts`, `real/trim.ts`, `real/look-*.ts` | C-07 | The same streets as C-07, by day, at night and in rain |
| N-03a | M | **The grove, on the map.** Road, cove, clearing | `tools/places/foghorn.ts` before C-04c | N-01 | Roads and self-driving tests pass |
| N-03b | S | **The grove, dressed.** Ferns, fallen trunks, light | new `real/grove.ts` | N-03a, N-02b, L-02b | Passes beside the reference |
| N-04c | S | **Beaches and dunes.** Ripples, weed, driftwood, shells | new `real/beach.ts` | N-04a | Flamingo shore view |
| N-04d | S | **Marsh and reeds.** Mangrove roots, reeds, mud | new `real/marsh.ts` | N-04a | From the water at 15 m |
| N-04e | M | **Planting for each climate.** Which trees, bushes and flowers grow where | `real/land-trees.ts` | N-01, N-02b | Each map known by its planting |

## Wave 3: finish

| ID | Size | Task | Files it owns | Needs | Done when |
| --- | --- | --- | --- | --- | --- |
| F-01a | S | **Colour for Foghorn Bay and the Great Leaks.** By hour and weather | new `real/grade.ts` | Wave 2 | Owner signs off |
| F-01b | S | **Colour for Flamingo Coast and Empire Harbor.** Same | `real/grade.ts` after F-01a | Wave 2 | Owner signs off |
| F-01c | S | **Eyes that adjust.** Between shade and sun | `real/post.ts` | Wave 2 | No pumping while turning |
| F-02a | M | **Light graphics.** New shapes in their simplest form | `real/lean.ts`, `real/sealight.ts` | Wave 2 | Today's limits in `test/level.test.ts` hold |
| F-02b | M | **Phones.** Looks, heat, battery, memory | `render/level.ts`, `render/tuning.ts` | Wave 2 | The owner's phone, 15 minutes |
| F-02c | S | **Loading and offline.** Order, progress, what is kept | `vite.config.ts`, the service worker | Wave 2 | Start no slower than today |
| F-03a | S | **New title film.** All ten shots again | `tools/film/`, `public/title/` | F-01, F-02 | Wide and tall cuts |
| F-03b | S | **Changelog, docs and last look.** All twelve views on every level | `src/changelog.ts`, `docs/` | F-03a | Owner signs off |

Paths are under `src/render/` unless they start with `src`, `tools`, `public`, `docs` or `test`. `real/look-*.ts` and `real/land-*.ts` don't exist until the task before them makes them.
