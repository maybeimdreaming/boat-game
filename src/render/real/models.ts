import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { air } from './atmosphere.ts';
import { next } from '../look.ts';

/** One library per scene. Clones share materials and geometry until dispose. */
export function models(renderer: T.WebGLRenderer) {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const textures = new KTX2Loader().detectSupport(renderer);
  const cache = new Map<string, Promise<T.Group>>();
  async function read(name: 'car' | 'dock') {
    const { scene } = await gltf.loadAsync('./models/' + name + '.glb');
    const wood = name === 'dock' ? await textures.loadAsync('./models/teak.ktx2') : null;
    if (wood) {
      wood.wrapS = wood.wrapT = T.RepeatWrapping;
      wood.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      wood.magFilter = T.LinearFilter;
      wood.minFilter = T.LinearMipmapLinearFilter;
    }
    scene.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      const m = o.material as T.MeshStandardMaterial;
      if (wood && m.name === 'teak') {
        m.map = wood;
        m.color.set(0xffffff);
        m.transparent = false;
        air(m, 'pier', s => {
          s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\nroughnessFactor = clamp(sampledDiffuseColor.a, 0.25, 1.0);');
        });
      } else air(m);
    });
    return scene;
  }
  return {
    async load(name: 'car' | 'dock') {
      if (!next()) throw Error('Enable look=next to load the model kit');
      if (!cache.has(name)) cache.set(name, read(name).catch(e => { cache.delete(name); throw e; }));
      return (await cache.get(name)!).clone();
    },
    async dispose() {
      const pending = [...cache.values()];
      cache.clear();
      for (const item of await Promise.allSettled(pending)) {
        if (item.status === 'fulfilled') item.value.traverse(o => {
          if (o instanceof T.Mesh) {
            o.geometry.dispose();
            o.material.map?.dispose();
            o.material.dispose();
          }
        });
      }
      textures.dispose();
    }
  };
}
