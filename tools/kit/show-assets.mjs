// Bake rigid mesh groups in metres. EXT_meshopt_compression's virtual buffer
// supplies the decoded layout. No duplicate uncompressed fallback payload.
import { writeFileSync } from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';
import { car } from './show-car.mjs';
import { dock } from './show-dock.mjs';

await MeshoptEncoder.ready;
const ext = 'EXT_meshopt_compression';
function bake(name, root) {
  const views = [], accessors = [], meshes = [], materials = [], chunks = [], nodes = [];
  let compressed = 0, decoded = 0;
  function attribute(array, width, index = false, bounds = {}) {
    const count = array.length / width, byteStride = width * array.BYTES_PER_ELEMENT;
    const mode = index ? 'TRIANGLES' : 'ATTRIBUTES';
    const bytes = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), count, byteStride, mode);
    const packed = { buffer: 0, byteOffset: compressed, byteLength: bytes.length, byteStride, count, mode };
    const view = { buffer: 1, byteOffset: decoded, byteLength: array.byteLength, target: index ? 34963 : 34962,
      extensions: { [ext]: packed } };
    if (!index) view.byteStride = byteStride;
    const bufferView = views.push(view) - 1;
    const pad = (4 - bytes.length % 4) % 4;
    chunks.push(bytes, Buffer.alloc(pad));
    compressed += bytes.length + pad;
    decoded += Math.ceil(array.byteLength / 4) * 4;
    return accessors.push({ bufferView, componentType: index ? (byteStride === 2 ? 5123 : 5125) : 5126,
      count, type: ['','SCALAR','VEC2','VEC3','VEC4'][width], ...bounds }) - 1;
  }
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld), m = o.material;
    if (Array.isArray(m) || o.matrixWorld.determinant() < 0) throw Error('Unsupported mesh ' + o.name);
    g.computeBoundingBox();
    const attributes = {};
    for (const [key, semantic] of Object.entries({ position:'POSITION', normal:'NORMAL', uv:'TEXCOORD_0', color:'COLOR_0' })) {
      const a = g.attributes[key];
      if (!a) continue;
      const values = Float32Array.from(a.array, x => Math.round(x * 4096) / 4096);
      if (!values.every(Number.isFinite)) throw Error(key);
      attributes[semantic] = attribute(values, a.itemSize, false, key === 'position' ?
        { min:g.boundingBox.min.toArray(), max:g.boundingBox.max.toArray() } : {});
    }
    const material = materials.push({ name:o.name || m.name, doubleSided:m.side === 2,
      pbrMetallicRoughness:{ baseColorFactor:[...m.color.toArray(),m.opacity], roughnessFactor:m.roughness, metallicFactor:m.metalness },
      emissiveFactor:m.emissive.toArray().map(x => Math.min(1, x*m.emissiveIntensity)), alphaMode:m.transparent?'BLEND':'OPAQUE' }) - 1;
    const primitive = { attributes, material };
    if (g.index) primitive.indices = attribute(g.index.array,1,true);
    nodes.push({name:o.name, mesh:meshes.push({ primitives:[primitive] }) - 1});
  });
  const doc = {asset:{version:'2.0'}, extensionsUsed:[ext], extensionsRequired:[ext],
    buffers:[{byteLength:compressed},{byteLength:decoded,extensions:{[ext]:{fallback:true}}}],
    bufferViews:views, accessors, meshes, materials, nodes, scenes:[{nodes:nodes.map((_,i)=>i)}], scene:0};
  const json = Buffer.from(JSON.stringify(doc));
  const meta = Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const words = (...values) => Buffer.from(new Uint32Array(values).buffer);
  const glb = Buffer.concat([words(0x46546c67,2,28+meta.length+compressed,meta.length,0x4e4f534a),meta,words(compressed,0x004e4942),...chunks]);
  writeFileSync(new URL('../../public/models/'+name+'.glb',import.meta.url), glb);
  console.log(name, meshes.length, glb.length);
}
bake('car',car());
bake('dock',dock());
