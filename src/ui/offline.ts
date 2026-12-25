// Which places are saved on this device. The service worker (vite.config.ts) keeps each one it has been asked for in a cache called "places".
import type { PlaceInfo } from '../places.ts';

/** True if everything needed to sail there is among `urls`. The simple view needs only the chart; the real one needs the land and the city too. */
export function isSaved(p: Pick<PlaceInfo, 'map' | 'bin' | 'city' | 'land' | 'landSmall'>, urls: readonly string[], real: boolean): boolean {
  const have = new Set(urls.map((u) => new URL(u, 'http://x/').pathname.split('/data/')[1])); return have.has(p.map) && have.has(p.bin) && (!real || (have.has(p.city) && (have.has(p.land) || have.has(p.landSmall))));
}
/** The files saved on this device, or null where nothing can be: no service worker, or no storage. */
export async function savedFiles(): Promise<string[] | null> {
  try { if (!('caches' in globalThis) || !navigator.serviceWorker?.controller) return null; return (await (await caches.open('places')).keys()).map((r) => r.url); } catch { return null; }
}
export interface Badge { p: PlaceInfo; b: HTMLButtonElement; tag: HTMLElement }
/** Says which places are on this device, and shuts the others while there is no connection. */
export async function markSaved(badges: readonly Badge[], here: PlaceInfo, real: boolean) {
  const have = await savedFiles(), off = !navigator.onLine;
  for (const { p, b, tag } of badges) { const saved = !!have && isSaved(p, have, real); tag.textContent = saved ? 'Saved for offline' : off && p.id !== here.id ? 'Needs a connection' : ''; tag.className = saved ? 'kept saved' : 'kept'; b.disabled = off && !saved && p.id !== here.id; }
}
