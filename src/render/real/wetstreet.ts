import * as T from 'three';
import type { Shop } from '../../sim/city.ts';
import { light, drawing } from '../level.ts';
import { next } from '../look.ts';
import { MIRROR_GLSL, mirrors, uMirror } from './mirror.ts';

export const roadRain = { value: 0 };
/** A lit shop front. `glow` is the colour its sign gives off; without it the colour is worked out as the town's plain shops do. */
export type Front = Shop & { glow?: readonly [number, number, number] };
/** The awning colours of `tints` in townkit.ts. */
const GAY = [[0.17, 0.62, 0.07, 0.06], [0.33, 0.05, 0.22, 0.42], [0.48, 0.06, 0.32, 0.20], [0.62, 0.72, 0.42, 0.05], [0.75, 0.42, 0.10, 0.30], [0.88, 0.05, 0.36, 0.40], [2, 0.66, 0.60, 0.50]] as const;
/** A sign as one soft patch of light: its board with about a fifth of it letters. */
export function signGlow(look: number): [number, number, number] {
  const [, ...tint] = GAY.find(g => look < g[0]) ?? GAY[6], dark = (look * 29) % 1 >= 0.45, plain = [0.70, 0.67, 0.60], cream = [0.85, 0.80, 0.68];
  return [0, 1, 2].map(i => dark ? 0.55 * tint[i] + 0.35 * cream[i] : 0.35 * plain[i] + 0.1 * tint[i]) as [number, number, number];
}
type Shader = { fragmentShader: string; uniforms: Record<string, T.IUniform> };

/** Light from the nearest shops in a wet street, without a second scene render. */
export class StreetFinish {
  private count = light() ? 0 : drawing.level === 'full' ? 12 : 5;
  private centres = Array.from({ length: this.count }, () => new T.Vector4());
  private faces = this.centres.map(() => new T.Vector3());
  private glows = this.centres.map(() => new T.Vector3());
  private near: { s: Front; score: number }[] = [];
  /** The shops round here, the nearest first. */
  update(fronts: readonly { s: Front }[]) { this.near = this.count ? fronts.slice(0, 72).map(({ s }) => ({ s, score: 0 })) : []; }
  /** Picks the shops whose light can reach this eye, looking this way. The last ones picked are faint, so none pops in or out. */
  aim(eye: T.Vector3, way: T.Vector3) {
    if (!this.count) return;
    const flat = Math.hypot(way.x, way.z) || 1;
    for (const q of this.near) {
      const { s } = q, dx = s.x - eye.x, dz = -s.y - eye.z, d = Math.hypot(dx, dz) || 1;
      const before = -(dx * Math.sin(s.a) - dz * Math.cos(s.a)); // how far the eye stands in front of the shop
      q.score = before < 0.3 ? Infinity : d * (1.7 - 0.7 * (dx * way.x + dz * way.z) / (d * flat));
    }
    this.near.sort((a, b) => a.score - b.score);
    const last = Math.min(this.near[this.count]?.score ?? Infinity, 110);
    this.centres.forEach((p, i) => {
      const q = this.near[i], show = q ? Math.min(1, (last - q.score) / 9) : 0;
      if (!(show > 0)) { p.w = 0; return; }
      const { s } = q, nx = Math.sin(s.a), nz = -Math.cos(s.a);
      p.set(s.x + .1 * nx, s.z + .07 + 3.55, -s.y + .1 * nz, .94 * s.w);
      this.faces[i].set(nx, nz, show);
      this.glows[i].set(...(s.glow ?? signGlow(s.look)));
    });
  }
  patch(shader: Shader) {
    const fresh = next();
    shader.uniforms.uRoadRain = roadRain;
    let header = 'uniform float uRoadRain;\n';
    if (this.count) {
      Object.assign(shader.uniforms, { uFront: { value: this.centres }, uFace: { value: this.faces }, uGlow: { value: this.glows } });
      header += `uniform vec4 uFront[${this.count}]; uniform vec3 uFace[${this.count}]; uniform vec3 uGlow[${this.count}];\n`;
    }
    if (mirrors()) { Object.assign(shader.uniforms, uMirror); header += MIRROR_GLSL; }
    shader.fragmentShader = header + shader.fragmentShader
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${mirrors() ? '\n        reflectedLight.indirectSpecular *= 1.0 - mirK;' : ''}`)
      .replace('diffuseColor.rgb = c;', `${fresh ? surfaceFresh : surface}${fresh ? nightSurface : ''}\ndiffuseColor.rgb = c;`)
      .replace(
        fresh ? '#include <metalnessmap_fragment>' : '#include <roughnessmap_fragment>',
        fresh ? `${freshRoughness}\n        #include <metalnessmap_fragment>` : `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.48, 0.095, poolMask), wetRoad);`,
      )
      .replace(
        fresh ? '#include <clearcoat_normal_fragment_begin>' : '#include <normal_fragment_maps>',
        fresh ? `${freshNormal}\n        #include <clearcoat_normal_fragment_begin>` : '#include <normal_fragment_maps>',
      )
      .replace('totalEmissiveRadiance += STREETLIT', `
        ${mirrors() ? nearby : 'const float mirK = 0.0;'}
        ${this.count ? reflection(this.count) : ''}
        ${fresh ? nightSheen : ''}
        totalEmissiveRadiance += STREETLIT`);
  }
}

