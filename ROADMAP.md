# Next ups

Ideas for the game, not started unless marked. The order is a suggestion: each batch builds on the one before it.

## 1. Charging, money and passengers

- [x] **Refuelling stations at docking areas.** The boat is electric, so these are charging stations.
- [x] **In-game economy.** Refuelling costs money, and damage can be repaired at the stations for a fee. Ride-shares pay more depending on passenger count, distance and so on.
- [x] **Passenger pick-ups and drop-offs.** Schlooper, the ride app on the boat's screen, always on, with higher quality character models. Most trips are shared: a few people and groups, each going to a dock of their own and paying when they get off, and new people can take the empty seats at stops along the way or ask from docks nearby while she is out. The first few trips are short hops; longer ones come later. Fares go by distance, party size, how far away they are and how busy it is, and a smooth trip earns a tip. Works with self-driving or by hand.
- [x] **Boat police.** They come after you for going over the speed limit, and it can be a fail state if they catch up to you.

- [x] **"Go into debt?"** A bill you cannot cover asks before it takes you below zero. No ends the game; yes adds a growing fee to every later bill in the red, and prices, fines and knocks creep up with it. In debt the dock gives its slow free charge, and only charges fast on credit if you ask.

- [x] **Tie up and anchor by hand,** with a button or T, so charging does not need self-driving.
- [x] **Trips are saved.** A reload carries on from the same spot, with the same damage, charge, bills and tickets.
- [x] **Self-driving subscription.** $35 for each game day, about what one passenger or small group pays, after three free ones, in game money only and never on credit. If it cannot be paid she finishes the trip or the ride she is on, then self-driving switches off until it can be; steering, tying up and the free slow charge always work.
- [x] **Police who are really out there.** Patrols, other boats and people on shore notice speeding (rarely), a lot of speeding (more often) and dangerous driving, by how near they are and what they can see. Bystanders call it in, the nearest patrols answer, and a stop can fail. Twelve or more patrols each mind a harbor, so Hurry is a gamble. The player always pays the ticket, even when the boat was driving.

## 2. The way in

- [x] **Title screen:** "Sock Boy's Boat Adventure".
- [x] **Story intro** after "Set sail", and from Story on the title screen: Sock Boy is broke, owns a very good boat that bills by the day, drives for Schlooper, and hopes to find the lost artifact. Each page has its own camera angle ([src/ui/story.ts](src/ui/story.ts)); prices come from the game's own numbers.
- [x] **The Artifact.** A small tablet, hidden on Sock Boy's own boat the whole time. Each place has a trail of notes and a riddle, each riddle is worth three digits, and the whole code opens a compartment from the Boat page. Foghorn Bay, Flamingo Coast and The Great Leaks have their clues; the others add theirs when they open.
- [x] **Title screen film.** A film of Sock Boy, the boats and the four places plays behind Continue, New Game and Load Game. A new career starts in the `Skipjack 30`, and the other three boats are bought at a marina.
- [x] **Player character creation** (simple). The default option for the character's head is a sock.

- [x] **Career saves.** Three slots and portable `SOCK1:` transfers preserve vessel registrations, incident counts, radar upgrades and gig progress.
- [x] **Game over.** An orbiting camera and distress effects lead into recovery options, with vessel-specific deductibles and repeat claim costs.

## 3. Looks

- [ ] **Graphics overhaul. Top priority, planned, not started.** Water, light, city, nature and boats to a big studio's standard, in four stages: [docs/GRAPHICS-PLAN.md](docs/GRAPHICS-PLAN.md).
- [x] **The boat's own screen.** Menu flies the camera to the display at the helm, where everything but the essentials now lives, around a 360 view from the boat's cameras.
- [x] **GFX-03.** Animated helm throttles, sweeping lighthouse beams, dolphin pods and towline hooks.
- [x] **GFX-04.** The salvage tow and parcel cargo: the disabled boat lists, the skipper waves, the line meets the bow in both views, and crates show on deck until delivery.
- [x] **Mooring.** Verlet ropes drape over dock edges, clear pilings and retract as the boat casts off.

