// The Great Leaks. The ore boats come down from Verdigris, the car ferries cut across
// Pippin, and most long trips pass through Lantern in the middle.
import type { Label, Place, Sight, TrafficRoute } from '../../src/sim/world.ts';
import { Builder } from '../kit/build.ts';
import type { Kind } from '../kit/build.ts';
import type { PlaceDef } from '../kit/place.ts';
import { Canvas, curve, island, noise, rect, rng, smooth } from '../kit/shape.ts';
import type { Pt, Shore } from '../kit/shape.ts';

// The large outlines are in kilometres. Keep quays, islands and channels in metres.
function lakes(c: Canvas) {
  c.sd.fill(100_000); // continuous mainland, cut the lakes out of it
  const lake = (p: Pt[], shore: Shore, rough: number) =>
    c.cut(
      curve(
        p.map(([x, y]) => [x * 1000, y * 1000]),
        true,
        42,
      ),
      0,
      { shore, rough },
    );

  // Lake Verdigris. Deep glacial bowl, long fingers in the north, a hooked mining peninsula.
  lake(
    [
      [-24, 13],
      [-22, 16],
      [-23, 18],
      [-20, 18.7],
      [-18, 21],
      [-17, 23.4],
      [-16, 21.8],
      [-13.6, 23],
      [-13, 21.4],
      [-9, 24],
      [-9.5, 22],
      [-6, 23.1],
      [-4.5, 21],
      [-1, 22.2],
      [2, 20],
      [1, 18],
      [3.2, 15],
      [2.4, 12],
      [-1, 10.3],
      [-3, 9.1],
      [-5, 10.5],
      [-7.8, 9],
      [-10, 10],
      [-13.5, 9.1],
      [-12, 11.8],
      [-9.5, 13],
      [-12, 13.4],
      [-15, 12],
      [-17, 9],
      [-20, 10],
      [-22.5, 9.7],
      [-21.7, 11.1],
    ],
    'rock',
    180,
  );

  // Lake Pippin. Sand on the sunset shore, a parallel bay tucked behind the long spit.
  lake(
    [
      [-23, -16],
      [-24, -9],
      [-22, -3],
      [-23, 1],
      [-21, 5.8],
      [-20, 3],
      [-20.8, -2],
      [-19.4, -1],
      [-18, 3],
      [-18.3, 6.4],
      [-14, 7],
      [-10, 5],
      [-8, 5.5],
      [-6.4, 2],
      [-8, -2],
      [-7.5, -6],
      [-9, -10],
      [-7, -15],
      [-8, -20],
      [-11, -22.9],
      [-15, -23.4],
      [-19, -22],
      [-21.6, -20.4],
    ],
    'beach',
    95,
  );

  // Lantern Lake and its sheltered eastern arm.
  lake(
    [
      [-4.6, 4],
      [-3.3, 6.2],
      [-4, 7.6],
      [-1, 8.1],
      [1, 9.7],
      [3.8, 8.8],
      [4, 6],
      [7, 4.5],
      [8.5, 2],
      [6.4, 0.7],
      [9, -1.1],
      [12, -0.6],
      [15, -3],
      [12, -5],
      [7.5, -4.4],
      [4.3, -7.1],
      [1, -6.8],
      [-1, -4.6],
      [-4.7, -6.4],
      [-6, -4],
      [-4, -1],
    ],
    'rock',
    110,
  );

  // Looking Glass Lake. Split granite coast with hundreds of passages through the skerries.
  lake(
    [
      [5, 16],
      [6.8, 18.2],
      [5, 21.5],
      [10, 22],
      [13, 23.6],
      [14, 21],
      [17, 22.4],
      [18, 20],
      [22.3, 23],
      [21.2, 19.4],
      [24, 18.2],
      [22, 16],
      [24.4, 14],
      [22.9, 11.6],
      [24, 8],
      [22, 6],
      [23, 3],
      [21, -1],
      [18, 1],
      [17, 4.6],
      [15, 7],
      [15, 3.3],
      [12, 1.2],
      [10.6, 5],
      [8, 7],
      [6, 10],
      [7.5, 12],
    ],
    'rock',
    210,
  );

  // Lake Whistle. Shallow, windswept and dotted with barrier islands and river mouths.
  lake(
    [
      [-4, -18],
      [-5, -14],
      [-3, -11],
      [-4, -9],
      [0, -10],
      [4, -9.1],
      [7, -11],
      [11, -8.5],
      [15, -9],
      [18, -6],
      [22, -5.3],
      [24, -8],
      [22, -12],
      [24, -14],
      [22, -18],
      [19, -18.5],
      [15, -21],
      [11, -20.3],
      [8, -22.8],
      [3, -23.4],
      [1, -21],
      [-2, -21],
    ],
    'beach',
    120,
  );
  // Short inlets and rocky points on exposed shores. Carve the maintained cuts afterwards.
  for (let i = 0; i < c.sd.length; i++) {
    const d = c.sd[i];
    if (Math.abs(d) > 360) continue;
    const x = c.x(i % c.w),
      y = c.y(Math.floor(i / c.w));
    const rough = y > 7000 ? 118 : x < -6000 ? 42 : 73;
    c.sd[i] += smooth(360, 80, Math.abs(d)) * rough * (noise(x, y, 340, 71) + 0.29 * noise(x, y, 110, 17));
  }
  c.shoresIn(island(14500, -19800, 7700, 2180, 0.19, 0.15, 0.27), 'marsh');
  c.shoresIn(rect(-11000, -22000, 7000, 3000), 'wall');

  // The long ways round take ships. The smaller cuts have opening bridges.
  c.canal(
    [
      [-16000, 4200],
      [-16000, 11500],
    ],
    580,
    12,
    { shore: 'rock', rough: 65 },
  );
  c.canal(
    [
      [-9500, 1800],
      [-2000, 1800],
    ],
    930,
    16,
    { shore: 'rock', rough: 75 },
  );
  c.canal(
    [
      [-1800, 13000],
      [-1800, 5600],
    ],
    440,
    11,
    { shore: 'rock', rough: 50 },
  );
  c.canal(
    [
      [1800, 6700],
      [10000, 6700],
    ],
    640,
    15,
    { shore: 'rock', rough: 90 },
  );
  c.canal(
    [
      [1300, -4100],
      [1300, -12100],
    ],
    390,
    11,
  );
  c.canal(
    curve([
      [19300, 4100],
      [20200, 800],
      [19500, -2100],
      [20100, -4300],
      [18500, -9100],
    ]),
    420,
    10,
    { shore: 'marsh', rough: 48 },
  );
  for (const cut of CUTS) c.canal(cut.line, cut.half, 6);
  c.canal(
    curve([
      [-15700, -19000],
      [-15900, -21500],
      [-15300, -22900],
      [-16300, -23800],
      [-18000, -23500],
    ]),
    125,
    6,
  );
  c.canal(
    curve([
      [10800, -14100],
      [13800, -15900],
      [15900, -19700],
      [14900, -22100],
      [17500, -23300],
    ]),
    190,
    4,
    { shore: 'marsh', rough: 65 },
  );

  // Ridges rise steeply behind Verdigris’ cliffs. Low dune backs and a limestone scarp farther south.
  c.ridge(
    [
      [-23700, 18300],
      [-18800, 22400],
      [-13500, 23200],
      [-11000, 24300],
    ],
    2900,
    335,
  );
  c.ridge(
    [
      [-21400, 7500],
      [-17000, 8200],
      [-14300, 10000],
      [-11800, 12100],
    ],
    1540,
    172,
    { seed: 4 },
  );
  c.ridge(
    [
      [2400, 21800],
      [4400, 15700],
      [4200, 12200],
      [5200, 8400],
    ],
    2400,
    264,
    { seed: 10 },
  );
  c.ridge(
    [
      [-23500, -17000],
      [-24400, -9000],
      [-22600, -3600],
    ],
    960,
    82,
    { seed: 5 },
  );
  c.ridge(
    [
      [4300, -8100],
      [10300, -6500],
      [15000, -6200],
    ],
    1300,
    146,
    { seed: 8 },
  );
  c.ridge(
    [
      [16900, 21700],
      [18500, 18400],
      [21500, 16000],
      [24600, 13600],
    ],
    1820,
    197,
    { seed: 12 },
  );

  const R = rng(1975);
  function chain(p: Pt[], count: number, spread: number, angle: number, scale: number, shore: Shore) {
    for (let i = 0; i < count; i++) {
      const t = R() * (p.length - 1),
        j = Math.floor(t);
      const pos = (k: number) => p[j][k] + (p[j + 1][k] - p[j][k]) * (t - j) + (R() - 0.5) * spread;
      const x = pos(0),
        y = pos(1),
        r = 50 + R() ** 2 * scale;
      if (c.shoreDist(x, y) > -r * 1.7) continue;
      c.land(island(x, y, r, r * (0.23 + 0.46 * R()), angle + R() * 0.6, 0.14, 0.36, i), {
        shore,
        rough: 12,
        reach: shore === 'rock' ? 600 : 1800,
      });
    }
  }
  chain(
    [
      [-20800, 16600],
      [-15500, 18900],
      [-8800, 20500],
    ],
    30,
    2600,
    0.12,
    830,
    'rock',
  );
  chain(
    [
      [9400, 18200],
      [14000, 16200],
      [20200, 11700],
      [22000, 6600],
    ],
    118,
    5040,
    -0.89,
    610,
    'rock',
  );
  chain(
    [
      [12100, 6400],
      [12900, 9200],
      [15300, 10700],
    ],
    23,
    1800,
    0.49,
    410,
    'rock',
  );
  chain(
    [
      [-12300, 3900],
      [-14300, 2000],
      [-13600, -1900],
    ],
    17,
    2400,
    1,
    550,
    'beach',
  );
  chain(
    [
      [5300, -19100],
      [9900, -17700],
      [15400, -17300],
    ],
    32,
    1950,
    -0.17,
    760,
    'marsh',
  );
  chain(
    [
      [6500, -3200],
      [10000, -2300],
    ],
    10,
    1050,
    -0.14,
    330,
    'rock',
  );
  // The long island has a flooded cleft. Two passages lead to the same little basin.
  c.land(island(-6000, 16000, 3350, 980, 0.29, 0.12, 0.31, 44), { shore: 'rock', rough: 51 });
  c.cut(island(-5720, 16050, 950, 360, 0.29), 5, { shore: 'rock' });
  c.canal(
    [
      [-7200, 14200],
      [-6200, 16000],
    ],
    105,
    6,
  );
  c.canal(
    [
      [-5300, 16000],
      [-3950, 17300],
    ],
    125,
    6,
  );
  c.ridge(
    [
      [-8500, 15300],
      [-4300, 16600],
    ],
    1000,
    118,
  );
  c.land(island(1400, 1200, 970, 1850, -0.33, 0.18, 0.19), { shore: 'rock', rough: 30 });
  c.land(island(-12500, -13200, 540, 1670, -0.4, 0.1, 0.22), { shore: 'beach', reach: 1800 });
  // The broken whistle. A narrow sound leads through the sand rim to a shallow bowl.
  c.land(island(9200, -14900, 1770, 1140, 0.28, 0.08, 0.29, 84), { shore: 'beach', rough: 38 });
  c.cut(island(9220, -14900, 1080, 650, 0.28, 0.13, 0.26, 29), 6, { shore: 'beach' });
  c.canal(
    curve([
      [9300, -14900],
      [10000, -15080],
      [10400, -15420],
      [11200, -15530],
    ]),
    150,
    6,
    { shore: 'beach', rough: 23 },
  );
  c.shoal(island(3700, -15800, 1600, 510, 0.27, 0.2, 0.24), 1.2, 350);
  c.shoal(island(-18100, -8300, 530, 1830, -0.38, 0.1, 0.21), 2.6, 430);
}

