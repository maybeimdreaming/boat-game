# Graphics overhaul plan

Written 2026-12-28 from version 0.20.0. Tasks are claimed on the [board](../AGENTS.md), rows G-01 to F-03. **Started 2026-12-28.** The same work cut into small tasks for many agents is in [GRAPHICS-SWARM.md](GRAPHICS-SWARM.md); where the two differ, go by that one.

## The short version

The game's water, sky and tone are already a good base. What gives it away is flat, untextured land, blob-shaped trees, empty streets, lamps that light nothing, and boats made of simple shapes.

The overhaul is 32 tasks in four stages. First make room and tools, then make one perfect spot for each of the owner's four reference pictures, then spread that look over all four maps, then finish phones and polish.

The plan keeps the current engine (three.js on WebGL 2). It adds two things the game has never had: real surface textures and properly modelled boats, trees and cars.

What to expect against the references:

- **Water:** can get very close. The engine for it is mostly there.
- **Boats:** can get close, once they are remodelled.
- **Night city:** the same feeling is reachable in one showpiece square. Other streets get a simpler version.
- **Forest:** the light, mist and tall trunks are reachable. That density of plants is not, in a browser.

## Where the game stands today

This comes from version 0.20.0: its code, and four fresh pictures on Full graphics from a software renderer. Nothing was measured on the test PC for this plan.

| Area | What is good | What holds it back |
| --- | --- | --- |
| Water | Reflections, clear shallows, wakes, foam that breaks into lace | Crests are too even and don't glow with light behind them. Foam doesn't build up and linger. No spray off wave tops |
| Sky and light | One sky shared by everything, deep clouds, warm dusk | Sharp shadows cover only a 22 m box round the boat. Light doesn't bounce. Shafts of light are a screen effect that ignores trees |
| City | Skyline reads well from the water, windows light up at night | Walls are flat boxes with painted windows. Big empty grey lots. Street lamps don't light the street |
| Trees and ground | Four species for each climate, swaying leaves | Crowns are lumpy balls. No grass, ferns or bushes to speak of. Ground is one blurry pattern |
| Boats and people | Neat hulls, teak, animated helm, a great sock head | Few small parts, no wear or wetness, simple outboards, stiff people |
| Picture | Film-like tone, glow, corner shade | Edges shimmer in motion, and every place shares one colour grade |
| Speed on the test PC (RTX 3060 Ti, 1920 by 1080) | About 20 ms a picture at street level | Flamingo Coast takes about 27 ms. Both are rough and include some measuring cost, so G-01 has to set a proper starting point |

Every texture is worked out in code at startup, and nothing loads a 3D model file. That kept downloads small, and it is also the main reason surfaces look plain.

## The look we are aiming for

A believable real world with rich, slightly storybook water and skies, and a hand-knitted sock at the helm. Each reference sets the bar for one part of it.

| Owner's reference | What makes it work | Where we prove it |
| --- | --- | --- |
| Open sea (Sea of Thieves) | Light glowing through thin crests, deep blue to teal, foam streaks, spray blowing off, sharp sun glints, islands fading into haze | Open water off Foghorn Bay, breezy, mid-afternoon |
| Night square with taxis | Giant lit signs colouring the street, thousands of different windows, crossings, taxis, crowds | One square on Midtown Island, Empire Harbor, 10 pm |
| Forest rider | Low sun through mist, dark trunks against bright haze, sunlit grass tips, ferns | A new redwood grove beside a road and a cove in Foghorn Bay, 8 am |
| Four centre-console boats | Flared bows, glossy hulls, big outboards, towers and rods, white wash behind | The Skipjack 30 at speed off Flamingo Coast, noon |

The reference pictures are not in this public repository. In words:

- **Open sea.** Seen from just above the water. Steep, overlapping crests: near water is dark teal, thin tops glow turquoise, the distance is deep blue. Creamy foam lies in marbled sheets down the backs of waves. Spray flies off two or three crests. Small hard white glints, not a smooth shine. Islands are flat blue shapes in the haze under soft cumulus.
- **Night square.** Seen from about six storeys up. Near-black sky and towers, scattered white and warm windows, no two alike. Six or more big screens in blue, red, magenta and green, their colour falling on pavement and people. Yellow taxis, white crossings, a long line of headlights.
- **Forest.** Seen at eye level, looking into a low sun. Huge reddish trunks nearly black on the shaded side, paler and bluer with distance. Broad soft shafts in mist. Only the tips of the grass catch light, in patches. Ferns by the trunks, and one small rider for scale.
- **Boats.** Four real centre consoles of 25 to 45 feet, at speed and at rest. Tall flared bow, sharp chine, coloured hull under a white deck, two to four big outboards, hardtop or tower in metal tube, rod holders and rods, glossy reflections of water on the hull, thick white wash.

