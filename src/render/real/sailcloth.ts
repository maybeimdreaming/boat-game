// Translucent woven sailcloth material for upgraded sailboats (B-03a).
// Renders mainsail and jib in a single draw call with Dacron weave, crosscut panel seams,
// corner reinforcement patches, gentle wind breathing, and warm backlit subsurface scattering.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { air } from './air.ts';

let sharedSail: THREE.MeshStandardMaterial | null = null;

/** Shared backlit Dacron sailcloth material routed through `air()`. */
export function sailclothMaterial(): THREE.MeshStandardMaterial {
  return (sharedSail ??= air(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    'sailcloth',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uT;\nattribute vec3 aAccent;\nvarying vec2 vSailUv;\nvarying vec3 vSailAcc;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vSailUv = uv;
          vSailAcc = aAccent;
          {
            float isJib = step(1.5, uv.x);
            vec2 su = vec2(uv.x - isJib * 2.0, uv.y);
            float billow = sin(su.x * 3.14159265) * sin(su.y * 3.14159265);
            float leech = smoothstep(0.70, 1.0, su.x) * sin(su.y * 3.14159265);
            float phase = (modelMatrix[3].x + modelMatrix[3].z) * 0.13 + isJib * 1.7;
            float breath = billow * 0.024 * sin(uT * 1.35 + phase + su.y * 2.1);
            float flutter = leech * 0.014 * sin(uT * 6.2 + phase * 2.9 + su.y * 13.0);
            transformed += normal * (breath + flutter);
          }`,
        );

      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vSailUv;\nvarying vec3 vSailAcc;',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          float sailPly = 0.0;
          {
            float isJib = step(1.5, vSailUv.x);
            vec2 su = vec2(vSailUv.x - isJib * 2.0, vSailUv.y);
            vec2 dsu = max(fwidth(su), vec2(1e-4));

            // Fine woven Dacron crosshatch, filtered by screen footprint to stay shimmer-free.
            vec2 w = su * vec2(120.0, 230.0);
            vec2 fw = fwidth(w);
            float wVis = 1.0 - smoothstep(0.28, 0.85, max(fw.x, fw.y));
            vec2 wf = abs(fract(w) - 0.5) * 2.0;
            float weave = (1.0 - 0.10 * smoothstep(0.55, 0.95, max(wf.x, wf.y))) * (0.97 + 0.06 * step(0.5, fract(w.x * 0.5 + floor(w.y) * 0.5)));
            diffuseColor.rgb *= mix(1.0, weave, wVis);

            // Crosscut panel seams with subtle overlap shadow & double-row stitching close up.
            float pCoord = su.y * (isJib > 0.5 ? 8.0 : 7.5) - su.x * (isJib > 0.5 ? 1.15 : 0.28);
            float pe = max(fwidth(pCoord), 1e-4);
            float pf = abs(fract(pCoord) - 0.5) * 2.0;
            float pVis = 1.0 - smoothstep(0.25, 0.95, pe);
            float seamBand = smoothstep(0.92 - pe * 1.4, 0.96, pf) * pVis;
            float stitchLine = smoothstep(0.965 - pe, 0.985, pf) * step(0.45, fract(su.x * 160.0)) * wVis;
            diffuseColor.rgb *= 1.0 - 0.11 * seamBand - 0.06 * stitchLine;
            roughnessFactor = clamp(roughnessFactor + 0.08 * seamBand, 0.2, 1.0);
            sailPly = max(sailPly, seamBand * 0.65);

            // Reinforced radial patches at tack (0,0), clew (1,0), and head (0,1).
            float cTack = 1.0 - smoothstep(0.09, 0.13, length(su * vec2(1.0, 1.35)));
            float cClew = 1.0 - smoothstep(0.10, 0.15, length((su - vec2(1.0, 0.0)) * vec2(1.0, 1.35)));
            float cHead = 1.0 - smoothstep(0.08, 0.12, length((su - vec2(0.0, 1.0)) * vec2(0.8, 1.4)));
            float corner = clamp(cTack + cClew + cHead, 0.0, 1.0);
            diffuseColor.rgb *= 1.0 - 0.07 * corner;
            sailPly = max(sailPly, corner * 0.85);

            // Crisp jib UV sacrificial strip along leech & foot; mainsail batten pockets, draft stripe & insignia.
            if (isJib > 0.5) {
              float leechStrip = smoothstep(0.945 - dsu.x, 0.952 + dsu.x, su.x);
              float footStrip = (1.0 - smoothstep(0.025 - dsu.y, 0.032 + dsu.y, su.y)) * smoothstep(0.08, 0.14, su.x);
              float uvBand = clamp(leechStrip + footStrip, 0.0, 1.0);
              diffuseColor.rgb = mix(diffuseColor.rgb, vSailAcc, uvBand * 0.92);
              roughnessFactor = mix(roughnessFactor, 0.86, uvBand);
              sailPly = max(sailPly, uvBand * 0.72);
            } else {
              float bDist = min(
                min(abs(su.y - 0.23), abs(su.y - 0.46)),
                min(abs(su.y - 0.68), abs(su.y - 0.86))
              );
              float bPocket = (1.0 - smoothstep(0.008, 0.015 + dsu.y, bDist)) * smoothstep(0.05, 0.12, su.x);
              diffuseColor.rgb *= 1.0 - 0.13 * bPocket;
              sailPly = max(sailPly, bPocket * 0.90);

              // Subtle mid-sail camber draft stripe.
              float draft = (1.0 - smoothstep(0.005, 0.009 + dsu.y, abs(su.y - 0.54))) * smoothstep(0.08, 0.14, su.x) * (1.0 - smoothstep(0.88, 0.94, su.x));
              diffuseColor.rgb = mix(diffuseColor.rgb, vSailAcc, draft * 0.55);

              // Upper sail insignia / class band.
              float insX = smoothstep(0.27 - dsu.x, 0.28 + dsu.x, su.x) * (1.0 - smoothstep(0.54 - dsu.x, 0.55 + dsu.x, su.x));
              float insY = smoothstep(0.73 - dsu.y, 0.74 + dsu.y, su.y) * (1.0 - smoothstep(0.765 - dsu.y, 0.775 + dsu.y, su.y));
              float ins = insX * insY;
              diffuseColor.rgb = mix(diffuseColor.rgb, vSailAcc, ins * 0.88);
              sailPly = max(sailPly, ins * 0.35);
            }
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            // Backlit subsurface scattering through woven sailcloth.
            vec3 worldN = normalize(inverseTransformDirection(normal, viewMatrix));
            vec3 viewDir = normalize(cameraPosition - vWp);
            float ndl = dot(worldN, uSun);
            float back = max(0.0, -ndl);
            float forward = pow(max(0.0, dot(-viewDir, uSun)), 3.0);
            float sunUp = smoothstep(-0.02, 0.18, uSun.y) * (1.0 - uNight);
            float thick = 1.0 - 0.55 * sailPly;
            float trans = (back * (0.58 + 0.65 * forward) + 0.18 * forward * (1.0 - abs(ndl))) * sunUp * sunThrough(vWp) * thick;
            outgoingLight += uSunC * diffuseColor.rgb * vec3(1.06, 0.95, 0.80) * trans * 0.36;
            outgoingLight += uAmb * diffuseColor.rgb * (0.08 * thick * (1.0 - 0.5 * uNight));
            float rim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
            outgoingLight += (uSunC * 0.05 * sunUp + uAmb * 0.07) * diffuseColor.rgb * rim;
          }
          #include <opaque_fragment>`,
        );
    },
  ));
}

