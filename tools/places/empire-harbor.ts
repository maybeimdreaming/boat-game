// Empire Harbor: twin rivers framing a skyscraper island, three great bridges, a northern canal with working drawbridges,
// a container port, a monument island, a boardwalk pier, and a wide ocean bay past the Narrows.
// Drawn from scratch for the game. It borrows the feel of New York's harbors, not their outline, and all names are fictional.
import type { PlaceDef } from '../kit/place.ts';
import type { Label, Place } from '../../src/sim/world.ts';
import { Builder } from '../kit/build.ts';
import type { Kind, RGB } from '../kit/build.ts';
import { Canvas, along, clamp, curve, inside, island, noise, rect, rng, smooth } from '../kit/shape.ts';
import type { Pt } from '../kit/shape.ts';
import { patches, settle } from '../kit/town.ts';
import type { Look } from '../kit/town.ts';

const P = (...v: number[]): Pt[] => Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i], v[2 * i + 1]]);

// ---- main landmasses (28.16 x 28.16 km canvas: [-14080, +14080]) ----
/** Central skyscraper island between West River and East Reach. */
const MIDTOWN = curve(P(
  500, 950, 1250, 820, 1950, 1280, 2220, 2200, 2320, 3500, 2350, 5000, 2320, 6800, 2380, 8400, 2200, 9650,
  1650, 10250, 950, 10300, 320, 9750, 140, 8200, 120, 6500, 160, 4600, 180, 2800, 240, 1550,
), true, 35);

/** Western mainland: Palisades cliffs up north, waterfront towns, and the Ironworks container port. */
const WEST = curve(P(
  -14500, 14500, -1650, 14500, -1550, 11800, -1720, 9800, -1820, 7400, -1750, 5200, -1850, 3200, -1950, 1400,
  -2450, 200, -2950, -700, -3200, -1900, -3650, -3050, -4900, -3500, -6800, -3650, -9000, -3900,
  -10600, -4600, -11200, -6200, -11400, -8600, -11800, -11400, -14500, -12200,
), true, 45);

/** Beacon Island: large hilly southwest island forming the western shore of the Narrows. */
const BEACON = curve(P(
  -1350, -4250, -1200, -5200, -1650, -6500, -2900, -7800, -4800, -8700, -7200, -9000, -9200, -8400,
  -9900, -7100, -9750, -5600, -8500, -4850, -6200, -4700, -4000, -4650, -2400, -4300,
), true, 40);

/** Eastern mainland: Borough Heights along East Reach, curving south to Breezy Headland and the boardwalk. */
const EAST = curve(P(
  14500, 14500, 3550, 14500, 3650, 11600, 3720, 9500, 3850, 7400, 3920, 5500, 3820, 3700, 3760, 2100,
  3650, 600, 3450, -900, 3050, -2300, 2350, -3550, 1550, -4600, 1500, -5550, 2250, -6700, 3600, -7450,
  5400, -7650, 7200, -7550, 8800, -7900, 10800, -8300, 14500, -8500,
), true, 45);

/** Northern shore enclosing the top of West River & East Reach (carved cleanly by the 250 m wide North Canal). */
const NORTH_CAP = curve(P(
  -2600, 14500, 4600, 14500, 4400, 10850, 3250, 10700, 2150, 10820, 1200, 10880, 150, 10820, -1200, 10680, -2200, 10850,
), true, 40);

/** Iconic harbor islands. */
const TORCH_ISLE = island(-1150, -950, 260, 320, 0.2, 0.25, 0.15, 11);
const LANDING_ISLE = island(-1480, 420, 220, 270, -0.15, 0.45, 0.1, 17);
const FORT_ISLE = island(1050, -1050, 360, 390, 0.1, 0.35, 0.12, 23);
const TRAM_ISLE = island(3050, 5750, 135, 1150, 0.03, 0.65, 0.05, 31);
const SPIT_ISLE = curve(P(
  2300, -9750, 2850, -9900, 3300, -10450, 3050, -11050, 2350, -11100, 1850, -10550, 1950, -9950,
), true, 24);
const MARSH_ISLES: [number, number, number, number, number][] = [
  [8400, -8750, 340, 170, 0.15],
  [9750, -9100, 390, 190, -0.2],
  [7300, -9450, 260, 150, 0.3],
];

