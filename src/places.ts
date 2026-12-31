// The places you can sail. The list is places.json, which tools/bake-place.ts keeps; the files it names are in public/data/.
import list from './places.json' with { type: 'json' };

export interface PlaceInfo {
  id: string; name: string; /** One line for the menu. */ about: string; /** The harbour a first trip starts from, and the ones offered first. */ start: string; favourites: string[];
  /** Not in the menu yet when false, but `?place=<id>` opens it. */ ready: boolean; /** Signature water palette tag (`W-04e`). */ water?: string; credit: string; map: string; bin: string; city: string; land: string; landSmall: string; /** Its small streets. Not every place has them. */ streets?: string;
}
export const PLACES: readonly PlaceInfo[] = list;
export const FIRST = PLACES[0];
export const placeInfo = (id: string | null | undefined): PlaceInfo => PLACES.find((p) => p.id === id) ?? FIRST;
/** What a setting that belongs to one place is stored under. The first place keeps the plain names, which older saves use. */
export const keyFor = (p: PlaceInfo, k: string) => (p === FIRST ? k : `${k}.${p.id}`);
