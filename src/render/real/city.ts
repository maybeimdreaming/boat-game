// The town at street level: tarmac, pavements and crossings, shop fronts, what stands along the kerb, parked cars and people. All of it is
// built round whoever is looking and only that far, so from out on the water it costs nothing. src/sim/city.ts says what goes where.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NAMES, PATCH, chance } from '../../sim/city.ts';
import type { City, Shop, Thing, ThingKind } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { Crowd } from './crowd.ts';
import { Walkers } from '../walkers.ts';
import type { Danger } from '../walkers.ts';
import { drawing, light } from '../level.ts';
import type { Level } from '../level.ts';
import { air } from './atmosphere.ts';
import { BLACK, GLASS, GREY, IRON, ONE, PALE, RED, WOOD, box, kitMaterial, part, rod, tints } from './townkit.ts';
import { Finds } from './finds.ts';
import type { Square } from './square.ts';
import { leafyMaterial } from './forest.ts';
import { rooms } from './rooms.ts';
import { grow } from './treekit.ts';
import { StreetFinish, signGlow } from './wetstreet.ts';
import { hueOf, lamplit, shopLamp, streetLamp } from './lamps.ts';
import type { Lamp } from './lamps.ts';
import { Bed, PAINT } from './roadbed.ts';
import { STONE } from '../../sim/kerbs.ts';
import type { Hit } from '../../sim/kerbs.ts';
import { next, old } from '../look.ts';
import { Fleet, taxiShare } from './fleet.ts';
import { facing } from './inview.ts';
import { modelled } from './streets.ts';
import { palmTree, plainSpecies, species, treeMaterial } from './trees.ts';
import { EmpireStreets, hasEmpireStreets } from './look-empire.ts';
import { FlamingoStreets, hasFlamingoStreets } from './look-flamingo.ts';
import { FoghornStreets } from './look-foghorn.ts';
import { LeaksStreets } from './look-leaks.ts';
import { chores, whole } from '../chores.ts';
import type { Work } from '../chores.ts';

/** How far off the streets are drawn, in metres, how much of that the small things get, and how many people are about. */
export const TOWN: Record<Level, { far: number; small: number; people: number; cars: number }> = { full: { far: 460, small: 200, people: 90, cars: 420 }, balanced: { far: 300, small: 120, people: 40, cars: 170 }, light: { far: 200, small: 70, people: 0, cars: 60 } };
const LIFT = 0.07, TOP = 0.13, OVER = 0.09; // the pavement, the tarmac a little over it, so that streets cross cleanly, and how much higher all of it lies on a main road, to cover that one's own

