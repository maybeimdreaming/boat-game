// FSD Start Screen: live Three.js schematic boat showcase & vessel selector shown while loading and on the title screen.
import { holdFocus, still } from './a11y.ts';
import * as THREE from 'three';
import { BOATS, boatById } from '../sim/boats.ts';
import type { BoatId, BoatSpec } from '../sim/boats.ts';
import { CAMERAS } from '../sim/cameras.ts';
import { PIXELS, drawing } from '../render/level.ts';

interface Ghost {
  mesh: THREE.Group;
  speed: number;
  baseX: number;
  phase: number;
}

const hexCss = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Renderer options for StartScreen: disable antialiasing on mobile phones to cut GPU memory/fillrate during title load. */
export function startRendererOptions(mobile: boolean): { antialias: boolean; alpha: boolean; powerPreference: WebGLPowerPreference } {
  return { antialias: !mobile, alpha: false, powerPreference: 'high-performance' };
}

/** Extrudes a symmetric plan-view hull outline (bow toward -Z, stern toward +Z) centered vertically on y=[y0, y0+h]. */
function hullExtrude(pts: readonly [number, number][], height: number, bevel = 0.14): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.05, height - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Map 2D (x, y) where y is forward (+Y -> -Z) onto XZ plane with extrusion along +Y.
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  g.computeVertexNormals();
  return g;
}

