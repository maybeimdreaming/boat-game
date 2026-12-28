# Road connections across the five maps

![Two Flamingo roads crossing between existing buildings, with new links in green](road-links.svg)

The diagram uses the shipped street and building coordinates. Each green street joins two existing roads with a pair of T junctions. The nearest endpoints would have sent the road through houses. The new routes are 90 m and 84 m long. Across their width they stay above water, with measured longitudinal grades under 1.3%.

## Network after repairs

| Map | Drivable lines | Connected networks | Local streets with no path to a main road | Local streets exceeding 20% grade |
|---|---:|---:|---:|---:|
| Foghorn | 4,474 | 13 | 322 | 553 |
| Flamingo | 11,495 | 12 | 148 | 4 |
| Great Leaks | 1,767 | 4 | 11 | 65 |
| Empire Harbor | 5,973 | 3 | 17 | 268 |
| Test Cove | 3 | 1 | 0 | 0 |

Run `node tools/road-audit.mjs` from the repository root for all places. Add `--json` to get coordinates, grade measurements and candidate gaps. A place ID limits the scan to that map.

The audit uses the driving planner's undirected network. It excludes walking paths and treats opening bridges as passable when lowered. Each line is a street or a main road record. One network can cover an entire island. A local street can be connected to other local streets without ever reaching a main road. The audit samples terrain along local streets at intervals of at most 2 m. The 20% threshold flags steep sections for review.

## Changes and remaining work

- Test Cove had two approaches with no junction IDs. The 46 m drawbridge now joins them through its actual gate. Its deck matches both approaches.
- Flamingo went from 14 networks to 12. Three existing streets gained main-road access, including a previously isolated 543 m street.
- The decoder skips adjacent points collapsed by map rounding. This removed six zero-length segments in Foghorn and Flamingo.
- The driving graph and rendered junctions check the height at both ends of a street approach. When a gate or elevated deck is in the way, the town renderer can consider another valid road.
- In the four playable maps, all 1,830 traffic lanes and 2,351 turn paths were checked for continuity. In a 180-second simulation, lane-distance overruns dropped from 217 samples to zero after preserving travel through turns. A stress check with 160 cars still saw waits of up to 125 seconds at Flamingo junction 246.
- 498 local streets still have no main-road path. The remaining short Flamingo candidate crosses buildings, the Great Leaks candidate crosses a steep drop, and the nearby Empire Harbor roads are on different levels. Longer routes and island access need individual design review. Foghorn is the largest remaining cluster of steep and disconnected streets.
