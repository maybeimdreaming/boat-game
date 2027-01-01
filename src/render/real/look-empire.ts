// Empire Harbor's Midtown street life (C-04a): cantilevered NYC steel traffic signal mast arms with glowing red/amber/green
// lenses, glowing vertical avenue neon blade signs, classic green cast-iron subway entrance kiosks with white/emerald globes,
// and granite sidewalk tree planters, iron street bollards & NYC steam-vent stacks. Active only on `empire-harbor` when
// `?look=next` is on and not on Light; batched into 4 lightweight InstancedMesh draw calls via `air(...)`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PATCH, chance } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { RISE } from './paving.ts';
import { SQUARE, BLOCKS } from './square.ts';
import { dress } from './surfaces.ts';

export const EMPIRE_PLACE = 'empire-harbor';
/** Whether Empire Harbor's street-level props are active in this run. */
export const hasEmpireStreets = (id: string) => id === EMPIRE_PLACE && next() && !light();

const LIFT = 0.07;
const OVER = 0.09;
/** Cull radius in metres: Balanced (low) vs Full. */
export const EMPIRE_REACH = { low: 260, full: 360 } as const;

type RGB = readonly [number, number, number];
/** Vibrant Midtown neon blade-sign palette (linear-friendly RGB). */
const NEON_PALETTE: readonly RGB[] = [
  [0.10, 0.88, 1.00], // electric cyan
  [1.00, 0.72, 0.14], // warm gold
  [1.00, 0.20, 0.18], // coral red
  [1.00, 0.16, 0.70], // neon magenta
  [0.10, 0.94, 0.50], // emerald
  [1.00, 0.48, 0.16], // marquee amber
];

interface SignalItem { x: number; y: number; z: number; a: number; phase: number }
interface BladeItem { x: number; y: number; z: number; a: number; sy: number; color: RGB; seed: number }
interface SubwayItem { x: number; y: number; z: number; a: number; seed: number }
interface SidewalkItem { x: number; y: number; z: number; a: number; variant: number; scale: number }

interface PatchItems {
  signals: SignalItem[];
  blades: BladeItem[];
  subways: SubwayItem[];
  sidewalk: SidewalkItem[];
}

/** Exact triangulated ground height (mirrors `drawnGround` in city.ts without circular import). */
function groundAt(w: World, x: number, y: number): number {
  const n = light() ? 2 : 1;
  const fx = Math.max(0, Math.min(w.w - 1 - n, (x + w.halfX) / w.dx - 0.5)) / n;
  const fy = Math.max(0, Math.min(w.h - 1 - n, (w.halfY - y) / w.dy - 0.5)) / n;
  const c = Math.floor(fx) * n, r = Math.floor(fy) * n;
  const u = fx - Math.floor(fx), v = fy - Math.floor(fy);
  const i = r * w.w + c, z = w.z, b = z[i + n], d = z[i + n * w.w];
  const h = u + v < 1
    ? z[i] + u * (b - z[i]) + v * (d - z[i])
    : z[i + n * w.w + n] + (1 - u) * (d - z[i + n * w.w + n]) + (1 - v) * (b - z[i + n * w.w + n]);
  return h / 10;
}

/** Pavement elevation at (x, y), banking smoothly to main roads and rising on Midtown square blocks. */
function surfaceZ(w: World, city: City, x: number, y: number): number {
  const g = Math.max(0.3, groundAt(w, x, y));
  let z = city.bank(x, y, g, OVER) + LIFT;
  for (const b of BLOCKS) {
    if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) { z += RISE; break; }
  }
  return z;
}

/** Normalises a sub-geometry with vertex colour and `aTag = [tag, partId]` for clean merging. */
function stamp(g: THREE.BufferGeometry, c: RGB, tag = 0, partId = 0): THREE.BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g.clone();
  if (!q.attributes.normal) q.computeVertexNormals();
  const n = q.attributes.position.count;
  if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  for (const k of Object.keys(q.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') q.deleteAttribute(k);
  }
  const col = new Float32Array(n * 3);
  const aTag = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    aTag[i * 2] = tag; aTag[i * 2 + 1] = partId;
  }
  q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  q.setAttribute('aTag', new THREE.BufferAttribute(aTag, 2));
  return q;
}

const mkBox = (w: number, h: number, l: number, x = 0, y = 0, z = 0) =>
  new THREE.BoxGeometry(w, h, l).translate(x, y, z);

const mkCyl = (r0: number, r1: number, h: number, segs: number, x = 0, y = 0, z = 0, open = false) =>
  new THREE.CylinderGeometry(r0, r1, h, segs, 1, open).translate(x, y, z);

