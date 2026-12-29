// What somebody looks like: the player's own character, and the strangers who want a lift.
export const NEW_HATS = ['cap', 'bucket', 'sailor', 'pirate', 'cowboy', 'tophat', 'crown', 'party', 'viking', 'headphones'] as const; export type NewHat = (typeof NEW_HATS)[number];
/** Everything else that can be chosen, by name. The first of each is how Sock Boy has always looked. */
export const WEAR = {
  /** Which way the toe of the sock flops. */ toe: ['side', 'left', 'back', 'front', 'up'], /** The knit of the head. */ weave: ['plain', 'hoops', 'dots', 'diamonds', 'twotone'],
  eyes: ['buttons', 'googly', 'sleepy', 'crosses'], brows: ['soft', 'cheeky', 'stern', 'none'], mouth: ['smile', 'grin', 'smirk', 'flat', 'oh', 'tongue'], fuzz: ['none', 'moustache', 'handlebar', 'goatee', 'beard'],
  specs: ['none', 'shades', 'round', 'aviators', 'hearts', 'goggles', 'patch', 'monocle'],
  top: ['jacket', 'tee', 'polo', 'shirt', 'sweater', 'sailor'], sleeves: ['short', 'long', 'none'], pattern: ['plain', 'stripes', 'band', 'dots', 'flowers', 'anchor'], over: ['none', 'lifevest', 'blazer', 'waistcoat', 'slicker'],
  bottom: ['trousers', 'shorts', 'overalls'], shoes: ['sneakers', 'boots', 'loafers', 'flipflops', 'none'], neck: ['none', 'bandana', 'scarf', 'tie', 'bow', 'chain', 'lei'],
} as const;
export type Wear = { [K in keyof typeof WEAR]: (typeof WEAR)[K][number] } & { /** Blushing cheeks. */ blush: boolean; watch: boolean; /** Socks on his feet as well, to match. */ socks: boolean; /** The colour of the pattern and collar. */ top2: number; /** Eyes. */ eyec: number; /** The hat, or -1 for the colour it comes in. */ hatc: number; overc: number; shoec: number; neckc: number };
export interface Look { head: 'sock' | 'person'; skin: number; hair: number; eyes: number; style: 'short' | 'long' | 'bun' | 'curly' | 'bald'; beard: boolean; glasses: boolean; /** `hood` is a hoodie with the hood up, in the colour of the top. The editor doesn't offer it. */ hat: 'none' | 'captain' | 'beanie' | 'sun' | 'hood' | NewHat; sock: number; stripe: number; stripe2: number; top: number; legs: number; build: number; height: number; /** The rest of the wardrobe. Without it somebody is dressed the plain way. */ wear?: Wear }
export const SKINS = [0xf2c9a8, 0xdfa67e, 0xc08457, 0x99613c, 0x6d4128, 0x452a1c], HAIRS = [0x15110f, 0x3b2417, 0x6e4425, 0xb07a3a, 0xdcb978, 0x9c3f1f, 0x9a9a9c, 0x2f6fd6];
export const SOCKS = [0xf3ead8, 0x8d9198, 0x23262d, 0x2f6b4f, 0xe7a9b8, 0xe9b949, 0x7a5ab8, 0x4aa3d8], STRIPES = [0xe23a2b, 0x2f7bff, 0xf0a020, 0x2a9d5c, 0x16181d, 0xd9679a];
/** For whoever finds the artifact. */
export const GOLD = 0xffc62e;
export const CLOTHES = [0xf4f2ec, 0x20242c, 0x1f3a63, 0x2f7bff, 0xc2402f, 0xe9b949, 0x2f6b4f, 0x8b5fbf], TROUSERS = [0x2a3547, 0x16181d, 0xc9b48f, 0x6b7078, 0x5a3d2b, 0xe9e4d8];
export const SOCK_BOY: Look = { head: 'sock', skin: SKINS[1], hair: HAIRS[1], eyes: 0x4a3220, style: 'short', beard: false, glasses: false, hat: 'none', sock: SOCKS[0], stripe: STRIPES[0], stripe2: STRIPES[1], top: CLOTHES[2], legs: TROUSERS[2], build: 1, height: 1 };
const KINDS = { head: ['sock', 'person'], style: ['short', 'long', 'bun', 'curly', 'bald'], hat: ['none', 'captain', 'beanie', 'sun', 'hood', ...NEW_HATS] } as const;
export const PLAIN: Wear = { ...(Object.fromEntries(Object.entries(WEAR).map(([k, l]) => [k, l[0]])) as { [K in keyof typeof WEAR]: (typeof WEAR)[K][number] }), blush: false, watch: false, socks: false, top2: 0xf4f2ec, eyec: 0x151820, hatc: -1, overc: 0x20242c, shoec: 0xf4f1ea, neckc: 0xc2402f };
/** What somebody has on, with the plain choice wherever nothing was picked. */
export const wearOf = (l: Look): Wear => ({ ...PLAIN, ...l.wear });
function readWear(j: Record<string, unknown>): Wear { const w = { ...PLAIN } as Record<string, unknown>; for (const k of Object.keys(PLAIN)) { const v = j[k], list = (WEAR as Record<string, readonly unknown[]>)[k]; if (list ? list.includes(v) : typeof v === 'boolean' ? typeof w[k] === 'boolean' : typeof v === 'number' && typeof w[k] === 'number' && Number.isInteger(v) && v >= (k === 'hatc' ? -1 : 0) && v <= 0xffffff) w[k] = v; } return w as Wear; }
/** Colours for cloth in the character editor. */
export const DYES = [0xf4f2ec, 0xb9bec6, 0x6b7078, 0x20242c, 0x1f3a63, 0x2f7bff, 0x5cc4d6, 0x2f6b4f, 0x8bbf5a, 0xe9b949, 0xe8772e, 0xc2402f, 0x8c2236, 0xd9679a, 0x8b5fbf, 0xc9b48f, 0x8a5a34], YARNS = [0xf3ead8, 0xffffff, 0x8d9198, 0x23262d, 0x2f6b4f, 0x9ccf8f, 0xe7a9b8, 0xe9b949, 0xe8772e, 0xb8402f, 0x7a5ab8, 0x4aa3d8, 0x8a5a34], ACCENTS = [0xe23a2b, 0x2f7bff, 0xf0a020, 0x2a9d5c, 0x16181d, 0xd9679a, 0xf4f2ec, 0x7a5ab8, 0x3cc0c0];
/** Ready-made outfits. Each starts from plain clothes; his sock and face stay his own. */
export const OUTFITS: readonly (readonly [string, Partial<Look>, Partial<Wear>])[] = [
  ['Classic', { top: CLOTHES[2], legs: TROUSERS[2] }, {}],
  ['Captain', { hat: 'captain', top: 0xf4f2ec, legs: 0xf4f2ec }, { top: 'shirt', over: 'blazer', overc: 0x1f3a63, neck: 'tie', neckc: 0x20242c, shoes: 'loafers', shoec: 0x5a3d2b }],
  ['Deckhand', { hat: 'sailor', top: 0xf4f2ec, legs: 0x1f3a63 }, { top: 'sailor', top2: 0x1f3a63, sleeves: 'long' }],
  ['Fisherman', { hat: 'bucket', top: 0x6b7078, legs: 0x2f6b4f }, { top: 'sweater', sleeves: 'long', over: 'slicker', overc: 0xe9b949, hatc: 0xe9b949, shoes: 'boots', shoec: 0x2f6b4f }],
  ['Holiday', { hat: 'sun', top: 0x5cc4d6, legs: 0xc9b48f }, { top: 'shirt', pattern: 'flowers', top2: 0xf4f2ec, bottom: 'shorts', shoes: 'flipflops', shoec: 0xe8772e, neck: 'lei', neckc: 0xd9679a, specs: 'shades' }],
  ['Pirate', { hat: 'pirate', top: 0xf4f2ec, legs: 0x20242c }, { top: 'tee', pattern: 'stripes', top2: 0xc2402f, sleeves: 'long', over: 'waistcoat', overc: 0x20242c, neck: 'bandana', neckc: 0xc2402f, specs: 'patch', shoes: 'boots', shoec: 0x5a3d2b }],
  ['Safety first', { hat: 'cap', top: 0x2f7bff, legs: 0x20242c }, { top: 'polo', over: 'lifevest', overc: 0xe8772e, bottom: 'shorts', socks: true }],
  ['Farmhand', { hat: 'cowboy', top: 0xc2402f, legs: 0x1f3a63 }, { top: 'tee', pattern: 'band', top2: 0xf4f2ec, bottom: 'overalls', shoes: 'boots', shoec: 0x8a5a34 }],
  ['Black tie', { hat: 'tophat', top: 0xf4f2ec, legs: 0x20242c }, { top: 'shirt', over: 'blazer', overc: 0x20242c, neck: 'bow', neckc: 0x20242c, specs: 'monocle', shoes: 'loafers', shoec: 0x20242c, watch: true }],
  ['Birthday', { hat: 'party', top: 0x8b5fbf, legs: 0xf4f2ec }, { top: 'tee', pattern: 'dots', top2: 0xe9b949, neck: 'bow', neckc: 0xe9b949, shoec: 0xd9679a }],
  ['Raider', { hat: 'viking', top: 0x8a5a34, legs: 0x5a3d2b }, { top: 'sweater', sleeves: 'long', over: 'waistcoat', overc: 0x5a3d2b, shoes: 'boots', shoec: 0x5a3d2b }],
  ['Off duty', { hat: 'headphones', top: 0x2f6b4f, legs: 0x6b7078 }, { top: 'tee', pattern: 'band', top2: 0xf4f2ec, bottom: 'shorts', shoes: 'none', socks: true, neck: 'chain' }],
];
export const dress = (l: Look, [, o, w]: (typeof OUTFITS)[number]): Look => { const { toe, weave, eyes, eyec, brows, mouth, fuzz, blush } = wearOf(l); return Object.assign(l, { hat: 'none' }, o, { wear: { ...PLAIN, toe, weave, eyes, eyec, brows, mouth, fuzz, blush, ...w } }); };
/** Anything at all, for the Surprise me button. The gold sock is left out. */
export function surprise(l: Look, R: () => number): Look {
  const pick = <T>(a: readonly T[]) => a[Math.floor(R() * a.length)], some = <T>(a: readonly T[], k: number) => (R() < k ? pick(a) : a[0]), w = { ...PLAIN } as Record<string, unknown>; for (const [k, a] of Object.entries(WEAR)) w[k] = some(a as readonly string[], ['specs', 'neck', 'over', 'fuzz', 'weave'].includes(k) ? 0.5 : 0.8);
  for (const k of ['top2', 'overc', 'shoec', 'neckc']) w[k] = pick(DYES); Object.assign(w, { blush: R() < 0.25, watch: R() < 0.3, socks: R() < 0.5, eyec: pick([0x151820, ...DYES.slice(3, 9)]) });
  return Object.assign(l, { hat: R() < 0.2 ? 'none' : pick(['captain', 'beanie', 'sun', ...NEW_HATS] as const), sock: pick(YARNS), stripe: pick(ACCENTS), stripe2: pick(ACCENTS), top: pick(DYES), legs: pick(DYES), hair: pick(HAIRS), wear: w as Wear });
}
/** The player: a saved character, always with the sock on. The ordinary heads are put away for now, but whatever was chosen for one is kept. */
export const player = (s: string | null): Look => ({ ...readLook(s), head: 'sock' });
/** A saved character, with anything missing or unreadable put back to Sock Boy's. */
export function readLook(s: string | null): Look { const o: Look = { ...SOCK_BOY }; try { const j = JSON.parse(s ?? '{}') as Record<string, unknown>; for (const k of Object.keys(o) as (keyof Look)[]) if (typeof j[k] === typeof o[k]) if (!(k in KINDS) || (KINDS as Record<string, readonly unknown[]>)[k].includes(j[k])) (o as unknown as Record<string, unknown>)[k] = j[k]; if (j.wear && typeof j.wear === 'object') (o as Look).wear = readWear(j.wear as Record<string, unknown>); } catch { /* keep the default */ } return o; }
/** Somebody new. `R` gives numbers from 0 to 1. */
export function stranger(R: () => number): Look {
  const pick = <T>(a: readonly T[]) => a[Math.floor(R() * a.length)], style = pick(['short', 'short', 'long', 'long', 'bun', 'curly', 'curly', 'bald'] as const);
  const skin = pick(SKINS), wish = pick(HAIRS.slice(0, 7)), hair = SKINS.indexOf(skin) > 2 && HAIRS.indexOf(wish) > 2 && wish !== HAIRS[6] ? HAIRS[HAIRS.indexOf(wish) - 3] : wish; // fair and red hair go with fair skin
  return { ...SOCK_BOY, head: 'person', skin, hair, eyes: pick([0x3a2415, 0x5a3a20, 0x3f6a4a, 0x3f6d95]), style, beard: (style === 'short' || style === 'bald') && R() < 0.4, glasses: R() < 0.3, hat: R() < 0.12 ? 'beanie' : R() < 0.2 ? 'sun' : 'none', stripe: pick(STRIPES), top: pick(CLOTHES), legs: pick(TROUSERS), build: 0.92 + R() * 0.22, height: 0.93 + R() * 0.12 };
}
