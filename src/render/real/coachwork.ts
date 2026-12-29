import * as THREE from 'three';
import { air } from './atmosphere.ts';

// Body colour is shared with the far traffic material to avoid a colour change at the LOD boundary.
export const paint = /* glsl */ `
  vPaint = r2 < 0.26 ? vec3(0.62) : r2 < 0.44 ? vec3(0.035) : r2 < 0.60 ? vec3(0.27, 0.28, 0.29)
    : r2 < 0.70 ? vec3(0.34, 0.03, 0.03) : r2 < 0.80 ? vec3(0.04, 0.10, 0.26)
    : r2 < 0.86 ? vec3(0.62, 0.42, 0.05) : vec3(0.60, 0.60, 0.57);`;

export function coachwork() {
  return air(new THREE.MeshStandardMaterial(), 'coachwork', s => {
    s.vertexShader = `attribute float aK, aS;
      attribute vec2 aWheel;
      attribute vec2 aDrive;
      varying vec3 vPaint;
      varying vec3 vLocal;
      varying float vBrake;
      varying float vK;
    ` + s.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float spin = aWheel.x > 0.0 ? aDrive.x : 0.0;
        mat2 turnWheel = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
        objectNormal.yz = turnWheel * objectNormal.yz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.yz = turnWheel * (position.yz - aWheel) + aWheel;
        vLocal = transformed;
        vK = aK;
        vBrake = aDrive.y;
        float r2 = fract(aS);
        ${paint}`);
    s.fragmentShader = `varying vec3 vPaint;
      varying vec3 vLocal;
      varying float vBrake;
      varying float vK;
    ` + s.fragmentShader
      .replace('#include <color_fragment>', `
        float dust = (1.0 - smoothstep(0.08, 0.59, vLocal.y)) * 0.32;
        vec3 enamel = mix(vPaint, vec3(.14,.115,.084), dust);
        diffuseColor.rgb =
          vK < .5 ? enamel :
          vK < 1.5 ? mix(vec3(.008,.015,.022), vec3(.044,.082,.105), smoothstep(.85,1.58,vLocal.y)) :
          vK < 2.5 ? vec3(.74,.78,.80) :
          vK < 3.5 ? vec3(.34,.005,.009) :
          vK < 4.5 ? vec3(.014,.013,.012) :
          vK < 5.5 ? vec3(.48,.51,.55) :
          vK < 6.5 ? vec3(.024,.026,.029) :
          vK < 7.5 ? vec3(.75,.16,.008) :
          vK < 8.5 ? enamel*.57 : vec3(.65,.61,.48);
        diffuseColor.rgb *= .62 + .38*smoothstep(.02,.42,vLocal.y);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = vK < .5 ? .22+dust : vK < 1.5 ? .085 : vK < 3.5 ? .18 :
          vK < 4.5 ? .89 : vK < 5.5 ? .23 : vK < 6.5 ? .57 : vK < 7.5 ? .18 : .64;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = vK < .5 ? .32 : (vK>4.5 && vK<5.5 ? .86 : .0);`)
      .replace('#include <emissivemap_fragment>', `
        if (vK > 1.5 && vK < 2.5) totalEmissiveRadiance += vec3(1.,.925,.78)*(.25+9.*uNight);
        if (vK > 2.5 && vK < 3.5) totalEmissiveRadiance += vec3(1.,.018,.006)*(.08+2.*uNight+4.*vBrake);
        if (vK > 6.5 && vK < 7.5) totalEmissiveRadiance += vec3(1.,.23,.008)*uNight;`);
  });
}