/** Facing plane along +X (dir = +1) or -X (dir = -1), centred at (x, y, z), width along Z and height along Y. */
function mkSideQuad(wZ: number, hY: number, x: number, y: number, z: number, dir: 1 | -1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(wZ, hY);
  g.rotateY(dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

// ---- 1. Overhead NYC steel traffic signal mast arms ----
// Local origin at pole foot on sidewalk corner; +z overhangs out across traffic lanes; +x/-x face traffic along the avenue.
// aTag.x: 0 steel/yellow housing, 1 red lens, 2 amber lens, 3 green lens, 4 pedestrian indicator.
function signalGeometry(low: boolean): THREE.BufferGeometry {
  const n = low ? 4 : 5;
  const STEEL: RGB = [0.09, 0.10, 0.115];
  const DARK: RGB = [0.025, 0.028, 0.032];
  const YELLOW: RGB = [0.76, 0.50, 0.03];
  const parts: THREE.BufferGeometry[] = [
    // Tapered base plinth (sunk 0.12 m so slopes never expose gaps) & main steel vertical pole
    stamp(mkCyl(0.16, 0.21, 0.78, n, 0, 0.27, 0, true), STEEL),
    stamp(mkCyl(0.095, 0.135, 5.55, n, 0, 3.38, 0, true), STEEL),
    // Cantilevered horizontal mast arm extending 4.6 m over carriageway + diagonal gusset brace
    stamp(mkBox(0.14, 0.16, 4.65, 0, 5.72, 2.28), STEEL),
    stamp(new THREE.BoxGeometry(0.08, 0.09, 1.55).rotateX(-0.35).translate(0, 5.38, 0.72), STEEL),
    // Lower pedestrian WALK / DON'T WALK box mounted on pole
    stamp(mkBox(0.24, 0.34, 0.26, 0, 2.75, 0.24), DARK),
    stamp(mkSideQuad(0.18, 0.24, 0.125, 2.75, 0.24, 1), [0.95, 0.45, 0.12], 4),
    stamp(mkSideQuad(0.18, 0.24, -0.125, 2.75, 0.24, -1), [0.95, 0.45, 0.12], 4),
  ];
  // Two overhead yellow NYC signal housings hanging along the mast arm, visible from BOTH directions (+x and -x)
  for (const zAt of [2.35, 4.25]) {
    parts.push(stamp(mkBox(0.28, 0.90, 0.30, 0, 5.18, zAt), YELLOW));
    for (const dir of [1, -1] as const) {
      const lx = dir * 0.148;
      // 3 glowing lenses (top=red, mid=amber, bottom=green) on dark visored bezel
      parts.push(stamp(mkSideQuad(0.20, 0.22, lx, 5.44, zAt, dir), [1.0, 0.06, 0.03], 1));
      parts.push(stamp(mkSideQuad(0.20, 0.22, lx, 5.18, zAt, dir), [1.0, 0.58, 0.04], 2));
      parts.push(stamp(mkSideQuad(0.20, 0.22, lx, 4.92, zAt, dir), [0.05, 1.0, 0.38], 3));
    }
  }
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

function signalMaterial(): THREE.MeshStandardMaterial {
  return air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.52 }), 'empire-signal', (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTag; attribute float aPhase; varying float vTag; varying float vPhase; varying vec2 vUv; varying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTag = aTag.x; vPhase = aPhase; vUv = uv; vLocal = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTag; varying float vPhase; varying vec2 vUv; varying vec3 vLocal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 sigGlow = vec3(0.0);
        if (vTag > 0.5) {
          float cyc = fract(uT * 0.055 + vPhase);
          float on = 0.0;
          if (vTag < 1.5) on = step(0.52, cyc); // red
          else if (vTag < 2.5) on = step(0.42, cyc) * step(cyc, 0.52); // amber
          else if (vTag < 3.5) on = step(cyc, 0.42); // green
          else on = step(0.48, cyc); // ped walk/hand
          vec2 d = vUv - 0.5;
          float disc = 1.0 - smoothstep(0.30, 0.46, length(d));
          float core = 1.0 - smoothstep(0.0, 0.28, length(d));
          vec3 col = vTag > 3.5 ? mix(vec3(0.95, 0.92, 0.85), vec3(1.0, 0.34, 0.06), step(0.52, cyc)) : diffuseColor.rgb;
          diffuseColor.rgb = mix(vec3(0.025, 0.028, 0.032), col * (0.14 + 0.86 * on), disc);
          sigGlow = col * disc * (0.7 + 0.6 * core) * on * mix(1.35, 5.4, uNight);
        } else {
          float baseAo = mix(0.62, 1.0, smoothstep(-0.05, 0.52, vLocal.y));
          float g = texture2D(uNoise, vWp.xz * 1.8 + vec2(vWp.y * 1.4)).g;
          diffuseColor.rgb *= (0.90 + 0.20 * g) * baseAo;
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sigGlow + uNight * max(diffuseColor.rgb, vec3(0.06)) * vec3(0.20, 0.14, 0.09) * 0.25 + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.30) * 0.10;');
  });
}

// ---- 2. Glowing avenue vertical neon blade signs & illuminated marquees ----
// Local origin at wall mount; +z projects out over sidewalk; +x/-x are double-sided illuminated neon sign faces.
// aTag.x: 0 steel bracket/casing, 1 glowing side face, 2 glowing front edge strip.
function bladeGeometry(): THREE.BufferGeometry {
  const IRON: RGB = [0.055, 0.062, 0.075];
  const FACE: RGB = [1, 1, 1];
  const parts: THREE.BufferGeometry[] = [
    // Heavy steel wall mounting strut connecting building facade to blade casing
    stamp(mkBox(0.08, 2.30, 0.44, 0, 0, 0.18), IRON),
    // Vertical steel sign casing
    stamp(mkBox(0.16, 3.12, 0.94, 0, 0, 0.84), IRON),
    // Double-sided glowing vertical neon faces (+x and -x) + narrow front spine neon strip (+z)
    stamp(mkSideQuad(0.86, 2.94, 0.088, 0, 0.84, 1), FACE, 1),
    stamp(mkSideQuad(0.86, 2.94, -0.088, 0, 0.84, -1), FACE, 1),
    stamp(new THREE.PlaneGeometry(0.13, 2.94).translate(0, 0, 1.318), FACE, 2),
  ];
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

function bladeMaterial(): THREE.MeshStandardMaterial {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.35 }), 'empire-blade', (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTag; attribute float aSeed; varying float vTag; varying float vSeed; varying vec2 vUv; varying vec3 vTint;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTag = aTag.x; vSeed = aSeed; vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(0.2, 0.85, 1.0);
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTag; varying float vSeed; varying vec2 vUv; varying vec3 vTint;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 neonGlow = vec3(0.0);
        if (vTag < 0.5) {
          diffuseColor.rgb = vec3(0.055, 0.062, 0.075);
        } else if (vTag < 1.5) {
          // Vertical art-deco neon border + glowing stacked typographic letter bars
          vec2 e = min(vUv, 1.0 - vUv);
          float border = smoothstep(0.095, 0.055, min(e.x, e.y * 2.6)) * smoothstep(0.015, 0.035, min(e.x, e.y * 2.6));
          float rows = floor(5.0 + fract(vSeed * 17.3) * 4.0);
          float rowId = floor(vUv.y * rows);
          float ry = fract(vUv.y * rows);
          float glyphW = 0.22 + 0.20 * fract(sin(rowId * 19.7 + vSeed * 83.1) * 43758.5);
          float glyph = step(abs(vUv.x - 0.5), glyphW) * smoothstep(0.18, 0.28, ry) * smoothstep(0.86, 0.74, ry);
          float midCut = 1.0 - 0.55 * step(abs(vUv.x - 0.5), 0.06) * step(0.45, fract(sin(rowId * 41.3 + vSeed * 29.0) * 12345.6));
          float tube = clamp(border * 1.15 + glyph * midCut * 0.95, 0.0, 1.0);
          // Subtle warm-white tube core & rich painted enamel backplate by day
          vec3 backDay = vTint * 0.22 + vec3(0.04, 0.045, 0.055);
          vec3 inkDay = mix(vTint * 0.85, vec3(0.95, 0.93, 0.88), 0.45);
          diffuseColor.rgb = mix(backDay, inkDay, tube);
          float pulse = 0.94 + 0.06 * sin(uT * (1.8 + 1.4 * vSeed) + vSeed * 21.0);
          vec3 tubeCol = mix(vTint, vec3(1.0, 0.98, 0.94), 0.34);
          neonGlow = (backDay * 0.32 + tubeCol * (0.45 + 2.35 * tube)) * pulse * mix(0.10, 1.55, uNight);
        } else {
          // Front spine neon edge strip facing the avenue
          float band = smoothstep(0.04, 0.10, vUv.y) * smoothstep(0.96, 0.90, vUv.y);
          vec3 edgeCol = mix(vTint, vec3(1.0, 0.95, 0.85), 0.28);
          diffuseColor.rgb = mix(vec3(0.06), edgeCol * 0.75, band);
          neonGlow = edgeCol * band * mix(0.12, 2.2, uNight);
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += neonGlow + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.30) * 0.08;');
  });
}