interface Cut {
  name: string;
  line: Pt[];
  half: number;
  bridges: number[];
}
const CUTS: Cut[] = [
  {
    name: 'Foundry Cut',
    line: [
      [-10300, 3400],
      [-10300, 10700],
    ],
    half: 124,
    bridges: [6600, 8370],
  },
  {
    name: 'Pie Crust Cut',
    line: [
      [-10700, -14200],
      [-1800, -14200],
    ],
    half: 105,
    bridges: [-6220],
  },
  {
    name: 'Birch Passage',
    line: [
      [-700, 15500],
      [9000, 15500],
    ],
    half: 130,
    bridges: [4210],
  },
  {
    name: 'Stone Cut',
    line: [
      [10900, -2000],
      [10900, -11600],
    ],
    half: 112,
    bridges: [-5890, -7510],
  },
  {
    name: 'Market Canal',
    line: [
      [-10500, -17700],
      [-2500, -17700],
    ],
    half: 90,
    bridges: [-6840],
  },
];

type Town = 'city' | 'mill' | 'village' | 'resort';
type Port = [name: string, x: number, y: number, degrees: number, shore: string, town: Town, police?: boolean];
const PORTS: Port[] = [
  ['Ore Point', -20400, 9900, 80, 'Lake Verdigris', 'mill', true],
  ['Agate Steps', -21900, 17700, -35, 'Lake Verdigris', 'village'],
  ['Sawbuck Steps', -13200, 21600, -90, 'Lake Verdigris', 'village'],
  ['North Bell', -1500, 21800, -105, 'Lake Verdigris', 'resort'],
  ['Rivet Works', -7600, 9300, 95, 'Lake Verdigris', 'mill', true],
  ['Twin Pines', -2200, 9210, 0, 'Bell Strait', 'village'],
  ['Cherry Wharf', -13700, 6820, -95, 'Lake Pippin', 'resort', true],
  ['Spinnaker', -22300, -2650, 5, 'Lake Pippin', 'village'],
  ['Tumble Dunes', -22900, -14500, 0, 'Lake Pippin', 'resort'],
  ['Windrow Pier', -19400, -21800, 75, 'Windrow', 'city', true],
  ['Union Terminal', -13800, -23100, 100, 'Windrow', 'mill'],
  ['Breakwater Row', -8500, -19500, 155, 'Lake Pippin', 'resort'],
  ['Peach Bluff', -8600, -8700, 175, 'Lake Pippin', 'village'],
  ['Beacon Quay', -4100, 3800, -10, 'Lantern Lake', 'city', true],
  ['Lamplight Market', -3700, 6700, 12, 'Lantern Lake', 'resort'],
  ['Wick Island', 510, 1000, 180, 'Lantern Lake', 'village'],
  ['Paper Mill', -3700, -5800, 70, 'Lantern Lake', 'mill'],
  ['Red Stack', 3200, -6800, 90, 'Lantern Lake', 'mill', true],
  ['Tin Roof', 13600, -4100, 130, 'Lantern Lake', 'village'],
  ['Birch End', 6850, 18100, -10, 'Looking Glass Lake', 'village'],
  ['Quartz Bay', 10500, 22400, -70, 'Looking Glass Lake', 'resort', true],
  ['Loon Landing', 20500, 20900, -110, 'Looking Glass Lake', 'village'],
  ['Skipper Cove', 23000, 10200, 175, 'Looking Glass Lake', 'village'],
  ['Smeltwick', 17600, 3100, 0, 'Looking Glass Lake', 'mill', true],
  ['Cedar Port', 11000, 3900, 5, 'Looking Glass Lake', 'resort'],
  ['Cogwheel Quay', 1850, -9750, -85, 'Lake Whistle', 'city', true],
  ['Roller Beach', -4600, -16600, 10, 'Lake Whistle', 'resort'],
  ['Rush Landing', 2600, -22800, 90, 'Lake Whistle', 'village'],
  ['Sandglass', 12300, -9150, -100, 'Lake Whistle', 'resort'],
  ['East Yard', 22500, -12600, 180, 'Lake Whistle', 'mill', true],
  ['Heron Marsh', 19200, -18500, 95, 'Lake Whistle', 'village'],
];

