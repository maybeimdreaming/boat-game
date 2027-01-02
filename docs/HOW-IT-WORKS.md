# How it works

The code, and the rules of the game behind it. For self-driving see [SELF-DRIVING.md](SELF-DRIVING.md), and for the maps [PLACES.md](PLACES.md).

## The code

- `src/sim/` is the whole simulation: no DOM, fixed 30 Hz step, repeatable for a given seed.
  - `world.ts`: depth grid, structures, clearance map, tidal current
  - `physics.ts`: the sea, and a hull that floats on ten panels: it trims, gets up on the plane, leans into turns, slams, and is rocked by passing wakes
  - `planner.ts`: long-range route (A*), run in a web worker in the browser
  - `autopilot.ts`: local planning around traffic, path following, docking, anchoring, emergency braking
  - `cameras.ts`: the nine cameras the self-driving sees with, four of them fisheyes. Other vessels reach the autopilot only through them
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

- `machine.ts` asks what the graphics are called and, where that says nothing, times a small test picture. Older or 3 GB phones start on Light directly, and a machine that still can't keep up gives up extras, then sharpness, then settles for an even 30 pictures a second, and at last moves down a level and remembers it. Manual Sharpness overrides respect each tier's memory-safe pixel ceiling (`pixelCap()` in `level.ts`), and Frame limit → 30 keeps phones cool and saves battery.
- `real/lean.ts` turns every material made through `air()` into a light one, and `real/sealight.ts` is its sea: the same waves the hull feels, with the shine and foam worked out more simply. Shapes made with `real/shapes.ts` get fewer steps by themselves.
- `test/level.test.ts` holds each level to its budget. Those are counts of the work asked for, not a promise of smoothness: that still has to be seen on the machine itself, under Controls, Display, Frame rate.
- The service worker (`vite.config.ts`) leaves the KTX2 decoder (`basis_transcoder-*`) and the title films out of the first-visit install list so startup stays light, and downloads offline map/model bundles at most four files at a time so mobile radios and storage aren't overwhelmed.
- `?graphics=light` (or `balanced`, `full`) tries a level for one visit, and `?look=next` previews graphics work awaiting final sign-off.

## Fleet and saves

Pause to save or load one of three careers. Continue resumes the active career. The Captain’s Log can export a `SOCK1:` code for another device. It carries portable career data, including boat registrations, upgrades, incidents and gigs. A restored career goes into the first empty slot, beside the one being played. With all three taken it replaces the one being played. Trips under way stay behind. Export each career separately.

`src/career.ts` is the only code that writes the game being played, and the only way to another one. A page writes its game down every few seconds, when it is hidden and as it closes. Once it has been left for another game it can't write any more, so it can't go over the new one. Opening a slot, starting new, deleting, giving up the boat and save codes all go through it. So do two tabs: the last one played owns the game. A switch that fails puts everything back, and one that the page did not live to finish is finished by the next page (`finishSwitch` in `src/sim/slots.ts`). That file also lists every key the game stores, as part of a save or as a setting. A new key has to go in one of the lists, or the build fails. `test/career.test.ts` plays all of this page after page, also in random order.

Every dock charges the boat, but only a full-service marina can repair her. That's also where a tow ends, and where the boatyard is. Switch owned boats while docked between rides. The posts supporting the canopy are solid. Allow room for the swim platform as you slide between them. The pilot centers the entire hull in the opening before easing back to the tie-up point.

Watch the throttle levers move at the helm, look for dolphins and follow the lighthouse beams after dark. Mooring lines use Verlet integration to sag, catch on pilings and retract at cast-off. During a salvage job, look for a listing boat and a waving skipper in Reality View. Once hooked, the towline runs from your stern to the other boat’s bow in both views. Harbor Express crates appear on deck after pickup and disappear at delivery.