export interface SailSpec {
  geom: THREE.BufferGeometry;
  baseColor: number;
  accentColor: number;
  isJib?: boolean;
}

/** Paints base cloth color and accent attribute onto a sail surface, encoding mainsail vs jib in `uv.x`. */
function paintSail(spec: SailSpec): THREE.BufferGeometry {
  const g = spec.geom.index ? spec.geom.toNonIndexed() : spec.geom;
  const uv = g.attributes.uv;
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const accents = new Float32Array(count * 3);
  const base = new THREE.Color(spec.baseColor);
  const accent = new THREE.Color(spec.accentColor);

  for (let i = 0; i < count; i++) {
    colors[i * 3] = base.r;
    colors[i * 3 + 1] = base.g;
    colors[i * 3 + 2] = base.b;
    accents[i * 3] = accent.r;
    accents[i * 3 + 1] = accent.g;
    accents[i * 3 + 2] = accent.b;
    if (spec.isJib) uv.setX(i, uv.getX(i) + 2.0);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aAccent', new THREE.BufferAttribute(accents, 3));
  return g;
}

/** Merges all sail surfaces of a vessel into one draw call using the shared translucent sailcloth material. */
export function buildSailMesh(specs: SailSpec[]): THREE.Mesh {
  const merged = mergeGeometries(specs.map(paintSail));
  const mesh = new THREE.Mesh(merged, sailclothMaterial());
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