House rules for every task:

- **Light first.** Good light on simple shapes beats detailed shapes in flat light.
- **Big, medium, small.** Every object needs a clear outline, then real parts, then surface detail. Most of ours stop at the outline.
- **Nothing perfectly clean or perfectly repeated.** Salt, wet edges, faded paint, uneven spacing.
- **Bright things are rare.** Save the strongest colour for sun, signs, buoys and Sock Boy.
- **Our own brands only.** Signs, engines and cars carry invented names. Schlooper ads are welcome.
- **Sock Boy stays a sock,** and the driving view stays as sparse as the owner set it.

## Stages and tasks

1. **Make room.** Test pictures, spare frame time, smoother edges, texture and model loading. Ends when every map is under 10 ms a picture on the test PC.
2. **Four showpieces.** Light is shared by all; water, city, nature and boats each make one perfect spot. Ends when the owner has compared each with its reference and said yes.
3. **Everywhere.** The same quality across all four maps, every boat, cars, people, docks and skies. Ends when every map still holds 60 pictures a second.
4. **Finish.** Colour for each place and hour, real phones, a new title film.

Within a stage, tasks from different tracks can run side by side, by Claude, Codex or Gemini. Sizes are guesses: S is about one work session, M two or three, L four or more.

Each task stays behind a link switch such as `?look=next` until the owner approves it, because every push to the main branch goes live. Each one ends with the fixed test pictures, timings, the full test suite and a note on the board.

### Stage 1: make room

| ID | Task | Done when | Size | Needs |
| --- | --- | --- | --- | --- |
| G-01 | **Test pictures.** Twelve fixed views, four of them matching the references, plus time spent on each part of the picture | One command on the test PC gives pictures and timings to compare | S | None |
| G-02 | **Free up time.** Start with the streets of Flamingo Coast. Suspects: how many times the scene is drawn (about 24 a picture on Full), trees and streets | With G-05's savings, all four maps under 10 ms at 1920 by 1080, looking the same | M | G-01 |
| G-03 | **Textures and models.** Loader for compressed textures (KTX2) and models (glTF with meshopt), fetched as needed and kept for offline, with a list of sources | One dock and one car load this way on all three graphics levels | M | None |
| G-04 | **Split the crowded files.** `real.ts`, `land.ts`, `yacht.ts` and `atmosphere.ts` into smaller parts by track | No picture changes, and two tracks can work without touching the same file | M | G-01 |
| G-05 | **Smoother edges.** Blend several pictures over time and draw at a lower size, then sharpen (TAA with upscaling). Rain, ropes, spray and the camera flight need care | No shimmer on rails or skyline, no smearing, and time saved | M | G-01, G-04 |

### Stage 2: four showpieces