// ---- 3. Classic green cast-iron NYC subway entrance kiosks ----
// Local origin at centre of stairwell footprint on sidewalk; +z toward open stair entry header & twin glowing globes.
// aTag.x: 0 granite/iron structure, 1 cast-iron railing panel, 2 descending stair pit, 3 subway header sign, 4 glowing entrance globe.
function subwayGeometry(low: boolean): THREE.BufferGeometry {
  const GREEN: RGB = [0.028, 0.135, 0.072];
  const GRANITE: RGB = [0.34, 0.335, 0.32];
  const DARK: RGB = [0.015, 0.02, 0.022];
  const WHITE: RGB = [1, 1, 1];
  const n = low ? 5 : 6;
  const parts: THREE.BufferGeometry[] = [
    // Granite perimeter curb (sunk 0.10 m into ground)
    stamp(mkBox(1.76, 0.26, 3.48, 0, 0.03, 0), GRANITE, 0),
    // Recessed stair well visual deck (procedural descending concrete steps in fragment shader)
    stamp(new THREE.PlaneGeometry(1.48, 3.16).rotateX(-Math.PI / 2).translate(0, 0.172, 0.04), DARK, 2),
    // 3-sided dark hunter-green cast-iron railings (left, right, back — shaded top handrail + picket bars)
    stamp(mkBox(0.09, 0.98, 3.40, -0.82, 0.65, -0.02), GREEN, 1),
    stamp(mkBox(0.09, 0.98, 3.40, 0.82, 0.65, -0.02), GREEN, 1),
    stamp(mkBox(1.74, 0.98, 0.09, 0, 0.65, -1.68), GREEN, 1),
    // Two tall front cast-iron lamp newel posts flanking the stair entrance
    stamp(mkCyl(0.055, 0.085, 3.05, n, -0.82, 1.56, 1.66, true), GREEN, 0),
    stamp(mkCyl(0.055, 0.085, 3.05, n, 0.82, 1.56, 1.66, true), GREEN, 0),
    // Overhead subway entrance header hood beam + front/back illuminated header faces
    stamp(mkBox(1.80, 0.42, 0.22, 0, 2.68, 1.66), GREEN, 0),
    stamp(new THREE.PlaneGeometry(1.60, 0.30).translate(0, 2.68, 1.778), WHITE, 3),
    stamp(new THREE.PlaneGeometry(1.60, 0.30).rotateY(Math.PI).translate(0, 2.68, 1.542), WHITE, 3),
    // Twin iconic half-emerald / half-white NYC subway entrance globe lamps atop the front posts
    stamp(new THREE.SphereGeometry(0.20, n, 3).translate(-0.82, 3.22, 1.66), WHITE, 4),
    stamp(new THREE.SphereGeometry(0.20, n, 3).translate(0.82, 3.22, 1.66), WHITE, 4),
  ];
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

function subwayMaterial(): THREE.MeshStandardMaterial {
  const mat = air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.42 }), 'empire-subway', (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTag; varying float vTag; varying vec2 vUv; varying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTag = aTag.x; vUv = uv; vLocal = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTag; varying vec2 vUv; varying vec3 vLocal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 subGlow = vec3(0.0);
        float baseAo = mix(0.60, 1.0, smoothstep(-0.05, 0.50, vLocal.y));
        if (vTag < 0.5) {
          diffuseColor.rgb *= baseAo;
        } else if (vTag > 0.5 && vTag < 1.5) {
          // Cast-iron picket balusters & decorative mid-rail modulation
          float picket = smoothstep(0.18, 0.30, abs(fract(vUv.x * 14.0) - 0.5));
          float rail = step(0.82, vUv.y) + step(vUv.y, 0.16);
          diffuseColor.rgb *= mix(0.45, 1.15, max(picket, rail)) * baseAo;
        } else if (vTag > 1.5 && vTag < 2.5) {
          // Descending subterranean steps fading into warm subterranean glow
          float depth = 1.0 - vUv.y;
          float stepEdge = smoothstep(0.08, 0.16, fract(vUv.y * 11.0));
          vec3 stair = mix(vec3(0.16, 0.16, 0.15), vec3(0.015, 0.02, 0.025), smoothstep(0.0, 0.85, depth));
          diffuseColor.rgb = stair * (0.72 + 0.28 * stepEdge);
          // Warm station tunnel spill from underground at night
          subGlow = vec3(0.95, 0.82, 0.52) * smoothstep(0.25, 0.95, depth) * 0.45 * uNight;
        } else if (vTag > 2.5 && vTag < 3.5) {
          // Illuminated dark-emerald subway header sign with crisp white title band & route bullet dots
          vec3 bg = vec3(0.015, 0.08, 0.045);
          float bar = smoothstep(0.30, 0.36, vUv.y) * smoothstep(0.76, 0.70, vUv.y) * smoothstep(0.08, 0.11, vUv.x) * smoothstep(0.74, 0.71, vUv.x);
          float letters = bar * step(0.24, fract(vUv.x * 18.0));
          float d1 = 1.0 - smoothstep(0.038, 0.048, length((vUv - vec2(0.82, 0.53)) * vec2(2.6, 1.0)));
          float d2 = 1.0 - smoothstep(0.038, 0.048, length((vUv - vec2(0.90, 0.53)) * vec2(2.6, 1.0)));
          vec3 bullet = d1 * vec3(0.12, 0.72, 0.32) + d2 * vec3(0.95, 0.42, 0.10);
          diffuseColor.rgb = mix(bg, vec3(0.94, 0.94, 0.90), letters) + bullet;
          subGlow = (bg * 0.55 + vec3(0.95, 0.96, 0.90) * letters * 1.45 + bullet * 1.8) * mix(0.18, 1.65, uNight);
        } else if (vTag > 3.5) {
          // Iconic NYC half-emerald / half-warm-white subway entrance globe lamp
          float upper = smoothstep(-0.02, 0.04, vLocal.y - 3.22);
          vec3 emerald = vec3(0.06, 0.96, 0.44);
          vec3 warmWhite = vec3(1.0, 0.96, 0.84);
          vec3 globeCol = mix(emerald, warmWhite, upper);
          diffuseColor.rgb = globeCol;
          subGlow = globeCol * mix(0.55, 4.2, uNight);
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += subGlow + uNight * max(diffuseColor.rgb, vec3(0.05)) * vec3(0.20, 0.13, 0.08) * 0.28 * step(vTag, 1.5) + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.30) * 0.10;');
  });
  dress(mat, 'castwall', { tint: 0.88, bump: 0.85, vary: true });
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('if (uSfK > 0.0) {', 'if (uSfK > 0.0 && vTag < 1.5) {');
  };
  mat.customProgramCacheKey = () => `${key}|sub-stone`;
  mat.needsUpdate = true;
  return mat;
}

