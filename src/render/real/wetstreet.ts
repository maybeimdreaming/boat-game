import * as T from 'three';
import type { Shop } from '../../sim/city.ts';
import { tints } from './townkit.ts';
import { light, drawing } from '../level.ts';

export const roadRain = { value: 0 };
type Shader = { fragmentShader: string; uniforms: Record<string, T.IUniform> };

/** Mirror rays against the nearest shop fascias without a second scene render. */
export class StreetFinish {
  private count = light() ? 0 : drawing.level === 'full' ? 6 : 3;
  private centres = Array.from({ length: this.count }, () => new T.Vector4());
  private faces = this.centres.map(() => new T.Vector4());
  update(fronts: readonly { s: Shop }[]) {
    this.centres.forEach((p, i) => {
      const s = fronts[i]?.s;
      if (!s) { p.w = 0; return; }
      const nx = Math.sin(s.a), nz = -Math.cos(s.a);
      p.set(s.x + .1 * nx, s.z + .07 + 3.55, -s.y + .1 * nz, .94 * s.w);
      this.faces[i].set(nx, nz, s.name, s.look);
    });
  }
  patch(shader: Shader, names: T.Texture) {
    shader.uniforms.uRoadRain = roadRain;
    let header = 'uniform float uRoadRain;\n';
    if (this.count) {
      Object.assign(shader.uniforms, { uFront: { value: this.centres }, uFace: { value: this.faces }, uLetters: { value: names } });
      header += `uniform vec4 uFront[${this.count}], uFace[${this.count}];
        uniform sampler2D uLetters;
        ${tints}
      `;
    }
    shader.fragmentShader = header + shader.fragmentShader
      .replace('diffuseColor.rgb = c;', surface + '\ndiffuseColor.rgb = c;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.48, 0.095, poolMask), wetRoad);`)
      .replace('totalEmissiveRadiance += uNight', `
        ${this.count ? reflection(this.count) : ''}
        totalEmissiveRadiance += uNight`);
  }
}

const surface = /* glsl */ `
  float asphalt = (1.0-pave) * (1.0-step(1.5,kind));
  float gap = half_ - u;
  float detail = 1.0 - smoothstep(0.055, 0.32, max(fu,fs));
  float gutter = smoothstep(0.0,0.7,1.0-gap);
  float rut = 1.0-smoothstep(0.06,0.38,abs(abs(u-half_*0.5)-0.77));
  float wetRoad = smoothstep(0.002,0.14,uRoadRain) * (1.0-step(1.5,kind)) * (1.0-0.48*pave);
  float poolMask = smoothstep(0.49,0.61,0.55*m+0.45*n+0.17*gutter+0.06*rut) * asphalt;
  // Dressed kerb blocks, paired tyre paths, paint worn down through to aggregate.
  float jointCut = 1.0-smoothstep(0.01,0.02+fs,abs(mod(vR.y+0.6,1.2)-0.6));
  c *= 1.0 - detail * (0.43*jointCut*pave*(1.0-step(0.25,-gap))*(1.0-step(1.5,kind)) + asphalt*0.16*rut);
  c = mix(c, vec3(0.08), asphalt*detail*step(0.32,c.r)*smoothstep(0.63,0.84,n));
  vec2 grate = vec2(gap-0.28, mod(vR.y+9.0+step(0.0,vR.x)*5.0,18.0)-9.0);
  float rim = max(abs(grate.x)-0.19, abs(grate.y)-0.38);
  float slots = step(0.4,fract(grate.y*12.0))*step(rim,-0.035)*step(0.015,abs(grate.x));
  c = mix(c, vec3(0.095,0.079,0.064)*(1.0-0.94*slots), asphalt*detail*step(5.0,j)*(1.0-smoothstep(-fu,fu,rim)));
  c *= 1.0 - wetRoad*(0.28+0.28*poolMask);
`;

function reflection(count: number) {
  return /* glsl */ `
    if (wetRoad*uNight > 0.005 && distance(cameraPosition,vWp) < 65.0) {
      vec3 rayRoad = reflect(normalize(vWp-cameraPosition),vec3(0.,1.,0.));
      for(int i=0;i<${count};i++){
        vec4 face = uFace[i], centre = uFront[i];
        float facing = -dot(rayRoad.xz,face.xy);
        if (centre.w <= 0.0 || facing < 0.08) continue;
        float travel = dot(vWp.xz-centre.xz,face.xy)/facing;
        if (travel < 0.0 || travel > 38.0) continue;
        vec3 hit = vWp + travel*rayRoad - centre.xyz;
        vec2 uvRoad = vec2(dot(hit.xz,vec2(face.y,-face.x))/min(centre.w,6.2),
          (hit.y+(n-0.5)*(1.0-0.87*poolMask))/0.66)+0.5;
        if(any(greaterThan(abs(uvRoad-0.5),vec2(0.5)))) continue;
        vec2 atlas = vec2((mod(face.z,2.)+uvRoad.x)*0.5,1.-(floor(face.z*0.5)+1.-uvRoad.y)/16.);
        float inkRoad = textureLod(uLetters,atlas,1.0).r;
        float darkRoad = step(0.45,fract(face.w*29.0));
        vec3 tintRoad = gay(face.w);
        vec3 panel = mix(mix(vec3(0.70,0.67,0.60),tintRoad*0.55,darkRoad),
          mix(tintRoad*0.4,vec3(0.85,0.80,0.68),darkRoad),inkRoad);
        totalEmissiveRadiance += panel*(0.35+1.3*inkRoad*darkRoad)*wetRoad*uNight*
          (0.09+0.62*poolMask)*(1.0-smoothstep(18.0,38.0,travel));
        break;
      }
    }`;
}
