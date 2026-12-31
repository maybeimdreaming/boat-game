# AAA Graphics Upgrade Comparisons (`?look=next`)

**[Interactive Wipe Slider Gallery (Live)](https://boatgame.maybe.rip/compare/)** · **[Try `?look=next` Live](https://boatgame.maybe.rip/?look=next)**

Every pair below was captured directly from the running game on a hardware GPU (**NVIDIA GeForce RTX 3060 Ti**, Vulkan, `1280×720`) at identical camera coordinates, seeds, and simulation frames via [`tools/look/look.mjs`](../../tools/look/look.mjs) and [`tools/look/compare-shots.mjs`](../../tools/look/compare-shots.mjs).

### Hardware GPU Cost Summary (RTX 3060 Ti, Full Graphics)

| Scene | Before (Default) | After (`?look=next`) | Delta | Highlights |
| --- | ---: | ---: | ---: | --- |
| `open-sea` (Flamingo) | 7.5 ms | 7.9 ms | **+0.4 ms** | Wave chop, foam, tropical palette, sculpted gulls |
| `dusk-dock` (Foghorn) | 9.8 ms | 10.2 ms | **+0.4 ms** | Calm harbor water, sharp reflections, marina fleet |
| `flamingo-shore` (Flamingo) | 9.4 ms | 9.6 ms | **+0.2 ms** | Tropical aquamarine sandbars, sculpted gulls |
| `skyline` (Empire Harbor) | 11.0 ms | 11.3 ms | **+0.3 ms** | Estuary palette, harbor reflections, gulls, boats |
| `leaks-harbor` (Great Leaks) | 10.0 ms | 10.4 ms | **+0.4 ms** | Freshwater sapphire palette, calm harbor basin |
| `storm` (Foghorn) | 5.8 ms | 6.0 ms | **+0.2 ms** | Open-ocean chop, Pacific emerald scatter, gulls |

---

## 1. Coastal Surf, Swash & Wet Sand (`W-04a`, `W-04b`, `W-04e`)

Depth-contour breaking whitewater rollers, cellular foam trails, frothy swash sheets, and mirror-gloss wet sand joined seamlessly to clear Pacific shallows on Foghorn Bay.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Coastal Surf Before](../../public/compare/shots/beach-surf-before.jpg) | ![Coastal Surf After](../../public/compare/shots/beach-surf-after.jpg) |

---

## 2. Coastal Harbor Seals & Mirror-Gloss Wet Sand (`N-05`, `W-04b`, `W-04c`)

Basking harbor seals oriented along the shoreline beside a dynamic curling shore foam line, darkened mirror-gloss wet sand, and sharp pier reflections.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Seals and Wet Sand Before](../../public/compare/shots/seals-gulls-before.jpg) | ![Seals and Wet Sand After](../../public/compare/shots/seals-gulls-after.jpg) |

---

## 3. Countershaded Glossy Dolphins (`N-05`, `W-04e`)

Sculpted bottlenose melon and narrow rostrum, solid 3D falcate dorsal fin, swept pectorals and crescent flukes, pelagic countershading, and wet specular sheen.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Dolphin Leap Before](../../public/compare/shots/dolphin-leap-before.jpg) | ![Dolphin Leap After](../../public/compare/shots/dolphin-leap-after.jpg) |

---

## 4. Rain on Water — Rings, Splash Crowns & Satin Sheen (`W-04d`, `W-04e`)

Three-layer expanding raindrop rings in `Ripples`, close-range impact crown pinpoints, GPU water-surface micro-splashes, and storm-dulled water sheen.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Rain on Water Before](../../public/compare/shots/rain-water-before.jpg) | ![Rain on Water After](../../public/compare/shots/rain-water-after.jpg) |

---

## 5. Sheltered Harbor Water & Dusk Reflections (`W-04c`, `W-04e`, `B-02e`)

Shelter-damped marina basin with calmer ripples, deeper tone, and sharper reflections of the marina canopy, yellow/black pilings, dock lights, and moored boats.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Dusk Dock Before](../../public/compare/shots/dusk-dock-before.jpg) | ![Dusk Dock After](../../public/compare/shots/dusk-dock-after.jpg) |

---

## 6. Freshwater Sapphire Basin — The Great Leaks (`W-04e`, `W-04c`, `N-05`)

Distinct inland freshwater sapphire-turquoise optical clarity with glassy marina basin reflections and sculpted gulls banking overhead.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Great Leaks Harbor Before](../../public/compare/shots/leaks-harbor-before.jpg) | ![Great Leaks Harbor After](../../public/compare/shots/leaks-harbor-after.jpg) |

---

## 7. North Atlantic Estuary & Skyline — Empire Harbor (`W-04e`, `W-04c`, `N-05`, `B-02e`)

Olive-teal estuary shallows into deep steel-blue channels, crisp cloud and pier reflections, sculpted gulls, and high-detail marina boats.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Empire Harbor Skyline Before](../../public/compare/shots/skyline-before.jpg) | ![Empire Harbor Skyline After](../../public/compare/shots/skyline-after.jpg) |

---

## 8. Tropical Aquamarine Sandbars — Flamingo Coast (`W-04e`, `N-05`)

High-clarity tropical optical palette showing sunlit sandbars and caustics down to 14.5 m alongside sculpted Herring Gulls in flight.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Flamingo Shore Before](../../public/compare/shots/flamingo-shore-before.jpg) | ![Flamingo Shore After](../../public/compare/shots/flamingo-shore-after.jpg) |

---

## 9. Open-Sea Chop, Foam & Sculpted Gulls (`W-01`–`W-03`, `W-04e`, `N-05`)

Multi-scale wave crests, subsurface turquoise scatter, fuller wake wash, and sculpted cambered-wing gulls replacing flat 4-triangle silhouettes.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Open Sea Before](../../public/compare/shots/open-sea-before.jpg) | ![Open Sea After](../../public/compare/shots/open-sea-after.jpg) |

---

## 10. Breezy Pacific Swell & Emerald Scatter (`W-01`–`W-03`, `W-04e`, `N-05`)

Sharper open-ocean swell crests, emerald subsurface scatter, whitecap foam trails, and sculpted coastal gulls.

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Storm Sea Before](../../public/compare/shots/storm-before.jpg) | ![Storm Sea After](../../public/compare/shots/storm-after.jpg) |