// ---- 4. Granite sidewalk tree planters, iron street bollards & NYC steam-vent pipes ----
// Packed into 1 InstancedMesh; instanced attribute `aVar` (0=planter+fence, 1=iron bollard pair, 2=steam-vent pipe)
// collapses the inactive sub-parts in the vertex shader so every variant costs 0 extra draw calls!
function sidewalkGeometry(low: boolean): THREE.BufferGeometry {
  const GRANITE: RGB = [0.40, 0.39, 0.37];
  const IRON: RGB = [0.04, 0.045, 0.052];
  const ORANGE: RGB = [0.92, 0.30, 0.04];
  const n = low ? 4 : 5;
  const parts: THREE.BufferGeometry[] = [
    // Variant 0 (partId = 0): Granite sidewalk tree-pit planter border + low wrought-iron perimeter guard fence
    stamp(mkBox(1.56, 0.28, 1.56, 0, 0.06, 0), GRANITE, 1, 0),
    stamp(new THREE.CylinderGeometry(1.06, 1.06, 0.38, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.39, 0), IRON, 2, 0),
    // Variant 1 (partId = 1): Pair of heavy cast-iron avenue street bollards with pale reflective collar
    stamp(mkBox(0.18, 0.96, 0.18, -0.75, 0.42, 0), IRON, 3, 1),
    stamp(mkBox(0.18, 0.96, 0.18, 0.75, 0.42, 0), IRON, 3, 1),
    // Variant 2 (partId = 2): Iconic NYC orange-and-white striped sidewalk steam-vent pipe + flared top collar
    stamp(mkCyl(0.135, 0.155, 2.45, n, 0, 1.15, 0, true), ORANGE, 4, 2),
    stamp(mkCyl(0.19, 0.14, 0.18, n, 0, 2.42, 0, true), [0.92, 0.92, 0.90], 5, 2),
  ];
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

function sidewalkMaterial(): THREE.MeshStandardMaterial {
  const mat = air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.25, side: THREE.DoubleSide }), 'empire-sidewalk', (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTag; attribute float aVar; varying float vTag; varying vec2 vUv; varying vec3 vLocal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTag = aTag.x; vUv = uv; vLocal = position;
        float keep = 1.0 - step(0.4, abs(aTag.y - aVar));
        transformed *= keep;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTag; varying vec2 vUv; varying vec3 vLocal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 sideGlow = vec3(0.0);
        float baseAo = mix(0.60, 1.0, smoothstep(-0.05, 0.50, vLocal.y));
        if (vTag > 0.5 && vTag < 1.5) {
          // Granite planter curb around dark soil mulch pit
          float inPit = step(abs(vLocal.x), 0.58) * step(abs(vLocal.z), 0.58) * step(0.18, vLocal.y);
          float grain = texture2D(uNoise, vWp.xz * 2.1).g;
          vec3 granite = diffuseColor.rgb * (0.86 + 0.28 * grain) * baseAo;
          vec3 soil = vec3(0.07, 0.052, 0.036) * (0.78 + 0.44 * grain);
          diffuseColor.rgb = mix(granite, soil, inPit);
        } else if (vTag > 1.5 && vTag < 2.5) {
          // Wrought-iron hooped tree-pit guard fence: vertical iron bars & top rail
          float bar = step(0.72, abs(fract(vUv.x * 24.0) - 0.5) * 2.0);
          float topRail = step(0.82, vUv.y);
          float botRail = step(vUv.y, 0.14);
          if (max(bar, max(topRail, botRail)) < 0.5) discard;
          diffuseColor.rgb = vec3(0.042, 0.046, 0.054) * baseAo;
        } else if (vTag > 2.5 && vTag < 3.5) {
          // Iron bollard with high-vis pale reflective band near top
          float band = step(0.70, vLocal.y) * step(vLocal.y, 0.80);
          diffuseColor.rgb = mix(diffuseColor.rgb * baseAo, vec3(0.86, 0.82, 0.64), band);
          sideGlow = vec3(0.95, 0.84, 0.52) * band * 0.35 * uNight;
        } else if (vTag > 3.5 && vTag < 4.5) {
          // NYC orange & white diagonal striped steam-vent chimney
          float stripe = step(0.5, fract(vLocal.y * 1.45 + vUv.x * 2.0));
          diffuseColor.rgb = mix(vec3(0.92, 0.28, 0.03), vec3(0.90, 0.90, 0.87), stripe) * baseAo;
        } else if (vTag > 4.5) {
          // Subtle warm streetlit steam cap rim at night
          sideGlow = vec3(0.85, 0.84, 0.82) * 0.28 * uNight;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (vTag > 1.5 && vTag < 3.5) roughnessFactor = 0.38;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        if (vTag > 1.5 && vTag < 3.5) metalnessFactor = 0.65;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sideGlow + uNight * max(diffuseColor.rgb, vec3(0.05)) * vec3(0.22, 0.14, 0.08) * 0.25 + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.62, 0.30) * 0.12;');
  });
  dress(mat, 'concrete', { tint: 0.88, bump: 0.90, vary: true });
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      'if (uSfK > 0.0) {',
      'if (uSfK > 0.0 && vTag > 0.5 && vTag < 1.5 && !(abs(vLocal.x) < 0.58 && abs(vLocal.z) < 0.58 && vLocal.y > 0.18)) {',
    );
  };
  mat.customProgramCacheKey = () => `${key}|side-stone`;
  mat.needsUpdate = true;
  return mat;
}

