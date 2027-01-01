// Unit tests for C-04e: photographed PBR surface upgrades for one-off street sights.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { air } from '../src/render/real/atmosphere.ts';
import { disposeOneOffs, dressFindMesh, oneOffKitMaterial, oneOffSurfaceSet } from '../src/render/real/oneoffs-next.ts';
import { dropSurfaces } from '../src/render/real/surfaces.ts';
import { kitMaterial } from '../src/render/real/townkit.ts';
import { samplers } from './glsl.ts';

const MOST_SAMPLERS = 16;

function compile(mat: THREE.Material) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform> };
  mat.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
  return shader;
}

function assertValidShader(mat: THREE.Material, label: string) {
  const s = compile(mat);
  assert.ok(!/undefined|NaN/.test(s.vertexShader), `${label}: vertex shader contains undefined/NaN`);
  assert.ok(!/undefined|NaN/.test(s.fragmentShader), `${label}: fragment shader contains undefined/NaN`);
  const [vo, vc] = ['{', '}'].map((c) => s.vertexShader.split(c).length);
  const [fo, fc] = ['{', '}'].map((c) => s.fragmentShader.split(c).length);
  assert.equal(vo, vc, `${label}: unbalanced vertex shader braces`);
  assert.equal(fo, fc, `${label}: unbalanced fragment shader braces`);
  const used = [...new Set([...samplers(s.vertexShader), ...samplers(s.fragmentShader)])];
  assert.ok(used.length <= MOST_SAMPLERS, `${label}: ${used.length} samplers exceeds ${MOST_SAMPLERS}: ${used.join(', ')}`);
  return s;
}

function withEnv<T>(level: Level, search: string, fn: () => T): T {
  const prevLevel = drawing.level;
  const g = globalThis as unknown as { location?: unknown };
  const hadLocation = 'location' in g;
  const prevLocation = g.location;
  drawing.level = level;
  g.location = { search };
  try {
    return fn();
  } finally {
    drawing.level = prevLevel;
    if (hadLocation) g.location = prevLocation;
    else Reflect.deleteProperty(g, 'location');
  }
}

test('C-04e: strict no-op when ?look=next is off and on Light graphics', (t) => {
  t.after(() => {
    disposeOneOffs();
    dropSurfaces();
  });

  for (const [level, search] of [
    ['full', ''],
    ['balanced', ''],
    ['light', '?look=next'],
    ['light', ''],
  ] as const) {
    withEnv(level, search, () => {
      const plain = kitMaterial();
      const mat = oneOffKitMaterial();
      assert.equal(mat.customProgramCacheKey(), plain.customProgramCacheKey(), `${level}${search}: cache key unchanged`);
      assert.equal(mat.userData.oneOffDressed, undefined);
      const sPlain = compile(plain);
      const sMat = compile(mat);
      assert.equal(sMat.fragmentShader, sPlain.fragmentShader, `${level}${search}: shader identical to plain kit`);
      assert.ok(!sMat.fragmentShader.includes('void sfTake('));
      plain.dispose();
      mat.dispose();

      const set = oneOffSurfaceSet();
      assert.equal(oneOffSurfaceSet(), set, 'surface set is cached');
      for (const name of ['stone', 'brick', 'wood', 'metal', 'bronze'] as const) {
        assert.ok(set[name] instanceof THREE.MeshStandardMaterial);
        assert.equal(set[name].userData.oneOffDressed, undefined);
        const s = compile(set[name]);
        assert.ok(!s.fragmentShader.includes('void sfTake('), `${name} stays undressed on ${level}${search}`);
      }

      const group = new THREE.Group();
      const flat = new THREE.MeshStandardMaterial({ color: 0xccaa88, roughness: 0.7 });
      const origCompile = flat.onBeforeCompile;
      const origKey = flat.customProgramCacheKey();
      const child = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), flat);
      group.add(child);

      assert.equal(dressFindMesh(group), group);
      assert.equal(flat.onBeforeCompile, origCompile, 'dressFindMesh must not patch when inactive');
      assert.equal(flat.customProgramCacheKey(), origKey);
      assert.equal(flat.userData.oneOffDressed, undefined);

      child.geometry.dispose();
      flat.dispose();
    });
  }
});