// Project each waterfront onto its actual shoreline after adding the small-scale detail.
function waterfront(c: Canvas, [n, X, Y, degrees, sub, town, police]: Port) {
  const a = (degrees * Math.PI) / 180,
    dx = Math.cos(a),
    dy = Math.sin(a);
  const point = (u: number, v = 0): Pt => [X + dx * u - dy * v, Y + dy * u + dx * v];
  let best = Infinity;
  for (let i = -1800; i <= 1800; i += 5) {
    if (Math.abs(i) >= Math.abs(best)) continue;
    if (c.shoreDist(...point(i - 5)) >= 0 && c.shoreDist(...point(i)) <= 0 && c.shoreDist(...point(i + 460)) < -150) best = i;
  }
  if (!Number.isFinite(best)) throw Error('No shore for ' + n);
  const pos = (u: number, v = 0) => point(best + u, v);
  const size = town === 'city' ? 4 : town === 'village' ? 2 : 3;
  const width = (86 * size) / 2 + 130;
  c.land(rect(...pos(-174), 180, width, a), { shore: 'wall', reach: 200 });
  c.cut(rect(...pos(220), 220, width + 35, a), 5.5);
  c.dredge([pos(0), pos(530)], width, 5.5);
  return { n, sub, town, police, a, pos, size, width };
}

