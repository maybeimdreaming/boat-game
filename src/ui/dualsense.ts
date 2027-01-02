// What a DualSense is told, byte by byte. Nothing here talks to anything: dslink.ts does the sending and feel.ts decides what to say.
// The layout is the one Sony's own driver in the Linux kernel uses (drivers/hid/hid-playstation.c, struct dualsense_output_report_common, and the
// checksum in dualsense_send_output_report). The kernel leaves the trigger bytes unnamed. SDL gives their place (SDL_hidapi_ps5.c,
// DS5EffectsState_t), and their contents are the four official effects as packed by dualsensectl (main.c) and Nielk1's TriggerEffectGenerator.
// Only the triggers and the two shakers are ever switched on. The lights, sound, microphone, power and everything kept in the controller stay as they
// are, because each has a bit of its own that says "change this", and those bits stay at nothing. Feature reports, where settings live, are never used.

export const SONY = 0x054c, DUALSENSE = 0x0ce6, EDGE = 0x0df2;
/** A DualSense by the name the browser gives it, and not a DualShock. */
export const isDualSense = (id: string) => /dualsense/i.test(id) || (/054c/i.test(id) && /0ce6|0df2/i.test(id));

/** How far along a trigger something happens: ten zones, 0 at rest and 9 right down. */
export const ZONES = 10;
/** What one trigger does: a kind and ten numbers. */
export type Effect = Uint8Array;
const MODE = { off: 0x05, push: 0x21, click: 0x25, buzz: 0x26 } as const;
const effect = (mode: number) => { const e = new Uint8Array(11); e[0] = mode; return e; };
/** Loose, as if nothing had ever been asked of it. */
export const LOOSE: Effect = effect(MODE.off);

/** Two bytes saying which zones do anything, then three bits for each saying how much. Strengths run from 0, nothing, to 8. */
function zoned(mode: number, zones: readonly number[]): Effect {
  const e = effect(mode); let on = 0, much = 0;
  for (let i = 0; i < ZONES; i++) { const s = Math.min(8, Math.max(0, Math.round(zones[i] || 0))); if (!s) continue; on |= 1 << i; much |= (s - 1) << (3 * i); }
  if (!on) return LOOSE; e[1] = on & 255; e[2] = on >> 8; for (let i = 0; i < 4; i++) e[3 + i] = (much >>> (8 * i)) & 255; return e;
}
/** Pushes back, by a different amount in each zone. */
export const push = (zones: readonly number[]): Effect => zoned(MODE.push, zones);
/** Shakes `hz` times a second while it is held in a zone that isn't 0. */
export function buzz(zones: readonly number[], hz: number): Effect { const e = zoned(MODE.buzz, zones), f = Math.min(255, Math.max(0, Math.round(hz))); if (e === LOOSE || !f) return LOOSE; e[9] = f; return e; }
/** Holds from zone `from` (2 to 7) and gives way with a click at `to` (up to 8). */
export function click(from: number, to: number, strength: number): Effect {
  const s = Math.min(8, Math.round(strength)), a = Math.min(7, Math.max(2, Math.round(from))), b = Math.min(8, Math.max(a + 1, Math.round(to))); if (!(s > 0)) return LOOSE;
  const e = effect(MODE.click), at = (1 << a) | (1 << b); e[1] = at & 255; e[2] = at >> 8; e[3] = s - 1; return e;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
/** The ordinary CRC-32, over some first bytes and then `n` bytes of `data`. */
export function crc32(first: readonly number[], data: Uint8Array, n = data.length): number { let c = 0xffffffff; for (const b of first) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); for (let i = 0; i < n; i++) c = TABLE[(c ^ data[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }

export type Wire = 'cable' | 'bluetooth';
/** The number each kind of report goes by, and how many bytes come after it. */
export const REPORT = { cable: { id: 0x02, size: 47 }, bluetooth: { id: 0x31, size: 77 } } as const;
/** `valid_flag0`: which parts of a report count. */
const SHAKE = 0x03, RIGHT = 0x04, LEFT = 0x08;
/** Everything that can be asked of it at once. Shakers run from 0 to 1: `low` is the heavy one on the left, `high` the light one on the right. `shake` false leaves them alone. */
export interface Ask { right: Effect; left: Effect; low: number; high: number; shake: boolean }

/** The report without its number in front, as a browser wants it. `size` is what the controller says it takes by cable; `seq` counts up for each one over Bluetooth. */
export function report(wire: Wire, a: Ask, seq = 0, size: number = REPORT.cable.size): Uint8Array<ArrayBuffer> {
  const air = wire === 'bluetooth', d = new Uint8Array(air ? REPORT.bluetooth.size : Math.max(REPORT.cable.size, size)), at = air ? 2 : 0, level = (v: number) => Math.round(Math.min(1, Math.max(0, v || 0)) * 127); // half of 255: this way of shaking is twice as strong as others, says SDL
  if (air) { d[0] = (seq & 15) << 4; d[1] = 0x10; }
  d[at] = RIGHT | LEFT | (a.shake ? SHAKE : 0); if (a.shake) { d[at + 2] = level(a.high); d[at + 3] = level(a.low); } d.set(a.right, at + 10); d.set(a.left, at + 21);
  if (air) { const c = crc32([0xa2, REPORT.bluetooth.id], d, d.length - 4); for (let i = 0; i < 4; i++) d[d.length - 4 + i] = (c >>> (8 * i)) & 255; }
  return d;
}

/** The parts of a WebHID device's own description that matter here. */
export interface Item { reportSize?: number; reportCount?: number }
export interface Shape { outputReports?: readonly { reportId?: number; items?: readonly Item[] }[] }
/** Whether it is on a cable or on Bluetooth, which it gives away by the reports it takes. Null for anything else, and then nothing is ever sent. */
export function wireOf(shapes: readonly Shape[]): { wire: Wire; size: number } | null {
  const size = (id: number) => { for (const s of shapes) for (const r of s.outputReports ?? []) if (r.reportId === id) return (r.items ?? []).reduce((n, i) => n + (i.reportSize ?? 0) * (i.reportCount ?? 0), 0) / 8; return 0; };
  const c = size(REPORT.cable.id), b = size(REPORT.bluetooth.id); if (c >= REPORT.cable.size && c <= 63) return { wire: 'cable', size: c }; return b === REPORT.bluetooth.size ? { wire: 'bluetooth', size: b } : null;
}