/** Builds a clean matte clay 3D model for each playable BoatSpec (bow toward -Z, waterline at y=0). */
function buildBoatModel(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: spec.hullColor, roughness: 0.72, metalness: 0.08 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf4, roughness: 0.78, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x101826, roughness: 0.25, metalness: 0.35 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x9b8669, roughness: 0.88, metalness: 0.02 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.48, metalness: 0.15, emissive: spec.accentColor, emissiveIntensity: 0.18 });
  const sensorMat = new THREE.MeshStandardMaterial({ color: 0x7ec0ff, emissive: 0x3d8bff, emissiveIntensity: 0.75, roughness: 0.3 });

  const addBox = (w: number, h: number, l: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    g.add(m);
    return m;
  };

  if (spec.id === 'yacht') {
    const outline: [number, number][] = [
      [0, 6.2], [1.15, 4.4], [1.85, 2.0], [1.98, -1.2], [1.88, -5.6], [1.55, -6.1],
      [-1.55, -6.1], [-1.88, -5.6], [-1.98, -1.2], [-1.85, 2.0], [-1.15, 4.4],
    ];
    const hull = new THREE.Mesh(hullExtrude(outline, 1.35, 0.16), hullMat);
    hull.position.y = -0.18;
    g.add(hull);
    const deck = new THREE.Mesh(hullExtrude(outline.map(([x, y]) => [x * 0.88, y * 0.94]), 0.14, 0.04), deckMat);
    deck.position.y = 1.12;
    g.add(deck);
    // Accent sheer stripe
    const stripe = new THREE.Mesh(hullExtrude(outline.map(([x, y]) => [x * 1.015, y * 1.005]), 0.14, 0.02), accentMat);
    stripe.position.y = 0.86;
    g.add(stripe);
    // Swim platform & aft cockpit bench
    addBox(3.3, 0.18, 1.05, 0, 0.32, 6.45, topMat);
    addBox(2.9, 0.06, 0.85, 0, 0.43, 6.45, deckMat);
    addBox(2.7, 0.55, 0.65, 0, 1.42, 5.15, topMat);
    // Swept cabin & wraparound glass
    addBox(2.86, 0.38, 4.8, 0, 1.42, -0.75, topMat);
    addBox(2.68, 0.95, 4.1, 0, 2.02, -0.55, glassMat);
    addBox(2.68, 0.92, 0.45, 0, 1.98, -2.65, glassMat, -0.45);
    // Cantilevered FSD hardtop wing & pillars
    addBox(3.15, 0.18, 4.65, 0, 2.74, 0.6, topMat);
    addBox(2.35, 0.06, 3.3, 0, 2.85, 0.5, glassMat);
    addBox(0.12, 1.15, 0.42, -1.35, 2.12, 2.25, glassMat, -0.26);
    addBox(0.12, 1.15, 0.42, 1.35, 2.12, 2.25, glassMat, -0.26);
    // Sensor mast & radar domes
    const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.18, 16), topMat);
    radar.position.set(0, 3.02, -0.55);
    g.add(radar);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.65, 10), topMat);
    mast.position.set(0, 3.1, 2.1);
    g.add(mast);
    for (const sx of [-0.55, 0.55]) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), topMat);
      dome.position.set(sx, 3.05, 2.15);
      g.add(dome);
    }
    addBox(1.2, 0.07, 0.12, 0, 2.86, -1.62, sensorMat);
  } else if (spec.id === 'runabout') {
    const outline: [number, number][] = [
      [0, 4.8], [0.85, 3.2], [1.45, 1.1], [1.54, -1.4], [1.46, -4.3], [1.22, -4.65],
      [-1.22, -4.65], [-1.46, -4.3], [-1.54, -1.4], [-1.45, 1.1], [-0.85, 3.2],
    ];
    const hull = new THREE.Mesh(hullExtrude(outline, 1.02, 0.14), hullMat);
    hull.position.y = -0.16;
    g.add(hull);
    const deck = new THREE.Mesh(hullExtrude(outline.map(([x, y]) => [x * 0.86, y * 0.93]), 0.12, 0.03), deckMat);
    deck.position.y = 0.82;
    g.add(deck);
    const stripe = new THREE.Mesh(hullExtrude(outline.map(([x, y]) => [x * 1.02, y * 1.005]), 0.13, 0.02), accentMat);
    stripe.position.y = 0.62;
    g.add(stripe);
    // Low sleek foredeck cowl & raked open windshield
    addBox(2.2, 0.26, 2.4, 0, 1.02, -1.85, topMat);
    addBox(2.26, 0.68, 0.14, 0, 1.38, -0.78, glassMat, -0.68);
    addBox(0.12, 0.56, 1.65, -1.12, 1.24, 0.1, glassMat);
    addBox(0.12, 0.56, 1.65, 1.12, 1.24, 0.1, glassMat);
    // Twin sport helm seats & aft sunpad
    addBox(0.54, 0.66, 0.48, -0.52, 1.22, 0.65, topMat);
    addBox(0.54, 0.66, 0.48, 0.52, 1.22, 0.65, topMat);
    addBox(2.25, 0.36, 1.35, 0, 1.06, 3.25, topMat);
    // Sport arch + FSD camera bar
    addBox(2.45, 0.12, 0.26, 0, 2.15, 2.15, topMat);
    addBox(0.14, 1.25, 0.24, -1.15, 1.54, 2.15, topMat, 0.24);
    addBox(0.14, 1.25, 0.24, 1.15, 1.54, 2.15, topMat, 0.24);
    addBox(0.95, 0.07, 0.12, 0, 2.24, 2.06, sensorMat);
    // Twin stern electric outboard pods
    for (const sx of [-0.52, 0.52]) addBox(0.42, 0.78, 0.64, sx, 0.72, 4.95, glassMat);
  } else if (spec.id === 'catamaran') {
    const demi: [number, number][] = [
      [0, 6.7], [0.55, 4.8], [0.76, 1.8], [0.78, -4.4], [0.68, -6.5],
      [-0.68, -6.5], [-0.78, -4.4], [-0.76, 1.8], [-0.55, 4.8],
    ];
    for (const sx of [-1.82, 1.82]) {
      const h = new THREE.Mesh(hullExtrude(demi, 1.32, 0.12), hullMat);
      h.position.set(sx, -0.18, 0);
      g.add(h);
      const st = new THREE.Mesh(hullExtrude(demi.map(([x, y]) => [x * 1.03, y * 1.004]), 0.14, 0.02), accentMat);
      st.position.set(sx, 0.82, 0);
      g.add(st);
    }
    // Wide bridgedeck spanning both hulls
    addBox(4.85, 0.34, 9.8, 0, 1.16, 0.75, topMat);
    addBox(4.45, 0.08, 9.2, 0, 1.35, 0.85, deckMat);
    // Forward crossbeam & net deck
    addBox(3.3, 0.18, 0.42, 0, 1.08, -4.45, topMat);
    addBox(2.9, 0.05, 1.65, 0, 1.04, -5.2, glassMat);
    // Wide panoramic passenger saloon
    addBox(4.1, 0.42, 6.2, 0, 1.56, -0.2, topMat);
    addBox(3.92, 1.12, 5.5, 0, 2.22, -0.1, glassMat);
    // Flat solar canopy roof
    addBox(4.35, 0.2, 7.3, 0, 2.94, 0.4, topMat);
    addBox(3.4, 0.05, 5.1, 0, 3.06, 0.45, glassMat);
    // FSD sensor mast & front light bar
    addBox(1.5, 0.08, 0.14, 0, 3.06, -3.15, sensorMat);
    const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.18, 16), topMat);
    radar.position.set(0, 3.18, -1.65);
    g.add(radar);
  } else {
    // 'launch' — Ironclad 38 heavy-weather pilothouse launch
    const outline: [number, number][] = [
      [0, 5.8], [1.35, 4.5], [2.05, 2.2], [2.14, -1.6], [2.05, -5.3], [1.78, -5.75],
      [-1.78, -5.75], [-2.05, -5.3], [-2.14, -1.6], [-2.05, 2.2], [-1.35, 4.5],
    ];
    const hull = new THREE.Mesh(hullExtrude(outline, 1.5, 0.16), hullMat);
    hull.position.y = -0.22;
    g.add(hull);
    // Heavy rub-rail fender collar around the whole gunwale
    const fenderMat = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.9, metalness: 0.05 });
    const collar = new THREE.Mesh(hullExtrude(outline.map(([x, y]) => [x * 1.04, y * 1.015]), 0.24, 0.05), fenderMat);
    collar.position.y = 1.04;
    g.add(collar);
    const stripe = new THREE.Mesh(hullExtrude(outline.map(([x, y]) => [x * 1.025, y * 1.008]), 0.14, 0.02), accentMat);
    stripe.position.y = 0.78;
    g.add(stripe);
    const deck = new THREE.Mesh(hullExtrude(outline.map(([x, y]) => [x * 0.87, y * 0.94]), 0.12, 0.03), deckMat);
    deck.position.y = 1.24;
    g.add(deck);
    // Stout upright forward pilothouse with reverse-raked trawler brow
    addBox(3.05, 0.65, 4.4, 0, 1.62, -0.95, topMat);
    addBox(2.92, 0.98, 3.85, 0, 2.38, -0.85, glassMat);
    addBox(3.18, 0.22, 4.45, 0, 2.94, -0.98, topMat);
    // Heavy roof rack / mast + amber beacon & sensor bar
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 1.25, 10), topMat);
    mast.position.set(0, 3.6, -1.4);
    g.add(mast);
    addBox(1.4, 0.08, 0.12, 0, 3.92, -1.4, topMat);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 12), accentMat);
    beacon.position.set(0, 4.26, -1.4);
    g.add(beacon);
    addBox(1.1, 0.08, 0.14, 0, 3.06, -3.12, sensorMat);
    // Aft working deck rail & towing bitt
    addBox(2.8, 0.42, 0.55, 0, 1.5, 4.85, topMat);
    const bitt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.55, 10), fenderMat);
    bitt.position.set(0, 1.52, 3.1);
    g.add(bitt);
  }

  return g;
}

