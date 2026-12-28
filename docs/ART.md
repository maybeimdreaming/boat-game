# Real surfaces and models

`src/render/real/art.ts` fetches textures (KTX2) and models (glTF with meshopt) from `public/art` when something first asks for them. Nothing waits for them: a material keeps the look it has in code, and the surface fades in once it is there. The service worker keeps each file after its first use, so it works offline from then on.

## A surface on a material

```ts
air(new THREE.MeshStandardMaterial(), 'bark', (s) => {
  // your own shader changes first
  wear(s, 'bark', { colour: 'grain', bump: 1.2 });
});
```

- Laid on from three sides by its place in the world, so the shape needs no texture coordinates. For things that move, or that need the picture to run a certain way, give `at`: GLSL for a place in metres, such as `'vMapUv * 2.0'`.
- `where` is GLSL for how much shows, 0 to 1. `colour: 'grain'` keeps the material's own colour and takes only light and dark from the picture.
- Put the surface's name in the key you give `air()`.
- Several can go on one material. Each takes two texture units, and a material has 16, of which the world's own light and shade use several.
- Light graphics skip all of it: the code look has to stand on its own there.

## A model

```ts
const g = await model('sedan');   // the version for this machine, or null: then keep what was there
if (g) scene.add(g.clone());
```

`whole(g)` makes one geometry of it for an `InstancedMesh`. Its `aK` says which material each corner had, by the `k` in that material's extras.

## Adding some

Only CC0, public domain or our own. Nothing that needs credit.

1. Add a line to `tools/art/list.mjs`.
2. `npm i --no-save ktx2-encoder sharp`, then `node tools/art/build.mjs`.
3. That also writes `art-list.ts` and `public/art/SOURCES.txt`. Run `node --test test/art.test.ts`.

Full gets 1024 pixels, Balanced 512. A place may add 25 MB on Full and 8 MB on Balanced, all surfaces and models together.