test('C-04e: oneOffKitMaterial dresses vertex-coloured kit meshes cleanly under ?look=next', (t) => {
  t.after(() => {
    disposeOneOffs();
    dropSurfaces();
  });

  for (const level of ['balanced', 'full'] as const) {
    withEnv(level, '?look=next', () => {
      const plain = kitMaterial();
      const mat = oneOffKitMaterial();
      assert.ok(mat instanceof THREE.MeshStandardMaterial);
      assert.equal(mat.vertexColors, true, 'preserves vertexColors');
      assert.equal(mat.userData.oneOffDressed, true);
      assert.notEqual(mat.customProgramCacheKey(), plain.customProgramCacheKey());
      assert.match(mat.customProgramCacheKey(), /oneoff-kit$/);

      const s = assertValidShader(mat, `oneOffKitMaterial(${level})`);
      assert.equal(s.fragmentShader.split('void sfTake(').length, 2, 'single dress() injection');
      assert.ok(s.uniforms.uSfC && s.uniforms.uSfD && s.uniforms.uSfK, 'binds surface uniforms');
      assert.ok(s.fragmentShader.includes('if (uSfK > 0.0 && vG < 2.5) {'), 'guards procedural vG modes');
      assert.ok(s.fragmentShader.includes('float ooG = sfNoise('), 'injects micro-grain roughness variation');
      assert.ok(s.fragmentShader.includes('totalEmissiveRadiance +='), 'preserves townkit night emissive');

      plain.dispose();
      mat.dispose();
    });
  }
});

test('C-04e: oneOffSurfaceSet provides cached PBR materials and disposeOneOffs cleans up cleanly', (t) => {
  t.after(() => {
    disposeOneOffs();
    dropSurfaces();
  });

  withEnv('full', '?look=next', () => {
    const first = oneOffSurfaceSet();
    const second = oneOffSurfaceSet();
    assert.equal(first, second, 'repeated calls return cached surface set');

    const keys = new Set<string>();
    const disposed: string[] = [];
    for (const name of ['stone', 'brick', 'wood', 'metal', 'bronze'] as const) {
      const mat = first[name];
      assert.ok(mat instanceof THREE.MeshStandardMaterial);
      assert.equal(mat.userData.oneOffDressed, true);
      keys.add(mat.customProgramCacheKey());

      const s = assertValidShader(mat, `oneOffSurfaceSet.${name}`);
      assert.equal(s.fragmentShader.split('void sfTake(').length, 2);
      assert.ok(s.uniforms.uSfC && s.uniforms.uSfD && s.uniforms.uSfK);
      assert.ok(s.fragmentShader.includes('float ooG = sfNoise('));

      const origDispose = mat.dispose.bind(mat);
      mat.dispose = () => {
        disposed.push(name);
        origDispose();
      };
    }
    assert.equal(keys.size, 5, 'each curated surface has a distinct shader program cache key');

    disposeOneOffs();
    assert.deepEqual(disposed.sort(), ['brick', 'bronze', 'metal', 'stone', 'wood']);

    const rebuilt = oneOffSurfaceSet();
    assert.notEqual(rebuilt, first, 'rebuilds cleanly after disposal');
    assert.notEqual(rebuilt.stone, first.stone);
  });
});

