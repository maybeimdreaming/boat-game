// A six-by-seven metre pile pier. Geometry is baked into one mesh per finish for the GLB.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function dock() {
  const group = new THREE.Group(), batches = new Map();
  group.name = 'Timber landing';
  const V = THREE.Vector3, pi = Math.PI;
  const finish = (name, color, roughness = 0.85, metalness = 0) => {
    const mat = new THREE.MeshStandardMaterial({ name, color, roughness, metalness });
    batches.set(mat, []);
    return mat;
  };
  const teak = finish('teak', 0xffffff);
  const beam = finish('Heartwood', 0x794d32), pile = finish('Silvered oak', 0x98735a);
  const end = finish('End grain', 0xb7916b), tar = finish('Creosote', 0x392f29);
  const zinc = finish('Galvanized steel', 0x858886, 0.48, 0.68), iron = finish('Forged iron', 0x413e3b, 0.57, 0.55);
  const rust = finish('Oxidised steel', 0x945334, 0.78, 0.26), rope = finish('Manila', 0xd3b17b);
  const rubber = finish('Worn rubber', 0x2a2927, 0.91), paint = finish('Safety ochre', 0xe7a038);
  function add(m, g, x, y, z) {
    batches.get(m).push((g.index ? g.toNonIndexed() : g).translate(x, y, z));
  }
  function box(m, x, y, z, w, h, d, radius = 0) {
    add(m, radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d), x, y, z);
  }
  function post(m, x, y, z, radius, height, sides = 12) {
    add(m, new THREE.CylinderGeometry(radius, radius, height, sides), x, y, z);
  }
  function line(points, segments, radius, m = rope) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new V(...p)));
    add(m, new THREE.TubeGeometry(curve, segments, radius, 6), 0, 0, 0);
  }
  function ring(m, x, y, z, r, wire) {
    add(m, new THREE.TorusGeometry(r, wire, 5, 16).rotateX(pi / 2), x, y, z);
  }

  // Exposed joists and doubled edge beams visible through narrow gaps between boards.
  for (let x = -2.75; x <= 2.75; x += 1.375) box(beam, x, -0.20, 0, 0.17, 0.22, 6.96);
  for (const z of [-3.19, 0, 3.19]) box(tar, 0, -0.435, z, 5.98, 0.25, 0.21);
  for (const s of [-1, 1]) {
    box(beam, 0, -0.25, s * 3.405, 6, 0.31, 0.15, 0.012);
    box(pile, 2.93 * s, -0.205, 0, 0.14, 0.23, 6.98, 0.009);
  }
  for (let j = 0; j < 32; j++) {
    const z = (j + 0.5) * 7 / 32 - 3.5;
    const split = [-1.375, 1.375, 0, 3, 3][j % 5];
    for (const [a,b] of split === 3 ? [[-3,3]] : [[-3,split],[split,3]]) {
      const g = new RoundedBoxGeometry(b - a - 0.007, 0.09, 7/32 - 0.008, 1, 0.006);
      const uv = g.attributes.uv;
      const offset = 0.18 * ((j * 17) % 31) / 31;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i), v = uv.getY(i);
        uv.setXY(i, (j % 6 + 0.06 + 0.88 * v) / 6, offset + 0.82 * (j % 2 ? u : 1-u));
      }
      add(teak, g, (a+b)/2, -0.045, z);
      for (const x of [a + (a === -3 ? 0.25 : 0.052), b - (b === 3 ? 0.25 : 0.052)]) {
        for (const dz of [-0.061, 0.061]) post(iron, x, -0.001, z+dz, 0.011, 0.004, 6);
      }
    }
  }
  for (const s of [-1, 1]) {
    const z = 3.18 * s;
    for (const x of [-2.72, 0, 2.72]) {
      // Tarred lower shafts, steel collars with oxide seams, checked grain on the sawn tops.
      post(tar, x, -1.63, z, 0.183, 2.36);
      post(pile, x, 0.26, z, 0.18, 1.44);
      post(end, x, 0.983, z, 0.168, 0.009);
      for (const r of [0.048, 0.092, 0.112]) ring(pile, x+0.01, 0.987, z, r, 0.002);
      for (const y of [0.095, 0.906]) {
        post(iron, x, y, z, 0.188, 0.09);
        ring(rust, x, y-0.044, z, 0.188, 0.005);
        for (const side of [-1,1]) {
          add(zinc, new THREE.CylinderGeometry(0.025, 0.025, 0.022, 6).rotateX(pi/2), x, y, z+side*0.19);
        }
      }
      for (let i = 0; i < 4; i++) ring(rope, x, 0.665+i*0.046, z, 0.193, 0.025);
      post(paint, x, 0.208, z, 0.182, 0.062);
    }
    for (const side of [-1, 1]) {
      const x = side * 1.36;
      line([[0,0.76,z],[x,0.55,z-s*0.04],[2*x,0.76,z]], 16, 0.031);
      // Old tyres suspended over the fascia on twin lanyards.
      const lip = s*3.59;
      add(rubber, new THREE.TorusGeometry(0.275, 0.10, 10, 24), x, -0.40, lip);
      for (const r of [0.246, 0.30]) add(iron, new THREE.TorusGeometry(r, 0.007, 4, 24), x, -0.40, lip+s*0.096);
      for (const k of [-1, 1]) {
        const xx = x+k*0.13;
        line([[xx,0.065,z],[xx,0.055,s*3.44],[xx,-0.05,s*3.69],[xx,-0.23,s*3.68],[xx,-0.25,s*3.56],[xx,-0.15,s*3.49]], 14, 0.016);
        post(zinc, xx, 0.061, z, 0.032, 0.105);
      }
      box(iron, x, 0.022, z, 0.48, 0.044, 0.17, 0.012);
      box(zinc, x, 0.121, z, 0.57, 0.061, 0.084, 0.021);
    }
  }
  // Loose mooring line coiled on the planks with a tail to the corner post.
  const coil = [];
  for (let i = 0; i <= 120; i++) {
    const theta = i*pi/12, radius = 0.085+i*0.00185;
    coil.push([2.16 + radius*Math.cos(theta), 0.021, 2.54 + radius*Math.sin(theta)]);
  }
  coil.push([2.54,0.024,2.76],[2.65,0.17,2.98],[2.72,0.68,3.00]);
  line(coil, 130, 0.019);
  for (const [material, parts] of batches) {
    const mesh = new THREE.Mesh(mergeVertices(mergeGeometries(parts)), material);
    mesh.name = material.name;
    group.add(mesh);
  }
  return group;
}