const buildings: Record<Town, Kind[]> = {
  city: [
    { n: 2, w: [32, 46], l: [30, 52], h: [94, 272], tower: true },
    { n: 4, w: [26, 42], l: [26, 65], h: [28, 89] },
    { n: 3, w: [16, 31], l: [20, 49], h: [14, 28] },
  ],
  village: [
    {
      n: 7,
      w: [10, 15],
      l: [12, 21],
      h: [5, 10],
      green: 0.75,
      roof: [
        [116, 58, 48],
        [65, 91, 85],
        [110, 109, 106],
      ],
    },
    { n: 1, w: [15, 24], l: [24, 36], h: [8, 12] },
  ],
  mill: [
    {
      n: 5,
      w: [38, 60],
      l: [50, 109],
      h: [9, 22],
      roof: [
        [135, 135, 133],
        [149, 84, 61],
        [174, 163, 141],
      ],
    },
    { n: 1, w: [20, 29], l: [22, 38], h: [30, 52] },
  ],
  resort: [
    { n: 4, w: [13, 20], l: [15, 23], h: [6, 11], green: 0.52 },
    { n: 2, w: [19, 33], l: [34, 54], h: [13, 29] },
  ],
};

function settle(b: Builder, h: ReturnType<typeof waterfront>, seed: number) {
  const { town, n, pos, size, a, width, police } = h;
  const city = town === 'city',
    mill = town === 'mill',
    village = town === 'village';
  const long = [0, 0, 133, 162, 209][size];
  for (let i = 0; i < size; i++) b.marina(...pos(-1, (i - (size - 1) / 2) * 86), a, long, { every: 26 });
  const [x, y] = pos(long * 0.64);
  const sight = (k: Sight['k'], u: number, v: number) => {
    b.sight(k, ...pos(u, v), a, k === 'police' ? n : undefined);
    b.reserve(rect(...pos(u, v), 36, 36, a));
  };
  if (police) sight('police', -32, -width + 55);
  if (mill) {
    sight('crane', -16, width - 42);
    sight('crane', -16, width - 116);
    b.platform(rect(...pos(88, width - 75), 98, 24, a));
    for (let i = 0; i < 6; i++) b.house(...pos(-115, 50 + i * 25), 22, 22, a, 40 + (i % 2) * 4, { tower: true });
  } else if (city) sight('wheel', -62, width - 73);
  else if (village) sight('lighthouse', -20, width - 53);
  else sight('clock', -43, width - 75);

  if (!village) {
    const edge = width - 20;
    b.jetty([pos(-5, -edge), pos(long + 90, -edge), pos(long + 140, -edge + 66)], 5);
    b.navaids.push({
      k: 'white',
      b: 0,
      x: Math.round(pos(long + 140, -edge + 66)[0]),
      y: Math.round(pos(long + 140, -edge + 66)[1]),
      n: n + ' Light',
    });
  }
  b.buoys([pos(long + 164), pos(540)], 72, 176, { name: n });
  b.road(n + ' Drive', [pos(-80, -width), pos(-80, width)], 8);
  const length = city ? 760 : mill ? 515 : village ? 255 : 396;
  b.district({
    area: rect(...pos(-length), length, length * 1.48, a),
    turn: a,
    seed,
    kinds: buildings[town],
    block: mill ? [146, 179] : city ? [114, 146] : [76, 112],
    bend: village ? 32 : 0,
    street: city ? 16 : 10,
    ground: village ? 'garden' : 'town',
    back: 28,
    fill: village ? 0.6 : 0.83,
  });
  if (city || mill) {
    for (const side of [-1, 1])
      b.district({
        area: rect(...pos(-810, side * (length * 1.48 + 550)), 810, 540, a),
        turn: a + side * 0.16,
        seed: seed + side,
        ground: 'garden',
        kinds: buildings.resort,
        block: [82, 126],
        fill: 0.72,
      });
  }
  return { n, x: Math.round(x), y: Math.round(y), mode: 'dock', sub: h.sub, dear: city || town === 'resort' } satisfies Place;
}