const surface = /* glsl */ `
  /*ROAD_WET_BEGIN*/
  float asphalt = (1.0-pave) * (1.0-step(1.5,kind));
  float gap = half_ - u;
  float detail = 1.0 - smoothstep(0.055, 0.32, max(fu,fs));
  float gutter = smoothstep(0.0,0.7,1.0-gap);
  float rut = 1.0-smoothstep(0.06,0.38,abs(abs(u-half_*0.5)-0.77));
  float wetRoad = smoothstep(0.002,0.14,uRoadRain) * (1.0-step(1.5,kind)) * (1.0-0.48*pave);
  float poolMask = smoothstep(0.47,0.65,0.50*m+0.36*texture2D(uNoise,vWp.zx/23.0).g+0.14*n+0.17*gutter+0.06*rut) * asphalt;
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

/** Wet-street surface pass for ?look=next: composes cleanly with ROAD_PBR without double-drawing grates, ruts or kerb joints. */
const surfaceFresh = /* glsl */ `
  /*ROAD_WET_BEGIN*/
  float asphalt = (1.0-pave) * (1.0-step(1.5,kind));
  float gap = half_ - u;
  float detail = 1.0 - smoothstep(0.055, 0.32, max(fu,fs));
  float gutter = smoothstep(0.0,0.7,1.0-gap);
  float rut = 1.0-smoothstep(0.06,0.38,abs(abs(u-half_*0.5)-0.77));
  #ifdef ROAD_PBR
  float rutUse = mix(rut, roadRut, roadPbrK);
  #else
  float rutUse = rut;
  #endif
  float wetRoad = smoothstep(0.002,0.14,uRoadRain) * (1.0-step(1.5,kind)) * (1.0-0.48*pave);
  float poolMask = smoothstep(0.47,0.65,0.50*m+0.36*texture2D(uNoise,vWp.zx/23.0).g+0.14*n+0.17*gutter+0.06*rutUse) * asphalt;
  #ifdef ROAD_PBR
  float fallbackWear = 1.0 - roadPbrK;
  #else
  float fallbackWear = 1.0;
  #endif
  if (fallbackWear > 0.005) {
    float jointCut = 1.0-smoothstep(0.01,0.02+fs,abs(mod(vR.y+0.6,1.2)-0.6));
    c *= 1.0 - fallbackWear * detail * (0.43*jointCut*pave*(1.0-step(0.25,-gap))*(1.0-step(1.5,kind)) + asphalt*0.16*rut);
    c = mix(c, vec3(0.08), fallbackWear*asphalt*detail*step(0.32,c.r)*smoothstep(0.63,0.84,n));
    vec2 grate = vec2(gap-0.28, mod(vR.y+9.0+step(0.0,vR.x)*5.0,18.0)-9.0);
    float rim = max(abs(grate.x)-0.19, abs(grate.y)-0.38);
    float slots = step(0.4,fract(grate.y*12.0))*step(rim,-0.035)*step(0.015,abs(grate.x));
    c = mix(c, vec3(0.095,0.079,0.064)*(1.0-0.94*slots), fallbackWear*asphalt*detail*step(5.0,j)*(1.0-smoothstep(-fu,fu,rim)));
  }
  c *= 1.0 - wetRoad*(0.28+0.28*poolMask);
