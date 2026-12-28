import * as THREE from 'three';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';

export const brands = [
  ['SCHLOOPER', 'HAIL A RIDE', '#391570', '#ce36ff', 'M0 20 Q40 -20 80 20 T160 20 M0 55 Q40 15 80 55 T160 55'],
  ['KEELVOLT', 'FAST CHARGE', '#022757', '#047cff', 'M87 -28 L34 40 H81 L62 100 L132 18 H83 Z'],
  ['BRINE CLUB', 'AFTER HOURS', '#640828', '#ff2856', 'M25 0 H135 L80 54 Z M80 54 V94 M50 94 H110'],
  ['FOGHUSH', 'SLEEP ON BOARD', '#182650', '#536dfe', 'M102 -20 A60 60 0 1 0 140 65 Q65 74 102 -20Z'],
  ['BUOY POP', 'CITRUS SODA', '#8f2107', '#ff8200', 'M80 -17 A54 54 0 1 0 81 -17 M80 -17 V90 M34 10 L126 64 M34 64 L126 10'],
  ['REEF RUSH', 'SURF SUPPLY', '#01434b', '#00cea1', 'M10 76 Q65 -40 141 16 Q75 10 93 76 Z'],
  ['GULLWING', 'SEAPLANES', '#09194b', '#1a9deb', 'M5 6 Q63 6 80 60 Q97 6 155 6'],
  ['PORTSIDE 9', 'LIVE RADIO', '#53115b', '#ed27c3', 'M20 30 V50 M50 5 V75 M80 -18 V98 M110 5 V75 M140 30 V50'],
  ['KNOTKIN', 'MARINE GEAR', '#063c33', '#0fa051', 'M80 40 C-6 -77 -6 157 80 40 C166 -77 166 157 80 40Z'],
  ['DECK DASH', 'HOT DELIVERY', '#73121b', '#ff3a15', 'M27 -8 L75 40 L27 88 M85 -8 L133 40 L85 88'],
  ['LURE LUX', 'NIGHT FISHING', '#28205a', '#7446e8', 'M80 -21 L95 25 L141 40 L95 55 L80 101 L65 55 L19 40 L65 25 Z'],
  ['TIDE LOAF', 'HARBOR BAKERY', '#692e19', '#e69036', 'M15 75 V43 A65 57 0 0 1 145 43 V75 Z M47 4 L60 25 M80 -6 L93 15'],
] as const;

// Each panel has a dark margin for mip filtering. The sweep moves behind fixed lettering.
export function signArt() {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1024">' +
    brands.map(([name, copy, dark, bright, icon], i) => `
    <g transform="translate(${i % 3 * 512} ${Math.floor(i / 3) * 256})">
      <linearGradient id="g${i}" x2="1" y2="0.35"><stop stop-color="${dark}"/><stop offset="1" stop-color="${bright}"/></linearGradient>
      <rect width="512" height="256" fill="#070b16"/>
      <rect x="7" y="7" width="498" height="242" rx="8" fill="url(#g${i})"/>
      <circle cx="395" cy="119" r="99" fill="#000" opacity=".2"/>
      <circle cx="395" cy="119" r="87" stroke="#fff" stroke-opacity=".4" stroke-width="2" fill="none"/>
      <path transform="translate(315 79)" d="${icon}" fill="none" stroke="white" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <g fill="white" font-family="DejaVu Sans,sans-serif" font-weight="bold">
        <text x="31" y="137" font-size="${Math.floor(370 / name.length)}">${name}</text>
        <text x="33" y="174" font-size="16" letter-spacing="3">${copy}</text>
      </g>
      <path d="M34 68h53 M34 211h440" stroke="#fff" stroke-width="4" opacity=".72"/>
    </g>`).join('') + '</svg>';
}

/** A shared draw for all signs. Supply world transforms for unit planes facing +Z, ideally 2:1. */
export function signs(panels: readonly { brand: number; matrix: THREE.Matrix4 }[]) {
  if (!next() || !panels.length) return null;
  const map = new THREE.TextureLoader().load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(signArt()));
  map.colorSpace = THREE.SRGBColorSpace;
  const clock = { value: 0 };
  const material = air(new THREE.MeshBasicMaterial({ map }), 'city-signs', shader => {
    shader.uniforms.uSignTime = clock;
    shader.vertexShader = 'attribute float aBrand; varying float vBrand;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvBrand = aBrand;');
    shader.fragmentShader = 'uniform float uSignTime; varying float vBrand;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 cell = vec2(mod(vBrand, 3.0), 3.0 - floor(vBrand / 3.0));
      vec2 at = (cell + vMapUv) / vec2(3.0, 4.0);
      vec3 art = texture2D(map, at).rgb;
      float phase = fract(uSignTime * (0.12 + 0.023 * mod(vBrand, 4.0)) + vBrand * 0.382);
      float sweep = 1.0 - smoothstep(0.0, 0.24, abs(vMapUv.x + 0.26 * vMapUv.y - phase * 1.9 + 0.32));
      float ink = smoothstep(0.72, 0.96, min(art.r, min(art.g, art.b)));
      diffuseColor.rgb = art * mix(1.35 + 1.8 * sweep, 2.5, ink);
    `);
  });
  const geometry = new THREE.PlaneGeometry();
  geometry.setAttribute('aBrand', new THREE.InstancedBufferAttribute(Float32Array.from(panels, p => THREE.MathUtils.euclideanModulo(Math.floor(p.brand), brands.length)), 1));
  const mesh = new THREE.InstancedMesh(geometry, material, panels.length);
  panels.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
  return { mesh, update(seconds: number) { clock.value = seconds; },
    dispose() { mesh.dispose(); geometry.dispose(); map.dispose(); material.dispose(); } };
}
