// One instanced pedestrian mesh. A single integer selects the fabric, cut and hair.
// Keep the same number through list reordering, and reuse it only after its owner leaves.
import * as THREE from 'three';
import { box, rod } from './townkit.ts';

const colours = [0xa94128, 0x307985, 0xeab353, 0x294a76, 0x8a3a5e, 0xeee4cc,
  0x698154, 0x45424c, 0xd47453, 0x658bc2, 0x336157, 0xb795bf];
export const OUTFITS = colours.length * 5 * 4;
type Model = { look: number };
export class Wardrobe {
  readonly style: THREE.InstancedBufferAttribute;
  private assigned = new WeakMap<Model, number>();
  private taken = new Uint8Array(OUTFITS);
  constructor(capacity: number) {
    if (capacity > OUTFITS) throw new RangeError('Too many walkers for this wardrobe');
    this.style = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  }
  update(people: readonly Model[]) {
    if (people.length > this.style.count) throw new RangeError('Walker pool exceeded');
    this.taken.fill(0);
    for (const p of people) {
      const current = this.assigned.get(p);
      if (current !== undefined) this.taken[current] = 1;
    }
    let changed = false;
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      let id = this.assigned.get(p);
      if (id === undefined) {
        id = Math.floor(p.look * OUTFITS) % OUTFITS;
        // 73 is coprime with 240. Even identical seeds visit every combination.
        while (this.taken[id]) id = (id + 73) % OUTFITS;
        this.taken[id] = 1;
        this.assigned.set(p, id);
      }
      if (this.style.getX(i) !== id) { this.style.setX(i, id); changed = true; }
    }
    if (changed) this.style.needsUpdate = true;
  }
}

// Part numbers follow the original skin, shirt, trousers, hair and shoes in city.ts.
export function accessories(tag: (g: THREE.BufferGeometry, part: number, limb?: number) => THREE.BufferGeometry) {
  return [
    tag(box(0.073, 0.135, 0.014, 0.225, 0.87, 0.05), 5, 3), // phone
    tag(rod(0.094, 0.097, 0.014, 8).scale(1, 1, 0.76).translate(0, 1.651, 0.105), 6),
    tag(new THREE.SphereGeometry(0.069, 6, 4).translate(0, 1.73, -0.105), 7),
    tag(rod(0.098, 0.131, 0.079, 8).scale(1, 1, 0.87).translate(0, 1.419, -0.016), 8),
    ...[-1,1].map(s => tag(box(0.024, 0.012, 0.012, s * 0.041, 1.605, 0.11), 9)),
  ];
}

const palette = colours.map(hex => {
  const rgb = new THREE.Color(hex).toArray().map(c => c.toFixed(4));
  return 'vec3(' + rgb.join(',') + ')';
});

export const CLOTHES_HEAD = /* glsl */ `
  attribute float aDress;
  varying vec3 vTailor;
  flat varying vec3 vSkin;
  const vec3 fabrics[12] = vec3[12](${palette.join(',')});`;

// Shape the hair before the walking shader moves the head. Collapse unused
// accessories to a point so all variants share one draw and need no discard.
export const CLOTHES_VERTEX = /* glsl */ `
  float garment = mod(floor(aDress / 12.0), 5.0);
  float haircut = floor(aDress / 60.0);
  vec3 cloth = fabrics[int(mod(aDress, 12.0))];
  vec3 locks = mix(vec3(0.016,0.010,0.009), vec3(0.44,0.26,0.10), pow(ch(aS.x * 53.0), 2.0));
  vec3 dressedPosition = position;
  float partID = aP.x;
  if (partID == 3.0) {
    vec3 offset = position - vec3(0.0,1.625,-0.02);
    if (haircut == 0.0) dressedPosition.y -= 0.023;
    if (haircut == 1.0) {
      dressedPosition.xz *= 1.16;
      dressedPosition.y += 0.039 - 0.195 * (1.0 - smoothstep(-0.05,0.11,offset.z)) * (1.0 - smoothstep(-0.025,0.11,offset.y));
    }
    if (haircut == 2.0) dressedPosition.y += 0.028;
  }
  if ((partID == 6.0 && haircut != 2.0) || (partID == 7.0 && haircut != 3.0)
      || (partID == 8.0 && garment != 2.0 && garment != 3.0)) dressedPosition = vec3(0.0);
  if (partID == 1.0 && aP.y == 0.0 && garment >= 2.0) dressedPosition.xz *= 1.1;
  vSkin = mix(vec3(0.67,0.39,0.24), vec3(0.095,0.045,0.026), pow(ch(aS.x * 31.0), 1.3));
  vTailor = vec3(position.xy, (garment + 1.0) * (aP.y > 0.0 ? -1.0 : 1.0));
  if (partID != 1.0) vTailor.z = 0.0;
  vec3 pants = mix(vec3(0.027,0.044,0.083), vec3(0.245,0.174,0.096), step(0.57,ch(aS.x * 41.0)));
  vC = vSkin;
  if (partID == 1.0) vC = cloth;
  if (partID == 2.0) vC = pants;
  if (partID == 3.0 || partID == 7.0) vC = haircut == 2.0 ? cloth * 0.60 : locks;
  if (partID == 4.0) vC = garment == 1.0 ? vec3(0.68,0.65,0.59) : vec3(0.038);
  if (partID == 5.0 || partID == 9.0) vC = vec3(0.013,0.016,0.024);
  if (partID == 6.0 || partID == 8.0) vC = cloth * 0.42;`;

export const CLOTHES_FRAGMENT = /* glsl */ `
  diffuseColor.rgb = vC;
  if (abs(vTailor.z) > 0.5) {
    float cut = floor(abs(vTailor.z) + 0.5) - 1.0;
    float side = abs(vTailor.x), y = vTailor.y;
    vec2 width = max(fwidth(vTailor.xy), vec2(0.001));
    if (cut < 1.5 && vTailor.z < 0.0) diffuseColor.rgb = mix(vSkin, vC, smoothstep(1.21-width.y,1.21+width.y,y));
    if (cut == 1.0 && y > 1.22) {
      float stripe = 1.0 - smoothstep(0.026,0.026+width.y,abs(y-1.30));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83,0.78,0.67), 0.85 * stripe * (1.0-smoothstep(0.03,0.12,width.y)));
    }
    if (cut == 2.0 || cut == 3.0) {
      float opening = cut == 2.0 ? 0.012 : 0.048 + 0.14 * (y-0.95);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68,0.63,0.53), 1.0-smoothstep(opening,opening+width.x,side));
    }
    if (cut == 4.0) diffuseColor.rgb *= mix(0.42,1.0,smoothstep(1.23-width.y,1.23+width.y,y));
  }`;