test('C-04e: dressFindMesh upgrades eligible children, preserves glows/vertexColors/transforms, and skips ineligible meshes', (t) => {
  t.after(() => {
    disposeOneOffs();
    dropSurfaces();
  });

  withEnv('full', '?look=next', () => {
    const root = new THREE.Group();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    // 1. Plain vertex-coloured kit mesh (e.g. static sight)
    const kitMat = kitMaterial();
    const staticMesh = new THREE.Mesh(boxGeo, kitMat);
    staticMesh.position.set(3, 1.5, -4);
    root.add(staticMesh);

    // 2. Animated child with emissive glow + custom transform
    const moverGroup = new THREE.Group();
    moverGroup.position.set(1, 2, 3);
    moverGroup.rotation.set(0.2, 0.4, 0.1);
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xd9a05b,
      roughness: 0.4,
      metalness: 0.5,
      emissive: new THREE.Color(0xffaa33),
      emissiveIntensity: 1.4,
    });
    const moverMesh = new THREE.Mesh(boxGeo, glowMat);
    moverMesh.userData.animHook = 'keep-me';
    moverGroup.add(moverMesh);
    root.add(moverGroup);

    // 3. Multi-material mesh (matte + metallic)
    const matteMat = new THREE.MeshStandardMaterial({ color: 0x808078, roughness: 0.85 });
    const shinyMat = new THREE.MeshStandardMaterial({ color: 0x224466, roughness: 0.35, metalness: 0.1 });
    const multiMesh = new THREE.Mesh(boxGeo, [matteMat, shinyMat]);
    root.add(multiMesh);

    // 4. Ineligible materials: street floor, transparent glass, texture-mapped, MeshBasicMaterial
    const streetMat = air(new THREE.MeshStandardMaterial({ roughness: 0.92 }), 'town-street');
    const streetKeyBefore = streetMat.customProgramCacheKey();
    const floorMesh = new THREE.Mesh(boxGeo, streetMat);

    const glassMat = new THREE.MeshStandardMaterial({ color: 0x88ccff, transparent: true, opacity: 0.4 });
    const glassMesh = new THREE.Mesh(boxGeo, glassMat);

    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const mappedMat = new THREE.MeshStandardMaterial({ map: tex });
    const mappedMesh = new THREE.Mesh(boxGeo, mappedMat);

    const basicMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const basicMesh = new THREE.Mesh(boxGeo, basicMat);

    root.add(floorMesh, glassMesh, mappedMesh, basicMesh);

    // First pass upgrades eligible materials
    dressFindMesh(root);

    // Eligible materials upgraded & valid
    for (const [label, m] of [
      ['kitMat', kitMat],
      ['glowMat', glowMat],
      ['matteMat', matteMat],
      ['shinyMat', shinyMat],
    ] as const) {
      assert.equal(m.userData.oneOffDressed, true, `${label} dressed`);
      const s = assertValidShader(m, label);
      assert.equal(s.fragmentShader.split('void sfTake(').length, 2, `${label} dressed once`);
      assert.ok(s.uniforms.uSfC && s.uniforms.uSfD && s.uniforms.uSfK);
    }

    // Preserved properties & animation hierarchy
    assert.equal(kitMat.vertexColors, true);
    assert.equal(glowMat.emissive.getHex(), 0xffaa33);
    assert.equal(glowMat.emissiveIntensity, 1.4);
    assert.equal(glowMat.metalness, 0.5);
    assert.deepEqual(moverGroup.position.toArray(), [1, 2, 3]);
    assert.equal(moverMesh.userData.animHook, 'keep-me');
    assert.ok(compile(kitMat).fragmentShader.includes('if (uSfK > 0.0 && vG < 2.5) {'));

    // Ineligible materials untouched
    assert.equal(streetMat.userData.oneOffDressed, undefined);
    assert.equal(streetMat.customProgramCacheKey(), streetKeyBefore);
    assert.equal(glassMat.userData.oneOffDressed, undefined);
    assert.equal(mappedMat.userData.oneOffDressed, undefined);
    assert.equal(basicMat.userData.oneOffDressed, undefined);

    // Idempotent second pass (no double-dressing)
    const kitKeyOnce = kitMat.customProgramCacheKey();
    const glowKeyOnce = glowMat.customProgramCacheKey();
    dressFindMesh(root);
    assert.equal(kitMat.customProgramCacheKey(), kitKeyOnce);
    assert.equal(glowMat.customProgramCacheKey(), glowKeyOnce);
    assert.equal(compile(kitMat).fragmentShader.split('void sfTake(').length, 2);

    boxGeo.dispose();
    tex.dispose();
    for (const m of [kitMat, glowMat, matteMat, shinyMat, streetMat, glassMat, mappedMat, basicMat]) m.dispose();
  });
});