- [x] **Better docking and anchoring visuals:** proper ties to a dock, an actual anchor, and so on.
- [x] **Improved simple view** with more "v14" visualizations: GPU wave-displaced trajectory ribbon (solid near + dashed far), instanced tracking brackets, velocity chevrons, berth alignment & spot arrows, LiDAR point cloud, 7-camera perception fan, destination beacon, 3D turn chevron, and floating vessel tags.
- [x] **Proper day/night cycle.** A day lasts 24 minutes unless you change it.

## 4. Places

At least four big places, each based on a real one but not a copy: far more detail, drawbridges, more to avoid, and weather that pushes the boat around. Four are playable. The maps are drawn from scratch with no outside map data. They may join up into one huge world later, so nothing should assume a place stands alone.

- [x] **Drawbridges.** Any place can have them (`drawbridges` in its map file). They open to the horn or keep a timetable, stay up for whoever is underneath, and the self-driving calls ahead, waits and goes through. Foghorn Bay has seven and Flamingo Coast 26.
- [x] **Weather that changes on the way.** Fair, breezy, grey, rain and fog come and go, and squalls and fog banks drift across the map. It pushes the hull, builds the sea, and cuts how far people and the cameras can see, so the self-driving slows to suit. A place can set its own habits (`climate` in its map file). Pick one under Display, or let it change.
- [x] **More to steer round.** Swimmers off the beaches, strings of crab pots that foul the propeller, a dinghy race, jet skis, a tug with a barge on a long line, a dredger and lost containers. The cameras have to spot them like anything else. A place says how many, or exactly where (`wild` in its map file).
- [x] **Flamingo Coast.** The first one, based on Miami's coast and drawn from scratch, 36 by 49 km: a beach city, a second town with streets of water, a river up to a lake in the sawgrass, a shallow bay full of sandbars, five long keys, mangrove islets, a reef and an island far out on its own bank. 22 harbours, 14 anchorages, 26 drawbridges and six police stations.
- [x] **Foghorn Bay.** Where a new game starts, and the bay that took the place of the old map. Drawn from scratch, 28 by 26 km: a hilly city with its piers, a great bridge over the gap to the sea with fog behind it, a second one across the middle, working docks and a carnival pier on the far shore, wooded headlands with small harbours, islands, salt ponds and a river up to the vineyards. 16 harbours, 9 anchorages, seven drawbridges and six police stations.
- [x] **The Great Leaks.** Five connected inland lakes on a 51.2 by 49.92 km map. Freighters haul ore through the straits, car ferries cross the dune coast, and the island chain in the northeast shelters small anchorages. 31 harbors, 21 anchorages, seven drawbridges and two high bridges.
- [x] **New York's harbors (Empire Harbor).** Twin rivers framing a skyscraper island with Central Park, three grand bridges, a northern canal with working drawbridges, a container port, a monument island, a boardwalk pier, and a wide ocean bay past the Narrows. 15 harbors, 7 anchorages, 4 drawbridges, 3 great bridges, and 6 police stations.
- [x] **The sketchy passenger.** Exclusive to Flamingo Coast (`id === 'flamingo'`): somebody who now and then asks Schlooper for a ride from a dock near a police station. How it goes is in `src/sim/deckster.ts`, which is all spoilers.
- [x] **Riders text you.** What riders say, their reviews and their tips come as text boxes by the Schlooper button. The driving display keeps to sailing news, and says it once.
- [x] **More easter eggs like it.** Every location has its own signature guest (Foghorn Bay: *The Fog Listener*; Flamingo Coast: *Sketchy Passenger*; The Great Leaks: *The Bridge Collector*; Empire Harbor: *Late-Night Pizza Courier*), plus ambient horn call-and-response and regional/boat-aware chatter.

## 5. Self-driving

- [x] **AI-03.** All four hulls line up between covered marina posts. Controlled departures and returns cover Empire Harbor and Foghorn Bay, with Twinfin checks on Flamingo Coast and The Great Leaks.
- [x] **Patrol Radar and Stealth.** Both tiers affect sight range and escape time. Mk II also steers clear of stations on open stretches and slows near other boats.