/** Builds a curved glowing FSD planned trajectory ribbon extending ahead of the boat. */
function buildTrajectoryRibbon(): { mesh: THREE.Mesh; uniforms: { uTime: { value: number }; uAccent: { value: THREE.Color } } } {
  const segs = 64;
  const pos = new Float32Array((segs + 1) * 2 * 3);
  const uv = new Float32Array((segs + 1) * 2 * 2);
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = -6.2 - t * 68;
    const halfW = 1.9 + t * 0.9;
    const o = i * 6;
    pos[o] = -halfW; pos[o + 1] = 0.08; pos[o + 2] = z;
    pos[o + 3] = halfW; pos[o + 4] = 0.08; pos[o + 5] = z;
    const u = i * 4;
    uv[u] = -1; uv[u + 1] = t;
    uv[u + 2] = 1; uv[u + 3] = t;
    if (i < segs) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);

  const uniforms = {
    uTime: { value: 0 },
    uAccent: { value: new THREE.Color(0x2f7bff) },
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float sway = sin(uTime * 0.55) * 4.5 + sin(uTime * 0.27 + 1.1) * 2.5;
        p.x += sway * pow(uv.y, 1.85);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uAccent;
      varying vec2 vUv;
      void main() {
        float x = abs(vUv.x);
        float body = smoothstep(1.0, 0.72, x);
        float rim = smoothstep(0.58, 0.90, x) * body;
        float chevron = pow(max(0.0, 0.5 + 0.5 * sin((vUv.y * 28.0 - uTime * 3.4) - x * 2.2)), 6.0);
        float fadeStart = smoothstep(0.0, 0.08, vUv.y);
        float fadeEnd = 1.0 - smoothstep(0.45, 1.0, vUv.y);
        vec3 base = mix(vec3(0.14, 0.47, 1.0), uAccent, 0.25);
        vec3 col = mix(base, vec3(0.58, 0.84, 1.0), clamp(rim * 0.55 + chevron * 0.45, 0.0, 1.0));
        float alpha = (body * (0.42 + rim * 0.34 + chevron * 0.24) + (1.0 - body) * pow(max(0.0, 1.0 - x), 2.0) * 0.25) * fadeStart * fadeEnd;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  return { mesh, uniforms };
}

/** Builds the animated dark perspective water grid plane. */
function buildWaterGrid(): { mesh: THREE.Mesh; uniforms: { uTime: { value: number } } } {
  const geo = new THREE.PlaneGeometry(240, 240);
  geo.rotateX(-Math.PI / 2);
  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    transparent: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vWorld;
      float gridLine(vec2 p, float scale) {
        vec2 g = abs(fract(p / scale - 0.5) - 0.5) / fwidth(p / scale);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        vec2 p = vec2(vWorld.x, vWorld.z - uTime * 3.6);
        float dist = length(vWorld.xz);
        float fade = exp(-dist * dist / 3400.0);
        float minor = gridLine(p, 2.5) * 0.18;
        float major = gridLine(p, 10.0) * 0.38;
        float ripple = 0.03 * sin(p.x * 0.35 + uTime * 1.2) * cos(p.y * 0.28 - uTime * 0.9);
        vec3 bg = vec3(0.024, 0.036, 0.068);
        vec3 lineCol = vec3(0.24, 0.54, 0.98);
        float centerGlow = exp(-dist * dist / 180.0) * 0.14;
        vec3 col = bg + lineCol * ((minor + major) * fade + centerGlow + ripple * fade);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  return { mesh, uniforms };
}

/** Builds the 7-camera FOV arcs directly from CAMERAS specs. */
function buildCameraArcs(): { group: THREE.Group; fillMats: THREE.MeshBasicMaterial[]; lineMats: THREE.LineBasicMaterial[] } {
  const group = new THREE.Group();
  const fillMats: THREE.MeshBasicMaterial[] = [];
  const lineMats: THREE.LineBasicMaterial[] = [];

  for (let i = 0; i < CAMERAS.length; i++) {
    const cam = CAMERAS[i];
    const radius = cam.fov < 0.8 ? 27 : cam.fov > 1.8 ? 16 : 14;
    const steps = 20;
    // In Three.js boat space: bow is -Z (x=0, z=-1), starboard is +X.
    // cam.a is clockwise from bow: x = sin(a), z = -cos(a).
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    const edgePts: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
    for (let s = 0; s <= steps; s++) {
      const ang = cam.a - cam.fov / 2 + (s / steps) * cam.fov;
      const sx = Math.sin(ang) * radius;
      const sy = Math.cos(ang) * radius; // maps to -Z after rotateX(-PI/2)
      shape.lineTo(sx, sy);
      edgePts.push(new THREE.Vector3(sx, 0, -sy));
    }
    shape.closePath();
    edgePts.push(new THREE.Vector3(0, 0, 0));

    const fillMat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0x5ab0ff : 0x2f7bff,
      transparent: true,
      opacity: i === 0 ? 0.13 : 0.075,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fanGeo = new THREE.ShapeGeometry(shape);
    fanGeo.rotateX(-Math.PI / 2);
    const fan = new THREE.Mesh(fanGeo, fillMat);
    fan.position.set(cam.x * 0.5, 0.07 + i * 0.002, -cam.y * 0.5);
    fan.renderOrder = 2;
    group.add(fan);
    fillMats.push(fillMat);

    const lineMat = new THREE.LineBasicMaterial({
      color: i === 0 ? 0x7ac4ff : 0x3d8bff,
      transparent: true,
      opacity: i === 0 ? 0.36 : 0.22,
      depthWrite: false,
    });
    const lineGeo = new THREE.BufferGeometry().setFromPoints(edgePts);
    const line = new THREE.Line(lineGeo, lineMat);
    line.position.set(cam.x * 0.5, 0.09 + i * 0.002, -cam.y * 0.5);
    line.renderOrder = 2;
    group.add(line);
    lineMats.push(lineMat);
  }

  return { group, fillMats, lineMats };
}

/** Builds floating schematic ghost buoys and distant vessel markers gliding past the FSD stage. */
function buildGhosts(): Ghost[] {
  const ghosts: Ghost[] = [];
  const specs: { x: number; z: number; kind: 'red' | 'green' | 'vessel'; speed: number }[] = [
    { x: -17, z: -26, kind: 'red', speed: 4.0 },
    { x: 18, z: -48, kind: 'green', speed: 4.0 },
    { x: -24, z: -68, kind: 'red', speed: 4.0 },
    { x: 22, z: -8, kind: 'green', speed: 4.0 },
    { x: 28, z: -38, kind: 'vessel', speed: 2.3 },
    { x: -30, z: -55, kind: 'vessel', speed: 5.8 },
  ];

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const m = new THREE.Group();
    if (sp.kind === 'vessel') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x4b5c78, transparent: true, opacity: 0.45, roughness: 0.85 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.3, 9.5), mat);
      body.position.y = 0.65;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 3.6), mat);
      cab.position.set(0, 1.8, -0.5);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(5.2, 5.6, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x3d8bff, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }),
      );
      ring.position.y = 0.08;
      m.add(body, cab, ring);
    } else {
      const col = sp.kind === 'red' ? 0xe0483e : 0x22c56f;
      const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, transparent: true, opacity: 0.72, roughness: 0.6 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 0.7, 12), mat);
      base.position.y = 0.35;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 12), mat);
      cone.position.y = 1.4;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 1.75, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }),
      );
      ring.position.y = 0.07;
      m.add(base, cone, ring);
    }
    m.position.set(sp.x, 0, sp.z);
    ghosts.push({ mesh: m, speed: sp.speed, baseX: sp.x, phase: i * 1.4 });
  }
  return ghosts;
}