To try either job, use [a salvage call](https://boatgame.maybe.rip/?gig=salvage) or [a parcel run](https://boatgame.maybe.rip/?gig=parcel) on the game site. These drills make that job the next request regardless of your rating.

## Schlooper and the subscription

Schlooper is the ride app on the boat's screen ([src/ui/schlooper.ts](../src/ui/schlooper.ts)): requests, the trip under way with its stops and riders, reviews, and earnings. The boat button beside Controls opens it, and a small card on the driving view takes requests too. Whatever riders say comes as texts just above that corner ([src/sim/texts.ts](../src/sim/texts.ts), [src/ui/chats.ts](../src/ui/chats.ts)). The big type across the view is for sailing news only, and [src/ui/quiet.ts](../src/ui/quiet.ts) decides which of it is worth saying.

People waiting at the docks ask for a lift ([src/sim/rides.ts](../src/sim/rides.ts)). Most trips are shared: up to four people or groups, six seats in all, each dropped at a dock of their own and paying on the way off. Requests come from her own dock and from others nearby, and while she is out with room to spare a dock close to her route can ask too. The map marks where they are waiting. Nobody aboard is taken far out of their way. At a stop, somebody new may take the empty seats if the battery allows, up to twice a trip. Fares go by distance, party size, how far off they are and how busy it is, with a little off for sharing. The first three trips are short hops, and longer ones follow. Turn requests down, or let them lapse, and they come less often until you take one. It works with self-driving or by hand. With passengers aboard, the self-driving leaves a dock as soon as the battery will reach the next stop with 8% to spare, and tops up properly between rides.

Everyone leaves a review when they get off ([src/sim/reviews.ts](../src/sim/reviews.ts)). Stars go for a pickup later than they were told, a trip longer than the estimate, bumps, tickets and rolling, and each review lists its reasons. The estimate goes by the pace you have set, and grows when somebody joins at a stop. Tips go by stars, with more for an early pickup, an early arrival and a smooth ride, and up to 60% of the fare for beating the estimate by a good stretch. Estimates never go by a pace quicker than Standard, so Hurry is what earns that, and picking a faster profile on the way brings the estimate forward. A good rating brings requests sooner and more busy fares, and a poor one brings fewer people. Cancelling with people aboard earns one star.

A place with a police station by one of its docks may bring out one more kind of passenger. **Spoilers are in [src/sim/deckster.ts](../src/sim/deckster.ts).**

Self-driving costs $35 of game money for each 24 minutes of sailing (about five minutes of play at normal speed), about what one passenger or small group pays, after three free ones ([src/sim/subscription.ts](../src/sim/subscription.ts)). It never borrows. If it can't be paid, she finishes the trip or ride she is on and then it switches off until there is money again.

## Money

Riders and other jobs pay ([src/sim/rides.ts](../src/sim/rides.ts), [src/sim/gigs.ts](../src/sim/gigs.ts)). Power, repairs, tows, fines, self-driving, upgrades, paint and new boats cost ([src/sim/stations.ts](../src/sim/stations.ts), [src/sim/upgrades.ts](../src/sim/upgrades.ts)).

- **Any dock** charges her, plugs a hole and pumps her out. It can't repair anything.
- **Marinas** do the repairs: slowly to 55% for nothing, or all of it for a price. There are three to seven on a map, picked in `pickMarinas` so that no dock is more than about 9 nautical miles from one. A new place gets its own the same way.
- **A tow** always ends at the nearest marina. It costs $45 plus $14 a nautical mile, quoted before you agree, and it can go on credit, so nobody is ever stranded.

`node tools/balance.ts 4 foghorn careful` plays four hours of rides and prints what came in and what went out. Try `reckless` and `hand` too, and other places.

## Normal speed

The boats do the speeds real boats do, and the maps are tens of kilometres across, so at a true pace a short ride takes ten minutes or more. As other open world games do, each second of play covers more than a second of sailing ([src/sim/pace.ts](../src/sim/pace.ts)): five on open water, three beside a dock, two on land. It depends only on where the boat is. In a room with other players it is four for everybody, everywhere. The buttons for speeding time up (2× and 4×) work on top of that.

- The simulation runs the same steps as ever, only more of them, so the self-driving, traffic, battery, fares and damage all keep their proportions. `sim.pace` is 1 in tests and practice. Speeds in knots, limits and tickets are the boat's own.
- `sim.swell` is the player's own time. The waves run on it, or they would race.
- By hand, `helmShare()` holds back the rudder so that she never turns faster than the eye can follow.
- Estimates on screen are in the player's time. Anything from the sim goes through `wait()` first.
- The picture widens and the camera comes down as she gathers speed (`widen()` in [src/render/real/real.ts](../src/render/real/real.ts)), except with reduced motion on.

## Speed limits and the patrol

Patrol Radar Mk I reduces detection range and helps you lose pursuit after breaking line of sight. With self-driving engaged, a nearby patrol can bring Hurry down to the local limit. Mk II also responds to nearby traffic and steers open stretches of a route away from patrol stations when there is room.

The limit is set by how close the shore is. By hand you can go as fast as you like, and each self-driving profile has its own idea of it ([paceLimit](../src/sim/autopilot.ts)): Sloth and Chill keep to it, Standard goes a touch over, and Hurry goes as fast as still lets her stop before whatever is nearest.

Twelve or more patrol boats go about their rounds ([src/sim/police.ts](../src/sim/police.ts)), more in a bigger place, one at each police station and the rest with a harbor to mind, where the limits are low. Nothing happens unless somebody notices: a patrol, another boat, or people near a harbour, each only so far off, less in the dark, and not through a hill. A little over the limit is mostly let go, a lot over is not, and near misses and knocks are what people report. Someone who is not a patrol calls it in, and the nearest patrol heads for where you were, which may be too late. You pay the ticket whoever was driving, and nobody bothers you again for ten minutes after one. Once you have stopped, or the boat is stopping for them, they stop chasing and simply hurry over. In Hurry, expect to meet them on about one trip in three near busy harbors; the other modes are rarely troubled.

When the police take control of the boat, the page shows their own sign instead of an alert ([src/ui/lockdown.ts](../src/ui/lockdown.ts), drawn in [src/render/lockmark.ts](../src/render/lockmark.ts)), and so do the displays at the helm. The lock is never saved. It lasts only while they are there (`Police.holding`), so a reload, a restart or anything else that sends them away always gives the controls back.

## Bridges, weather and things to steer round

Any place can have all three. Its map file may list `drawbridges`, a `climate`, and under `wild` how many swimmers, crab pots, races, jet skis, tows, dredgers and containers there are, or exactly where. The types are in [src/sim/world.ts](../src/sim/world.ts), [src/sim/weather.ts](../src/sim/weather.ts) and [src/sim/hazards.ts](../src/sim/hazards.ts), and everything has a sensible default.

A drawbridge that is down is as solid as a pier. Sound the horn (H) within about 650 m and it opens, unless it keeps a timetable. It never comes down on anyone. The self-driving calls ahead, waits short of it and goes through, and its route goes round if that is not much further.

Weather changes as you go. Wind pushes the hull, the sea builds and settles over a minute or two, and rain, fog and darkness cut what people, patrols and the cameras can see. The self-driving slows down when it cannot see far or the sea is rough. A crab pot fouls the propeller for 25 seconds. Hitting a swimmer or a jet skier ends the trip.

## Sound

Weather, water, towns, traffic, horns and most animals are [real recordings](../public/sounds/SOURCES.txt), all public domain or CC0. None is loaded with the page: each is fetched when first wanted, and the service worker keeps a copy. Thunder is fetched when a squall comes near. Plain noise stands in for rain, wind and towns until theirs arrive. Bells, cranes and a few animals are still made in code. `src/sim/earshot.ts` works out what is within hearing: buildings, roads, trees and shore from the map, then landmarks, buoys, bridges, animals and other boats, each with how near it is and on which side. `src/ui/soundscape.ts` turns that into sound, and `src/ui/sound.ts` has the boat's own motor, the chimes and the overall volume.

- Every sound belongs to one of six kinds (`GROUPS` in `sound.ts`), each with its own volume under the overall one. A new chime asks `open('boat')` whether to play and connects to `bus('boat')`, never straight to `out`. `test/sound.test.ts` checks every one. The settings page, `src/ui/soundpage.ts`, is shared by Controls, the title and the pause menu.
- Steady sounds are built when first needed and taken down after some seconds of silence. Weak machines play fewer single sounds at once.
- To add a recording, give it a line in `tools/sounds.mjs` and run that, then a count in `TAKES` in `src/ui/recordings.ts`. Only public domain or CC0. `test/recordings.test.ts` checks the size and the source.
- Loops are cut without a fade: the game mixes the end into the start, and plays each twice at once, one to each side, for width.
- Water made in code should be noise. Drops with a pitch of their own sound like a dripping tap or a boiling pot.
- Towns follow the clock, busiest at rush hour. Animals depend on the place, the hour, the greenery ashore, the wind and the rain.
- To add a landmark's sound, give it a reach in `REACH` and play it in `Soundscape.harbor()` or `animals()`.

## Damage, and how a trip can end

When a trip ends in disaster, the camera circles the boat. Some failures trigger a distress flare. The recovery screen offers a backup boat, a saved game or a return to the title. Giving up the boat over a debt ends the game: it leads to the title, where Continue opens the last save, or in a room to the character screen and a new dock. Deductibles vary by boat and repeated claims cost more.

Contact uses the real outline of each hull ([src/sim/contact.ts](../src/sim/contact.ts)): a pointed bow, full sides and the swim platform, against piers, walls, rocks, buoys and every other vessel. A hit shares out momentum by weight, so she slides along a wall, knocks a log aside and stops dead against a ship. Touches under 0.6 knots are what fenders are for.

Harder hits cost hull, motors and steering on the side they land ([src/sim/damage.ts](../src/sim/damage.ts)). A side that is stove in lets water aboard, and the pumps only keep up with a small hole. A trip ends when she sinks, runs out of charge, sticks hard aground, loses her motors, or hits a person or a whale. Then you can be towed to the nearest marina, or claim on the insurance and have her rebuilt at one. If she is stuck but the trip is not over, the Boat page can call a tow.

Self-driving will not leave without enough charge. Under way it slows down to save charge or to spare a damaged boat, and turns for the nearest dock if neither will do, or for a marina if it is damage that stops her. The Boat page in Controls shows her condition.

## The hunt

There is something hidden aboard. The Artifact page keeps the notes you find, and the Boat page has a lock. **Spoilers are in [src/sim/clues/](../src/sim/clues), so play it first.**

- `src/sim/hunt.ts` is the rules and what gets saved. `src/sim/clues.ts` lists the places that take part.
- To give a new place a clue, add `src/sim/clues/<place>.ts` and list it in `clues.ts` once players can go there. The code grows by three digits. Anything already found is kept, and a compartment that has been opened stays open.
- `src/ui/hunt.ts` and `src/ui/tablet.ts` are the pages and the tablet's screen; `src/render/real/artifact.ts` is the compartment in the dash.
