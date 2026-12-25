// What somebody looks like: the player's own character, and the strangers who want a lift.
export interface Look { head: 'sock' | 'person'; skin: number; hair: number; eyes: number; style: 'short' | 'long' | 'bun' | 'curly' | 'bald'; beard: boolean; glasses: boolean; /** `hood` is a hoodie with the hood up, in the colour of the top. The editor doesn't offer it. */ hat: 'none' | 'captain' | 'beanie' | 'sun' | 'hood'; sock: number; stripe: number; stripe2: number; top: number; legs: number; build: number; height: number }
export const SKINS = [0xf2c9a8, 0xdfa67e, 0xc08457, 0x99613c, 0x6d4128, 0x452a1c], HAIRS = [0x15110f, 0x3b2417, 0x6e4425, 0xb07a3a, 0xdcb978, 0x9c3f1f, 0x9a9a9c, 0x2f6fd6];
export const SOCKS = [0xf3ead8, 0x8d9198, 0x23262d, 0x2f6b4f, 0xe7a9b8, 0xe9b949, 0x7a5ab8, 0x4aa3d8], STRIPES = [0xe23a2b, 0x2f7bff, 0xf0a020, 0x2a9d5c, 0x16181d, 0xd9679a];
/** For whoever finds the artifact. */
export const GOLD = 0xffc62e;
export const CLOTHES = [0xf4f2ec, 0x20242c, 0x1f3a63, 0x2f7bff, 0xc2402f, 0xe9b949, 0x2f6b4f, 0x8b5fbf], TROUSERS = [0x2a3547, 0x16181d, 0xc9b48f, 0x6b7078, 0x5a3d2b, 0xe9e4d8];
export const SOCK_BOY: Look = { head: 'sock', skin: SKINS[1], hair: HAIRS[1], eyes: 0x4a3220, style: 'short', beard: false, glasses: false, hat: 'none', sock: SOCKS[0], stripe: STRIPES[0], stripe2: STRIPES[1], top: CLOTHES[2], legs: TROUSERS[2], build: 1, height: 1 };
const KINDS = { head: ['sock', 'person'], style: ['short', 'long', 'bun', 'curly', 'bald'], hat: ['none', 'captain', 'beanie', 'sun', 'hood'] } as const;
/** A saved character, with anything missing or unreadable put back to Sock Boy's. */
export function readLook(s: string | null): Look { const o = { ...SOCK_BOY }; try { const j = JSON.parse(s ?? '{}') as Record<string, unknown>; for (const k of Object.keys(o) as (keyof Look)[]) if (typeof j[k] === typeof o[k]) if (!(k in KINDS) || (KINDS as Record<string, readonly unknown[]>)[k].includes(j[k])) (o as Record<string, unknown>)[k] = j[k]; } catch { /* keep the default */ } return o; }
/** Somebody new. `R` gives numbers from 0 to 1. */
export function stranger(R: () => number): Look {
  const pick = <T>(a: readonly T[]) => a[Math.floor(R() * a.length)], style = pick(['short', 'short', 'long', 'long', 'bun', 'curly', 'curly', 'bald'] as const);
  return { ...SOCK_BOY, head: 'person', skin: pick(SKINS), hair: pick(HAIRS.slice(0, 7)), eyes: pick([0x3a2415, 0x5a3a20, 0x3f6a4a, 0x3f6d95]), style, beard: (style === 'short' || style === 'bald') && R() < 0.4, glasses: R() < 0.3, hat: R() < 0.12 ? 'beanie' : R() < 0.2 ? 'sun' : 'none', stripe: pick(STRIPES), top: pick(CLOTHES), legs: pick(TROUSERS), build: 0.92 + R() * 0.22, height: 0.93 + R() * 0.12 };
}
