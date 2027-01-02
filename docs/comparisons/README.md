# AAA Graphics Upgrade Comparisons (`?look=next`)

**[Interactive Wipe Slider Gallery (Live)](https://boatgame.maybe.rip/compare/)** · **[Try `?look=next` Live](https://boatgame.maybe.rip/?look=next)**

> **These pictures need taking again on the test PC.** They were made before F-01d (shadows were navy everywhere) and G-05c (edges and lettering), and some, `leaks-harbor` and `dusk-dock` among them, before an earlier fix to the smoothing as well. The timings were measured before both too.

Every pair below was captured directly from the running game on a hardware GPU (**NVIDIA GeForce RTX 3060 Ti**, Vulkan, `1280×720`) at identical camera coordinates, seeds, and simulation frames via [`tools/look/look.mjs`](../../tools/look/look.mjs) and [`tools/look/compare-shots.mjs`](../../tools/look/compare-shots.mjs).

### Hardware GPU Performance Summary (RTX 3060 Ti, Full Graphics)

| Scene | Frame Time (`?look=next`) | Triangles | Highlights |
| --- | ---: | ---: | --- |
| `forest` (Foghorn) | **9.5 ms** | 3.86M | Backlit Pacific redwoods, volumetric golden morning sun shafts (`N-03b`), mossy nurse logs, sword ferns, organic forest floor |
| `at-speed` (Flamingo) | **8.1 ms** | 795k | Remodeled Skipjack 30, volumetric clouds, tropical chop, `G-05c` craft-tracked TAA, gull |
| `night-street` (Empire Harbor) | **11.2 ms** | 2.11M | Dark architectural towers with warm/cool lit windows (`C-07`), wrought-iron fences & street courts (`C-08`), PBR night asphalt, sharp `G-05c` TAA |
| `flamingo-street` (Flamingo) | **9.5 ms** | 2.27M | Mown striped lawns & short blades (`C-08`), leafy hedges, utility poles & sagging wires (`C-07`), Art Deco trims, empty-lot pools, PBR asphalt |
| `open-sea` (Flamingo) | **8.3 ms** | 826k | Wave chop, foam, tropical palette, sculpted gulls |
| `storm` (Foghorn) | **6.8 ms** | 909k | Open-ocean chop, Pacific emerald scatter, gulls |
| `flamingo-shore` (Flamingo) | **9.3 ms** | 1.53M | Tropical aquamarine sandbars, mangroves, sculpted gulls |
| `dusk-dock` (Foghorn) | **10.0 ms** | 2.30M | Calm harbor water, sharp `G-05c` TAA reflections & signage, photo-dressed marina & fleet |
| `leaks-harbor` (Great Leaks) | **10.5 ms** | 2.24M | Freshwater sapphire palette, razor-sharp marina signage (`G-05c`), physically shaded harbor water |
| `skyline` (Empire Harbor) | **11.5 ms** | 2.34M | Estuary palette, TAA-stabilized skyline & harbor reflections, gulls, shadow-preserving `F-01d` grade |

---

## Part 1 — Full AAA Showpieces (`?look=old` → `?look=next`)

### 1. Misty Pacific Redwood Forest (`N-01`–`N-03b`, `N-04e`, `G-05a/b`, `F-01a`)

| Original (`?look=old`) | AAA (`?look=next`) |
| :---: | :---: |
| ![Forest Old](../../public/compare/shots/forest-before.jpg) | ![Forest AAA](../../public/compare/shots/forest-after.jpg) |

### 2. Skipjack 30 at 25 Knots (`B-01`, `W-01`–`W-04e`, `G-05a/b`, `N-05`, `F-01b`)

| Original (`?look=old`) | AAA (`?look=next`) |
| :---: | :---: |
| ![At Speed Old](../../public/compare/shots/at-speed-before.jpg) | ![At Speed AAA](../../public/compare/shots/at-speed-after.jpg) |

### 3. Empire Harbor Night Street (`C-04a`, `C-05b`, `N-04e`, `G-05a/b`, `F-01b`)

| Original (`?look=old`) | AAA (`?look=next`) |
| :---: | :---: |
| ![Night Street Old](../../public/compare/shots/night-street-before.jpg) | ![Night Street AAA](../../public/compare/shots/night-street-after.jpg) |

### 4. Flamingo Coast Sunlit Avenue (`C-04b`, `C-05b`, `N-04d/e`, `G-05a/b`, `F-01b`)

| Original (`?look=old`) | AAA (`?look=next`) |
| :---: | :---: |
| ![Flamingo Street Old](../../public/compare/shots/flamingo-street-before.jpg) | ![Flamingo Street AAA](../../public/compare/shots/flamingo-street-after.jpg) |

---

## Part 2 — Water, Shores, Wildlife & Filmic Polish (`Default` → `?look=next`)

### 5. Coastal Surf, Driftwood & Dune Grass (`W-04a`, `W-04b`, `N-04c`, `F-01a`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Coastal Surf Before](../../public/compare/shots/beach-surf-before.jpg) | ![Coastal Surf After](../../public/compare/shots/beach-surf-after.jpg) |

### 6. Dappled Harbor Seals, Wet Sand & Textured Landmarks (`N-05`, `W-04b`, `C-04f`, `F-01a`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Seals and Wet Sand Before](../../public/compare/shots/seals-gulls-before.jpg) | ![Seals and Wet Sand After](../../public/compare/shots/seals-gulls-after.jpg) |

### 7. Arched Countershaded Dolphins & Feathered Spray (`N-05`, `W-04e`, `F-01a`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Dolphin Leap Before](../../public/compare/shots/dolphin-leap-before.jpg) | ![Dolphin Leap After](../../public/compare/shots/dolphin-leap-after.jpg) |

### 8. Chaotic Raindrop Pockmarks & Storm Satin Sheen (`W-04d`, `W-04e`, `F-01a`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Rain on Water Before](../../public/compare/shots/rain-water-before.jpg) | ![Rain on Water After](../../public/compare/shots/rain-water-after.jpg) |

### 9. Sheltered Harbor Water & Dusk Reflections (`W-04c`, `W-04e`, `B-02e`, `F-01a`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Dusk Dock Before](../../public/compare/shots/dusk-dock-before.jpg) | ![Dusk Dock After](../../public/compare/shots/dusk-dock-after.jpg) |

### 10. Freshwater Sapphire Basin — The Great Leaks (`W-04e`, `W-04c`, `N-05`, `F-01a`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Great Leaks Harbor Before](../../public/compare/shots/leaks-harbor-before.jpg) | ![Great Leaks Harbor After](../../public/compare/shots/leaks-harbor-after.jpg) |

### 11. North Atlantic Estuary & Skyline — Empire Harbor (`W-04e`, `W-04c`, `N-05`, `F-01b`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Empire Harbor Skyline Before](../../public/compare/shots/skyline-before.jpg) | ![Empire Harbor Skyline After](../../public/compare/shots/skyline-after.jpg) |

### 12. Tropical Aquamarine Sandbars — Flamingo Coast (`W-04e`, `N-05`, `F-01b`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Flamingo Shore Before](../../public/compare/shots/flamingo-shore-before.jpg) | ![Flamingo Shore After](../../public/compare/shots/flamingo-shore-after.jpg) |

### 13. Open-Sea Chop, Foam & Sculpted Gulls (`W-01`–`W-03`, `W-04e`, `N-05`, `F-01b`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Open Sea Before](../../public/compare/shots/open-sea-before.jpg) | ![Open Sea After](../../public/compare/shots/open-sea-after.jpg) |

### 14. Breezy Pacific Swell & Emerald Scatter (`W-01`–`W-03`, `W-04e`, `N-05`, `F-01a`)

| Before (Default) | After (`?look=next`) |
| :---: | :---: |
| ![Storm Sea Before](../../public/compare/shots/storm-before.jpg) | ![Storm Sea After](../../public/compare/shots/storm-after.jpg) |