| ID | Task | Done when | Size | Needs |
| --- | --- | --- | --- | --- |
| L-01 | **Long sun shadows.** Three or four nested shadow maps, sharp near and soft far, joined to today's shoreline shade | Trees, buildings and piers cast clean shadows to 300 m | M | G-02, G-04 |
| L-02 | **Mist and shafts of light** at reduced size, cut by real shadows, thicker in fog, forest and at dawn | Beams come between trunks and under piers and move as she does | M | L-01 |
| L-03 | **Bounced light.** Light samples worked out by the map kit and stored for each place, better corner shade, local reflections in streets | Undersides of piers and streets in shade have colour, not flat grey | L | G-03 |
| L-04 | **Lamps and signs that light things,** with lists of nearby lights for each part of the screen, and a baked glow on the ground further away | A street at night is lit by its own lamps, signs and headlights | M | G-04 |
| W-01 | **Wave shapes.** Keep the eight big waves the hull feels, add a spectrum of smaller ones on top with sharper crests | Breezy sea matches the reference's shape, and boats still sit right in it | M | G-04 |
| W-02 | **Water colour.** Light through thin crests, deep blue to teal by depth and place, small sharp sun glints, seen-through hull and sand | The open sea picture passes beside the reference | M | W-01 |
| W-03 | **Foam and spray.** Foam that forms on crests, streaks and fades; spray off tops, bow and stern; a fuller wake | White wash like the boat photos at 25 knots | M | W-01 |
| C-01 | **Building kit.** Shopfronts, doors, ledges, recessed windows with rooms behind them, rooftops; simple version far off | One block looks right from the pavement and from the water | L | G-03 |
| C-02 | **Signs and screens** with invented brands and moving pictures | The square's signs colour the street | S | L-04 |
| C-03 | **Street surfaces.** Tarmac, kerbs, crossings, drains, patches, puddles and wet shine | Rainy night street reflects its signs | M | G-03 |
| N-01 | **Trees.** New redwood, pine, broadleaf and palm with bark, branches and leaf cards, and flat pictures of them far away | No lumpy balls at any distance, same cost as today or less | L | G-03 |
| N-02 | **Grass, ferns and bushes** near the camera, bending in wind and round the boat | Ground cover within 60 m, thinning smoothly | M | G-03 |
| N-03 | **The redwood grove** in Foghorn Bay, with a road and a cove so it is seen from the water too | The forest picture passes beside the reference | M | N-01, N-02, L-02 |
| B-01 | **Skipjack 30 remodel.** Same size, seats and handling; flared bow, glossy coat, wet line, real outboards, tower, rods, cleats and hatches | Stands up at 3 m from the camera, and paint, name and flag choices still work | L | G-03 |

### Stage 3: everywhere

| ID | Task | Size | Needs |
| --- | --- | --- | --- |
| W-04 | Surf on beaches, wet sand, calm harbor water, rain on water, all four maps' own water colours | M | W-02, W-03 |
| C-04 | New buildings and streets on every map, empty lots filled with yards, parks and car parks, and one-off street sights redone to match | L | C-01, C-03 |
| C-05 | Cars, taxis, buses and trucks with glass, lights and wear | M | G-03, L-04 |
| C-06 | People: better bodies, clothes and walking, for passengers, docks and crowds | L | G-03 |
| N-04 | Ground, cliffs, beaches, marsh and planting for each map's climate | L | N-01, N-02 |
| B-02 | Solstice 41, Twinfin 44 and Ironclad 38 to the Skipjack's standard | L | B-01 |
| B-03 | Other boats, ferries, ships, patrols, tugs and the wreck | L | B-01 |
| B-04 | Docks, marinas and bridges: wood grain, rust, barnacles, ropes, clutter | M | G-03 |
| B-05 | Sock Boy close up: visible knit, cloth that moves, better hands and faces, and the cabin round him | M | G-03 |
| S-01 | Skies: cleaner cloud shapes, lit edges, storm fronts, lightning that lights the sea, better stars | M | L-02 |

### Stage 4: finish

| ID | Task | Size | Needs |
| --- | --- | --- | --- |
| F-01 | Colour and exposure for each place, hour and weather, and eyes adjusting between shade and sun | S | Stage 3 |
| F-02 | Phones and Light graphics: looks, heat, battery, memory, on real devices | M | Stage 3 |
| F-03 | New title film, About changelog, docs, last look at all twelve views | S | F-01, F-02 |

### Where the work is

| Track | Main files | Leave alone |
| --- | --- | --- |
| G, L, F | `real/real.ts`, `real/post.ts`, `real/atmosphere.ts`, `real/shade.ts`, `level.ts`, `tuning.ts` | Only these tracks change light, haze, exposure or tone |
| W | `real/ocean.ts`, `ripples.ts`, `wakes.ts`, `splash.ts`, `sealight.ts` | `WAVES` in `src/sim/physics.ts`, which the hull and rooms share |
| C | `real/facade.ts`, `streets.ts`, `city.ts`, `townkit.ts`, `render/cars.ts`, `render/walkers.ts`, `tools/kit` | Street layout, and what is solid in `src/sim/city.ts`, unless the task needs it |
| N | `real/trees.ts`, `ground.ts`, `shore.ts`, `tools/places/foghorn.ts` | Which trees are solid (`Land.stems()`) must still match what is drawn |
| B | `real/yacht.ts`, `vessels.ts`, `finish.ts`, `people.ts`, `marina3d.ts`, `docklife.ts` | Hull sizes, seats and boarding paths in `src/sim/boats.ts` |