// Dense stands in the shield country give way to open meadows and orchards down south.
// Paint the chart from the same cover cells the 3D renderer uses to place trees.
function countryside(b: Builder) {
  const { c, pic, cover, cw } = b;
  for (let i = 0; i < cover.length; i++) {
    if (cover[i] !== 4) continue;
    const x = (i % cw) * 20 + 10 - c.halfX,
      y = c.halfY - Math.floor(i / cw) * 20 - 10;
    const trees = noise(x, y, 1080, 47) + 0.28 * noise(x, y, 170, 18) + Math.min(0.3, y / 42000);
    if (trees > 0.04) cover[i] = 2;
    else if (trees > -0.13) cover[i] = 3;
  }
  for (let j = 0; j < pic.t; j++)
    for (let i = 0; i < pic.s; i++) {
      const k = cover[Math.floor(((j + 0.5) * b.ch) / pic.t) * cw + Math.floor(((i + 0.5) * cw) / pic.s)];
      if (k === 2) pic.dot(i, j, [31, 72, 55], 0.52);
      else if (k === 3) pic.dot(i, j, [114, 128, 67], 0.36);
    }
  // Long shore-parallel rows of fruit trees above the west beach.
  for (let i = 0; i < 34; i++) {
    const y = -11900 + i * 215;
    const x = -24200 + 480 * Math.sin(i / 6);
    b.plant(rect(x, y, 580, 94, 0.14), 'grass');
    for (let j = -2; j <= 2; j++) b.plant(rect(x, y + 35 * j, 540, 8, 0.14), 'park');
  }
}

