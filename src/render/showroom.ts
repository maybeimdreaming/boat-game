import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { drawing, LEVELS, light, PIXELS } from './level.ts';
import { next } from './look.ts';
import { models } from './real/models.ts';
import { U } from './real/atmosphere.ts';

const status = document.querySelector('footer')!;
async function openPier() {
  const query = new URLSearchParams(location.search);
  drawing.level = LEVELS.find(l => l === query.get('level')) ?? 'balanced';
  for (const level of LEVELS) {
    const a = document.createElement('a');
    a.textContent = level;
    a.href = '?look=next&level=' + level;
    if (drawing.level === level && next()) a.setAttribute('aria-current', 'page');
    document.querySelector('nav')!.append(a);
  }
  if (!next()) { status.textContent = 'Choose a graphics level to preview the pier.'; return; }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready)
      .then(reg => reg.active?.postMessage({ keepModels: true })).catch(console.warn);
  }
  const renderer = new T.WebGLRenderer({ antialias: !light() });
  document.body.append(renderer.domElement);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  scene.background = new T.Color(0xc7dee3);
  const kit = models(renderer);
  const [dock, car] = await Promise.all([kit.load('dock'), kit.load('car')]);
  car.rotation.y = Math.PI / 2;
  car.position.y = 0.005 - new T.Box3().setFromObject(car).min.y;
  scene.add(car, dock);
  const sun = new T.DirectionalLight(0xffe3bc, 3.3);
  sun.position.set(-5, 7, 3);
  U.uKey.value.copy(sun.position).normalize();
  U.uSun.value.copy(U.uKey.value);
  U.uZen.value.set(.21,.45,.7);
  U.uHor.value.set(.78,.86,.9);
  U.uHorS.value.copy(U.uHor.value);
  scene.add(sun, new T.HemisphereLight(0xe4f4ff, 0xc59271, 1.55));
  if (!light()) {
    const pmrem = new T.PMREMGenerator(renderer), room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room).texture;
    scene.environmentIntensity = .65;
    room.dispose();
    pmrem.dispose();
    renderer.shadowMap.enabled = sun.castShadow = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    sun.shadow.mapSize.setScalar(drawing.level === 'full' ? 2048 : 1024);
    Object.assign(sun.shadow.camera, { left:-6, right:6, top:6, bottom:-6, far:22 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = .012;
  }
  const sea = new T.Mesh(new T.PlaneGeometry(300,300), new T.MeshStandardMaterial({ color:0x225968, roughness:.33 }));
  sea.rotation.x = -Math.PI/2;
  sea.position.y = -.62;
  sea.receiveShadow = true;
  scene.add(sea);
  const camera = new T.PerspectiveCamera(38, 1, .05, 240);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.y = .45;
  controls.maxPolarAngle = Math.PI * .49;
  controls.minDistance = 1.2;
  const draw = () => renderer.render(scene, camera);
  function fit() {
    const budget = PIXELS[drawing.level];
    renderer.setPixelRatio(Math.min(devicePixelRatio, budget.ratio, Math.sqrt(budget.start * 1e6 / (innerWidth * innerHeight))));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    camera.position.set(-6,4.8,7).setLength(Math.max(10, 9 / camera.aspect));
    controls.update();
    draw();
  }
  fit();
  controls.addEventListener('change', draw);
  addEventListener('resize', fit);
  status.textContent = 'Drag to orbit · Scroll or pinch to zoom';
}
openPier().catch(error => { console.error(error); status.textContent = 'Unable to open the pier. Check WebGL and reload.'; });
