// The maps, read from the same files the game downloads. Each is read the first time somebody sails there and shared by every room.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PLACES } from '../src/places.ts';
import { unpack, type World } from '../src/sim/world.ts';

const DIRS = ['../public/data/', '../dist/data/'].map(d => new URL(d, import.meta.url));
const had = new Map<string, World | null>();

/** Null when the files are missing or broken. The room still works, but then every player has a world of their own. */
export function loadWorld(place: string): World | null {
  const hit = had.get(place);
  if (hit !== undefined) return hit;
  let world: World | null = null;
  try {
    const info = PLACES.find(p => p.id === place), dir = info && DIRS.find(d => existsSync(new URL(info.id + '.bin', d)));
    if (!info || !dir) throw new Error('public/data has no map for it');
    world = unpack(JSON.parse(readFileSync(new URL(info.id + '.json', dir), 'utf8')), new Uint8Array(gunzipSync(readFileSync(new URL(info.id + '.bin', dir)))));
  } catch (error) { console.error('Players in ' + place + ' will not share one world:', error instanceof Error ? error.message : error); }
  had.set(place, world);
  return world;
}