/** Each faces +z, with its foot at the origin. */
function shapes(): Record<Exclude<ThingKind, 'tree'>, THREE.BufferGeometry> {
  const side = (pts: [number, number][], w: number) => { const q = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? q.lineTo(z, y) : q.moveTo(z, y))); return new THREE.ExtrudeGeometry(q, { depth: w, bevelEnabled: false, steps: 1 }).translate(0, 0, -w / 2).rotateY(-Math.PI / 2); }; // a side view, given width
  const n = light() ? 4 : 7, all = (...g: THREE.BufferGeometry[]) => mergeGeometries(g)!;
  return {
    // Its arm hangs over the road.
    lamp: all(part(rod(0.05, 0.09, 5.8, n, 0, 2.9), IRON), part(rod(0.13, 0.17, 0.5, n, 0, 0.25), IRON), part(box(0.07, 0.07, 1.5, 0, 5.75, 0.7), IRON), part(box(0.26, 0.1, 0.62, 0, 5.72, 1.35), IRON), part(box(0.2, 0.05, 0.5, 0, 5.65, 1.35), PALE, 0, 1)),
    bench: all(part(box(1.8, 0.07, 0.46, 0, 0.46, 0), WOOD), part(box(1.8, 0.4, 0.06, 0, 0.76, -0.24), WOOD), part(box(0.07, 0.46, 0.44, -0.75, 0.23, 0), IRON), part(box(0.07, 0.46, 0.44, 0.75, 0.23, 0), IRON)),
    bin: all(part(rod(0.29, 0.25, 0.9, n, 0, 0.45), [0.05, 0.13, 0.10]), part(rod(0.2, 0.31, 0.16, n, 0, 0.98), IRON)),
    hydrant: all(part(rod(0.13, 0.15, 0.56, n, 0, 0.28), RED), part(new THREE.SphereGeometry(0.15, n, 4).translate(0, 0.58, 0), RED), part(box(0.46, 0.13, 0.13, 0, 0.4, 0), RED)),
    post: all(part(box(0.5, 0.75, 0.42, 0, 0.75, 0), [0.03, 0.10, 0.32]), part(rod(0.21, 0.21, 0.5, n * 2).rotateZ(Math.PI / 2).translate(0, 1.12, 0), [0.03, 0.10, 0.32]), part(box(0.34, 0.05, 0.02, 0, 1.0, 0.22), PALE), part(box(0.42, 0.4, 0.34, 0, 0.2, 0), IRON)),
    // Parked, with nobody in it and its lights off.
    car: all(part(side([[-2.15, 0.32], [2.12, 0.30], [2.2, 0.52], [2.08, 0.72], [1.0, 0.88], [-1.55, 0.92], [-2.16, 0.86], [-2.2, 0.5]], 1.78), ONE, 2), part(side([[1.05, 0.86], [0.32, 1.36], [-1.05, 1.38], [-1.75, 0.90]], 1.5), GLASS), part(side([[0.36, 1.35], [0.30, 1.43], [-1.0, 1.45], [-1.12, 1.37]], 1.46), ONE, 2),
      ...[-1.36, 1.36].flatMap((z) => [-0.84, 0.84].flatMap((x) => [part(rod(0.33, 0.33, 0.2, light() ? 6 : 12).rotateZ(Math.PI / 2).translate(x, 0.33, z), BLACK), part(rod(0.18, 0.18, 0.22, light() ? 5 : 8).rotateZ(Math.PI / 2).translate(x, 0.33, z), GREY)])), part(box(0.4, 0.13, 0.06, -0.62, 0.64, 2.12), PALE), part(box(0.4, 0.13, 0.06, 0.62, 0.64, 2.12), PALE), part(box(0.42, 0.13, 0.06, -0.62, 0.72, -2.17), RED), part(box(0.42, 0.13, 0.06, 0.62, 0.72, -2.17), RED), part(box(0.5, 0.13, 0.04, 0, 0.56, -2.2), PALE)),
    // A kiosk with papers, flowers or fruit out in front.
    stand: all(part(box(2.4, 2.2, 1.3, 0, 1.1, -0.2), ONE, 1), part(box(2.0, 0.9, 0.05, 0, 1.55, 0.47), GLASS, 0, 2), part(box(2.8, 0.12, 2.1, 0, 2.3, 0.1), PALE), part(box(2.2, 0.5, 0.5, 0, 0.45, 0.75), WOOD), part(box(0.6, 0.14, 0.4, -0.7, 0.77, 0.75), [0.6, 0.1, 0.06]), part(box(0.6, 0.14, 0.4, 0, 0.77, 0.75), [0.7, 0.42, 0.04]), part(box(0.6, 0.14, 0.4, 0.7, 0.77, 0.75), [0.16, 0.36, 0.06])),
    cart: all(part(box(1.7, 0.75, 0.85, 0, 0.82, 0), ONE, 1), part(box(1.75, 0.06, 0.9, 0, 1.23, 0), GREY), part(rod(0.24, 0.24, 0.08, n * 2).rotateZ(Math.PI / 2).translate(-0.88, 0.26, 0.2), IRON), part(rod(0.24, 0.24, 0.08, n * 2).rotateZ(Math.PI / 2).translate(0.88, 0.26, 0.2), IRON), part(rod(0.03, 0.03, 1.2, 4, 0, 1.8, 0), GREY), part(new THREE.ConeGeometry(1.35, 0.5, 8).translate(0, 2.45, 0), ONE, 1), part(box(0.5, 0.2, 0.4, 0.4, 1.35, 0), [0.6, 0.35, 0.1], 0, 2)),
    pin: all(part(new THREE.LatheGeometry([[0.0, 0], [0.32, 0], [0.42, 0.35], [0.46, 0.75], [0.36, 1.2], [0.2, 1.6], [0.19, 1.75], [0.27, 2.05], [0.24, 2.28], [0, 2.4]].map(([r, y]) => new THREE.Vector2(r, y)), n * 2), [0.80, 0.80, 0.77]), part(rod(0.235, 0.27, 0.12, n * 2, 0, 1.5), RED), part(rod(0.21, 0.21, 0.1, n * 2, 0, 1.7), RED)),
    gnome: all(part(rod(0.16, 0.27, 0.45, n, 0, 0.27), ONE, 1), part(new THREE.SphereGeometry(0.17, n, 5).translate(0, 0.6, 0.02), [0.55, 0.32, 0.22]), part(new THREE.ConeGeometry(0.17, 0.32, n).rotateX(Math.PI).translate(0, 0.46, 0.1), PALE), part(new THREE.ConeGeometry(0.2, 0.52, n).translate(0, 0.93, 0), RED), part(box(0.1, 0.08, 0.2, -0.1, 0.04, 0.06), BLACK), part(box(0.1, 0.08, 0.2, 0.1, 0.04, 0.06), BLACK), part(new THREE.SphereGeometry(0.05, 4, 3).translate(0, 0.6, 0.2), [0.62, 0.25, 0.18])),
    pink: all(...[-0.1, 0.1].map((x) => part(rod(0.018, 0.018, 0.8, 4, x, 0.4, 0), IRON)), part(new THREE.SphereGeometry(0.27, n, 5).scale(0.75, 0.8, 1.35).translate(0, 0.95, -0.05), [0.80, 0.16, 0.32]), part(rod(0.05, 0.08, 0.6, 5).rotateX(0.25).translate(0, 1.3, 0.3), [0.80, 0.16, 0.32]), part(new THREE.SphereGeometry(0.1, n, 5).translate(0, 1.6, 0.4), [0.80, 0.16, 0.32]), part(new THREE.ConeGeometry(0.05, 0.25, 5).rotateX(2.3).translate(0, 1.54, 0.55), BLACK)),
    bucket: all(part(new THREE.CylinderGeometry(0.34, 0.26, 0.6, n, 1, true).translate(0, 0.32, 0), GREY), part(new THREE.CylinderGeometry(0.32, 0.25, 0.5, n).translate(0, 0.27, 0), [0.07, 0.27, 0.32]), part(new THREE.TorusGeometry(0.34, 0.025, 4, n).rotateX(Math.PI / 2).translate(0, 0.62, 0), PALE)),
    shelter: all(part(box(3.4, 0.1, 1.5, 0, 2.5, 0), IRON), part(box(3.3, 1.9, 0.05, 0, 1.3, -0.68), GLASS), part(box(0.05, 1.9, 1.2, -1.65, 1.3, 0), ONE, 1, 2), part(box(0.08, 2.5, 0.08, 1.6, 1.25, 0.6), IRON), part(box(0.08, 2.5, 0.08, -1.6, 1.25, 0.6), IRON), part(box(0.08, 2.5, 0.08, 1.6, 1.25, -0.68), IRON), part(box(2.4, 0.07, 0.4, 0.1, 0.5, -0.4), WOOD)),
  };
}
/** A shop front one unit wide: window and door, a sign over them and an awning. aK: 0 frame, 1 glass, 2 awning, 3 sign, 4 door. */
function shopGeometry() {
  const k = (g: THREE.BufferGeometry, v: number, uv?: number[]) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count; q.setAttribute('aK', new THREE.Float32BufferAttribute(new Float32Array(n).fill(v), 1)); if (uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return q; };
  const a = k(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 3.1, 0.1, 0.5, 2.55, 1.25, 0.5, 3.1, 0.1, -0.5, 3.1, 0.1, -0.5, 2.55, 1.25, 0.5, 2.55, 1.25, -0.5, 2.55, 1.25, -0.5, 2.33, 1.25, 0.5, 2.55, 1.25, 0.5, 2.55, 1.25, -0.5, 2.33, 1.25, 0.5, 2.33, 1.25], 3)), 2, [0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0]); a.computeVertexNormals();
  return mergeGeometries([k(box(1, 5.75, 0.12, 0, 1.07, 0.02), 0) /* down into the ground, for hills */, k(new THREE.PlaneGeometry(0.62, 2.1).translate(-0.15, 1.5, 0.09), 1), k(new THREE.PlaneGeometry(0.2, 2.35).translate(0.33, 1.18, 0.09), 4), k(new THREE.PlaneGeometry(0.94, 0.66).translate(0, 3.55, 0.1), 3), a])!;
}
export function signs(): THREE.Texture {
  const W = light() ? 256 : 512, H = 56 * (W / 512), c = document.createElement('canvas'); c.width = W * 2; c.height = 1024 * (W / 512); const g = c.getContext('2d'); const t = new THREE.CanvasTexture(c); if (!g) return t;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const faces = ['600 % Georgia, serif', '800 % system-ui, sans-serif', 'italic 700 % Georgia, serif', '700 % ui-rounded, system-ui, sans-serif'];
  NAMES.forEach((n, i) => { let px = H * 0.74; do g.font = faces[i % faces.length].replace('%', `${px}px`); while (g.measureText(n).width > W * 0.94 && (px *= 0.94) > 8); g.fillText(n, (i % 2) * W + W / 2, (Math.floor(i / 2) + 0.5) * (c.height / 16)); }); t.anisotropy = 4; return t;
}
function shopMaterial(names: THREE.Texture) {
  const deep = next() && !light(), low = drawing.level !== 'full';
  return air(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }), 'town-shop' + (deep ? '-next' + low : ''), (s) => {
    s.uniforms.uNames = { value: names };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aK; attribute vec3 aS; varying float vK; varying vec2 vQ; flat varying vec3 vS; varying vec3 vT; ${deep ? 'varying vec3 vOut;' : ''} ${tints}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aK; vQ = uv; vS = vec3(aS.x + 0.01, aS.yz); vT = gay(aS.y);' + (deep ? '\nvOut = mat3(instanceMatrix) * normal;' : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNames; varying float vK; varying vec2 vQ; flat varying vec3 vS; varying vec3 vT;' + (deep ? ' varying vec3 vOut;' + H1 + rooms(low) : '')).replace('#include <color_fragment>', `
      ${deep ? 'vec3 inShop = vec3(0.0); float glazed = 0.0;' : ''}
      vec3 lit = vec3(0.0); float w = vS.z, open_ = step(0.18, fract(vS.y * 71.3)); vec3 frame = mix(vT * 0.35, vec3(0.30, 0.28, 0.25), step(0.6, fract(vS.y * 13.7)));
      if (vK < 0.5) diffuseColor.rgb = frame;
      else if (vK < 1.5) { // a lit room behind the glass, shelves of something colourful, and bars
        vec2 q = vQ * vec2(w * 0.62, 2.1), c = floor(q / vec2(0.42, 0.55)), f = fract(q / vec2(0.42, 0.55)); float r = fract(sin(dot(c, vec2(12.7, 78.2)) + vS.y * 91.0) * 43758.5); vec3 goods = 0.5 + 0.5 * cos(6.283 * (r + vec3(0.0, 0.33, 0.67)));
        float item = step(0.15, f.x) * step(f.x, 0.85) * step(f.y, 0.35 + 0.5 * r) * step(c.y, 1.5) * step(0.25, r), bar = step(0.96, fract(vQ.x * max(1.0, floor(w * 0.35)))); vec3 room = mix(vec3(0.10, 0.085, 0.07) * (1.4 - vQ.y), goods * goods * 0.34, item); diffuseColor.rgb = mix(room, frame, bar); lit = (1.0 - bar) * open_ * (room * 2.4 + vec3(0.16, 0.10, 0.045)); }
      ${deep ? 'if (vK > 0.5 && vK < 1.5 || vK > 3.5 && abs(vQ.x - 0.5) < 0.36 && vQ.y > 0.12 && vQ.y < 0.92) { // looked into: a furnished shop with something in its window, and the street across the glass\n' + INSIDE + '}' : ''}
      if (vK > 0.5 && vK < 1.5) {} else if (vK < 0.5) {} else if (vK < 2.5) diffuseColor.rgb = mix(vT, vec3(0.72, 0.70, 0.64), step(0.5, fract(vQ.x * max(2.0, floor(w * 0.9))))) * 0.9;
      else if (vK < 3.5) { vec2 u = vQ; float wide = w * 0.94 / 6.2; u.x = (u.x - 0.5) * max(1.0, wide) + 0.5; float ink = step(0.0, u.x) * step(u.x, 1.0) * texture2D(uNames, vec2((mod(vS.x, 2.0) + clamp(u.x, 0.01, 0.99)) * 0.5, 1.0 - (floor(vS.x * 0.5) + 1.0 - clamp(u.y, 0.04, 0.96)) / 16.0)).r; float dark = step(0.45, fract(vS.y * 29.0)); vec3 back = mix(vec3(0.70, 0.67, 0.60), vT * 0.55, dark), text = mix(vT * 0.4, vec3(0.85, 0.80, 0.68), dark); diffuseColor.rgb = mix(back, text, ink); lit = diffuseColor.rgb * (0.35 + 1.3 * ink * dark); }
      else if (${deep ? 'glazed < 0.5' : 'true'}) { diffuseColor.rgb = mix(vT * 0.5, vec3(0.05, 0.06, 0.07), step(0.14, vQ.x) * step(vQ.x, 0.86) * step(0.3, vQ.y) * step(vQ.y, 0.92)); if (abs(vQ.x - 0.82) < 0.03 && abs(vQ.y - 0.45) < 0.03) diffuseColor.rgb = vec3(0.6, 0.45, 0.15); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uNight * lit * 1.1 + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.6, 0.3) * 0.16;' + (deep ? ' totalEmissiveRadiance += inShop;' : '')); if (deep) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.08, glazed);'); });
}
const H1 = 'float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n';
const INSIDE = /* glsl */ `vec3 nn = normalize(vec3(vOut.x, 0.0, vOut.z) + 1e-5), vv = normalize(vWp - cameraPosition), tt = vec3(nn.z, 0.0, -nn.x); float into = -dot(vv, nn), isDoor = step(3.5, vK); if (into > 0.0) {
          float sd = fract(vS.y * 91.3 + 0.07), wide = max(w * 0.94, 2.0); vec2 q = vec2((isDoor > 0.5 ? 0.73 + vQ.x * 0.2 : 0.04 + vQ.x * 0.62) * w, isDoor > 0.5 ? vQ.y * 2.35 : 0.45 + vQ.y * 2.1); vec2 px = fwidth(q); float ge = max(px.x, px.y) + 0.002; vec3 dd = vec3(dot(vv, tt), vv.y, max(into, 0.05)); glazed = 1.0;
          float pane = floor(max(1.0, w * 0.62 / 1.7) + 0.5), bx = abs(fract(vQ.x * pane + 0.5) - 0.5) / pane * w * 0.62, by = min(vQ.y, 1.0 - vQ.y) * 2.1, frameOn = isDoor > 0.5 ? step(abs(vQ.y * 2.35 - 1.02), 0.03) : step(min(bx, by), 0.05); frameOn = max(frameOn, (1.0 - isDoor) * step(abs(vQ.y * 2.1 - 1.72), 0.03));
          if (frameOn > 0.5) { diffuseColor.rgb = frame * 0.6; glazed = 0.0; lit = vec3(0.0); } else {
            vec3 r = room(q, dd, vec3(wide, 3.3, 6.0), sd, 1.0, ge); r = r / (1.0 + r * 0.38); vec2 p = q - vec2(0.0, 0.42) + dd.xy * 0.55 / dd.z; if (isDoor < 0.5 && p.y > 0.0 && p.x > 0.1 && p.x < w * 0.66) { r = display(p, sd, fract(sd * 7.0), ge, r); r = mix(vec3(dot(r, vec3(0.34))), r, 0.62); }
            float fc = 1.0 - into; vec3 rd = reflect(vv, nn); float hill = 0.10 + 0.34 * h1(vec2(floor(atan(rd.x, rd.z) * 5.0), 7.0)), sk = smoothstep(hill - 0.03, hill + 0.03, rd.y); vec3 mir = mix((uAmb * 0.13 + uSunC * 0.010) * vec3(0.85, 0.83, 0.80) * (rd.y < 0.0 ? 0.55 : 1.0), skyBase(normalize(vec3(rd.x, max(rd.y, 0.03), rd.z))) * 0.9, sk) * (0.085 + 0.72 * fc * fc * fc * fc);
            inShop = r * (uAmb * 0.15 + uSunC * 0.006) * 1.15 + uNight * r * mix(vec3(1.0, 0.74, 0.46), vec3(0.95, 0.96, 1.0), step(0.6, fract(sd * 7.0))) * (0.012 + 0.60 * open_) + mir * (1.0 - uNight); diffuseColor.rgb = vec3(0.022, 0.027, 0.034); lit = vec3(0.0); } } `;

/** Somebody out for a walk, facing +z. aP: 0 skin, 1 top, 2 trousers, 3 hair, 4 shoes. aL: which limb swings, 1 and 2 legs, 3 and 4 arms. */
export function personGeometry() {
  const p = (g: THREE.BufferGeometry, c: number, l = 0) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count; q.deleteAttribute('uv'); q.setAttribute('aP', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c, l]).flat(), 2)); return q; }, n = drawing.level === 'full' ? 8 : 6;
  return mergeGeometries([p(new THREE.SphereGeometry(0.115, n, 6).scale(0.92, 1.15, 1).translate(0, 1.60, 0.01), 0), p(new THREE.SphereGeometry(0.128, n, 4, 0, Math.PI * 2, 0, 1.75).scale(0.95, 1.12, 1.02).translate(0, 1.625, -0.02), 3), p(rod(0.05, 0.05, 0.12, 5, 0, 1.45), 0), p(rod(0.19, 0.145, 0.52, n).scale(1, 1, 0.62).translate(0, 1.16, 0), 1), p(rod(0.15, 0.155, 0.16, n).scale(1, 1, 0.68).translate(0, 0.87, 0), 2),
    ...[-1, 1].flatMap((s, i) => [p(rod(0.078, 0.055, 0.78, 5, s * 0.085, 0.45), 2, i + 1), p(box(0.09, 0.07, 0.24, s * 0.085, 0.04, 0.05), 4, i + 1), p(rod(0.05, 0.04, 0.5, 5, s * 0.225, 1.15), 1, 4 - i), p(new THREE.SphereGeometry(0.045, 5, 4).translate(s * 0.225, 0.87, 0), 0, 4 - i)])])!;
}
export function personMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'town-person', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 aP; attribute vec3 aS; varying vec3 vC; ${tints}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float lb = aP.y, arm = step(2.5, lb), sw = lb < 0.5 ? 0.0 : (mod(lb, 2.0) < 0.5 ? 1.0 : -1.0) * sin(aS.y * 4.2) * (0.42 + 0.35 * aS.z) * (1.0 - arm * 0.25), up = arm * aS.z; sw = mix(sw, -2.7 + 0.3 * sin(aS.y * 9.0 + lb), up); float cs = cos(sw), sn = sin(sw); mat3 turn = mat3(1.0, 0.0, 0.0, 0.0, cs, sn, 0.0, -sn, cs); objectNormal = turn * objectNormal;`)
      .replace('#include <begin_vertex>', `vec3 hip = vec3(0.0, arm > 0.5 ? 1.38 : 0.84, 0.0), transformed = turn * (position - hip) + hip; transformed.y += abs(cos(aS.y * 4.2)) * 0.035;
        float r = aS.x; vec3 skin = mix(vec3(0.60, 0.36, 0.24), vec3(0.095, 0.045, 0.026), pow(ch(r * 31.0), 1.3)); vC = aP.x < 0.5 ? skin : aP.x < 1.5 ? (ch(r * 7.0) < 0.5 ? gay(ch(r * 17.0)) : vec3(0.05 + 0.5 * ch(r * 23.0))) : aP.x < 2.5 ? mix(vec3(0.03, 0.05, 0.10), vec3(0.22, 0.17, 0.11), step(0.55, ch(r * 41.0))) : aP.x < 3.5 ? mix(vec3(0.02, 0.014, 0.01), vec3(0.30, 0.17, 0.06), pow(ch(r * 53.0), 2.0)) : vec3(0.05);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <color_fragment>', 'diffuseColor.rgb = vC;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.32) * 0.22;'); });
}

/** Tarmac and pavement. aR: metres right of the middle, metres along, half the width, metres to the next crossing. aT: 0 gardens, 1 town, 2 a path; 10 more for the pavement, 20 or 40 where those on the right or on the left give way to a main road. */
export function streetMaterial(finish: StreetFinish | null) {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }), finish ? 'town-wet' : 'town-street', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; attribute float aT; varying vec4 vR; varying float vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aR; vT = aT;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR; varying float vT;' + PAINT).replace('#include <map_fragment>', `
      float u = abs(vR.x), fu = max(fwidth(vR.x), 0.015), fs = max(fwidth(vR.y), 0.015), half_ = vR.z, j = vR.w, n = texture2D(uNoise, vWp.xz / 6.0).g, m = texture2D(uNoise, vWp.xz / 61.0).r, stop_ = floor((vT + 2.0) / 20.0), pave = step(5.0, vT - 20.0 * stop_), kind = vT - 20.0 * stop_ - 10.0 * pave, town = step(0.5, kind) * step(kind, 1.5); vec3 c;
      #define BAR(p, wd) (clamp((wd - abs(u - (p))) / fu + 0.5, 0.0, 1.0) * min(1.0, wd * 2.0 / fu))
      if (kind > 2.5) { // a basketball court, 27 m by 15 with its hoops at either end
        float X = u, Y = vR.y, ay = abs(Y), wl = 0.05; vec2 h = vec2(X - 12.2, Y); float d = 1e3; if (X < 13.5 && ay < 7.5) { d = min(X, abs(length(vR.xy) - 1.8)); d = min(d, abs(length(h) - 6.6)); if (X > 7.7) d = min(d, abs(ay - 1.8)); if (ay < 1.8) d = min(d, abs(X - 7.7)); if (X < 7.7) d = min(d, abs(length(vec2(X - 7.7, Y)) - 1.8)); }
        d = min(d, max(abs(X - 13.5), ay - 7.5) * step(ay, 7.5) + 1e3 * step(7.5, ay)); d = min(d, abs(ay - 7.5) + 1e3 * step(13.5, X)); bool in_ = X < 13.5 && ay < 7.5; vec3 paint_ = X > 7.7 && ay < 1.8 || length(vR.xy) < 1.8 ? vec3(0.42, 0.10, 0.06) : vec3(0.07, 0.22, 0.30); c = (in_ ? paint_ : vec3(0.10, 0.24, 0.14)) * (0.75 + 0.45 * n); c = mix(c, vec3(0.62), clamp((wl - d) / fu + 0.5, 0.0, 1.0) * 0.9); }
      else if (kind > 1.5) { c = mix(vec3(0.33, 0.27, 0.20), vec3(0.42, 0.36, 0.28), m) * (0.75 + 0.5 * n); }
      else if (pave > 0.5) c = slabsOf(uNoise, u - half_, vR.y, fu, fs, n, m);
      else {
        c = tarmacOf(n, m); float patch_ = step(0.5, j) * step(0.86, texture2D(uNoise, floor(vec2(vR.x / 2.6, vR.y / 7.0)) / 41.0).a) * smoothstep(0.8, 0.2, fu); c *= 1.0 - 0.28 * patch_; c *= 1.0 - 0.25 * smoothstep(half_ - 0.5, half_, u) * smoothstep(3.0, 7.0, j); // patches, and dirt in the gutter
        float clear_ = smoothstep(5.2, 5.6, j), wide = step(5.9, half_); vec3 white = vec3(0.60, 0.59, 0.55), yellow = vec3(0.60, 0.41, 0.06);
        c = mix(c, yellow, BAR(0.17, 0.06) * wide * town * clear_ * 0.9); c = mix(c, white, BAR(0.0, 0.06) * (1.0 - wide) * step(4.9, half_) * step(0.55, fract(vR.y / 9.0)) * clear_ * 0.8); c = mix(c, white, BAR(half_ - 2.35, 0.05) * wide * town * step(9.0, j) * 0.55);
        float zebra = town * smoothstep(0.7 - 0.05, 0.7 + 0.05, j) * smoothstep(3.75, 3.65, j) * step(u, half_ - 0.35), st = abs(fract(vR.x / 1.1) - 0.5) * 1.1; c = mix(c, white * (0.8 + 0.3 * n), zebra * mix(0.5, clamp((st - 0.275) / fu + 0.5, 0.0, 1.0), smoothstep(1.1, 0.4, fu)) * 0.92);
        c = mix(c, white * (0.8 + 0.3 * n), step(0.5, stop_) * clamp((0.2 - abs(j - 4.6)) / fs + 0.5, 0.0, 1.0) * min(1.0, 0.4 / fs) * step(0.25, vR.x * (stop_ < 1.5 ? 1.0 : -1.0)) * step(u, half_ - 0.35) * 0.9);
        vec2 mh = vec2(vR.x - 1.4, (fract(vR.y / 41.0) - 0.5) * 41.0); float mr = length(mh); c = mix(c, vec3(0.045) * (0.7 + 0.6 * step(0.5, fract(mh.x * 9.0)) * step(0.5, fract(mh.y * 9.0))), step(mr, 0.36) * smoothstep(0.5, 0.2, fu) * step(6.0, j)); } diffuseColor.rgb = c;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += STREETLIT * vec3(1.0, 0.60, 0.28) * diffuseColor.rgb * (0.22 + (kind > 1.5 && kind < 2.5 ? 0.2 : 1.5) * mix(0.3125, pow(0.5 + 0.5 * cos((vR.y - 6.0) * 6.28318 / (town > 0.5 ? 32.0 : 48.0)), 3.0), smoothstep(0.0, 14.0, j)));' /* pools of light under the lamps, evening out towards a junction */);
    finish?.patch(s);
  });
}