function crossings(b: Builder) {
  b.grand(
    'Needle Strait Bridge',
    [
      [-5600, 200, 9],
      [-5600, 950, 55],
      [-5600, 2650, 55],
      [-5600, 3340, 9],
    ],
    [
      [-5600, 1140, 199],
      [-5600, 2460, 199],
    ],
    { k: 'cable', tint: 0x78a696, w: 26 },
  );
  b.grand(
    'Spindle Bridge',
    [
      [510, -8320, 8],
      [990, -8320, 48],
      [1610, -8320, 48],
      [2100, -8320, 8],
    ],
    [
      [990, -8320, 156],
      [1610, -8320, 156],
    ],
    { k: 'harp', hang: 350, tint: 0xe8c572 },
  );
  for (const { name, line, half, bridges } of CUTS) {
    const vertical = line[0][0] === line[1][0];
    b.buoys(line, half * 0.62, 485, { name });
    bridges.forEach((v, i) => {
      const D = half + 87;
      const p = (d: number): Pt => (vertical ? [line[0][0] + d, v] : [v, line[0][1] + d]);
      b.causeway(name + (bridges.length > 1 ? ' ' + (i + 1) : ''), [p(-D), p(D)], {
        every: 16,
        low: 4.2,
        w: 14,
        draws: [{ s: D, gap: 64, h: 3.1, k: i ? 'double' : vertical ? 'lift' : 'swing' }],
      });
    });
  }
  b.buoys(
    [
      [-1800, 7700],
      [-1800, 10900],
    ],
    190,
    460,
    { name: 'Bell Strait' },
  );
  b.buoys(
    [
      [1300, -10300],
      [1300, -6400],
    ],
    190,
    410,
    { name: 'Ratchet River' },
  );
  b.buoys(
    [
      [3200, 6700],
      [8000, 6700],
    ],
    285,
    515,
    { name: 'Glass Passage' },
  );
  b.buoys(
    [
      [-16000, 6000],
      [-16000, 11400],
    ],
    240,
    570,
    { name: 'Copper Run' },
  );
}