`;

/** Nighttime urban asphalt micro-sheen inputs & close-range aggregate grain (behind ?look=next). */
const nightSurface = /* glsl */ `
  float nightK = smoothstep(0.05, 0.35, uNight);
  float dampPatch = smoothstep(0.30, 0.78, 0.52 * m + 0.34 * n + 0.14 * texture2D(uNoise, vWp.zx / 13.0).g);
  float sheenTrack = clamp(0.55 * rutUse + 0.35 * dampPatch + 0.25 * poolMask, 0.0, 1.0);
  // Two readings at odd angles: one by itself repeats every third of a metre, which lamps showed as a grid on the road.
  float aggGrain = 0.5 + 0.75 * (texture2D(uNoise, mat2(0.80, 0.60, -0.60, 0.80) * vWp.xz * 0.93).g + texture2D(uNoise, mat2(0.39, -0.92, 0.92, 0.39) * vWp.xz * 1.37 + 0.41).g - 1.0);
  float aggFine = aggGrain;
  float closeRoad = 1.0 - smoothstep(14.0, 45.0, distance(cameraPosition, vWp));
  #ifdef ROAD_PBR
  float paintRoad = mix(smoothstep(0.26, 0.52, c.r), roadPaint, roadPbrK);
  #else
  float paintRoad = smoothstep(0.26, 0.52, c.r);
  #endif
  c *= 1.0 + fallbackWear * asphalt * closeRoad * (aggGrain - 0.5) * 0.12 * (1.0 - 0.65 * paintRoad);
  c *= 1.0 - nightK * (1.0 - wetRoad) * asphalt * (0.07 + 0.10 * sheenTrack) * (1.0 - 0.70 * paintRoad);
