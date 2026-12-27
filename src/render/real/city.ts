// A single batch for the block around the player. Nothing allocated until the wheels touch down.
import * as THREE from 'three';
import { gunzip } from '../../sim/world.ts';
import { StreetMap } from '../../sim/city.ts';
import type { Site } from '../../sim/city.ts';
import { light } from '../level.ts';
import { air } from './atmosphere.ts';

const paints = [0xb34432, 0x328e90, 0xf0af40, 0x3d628a, 0x8075b3, 0x65a470];
const ink = 0x293646, glass = 0x305567, cream = 0xffedcc, wood = 0x995335;

export class City {
  readonly group = new THREE.Group();
  private batch?: THREE.InstancedMesh;
  private sites?: StreetMap;
  private retry = 0;

  private async load(id: string) {
    this.retry = Infinity;
    try {
      const response = await fetch('./data/' + id + '-streets.bin');
      if (!response.ok) throw new Error(String(response.status));
      const raw = await gunzip(await response.arrayBuffer());
      this.sites = new StreetMap(JSON.parse(new TextDecoder().decode(raw)));
    } catch {
      this.retry = performance.now() + 60000;
    }
  }
  private x = Infinity;
  private y = Infinity;

  // A Land instance lives for exactly one map.
  update(id: string | null, x: number, y: number) {
    this.group.visible = !!id && !!this.batch?.count;
    if (!id) return;
    if (!this.sites) {
      if (performance.now() >= this.retry) void this.load(id);
      return;
    }
    this.show(this.sites, x, y);
  }

  show(map: StreetMap, x: number, y: number) {
    if (Math.hypot(x - this.x, y - this.y) < 32) return;
    this.x = x;
    this.y = y;
    const sites = map.nearby(x, y, light() ? 130 : 220);
    this.group.visible = sites.length > 0;
    if (!sites.length) { if (this.batch) this.batch.count = 0; return; }
    if (!this.batch) {
      this.batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), air(new THREE.MeshStandardMaterial({ roughness: 0.82 }), 'plain'), light() ? 384 : 1024);
      this.batch.receiveShadow = true;
      this.group.add(this.batch);
    }
    const m = this.batch;
    m.count = 0;
    for (const s of sites) {
      if (m.count + 40 > m.instanceMatrix.count) break;
      draw(m, s);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }
}

// Local X runs along the curb, positive Z faces the street.
function draw(mesh: THREE.InstancedMesh, s: Site) {
  const c = Math.cos(s.angle), d = Math.sin(s.angle), color = new THREE.Color(), transform = new THREE.Matrix4();
  const paint = paints[s.seed % paints.length];
  function box(x: number, y: number, z: number, w: number, h: number, l: number, tint: number) {
    transform.set(c*w, 0, d*l, s.x + c*x + d*z, 0, h, 0, s.z + y, -d*w, 0, c*l, -s.y - d*x + c*z, 0, 0, 0, 1);
    mesh.setMatrixAt(mesh.count, transform);
    mesh.setColorAt(mesh.count++, color.setHex(tint));
  }
  function person(x: number, z: number, shirt: number, skin: number) {
    for (const k of [-1, 1]) {
      box(x + k * 0.11, 0.39, z, 0.16, 0.8, 0.18, ink);
      box(x + k * 0.28, 1.08, z, 0.11, 0.55, 0.15, skin);
    }
    box(x, 1.1, z, 0.46, 0.69, 0.29, shirt);
    box(x, 1.59, z, 0.3, 0.33, 0.3, skin);
    box(x, 1.77, z + 0.05, 0.35, 0.1, 0.42, shirt);
  }
  switch (s.kind) {
    case 'crossing':
      for (let i = 0; i <= 2 * (s.half - 3); i++) box(0, 0.06, i - s.half + 3, 3, 0.025, 0.55, cream);
      break;
    case 'pair':
      person(-0.55, 0, paint, 0xa26343);
      person(0.55, -0.2, cream, 0xe6ae89);
      break;
    case 'car':
      box(0, 0.59, 0, 4.45, 0.64, 1.86, paint);
      box(-0.19, 1.14, 0, 2.56, 0.55, 1.68, glass);
      box(-0.19, 1.45, 0, 2.54, 0.09, 1.7, paint);
      for (const k of [-1, 1]) {
        box(0, 1.13, k * 0.85, 0.14, 0.55, 0.03, ink);
        for (const a of [-1, 1]) {
          box(a * 1.44, 0.34, k * 0.87, 0.69, 0.68, 0.26, 0x22252a);
          box(a * 1.44, 0.34, k * 1.01, 0.38, 0.38, 0.03, 0xb3bcbd);
          box(a * 2.24, 0.68, k * 0.61, 0.06, 0.19, 0.39, a > 0 ? cream : 0xcd3026);
        }
      }
      break;
    case 'stall':
      // A striped awning, open serving hatch and a row of crates on the counter.
      box(0, 1.33, -0.6, 4.6, 2.8, 2.75, paint);
      box(0, 1.71, 0.8, 3.9, 1.31, 0.1, glass);
      box(0, 1.04, 1.01, 4.25, 0.16, 0.68, wood);
      for (let i = -4; i <= 4; i++) {
        const cloth = i % 2 ? paint : cream;
        box(i * 0.54, 2.8, 0, 0.54, 0.16, 4.16, cloth);
        box(i * 0.54, 2.61, 2, 0.54, 0.3, 0.16, cloth);
      }
      for (let i = 0; i < 3; i++) box(-1.55 + i * 0.57, 1.25, 1, 0.5, 0.28, 0.44, paints[i]);
      // A fish sign or a giant striped cup marks the two kinds of counter.
      if (s.seed % 3) {
        box(0, 3.49, 0, 1.7, 0.68, 0.28, 0x4bb8bf);
        box(-1.05, 3.49, 0, 0.39, 0.89, 0.26, cream);
        box(0.5, 3.6, 0.15, 0.13, 0.13, 0.05, ink);
        box(0, 3.07, 0, 0.15, 0.4, 0.16, ink);
      } else {
        box(0, 3.56, 0, 0.95, 1.38, 0.95, cream);
        box(0, 3.56, 0, 0.97, 0.5, 0.97, paint);
        box(0, 4.26, 0, 1.17, 0.16, 1.17, ink);
        box(0.22, 4.6, 0, 0.12, 0.62, 0.12, paint);
      }
      person(1.14, 1.92, ink, 0xe6ae89);
      break;
    case 'stop':
      box(-1.4, 1.48, 0, 0.11, 3, 0.11, ink);
      box(-1.4, 2.6, 0.09, 0.74, 0.74, 0.12, 0x186591);
      box(-1.4, 2.6, 0.17, 0.5, 0.28, 0.06, cream);
      person(0.7, 0, paint, 0x97583a);
      break;
    case 'bench':
      for (const k of [-1, 1]) box(k * 0.82, 0.23, 0, 0.16, 0.5, 0.62, ink);
      box(0, 0.5, 0, 2.28, 0.14, 0.67, wood);
      box(0, 0.81, -0.31, 2.28, 0.54, 0.12, wood);
      break;
  }
}