const coves: [string, number, number, string][] = [
  ['The Thimble', -5660, 16030, 'Inside Split Island'],
  ['Otter Sound', -18000, 15100, 'Lake Verdigris'],
  ['Iron Cove', -11300, 14700, 'Lake Verdigris'],
  ['The Kettle', -21000, 12600, 'Lake Verdigris'],
  ['Cider Bay', -16700, 3300, 'Lake Pippin'],
  ['Orchard Shoal', -18100, -8300, 'Lake Pippin'],
  ['Gull Spit', -11700, -13500, 'Lake Pippin'],
  ['Windrow Roads', -18300, -19500, 'Lake Pippin'],
  ['Lampwick', 2300, 600, 'Wick Island'],
  ['The Teacup', -3300, -3500, 'Lantern Lake'],
  ['Pocket Sound', 8200, -1700, 'Lantern Lake'],
  ['Pike Pool', 8300, 12700, 'Looking Glass Lake'],
  ['Singing Rocks', 18000, 14200, 'Looking Glass Lake'],
  ['Needle Eye', 12400, 7700, 'Looking Glass Lake'],
  ['Blue Heron', 17000, 18200, 'Looking Glass Lake'],
  ['Duck Blind', 16300, -16500, 'Lake Whistle'],
  ['Whistle Bowl', 9220, -14900, 'Inside the Broken Whistle'],
  ['Rushes', 8200, -19300, 'Lake Whistle'],
  ['The Sand Spoon', 2700, -14200, 'Lake Whistle'],
  ['The Saucer', -2650, -12100, 'Lake Whistle'],
  ['East Basin', 21300, -8400, 'Lake Whistle'],
];
function anchorage(c: Canvas, [n, X, Y, sub]: (typeof coves)[number]): Place {
  // Find room to swing clear of the irregular islands, over a shelf of holding ground.
  for (let r = 0; r < 1500; r += 50)
    for (let i = 0; i < 24; i++) {
      const x = Math.round(X + r * Math.cos((i * Math.PI) / 12)),
        y = Math.round(Y + r * Math.sin((i * Math.PI) / 12));
      if (c.shoreDist(x, y) > -272) continue;
      c.shoal(island(x, y, 310, 235, 0.4, 0.1, 0.22), 7, 210);
      return { n, x, y, sub, mode: 'anchor', moored: 4 };
    }
  throw Error('No swinging room for ' + n);
}