`;

const freshRoughness = /* glsl */ `
        #ifdef ROAD_PBR
        if (roadPbrK < 0.995) {
          float dryAsphR = mix(0.90, 0.86, 0.45 * rut + 0.35 * paintRoad + 0.20 * (aggGrain - 0.5));
          roughnessFactor = mix(roughnessFactor, dryAsphR, asphalt * (1.0 - roadPbrK));
        }
        #else
        float dryAsphR = mix(0.90, 0.86, 0.45 * rut + 0.35 * paintRoad + 0.20 * (aggGrain - 0.5));
        roughnessFactor = mix(roughnessFactor, dryAsphR, asphalt);
        #endif
        float microSparkle = smoothstep(0.38, 0.88, aggGrain * 0.55 + aggFine * 0.45);
        float nightAsphR = mix(0.50, 0.23, sheenTrack) * mix(1.06, 0.72, microSparkle * closeRoad);
        float nightPaveR = mix(0.76, 0.54, dampPatch);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(nightPaveR, nightAsphR, asphalt)), nightK * (1.0 - step(1.5, kind)) * (1.0 - wetRoad));
        roughnessFactor = mix(roughnessFactor, mix(min(roughnessFactor, 0.48), 0.095, poolMask), wetRoad);`;

/** Composes puddle flatness over photographed PBR road normals (never overwrites with flat (0,1,0)), with procedural micro-normal fallback when ROAD_PBR is inactive. */
const freshNormal = /* glsl */ `
        {
          #ifdef ROAD_PBR
          float fallbackAgg = (1.0 - roadPbrK) * closeRoad * asphalt * (1.0 - 0.85 * wetRoad * poolMask);
          if (fallbackAgg > 0.005) {
            vec2 gA = texture2D(uNoise, mat2(0.80, 0.60, -0.60, 0.80) * vWp.xz * 1.1).rg - 0.5;
            vec2 gB = texture2D(uNoise, mat2(0.39, -0.92, 0.92, 0.39) * vWp.xz * 1.7 + 0.37).rg - 0.5;
            vec2 gN = (gA * 0.62 + gB * 0.38) * (0.26 + 0.18 * nightK) * fallbackAgg;
            normal = normalize(normal + (viewMatrix * vec4(gN.x, 0.0, gN.y, 0.0)).xyz);
          }
          float puddleFlat = wetRoad * poolMask * 0.85;
          if (puddleFlat > 0.005) {
            normal = normalize(mix(normal, roadFlatN, puddleFlat));
          }
          #else
          float aggK = closeRoad * asphalt * (1.0 - 0.85 * wetRoad * poolMask);
          if (aggK > 0.005) {
            vec2 gA = texture2D(uNoise, mat2(0.80, 0.60, -0.60, 0.80) * vWp.xz * 1.1).rg - 0.5;
            vec2 gB = texture2D(uNoise, mat2(0.39, -0.92, 0.92, 0.39) * vWp.xz * 1.7 + 0.37).rg - 0.5;
            vec2 gN = (gA * 0.62 + gB * 0.38) * (0.26 + 0.18 * nightK) * aggK;
            normal = normalize(normal + (viewMatrix * vec4(gN.x, 0.0, gN.y, 0.0)).xyz);
          }
          #endif
        }`;

/** Dry-nighttime damp specular floor: grazing Fresnel warm streetlamp glints & soft shop-sign wash (behind ?look=next). */
const nightSheen = /* glsl */ `
    if (nightK * (1.0 - wetRoad) > 0.005 && kind < 1.5) {
      float camD = distance(cameraPosition, vWp);
      if (camD < 115.0) {
        vec3 eyeN = normalize(vWp - cameraPosition);
        float skimN = pow(1.0 - clamp(-eyeN.y, 0.0, 1.0), 3.4);
        float farFade = 1.0 - smoothstep(55.0, 115.0, camD);
        float spk = mix(0.75, 0.45 + 1.15 * smoothstep(0.32, 0.86, aggGrain * 0.5 + aggFine * 0.5), closeRoad);
        float lampSpan = town > 0.5 ? 32.0 : 48.0;
        float lampWave = pow(0.5 + 0.5 * cos((vR.y - 6.0) * 6.28318 / lampSpan + (aggGrain - 0.5) * 0.85), 3.0);
        float lampPool = mix(0.36, lampWave, smoothstep(0.0, 14.0, j));
        vec3 lampGlint = vec3(1.0, 0.64, 0.26) * (0.016 + 0.055 * lampPool) * (0.35 + 0.65 * sheenTrack) * spk;
        float shopCell = floor(vR.y / 8.5) + step(0.0, vR.x) * 37.0;
        float shopEnv = pow(sin(fract(vR.y / 8.5) * 3.1415926), 1.5);
        vec3 shN = texture2D(uNoise, vec2(shopCell * 0.073, 0.31)).rgb;
        vec3 signCol = shN.r < 0.33 ? vec3(1.0, 0.42, 0.30) : shN.r < 0.66 ? vec3(0.28, 0.86, 0.96) : vec3(1.0, 0.78, 0.34);
        float signStreak = town * shopEnv * smoothstep(0.28, 0.85, shN.g) * (0.45 + 0.55 * smoothstep(0.25, 0.95, u / max(half_, 1.0)));
        vec3 signGlint = signCol * 0.044 * signStreak * (0.35 + 0.65 * sheenTrack) * (0.65 + 0.65 * spk);
        vec3 skyFloor = mix(vec3(0.014, 0.020, 0.036), vec3(0.032, 0.042, 0.068), skimN) * (0.30 + 0.70 * sheenTrack);
        totalEmissiveRadiance += (lampGlint + signGlint + skyFloor) * skimN * nightK * (1.0 - wetRoad) * mix(0.28, 1.0, asphalt) * farFade;
      }
    }`;

/** Cars, lamps, windows and everything else in the last picture, mirrored in the wet. */
const nearby = /* glsl */ `
    float mirK = 0.0; vec3 ddxM = dFdx(vWp), ddyM = dFdy(vWp);
    if (wetRoad > 0.005 && distance(cameraPosition,vWp) < 140.0) {
      vec2 bump = (texture2D(uNoise,vWp.xz*0.8).rg-0.5)*mix(0.06,0.012,poolMask);
      #ifdef ROAD_PBR
      bump += roadN.xz * mix(0.035, 0.006, poolMask) * roadPbrK;
      #endif
      vec4 seen = vec4(0.0); float blurM = mix(0.10,0.018,poolMask);
      // Four rays for each pixel, from four places in it and spread over the blur, so that what is mirrored has soft edges.
      for (int i = 0; i < 4; i++) {
        vec2 o = vec2(i == 0 ? -0.375 : i == 1 ? 0.125 : i == 2 ? 0.375 : -0.125, float(i)*0.25-0.375); vec3 fromM = vWp+ddxM*o.x+ddyM*o.y;
        vec3 rayM = reflect(normalize(fromM-cameraPosition),normalize(vec3(bump.x+o.x*blurM*0.5,1.0,bump.y+o.y*blurM))); rayM.y = max(rayM.y,0.01);
        vec4 q = mirrored(fromM+vec3(0.0,0.03,0.0),rayM,blurM); seen += vec4(q.rgb*q.w,q.w)*0.25;
      }
      float edgeOn = pow(1.0-clamp(-normalize(vWp-cameraPosition).y,0.0,1.0),4.0);
      mirK = seen.w*wetRoad; totalEmissiveRadiance += seen.rgb*wetRoad*(0.03+0.85*edgeOn)*mix(0.42,0.95,poolMask);
    }`;

/** Shop lights in wet tarmac. Rough ground scatters them into soft streaks that run towards you, and standing water keeps a
 * little more of their shape. Every edge fades out, so that no sign lies on the road like a picture of itself. */
function reflection(count: number) {
  return /* glsl */ `
    if (wetRoad*uNight > 0.005 && distance(cameraPosition,vWp) < 90.0) {
      vec3 eyeRoad = normalize(vWp-cameraPosition), glowRoad = vec3(0.0);
      vec2 grain = (texture2D(uNoise,vWp.xz*0.8).rg-0.5)*mix(0.08,0.03,poolMask);
      vec3 rayRoad = reflect(eyeRoad,normalize(vec3(grain.x,1.0,grain.y)));
      rayRoad.y = max(rayRoad.y,0.01);
      for(int i=0;i<${count};i++){
        vec4 centre = uFront[i]; vec2 face = uFace[i].xy;
        float facing = -dot(rayRoad.xz,face);
        if (centre.w <= 0.0 || facing < 0.02) continue;
        float travel = dot(vWp.xz-centre.xz,face)/facing;
        if (travel < 0.0 || travel > 48.0) continue;
        vec3 hit = vWp + travel*rayRoad - centre.xyz;
        float wide = min(centre.w,6.2), along = dot(hit.xz,vec2(face.y,-face.x));
        // The blur is an angle, so it widens with the way the light has come, and far more up and down than sideways.
        float tall = 0.35+travel*mix(0.20,0.07,poolMask), side = 0.35+travel*mix(0.055,0.022,poolMask)/max(facing,0.12);
        float span = smoothstep(0.5*wide+side,0.5*wide-side,abs(along)), off = hit.y/(0.45+tall);
        float board = exp(-off*off)*0.9/(0.9+tall);
        float pane = smoothstep(-3.1-tall,-3.1+tall,hit.y)*(1.0-smoothstep(-0.5-tall,-0.5+tall,hit.y));
        // Lamps and shelves break a window's light into upright streaks.
        pane *= mix(1.0,0.45+1.1*smoothstep(0.30,0.70,textureLod(uNoise,vec2(along*0.05+centre.x*0.37,centre.z*0.13),0.0).g),0.9/(0.6+side));
        float near_ = smoothstep(0.02,0.16,facing)*(1.0-smoothstep(16.0,48.0,travel));
        glowRoad += (2.6*uGlow[i]*board + vec3(1.0,0.76,0.48)*0.36*pane)*span*near_*uFace[i].z;
      }
      // Water mirrors most when you look along it.
      float skim = pow(1.0-clamp(-eyeRoad.y,0.0,1.0),3.0);
      totalEmissiveRadiance += (1.0-mirK)*glowRoad*wetRoad*uNight*(0.12+0.30*poolMask)*(0.2+0.8*skim);
    }`;
}
