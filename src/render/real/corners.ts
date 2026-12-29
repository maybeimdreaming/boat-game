// The shade where things meet (L-03b, ?look=next): under piers, cars and eaves, in door frames and along the foot of walls. For each
// point it looks along the picture both ways for how high its surroundings stand, near and up to a few metres off, and so works
// out how much open sky is left. Half the picture's size, then smoothed and laid on without crossing an edge.
import * as THREE from 'three';

/** How far it looks, in metres, and from how far away it is no longer drawn. */
export const WIDE = 3.4, GONE = 260;
/** Lays a smaller picture over a larger one, taking only from points as far away as this one. Needs the depths in `md`. */
export const LAY = `uniform sampler2D md; float mlin(vec2 u) { return 1.0 / max(1.0 - textureLod(md, u, 0.0).r, 1e-6); }
  vec4 lay(sampler2D m, vec2 ms, vec2 u) { vec2 q = u * ms - 0.5, b = floor(q), f = q - b; float z = mlin(u), n = 0.0; vec4 s = vec4(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)), at = (b + o + 0.5) / ms, w2 = mix(1.0 - f, f, o); float w = (w2.x * w2.y + 1e-3) / (2e-3 + abs(mlin(at) / z - 1.0)); s += textureLod(m, at, 0.0) * w; n += w; } return s / n; }`;

export class Corners {
  readonly out: THREE.WebGLRenderTarget; private raw: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private look: THREE.ShaderMaterial; private soft: THREE.ShaderMaterial; private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(depth: THREE.Texture) {
    const o = { format: THREE.RedFormat, depthBuffer: false } as const; this.raw = new THREE.WebGLRenderTarget(4, 4, o); this.out = new THREE.WebGLRenderTarget(4, 4, o);
    const m = (uniforms: Record<string, THREE.IUniform>, body: string) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 vUv; ${body}` });
    this.look = m({ d: { value: depth }, pi: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, f: { value: 1 } }, `uniform sampler2D d; uniform mat4 pi; uniform vec2 px; uniform float f;
      vec3 P(vec2 u) { vec4 v = pi * vec4(u * 2.0 - 1.0, textureLod(d, u, 0.0).r * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
      float arc(float c) { c = clamp(c, -1.0, 1.0); return acos(c); }
      void main() { vec3 p = P(vUv); float z = -p.z; if (z > ${GONE}.0) { gl_FragColor = vec4(1.0); return; }
        vec3 a = P(vUv + vec2(px.x, 0.0)) - p, b = p - P(vUv - vec2(px.x, 0.0)), c = P(vUv + vec2(0.0, px.y)) - p, e = p - P(vUv - vec2(0.0, px.y)), cr = cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(e.z) ? c : e); float cl = length(cr); vec3 n = cl > 1e-9 ? cr / cl : vec3(0.0, 0.0, 1.0), V = normalize(-p);
        float R = ${WIDE} + z * 0.018, span = min(R * f / z, 0.24); if (span < px.y * 1.5) { gl_FragColor = vec4(1.0); return; }
        vec2 g = mod(gl_FragCoord.xy, 4.0); float t0 = (g.x * 4.0 + g.y + 0.5) / 16.0, j = fract((g.x + g.y * 2.0) * 0.4 + 0.13), seen = 0.0; p += n * z * 0.0012;
        // Two slices through the point, each with the highest thing on either side of it.
        for (int s = 0; s < 2; s++) { float t = (t0 + float(s)) * 1.5707963; vec2 w = vec2(cos(t), sin(t)); vec3 D = vec3(w, 0.0), O = D - dot(D, V) * V, ax = normalize(cross(O, V)), pn = n - ax * dot(n, ax); float pl = length(pn), sn = sign(dot(O, pn)), gn = sn * arc(dot(pn, V) / max(pl, 1e-4)); vec2 low = vec2(cos(gn - 1.5707963), cos(gn + 1.5707963)), h = low; /* x: against the slice, y: along it */
          for (int i = 0; i < 6; i++) { float r = (float(i) + j) / 6.0; r = r * r + 0.012; vec2 q = w * span * r * vec2(px.x / px.y, 1.0); q += sign(q) * px * 0.6;
            vec3 A = P(vUv + q) - p, B = P(vUv - q) - p; float la = length(A), lb = length(B); vec2 k = 1.0 - smoothstep(vec2(R * 0.35), vec2(R), vec2(la, lb));
            float ha = mix(low.y, dot(A, V) / max(la, 1e-4), k.x), hb = mix(low.x, dot(B, V) / max(lb, 1e-4), k.y); /* something thin lets light in behind it */ h.y = ha > h.y ? ha : mix(h.y, ha, 0.12); h.x = hb > h.x ? hb : mix(h.x, hb, 0.12); }
          float h1 = -arc(h.x), h2 = arc(h.y); h1 = gn + max(h1 - gn, -1.5707963); h2 = gn + min(h2 - gn, 1.5707963); seen += pl * 0.25 * ((cos(gn) + 2.0 * h1 * sin(gn) - cos(2.0 * h1 - gn)) + (cos(gn) + 2.0 * h2 * sin(gn) - cos(2.0 * h2 - gn))); }
        seen = clamp(seen * 0.5, 0.0, 1.0); gl_FragColor = vec4(mix(pow(seen, 1.25), 1.0, smoothstep(${(GONE * 0.5).toFixed(1)}, ${GONE}.0, z)), 0.0, 0.0, 1.0); }`);
    // Every four by four points looked sixteen ways between them, so that many are averaged, on the same surface only.
    this.soft = m({ t: { value: this.raw.texture }, d: { value: depth }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t, d; uniform vec2 px; float lin(vec2 u) { return 1.0 / max(1.0 - textureLod(d, u, 0.0).r, 1e-6); }
      void main() { float z = lin(vUv), gx = (lin(vUv + vec2(px.x, 0.0)) - lin(vUv - vec2(px.x, 0.0))) * 0.5 / z, gy = (lin(vUv + vec2(0.0, px.y)) - lin(vUv - vec2(0.0, px.y))) * 0.5 / z, s = 0.0, n = 0.0; vec2 sl = clamp(vec2(gx, gy), -0.06, 0.06);
        for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec2 o = vec2(float(x), float(y)) - 1.0, u = vUv + o * px; float q = abs(lin(u) / z - 1.0 - dot(sl, o)), w = 1.0 / (1.0 + q * q * 9000.0); s += textureLod(t, u, 0.0).r * w; n += w; } gl_FragColor = vec4(s / n, 0.0, 0.0, 1.0); }`);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.look); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  resize(w: number, h: number) { const W = Math.max(2, w >> 1), H = Math.max(2, h >> 1); this.raw.setSize(W, H); this.out.setSize(W, H); for (const m of [this.look, this.soft]) (m.uniforms.px.value as THREE.Vector2).set(1 / W, 1 / H); }
  warm(r: THREE.WebGLRenderer) { for (const m of [this.look, this.soft]) { this.quad.material = m; r.compile(this.scene, this.cam); } }
  draw(r: THREE.WebGLRenderer, eye: THREE.PerspectiveCamera) {
    this.look.uniforms.pi.value = eye.projectionMatrixInverse; this.look.uniforms.f.value = eye.projectionMatrix.elements[5] / 2;
    this.quad.material = this.look; r.setRenderTarget(this.raw); r.render(this.scene, this.cam); this.quad.material = this.soft; r.setRenderTarget(this.out); r.render(this.scene, this.cam);
  }
}