export default {
  id: 'great-leaks',
  name: 'The Great Leaks',
  about: 'Five inland lakes, island trails and ore boats',
  start: 'Beacon Quay',
  favourites: ['Wick Island', 'Lamplight Market', 'Cherry Wharf'],
  ready: true,
  credit: 'The Great Leaks is a fictional chain of inland lakes drawn for the game.',
  at: [0, 64000],
  look: 'bay',
  fogbank: [-12000, -20600, 15800, 2600],
  climate: { dir: 4.45, wind: [3, 11], squalls: 1.3, fog: 0.18, rain: 1.1 },
  busy: [
    { k: 'sailboat', n: 64 },
    { k: 'powerboat', n: 70 },
    { k: 'kayak', n: 46 },
    { k: 'log', n: 124 },
    { k: 'sailboat', n: 22, at: [-16600, -17400, 5400] },
    { k: 'kayak', n: 25, at: [15000, 13200, 5200] },
    { k: 'powerboat', n: 20, at: [-1200, 3100, 4700] },
  ],
  wild: { swimmers: 36, pots: 16, races: 5, jetskis: 19, tows: 4, dredgers: 3, containers: 8 },
  draw() {
    const c = new Canvas(
      5120,
      4992,
      (x, y) =>
        32 -
        21 * smooth(-7200, -10500, y) * smooth(-7200, -4200, x) +
        31 * smooth(7800, 11800, y) * smooth(5300, 2100, x) +
        7 * noise(x, y, 3800, 6) +
        2 * noise(x, y, 520, 13, 2),
    );
    lakes(c);
    const ports = PORTS.map((p) => waterfront(c, p));
    const hooks = coves.map((q) => anchorage(c, q));
    const b = new Builder(c, 4096);
    countryside(b);
    crossings(b);
    const places: Place[] = [...ports.map((h, i) => settle(b, h, 315 + i * 11)), ...hooks];
    b.sight('cutter', -4328, 4716, 2.648); // aground up the beach from Beacon Quay
    const labels: Label[] = [];
    const water = (n: string, x: number, y: number) => labels.push({ n, x, y, k: 'water' });
    const land = (n: string, x: number, y: number) => labels.push({ n, x, y, k: 'land' });
    water('Lake Verdigris', -10500, 17900);
    water('Lake Pippin', -15100, -6900);
    water('Lantern Lake', 1500, 4600);
    water('Looking Glass Lake', 11000, 13300);
    water('Lake Whistle', 10600, -12200);
    water('Needle Strait', -5900, 1800);
    water('Bell Strait', -1800, 9500);
    water('Ratchet River', 1300, -8300);
    water('Copper Run', -16000, 8250);
    water('Glass Passage', 5700, 6700);
    water('The Narrows', 19600, -2800);
    land('Broken Whistle', 8270, -15620);
    land('Split Island', -7300, 15600);
    land('Wick Island', 1270, 1300);
    water('The Shards', 16500, 14300);
    land('Gull Island', -12500, -13200);
    land('Copper Ridge', -14100, 10500);
    land('The Dunes', -24800, -9200);
    land('Windrow', -18200, -23100);
    water('The Reeds', 13100, -19100);
    for (const { line, name } of CUTS) water(name, (line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2);

    // A wreck off the western shoal and scattered reefs on the exposed side of the islands.
    b.rock(-17600, -8820, 13, true, 'wreck');
    b.navaids.push({ n: 'Packet Wreck', x: -17480, y: -8820, k: 'yellow', b: 1 });
    const R = rng(798);
    for (const [x, y, r] of [
      [15400, 13700, 6700],
      [-15000, 18500, 5100],
      [10200, -17900, 4300],
    ]) {
      for (let i = 0; i < 350; i++) {
        const X = Math.round(x + (R() - 0.5) * r * 2),
          Y = Math.round(y + (R() - 0.5) * r * 2),
          d = -c.shoreDist(X, Y);
        if (d > 48 && d < 170 && !places.some((p) => Math.hypot(p.x - X, p.y - Y) < 620)) b.rock(X, Y, 3 + R() * 6, R() > 0.5);
      }
    }

    const off = (name: string) => ports.find((h) => h.n === name)!.pos(460);
    const routes: { k: TrafficRoute['k']; n: string; via: Pt[]; clear: number }[] = [];
    const ferry = (n: string, from: string, to: string) => routes.push({ k: 'ferry', n, via: [off(from), off(to)], clear: 32 });
    ferry('Island Mail', 'Beacon Quay', 'Wick Island');
    ferry('North Shore Express', 'Lamplight Market', 'Rivet Works');
    ferry('Cherry Car Ferry', 'Cherry Wharf', 'Spinnaker');
    ferry('Dune Line', 'Tumble Dunes', 'Breakwater Row');
    ferry('Windrow Commuter', 'Windrow Pier', 'Union Terminal');
    ferry('Quartz Packet', 'Birch End', 'Quartz Bay');
    ferry('Glass Bottom', 'Cedar Port', 'Smeltwick');
    ferry('Marsh Runner', 'Heron Marsh', 'Sandglass');
    ferry('Beach Flyer', 'Cogwheel Quay', 'Roller Beach');
    routes.push(
      { k: 'ship', n: 'The Rusty Teapot', via: [off('Ore Point'), [-16000, 8200], [-16500, -9400], off('Union Terminal')], clear: 108 },
      { k: 'ship', n: 'Copper Star', via: [off('Rivet Works'), [-1800, 9000], [-1250, 3100], off('Paper Mill')], clear: 98 },
      { k: 'ship', n: 'Lake Trader', via: [off('Red Stack'), [1300, -8300], [6300, -13500], off('East Yard')], clear: 110 },
      { k: 'ship', n: 'Silver Pike', via: [off('Smeltwick'), [19500, -2100], off('East Yard')], clear: 104 },
    );
    // The open fetch in the middle of each lake drives swell. Keep the reversing drift weak.
    const sea = (x: number, y: number) => c.shoreDist(x, y) < -1750;
    return { b, places, labels, routes, sea, tide: 0.32 };
  },
} satisfies PlaceDef;