Paths are under `src/render/` unless they say otherwise. New materials still go through `air()` or `byWater()` so that Light keeps working.

### If usage stays tight

These six give the most visible change for the least work, in order: G-01, G-02, G-04, L-01, W-01 and W-02. After them the game has long shadows and showpiece water, even if nothing else follows. N-01 with G-03 is the best next step, because lumpy trees are the plainest giveaway on land.

## Speed, download and phone limits

The new look has to hold 60 pictures a second on the test PC at 1920 by 1080, which leaves 16.7 ms for each. These are targets to test against, not measurements.

|  | Full | Balanced (phones) | Light |
| --- | --- | --- | --- |
| Time for a picture | 13 ms on the test PC, 3.7 ms spare | Steady 60, or an even 30 | As today |
| Extra download for a place | 25 MB at most | 8 MB at most | None |
| Graphics memory for textures | 600 MB | 150 MB | As today |
| Long shadows | Four layers | Two layers | None |
| Mist and shafts | Yes | Simple haze | Simple haze |
| Lamps lighting the street | Yes | Baked glow only | Baked glow only |
| Grass and ferns | To 60 m | To 20 m, thin | None |
| New boats, trees and cars | Full detail | Fewer parts | Simplest shapes |

How the 13 ms on Full is shared:

| Part | Milliseconds |
| --- | --- |
| Buildings, land, boats and people | 4.0 |
| Sea and its reflections | 3.0 |
| Mist, bounced light and lamps | 2.5 |
| Shadows | 2.0 |
| Edges, glow and colour | 1.5 |

A task that goes over its share gets cheaper or waits. The triangle and draw limits in `test/level.test.ts` stay as they are for phones and Light, and Full gets limits of its own. Long downloads never hold up the start: a place opens with today's surfaces and sharpens as textures arrive.

## Choices and risks

The plan assumes the first answer to each of these; only the first is settled. The owner can change any of them before its first task.

| Choice | Assumed | Otherwise |
| --- | --- | --- |
| Where textures and models come from | **Decided by the owner on 2026-12-28:** free ones with no credit needed (CC0 or public domain), as for the sounds, plus our own made in Blender. [Poly Haven](https://polyhaven.com/license) allows any use. List every file and its source, as `public/sounds/SOURCES.txt` does | Settled |
| How real | Real world, with storybook water and sky | Fully stylised like Sea of Thieves: fewer textures, but every boat and building is redrawn |
| Which engine | Stay on WebGL 2 | Move to three.js's WebGPU version |
| The grove | A new forest on Foghorn Bay's map | Prove trees on land that is already there |

**Why not WebGPU now:** its [own manual](https://threejs.org/manual/pages/webgpurenderer.html) calls it experimental and says custom shaders like ours don't carry over. The game has 29 custom shader materials and more patches on top, so moving means rewriting the whole look first. Some [Linux setups and phones](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status) still lack it too. Look again after stage 3.

Main risks:

- **Speed.** Nothing new goes in until stage 1 has made room. If Flamingo Coast can't get under 10 ms, its city gets fewer near buildings.
- **Boats that no longer fit.** Seats, ropes, damage and self-driving depend on hull size, so new models must match today's sizes exactly. Existing tests check this.
- **Sea and boat out of step.** The hull and every player in a room share the eight big waves. Only small waves that the hull doesn't feel may change.
- **Four looks at once.** One track changes light and colour for everyone. The others ask it rather than changing their own.
- **Map changes.** The grove and filled lots mean baking maps again, then rerunning the road and self-driving tests and updating any multiplayer server.
- **Not checked:** today's speed on a real phone. F-02 needs one, and an earlier try after stage 2 would be better.

[Rare's talk on Sea of Thieves](https://history.siggraph.org/wp-content/uploads/2022/09/2018-Talks-Ang_The-Technical-Art-of-Sea-of-Thieves.pdf) describes how its water gets that look. W-01 to W-03 follow its approach: a wave spectrum, a second colour that shows through the peaks, and foam that is blurred over time so it spreads and fades.
