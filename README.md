# boat-game

A boat that drives itself across the real San Francisco Bay. Pick a destination; it casts off, plans a route, avoids traffic, and docks or anchors on its own. Take the helm whenever you like.

**Not for navigation.** This is a game.

## Run it

    npm install
    npm run dev

`npm run build` makes a static site in `dist/` that can be hosted anywhere. Served over HTTPS (or localhost), it installs as an app from the browser and then works offline.

| Key | Action |
| --- | --- |
| Space or F | Start self-driving, or take over |
| W A S D or arrows | Throttle and rudder (this also takes over) |
| Q, E | Side thrusters |
| M | Map |
| P, comma, period | Pause, slow time down, speed time up |

Drag the view to look around; scroll or pinch to zoom. On a phone, a stick and thruster buttons appear when you have the helm.

Handy when testing: `?seed=3&from=Sausalito&to=Pier%2039&go`

## How it works

- `src/sim/` is the whole simulation: no DOM, fixed 30 Hz step, repeatable for a given seed.
  - `world.ts`: depth grid, structures, clearance map, tidal current
  - `physics.ts`: hull drag, thrust, wind, current and wave response
  - `planner.ts`: long-range route (A*), run in a web worker in the browser
  - `autopilot.ts`: local planning around traffic, path following, docking, anchoring, emergency braking
  - `berths.ts`: finds places to dock or anchor from the charted piers and depths
- `src/render/` is the three.js view, `src/ui/` the map and sounds, `src/main.ts` the interface.
- `test/` runs self-driving trips with no graphics and fails on any contact or grounding. `npm test` for the normal set, `SOAK=4 npm test` for many more conditions.

## Map data

Everything on the map is built from public NOAA data by two scripts, and the results are committed in `public/data/`:

    npm run map:fetch   # raw data into data-raw/ (not committed)
    npm run map:bake    # public/data/sfbay.json and sfbay.bin

- Depth and terrain: NOAA NCEI coastal elevation models, sampled at 10 m
- Shoreline, piers, bridge piers, buoys, rocks, wrecks, anchorages: NOAA electronic navigational charts (ENC Direct to GIS)

Made up rather than measured: other vessels, wind and waves. Tidal current is computed by flowing water over the real seafloor and scaling it to a typical strong tide, so its shape is plausible but it is not a tide prediction. Bridge towers stand on charted footprints; their shapes are simplified.