// ---- primary navigation channels ----
const SHIPWAY = curve(P(
  150, -13800, 150, -10500, 150, -7600, 150, -5200, 100, -3200, -200, -1400, -650, 400, -750, 2800, -780, 6200, -760, 9600,
), false, 45);
const PORTWAY = curve(P(-200, -1400, -1200, -1850, -2250, -1950, -2650, -1750), false, 35);
const EASTWAY = curve(P(100, -2400, 1700, -1850, 2650, -400, 2950, 1600, 3020, 3500, 2630, 5750, 3050, 8200, 3050, 10200), false, 40);
const NORTH_CANAL = curve(P(-820, 10450, 120, 10580, 1250, 10620, 2380, 10540, 3150, 10300), false, 22);
const GOWANUS = curve(P(3450, 350, 4150, 350, 4850, 320, 5450, 260), false, 20);
const KILLWAY = curve(P(-1000, -3400, -2600, -3950, -5400, -4150, -8400, -4300, -10350, -5100, -10600, -7000, -10650, -9600, -9600, -11400), false, 45);
const BOARDWAY = curve(P(150, -8500, 2400, -8450, 4800, -8300, 6600, -8350), false, 40);

interface Harbor { n: string; at: Pt; sub: string; dear?: boolean; docks: number; long: number; gap: number; deep?: number; fingers?: number; way?: number; police?: boolean }
const HARBORS: Harbor[] = [
  { n: 'Battery Slip', at: [1050, 860], sub: 'Lower Midtown', dear: true, docks: 4, long: 190, gap: 88, way: -1.57, police: true },
  { n: 'Chelsea Piers', at: [150, 4300], sub: 'West River', dear: true, docks: 4, long: 190, gap: 88, way: 3.14, police: true },
  { n: 'Riverside Basin', at: [130, 7700], sub: 'Upper West River', docks: 3, long: 170, gap: 86, way: 3.14 },
  { n: 'Fulton Wharf', at: [2280, 3050], sub: 'Lower East Reach', dear: true, docks: 3, long: 175, gap: 86, way: 0.0 },
  { n: 'Midtown East Quay', at: [2330, 7500], sub: 'East Reach', dear: true, docks: 3, long: 170, gap: 86, way: 0.0 },
  { n: 'Torch Island', at: [-900, -950], sub: 'Monument Island', docks: 2, long: 115, gap: 72, way: 0.0, fingers: 14 },
  { n: 'Fort Park Landing', at: [1050, -670], sub: 'Fort Park Island', docks: 2, long: 120, gap: 74, way: 1.57, fingers: 14 },
  { n: 'Borough Landing', at: [3770, 2850], sub: 'Borough Heights', dear: true, docks: 4, long: 185, gap: 86, way: 3.14, police: true },
  { n: 'Palisade Marina', at: [-1790, 5600], sub: 'Below the Palisades', docks: 4, long: 190, gap: 88, way: 0.0, police: true },
  { n: 'Ironworks Wharf', at: [-3050, -1400], sub: 'Container Terminal', docks: 3, long: 185, gap: 88, way: 0.15, deep: 5.5, police: true },
  { n: 'Narrows Ferry Terminal', at: [-1380, -4550], sub: 'Beacon Island', docks: 4, long: 190, gap: 88, way: 0.35, police: true },
  { n: 'Kill Harbor', at: [-6200, -4700], sub: 'Kill Strait', docks: 3, long: 155, gap: 84, way: 1.57, deep: 4.5 },
  { n: 'Wonder Pier', at: [5350, -7650], sub: 'Breezy Boardwalk', dear: true, docks: 3, long: 190, gap: 86, way: -1.57, deep: 4.6 },
  { n: 'North Cut Marina', at: [3650, 9600], sub: 'Upper East Reach', docks: 3, long: 165, gap: 84, way: 3.14 },
];

const L0 = (h: Harbor, c: Canvas): { x: number; y: number; tx: number; ty: number } => {
  let [x, y] = h.at;
  for (let i = 0; i < 40; i++) {
    const d = c.shoreDist(x, y), [sx, sy] = c.seaward(x, y, 25);
    x += sx * d * 0.8; y += sy * d * 0.8;
  }
  const [sx, sy] = c.seaward(x, y, 70), a = h.way ?? Math.atan2(sy, sx);
  return { x, y, tx: Math.cos(a), ty: Math.sin(a) };
};