interface Pool { mesh: THREE.InstancedMesh; look: THREE.InstancedBufferAttribute; n: number; reach: number }
/** Height of the ground as it is drawn: flat triangles between the points of the map. */
export function drawnGround(w: World, x: number, y: number): number {
  const n = light() ? 2 : 1, fx = Math.max(0, Math.min(w.w - 1 - n, ((x + w.halfX) / w.dx - 0.5))) / n, fy = Math.max(0, Math.min(w.h - 1 - n, ((w.halfY - y) / w.dy - 0.5))) / n, c = Math.floor(fx) * n, r = Math.floor(fy) * n, u = fx - Math.floor(fx), v = fy - Math.floor(fy), i = r * w.w + c, z = w.z, b = z[i + n], d = z[i + n * w.w]; return (u + v < 1 ? z[i] + u * (b - z[i]) + v * (d - z[i]) : z[i + n * w.w + n] + (1 - u) * (d - z[i + n * w.w + n]) + (1 - v) * (b - z[i + n * w.w + n])) / 10;
}
/** Something the boat has knocked flying: where it is, how it moves, and how it lies. */
interface Loose { x: number; y: number; z: number; vx: number; vy: number; vz: number; lean: number; spin: number; way: number; rest: boolean }
export class Town {
  /** The lamps and lit shops about, for `lamps.ts`, and a number that goes up whenever they change. */ readonly lights: Lamp[] = []; lightsAt = 0;
  readonly group = new THREE.Group(); readonly city: City; readonly walkers: Walkers; /** Things knocked over so far. */ hits = 0; /** All ten pins down, until somebody has been told. */ strike = false; private pins = 0; readonly finds: Finds;
  private square: Square | null; private w: World; private far: number; private patches = new Map<string, THREE.Mesh | null>(); private finish = !old() ? new StreetFinish() : null; private street: THREE.MeshStandardMaterial; private pools: Record<ThingKind, Pool>; private shops: Pool; private people: Pool; private sx = NaN; private sy = NaN; private stale = false; private slot = new Map<Thing, [Pool, number]>(); private loose = new Map<Thing, Loose>(); private m = new THREE.Matrix4(); private tint: Float32Array;
  private crowd: Crowd | null = null; /** Parked cars, when they are the modelled ones. The pool then only says where they are. */ private parked: Fleet | null = null; private px = NaN; private py = NaN; private pf = NaN;
  /** Regional streetscape dresser (C-04a..d, active behind ?look=next on Balanced & Full). */
  private look: { update(x: number, y: number): void; dispose(): void } | null = null;
  constructor(w: World, city: City, low: boolean, square: Square | null = null, names = signs()) {
    this.square = square; this.street = streetMaterial(this.finish); this.w = w; this.city = city; const T = TOWN[drawing.level]; this.far = T.far; const warm = w.meta.look === 'tropic', kit = kitMaterial(), S = shapes(), near = T.small / 200;
    const pool = (g: THREE.BufferGeometry, m: THREE.Material, most: number, reach: number, k = 1, name = 'aS', tinted = false): Pool => { const look = new THREE.InstancedBufferAttribute(new Float32Array(most * k), k); look.setUsage(THREE.DynamicDrawUsage); if (!tinted) g.setAttribute(name, look); const mesh = new THREE.InstancedMesh(g, m, most); if (tinted) mesh.instanceColor = look; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = !light(); this.group.add(mesh); return { mesh, look, n: 0, reach }; };
    const small = (k: Exclude<ThingKind, 'car' | 'tree'>, most: number) => pool(S[k], kit, Math.ceil(most * Math.max(0.4, near)), T.small);
    this.pools = { lamp: pool(S.lamp, kit, light() ? 90 : 420, T.far * 0.8), bench: small('bench', 90), bin: small('bin', 110), hydrant: small('hydrant', 110), post: small('post', 90), stand: small('stand', 40), cart: small('cart', 40), shelter: small('shelter', 24), pin: small('pin', 25), gnome: small('gnome', 35), pink: small('pink', 50), bucket: small('bucket', 13), car: pool(S.car, kit, T.cars, T.small * 1.4), tree: pool(!old() ? grow(warm, light() ? 0 : 1)[warm ? 0 : 2] : warm ? palmTree() : light() ? plainSpecies(false)[2] : species(low)[2], old() ? treeMaterial(false, low) : leafyMaterial(), light() ? 60 : low ? 150 : 420, T.far * 0.75, 3, '', true) };
    if (modelled()) { const m = this.pools.car.mesh; m.removeFromParent(); this.parked = new Fleet(T.cars, taxiShare(!!square, true), false); this.group.add(this.parked.group); }
    this.shops = pool(shopGeometry(), shopMaterial(names), light() ? 80 : low ? 160 : 420, T.far * 0.75, 3);
    this.people = pool(personGeometry(), personMaterial(), Math.max(1, T.people), 0, 3); if (modelled() && T.people) { this.people.mesh.removeFromParent(); this.crowd = new Crowd(T.people, (x, y) => this.rise(x, y)); this.group.add(this.crowd.group); }
    this.walkers = new Walkers(city, T.people, Math.min(150, T.small));
    this.tint = new Float32Array(48); const c = new THREE.Color(); for (let i = 0; i < 16; i++) { if (warm) c.setRGB(0.055, 0.082, 0.024).multiplyScalar(0.8 + 0.5 * chance(i, 3)); else c.setHSL(0.235 + 0.05 * (chance(i, 1) - 0.5), 0.30 + 0.12 * chance(i, 2), 0.075 + 0.045 * chance(i, 3)); this.tint.set([c.r, c.g, c.b], i * 3); }
    this.finds = new Finds(w, city, kit, this.street, (x, y) => this.ground(x, y)); this.group.add(this.finds.group);
    if (hasEmpireStreets(w.meta.id)) { const e = new EmpireStreets(w, city, low); this.look = e; this.group.add(e.group); }
    else if (hasFlamingoStreets(w)) { const f = new FlamingoStreets(w, city, low); this.look = f; this.group.add(f.group); }
    else if (w.meta.id === 'foghorn') { const g = new FoghornStreets(w, city, low); if (g.active) { this.look = g; this.group.add(g.group); } }
    else if (w.meta.id === 'great-leaks') { const l = new LeaksStreets(w, city, low); if (l.active) { this.look = l; this.group.add(l.group); } }
    const g = new THREE.BufferGeometry(); for (const [n, k] of [['position', 3], ['normal', 3], ['aR', 4], ['aT', 1]] as const) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3 * k), k)); const one = new THREE.Mesh(g, this.street); one.visible = false; this.group.add(one); // so that its shader is ready before the first street is
  }
  /** Lets the shops this eye can see shine in a wet street. */
  shine(eye: THREE.Vector3, way: THREE.Vector3) { this.finish?.aim(eye, way); }
  /** How much higher the drawn pavement is at a spot than the ground she drives on. */
  rise(x: number, y: number): number { return this.square?.rise(x, y) ?? 0; }
  private laying = new Set<string>(); private eye: [number, number] = [0, 0];
  private ground(x: number, y: number): number { return drawnGround(this.w, x, y); }
  /** Height of the ground that a street lies on. Beside a main road it comes up, or down, to that. */
  private bed(near: boolean): (x: number, y: number) => number {
    return near ? (x, y) => this.city.bank(x, y, Math.max(0.3, this.ground(x, y)), OVER) : (x, y) => Math.max(0.3, this.ground(x, y));
  }
  private *lay(i: number, j: number): Work<THREE.Mesh | null> {
    const S = this.city.strips(i, j), K = this.city.kerbs, x0 = i * PATCH, y0 = j * PATCH, main = (c: { id: number }) => c.id < 0, near = K.touches(x0, y0, x0 + PATCH, y0 + PATCH, main);
    // Out to the edge of a main road's lanes. The rest of that road is drawn in streets.ts, and its own pavement up to where a street comes near.
    const own = (x: number, y: number, H: Hit[]) => { let m: Hit | null = null; for (const h of H) if (h.leg.c.id < 0 && (!m || h.d < m.d)) m = h; if (!m) return 1; const d = m.d, b = m.leg.c.pave, k = d < b ? K.gap(m) + 1 : 1; return Math.min(k, K.edge(x, y, main) + 0.45); };
    const F = yield* K.filling(x0, y0, x0 + PATCH, y0 + PATCH, 2, drawing.level === 'full' ? 0.04 : 0.09, near ? own : undefined); if (!S.length && !F.tar.length && !F.slab.length) return null;
    const B = new Bed([4, 1], this.bed(near)), rows = (q: (typeof S)[number], at: number[], t: number) => q.rows.map((r) => at.map((o) => ({ x: r.x + r.nx * o, y: r.y + r.ny * o, v: [o, r.s, q.half, r.j, t] })));
    for (const q of S) { const { half } = q; if (q.walk) { for (const k of [-1, 1]) yield* B.ribboning(rows(q, k < 0 ? [-half - q.pave, -half + 0.1] : [half - 0.1, half + q.pave], q.kind + 10), LIFT); } else yield* B.ribboning(rows(q, [-half, half], q.kind + (q.stop > 0 ? 20 : q.stop < 0 ? 40 : 0)), TOP); }
    const town = (x: number, y: number) => { let m: Hit | null = null; for (const h of K.near(x, y)) if (h.leg.c.id >= 0 && (!m || h.d < m.d)) m = h; return { m, kind: m && this.city.streets.kind[m.leg.c.id] === 1 ? 1 : 0 }; };
    for (const q of F.tar) yield* B.patching(q, TOP - 0.02, () => [0, 0, 4, 0, 1]);
    for (const q of F.stone) yield* B.patching(q, LIFT + 0.01, (x, y) => [4 + Math.max(0, Math.min(STONE - 0.08, K.edge(x, y))), 0.675, 4, 0, 11]);
    // Slabs run the way of the nearest street.
    for (const q of F.slab) { const { m } = town(q.rim[0], q.rim[1]), ux = m ? -m.gy : 1, uy = m ? m.gx : 0, X = q.rim[0], Y = q.rim[1]; yield* B.patching(q, LIFT, (x, y) => [904 + (x - X) * uy - (y - Y) * ux, (x - X) * ux + (y - Y) * uy, 4, 0, 11]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(B.v[0], 4)); g.setAttribute('aT', new THREE.Float32BufferAttribute(B.v[1], 1)); const n = new Float32Array(B.p.length); for (let k = 1; k < n.length; k += 3) n[k] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(B.ix); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.street); m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  }
  /** Puts one instance down. `a` is the way it faces; `lean` tips it over towards `way`. */
  private put(q: Pool, i: number, x: number, y: number, z: number, a: number, sx = 1, sy = 1, sz = 1) { if (this.square && q !== this.pools.car) z += this.rise(x, y); const s = Math.sin(a), c = Math.cos(a), m = q.mesh.instanceMatrix.array as Float32Array, o = i * 16; m[o] = -c * sx; m[o + 1] = 0; m[o + 2] = -s * sx; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = sy; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = s * sz; m[o + 9] = 0; m[o + 10] = -c * sz; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = z; m[o + 14] = -y; m[o + 15] = 1; }
  /** Sets a car down on a hill. */
  private slope(q: Pool, i: number, x: number, y: number, a: number) { const s = Math.sin(a) * 1.4, c = Math.cos(a) * 1.4, f = this.ground(x + s, y + c), b = this.ground(x - s, y - c), d = (f - b) / 2.8, k = 1 / Math.hypot(1, d), m = q.mesh.instanceMatrix.array as Float32Array, o = i * 16; m[o + 4] = -Math.sin(a) * d * k; m[o + 5] = k; m[o + 6] = Math.cos(a) * d * k; m[o + 8] *= k; m[o + 9] = d * k; m[o + 10] *= k; m[o + 13] = (f + b) / 2 + TOP; }
  private fill(x: number, y: number) {
    this.slot.clear(); const P = this.pools, all: { q: Pool; t: Thing; d: number }[] = [], fronts: { s: Shop; d: number }[] = []; for (const k in P) P[k as ThingKind].n = 0; this.shops.n = 0; const R = this.far + 60;
    for (let i = Math.floor((x - R) / PATCH); i <= Math.floor((x + R) / PATCH); i++) for (let j = Math.floor((y - R) / PATCH); j <= Math.floor((y + R) / PATCH); j++) { if (!this.patches.has(`${i},${j}`)) continue; for (const t of this.city.things(i, j)) { const q = P[t.kind], d = Math.hypot(t.x - x, t.y - y); if (d < q.reach) all.push({ q, t, d }); } for (const s of this.city.shops(i, j)) { const d = Math.hypot(s.x - x, s.y - y); if (d < this.shops.reach && !this.square?.owns(s.x, s.y)) fronts.push({ s, d }); } }
    all.sort((a, b) => a.d - b.d); fronts.sort((a, b) => a.d - b.d); // when there is no room for everything, the nearest go first
    for (const { q, t } of all) { if (q.n >= q.mesh.instanceMatrix.count) continue; const i = q.n++; this.slot.set(t, [q, i]); const k = this.tall(t); this.put(q, i, t.x, t.y, t.z + LIFT, t.kind === 'tree' ? t.look * 40 : t.a, k * (t.kind === 'tree' ? 0.95 : 1), k, k * (t.kind === 'tree' ? 0.95 : 1)); if (t.kind === 'tree') (q.look.array as Float32Array).set(this.tint.subarray(Math.floor(t.look * 15.9) * 3, Math.floor(t.look * 15.9) * 3 + 3), i * 3); else (q.look.array as Float32Array)[i] = t.look; const l = this.loose.get(t); if (l) this.lie(t, l); else if (t.kind === 'car') this.slope(q, i, t.x, t.y, t.a); }
    if (lamplit()) this.kindle(all, fronts);
    this.finish?.update(this.square ? [...fronts, ...this.square.fronts.map((s) => ({ s, d: Math.hypot(s.x - x, s.y - y) }))].sort((a, b) => a.d - b.d) : fronts);
    this.pools.car.mesh.userData.moved = true;
    for (const { s } of fronts) { const q = this.shops; if (q.n >= q.mesh.instanceMatrix.count) break; const i = q.n++; this.put(q, i, s.x, s.y, s.z + LIFT, s.a, s.w); (q.look.array as Float32Array).set([s.name, s.look, s.w], i * 3); }
    for (const q of [...Object.values(P), this.shops]) { q.mesh.count = q.n; q.mesh.visible = q.n > 0; q.mesh.instanceMatrix.needsUpdate = q.look.needsUpdate = true; } for (const t of this.loose.keys()) if (Math.hypot(t.x - x, t.y - y) > this.far * 1.5) this.loose.delete(t);
  }
  /** Lists what gives light at night. */
  private kindle(all: { t: Thing }[], fronts: { s: Shop }[]) {
    const L = this.lights, P = this.pools.lamp; L.length = 0; this.lightsAt++;
    for (const { t } of all) if (t.kind === 'lamp') { const at = this.slot.get(t); if (at) (P.look.array as Float32Array)[at[1]] = hueOf(t.x, t.y, t.look); if (!this.loose.has(t)) L.push(streetLamp(t.x, t.y, t.z + LIFT + this.rise(t.x, t.y), t.a, t.look)); else if (at) (P.look.array as Float32Array)[at[1]] = 9; }
    for (const { s } of fronts) L.push(shopLamp(s, signGlow(s.look))); for (const s of this.square?.fronts ?? []) L.push(shopLamp(s, s.glow!));
  }
  /** How tall a tree is. Everything else is made at its own size. */
  private tall(t: Thing) { return t.kind !== 'tree' ? 1 : this.w.meta.look === 'tropic' ? 7 + 4 * t.look : 5 + 3 * t.look; }
  private lie(t: Thing, l: Loose) { const s = this.slot.get(t); if (!s) return; const [q, i] = s, k = t.kind === 'car' ? 0 : 1; const h = this.tall(t), wide = t.kind === 'tree' ? h * 0.95 : 1; this.put(q, i, l.x, l.y, l.z + LIFT, t.kind === 'tree' ? t.look * 40 : t.a + (k ? 0 : l.spin), wide, h, wide); if (!k) this.slope(q, i, l.x, l.y, t.a + l.spin); else { const m = this.m.fromArray(q.mesh.instanceMatrix.array, i * 16), at = new THREE.Vector3().setFromMatrixPosition(m); m.setPosition(0, 0, 0).premultiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(l.way), 0, Math.sin(l.way)), -l.lean)).setPosition(at.x, at.y + Math.sin(l.lean) * Math.min(0.3, t.r), at.z); m.toArray(q.mesh.instanceMatrix.array, i * 16); } q.mesh.instanceMatrix.needsUpdate = true; q.mesh.userData.moved = true; }
  private hit(b: Danger, own: boolean) {
    if (!b.on) return; const s = Math.sin(b.h), c = Math.cos(b.h), sp = Math.hypot(b.vx, b.vy); for (const t of this.city.around(b.x, b.y, b.len / 2 + 3)) { const tree = t.kind === 'tree', l = this.loose.get(t); if ((l && tree) || (l && !l.rest && t.kind !== 'car')) continue; const X = l?.x ?? t.x, Y = l?.y ?? t.y, dx = X - b.x, dy = Y - b.y, f = dx * s + dy * c, r = dx * c - dy * s, pad = t.kind === 'car' ? 1.1 : t.r * 0.6; if (Math.abs(f) > b.len / 2 + pad || Math.abs(r) > b.beam / 2 + pad || sp < 0.2) continue; const side = r < 0 ? -1 : 1, k = t.kind === 'car' ? 0.75 : 1.15, u = tree ? 0 : 1; if (!l && own) this.hits++; if (!l && t.kind === 'lamp') this.stale = true; this.loose.set(t, { x: X, y: Y, z: l?.z ?? t.z, vx: u * (b.vx * k + c * side * (1 + sp * 0.35)), vy: u * (b.vy * k - s * side * (1 + sp * 0.35)), vz: t.kind === 'car' || tree ? 0 : l ? 0.4 : Math.min(5, 1 + sp * 0.35), lean: l?.lean ?? 0, spin: l?.spin ?? 0, way: Math.atan2(b.vx, b.vy), rest: false }); }
  }
  /** What she runs into gives way: small things fly, cars are shoved aside, trees go over where they stand. */
  private knock(own: Danger, others: readonly Danger[], dt: number) {
    this.hit(own, true); for (const b of others) this.hit(b, false);
    // A pin that is hit takes others with it.
    for (const [t, l] of [...this.loose]) { if (t.kind !== 'pin' || l.rest || Math.hypot(l.vx, l.vy) < 1) continue; for (const o of this.city.around(l.x, l.y, 1.3)) if (o.kind === 'pin' && !this.loose.has(o)) { const dx = o.x - l.x, dy = o.y - l.y, d = Math.hypot(dx, dy) || 1, v = Math.hypot(l.vx, l.vy) * 0.7; this.loose.set(o, { x: o.x, y: o.y, z: o.z, vx: (l.vx * 0.4 + (dx / d) * v * 0.7), vy: (l.vy * 0.4 + (dy / d) * v * 0.7), vz: 1, lean: 0, spin: 0, way: Math.atan2(dx, dy), rest: false }); } }
    let down = 0; for (const t of this.loose.keys()) if (t.kind === 'pin') down++; if (down === 10 && this.pins < 10 && own.on) this.strike = true; this.pins = down;
    for (const [t, l] of this.loose) {
      if (l.rest) continue; const car = t.kind === 'car', z = this.w.height(l.x, l.y); l.vz -= 9.8 * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.z = Math.max(z, l.z + l.vz * dt); if (car) l.spin += (chance(Math.round(t.x), Math.round(t.y)) - 0.5) * Math.hypot(l.vx, l.vy) * dt * 0.5; else l.lean = Math.min(1.5, l.lean + dt * (t.kind === 'tree' ? 0.5 + 2.5 * l.lean : 5)); if (l.z <= z + 0.01) { l.vz = l.vz < -2 ? -l.vz * 0.3 : 0; const k = Math.exp(-dt * (car ? 2.6 : 3.4)); l.vx *= k; l.vy *= k; } if (Math.hypot(l.vx, l.vy) < 0.1 && l.z <= z + 0.01 && (car || l.lean >= 1.5)) l.rest = true; this.lie(t, l);
    }
  }
  /** Parked cars near the camera. */ get parkedNear() { return this.parked?.near; }
  /** Shows the parked cars again when one has moved, or when near and far have changed. */
  private park(x: number, y: number) {
    const f = this.parked, q = this.pools.car; if (!f || (!q.mesh.userData.moved && this.pf === facing() && Math.hypot(x - this.px, y - this.py) < 3)) return; this.pf = facing(); q.mesh.userData.moved = false; this.px = x; this.py = y; f.start(x, y); for (let i = 0; i < q.n; i++) f.add(q.mesh.instanceMatrix.array, i * 16, (q.look.array as Float32Array)[i], 0.4, 0, -1); f.finish();
  }
  /** `x`, `y` is where the camera is. `now` builds everything in reach at once, for the first picture. */
  update(dt: number, x: number, y: number, boat: Danger, now = false, others: readonly Danger[] = []) {
    this.square?.update(x, y); this.look?.update(x, y); const R = this.far; this.eye = [x, y]; for (let i = Math.floor((x - R) / PATCH); i <= Math.floor((x + R) / PATCH); i++) for (let j = Math.floor((y - R) / PATCH); j <= Math.floor((y + R) / PATCH); j++) { const k = `${i},${j}`; if (this.patches.has(k) || (!now && this.laying.has(k))) continue; const put = (m: THREE.Mesh | null) => { this.laying.delete(k); this.patches.set(k, m); if (m) { this.group.add(m); this.stale = true; } }; if (now) put(whole(this.lay(i, j))); else { this.laying.add(k); chores.add(this.lay(i, j), put, () => Math.hypot((i + 0.5) * PATCH - this.eye[0], (j + 0.5) * PATCH - this.eye[1])); } }
    if (Math.hypot(x - this.sx, y - this.sy) > 18 || Number.isNaN(this.sx) || (this.stale && !this.laying.size)) {
      this.sx = x; this.sy = y; this.stale = false; for (const [k, m] of this.patches) { const [i, j] = k.split(',').map(Number); if (Math.hypot((i + 0.5) * PATCH - x, (j + 0.5) * PATCH - y) < R * 1.25 + PATCH) continue; if (m) { this.group.remove(m); m.geometry.dispose(); } this.patches.delete(k); } this.fill(x, y); }
    this.park(x, y); this.finds.update(Math.min(dt, 0.1), x, y, boat); if (dt > 0) this.knock(boat, others, Math.min(dt, 0.1)); if (dt > 0 && TOWN[drawing.level].people) { this.walkers.step(Math.min(dt, 0.1), x, y, boat); const q = this.people, l = this.walkers.list, a = q.look.array as Float32Array; if (this.crowd) { this.crowd.update(l, x, y, LIFT); return; } for (let i = 0; i < l.length; i++) { const p = l[i], k = 0.92 + 0.14 * chance(Math.floor(p.look * 1e6), 1); this.put(q, i, p.x, p.y, p.z + LIFT, p.a, k, k, k); a[3 * i] = p.look; a[3 * i + 1] = p.gait; a[3 * i + 2] = p.fright; } q.mesh.count = l.length; q.mesh.visible = l.length > 0; q.mesh.instanceMatrix.needsUpdate = q.look.needsUpdate = true; }
  }
  dispose() { this.look?.dispose(); }
}