/** Writes one instance transform into `mesh.instanceMatrix` (local +z faces bearing `a`, matching Town.put). */
function putMatrix(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, a: number, sx = 1, sy = 1, sz = 1) {
  const s = Math.sin(a), c = Math.cos(a);
  const m = mesh.instanceMatrix.array as Float32Array;
  const o = i * 16;
  m[o] = -c * sx; m[o + 1] = 0; m[o + 2] = -s * sx; m[o + 3] = 0;
  m[o + 4] = 0; m[o + 5] = sy; m[o + 6] = 0; m[o + 7] = 0;
  m[o + 8] = s * sz; m[o + 9] = 0; m[o + 10] = -c * sz; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = z; m[o + 14] = -y; m[o + 15] = 1;
}

function triCount(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.attributes.position.count) / 3;
}

export class EmpireStreets {
  readonly group = new THREE.Group();
  readonly active: boolean;
  readonly reach: number;

  private readonly w: World;
  private readonly city: City;
  private readonly patches = new Map<string, PatchItems>();

  private signalsMesh: THREE.InstancedMesh | null = null;
  private signalPhase: THREE.InstancedBufferAttribute | null = null;

  private bladesMesh: THREE.InstancedMesh | null = null;
  private bladeSeed: THREE.InstancedBufferAttribute | null = null;

  private subwaysMesh: THREE.InstancedMesh | null = null;

  private sidewalkMesh: THREE.InstancedMesh | null = null;
  private sidewalkVar: THREE.InstancedBufferAttribute | null = null;

  private lx = NaN;
  private ly = NaN;

  constructor(w: World, city: City, low: boolean) {
    this.w = w;
    this.city = city;
    this.reach = low ? EMPIRE_REACH.low : EMPIRE_REACH.full;
    this.active = hasEmpireStreets(w.meta.id);
    if (!this.active) return;

    const maxSignals = low ? 18 : 40;
    const maxBlades = low ? 36 : 80;
    const maxSubways = low ? 6 : 14;
    const maxSidewalk = low ? 24 : 56;

    // 1. Traffic signal mast arms
    const sigGeo = signalGeometry(low);
    this.signalPhase = new THREE.InstancedBufferAttribute(new Float32Array(maxSignals), 1);
    this.signalPhase.setUsage(THREE.DynamicDrawUsage);
    sigGeo.setAttribute('aPhase', this.signalPhase);
    this.signalsMesh = this.makeMesh(sigGeo, signalMaterial(), maxSignals);

    // 2. Vertical neon blade signs
    const bladeGeo = bladeGeometry();
    this.bladeSeed = new THREE.InstancedBufferAttribute(new Float32Array(maxBlades), 1);
    this.bladeSeed.setUsage(THREE.DynamicDrawUsage);
    bladeGeo.setAttribute('aSeed', this.bladeSeed);
    this.bladesMesh = this.makeMesh(bladeGeo, bladeMaterial(), maxBlades, true);

    // 3. Green cast-iron subway entrance kiosks
    const subGeo = subwayGeometry(low);
    this.subwaysMesh = this.makeMesh(subGeo, subwayMaterial(), maxSubways);

    // 4. Granite tree planters, iron street bollards & steam-vent pipes
    const sideGeo = sidewalkGeometry(low);
    this.sidewalkVar = new THREE.InstancedBufferAttribute(new Float32Array(maxSidewalk), 1);
    this.sidewalkVar.setUsage(THREE.DynamicDrawUsage);
    sideGeo.setAttribute('aVar', this.sidewalkVar);
    this.sidewalkMesh = this.makeMesh(sideGeo, sidewalkMaterial(), maxSidewalk);
  }

