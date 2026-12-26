# boat-game

Start in Foghorn Bay or choose Flamingo Coast, The Great Leaks or Empire Harbor from Places. Pick a destination and the boat casts off, plans a route, avoids traffic, and docks or anchors on its own. Take the helm whenever you like.

Contributors can find current tasks, decisions and handoffs on the [shared team board](AGENTS.md).

## Run it

    npm install
    npm run dev

`npm run build` makes a static site in `dist/` that can be hosted anywhere. Served over HTTPS (or localhost), it installs as an app from the browser and then works offline.

| Key | Action |
| --- | --- |
| Space or F | Start self-driving, or take over |
| W A S D or arrows | Throttle and rudder (this also takes over) |
| Q, E | Side thrusters |
| T | Tie up at the berth beside you, or drop the anchor |
| M | Full-screen map, as a picture from above or a chart |
| K | Calm Mode: just the water, the time and the arrival |
| H | Horn, which also asks a drawbridge to open |
| C | Change camera: chase, helm, cinematic, overhead |
| V | On the boat's screen: switch between the 360 cameras and Simple View |
| Esc | Back from the boat's screen |
| P, comma, period | Pause, slow time down, speed time up |

A controller works too: left stick to steer, triggers for power and reverse, shoulder buttons for the thrusters, A to hand over or take the helm, D-pad left and right for game speed. Controls → Controller shows and changes what each button does, offers one-stick and left-handed layouts, and can turn on button hints ([src/ui/padmap.ts](src/ui/padmap.ts), [src/ui/pad.ts](src/ui/pad.ts)). If a Steam controller only moves the mouse pointer, pick a gamepad layout for the desktop in Steam's controller settings. Menus also work with the arrow keys, Enter and Escape.

Drag the view to look around; scroll or pinch to zoom. On a phone, a stick and thruster buttons appear when you have the helm.

Tap the water, in the view or on the map, to send the boat there. Near a harbour, white arrows mark open berths: tap one to dock there instead.

The driving view keeps only what you need at a glance. **Menu** flies the camera to the display at the helm ([src/ui/screen.ts](src/ui/screen.ts), [src/render/dive.ts](src/render/dive.ts)), where everything else is around a 360 view painted from the boat's cameras ([src/render/real/surround.ts](src/render/real/surround.ts)). Opening it pauses while you steer by hand, not while she drives herself.

The boat button on the bottom bar there opens Controls: speed profile, top speed, learning, view, camera, length of the day, sound, trips and shortcuts. The clock runs with the game, so the light changes as you travel. Tap the dots on the left-hand card for trip and energy figures.

Handy when testing: `?seed=3&from=Pepperwood&to=Argyle%20Pier&go&view=real&hour=18.4&cam=chase`

## Your fleet and saves

Pause to save or load one of three careers. Continue resumes the active career. The Captain’s Log can export a `SOCK1:` code for another device. It carries portable career data, including boat registrations, upgrades, incidents and gigs. A fresh device uses the original slot number. A device with existing saves keeps its current slot. Export each career separately.

Every dock charges the boat, but only a full-service marina can repair her. That's also where a tow ends, and where the boatyard is. Switch owned boats while docked between rides. The posts supporting the canopy are solid. Allow room for the swim platform as you slide between them. The pilot centers the entire hull in the opening before easing back to the tie-up point.

Watch the throttle levers move at the helm, look for dolphins and follow the lighthouse beams after dark. Mooring lines use Verlet integration to sag, catch on pilings and retract at cast-off. During a salvage job, look for a listing boat and a waving skipper in Reality View. Once hooked, the towline runs from your stern to the other boat’s bow in both views. Harbor Express crates appear on deck after pickup and disappear at delivery.