export class StartScreen {
  private canvas: HTMLCanvasElement;
  private picker: HTMLElement;
  private onChange: (id: BoatId) => void;
  private current: BoatId;
  private cards = new Map<BoatId, HTMLButtonElement>();

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private boatPivot: THREE.Group | null = null;
  private hullMats = new Map<BoatId, THREE.MeshStandardMaterial>();
  private accentMats = new Map<BoatId, THREE.MeshStandardMaterial>();
  private owned: BoatId[];
  private customName = '';
  private models = new Map<BoatId, THREE.Group>();
  private ribbonU: { uTime: { value: number }; uAccent: { value: THREE.Color } } | null = null;
  private gridU: { uTime: { value: number } } | null = null;
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; offset: number }[] = [];
  private camArcs: { fillMats: THREE.MeshBasicMaterial[]; lineMats: THREE.LineBasicMaterial[] } | null = null;
  private ghosts: Ghost[] = [];
  private contactShadow: THREE.Mesh | null = null;

  private raf = 0;
  private running = false;
  private paused = false;
  private disposed = false;
  private lastT = 0;
  private elapsed = 0;
  private orbitYaw = 0.62;
  private orbitPitch = 0.38;
  private dragging = false;
  private dragPtr = -1;
  private dragX = 0;
  private dragY = 0;
  private swapAnim = 1;
  private ro: ResizeObserver | null = null;

  private readonly onPtrDown: (e: PointerEvent) => void;
  private readonly onPtrMove: (e: PointerEvent) => void;
  private readonly onPtrUp: (e: PointerEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    picker: HTMLElement,
    initial: BoatId,
    onChange: (id: BoatId) => void,
    ownedIds?: readonly BoatId[],
  ) {
    this.canvas = canvas;
    this.picker = picker;
    this.onChange = onChange;
    this.current = boatById(initial).id;
    const validOwned = (ownedIds ?? [this.current]).map((id) => boatById(id).id);
    this.owned = validOwned.length ? [...new Set(validOwned)] : [this.current];
    if (!this.owned.includes(this.current)) this.current = this.owned[0];

    this.onPtrDown = (e) => {
      if (this.dragging) return;
      this.dragging = true;
      this.dragPtr = e.pointerId;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    };
    this.onPtrMove = (e) => {
      if (!this.dragging || e.pointerId !== this.dragPtr) return;
      const dx = e.clientX - this.dragX;
      const dy = e.clientY - this.dragY;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      this.orbitYaw -= dx * 0.0065;
      this.orbitPitch = Math.max(0.16, Math.min(0.95, this.orbitPitch + dy * 0.0045));
    };
    this.onPtrUp = (e) => {
      if (e.pointerId !== this.dragPtr) return;
      this.dragging = false;
      this.dragPtr = -1;
    };

    this.buildPicker();
    this.initScene();
    this.applyBoat(this.current, false);
  }

  private buildPicker() {
    holdFocus(this.picker);
    this.picker.replaceChildren();
    this.cards.clear();
    const list = BOATS.filter((b) => this.owned.includes(b.id));
    this.picker.dataset.count = String(list.length);
    for (const spec of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'boat-card';
      btn.setAttribute('role', 'radio');
      btn.dataset.boat = spec.id;
      const accentHex = this.accentMats.get(spec.id)?.color.getHex() ?? spec.accentColor;
      btn.style.setProperty('--accent', hexCss(accentHex));

      const head = document.createElement('span');
      head.className = 'boat-head';
      const dot = document.createElement('i');
      dot.className = 'boat-dot';
      dot.setAttribute('aria-hidden', 'true');
      const name = document.createElement('b');
      name.className = 'boat-name';
      name.textContent = spec.id === this.current && this.customName ? this.customName : spec.name;
      const status = document.createElement('span');
      status.className = 'boat-status';
      status.textContent = list.length === 1 ? 'Your Vessel' : spec.id === this.current ? 'Active' : 'Owned';
      head.append(dot, name, status);

      const tag = document.createElement('span');
      tag.className = 'boat-tag';
      tag.textContent = spec.id === this.current && this.customName ? `${spec.name} \u00b7 ${spec.tagline}` : spec.tagline;

      const traits = document.createElement('span');
      traits.className = 'boat-traits';
      for (const t of spec.traits) {
        const pill = document.createElement('em');
        pill.textContent = t;
        traits.append(pill);
      }

      btn.append(head, tag, traits);
      btn.onclick = () => this.pick(spec.id);
      btn.onkeydown = (e) => {
        if (list.length <= 1) return;
        const idx = list.findIndex((b) => b.id === spec.id);
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          const next = list[(idx + 1) % list.length].id;
          this.pick(next);
          this.cards.get(next)?.focus({ preventScroll: true });
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          const prev = list[(idx - 1 + list.length) % list.length].id;
          this.pick(prev);
          this.cards.get(prev)?.focus({ preventScroll: true });
        }
      };

      this.picker.append(btn);
      this.cards.set(spec.id, btn);
    }
    this.picker.hidden = list.length === 0;
  }

  private pick(id: BoatId) {
    if (!this.owned.includes(id)) return;
    const changed = id !== this.current;
    this.select(id);
    if (changed) this.onChange(this.current);
  }

  select(id: BoatId) {
    const spec = boatById(id);
    if (!this.owned.includes(spec.id)) this.owned.push(spec.id);
    const animate = spec.id !== this.current;
    this.current = spec.id;
    this.buildPicker();
    this.applyBoat(spec.id, animate);
  }

  /** Updates the Title Screen showcase to display ONLY the player's owned boats and live Boatyard cosmetics. */
  setOwnedBoats(
    ids: readonly BoatId[],
    cosmetics?: { hullColor?: number | null; accentColor?: number | null; name?: string } | null,
  ) {
    const clean = [...new Set(ids.map((id) => boatById(id).id))];
    this.owned = clean.length ? clean : [this.current];
    if (!this.owned.includes(this.current)) this.current = this.owned[0];
    this.customName = cosmetics?.name?.trim() ?? '';
    for (const spec of BOATS) {
      const hm = this.hullMats.get(spec.id);
      if (hm) hm.color.setHex(cosmetics?.hullColor ?? spec.hullColor);
      const am = this.accentMats.get(spec.id);
      if (am) {
        const ac = cosmetics?.accentColor ?? spec.accentColor;
        am.color.setHex(ac);
        am.emissive.setHex(ac);
      }
    }
    this.buildPicker();
    this.applyBoat(this.current, false);
  }

  private applyBoat(id: BoatId, animate: boolean) {
    const spec = boatById(id);
    for (const [bid, btn] of this.cards) {
      const on = bid === id;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
    }
    for (const [bid, model] of this.models) {
      model.visible = bid === id;
    }
    if (this.contactShadow) {
      this.contactShadow.scale.set(spec.beam * 0.85, spec.length * 0.65, 1);
    }
    if (this.ribbonU) {
      this.ribbonU.uAccent.value.set(this.accentMats.get(spec.id)?.color.getHex() ?? spec.accentColor);
    }
    if (animate) this.swapAnim = 0;
  }

  private initScene() {
    const mobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: this.canvas, ...startRendererOptions(mobile || drawing.level === 'light') });
    } catch {
      return;
    }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.setClearColor(0x060911, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x060911, 0.0115);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 240);
    this.camera = camera;

    // Studio sky gradient dome
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(180, 24, 14),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec3 vD; void main() { float h = clamp(normalize(vD).y, 0.0, 1.0); vec3 hor = vec3(0.055, 0.095, 0.175); vec3 zen = vec3(0.016, 0.024, 0.048); gl_FragColor = vec4(mix(hor, zen, 1.0 - exp(-h * 4.2)), 1.0); }',
      }),
    );
    scene.add(dome);

    // Three-point studio lighting + warm golden-hour rim for extra sizzle
    const hemi = new THREE.HemisphereLight(0xdceaff, 0x152238, 1.5);
    const key = new THREE.DirectionalLight(0xfff8ee, 1.9);
    key.position.set(16, 28, 18);
    const rim = new THREE.DirectionalLight(0x3d8bff, 1.15);
    rim.position.set(-20, 14, -22);
    const warmRim = new THREE.DirectionalLight(0xffb44c, 0.7);
    warmRim.position.set(22, 8, -16);
    scene.add(hemi, key, rim, warmRim);

    // Animated water grid
    const grid = buildWaterGrid();
    this.gridU = grid.uniforms;
    scene.add(grid.mesh);

    // Planned FSD trajectory ribbon
    const ribbon = buildTrajectoryRibbon();
    this.ribbonU = ribbon.uniforms;
    scene.add(ribbon.mesh);

    // Pulsing perception rings
    this.rings = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x3d8bff,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.955, 1.0, 64).rotateX(-Math.PI / 2), mat);
      mesh.position.y = 0.06;
      mesh.renderOrder = 1;
      scene.add(mesh);
      this.rings.push({ mesh, mat, offset: i / 3 });
    }

    // 7-camera FOV arcs
    const arcs = buildCameraArcs();
    this.camArcs = { fillMats: arcs.fillMats, lineMats: arcs.lineMats };
    scene.add(arcs.group);

    // Ghost schematic traffic & buoys
    this.ghosts = buildGhosts();
    for (const gh of this.ghosts) scene.add(gh.mesh);

    // Boat turntable & contact shadow
    const pivot = new THREE.Group();
    this.boatPivot = pivot;
    scene.add(pivot);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ color: 0x020409, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    shadow.renderOrder = 1;
    this.contactShadow = shadow;
    pivot.add(shadow);

    for (const spec of BOATS) {
      const m = buildBoatModel(spec);
      m.visible = false;
      m.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!mat || !mat.color) return;
        if (!this.hullMats.has(spec.id) && mat.color.getHex() === spec.hullColor) this.hullMats.set(spec.id, mat);
        if (!this.accentMats.has(spec.id) && mat.emissive && mat.color.getHex() === spec.accentColor) this.accentMats.set(spec.id, mat);
      });
      this.models.set(spec.id, m);
      pivot.add(m);
    }

    this.resize();
    this.canvas.addEventListener('pointerdown', this.onPtrDown);
    this.canvas.addEventListener('pointermove', this.onPtrMove);
    this.canvas.addEventListener('pointerup', this.onPtrUp);
    this.canvas.addEventListener('pointercancel', this.onPtrUp);
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this.canvas);
    }
  }

  private resize() {
    if (!this.renderer || !this.camera || this.disposed) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (w < 2 || h < 2) return;
    if (drawing.level === 'light') this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Math.sqrt((PIXELS.light.start * 1e6) / (w * h))));
    const pr = this.renderer.getPixelRatio();
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.renderer.setSize(w, h, false);
    }
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 52 : 42;
    this.camera.updateProjectionMatrix();
    if (this.running && !this.paused && this.scene) this.renderer.render(this.scene, this.camera);
  }

  start() {
    if (this.paused || this.running || this.disposed || !this.renderer) return;
    this.running = true;
    this.lastT = performance.now();
    const tick = (now: number) => {
      if (!this.running || this.paused || this.disposed) return;
      this.raf = requestAnimationFrame(tick);
      if (drawing.level === 'light' && now - this.lastT < 30) return; // an even 30 a second is plenty here, and leaves time for loading
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastT) / 1000));
      this.lastT = now;
      this.step(dt);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.paused = false;
    this.running = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  /** Temporarily halts rAF rendering (e.g. while Prep.warm() compiles shaders on the main WebGL context). */
  pause() {
    if (this.disposed) return;
    this.paused = true;
    this.running = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  /** Resumes rAF rendering after pause() if the start screen is still alive. */
  resume() {
    if (!this.paused || this.disposed) return;
    this.paused = false;
    this.start();
  }

  private step(dt: number) {
    if (!this.renderer || !this.scene || !this.camera || !this.boatPivot) return;
    this.elapsed += dt;
    const t = this.elapsed;

    if (this.gridU) this.gridU.uTime.value = t;
    if (this.ribbonU) this.ribbonU.uTime.value = t;

    // Gentle automatic turntable orbit when not dragging
    if (!this.dragging) {
      if (!still()) this.orbitYaw += dt * 0.16;
      this.orbitPitch += (0.37 - this.orbitPitch) * Math.min(1, dt * 1.4);
    }

    // Smooth pop-in & spin transition when switching boats
    if (this.swapAnim < 1) {
      this.swapAnim = Math.min(1, this.swapAnim + dt * 2.8);
    }
    const ease = 1 - Math.pow(1 - this.swapAnim, 3);
    const scale = 0.88 + 0.12 * ease;
    this.boatPivot.scale.setScalar(scale);
    this.boatPivot.position.y = Math.sin(t * 1.7) * 0.12 - (1 - ease) * 0.45;
    this.boatPivot.rotation.set(
      Math.sin(t * 1.3) * 0.024,
      (1 - ease) * 0.45,
      Math.cos(t * 1.05) * 0.032,
    );

    // Expanding radar perception rings
    for (const r of this.rings) {
      const p = (t * 0.24 + r.offset) % 1;
      const rad = 7 + p * 30;
      r.mesh.scale.setScalar(rad);
      r.mat.opacity = Math.sin(p * Math.PI) * (1 - p) * 0.42;
    }

    // Subtle 7-camera FOV pulse
    if (this.camArcs) {
      const pulse = 0.88 + 0.12 * Math.sin(t * 2.1);
      for (let i = 0; i < this.camArcs.fillMats.length; i++) {
        this.camArcs.fillMats[i].opacity = (i === 0 ? 0.13 : 0.075) * pulse;
        this.camArcs.lineMats[i].opacity = (i === 0 ? 0.36 : 0.22) * pulse;
      }
    }

    // Gliding ghost markers
    for (const gh of this.ghosts) {
      gh.mesh.position.z += gh.speed * dt;
      if (gh.mesh.position.z > 48) gh.mesh.position.z = -84;
      gh.mesh.position.y = Math.sin(t * 1.8 + gh.phase) * 0.08;
    }

    // Orbit camera around boat (slightly offset down so boat sits cleanly between title wordmark and boat cards)
    const portrait = this.camera.aspect < 1;
    const dist = portrait ? Math.min(35, Math.max(25, 16 / Math.max(0.42, this.camera.aspect))) : 21.5;
    const cy = Math.sin(this.orbitPitch) * dist;
    const hor = Math.cos(this.orbitPitch) * dist;
    const lookZ = portrait ? -0.4 : -2.5;
    this.camera.position.set(Math.sin(this.orbitYaw) * hor, Math.max(2.6, cy), Math.cos(this.orbitYaw) * hor + (portrait ? 0 : -1.5));
    this.camera.lookAt(0, 0.9, lookZ);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.ro?.disconnect();
    this.ro = null;
    this.canvas.removeEventListener('pointerdown', this.onPtrDown);
    this.canvas.removeEventListener('pointermove', this.onPtrMove);
    this.canvas.removeEventListener('pointerup', this.onPtrUp);
    this.canvas.removeEventListener('pointercancel', this.onPtrUp);

    if (this.scene) {
      const disposedGeo = new Set<THREE.BufferGeometry>();
      const disposedMat = new Set<THREE.Material>();
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh | THREE.Line;
        if (mesh.geometry && !disposedGeo.has(mesh.geometry)) {
          disposedGeo.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const m = mesh.material;
        if (Array.isArray(m)) {
          for (const item of m) if (!disposedMat.has(item)) { disposedMat.add(item); item.dispose(); }
        } else if (m && !disposedMat.has(m)) {
          disposedMat.add(m);
          m.dispose();
        }
      });
      this.scene.clear();
      this.scene = null;
    }

    if (this.renderer) {
      this.renderer.dispose();
      try { this.renderer.forceContextLoss(); } catch { /* context may already be lost */ }
      this.renderer = null;
      this.canvas.width = 0;
      this.canvas.height = 0;
    }

    this.models.clear();
    this.rings = [];
    this.ghosts = [];
    this.camArcs = null;
    this.boatPivot = null;
    this.contactShadow = null;
    this.camera = null;
    this.ribbonU = null;
    this.gridU = null;
  }
}