  private makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, tinted = false): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    if (tinted) {
      const col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      col.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = col;
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.receiveShadow = !light();
    this.group.add(mesh);
    return mesh;
  }

  /** Live instance counts across the 4 batched meshes. */
  get counts() {
    return {
      signals: this.signalsMesh?.count ?? 0,
      blades: this.bladesMesh?.count ?? 0,
      subways: this.subwaysMesh?.count ?? 0,
      sidewalk: this.sidewalkMesh?.count ?? 0,
    };
  }

  /** Total triangles currently submitted across all visible instances. */
  triangles(): number {
    let total = 0;
    for (const m of [this.signalsMesh, this.bladesMesh, this.subwaysMesh, this.sidewalkMesh]) {
      if (m && m.visible && m.count > 0) total += triCount(m.geometry) * m.count;
    }
    return Math.round(total);
  }

  /** Lazily populates spatial patches around the camera and culls instances to `this.reach`. */
  update(camX: number, camY: number, force = false) {
    if (!this.active || !this.signalsMesh || !this.bladesMesh || !this.subwaysMesh || !this.sidewalkMesh) return;
    if (!force && !Number.isNaN(this.lx) && Math.hypot(camX - this.lx, camY - this.ly) < 14) return;
    this.lx = camX;
    this.ly = camY;

    const R = this.reach;
    const i0 = Math.floor((camX - R) / PATCH), i1 = Math.floor((camX + R) / PATCH);
    const j0 = Math.floor((camY - R) / PATCH), j1 = Math.floor((camY + R) / PATCH);

    const sigs: { item: SignalItem; d: number }[] = [];
    const bls: { item: BladeItem; d: number }[] = [];
    const subs: { item: SubwayItem; d: number }[] = [];
    const sds: { item: SidewalkItem; d: number }[] = [];

    for (let pi = i0; pi <= i1; pi++) {
      for (let pj = j0; pj <= j1; pj++) {
        const key = `${pi},${pj}`;
        let p = this.patches.get(key);
        if (!p) {
          p = this.buildPatch(pi, pj);
          this.patches.set(key, p);
        }
        for (const item of p.signals) {
          const d = Math.hypot(item.x - camX, item.y - camY);
          if (d <= R) sigs.push({ item, d });
        }
        for (const item of p.blades) {
          const d = Math.hypot(item.x - camX, item.y - camY);
          if (d <= R) bls.push({ item, d });
        }
        for (const item of p.subways) {
          const d = Math.hypot(item.x - camX, item.y - camY);
          if (d <= R) subs.push({ item, d });
        }
        for (const item of p.sidewalk) {
          const d = Math.hypot(item.x - camX, item.y - camY);
          if (d <= R) sds.push({ item, d });
        }
      }
    }

    // Evict far patches so cache stays lean
    const evict = R * 1.6 + PATCH;
    for (const key of this.patches.keys()) {
      const [pi, pj] = key.split(',').map(Number);
      if (Math.hypot((pi + 0.5) * PATCH - camX, (pj + 0.5) * PATCH - camY) > evict) {
        this.patches.delete(key);
      }
    }

    sigs.sort((a, b) => a.d - b.d);
    bls.sort((a, b) => a.d - b.d);
    subs.sort((a, b) => a.d - b.d);
    sds.sort((a, b) => a.d - b.d);

    // 1. Signals
    const nSig = Math.min(sigs.length, this.signalsMesh.instanceMatrix.count);
    const phaseArr = this.signalPhase!.array as Float32Array;
    for (let i = 0; i < nSig; i++) {
      const q = sigs[i].item;
      putMatrix(this.signalsMesh, i, q.x, q.y, q.z, q.a);
      phaseArr[i] = q.phase;
    }
    this.signalsMesh.count = nSig;
    this.signalsMesh.visible = nSig > 0;
    this.signalsMesh.instanceMatrix.needsUpdate = true;
    this.signalPhase!.needsUpdate = true;

    // 2. Blade signs
    const nBl = Math.min(bls.length, this.bladesMesh.instanceMatrix.count);
    const seedArr = this.bladeSeed!.array as Float32Array;
    const colArr = this.bladesMesh.instanceColor!.array as Float32Array;
    for (let i = 0; i < nBl; i++) {
      const q = bls[i].item;
      putMatrix(this.bladesMesh, i, q.x, q.y, q.z, q.a, 1, q.sy, 1);
      seedArr[i] = q.seed;
      colArr[i * 3] = q.color[0];
      colArr[i * 3 + 1] = q.color[1];
      colArr[i * 3 + 2] = q.color[2];
    }
    this.bladesMesh.count = nBl;
    this.bladesMesh.visible = nBl > 0;
    this.bladesMesh.instanceMatrix.needsUpdate = true;
    this.bladeSeed!.needsUpdate = true;
    this.bladesMesh.instanceColor!.needsUpdate = true;

    // 3. Subway kiosks
    const nSub = Math.min(subs.length, this.subwaysMesh.instanceMatrix.count);
    for (let i = 0; i < nSub; i++) {
      const q = subs[i].item;
      putMatrix(this.subwaysMesh, i, q.x, q.y, q.z, q.a);
    }
    this.subwaysMesh.count = nSub;
    this.subwaysMesh.visible = nSub > 0;
    this.subwaysMesh.instanceMatrix.needsUpdate = true;

    // 4. Sidewalk planters, bollards & steam pipes
    const nSd = Math.min(sds.length, this.sidewalkMesh.instanceMatrix.count);
    const varArr = this.sidewalkVar!.array as Float32Array;
    for (let i = 0; i < nSd; i++) {
      const q = sds[i].item;
      putMatrix(this.sidewalkMesh, i, q.x, q.y, q.z, q.a, q.scale, q.scale, q.scale);
      varArr[i] = q.variant;
    }
    this.sidewalkMesh.count = nSd;
    this.sidewalkMesh.visible = nSd > 0;
    this.sidewalkMesh.instanceMatrix.needsUpdate = true;
    this.sidewalkVar!.needsUpdate = true;
  }

  /** Deterministically computes all street-level props owned by patch `(pi, pj)`. */
  private buildPatch(pi: number, pj: number): PatchItems {
    const x0 = pi * PATCH, y0 = pj * PATCH;
    const cx = x0 + PATCH * 0.5, cy = y0 + PATCH * 0.5;
    const owns = (x: number, y: number) => Math.floor(x / PATCH) === pi && Math.floor(y / PATCH) === pj;

    const signals: SignalItem[] = [];
    const blades: BladeItem[] = [];
    const subways: SubwayItem[] = [];
    const sidewalk: SidewalkItem[] = [];

    const { w, city } = this;
    const kerbs = city.kerbs;
    const things = city.things(pi, pj);

    const nearExistingThing = (x: number, y: number, r: number) => {
      for (const t of things) {
        if (Math.abs(t.x - x) < r && Math.abs(t.y - y) < r && Math.hypot(t.x - x, t.y - y) < r) return true;
      }
      return false;
    };

    // Helper: check a 6-point subway kiosk footprint stays completely on clear sidewalk & out of buildings
    const clearSubwayFootprint = (x: number, y: number, ux: number, uy: number, nx: number, ny: number): boolean => {
      for (const du of [-1.75, 0, 1.75]) {
        for (const dn of [-0.88, 0.88]) {
          const px = x + ux * du + nx * dn;
          const py = y + uy * du + ny * dn;
          if (w.height(px, py) <= 0.8 || kerbs.edge(px, py) < 0.45 || city.housed(px, py, 0.35)) return false;
        }
      }
      return !nearExistingThing(x, y, 2.4);
    };

    // Helper: process runs of a main road (isMain = true) or town street (isMain = false)
    const processCourse = (id: number, isMain: boolean) => {
      const runs = kerbs.runs(id);
      for (const r of runs) {
        if (!r.side) continue;
        const sLen = r.side[1] - r.side[0];
        if (sLen < 2) continue;

        // ---- 1. Overhead traffic signal mast arms at junction corners ----
        for (const endIdx of [0, 1] as const) {
          if (!r.meet[endIdx]) continue;
          const s = endIdx === 0 ? r.side[0] + 0.75 : r.side[1] - 0.75;
          if (s < r.side[0] || s > r.side[1]) continue;
          const rows = kerbs.rows(r.c, Math.max(r.side[0], s - 0.1), Math.min(r.side[1], s + 0.1));
          if (!rows.length) continue;
          const q = rows[0];
          const sides = isMain ? [-1, 1] : [endIdx === 0 ? -1 : 1];
          for (const side of sides) {
            const px = q.x + q.nx * side * (r.c.half + 0.72);
            const py = q.y + q.ny * side * (r.c.half + 0.72);
            if (!owns(px, py)) continue;
            if (w.height(px, py) <= 0.8 || kerbs.edge(px, py) < 0.40 || city.housed(px, py, 0.35)) continue;
            if (signals.some((o) => Math.hypot(o.x - px, o.y - py) < 11.5)) continue;
            // Point mast arm OUT over the carriageway (-nx * side, -ny * side)
            const a = Math.atan2(-q.nx * side, -q.ny * side);
            const isEW = Math.abs(q.nx) < Math.abs(q.ny);
            const wave = ((px * 0.0022 + py * 0.0031) % 1 + 1) % 1;
            const phase = (wave + (isEW ? 0.5 : 0)) % 1;
            signals.push({ x: px, y: py, z: surfaceZ(w, city, px, py), a, phase });
          }
        }

        // ---- 3. Subway entrance kiosks along wide avenues & town corridors ----
        const wideEnough = isMain || r.c.half >= 6.5;
        if (wideEnough && sLen >= 18) {
          const offsets = sLen >= 42 ? [r.side[0] + 10.5, r.side[1] - 10.5] : [(r.side[0] + r.side[1]) * 0.5];
          for (let oi = 0; oi < offsets.length; oi++) {
            const s = offsets[oi];
            const rows = kerbs.rows(r.c, s - 0.1, s + 0.1);
            if (!rows.length) continue;
            const q = rows[0];
            const ux = -q.ny, uy = q.nx; // street tangent
            const preferSide = chance(id + 1000, Math.round(s), oi) < 0.5 ? 1 : -1;
            for (const side of [preferSide, -preferSide]) {
              const px = q.x + q.nx * side * (r.c.half + 1.52);
              const py = q.y + q.ny * side * (r.c.half + 1.52);
              if (!owns(px, py)) continue;
              const gate = isMain ? 0.55 : 0.24;
              if (chance(id + 2000, Math.round(px), Math.round(py)) > gate) continue;
              if (subways.some((o) => Math.hypot(o.x - px, o.y - py) < 58)) continue;
              if (!clearSubwayFootprint(px, py, ux, uy, q.nx, q.ny)) continue;
              // Face entrance toward the nearest street corner
              const dir = oi === 0 ? -1 : 1;
              const a = Math.atan2(ux * dir, uy * dir);
              subways.push({
                x: px,
                y: py,
                z: surfaceZ(w, city, px, py),
                a,
                seed: chance(Math.round(px), Math.round(py), 7),
              });
              break;
            }
          }
        }

        // ---- 4b. Avenue sidewalk bollards & NYC striped steam-vent pipes along main roads & wide streets ----
        if ((isMain || r.c.half >= 6.5) && sLen >= 12) {
          const step = isMain ? 18 : 28;
          for (let s = r.side[0] + 6; s <= r.side[1] - 6; s += step) {
            const rows = kerbs.rows(r.c, s - 0.1, s + 0.1);
            if (!rows.length) continue;
            const q = rows[0];
            for (const side of [-1, 1]) {
              const px = q.x + q.nx * side * (r.c.half + 0.72);
              const py = q.y + q.ny * side * (r.c.half + 0.72);
              if (!owns(px, py)) continue;
              const roll = chance(id + 3000, Math.round(s), side + 5);
              if (roll > (isMain ? 0.62 : 0.30)) continue;
              if (w.height(px, py) <= 0.8 || kerbs.edge(px, py) < 0.45 || city.housed(px, py, 0.55)) continue;
              if (nearExistingThing(px, py, 1.8)) continue;
              if (subways.some((o) => Math.hypot(o.x - px, o.y - py) < 4.0)) continue;
              if (signals.some((o) => Math.hypot(o.x - px, o.y - py) < 3.0)) continue;
              if (sidewalk.some((o) => Math.hypot(o.x - px, o.y - py) < 6.0)) continue;
              // Choose between bollard pair (1), granite planter (0 on wide bare main avenues), or NYC steam stack (2)
              const vRoll = chance(Math.round(px * 2), Math.round(py * 2), 19);
              const variant = vRoll < 0.20 ? 2 : (isMain && vRoll > 0.62 && kerbs.edge(px, py) >= 0.95 && !city.housed(px, py, 1.0)) ? 0 : 1;
              const a = Math.atan2(-q.nx * side, -q.ny * side);
              sidewalk.push({
                x: px,
                y: py,
                z: surfaceZ(w, city, px, py),
                a,
                variant,
                scale: variant === 1 ? 0.96 : 1.0,
              });
            }
          }
        }
      }
    };

    // Main avenues first (so wide Midtown corridors like main chain 32 get priority for signals, kiosks & sidewalk furniture)
    for (let c = 0; c < city.chains.length; c++) {
      const ch = city.chains[c];
      let nearPatch = false;
      for (let k = 0; k + 1 < ch.x.length; k++) {
        const ax = ch.x[k], ay = ch.y[k], bx = ch.x[k + 1], by = ch.y[k + 1];
        if (Math.min(ax, bx) <= x0 + PATCH + 24 && Math.max(ax, bx) >= x0 - 24 &&
            Math.min(ay, by) <= y0 + PATCH + 24 && Math.max(ay, by) >= y0 - 24) {
          nearPatch = true;
          break;
        }
      }
      if (nearPatch) processCourse(-1 - c, true);
    }

    // Town streets within the patch
    const seenStreets = new Set<number>();
    for (const p of city.pieces(cx, cy, PATCH * 0.72)) {
      if (p.kind === 1 && !seenStreets.has(p.lane)) {
        seenStreets.add(p.lane);
        processCourse(p.lane, false);
      }
    }

    // ---- 4a. Granite tree-pit planters & iron guard fences wrapped around Midtown street trees ----
    for (const t of things) {
      if (t.kind !== 'tree' || !owns(t.x, t.y)) continue;
      if (chance(Math.round(t.x * 10), Math.round(t.y * 10), 43) > 0.78) continue;
      if (w.height(t.x, t.y) <= 0.8 || kerbs.edge(t.x, t.y) < 0.50 || city.housed(t.x, t.y, 0.88)) continue;
      if (subways.some((o) => Math.hypot(o.x - t.x, o.y - t.y) < 3.4)) continue;
      if (sidewalk.some((o) => Math.hypot(o.x - t.x, o.y - t.y) < 2.4)) continue;
      sidewalk.push({
        x: t.x,
        y: t.y,
        z: surfaceZ(w, city, t.x, t.y),
        a: t.a,
        variant: 0,
        scale: 0.92 + chance(Math.round(t.x), Math.round(t.y), 47) * 0.14,
      });
    }

    // ---- 2. Glowing avenue vertical neon blade signs mounted along Midtown building facades ----
    for (const h of city.homes(cx, cy, PATCH * 0.75)) {
      if (h.h < 10) continue;
      const pts = h.p;
      for (let k = 0; k < pts.length; k += 2) {
        const e = (k + 2) % pts.length;
        const dx = pts[e] - pts[k], dy = pts[e + 1] - pts[k + 1];
        const len = Math.hypot(dx, dy);
        if (len < 7.5) continue;
        const ux = dx / len, uy = dy / len;
        const ox = uy, oy = -ux; // outward normal for CCW building footprint
        const fracs = len >= 22 ? [0.27, 0.73] : [0.5];
        for (let m = 0; m < fracs.length; m++) {
          const wx = pts[k] + ux * (len * fracs[m]);
          const wy = pts[k + 1] + uy * (len * fracs[m]);
          if (!owns(wx, wy)) continue;
          const keepProb = h.h >= 16 ? 0.62 : 0.42;
          if (chance(h.id, k * 13 + m, 3) > keepProb) continue;
          const tx = wx + ox * 1.32, ty = wy + oy * 1.32;
          if (w.height(tx, ty) <= 0.8) continue;
          if (city.housed(tx, ty, 0.35)) continue;
          if (kerbs.edge(tx, ty) < 0.15) continue; // projects over sidewalk, never over traffic lane
          if (city.kerb(wx + ox * 3.8, wy + oy * 3.8, 10) >= 6.5) continue; // must face a street/avenue
          if (blades.some((o) => Math.hypot(o.x - wx, o.y - wy) < 7.5)) continue;

          const baseZ = surfaceZ(w, city, wx + ox * 0.5, wy + oy * 0.5);
          const nearSquare = Math.hypot(wx - SQUARE.x, wy - SQUARE.y) < 62;
          const maxRise = nearSquare ? 2.1 : Math.min(4.4, Math.max(0.6, h.h - 7.6));
          const mountY = baseZ + 4.7 + chance(h.id, k * 7 + m, 7) * maxRise;
          const sy = 0.84 + chance(h.id, k * 11 + m, 9) * 0.48;
          const color = NEON_PALETTE[Math.floor(chance(h.id, k * 19 + m, 11) * NEON_PALETTE.length)];
          const seed = chance(h.id, k * 23 + m, 13);
          blades.push({
            x: wx,
            y: wy,
            z: mountY,
            a: Math.atan2(ox, oy),
            sy,
            color,
            seed,
          });
        }
      }
    }

    return { signals, blades, subways, sidewalk };
  }

  dispose() {
    for (const m of [this.signalsMesh, this.bladesMesh, this.subwaysMesh, this.sidewalkMesh]) {
      if (!m) continue;
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.signalsMesh = null;
    this.signalPhase = null;
    this.bladesMesh = null;
    this.bladeSeed = null;
    this.subwaysMesh = null;
    this.sidewalkMesh = null;
    this.sidewalkVar = null;
    this.patches.clear();
    this.lx = NaN;
    this.ly = NaN;
  }
}
