// The twelve fixed views every change to the graphics is judged by. `boat` is where she lies: x, y and heading in degrees; the
// camera `at` and what it looks `to` are metres to starboard, ahead and up from her, or, with `world`, a place on the map and
// metres above the ground there. The first four match the owner's reference pictures.
export const VIEWS = [
  { id: 'open-sea', about: 'reference: open water in a breeze', place: 'flamingo', hour: 10.5, weather: 'changing', boat: 'runabout', find: 'sea', h: 60, kn: 14, at: [-9, -16, 4.2], to: [3, 14, 0.8], fov: 55 },
  { id: 'at-speed', about: 'reference: the boats, close', place: 'flamingo', hour: 15, weather: 'fair', boat: 'runabout', find: 'sea', h: 200, kn: 25, at: [8.5, 7.5, 2.4], to: [0, -1, 0.8], fov: 45 },
  { id: 'night-street', about: 'reference: the night city square', place: 'empire-harbor', hour: 21.5, weather: 'fair', boat: 'yacht', world: true, find: 'street', near: [2085, 3110], up: 2.2, fov: 60 },
  { id: 'forest', about: 'reference: the misty forest', place: 'foghorn', hour: 8, weather: 'fair', boat: 'yacht', world: true, find: 'forest', up: 2.2, fov: 60 },
  { id: 'dusk-dock', place: 'foghorn', hour: 18.6, weather: 'fair', boat: 'yacht', dock: true, at: [-13, -13, 5.5], to: [0, 3, 1.5], fov: 50 },
  { id: 'flamingo-street', place: 'flamingo', hour: 14, weather: 'fair', boat: 'yacht', world: true, find: 'street', up: 3, fov: 60 },
  { id: 'flamingo-shore', place: 'flamingo', hour: 11, weather: 'fair', boat: 'catamaran', find: 'shore', kn: 0, at: [-14, -20, 9], to: [2, 20, 0], fov: 55 },
  { id: 'skyline', place: 'empire-harbor', hour: 17.6, weather: 'fair', boat: 'yacht', dock: true, at: [10, -60, 16], to: [0, 60, 14], fov: 55 },
  { id: 'leaks-harbor', place: 'great-leaks', hour: 13, weather: 'fair', boat: 'launch', dock: true, at: [16, -16, 6], to: [0, 6, 1.5], fov: 52 },
  { id: 'storm', place: 'foghorn', hour: 16, weather: 'squalls', boat: 'launch', find: 'sea', h: 300, kn: 12, at: [-10, -15, 4], to: [2, 12, 1], fov: 55 },
  { id: 'night-harbor', place: 'empire-harbor', hour: 22, weather: 'fair', boat: 'yacht', dock: true, at: [-13, -13, 5.5], to: [0, 3, 1.5], fov: 50 },
  { id: 'leaks-fog', place: 'great-leaks', hour: 6.6, weather: 'fog', boat: 'runabout', find: 'shore', kn: 8, at: [-7, -12, 3.5], to: [2, 14, 1], fov: 52 },
];