const BRICK: RGB[] = [[164, 108, 88], [148, 96, 80], [182, 174, 162], [156, 152, 146], [178, 134, 108]];
const SLATE: RGB[] = [[126, 128, 134], [142, 146, 152], [110, 114, 120], [166, 162, 156], [134, 120, 108]];
const T = {
  supertall: { n: 2, w: [32, 48], l: [34, 52], h: [150, 280], tower: true },
  tower: { n: 4, w: [28, 42], l: [30, 46], h: [85, 195], tower: true },
  office: { n: 5, w: [26, 40], l: [30, 56], h: [36, 98] },
  brownstone: { n: 7, w: [12, 16], l: [26, 56], h: [11, 18], roof: BRICK },
  flats: { n: 4, w: [16, 24], l: [26, 48], h: [16, 32], roof: SLATE },
  house: { n: 6, w: [10, 14], l: [12, 18], h: [6, 10], green: 0.55, roof: SLATE },
  shed: { n: 4, w: [24, 42], l: [44, 86], h: [9, 15], roof: [[162, 168, 174], [140, 148, 156], [152, 114, 96], [182, 180, 174]] },
} satisfies Record<string, Kind>;

export default {
  id: 'empire-harbor',
  name: 'Empire Harbor',
  about: 'Twin rivers, skyscraper piers, grand bridges and a busy ship channel',
  start: 'Battery Slip',
  favourites: ['Battery Slip', 'Borough Landing', 'Torch Island'],
  ready: true,
  credit: 'Empire Harbor is drawn for the game. It is not a real place.',
  at: [64000, 32000],
  look: 'bay',
  climate: { dir: 1.15, wind: [3.8, 9.2], squalls: 1.1, fog: 0.9, rain: 1.0 },
  wild: { swimmers: 18, pots: 22, races: 3, jetskis: 12, tows: 5, dredgers: 2, containers: 10 },
  busy: [
    { k: 'sailboat', n: 26 },
    { k: 'sailboat', n: 14, at: [200, -1800, 3400] },
    { k: 'powerboat', n: 32 },
    { k: 'powerboat', n: 12, at: [2800, 3500, 3500] },
    { k: 'kayak', n: 22 },
    { k: 'whale', n: 3, at: [0, -11800, 4500] },
    { k: 'log', n: 60 },
  ],
  draw() {
    const way = along(SHIPWAY, 220, false, 0);
    const c = new Canvas(2816, 2816, (x, y) => {
      let m = 1e9;
      for (const q of way) m = Math.min(m, (q.x - x) ** 2 + (q.y - y) ** 2);
      const d = Math.sqrt(m), n = noise(x, y, 1900, 19, 2);
      const ocean = 12 + smooth(-8200, -13800, y) * 26 + 2.5 * n;
      const harbor = clamp(11 + 3.2 * n - 4.5 * smooth(4500, 9500, x) * smooth(-6500, -9800, y), 4.2, 19);
      const trench = 18 * Math.exp(-((d / 460) ** 2));
      return harbor + (ocean - harbor) * smooth(-6800, -9800, y) + trench;
    });

    // ---- land ----
    c.land(WEST, { shore: 'wall', rough: 32, rise: 6, reach: 1200 })
      .land(EAST, { shore: 'wall', rough: 34, rise: 6, reach: 1200 })
      .land(NORTH_CAP, { shore: 'rock', rough: 38, rise: 8, reach: 1000 })
      .land(BEACON, { shore: 'rock', rough: 48, rise: 7, reach: 1200 })
      .land(MIDTOWN, { shore: 'wall', rough: 14, rise: 4.5, reach: 900 })
      .land(TORCH_ISLE, { shore: 'wall', rough: 8, rise: 3.5, reach: 500 })
      .land(LANDING_ISLE, { shore: 'wall', rough: 8, rise: 2.5, reach: 500 })
      .land(FORT_ISLE, { shore: 'wall', rough: 12, rise: 4, reach: 600 })
      .land(TRAM_ISLE, { shore: 'wall', rough: 8, rise: 3, reach: 500 })
      .land(SPIT_ISLE, { shore: 'beach', rough: 18, rise: 2.2, reach: 700 });
    MARSH_ISLES.forEach(([x, y, a, b0, t], i) =>
      c.land(island(x, y, a, b0, t, 0, 0.38, 80 + i), { shore: 'marsh', rough: 18, reach: 700 }),
    );

    // Sandy beach along Breezy Boardwalk & southern Beacon Island; rocky Palisades north-west
    c.shoresIn(P(1600, -6800, 11500, -6800, 11500, -8800, 1600, -8800), 'beach')
      .shoresIn(curve(P(6900, -8200, 9200, -8150, 11800, -8400, 12400, -9900, 7000, -10200), true, 40), 'marsh')
      .shoresIn(P(-10500, -6800, -1400, -6800, -1400, -9600, -10500, -9600), 'beach')
      .shoresIn(P(-3200, 4200, -1300, 4200, -1300, 13800, -3200, 13800), 'rock');

    // ---- hills (Palisades cliffs, Beacon Island ridges, Borough Heights) ----
    c.ridge(P(-2650, 4400, -2550, 7400, -2450, 10800, -2400, 13400), 950, 135, { seed: 3, gully: 0.35 })
      .ridge(P(-5500, 2200, -7500, 6200, -8800, 10500), 2200, 175, { seed: 4 })
      .ridge(P(-3600, -5600, -5800, -6600, -8200, -7000), 1500, 125, { seed: 5 })
      .ridge(P(6200, 4000, 7200, 8200, 8800, 12000), 1900, 110, { seed: 6 })
      .ridge(P(5400, -3400, 8200, -4500, 11400, -5200), 1700, 90, { seed: 7 });

    // ---- navigable canals & inner basin ----
    c.canal(NORTH_CANAL, 115, 6.2, { shore: 'wall' })
      .canal(GOWANUS, 76, 5.2, { shore: 'wall' })
      .cut(rect(5580, 260, 320, 180, -0.05), 5.2, { shore: 'wall' });

    // ---- shoals & dredged shipping channels ----
    c.shoal(island(3600, -10200, 750, 520, 0.2, 0, 0.4, 21), 1.4, 220, 36)
      .shoal(island(-3900, -9600, 900, 460, -0.15, 0, 0.4, 27), 1.5, 220, 36)
      .shoal(island(8600, -9200, 1400, 520, 0.1, 0, 0.45, 33), 1.3, 240, 40);

    const H = HARBORS.map((h) => ({ h, s: L0(h, c) }));
    for (const { h, s } of H) {
      const side = (h.docks * h.gap) / 2 + 75;
      c.shoresIn(island(s.x, s.y, side + 110, side + 110), 'wall')
        .dredge([[s.x + s.tx * 20, s.y + s.ty * 20], [s.x + s.tx * (h.long + 170), s.y + s.ty * (h.long + 170)]], side, h.deep ?? 5.2, 70);
    }

    c.dredge(SHIPWAY, 200, 16.5, 280)
      .dredge(PORTWAY, 140, 14.5, 180)
      .dredge(EASTWAY, 110, 9.5, 160)
      .dredge(curve(P(3050, 3800, 3450, 5750, 3200, 7600), false, 40), 90, 7.5, 120)
      .dredge(NORTH_CANAL, 95, 6.2, 60)
      .dredge(GOWANUS, 65, 5.2, 50)
      .dredge(KILLWAY, 120, 8.5, 160)
      .dredge(BOARDWAY, 110, 6.2, 140)
      .dredge(island(6700, -8650, 460, 320, 0.1), 160, 4.4)
      .dredge(island(1600, -10400, 420, 340, 0), 150, 5.2);

    const b = new Builder(c, 4096, { dry: false }), R = rng(9090), places: Place[] = [], labels: Label[] = [];

    // ---- 3 grand suspension / cable-stayed bridges ----
    b.grand(
      'Narrows Grand Bridge',
      [[-1750, -5200, 44], [-1150, -5200, 64], [150, -5200, 74], [1450, -5200, 64], [2050, -5200, 44]],
      [[-620, -5200, 215], [920, -5200, 215]],
      { w: 28, k: 'cable', tint: 0x7b8b9c, hang: 340 },
    );
    b.grand(
      'Borough Stone Bridge',
      [[1950, 2320, 32], [2350, 2240, 48], [3050, 2140, 54], [3750, 2060, 48], [4150, 2000, 32]],
      [[2640, 2200, 126], [3460, 2095, 126]],
      { w: 26, k: 'cable', tint: 0xcabca6, hang: 260 },
    );
    b.grand(
      'Midtown Crossing',
      [[2020, 5750, 32], [2420, 5750, 50], [3050, 5750, 56], [3680, 5750, 50], [4120, 5750, 32]],
      [[2560, 5750, 148], [3050, 5750, 152], [3540, 5750, 148]],
      { w: 26, k: 'harp', tint: 0xb8c4cf, every: 88, hang: 220 },
    );

    // ---- 4 working drawbridges (3 across North Canal, 1 across Gowanus Industrial Creek) ----
    // Raycast outward on BOTH sides of the canal so every drawbridge approach viaduct lands solidly on dry shore.
    const overCanal = (n: string, line: Pt[], x: number, h: number, k: 'double' | 'bascule' | 'lift' | 'swing', o: { gap?: number; w?: number; half?: number; every?: number; phase?: number } = {}) => {
      const q = along(line, 4, false, 0).reduce((m, v) => (Math.abs(v.x - x) < Math.abs(m.x - x) ? v : m));
      const nx = -q.ty, ny = q.tx;
      const reachLand = (sign: 1 | -1) => {
        const minD = (o.half ?? 115) + 45;
        for (let s = minD; s <= 720; s += 10) {
          if (c.shoreDist(q.x + nx * sign * s, q.y + ny * sign * s) > 42) return s;
        }
        return minD + 30;
      };
      const dPos = reachLand(1), dNeg = reachLand(-1);
      b.causeway(n, [[q.x + nx * dPos, q.y + ny * dPos], [q.x - nx * dNeg, q.y - ny * dNeg]], {
        w: o.w ?? 18,
        low: Math.min(5.2, h + 1.5),
        every: 18,
        draws: [{ s: dPos, gap: o.gap ?? 54, h, k, n, every: o.every, phase: o.phase }],
      });
    };
    overCanal('Spuyten Swing Bridge', NORTH_CANAL, 760, 3.4, 'swing', { half: 115, gap: 54 });
    overCanal('Harlem Lift Bridge', NORTH_CANAL, 1250, 3.2, 'lift', { half: 115, gap: 54, every: 300, phase: 90 });
    overCanal('Sound Bascule Bridge', NORTH_CANAL, 1720, 3.6, 'bascule', { half: 115, gap: 54 });
    overCanal('Foundry Canal Bridge', GOWANUS, 4450, 3.0, 'double', { half: 76, gap: 50, w: 16 });

    // ---- major waterfront avenues ----
    for (const [n, p, wide] of [
      ['West Side Highway', P(1950, 1500, 1840, 1290, 1600, 1130, 1250, 1070, 850, 1100, 560, 1260, 420, 1500, 360, 4200, 340, 7400, 520, 9600), true],
      ['East River Drive', P(1950, 1500, 2080, 4400, 2100, 7600, 1950, 9500), true],
      ['Borough Parkway', P(4250, 9200, 4350, 5600, 4240, 2400, 4454, 540), true], ['Borough Parkway', P(4445, 140, 3700, -1400, 2400, -4800), true], // either side of the Foundry Canal Bridge
      ['Boardwalk Boulevard', P(2400, -6300, 4400, -7000, 6800, -7150, 9600, -7500, 11_800, -7600, 14_020, -7700), false],
      ['Palisade Drive', P(-2250, 11800, -2350, 7500, -2300, 3200, -2800, 200), true],
      ['Beacon Parkway', P(-1900, -5200, -3400, -6800, -6400, -7800, -8800, -6800), false],
    ] as [string, Pt[], boolean][]) {
      b.road(n, curve(p, false, 45), wide ? 12 : 9, wide ? [4.4, 7.8, -4.4, -7.8] : [2.4, -2.4]);
    }

    // ---- parks & iconic skyline districts ----
    const park = (p: Pt[], k: Parameters<Builder['plant']>[1] = 'park') => { b.plant(p, k); b.reserve(p); };
    const CENTRAL_PARK = rect(1260, 7400, 360, 1380, 0);
    park(CENTRAL_PARK, 'park');
    for (let i = 0; i < 18; i++) {
      const x = 960 + R() * 600, y = 6150 + R() * 2500;
      b.plant(island(x, y, 45 + R() * 85, 35 + R() * 65, R() * 3, 0, 0.4, 500 + i), i % 3 ? 'forest' : 'grass');
    }
    park(rect(1050, -1050, 240, 260, 0.1), 'park');
    park(rect(1150, 1120, 240, 160, 0), 'park');

    // Police stations on the water by the 6 busy docks
    for (const { h, s } of H) {
      if (!h.police) continue;
      const off = (h.docks * h.gap) / 2 + 56;
      let best: [number, number, number] | null = null;
      for (const e of [1, -1]) for (let u = 0; u <= 320; u += 10) for (let v = -160; v <= 160; v += 10) {
        const x = s.x - s.ty * e * (off + u) + s.tx * v, y = s.y + s.tx * e * (off + u) + s.ty * v, d = c.shoreDist(x, y);
        if (d > 22 && d < 34 && b.slope(x, y) < 0.22 && !b.sights.some((q) => Math.hypot(q.x - x, q.y - y) < 110) && (!best || u + Math.abs(v) / 4 < best[0])) {
          best = [u + Math.abs(v) / 4, x, y];
        }
      }
      if (!best) throw new Error(`no shore for a police station by ${h.n}`);
      const [, x, y] = best, [sx, sy] = c.seaward(x, y), a = Math.atan2(sy, sx);
      b.sight('police', x, y, a, h.n);
      b.reserve(rect(x - sx * 8, y - sy * 8, 34, 30, a));
    }

    // Midtown skyscrapers (Financial District south + Midtown core + Upper dense brownstones)
    const DOWNTOWN = curve(P(420, 1150, 1150, 1020, 1920, 1380, 2120, 2300, 2140, 3450, 360, 3450, 340, 2050), true, 30);
    const MID_CORE = rect(1290, 4950, 970, 1420, 0);
    const UPPER_WEST = curve(P(260, 6250, 900, 6250, 900, 9550, 560, 9650, 280, 8850), true, 30);
    const UPPER_EAST = curve(P(1620, 6250, 2240, 6250, 2200, 9150, 1900, 9750, 1620, 9650), true, 30);
    b.district({ area: DOWNTOWN, block: [96, 120], street: 14, kinds: [T.supertall, T.tower, T.office], fill: 0.88, seed: 21, back: 18 });
    b.district({ area: MID_CORE, block: [98, 126], street: 14, kinds: [T.supertall, { ...T.tower, n: 5 }, T.office], fill: 0.86, seed: 22, back: 18 });
    b.district({ area: UPPER_WEST, block: [84, 132], street: 12, kinds: [T.flats, T.brownstone, { ...T.office, n: 1.5 }], fill: 0.82, seed: 23, back: 16 });
    b.district({ area: UPPER_EAST, block: [84, 132], street: 12, kinds: [T.flats, T.brownstone, { ...T.office, n: 1.5 }], fill: 0.82, seed: 24, back: 16 });

    // Borough Heights, Palisades waterfront, and Beacon Island towns (organic coastal footprints, keeping city.bin fast)
    const LOOKS: Look[] = [
      { homes: [T.brownstone, T.flats, T.office], ground: 'town', street: 12, block: [88, 144], fill: 0.78, back: 16 },
      { homes: [T.house, T.brownstone, { ...T.flats, n: 1.2 }], ground: 'town', street: 11, block: [84, 150], fill: 0.64, back: 18 },
      { homes: [T.shed, { ...T.flats, n: 0.8 }], ground: 'town', street: 14, back: 18, fill: 0.62 },
      { homes: [T.house, { ...T.brownstone, n: 1 }], fill: 0.5, back: 18 },
    ];
    const coastDepth = (x: number, y: number, maxD: number) => { const d = c.shoreDist(x, y); return d > 12 && d < maxD * (1 + 0.32 * noise(x, y, 1600, 17, 2)); };
    const eastZone = (x: number, y: number) => x > (y > 700 ? 2600 : 1400) && y > -7400 && y < 10400 && b.slope(x, y) < 0.28 && coastDepth(x, y, 3200);
    const westZone = (x: number, y: number) => x < -1500 && y > -3800 && y < 9800 && b.slope(x, y) < 0.26 && coastDepth(x, y, 2600);
    const beaconZone = (x: number, y: number) => inside(BEACON, x, y) && b.slope(x, y) < 0.26 && (x > -4200 || coastDepth(x, y, 1300));
    const northZone = (x: number, y: number) => y > 10600 && x > -1600 && x < 4200 && b.slope(x, y) < 0.26 && coastDepth(x, y, 1600);
    for (const q of patches([1400, -7500, 8800, 10600], 780, 41, eastZone)) {
      const k = q.y < 1400 && q.y > -1200 && q.x < 6200 ? 2 : q.x < 5600 && q.y > 0 ? 0 : 1;
      settle(b, q, k === 2 ? 'works' : 'streets', { ...LOOKS[k], only: eastZone });
    }
    for (const q of patches([-6800, -3900, -1500, 9900], 760, 42, westZone)) {
      const k = q.y < 1000 ? 2 : q.x > -3400 ? 0 : 3;
      settle(b, q, k === 2 ? 'works' : k === 3 ? 'winding' : 'streets', { ...LOOKS[k], only: westZone });
    }
    for (const q of patches([-9600, -8600, -1200, -4200], 720, 43, beaconZone)) {
      const k = q.x > -3600 ? 1 : 3;
      settle(b, q, k === 1 ? 'streets' : 'winding', { ...LOOKS[k], only: beaconZone });
    }
    for (const q of patches([-1600, 10600, 4200, 12800], 700, 44, northZone)) {
      settle(b, q, 'streets', { ...LOOKS[1], only: northZone });
    }

    // Landmarks: Torch monument lighthouse, clock tower at Battery Slip, Wonder Pier Ferris wheel, Ironworks container terminal
    b.sight('lighthouse', -1150, -950, 0.35);
    b.reserve(island(-1150, -950, 60, 60));
    b.sight('lighthouse', 2550, -10450, 2.8);
    b.sight('clock', 1050, 1180, -1.57);
    b.reserve(rect(1050, 1180, 40, 40));
    b.sight('flags', 1190, 1190, -1.57);
    b.sight('wheel', 5350, -7220, -1.57);
    b.reserve(island(5350, -7220, 70, 70));
    b.sight('cutter', 5765, -7674, 1.58);
    const boardRoofs: RGB[] = [[196, 74, 62], [236, 196, 92], [84, 150, 170]];
    for (let i = 0; i < 16; i++) {
      b.house(4650 + i * 95, -7360 + (i % 2) * 30, 16, 22, 0, 6 + (i % 3) * 2, { roof: boardRoofs[i % 3], back: 16 });
    }
    // Ironworks container terminal cranes & container stacks
    b.plant(P(-3650, -2400, -3150, -2400, -3100, -750, -3650, -750), 'paved', 0.92);
    b.platform(rect(-3060, -1550, 16, 620));
    for (const y of [-2020, -1760, -1500, -1240, -980]) b.sight('crane', -3120, y, 0);
    const boxRoofs: RGB[] = [[176, 70, 54], [58, 104, 150], [208, 150, 60], [96, 128, 96]];
    for (let i = 0; i < 180; i++) {
      const y = -2250 + R() * 1350, x = -3560 + Math.floor(R() * 12) * 24;
      b.house(x, y, 2.6 * (1 + ((R() * 3) | 0)), 12.2, 0, 2.6 * (1 + ((R() * 4) | 0)), {
        roof: boxRoofs[(R() * 4) | 0],
        back: 14,
      });
    }
    // Immigration hall on Landing Island + historic fort buildings on Fort Park Island
    b.house(-1480, 420, 32, 82, 0.05, 16, { roof: [164, 92, 74], back: 8 });
    for (const [x, y, w, l, a] of [[1050, -1080, 22, 54, 0.2], [960, -950, 18, 42, 1.4], [1150, -940, 18, 40, -0.8]]) {
      b.house(x, y, w, l, a, 10, { roof: [152, 92, 74], back: 10 });
    }

    // ---- harbors, finger docks & industrial basin ----
    const dock = (n: string, x: number, y: number, sub: string, dear = false) =>
      places.push({ n, x: Math.round(x), y: Math.round(y), mode: 'dock', sub, ...(dear && { dear }) });
    const hook = (n: string, x: number, y: number, sub: string, moored = 0) =>
      places.push({ n, x, y, mode: 'anchor', sub, ...(moored && { moored }) });

    for (const { h, s } of H) {
      for (let i = 0; i < h.docks; i++) {
        const o = (i - (h.docks - 1) / 2) * h.gap;
        let x = s.x - s.ty * o - s.tx * 90, y = s.y + s.tx * o - s.ty * 90;
        for (let k = 0; k < 110 && c.shoreDist(x, y) > 0; k++) { x += s.tx * 2; y += s.ty * 2; }
        b.marina(x, y, Math.atan2(s.ty, s.tx), h.long, { fingers: h.fingers ?? 17, every: 25 });
      }
      dock(h.n, s.x + s.tx * h.long * 0.6, s.y + s.ty * h.long * 0.6, h.sub, h.dear);
    }
    // Foundry Basin behind Foundry Canal Drawbridge
    for (const y of [195, 325]) b.marina(5860, y, Math.PI, 210, { every: 25, fingers: 15, sides: y < 260 ? [1] : [-1] });
    dock('Foundry Basin', 5600, 260, 'Behind Foundry Canal Bridge', true);

    // Classic Manhattan finger piers along West River between Battery Slip & Chelsea Piers
    for (let y = 1800; y <= 3600; y += 260) {
      b.platform(rect(100, y, 85, 18, 0));
      b.house(104, y, 22, 130, Math.PI / 2, 10, { force: true, roof: [152, 158, 164] });
    }

    // ---- channel buoys & hazards ----
    b.buoys(SHIPWAY, 210, 1200, { name: 'Ambrose Reach', from: 800 });
    b.buoys(EASTWAY, 110, 950, { name: 'East Reach', from: 500 });
    b.buoys(KILLWAY, 120, 1100, { name: 'Kill Strait', from: 600 });
    b.buoys(PORTWAY, 110, 620, { beacons: true, name: 'Ironworks Cut' });
    b.buoys(BOARDWAY, 105, 820, { name: 'Breezy Channel' });
    b.mark1('white', 150, -12400, 'Approach Sea Buoy', true);
    b.mark1('yellow', -750, -1450, 'Torch Shoal Bell', true);
    b.mark1('white', 1800, -9600, 'Spit Point Light');
    for (const [x, y, r, up] of [
      [-1550, -1100, 7, 1], [1580, -1180, 6, 0], [3120, 7100, 7, 1], [2960, 4380, 6, 0],
      [-2350, -3450, 7, 1], [1600, -9850, 7, 1], [-1850, 880, 6, 0],
    ] as const) if (c.shoreDist(x, y) < -14) b.rock(x, y, r, !!up);
    b.rock(-3200, -8600, 12, true, 'wreck');
    b.rock(4400, -9200, 11, false, 'wreck');

    // ---- 7 anchorages ----
    hook('Torch Anchorage', -1780, -1100, 'Lee of Torch Island', 6);
    hook('Lower Bay Hook', 1550, -10400, 'Behind Sandbar Spit', 8);
    hook('Breezy Cove', 6700, -8650, 'East of Wonder Pier', 10);
    hook('Palisade Bight', -1380, 8450, 'Under the Palisades', 5);
    hook('Kill Cove', -8800, -4450, 'Sheltered western strait', 6);
    hook('Tramway Eddy', 2850, 7250, 'North of Tramway Island', 4);
    hook('Outer Narrows', -600, -8200, 'South of Beacon Island');

    // ---- chart labels ----
    const L = (n: string, x: number, y: number, k: Label['k']) => labels.push({ n, x, y, k });
    L('Midtown Island', 1240, 5200, 'land');
    L('Battery Point', 1200, 1650, 'land');
    L('Central Park', 1260, 7400, 'land');
    L('Borough Heights', 6000, 3400, 'land');
    L('Breezy Headland', 5200, -6400, 'land');
    L('The Palisades', -3100, 7800, 'land');
    L('Port Ironworks', -4200, -1500, 'land');
    L('Beacon Island', -5600, -6700, 'land');
    L('Torch Island', -1150, -950, 'land');
    L('Fort Park', 1050, -1050, 'land');
    L('Tramway Island', 3050, 5750, 'land');
    L('Sandbar Spit', 2550, -10450, 'land');
    L('West River', -800, 4800, 'water');
    L('East Reach', 3050, 2600, 'water');
    L('Upper Bay', 0, -2100, 'water');
    L('The Narrows', 150, -5200, 'water');
    L('Lower Bay', 150, -9800, 'water');
    L('Kill Strait', -6200, -4200, 'water');
    L('North Canal', 1350, 11000, 'water');

    const to = (n: string, d: number): Pt => {
      const { h, s } = H.find((q) => q.h.n === n)!;
      return [s.x + s.tx * (h.long + d) + s.ty * 40, s.y + s.ty * (h.long + d) - s.tx * 40];
    };
    return {
      b, places, labels, tide: 1.6, sea: (_x, y) => y < -10500,
      routes: [
        { k: 'ferry', n: 'Beacon Island Ferry', via: [to('Battery Slip', 160), [300, -1400], [-300, -3200], to('Narrows Ferry Terminal', 180)], clear: 30 },
        { k: 'ferry', n: 'Torch Island Ferry', via: [to('Battery Slip', 160), [0, -300], to('Torch Island', 140)], clear: 28 },
        { k: 'ferry', n: 'East Reach Commuter', via: [to('Battery Slip', 160), [2400, 200], to('Borough Landing', 160), [2650, 4500], to('Midtown East Quay', 150)], clear: 26 },
        { k: 'ferry', n: 'Palisade Commuter', via: [to('Chelsea Piers', 160), [-800, 4800], to('Palisade Marina', 160)], clear: 28 },
        { k: 'ferry', n: 'Boardwalk Express', via: [to('Battery Slip', 160), [150, -3600], [150, -6800], [2800, -8300], to('Wonder Pier', 160)], clear: 30 },
        { k: 'ship', n: 'Atlantic container ship', via: [[150, -13500], [150, -8500], [150, -5200], [-100, -2000], [-2100, -1850]], clear: 110 },
        { k: 'ship', n: 'River tanker', via: [[150, -13500], [150, -5200], [-650, 600], [-780, 5600], [-760, 9400]], clear: 110 },
      ],
    };
  },
} satisfies PlaceDef;
