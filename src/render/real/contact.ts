// The dark under things that move: the road close beneath a car or a pair of shoes sees hardly any sky, and in the
// sun a soft shadow reaches out to one side. One flat patch each, multiplied over the ground, in a single draw.
import * as THREE from 'three';
import { SKY_GLSL, U } from './skyglsl.ts';

/** `half` is half the width, half the length and the height of what stands there. `sun` lets it throw a shadow as well, for things the sun maps don't hold. */
export function contacts(capacity: number, half: [number, number, number], matrices: THREE.InstancedBufferAttribute, sun: boolean): THREE.InstancedMesh {
  const [w, l, h] = half, room = sun ? Math.min(3.2, h * 1.7) : 0.45, m = new THREE.ShaderMaterial({
    uniforms: { ...U, uHalf: { value: new THREE.Vector3(w, l, h) } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -14, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: `varying vec2 vQ; varying vec3 vWp, vSide, vAlong; void main() { mat4 m = modelMatrix * instanceMatrix; vQ = position.xz; vSide = normalize(m[0].xyz); vAlong = normalize(m[2].xyz); vec4 p = m * vec4(position, 1.0); vWp = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vWp, vSide, vAlong; uniform vec3 uHalf;
      ${SKY_GLSL}
      float block(vec2 p, vec2 h, float soft) { vec2 q = abs(p) - h + 0.12; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.12; return smoothstep(soft, -soft, d); }
      void main() {
        float big = step(0.5, uHalf.y), under = mix(0.42, 0.80, big) * block(vQ, uHalf.xy * vec2(0.92, 0.96), 0.16), near = 0.30 * block(vQ, uHalf.xy, mix(0.22, 0.40, big)), k = (1.0 - under) * (1.0 - near);
        ${sun ? `float up = max(uKey.y, 0.22), day = smoothstep(0.03, 0.12, uKey.y) * (1.0 - uNight); if (day > 0.0) { vec2 go = vec2(dot(-uKey, vSide), dot(-uKey, vAlong)) / up; float dark = 0.0; for (int i = 0; i < 5; i++) { float t = (float(i) + 0.5) / 5.0, tall = uHalf.z * t; vec2 s = uHalf.xy * (t > 0.55 ? vec2(0.70, 0.52) : vec2(1.0)); dark = max(dark, block(vQ - go * tall, s, 0.05 + 0.10 * t)); } k *= 1.0 - 0.58 * dark * day * sunThrough(vWp) * landSun(vWp, vec3(0.0, 1.0, 0.0), 1.0); }` : ''}
        k = mix(k, 1.0, smoothstep(140.0, 260.0, length(vWp - cameraPosition))); gl_FragColor = vec4(vec3(k), 1.0); }`,
  });
  const g = new THREE.PlaneGeometry((w + room) * 2, (l + room) * 2).rotateX(-Math.PI / 2).translate(0, 0.02, 0), q = new THREE.InstancedMesh(g, m, 1);
  q.instanceMatrix = matrices as never; q.count = 0; q.frustumCulled = false; q.renderOrder = 1; void capacity; return q;
}
