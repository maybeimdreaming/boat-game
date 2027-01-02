# Sock Boy's Boat Adventure

![Sock Boy at the helm of his boat at sunset](public/title/wide.webp)

A boat game that runs in your browser. You are Sock Boy: broke, with a sock for a head and an electric boat that drives herself for a daily fee. Ferry passengers, pay the bills, and take the helm whenever you like.

**[Play it at boatgame.maybe.rip](https://boatgame.maybe.rip/)**, on a computer or a phone. There is nothing to install, though it can be installed as an app and then works offline in the places you have visited.

## What you do

- **Go somewhere.** Pick a dock or an anchorage. The boat casts off, plans a route, keeps clear of traffic and ties up at the other end. Or do it all by hand, with the keyboard, a controller or touch.
- **Work.** Schlooper is the ride app: shared rides, VIPs, parcels, sightseeing cruises and tows, with fares, tips and reviews.
- **Spend.** Charging, repairs, fines and self-driving cost game money. Marinas sell ten upgrades, paint and three more boats.
- **Stay out of trouble.** There are drawbridges, ferries, whales, fog, squalls, speed limits and a harbor patrol. Damage is real, and a trip can end badly.
- **Look around.** Day turns to night, the weather moves, and something is hidden aboard your boat.

The driving view has your speed, battery and money, a small live picture of what the self-driving sees (or the map), and the controls you reach for under way. **Menu** flies the camera to the display at the helm, with a 360 view from the boat's own cameras, a live map beside it, and everything else.

## The places

All four are made up and drawn in code. No real charts, map data or aerial photos are used.

| Place | What it is like | Map size | Docks | Anchorages |
| --- | --- | --- | --- | --- |
| Foghorn Bay | Hills, fog and big bridges around a wide bay | 28 by 26 km | 16 | 9 |
| Flamingo Coast | Warm shallows, sandbars, a reef and 26 drawbridges | 36 by 49 km | 22 | 14 |
| The Great Leaks | Five joined lakes, island trails and ore boats | 51 by 50 km | 31 | 21 |
| Empire Harbor | Twin rivers, skyscrapers and a busy ship channel | 28 by 28 km | 15 | 7 |

## The boats

| Boat | Seats | Top speed | Price in the game |
| --- | --- | --- | --- |
| Skipjack 30 | 4 | 32 kn | Yours from the start |
| Solstice 41 | 6 | 27 kn | $950 |
| Ironclad 38 | 4 | 19 kn | $1,550 |
| Twinfin 44 | 8 | 23 kn | $2,400 |

## Controls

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

On a PlayStation 5 controller the triggers push back with the load on the motors, and knocks are felt on the side they came from ([src/ui/feel.ts](src/ui/feel.ts), [src/ui/dualsense.ts](src/ui/dualsense.ts)). That goes through WebHID, so the triggers need Chrome or Edge on a computer and an `https` address (or `localhost`), and the player picks the controller once from Controls → Controller. On Linux the system has to let the browser reach the controller: the `steam-devices` package, or a udev rule for `hidraw` devices `054c:0ce6` and `054c:0df2` with `TAG+="uaccess"`. On Windows and Mac it works by cable only. A proxy that adds a `Permissions-Policy` header has to leave `hid` allowed for the site itself. Without it, as in Safari on a Mac, the knocks go through the browser's own vibration ([src/ui/shaker.ts](src/ui/shaker.ts)). Firefox and phones have none for a controller yet; buttons, sticks and triggers work in all of them.

Drag the view to look around; scroll or pinch to zoom. On a phone, a stick and thruster buttons appear when you have the helm.

Tap the water, in the view or on the map, to send the boat there. Near a harbour, white arrows mark open berths: tap one to dock there instead.

The driving view keeps what a trip needs, and a small live picture of what the self-driving sees ([src/ui/see.ts](src/ui/see.ts), [src/ui/driving.css](src/ui/driving.css)). **Menu** flies the camera to the display at the helm ([src/ui/screen.ts](src/ui/screen.ts), [src/render/dive.ts](src/render/dive.ts)), where everything else is around a 360 view of the boat (`survey()` in [src/render/real/real.ts](src/render/real/real.ts)). Opening it pauses while you steer by hand, not while she drives herself.

The boat button on the bottom bar there opens Controls: speed profile, top speed, learning, view, camera, length of the day, sound, trips and shortcuts. The clock runs with the game, so the light changes as you travel. Tap the dots on the left-hand card for trip and energy figures.

## Run it yourself

You need [Node.js](https://nodejs.org/) 22.18 or newer, because the tests and tools run TypeScript directly.

    npm install
    npm run dev        # play it locally
    npm test           # self-driving trips and rule checks, with no graphics
    npm run build      # a static site in dist/ that can be hosted anywhere

Solo play runs from the static site. Saves stay in the browser. Installing it as an app and playing offline need HTTPS or localhost.

## Sail together

After building, run `npm run multiplayer` and open [a new room](http://127.0.0.1:8080/crew). Choose a username, then use **Controls → Trips → Copy invite link**. Give everyone the same invite. Opening `/crew` again makes a different room.

Up to eight people can sail together. Find each other by name on the chart and by flag color on the water. Tap **Chat** next to the little map or open **Room chat** in Trips. The boat keeps moving while you type.

For another computer or phone, see [hosting a multiplayer session](docs/MULTIPLAYER.md). The optional Node server hosts both the game and the room. A static site alone runs solo play.

Handy when testing: `?seed=3&from=Pepperwood&to=Argyle%20Pier&go&view=real&hour=18.4&cam=chase`

## How it is made

TypeScript, [three.js](https://threejs.org/) and [Vite](https://vite.dev/). Boats, people, cities and sea are built in code rather than from downloaded models.

| Folder | What is in it |
| --- | --- |
| `src/sim/` | The whole simulation, with no graphics: hulls, sea, weather, traffic, self-driving, rides and money |
| `src/render/` | The 3D views, at three graphics levels from old laptops to proper graphics cards |
| `src/ui/` | Menus, map, the boat's screen, sound and controllers |
| `public/data/` | The finished maps, made by the tools |
| `tools/` | Map drawing, self-driving practice, balance checks and the title film |
| `test/` | Whole trips and rule checks, which fail on any bump or grounding |

- [How it works](docs/HOW-IT-WORKS.md): the code, graphics levels, money, patrols, damage and saves
- [Self-driving](docs/SELF-DRIVING.md): how the boat learns to drive, and how a new driver is checked
- [Graphics plan](docs/GRAPHICS-PLAN.md): the next big step for how the game looks
- [Places](docs/PLACES.md): the maps, and how to draw a new one
- [Roadmap](ROADMAP.md): what is done and what may come next
- [Team board](AGENTS.md): who is working on what

Mostly built by AI agents (Claude, Codex and Gemini), directed by one person. Licenses for the font and libraries are in [licenses.txt](public/licenses.txt).