To try either job, use [a salvage call](https://boatgame.maybe.rip/?gig=salvage) or [a parcel run](https://boatgame.maybe.rip/?gig=parcel) on the game site. These drills make that job the next request regardless of your rating.

## How it works

- `src/sim/` is the whole simulation: no DOM, fixed 30 Hz step, repeatable for a given seed.
  - `world.ts`: depth grid, structures, clearance map, tidal current
  - `physics.ts`: the sea, and a hull that floats on ten panels: it trims, gets up on the plane, leans into turns, slams, and is rocked by passing wakes
  - `planner.ts`: long-range route (A*), run in a web worker in the browser
  - `autopilot.ts`: local planning around traffic, path following, docking, anchoring, emergency braking
  - `cameras.ts`: the seven cameras the self-driving sees with. Other vessels reach the autopilot only through them
  - `picture.ts` and `reader.ts`: the picture each camera takes, and finding other vessels in it from the pixels alone. The pictures always show under Controls, Cameras, and on a computer she steers by them. On a phone, or a machine that draws the Light level, that waits until you turn it on there. Ships, ferries, tugs and dredgers in view broadcast their size and course, as real ones must, since a hull that fills a picture cannot be measured from it. Whatever turns up where the chart has a pier or the shore is taken for that and not for a boat, more loosely in haze and in the dark. Without the pictures, `cameras.ts` works out what each camera could make out
  - `bridges.ts`: drawbridges, which open to a horn or a timetable; `weather.ts`: changing wind, sea, rain, fog and drifting squalls; `hazards.ts`: swimmers, crab pots, races, tows and the rest
  - `berths.ts`: finds places to dock or anchor from the charted piers and depths
- `src/render/simple.ts` is the plain view, only shown on the boat's screen. `src/render/real/` is the reality view:
  - `atmosphere.ts`: sky, clouds, sun, stars, haze and a place's fog bank, shared by every material
  - `ocean.ts`, `wakes.ts`, `splash.ts`: the sea, moved by the same waves the hull feels, plus a wave simulation on the GPU for wakes and foam, and the water the bow throws
  - `clouds.ts`: the clouds; `ripples.ts`: the fine detail of the water surface
  - `land.ts`: the painted ground over its hills, piers and bridges, drawn in a few batches; `facade.ts` and `ground.ts` for buildings and terrain up close, `shore.ts`, `streets.ts`, `trees.ts` and `landmarks.ts` for the rest
  - `shade.ts`: sun shadows over the whole neighbourhood. The shore is drawn from straight above as a map of heights, then swept toward the sun a little each frame, and every lit surface and the sea look it up
  - `yacht.ts`, `vessels.ts`: the boats, built in code
  - `overlay.ts`: the planned path, tracked vessels, berth outline and close-range sensing
  - `post.ts`: corner shading, bloom, shafts of light from a low sun, tone curve and grading
  - Phones get a lighter version that aims for an even 60 frames a second. One that can't keep up first gives up the shore in the water, then sharpness, and at last holds an even 30. Frame rate under Display shows how it is doing
- `src/ui/` holds the map, alerts, Controls panel, trip figures and sounds, and `mind.ts`, which draws every way ahead the driver is weighing; `src/main.ts` joins them up.
- `src/sim/moor.ts` is tying up and anchoring by hand, and `src/sim/save.ts` writes a trip down so a reload carries on where it was. Links that set up a trip of their own (`from`, `to` or `seed`) leave the saved one alone.
- `test/` runs self-driving trips with no graphics and fails on any contact or grounding, and checks how the hull floats. `npm test` for the normal set, `SOAK=4 npm test` for many more conditions.

## Graphics levels

The detailed view comes in three levels (`src/render/level.ts`), picked for the machine before anything is drawn, and changed under Controls, Display, Graphics:

| | Full | Balanced | Light |
| --- | --- | --- | --- |
| For | A proper graphics card | Phones, good built-in graphics | Old laptops, cheap phones, no graphics card at all |
| Leaves out | Nothing | Some detail far off, half the shadow and reflection size | Reflections, cast shadows, moving clouds, glow, the finest shapes |
| Triangles in a busy harbor | 2.5 million | 0.72 million at most | 0.32 million at most |
| Times the scene is drawn per picture | About 24 | About 14 | 1 |
| Pixels | Sharper than the screen | 0.9 to 1.6 million | 0.45 to 1 million, down to 0.12 if it must |

- `machine.ts` asks what the graphics are called and, where that says nothing, times a small test picture. A machine that still can't keep up gives up extras, then sharpness, then settles for an even 30 pictures a second, and at last moves down a level and remembers it.
- `real/lean.ts` turns every material made through `air()` into a light one, and `real/sealight.ts` is its sea: the same waves the hull feels, with the shine and foam worked out more simply. Shapes made with `real/shapes.ts` get fewer steps by themselves.
- `test/level.test.ts` holds each level to its budget. Those are counts of the work asked for, not a promise of smoothness: that still has to be seen on the machine itself, under Controls, Display, Frame rate.
- `?graphics=light` (or `balanced`, `full`) tries a level for one visit.

## Schlooper and the subscription

Schlooper is the ride app on the boat's screen ([src/ui/schlooper.ts](src/ui/schlooper.ts)): requests, the trip under way with its stops and riders, reviews, and earnings. The boat button beside Controls opens it, and a small card on the driving view takes requests too. Whatever riders say comes as texts just above that corner ([src/sim/texts.ts](src/sim/texts.ts), [src/ui/chats.ts](src/ui/chats.ts)). The big type across the view is for sailing news only, and [src/ui/quiet.ts](src/ui/quiet.ts) decides which of it is worth saying.

People waiting at the docks ask for a lift ([src/sim/rides.ts](src/sim/rides.ts)). Most trips are shared: up to four people or groups, six seats in all, each dropped at a dock of their own and paying on the way off. Requests come from her own dock and from others nearby, and while she is out with room to spare a dock close to her route can ask too. The map marks where they are waiting. Nobody aboard is taken far out of their way. At a stop, somebody new may take the empty seats if the battery allows, up to twice a trip. Fares go by distance, party size, how far off they are and how busy it is, with a little off for sharing. The first three trips are short hops, and longer ones follow. Turn requests down, or let them lapse, and they come less often until you take one. It works with self-driving or by hand. With passengers aboard, the self-driving leaves a dock as soon as the battery will reach the next stop with 8% to spare, and tops up properly between rides.

Everyone leaves a review when they get off ([src/sim/reviews.ts](src/sim/reviews.ts)). Stars go for a pickup later than they were told, a trip longer than the estimate, bumps, tickets and rolling, and each review lists its reasons. The estimate goes by the pace you have set, and grows when somebody joins at a stop. Tips go by stars, with more for an early pickup, an early arrival and a smooth ride, and up to 60% of the fare for beating the estimate by a good stretch. Estimates never go by a pace quicker than Standard, so Hurry is what earns that, and picking a faster profile on the way brings the estimate forward. A good rating brings requests sooner and more busy fares, and a poor one brings fewer people. Cancelling with people aboard earns one star.

A place with a police station by one of its docks may bring out one more kind of passenger. **Spoilers are in [src/sim/deckster.ts](src/sim/deckster.ts).**

Self-driving costs $35 of game money for each game day, about what one passenger or small group pays, after three free ones ([src/sim/subscription.ts](src/sim/subscription.ts)). It never borrows. If it can't be paid, she finishes the trip or ride she is on and then it switches off until there is money again.

## The hunt

There is something hidden aboard. The Artifact page keeps the notes you find, and the Boat page has a lock. **Spoilers are in [src/sim/clues/](src/sim/clues), so play it first.**

- `src/sim/hunt.ts` is the rules and what gets saved. `src/sim/clues.ts` lists the places that take part.
- To give a new place a clue, add `src/sim/clues/<place>.ts` and list it in `clues.ts` once players can go there. The code grows by three digits. Anything already found is kept, and a compartment that has been opened stays open.
- `src/ui/hunt.ts` and `src/ui/tablet.ts` are the pages and the tablet's screen; `src/render/real/artifact.ts` is the compartment in the dash.

## Speed limits and the patrol

Patrol Radar Mk I reduces detection range and helps you lose pursuit after breaking line of sight. With self-driving engaged, a nearby patrol can bring Hurry down to the local limit. Mk II also responds to nearby traffic and steers open stretches of a route away from patrol stations when there is room.

The limit is set by how close the shore is. By hand you can go as fast as you like, and each self-driving profile has its own idea of it ([paceLimit](src/sim/autopilot.ts)): Sloth and Chill keep to it, Standard goes a touch over, and Hurry goes as fast as still lets her stop before whatever is nearest.

Twelve or more patrol boats go about their rounds ([src/sim/police.ts](src/sim/police.ts)), more in a bigger place, one at each police station and the rest with a harbor to mind, where the limits are low. Nothing happens unless somebody notices: a patrol, another boat, or people near a harbour, each only so far off, less in the dark, and not through a hill. A little over the limit is mostly let go, a lot over is not, and near misses and knocks are what people report. Someone who is not a patrol calls it in, and the nearest patrol heads for where you were, which may be too late. You pay the ticket whoever was driving, and nobody bothers you again for ten minutes after one. Once you have stopped, or the boat is stopping for them, they stop chasing and simply hurry over. In Hurry, expect to meet them on about one trip in three near busy harbors; the other modes are rarely troubled.

When the police take control of the boat, the page shows their own sign instead of an alert ([src/ui/lockdown.ts](src/ui/lockdown.ts), drawn in [src/render/lockmark.ts](src/render/lockmark.ts)), and so do the displays at the helm. The lock is never saved. It lasts only while they are there (`Police.holding`), so a reload, a restart or anything else that sends them away always gives the controls back.

## Bridges, weather and things to steer round

Any place can have all three. Its map file may list `drawbridges`, a `climate`, and under `wild` how many swimmers, crab pots, races, jet skis, tows, dredgers and containers there are, or exactly where. The types are in [src/sim/world.ts](src/sim/world.ts), [src/sim/weather.ts](src/sim/weather.ts) and [src/sim/hazards.ts](src/sim/hazards.ts), and everything has a sensible default.

A drawbridge that is down is as solid as a pier. Sound the horn (H) within about 650 m and it opens, unless it keeps a timetable. It never comes down on anyone. The self-driving calls ahead, waits short of it and goes through, and its route goes round if that is not much further.

Weather changes as you go. Wind pushes the hull, the sea builds and settles over a minute or two, and rain, fog and darkness cut what people, patrols and the cameras can see. The self-driving slows down when it cannot see far or the sea is rough. A crab pot fouls the propeller for 25 seconds. Hitting a swimmer or a jet skier ends the trip.

## Damage, and how a trip can end

When a trip ends in disaster, the camera circles the boat. Some failures trigger a distress flare. The recovery screen offers a backup boat, a saved game or a return to the title. Deductibles vary by boat and repeated claims cost more.

Contact uses the real outline of each hull ([src/sim/contact.ts](src/sim/contact.ts)): a pointed bow, full sides and the swim platform, against piers, walls, rocks, buoys and every other vessel. A hit shares out momentum by weight, so she slides along a wall, knocks a log aside and stops dead against a ship. Touches under 0.6 knots are what fenders are for.

Harder hits cost hull, motors and steering on the side they land ([src/sim/damage.ts](src/sim/damage.ts)). A side that is stove in lets water aboard, and the pumps only keep up with a small hole. A trip ends when she sinks, runs out of charge, sticks hard aground, loses her motors, or hits a person or a whale. Then you can be towed to the nearest marina, or claim on the insurance and have her rebuilt at one. If she is stuck but the trip is not over, the Boat page can call a tow.

Self-driving will not leave without enough charge. Under way it slows down to save charge or to spare a damaged boat, and turns for the nearest dock if neither will do, or for a marina if it is damage that stops her. The Boat page in Controls shows her condition.

## Money

Riders and other jobs pay ([src/sim/rides.ts](src/sim/rides.ts), [src/sim/gigs.ts](src/sim/gigs.ts)). Power, repairs, tows, fines, self-driving, upgrades, paint and new boats cost ([src/sim/stations.ts](src/sim/stations.ts), [src/sim/upgrades.ts](src/sim/upgrades.ts)).

- **Any dock** charges her, plugs a hole and pumps her out. It can't repair anything.
- **Marinas** do the repairs: slowly to 55% for nothing, or all of it for a price. There are three to seven on a map, picked in `pickMarinas` so that no dock is more than about 9 nautical miles from one. A new place gets its own the same way.
- **A tow** always ends at the nearest marina. It costs $45 plus $14 a nautical mile, quoted before you agree, and it can go on credit, so nobody is ever stranded.

`node tools/balance.ts 4 foghorn careful` plays four hours of rides and prints what came in and what went out. Try `reckless` and `hand` too, and other places.

Ideas for what comes next are in [ROADMAP.md](ROADMAP.md).

## How the driver learns

The boat plans several dozen ways ahead four times a second. A small neural network (`src/sim/brain.ts`, 845 weights) scores them, and also sets corner speed, braking, look-ahead and how docking is handled, each within fixed limits. Rules outside the network throw out any way ahead that would hit something, and without usable weights the hand-written driver takes over. The weights in `src/sim/weights.ts` come from practice in short, hard situations (`src/sim/practice.ts`), across the playable maps and hulls, with varying visibility, weather and hazards, and the game can go on practising in a background worker (`src/sim/learner.ts`). It adopts a new version only when that version does better on fixed check runs and again on fresh ones, so improvements are rare. Controls → Self-Driving shows practice counts, a shadow comparison and the most recent handover.

Some rules are fixed and never learned: slow for the posted limit, stop for anything solid ahead, move clear of a vessel bearing down while waiting, and come back to the route once the way is clear.

    nice node tools/train.ts --group sail --minutes 15 --out .train/sail    # practise under way
    nice node tools/train.ts --lessons --from .train/sail.best.json --out .train/judge # play out the alternatives and learn from them
    nice node tools/train.ts --group berth --minutes 8 --out .train/berth   # practise docking and leaving
    node tools/train.ts --ship .train/judge.best.json .train/berth.best.json --version 3
    nice node tools/eval.ts --trips 120 --split                             # old against new on runs never used in practice

### Covered marina checks

To see how she does on whole trips, in every place, boat, pace, weather and light:

    nice node tools/roadtest.ts --trips 64 --pictures --out .train/before.json --list all   # steering by the camera pictures, with a line for each bad moment
    nice node tools/roadtest.ts --trips 64 --pictures --against .train/before.json --split  # the same trips again after a change
    nice node tools/lookout.ts --runs 160 --list                                            # practice runs, told where everyone is against finding them in the pictures

`--set 2` gives trips that nothing was tuned on. Computers steer by the pictures and phones do not, so check both. `node tools/train.ts --heads pace` practises only corner speed, braking, look-ahead and steering, and `--pictures 0.4` has her find everyone in the pictures in four runs of ten.

Run `node tools/eval.ts --harbors --soak 4` for 40 round trips. Each hull leaves Battery Slip in Empire Harbor and Pepperwood in Foghorn Bay, reaches a holding point 220 metres out, then docks again. The Hurry profile has the Mk II patrol radar installed. Each run checks that the patrol speed cap engages and releases, the hull clears both posts in each direction, the boat returns to its berth below one knot, and no contact or grounding occurs. The same checks run in `SOAK=4 npm test`.

### Longer training runs

From the project root, run one trainer at a time.

    nice -n 15 node tools/endurance.ts --target 250000 --workers 4 --batch 64

The target includes prior practice. Each batch finishes before stopping, so the total may slightly exceed the target. Ctrl+C finishes the current batch. Run the same command to resume. Each worker holds all playable maps in memory. Reduce the worker count on smaller machines.

The versioned directory under `.train` contains an atomic `state.json` and an append-only `progress.jsonl`. The ledger counts simulated alternatives actually run, including rejected rounds. `scenarios` counts the starting situations, including hard cases revisited. `modelTrips` is the practice count at the last accepted checkpoint. The in-game counter changes with the shipped model or local practice.

The trainer writes a candidate only after a lower held-out decision cost, a win on fixed runs, and a win on fresh runs whose 95% margin excludes zero. Both comparisons reject any new safety event or failed arrival. The trainer never overwrites the game. Compare a candidate against the current release, run the extended tours and ship only after review.

For an endurance checkpoint, use `node tools/eval.ts --candidate FILE --set 3`. This compares the complete candidate against the shipped driver, including docking, and exits unsuccessfully on a new safety event or a non-improving average. Once validated, `node tools/train.ts --ship --candidate FILE --version 4` preserves all heads and the recorded practice count. Increment the version on subsequent releases.

To compare releases, run the same scenario generator and settings with each driver. Save the baseline with `node tools/eval.ts --arms new --sail 64 --berth 16 --out /tmp/baseline.json`. Rerun with `--against /tmp/baseline.json` in place of `--out`. A new safety event or a mean cost that fails to improve gives a nonzero exit code. Use a fresh `--set` for validation after tuning.

To reuse earlier training examples, add `--replay .train/judge.lessons.json` to a later `--lessons` run. The saved lessons exclude validation cases. The offline tools use every playable map. The background worker loads two maps per session and rotates the pair as practice accumulates.

The judge combines a linear score with a two-layer residual network. Practice replays difficult scenarios and rejects a challenger that adds a collision, grounding, takeover, near miss or failed arrival on any paired check. Shipping a different model version resets locally learned weights.

For debugging, inspect `window.game.sim.ap.clips` after taking the helm during learned cruising. Each of the last eight disengagements holds up to 40 decisions in memory. To compare an alternate judge, assign a `Brain` to `sim.ap.shadow` and inspect `sim.ap.lastFrame`. Shadow mode scores the same clear choices without steering. Set it to `null` to stop.

## Places

**Empire Harbor** opens at Battery Slip. Choose it in Places or use `?place=empire-harbor`. Follow the rivers around the skyline and watch for bridge clearance on the approach to North Cut Marina.

**The Great Leaks** opens at Beacon Quay on Lantern Lake. Pick it under **Places** or add `?place=great-leaks` to the URL. For a short first trip, take the ferry route across to Wick Island. For a longer run, head north through Bell Strait to Lake Verdigris and look for a passage into Split Island.

The five connected lakes cover a map 51.2 km wide and 49.92 km tall. Head west under Needle Strait Bridge to Lake Pippin, northeast through Glass Passage to the rocky islands of Looking Glass Lake, or south down Ratchet River to the shallows of Lake Whistle. Check the remaining range before a long crossing. All 31 harbors offer charging.

The game loads one place at a time. `src/places.json` lists them, and the title screen offers the ones marked ready; `?place=<id>` opens any of them. Each has five files in `public/data/`, fetched only when somebody sails there and kept for later without a connection.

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

The game uses fictional geography for all four places, including the shores, depths, hills, streets, buildings, names, tides and weather. The game holds no charts, aerial photos, elevation or building data from anywhere.