- [x] **Cameras.** Fitted where you can see them on the boat. Other vessels exist for the self-driving only while a camera can make them out: what is behind land or a ship, too far off, or unlit at night, she does not know about.
- [x] **Cameras that take pictures.** Each of the seven takes a small picture four times a second, and other vessels are found in the pixels: where a hull meets the water gives how far off it is, and following it gives its course and speed. The Cameras page shows the pictures with a box round what she has found. Anyone can look at them. She steers by them on a computer; on a phone, where it costs more, that is a switch and starts off.
- [x] **Cameras, further.** Camera pictures now render nearby piers, sea walls, bridge pylons, and shut drawbridges, extract per-column visual shore/pier clearance (`Eyes.shoreDist`, `Eyes.shoreAhead`), and distinguish more vessel types (`sailboat`, `powerboat`, `jetski`, `kayak`, `swimmer`, `patrol`, `barge`, `log`, `container`, `whale`, `mark`) by silhouette and motion.
- [x] **Speed limits as people treat them.** The slower profiles mostly keep to the limit, Standard goes a little over, and Hurry goes as fast as it safely can where it is.
- [x] **More intense model learning,** trained the way FSD is trained (v3 residual scoring, disengagement clips, shadow mode, multi-map/multi-boat/weather fleet rotation, hard-case replay, and resumable endurance training).
- [x] **Eyes that check the chart:** the cameras no longer take piers and shoreline for boats, so she brakes far less when she steers by them, and road tests cover every place, boat, weather and light.
- [x] **Fisheye cameras and blind spot views.** Nine cameras, four of them fisheyes that see right down to the water beside her, and a side camera that comes up in the corner while she moves over or comes alongside.

## 6. Marinas, Upgrades & Progression (Approved Complete-Game Expansion)

- [x] **Full-service Marinas & Boatyards.** 3–7 marinas per map (distinct from local piers and remote anchorages) with 2× supercharging, the only repairs on the map, tows that end there for a fee by distance, upgrade shop, boatyard cosmetics, and boat brokerage.
- [x] **Tiered Boat Upgrades.** Persistent upgrades with real physics and economy effects: Battery Pack Mk I–III, Solar Canopy & Hydro-Regen, Reinforced Hull & Bilge Pumps, Motors & Side Thrusters, Prop Guard / Line Cutter, Active Gyro Stabilizer, Cabin Lounge & Audio, VHF Auto-Horn & Patrol AIS, and an **FSD Lifetime License** buyout.
- [x] **Boatyard Cosmetics & Career Fleet.** Switch owned hulls while docked between jobs. Custom 3D transom boat name & hailing port, hull gelcoat & accent paint, stern ensign/flag picker, and Career Fleet purchasing (start in Skipjack 30, buy Solstice 41 / Ironclad 38 / Twinfin 44 at covered Full-Service Marinas; free-play mode keeps all boats open).
- [x] **Four Maritime Gig Types.** Beyond the usual Schlooper lifts (now with VIP charters & harbor surge hotspots): **Harbor Express / Parcel Runs** (fast island deliveries), **Scenic & Sunset Anchoring Cruises** (giving anchorages a real economic role), and **VHF Tow & Salvage Calls** (rough-weather rescues for Ironclad 38).
- [x] **Location-Exclusive Easter Eggs & Artifact Payoff.** Sketchy Passenger (Deckster Moorgan) exclusive to Flamingo Coast, plus signature location-exclusive guests for Foghorn Bay, The Great Leaks, and New York's Harbors; world horn call-and-response; progressive clue milestones and a grand 4/4 Artifact climax payoff.
- [x] **Captain's Log, Ranks, Photo Mode & Cross-Device Save Transfer.** Harbor discovery passport (`X/N` docks & anchorages per place with `+$25` first-visit bonuses), 6 Captain License ranks, clean manual docking bonus (`+$15`), HUD-free Photo Mode with PNG download, and copyable `SOCK1:` save transfer between phone and desktop.

## 7. Shared sailing and future work

- [x] **Multiplayer sessions.** [Self-hosted rooms](docs/MULTIPLAYER.md) for up to eight skippers, with usernames, live positions, chart labels, room chat and one shared world: weather, traffic, drawbridges, sea and time of day.
- [ ] **Shared simulation.** Coordinate traffic, weather, clock and collision handling between players.
- [ ] **Unified Superworld.** Every place joined into one big world, so you can sail from one to the next.
